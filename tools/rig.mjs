// Compile glTF's animation channels into a random-access stream for C++.
// The animated keys are uniformly spaced at either 24 or 48 Hz. Static
// channels need no samples. Quantise relative to the first key so micrometre
// translations do not lose precision in large world-space coordinates.
import assert from 'node:assert/strict';
import {performanceRotation} from './performance.mjs';
import {gzipSync} from 'node:zlib';
const bytes=a=>Buffer.from(a.buffer,a.byteOffset,a.byteLength);
const floats=values=>bytes(new Float32Array(values));
const uints=values=>bytes(new Uint32Array(values));
export function createRig({compactMotion=false}={}){
  const joints=[],actors=[],tracks=[];
  let cursor=0;
  function channel(initial,keys,dim){
    const base=keys?[...keys.subarray(0,dim)]:[...initial];
    if(dim===3)base.push(0);
    let span=0;
    if(keys)for(let i=0;i<keys.length;i++)span=Math.max(span,Math.abs(keys[i]-base[i%dim]));
    const hz=span>0.00001?(keys.length/dim-1)/240:0;
    const k=hz?span/32767:0;
    const offset=cursor;
    if(hz){
      assert(hz===24||hz===48);
      // Second differences keep the distributed data small. C++ undoes the
      // predictor once on load and can then sample either way round the loop.
      const delta=new Int16Array(keys.length);
      const last=[0,0,0,0],vel=[0,0,0,0];
      for(let i=0;i<delta.length;i++){
        const j=i%dim,now=Math.round((keys[i]-base[j])/k);
        delta[i]=now-last[j]-vel[j];vel[j]=now-last[j];last[j]=now;
      }
      tracks.push(bytes(delta));cursor+=delta.length;
    }
    return Buffer.concat([floats([...base,k]),uints([offset,hz])]);
  }
  function add({json:g,read},name){
    const skin=g.skins[0],start=joints.length;
    const root=g.nodes.find(n=>n.name.endsWith('_Rig'));
    const indices=skin.joints;
    const inverse=read(skin.inverseBindMatrices);
    const bindings=new Map();
    for(const a of g.animations){
      for(const {sampler,target:{node,path}} of a.channels){
        const s=a.samplers[sampler];
        assert(!s.interpolation||s.interpolation==='LINEAR');
        const time=read(s.input),keys=read(s.output);
        assert(time.every((v,i)=>Math.abs(v-240*i/(time.length-1))<.00002));
        if(path==='scale'){
          assert(keys.every(v=>Math.abs(v-1)<.00005));continue;
        }
        assert(keys.length===time.length*(path==='rotation'?4:3));
        bindings.set(node+':'+path,keys);
      }
    }
    assert(root.scale.every(s=>Math.abs(s-root.scale[0])<.00001));
    const origin=root.translation;
    const angle=2*Math.atan2(root.rotation[1],root.rotation[3]);
    const parts=[uints([start,indices.length]),floats([...origin,angle,root.scale[0]])];
    for(const id of ['OrbAnchor','HandShapeAnchor','HandSupportAnchor']){
      const node=g.nodes.findIndex(n=>n.name===id);
      const keys=bindings.get(node+':translation');
      assert(keys);
      const staticPalm=compactMotion&&id!=='OrbAnchor';
      parts.push(staticPalm?channel(keys.subarray(0,3),null,3):channel(null,keys,3));
    }
    actors.push(Buffer.concat(parts));
    for(const [i,nodeId] of indices.entries()){
      const n=g.nodes[nodeId];
      const parent=g.nodes.findIndex(p=>p.children?.includes(nodeId));
      const p=indices.indexOf(parent);
      assert(p<i&&(p>=0||g.nodes[parent]===root),'Joints must be topologically ordered');
      const m=inverse.subarray(16*i,16*(i+1));
      // Positions are stored relative to the source rig centre. Fold its
      // translation into the inverse bind matrix before reducing to 3x4.
      const inv=[0,1,2].map(k=>m[k+12]+m[k]*origin[0]+m[k+4]*origin[1]+m[k+8]*origin[2]);
      for(let j=0;j<3;j++)inv.push(...m.subarray(j*4,j*4+3));
      joints.push(Buffer.concat([
        uints([p<0?0xffffffff:start+p]),floats(inv),
        channel(n.translation??[0,0,0],bindings.get(nodeId+':translation'),3),
        channel(n.rotation??[0,0,0,1],performanceRotation(bindings.get(nodeId+':rotation'),i,actors.length-1),4)
      ]));
    }
    assert.equal(g.nodes[indices[14]].name,'Head');
    console.log(name,indices.length,'joints',g.animations.length,'clips');
    return {start,origin};
  }
  function save(){
    assert(actors.length===5&&joints.length===205&&cursor<=8*1024*1024);
    const tag=compactMotion?0x52494732:0x52494731;
    const raw=Buffer.concat([uints([tag,cursor]),...actors,...joints,...tracks]);
    assert.equal(raw.length,8+112*5+108*205+cursor*2);
    console.log('Motion stream',cursor,'samples');
    return gzipSync(raw,{level:9});
  }
  return {add,save};
}
