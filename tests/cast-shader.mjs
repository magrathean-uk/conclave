import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {buildOf,requireCurrentBuild} from '../tools/inputs.mjs';

// Keep the experiment in a standalone study page. The two programs share
// the same geometry, textures, render targets and WebGL context.
function replaceOne(text,from,to){
  if(text.split(from).length!==2)throw Error('Expected one cast study anchor: '+from);
  return text.replace(from,()=>to);
}
const original=requireCurrentBuild();
const shader=readFileSync('shaders/scene.frag','utf8');
const first=shader.indexOf('    vec3 srgb=mix(textureLod(coat,');
const last=shader.indexOf('    if(head>.5 && actor==3 && !lid)',first);
if(first<0||last<=first)throw Error('Could not find the current cast material reads');
const candidate=replaceOne(shader,shader.slice(first,last),`    vec3 srgb;
    float roughness;
    if(head>.5){
        srgb=textureLod(faceMap,col.xy,lod).rgb;
        roughness=textureLod(skin,col.xy,lod-1.).g;
    }else{
        srgb=textureLod(coat,col.xy,lod).rgb;
        roughness=textureLod(cloth,col.xy,lod-1.).g;
    }
    bool lid=layer.w>.025&&layer.w<.08;
    float portraitWeight=lid?1.:sat((layer.w-.1)/.9);
    if(portraitWeight>0.)srgb=mix(srgb,textureLod(portrait,layer.xy,lod).rgb,portraitWeight);
`);
const glStart='async function makeWebGL(canvas, data, settings, progress) {';
const people="  const people=program('scene.vert','scene.frag','#define SKIN');";
const draw='    actors.draw(state,maps=>pass(people,base,{...textures,...maps}));';
let html=replaceOne(original,"let forceGL=parameters.get('renderer')==='gl';",'let forceGL=true;');
html=replaceOne(html,glStart,'const castStudy={branch:false,query:null,timer:null};\n'+glStart);
html=replaceOne(html,people,people+`
  const originalCastShader=data.shaders['scene.frag'];
  data.shaders['scene.frag']=${JSON.stringify(candidate)};
  const branchPeople=program('scene.vert','scene.frag','#define SKIN');
  data.shaders['scene.frag']=originalCastShader;
  castStudy.timer=gl.getExtension('EXT_disjoint_timer_query_webgl2');`);
html=replaceOne(html,draw,`    const peopleProgram=castStudy.branch?branchPeople:people;
    const query=castStudy.query;
    if(query)gl.beginQuery(castStudy.timer.TIME_ELAPSED_EXT,query);
    try{actors.draw(state,maps=>pass(peopleProgram,base,{...textures,...maps}))}
    finally{if(query)gl.endQuery(castStudy.timer.TIME_ELAPSED_EXT);}`);

// Executed in the generated page, where the existing player owns the scene.
async function runCastStudy(build,status){
  const params=new URLSearchParams(location.search);
  const positive=(name,fallback)=>{
    const value=Number(params.get(name)??fallback);
    if(!Number.isSafeInteger(value)||value<1)throw Error(name+' must be a positive integer');
    return value;
  };
  const height=positive('height',480),samples=positive('samples',30),pairs=positive('pairs',3);
  const view=params.get('view')??'wide';
  if(view!=='wide'&&view!=='portrait')throw Error('view must be wide or portrait');
  const upright=view==='portrait';
  const width=Math.round(height*16/9),gl=renderer.gl,engine=renderer.engine,timer=castStudy.timer;
  if(width>gl.getParameter(gl.MAX_TEXTURE_SIZE))throw Error('Study size exceeds this WebGL adapter’s texture limit');
  const frame=()=>new Promise(requestAnimationFrame);
  const orbit=(id,portrait,yaw=0)=>({id,yaw,pitch:0,zoom:1,portrait});
  const read=(branch,w,h,t,shot)=>{
    castStudy.branch=branch;
    renderer.draw(t,shot,1,48);
    const bytes=new Uint8Array(w*h*4);
    gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,bytes);
    return bytes;
  };
  function compare(a,b){
    let pixels=0,maxChannelDifference=0;
    for(let i=0;i<a.length;i+=4){
      const change=Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),
        Math.abs(a[i+2]-b[i+2]),Math.abs(a[i+3]-b[i+3]));
      if(change){pixels++;maxChannelDifference=Math.max(maxChannelDifference,change)}
    }
    return {pixels,maxChannelDifference};
  }
  const cases=[];
  for(const [view,w,h,t,id,portrait,close] of [
    ['Wide circle',width,height,0,0,0,false],['Wide motion',width,height,13.1,0,0,false],
    ['Upright portrait',height,width,16.2,5,1,false],['Upright motion',height,width,23.45,4,.88,false],
    ['Wide close-up of eyes',width,height,13.2,5,1,true],['Upright close-up of eyes',height,width,39.03,5,1,true]
  ]){
    status.textContent='Comparing '+view.toLowerCase();
    await frame();
    renderer.resize(w,h);
    let shot=orbit(id,portrait);
    if(close){
      renderer.draw(t,shot,1,48);
      const aim=Array.from(new Float32Array(engine.memory.buffer,engine.headCentres()+12*(id-2),3));
      const delta=Array.from(renderer.state().slice(30,33),(p,i)=>p-aim[i]);
      const distance=Math.hypot(...delta),eye=aim.map((p,i)=>p+.36*delta[i]/distance);
      shot={id:10,pose:{eye,aim,lens:.83,focus:.36,fit:0}};
    }
    const baseline=read(false,w,h,t,shot),branch=read(true,w,h,t,shot),replay=read(false,w,h,t,shot);
    if(!baseline.some((byte,i)=>i%4!==3&&byte>40))throw Error(view+' drew a dark frame');
    cases.push({view,width:w,height:h,time:t,branch:compare(baseline,branch),replay:compare(baseline,replay)});
  }
  const probe=gl.getExtension('WEBGL_debug_renderer_info');
  const driver=gl.getParameter(probe?.UNMASKED_RENDERER_WEBGL??gl.RENDERER);
  const pixelMatch=cases.every(row=>!row.branch.pixels&&!row.replay.pixels);
  const report={build,userAgent:navigator.userAgent,driver,devicePixelRatio,samples,pairs,
    timingView:view,timingSize:upright?[height,width]:[width,height],
    castTimerSupported:!!timer,pixelMatch,cases};
  // A failed comparison already answers the study. Keep the before/after cases.
  if(gl.getError()!==gl.NO_ERROR)throw Error('WebGL error while comparing cast pixels');
  if(!pixelMatch)return report;

  const drawAt=i=>renderer.draw((upright?16.2:13.1)+i/30,orbit(upright?5:0,upright?1:0,.24*Math.sin(i*.04)),1,48);
  const summary=values=>{
    const sorted=values.toSorted((a,b)=>a-b),n=sorted.length;
    return {median:(sorted[(n-1)>>1]+sorted[n>>1])/2,p95:sorted[Math.ceil(.95*n)-1]};
  };
  async function measure(branch,timed){
    castStudy.branch=branch;
    renderer.reset();
    for(let i=0;i<5;i++)drawAt(i);
    await renderer.settle();
    const queries=[],intervals=[],pixel=timed?new Uint8Array(4):null;
    try{
      let then=await frame();
      for(let i=0;i<samples;i++){
        if(timed){
          castStudy.query=gl.createQuery();
          if(!castStudy.query)throw Error('Could not allocate a cast timer query');
          queries.push(castStudy.query);
        }
        drawAt(i+5);
        castStudy.query=null;
        // Complete software and deferred draws outside the cast query. Only
        // the separate cadence run measures animation frame intervals.
        if(pixel)gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
        const now=await frame();
        intervals.push(now-then);then=now;
      }
      await renderer.settle();
      if(!timed)return summary(intervals);
      const deadline=performance.now()+3000;
      const available=()=>queries.every(query=>gl.getQueryParameter(query,gl.QUERY_RESULT_AVAILABLE));
      while(!available()&&performance.now()<deadline)await frame();
      const disjoint=gl.getParameter(timer.GPU_DISJOINT_EXT);
      const milliseconds=disjoint||!available()?null:queries.map(query=>gl.getQueryParameter(query,gl.QUERY_RESULT)/1e6);
      return {disjoint,ms:milliseconds?summary(milliseconds):null};
    }finally{
      castStudy.query=null;
      for(const query of queries)gl.deleteQuery(query);
    }
  }
  renderer.resize(...report.timingSize);
  for(const timed of timer?[true,false]:[false]){
    const rows=report[timed?'castPassMilliseconds':'frameIntervalMilliseconds']=[];
    for(let i=0;i<pairs;i++){
      status.textContent=(timed?'Timing cast pass':'Measuring frame cadence')+' '+(i+1)+' / '+pairs;
      const order=i%2?['branch','baseline']:['baseline','branch'],row={order};
      for(const variant of order)row[variant]=await measure(variant==='branch',timed);
      rows.push(row);
    }
  }
  if(gl.getError()!==gl.NO_ERROR)throw Error('WebGL error while timing the cast');
  return report;
}

const controls=`
<section id="cast-shader-study" style="position:fixed;inset:auto 0 0;z-index:1000;background:#13171d;color:white;padding:1em">
  <button id="cast-study-run">Run WebGL cast study</button>
  <output id="cast-study-status" aria-live="polite"></output>
  <textarea id="cast-study-results" aria-label="Cast study results" style="width:100%;height:35vh" readonly hidden></textarea>
</section>
<script>
${runCastStudy}
const studyButton=byId('cast-study-run'),studyOutput=byId('cast-study-results'),studyStatus=byId('cast-study-status');
studyButton.onclick=async()=>{
  if(!document.body.dataset.ready){studyStatus.textContent='Wait for the scene to load';return}
  studyButton.disabled=true;studyOutput.hidden=true;
  const scene=canvas.closest('main');
  scene.inert=true;recording=true;cancelAnimationFrame(pending);pending=0;syncSound();
  try{
    const result=await runCastStudy('${buildOf(original)}',studyStatus);
    studyOutput.value=JSON.stringify(result,null,2);studyOutput.hidden=false;
    studyStatus.textContent=result.pixelMatch?'Report ready':'Cast pixels differ. Timing skipped.';
  }catch(error){studyStatus.textContent=error.message}
  finally{
    castStudy.branch=false;recording=false;prev=0;scene.inert=false;
    resize();redraw();syncSound();studyButton.disabled=false;
  }
};
</script>
`;
const directory='build/cast-shader-study';
mkdirSync(directory,{recursive:true});
writeFileSync(directory+'/index.html',replaceOne(html,'</body>',controls+'</body>'));
console.log('Open '+directory+'/index.html on the adapter you want to measure.');
