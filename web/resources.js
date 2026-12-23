// Both the offline and static-site editions use this loader. A hosted asset is
// identified by its content digest, so a new edition can reuse untouched maps.
const decode64=s=>typeof Uint8Array.fromBase64==='function'?Uint8Array.fromBase64(s):Uint8Array.from(atob(s),x=>x.charCodeAt(0));
function assetError(source,problem){
  console.error('Could not load '+source,problem);
  return Object.assign(Error('A scene file could not be loaded. Check the connection and reload.'),{asset:true});
}
// The file name is the SHA-256 of the content. Without a secure context there
// is no digest, and only the decoder can tell.
async function intact(source,bytes){
  const name=/([a-f0-9]{64})\.\w+$/.exec(source)?.[1];
  if(!name||!globalThis.crypto?.subtle)return true;
  const sum=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
  return Array.from(sum,x=>x.toString(16).padStart(2,'0')).join('')===name;
}
async function loadAsset(source,fresh=false){
  const path=new URL(source,document.baseURI).href;
  const store=await globalThis.caches?.open('conclave-materials-v2').catch(()=>null);
  const answer=(bytes,type)=>new Response(bytes,{headers:type?{'Content-Type':type}:{}});
  const cached=await store?.match(path).catch(()=>null);
  if(cached){
    const bytes=fresh?null:await cached.arrayBuffer().catch(()=>null);
    if(bytes&&await intact(source,bytes))return answer(bytes,cached.headers.get('Content-Type'));
    fresh=true;
    await store.delete(path).catch(()=>{});
  }
  let problem;
  for(const wait of [300,900,0]){
    try{
      const response=await fetch(path,fresh?{cache:'reload'}:{});
      problem='HTTP '+response.status;
      if(response.ok){
        // Read it all here, so that a broken connection counts as a failed try.
        const bytes=await response.arrayBuffer(),type=response.headers.get('Content-Type');
        if(await intact(source,bytes)){
          store?.put(path,answer(bytes,type)).catch(()=>{});
          return answer(bytes,type);
        }
        problem='Wrong content';fresh=true;
      }else if(response.status<500)break;
    }catch(e){problem=e}
    if(wait)await new Promise(done=>setTimeout(done,wait));
  }
  throw assetError(source,problem);
}
// What cannot be decoded may still be a bad copy. Fetch it once more, past every
// cache, before giving up.
async function decodeAsset(source,decode){
  try{return await decode(await loadAsset(source))}
  catch(problem){
    if(problem.asset)throw problem;
    console.warn('Fetching '+source+' again',problem);
  }
  const response=await loadAsset(source,true);
  try{return await decode(response)}catch(problem){throw assetError(source,problem)}
}
async function unpackAsset(data,key){
  const source=data.binary[key];
  const unpack=async input=>{
    const stream=input.pipeThrough(new DecompressionStream('gzip'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  };
  return data.external?decodeAsset(source,response=>unpack(response.body)):unpack(new Blob([decode64(source)]).stream());
}
async function openEngine(data,plants=1){
  const [{instance:{exports:e}},rig]=await Promise.all([
    WebAssembly.instantiate(decode64(data.wasm)),unpackAsset(data,'performance')
  ]);
  e.__wasm_call_ctors();
  if(rig.length>e.rigCapacity())throw Error('Animation data is too large');
  new Uint8Array(e.memory.buffer,e.rigBuffer(),rig.length).set(rig);
  if(!e.bindRig(rig.length))throw Error('Incompatible animation data');
  e.init(plants);
  return e;
}
async function loadImage(data,key){
  const source=data.images[key];
  const decode=async src=>{
    const image=new Image();
    image.src=src;
    await image.decode();
    return image;
  };
  if(!data.external)return decode('data:image/'+(source.startsWith('UklG')?'webp':'jpeg')+';base64,'+source);
  return decodeAsset(source,async response=>{
    const url=URL.createObjectURL(await response.blob());
    try{return await decode(url)}finally{URL.revokeObjectURL(url)}
  });
}
function volumeNoise(){
  const pixels=new Uint8Array(48**3);
  let seed=37;
  for(let j=0;j<pixels.length;j++){
    seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;
    pixels[j]=seed&255;
  }
  return pixels;
}
function climate(engine,settings,t){
  const ptr=engine.conditions(t,settings.weather,settings.since,settings.wet,settings.snow,settings.dawn,settings.breeze);
  return new Float32Array(engine.memory.buffer,ptr,12);
}
function updateCamera(engine,state,shot,aspect,blend){
  if(shot.followGuest)engine.guestCamera(aspect);
  else if(shot.pose){
    state.set(shot.pose.eye,30);
    state.set(shot.pose.aim,33);
    state[36]=shot.pose.lens;
  }else engine.camera(shot.id,shot.yaw,shot.pitch,shot.zoom,aspect,blend,shot.portrait||0);
  if(shot.focal)state[36]=24/shot.focal;
  state[36]*=shot.lens??1;
}
const modes={penguin:true,weather:3,since:0,wet:0,snow:.95,dawn:0,breeze:1,aperture:0.22,focus:0,motion:.35,exposure:0.88,detail:1};
function makeInitialSettings(){return {...modes}}
