// Exercise the actual camera UI, cancellation and the browser's MP4 download.
import {chromium,webkit} from 'playwright-core';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const name=process.argv[2]||'chrome';
const browser=await ({chrome:chromium,webkit}[name]).launch({headless:true,...name==='chrome'?{channel:'chrome'}:{}});
try{
  const page=await browser.newPage({acceptDownloads:true,reducedMotion:'reduce',viewport:{width:1120,height:720}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  await page.goto(pathToFileURL(resolve('dist/index.html')).href+'?renderer=gpu');
  await page.waitForFunction(()=>document.body.dataset.ready);
  const state=await page.evaluate(async()=>{
    recording=true;cancelAnimationFrame(pending);pending=0;
    // Draw the same short sequence from two clean starts. History and fluid
    // ping-pong buffers must not leak across independent renders.
    const capture=async()=>{
      renderer.reset();
      for(let i=0;i<13;i++){
        renderer.draw(i/24,{id:0,yaw:i*.018,pitch:0,zoom:1},1,48);
        if(i%3===2)await renderer.settle();
      }
      return canvas.toDataURL();
    };
    const a=await capture(),b=await capture();
    renderer.reset();recording=false;redraw();
    return {equal:a===b,size:a.length};
  });
  console.log(name,'same-device replay',state);
  assert(state.size>150000);
  assert(state.equal,'Matching frames after reset');
  await page.click('#settings');
  await page.click('[data-weather="1"]');
  await page.click('[data-tab="film-options"]');
  await page.selectOption('#movie-size','1920');
  await page.selectOption('#movie-time','6');
  const before=await page.evaluate(()=>JSON.stringify([paused,sceneTime,settings,mode,canvas.width,canvas.height]));
  await page.click('#record');
  await page.waitForFunction(()=>recording&&document.getElementById('progress').value>0);
  await page.click('#stop-export');
  await page.waitForFunction(()=>!recording);
  const restored=()=>page.evaluate(()=>JSON.stringify([paused,sceneTime,settings,mode,canvas.width,canvas.height]));
  assert.equal(await restored(),before);
  await page.click('#settings');
  const [download]=await Promise.all([page.waitForEvent('download',{timeout:90000}),page.click('#record')]);
  await page.waitForFunction(()=>!recording);
  await download.saveAs('build/'+name+'-download.mp4');
  const bytes=readFileSync('build/'+name+'-download.mp4');
  assert(bytes.length>500000);
  assert.equal(bytes.toString('ascii',4,8),'ftyp');
  for(const type of ['avcC','mp4a','moov','mdat'])assert(bytes.includes(Buffer.from(type)));
  assert.equal(bytes.readUInt32BE(bytes.indexOf('stsz')+12),6*24);
  assert(bytes.subarray(bytes.indexOf('esds'),bytes.indexOf('esds')+34).includes(Buffer.from([5,2,0x11,0x90])),
      'AAC-LC 48 kHz stereo AudioSpecificConfig');
  assert.equal(await restored(),before);
  assert.deepEqual(errors,[]);
  console.log(name,'MP4 saved, 144 frames, stereo track, cancellation and restored view passed');
}finally{await browser.close()}
