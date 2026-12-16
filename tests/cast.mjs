// Validate the actual private mesh and motion package, not a fixture.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {MeshoptDecoder} from 'meshoptimizer';
const read=path=>readFileSync('assets/cast/'+path);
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
  for(const material of ['coat','cloth','face','skin','portrait']){
    const webp=read(actor.name+material+'.webp');
    assert.equal(webp.toString('ascii',8,12),'WEBP');
    assert.equal(webp.readUInt32LE(4)+8,webp.length);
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
