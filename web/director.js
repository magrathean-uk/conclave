// A shot carries an orbit, or an explicit lens and pose. Both recording and
// live playback evaluate the same tracks against the simulation clock.
function cinemaCamera(){
  const keys=new Set();
  const storageKey='conclave.track.v2';
  let marks=[],free=null,routeStart=0,routeDuration=16;
  const limit=(t,a,b)=>Math.min(b,Math.max(a,t));
  const track=[
    // Duration, view, horizontal arc, elevation, distance and portrait blend.
    [5.6,0,-.19,.055,.076,-.016,1.07,.92],
    [3.8,1,-.42,.28,.04,-.02,1.08,1.01],
    [3.9,2,-.15,.13,.055,-.015,1.055,.947,.18,.84],
    [3.8,3,.12,-.14,-.03,.04,.95,1.04,.62,.08],
    [4.0,4,.073,-.11,.054,-.01,1.03,.958,.14,.89],
    [3.9,5,.13,-.16,-.02,.072,.97,1.032,.74,.04],
    [3.9,6,-.083,.11,.068,-.018,1.052,.97,.11,.75],
    [5.3,0,.41,.06,.04,.137,.97,1.1],
    [4.8,0,-.01,-.19,.63,.076,.895,1.07]
  ];
  // The encoder requires a whole frame count. Sum the edit in tenths of
  // a second so the UI and the film share the exact 39 and 56 second marks.
  const total=track.reduce((s,v)=>s+Math.round(10*v[0]),0)/10;
  const lerp=(a,b,t)=>a+(b-a)*t;
  const smooth=t=>t*t*(3-2*t);
  const finite=v=>Number.isFinite(v)&&Math.abs(v)<100;
  function decode(raw){
    const path=JSON.parse(raw);
    if(!path||path.version!==2||!Array.isArray(path.marks)||path.marks.length>48||
       !Number.isInteger(path.seconds)||path.seconds<2||path.seconds>120)throw Error('Invalid camera path');
    const copy=path.marks.map(({eye,aim,lens,focus})=>{
      if(![eye,aim].every(v=>Array.isArray(v)&&v.length===3&&v.every(finite))||
         !finite(lens)||lens<.11||lens>14||!finite(focus)||focus<.05||
         Math.hypot(...eye.map((v,i)=>v-aim[i]))<.01)throw Error('Invalid camera position');
      return {eye,aim,lens,focus};
    });
    marks=copy;routeDuration=path.seconds;
  }
  const serialise=()=>JSON.stringify({version:2,seconds:routeDuration,marks},null,2);
  function save(){try{localStorage.setItem(storageKey,serialise())}catch{}}
  try{const raw=localStorage.getItem(storageKey);if(raw)decode(raw)}catch{}
  function pose(state,focus=0){
    const eye=Array.from(state.slice(30,33)),aim=Array.from(state.slice(33,36));
    return {eye,aim,lens:state[36],focus:focus||Math.hypot(...aim.map((v,i)=>v-eye[i]))};
  }
  function beginFree(state){
    const {eye,aim,lens,focus}=pose(state);
    const v=aim.map((p,i)=>p-eye[i]);
    free={eye,yaw:Math.atan2(v[0],-v[2]),pitch:Math.atan2(v[1],Math.hypot(v[0],v[2])),lens,focus};
    keys.clear();
  }
  function look(x,y){
    if(!free)return;
    free.yaw+=x;free.pitch=limit(free.pitch+y,-1.49,1.49);
  }
  function slide(right,up,forward){
    if(!free)return;
    const {eye,yaw,pitch}=free,s=Math.sin(yaw),c=Math.cos(yaw);
    eye[0]+=c*right+s*forward*Math.cos(pitch);
    eye[2]+=s*right-c*forward*Math.cos(pitch);
    eye[1]+=up+forward*Math.sin(pitch);
  }
  function fly(dt,engine){
    const axis=(a,b)=>Number(keys.has(a))-Number(keys.has(b));
    const rate=(keys.has('shift')?5.4:1.9)*dt;
    slide(axis('d','a')*rate,axis('e','q')*rate,axis('w','s')*rate);
    const {eye,yaw,pitch,lens,focus}=free;
    if(keys.size)free.focus=0;
    const d=Math.max(1,Math.hypot(eye[0],eye[2])/24);
    eye[0]/=d;eye[2]/=d;
    eye[1]=limit(eye[1],engine.groundLevel(eye[0],eye[2])+.18,17);
    const q=Math.cos(pitch);
    const aim=[eye[0]+Math.sin(yaw)*q,eye[1]+Math.sin(pitch),eye[2]-Math.cos(yaw)*q];
    return {eye:[...eye],aim,lens,focus:focus||Math.hypot(eye[0],eye[1]-1,eye[2])};
  }
  function interpolate(points,t){
    const n=points.length;
    const i=Math.min(n-2,Math.floor(t)),u=t-i;
    const a=points[Math.max(i-1,0)],b=points[i],c=points[i+1],d=points[Math.min(n-1,i+2)];
    const cubic=(a,b,c,d)=>b+.5*u*((c-a)+u*((2*a-5*b+4*c-d)+u*(3*b-3*c+d-a)));
    const vector=k=>b[k].map((x,j)=>cubic(a[k][j],x,c[k][j],d[k][j]));
    const eye=vector('eye'),aim=vector('aim');
    if(Math.hypot(...eye.map((v,i)=>v-aim[i]))<.01)aim[2]=eye[2]-1;
    return {eye,aim,lens:lerp(b.lens,c.lens,smooth(u)),focus:lerp(b.focus,c.focus,smooth(u))};
  }
  function follow(at,dt){
    const cut=[0,2.431,5.78,8.779,11.14,13.18,16.09].some(s=>at>=s&&at-s<Math.max(dt,1e-5));
    return {id:11,guest:at,cut};
  }
  function evaluate(t,mode,dt,engine,start=routeStart){
    const elapsed=Math.max(0,t-start);
    if(mode==='fly'&&free)return {id:9,pose:fly(dt,engine)};
    if(mode==='path'&&marks.length>=2){
      // A continuous there-and-back route avoids a snap at either endpoint.
      const u=1-Math.abs((elapsed/routeDuration)%2-1);
      const view=interpolate(marks,u*(marks.length-1));
      view.eye[1]=Math.max(view.eye[1],engine.groundLevel(view.eye[0],view.eye[2])+.15);
      return {id:10,pose:view};
    }
    if(mode==='ending')return follow(Math.min(elapsed,16.999),dt);
    if(mode!=='director')return null;
    const withGuest=settings.penguin;
    let s=elapsed%(total+(withGuest?17:0));
    if(withGuest&&s>=total)return follow(s-total,dt);
    for(const [seconds,id,a,b,c,d,e,g,p=0,q=0] of track){
      if(s<seconds){
        const u=s/seconds;
        return {id,yaw:lerp(a,b,u),pitch:lerp(c,d,u),zoom:lerp(e,g,u),portrait:lerp(p,q,smooth(u)),cut:s<Math.max(dt,1e-5)};
      }
      s-=seconds;
    }
    return {id:0,yaw:0,pitch:0,zoom:1};
  }
  return {
    keys,look,slide,evaluate,beginFree,pose,serialise,
    get length(){return total+(settings.penguin?17:0)},
    get startedAt(){return routeStart},
    get endingStart(){return total},
    get freeLens(){return free?.lens||.685},
    get count(){return marks.length},get duration(){return routeDuration},
    set duration(v){routeDuration=limit(v,2,120);save()},
    start(t){keys.clear();routeStart=t},
    resetFreeLens(lens){if(free)free.lens=lens},
    add(state,focus){
      if(marks.length>=48)throw Error('Camera path full');
      const p=pose(state,focus);
      if(free&&Math.abs(p.focus-1)<.001)p.focus=free.focus||Math.hypot(p.eye[0],p.eye[1]-1,p.eye[2]);
      marks.push(p);save();
    },
    remove(){marks.pop();save()},
    load(raw){decode(raw);save()}
  };
}
