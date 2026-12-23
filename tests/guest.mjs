// Check the whole ending, including the handoff to Sam, with the real cast.
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import assert from 'node:assert/strict';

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
const [vertexPtr,indexPtr,,,nv,ni]=new Uint32Array(mem,e.buffers(1),6);
const guestStart=e.baseVertices();
const fields=new Float32Array(mem,e.guestPosition(),21);
const marks=new Float32Array(mem,e.guestPrints(),26*4);
const saved=marks.slice();
for(let n=0;n<26;n++){
  const [x,z,u,v]=marks.slice(n*4,n*4+4);
  const k=n<18?n:n+18;
  assert(Math.abs(Math.hypot(u,v)-1)<1e-4,'Print direction must be normalised');
  assert(x>.68&&x<2.18&&z<3.4&&z> -1.35,'Print outside track');
  // Include the entire pad and its edge, on both sides of the pivot.
  for(const offset of [-.08,-.04,0,.04,.08]){
    const depth=z+offset;
    const middle=Math.trunc((depth<.125?19.12:17.12)-5*depth);
    assert(Math.abs(middle-n)<=2,'Print '+n+' outside search window at '+depth);
  }
  const time=k*.263;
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
const vertices=new Float32Array(mem,vertexPtr+guestStart*40,(nv-guestStart)*10);
const elements=new Uint32Array(mem,indexPtr+spans[5]*4,ni-spans[5]);
const original=elements.slice();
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
const max={x:0,y:0};
for(let i=0;i<510;i++){
  const t=i/30;
  e.guestCue(t,1);
  e.frame(t+39);
  const root=vec(fields,0),seat=vec(fields,3),head=vec(fields,6),book=vec(fields,9),eyes=vec(fields,12);
  assert(fields.every(Number.isFinite));
  assert.equal(e.count(1,0),nv);
  assert.equal(e.count(1,1),ni);
  assert.equal(spans[6],ni);
  assert.equal(e.baseVertices(),guestStart);
  if(i%15===0||i===509){
    assert.deepEqual(elements,original,'Index order changed at frame '+i);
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
// The P shortcut can begin anywhere in the four-minute animation. Exercise
// independent starts, including hops across the wrap back to frame zero.
const sam=new Float32Array(mem,e.headCentres()+36,3);
let closest=Infinity,farthest=0,pairEdge=0;
for(let n=0;n<48;n++){
  const start=(n*5+.61)%240;
  for(const elapsed of [12.68,13.76,14.22,15.55,16.18,18.6,24.2,240.01]){
    e.guestCue(elapsed,1);
    e.frame(start+elapsed);
    assert(distance(vec(fields,0),vec(fields,3))<1e-4);
    assert(fields.every(Number.isFinite));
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
console.log('48 additional visit starts through the full cast loop passed, paired framing',pairEdge);
e.guestCue(-1,1);
e.frame(52.8);
// The engine writes the track only when asked, so ask again.
e.guestPrints();
assert.deepEqual(marks,saved,'Track must not depend on a previous playback');
assert.deepEqual(palette,plain,'Switching off must restore the original cast pose');
console.log('510 frames · four aspect ratios · laptop grounded · Sam tracks the jump · seat locked · peak',top.toFixed(3),'m at',peak.toFixed(2),'s · max projected offset',max);
