// Render both editions at the exact same scene times. Slow motion
// actually evaluates 120 poses per second. Lens blur is off in both players.
import {chromium} from 'playwright-core';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {createServer} from 'node:http';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {basename,dirname} from 'node:path';
import assert from 'node:assert/strict';
import {requireCurrentBuild} from './inputs.mjs';
const [, ,before,output='build/motion-study.mp4']=process.argv;
assert(before&&!existsSync(output),'Pass the previous standalone player and a new output filename');
assert(existsSync(dirname(output)),'No folder '+dirname(output));
requireCurrentBuild();
const root='/'+randomUUID()+'/';
const files=['before','after'].map((key,i)=>readFileSync(i?'dist/index.html':before));
const server=createServer((req,res)=>{
  const index=['before','after'].indexOf(req.url.slice(root.length));
  if(!req.url.startsWith(root)||(req.url!==root&&index<0)){res.writeHead(404);res.end();return}
  res.writeHead(200,{'Content-Type':'text/html;charset=utf-8','Cache-Control':'no-store'});
  res.end(index<0?'<link rel="icon" href="data:,"><iframe src="before"></iframe><iframe src="after"></iframe>':files[index]);
});
server.listen(0,'127.0.0.1');await once(server,'listening');
let browser;
try{
  browser=await chromium.launch({channel:'chrome',headless:true});
  const page=await browser.newPage({viewport:{width:1200,height:750},reducedMotion:'reduce'});
  page.on('console',m=>{if(m.type()==='log')console.log(m.text().slice(0,120))});
  page.on('pageerror',e=>console.error(e.message.slice(0,280)));
  await page.goto('http://127.0.0.1:'+server.address().port+root);
  const windows=page.frames().slice(1);
  assert.equal(windows.length,2);
  for(const frame of windows){
    await frame.waitForFunction(()=>document.body.dataset.ready||!document.querySelector('#failure').hidden);
    await frame.evaluate(()=>{
      if(!document.body.dataset.ready||renderer.kind!=='WebGPU')throw Error('WebGPU required');
      recording=true;cancelAnimationFrame(pending);pending=0;
      Object.assign(settings,{motion:0,weather:3,snow:1,since:-40,noTAA:true,aperture:0});
      renderer.resize(1440,1368);
      window.stepPose=(t,id,first)=>{
        if(first)renderer.reset();
        const shot=id===11?cinema.evaluate(t,'director',1/120,renderer.engine,0):
          {id,yaw:0,pitch:0,zoom:1,portrait:0};
        if(shot.followGuest){
          // The visit camera sets its own aperture in older players. The same
          // view as a fixed pose does not.
          const e=renderer.engine;
          e.guestCue(shot.guest,settings.breeze);
          const state=new Float32Array(e.memory.buffer,e.frame(t),40);
          e.guestCamera(1440/1368);
          shot.followGuest=false;
          shot.pose={eye:[...state.subarray(30,33)],aim:[...state.subarray(33,36)],lens:state[36],focus:0};
        }
        renderer.draw(t,{...shot,still:true},1,60);
        if(renderer.errors.length)throw Error(renderer.errors[0]);
        return canvas;
      };
      window.drain=()=>renderer.settle();
    });
  }
  // Older players carry no version, so fall back to the file name.
  const labels=await Promise.all(windows.map((frame,i)=>frame.evaluate(name=>
    document.querySelector('meta[name=version]')?.content||name,basename(i?'dist/index.html':before,'.html'))));
  const report=await page.evaluate(async labels=>{
    const [old,next]=Array.from(document.querySelectorAll('iframe'),f=>f.contentWindow);
    const cuts=[
      [2,0,162],[3,5.4,105],[4,8.9,78],[5,11.5,120],[6,15.5,165],[11,50,150],
      [2,3.25,180,4],[5,11.35,150,4],[4,18.9,150,4],[11,50.55,210,4]
    ];
    const names={2:'Elon Musk',3:'Mark Zuckerberg',4:'Jensen Huang',5:'Sam Altman',6:'Dario Amodei',11:'The shoulder landing'};
    const count=cuts.reduce((n,c)=>n+c[2],0);
    const width=1920,height=1080,fps=30;
    const panel=document.createElement('canvas');
    panel.width=width;panel.height=height;
    const ctx=panel.getContext('2d',{alpha:false});
    ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
    const track=next.outputTrack();
    const encoder=new VideoEncoder({output:track.output,error:track.errorHandler});
    encoder.configure({codec:'avc1.64002a',width,height,framerate:fps,bitrate:22000000,
      avc:{format:'avc'},latencyMode:'quality'});
    const white='#f7f1df',ink='#0c1119',gold='#f3cc82',muted='#afbdce';
    const box=(x,y,w,h,c)=>{ctx.fillStyle=c;ctx.fillRect(x,y,w,h)};
    const text=(label,x,y,colour=white,font='500 26px Helvetica Neue',align='left')=>{
      ctx.textAlign=align;ctx.font=font;ctx.fillStyle=colour;ctx.fillText(label,x,y);
    };
    let i=0;
    for(const [id,start,n,slow=1] of cuts){
      console.log(names[id],start,slow);
      for(let k=0;k<n;k++,i++){
        const t=start+k/(fps*slow);
        box(0,0,width,height,ink);
        ctx.drawImage(old.stepPose(t,id,k===0),0,87,960,912);
        ctx.drawImage(next.stepPose(t,id,k===0),960,87,960,912);
        box(959,87,2,912,ink);
        text('THE CONCLAVE',38,51,gold,'600 23px Helvetica Neue');
        box(267,26,1,32,'#5e6470');
        text(names[id],302,54,white,'36px Georgia');
        text('Motion blur off',1390,52,muted,'25px Helvetica Neue','right');
        text(slow===1?'Normal speed':'Quarter speed',1643,52,gold,'500 26px Helvetica Neue','right');
        text(t.toFixed(3)+' s',1882,52,white,'25px Menlo','right');
        text('Before',38,1048,white);
        text(labels[0],140,1048,muted,'600 25px Menlo');
        text('Revised',998,1048,white);
        text(labels[1],1110,1048,gold,'600 25px Menlo');
        box(0,1075,width,5,'#232f3e');
        box(0,1075,Math.round(width*(i+1)/count),5,gold);
        const timestamp=Math.round(i*1e6/fps);
        const frame=new VideoFrame(panel,{timestamp,duration:Math.round((i+1)*1e6/fps)-timestamp});
        try{encoder.encode(frame,{keyFrame:!k||i%60===0})}finally{frame.close()}
        if(i%4===3)await Promise.all([old.drain(),next.drain()]);
        while(encoder.encodeQueueSize>10)await new Promise(r=>setTimeout(r,4));
        if(track.error)throw track.error;
      }
    }
    await encoder.flush();encoder.close();
    if(track.samples.length!==count)throw Error('Dropped frames');
    window.study=next.movieFile(track,{samples:[]},width,height,fps,count/fps,
      next.document.getElementById('figures').textContent);
    return {bytes:study.size,frames:count,seconds:count/fps};
  },labels);
  const parts=[];
  for(let i=0;i<report.bytes;i+=768*1024){
    const b64=await page.evaluate(async n=>new Uint8Array(await study.slice(n,n+768*1024).arrayBuffer()).toBase64(),i);
    parts.push(Buffer.from(b64,'base64'));
  }
  const bytes=Buffer.concat(parts);assert.equal(bytes.length,report.bytes);
  writeFileSync(output,bytes,{flag:'wx'});console.log(report);
}finally{await browser?.close();server.close()}
