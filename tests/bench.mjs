// SCALE=1620/2160 draws each height at that internal scale. PROFILE=1 adds the
// mean and the longest GPU time of every pass, where the browser has a GPU clock.
import {chromium,webkit} from 'playwright-core';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const name=process.argv[2]||'chrome',chrome=name==='chrome';
const count=Number(process.env.SAMPLES??150);
if(!Number.isSafeInteger(count)||count<=0)throw Error('SAMPLES must be a positive integer');
const browser=await (chrome?chromium:webkit).launch({headless:true,...chrome?{channel:'chrome'}:{}});
try{
 const page=await browser.newPage({viewport:{width:1280,height:720},reducedMotion:'no-preference'});
 const url=process.env.SCENE_URL||pathToFileURL(resolve('dist/index.html')).href;
 const start=Date.now();
 page.on('pageerror',e=>console.error(e.message.slice(0,550)));
 await page.goto(url+'?renderer='+(process.env.MODE||'gpu'));
 await page.waitForFunction(()=>document.body.dataset.ready||!document.querySelector('#failure').hidden);
 if(await page.locator('#failure').isVisible())throw Error((await page.locator('#failure').innerText()).slice(0,600));
 console.log(name,await page.evaluate(()=>[navigator.userAgent,renderer.kind,renderer.adapter,renderer.compression]),'first frame',Date.now()-start,'ms');
 await page.evaluate(()=>{recording=true;cancelAnimationFrame(pending);pending=0;const welcome=byId('welcome');if(welcome)welcome.hidden=true});
 const heights=process.env.HEIGHTS?.split(',').map(Number)||[720,1080,1440,2160];
 const [part,whole=1]=(process.env.SCALE||'').split('/').map(Number);
 const scale=part/whole;
 if(process.env.SCALE&&!(scale>0&&scale<=1))throw Error('SCALE is a fraction such as 1620/2160');
 for(const height of heights){
   const result=await page.evaluate(async({height,count,weather,ending,output,view,scale,profile})=>{
     const width=Math.round(output*16/9);
     renderer.resize(width,output,scale||height/output);renderer.reset();
     Object.assign(settings,{profile,weather,since:-24,snow:weather===3?1:0});
     const frame=i=>{
       if(view){
         const t=({wide:0,portrait:21.1,guest:49.8})[view]+i/30;
         renderer.draw(t,cinema.evaluate(t,'director',1/30,renderer.engine,0),1,48);
       }else if(ending){
         const t=cinema.endingStart+(i-15)*17/count;
         renderer.draw(t,cinema.evaluate(t,'ending',17/count,renderer.engine,cinema.endingStart),1,48);
       }else renderer.draw(2+i/60,{id:0,yaw:Math.sin(i*.04)*.49,pitch:.02,zoom:1},1,48);
     };
     for(let i=0;i<15;i++){frame(i);if(i%3===2)await renderer.settle();}
     const submitted=[],batches=[];
     const now=()=>performance.now();
     const clock=renderer.timings,passes={};
     // The reading at hand may belong to the warm-up.
     let readings=0,seen=clock?.samples;
     const collect=()=>{
       if(!profile||!clock||clock.samples===seen)return;
       seen=clock.samples;readings++;
       for(const [name,ms] of Object.entries(clock.stages)){
         const pass=passes[name]??={sum:0,longest:0};
         pass.sum+=ms;pass.longest=Math.max(pass.longest,ms);
       }
     };
     const start=now();
     for(let i=0;i<count;i+=3){
       const t=now(),size=Math.min(3,count-i);
       for(let j=0;j<size;j++){
         const p=now();frame(i+j+15);submitted.push(now()-p);
       }
       await renderer.settle();batches.push((now()-t)/size);collect();
     }
     const end=now();
     const p95=data=>+data.sort((a,b)=>a-b)[Math.floor(.95*data.length)].toFixed(2);
     return {width,height:output,internal:renderer.internal,weather,view:view||(ending?'ending':'wide'),frames:submitted.length,completedFPS:+(submitted.length*1e3/(end-start)).toFixed(1),submissionP95:p95(submitted),batchP95:p95(batches),errors:renderer.errors,
       ...profile?{gpuPasses:readings?Object.fromEntries(Object.entries(passes).sort(([,a],[,b])=>b.sum-a.sum)
         .map(([name,{sum,longest}])=>[name,[sum/readings,longest].map(ms=>+ms.toFixed(3))])):'No GPU clock reading',readings}:{}};
   },{height,output:Number(process.env.OUTPUT_HEIGHT||height),view:process.env.VIEW,count,weather:Number(process.env.WEATHER||0),ending:process.env.ENDING==='1',scale,profile:process.env.PROFILE==='1'});
   console.log(JSON.stringify(result));
   if(result.errors.length||!(result.completedFPS>0))throw Error('Benchmark renderer failed');
 }
}finally{await browser.close()}
