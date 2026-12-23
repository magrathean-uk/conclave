import {chromium,webkit} from 'playwright-core';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import fs from 'node:fs';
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
  page.on('request',r=>{if(!r.url().startsWith('data:')&&!r.url().startsWith('blob:')&&!r.url().startsWith(new URL('assets/',url).href)&&r.url()!==url)errors.push(r.url())});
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
  const failure=await page.locator('#failure p').textContent();
  assert(!failure,failure);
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
  await page.mouse.move(420,370);await page.mouse.down();await page.mouse.move(670,410,{steps:4});await page.mouse.up();
  // Dragging right turns the scene with the pointer, so the camera orbits left.
  // 250 of 1280 pixels give a yaw of -0.84.
  const yaw=await page.evaluate(()=>shot.yaw);
  assert(yaw<-.24,'Drag orbits the wrong way or too little, yaw '+yaw);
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
  await page.evaluate(()=>{togglePause();byId('guest-toggle').click()});
  assert(await page.evaluate(()=>mode==='path'&&activeView().guest==null));
  await page.evaluate(()=>choose(0));
  await page.reload();await page.waitForFunction(()=>document.body.dataset.ready);
  assert.equal(await page.evaluate(()=>cinema.count),2);
  for(const [width,height] of [[390,844],[844,390],[320,568],[768,1024],[1024,768]]){
    await page.setViewportSize({width,height});await check();
    const clipped=await page.evaluate(()=>Array.from(document.querySelectorAll('header button,footer button')).filter(b=>{
      if(b.hidden)return false;
      const r=b.getBoundingClientRect();
      return r.x<0||r.y<0||r.right>innerWidth+1||r.bottom>innerHeight+1||!b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
    }).map(b=>b.outerHTML.slice(0,60)));
    assert.deepEqual(clipped,[],width+' × '+height+' '+clipped);
    if(width>620||width>height)continue;
    // The open sheet on an upright phone keeps the subject and the buttons free.
    await page.click('#settings');
    const covered=await page.evaluate(()=>{
      const reach=el=>{
        const r=el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
      };
      const hidden=[...document.querySelectorAll('footer button')].filter(el=>!reach(el)).map(el=>el.outerHTML.slice(0,60));
      if(document.elementFromPoint(innerWidth/2,innerHeight/2)!==canvas)hidden.push('middle of the picture');
      return hidden;
    });
    assert.deepEqual(covered,[],'Under the open panel at '+width+' × '+height+' '+covered);
    await page.click('#close-panel');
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
  assert.equal(await moving.locator('#failure p').textContent(),'');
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
  assert.deepEqual(errors,[]);
  console.log(name,webgpu?'WebGPU with weather':'WebGL 2 fallback','controls, playback, paths and responsive layouts passed');
}finally{await browser.close()}
