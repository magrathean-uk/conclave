import {chromium,webkit} from 'playwright-core';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import fs from 'node:fs';
import {runInNewContext} from 'node:vm';
import {requireCurrentBuild} from './inputs.mjs';
import {withStage} from './staging.mjs';

const output=resolve(process.argv[2]||'build/conclave.mp4');
const ending=process.env.ENDING==='1';
const browserName=process.env.BROWSER??'chrome';
if(browserName!=='chrome'&&browserName!=='webkit')throw Error('BROWSER must be chrome or webkit');
const weather=['0','1','2','3'].indexOf(process.env.WEATHER??'3');
if(weather<0)throw Error('WEATHER must be 0, 1, 2 or 3');
const pathFile=process.env.CAMERA_PATH;
if(pathFile!==undefined&&ending)throw Error('Use either CAMERA_PATH or ENDING=1');
const path=pathFile===undefined?null:fs.readFileSync(pathFile,'utf8');
// Any other length would cut a saved path off or send it back again.
let length=null;
if(path!==null){
  const director=fs.readFileSync(new URL('../web/director.js',import.meta.url),'utf8');
  length=runInNewContext(director+`
    const camera=cinemaCamera();
    camera.load(path);
    if(camera.count<2)throw Error('A camera path needs at least two positions');
    camera.duration;
  `,{path,localStorage:{getItem:()=>null,setItem(){}}});
}
const width=Number(process.argv[3]||3840),seconds=Number(process.argv[4]||length||(ending?17:56));
if(path!==null&&seconds!==length)throw Error('This camera path takes '+length+' seconds');
if(fs.existsSync(output))throw Error('Choose a new output filename');
const html=requireCurrentBuild();
// Open the file now, so that a wrong folder does not cost a whole render. It gets
// its real name once it is complete.
const partial=output+'.partial',file=fs.openSync(partial,'wx');
try{
  await withStage('build','film',async stage=>{
    const player=join(stage,'index.html');
    fs.writeFileSync(player,html);
    await capture(player);
  });
}finally{
  try{fs.closeSync(file)}finally{fs.rmSync(partial,{force:true})}
}

async function capture(player){
  const browser=await (browserName==='webkit'?webkit:chromium).launch({headless:true,...browserName==='chrome'?{channel:'chrome'}:{}});
  try{
    const page=await browser.newPage({viewport:{width:1280,height:720},reducedMotion:'no-preference'});
    page.on('pageerror',e=>console.error(e.message.slice(0,500)));
    page.on('console',m=>console.log(m.text().slice(0,450)));
    await page.goto(pathToFileURL(player).href+'?renderer=gpu');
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
    if(fs.fstatSync(file).size!==report.bytes)throw Error('Incomplete file transfer');
    // Opening the partial reserves it. Linking the complete file reserves the
    // final name atomically, even if another process created it during capture.
    fs.linkSync(partial,output);
    console.log('Saved',output,report);
  }finally{await browser.close()}
}
