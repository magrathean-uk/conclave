const settings=makeInitialSettings();
const cinema=cinemaCamera();
let mode='orbit',rate=1,recording=false,abortExport=false,diagnostics=false;
let sampleTime=0,smoothGPU=0,lastSample=-1,settling=0;
const mobile=matchMedia('(pointer: coarse)').matches;
const byId=id=>document.getElementById(id);
const canvas=byId('scene'),panel=byId('panel'),quality=byId('quality');
const buttons=[...document.querySelectorAll('[data-id]')];
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const shot={id:0,yaw:0,pitch:0,zoom:1,portrait:0};
let paused=reduced.matches, sound=false, clean=false, audio, renderer;
let sceneTime=0,prev=0,pending=0,moveUntil=0,snap=true,noticeTimer;
// The guest's clock survives a switch to an independent camera.
let visitStart=null;
let nextSound=0;
let scale=1,frames=0,statsStart=0,fps=0,slow=0,fast=0;
const autoCap=mobile?1080:2160;
let calibration=true;
// The shorter side of the output before the automatic scale. WebGL 2 scales
// its canvas, so the canvas height cannot set the target.
let outputLines=0;
// Tiers that were too slow, a step down awaiting its result, and a final choice.
let held=[],trial=null,settled=false;
// Start at native output on desktop WebGPU. Measure completed
// GPU work and animation cadence separately, including browsers without clocks.
function resetMeter(){
  frames=slow=fast=0;statsStart=performance.now();smoothGPU=0;
  lastSample=renderer?.timings?.samples??0;
}
function adapt(now=performance.now()){
  if(settled)return;
  const tiers=[1, 1800/2160, 1620/2160, 1440/2160];
  if(trial){
    const {before,from}=trial;trial=null;
    // Fewer pixels brought no gain, so a display or browser cap sets the pace.
    if(!smoothGPU&&fps<before*1.05){settled=true;scale=tiers[from];resize();resetMeter();return}
  }
  const target=mobile||outputLines>=1800?30:60;
  const budget=1000/target;
  const over=smoothGPU>budget*1.06;
  // A 30 Hz display or browser cap needn't lower the resolution if the GPU
  // still has headroom. Never let a single cold compile cause a downscale.
  const limited=fps<target*.82&&(!smoothGPU||smoothGPU>budget*.92);
  slow=limited||over?slow+1:0;
  fast=fps>=target*.94&&(!smoothGPU||smoothGPU<budget*.77)?fast+1:0;
  if(slow<2&&fast<4)return;
  const tier=tiers.reduce((best,v,i)=>Math.abs(v-scale)<Math.abs(tiers[best]-scale)?i:best,0);
  const to=clamp(tier+(slow>=2?1:-1),0,tiers.length-1),next=tiers[to];
  if(to<tier&&now<(held[to]?.until??0))return;
  if(to>tier){
    const delay=Math.min(480000,held[tier]?held[tier].delay*2:30000);
    held[tier]={delay,until:now+delay};
    // With a GPU clock, no time yet only means that its reading is still due.
    if(!smoothGPU&&!renderer.timings)trial={before:fps,from:tier};
  }
  fast=slow=0;
  if(Math.abs(scale-next)>.002){scale=next;resize();resetMeter()}
}
const clamp=(x,min,max)=>Math.max(min,Math.min(x,max));
function icon(path){return '<svg viewBox="0 0 24 24"><path d="'+path+'"/></svg>'}
for(const svg of document.querySelectorAll('button svg'))svg.setAttribute('viewBox','0 0 24 24');
function updateGuestButton(){
  const button=byId('watch-guest');
  button.setAttribute('aria-pressed',visitStart!=null);
  button.title=visitStart==null?'Invite the penguin (P)':'Dismiss the penguin (P)';
}
function update(){
  byId('play').innerHTML=icon(paused?'M6 4v16l13-8Z':'M8 5v14M16 5v14');
  byId('play').setAttribute('aria-label',paused?'Play':'Pause');
  byId('sound').innerHTML=icon('M3 9v6h4l5 4V5L7 9Z'+(sound?'M16 8q4 4 0 8M19 5q7 7 0 14':'M16 10l5 5m0-5-5 5'));
  byId('sound').setAttribute('aria-pressed',sound);
  byId('sound').setAttribute('aria-label',sound?'Mute':'Enable sound');
  for(const button of buttons)button.setAttribute('aria-pressed',mode==='orbit'&&Number(button.dataset.id)===shot.id);
  updateGuestButton();
  byId('guest-toggle').setAttribute('aria-pressed',settings.penguin);
  byId('guest-toggle').textContent=settings.penguin?'On':'Off';
  for(const id of ['director','auto-director'])byId(id).setAttribute('aria-pressed',mode==='director');
  byId('free').setAttribute('aria-pressed',mode==='fly');
  byId('flight').hidden=mode!=='fly';
  byId('flight-help').hidden=mode!=='fly';
  byId('play-path').setAttribute('aria-pressed',mode==='path');
  byId('settings').setAttribute('aria-expanded',!panel.hidden);
  document.body.classList.toggle('clean',clean);
  byId('show').hidden=!clean;
}
function notify(text){
  clearTimeout(noticeTimer);
  byId('notice').textContent=text;
  noticeTimer=setTimeout(()=>byId('notice').textContent='',1350);
}
function fail(error){
  reloadGL=!!error.reloadGL;
  cancelAnimationFrame(pending);pending=0;
  byId('loader').hidden=true;
  byId('failure').hidden=false;
  byId('failure').querySelector('p').textContent=error.message;
  console.error(error);
}
function resize(){
  if(!renderer||recording)return;
  const w=canvas.clientWidth,h=canvas.clientHeight;
  if(!w||!h)return;
  const cap=quality.value==='auto'?autoCap:Number(quality.value);
  const ratio=Math.min(cap/Math.min(w,h),cap*16/9/Math.max(w,h),devicePixelRatio);
  if(calibration&&quality.value==='auto'){
    const pixels=w*h*ratio*ratio;
    scale=renderer.kind==='WebGPU'||pixels<=5000000 ? 1 : 1800/2160;
    calibration=false;
    held=[];trial=null;settled=false;
  }
  outputLines=Math.min(w,h)*ratio;
  const factor=ratio;
  const internal=quality.value==='auto'?scale:1;
  if(renderer.kind==='WebGPU')renderer.resize(Math.max(1,Math.round(w*factor)),Math.max(1,Math.round(h*factor)),internal);
  else renderer.resize(Math.max(1,Math.round(w*factor*internal)),Math.max(1,Math.round(h*factor*internal)));
}
function status(){
  if(!renderer)return;
  const internal=renderer.internal;
  const input=internal&&internal[0]<canvas.width?' from '+internal.join(' × '):'';
  const first=canvas.width+' × '+canvas.height+input+' · '+(paused?'Paused':fps?fps+' fps':'Measuring');
  const ms=smoothGPU?' · '+smoothGPU.toFixed(1)+' ms GPU':'';
  byId('stats').textContent=renderer.kind+' · '+first+ms;
  byId('performance').textContent=[renderer.kind+' · '+(renderer.compression||'RGBA')+' · SDR',first+ms,
      sceneTime.toFixed(2)+' s · '+rate+'× · '+mode].join('\n');
}
function request(){
  if(renderer&&!pending&&!document.hidden&&!recording)pending=requestAnimationFrame(tick);
}
function move(){
  moveUntil=performance.now()+(reduced.matches?0:970);
  redraw();
}
function tick(now){
  pending=0;
  if(document.hidden||recording||!renderer)return;
  try{
    const dt=prev?clamp((now-prev)/1000,0,.1):0;
    // The first reading after a pause must not count the time spent paused.
    if(!prev){frames=0;statsStart=now}
    prev=now;
    if(!paused)sceneTime+=dt*rate;
    const view=activeView(dt);
    if(mode==='director'&&(view.guest!=null)!==(visitStart!=null)){
      visitStart=view.guest==null?null:cinema.startedAt+cinema.endingStart;
      updateGuestButton();
    }
    const fixed=mode!=='orbit'||snap||reduced.matches||(now>=moveUntil&&shot.id!==7);
    // Adapt before drawing, because a resize clears the WebGL canvas.
    frames++;
    if(!paused&&byId('loader').hidden&&now-statsStart>=960){
      fps=Math.round(1000*frames/(now-statsStart));
      frames=0;statsStart=now;
      if(quality.value==='auto')adapt(now);
    }
    renderer.draw(sceneTime,view,fixed?1:1-Math.exp(-dt*9),mobile?36:48);
    const metrics=renderer.timings;
    if(metrics&&metrics.samples>0&&metrics.samples!==lastSample){
      lastSample=metrics.samples;
      if(lastSample>1)smoothGPU=smoothGPU ? .62*smoothGPU+.38*metrics.total : metrics.total;
    }
    snap=false;
    if(!byId('loader').hidden){
      const err=renderer.gl?.getError()||renderer.errors[0];
      if(err)throw Error('The GPU could not finish the first frame ('+err+').');
      byId('loader').hidden=true;
      document.body.dataset.ready='true';
      document.body.dataset.backend=renderer.kind;
      statsStart=now;
      readyTools();
    }
    if(!paused&&sound&&audio&&now>=nextSound){
      audio.update(sceneTime,renderer.state(),climate(renderer.engine,settings,sceneTime),view.guest);nextSound=now+82;
    }
    if((!panel.hidden||diagnostics)&&(now>=sampleTime||paused)){status();sampleTime=now+180}
    if(paused&&settling>0)settling--;
    if(!paused||now<moveUntil||cinema.keys.size||settling)request();
    else prev=0;
  }catch(e){fail(e)}
}
function activeView(dt=0){
  const view=cinema.evaluate(sceneTime,mode,dt,renderer.engine)??shot;
  const current={...view,focal:mode==='path'?0:settings.focal};
  if(visitStart!=null&&mode!=='director'&&!view.followGuest&&sceneTime>=visitStart){
    current.guest=sceneTime-visitStart;
  }
  return current;
}
function choose(id){
  const person=id>=2&&id<=6;
  const portrait=person&&mode==='orbit'&&shot.id===id&&!shot.portrait?1:0;
  if(mode!=='orbit')snap=true;
  mode='orbit';cinema.keys.clear();settings.focal=0;
  Object.assign(shot,{id,yaw:0,pitch:0,zoom:1,portrait});resetFocal();
  if(id===7&&paused){paused=false;prev=0;syncSound();}
  const label=buttons[id].getAttribute('aria-label')||buttons[id].textContent.trim();
  notify(person?label+(portrait?' · Close-up':' · Select again for close-up'):label);update();move();
}
function steer(){
  if(mode==='director'||mode==='path'||mode==='ending')flight();
}
function orbit(dx,dy=0){
  steer();
  if(mode==='fly'){cinema.look(-dx,-dy);move();return}
  shot.yaw+=dx;
  shot.pitch=clamp(shot.pitch+dy,-.23,1.05);
  move();
}
function zoom(factor){
  steer();
  if(mode==='fly'){cinema.slide(0,0,-Math.log(factor)*2.8);move();return}
  shot.zoom=clamp(shot.zoom*factor,shot.id>=2&&shot.id<=6?.58:.48,1.26);
  move();
}
function syncSound(){
  if(audio)audio.set(sound&&!paused&&!document.hidden&&!recording).catch(()=>{sound=false;update();notify('Sound unavailable')});
}
function togglePause(){
  paused=!paused;prev=0;statsStart=performance.now();frames=0;
  update();syncSound();request();
}
function toggleClean(){clean=!clean;panel.hidden=true;update()}
function reset(){
  visitStart=null;sceneTime=0;prev=0;snap=true;settings.since=0;settings.wet=0;settings.snow=settings.weather===3?.95:0;
  renderer?.reset();choose(0);
}
for(const b of buttons)b.onclick=()=>choose(Number(b.dataset.id));
byId('left').onclick=()=>orbit(-Math.PI/8);
byId('right').onclick=()=>orbit(Math.PI/8);
byId('play').onclick=togglePause;
byId('restart').onclick=reset;
byId('settings').onclick=()=>{panel.hidden=!panel.hidden;status();update()};
byId('close-panel').onclick=()=>{panel.hidden=true;update();byId('settings').focus()};
byId('hide').onclick=byId('show').onclick=toggleClean;
byId('retry').onclick=()=>{
  if(!reloadGL){location.reload();return}
  const url=new URL(location.href);
  url.searchParams.set('renderer','gl');location.replace(url);
};
byId('sound').onclick=()=>{
  try{audio??=hearthAudio();sound=!sound;syncSound();update();if(paused&&sound)notify('Sound will start on play')}
  catch{notify('Sound unavailable')}
};
quality.onchange=()=>{scale=1;calibration=true;resetMeter();resize();status();redraw()};
byId('expand').hidden=!document.fullscreenEnabled;
byId('expand').onclick=async()=>{
  try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}
  catch{notify('Fullscreen unavailable')}
};
document.onfullscreenchange=()=>{
  byId('expand').setAttribute('aria-label',document.fullscreenElement?'Exit fullscreen':'Enter fullscreen');
  resize();request();
};
byId('snapshot').onclick=()=>{
  if(!renderer||recording)return;
  // Draw and read in one task, before the browser discards the back buffer.
  renderer.draw(sceneTime,activeView(),1,54);
  canvas.toBlob(blob=>{
    if(!blob){notify('Capture failed');return}
    const link=document.createElement('a');
    link.href=URL.createObjectURL(blob);link.download='Conclave-'+shot.id+'-'+Math.round(sceneTime*1000)+'.png';
    link.click();setTimeout(()=>URL.revokeObjectURL(link.href),10000);
  });
};
document.addEventListener('keydown',e=>{
  if(recording){if(e.key==='Escape')abortExport=true;return}
  if(e.metaKey||e.altKey||e.ctrlKey||(['INPUT','SELECT'].includes(e.target.tagName)&&e.key!=='Escape'))return;
  if(e.key===' '&&e.target.tagName==='BUTTON'&&e.target.matches(':focus-visible'))return;
  const key=e.key.toLowerCase();
  if(mode==='fly'&&['w','a','s','d','q','e','shift'].includes(key)){
    cinema.keys.add(key);request();e.preventDefault();return;
  }
  const actions={
    '9':direct,'0':flight,p:()=>byId('watch-guest').click(),',':()=>step(-1),'.':()=>step(1),
    ' ':togglePause,r:reset,m:()=>byId('sound').click(),f:()=>byId('expand').click(),h:toggleClean,
    arrowleft:()=>orbit(-.22),arrowright:()=>orbit(.22),arrowup:()=>orbit(0,.12),arrowdown:()=>orbit(0,-.12),
    '=':()=>zoom(.91),'+':()=>zoom(.91),'-':()=>zoom(1.1),
    escape:()=>{panel.hidden=true;clean=false;update()}
  };
  if(/^[1-8]$/.test(key))choose(Number(key)-1);
  else if(actions[key])actions[key]();
  else return;
  e.preventDefault();
});
document.addEventListener('keyup',event=>cinema.keys.delete(event.key.toLowerCase()));
window.addEventListener('blur',()=>cinema.keys.clear());
const pointers=new Map();
let lastTap=0,travel=0;
function span(){
  const [a,b]=pointers.values();return Math.hypot(a.x-b.x,a.y-b.y);
}
canvas.onpointerdown=e=>{
  if(!panel.hidden){panel.hidden=true;update()}
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  travel=pointers.size>1?100:0;
};
canvas.onpointermove=e=>{
  const p=pointers.get(e.pointerId);if(!p)return;
  const dist=pointers.size===2?span():0;
  const dx=e.clientX-p.x,dy=e.clientY-p.y;
  travel+=Math.abs(dx)+Math.abs(dy);
  p.x=e.clientX;p.y=e.clientY;
  if(dist>0)zoom(dist/Math.max(span(),1));
  // Below this limit the press can still be a tap, which must not end Director.
  else if(travel>=7)orbit(-dx*4.3/innerWidth,dy*2.35/innerHeight);
};
canvas.onpointerup=e=>{
  pointers.delete(e.pointerId);
  if(travel<7&&!pointers.size){
    if(lastTap&&e.timeStamp-lastTap<330){toggleClean();lastTap=0}
    else lastTap=e.timeStamp;
  }
};
canvas.onlostpointercapture=canvas.onpointercancel=e=>pointers.delete(e.pointerId);
canvas.addEventListener('wheel',e=>{e.preventDefault();zoom(Math.exp(clamp(e.deltaY,-130,130)*.0015))},{passive:false});
document.addEventListener('visibilitychange',()=>{
  prev=0;frames=0;statsStart=performance.now();
  if(document.hidden){cinema.keys.clear();cancelAnimationFrame(pending);pending=0}else request();
  syncSound();
});
reduced.addEventListener('change',()=>{if(reduced.matches&&!paused)togglePause()});
window.addEventListener('resize',()=>{calibration=true;resetMeter();resize();move()});
let contextTimer;
canvas.addEventListener('webglcontextlost',e=>{
  e.preventDefault();cancelAnimationFrame(pending);pending=0;renderer=null;starts++;
  delete document.body.dataset.ready;
  byId('loader').hidden=false;byId('loader').textContent='Restoring the clearing';
  clearTimeout(contextTimer);
  contextTimer=setTimeout(()=>fail(Error('The graphics context did not come back. Please reload the scene.')),10000);
});
canvas.addEventListener('webglcontextrestored',()=>{clearTimeout(contextTimer);start()});
const parameters=new URLSearchParams(location.search);
let forceGL=parameters.get('renderer')==='gl';
let losses=0,lastLoss=0;
// A canvas that has shown WebGPU can never give a WebGL context.
let claimed=false,reloadGL=false;
function deviceGone(){
  if(parameters.get('renderer')==='gpu')return Error('Graphics device unavailable. Please reload the scene.');
  return Object.assign(Error('The graphics device did not come back. Reload to continue with the simpler WebGL scene.'),{reloadGL:true});
}
async function recover(reason){
  console.warn('Rebuilding GPU state',reason);
  cancelAnimationFrame(pending);pending=0;prev=0;starts++;
  renderer?.dispose?.();renderer=null;
  delete document.body.dataset.ready;
  // Only losses in quick succession show that the device cannot carry the scene.
  const now=performance.now();
  if(now-lastLoss>60000)losses=0;
  lastLoss=now;
  if(++losses>2){fail(deviceGone());return}
  byId('loader').hidden=false;
  byId('loader').textContent='Restoring the clearing';
  await start();
}
// Build one renderer at a time. They share the canvas context, so an old build
// that finished late would take it from the new one.
let starts=0,building=Promise.resolve();
function start(){
  const turn=++starts;
  byId('failure').hidden=true;
  if(!document.body.dataset.ready)byId('loader').hidden=false;
  return building=building.then(()=>build(turn));
}
async function build(turn){
  const stale=()=>turn!==starts;
  if(stale())return;
  try{
    update();
    let platform,built;
    if(!forceGL){
      try{
        platform=await openGPU();
        built=await makeWebGPU(canvas,bundle,platform,settings,reason=>{if(!stale())recover(reason)},(n,total)=>{
          if(!stale())byId('loader').textContent='Entering the clearing · '+Math.round(100*n/total)+'%';
        });
        claimed=true;
      }catch(problem){
        platform?.device.destroy();
        if(stale())return;
        if(problem.asset||parameters.get('renderer')==='gpu')throw problem;
        console.warn('WebGPU unavailable',problem.message);
        if(claimed)throw deviceGone();
      }
    }
    if(!built)built=await makeWebGL(canvas,bundle,settings);
    if(stale()){built.dispose?.();return}
    renderer=built;
    snap=true;calibration=true;resetMeter();resize();settling=paused&&renderer.kind==='WebGPU'?6:0;request();
  }catch(e){if(!stale())fail(e)}
}
function readyTools(){
  const supported=renderer.kind==='WebGPU';
  byId('compatibility').hidden=supported;
  for(const el of document.querySelectorAll('[data-weather],#light,#wind,#focus,#aperture,#motion,#exposure'))el.disabled=!supported;
  byId('record').disabled=!canFilm();
  if(!canFilm())showFilmHint();
  resetFocal();
  pathControls();
}
function redraw(){
  if(paused&&renderer?.kind==='WebGPU')settling=5;
  request();
}
function step(direction){
  if(!paused)togglePause();
  const time=sceneTime+direction/30;
  sceneTime=Math.max(mode==='ending'?cinema.startedAt:0,time);
  prev=0;
  snap=true;settling=5;request();notify(sceneTime.toFixed(3)+' s');
}
function playMode(name){
  if(!renderer)return;
  if(mode===name){choose(0);return}
  if(name==='path'&&cinema.count<2){notify('Add two camera positions first');return}
  if(name==='ending')visitStart=sceneTime;
  if(name==='director')visitStart=null;
  mode=name;cinema.start(sceneTime);snap=true;settings.focal=0;resetFocal();
  paused=false;prev=0;resetMeter();
  panel.hidden=true;
  update();request();syncSound();notify(name==='director'?'Director':name==='ending'?'Penguin on the way':'Camera path');
}
function direct(){playMode('director')}
function flight(){
  if(!renderer)return;
  if(mode==='fly'){choose(0);return}
  cinema.beginFree(renderer.state());mode='fly';settings.focal=0;
  snap=true;resetFocal();update();redraw();
  notify(mobile?'Drag to look · Use arrows to move':'W A S D to fly · Q E for height');
}
function resetFocal(){
  const lens=mode==='fly'?cinema.freeLens:renderer?.state()?.[36]||.685;
  const mm=mode==='orbit'?Math.round(24/(shot.portrait?.41:[.685,.773,.659,.659,.659,.659,.659,.68][shot.id])):Math.round(24/lens);
  byId('lens').value=settings.focal||mm;
  byId('lens-v').textContent=mode==='path'?'Path':mode==='director'&&!settings.focal?'Auto':(settings.focal||mm)+' mm';
  byId('lens').disabled=mode==='path';
}
function pathControls(){
  const n=cinema.count;
  byId('mark-count').textContent=n+(n===1?' position':' positions');
  byId('play-path').disabled=n<2;
  byId('remove-mark').disabled=byId('save-path').disabled=!n;
  byId('custom-track').disabled=n<2;
  if(n<2&&mode==='path')choose(0);
  if(n<2&&byId('movie-camera').value==='path')byId('movie-camera').value='director';
  byId('duration').value=cinema.duration;
  byId('duration-v').textContent=cinema.duration+' s';
  byId('movie-time').disabled=['path','ending'].includes(byId('movie-camera').value);
  const full=byId('full-sequence'),ending=byId('movie-camera').value==='ending';
  full.value=ending?17:cinema.length;
  full.textContent=full.value+' s · Full';
  if(ending)full.selected=true;
}
function slider(name,callback){
  const input=byId(name);
  input.oninput=()=>{
    byId(name+'-v').textContent=callback(+input.value);
    redraw();
  };
}
slider('lens',v=>{settings.focal=v;return v+' mm'});
slider('focus',v=>{settings.focus=v/10;return v?(v/10).toFixed(1)+' m':'Auto'});
slider('aperture',v=>{settings.aperture=v/100;return v?v+'%':'Off'});
slider('motion',v=>{settings.motion=v/100;return v?v+'%':'Off'});
slider('wind',v=>{settings.breeze=v/100;return v+'%'});
slider('exposure',v=>{settings.exposure=modes.exposure*2**(v/10);return (v>0?'+':'')+v/10+' EV'});
slider('duration',v=>{cinema.duration=v;return v+' s'});
byId('director').onclick=byId('auto-director').onclick=direct;
byId('free').onclick=flight;
byId('step-next').onclick=()=>step(1);
byId('step-back').onclick=()=>step(-1);
byId('speed').onchange=e=>{rate=+e.target.value;prev=0;redraw()};
byId('guest-toggle').onclick=()=>{
  const elapsed=Math.max(0,sceneTime-cinema.startedAt);
  const offset=settings.penguin?elapsed:elapsed%cinema.endingStart;
  settings.penguin=!settings.penguin;
  if(!settings.penguin)visitStart=null;
  if(!settings.penguin&&mode==='ending')choose(0);
  if(!settings.penguin&&byId('movie-camera').value==='ending')byId('movie-camera').value='director';
  if(mode==='director')cinema.start(sceneTime-(offset<cinema.endingStart?offset:0));
  showFilmHint();
  renderer.reset();pathControls();update();redraw();
  notify(settings.penguin?'Penguin visit on':'Penguin visit off');
};
byId('watch-guest').onclick=()=>{
  if(visitStart==null){playMode('ending');return}
  visitStart=null;
  if(mode==='ending'||mode==='director')choose(0);
  else{updateGuestButton();redraw()}
};
byId('light').onchange=e=>{settings.dawn=+e.target.value;redraw()};
byId('play-path').onclick=()=>playMode('path');
byId('add-mark').onclick=()=>{
  if(!renderer)return;
  try{cinema.add(renderer.state(),settings.focus);pathControls();notify('Position '+cinema.count+' saved')}
  catch(error){notify(error.message)}
};
byId('remove-mark').onclick=()=>{cinema.remove();pathControls()};
byId('movie-camera').onchange=pathControls;
function download(blob,filename){
  const a=document.createElement('a');
  a.href=URL.createObjectURL(blob);a.download=filename;
  document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href),60000);
}
byId('save-path').onclick=()=>download(new Blob([cinema.serialise()],{type:'application/json'}),'Conclave-path.json');
byId('load-path').onclick=()=>byId('path-file').click();
byId('path-file').onchange=async e=>{
  try{
    const file=e.target.files[0];if(!file)return;
    if(file.size>65536)throw Error('Path file too large');
    cinema.load(await file.text());pathControls();notify('Camera path loaded');
  }catch{notify('Invalid camera path')}
  finally{e.target.value=''}
};
byId('diagnostics').onclick=()=>{
  diagnostics=!diagnostics;
  byId('performance').hidden=!diagnostics;
  byId('diagnostics').textContent=diagnostics?'Hide performance':'Show performance';
  status();
};
byId('reset-lens').onclick=()=>{
  for(const key of ['focus','aperture','motion']){
    const el=byId(key);el.value=el.defaultValue;el.oninput();
  }
  settings.focal=0;
  if(mode==='fly')cinema.resetFreeLens(.685);
  resetFocal();
  redraw();
};
const weatherButtons=[...document.querySelectorAll('[data-weather]')];
function changeWeather(weather){
  if(!renderer)return;
  const now=climate(renderer.engine,settings,sceneTime);
  Object.assign(settings,{weather,since:sceneTime,wet:now[2],snow:now[3]});
  for(const el of weatherButtons)el.setAttribute('aria-pressed',weather===Number(el.dataset.weather));
  byId('storm-warning').classList.toggle('active',weather===2);
  redraw();
}
for(const el of weatherButtons)el.onclick=()=>changeWeather(+el.dataset.weather);
for(const button of document.querySelectorAll('[data-tab]')){
  button.setAttribute('aria-controls',button.dataset.tab);
  button.onclick=()=>{
    for(const el of document.querySelectorAll('[data-tab]')){
      el.setAttribute('aria-pressed',el===button);
      byId(el.dataset.tab).hidden=el!==button;
    }
    panel.scrollTop=0;status();
  };
}
for(const b of document.querySelectorAll('[data-fly]')){
  b.onpointerdown=e=>{
    b.setPointerCapture(e.pointerId);cinema.keys.add(b.dataset.fly);request();
  };
  b.onpointerup=b.onpointercancel=b.onlostpointercapture=()=>cinema.keys.delete(b.dataset.fly);
}
byId('stop-export').onclick=()=>{abortExport=true};
byId('record').onclick=()=>startExport();
start();
