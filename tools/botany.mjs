// Optional deterministic asset conversion. Inputs are the Poly Haven landscape
// exports retained in the older scene. Runtime dependencies stay browser-native.
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {gunzipSync,gzipSync} from 'node:zlib';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {checkImage} from './image-check.mjs';
import {replaceSet,withStage} from './staging.mjs';
const world=process.argv[2];
if(!world)throw Error('Pass the unpacked assets/world directory');
function model(name,stage,manifest,bytes){
  const file=join(world,'optimized',name+'-balanced-v1.glb'),data=fs.readFileSync(file);
  if(data.readUInt32LE(0)!==0x46546c67)throw Error(file+' is not a GLB. Join and unpack its parts as in CREDITS.md');
  const length=data.readUInt32LE(12);
  const glb=JSON.parse(data.subarray(20,20+length));
  function view(id){
    const b=glb.bufferViews[id],offset=28+length+(b.byteOffset||0);
    if(b.byteStride)throw Error('Unexpected interleaved mesh');
    return data.subarray(offset,offset+b.byteLength);
  }
  function array(id){
    const a=glb.accessors[id];
    const c={5123:Uint16Array,5125:Uint32Array,5126:Float32Array}[a.componentType];
    const n={SCALAR:1,VEC2:2,VEC3:3}[a.type];
    const v=view(a.bufferView);
    return new c(v.buffer,v.byteOffset+(a.byteOffset||0),n*a.count);
  }
  function image(index,key,alpha,size=1024){
    const file=join(stage,key+'.texture'),out=join(stage,key+'.webp');
    fs.writeFileSync(file,view(glb.images[index].bufferView));
    const args=[file];
    if(alpha)args.push(join(world,'v9',alpha),'-alpha','off','-compose','CopyOpacity','-composite');
    args.push('-resize',size+'x'+size,'-strip','-quality','87',out);
    execFileSync('magick',args);
    checkImage(out,'WEBP',size,size,{alpha:key!=='pine'});
  }
  function primitive(mesh,part,texture,variant){
    const src=glb.meshes[mesh].primitives[part];
    const [p,n,uv]=['POSITION','NORMAL','TEXCOORD_0'].map(k=>array(src.attributes[k]));
    const idx=array(src.indices);
    const vertices=p.length/3;
    assert(vertices>0&&n.length===p.length&&uv.length===vertices*2,'Invalid vertex arrays');
    assert([p,n,uv].every(values=>values.every(Number.isFinite)),'Non-finite plant vertex');
    const raw=Buffer.alloc(vertices*16);
    const sn=(x,k)=>Math.max(-k,Math.min(k,Math.round(x*k)));
    for(let i=0;i<vertices;i++){
      const offset=i*16;
      for(let j=0;j<3;j++){
        raw.writeInt16LE(sn(p[3*i+j]/12,32767),offset+2*j);
        raw.writeInt8(sn(n[3*i+j],127),offset+8+j);
      }
      for(let j=0;j<2;j++){
        if(Math.abs(uv[2*i+j])>8)throw Error('UV range');
        raw.writeInt16LE(sn(uv[2*i+j]/8,32767),offset+12+2*j);
      }
    }
    if(vertices>=65536||!idx.length||idx.length%3||!idx.every(i=>i<vertices))throw Error('Invalid index');
    const indices=Buffer.from(Uint16Array.from(idx).buffer);
    manifest.push({texture,variant,vertices,indices:idx.length});
    bytes.push(raw,indices);
    if(indices.length%4)bytes.push(Buffer.alloc(2));
  }
  return {image,primitive};
}
await withStage('build','plants',stage=>{
  const manifest=[],bytes=[];
  const fern=model('fern',stage,manifest,bytes),pine=model('conifer',stage,manifest,bytes),grass=model('grass',stage,manifest,bytes);
  pine.image(1,'pine');pine.image(4,'needles',null,1536);
  fern.image(1,'fern','fern-alpha-4k.png',1536);
  grass.image(1,'grass','grass-alpha-4k.png');
  pine.primitive(0,0,'pine',0);
  pine.primitive(0,1,'needles',0);
  for(let i=0;i<4;i++)fern.primitive(i,0,'fern',i+1);
  for(let i=0;i<5;i++)grass.primitive(i,0,'grass',5+i);
  const json=join(stage,'plants.json'),stream=join(stage,'plants.bin.gz');
  const raw=Buffer.concat(bytes);
  fs.writeFileSync(json,JSON.stringify(manifest,null,2)+'\n');
  fs.writeFileSync(stream,gzipSync(raw,{level:9}));
  const stagedManifest=JSON.parse(fs.readFileSync(json));
  const stagedStream=gunzipSync(fs.readFileSync(stream));
  const size=stagedManifest.reduce((total,{vertices,indices})=>total+vertices*16+Math.ceil(indices/2)*4,0);
  assert.deepEqual(stagedManifest,manifest);
  assert(size===stagedStream.length&&stagedStream.equals(raw),'Inconsistent plant manifest and stream');
  const outputs=['pine.webp','needles.webp','fern.webp','grass.webp','plants.json','plants.bin.gz'];
  replaceSet(stage,outputs.map(file=>[join(stage,file),join('assets',file)]));
});
