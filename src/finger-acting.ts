/** Candidate only. Explicit hand-owner metadata; restore -> original mixer -> ensemble -> fingers. */
export type Side='L'|'R';
export type Digit='Index'|'Middle'|'Ring'|'Little'|'Thumb';
export type Segment='CMC'|'MCP'|'PIP'|'DIP'|'IP';
type XYZ=[number,number,number]; type Q=[number,number,number,number];
export interface FingerNode {
  name:string; parent?:FingerNode|null;
  quaternion:{x:number;y:number;z:number;w:number;set(x:number,y:number,z:number,w:number):unknown};
  getObjectByName(name:string):FingerNode|undefined;
}
export interface JointMetadata {
  nodeName:string; parentName:string; side:Side; digit:Digit; segment:Segment;
  appended:true; flexAxis:XYZ; safeMaxFlexRadians:number;
  ownerReviewedFlexCapRadians?:number;
  oppositionAxis?:XYZ; safeMaxOppositionRadians?:number;
  ownerReviewedOppositionCapRadians?:number;
}
export interface FingerContract {
  schemaVersion:1; status:'pending'|'proof-enabled'|'qa-approved'; actorId:string;
  clockId:'conclave.scene.visible.seconds'; originalJointNames:string[];
  joints:JointMetadata[];
}
export interface FingerBeat {start:number;end:number;lead:'L'|'R';id:string}
export interface EnergyCue {
  gestureEnergy:number;breath:number;naturalReturn:number;
  gather?:number;controlledPeak?:number;
}
export const FINGER_CLOCK={id:'conclave.scene.visible.seconds',inputField:'sceneVisibleSeconds',
  durationSeconds:120,sceneSeed:20260930} as const;
const rad=(d:number)=>d*Math.PI/180;
const clamp=(x:number)=>Math.max(0,Math.min(1,x));
const ease=(x:number)=>{const u=clamp(x);return u*u*u*(u*(u*6-15)+10);};
export function wrapFingerTime(t:number):number {
  if(!Number.isFinite(t))throw new TypeError('finite absolute visible time required');
  return ((t%120)+120)%120;
}
function checkSchedule(beats:readonly FingerBeat[]):void {
  if(beats.length!==57||Math.abs(beats[0].start)>1e-9||Math.abs(beats[56].end-120)>1e-9)
    throw new Error('Retained 57-beat/120-second schedule required');
  beats.forEach((b,i)=>{
    if(!Number.isFinite(b.start)||!Number.isFinite(b.end)||b.end<=b.start||
      (b.lead!=='L'&&b.lead!=='R')||(i>0&&Math.abs(b.start-beats[i-1].end)>1e-8))
      throw new Error('Invalid or discontinuous retained beat schedule');
  });
}
function shapeWeight(beats:readonly FingerBeat[],side:Side,t:number):number {
  const time=wrapFingerTime(t);
  let i=beats.findIndex(b=>time>=b.start&&time<b.end);if(i<0)i=beats.length-1;
  const current=beats[i],previous=beats[(i+beats.length-1)%beats.length];
  // The old .35 s handover could look like a finger snap at 30 FPS.
  // A .60 s transfer remains inside the retained shortest 2 s beat, with
  // zero endpoint velocity/acceleration and the original digit staggering.
  const w=ease((time-current.start)/.60);
  return Number(previous.lead===side)*(1-w)+Number(current.lead===side)*w;
}
function identityPhase(actorId:string):number {
  let n=20260930;for(let i=0;i<actorId.length;i++)n=(Math.imul(n^actorId.charCodeAt(i),16777619))>>>0;
  return (n%1000)/1000*Math.PI*2;
}
export function sampleFingerIntent(beats:readonly FingerBeat[],actorId:string,sceneVisibleSeconds:number,
  phaseVisibleSeconds:number,joint:JointMetadata,cue:EnergyCue,motionScale=1) {
  if(!Number.isFinite(phaseVisibleSeconds)||!Number.isFinite(motionScale))throw new TypeError('finite phase and scale required');
  for(const value of [cue.gestureEnergy,cue.breath,cue.naturalReturn])if(!Number.isFinite(value))throw new TypeError('finite deterministic energy cue required');
  const digitIndex=['Index','Middle','Ring','Little','Thumb'].indexOf(joint.digit);
  const stageDelay={CMC:0,MCP:0,PIP:.035,DIP:.07,IP:.05}[joint.segment];
  const t=wrapFingerTime(sceneVisibleSeconds+phaseVisibleSeconds-digitIndex*.12-stageDelay);
  const shape=shapeWeight(beats,joint.side,t),support=1-shape;
  const individual=identityPhase(actorId)+(joint.side==='L'?.9:2.2)+digitIndex*.72;
  // Integer-frequency periodic motion; thumb/digits and support/shape are deliberately staggered.
  const curlWave=.5+.5*Math.sin(2*Math.PI*5*t/120+individual);
  const fineWave=.5+.5*Math.sin(2*Math.PI*9*t/120+individual*.63);
  const energy=clamp(cue.gestureEnergy),breath=clamp(cue.breath),recovery=clamp(cue.naturalReturn);
  const peak=Number.isFinite(cue.controlledPeak)?clamp(cue.controlledPeak!):energy;
  const gather=Number.isFinite(cue.gather)?clamp(cue.gather!):energy;
  const indexShape=joint.digit==='Index'?.78:1;
  // Pressure tightens the supporting cup. The shaping digits trace only
  // while gathering; recovery releases tension and quiet intervals stay
  // quieter instead of continuing the same unmotivated sinusoidal wiggle.
  const supportTension=.38+.23*energy+.055*peak+.055*curlWave*(.25+.75*gather);
  const shapingTension=.16+.18*energy+.065*fineWave*gather;
  const demand=clamp(support*supportTension+shape*indexShape*shapingTension
    +.025*breath-.11*recovery);
  const distal={CMC:.85,MCP:.88,PIP:1,DIP:.68,IP:.72}[joint.segment];
  const caps={CMC:6,MCP:5,PIP:8,DIP:5,IP:5};
  // Existing Sam root/web is sensitive at the old 15/25/15 fixture: do not repeat that excursion.
  const samIndex=actorId==='sam'&&joint.side==='R'&&joint.digit==='Index';
  const cap=samIndex?({CMC:2,MCP:3,PIP:5,DIP:3,IP:2}[joint.segment]):caps[joint.segment];
  const scale=clamp(motionScale);
  const flexCap=joint.ownerReviewedFlexCapRadians??Math.min(joint.safeMaxFlexRadians,rad(cap));
  const flex=flexCap*demand*distal*scale;
  const opposition=joint.oppositionAxis&&joint.safeMaxOppositionRadians!==undefined
    ? (joint.ownerReviewedOppositionCapRadians??Math.min(joint.safeMaxOppositionRadians,rad(4)))*(.23+.35*support+.10*energy+.025*curlWave*(.25+.75*gather)-.10*recovery)*scale : 0;
  return {flexRadians:flex,oppositionRadians:Math.max(0,opposition),supportWeight:support,shapeWeight:shape};
}
const protectedNames=new Set(['Root','Pelvis','Spine','Chest','Head','Clavicle_L','Clavicle_R','Upper_L','Upper_R',
  'Fore_L','Fore_R','ForeTwist_L','ForeTwist_R','Hand_L','Hand_R','Thigh_L','Thigh_R','Shin_L','Shin_R',
  'Foot_L','Foot_R','HandSupportAnchor','HandShapeAnchor','OrbAnchor']);
function unitAxis(axis:XYZ):boolean {return axis.length===3&&axis.every(Number.isFinite)&&Math.abs(Math.hypot(...axis)-1)<1e-6;}
function readQ(n:FingerNode):Q{return [n.quaternion.x,n.quaternion.y,n.quaternion.z,n.quaternion.w];}
function setQ(n:FingerNode,q:Q):void{n.quaternion.set(...q);}
function axisQ(axis:XYZ,angle:number):Q {const s=Math.sin(angle/2);return [axis[0]*s,axis[1]*s,axis[2]*s,Math.cos(angle/2)];}
function mul(a:Q,b:Q):Q {
  const [x,y,z,w]=a,[X,Y,Z,W]=b;
  const q:Q=[w*X+x*W+y*Z-z*Y,w*Y-x*Z+y*W+z*X,w*Z+x*Y-y*X+z*W,w*W-x*X-y*Y-z*Z];
  const n=Math.hypot(...q);return q.map(v=>v/n) as Q;
}
const equalQ=(a:Q,b:Q)=>a.every((v,i)=>Math.abs(v-b[i])<1e-12);
export function createFingerActingAdapter(root:FingerNode,actorId:string,options:{
  phaseVisibleSeconds:number;beats:readonly FingerBeat[];contract?:FingerContract|null
}) {
  checkSchedule(options.beats);
  if(!Number.isFinite(options.phaseVisibleSeconds))throw new TypeError('finite visible phase required');
  const contract=options.contract;
  const skipped:string[]=[];
  const bindings:Array<{node:FingerNode;meta:JointMetadata;base:Q;applied:Q;dirty:boolean}>=[];
  if(contract&&(contract.status==='qa-approved'||contract.status==='proof-enabled')) {
    if(contract.schemaVersion!==1||contract.actorId!==actorId||contract.clockId!==FINGER_CLOCK.id||
      !Array.isArray(contract.originalJointNames)||contract.originalJointNames.length<21)
      throw new Error('Hand-owner actor/clock/original-joint contract required');
    const names=new Set<string>();
    const guarded=[...contract.originalJointNames,...protectedNames].map(n=>root.getObjectByName(n)).filter(Boolean) as FingerNode[];
    const groups=new Map<string,JointMetadata[]>();
    for(const joint of contract.joints) {
      if(names.has(joint.nodeName)||joint.appended!==true||protectedNames.has(joint.nodeName)||
        contract.originalJointNames.includes(joint.nodeName)||!unitAxis(joint.flexAxis)||
        !Number.isFinite(joint.safeMaxFlexRadians)||joint.safeMaxFlexRadians<=0||
        !['L','R'].includes(joint.side)||!['Index','Middle','Ring','Little','Thumb'].includes(joint.digit)||
        !['CMC','MCP','PIP','DIP','IP'].includes(joint.segment))
        throw new Error('Invalid appended joint metadata: '+joint.nodeName);
      if(joint.oppositionAxis&&(!unitAxis(joint.oppositionAxis)||joint.digit!=='Thumb'||
        joint.segment!=='CMC'||!Number.isFinite(joint.safeMaxOppositionRadians)||(joint.safeMaxOppositionRadians??0)<=0))
        throw new Error('Thumb opposition requires explicit axis and positive validated cap');
      for(const [reviewed,safe] of [[joint.ownerReviewedFlexCapRadians,joint.safeMaxFlexRadians],
        [joint.ownerReviewedOppositionCapRadians,joint.safeMaxOppositionRadians]])
        if(reviewed!==undefined&&(!Number.isFinite(reviewed)||reviewed<=0||safe===undefined||reviewed>safe))
          throw new Error('Owner-reviewed motion cap must be positive and within the owner safe skin cap');
      names.add(joint.nodeName);const key=joint.side+':'+joint.digit;
      const group=groups.get(key)??[];group.push(joint);groups.set(key,group);
    }
    for(const [key,group] of groups) {
      const expected=group[0].digit==='Thumb'?['CMC','MCP','IP']:['MCP','PIP','DIP'];
      const ordered=expected.map(segment=>group.find(j=>j.segment===segment));
      if(group.length!==3||ordered.some(j=>!j)){skipped.push(key+': incomplete metadata chain');continue;}
      const joints=ordered as JointMetadata[];
      const nodes=joints.map(j=>root.getObjectByName(j.nodeName));
      if(nodes.some(n=>!n)){skipped.push(key+': missing named nodes');continue;}
      let valid=true;
      for(let i=0;i<joints.length;i++) {
        const n=nodes[i]!,j=joints[i];
        if(n===root||n.parent?.name!==j.parentName||(i>0&&j.parentName!==joints[i-1].nodeName)||
          (i===0&&j.parentName!=='Hand_'+j.side))valid=false;
        for(const protectedNode of guarded)for(let p:FingerNode|null|undefined=protectedNode;p;p=p.parent)
          if(p===n)valid=false;
      }
      if(!valid){skipped.push(key+': parent/protected ancestry mismatch');continue;}
      joints.forEach((meta,i)=>{const node=nodes[i]!;bindings.push({node,meta,base:readQ(node),applied:readQ(node),dirty:false});});
    }
  }
  const restoreBeforeMixer=()=>{for(const b of bindings)if(b.dirty){setQ(b.node,b.base);b.dirty=false;}};
  const ownsSamRightIndex=actorId==='sam'&&bindings.some(b=>b.meta.side==='R'&&b.meta.digit==='Index');
  return {
    status:bindings.length?'ready':'awaiting-metadata-or-named-controls',
    boundNames:bindings.map(b=>b.node.name),skipped,ownsSamRightIndex,restoreBeforeMixer,
    applyAfterMixer(sceneVisibleSeconds:number,cue:EnergyCue,motionScale=1) {
      for(const b of bindings) {
        if(b.dirty&&equalQ(readQ(b.node),b.applied))setQ(b.node,b.base);
        b.base=readQ(b.node);
        const intent=sampleFingerIntent(options.beats,actorId,sceneVisibleSeconds,options.phaseVisibleSeconds,b.meta,cue,motionScale);
        let delta=axisQ(b.meta.flexAxis,intent.flexRadians);
        if(b.meta.oppositionAxis)delta=mul(delta,axisQ(b.meta.oppositionAxis,intent.oppositionRadians));
        b.applied=mul(b.base,delta);setQ(b.node,b.applied);b.dirty=true;
      }
    },
    dispose:restoreBeforeMixer
  };
}
