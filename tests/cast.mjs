// Validate the actual private mesh and motion package, not a fixture.
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {MeshoptDecoder} from 'meshoptimizer';
import {checkImage} from '../tools/image-check.mjs';
const read=path=>readFileSync('assets/cast/'+path);
const [stagedEngine]=process.argv.slice(2);
if(stagedEngine){
  const raw=gunzipSync(read('performance.bin.gz'));
  const {instance:{exports:e}}=await WebAssembly.instantiate(readFileSync(stagedEngine));
  e.__wasm_call_ctors();
  assert(raw.length<=e.rigCapacity(),'Staged motion stream exceeds engine capacity');
  new Uint8Array(e.memory.buffer,e.rigBuffer(),raw.length).set(raw);
  assert(e.bindRig(raw.length),'Incompatible staged motion stream');
}
const cast=JSON.parse(read('index.json'));
const spells=JSON.parse(readFileSync('assets/spells.json'));
assert.deepEqual(cast.map(a=>a.name),Object.keys(spells));
await MeshoptDecoder.ready;
const starts=[0,53,76,99,152,205];
let points=0;
const tris=[0,0,0];
for(const [id,actor] of cast.entries()){
  assert.match(actor.source,/^[a-f0-9]{64}$/);
  assert.equal(actor.groups.length,2);
  for(const [material,side] of Object.entries({coat:1536,cloth:768,face:1536,skin:768,portrait:1254})){
    const name=actor.name+material+'.webp';
    const webp=read(name);
    assert.equal(webp.toString('ascii',8,12),'WEBP');
    assert.equal(webp.readUInt32LE(4)+8,webp.length);
    if(stagedEngine)checkImage('assets/cast/'+name,'WEBP',side,side);
  }
  const data=gunzipSync(read(actor.name+'.bin.gz'));
  let offset=0;
  const take=length=>{
    assert(offset+length<=data.length&&length>0);
    offset+=length;return data.subarray(offset-length,offset);
  };
  for(const [head,{count,bytes,levels}] of actor.groups.entries()){
    assert(count>1000&&levels.length===3);
    const vertices=Buffer.alloc(count*32);
    MeshoptDecoder.decodeVertexBuffer(vertices,count,32,take(bytes));
    points+=count;
    let upper=0,lower=0,cornea=0;
    for(let p=0;p<vertices.length;p+=32){
      let sum=0;
      for(let k=0;k<4;k++){
        const bone=vertices[p+16+k],w=vertices[p+20+k];
        sum+=w;
        if(w)assert(head?bone===205+id:bone>=starts[id]&&bone<starts[id+1]);
      }
      assert.equal(sum,255);
      assert(vertices[p+11]>=27&&vertices[p+11]<=127);
      const kind=vertices.readInt16LE(p+6);
      if(!head){assert.equal(kind,0);continue}
      if(kind<0)cornea++;
      const close=vertices.readInt16LE(p+28);
      if(close>0)lower++;
      if(close<0)upper++;
    }
    if(head)assert(cornea>=1000&&upper>250&&lower>250);
    let previous=Infinity;
    for(const [lod,l] of levels.entries()){
      const n=l.indices;
      assert(n>1000&&n<previous&&n%3===0);
      previous=n;tris[lod]+=n/3;
      const idx=new Uint32Array(n);
      MeshoptDecoder.decodeIndexBuffer(new Uint8Array(idx.buffer),n,4,take(l.bytes));
      assert(idx.every(k=>k<count));
    }
  }
  assert.equal(offset,data.length);
}
console.log('Five complete rigs and portrait materials ·',points,'skinned vertices ·',tris.join(' / '),'close, wide and shadow triangles');

// The two renderers share the same visibility and detail decisions. The
// head positions move in place, including while the camera stands still.
const levels=runInNewContext(readFileSync(new URL('../web/cast.js',import.meta.url),'utf8')+'\ncastLevels');
const heads=new Float32Array([0,.75,-1, 0,.75,-6, 5,.75,-6, 0,.75,2, 0,6,-1]);
const decide=levels({memory:heads,headCentres:()=>0},5);
const view=new Float32Array(40);
view.set([0,0,0,0,0,-1,1],30);
assert.deepEqual([...decide(view,1)],[0,1,-1,-1,-1]);
assert.deepEqual([...decide(view,2)],[0,1,1,-1,-1]);
heads[2]=-3;
assert.equal(decide(view,1)[0],1);
view.set([0,1,0],33);
assert.deepEqual([...decide(view,1)],[-1,-1,-1,-1,1]);
