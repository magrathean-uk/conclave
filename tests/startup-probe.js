// Inserted into an offline or hosted test page by startup-profile.mjs.
const startupOptions=new URLSearchParams(location.search);
const startupProbe={
  variant:startupOptions.get('variant')??'bc',verify:startupOptions.has('verify'),
  adapter:null,blocks:[],uploads:[],digests:[],longTasks:[],heapSamples:[]
};

function startupSampleHeap(){
  if(performance.memory)startupProbe.heapSamples.push(performance.memory.usedJSHeapSize);
}
async function startupDigest(bytes){
  const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
  return Array.from(hash,byte=>byte.toString(16).padStart(2,'0')).join('');
}
function startupYield(){
  return globalThis.scheduler?.yield?.()??new Promise(done=>setTimeout(done,0));
}

async function startupFrame(){
  recording=true;cancelAnimationFrame(pending);pending=0;
  const output=document.createElement('canvas');
  output.width=640;output.height=360;
  renderer.resize(output.width,output.height,1);
  renderer.reset();
  renderer.draw(0,{id:0,yaw:0,pitch:0,zoom:1},1,48);
  const paint=output.getContext('2d');
  paint.drawImage(canvas,0,0);
  const rgba=paint.getImageData(0,0,output.width,output.height).data;
  await renderer.settle();
  if(renderer.errors.length||!rgba.some((value,i)=>i%4!==3&&value>24))throw Error('Invalid verification frame');
  return startupDigest(rgba);
}

function startupCadence(){
  if(paused||document.hidden)return Promise.resolve({frames:[],status:paused?'paused':'hidden'});
  return new Promise(done=>{
    let last;
    const frames=[];
    startupProbe.noteFrame=now=>{
      if(last!==undefined)frames.push(now-last);
      last=now;
    };
    const hidden=()=>{if(document.hidden)finish('hidden')};
    const timer=setTimeout(()=>finish(paused?'paused':frames.length?'complete':'no frames'),2000);
    function finish(status){
      clearTimeout(timer);document.removeEventListener('visibilitychange',hidden);
      startupProbe.noteFrame=null;
      done({frames,status});
    }
    document.addEventListener('visibilitychange',hidden);
  });
}

function startupReport(result){
  window.startupProfileResult=result;
  const box=document.createElement('details');
  Object.assign(box.style,{position:'fixed',inset:'0 0 auto',zIndex:10000,maxHeight:'60vh',
    overflow:'auto',background:'#171717',color:'#fff',padding:'12px'});
  box.open=true;
  const summary=document.createElement('summary'),data=document.createElement('pre');
  summary.textContent='Startup profile · '+result.variant;
  data.textContent=JSON.stringify(result,null,2);
  box.append(summary,data);document.body.append(box);
}

async function startupMeasure(){
  if(!['bc','yield','rgba'].includes(startupProbe.variant))throw Error('Use variant=bc, yield or rgba');
  const supportsTasks=globalThis.PerformanceObserver?.supportedEntryTypes?.includes('longtask')??false;
  const addTasks=entries=>startupProbe.longTasks.push(...entries.map(entry=>({start:entry.startTime,ms:entry.duration})));
  const tasks=supportsTasks?new PerformanceObserver(list=>addTasks(list.getEntries())):null;
  tasks?.observe({type:'longtask',buffered:true});
  startupSampleHeap();
  const ready=await new Promise(resolve=>{
    const observer=new MutationObserver(()=>{
      if(document.body.dataset.ready||!byId('failure').hidden)finish();
    });
    const notice=()=>byId('failure').hidden?'Timed out before the first usable frame':byId('failure').innerText;
    const finish=()=>{
      clearTimeout(deadline);observer.disconnect();
      resolve(document.body.dataset.ready?{firstFrameMs:performance.now()}:{error:notice()});
    };
    const deadline=setTimeout(finish,60000);
    observer.observe(document.body,{attributes:true,attributeFilter:['data-ready']});
    observer.observe(byId('failure'),{attributes:true,attributeFilter:['hidden']});
  });
  startupSampleHeap();
  const {variant,verify,adapter,blocks,uploads,digests,longTasks,heapSamples}=startupProbe;
  const result={...ready,edition:bundle.external?'hosted':'standalone',variant,verify,adapter,
    build:document.querySelector('meta[name="build"]').content,
    browser:navigator.userAgent,viewport:[innerWidth,innerHeight],pixelRatio:devicePixelRatio,
    coarse:matchMedia('(pointer: coarse)').matches,reducedMotion:reduced.matches,backend:renderer?.kind,
    compression:renderer?.compression,uploads,blocks};
  if(heapSamples.length)result.sampledJSHeapBytes=Math.max(...heapSamples);
  try{
    if(!result.error){
      if(renderer.kind!=='WebGPU'||!adapter?.bc||blocks.length!==(variant==='rgba'?0:4))throw Error('An adapter with BC1 support is required for all three runs');
      if(verify){
        result.blockHashes=await Promise.all(digests);
        result.frameHash=await startupFrame();
      }else{
        const {frames,status}=await startupCadence();
        result.frameIntervalsMs=frames;
        result.frameCadence=status;
      }
    }
  }catch(problem){result.error=problem.message}
  if(tasks)addTasks(tasks.takeRecords());
  tasks?.disconnect();
  if(supportsTasks)result.startupLongTasks=longTasks.filter(task=>task.start<(ready.firstFrameMs??performance.now()));
  startupReport(result);
}

startupMeasure().catch(problem=>startupReport({variant:startupProbe.variant,error:problem.message}));
