// Sample the whole animated loop with the production C++ mesh writer.
// Compare the moving fingers against each *current* crystal radius.
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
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
const ranges=new Uint32Array(ram,scene.spans(),7);
// Largest finger gaps over the loop: 123.0, 97.8, 102.3, 125.3 and 114.6 mm.
const reach={elon:.154,mark:.122,jensen:.128,sam:.157,dario:.143};
const people=JSON.parse(readFileSync('assets/cast/index.json')).map(({name},i)=>{
  const points=new Set(indices.subarray(ranges[i],ranges[i+1]));
  const fingers=[],sphere=[];
  for(const k of points){
    const m=vertices[k*10+9];
    if(m===18||m===19)fingers.push(k*10); // DERMIS and NAIL
    if(m===9)sphere.push(k*10); // CRYSTAL
  }
  assert(fingers.length>100&&sphere.length>100);
  return {name,fingers,sphere,clearance:Infinity,widest:0};
});
// Previous-frame motion vectors require individual vertices to follow
// the hand. A nearly circular collar can look fine at both endpoints but
// still jump a third of its circumference as the wrist rotates.
for(const [a,b] of [[18.27910,18.27913],[18.17394,18.17399]]){
  scene.frame(a);const before=vertices.slice(0,scene.baseVertices()*10);
  scene.frame(b);
  let worst=0;
  for(let k=0;k<before.length;k+=10){
    const m=before[k+9];
    if(m!==20&&m!==6&&m!==17)continue;
    const travel=Math.hypot(vertices[k]-before[k],vertices[k+1]-before[k+1],vertices[k+2]-before[k+2]);
    worst=Math.max(worst,travel);
  }
  console.log('Ring, glove and trim travel (mm) at',a,+(1000*worst).toFixed(4));
  assert(worst<.00025,'Unstable moving section at '+a);
}
const samples=240*60;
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
    assert(gap>.001,actor.name+' finger contact at '+t+' seconds');
    assert(gap<reach[actor.name],actor.name+' spell drifts from the hands at '+t+' seconds');
    actor.clearance=Math.min(actor.clearance,gap);
    actor.widest=Math.max(actor.widest,gap);
  }
}
console.log('Minimum finger gap over',samples,'poses per actor in mm',people.map(p=>[p.name,+(p.clearance*1000).toFixed(1)]));
console.log('Maximum finger gap in mm',people.map(p=>[p.name,+(p.widest*1000).toFixed(1)]));

// Project every finger and crystal vertex in the five principal shots.
// Use the measured charge peak so the test also follows changes in timing.
const surfaces=people.map(actor=>actor.fingers.concat(actor.sphere));
const camera=runInNewContext(readFileSync('web/director.js','utf8')+'\ncinemaCamera();',{settings:{penguin:true}});
const charge=new Float32Array(ram,scene.spellFingers(),40);
const heads=new Float32Array(ram,scene.headCentres(),15);
const sub=(a,b)=>a.map((v,j)=>v-b[j]);
const dot=(a,b)=>a.reduce((s,v,j)=>s+v*b[j],0);
const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a];
const norm=a=>a.map(x=>x/Math.hypot(...a));
const vec=(f,k)=>Array.from(f.subarray(k,k+3));
const frames=people.map(()=>[]);
for(let frame=282;frame<867;frame++){
  const t=frame/30;
  const shot=camera.evaluate(t,'director',1/30,scene,0),i=shot.id-2;
  scene.frame(t);
  assert(i>=0&&i<people.length);
  const points=surfaces[i];
  let x=0,y=0,h=0;
  for(const aspect of [9/19.5,1,16/9,21/9]){
    scene.camera(shot.id,shot.yaw,shot.pitch,shot.zoom,aspect,1,shot.portrait);
    const eye=vec(state,30),dir=norm(sub(vec(state,33),eye));
    const right=norm(cross(dir,[0,1,0])),up=cross(right,dir);
    const s=2/state[36];
    const head=vec(heads,i*3);
    const d=sub(head,eye);
    // Allow 14 cm above the tracked centre of the face.
    h=Math.max(h,(dot(d,up)+.14)*s/dot(d,dir));
    const [ex,ey,ez]=eye;
    for(const k of points){
      const a=vertices[k]-ex,b=vertices[k+1]-ey,c=vertices[k+2]-ez;
      const scale=s/(a*dir[0]+b*dir[1]+c*dir[2]);
      assert(scale>0);
      x=Math.max(x,Math.abs(a*right[0]+b*right[1]+c*right[2])*scale/aspect);
      y=Math.max(y,Math.abs(a*up[0]+b*up[1]+c*up[2])*scale);
    }
  }
  frames[i].push({t,x,y,h,c:charge[i*8+3]+charge[i*8+7]});
}
for(const [i,list] of frames.entries()){
  const peak=list.reduce((a,b)=>a.c>b.c?a:b);
  const name=people[i].name;
  const held=list.filter(r=>Math.abs(r.t-peak.t)<.401);
  assert.equal(held.length,25,name+' release too close to a camera cut');
  assert(peak.c>1.4&&list.every(r=>r.h<.96),name+' framing or casting timing');
  const extent=Math.max(...held.map(r=>Math.max(r.x,r.y)));
  assert(extent<.955,name+' hand or spell outside the safe area at release');
  console.log(name,'release at',peak.t.toFixed(2),'s, minimum margin',((1-extent)*50).toFixed(1)+'%');
}

// The opening view on an upright phone. All five start in frame, because a
// visitor with reduced motion sees only that picture. The drift then shows the
// two on the outside closer than the still view of the circle could.
const bodies=people.map((_,i)=>[...new Set(indices.subarray(ranges[i],ranges[i+1]))].map(k=>k*10));
for(const aspect of [9/19.5,390/844,320/568]){
  const look=(t,shot={yaw:0,pitch:0,zoom:1})=>{
    scene.frame(t);
    scene.camera(0,shot.yaw,shot.pitch,shot.zoom,aspect,1,0);
    const eye=vec(state,30),dir=norm(sub(vec(state,33),eye));
    const right=norm(cross(dir,[0,1,0])),s=2/state[36];
    return bodies.map((points,i)=>({
      edge:points.reduce((most,k)=>{
        const d=sub(vec(vertices,k),eye);
        return Math.max(most,Math.abs(dot(d,right)*s/dot(d,dir)/aspect));
      },0),
      size:s/dot(sub(vec(heads,i*3),eye),dir)
    }));
  };
  const first=look(0),film=look(0,camera.evaluate(0,'director',1/30,scene,0));
  assert(first.every(p=>p.edge<1),'Someone is cut off at the start, '+first.map(p=>p.edge.toFixed(2)));
  assert(film.every(p=>p.edge<1),'Someone is cut off at the start of Director, '+film.map(p=>p.edge.toFixed(2)));
  const best=people.map(()=>0);
  for(let t=0;t<52.4;t+=.5)look(t).forEach((p,i)=>{if(p.edge<1)best[i]=Math.max(best[i],p.size/first[i].size)});
  assert(best[0]>1.15&&best[4]>1.15,'The drift never brings an outer performer closer, '+best.map(n=>n.toFixed(2)));
  console.log('Upright opening',aspect.toFixed(3),'edges',first.map(p=>+p.edge.toFixed(2)),'closest',best.map(n=>+n.toFixed(2)));
}
