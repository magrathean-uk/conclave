// Run a native UHD playback check on a loopback-only copy of the player.
// The added diagnostic script observes the production requestAnimationFrame
// loop. Frame times include missed callbacks, and no video encoder runs here.
// The full edit must reach 30 fps, a p95 below 33.4 ms and at most 12 gaps over
// 50 ms. CHECKS.md records 55.9 fps, 20.7 ms and 3 gaps in Chrome, and 56.6 fps,
// 26 ms and 7 gaps in Safari. PACING_LIMITS=0 skips these on slower machines.
// SCALE=1620/2160 plays at that internal scale and SCALE=auto lets the player
// choose. START and SECONDS play one stretch of Director. These runs leave out
// the pictures, and a stretch also the limits, the orbit and the portrait.
import {chromium,webkit} from 'playwright-core';
import {createServer} from 'node:http';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {execFile} from 'node:child_process';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';

const name=process.argv[2]||'chrome';
assert(['chrome','webkit','safari'].includes(name));
const [part,whole=1]=(process.env.SCALE||'1').split('/').map(Number);
const scale=process.env.SCALE==='auto'?'auto':part/whole;
assert(scale==='auto'||scale>0&&scale<=1,'SCALE is auto or a fraction such as 1620/2160');
const stretch=!!(process.env.START||process.env.SECONDS);
const start=Number(process.env.START||0),seconds=Number(process.env.SECONDS||Math.max(1,56-start));
assert(start>=0&&seconds>=1&&seconds<=120,'START and SECONDS are seconds of Director, at most 120 at a time');
const lines=scale==='auto'?'auto':Math.round(2160*scale);
const folder='build/pacing/'+name+(scale===1?'':'-'+lines)+(stretch?'-from-'+start:'');
mkdirSync(folder,{recursive:true});
const imagesOnly=process.env.IMAGES_ONLY==='1';
assert(!imagesOnly||scale===1&&!stretch,'IMAGES_ONLY goes without SCALE, START and SECONDS');
const portPath='/'+randomUUID()+'/';
async function exercise({imagesOnly,scale,stretch,start:from,seconds}){
  const nextFrame=()=>new Promise(requestAnimationFrame);
  const post=(label,data)=>parent.saveRun(label,data);
  const stop=performance.now()+45000;
  while(!document.body.dataset.ready){
    if(performance.now()>stop||!byId('failure').hidden)throw Error(byId('failure').innerText||'Loading timed out');
    await new Promise(resolve=>setTimeout(resolve,50));
  }
  if(renderer.kind!=='WebGPU')throw Error('The test needs WebGPU');
  recording=true;cancelAnimationFrame(pending);pending=0;
  quality.value=scale==='auto'?'auto':'2160';clean=true;panel.hidden=true;rate=1;update();
  const welcome=byId('welcome');if(welcome)welcome.hidden=true;
  Object.assign(settings,{weather:3,since:-40,snow:1,wet:0,breeze:1,penguin:true});
  // Fix the backing size independently of display density and window chrome.
  if(scale==='auto'){
    // Here the player measures the page itself, so give it the same size.
    Object.assign(canvas.style,{width:'1920px',height:'1080px'});
    Object.defineProperty(window,'devicePixelRatio',{value:2,configurable:true});
    calibration=true;recording=false;resize();recording=true;
  }else renderer.resize(3840,2160,scale);
  const data={ua:navigator.userAgent,internal:renderer.internal,reduced:reduced.matches,
    output:[canvas.width,canvas.height],backend:renderer.kind,shots:{},pacing:{}};
  await post('phase','ready');
  if(!imagesOnly){
    for(const [label,start,duration] of [['director',from,seconds],...stretch?[]:[['orbit',2,6],['portrait',21,6]]]){
      await post('phase',label);
      const timeline=[],scene=[],sizes=[],edits=new Set();
      const draw=renderer.draw;
      const run=new Promise((resolve,reject)=>{
        renderer.draw=(t,view,blend,quality)=>{
          try{
            if(document.hidden)throw Error('Page hidden during playback');
            const now=performance.now();
            if(label==='director')edits.add(view.edit);
            draw(t,view,blend,quality);
            timeline.push(now);scene.push(t);
            if(renderer.internal[1]!==sizes.at(-1)?.[1])sizes.push([+t.toFixed(2),renderer.internal[1]]);
            if(label==='orbit'){
              shot.yaw=1.28*Math.sin((t-start)*1.17);
              shot.pitch=.16+.08*Math.cos((t-start)*1.43);
            }
            if(t>=start+duration){
              recording=true;renderer.draw=draw;resolve();
            }
          }catch(e){recording=true;renderer.draw=draw;reject(e)}
        };
      });
      sceneTime=start;prev=0;paused=false;recording=false;mode=label==='director'?'director':'orbit';
      Object.assign(shot,{id:label==='portrait'?5:0,portrait:label==='portrait'?1:0,yaw:0,pitch:0,zoom:1});
      moveUntil=label==='orbit'?performance.now()+7000:0;
      cinema.start(label==='director'?0:start);snap=true;resetMeter();renderer.reset();request();
      await run;await renderer.settle();
      data.pacing[label]={timeline,scene,sizes,internal:renderer.internal,edits:edits.size};
      if(renderer.errors.length)throw Error(renderer.errors[0]);
      if(label==='director'&&!stretch&&edits.size!==16)throw Error('A director shot was skipped');
    }
  }
  if(stretch||scale!==1){await post('report',JSON.stringify(data));return}
  await post('phase','matched views');
  const ctx=canvas.getContext('webgpu');
  const device=renderer.device,format=navigator.gpu.getPreferredCanvasFormat();
  ctx.configure({device,format,alphaMode:'opaque',usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.COPY_SRC});
  const picture=document.createElement('canvas');
  const width=picture.width=3840,height=picture.height=2160;
  const paint=picture.getContext('2d');
  const buffer=device.createBuffer({size:width*height*4,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ});
  async function capture(label,time,scale,weather){
    renderer.resize(width,height,scale);renderer.reset();
    Object.assign(settings,{weather,snow:weather===3?1:0,wet:weather===1?.82:0});
    for(let i=0;i<10;i++){
      const t=time-(9-i)/30;
      const view=label==='fire'?{id:1,pose:{eye:[0,4.4,1.15],aim:[0,0,0],lens:.634,focus:4.2}}:
        cinema.evaluate(t,'director',1/30,renderer.engine,0);
      renderer.draw(t,view,1,48);
      if(i%3===2)await renderer.settle();
    }
    const encoder=device.createCommandEncoder();
    encoder.copyTextureToBuffer({texture:ctx.getCurrentTexture()},{buffer,bytesPerRow:width*4},[width,height]);
    device.queue.submit([encoder.finish()]);
    await buffer.mapAsync(GPUMapMode.READ);
    const pixels=new Uint8ClampedArray(buffer.getMappedRange()).slice();
    buffer.unmap();
    if(format.startsWith('bgra'))for(let k=0;k<pixels.length;k+=4){
      const b=pixels[k];pixels[k]=pixels[k+2];pixels[k+2]=b;
    }
    let sum=0;for(let k=1;k<pixels.length;k+=4)sum+=pixels[k];
    const green=sum/(width*height);
    if(!(green>8&&green<245))throw Error('Missing picture');
    paint.putImageData(new ImageData(pixels,width,height),0,0);
    const blob=await new Promise(r=>picture.toBlob(r,'image/jpeg',.968));
    const key=[label,weather,renderer.internal[1]].join('-');
    data.shots[key]={green:+green.toFixed(3),bytes:blob.size};
    await post(key+'.jpg',blob);
  }
  for(const [label,t] of [['wide',2.8],['hands',12.2],['sam',23.66],['guest',52.8]]){
    for(const scale of [1,.75])await capture(label,t,scale,3);
    await nextFrame();
  }
  for(const weather of [0,1,3])await capture('fire',2.6,1,weather);
  buffer.destroy();
  if(renderer.errors.length)throw Error(renderer.errors[0]);
  await post('report',JSON.stringify(data));
}
const index=readFileSync('dist/index.html','utf8').replace('</body>',()=>
  '<script>('+exercise.toString()+')('+JSON.stringify({imagesOnly,scale,stretch,start,seconds})+').catch(e=>parent.saveRun("report",JSON.stringify({error:String(e),stack:e.stack?.slice(0,350)})))</script></body>');
const parentPage='<!doctype html><title>Conclave · 4K check</title><style>body{margin:0;background:#0c1016;color:white;font:18px system-ui}iframe{width:100vw;height:100dvh;border:0;display:block}</style><script>window.saveRun=async (name,body)=>{const r=await fetch(name,{method:"POST",body});if(!r.ok)throw Error("Failed to save "+name);if(name==="report"){document.body.textContent="The Conclave · Playback check finished.";window.close()}}</script><iframe src="player?renderer=gpu"></iframe>';
let done;
const report=new Promise(resolve=>done=resolve);
const server=createServer(async(req,res)=>{
  const end=(code,mime,body)=>{res.writeHead(code,{'Content-Type':mime,'Cache-Control':'no-store'});res.end(body)};
  if(!req.url.startsWith(portPath))return end(404,'text/plain','');
  const path=req.url.slice(portPath.length);
  if(path===''||path==='player?renderer=gpu')return end(200,'text/html;charset=utf-8',path?index:parentPage);
  if(req.method!=='POST'||!/^(report|phase|[a-z]+-[031]-[0-9]+\.jpg)$/.test(path))return end(404,'text/plain','');
  const parts=[];let size=0;
  for await(const b of req){
    if((size+=b.length)>19000000)return end(413,'text/plain','');
    parts.push(b);
  }
  const data=Buffer.concat(parts);
  if(path==='phase')console.log(name,data.toString().slice(0,100));
  else if(path==='report')done(JSON.parse(data.toString()));
  else writeFileSync(folder+'/'+path,data);
  end(200,'text/plain','OK');
});
server.listen(0,'127.0.0.1');await once(server,'listening');
const url='http://127.0.0.1:'+server.address().port+portPath;
let browser;
const timer=setTimeout(()=>done({error:'Playback session timed out'}),205000);
try{
  if(name==='safari')execFile('open',['-g','-a','Safari',url],e=>{if(e)done({error:e.message})});
  else{
    browser=await (name==='webkit'?webkit:chromium).launch({headless:true,...name==='chrome'?{channel:'chrome'}:{}});
    const tab=await browser.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:2});
    tab.on('pageerror',e=>console.log(e.message.slice(0,220)));
    await tab.goto(url);
  }
  const result=await report;
  if(result.error)throw Error(JSON.stringify(result));
  // Analyse each independent sequence outside the page. Keep raw timestamps
  // for replay and reject a clock that runs backwards or a run cut short.
  for(const [label,measurement] of Object.entries(result.pacing)){
    const {timeline,scene}=measurement;
    assert(timeline.length>2&&timeline.every(Number.isFinite));
    writeFileSync(folder+'/'+label+'-times.json',JSON.stringify(timeline)+'\n');
    delete measurement.timeline;delete measurement.scene;
    const span=timeline.at(-1)-timeline[0];
    const delta=[];
    for(let i=1;i<timeline.length;i++)delta.push(timeline[i]-timeline[i-1]);
    assert(delta.every(ms=>ms>=0));
    assert(span>=(label==='director'?seconds:6)*1000-100);
    // Name the longest gap with the scene time at which it ended.
    const longest=delta.reduce((best,ms,i)=>ms>delta[best]?i:best,0);
    measurement.longest={ms:+delta[longest].toFixed(2),scene:+scene[longest+1].toFixed(3)};
    delta.sort((a,b)=>a-b);
    const pct=p=>+delta[Math.floor((delta.length-1)*p)].toFixed(2);
    Object.assign(measurement,{fps:+(delta.length*1000/span).toFixed(2),frames:timeline.length,
      seconds:+(span/1000).toFixed(3),p50:pct(.5),p95:pct(.95),p99:pct(.99),
      over50:delta.filter(ms=>ms>50).length});
  }
  writeFileSync(folder+(imagesOnly?'/images':'/report')+'.json',JSON.stringify(result,null,2)+'\n');
  console.log(name,'scale',scale,result.ua,result.output);
  console.dir(result.pacing,{depth:null});
  assert.deepEqual(result.output,[3840,2160]);
  assert.equal(Object.keys(result.shots).length,stretch||scale!==1?0:11);
  if(scale!=='auto')for(const p of [result,...Object.values(result.pacing)])
    assert.deepEqual(p.internal,[3840,2160].map(v=>Math.round(v*scale)));
  if(!imagesOnly&&!stretch){
    if(process.env.PACING_LIMITS==='0')console.log('Skipped the frame rate, p95 and gap limits (PACING_LIMITS=0)');
    else{
      assert.equal(result.reduced,false,'Timed with reduced motion, which leaves out the motion blur');
      const {fps,p95,over50}=result.pacing.director;
      assert(fps>=30,'Full edit too slow, fps '+fps);
      assert(p95<33.4,'Full edit misses the 30 fps budget too often, p95 in ms '+p95);
      assert(over50<=12,'Full edit stutters, gaps over 50 ms '+over50);
    }
  }
}finally{
  clearTimeout(timer);await browser?.close();server.close();server.closeIdleConnections();
}
