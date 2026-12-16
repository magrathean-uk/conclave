import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
const {instance:{exports:e}}=await WebAssembly.instantiate(fs.readFileSync('build/scene.wasm'));
e.__wasm_call_ctors();
assert(e.init()>100000);
const memory=e.memory.buffer;
function mesh(which){
  const [vertices,indices,cap,ic,nv,ni]=new Uint32Array(memory,e.buffers(which),6);
  assert(nv>10000&&nv<=cap&&ni>nv&&ni<=ic&&ni%3===0);
  assert.equal(e.count(which,0),nv);
  assert.equal(e.count(which,1),ni);
  const data=new Float32Array(memory,vertices,nv*10);
  assert(data.every(Number.isFinite));
  const idx=new Uint32Array(memory,indices,ni);
  assert(idx.every(i=>i<nv));
  const hash=view=>createHash('sha256').update(view).digest('hex');
  return {nv,ni,vertices:hash(data),indices:hash(idx)};
}
const ground=mesh(0);
assert(e.hearthStart()>0 && e.hearthStart()<ground.ni && !(e.hearthStart()%3));
const state=new Float32Array(memory,e.frame(0),40);
const start=mesh(1);
for(const t of [1,2.5,3.66,4.18,8.2,12,17.5,30,60,119,120,145.2,5400]){
  e.frame(t);
  const cast=mesh(1);
  assert.equal(start.indices,cast.indices,'GPU reuses the first index buffer');
  assert.notEqual(start.vertices,cast.vertices);
  for(const aspect of [.46,1,1.78,2.16]){
    for(let view=0;view<8;view++)for(const yaw of [-3.1,0,.7,2.9,9.8]){
      e.camera(view,yaw,0,1,aspect,1);
      assert(state.every(Number.isFinite));
      assert(state[31]>.1&&state[36]>.25);
      assert(state[37]>=0&&state[37]<=1.0001);
    }
  }
}
e.frame(0);assert.deepEqual(mesh(1),start);
assert.deepEqual(mesh(0),ground);
console.log('Static and animated triangles',ground.ni/3,start.ni/3,'· repeatable meshes and camera states passed');
