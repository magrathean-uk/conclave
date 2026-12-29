// Prepare the five user-supplied glTF exports. No input models go in Git.
// Run once with npm run cast -- /path/to/Conclave-original-cast.zip.
// Everything is staged under build. assets/cast changes only after the
// whole set has passed the cast test.
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import {join,resolve} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
import {MeshoptEncoder as encoder,MeshoptSimplifier as simplifier} from 'meshoptimizer';
import {resculpt} from './sculpt.mjs';
import {createRig} from './rig.mjs';
import {compileEngine} from './engine-build.mjs';
import {installCast} from './install-cast.mjs';
import {withStage} from './staging.mjs';

function bake(occlusion,raw,indices){
  const count=raw.length/32;
  const stream=Buffer.concat([Buffer.from(new Uint32Array([count,indices.length]).buffer),
    raw,Buffer.from(indices.buffer,indices.byteOffset,indices.byteLength)]);
  const ao=execFileSync(occlusion,[],{input:stream});
  assert.equal(ao.length,count);
  for(let i=0;i<count;i++)raw[i*32+11]=ao[i];
}

const args=process.argv.slice(2);
const zip=resolve(args.find(arg=>!arg.startsWith('--'))||'Conclave-original-cast.zip');
const readEntry=path=>execFileSync('unzip',['-p',zip,path],{maxBuffer:160*1024*1024});
const names=['elon','mark','jensen','sam','dario'];
const clamp=v=>Math.max(-1,Math.min(1,v));
const digest=raw=>createHash('sha256').update(raw).digest('hex');
// The hashes in the manifest come from the archive itself. This one does not. It
// is also in CREDITS.md.
const original='96f87dec8dcff0b35e234f98d730c8ed7def42b8a5553af17435bf9f9915a9a6';
const archive=digest(fs.readFileSync(zip));
if(archive!==original){
  assert(args.includes('--new-archive'),'Unknown archive '+archive+'. Pass --new-archive only for a source you changed on purpose');
  console.warn('New archive. Record its checksum in CREDITS.md and tools/cast.mjs:',archive);
}
const manifest=JSON.parse(readEntry('manifest.json'));
assert.deepEqual(manifest.order,names);
assert.equal(manifest.sourceRevision,'7841564981aa6c528471f2fefd693690adaaa440');
assert.deepEqual(JSON.parse(readEntry('spells.json')),JSON.parse(fs.readFileSync('assets/spells.json')));

function open(name){
  const path='cast/'+name+'/'+name+'-runtime-'+(name==='dario'?'qhd':'v17-director')+'.glb';
  const bytes=readEntry(path);
  assert.equal(digest(bytes),manifest.files[path].sha256);
  assert.equal(bytes.readUInt32LE(0),0x46546c67);
  const end=20+bytes.readUInt32LE(12);
  const json=JSON.parse(bytes.subarray(20,end));
  function view(i){
    const v=json.bufferViews[i],o=end+8+(v.byteOffset||0);
    assert(!v.byteStride);
    return bytes.subarray(o,o+v.byteLength);
  }
  function read(i){
    const a=json.accessors[i],v=view(a.bufferView);
    const ctor={5121:Uint8Array,5123:Uint16Array,5125:Uint32Array,5126:Float32Array}[a.componentType];
    const d={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16}[a.type];
    return new ctor(v.buffer,v.byteOffset+(a.byteOffset||0),a.count*d);
  }
  return {json,view,read,source:manifest.files[path].sha256};
}

function textureMaps({json:g,view},name,destination){
  function map(suffix,info,side,quality){
    const image=g.images[g.textures[info.index].source];
    const options=['-quiet','-resize',String(side),String(side),'-q',String(quality),'-m','4','-sharp_yuv','-o',join(destination,name+suffix+'.webp'),'--','-'];
    execFileSync('cwebp',options,{input:view(image.bufferView)});
  }
  const [body,head]=g.materials;
  const a=body.pbrMetallicRoughness,b=head.pbrMetallicRoughness;
  map('coat',a.baseColorTexture,1536,90);
  map('cloth',a.metallicRoughnessTexture,768,78);
  map('face',b.baseColorTexture,1536,90);
  map('skin',b.metallicRoughnessTexture,768,84);
  const plate='references/plates/'+name+'.png';
  execFileSync('cwebp',['-quiet','-q','96','-m','5','-sharp_yuv','-o',join(destination,name+'portrait.webp'),plate]);
}

// The hand surfaces are rebuilt in C++. Keep the wrist seam and the neck.
// A third, position-welded index list is used for depth.
function geometry({json:g,read},name,{start,origin},occlusion){
  const groups=[];
  const blocks=[];
  for(const [part,mesh] of g.meshes.entries()){
    const coords=[],normal=[],uv=[],skin=[],weights=[],idx=[];
    let total=0;
    for(const [primitive,p] of mesh.primitives.entries()){
      if(part===0&&primitive===1)continue;
      const a=p.attributes;
      coords.push(read(a.POSITION));normal.push(read(a.NORMAL));uv.push(read(a.TEXCOORD_0));
      skin.push(read(a.JOINTS_0));weights.push(read(a.WEIGHTS_0));
      idx.push(Uint32Array.from(read(p.indices),v=>v+total));
      total+=coords.at(-1).length/3;
    }
    function join(pieces,Type=Float32Array){
      const v=new Type(pieces.reduce((sum,p)=>sum+p.length,0));
      let offset=0;
      for(const p of pieces){v.set(p,offset);offset+=p.length}
      return v;
    }
    const x=join(coords),n=join(normal),u=join(uv),s=join(skin,Uint8Array),w=join(weights);
    let original=join(idx,Uint32Array);
    const face=part?resculpt(name,read(g.skins[0].inverseBindMatrices).subarray(14*16),x,n,original):null;
    if(face)original=face.indices;
    const attr=new Float32Array(total*5);
    for(let i=0;i<total;i++){
      attr[i*5]=u[i*2];attr[i*5+1]=u[i*2+1];
      for(let k=0;k<3;k++)attr[i*5+k+2]=n[i*3+k];
    }
    // Preserve UV islands around the eyes, nose, glasses and neck. A
    // permissive collapse in this region can interpolate a skin UV into
    // a distant patch of hair. The back of the hair tolerates more reduction.
    const protectedArea=part?new Uint8Array(total):null;
    if(part){
      for(let i=0;i<total;i++){
        const y=x[3*i+1],z=x[3*i+2],side=Math.abs(x[3*i]);
        if(y<.135||(y<.307&&z>.035)||(side<.096&&z>.083&&y<.332)){
          protectedArea[i]=2;
        }
      }
    }
    function reduce(indices,target,limit){
      const t=part?.018:.005;
      const [result]=simplifier.simplifyWithAttributes(indices,x,3,attr,5,[.9,.9,t,t,t],protectedArea,
        Math.min(target*3,indices.length),limit,part?['Permissive']:[]);
      return result;
    }
    const detailed=reduce(original,part?126000:68000,.01);
    let wide=reduce(detailed,part?26000:27000,.018);
    // The extremely fragmented Dario unwrap has >100k triangles even at
    // the simplifier's error threshold. Loosen only the rear hair islands.
    if(part&&wide.length>118000){
      for(let i=0;i<total;i++)protectedArea[i]=x[3*i+2]>.095&&x[3*i+1]<.30?2:0;
      wide=reduce(detailed,27800,.03);
    }
    const weld=new Uint32Array(total);
    const representatives=simplifier.generatePositionRemap(x,3);
    // Only refer to vertices that survived the close-up reduction.
    for(const k of detailed)weld[representatives[k]]=k;
    const solid=wide.map(k=>weld[representatives[k]]);
    const [depth]=simplifier.simplify(solid,x,3,part?9000:23550,.04,['Permissive']);
    const [remap,count]=encoder.reorderMesh(detailed,true,true);
    const vertexCount=count+(face?face.verts.length:0);
    const raw=new Uint8Array(vertexCount*32);
    const chest=read(g.skins[0].inverseBindMatrices).subarray(3*16);
    const shorts=new Int16Array(raw.buffer);
    for(let i=0;i<total;i++){
      const v=remap[i];
      if(!(v<count))continue;
      const a=v*32;
      for(let k=0;k<3;k++){
        const p=x[3*i+k]-(part?0:origin[k]);
        assert(Math.abs(p)<=1);
        shorts[v*16+k]=Math.round(p*32767);
        raw[a+8+k]=Math.round(n[i*3+k]*127);
      }
      if(face){
        shorts[v*16+3]=Math.round((.1+.9*face.mixing[i])*32767);
        for(let k=0;k<2;k++)shorts[v*16+12+k]=Math.round(clamp(face.uv[2*i+k])*32767);
        raw[a+16]=205+names.indexOf(name);
        raw[a+20]=255;
      }
      for(let k=0;k<2;k++)shorts[v*16+6+k]=Math.round(Math.max(0,Math.min(1,u[i*2+k]))*65535);
      if(face)continue;
      // At the jacket opening the source bake projects stretched strips of
      // the original chin. The remade full neck overlaps this area. Mark the
      // band in chest space for a continuous ribbed lining.
      const joint=k=>chest[12+k]+x[3*i]*chest[k]+x[3*i+1]*chest[k+4]+x[3*i+2]*chest[k+8];
      const mask=Math.max(0,Math.min(1,(joint(1)-.312)/.056,(.174-Math.abs(joint(0)))/.045));
      shorts[v*16+12]=Math.round(mask*32767);
      shorts[v*16+13]=Math.round(joint(0)*23100);
      let sum=0,major=0;
      for(let k=0;k<4;k++){
        raw[a+16+k]=start+s[i*4+k];
        raw[a+20+k]=Math.round(w[i*4+k]*255);
        if(w[i*4+k]>w[i*4+major])major=k;
        sum+=raw[a+20+k];
      }
      raw[a+20+major]+=255-sum;
    }
    if(face){
      for(const [j,data] of face.verts.entries()){
        const v=count+j;
        const [x,y,z,u,v0,lid,curve,kind,follow,distance,nx,ny,nz]=data;
        assert(data.every(Number.isFinite));
        shorts.set([x,y,z,kind].map(a=>Math.round(a*32767)),v*16);
        shorts.set([follow,distance].map(a=>Math.round(a*65535)),v*16+6);
        shorts.set([u,v0,lid*64,curve*64].map(a=>Math.round(clamp(a)*32767)),v*16+12);
        raw.set([nx,ny,nz].map(a=>Math.round(clamp(a)*127)),v*32+8);
        raw[v*32+16]=205+names.indexOf(name);
        raw[v*32+20]=255;
      }
    }
    const lists=[detailed,wide,depth].map((list,lod)=>{
      if(lod)for(let i=0;i<list.length;i++)list[i]=remap[list[i]];
      assert(list.every(k=>k<count));
      if(!face)return list;
      // Retain the eyelid loops even in the wide pass to avoid a pop when
      // changing camera. The topology is fixed for the entire performance.
      return join([list,Uint32Array.from(face.tri[lod],i=>i+count)],Uint32Array);
    });
    bake(occlusion,raw,lists[0]);
    if(face){
      for(let i=0;i<vertexCount;i++){
        const x=shorts[i*16]/32767,y=shorts[i*16+1]/32767,z=shorts[i*16+2]/32767;
        const edge=Math.min(face.extent-Math.abs(x-face.centre),face.border-Math.abs(y-face.line));
        // Do not bake the overlap between the two layers into the skin.
        const fade=Math.max(0,1-Math.abs(edge-.002)/.013)*Math.min(1,Math.max(0,(z-.077)/.026));
        const index=i*32+11;
        raw[index]=Math.round(raw[index]+fade*(124-raw[index]));
      }
    }
    const packed=encoder.encodeVertexBufferLevel(raw,vertexCount,32,3);
    blocks.push(packed);
    const levels=lists.map(list=>{
      const encoded=encoder.encodeIndexBuffer(new Uint8Array(list.buffer,list.byteOffset,list.byteLength),list.length,4);
      blocks.push(encoded);
      return {indices:list.length,bytes:encoded.byteLength};
    });
    console.log(name,part?'head':'body',vertexCount,'vertices',levels.map(l=>l.indices/3),'triangles');
    groups.push({count:vertexCount,bytes:packed.byteLength,levels});
  }
  return {groups,mesh:gzipSync(Buffer.concat(blocks),{level:9})};
}

await Promise.all([encoder.ready,simplifier.ready]);
await withStage('build','cast',stage=>{
  const destination=join(stage,'assets/cast'),occlusion=join(stage,'occlusion');
  fs.mkdirSync(destination,{recursive:true});
  execFileSync(process.env.CXX||'c++',['-std=c++17','-O3','tools/occlusion.cpp','-o',occlusion]);
  const write=(file,data)=>fs.writeFileSync(join(destination,file),data);
  write('NOTICE.md',readEntry('NOTICE.md'));
  write('LICENSE',readEntry('LICENSE'));
  const rig=createRig({compactMotion:args.includes('--compact-motion')});
  const cast=[];
  // The recorded archive checksum already covers every model. For a new archive,
  // reject a bad model before conversion, releasing each source after checking it.
  if(archive!==original)for(const name of names)open(name);
  for(const name of names){
    const model=open(name);
    const bind=rig.add(model,name);
    textureMaps(model,name,destination);
    const {groups,mesh}=geometry(model,name,bind,occlusion);
    write(name+'.bin.gz',mesh);
    cast.push({name,source:model.source,groups});
  }
  write('performance.bin.gz',rig.save());
  write('index.json',JSON.stringify(cast,null,2)+'\n');
  const engine=join(stage,'scene.wasm');
  compileEngine(engine);
  installCast(stage,engine);
});
