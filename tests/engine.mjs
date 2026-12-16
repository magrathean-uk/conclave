import assert from 'node:assert/strict';
import fs from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
const {instance:{exports:e}}=await WebAssembly.instantiate(fs.readFileSync('build/scene.wasm'));
e.__wasm_call_ctors();
assert(e.init()>100000);
const memory=e.memory.buffer;
const rawRig=gunzipSync(fs.readFileSync('assets/cast/performance.bin.gz'));
assert(rawRig.length<=e.rigCapacity());
const rig=new Uint8Array(memory,e.rigBuffer(),rawRig.length);
rig.set(rawRig);
assert(!e.bindRig(rawRig.length-1),'Truncated animation rejected');
assert(e.bindRig(rawRig.length),'The complete animation binds');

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
const spans=new Uint32Array(memory,e.spans(),7);
assert.equal(spans[0],0);
assert.equal(spans[6],start.ni);
for(let i=1;i<spans.length;i++)assert(spans[i]>spans[i-1]&&spans[i]%3===0);
assert(e.baseVertices()>20000 && e.baseVertices()<start.nv);
assert(spans[5]>1000&&spans[6]-spans[5]>100000);
const paletteView=new Float32Array(memory,e.jointPalette(),210*12+20);
const initial=paletteView.slice();
e.frame(240);
assert.deepEqual(paletteView,initial);
e.frame(13.1);
assert.notDeepEqual(paletteView,initial);
e.frame(0);
const eyes=new Float32Array(memory,e.headCentres(),15);
const closed=new Array(5).fill(false);
for(let step=0;step<360;step++){
  e.frame(step/30);
  assert(paletteView.every(Number.isFinite));
  for(let i=0;i<5;i++){
    assert(eyes[3*i+1]>1.29&&eyes[3*i+1]<1.78);
    const blink=paletteView[2520+i*4];
    assert(blink>=0&&blink<=1);
    closed[i]||=blink>.92;
    e.camera(i+2,0,0,1,16/9,1,1);
    const d=(a,b)=>Math.hypot(...a.map((x,k)=>x-b[k]));
    assert(d(eyes.slice(3*i,3*i+3),state.slice(33,36))<.136);
    assert(state[36]>.35&&state[36]<.52);
  }
}
assert(closed.every(Boolean),'All ten lids blink');
console.log('Five head mounts, eyelid motion, close-ups and 240-second skeletal wrap passed');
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

// The indirect range partition must cover every triangle exactly once and
// retain the LOG/SCORIA section at the end for local shadow maps.
e.init(1);
const full=mesh(0);
const crowns=e.crownCount();
assert(crowns>10000 && crowns<=96000);
assert(new Uint32Array(memory,e.crownIndices(),crowns*6).every(i=>i<4*crowns));
const packed=new Int16Array(memory,e.crownVertices(),crowns*4*8);
const counts={mounted:0,sheltered:0,forest:0};
for(let i=0;i<packed.length;i+=32){
  const root=packed[i+3],tip=packed[i+19];
  assert(root===packed[i+11]&&tip===packed[i+27]);
  if(root===-32767){assert.equal(tip,root);counts.mounted++}
  else{
    assert.equal(root,0);
    if(tip===0)counts.sheltered++;
    else{assert(tip>22000);counts.forest++}
  }
}
assert(counts.mounted&&counts.sheltered&&counts.forest>10000);
console.log('Fixed and wind weighted sections',counts);
console.log('Pine sprays',crowns,'· full scene triangles',full.ni/3);
const total=e.prepare();
const data=new Uint32Array(memory,e.buffers(0),6);
const bounds=new Float32Array(memory,e.groups(),total*12);
const boxes=new Uint32Array(memory,e.groups(),total*12);
const order=new Uint32Array(memory,data[1],data[5]);
const vertices=new Float32Array(memory,data[0],data[4]*10);
assert.equal(mesh(0).vertices,full.vertices);
let cursor=0;
for(let i=0;i<total;i++){
  const start=i*12;
  assert.equal(cursor,boxes[start+8]);
  const count=boxes[start+9];
  assert(count>0&&count%3===0);
  if(i===total-1)assert.equal(cursor,e.hearthStart());
  for(let j=0;j<count;j++){
    const point=order[cursor+j]*10;
    assert.equal(vertices[point+9]===1,i===0);
    for(let k=0;k<3;k++){
      assert(vertices[point+k]>=bounds[start+k]&&vertices[point+k]<=bounds[start+4+k]);
    }
  }
  cursor+=count;
}
assert.equal(cursor,data[5]);
const grid=new Uint8Array(memory,e.probes(),48*24*48*4);
assert(grid.some(x=>x>=180)&&grid.some(x=>x===0));
for(let i=0;i<10;i++){
  const count=e.plantBatch(i);
  assert(count>0&&count<=84);
  assert(new Float32Array(memory,e.plantData(),count*8).every(Number.isFinite));
}
const palette=Object.values(JSON.parse(fs.readFileSync('assets/spells.json')));
assert.deepEqual(palette.map(p=>p.lightColor),[0x8b35ff,0xdfe8ff,0x45ff78,0x268cff,0xff9a3d]);
e.frame(4);
for(let i=0;i<5;i++){
  const col=[...state.slice(15+3*i,18+3*i)].reduce((n,v)=>n*256+Math.round(v*255),0);
  assert.equal(col,palette[i].lightColor);
}
const climate=(t,k,last=0)=>[...new Float32Array(memory,e.conditions(t,k,0,last,0,0,1),12)];
const still=new Float32Array(memory,e.conditions(19,3,0,0,0,0,0),12);
assert.equal(Math.hypot(still[0],still[1]),0);
assert(climate(10,1)[2]>.8);
assert(climate(2.51,2)[6]>.8);
assert.equal(climate(18,3)[3],1);
assert.equal(climate(30,0,1)[2],0);
assert.equal(climate(0,0,.8)[2],Math.fround(.8));
const red=new Uint32Array(memory,e.texels(),64);
red.fill(0xff0000ff);
assert.equal(e.compress(8),40);
assert.equal(new Uint32Array(memory,e.blocks(),1)[0],0xf800f800);
console.log('GPU ranges, influence grid, plants, BC1, climate and five spell palettes passed');
