import {chromium} from 'playwright-core';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import fs from 'node:fs';
const browser=await chromium.launch({channel:'chrome',headless:true});
try{
  const page=await browser.newPage({reducedMotion:'reduce'});
  await page.goto(pathToFileURL(resolve('dist/index.html')).href);
  const sample=await page.evaluate(async()=>{
    const ctx=new OfflineAudioContext(1,48000*16,48000);
    hearthAudio(ctx).offline(16);
    const buf=await ctx.startRendering();
    const bytes=new Uint8Array(buf.getChannelData(0).buffer);
    let binary='';
    for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
    return btoa(binary);
  });
  fs.writeFileSync('build/score.f32',Buffer.from(sample,'base64'));
}finally{await browser.close()}
