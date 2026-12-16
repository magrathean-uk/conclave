// Repair exported head cuts once at asset preparation. Rotations here are
// local to the chest and near neutral. Work in its tangent space so the
// breathing signal survives under the replacement turn, including both ends.
import assert from 'node:assert/strict';
const pi=Math.PI;
const ease=x=>x<=0?0:x>=1?1:x*x*x*(10+x*(-15+x*6));
const normalise=(v,i)=>{
  const r=Math.hypot(v[i],v[i+1],v[i+2],v[i+3]);
  assert(r>.5&&r<1.5);
  for(let j=0;j<4;j++)v[i+j]/=r;
};

export function healHead(q,actor){
  const frames=q.length/4-1, rate=frames/240;
  const track=new Float64Array(3*(frames+1));
  const repairs=[];
  for(let i=0;i<=frames;i++){
    const x=q[4*i],y=q[4*i+1],z=q[4*i+2],w=q[4*i+3];
    assert(Math.abs(w)>.9,'Unexpected local head frame');
    const h=Math.hypot(x,y,z);
    const s=(h<1e-9?2:2*Math.atan2(h,Math.abs(w))/h)*Math.sign(w);
    track.set([s*x,s*y,s*z],3*i);
    if(!i)continue;
    const delta=[0,1,2].map(j=>track[3*i+j]-track[3*i+j-3]);
    const size=Math.hypot(...delta)*180/pi;
    if(size>2)repairs.push({i,size,delta});
  }
  // The source rig revision is pinned by the manifest. A different set of
  // cuts merits a fresh look instead of smoothing a new performance blindly.
  assert.equal(repairs.length,7,'Recheck head transitions for this source');
  for(const [k,{i,size,delta}] of repairs.entries()){
    const shift=.112*(((actor*3+k*(actor+1))%5)-2);
    const span=.41+.018*size+.04*((actor+2*k)%3);
    const start=i-.5+(shift-.5*span)*rate;
    for(let j=Math.floor(start);j<=Math.ceil(start+span*rate);j++){
      const blend=ease((j-start)/(span*rate))-(j>=i?1:0);
      for(let a=0;a<3;a++)track[3*j+a]+=blend*delta[a];
    }
  }
  // The old gaze correction rolled the ear towards the shoulder by more
  // than it turned the face. Preserve a small tilt and leave room for gaze.
  const clean=new Float32Array(q.length);
  for(let i=0;i<=frames;i++){
    const x=track[3*i],y=.72*track[3*i+1],z=.28*track[3*i+2];
    const angle=Math.hypot(x,y,z),s=angle<1e-8?.5:Math.sin(angle/2)/angle;
    clean.set([x*s,y*s,z*s,Math.cos(angle/2)],4*i);
  }
  return clean;
}

// Short symmetric filter on rotation channels only. It rounds out the hard
// wrist limits in the exports without delaying the palms or softening feet.
export function performanceRotation(keys,bone,actor){
  if(!keys||bone<2||bone>14)return keys;
  const q=bone===14?healHead(keys,actor):keys;
  const frames=q.length/4-1;
  const taps=frames>240*24?[1,8,28,56,70,56,28,8,1]:[1,4,6,4,1];
  const out=new Float32Array(q.length);
  for(let i=0;i<frames;i++){
    const p=i*4;
    for(let j=0;j<taps.length;j++){
      const b=4*((i+j-(taps.length>>1)+frames)%frames);
      const dot=q[p]*q[b]+q[p+1]*q[b+1]+q[p+2]*q[b+2]+q[p+3]*q[b+3];
      const w=taps[j]*(dot<0?-1:1)/(taps.length===5?16:256);
      for(let k=0;k<4;k++)out[p+k]+=q[b+k]*w;
    }
    normalise(out,p);
  }
  out.set(out.subarray(0,4),4*frames);
  return out;
}
