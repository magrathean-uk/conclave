// Record actual player frames for the reference guide. No compositor,
// facial correction or retouching is applied to the browser captures.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {isDeepStrictEqual} from 'node:util';
import {galleryOutputs,readGuide} from './reference-guide.mjs';
import {requireCurrentBuild} from './inputs.mjs';
import {replaceSet,withStage} from './staging.mjs';
const html=requireCurrentBuild();
const guide=readGuide({capture:true});
await withStage('build','stills',async stage=>{
  const player=join(stage,'index.html');
  writeFileSync(player,html);
  const browser=await chromium.launch({headless:true,channel:'chrome'});
  try{await capture(browser,guide,stage,player)}finally{await browser.close()}
  const current=readGuide({capture:true});
  assert(isDeepStrictEqual(current,guide),'Reference inputs changed during capture');
  const moves=guide.files.filter(file=>file.startsWith('renders/')).map(file=>[
    join(stage,file.slice('renders/'.length)),join('references',file)
  ]);
  mkdirSync('dist',{recursive:true});
  for(const [file,text] of Object.entries(galleryOutputs(guide,stage))){
    const staged=join(stage,file.replaceAll('/','-'));
    writeFileSync(staged,text);
    moves.push([staged,file]);
  }
  replaceSet(stage,moves);
});

async function capture(browser,{actors},out,player){
  const page=await browser.newPage({reducedMotion:'reduce',viewport:{width:1280,height:720}});
  page.on('pageerror',e=>{throw e});
  await page.goto(pathToFileURL(player).href+'?renderer=gpu');
  await page.waitForFunction(()=>document.body.dataset.ready||!document.querySelector('#failure').hidden);
  const error=await page.textContent('#failure p');
  if(error)throw Error(error.slice(0,400));
  await page.evaluate(()=>{recording=true;cancelAnimationFrame(pending);pending=0});
  const take=async(name,params)=>{
    const jpeg=await page.evaluate(async({t,az,id,width,height,lens,pitch})=>{
      const e=renderer.engine;
      renderer.resize(width,height);
      renderer.reset();
      const shot=id===-3?cinema.evaluate(t,'director',1/30,e,0):{id:id+2,yaw:az,pitch,zoom:1};
      e.guestCue(shot.guest??-1,settings.breeze);
      const state=new Float32Array(e.memory.buffer,e.frame(t),40);
      if(id>=0){
        const h=new Float32Array(e.memory.buffer,e.jointPalette()+(205+id)*48,12);
        const face=new Float32Array(e.memory.buffer,e.headCentres()+id*12,3);
        const direction=Math.atan2(h[2],h[10])+az;
        const forward=[Math.sin(direction),0,Math.cos(direction)];
        const aim=[...face].map((x,k)=>x-.049*forward[k]);
        aim[1]-=.099;
        const eye=aim.map((x,k)=>x+forward[k]*1.376);
        eye[1]+=.037;
        shot.pose={eye,aim,lens,focus:1.326};
        settings.aperture=.74;
      }else settings.aperture=.22;
      for(let j=0;j<18;j++){
        renderer.draw(t,shot,1,60);
        if(j%3===2)await renderer.settle();
      }
      if(renderer.errors.length||state.some(x=>!Number.isFinite(x)))throw Error('Invalid render');
      const url=canvas.toDataURL('image/jpeg',.974);
      if(!url.startsWith('data:image/jpeg;base64,'))throw Error('Invalid JPEG capture');
      const image=new Image();
      image.src=url;
      await image.decode();
      if(image.naturalWidth!==width||image.naturalHeight!==height)throw Error('Invalid capture dimensions');
      return url.split(',')[1];
    },params);
    writeFileSync(join(out,name+'.jpg'),Buffer.from(jpeg,'base64'));
    console.log(name);
  };
  for(const [id,{key}] of actors.entries()){
    const t=[6.08,12.58,17.5,26.08,30.58][id];
    const az=[-.221,-.181,.22,.122,.176][id];
    const settings={id,width:1120,height:1400,t,lens:.442,pitch:0};
    await take(key,{...settings,az});
    await take(key+'-profile',{...settings,az:az>0?.972:-.972});
  }
  await take('circle',{t:3.66,az:0,id:-2,width:3840,height:2160,pitch:0});
  for(const [name,t] of [['footprints',.64],['arrival',4.52],['warm',6.72],['landing',13.76]]){
    const width=name==='landing'?3840:2560;
    await take(name,{id:-3,width,height:width*9/16,t:39+t});
  }
}
