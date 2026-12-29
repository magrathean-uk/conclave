// Exercise the actual camera UI, cancellation and the browser's MP4 download.
import {chromium,webkit} from 'playwright-core';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const name=process.argv[2]||'chrome';
// Follow the tables of both tracks to their chunks, as a player does.
function chunks(bytes){
  const boxes=(data,type)=>{
    const found=[];
    for(let at=0;at<data.length;){
      const size=data.readUInt32BE(at);
      assert(size>=8&&at+size<=data.length,'Broken box at '+at);
      if(data.toString('ascii',at+4,at+8)===type)found.push(data.subarray(at+8,at+size));
      at+=size;
    }
    return found;
  };
  const [media]=boxes(bytes,'mdat'),first=media.byteOffset-bytes.byteOffset;
  const tracks=boxes(boxes(bytes,'moov')[0],'trak').map(trak=>{
    const table=['mdia','minf','stbl'].reduce((data,type)=>boxes(data,type)[0],trak);
    const words=type=>{
      const [data]=boxes(table,type);
      return Array.from({length:data.length/4},(_,i)=>data.readUInt32BE(i*4));
    };
    const sizes=words('stsz').slice(3),runs=words('stsc').slice(2);
    let run=0,sample=0;
    const list=words('stco').slice(2).map((start,i)=>{
      while(runs[run+3]<=i+1)run+=3;
      const inside=sizes.slice(sample,sample+=runs[run+1]);
      return {start,end:start+inside.reduce((sum,v)=>sum+v,0)};
    });
    assert.equal(sample,sizes.length,'The chunks hold another number of samples');
    return list;
  });
  return {first,last:first+media.length,tracks};
}
// A report may show only the first line of a failure, so put both values there.
const same=(found,wanted,when)=>assert(found===wanted,when+': '+found+' · expected '+wanted);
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
  await page.evaluate(()=>{
    window.timesLeft=[];
    new MutationObserver(()=>timesLeft.push(byId('export-left').textContent.trim()))
      .observe(byId('export-left'),{childList:true,characterData:true,subtree:true});
  });
  const before=await page.evaluate(()=>JSON.stringify([paused,sceneTime,settings,mode,canvas.width,canvas.height]));
  await page.click('#record');
  await page.waitForFunction(()=>recording&&document.getElementById('progress').value>0);
  await page.click('#stop-export');
  await page.waitForFunction(()=>!recording);
  const restored=()=>page.evaluate(()=>JSON.stringify([paused,sceneTime,settings,mode,canvas.width,canvas.height]));
  same(await restored(),before,'After Cancel');
  await page.click('#settings');
  await page.evaluate(()=>{timesLeft=[]});
  const [download]=await Promise.all([page.waitForEvent('download',{timeout:90000}),page.click('#record')]);
  await page.waitForFunction(()=>!recording);
  assert(await page.evaluate(()=>timesLeft.some(Boolean)),'The export never says how long it will take');
  await download.saveAs('build/'+name+'-download.mp4');
  const bytes=readFileSync('build/'+name+'-download.mp4');
  assert(bytes.length>500000);
  same(bytes.toString('ascii',4,8),'ftyp','bytes.toString("ascii",4,8)');
  const line=await page.textContent('#figures');
  const comment=bytes.indexOf(Buffer.from([169,...Buffer.from('cmt')]));
  assert(comment>0&&comment<bytes.indexOf('mdat'),'The film has no comment');
  same(bytes.toString('utf8',comment+20,comment-4+bytes.readUInt32BE(comment-4)),line,'The comment of the film');
  for(const type of ['avcC','mp4a','moov','mdat'])assert(bytes.includes(Buffer.from(type)));
  same(bytes.readUInt32BE(bytes.indexOf('stsz')+12),6*30,'bytes.readUInt32BE(bytes.indexOf("stsz")+12)');
  assert(bytes.subarray(bytes.indexOf('esds'),bytes.indexOf('esds')+34).includes(Buffer.from([5,2,0x11,0x90])),
      'AAC-LC 48 kHz stereo AudioSpecificConfig');
  // Picture and sound alternate, and together they fill the media data.
  const {first,last,tracks}=chunks(bytes);
  same(tracks.length,2,'tracks.length');
  assert(tracks.every(track=>track.length>=6),'Chunks per track '+tracks.map(track=>track.length));
  const order=tracks.flat().sort((a,b)=>a.start-b.start);
  same(order[0].start,first,'order[0].start');
  same(order.at(-1).end,last,'order.at(-1).end');
  for(const [i,chunk] of order.slice(1).entries())assert.equal(chunk.start,order[i].end,'Gap or overlap before chunk '+(i+2));
  same(await restored(),before,'After the first film');
  // Play the saved file. Its header alone cannot show a black or frozen
  // picture, or a silent channel.
  const watch=(bytes,times)=>page.evaluate(async([data,times])=>{
    const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0));
    const url=URL.createObjectURL(new Blob([bytes],{type:'video/mp4'}));
    const video=document.createElement('video');
    video.muted=true;video.preload='auto';
    const wait=(event,action)=>new Promise((done,failed)=>{
      const timer=setTimeout(()=>failed(Error('No '+event+' event')),20000);
      video.addEventListener(event,()=>{clearTimeout(timer);done()},{once:true});
      video.onerror=()=>{clearTimeout(timer);failed(Error('Video error '+video.error?.message))};
      action();
    });
    try{
      await wait('loadeddata',()=>{video.src=url});
      const small=document.createElement('canvas');small.width=160;small.height=90;
      const g=small.getContext('2d',{willReadFrequently:true});
      const pictures=[];
      for(const time of times){
        await wait('seeked',()=>{video.currentTime=time});
        g.drawImage(video,0,0,160,90);
        pictures.push(g.getImageData(0,0,160,90).data.filter((v,i)=>i%4<3));
      }
      const [a,b]=pictures;
      const sound=await new OfflineAudioContext(2,48000,48000).decodeAudioData(bytes.buffer);
      const levels=Array.from({length:sound.numberOfChannels},(_,c)=>{
        const samples=sound.getChannelData(c);
        return Math.sqrt(samples.reduce((sum,v)=>sum+v*v,0)/samples.length);
      });
      return {width:video.videoWidth,height:video.videoHeight,duration:video.duration,sound:sound.duration,levels,
        peaks:pictures.map(p=>p.reduce((max,v)=>Math.max(max,v),0)),
        change:a.reduce((sum,v,i)=>sum+Math.abs(v-b[i]),0)/a.length};
    }finally{video.removeAttribute('src');video.load();URL.revokeObjectURL(url)}
  },[bytes.toString('base64'),times]);
  const film=await watch(bytes,[1,5]);
  console.log(name,'saved film',film);
  assert.deepEqual([film.width,film.height],[1920,1080]);
  assert(Math.abs(film.duration-6)<.1,'Film duration');
  assert(Math.abs(film.sound-6)<.15,'Sound duration '+film.sound);
  assert(film.peaks.every(v=>v>40),'Black frame');
  assert(film.change>.5,'Frozen picture');
  same(film.levels.length,2,'film.levels.length');
  assert(film.levels.every(v=>v>.0005),'Silent channel');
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
  same(edit.count,30,'edit.count');same(edit.calls.length,60,'edit.calls.length');
  for(let i=0;i<30;i++){
    const [a,b]=edit.calls.slice(i*2,i*2+2);
    assert(a[2]===1&&b[2]===2);
    same(a[1],i<4?9:10,'a[1]');
    same(a[1],b[1],'a[1]');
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
  same(visits.length,60,'visits.length');
  for(const [i,[id,t]] of visits.entries()){
    same(id,i<30?11:5,'id');
    assert(Math.abs(t-(i<30?16.8:72)-i%30/30)<1e-7);
  }
  // A lens chosen for the orbit camera stays out of a Director film.
  const lens=await page.evaluate(async()=>{
    recording=true;cancelAnimationFrame(pending);pending=0;
    const draw=renderer.draw,shots=[];
    renderer.draw=(t,shot,...rest)=>{
      shots.push('focal' in shot);
      return draw(t,shot,...rest);
    };
    try{
      settings.focal=50;
      await encodeMovie({width:1280,seconds:1,view:'director'});
      return {mode,shots};
    }finally{renderer.draw=draw;settings.focal=0;recording=false}
  });
  same(lens.mode,'orbit','lens.mode');
  assert(lens.shots.length>=60&&!lens.shots.includes(true),'Orbit lens in a Director film');
  // A saved path keeps a visit that is already under way.
  const guests=await page.evaluate(async()=>{
    recording=true;cancelAnimationFrame(pending);pending=0;
    const draw=renderer.draw,frames=[];
    try{
      for(const yaw of [0,.3]){
        draw(0,{id:0,yaw,pitch:0,zoom:1},1,48);
        cinema.add(renderer.state(),0);
      }
      visitStart=10;sceneTime=14.5;
      renderer.draw=(t,shot,blend,quality,sample)=>{
        if(sample===1)frames.push([shot.id,shot.guest]);
        return draw(t,shot,blend,quality,sample);
      };
      await encodeMovie({width:1280,seconds:1,view:'path'});
      // A Current view film can also start just before he is due.
      sceneTime=9.5;
      await encodeMovie({width:1280,seconds:1,view:'current',start:sceneTime});
      return frames;
    }finally{
      renderer.draw=draw;visitStart=null;
      while(cinema.count)cinema.remove();
      recording=false;
    }
  });
  same(guests.length,60,'guests.length');
  for(const [i,[id,t]] of guests.splice(30).entries()){
    same(id,5,'id');
    if(i===15)continue; // Rounding decides this frame.
    assert(i<15?t===undefined:Math.abs(t+.5-i/30)<1e-7,'Late visit at frame '+i);
  }
  for(const [i,[id,t]] of guests.entries()){
    same(id,10,'id');
    assert(Math.abs(t-4.5-i/30)<1e-7,'Visit clock at frame '+i);
  }
  // The direct exports above leave the canvas at the film size.
  await page.evaluate(()=>{resize();redraw()});
  const live=await restored();
  const hint=()=>page.textContent('#film-hint');
  const normal=await hint();
  // Replace one support check, and always put the browser's own back.
  const unsupported=async(encoder,run)=>{
    await page.evaluate(encoder=>{
      window.supportCheck=globalThis[encoder].isConfigSupported;
      globalThis[encoder].isConfigSupported=async()=>({supported:false});
    },encoder);
    try{await run()}
    finally{
      await page.evaluate(encoder=>{
        globalThis[encoder].isConfigSupported=window.supportCheck;delete window.supportCheck;
      },encoder);
    }
  };
  const save=async()=>{
    await Promise.all([page.waitForEvent('download',{timeout:90000}),page.click('#record')]);
    await page.waitForFunction(()=>!recording);
    same(await restored(),live,'After a saved film');
  };
  await page.click('#settings');
  await unsupported('VideoEncoder',async()=>{
    await page.click('#record');
    await page.waitForFunction(()=>!recording);
    same(await hint(),'H.264 unavailable at this size. Try a smaller resolution.','Hint');
    same(await restored(),live,'Without video support');
  });
  // The panel stays open after a failure.
  await save();
  same(await hint(),normal,'Old message after a good export');
  await page.click('#settings');
  await unsupported('AudioEncoder',async()=>{
    await save();
    same(await hint(),'Film saved without sound. This browser cannot encode AAC audio.','Hint');
    same(await page.textContent('#export-label'),'Film ready · no sound in this browser','page.textContent("#export-label")');
    const stereo=await page.evaluate(async()=>{
      recording=true;cancelAnimationFrame(pending);pending=0;
      try{return (await encodeMovie({width:1280,seconds:1,view:'director'})).stereo}
      finally{recording=false;resize();redraw()}
    });
    same(stereo,false,'stereo');
    // Switching the penguin rewrites the line, which must not promise sound.
    await page.evaluate(()=>{byId('guest-toggle').click();byId('guest-toggle').click()});
    same(await hint(),'30 fps · No sound in this browser · Full sequence takes 56 s','Hint');
  });
  const small=async shape=>{
    await page.selectOption('#movie-shape',shape);
    await page.evaluate(()=>{
      for(const [id,value] of [['movie-size','1280'],['movie-time','1']])
        if(![...byId(id).options].some(option=>option.value===value))byId(id).add(new Option(value,value));
    });
    await page.selectOption('#movie-size','1280');
    await page.selectOption('#movie-time','1');
  };
  let lateDownloads=0;
  const countLateDownload=()=>lateDownloads++;
  page.on('download',countLateDownload);
  for(const [phase,escape] of [['audio support',false],['video support',true],['video flush',false],['mix',true],['audio flush',false]]){
    await page.click('#settings');
    await small('wide');
    await page.evaluate(phase=>{
      const undo=[];
      function patch(target,name,replacement){
        const original=target[name];
        target[name]=replacement;
        undo.push(()=>{target[name]=original});
      }
      window.stall={waiting:false,drawn:0,videoChecks:0,reset:()=>undo.forEach(restore=>restore())};
      const hold=()=>new Promise(done=>{stall.waiting=true;stall.answer=done});
      const draw=renderer.draw;
      patch(renderer,'draw',(...args)=>{if(recording)stall.drawn++;return draw(...args)});
      const support=VideoEncoder.isConfigSupported;
      patch(VideoEncoder,'isConfigSupported',config=>{
        stall.videoChecks++;
        return phase==='video support'?hold():support.call(VideoEncoder,config);
      });
      if(phase==='audio support')patch(AudioEncoder,'isConfigSupported',hold);
      if(phase==='mix')patch(window,'renderScore',hold);
      if(phase.endsWith('flush'))patch((phase==='video flush'?VideoEncoder:AudioEncoder).prototype,'flush',function(){
        stall.encoder=this;
        return hold();
      });
    },phase);
    await page.click('#record');
    await page.waitForFunction(()=>stall.waiting);
    if(escape)await page.keyboard.press('Escape');
    else await page.click('#stop-export');
    await page.waitForFunction(()=>!recording,null,{timeout:3000});
    same(await restored(),live,'After cancellation during '+phase);
    assert(await page.evaluate(()=>byId('notice').textContent==='Export cancelled'&&!document.querySelector('[inert]')));
    if(phase.endsWith('support'))assert.equal(await page.evaluate(()=>stall.drawn),0);
    if(phase.endsWith('flush'))assert.equal(await page.evaluate(()=>stall.encoder.state),'closed');
    await page.evaluate(()=>{stall.answer({supported:true})});
    await page.evaluate(()=>new Promise(requestAnimationFrame));
    if(phase==='audio support')assert.equal(await page.evaluate(()=>stall.videoChecks),0);
    assert.equal(lateDownloads,0,'A late reply caused a download after '+phase);
    await page.evaluate(()=>{stall.reset();delete window.stall});
  }
  page.off('download',countLateDownload);
  // Only the overlay takes the keyboard during an export. Escape cancels it.
  await page.click('#settings');
  await page.click('#record');
  await page.waitForFunction(()=>recording&&document.getElementById('progress').value>0);
  assert(await page.evaluate(()=>document.activeElement.id==='stop-export'&&
    [...document.querySelector('main').children].every(el=>el.inert===(el.id!=='rendering'))),'Controls within reach');
  await page.keyboard.press('Escape');
  await page.waitForFunction(()=>!recording);
  assert(await page.evaluate(()=>document.getElementById('progress').value<1),'Escape did not cancel');
  same(await restored(),live,'After the failing exports');
  same(await hint(),normal,'Hint');
  assert(await page.evaluate(()=>document.activeElement.id==='settings'&&!document.querySelector('[inert]')),
      'Controls still blocked');
  // A second of upright film. Choose the shape first, because it can bring its
  // own size and duration. The two small choices exist only here.
  await page.click('#settings');
  await small('upright');
  const [clip]=await Promise.all([page.waitForEvent('download',{timeout:90000}),page.click('#record')]);
  await page.waitForFunction(()=>!recording);
  same(await restored(),live,'After the upright film');
  const upright=await watch(readFileSync(await clip.path()),[.2,.8]);
  console.log(name,'upright film',upright);
  assert.equal(upright.width*16,upright.height*9,'Upright shape '+upright.width+' × '+upright.height);
  assert(upright.height<=1280&&Math.abs(upright.duration-1)<.1);
  assert(upright.peaks.every(v=>v>40),'Black upright frame');
  // Lose the device between two frames. The player must say so, recover and
  // export again. The wait lets the player hear of the loss first.
  await page.click('#settings');
  await small('wide');
  await page.evaluate(()=>{
    const engine=renderer,{device,settle}=engine;
    let calls=0;
    engine.settle=async()=>{
      if(++calls===3){device.destroy();await device.lost;return}
      return settle();
    };
    window.lostDevice=device;
  });
  await page.click('#record');
  await page.waitForFunction(()=>!recording);
  same(await hint(),'Rendering interrupted.','Hint');
  await page.waitForFunction(()=>renderer?.device&&renderer.device!==lostDevice&&document.body.dataset.ready||!byId('failure').hidden,null,{timeout:30000});
  assert(await page.locator('#failure').isHidden(),'No recovery: '+await page.textContent('#failure code'));
  same(await restored(),live,'After a device loss');
  // The panel stays open after a failure.
  await save();
  same(await hint(),normal,'Old message after a loss');
  assert.equal(errors.join(' · '),'','Errors in the page: '+errors.join(' · '));
  console.log(name,'MP4 saved, 180 frames, stereo track, upright film, cancellation, device loss and restored view passed');
}finally{await browser.close()}
