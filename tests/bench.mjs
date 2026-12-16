import {chromium,webkit} from 'playwright-core';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const name=process.argv[2]||'chrome',chrome=name==='chrome';
const browser=await (chrome?chromium:webkit).launch({headless:true,...chrome?{channel:'chrome'}:{}});
try{
 const page=await browser.newPage({viewport:{width:1280,height:720},reducedMotion:'reduce'});
 const url=process.env.SCENE_URL||pathToFileURL(resolve('dist/index.html')).href;
 const start=Date.now();
 page.on('pageerror',e=>console.error(e.message.slice(0,550)));
 await page.goto(url+'?renderer='+(process.env.MODE||'gpu'));
 await page.waitForFunction(()=>document.body.dataset.ready||!document.querySelector('#failure').hidden);
 const error=await page.textContent('#failure p');if(error)throw Error(error.slice(0,600));
 console.log(name,await page.evaluate(()=>[navigator.userAgent,renderer.kind,renderer.adapter,renderer.compression]),'first frame',Date.now()-start,'ms');
 await page.evaluate(()=>{recording=true;cancelAnimationFrame(pending);pending=0});
 const heights=process.env.HEIGHTS?.split(',').map(Number)||[720,1080,1440,2160];
 for(const height of heights){
   const result=await page.evaluate(async({height,count,weather})=>{
     const width=Math.round(height*16/9);
     renderer.resize(width,height);renderer.reset();
     Object.assign(settings,{weather,since:-12});
     const frame=i=>renderer.draw(2+i/60,{id:0,yaw:Math.sin(i*.04)*.49,pitch:.02,zoom:1},1,48);
     for(let i=0;i<15;i++){frame(i);if(i%3===2)await renderer.settle();}
     const submitted=[],batches=[];
     const now=()=>performance.now();
     const start=now();
     for(let i=0;i<count;i+=3){
       const t=now();
       for(let j=0;j<3;j++){
         const p=now();frame(i+j+15);submitted.push(now()-p);
       }
       await renderer.settle();batches.push((now()-t)/3);
     }
     const end=now();
     const p95=data=>+data.sort((a,b)=>a-b)[Math.floor(.95*data.length)].toFixed(2);
     return {width,height,weather,frames:submitted.length,completedFPS:+(submitted.length*1e3/(end-start)).toFixed(1),submissionP95:p95(submitted),batchP95:p95(batches),errors:renderer.errors};
   },{height,count:Number(process.env.SAMPLES||150),weather:Number(process.env.WEATHER||0)});
   console.log(JSON.stringify(result));
 }
}finally{await browser.close()}
