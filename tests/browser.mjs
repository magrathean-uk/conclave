import {chromium,webkit} from 'playwright-core';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import fs from 'node:fs';
import {crc32} from 'node:zlib';
const name=process.argv[2]||'chrome';
const engine={chrome:chromium,webkit}[name];
const browser=await engine.launch({headless:true,...(name==='chrome'?{channel:'chrome'}:{})});
const url=(process.env.SCENE_URL||pathToFileURL(resolve('dist/index.html')).href)+'?renderer='+(process.env.MODE||'gpu');
const webgpu=process.env.MODE!=='gl';
fs.mkdirSync('build',{recursive:true});
const errors=[];
try{
  const page=await browser.newPage({reducedMotion:'reduce',viewport:{width:1280,height:720}});
  page.on('pageerror',e=>errors.push(String(e)));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  page.on('request',r=>{if(!r.url().startsWith('data:')&&!r.url().startsWith('blob:')&&!r.url().startsWith(new URL('assets/',url).href)&&r.url().split('#')[0]!==url)errors.push(r.url())});
  // Which of these controls cannot be pressed at their centre?
  await page.addInitScript(()=>{
    window.unreachable=list=>[...list].filter(el=>{
      if(el.closest('[hidden]'))return false;
      const r=el.getBoundingClientRect();
      return r.x<0||r.y<0||r.right>innerWidth+1||r.bottom>innerHeight+1||!el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
    }).map(el=>el.outerHTML.slice(0,60));
  });
  // Listen to what reaches the speakers. The player builds its own context.
  if(name==='chrome')await page.addInitScript(()=>{
    window.AudioContext=class extends AudioContext{
      constructor(...options){
        super(...options);
        this.tap=this.createAnalyser();this.tap.connect(super.destination);
        window.liveSound=this;
      }
      get destination(){return this.tap??super.destination}
    };
  });
  await page.goto(url);
  await page.waitForFunction(()=>document.body.dataset.ready||!document.querySelector('#failure').hidden,null,{timeout:25000});
  assert(await page.locator('#failure').isHidden(),'The start failed: '+await page.textContent('#failure code'));
  assert.equal(await page.locator('#play').getAttribute('aria-label'),'Play');
  const check=async()=>{
    await page.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(()=>ok()))));
    const state=await page.evaluate(async()=>{
      await renderer.settle();
      return [renderer.kind,renderer.gl?.getError()||0,renderer.errors];
    });
    assert.deepEqual(state,[webgpu?'WebGPU':'WebGL 2',0,[]]);
    assert.deepEqual(errors,[]);
  };
  // Draw and copy in one task, before the browser discards the back buffer.
  // The small copy averages out the film grain.
  const picture=()=>page.evaluate(()=>{
    const small=document.createElement('canvas');small.width=160;small.height=90;
    const paint=small.getContext('2d');paint.imageSmoothingQuality='high';
    renderer.draw(sceneTime,activeView(),1,48);
    paint.drawImage(canvas,0,0,160,90);
    const pixels=Array.from(paint.getImageData(0,0,160,90).data).filter((_,i)=>i%4===1);
    const mean=pixels.reduce((a,b)=>a+b)/pixels.length;
    return {mean,deviation:Math.sqrt(pixels.reduce((a,b)=>a+(b-mean)**2,0)/pixels.length),pixels};
  });
  // The choice at the start must leave the other controls free, also on a phone.
  await page.locator('#welcome-film').waitFor();
  assert.match(await page.textContent('#welcome'),/less motion/i);
  assert.equal((await page.textContent('#welcome-look')).trim(),'Play');
  for(const [width,height] of [[320,568],[844,390],[1280,720]]){
    await page.setViewportSize({width,height});await check();
    assert.deepEqual(await page.evaluate(()=>unreachable(document.querySelectorAll('#welcome button,header button,footer button'))),[],
      'With the welcome at '+width+' × '+height);
  }
  await page.click('#welcome-look');
  await page.waitForFunction(()=>!paused);
  await page.locator('#welcome').waitFor({state:'hidden'});
  await page.click('#play');
  await page.keyboard.press('r');
  assert.deepEqual(await page.evaluate(()=>[paused,sceneTime,mode]),[true,0,'orbit']);
  await check();
  await page.screenshot({path:'build/'+name+'-'+(webgpu?'webgpu':'webgl')+'-wide.png'});
  const pictures=[];
  for(let i=0;i<8;i++){
    await page.locator('[data-id="'+i+'"]').click();
    await check();
    if(i<2)pictures.push(await picture());
    assert.equal(await page.locator('nav [aria-pressed=true]').getAttribute('data-id'),String(i));
    if(i>=2&&i<=6){
      const select=page.locator('[data-id="'+i+'"]');
      await select.click();
      await check();
      assert.equal(await page.evaluate(()=>activeView().portrait),1);
      assert(await page.evaluate(()=>renderer.state()[36]<.47));
      await select.click();
      await check();
      assert.equal(await page.evaluate(()=>activeView().portrait),0);
    }
  }
  // The reference render of the circle has a mean of 95 and a deviation of 45.
  const [circle,hearth]=pictures;
  const changed=circle.pixels.reduce((a,v,i)=>a+Math.abs(v-hearth.pixels[i]),0)/circle.pixels.length;
  console.log('Circle mean',circle.mean.toFixed(1),'deviation',circle.deviation.toFixed(1),'· difference from Hearth',changed.toFixed(1));
  assert(circle.mean>4,'Black picture, mean '+circle.mean);
  assert(circle.deviation>4,'Flat picture, deviation '+circle.deviation);
  assert(changed>2,'Circle and Hearth show the same picture, difference '+changed);
  await page.waitForFunction(()=>sceneTime>.1);
  await page.locator('#play').click();
  const t=await page.evaluate(()=>sceneTime);
  await page.waitForTimeout(180);
  assert.equal(await page.evaluate(()=>sceneTime),t);
  await page.locator('#restart').click();
  assert.equal(await page.evaluate(()=>sceneTime),0);
  await page.keyboard.press('4');
  await page.click('#settings');
  await page.mouse.move(420,370);await page.mouse.down();await page.mouse.move(670,410,{steps:4});await page.mouse.up();
  // Dragging right turns the scene with the pointer, so the camera orbits left.
  // 250 of 1280 pixels give a yaw of -0.84.
  const yaw=await page.evaluate(()=>shot.yaw);
  assert(yaw<-.24,'Drag orbits the wrong way or too little, yaw '+yaw);
  assert(await page.locator('#panel').isVisible(),'A drag closes the panel');
  // A tap closes it only where it covers much of the picture. Wait between the
  // two, because a double tap hides the controls.
  await page.mouse.click(420,370);
  assert(await page.locator('#panel').isVisible(),'A tap in a wide window closes the panel');
  await page.setViewportSize({width:800,height:720});await check();
  await page.waitForFunction(()=>performance.now()-lastTap>330);
  await page.mouse.click(300,370);
  assert(await page.locator('#panel').isHidden(),'A tap in a narrow window leaves the panel open');
  await page.setViewportSize({width:1280,height:720});await check();
  await page.keyboard.press('+');
  assert(await page.evaluate(()=>shot.zoom<1));
  // The scene is paused here and live sound needs it to play.
  if(name==='chrome')await page.locator('#play').click();
  await page.locator('#sound').click();
  assert.equal(await page.getAttribute('#sound','aria-pressed'),'true');
  if(name==='chrome'){
    const heard=await page.evaluate(async()=>{
      const wave=new Float32Array(liveSound.tap.fftSize),end=performance.now()+3000;
      let peak=0;
      while(peak<1e-4&&performance.now()<end){
        await new Promise(requestAnimationFrame);
        liveSound.tap.getFloatTimeDomainData(wave);
        peak=wave.reduce((a,v)=>Math.max(a,Math.abs(v)),peak);
      }
      return {state:liveSound.state,peak};
    });
    assert.equal(heard.state,'running','Sound is on but its context is not running');
    assert(heard.peak>=1e-4,'Sound is on but silent after three seconds, peak '+heard.peak);
  }
  await page.locator('#sound').click();
  assert.equal(await page.getAttribute('#sound','aria-pressed'),'false');
  if(name==='chrome')await page.locator('#play').click();
  await page.keyboard.press('h');
  assert(await page.locator('#show').isVisible());
  await page.locator('#show').click();
  await page.locator('#settings').click();
  await page.locator('[data-tab=display-options]').click();
  await page.locator('#quality').selectOption('720');
  await page.locator('[data-tab=lens-options]').click();
  if(name==='chrome'){
    const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#snapshot').click()]);
    const png=fs.readFileSync(await download.path());
    assert(png.length>50000 && png.readUInt32BE(16)===1280);
    const line=await page.textContent('#figures'),size=png.readUInt32BE(33);
    assert.match(line,/^The figures are computer-made\./);
    assert.equal(png.toString('latin1',37,41+size),'tEXtComment\0'+line);
    assert.equal(png.readUInt32BE(41+size),crc32(png.subarray(37,41+size)),'Checksum of the PNG comment');
    assert((await page.textContent('#credits')).includes(line),'The credits leave out the line about the figures');
  }
  await page.keyboard.press('Escape');
  await page.locator('#restart').click();
  await page.keyboard.press('p');
  await page.waitForFunction(()=>mode==='ending'&&!paused&&activeView().guest>.08);
  await check();
  // Use the real player loop on both sides of the old cut-offs.
  await page.evaluate(()=>{sceneTime=cinema.startedAt+16.98;request()});
  await page.waitForFunction(()=>mode==='ending'&&!paused&&activeView().guest>17.3,null,{timeout:4000});
  await page.click('#play');
  const at=await page.evaluate(()=>activeView().guest);
  await page.keyboard.press('.');
  assert(Math.abs((await page.evaluate(()=>activeView().guest))-at-1/30)<1e-6);
  await page.keyboard.press(',');
  assert(Math.abs((await page.evaluate(()=>activeView().guest))-at)<1e-6);
  await page.click('#play');
  await page.waitForFunction(at=>activeView().guest>at+.12,at,{timeout:4000});
  await page.keyboard.press('6');
  await check();
  assert(await page.evaluate(()=>activeView().id===5&&activeView().guest>17&&renderer.state()[36]<.7));
  assert.equal(await page.getAttribute('#watch-guest','aria-pressed'),'true');
  await page.keyboard.press('0');
  await check();
  assert(await page.evaluate(()=>activeView().pose!=null&&activeView().guest>17));
  await page.keyboard.press('p');
  assert(await page.evaluate(()=>mode==='fly'&&activeView().guest==null));
  await page.click('#watch-guest');
  await page.waitForFunction(()=>mode==='ending'&&!paused&&activeView().guest<1);
  await page.locator('#watch-guest').click();
  await page.waitForFunction(()=>mode==='orbit'&&activeView().guest==null);
  await page.keyboard.press('9');
  await page.evaluate(()=>{sceneTime=cinema.startedAt+55.98;request()});
  await page.waitForFunction(()=>mode==='director'&&!paused&&activeView().guest>17.3,null,{timeout:4000});
  await page.evaluate(()=>{sceneTime=cinema.startedAt+279;request()});
  await check();
  assert(await page.evaluate(()=>{
    const view=activeView(),engine=renderer.engine;
    const pose=new Float32Array(engine.memory.buffer,engine.guestPosition(),6);
    return !paused&&view.guest>=240&&view.edit===15&&view.followGuest&&
      Math.hypot(pose[0]-pose[3],pose[1]-pose[4],pose[2]-pose[5])<1e-4;
  }));
  await page.keyboard.press('1');
  assert(await page.evaluate(()=>activeView().id===0&&activeView().guest>=240));
  await page.keyboard.press('r');
  assert(await page.evaluate(()=>activeView().guest==null));
  assert.equal(await page.getAttribute('#watch-guest','aria-pressed'),'false');
  await page.keyboard.press('9');
  await page.waitForFunction(()=>mode==='director'&&!paused);
  // Restart keeps Director and begins the film again.
  await page.evaluate(()=>{sceneTime=cinema.startedAt+20});
  await page.click('#restart');
  await page.waitForFunction(()=>mode==='director'&&!paused&&activeView().edit===0,null,{timeout:4000});
  const drift=await page.evaluate(()=>{
    const saved=[sceneTime,cinema.startedAt],mismatches=[];
    togglePause();
    const last=cinema.length*30;
    for(const start of [0,32]){
      cinema.start(start);
      for(const direction of [1,-1]){
        // Start each run independently on a frame at either end.
        if(direction<0){togglePause();togglePause()}
        const first=direction>0?0:last;
        sceneTime=start+first/30;
        for(let n=1;n<=last;n++){
          step(direction);
          const frame=first+n*direction,actual=activeView();
          const wanted=cinema.evaluate(frame/30,'director',0,renderer.engine,0);
          if(actual.edit!==wanted.edit||actual.guest!==wanted.guest)mismatches.push({start,direction,frame});
        }
      }
    }
    sceneTime=saved[0];cinema.start(saved[1]);togglePause();
    return mismatches;
  });
  assert.deepEqual(drift,[],'Frame stepping missed Director or guest cuts');
  const cut=await page.evaluate(()=>{
    togglePause();
    sceneTime=cinema.startedAt+38.975;
    const off=()=>byId('guest-toggle').click();
    off();
    const duration=byId('movie-time').value;
    const before=sceneTime-cinema.startedAt;
    off();
    const p=sceneTime-cinema.startedAt;
    sceneTime+=.05;
    const cameo=activeView().guest;
    off();
    const after=activeView().id;
    off();
    togglePause();
    return {duration,before,p,cameo,after};
  });
  assert.equal(cut.duration,'39');
  assert(Math.abs(cut.before-38.975)<1e-7&&Math.abs(cut.before-cut.p)<1e-7);
  assert(Math.abs(cut.cameo-.025)<1e-6&&cut.after===0);
  await page.keyboard.press('0');
  // Movement of the eye along the view direction, in metres.
  const fly=async key=>{
    const read=()=>page.evaluate(()=>Array.from(renderer.state().slice(30,36)));
    const from=await read();
    await page.keyboard.down(key);await page.waitForTimeout(220);await page.keyboard.up(key);
    const to=await read(),view=[0,1,2].map(i=>from[i+3]-from[i]);
    return view.reduce((sum,v,i)=>sum+v*(to[i]-from[i]),0)/Math.hypot(...view);
  };
  const ahead=await fly('w'),back=await fly('s');
  assert(ahead>0,'W does not fly forwards, metres '+ahead);
  assert(back<0,'S does not fly backwards, metres '+back);
  await page.keyboard.press('1');
  await page.evaluate(()=>{if(!paused)togglePause()});
  await page.locator('#settings').click();
  await page.locator('[data-tab=scene-options]').click();
  const old=await page.evaluate(()=>sceneTime);
  assert.equal(await page.evaluate(()=>settings.penguin&&settings.weather===3),true);
  await page.click('#guest-toggle');await check();
  assert.deepEqual(await page.evaluate(()=>[settings.penguin,cinema.length,
    cinema.evaluate(42,'director',0,renderer.engine,0).guest??null,
    cinema.evaluate(42,'director',0,renderer.engine,0).edit]),[false,39,null,0]);
  await page.click('#guest-toggle');await check();
  assert.deepEqual(await page.evaluate(()=>[settings.penguin,cinema.length,
    cinema.evaluate(42,'director',0,renderer.engine,0).guest]),[true,56,3]);
  await page.locator('#step-next').click();
  assert(Math.abs((await page.evaluate(()=>sceneTime))-old-1/30)<1e-6);
  await page.locator('#step-back').click();
  if(webgpu){
    for(const key of ['1','2','3','0']){
      await page.locator('[data-weather="'+key+'"]').click();
      assert.equal(await page.evaluate(()=>settings.weather),Number(key));
      await check();
    }
    // Force a saturated ground surface at a resolution that switches on
    // the separate puddle pass. Check resize and a return to dry ground.
    await page.evaluate(async()=>{
      cancelAnimationFrame(pending);pending=0;recording=true;
      const previous={...settings};
      try{
        Object.assign(settings,{weather:1,wet:1});
        renderer.resize(2560,1440);
        renderer.draw(sceneTime,activeView(),1,48);
        await renderer.settle();
      }finally{
        Object.assign(settings,previous);
        recording=false;resize();redraw();
      }
    });
    await check();
    await page.selectOption('#light','1');
    assert.equal(await page.evaluate(()=>settings.dawn),1);
    await page.selectOption('#light','0');
  }else assert(await page.isDisabled('#wind'));
  await page.locator('[data-tab=film-options]').click();
  await page.selectOption('#movie-camera','ending');
  assert.equal(await page.inputValue('#movie-time'),'17');
  assert(await page.isDisabled('#movie-time'));
  await page.selectOption('#movie-camera','director');
  assert.equal(await page.inputValue('#movie-time'),'56');
  assert(await page.isEnabled('#movie-time'));
  await page.locator('#add-mark').click();
  await page.evaluate(()=>{shot.yaw+=.42;redraw()});await check();
  await page.locator('#add-mark').click();
  assert.equal(await page.evaluate(()=>cinema.count),2);
  // With the panel closed, the small bar carries on with the path.
  await page.click('#close-panel');
  assert.match(await page.textContent('#path-count'),/2/);
  await page.click('#path-undo');
  assert.equal(await page.evaluate(()=>cinema.count),1);
  await page.click('#path-add');
  assert.equal(await page.evaluate(()=>cinema.count),2);
  await page.click('#settings');
  const path=await page.evaluate(()=>cinema.serialise());
  const marks=JSON.parse(path);
  assert.equal(marks.version,2);
  assert.notDeepEqual(marks.marks[0].eye,marks.marks[1].eye);
  const loadPath=async data=>page.setInputFiles('#path-file',{name:'camera.json',mimeType:'application/json',buffer:Buffer.from(data)});
  await loadPath(JSON.stringify({...marks,seconds:-12}));
  await page.waitForFunction(()=>byId('notice').textContent==='Invalid camera path');
  assert.equal(await page.evaluate(()=>cinema.serialise()),path);
  await page.click('#remove-mark');
  assert(await page.isDisabled('#play-path'));
  await loadPath(path);
  await page.waitForFunction(()=>cinema.count===2);
  assert.equal(await page.evaluate(()=>cinema.serialise()),path);
  await page.click('#watch-guest');
  await page.evaluate(()=>{sceneTime=cinema.startedAt+24;request()});
  await check();
  await page.click('#settings');
  await page.locator('#play-path').click();
  await page.waitForFunction(()=>mode==='path'&&!paused);
  await check();
  assert(await page.evaluate(()=>activeView().pose!=null&&activeView().guest>=24));
  // The switch is for Director, so a visit called from the header goes on.
  await page.evaluate(()=>{togglePause();byId('guest-toggle').click()});
  assert(await page.evaluate(()=>mode==='path'&&!settings.penguin&&activeView().guest>=24));
  const pathAt=await page.evaluate(()=>{
    sceneTime=cinema.startedAt+5;redraw();
    return sceneTime;
  });
  await check();
  await page.evaluate(()=>{
    window.storageWrite=Storage.prototype.setItem;
    Storage.prototype.setItem=()=>{throw new DOMException('Storage is full','QuotaExceededError')};
  });
  const stored=()=>page.evaluate(()=>localStorage.getItem('conclave.track.v2'));
  const livePath=()=>page.evaluate(()=>cinema.serialise());
  const shownPath=async()=>{
    // Read a live frame without forcing a draw after the edit.
    await page.waitForFunction(()=>Math.abs(renderer.state()[30]-activeView().pose.eye[0])<1e-4);
    assert.equal(await page.evaluate(()=>sceneTime),pathAt);
    return page.evaluate(()=>renderer.state()[30]);
  };
  const oldEye=await shownPath();
  const warning='. Could not save in the browser. Use Save to keep a copy';
  const pathNotice=message=>page.waitForFunction(text=>byId('notice').textContent===text,message);
  const replacement=JSON.stringify({version:2,seconds:10,marks:[-5,0,5].map(x=>({eye:[x,7,10],aim:[0,2,0],lens:1,focus:12}))});
  await loadPath(replacement);
  await pathNotice('Camera path loaded'+warning);
  const importedEye=await shownPath();
  assert.notEqual(importedEye,oldEye);
  assert.equal(await stored(),path);
  const imported=await livePath();
  await loadPath('{bad path');
  await pathNotice('Invalid camera path');
  assert.equal(await livePath(),imported);
  assert.equal(await stored(),path);
  await page.evaluate(()=>byId('remove-mark').click());
  await pathNotice('Position removed'+warning);
  assert.notEqual(await shownPath(),importedEye);
  await page.evaluate(()=>{byId('duration').value='12';byId('duration').oninput()});
  await pathNotice('Path length changed'+warning);
  await shownPath();
  assert.equal(JSON.parse(await livePath()).seconds,12);
  assert.equal(await stored(),path);
  await page.evaluate(()=>{Storage.prototype.setItem=window.storageWrite;delete window.storageWrite});
  await loadPath(path);
  await pathNotice('Camera path loaded');
  assert.equal(await livePath(),path);
  assert.equal(await stored(),path);
  // The path survives a reload, and a link opens the view it names.
  await page.evaluate(()=>{choose(0);location.hash='view=dario&weather=rain&light=dawn'});
  await page.reload();await page.waitForFunction(()=>document.body.dataset.ready&&shot.id===6);
  assert.equal(await page.evaluate(()=>cinema.count),2);
  if(webgpu)assert.deepEqual(await page.evaluate(()=>[settings.weather,settings.dawn]),[1,1]);
  // This device asks for less motion, so a second link must not start any.
  await page.evaluate(()=>{location.hash='film'});
  await page.waitForFunction(()=>mode==='director');
  assert(await page.evaluate(()=>paused),'A link starts motion that the device asked not to see');
  await page.evaluate(()=>choose(0));
  for(const [width,height] of [[390,844],[844,390],[320,568],[768,1024],[1024,768]]){
    await page.setViewportSize({width,height});await check();
    const size=width+' × '+height;
    assert.deepEqual(await page.evaluate(()=>unreachable(document.querySelectorAll('header button,footer button'))),[],size);
    await page.click('#settings');
    // The open sheet on an upright phone keeps the subject and the buttons free.
    if(width<=620&&width<=height)assert.deepEqual(await page.evaluate(()=>{
      const covered=unreachable(document.querySelectorAll('footer button'));
      if(document.elementFromPoint(innerWidth/2,innerHeight/2)!==canvas)covered.push('middle of the picture');
      return covered;
    }),[],'Under the open panel at '+size);
    // Every tab, and the last control of its section once it is scrolled into view.
    assert.deepEqual(await page.evaluate(()=>[...document.querySelectorAll('[data-tab]')].flatMap(tab=>{
      tab.click();
      const covered=unreachable([tab]);
      const last=[...byId(tab.dataset.tab).querySelectorAll('button,select,input')].filter(el=>!el.closest('[hidden]')).at(-1);
      last.scrollIntoView({block:'center'});
      return [...covered,...unreachable([last])];
    })),[],'In the panel at '+size);
    await page.click('#close-panel');
    // Free flight with a path in progress, then the box shown during an export.
    assert.deepEqual(await page.evaluate(()=>{
      flight();byId('add-mark').click();
      const covered=unreachable(document.querySelectorAll('#flight button,#path-bar button,footer button'));
      if(byId('flight').hidden)covered.push('flight buttons');
      byId('remove-mark').click();choose(0);
      byId('rendering').hidden=false;
      covered.push(...unreachable([byId('stop-export')]));
      byId('rendering').hidden=true;
      return covered;
    }),[],'In flight or during an export at '+size);
    if(width!==390)continue;
    // An upright phone gets a wider lens. The slider must start from that one.
    await check();
    const [lens,touched]=await page.evaluate(()=>{
      const slider=byId('lens'),lens=renderer.state()[36];
      slider.dispatchEvent(new Event('input'));
      renderer.draw(sceneTime,activeView(),1,48);
      const touched=renderer.state()[36];
      byId('reset-lens').click();
      return [lens,touched];
    });
    assert(Math.abs(touched/lens-1)<.06,'The first touch of Focal length changes the lens from '+lens+' to '+touched);
  }
  await check();
  await page.close();
  // Reduced motion turns the glide between views off, so it needs its own page.
  // The small window keeps frames short enough to see the first step.
  const moving=await browser.newPage({reducedMotion:'no-preference',viewport:{width:640,height:360}});
  moving.on('pageerror',e=>errors.push(String(e)));
  moving.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  await moving.goto(url);
  await moving.waitForFunction(()=>document.body.dataset.ready||!document.querySelector('#failure').hidden,null,{timeout:25000});
  assert(await moving.locator('#failure').isHidden(),'The start failed: '+await moving.textContent('#failure code'));
  await moving.click('#welcome-film');
  await moving.waitForFunction(()=>mode==='director'&&!paused);
  assert.equal(await moving.getAttribute('#sound','aria-pressed'),'true');
  await moving.locator('#welcome').waitFor({state:'hidden'});
  await moving.evaluate(()=>{togglePause();choose(0)});
  const glide=await moving.evaluate(async()=>{
    const frame=()=>new Promise(requestAnimationFrame);
    const eye=()=>Array.from(renderer.state().slice(30,33));
    if(!paused)togglePause();
    await frame();await frame();
    const path=[eye()];
    choose(2);
    do{await frame();path.push(eye())}while(performance.now()<moveUntil+200);
    renderer.draw(sceneTime,activeView(),1,48);
    return {path,target:eye()};
  });
  const gap=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
  const {path:steps,target}=glide,way=gap(steps[0],target);
  const first=gap(steps.find(p=>gap(p,steps[0])>1e-6)??steps[0],steps[0]);
  assert(new Set(steps.map(String)).size>=3,'The camera jumps to the new view');
  // 14% of the way at 60 fps, calculated from the camera and the blend in tick().
  // The player counts at most 0.1 s per frame, so a slow one covers up to 59%.
  assert(first<way*.6,'The glide starts with a jump of '+first+' of '+way+' m');
  // The last frame of the glide draws the view with blend 1, so expect 0.
  assert(gap(steps.at(-1),target)<.02,'The glide stops short of its view by '+gap(steps.at(-1),target)+' m');
  // A link can open the film too.
  await moving.evaluate(()=>{location.hash='film'});
  await moving.reload();
  await moving.waitForFunction(()=>document.body.dataset.ready&&mode==='director',null,{timeout:25000});
  assert.deepEqual(errors,[]);
  console.log(name,webgpu?'WebGPU with weather':'WebGL 2 fallback','controls, welcome, links, playback, paths and responsive layouts passed');
}finally{await browser.close()}
