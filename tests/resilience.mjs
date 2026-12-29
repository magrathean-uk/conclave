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
  const visible=async(page,when)=>{
    const picture=await page.evaluate(async()=>{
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
    assert.deepEqual(picture.errors,[]);
    assert(picture.brightest>24,'Black picture '+when);
  };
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
  // Hold a flight button, as on a phone, and watch the eye along the view.
  await page.keyboard.press('0');
  await page.evaluate(()=>{
    window.travelled=from=>{
      const now=renderer.state().slice(30,33),view=[0,1,2].map(i=>from[i+3]-from[i]);
      return view.reduce((sum,v,i)=>sum+v*(now[i]-from[i]),0)/Math.hypot(...view);
    };
  });
  for(const [name,sign] of [['Forward',1],['Backwards',-1]]){
    const button=await page.getByRole('button',{name,exact:true}).boundingBox();
    const from=await page.evaluate(()=>Array.from(renderer.state().slice(30,36)));
    await touch('touchStart',[[button.x+button.width/2,button.y+button.height/2]]);
    await page.waitForFunction(([from,sign])=>sign*travelled(from)>.1,[from,sign],{timeout:5000});
    await touch('touchEnd',[]);
    await page.waitForFunction(()=>!cinema.keys.size&&!pending);
    const stopped=await page.evaluate(from=>travelled(from),from);
    await page.evaluate(()=>{redraw();return new Promise(done=>setTimeout(done,150))});
    assert.equal(await page.evaluate(from=>travelled(from),from),stopped,name+' does not stop on release');
  }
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
  await modern.locator('[data-id="3"]').click();
  await modern.evaluate(()=>{changeWeather(1);window.initialDevice=renderer.device;initialDevice.destroy()});
  await modern.waitForFunction(()=>renderer?.device&&renderer.device!==initialDevice&&document.body.dataset.ready);
  assert(await modern.evaluate(()=>shot.id===3&&settings.weather===1&&paused));
  await visible(modern,'after a device loss');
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
  // A device without enough memory must not be asked for the same again.
  const full=await modern.evaluate(()=>{
    choose(0);
    Object.defineProperty(window,'devicePixelRatio',{value:3,configurable:true});
    window.dispatchEvent(new Event('resize'));
    const size=renderer.internal;
    window.initialDevice=renderer.device;
    initialDevice.dispatchEvent(new GPUUncapturedErrorEvent('uncapturederror',{error:new GPUOutOfMemoryError('Test')}));
    return size;
  });
  assert.deepEqual(full,[3840,2160]);
  await modern.waitForFunction(()=>renderer?.device&&renderer.device!==initialDevice&&document.body.dataset.ready);
  const reduced=await modern.evaluate(()=>renderer.internal);
  assert(reduced[1]<full[1],'Still '+reduced.join(' × ')+' after a memory error');
  await visible(modern,'after a memory error');
  // Lose the device at the first texture, while files and shaders still load.
  const early=await browser.newPage({reducedMotion:'reduce'});
  watch(early);
  await early.addInitScript(()=>{
    const create=GPUDevice.prototype.createTexture;
    GPUDevice.prototype.createTexture=function(...options){
      GPUDevice.prototype.createTexture=create;
      window.lostDevice=this;setTimeout(()=>this.destroy());
      return create.apply(this,options);
    };
  });
  const notes=[];
  early.on('console',m=>{if(['warning','error'].includes(m.type()))notes.push(m.text().slice(0,300))});
  await early.goto(url);
  await early.waitForFunction(()=>document.body.dataset.ready||!document.querySelector('#failure').hidden);
  assert(await early.locator('#failure').isHidden(),'The start failed: '+[await early.textContent('#failure code'),...notes].join(' · '));
  assert(await early.evaluate(()=>!!window.lostDevice&&renderer.device!==lostDevice));
  await visible(early,'after a loss while loading');
  const gone=await browser.newPage({reducedMotion:'reduce'});
  watch(gone);
  await gone.goto(url);
  await gone.waitForFunction(()=>document.body.dataset.ready);
  assert.equal(await gone.evaluate(()=>renderer.kind),'WebGPU');
  await gone.evaluate(()=>{GPU.prototype.requestAdapter=async()=>null;renderer.device.destroy()});
  await gone.waitForSelector('#failure');
  assert.match(await gone.locator('#failure').textContent(),/WebGL/);
  await gone.click('#retry');
  await gone.waitForURL(/[?&]renderer=gl/);
  await gone.waitForFunction(()=>document.body.dataset.ready);
  assert.equal(await gone.evaluate(()=>renderer.kind),'WebGL 2');
  const configureFailure=await browser.newPage({reducedMotion:'reduce'});
  watch(configureFailure);
  await configureFailure.addInitScript(()=>{
    if(new URLSearchParams(location.search).get('renderer')==='gl')return;
    const configure=GPUCanvasContext.prototype.configure,destroy=GPUDevice.prototype.destroy;
    window.configuredDevice=null;window.destroyedDevices=0;
    GPUCanvasContext.prototype.configure=function(options){
      configure.call(this,options);
      window.configuredDevice=options.device;
      throw Error('Test failure after claiming the WebGPU canvas');
    };
    GPUDevice.prototype.destroy=function(){
      if(this===window.configuredDevice)window.destroyedDevices++;
      return destroy.call(this);
    };
  });
  await configureFailure.goto(url);
  await configureFailure.waitForSelector('#failure');
  assert.match(await configureFailure.textContent('#failure'),/Reload to continue with the simpler WebGL scene/);
  assert.equal(await configureFailure.evaluate(()=>window.destroyedDevices),1);
  await configureFailure.click('#retry');
  await configureFailure.waitForURL(/[?&]renderer=gl/);
  await configureFailure.waitForFunction(()=>document.body.dataset.ready);
  assert.equal(await configureFailure.evaluate(()=>renderer.kind),'WebGL 2');
  await visible(configureFailure,'after a canvas configuration failure');
  const unavailable=await browser.newPage({reducedMotion:'reduce'});
  watch(unavailable);
  await unavailable.addInitScript(()=>{
    window.adapterRequests=0;
    Object.defineProperty(navigator,'gpu',{value:{async requestAdapter(){adapterRequests++;return null}}});
    delete window.VideoEncoder;
  });
  await unavailable.goto(url);
  await unavailable.waitForFunction(()=>document.body.dataset.ready);
  assert.equal(await unavailable.evaluate(()=>renderer.kind),'WebGL 2');
  await unavailable.evaluate(()=>{
    choose(5);step(1);
    const extension=renderer.gl.getExtension('WEBGL_lose_context');
    canvas.addEventListener('webglcontextlost',()=>setTimeout(()=>extension.restoreContext(),120),{once:true});
    extension.loseContext();
  });
  await unavailable.waitForFunction(()=>!byId('loader').hidden);
  await unavailable.waitForFunction(()=>document.body.dataset.ready);
  assert.deepEqual(await unavailable.evaluate(()=>[adapterRequests,renderer.kind,shot.id,paused,sceneTime]),[1,'WebGL 2',5,true,1/30]);
  // Switching the penguin must not replace the reason why Export is off.
  await unavailable.evaluate(()=>{byId('guest-toggle').click();byId('guest-toggle').click()});
  assert.match(await unavailable.textContent('#film-hint'),/^Video encoding is unavailable/);
  assert(await unavailable.evaluate(()=>byId('record').disabled));
  const fallback=await browser.newPage();
  await fallback.addInitScript(()=>{HTMLCanvasElement.prototype.getContext=()=>null;});
  await fallback.goto(url+'?renderer=gl');
  await fallback.waitForSelector('#failure');
  assert.match(await fallback.locator('#failure').textContent(),/WebGL 2/);
  assert.deepEqual(errors,[]);
  console.log('Touch drag, pinch, flight buttons, device loss, memory error, loss while loading, settled still views, clicks in Director, restored WebGL context and capability fallbacks passed');
}finally{await browser.close()}
