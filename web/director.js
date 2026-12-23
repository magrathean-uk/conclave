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
    [3.9,2,-.15,.13,.055,-.015,.96,1.08,.83,.02],
    [3.8,3,.12,-.14,-.03,.04,1.07,.96,.035,.78],
    [4.0,4,.11,-.11,.054,-.01,.97,1.093,.858,.015],
    [3.9,5,.13,-.16,-.02,.072,1.105,.98,.01,.76],
    [3.9,6,-.083,.11,.068,-.018,.96,1.06,.79,.03],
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
    // Files from before the fit was stored keep their lens in every shape of frame.
    const copy=path.marks.map(({eye,aim,lens,focus,fit=0})=>{
      if(![eye,aim].every(v=>Array.isArray(v)&&v.length===3&&v.every(finite))||
         !finite(lens)||lens<.11||lens>14||!finite(focus)||focus<.05||!finite(fit)||fit<0||fit>3||
         Math.hypot(...eye.map((v,i)=>v-aim[i]))<.01)throw Error('Invalid camera position');
      return {eye,aim,lens,focus,fit};
    });
    marks=copy;routeDuration=path.seconds;
  }
  const serialise=()=>JSON.stringify({version:2,seconds:routeDuration,marks},null,2);
  function save(){
    try{localStorage.setItem(storageKey,serialise());return true}catch{return false}
  }
  try{const raw=localStorage.getItem(storageKey);if(raw)decode(raw)}catch{}
  // The camera on the screen, with its lens as it would be in a wide frame. WebGPU
  // says what it focused on, such as a face, which can be nearer than the aim.
  function pose(state,focus=0){
    const eye=Array.from(state.slice(30,33)),aim=Array.from(state.slice(33,36));
    return {eye,aim,lens:state[36]/widening(shown.fit,shown.aspect),
      focus:Math.max(.1,focus||shown.focus||shown.pose?.focus||Math.hypot(...aim.map((v,i)=>v-eye[i]))),fit:shown.fit};
  }
  function direction({eye,aim}){
    const [x,y,z]=aim.map((v,i)=>v-eye[i]);
    return [Math.atan2(x,-z),Math.atan2(y,Math.hypot(x,z)),Math.hypot(x,y,z)];
  }
  function ahead(eye,yaw,pitch,d=1){
    const q=d*Math.cos(pitch);
    return [eye[0]+Math.sin(yaw)*q,eye[1]+d*Math.sin(pitch),eye[2]-Math.cos(yaw)*q];
  }
  function beginFree(state){
    const {eye,aim,lens,focus,fit}=pose(state);
    const [yaw,pitch]=direction({eye,aim});
    free={eye,yaw,pitch,lens,focus,fit};
    keys.clear();
  }
  function look(x,y){
    if(!free)return;
    free.yaw+=x;free.pitch=limit(free.pitch+y,-1.49,1.49);
  }
  function slide(right,up,forward){
    if(!free)return;
    // The old distance no longer fits once the camera has moved.
    if(right||up||forward)free.focus=0;
    const {eye,yaw,pitch}=free,s=Math.sin(yaw),c=Math.cos(yaw);
    eye[0]+=c*right+s*forward*Math.cos(pitch);
    eye[2]+=s*right-c*forward*Math.cos(pitch);
    eye[1]+=up+forward*Math.sin(pitch);
  }
  function fly(dt,engine){
    const axis=(a,b)=>Number(keys.has(a))-Number(keys.has(b));
    const rate=(keys.has('shift')?5.4:1.9)*dt;
    slide(axis('d','a')*rate,axis('e','q')*rate,axis('w','s')*rate);
    const {eye,yaw,pitch,lens,focus,fit}=free;
    const d=Math.max(1,Math.hypot(eye[0],eye[2])/24);
    eye[0]/=d;eye[2]/=d;
    eye[1]=limit(eye[1],engine.groundLevel(eye[0],eye[2])+.18,17);
    return {eye:[...eye],aim:ahead(eye,yaw,pitch),lens,focus:focus||Math.hypot(eye[0],eye[1]-1,eye[2]),fit};
  }
  function interpolate(points,t){
    const n=points.length;
    const i=Math.min(n-2,Math.floor(t)),u=t-i;
    const a=points[Math.max(i-1,0)],b=points[i],c=points[i+1],d=points[Math.min(n-1,i+2)];
    const cubic=(a,b,c,d)=>b+.5*u*((c-a)+u*((2*a-5*b+4*c-d)+u*(3*b-3*c+d-a)));
    const vector=k=>b[k].map((x,j)=>cubic(a[k][j],x,c[k][j],d[k][j]));
    const blend=k=>lerp(b[k],c[k],smooth(u));
    const eye=vector('eye');
    // Views of a subject keep their aim on it. Free flight aims one metre ahead
    // at nothing, and between opposite views the aim would pass the eye, so
    // those turn by angle, the short way round.
    const from=direction(b),to=direction(c);
    const facing=b.aim.reduce((s,v,i)=>s+(v-b.eye[i])*(c.aim[i]-c.eye[i]),0)/(from[2]*to[2]);
    let aim=vector('aim');
    if(facing<-.5||Math.abs(from[2]-1)<.001||Math.abs(to[2]-1)<.001||Math.hypot(...eye.map((v,i)=>v-aim[i]))<.01){
      const near=(v,ref)=>v-2*Math.PI*Math.round((v-ref)/(2*Math.PI));
      const before=direction(a),after=direction(d);
      to[0]=near(to[0],from[0]);before[0]=near(before[0],from[0]);after[0]=near(after[0],to[0]);
      const [yaw,pitch]=[0,1].map(k=>cubic(before[k],from[k],to[k],after[k]));
      aim=ahead(eye,yaw,limit(pitch,-1.49,1.49),lerp(from[2],to[2],smooth(u)));
    }
    return {eye,aim,lens:blend('lens'),focus:blend('focus'),fit:blend('fit')};
  }
  // The engine numbers the shots of its own camera. Returning the segment
  // makes seeking, pausing, arbitrary speeds and recording agree.
  const follow=(at,engine)=>({id:11,guest:at,followGuest:true,edit:track.length+Math.max(0,engine.guestShot(at))});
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
    if(mode==='ending')return follow(elapsed,engine);
    if(mode!=='director')return null;
    // The film has a fixed duration. In the player the last wide shot
    // continues with the guest on Sam's shoulder for as long as we watch.
    if(settings.penguin&&elapsed>=total)return follow(elapsed-total,engine);
    const s=elapsed%total;
    // Do not subtract fractional durations from the running clock.
    // Adjacent cuts can also share an orbit ID with different lenses.
    let tick=0;
    for(const [edit,[seconds,id,a,b,c,d,e,g,p=0,q=0]] of track.entries()){
      const end=tick+Math.round(10*seconds);
      if(s<end/10){
        const u=(s-tick/10)/seconds;
        // Open up before each release. Reverse moves wait for the hands
        // to settle before drawing attention back to the eyes.
        const detail=smooth(limit(p>q?u/.76:(u-.56)/.44,0,1));
        return {id,edit,yaw:lerp(a,b,u),pitch:lerp(c,d,u),zoom:lerp(e,g,u),portrait:lerp(p,q,detail)};
      }
      tick=end;
    }
    return null;
  }
  return {
    keys,look,slide,evaluate,follow,beginFree,pose,serialise,
    get length(){return total+(settings.penguin?17:0)},
    get startedAt(){return routeStart},
    get endingStart(){return total},
    get freeLens(){return free?free.lens*widening(free.fit,shown.aspect):.685},
    get count(){return marks.length},get duration(){return routeDuration},
    // A path that is playing stays where it is and goes on at the new pace.
    setDuration(seconds,now){
      const next=limit(seconds,2,120);
      if(mode==='path')routeStart=now-(now-routeStart)*next/routeDuration;
      routeDuration=next;save();
    },
    start(t){keys.clear();routeStart=t},
    resetFreeLens(lens){if(free)free.lens=lens},
    add(state,focus){
      if(marks.length>=48)throw Error('Camera path full');
      marks.push(pose(state,focus));
      return save();
    },
    remove(){marks.pop();save()},
    load(raw){decode(raw);save()}
  };
}
