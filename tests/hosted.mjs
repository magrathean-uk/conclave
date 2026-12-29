// Standalone browser acceptance check. A parent page opens the unmodified site
// in an iframe and runs scripted UI actions against that document only.
import {createServer} from 'node:http';
import {readFileSync,writeFileSync,existsSync,readdirSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import {chromium,webkit} from 'playwright-core';
import {requireCurrentBuild} from '../tools/inputs.mjs';
const kind=process.argv[2]||'chrome';
const trace=process.env.TRACE==='1';
const width=Number(process.env.EXPORT_WIDTH||1280);
const weatherId=Number(process.env.WEATHER||3);
assert([1,2,3].includes(weatherId));
assert([1280,1920,2560,3840].includes(width));
const root='/'+randomUUID()+'/';
const prefix=root+'conclave/';
let report,film;
const complete=new Promise(resolve=>report=resolve);
const counts={};
const index=requireCurrentBuild('dist/site/index.html');
const marker='const bundle=';
const start=index.indexOf(marker);
assert(start>=0,'Expected the website player');
const bundle=JSON.parse(index.slice(start+marker.length,index.indexOf(';\n',start)));
const materials=Object.values({...bundle.images,...bundle.binary}).map(file=>file.split('/').at(-1));
// The preview picture for links is published too, but the scene never loads it.
const preview=/og:image" content="[^"]*\/([a-f0-9]{64}\.jpg)"/.exec(index)?.[1];
assert.deepEqual(readdirSync('dist/site/assets/objects').filter(k=>/\.(jpg|webp|bin)$/.test(k)).sort(),[...materials,preview].sort());
const script=String.raw`
const frame=document.querySelector('iframe');
const post=(file,body)=>fetch(file,{method:'POST',body});
const wait=ms=>new Promise(done=>setTimeout(done,ms));
async function test(){
  const w=frame.contentWindow,d=w.document;
  const sel=q=>d.querySelector(q);
  const trace=${trace};
  const progress=stage=>{
    if(trace)post('step',JSON.stringify([stage,d.visibilityState,sel('#loader-text')?.textContent,d.body?.dataset.backend])).catch(()=>{});
  };
  // Collect what a visitor would never see. Safari has no other listener.
  const problems=[],say=w.console.error;
  w.addEventListener('error',e=>problems.push(e.message));
  w.addEventListener('unhandledrejection',e=>problems.push('Unhandled '+e.reason));
  w.console.error=(...all)=>{problems.push(all.join(' '));say.apply(w.console,all)};
  progress('frame');
  const timer=trace?setInterval(()=>progress('waiting'),3000):null;
  const click=q=>sel(q).click();
  const ready=async()=>{
    const deadline=Date.now()+30000;
    while(!d.body.dataset.ready){
      if(!sel('#failure').hidden)throw Error(sel('#failure').innerText);
      if(Date.now()>deadline)throw Error('Startup timeout');
      await wait(60);
    }
  };
  const started=performance.now();
  try{await ready()}finally{if(timer)clearInterval(timer)}
  progress('ready');
  // The renderer is no property of the window, so a script inside has to ask.
  const probe=d.createElement('script');
  probe.textContent='{const first=renderer;window.graphicsErrors=()=>renderer===first?renderer.errors:["The graphics were rebuilt",...first.errors]}';
  d.body.append(probe);
  const engine=d.body.dataset.backend;
  const loadTime=Math.round(performance.now()-started);
  if(sel('#play').getAttribute('aria-label')==='Play')click('#play');
  click('#settings');
  click('[data-tab="display-options"]');
  // Play long enough for several readings of the frame rate.
  await wait(5000);
  const wide=sel('#stats').textContent;
  click('[data-tab="scene-options"]');
  click('[data-id="4"]');
  await wait(750);
  const camera=w.activeView().id;
  click('[data-id="4"]');
  await wait(360);
  const portrait=w.activeView().portrait;
  click('#guest-toggle');
  const disabled=sel('#guest-toggle').getAttribute('aria-pressed')==='false';
  click('#guest-toggle');
  const enabled=sel('#guest-toggle').getAttribute('aria-pressed')==='true';
  click('[data-weather="${weatherId}"]');
  click('[data-tab="display-options"]');
  await wait(5150);
  const stats=sel('#stats').textContent;
  if(sel('#play').getAttribute('aria-label')==='Pause')click('#play');
  await wait(235);
  const weather=sel('[data-weather="${weatherId}"]').getAttribute('aria-pressed');
  const size=[sel('canvas').width,sel('canvas').height];
  const cache=await w.caches?.open('conclave-materials-v2').catch(()=>null);
  const cached=cache?(await cache.keys()).filter(k=>k.url.startsWith(frame.src+'assets/')):[];
  if(cached.length){
    const texture=cached.find(k=>/\.(jpg|webp)$/.test(k.url));
    const animation=cached.find(k=>k.url===frame.src+${JSON.stringify(bundle.binary.performance)});
    if(!texture||!animation)throw Error('Missing cached cast or textures');
    await w.loadImage({external:true,images:{test:texture.url}},'test');
    const rig=await w.unpackAsset({external:true,binary:{test:animation.url}},'test');
    const format=new DataView(rig.buffer).getUint32(0,true);
    if(format!==0x52494731&&format!==0x52494732)throw Error('Cached rig failed');
  }
  progress('preview');
  click('#watch-guest');
  await wait(575);
  const tracking=w.activeView().guest;
  if(!(tracking>0&&tracking<2))throw Error('Penguin visit did not advance');
  // Play through the old pause point using the browser's real clock.
  progress('shoulder');
  const until=performance.now()+35000;
  while(w.activeView().guest<18.5){
    if(performance.now()>until||sel('#play').getAttribute('aria-label')!=='Pause')
      throw Error('Penguin visit stopped');
    await wait(200);
  }
  const riding=w.activeView().guest;
  if(!(riding>=18.5&&sel('#watch-guest').getAttribute('aria-pressed')==='true'))
    throw Error('Penguin disappeared');
  click('#play');
  progress('export');
  const record=await w.encodeMovie({width:${width},seconds:1,view:'ending'});
  await post('film',record.blob);
  const result={ua:navigator.userAgent,tracking,riding,weatherId:${weatherId},exportWidth:${width},engine,camera,portrait,disabled,enabled,weather,wide,stats,problems,graphics:w.graphicsErrors(),size,loadTime,cache:cache?cached.length:null,stereo:record.stereo,frames:record.frames,bytes:record.blob.size};
  document.title='The Conclave · Checked';
  await post('report',JSON.stringify(result));
  document.body.innerHTML='<p>Local check complete. You can close this tab.</p>';
  window.close();
}
frame.onload=()=>test().catch(e=>post('report',JSON.stringify({error:e.message,stack:e.stack?.slice(0,360)})));
frame.src='conclave/';
`;
const page=Buffer.from('<!doctype html><title>The Conclave · Local check</title><style>body{background:#071016;color:#f4e3c7;margin:0;font:16px system-ui}iframe{width:100vw;height:100dvh;border:0}p{margin:4em}</style><iframe title="The Conclave"></iframe><script>'+script+'</script>');
const server=createServer(async(req,res)=>{
  const path=req.url;
  const send=(mime,body,status=200)=>{
    res.writeHead(status,{'Content-Type':mime,'Cache-Control':'no-store'});res.end(body);
  };
  if(req.method==='POST'&&[root+'film',root+'report',root+'step'].includes(path)){
    const chunks=[];let bytes=0;
    for await(const data of req){
      if((bytes+=data.length)>18000000)return send('text/plain','Too large',413);
      chunks.push(data);
    }
    const raw=Buffer.concat(chunks);
    if(path===root+'step'){
      if(trace)console.log('Stage',raw.toString().slice(0,144));
      return send('text/plain','OK');
    }
    if(path===root+'film'){
      film=raw;
      writeFileSync('build/'+kind+'-hosted-check.mp4',raw);
    }
    else{
      let result;
      try{result=JSON.parse(raw)}catch{result={error:'Invalid result'}}
      report(result);
    }
    return send('text/plain','OK');
  }
  if(path===root)return send('text/html;charset=utf-8',page);
  if(path===prefix)return send('text/html;charset=utf-8',index);
  if(path.startsWith(prefix)){
    const file=path.slice(prefix.length);
    if(/^assets\/objects\/[a-f0-9]{64}\.(jpg|webp|bin)$/.test(file)&&existsSync('dist/site/'+file)){
      counts[file]=(counts[file]||0)+1;
      if(trace)console.log('Asset',Object.keys(counts).length,file.split('/').at(-1));
      return send(file.endsWith('bin')?'application/octet-stream':file.endsWith('jpg')?'image/jpeg':'image/webp',readFileSync('dist/site/'+file));
    }
  }
  if(path==='/favicon.ico')return send('image/x-icon','',204);
  send('text/plain','Unknown',404);
});
server.listen(0,'127.0.0.1');await once(server,'listening');
const url='http://127.0.0.1:'+server.address().port+root;
let browser;
const problems=[];
const timeout=setTimeout(()=>report({error:'Timed out waiting for '+kind}),105000);
try{
  if(kind==='safari'){
    // SafariDriver permissions and the user's persistent browser preferences are untouched.
    execFile('open',['-g','-a','Safari',url],e=>{if(e)report({error:e.message})});
  }else{
    browser=await (kind==='chrome'?chromium:webkit).launch({headless:true,...kind==='chrome'?{channel:'chrome'}:{}});
    const tab=await browser.newPage({viewport:{width:1300,height:768}});
    tab.on('console',m=>{if(m.type()==='error')problems.push(m.text().slice(0,450))});
    tab.on('pageerror',e=>problems.push(e.message));
    await tab.goto(url);
  }
  const result=await complete;
  console.log(result,'Unique material requests',Object.keys(counts).length);
  if(problems.length)console.error(problems);
  assert(!result.error,result.error);
  assert.deepEqual([...problems,...result.problems,...result.graphics],[],'Errors in the page');
  // This catches a few frames per second and leaves the speed to the pacing test.
  for(const line of [result.wide,result.stats]){
    const fps=Number(/(\d+) fps/.exec(line)?.[1]);
    assert(fps>=15,'Frame rate in '+line);
  }
  assert.equal(result.engine,'WebGPU');
  assert.equal(result.exportWidth,width);
  assert.equal(result.camera,4);assert.equal(result.weather,'true');
  assert.equal(result.portrait,1);
  assert(result.disabled&&result.enabled&&result.tracking>0&&result.riding>=18.5);
  assert.equal(result.frames,30);assert.equal(result.stereo,true);
  assert(result.bytes>30000);
  assert.equal(film.length,result.bytes);
  const audio=film.indexOf('esds');
  assert(audio>0&&film.subarray(audio,audio+34).includes(Buffer.from([5,2,0x11,0x90])),
    'AAC-LC 48 kHz stereo AudioSpecificConfig');
  assert(result.size.every(value=>value>0));
  assert.equal(materials.filter(k=>k.endsWith('.bin')).length,8);
  assert.deepEqual(Object.keys(counts).map(name=>name.split('/').at(-1)).sort(),materials.sort());
  if(result.cache!==null)assert.equal(result.cache,materials.length);
  assert(Object.values(counts).every(n=>n===1),'A cached asset was fetched again');
}finally{
  clearTimeout(timeout);
  await browser?.close();
  server.close();
  server.closeIdleConnections();
}
