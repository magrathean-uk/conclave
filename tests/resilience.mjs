import {chromium} from 'playwright-core';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
const browser=await chromium.launch({channel:'chrome',headless:true});
try{
  const url=pathToFileURL(resolve('dist/index.html')).href;
  const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:2,hasTouch:true});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(url);
  await page.waitForFunction(()=>document.body.dataset.ready);
  await page.locator('#play').tap();
  const session=await page.context().newCDPSession(page);
  async function touch(type,points){
    await session.send('Input.dispatchTouchEvent',{type,touchPoints:points.map(([x,y],id)=>({x,y,id}))});
  }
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
  const fallback=await browser.newPage();
  await fallback.addInitScript(()=>{HTMLCanvasElement.prototype.getContext=()=>null;});
  await fallback.goto(url);
  await fallback.waitForSelector('#failure');
  assert.match(await fallback.locator('#failure p').textContent(),/WebGL 2/);
  console.log('Touch drag, pinch, restored context and no-WebGL fallback passed');
}finally{await browser.close()}
