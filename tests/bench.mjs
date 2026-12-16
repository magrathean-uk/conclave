import {chromium} from 'playwright-core';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const browser=await chromium.launch({channel:'chrome',headless:true});
try{
 const page=await browser.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:2});
 await page.goto(pathToFileURL(resolve('dist/index.html')).href);
 await page.waitForFunction(()=>document.body.dataset.ready);
 for(const level of ['720','1080','1440','2160']){
   await page.locator('#settings').click();
   await page.locator('#quality').selectOption(level);
   await page.locator('#settings').click();
   await page.waitForTimeout(900);
   const result=await page.evaluate(async()=>{
     const delay=[],raf=()=>new Promise(r=>requestAnimationFrame(r));
     let start=await raf(),last=start;
     while(last-start<4200){
       const now=await raf();delay.push(now-last);last=now;
     }
     delay.sort((a,b)=>a-b);
     return [canvas.width,canvas.height,(1000*delay.length/(last-start)).toFixed(1),delay[Math.floor(delay.length*.95)].toFixed(1),renderer.gl.getError()];
   });
   console.log('width height fps p95(ms) GL error',result.join(' '));
 }
}finally{await browser.close()}
