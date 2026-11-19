import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {gunzipSync} from 'node:zlib';
import {resolve,dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),require=createRequire(resolve(root,'package.json')),{build}=require('esbuild');
const {BufferAttribute,BufferGeometry,Mesh,SkinnedMesh,MeshBasicMaterial}=require('three');
const compiled=await build({entryPoints:[join(root,'src/shadow-sidecar.ts')],bundle:true,platform:'node',format:'esm',target:['es2020'],write:false});
const api=await import('data:text/javascript;base64,'+Buffer.from(compiled.outputFiles[0].contents).toString('base64'));
const {loadShadowSidecar,parseShadowSidecar,matchShadowSidecar}=api;
const packed=await readFile(join(root,'assets/world/optimized/cast-shadow-lods-v1.bin'));
const response=bytes=>new Response(bytes,{status:200,headers:{'content-length':String(bytes.length)}});
const sidecar=await loadShadowSidecar('fixture',undefined,async()=>response(packed));
assert(sidecar);
const raw=gunzipSync(packed),rawArray=()=>raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength);

test('pinned real sidecar decompresses all 20 validated records',()=>{
 assert.equal([...sidecar.values()].reduce((sum,items)=>sum+items.length,0),20);
 assert.equal(sidecar.get('Dario_Head')[0].indices.length/3,3104);
 assert.equal(sidecar.get('Dario_Head')[0].inputVertices,1260800);
});

test('missing, corrupt, unavailable crypto and abort use the original path',async()=>{
 const altered=Buffer.from(packed);altered[altered.length-1]^=1;
 assert.equal(await loadShadowSidecar('fixture',undefined,async()=>response(altered)),null);
 assert.equal(await loadShadowSidecar('fixture',undefined,async()=>new Response('',{status:404})),null);
 let invoked=false;assert.equal(await loadShadowSidecar('fixture',undefined,async()=>{invoked=true;return response(packed);},null),null);assert.equal(invoked,false);
 const controller=new AbortController();controller.abort();assert.equal(await loadShadowSidecar('fixture',controller.signal,async()=>{throw Error('must not fetch');}),null);
 const later=new AbortController();const pending=loadShadowSidecar('fixture',later.signal,(_url,{signal})=>new Promise((_resolve,reject)=>signal.addEventListener('abort',()=>reject(Error('aborted')),{once:true})));
 later.abort();assert.equal(await pending,null);
});

test('parser rejects bad magic, truncation and a forged noncontiguous offset',()=>{
 const invalid=new Uint8Array(rawArray());invalid[0]=0;assert.throws(()=>parseShadowSidecar(invalid.buffer));
 assert.throws(()=>parseShadowSidecar(rawArray().slice(0,30)));
 const bad=Buffer.from(raw),headerLength=bad.readUInt32LE(4),header=JSON.parse(bad.subarray(8,8+headerLength).toString());header.entries[0].offset=1;
 const json=Buffer.from(JSON.stringify(header));assert.equal(json.length,headerLength);json.copy(bad,8);
 assert.throws(()=>parseShadowSidecar(bad.buffer.slice(bad.byteOffset,bad.byteOffset+bad.byteLength)),/Invalid shadow sidecar entry/);
});

function fixture(){
 const geometry=new BufferGeometry();geometry.setAttribute('position',new BufferAttribute(new Float32Array([0,0,0,1,0,0,0,1,0]),3));
 geometry.setAttribute('skinIndex',new BufferAttribute(new Uint16Array([0,0,0,0,0,0,0,0,0,0,0,0]),4));
 geometry.setAttribute('skinWeight',new BufferAttribute(new Float32Array([1,0,0,0,1,0,0,0,1,0,0,0]),4));
 geometry.setAttribute('uv',new BufferAttribute(new Float32Array([0,0,1,0,0,1]),2));geometry.setIndex([0,1,2]);
 const source=new SkinnedMesh(geometry,new MeshBasicMaterial());source.name='example';source.skeleton={bones:[{}]};
 return {geometry,source};
}
async function id(source,geometry){const compiled=await build({entryPoints:[join(root,'src/shadow-identity.ts')],bundle:true,platform:'node',format:'esm',write:false});const m=await import('data:text/javascript;base64,'+Buffer.from(compiled.outputFiles[0].contents).toString('base64'));return m.shadowGeometryIdentity(source,geometry);}

test('a matching decoded identity hits; changed position, indices, skin, groups and bone count fall back',async()=>{
 const {source,geometry}=fixture(),identity=await id(source,geometry);
 const record={name:source.name,identity,inputVertices:3,inputIndices:3,target:1,indices:new Uint32Array([0,1,2]),groups:[{start:0,count:3,materialIndex:0}],relativeError:0};
 const store=new Map([[source.name,[record]]]),check=async()=>matchShadowSidecar(store,[source],new Map());
 assert.equal((await check()).size,1);
 geometry.attributes.position.array[0]=.25;assert.equal((await check()).size,0);geometry.attributes.position.array[0]=0;
 geometry.index.array[0]=2;assert.equal((await check()).size,0);geometry.index.array[0]=0;
 geometry.attributes.skinWeight.array[0]=.5;assert.equal((await check()).size,0);geometry.attributes.skinWeight.array[0]=1;
 geometry.attributes.skinIndex.array[0]=1;assert.equal((await check()).size,0);geometry.attributes.skinIndex.array[0]=0;
 source.skeleton.bones.push({});assert.equal((await check()).size,0);source.skeleton.bones.pop();
 geometry.addGroup(0,3,0);assert.equal((await check()).size,0);geometry.clearGroups();
 geometry.setDrawRange(0,0);assert.equal((await check()).size,0);geometry.setDrawRange(0,Infinity);
 source.material=[source.material];assert.equal((await check()).size,0);source.material=source.material[0];
 geometry.attributes.uv.array[0]=.8;assert.equal((await check()).size,1,'irrelevant UV changes use current attributes with the same indices');
 assert.equal((await matchShadowSidecar(store,[source],new Map(),()=>true)).size,0);
});
