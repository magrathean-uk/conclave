// Measure the transforms actually sent to the two browser renderers.
// Evaluate the union of the 24, 30 and 60 fps timelines, including the join.
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import assert from 'node:assert/strict';

const {instance:{exports:scene}}=await WebAssembly.instantiate(readFileSync('build/scene.wasm'));
scene.__wasm_call_ctors();scene.init(1);
const ram=scene.memory.buffer;
const data=gunzipSync(readFileSync('assets/cast/performance.bin.gz'));
new Uint8Array(ram,scene.rigBuffer(),data.length).set(data);
assert(scene.bindRig(data.length));
const palette=new Float32Array(ram,scene.jointPalette(),210*12+20);
const tips=new Float32Array(ram,scene.spellFingers(),40);
const starts=Array.from({length:5},(_,i)=>data.readUInt32LE(8+i*112));
const heads=starts.map((_,i)=>205+i);
const wrists=starts.flatMap(i=>[i+8,i+13]);
const all=heads.concat(wrists);
function newSeries(fps){
  return {fps,interval:120/fps,prev:palette.slice(),last:new Float64Array(3*all.length),
    old:tips.slice(),blink:0,pupil:[0,0],head:0,hand:0,count:0,headChange:0,handChange:0,tipSpeed:0,
    energy:new Float64Array(5)};
}
const rates=[24,30,60].map(newSeries);
function measure(s,pose=palette,landmarks=tips){
  if(s.count){
    // Sum column cross products. atan2 also detects rotations near 180°.
    // Compare the angular velocity vectors in world space to catch reversals.
    for(let k=0;k<all.length;k++){
      const offset=12*all[k];
      let x=0,y=0,z=0,dot=0,scale=0;
      for(let j=offset;j<offset+3;j++){
        const a=s.prev[j],b=s.prev[j+4],c=s.prev[j+8];
        const e=pose[j],f=pose[j+4],g=pose[j+8];
        x+=b*g-c*f;y+=c*e-a*g;z+=a*f-b*e;
        dot+=a*e+b*f+c*g;scale+=a*a+b*b+c*c;
      }
      const length=Math.hypot(x,y,z);
      const angle=Math.atan2(length,dot-scale/3)*180/Math.PI;
      const factor=angle/Math.max(length,1e-10);
      const i=k*3,v=s.last;
      const change=s.count<2?0:Math.hypot(x*factor-v[i],y*factor-v[i+1],z*factor-v[i+2]);
      v[i]=x*factor;v[i+1]=y*factor;v[i+2]=z*factor;
      if(k<5){
        s.head=Math.max(s.head,angle);s.headChange=Math.max(s.headChange,change);
        s.energy[k]+=angle;
      }else{
        s.hand=Math.max(s.hand,angle);s.handChange=Math.max(s.handChange,change);
      }
    }
    if(landmarks)for(let k=0;k<40;k+=4){
      const d=Math.hypot(landmarks[k]-s.old[k],landmarks[k+1]-s.old[k+1],landmarks[k+2]-s.old[k+2]);
      s.tipSpeed=Math.max(s.tipSpeed,d*s.fps);
    }
    // Four numbers per performer follow the joints: blink, pupil across,
    // pupil up and smile. The 2.1 poses have none of them.
    if(landmarks)for(let k=210*12;k<pose.length;k+=4){
      const [blink,across,up]=[0,1,2].map(i=>Math.abs(pose[k+i]-s.prev[k+i]));
      s.blink=Math.max(s.blink,blink);
      s.pupil=[Math.max(s.pupil[0],across),Math.max(s.pupil[1],up)];
    }
  }
  if(landmarks)s.old.set(landmarks);
  s.prev.set(pose);s.count++;
}
// Transform the rest ankle centres through the skinned pose. The inverse
// bind frames are rigid, so transposing their axes inverts the translation.
const anchors=starts.flatMap(first=>[17,20].map(i=>{
  const joint=first+i,ptr=8+5*112+108*joint+4;
  const inv=Array.from({length:12},(_,k)=>data.readFloatLE(ptr+4*k));
  const p=[3,6,9].map(c=>-inv[c]*inv[0]-inv[c+1]*inv[1]-inv[c+2]*inv[2]);
  return {joint,p};
}));
let drift=0;
function feet(){
  for(const foot of anchors){
    const {p:[x,y,z],joint}=foot;
    foot.start??=[];
    for(let i=0;i<3;i++){
      const j=12*joint+4*i;
      const p=palette[j]*x+palette[j+1]*y+palette[j+2]*z+palette[j+3];
      foot.start[i]??=p;
      drift=Math.max(drift,Math.abs(p-foot.start[i]));
    }
  }
}
// Measure after the scene has run for forty hours, where a clock that loses
// precision would turn smooth motion into steps.
const late=240*600;
for(let i=0;i<=240*120+5;i++){
  if(i%2&&i%5)continue;
  scene.frame(late+i/120);
  for(const rate of rates)if(i%rate.interval===0&&i<=240*120+rate.interval)measure(rate);
  feet();
}
function check(s){
  const {fps,head,hand,headChange,handChange,tipSpeed,blink,pupil}=s;
  console.log(fps+' fps · peak degrees/frame (head, wrist) and change in degrees/frame²',
    [head,hand,headChange,handChange].map(n=>+n.toFixed(4)),'· fingertip m/s',+tipSpeed.toFixed(3));
  assert(head*fps<110&&headChange*fps*fps<630,'Check the turn or the loop boundary');
  assert(hand*fps<142&&handChange*fps*fps<690,'Check the wrist limits');
  assert(tipSpeed<.77,'Check finger and cuff attachment');
  // A lid can close within one frame at 24 fps, so judge the eyes at 60 fps.
  if(fps!==60)return;
  console.log('Largest change per frame in blink and pupils',blink.toFixed(4),pupil.map(n=>n.toFixed(6)));
  // Up to 0.489 of a full blink, 0.00111 across and 0.00122 up. The pupils
  // have a range of 0.0082 and 0.0068, so a glance from edge to edge is a jump.
  assert(blink<.69,'Eyelids snap');
  assert(pupil[0]<.0016&&pupil[1]<.0017,'Pupils jump');
}
console.log('Largest planted ankle deviation in mm',+(drift*1000).toFixed(4));
for(const s of rates){
  assert.equal(s.count,240*s.fps+2);
  assert(s.energy.every(x=>x>750),'Frozen head');
  check(s);
}
assert(drift<.0001);
// The guest cue is independent of the clock. Include a complete landing and
// the actor's return to ordinary casting as the pose wraps through zero.
for(const start of [39,227,231]){
  const s=newSeries(60);
  for(let i=0;i<=60*17;i++){
    const t=i/60;
    scene.guestCue(t,1);scene.frame(late+start+t);
    measure(s);
  }
  console.log('Guest starting at',start);check(s);
}

// Optional comparison with the bundled 2.1 standalone edition. Read only
// the packed data and use the original WebAssembly for the old poses.
if(process.argv[2]){
  const html=readFileSync(process.argv[2],'utf8');
  const marker='const bundle=';
  const p=html.indexOf(marker);
  assert(p>=0,'Expected the standalone player');
  const bundle=JSON.parse(html.slice(p+marker.length,html.indexOf(';\n',p)));
  const {instance:{exports:old}}=await WebAssembly.instantiate(Buffer.from(bundle.wasm,'base64'));
  old.__wasm_call_ctors();old.init(1);
  const source=gunzipSync(Buffer.from(bundle.binary.performance,'base64'));
  assert.deepEqual(starts,starts.map((_,i)=>source.readUInt32LE(8+i*112)));
  new Uint8Array(old.memory.buffer,old.rigBuffer(),source.length).set(source);
  assert(old.bindRig(source.length));
  const prev=new Float32Array(old.memory.buffer,old.jointPalette(),210*12);
  const before=newSeries(30),after=rates.find(r=>r.fps===30);
  for(let i=0;i<=240*30+1;i++){
    old.frame((i%(240*30))/30);
    measure(before,prev,null);
  }
  assert.equal(before.count,after.count);
  for(const key of ['head','headChange','hand','handChange']){
    console.log('30 fps ·',key,before[key].toFixed(4),'→',after[key].toFixed(4));
  }
  assert(after.head<before.head*.35&&after.headChange<before.headChange*.05);
  assert(after.handChange<before.handChange*.4);
}
