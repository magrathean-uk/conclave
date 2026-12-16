import {chromium,webkit} from 'playwright-core';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import fs from 'node:fs';

const output=resolve(process.argv[2]||'build/conclave.mp4');
const ending=process.env.ENDING==='1';
const width=Number(process.argv[3]||3840),seconds=Number(process.argv[4]||(ending?17:56));
const browserName=process.env.BROWSER||'chrome';
const weather=Number(process.env.WEATHER??3);
const path=process.env.CAMERA_PATH?fs.readFileSync(process.env.CAMERA_PATH,'utf8'):null;
if(fs.existsSync(output))throw Error('Choose a new output filename');
const browser=await (browserName==='webkit'?webkit:chromium).launch({headless:true,...browserName==='chrome'?{channel:'chrome'}:{}});
try{
  const page=await browser.newPage({viewport:{width:1280,height:720},reducedMotion:'no-preference'});
  page.on('pageerror',e=>console.error(e.message.slice(0,500)));
  page.on('console',m=>console.log(m.text().slice(0,450)));
  await page.goto(pathToFileURL(resolve('dist/index.html')).href+'?renderer=gpu');
  await page.waitForFunction(()=>document.body.dataset.ready||!document.getElementById('failure').hidden);
  const failure=await page.textContent('#failure p');if(failure)throw Error(failure.slice(0,500));
  const report=await page.evaluate(async({width,seconds,weather,path,ending})=>{
    recording=true;cancelAnimationFrame(pending);pending=0;
    changeWeather(weather);
    if(path)cinema.load(path);
    const video=await encodeMovie({view:path?'path':ending?'ending':'director',width,seconds},(p,label)=>{
      if(p>.93||Math.round(p*100)%15===0)console.log(label);
    });
    window.encoded=video.blob;
    return {frames:video.frames,bytes:video.blob.size,stereo:video.stereo,backend:renderer.kind};
  },{width,seconds,weather,path,ending});
  if(!report.stereo||report.frames!==seconds*30)throw Error('Incomplete export');
  const file=fs.openSync(output,'wx');
  try{
    const step=768*1024;
    for(let offset=0;offset<report.bytes;offset+=step){
      const data=await page.evaluate(async([offset,step])=>{
        const bytes=new Uint8Array(await window.encoded.slice(offset,offset+step).arrayBuffer());
        if(bytes.toBase64)return bytes.toBase64();
        let text='';
        for(let k=0;k<bytes.length;k+=8192)text+=String.fromCharCode(...bytes.subarray(k,k+8192));
        return btoa(text);
      },[offset,step]);
      fs.writeFileSync(file,Buffer.from(data,'base64'));
    }
  }finally{fs.closeSync(file)}
  if(fs.statSync(output).size!==report.bytes)throw Error('Incomplete file transfer');
  console.log('Saved',output,report);
}finally{await browser.close()}
