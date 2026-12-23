import {chromium,webkit} from 'playwright-core';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
const name=process.argv[2]||'chrome';
const browser=await (name==='chrome'?chromium:webkit).launch({headless:true,...(name==='chrome'?{channel:'chrome'}:{})});
try{
  const page=await browser.newPage({viewport:{width:1280,height:720},reducedMotion:'reduce'});
  const errors=[];
  page.on('pageerror',e=>errors.push(String(e)));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  await page.goto(pathToFileURL(resolve('dist/index.html')).href+'?renderer=gpu');
  await page.waitForFunction(()=>document.body.dataset.ready||!document.querySelector('#failure').hidden,null,{timeout:25000});
  assert(await page.locator('#failure').isHidden(),'The start failed: '+await page.textContent('#failure code'));
  const result=await page.evaluate(async()=>{
    recording=true;cancelAnimationFrame(pending);pending=0;
    renderer.resize(1280,720);renderer.reset();
    const view={id:2,edit:2,yaw:0,pitch:0,zoom:1};
    const other={...view,edit:3,yaw:.71};
    // Read the submitted texture, before presentation. WebKit can cache
    // a previous presentation when reading a canvas several times in a task.
    const gpu=canvas.getContext('webgpu');
    const device=renderer.device;
    gpu.configure({device,format:navigator.gpu.getPreferredCanvasFormat(),alphaMode:'opaque',
      usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.COPY_SRC});
    const read=async()=>{
      const buffer=device.createBuffer({size:1280*720*4,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ});
      const encoder=device.createCommandEncoder();
      encoder.copyTextureToBuffer({texture:gpu.getCurrentTexture()},{buffer,bytesPerRow:1280*4},[1280,720]);
      device.queue.submit([encoder.finish()]);
      await buffer.mapAsync(GPUMapMode.READ);
      const bytes=new Uint8Array(buffer.getMappedRange()).slice();
      buffer.unmap();buffer.destroy();return bytes;
    };
    const delta=(a,b)=>{
      let total=0;
      for(let i=0;i<a.length;i+=4)total+=Math.abs(a[i+1]-b[i+1]);
      return 4*total/a.length;
    };
    renderer.draw(4,view);
    const a=read();
    renderer.resize(1280,720,.75);
    const b=read();
    renderer.draw(4,view);
    renderer.draw(4,other);
    const cut=read();
    renderer.reset();
    renderer.draw(4,other);
    const fresh=read();
    window.compareMotion=async()=>{
      const draw=async amount=>{
        settings.motion=amount;
        renderer.reset();
        for(let i=0;i<5;i++){
          renderer.draw(3.8+i/30,{...view,yaw:-.24+i*.046});
          if(i===2)await renderer.settle();
        }
        return read();
      };
      return delta(await draw(0),await draw(.8));
    };
    const quiet=await window.compareMotion();
    await renderer.settle();
    const [start,scaled,shot,clean]=await Promise.all([a,b,cut,fresh]);
    return {size:[canvas.width,canvas.height],internal:renderer.internal,engine:renderer.kind,
      errors:renderer.errors,reset:delta(shot,clean),visible:delta(start,clean),resized:delta(start,scaled),quiet};
  });
  assert.deepEqual(result.size,[1280,720]);assert.deepEqual(result.internal,[960,540]);
  assert.equal(result.engine,'WebGPU');assert.deepEqual(result.errors,[]);
  console.log(name,'pixel checks',result);
  assert(result.visible>7,'Camera should reveal a different image');
  assert(result.reset<.05,'Old history survived a cut');
  assert.equal(result.resized,0,'An internal scale change cleared the output');
  assert.equal(result.quiet,0,'Reduced motion did not suppress blur');
  await page.emulateMedia({reducedMotion:'no-preference'});
  // The browser can apply its new media preference on the next paint.
  await page.waitForFunction(()=>!reduced.matches);
  const blur=await page.evaluate(()=>window.compareMotion());
  console.log(name,'blur change',blur);
  assert(blur>.04,'Camera and hand velocities produced no blur');
  // Ask the actual vertex functions how the same tip, ornament, roots
  // and wreath move, with the uniform block that the player itself sends. The
  // previous wind sample must reproject the old tip.
  const wind=await page.evaluate(async()=>{
    const {device}=renderer;
    const code=[bundle.shaders['common.wgsl'],bundle.shaders['botany.wgsl'],`
      @group(0) @binding(5) var<storage,read_write> probe:array<vec4f>;
      @compute @workgroup_size(1) fn comparePlants(){
        var a:PlantVertex;
        let p=vec3f(-4.07,2.28,-3.2);
        let t=f.aim.w;
        a.p.w=-1.0;
        probe[0]=vec4f(swaying(p,t,a)-p,0);
        probe[1]=vec4f(displacedAt(p,22.0,t)-p,0);
        a.p.w=0.0;
        probe[2]=vec4f(swaying(p,t,a)-p,0);
        a.p.w=1.0;
        probe[3]=vec4f(swaying(p,t,a)-p,0);
        probe[4]=vec4f(swaying(p,f.prevAim.w,a)-p,0);
        a.rotation.w=1.0;
        let grass=vec3f(3.7,.15,1.8);
        probe[5]=vec4f(swaying(grass,t,a)-grass,0);
      }`].join('\n');
    const module=device.createShaderModule({code});
    const pipeline=await device.createComputePipelineAsync({layout:'auto',compute:{module,entryPoint:'comparePlants'}});
    const uniform=device.createBuffer({size:248*4,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
    const out=device.createBuffer({size:96,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC});
    const read=device.createBuffer({size:96,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST});
    const group=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[
      {binding:0,resource:{buffer:uniform}},{binding:5,resource:{buffer:out}}
    ]});
    const {queue}=device,send=queue.writeBuffer;
    // Draw these times and keep the block of the last one.
    const sent=(breeze,...times)=>{
      let block;
      queue.writeBuffer=(target,offset,data,...rest)=>{
        if(data.length===248)block=data.slice();
        send.call(queue,target,offset,data,...rest);
      };
      settings.breeze=breeze;
      try{for(const t of times)renderer.draw(t,{id:2,edit:2,yaw:0,pitch:0,zoom:1})}
      finally{delete queue.writeBuffer;settings.breeze=1}
      return block;
    };
    async function sample(frame){
      queue.writeBuffer(uniform,0,frame);
      const commands=device.createCommandEncoder();
      const pass=commands.beginComputePass();
      pass.setPipeline(pipeline);pass.setBindGroup(0,group);pass.dispatchWorkgroups(1);pass.end();
      commands.copyBufferToBuffer(out,0,read,0,96);queue.submit([commands.finish()]);
      await read.mapAsync(GPUMapMode.READ);
      const v=Array.from(new Float32Array(read.getMappedRange()));
      read.unmap();
      return Array.from({length:6},(_,i)=>v.slice(i*4,i*4+3));
    }
    const calm=await sample(sent(0,7.8,8));
    const before=sent(1,2.8,3),after=sent(1,3.2);
    const first=await sample(before),next=await sample(after),last=await sample(sent(1,7.8,8));
    for(const b of [uniform,out,read])b.destroy();
    return {calm,first,next,last,shown:[...before.slice(28,30)],
      previous:[...after.slice(245,247)],current:[...after.slice(28,30)]};
  });
  assert(wind.calm.flat().every(x=>x===0),'Residual wind at zero');
  // Float32 paths differ by a few ulps across GPUs. Compare to one micron.
  const distance=(a,b)=>Math.hypot(...a.map((x,i)=>x-b[i]));
  for(const pose of [wind.first,wind.last]){
    assert(distance(pose[0],pose[1])<1e-6,'Fir and decorations separated');
  }
  // As a gust falls away, the flutter and the wind can briefly cancel.
  // Check the excursion between samples, with grass near ground level.
  for(const tip of [0,3,5]){
    const motion=distance(wind.first[tip],wind.last[tip]);
    console.log(name,'gust displacement (mm)',tip,+(motion*1000).toFixed(3));
    assert(motion>.001&&motion<.20,'Check the wind excursion at tip '+tip);
  }
  assert.equal(Math.hypot(...wind.last[2]),0,'Vegetation anchor drift');
  assert.deepEqual(wind.previous,wind.shown,'The player sends another previous wind than it showed');
  assert(distance(wind.current,wind.shown)>1e-3,'The wind stands still between two frames');
  const error=distance(wind.next[4],wind.first[3]);
  assert(error<1e-6,'Incorrect previous wind for motion, error in metres '+error);
  console.log(name,'fir, decoration, grass, free tips, anchored roots and previous wind passed');
  assert.deepEqual(errors,[]);
  // Inject slow and fast readings without depending on the host GPU speed.
  // Exercise the real resize path, including the on-screen output size.
  const tiers=await page.evaluate(()=>{
    recording=false;quality.value='auto';scale=1;resetMeter();resize();
    const trace=[];
    let clock=performance.now();
    const tickMeter=(n,speed,ms)=>{
      for(let i=0;i<n;i++){fps=speed;smoothGPU=ms;adapt(clock+=1000)}
      trace.push(renderer.internal[1]);
    };
    tickMeter(1,12,55);tickMeter(1,12,55);tickMeter(2,12,55);status();
    const label=byId('stats').textContent;
    tickMeter(2,12,55);
    // A tier that was too slow stays closed for 30 seconds.
    clock+=30000;
    tickMeter(3,60,6);tickMeter(1,60,6);
    tickMeter(4,60,6);tickMeter(4,60,6);
    const output=[canvas.width,canvas.height];redraw();
    return {trace,output,label,issues:renderer.errors};
  });
  assert.deepEqual(tiers.trace,[720,600,540,480,480,540,600,720]);
  assert.deepEqual(tiers.output,[1280,720]);
  assert.match(tiers.label,/1280 × 720 from 960 × 540/);
  assert.deepEqual(tiers.issues,[]);
  console.log(name,'all automatic resolution tiers and recovery passed');
  // One made-up reading per second. Leave out the real targets, so that a
  // 4K output costs nothing here.
  const meter=()=>{
    window.sizes=[];
    renderer.resize=(...size)=>{sizes.push(size)};
    window.run=(seconds,density,ms,speed)=>{
      Object.defineProperty(window,'devicePixelRatio',{value:density,configurable:true});
      calibration=true;resetMeter();resize();
      const steps=[];
      for(let i=0;i<seconds;i++){
        const before=scale;
        fps=speed(scale);smoothGPU=ms;adapt(i*1000);
        if(scale!==before)steps.push([i,Math.round(scale*2160)]);
      }
      return steps;
    };
  };
  await page.evaluate(meter);
  const paced=await page.evaluate(()=>{
    // Without a GPU clock first, then with one whose reading is still due.
    const {timings}=renderer;
    renderer.timings=undefined;
    const heavy=run(1500,1,0,size=>size===1?45:60),capped=run(120,1,0,()=>30),large=run(120,3,20,()=>30);
    renderer.timings={samples:0};
    const due=run(120,1,0,()=>10);
    renderer.timings=timings;
    return {heavy,capped,large,due};
  });
  // Each failure at native size doubles the wait, from 30 seconds to 8 minutes.
  assert.deepEqual(paced.heavy.filter(([,lines])=>lines===2160).map(([at])=>at),[31,93,215,457,939,1421]);
  assert.equal(paced.heavy.at(-1)[1],1800);
  assert.deepEqual(paced.capped,[[1,1800],[2,2160]],'A frame cap must not lower the resolution');
  assert.deepEqual(paced.large,[],'30 fps is the target at 2160 lines');
  assert.deepEqual(paced.due,[[1,1800],[3,1620],[5,1440]],'A late GPU reading must not keep the resolution up');
  // WebGL 2 has no GPU clock and scales its canvas, which must not change the
  // target. Large outputs start one step down.
  const simple=await browser.newPage({viewport:{width:1280,height:720},reducedMotion:'reduce'});
  simple.on('pageerror',e=>errors.push(String(e)));
  await simple.goto(pathToFileURL(resolve('dist/index.html')).href+'?renderer=gl');
  await simple.waitForFunction(()=>document.body.dataset.ready);
  await simple.evaluate(meter);
  const plain=await simple.evaluate(()=>{
    const result={};
    for(const [label,...options] of [
      ['heavy',60,1,0,size=>size===1?45:60],['capped',120,1,0,()=>30],
      ['large',60,3,0,()=>30],['slow',60,3,0,size=>size>.8?20:26]
    ])result[label]={steps:run(...options),size:sizes.at(-1)};
    return result;
  });
  assert.deepEqual(plain,{
    heavy:{steps:[[1,1800],[31,2160],[33,1800]],size:[1067,600]},
    capped:{steps:[[1,1800],[2,2160]],size:[1280,720]},
    large:{steps:[[3,2160]],size:[3840,2160]},
    slow:{steps:[[1,1620]],size:[2880,1620]}
  },'Automatic resolution in WebGL 2');
  assert.deepEqual(errors,[]);
  console.log(name,'automatic resolution settles under load and frame caps');
  console.log(name+' reduced-resolution animated temporal pass passed');
}finally{await browser.close()}
