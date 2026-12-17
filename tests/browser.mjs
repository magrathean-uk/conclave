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
  await check();
  await page.screenshot({path:'build/'+name+'-wide.png'});
  for(let i=0;i<8;i++){
    await page.locator('[data-id="'+i+'"]').click();
    await check();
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
  await page.waitForFunction(()=>sceneTime>.1);
  await page.locator('#play').click();
  const t=await page.evaluate(()=>sceneTime);
  await page.waitForTimeout(180);
  assert.equal(await page.evaluate(()=>sceneTime),t);
  await page.locator('#restart').click();
  assert.equal(await page.evaluate(()=>sceneTime),0);
  await page.keyboard.press('4');
  await page.mouse.move(420,370);await page.mouse.down();await page.mouse.move(670,410,{steps:4});await page.mouse.up();
  assert(await page.evaluate(()=>Math.abs(shot.yaw)>.24));
  await page.keyboard.press('+');
  assert(await page.evaluate(()=>shot.zoom<1));
  await page.locator('#sound').click();
  assert.equal(await page.getAttribute('#sound','aria-pressed'),'true');
  await page.locator('#sound').click();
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
  const initial=await page.evaluate(()=>renderer.state().slice(30,33).join());
  await page.keyboard.down('w');await page.waitForTimeout(220);await page.keyboard.up('w');
  assert.notEqual(initial,await page.evaluate(()=>renderer.state().slice(30,33).join()));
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
  }
  await check();
  console.log(name,webgpu?'WebGPU with weather':'WebGL 2 fallback','controls, playback, paths and responsive layouts passed');
}finally{await browser.close()}
