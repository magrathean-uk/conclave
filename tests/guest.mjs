// Check the whole ending, including the handoff to Sam, with the real cast.
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
import {MeshoptDecoder} from 'meshoptimizer';

const {instance:{exports:e}}=await WebAssembly.instantiate(readFileSync('build/scene.wasm'));
e.__wasm_call_ctors();
e.init();
const mem=e.memory.buffer;
const rig=gunzipSync(readFileSync('assets/cast/performance.bin.gz'));
new Uint8Array(mem,e.rigBuffer(),rig.length).set(rig);
assert(e.bindRig(rig.length));
const state=new Float32Array(mem,e.frame(52.8),40);
const palette=new Float32Array(mem,e.jointPalette(),210*12+20);
const plain=palette.slice();
const sizes=new Uint32Array(mem,e.buffers(1),6);
const [vertexPtr,indexPtr,,,nv,ni]=sizes;
const guestStart=e.baseVertices();
const fields=new Float32Array(mem,e.guestPosition(),21);
const marks=new Float32Array(mem,e.guestPrints(),26*4);
const saved=marks.slice();
// The snow shader finds the nearest print by an estimate. Take its numbers from
// the shader itself.
const ground=readFileSync('gpu/ground.wgsl','utf8');
const print=Object.fromEntries(['XMIN','XMAX','ZMIN','ZMAX','WALK','PIVOT','TURN','RATE','REACH','STEP'].map(name=>{
  const found=ground.match(new RegExp('const PRINT_'+name+'(?:: *\\w+)? *= *(-?[\\d.]+)'));
  assert(found,'gpu/ground.wgsl has no constant PRINT_'+name);
  return [name,Number(found[1])];
}));
for(let n=0;n<26;n++){
  const [x,z,u,v]=marks.slice(n*4,n*4+4);
  const k=n<18?n:n+18;
  assert(Math.abs(Math.hypot(u,v)-1)<1e-4,'Print direction must be normalised');
  assert(x>print.XMIN&&x<print.XMAX&&z<print.ZMAX&&z>print.ZMIN,'Print outside track');
  // Include the entire pad and its edge, on both sides of the pivot.
  for(const offset of [-.08,-.04,0,.04,.08]){
    const depth=z+offset;
    const middle=Math.trunc((depth<print.TURN?print.PIVOT:print.WALK)-print.RATE*depth);
    assert(Math.abs(middle-n)<=print.REACH,'Print '+n+' outside search window at '+depth);
  }
  const time=k*print.STEP;
  e.guestCue(time,1);e.frame(39+time);
  const foot=new Float32Array(mem,vertexPtr+guestStart*40,1220*10);
  let near=false;
  for(let j=0;j<foot.length-9;j+=10){
    if(foot[j+9]===29&&Math.hypot(foot[j]-x,foot[j+2]-z)<.018&&
       Math.abs(foot[j+1]-e.groundLevel(x,z))<.023)near=true;
  }
  assert(near,'No planted toes at strike '+k);
}
const spans=new Uint32Array(mem,e.spans(),7);
assert.equal(e.guestHairStart(),spans[6]-(9600+6100)*3);
const vertices=new Float32Array(mem,vertexPtr+guestStart*40,(nv-guestStart)*10);
const elements=new Uint32Array(mem,indexPtr+spans[5]*4,ni-spans[5]);
const original=elements.slice();
const dyes=()=>vertices.filter((_,j)=>j%10>5),painted=dyes();
assert(elements.every(x=>x>=guestStart&&x<nv));
const sub=(a,b)=>a.map((v,j)=>v-b[j]);
const dot=(a,b)=>a.reduce((s,v,j)=>s+v*b[j],0);
const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a];
const normal=a=>a.map(x=>x/Math.hypot(...a));
const distance=(a,b)=>Math.hypot(...sub(a,b));
const vec=(f,k)=>Array.from(f.subarray(k,k+3));
let top=0,rest,previous,peak=0,pose;
// The head and the eyes move with the body. Largest change relative to the
// root in one frame: 17.9 mm for the head and 25.3 mm for the eyes.
function steady(t,root,head,eyes){
  const now=[sub(head,root),sub(eyes,root)];
  if(pose){
    assert(distance(now[0],pose[0])<.025,'Head jumps on the body at '+t);
    assert(distance(now[1],pose[1])<.036,'Eyes jump on the body at '+t);
  }
  pose=now;
}
// A foot carries the body from its strike for half a stride. Everything below
// the ankle must stand still for that time, also when he turns on the spot.
const shoe=642,legEnd=24; // Vertices of one leg with its shoe, and of the leg above it.
const middleOf=(foot,a,b)=>[0,1,2].map(c=>{let sum=0;for(let j=a;j<b;j++)sum+=vertices[(foot*shoe+j)*10+c];return sum/(b-a)});
let slide=0,steps=0;
for(let k=0;k<45;k++){
  const foot=k%2;
  let held;
  for(const part of [.004,.17,.33,.5]){
    const t=k*print.STEP+part*2*print.STEP;
    if(t>11.81)continue; // He takes off.
    e.guestCue(t,1);e.frame(39+t);
    const now=vertices.slice((foot*shoe+legEnd)*10,(foot+1)*shoe*10);
    held??=now;
    for(let j=0;j<now.length;j+=10)slide=Math.max(slide,Math.hypot(now[j]-held[j],now[j+1]-held[j+1],now[j+2]-held[j+2]));
  }
  const n=k<18?k:k-18;
  if(!held||n>=26||(k>=18&&k<36))continue;
  // From the middle of the heel to the middle toe, against the print.
  const [hx,,hz]=middleOf(foot,legEnd,150),[tx,,tz]=middleOf(foot,482,562);
  const [x,z,u,v]=marks.slice(n*4,n*4+4),length=Math.hypot(tx-hx,tz-hz);
  assert(((tx-hx)*u+(tz-hz)*v)/length>.9999,'The shoe turns away from print '+n);
  steps++;
}
assert.equal(steps,26);
assert(slide<.0003,'A planted foot slides '+(1000*slide).toFixed(2)+' mm');
const max={x:0,y:0};
let shot=-1,view,calm=0,cut=Infinity;
for(let i=0;i<510;i++){
  const t=i/30;
  e.guestCue(t,1);
  e.frame(t+39);
  const root=vec(fields,0),seat=vec(fields,3),head=vec(fields,6),book=vec(fields,9),eyes=vec(fields,12);
  assert(fields.every(Number.isFinite));
  assert.deepEqual([...sizes.subarray(4)],[nv,ni]);
  assert.equal(spans[6],ni);
  assert.equal(e.baseVertices(),guestStart);
  if(i%15===0||i===509){
    assert.deepEqual(elements,original,'Index order changed at frame '+i);
    assert.deepEqual(dyes(),painted,'Colours changed at frame '+i);
    assert(vertices.every(Number.isFinite),'Invalid geometry at frame '+i);
  }
  // Largest step per frame: 32.1 mm on foot, 183 mm in the hop and 10.9 mm
  // on the shoulder, just after he lands.
  const [phase,reach]=t<11.83?['walk',.045]:t<12.67?['hop',.28]:['ride',.016];
  if(previous)assert(distance(root,previous)<reach,'A discontinuity in the '+phase+' at '+t);
  previous=root;
  steady(t,root,head,eyes);
  if(t<11.83)assert(Math.abs(root[1]-e.groundLevel(root[0],root[2]))<.001);
  if(t>=5.52){
    rest??=book;
    assert(distance(book,rest)<1e-5,'Laptop drifted');
    assert(Math.abs(book[1]-e.groundLevel(book[0],book[2])-.0098)<.001);
  }
  if(t>=12.67)assert(distance(root,seat)<1e-4,'Lost contact at '+t);
  if(root[1]>top){top=root[1];peak=t}
  if(i===414){
    assert.notDeepEqual(palette,plain);
    const ids=Array.from({length:5},(_,j)=>j).filter(j=>palette.slice((205+j)*12,(206+j)*12).some((x,k)=>x!==plain[(205+j)*12+k]));
    assert.deepEqual(ids,[3],'Only Sam should look up');
  }
  // The picture may only jump where the number of the shot changes. The film
  // drops its history and closes the shutter there.
  e.guestCamera(16/9);
  const eyeAt=vec(state,30),aimAt=vec(state,33),number=e.guestShot(t);
  if(view){
    const jump=distance(eyeAt,view.eyeAt)+distance(aimAt,view.aimAt);
    if(number===shot)calm=Math.max(calm,jump);
    else{assert.equal(number,shot+1);cut=Math.min(cut,jump)}
  }
  view={eyeAt,aimAt};shot=number;
  for(const aspect of [9/19.5,1,16/9,21/9]){
    e.guestCamera(aspect);
    assert(state.every(Number.isFinite)&&state[36]>.25);
    const eye=vec(state,30),dir=normal(sub(vec(state,33),eye));
    const right=normal(cross(dir,[0,1,0])),up=cross(right,dir);
    for(const centre of [head,eyes]){
      const pos=sub(centre,eye),z=dot(pos,dir);
      assert(z>.36,'Camera intersects the guest');
      const x=2*Math.abs(dot(pos,right))/(z*state[36]*aspect);
      const y=2*Math.abs(dot(pos,up))/(z*state[36]);
      max.x=Math.max(x,max.x);max.y=Math.max(y,max.y);
      assert(x<1&&y<1,'Head outside frame '+[t,aspect,x,y].join(', '));
    }
  }
}
assert.equal(shot,6);assert.equal(e.guestShot(-1),-1);
// Up to 63 mm per frame within a shot, eye and target together, and at least
// 238 mm at a cut.
assert(calm<.09&&cut>.17,'The camera cuts at another time than the shot number '+[calm,cut]);
assert(peak>12.2&&peak<12.67&&top>1.56);
// The shot stays wide but the cast, fire and guest keep moving. Check
// continuity through the former end, the cast loop and a long unattended run.
let wide,firstHead,firstLook,firstFire,breathing=0,turn=0,flicker=0;
for(const t of [...Array.from({length:420},(_,i)=>17+i/30),56,200.98,201,201.02,240,300,3600,14400]){
  e.guestCue(t,1);e.frame(t+39);
  e.guestCamera(16/9);
  const camera=state.slice(30,37);
  wide??=camera;
  assert.deepEqual(camera,wide,'Last shot moved at '+t);
  assert(fields.every(Number.isFinite)&&state.every(Number.isFinite));
  const root=vec(fields,0),head=vec(fields,6),look=sub(vec(fields,12),head);
  assert(distance(root,vec(fields,3))<1e-4,'Seat drifted at '+t);
  assert(distance(vec(fields,9),rest)<1e-5,'Laptop moved at '+t);
  if(t<31){
    // He sways with Sam by up to 4.8 mm per frame.
    assert(distance(root,previous)<.007,'Snap on the shoulder at '+t);
    previous=root;
    steady(t,root,head,vec(fields,12));
    firstHead??=sub(head,root);firstLook??=look;firstFire??=state[38];
    breathing=Math.max(breathing,distance(firstHead,sub(head,root)));
    turn=Math.max(turn,distance(firstLook,look));
    flicker=Math.max(flicker,Math.abs(firstFire-state[38]));
  }else assert(vertices.every(Number.isFinite),'Invalid guest at '+t);
}
assert(breathing>.002&&turn>.02&&flicker>.04,'The final shot froze');
console.log('Continuous wide shot and live guest passed, shoulder contact sampled up to four hours');
// The visit goes on for days. A 32-bit clock would repeat a pose in slow motion.
let still=0;
for(let i=0,last;i<40;i++){
  e.guestCue(4e5+i/480,1);e.frame(4e5+39+i/480);
  const now=vec(fields,6);
  if(last&&distance(now,last)===0)still++;
  last=now;
}
assert(still<4,'He moves in steps after days, '+still+' of 39 frames repeat');
// The default snow keeps the look he has without weather. A storm moves the
// scarf, and without snow on the ground he has none on his head.
const dress=(...weather)=>{e.guestCue(20,1,...weather);e.frame(59);return vertices.slice()};
const moved=(a,b,material)=>{let most=0;for(let j=0;j<a.length;j+=10)if(a[j+9]===material)most=Math.max(most,Math.hypot(a[j]-b[j],a[j+1]-b[j+1],a[j+2]-b[j+2]));return most};
const flurry=dress(),storm=dress(1.92,1),bare=dress(.41,0);
e.conditions(59,3,0,0,1,0,1);
assert.deepEqual(dress(e.airDrive(),1),flurry);
assert(moved(flurry,storm,26)>.03&&moved(flurry,storm,25)===0&&moved(flurry,storm,32)===0,'Only the scarf follows the wind');
assert(moved(flurry,bare,32)>.001,'The snow on his head ignores the weather');
// The P shortcut can begin anywhere in the four-minute animation. Exercise
// independent starts, including hops across the wrap back to frame zero.
const sam=new Float32Array(mem,e.headCentres()+36,3);
// Compare his seat with the jacket that the renderers skin, not with the point
// on the spine that he follows.
await MeshoptDecoder.ready;
const coat=JSON.parse(readFileSync('assets/cast/index.json')).find(a=>a.name==='sam').groups[0];
const cloth=Buffer.alloc(coat.count*32);
MeshoptDecoder.decodeVertexBuffer(cloth,coat.count,32,gunzipSync(readFileSync('assets/cast/sam.bin.gz')).subarray(0,coat.bytes));
function skinned(p){
  const at=[0,0,0],n=[0,0,0];
  for(let k=0;k<4;k++){
    const w=cloth[p+20+k]/255,m=cloth[p+16+k]*12;
    if(w)for(let r=0;r<3;r++)for(let c=0;c<4;c++){
      at[r]+=w*palette[m+4*r+c]*(c<3?cloth.readInt16LE(p+2*c)/32767:1);
      if(c<3)n[r]+=w*palette[m+4*r+c]*cloth.readInt8(p+8+c);
    }
  }
  return [...at,...normal(n)];
}
e.guestCue(20,1);e.frame(59);
const shoulder=[];
for(let p=0;p<cloth.length;p+=3*32)if(distance(skinned(p).slice(0,3),vec(fields,3))<.25)shoulder.push(p);
assert(shoulder.length>1500);
// Signed distance from the lowest or deepest vertex to the nearest cloth.
function clearance(jacket,from,to,step){
  let least=Infinity;
  for(let j=from*10;j<to*10;j+=step*10){
    let near=Infinity,side=0;
    for(const [x,y,z,nx,ny,nz] of jacket){
      const a=vertices[j]-x,b=vertices[j+1]-y,c=vertices[j+2]-z,d=a*a+b*b+c*c;
      if(d<near){near=d;side=a*nx+b*ny+c*nz}
    }
    least=Math.min(least,side);
  }
  return least;
}
const seat={body:[Infinity,-Infinity],inner:[Infinity,-Infinity],outer:[Infinity,-Infinity]};
let closest=Infinity,farthest=0,pairEdge=0;
for(let n=0;n<48;n++){
  const start=(n*5+.61)%240;
  for(const elapsed of [12.68,13.76,14.22,15.55,16.18,18.6,24.2,240.01]){
    e.guestCue(elapsed,1);
    e.frame(start+elapsed);
    assert(distance(vec(fields,0),vec(fields,3))<1e-4);
    assert(fields.every(Number.isFinite));
    if(elapsed===13.76||elapsed===24.2){
      const jacket=shoulder.map(skinned);
      // The lower half of the body and the two shoes.
      for(const [part,gap] of [['body',clearance(jacket,2*shoe,2*shoe+20*67,4)],
          ['inner',clearance(jacket,legEnd,shoe,2)],['outer',clearance(jacket,shoe+legEnd,2*shoe,2)]])
        seat[part]=[Math.min(seat[part][0],gap),Math.max(seat[part][1],gap)];
    }
    const gap=distance(vec(fields,6),Array.from(sam));
    closest=Math.min(closest,gap);farthest=Math.max(farthest,gap);
    if(elapsed>=16.09){
      // Switching to Sam should keep both heads inside a phone portrait
      // as well as a landscape close-up, throughout the performance.
      for(const portrait of [0,1])for(const aspect of [9/19.5,1,16/9]){
        e.camera(5,0,0,1,aspect,1,portrait);
        const eye=vec(state,30),dir=normal(sub(vec(state,33),eye));
        const right=normal(cross(dir,[0,1,0])),up=cross(right,dir);
        for(const [centre,radius] of [[Array.from(sam),.125],[vec(fields,6),.13]]){
          const delta=sub(centre,eye),half=dot(delta,dir)*state[36]/2;
          pairEdge=Math.max(pairEdge,(Math.abs(dot(delta,right))+radius)/(half*aspect),
            (Math.abs(dot(delta,up))+radius)/half);
        }
      }
      continue;
    }
    if(elapsed<13.18)continue;
    for(const aspect of [9/19.5,16/9]){
      e.guestCamera(aspect);
      const eye=vec(state,30),dir=normal(sub(vec(state,33),eye));
      const right=normal(cross(dir,[0,1,0])),up=cross(right,dir);
      for(const centre of [Array.from(sam),vec(fields,6)]){
        const delta=sub(centre,eye),half=dot(delta,dir)*state[36]/2;
        assert(Math.abs(dot(delta,right))<half*aspect&&Math.abs(dot(delta,up))<half,
          'Preview lost its subject at '+[start,elapsed,aspect]);
      }
    }
  }
}
assert(closest>.148&&farthest<.515,'Check shoulder offset '+[closest,farthest]);
assert(pairEdge<.97,'Head cropped in the paired close-up '+pairEdge);
// He sinks into the soft shoulder by 69 to 78 mm. One shoe presses into the
// front of the jacket by 27 to 32 mm and the other rests on it within 7 mm.
const inside=([low,high],from,to)=>low>from&&high<to;
assert(inside(seat.body,-.092,-.054)&&inside(seat.inner,-.045,-.014)&&inside(seat.outer,-.018,.014),
  'He floats above the shoulder or sinks into it '+JSON.stringify(seat));
console.log('48 additional visit starts through the full cast loop passed, paired framing',pairEdge);
e.guestCue(-1,1);
e.frame(52.8);
// The engine writes the track only when asked, so ask again.
e.guestPrints();
assert.deepEqual(marks,saved,'Track must not depend on a previous playback');
assert.deepEqual(palette,plain,'Switching off must restore the original cast pose');
console.log('510 frames · four aspect ratios · laptop grounded · Sam tracks the jump · body in the jacket by',seat.body.map(d=>(-1000*d).toFixed(0)).reverse().join(' to '),'mm · peak',top.toFixed(3),'m at',peak.toFixed(2),'s · max projected offset',max);
