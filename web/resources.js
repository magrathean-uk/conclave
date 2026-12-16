// Both the offline and static-site editions use this loader. A hosted asset is
// identified by its content digest, so a new edition can reuse untouched maps.
const decode64=s=>typeof Uint8Array.fromBase64==='function'?Uint8Array.fromBase64(s):Uint8Array.from(atob(s),x=>x.charCodeAt(0));
async function openEngine(data){
  const {instance:{exports:e}}=await WebAssembly.instantiate(decode64(data.wasm));
  e.__wasm_call_ctors();
  e.init(1);
  return e;
}
async function loadImage(data,key){
  const source=data.images[key];
  const image=new Image();
  let url;
  try{
    if(data.external){
      const path=new URL(source,document.baseURI).href;
      const store=await globalThis.caches?.open('conclave-materials-v2').catch(()=>null);
      let response=await store?.match(path).catch(()=>null);
      if(!response){
        response=await fetch(path);
        if(!response.ok)throw Error('Missing texture '+key);
        const clone=response.clone();
        if(store)store.put(path,clone).catch(()=>{});
      }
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
  if(shot.pose){
    state.set(shot.pose.eye,30);
    state.set(shot.pose.aim,33);
    state[36]=shot.pose.lens;
  }else engine.camera(shot.id,shot.yaw,shot.pitch,shot.zoom,aspect,blend);
  if(shot.focal)state[36]=24/shot.focal;
  state[36]*=shot.lens??1;
}
const modes={weather:0,since:0,wet:0,snow:0,dawn:0,breeze:1,aperture:0.22,focus:0,motion:0,exposure:0.88,detail:1};
function makeInitialSettings(){return {...modes}}
