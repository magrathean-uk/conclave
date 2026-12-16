const byId=id=>document.getElementById(id);
const canvas=byId('scene'),panel=byId('panel'),quality=byId('quality');
const buttons=[...document.querySelectorAll('[data-id]')];
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const shot={id:0,yaw:0,pitch:0,zoom:1};
let paused=reduced.matches, sound=false, clean=false, audio, renderer;
let sceneTime=0,prev=0,pending=0,moveUntil=0,snap=true,noticeTimer;
let nextSound=0;
let scale=1,frames=0,statsStart=0,fps=0,slow=0,fast=0;
const autoCap=matchMedia("(pointer: coarse)").matches?900:1440;
const clamp=(x,min,max)=>Math.max(min,Math.min(x,max));
function icon(path){return '<svg viewBox="0 0 24 24"><path d="'+path+'"/></svg>'}
for(const svg of document.querySelectorAll('button svg'))svg.setAttribute('viewBox','0 0 24 24');
function update(){
  byId('play').innerHTML=icon(paused?'M6 4v16l13-8Z':'M8 5v14M16 5v14');
  byId('play').setAttribute('aria-label',paused?'Play':'Pause');
  byId('sound').innerHTML=icon('M3 9v6h4l5 4V5L7 9Z'+(sound?'M16 8q4 4 0 8M19 5q7 7 0 14':'M16 10l5 5m0-5-5 5'));
  byId('sound').setAttribute('aria-pressed',sound);
  byId('sound').setAttribute('aria-label',sound?'Mute':'Enable sound');
  for(const button of buttons)button.setAttribute('aria-pressed',Number(button.dataset.id)===shot.id);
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
  cancelAnimationFrame(pending);pending=0;
  byId('loader').hidden=true;
  byId('failure').hidden=false;
  byId('failure').querySelector('p').textContent=error.message;
  console.error(error);
}
function resize(){
  if(!renderer)return;
  const w=canvas.clientWidth,h=canvas.clientHeight;
  if(!w||!h)return;
  const cap=quality.value==='auto'?autoCap:Number(quality.value);
  const ratio=Math.min(cap/Math.min(w,h),cap*16/9/Math.max(w,h),devicePixelRatio);
  const factor=ratio*(quality.value==='auto'?scale:1);
  renderer.resize(Math.max(1,Math.round(w*factor)),Math.max(1,Math.round(h*factor)));
}
function status(){
  byId('stats').textContent=canvas.width+' × '+canvas.height+' · '+(paused?'Paused':fps?fps+' fps':'Measuring');
}
function request(){
  if(renderer&&!pending&&!document.hidden)pending=requestAnimationFrame(tick);
}
function move(){
  moveUntil=performance.now()+(reduced.matches?0:970);
  request();
}
function tick(now){
  pending=0;
  if(document.hidden)return;
  try{
    const dt=prev?clamp((now-prev)/1000,0,.1):0;
    prev=now;
    if(!paused)sceneTime+=dt;
    const fixed=snap||reduced.matches||(now>=moveUntil&&shot.id!==7);
    renderer.draw(sceneTime,shot,fixed?1:1-Math.exp(-dt*9),canvas.height>900?48:38);
    snap=false;
    if(!byId('loader').hidden){
      const err=renderer.gl.getError();
      if(err)throw Error('WebGL could not finish the first frame ('+err+').');
      byId('loader').hidden=true;
      document.body.dataset.ready='true';
      statsStart=now;
    }
    if(!paused&&sound&&audio&&now>=nextSound){
      audio.update(sceneTime,shot.id);nextSound=now+130;
    }
    frames++;
    if(!paused&&now-statsStart>=1150){
      fps=Math.round(1000*frames/(now-statsStart));
      frames=0;statsStart=now;
      if(quality.value==='auto'){
        slow=fps<31?slow+1:0;
        fast=fps>54?fast+1:0;
        if(slow>=2||fast>=6){
          const next=clamp(scale+(slow>=2?-.14:.07),.55,1);
          slow=fast=0;
          if(scale!==next){scale=next;resize();}
        }
      }
    }
    if(!panel.hidden)status();
    if(!paused||now<moveUntil)request();
    else prev=0;
  }catch(e){fail(e)}
}
function choose(id){
  Object.assign(shot,{id,yaw:0,pitch:0,zoom:1});
  if(id===7&&paused){paused=false;prev=0;syncSound();}
  const label=buttons[id].getAttribute('aria-label')||buttons[id].textContent.trim();
  notify(label);update();move();
}
function orbit(dx,dy=0){
  shot.yaw+=dx;
  shot.pitch=clamp(shot.pitch+dy,-.23,1.05);
  move();
}
function zoom(factor){
  shot.zoom=clamp(shot.zoom*factor,shot.id>=2&&shot.id<=6?.58:.48,1.26);
  move();
}
function syncSound(){
  if(audio)audio.set(sound&&!paused&&!document.hidden).catch(()=>{sound=false;update();notify('Sound unavailable')});
}
function togglePause(){
  paused=!paused;prev=0;statsStart=performance.now();frames=0;
  update();syncSound();request();
}
function toggleClean(){clean=!clean;panel.hidden=true;update()}
function reset(){
  sceneTime=0;prev=0;snap=true;choose(0);
}
for(const b of buttons)b.onclick=()=>choose(Number(b.dataset.id));
byId('left').onclick=()=>orbit(-Math.PI/8);
byId('right').onclick=()=>orbit(Math.PI/8);
byId('play').onclick=togglePause;
byId('restart').onclick=reset;
byId('settings').onclick=()=>{panel.hidden=!panel.hidden;status();update()};
byId('hide').onclick=byId('show').onclick=toggleClean;
byId('retry').onclick=()=>location.reload();
byId('sound').onclick=()=>{
  try{audio??=hearthAudio();sound=!sound;syncSound();update();if(paused&&sound)notify('Sound will start on play')}
  catch{notify('Sound unavailable')}
};
quality.onchange=()=>{scale=1;slow=fast=0;resize();status();request()};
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
  if(!renderer)return;
  // Draw and read in one task, before the browser discards the back buffer.
  renderer.draw(sceneTime,shot,1,54);
  canvas.toBlob(blob=>{
    if(!blob){notify('Capture failed');return}
    const link=document.createElement('a');
    link.href=URL.createObjectURL(blob);link.download='Conclave-'+shot.id+'-'+Math.round(sceneTime*1000)+'.png';
    link.click();setTimeout(()=>URL.revokeObjectURL(link.href),10000);
  });
};
document.addEventListener('keydown',e=>{
  if(e.metaKey||e.altKey||e.ctrlKey||(e.target.tagName==='SELECT'&&e.key!=='Escape'))return;
  if(e.key===' '&&e.target.tagName==='BUTTON'&&e.target.matches(':focus-visible'))return;
  const key=e.key.toLowerCase();
  const actions={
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
  else orbit(-dx*4.3/innerWidth,dy*2.35/innerHeight);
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
  if(document.hidden){cancelAnimationFrame(pending);pending=0}else request();
  syncSound();
});
reduced.addEventListener('change',()=>{if(reduced.matches&&!paused)togglePause()});
window.addEventListener('resize',()=>{resize();move()});
canvas.addEventListener('webglcontextlost',e=>{
  e.preventDefault();cancelAnimationFrame(pending);pending=0;renderer=null;
  delete document.body.dataset.ready;
  byId('loader').hidden=false;byId('loader').textContent='Restoring the clearing';
});
canvas.addEventListener('webglcontextrestored',start);
async function start(){
  try{
    update();
    renderer=await makeRenderer(canvas,bundle);
    snap=true;resize();request();
  }catch(e){fail(e)}
}
start();
