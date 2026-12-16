// Sample the whole animated loop with the production C++ mesh writer.
// Compare the moving fingers against each *current* crystal radius.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
const {instance:{exports:scene}}=await WebAssembly.instantiate(readFileSync('build/scene.wasm'));
scene.__wasm_call_ctors();scene.init(1);
const ram=scene.memory.buffer;
const data=gunzipSync(readFileSync('assets/cast/performance.bin.gz'));
new Uint8Array(ram,scene.rigBuffer(),data.length).set(data);
assert(scene.bindRig(data.length));
const state=new Float32Array(ram,scene.frame(0),40);
const [vp,ip,,,nv,ni]=new Uint32Array(ram,scene.buffers(1),6);
const vertices=new Float32Array(ram,vp,nv*10);
const indices=new Uint32Array(ram,ip,ni);
const ranges=new Uint32Array(ram,scene.spans(),11);
const people=JSON.parse(readFileSync('assets/cast/index.json')).map(({name},i)=>{
  const points=new Set(indices.subarray(ranges[i],ranges[i+1]));
  const fingers=[],sphere=[];
  for(const k of points){
    const m=vertices[k*10+9];
    if(m===18||m===19)fingers.push(k*10); // DERMIS and NAIL
    if(m===9)sphere.push(k*10); // CRYSTAL
  }
  assert(fingers.length>100&&sphere.length>100);
  return {name,fingers,sphere,clearance:Infinity};
});
const samples=1920;
for(let frame=0;frame<samples;frame++){
  const t=frame*240/samples;scene.frame(t);
  for(const [id,actor] of people.entries()){
    const x=state[id*3],y=state[id*3+1],z=state[id*3+2];
    const d2=k=>(vertices[k]-x)**2+(vertices[k+1]-y)**2+(vertices[k+2]-z)**2;
    let near=Infinity,far=0;
    for(const k of actor.fingers)near=Math.min(near,d2(k));
    for(const k of actor.sphere)far=Math.max(far,d2(k));
    assert(far>.04**2&&far<.109**2);
    const gap=Math.sqrt(near)-Math.sqrt(far);
    assert(gap>0,actor.name+' finger contact at '+t+' seconds');
    actor.clearance=Math.min(actor.clearance,gap);
  }
}
console.log('Minimum finger gap over',samples,'poses per actor in mm',people.map(p=>[p.name,+(p.clearance*1000).toFixed(1)]));
