import assert from 'node:assert/strict';
import fs from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
const {instance:{exports:e}}=await WebAssembly.instantiate(fs.readFileSync('build/scene.wasm'));
e.__wasm_call_ctors();
assert(e.init()>100000);
const memory=e.memory.buffer;
const fullRig=0x52494731,compactRig=0x52494732;
function motionFixture(tag,animatePalm){
  const counts=[53,23,23,53,53],keys=animatePalm?(240*24+1)*3:0;
  const header=8,personSize=112,jointSize=108;
  const joints=header+counts.length*personSize;
  const raw=Buffer.alloc(joints+205*jointSize+keys*2);
  raw.writeUInt32LE(tag,0);
  raw.writeUInt32LE(keys,4);
  let first=0,cursor=0;
  for(const [i,count] of counts.entries()){
    const actor=header+i*personSize;
    raw.writeUInt32LE(first,actor);
    raw.writeUInt32LE(count,actor+4);
    raw.writeUInt32LE(cursor,actor+48); // Orb sample offset.
    raw.writeUInt32LE(cursor,actor+76); // First palm sample offset.
    if(i===0&&animatePalm){
      raw.writeFloatLE(1,actor+72);
      raw.writeUInt32LE(24,actor+80);
      cursor=keys;
    }
    raw.writeUInt32LE(cursor,actor+104); // Second palm sample offset.
    for(let j=first;j<first+count;j++){
      const joint=joints+j*jointSize;
      raw.writeUInt32LE(0xffffffff,joint);
      raw.writeUInt32LE(cursor,joint+72); // Translation sample offset.
      raw.writeUInt32LE(cursor,joint+100); // Rotation sample offset.
    }
    first+=count;
  }
  return raw;
}
function bindFixture(raw){
  new Uint8Array(memory,e.rigBuffer(),raw.length).set(raw);
  return Boolean(e.bindRig(raw.length));
}
assert(bindFixture(motionFixture(fullRig,true)),'RIG1 accepts animated palms');
assert(!bindFixture(motionFixture(compactRig,true)),'RIG2 rejects animated palms');
const compact=motionFixture(compactRig,false);
assert(bindFixture(compact),'RIG2 accepts static palms');
compact.writeFloatLE(1,80); // First actor's first palm step.
assert(!bindFixture(compact),'RIG2 rejects a nonzero step on a static palm');
compact.writeFloatLE(0,80);
compact.writeUInt32LE(1,84); // First actor's first palm sample offset.
assert(!bindFixture(compact),'RIG2 still validates sample offsets');
assert(!bindFixture(motionFixture(0x52494733,false)),'Unknown motion format rejected');
const rawRig=gunzipSync(fs.readFileSync('assets/cast/performance.bin.gz'));
assert(rawRig.length<=e.rigCapacity());
const rig=new Uint8Array(memory,e.rigBuffer(),rawRig.length);
rig.set(rawRig);
assert(!e.bindRig(rawRig.length-1),'Truncated animation rejected');
assert(e.bindRig(rawRig.length),'The complete animation binds');

function mesh(which){
  const [vertices,indices,cap,ic,nv,ni]=new Uint32Array(memory,e.buffers(which),6);
  assert(nv>10000&&nv<=cap&&ni>nv&&ni<=ic&&ni%3===0);
  const data=new Float32Array(memory,vertices,nv*10);
  assert(data.every(Number.isFinite));
  const idx=new Uint32Array(memory,indices,ni);
  assert(idx.every(i=>i<nv));
  const hash=view=>createHash('sha256').update(view).digest('hex');
  return {nv,ni,vertices:hash(data),indices:hash(idx),dyes:hash(data.filter((_,i)=>i%10>5))};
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
e.frame(13.125);
assert.notDeepEqual(paletteView,initial);
// The clock runs for days. The same moment of a later round is the same pose.
const early=paletteView.slice();
e.frame(240*6000+13.125);
assert.deepEqual(paletteView,early);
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
  assert.equal(start.dyes,cast.dyes,'The renderers upload colours and materials once');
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

// The player reads the target of a view, not the blend on the way to it.
for(const aspect of [390/844,1,16/9]){
  e.camera(1,0,0,1,aspect,1);
  const [lens,fit]=[e.viewLens(),e.viewFit()],before=state[36];
  assert.equal(before,lens);
  assert(Math.abs(lens/Math.max(1,fit/aspect)-.773)<1e-5,'The fire view keeps its lens before the fit');
  e.camera(2,0,0,1,aspect,.5);
  assert(Math.abs(state[36]-(before+e.viewLens())/2)<1e-6&&e.viewLens()!==before);
}
const tilt=(yaw,pitch)=>{e.camera(0,yaw,pitch,1,16/9,1);return e.viewPitch()};
for(const yaw of [0,Math.PI])for(const pitch of [.4,1])assert.equal(tilt(yaw,pitch),Math.fround(pitch));
assert(Math.abs(tilt(0,-.23)+.036)<1e-6&&Math.abs(tilt(Math.PI,-.23)-.354)<1e-6,'The lowest tilt in front and behind');
e.guestCamera(1);assert.equal(e.viewFit(),0);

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
// WebGL sorts its own forest without filling the WebGPU lighting grid.
const glCount=e.sortWorld();
const glRanges=new Uint32Array(memory,e.groups(),glCount*12).slice();
assert(new Uint8Array(memory,e.probes(),48*24*48*4).every(v=>v===0));
const glMesh=mesh(0);
e.init(1);
const total=e.prepare();
assert.equal(total,glCount);
assert.deepEqual(new Uint32Array(memory,e.groups(),total*12),glRanges);
assert.deepEqual(mesh(0),glMesh);
const data=new Uint32Array(memory,e.buffers(0),6);
const bounds=new Float32Array(memory,e.groups(),total*12);
const boxes=new Uint32Array(memory,e.groups(),total*12);
const order=new Uint32Array(memory,data[1],data[5]);
const vertices=new Float32Array(memory,data[0],data[4]*10);
assert.equal(mesh(0).vertices,full.vertices);
// A leaf on the wall and the root of a blade must not move in the wind. The
// blades are the first leaves in the buffer, two quads and a tip each, and
// only the ivy reaches higher than .9 m above the soil.
const flex=i=>vertices[i*10+9]-4,blades=2700*11;
const grass=vertices.findIndex((m,i)=>i%10===9&&m>=4&&m<5)/10|0;
let bending=0,ivy=0;
for(let i=0;i<blades;i++){
  const root=grass+i*11;
  assert(flex(root)===0&&flex(root+1)===0,'The root of blade '+i+' moves');
  if(flex(root+10)>0)bending++;
}
for(let i=grass+blades*11;i<data[4];i++){
  const [x,y,z]=vertices.subarray(i*10,i*10+3);
  if(Math.trunc(vertices[i*10+9])!==4||y-e.groundLevel(x,z)<.9)continue;
  assert.equal(flex(i),0,'Ivy moves on the wall');ivy++;
}
assert(bending>blades*.8&&ivy>1000,'Wind weights '+[bending,ivy]);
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
// Plants stand where the wind puts them, so a change of weather has to start
// from the wind, rain and snowfall of the moment before.
const air=(t,...change)=>[...new Float32Array(memory,e.conditions(t,2,100,0,0,0,1,...change),12)];
const drive=[...new Float32Array(memory,e.conditions(100,3,0,0,0,0,1),12)];
const past=[0,1,e.airDrive()];
assert(Math.abs(past[2]-.8)<1e-6);
let gale=air(100,...past);
assert(Math.hypot(gale[0]-drive[0],gale[1]-drive[1])<1e-6&&gale[4]===0&&gale[5]===1);
for(let i=1;i<=120;i++){
  const next=air(100+i/60,...past);
  assert(Math.hypot(next[0]-gale[0],next[1]-gale[1])<.05&&Math.abs(next[4]-gale[4])<.02,'The storm arrives at once');
  gale=next;
}
const settled=air(102);
assert(gale.every((x,i)=>Math.abs(x-settled[i])<1e-6)&&Math.hypot(settled[0]-drive[0],settled[1]-drive[1])>.4);
assert(air(100)[4]===1&&air(100,0,1,-1)[4]===1,'Without a past the weather applies at once');
// The renderers upload these batches instead of the mesh itself.
for(const which of [0,1]){
  const [at,,,,nv]=new Uint32Array(memory,e.buffers(which),6),mesh=new Float32Array(memory,at,nv*10);
  let first=0;
  while(first<nv){
    const [p,n,d,count]=new Uint32Array(memory,e.streams(which,first,nv,1),4);
    const place=new Float32Array(memory,p,count*3),normal=new Int16Array(memory,n,count*4),dye=new Float32Array(memory,d,count*4);
    assert(count>0&&first+count<=nv);
    let wrong=0;
    for(let i=0;i<count;i++){
      const v=(first+i)*10;
      for(let k=0;k<3;k++)wrong+=place[i*3+k]!==mesh[v+k]||Math.abs(normal[i*4+k]/32767-mesh[v+3+k])>2e-4;
      for(let k=0;k<4;k++)wrong+=dye[i*4+k]!==mesh[v+6+k];
    }
    assert.equal(wrong,0,'Batch from vertex '+first);
    first+=count;
  }
  assert.equal(new Uint32Array(memory,e.streams(which,5,12,0),4)[3],7);
  if(which)assert.equal(new Uint32Array(memory,e.streams(1,0,nv,0),4)[3],nv,'A frame of the cast is one batch');
}
const red=new Uint32Array(memory,e.texels(),64);
red.fill(0xff0000ff);
assert.equal(e.compress(8),40);
assert.equal(new Uint32Array(memory,e.blocks(),1)[0],0xf800f800);
console.log('GPU ranges, influence grid, plants, upload batches, BC1, climate and five spell palettes passed');
