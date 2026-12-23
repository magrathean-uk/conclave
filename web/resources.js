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
// Many files share the connection, so one may wait long for its turn. Give up on
// a request only when no file at all has received a byte for 20 seconds.
let heard=0;
async function receive(path,options){
  const control=new AbortController(),begun=performance.now();
  const watch=setInterval(()=>{
    if(performance.now()-Math.max(begun,heard)>20000)control.abort(Error('No data for 20 seconds'));
  },1000);
  try{
    const response=await fetch(path,{...options,signal:control.signal});
    const parts=[];
    // Read it all here, so that a broken connection counts as a failed try.
    if(response.ok)for(const reader=response.body.getReader();;){
      heard=performance.now();
      const {done,value}=await reader.read();
      if(done)break;
      parts.push(value);
    }
    return {response,bytes:await new Blob(parts).arrayBuffer()};
  }finally{
    // An unread answer, such as an error page, would keep its connection.
    clearInterval(watch);control.abort();
  }
}
const assetStore='conclave-materials-v2';
async function loadAsset(source,fresh=false){
  const path=new URL(source,document.baseURI).href;
  const store=await globalThis.caches?.open(assetStore).catch(()=>null);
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
      const {response,bytes}=await receive(path,fresh?{cache:'reload'}:{});
      problem='HTTP '+response.status;
      if(response.ok){
        const type=response.headers.get('Content-Type');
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
// Earlier editions leave files behind that count against the quota of the site.
async function forgetOldAssets(data){
  if(!globalThis.caches)return;
  try{
    for(const name of await caches.keys())
      if(name.startsWith('conclave-materials-')&&name!==assetStore)await caches.delete(name);
    const used=new Set([...Object.values(data.images),...Object.values(data.binary)].map(file=>new URL(file,document.baseURI).href));
    // Another copy of the site on this host has its own files in the same cache.
    const store=await caches.open(assetStore),own=new URL('assets/',document.baseURI).href;
    for(const {url} of await store.keys())if(url.startsWith(own)&&!used.has(url))await store.delete(url);
  }catch(problem){console.warn('Old scene files stay in the cache',problem)}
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
    unpackAsset(data,'engine').then(code=>WebAssembly.instantiate(code)),unpackAsset(data,'performance')
  ]);
  e.__wasm_call_ctors();
  if(rig.length>e.rigCapacity())throw Error('Animation data is too large');
  new Uint8Array(e.memory.buffer,e.rigBuffer(),rig.length).set(rig);
  if(!e.bindRig(rig.length))throw Error('Incompatible animation data');
  e.init(plants);
  return e;
}
// The engine writes every batch to the same place, so upload the views at once.
function meshStreams(engine,dynamic,last,dyes,upload){
  const memory=engine.memory.buffer;
  for(let first=0;first<last;){
    const [place,normal,dye,count]=new Uint32Array(memory,engine.streams(dynamic,first,last,dyes),4);
    upload(first,new Float32Array(memory,place,count*3),new Int16Array(memory,normal,count*4),new Float32Array(memory,dye,count*4));
    first+=count;
  }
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
  const ptr=engine.conditions(t,settings.weather,settings.since,settings.wet,settings.snow,settings.dawn,settings.breeze,
    settings.rain,settings.fall,settings.drive);
  return new Float32Array(engine.memory.buffer,ptr,12);
}
// How far the engine opens the lens to fit a view into a narrow frame. The fit
// is 0 for a view that keeps its lens in every frame.
const widening=(fit,aspect)=>Math.max(1,fit/Math.max(.33,aspect));
// What the last frame showed, for a camera that starts or is saved from it.
const shown={fit:0,aspect:1,pose:null,focus:0};
function updateCamera(engine,state,shot,aspect,blend){
  const {pose}=shot;
  if(shot.followGuest)engine.guestCamera(aspect);
  else if(pose){
    state.set(pose.eye,30);
    state.set(pose.aim,33);
    state[36]=pose.lens*widening(pose.fit||0,aspect);
  }else engine.camera(shot.id,shot.yaw,shot.pitch,shot.zoom,aspect,blend,shot.portrait||0);
  if(shot.focal)state[36]=24/shot.focal;
  state[36]*=shot.lens??1;
  // A focal length chosen by hand is the same in every frame.
  Object.assign(shown,{aspect,pose,focus:0,fit:shot.focal?0:pose?pose.fit||0:engine.viewFit()});
}
const modes={rain:0,fall:0,drive:-1,penguin:true,weather:3,since:0,wet:0,snow:.95,dawn:0,breeze:1,aperture:0.22,focus:0,motion:.35,exposure:0.88,detail:1};
function makeInitialSettings(){return {...modes}}
