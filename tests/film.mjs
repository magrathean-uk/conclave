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
        renderer.draw(i/30,{id:0,yaw:i*.018,pitch:0,zoom:1},1,48);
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
  assert.equal(bytes.readUInt32BE(bytes.indexOf('stsz')+12),6*30);
  assert(bytes.subarray(bytes.indexOf('esds'),bytes.indexOf('esds')+34).includes(Buffer.from([5,2,0x11,0x90])),
      'AAC-LC 48 kHz stereo AudioSpecificConfig');
  assert.equal(await restored(),before);
  // Check all edits, including the two consecutive wide shots, with no
  // reliance on a playback delta. Capture "Current" across a real guest
  // camera cut, with the shutter interval enabled.
  await page.emulateMedia({reducedMotion:'no-preference'});
  // The browser can apply its new media preference on the next paint.
  await page.waitForFunction(()=>!reduced.matches);
  const edit=await page.evaluate(async()=>{
    const cuts=[];
    for(let i=0;i<1680;i++){
      const shot=cinema.evaluate(i/30,'director',0,renderer.engine,0);
      if(shot.edit===cuts.length)cuts.push(i);
    }
    recording=true;cancelAnimationFrame(pending);pending=0;
    mode='ending';sceneTime=2.326;cinema.start(0);settings.motion=.5;
    const draw=renderer.draw;
    const calls=[];
    renderer.draw=(t,shot,blend,quality,sample)=>{
      if(sample)calls.push([t,shot.edit,sample]);
      return draw(t,shot,blend,quality,sample);
    };
    try{
      const result=await encodeMovie({width:1280,seconds:1,view:'current',start:sceneTime});
      return {cuts,calls,count:result.frames};
    }finally{
      renderer.draw=draw;recording=false;
    }
  });
  assert.deepEqual(edit.cuts,[0,168,282,399,513,633,750,867,1026,1170,1243,1344,1434,1505,1566,1653]);
  assert.equal(edit.count,30);assert.equal(edit.calls.length,60);
  for(let i=0;i<30;i++){
    const [a,b]=edit.calls.slice(i*2,i*2+2);
    assert(a[2]===1&&b[2]===2);
    assert.equal(a[1],i<4?9:10);
    assert.equal(a[1],b[1]);
    if(i===3)assert.equal(a[0],b[0],'Shutter straddled the cut');
    else assert(Math.abs(b[0]-a[0]-.5/(30*Math.sqrt(3)))<1e-9,
                'Incorrect shutter at frame '+i+' '+JSON.stringify([a,b]));
  }
  // A current-view export may cross the old stop time or start much
  // later with another camera. The guest moves in both cases.
  const visits=await page.evaluate(async()=>{
    recording=true;cancelAnimationFrame(pending);pending=0;
    const draw=renderer.draw,frames=[];
    renderer.draw=(t,shot,blend,quality,sample)=>{
      if(sample===1)frames.push([shot.id,shot.guest]);
      return draw(t,shot,blend,quality,sample);
    };
    try{
      visitStart=0;
      for(const start of [16.8,72]){
        sceneTime=start;
        if(start===72)choose(5);
        await encodeMovie({width:1280,seconds:1,view:'current',start});
      }
      return frames;
    }finally{renderer.draw=draw;recording=false}
  });
  assert.equal(visits.length,60);
  for(const [i,[id,t]] of visits.entries()){
    assert.equal(id,i<30?11:5);
    assert(Math.abs(t-(i<30?16.8:72)-i%30/30)<1e-7);
  }
  assert.deepEqual(errors,[]);
  console.log(name,'MP4 saved, 180 frames, stereo track, cancellation and restored view passed');
}finally{await browser.close()}
