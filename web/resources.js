// Both the offline and static-site editions use this loader. A hosted asset is
// identified by its content digest, so a new edition can reuse untouched maps.
const decode64=s=>typeof Uint8Array.fromBase64==='function'?Uint8Array.fromBase64(s):Uint8Array.from(atob(s),x=>x.charCodeAt(0));
async function loadAsset(source){
  const path=new URL(source,document.baseURI).href;
  const store=await globalThis.caches?.open('conclave-materials-v2').catch(()=>null);
  const cached=await store?.match(path).catch(()=>null);
  if(cached)return cached;
  const response=await fetch(path);
  if(!response.ok)throw Error('Missing asset '+source);
  if(store)store.put(path,response.clone()).catch(()=>{});
  return response;
}
async function unpackAsset(data,key){
  const source=data.binary[key];
  const input=data.external?(await loadAsset(source)).body:new Blob([decode64(source)]).stream();
  const stream=input.pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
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
  const image=new Image();
  let url;
  try{
    if(data.external){
      const response=await loadAsset(source);
      url=URL.createObjectURL(await response.blob());
      image.src=url;
    }else image.src='data:image/'+(source.startsWith('UklG')?'webp':'jpeg')+';base64,'+source;
    await image.decode();
    return image;
  }finally{if(url)URL.revokeObjectURL(url)}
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
  if(shot.followGuest){
    engine.guestCamera(aspect);
    return;
  }
  if(shot.pose){
    state.set(shot.pose.eye,30);
    state.set(shot.pose.aim,33);
    state[36]=shot.pose.lens;
  }else engine.camera(shot.id,shot.yaw,shot.pitch,shot.zoom,aspect,blend,shot.portrait||0);
  if(shot.focal)state[36]=24/shot.focal;
  state[36]*=shot.lens??1;
}
const modes={penguin:true,weather:3,since:0,wet:0,snow:.95,dawn:0,breeze:1,aperture:0.22,focus:0,motion:.35,exposure:0.88,detail:1};
function makeInitialSettings(){return {...modes}}
