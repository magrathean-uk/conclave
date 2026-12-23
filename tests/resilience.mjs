import {chromium} from 'playwright-core';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
const browser=await chromium.launch({channel:'chrome',headless:true});
try{
  const url=pathToFileURL(resolve('dist/index.html')).href;
  const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:2,hasTouch:true});
  const errors=[];
  const watch=page=>page.on('pageerror',e=>errors.push(e.message));
  watch(page);
  await page.goto(url+'?renderer=gl');
  await page.waitForFunction(()=>document.body.dataset.ready);
  await page.locator('#play').tap();
  const session=await page.context().newCDPSession(page);
  async function touch(type,points){
    await session.send('Input.dispatchTouchEvent',{type,touchPoints:points.map(([x,y],id)=>({x,y,id}))});
  }
  // A quick swipe can arrive as a single move.
  await touch('touchStart',[[77,401]]);
  await touch('touchMove',[[154,418]]);
  await touch('touchEnd',[]);
  assert(Math.abs(await page.evaluate(()=>shot.yaw))>.3);
  await touch('touchStart',[[100,400],[250,400]]);
  await touch('touchMove',[[85,400],[270,400]]);
  await touch('touchEnd',[]);
  assert(await page.evaluate(()=>shot.zoom<.98));
  await page.locator('[data-id="5"]').tap();
  await page.evaluate(()=>{
    const extension=renderer.gl.getExtension('WEBGL_lose_context');
    if(!extension)throw Error('Missing context test extension');
    canvas.addEventListener('webglcontextlost',()=>setTimeout(()=>extension.restoreContext(),120),{once:true});
    extension.loseContext();
  });
  await page.waitForFunction(()=>!document.getElementById('loader').hidden);
  await page.waitForFunction(()=>renderer&&document.getElementById('loader').hidden);
  assert(await page.evaluate(()=>shot.id===5&&paused&&renderer.gl.getError()===0));
  assert.deepEqual(errors,[]);
  const modern=await browser.newPage({reducedMotion:'reduce'});
  watch(modern);
  await modern.goto(url+'?renderer=gpu');
  await modern.waitForFunction(()=>document.body.dataset.ready);
  await modern.evaluate(()=>{choose(3);changeWeather(1);window.initialDevice=renderer.device;initialDevice.destroy()});
  await modern.waitForFunction(()=>renderer?.device&&renderer.device!==initialDevice&&document.body.dataset.ready);
  assert(await modern.evaluate(()=>shot.id===3&&settings.weather===1&&paused));
  const restored=await modern.evaluate(async()=>{
    const small=document.createElement('canvas');
    small.width=64;small.height=36;
    const paint=small.getContext('2d');
    // Read in the same task, before the browser discards the picture.
    renderer.draw(sceneTime,activeView(),1,48);
    paint.drawImage(canvas,0,0,64,36);
    const pixels=paint.getImageData(0,0,64,36).data;
    await renderer.settle();
    return {errors:renderer.errors,brightest:Math.max(...pixels.filter((_,i)=>i%4!==3))};
  });
  assert.deepEqual(restored.errors,[]);
  assert(restored.brightest>24,'Black picture after a device loss');
  await modern.waitForFunction(()=>!pending);
  const draws=await modern.evaluate(async()=>{
    const draw=renderer.draw;
    let count=0;
    renderer.draw=(...args)=>{count++;draw(...args)};
    choose(2);
    while(pending)await new Promise(requestAnimationFrame);
    renderer.draw=draw;
    return count;
  });
  assert(draws>=4,'A paused view needs several frames to settle, got '+draws);
  await modern.evaluate(()=>direct());
  await modern.mouse.move(420,370);await modern.mouse.down();
  await modern.mouse.move(421,370);await modern.mouse.up();
  // The travel proves that the press reached the canvas.
  assert.deepEqual(await modern.evaluate(()=>[mode,travel]),['director',1]);
  const gone=await browser.newPage({reducedMotion:'reduce'});
  watch(gone);
  await gone.goto(url);
  await gone.waitForFunction(()=>document.body.dataset.ready);
  assert.equal(await gone.evaluate(()=>renderer.kind),'WebGPU');
  await gone.evaluate(()=>{GPU.prototype.requestAdapter=async()=>null;renderer.device.destroy()});
  await gone.waitForSelector('#failure');
  assert.match(await gone.locator('#failure p').textContent(),/WebGL/);
  await gone.click('#retry');
  await gone.waitForURL(/[?&]renderer=gl/);
  await gone.waitForFunction(()=>document.body.dataset.ready);
  assert.equal(await gone.evaluate(()=>renderer.kind),'WebGL 2');
  const unavailable=await browser.newPage({reducedMotion:'reduce'});
  watch(unavailable);
  await unavailable.addInitScript(()=>{
    Object.defineProperty(navigator,'gpu',{value:undefined});
    delete window.VideoEncoder;
  });
  await unavailable.goto(url);
  await unavailable.waitForFunction(()=>document.body.dataset.ready);
  assert.equal(await unavailable.evaluate(()=>renderer.kind),'WebGL 2');
  // Switching the penguin must not replace the reason why Export is off.
  await unavailable.evaluate(()=>{byId('guest-toggle').click();byId('guest-toggle').click()});
  assert.match(await unavailable.textContent('#film-hint'),/^Video encoding is unavailable/);
  assert(await unavailable.evaluate(()=>byId('record').disabled));
  const fallback=await browser.newPage();
  await fallback.addInitScript(()=>{HTMLCanvasElement.prototype.getContext=()=>null;});
  await fallback.goto(url+'?renderer=gl');
  await fallback.waitForSelector('#failure');
  assert.match(await fallback.locator('#failure p').textContent(),/WebGL 2/);
  assert.deepEqual(errors,[]);
  console.log('Touch drag, pinch, device loss, settled still views, clicks in Director, restored WebGL context and capability fallbacks passed');
}finally{await browser.close()}
