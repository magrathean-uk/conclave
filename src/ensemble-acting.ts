/** Absolute-time acting deltas; call restoreBeforeMixer -> mixer.setTime -> applyAfterMixer. */
import { createHeadPostureCorrection } from './head-posture';
const PHRASE_SOURCE = [{"id":"01-open-the-current","duration":8,"firstLead":"R","beats":[{"id":"01-open-the-current-b1","duration":2,"lead":"R"},{"id":"01-open-the-current-b2","duration":2,"lead":"L"},{"id":"01-open-the-current-b3","duration":2,"lead":"R"},{"id":"01-open-the-current-b4","duration":2,"lead":"L"}]},{"id":"02-sweep-and-cup","duration":9,"firstLead":"R","beats":[{"id":"02-sweep-and-cup-b1","duration":2.25,"lead":"R"},{"id":"02-sweep-and-cup-b2","duration":2.25,"lead":"L"},{"id":"02-sweep-and-cup-b3","duration":2.25,"lead":"R"},{"id":"02-sweep-and-cup-b4","duration":2.25,"lead":"L"}]},{"id":"03-crossed-shear","duration":8,"firstLead":"R","beats":[{"id":"03-crossed-shear-b1","duration":2,"lead":"R"},{"id":"03-crossed-shear-b2","duration":2,"lead":"L"},{"id":"03-crossed-shear-b3","duration":2,"lead":"R"},{"id":"03-crossed-shear-b4","duration":2,"lead":"L"}]},{"id":"04-upper-fold","duration":10,"firstLead":"R","beats":[{"id":"04-upper-fold-b1","duration":2,"lead":"R"},{"id":"04-upper-fold-b2","duration":2,"lead":"L"},{"id":"04-upper-fold-b3","duration":2,"lead":"R"},{"id":"04-upper-fold-b4","duration":2,"lead":"L"},{"id":"04-upper-fold-b5","duration":2,"lead":"R"}]},{"id":"05-low-gather","duration":7,"firstLead":"L","beats":[{"id":"05-low-gather-b1","duration":2.3333333333333335,"lead":"L"},{"id":"05-low-gather-b2","duration":2.3333333333333335,"lead":"R"},{"id":"05-low-gather-b3","duration":2.3333333333333335,"lead":"L"}]},{"id":"06-spiral-transfer","duration":9,"firstLead":"R","beats":[{"id":"06-spiral-transfer-b1","duration":2.25,"lead":"R"},{"id":"06-spiral-transfer-b2","duration":2.25,"lead":"L"},{"id":"06-spiral-transfer-b3","duration":2.25,"lead":"R"},{"id":"06-spiral-transfer-b4","duration":2.25,"lead":"L"}]},{"id":"07-outward-press","duration":8,"firstLead":"R","beats":[{"id":"07-outward-press-b1","duration":2,"lead":"R"},{"id":"07-outward-press-b2","duration":2,"lead":"L"},{"id":"07-outward-press-b3","duration":2,"lead":"R"},{"id":"07-outward-press-b4","duration":2,"lead":"L"}]},{"id":"08-twist-the-core","duration":9,"firstLead":"R","beats":[{"id":"08-twist-the-core-b1","duration":2.25,"lead":"R"},{"id":"08-twist-the-core-b2","duration":2.25,"lead":"L"},{"id":"08-twist-the-core-b3","duration":2.25,"lead":"R"},{"id":"08-twist-the-core-b4","duration":2.25,"lead":"L"}]},{"id":"09-high-curl","duration":8,"firstLead":"R","beats":[{"id":"09-high-curl-b1","duration":2,"lead":"R"},{"id":"09-high-curl-b2","duration":2,"lead":"L"},{"id":"09-high-curl-b3","duration":2,"lead":"R"},{"id":"09-high-curl-b4","duration":2,"lead":"L"}]},{"id":"10-reel-and-shape","duration":10,"firstLead":"R","beats":[{"id":"10-reel-and-shape-b1","duration":2,"lead":"R"},{"id":"10-reel-and-shape-b2","duration":2,"lead":"L"},{"id":"10-reel-and-shape-b3","duration":2,"lead":"R"},{"id":"10-reel-and-shape-b4","duration":2,"lead":"L"},{"id":"10-reel-and-shape-b5","duration":2,"lead":"R"}]},{"id":"11-low-to-high","duration":7,"firstLead":"L","beats":[{"id":"11-low-to-high-b1","duration":2.3333333333333335,"lead":"L"},{"id":"11-low-to-high-b2","duration":2.3333333333333335,"lead":"R"},{"id":"11-low-to-high-b3","duration":2.3333333333333335,"lead":"L"}]},{"id":"12-orbiting-counterturn","duration":9,"firstLead":"R","beats":[{"id":"12-orbiting-counterturn-b1","duration":2.25,"lead":"R"},{"id":"12-orbiting-counterturn-b2","duration":2.25,"lead":"L"},{"id":"12-orbiting-counterturn-b3","duration":2.25,"lead":"R"},{"id":"12-orbiting-counterturn-b4","duration":2.25,"lead":"L"}]},{"id":"13-broad-fold","duration":8,"firstLead":"R","beats":[{"id":"13-broad-fold-b1","duration":2,"lead":"R"},{"id":"13-broad-fold-b2","duration":2,"lead":"L"},{"id":"13-broad-fold-b3","duration":2,"lead":"R"},{"id":"13-broad-fold-b4","duration":2,"lead":"L"}]},{"id":"14-close-and-rekindle","duration":10,"firstLead":"R","beats":[{"id":"14-close-and-rekindle-b1","duration":2,"lead":"R"},{"id":"14-close-and-rekindle-b2","duration":2,"lead":"L"},{"id":"14-close-and-rekindle-b3","duration":2,"lead":"R"},{"id":"14-close-and-rekindle-b4","duration":2,"lead":"L"},{"id":"14-close-and-rekindle-b5","duration":2,"lead":"R"}]}] as const;
const SAM_PILOT_CURVES = [{"channelId":"hand.shape.index-trace-01","interpolation":"cubic-hermite","keys":[{"time":25,"value":0.18,"tangentPerSecond":0,"settle":"entry"},{"time":27,"value":0.52,"tangentPerSecond":0.055},{"time":29,"value":0.4,"tangentPerSecond":0.035},{"time":31,"value":0.66,"tangentPerSecond":-0.015},{"time":33,"value":0.34,"tangentPerSecond":-0.115},{"time":35,"value":0.2,"tangentPerSecond":0.00923076923076923},{"time":37.333333333333336,"value":0.38,"tangentPerSecond":0,"settle":"exit"}]},{"channelId":"spell.pressure-delta-01","keys":[{"time":25,"value":0},{"time":27,"value":0.18},{"time":29,"value":0.48},{"time":30.4,"value":0.68,"seedParameterId":"pressurePeak01"},{"time":31,"value":0.68,"seedParameterId":"pressurePeak01"},{"time":33,"value":0.31},{"time":35,"value":0.12},{"time":35.45,"value":0.28},{"time":37.333333333333336,"value":0}]}];

export type ActorId = 'sam' | 'elon' | 'mark' | 'jensen' | 'dario';
type Target = 'orb' | 'leftHand' | 'rightHand';
type Weights = Record<Target, number>;
type XYZ = [number, number, number];
type Q = [number, number, number, number];
export interface PoseNode {
  name: string;
  parent?: PoseNode | null;
  quaternion: { x: number; y: number; z: number; w: number; set(x: number, y: number, z: number, w: number): unknown };
  getObjectByName(name: string): PoseNode | undefined;
}
export const ACTING_CLOCK = {
  id: 'conclave.scene.visible.seconds', inputField: 'sceneVisibleSeconds',
  unit: 'visible-scene-seconds', durationSeconds: 120, sceneSeed: 20260930
} as const;
export const GUST_COORDINATION = {
  id: 'environment.gust.primary-01', sharedClockId: ACTING_CLOCK.id,
  sharedSceneSeed: ACTING_CLOCK.sceneSeed, startSceneVisibleSeconds: 54,
  endSceneVisibleSeconds: 76, sampledByActingAdapter: false
} as const;
const profiles = {
  sam:    { phase: 0,  yaw: 0.15, attention: 1,    breath: .14, recovery: .10, peak: .56, breathPeak: .34, eyeLead: .25, headTurn: .85, reverse: false, drift: .1 },
  elon:   { phase: 23, yaw: -.35, attention: .86, breath: .16, recovery: .08, peak: .63, breathPeak: .37, eyeLead: .31, headTurn: .90, reverse: false, drift: 1.9 },
  mark:   { phase: 47, yaw: .25, attention: .70,  breath: .11, recovery: .07, peak: .51, breathPeak: .31, eyeLead: .28, headTurn: .80, reverse: true,  drift: 3.8 },
  jensen: { phase: 71, yaw: -.12, attention: .93, breath: .13, recovery: .09, peak: .59, breathPeak: .36, eyeLead: .27, headTurn: .90, reverse: false, drift: 2.7 },
  dario:  { phase: 95, yaw: .40, attention: .78,  breath: .15, recovery: .11, peak: .54, breathPeak: .33, eyeLead: .33, headTurn: .88, reverse: true,  drift: 5.1 }
} as const;
export function wrap120(t: number): number {
  if (!Number.isFinite(t)) throw new TypeError('sceneVisibleSeconds must be finite');
  return ((t % 120) + 120) % 120;
}
const clamp = (v: number, lo = 0, hi = 1): number => Math.min(hi, Math.max(lo, v));
const ease = (v: number): number => { const t = clamp(v); return t*t*t*(t*(t*6-15)+10); };
const bump = (u: number, start: number, peak: number, end: number): number =>
  u <= start || u >= end ? 0 : u < peak ? ease((u-start)/(peak-start)) : 1-ease((u-peak)/(end-peak));
const mix = (a: number, b: number, w: number): number => a+(b-a)*w;
function seededUnit(identity: string): number {
  let h = ACTING_CLOCK.sceneSeed >>> 0;
  for (let i = 0; i < identity.length; i++) h = Math.imul(h ^ identity.charCodeAt(i), 16777619) >>> 0;
  return h / 0xffffffff;
}
export const ACTING_SCORE = (() => {
  let start = 0;
  return PHRASE_SOURCE.map(phrase => {
    const phraseStart = start;
    let beatStart = start;
    const beats = phrase.beats.map(beat => {
      const value = { ...beat, start: beatStart, end: beatStart + beat.duration };
      beatStart = value.end;
      return value;
    });
    start += phrase.duration;
    return { ...phrase, start: phraseStart, end: start, beats };
  });
})();
function targetWeights(phrase: typeof ACTING_SCORE[number], u: number, leadSeconds: number, reverse: boolean, continuous = false, onsetLeadSeconds = leadSeconds): Weights {
  const first = (phrase.firstLead === 'R') !== reverse ? 'rightHand' : 'leftHand';
  const other = first === 'rightHand' ? 'leftHand' : 'rightHand';
  const events: Array<[number, Target]> = [[.18, first], [.43, 'orb'], [.69, other], [.88, 'orb']];
  let current: Target = 'orb';
  for (const [fraction, target] of events) {
    const end = fraction * phrase.duration + leadSeconds - onsetLeadSeconds;
    const start = end - leadSeconds;
    const time = u * phrase.duration;
    if (time < start) break;
    if (time < end) {
      const x = clamp((time-start)/leadSeconds);
      const w = continuous ? ease(x) : x*x*(3-2*x); // longer head turns use zero endpoint velocity/acceleration
      const weights: Weights = { orb: 0, leftHand: 0, rightHand: 0 };
      weights[current] += 1-w; weights[target] += w;
      return weights;
    }
    current = target;
  }
  return { orb: Number(current === 'orb'), leftHand: Number(current === 'leftHand'), rightHand: Number(current === 'rightHand') };
}
function pilotCurve(channelId: string, t: number): number {
  const curve = SAM_PILOT_CURVES.find(c => c.channelId === channelId)!;
  const keys = curve.keys;
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i-1], b = keys[i];
    if (t <= b.time) {
      const span = b.time-a.time, u = clamp((t-a.time)/span);
      const av = 'seedParameterId' in a ? .684931 : a.value;
      const bv = 'seedParameterId' in b ? .684931 : b.value;
      if ('interpolation' in curve && curve.interpolation === 'cubic-hermite') {
        const m0 = 'tangentPerSecond' in a ? Number(a.tangentPerSecond) : 0;
        const m1 = 'tangentPerSecond' in b ? Number(b.tangentPerSecond) : 0;
        const u2 = u*u, u3 = u2*u;
        return (2*u3-3*u2+1)*av+(u3-2*u2+u)*span*m0+(-2*u3+3*u2)*bv+(u3-u2)*span*m1;
      }
      // Preserve the accepted pressure curve's cubic smoothstep.
      return mix(av,bv,u*u*(3-2*u));
    }
  }
  return keys[keys.length-1].value;
}
export function sampleEnsembleActing(actorId: ActorId, sceneVisibleSeconds: number, phaseVisibleSeconds: number = profiles[actorId].phase) {
  if (!Number.isFinite(phaseVisibleSeconds)) throw new TypeError('phaseVisibleSeconds must be finite');
  const profile = profiles[actorId];
  const sceneTime = wrap120(sceneVisibleSeconds);
  const scoreTime = wrap120(sceneTime + phaseVisibleSeconds); // actor phase applied once
  const phrase = ACTING_SCORE.find(p => scoreTime >= p.start && scoreTime < p.end)!;
  const beat = phrase.beats.find(b => scoreTime >= b.start && scoreTime < b.end) ?? phrase.beats[phrase.beats.length-1];
  const u = (scoreTime-phrase.start)/phrase.duration;
  const beatU = clamp((scoreTime-beat.start)/beat.duration);
  const gather = bump(u,.10,.42,.94);
  const controlledPeak = bump(u,.34,.51,.68);
  const naturalReturn = bump(u,.57,.73,.94);
  const breath = bump(u,.08,profile.breathPeak,.72);
  const accent = Math.pow(Math.sin(Math.PI*beatU),4);
  const amplitude = profile.peak*(.96+.08*seededUnit(actorId+':'+phrase.id));
  let gestureEnergy = clamp(.09+amplitude*(.70*gather+.25*controlledPeak)+.035*accent,0,.75);
  let rightIndexCurl = clamp(.08+.30*gestureEnergy+.035*accent,0,.66);
  let pilotWeight = 0;
  if (actorId === 'sam' && scoreTime >= 25 && scoreTime < 37.333333333333336) {
    pilotWeight = ease((scoreTime-25)/.7)*ease((37.333333333333336-scoreTime)/.7);
    rightIndexCurl = mix(rightIndexCurl,pilotCurve('hand.shape.index-trace-01',scoreTime),pilotWeight);
    gestureEnergy = mix(gestureEnergy,pilotCurve('spell.pressure-delta-01',scoreTime),pilotWeight);
  }
  const eyes = targetWeights(phrase,u,profile.eyeLead,profile.reverse);
  const head = targetWeights(phrase,u,profile.headTurn,profile.reverse,true,.10);
  const longDrift = Math.sin(2*Math.PI*scoreTime/120+profile.drift);
  const headYaw = profile.yaw+profile.attention*(head.leftHand-head.rightHand)*2.4+.14*longDrift;
  // A small delayed settle acknowledges the pressure hold, then releases.
  // It uses the phrase's zero-velocity endpoints, not a perpetual head bob.
  const pressureSettle = bump(u,.39,.57,.79);
  const releaseSettle = bump(u,.66,.82,.97);
  const headPitch = -.65*head.orb+.20*(head.leftHand+head.rightHand)-.20*naturalReturn
    -.16*profile.attention*pressureSettle+.08*releaseSettle;
  const headRoll = .06*longDrift + (profile.reverse ? -1 : 1)*.065*pressureSettle
    -.035*Math.sin(profile.drift)*releaseSettle;
  return {
    actorId, sceneVisibleSeconds: sceneTime, actorScoreSeconds: scoreTime,
    sceneSeed: ACTING_CLOCK.sceneSeed, phraseId: phrase.id, beatId: beat.id, lead: beat.lead,
    stage: u < .10 || u >= .94 ? 'quiet' : u < .42 ? 'gather' : u < .57 ? 'controlled-peak' : 'natural-return',
    quiet: 1-gather, gather, controlledPeak, naturalReturn, breath, gestureEnergy, pilotWeight,
    eyeWeights: eyes, headWeights: head,
    headDegrees: [headPitch,headYaw,headRoll] as XYZ,
    chestDegrees: [profile.breath*breath-profile.recovery*naturalReturn,0,0] as XYZ,
    rightIndexDegrees: [15*rightIndexCurl,25*rightIndexCurl,15*rightIndexCurl] as XYZ,
    eyeDegrees: [-1.2*eyes.orb+.4*(eyes.leftHand+eyes.rightHand),(eyes.leftHand-eyes.rightHand)*4,0] as XYZ
  };
}
/** Effects can sample local normalized gesture energy without touching scene/rig objects. Gust stays separate. */
export function sampleGestureEnergy(actorId: ActorId, sceneVisibleSeconds: number, phaseVisibleSeconds: number = profiles[actorId].phase) {
  const s = sampleEnsembleActing(actorId,sceneVisibleSeconds,phaseVisibleSeconds);
  return { gestureEnergy: s.gestureEnergy, gather: s.gather, controlledPeak: s.controlledPeak,
    naturalReturn: s.naturalReturn, phraseId: s.phraseId, beatId: s.beatId,
    sceneVisibleSeconds: s.sceneVisibleSeconds, sceneSeed: s.sceneSeed };
}
function readQ(node: PoseNode): Q { const q=node.quaternion; return [q.x,q.y,q.z,q.w]; }
function setQ(node: PoseNode, q: Q): void { node.quaternion.set(...q); }
function sameQ(a: Q, b: Q): boolean { return a.every((v,i)=>Math.abs(v-b[i])<1e-12); }
function deltaQuaternion(degrees: XYZ): Q {
  const [x,y,z]=degrees.map(v=>v*Math.PI/360);
  const c1=Math.cos(x),c2=Math.cos(y),c3=Math.cos(z),s1=Math.sin(x),s2=Math.sin(y),s3=Math.sin(z);
  return [s1*c2*c3+c1*s2*s3,c1*s2*c3-s1*c2*s3,c1*c2*s3+s1*s2*c3,c1*c2*c3-s1*s2*s3];
}
function multiply(a: Q, b: Q): Q {
  const [ax,ay,az,aw]=a,[bx,by,bz,bw]=b;
  const q: Q=[aw*bx+ax*bw+ay*bz-az*by,aw*by-ax*bz+ay*bw+az*bx,
    aw*bz+ax*by-ay*bx+az*bw,aw*bw-ax*bx-ay*by-az*bz];
  const n=Math.hypot(...q);
  return q.map(v=>v/n) as Q;
}
type Kind = 'head' | 'chest' | 'index0' | 'index1' | 'index2' | 'eye';
export function createEnsembleActingAdapter(root: PoseNode, actorId: ActorId,
  options: { phaseVisibleSeconds?: number; enableSamRightIndex?: boolean; enableSamEye?: boolean; sourceHeadTrack?: SourceHeadTrack; uprightHead?: boolean } = {}) {
  const smoothSourceHead = options.sourceHeadTrack ? createAbsoluteHeadSampler(options.sourceHeadTrack) : null;
  // Marker anchors can be siblings of the rig. Guard actual hands too, so
  // a Chest overlay cannot move reviewed arm/hand skin away from those markers.
  const anchors = ['HandSupportAnchor','HandShapeAnchor','OrbAnchor','Hand_L','Hand_R'].map(n=>root.getObjectByName(n)).filter(Boolean) as PoseNode[];
  const protectedAncestor = (node: PoseNode): boolean => anchors.some(anchor => {
    for (let n: PoseNode | null | undefined = anchor; n; n=n.parent) if (n===node) return true;
    return false;
  });
  const bindings: Array<{ node: PoseNode; kind: Kind; base: Q; applied: Q; dirty: boolean }> = [];
  const add = (name: string, kind: Kind): void => {
    const node=root.getObjectByName(name);
    if (node && node!==root && !protectedAncestor(node)) bindings.push({node,kind,base:readQ(node),applied:readQ(node),dirty:false});
  };
  add('Head','head'); add('Chest','chest');
  const indexNames=['Sam_Finger_R_Index_MCP','Sam_Finger_R_Index_PIP','Sam_Finger_R_Index_DIP'];
  if (actorId==='sam' && options.enableSamRightIndex!==false && indexNames.every(n=>root.getObjectByName(n))) {
    indexNames.forEach((name,i)=>add(name,('index'+i) as Kind));
  }
  // Pending eye candidate: explicit director opt-in AND exact name are required.
  if (actorId==='sam' && options.enableSamEye===true) add('Eye_L','eye');
  const headBinding = bindings.find(binding => binding.kind === 'head');
  const posture = headBinding && smoothSourceHead && options.uprightHead !== false
    ? createHeadPostureCorrection(headBinding.node) : null;
  const restoreBeforeMixer = (): void => {
    for (const b of bindings) if (b.dirty) { setQ(b.node,b.base); b.dirty=false; }
  };
  return {
    boundNames: bindings.map(b=>b.node.name),
    restoreBeforeMixer,
    applyAfterMixer(sceneVisibleSeconds: number) {
      const s=sampleEnsembleActing(actorId,sceneVisibleSeconds,options.phaseVisibleSeconds);
      for (const b of bindings) {
        // Repeated calls without a mixer write are idempotent, including untracked optional joints.
        if (b.dirty && sameQ(readQ(b.node),b.applied)) setQ(b.node,b.base);
        b.base=readQ(b.node);
        const degrees: XYZ = b.kind==='head' ? s.headDegrees : b.kind==='chest' ? s.chestDegrees :
          b.kind==='eye' ? s.eyeDegrees : [-s.rightIndexDegrees[Number(b.kind.slice(-1))],0,0];
        const poseBase = b.kind==='head' && smoothSourceHead ? smoothSourceHead(s.actorScoreSeconds) : b.base;
        b.applied=multiply(poseBase,deltaQuaternion(degrees));
        setQ(b.node,b.applied);
        if (b.kind === 'head' && posture) {
          posture.apply(); b.applied = readQ(b.node);
        }
        b.dirty=true;
      }
      return s;
    },
    postureState: () => posture?.state() ?? null,
    dispose: restoreBeforeMixer
  };
}


/** Input is the loaded original Head.quaternion LINEAR track, before any overlay. */
export interface SourceHeadTrack {
  times: ArrayLike<number>; values: ArrayLike<number>; interpolation?: 'LINEAR';
}
export function createAbsoluteHeadSampler(track: SourceHeadTrack) {
  const times=track.times,values=track.values,n=times.length;
  if(n<2||values.length!==n*4||(track.interpolation&&track.interpolation!=='LINEAR')||
    Math.abs(times[0])>1e-5||Math.abs(times[n-1]-240)>.01)
    throw new Error('Expected original 0..240 second LINEAR Head quaternion track');
  const normal=(q:Q):Q=>{const d=Math.hypot(...q);if(!Number.isFinite(d)||d<1e-9)throw new Error('Invalid Head quaternion');return q.map(v=>v/d) as Q;};
  const at=(i:number):Q=>normal([values[i*4],values[i*4+1],values[i*4+2],values[i*4+3]]);
  const reference=at(0),hemisphere=(q:Q):Q=>q.reduce((s,v,i)=>s+v*reference[i],0)<0?q.map(v=>-v) as Q:q;
  for(let i=1;i<n;i++)if(!Number.isFinite(times[i])||times[i]<=times[i-1])throw new Error('Head times must increase');
  const raw=(visible:number):Q=>{
    const t=wrap120(visible)*2;
    let lo=0,hi=n-1;while(hi-lo>1){const mid=(lo+hi)>>1;if(times[mid]<=t)lo=mid;else hi=mid;}
    const a=hemisphere(at(lo)),b=hemisphere(at(hi)),u=clamp((t-times[lo])/(times[hi]-times[lo]));
    let dot=a.reduce((s,v,i)=>s+v*b[i],0);
    const bb=dot<0?b.map(v=>-v) as Q:b;dot=Math.abs(dot);
    if(dot>.9995)return normal(a.map((v,i)=>mix(v,bb[i],u)) as Q);
    const theta=Math.acos(clamp(dot,-1,1)),den=Math.sin(theta);
    return normal(a.map((v,i)=>(v*Math.sin((1-u)*theta)+bb[i]*Math.sin(u*theta))/den) as Q);
  };
  // Precompute a cyclic Gaussian convolution; 1.2 s support, sigma .26 visible seconds.
  // This is an overlay cache, not a rewritten clip. No frame history or mixer stepping is used.
  const rate=60,count=120*rate,grid:Q[]=[];
  const taps=Array.from({length:41},(_,i)=>({offset:(i-20)*.03,weight:Math.exp(-.5*Math.pow((i-20)*.03/.26,2))}));
  for(let i=0;i<count;i++){
    const sum:Q=[0,0,0,0];
    for(const tap of taps){const q=hemisphere(raw(i/rate+tap.offset));for(let c=0;c<4;c++)sum[c]+=q[c]*tap.weight;}
    grid.push(normal(sum));
  }
  const tangent=(i:number):Q=>grid[(i+1+count)%count].map((v,c)=>(v-grid[(i-1+count)%count][c])/2) as Q;
  const tangents=grid.map((_,i)=>tangent(i));
  return (actorScoreVisibleSeconds:number):Q=>{
    const t=wrap120(actorScoreVisibleSeconds)*rate,i=Math.floor(t),j=(i+1)%count,u=t-i,u2=u*u,u3=u2*u;
    return normal(grid[i].map((v,c)=>(2*u3-3*u2+1)*v+(u3-2*u2+u)*tangents[i][c]+
      (-2*u3+3*u2)*grid[j][c]+(u3-u2)*tangents[j][c]) as Q);
  };
}
