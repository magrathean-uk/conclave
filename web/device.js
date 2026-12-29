// Reuse layouts across stages. The surface pass fits within the standard
// WebGPU limits, including the 16 sampled textures per shader stage.
async function openGPU(){
  if(!navigator.gpu)throw Error('No WebGPU adapter');
  const adapter=await navigator.gpu.requestAdapter({powerPreference:'high-performance'});
  if(!adapter||adapter.info?.isFallbackAdapter)throw Error('Hardware WebGPU unavailable');
  const features=['texture-compression-bc','timestamp-query'].filter(feature=>adapter.features.has(feature));
  const device=await adapter.requestDevice({requiredFeatures:features});
  return {device,adapter,format:navigator.gpu.getPreferredCanvasFormat()};
}

// rgba8unorm costs eight attachment bytes, rgba8uint costs four.
const surfaceFormats=['rgba8unorm','rgba8unorm','rgba8uint','rgba8uint','rgba16float'];
function gpuTools(device) {
  const {VERTEX,FRAGMENT,COMPUTE}=GPUShaderStage;
  const {TEXTURE_BINDING,RENDER_ATTACHMENT,COPY_DST,STORAGE_BINDING}=GPUTextureUsage;
  function buffer(label,usage,init){
    const bytes=typeof init==='number'?init:init.byteLength;
    const b=device.createBuffer({label,size:Math.max(4,Math.ceil(bytes/4)*4),usage:usage|GPUBufferUsage.COPY_DST});
    if(typeof init!=='number')device.queue.writeBuffer(b,0,init);
    return b;
  }
  function texture(label,format,w,h,layers=1,mode='target',mips=1){
    const volume=mode==='volume'||mode==='field';
    const usage=TEXTURE_BINDING|(mode==='field'?STORAGE_BINDING:volume||mode==='compressed'?COPY_DST:RENDER_ATTACHMENT|COPY_DST|GPUTextureUsage.COPY_SRC);
    const tex=device.createTexture({label,format,size:[w,h,layers],dimension:volume?'3d':'2d',usage,mipLevelCount:mips});
    return {tex,view:tex.createView(),layer:i=>tex.createView({dimension:'2d',baseArrayLayer:i,arrayLayerCount:1}),free(){tex.destroy()}};
  }
  function group(layout,resources){
    const entries=resources.map((item,binding)=>{
      const resource=item?.view??(item instanceof GPUBuffer?{buffer:item}:item);
      return {binding,resource};
    });
    return device.createBindGroup({layout,entries});
  }
  function layout(label,types,visibility=FRAGMENT){
    const entries=types.map((type,binding)=>{
      let entry={binding,visibility};
      if(['uniform','storage','read-only-storage'].includes(type))entry.buffer={type};
      else if(type==='sampler'||type==='comparison')entry.sampler={type:type==='comparison'?'comparison':'filtering'};
      else if(type==='field')entry.storageTexture={viewDimension:'3d',access:'write-only',format:'rgba8unorm'};
      else entry.texture={viewDimension:type==='arrayDepth'?'2d-array':type==='volume'?'3d':'2d',sampleType:type==='uint'?'uint':['depth','arrayDepth'].includes(type)?'depth':'float'};
      return entry;
    });
    return device.createBindGroupLayout({label,entries});
  }
  const base=layout('Common uniforms and noise',['uniform','sampler','sampler','volume','uniform'],VERTEX|FRAGMENT|COMPUTE);
  const headers={
    surface:['model','spells'],ground:['model'],lighting:['light'],aerial:['light']
  };
  async function compile(data,format){
    const src=name=>data.shaders[name+'.wgsl'];
    const modules={};
    const shader=name=>{
      if(!modules[name]){
        const code=['common',...(headers[name]||[]),name].map(src).join('\n');
        modules[name]=device.createShaderModule({label:name,code});
      }
      return modules[name];
    };
    const place=shaderLocation=>({arrayStride:12,attributes:[{shaderLocation,offset:0,format:'float32x3'}]});
    const vertexLayout=[place(0),{arrayStride:16,attributes:[{shaderLocation:2,offset:0,format:'float32x3'},{shaderLocation:3,offset:12,format:'float32'}]}];
    // The normals, the previous positions and the positions at rest.
    const modelLayout=[...vertexLayout,{arrayStride:8,attributes:[{shaderLocation:1,offset:0,format:'snorm16x4'}]},place(4),place(5)];
    const skinLayout=[{arrayStride:32,attributes:[
      {shaderLocation:0,format:'snorm16x4',offset:0},{shaderLocation:1,format:'snorm8x4',offset:8},
      {shaderLocation:2,format:'unorm16x2',offset:12},{shaderLocation:3,format:'uint8x4',offset:16},
      {shaderLocation:4,format:'unorm8x4',offset:20},{shaderLocation:5,format:'snorm16x4',offset:24}
    ]}];
    const plantLayout=[
      {arrayStride:16,attributes:[{shaderLocation:0,format:'snorm16x4',offset:0},{shaderLocation:1,format:'snorm8x4',offset:8},{shaderLocation:2,format:'snorm16x2',offset:12}]},
      {arrayStride:32,stepMode:'instance',attributes:[{shaderLocation:3,format:'float32x4',offset:0},{shaderLocation:4,format:'float32x4',offset:16}]}
    ];
    const rgba='rgba8unorm';
    async function stage(name,types,options={}){
      const {vertex='plane',frag=name,compute=false,depth=false,mesh=false,targets=[rgba],additive=false,shaderName=name}=options;
      const extra=types.length?layout(name,types,compute?COMPUTE:mesh==='skin'?VERTEX|FRAGMENT:FRAGMENT):null;
      const pipeLayout=device.createPipelineLayout({label:name,bindGroupLayouts:extra?[base,extra]:[base]});
      const module=shader(shaderName);
      let pipe;
      if(compute)pipe=await device.createComputePipelineAsync({label:name,layout:pipeLayout,compute:{module,entryPoint:name}});
      else{
        const desc={label:name,layout:pipeLayout,vertex:{module,entryPoint:vertex,buffers:mesh==='skin'?skinLayout:mesh==='plant'?plantLayout:mesh==='model'?modelLayout:mesh?vertexLayout:[]},primitive:{topology:'triangle-list'}};
        if(depth)desc.depthStencil={format:'depth24plus',depthCompare:'less',depthWriteEnabled:!additive};
        if(targets.length||frag==='alphaDepth')desc.fragment={module,entryPoint:frag,targets:targets.map(format=>({
          format,...(additive?{blend:{color:{srcFactor:'one',dstFactor:'one',operation:'add'},alpha:{srcFactor:'zero',dstFactor:'one-minus-src-alpha',operation:'add'}}}:{})
        }))};
        pipe=await device.createRenderPipelineAsync(desc).catch(e=>{throw Error(name+' '+e.message.split('from vertex MSL')[0].slice(0,900))});
      }
      return [name,{pipe,bind:(...resources)=>group(extra,resources)}];
    }
    const jobs=[
      stage('cull',['read-only-storage','storage'],{compute:true}),
      stage('combustion',['volume','volume','field','field','uniform'],{compute:true}),
      stage('shadows',[],{vertex:'shadow',depth:true,mesh:true,targets:[]}),
      stage('people',['uniform','map','map','map','map','map','uniform'],{vertex:'person',frag:'dress',depth:true,mesh:'skin',targets:surfaceFormats}),
      stage('peopleShadows',['uniform'],{shaderName:'people',vertex:'silhouette',depth:true,mesh:'skin',targets:[]}),
      stage('botany',['map'],{vertex:'foliage',frag:'leaf',depth:true,mesh:'plant',targets:surfaceFormats}),
      stage('plantShadows',['map'],{shaderName:'botany',vertex:'sprigShadow',frag:'alphaDepth',depth:true,mesh:'plant',targets:[]}),
      stage('ground',Array(11).fill('map'),{vertex:'scene',frag:'shade',depth:true,mesh:'model',targets:surfaceFormats}),
      stage('surface',Array(11).fill('map'),{vertex:'scene',frag:'shade',depth:true,mesh:'model',targets:surfaceFormats}),
      stage('lighting',['depth','comparison','arrayDepth','volume','map','map','uint','uint','depth']),
      stage('aerial',['depth','comparison','depth','map','volume'],{targets:[rgba,rgba,'r8unorm']}),
      stage('puddles',['map','depth','map','map','map','map'],{shaderName:'atmosphere'}),
      stage('atmosphere',['map','depth','map','map','map','map','map','map']),
      stage('particles',[],{vertex:'particle',frag:'dust',depth:true,additive:true}),
      stage('temporal',['map','map','depth','map'],{frag:'resolve'}),
      stage('horizontal',['map'],{shaderName:'bloom'}),
      stage('vertical',['map'],{shaderName:'bloom'}),
      stage('finish',['map','map','depth','map','uint','map','map'],{frag:'grade',targets:[format]})
    ];
    const results=await Promise.allSettled(jobs);
    const failed=results.filter(r=>r.status==='rejected');
    if(failed.length){
      const errors=[];
      for(const [key,module] of Object.entries(modules)){
        const info=await module.getCompilationInfo();
        for(const m of info.messages)if(m.type==='error')errors.push(key+' '+m.lineNum+' '+m.message);
      }
      throw Error(errors.join('\n')||failed.map(r=>r.reason.message).join('\n'));
    }
    return Object.fromEntries(results.map(r=>r.value));
  }
  return {buffer,texture,group,base,compile};
}

// Report every loaded file, so that the percentage covers the whole download.
function countLoads(total,progress){
  let done=0;
  return promise=>{
    promise.then(()=>progress(++done,total),()=>{});
    return promise;
  };
}
async function materials(device,engine,tools,data,track,check){
  const {texture}=tools;
  const colourKeys=new Set(['earth','stone','bark','ash']);
  const bc=device.features.has('texture-compression-bc');
  const maps={};
  const keys=Object.keys(data.images);
  const mem=engine.memory.buffer;
  const module=device.createShaderModule({label:'Mip filter',code:`
    @group(0) @binding(0) var src:texture_2d<f32>;
    @group(0) @binding(1) var bilinear:sampler;
    struct V{@builtin(position) pos:vec4f,@location(0) uv:vec2f}
    @vertex fn vertex(@builtin(vertex_index) i:u32)->V{
      let p=vec2f(f32((i<<1u)&2u),f32(i&2u));
      return V(vec4f(p*vec2f(2,-2)+vec2f(-1,1),0,1),p);
    }
    @fragment fn pixel(v:V)->@location(0) vec4f{return textureSample(src,bilinear,v.uv);}`});
  const pipe=await device.createRenderPipelineAsync({label:'Mipmaps',layout:'auto',vertex:{module,entryPoint:'vertex'},fragment:{module,entryPoint:'pixel',targets:[{format:'rgba8unorm'}]}});
  const sampler=device.createSampler({minFilter:'linear',magFilter:'linear'});
  const scratch=document.createElement('canvas');
  const pixels=scratch.getContext('2d',{willReadFrequently:true});
  // Half the width and height take a quarter of the memory, and a phone has
  // too few pixels to show the difference.
  const phone=matchMedia('(pointer: coarse)').matches;
  const fit=image=>!phone||Math.max(image.width,image.height)<1024?image:
    createImageBitmap(image,{resizeWidth:image.width>>1,resizeHeight:image.height>>1,resizeQuality:'high',premultiplyAlpha:'none'});
  function upload(key,image){
    const w=image.width,h=image.height;
    const levels=1+Math.floor(Math.log2(Math.min(w,h)));
    if(bc&&colourKeys.has(key)&&w===h&&w<=2048&&(w&(w-1))===0){
      scratch.width=w;scratch.height=h;
      pixels.drawImage(image,0,0);
      // These pixels overwrite the forest, which is on the GPU by now.
      new Uint8Array(mem,engine.texels(),w*h*4).set(pixels.getImageData(0,0,w,h).data);
      const bytes=engine.compress(w);
      const stream=new Uint8Array(mem,engine.blocks(),bytes);
      const target=texture(key,'bc1-rgba-unorm',w,h,1,'compressed',levels-2);
      let offset=0;
      for(let level=0,width=w;width>=4;level++,width>>=1){
        device.queue.writeTexture({texture:target.tex,mipLevel:level},stream,{offset,bytesPerRow:width*2},[width,width]);
        offset+=width*width/2;
      }
      if(offset!==bytes)throw Error('Texture block count for '+key);
      return target;
    }
    const target=texture(key,'rgba8unorm',w,h,1,'material',levels);
    device.queue.copyExternalImageToTexture({source:image},{texture:target.tex},[w,h]);
    const encoder=device.createCommandEncoder({label:key+' mipmaps'});
    const view=i=>target.tex.createView({baseMipLevel:i,mipLevelCount:1});
    let previous=view(0);
    for(let i=1;i<levels;i++){
      const next=view(i);
      const pass=encoder.beginRenderPass({colorAttachments:[{view:next,loadOp:'clear',storeOp:'store'}]});
      pass.setPipeline(pipe);
      pass.setBindGroup(0,tools.group(pipe.getBindGroupLayout(0),[previous,sampler]));
      pass.draw(3);pass.end();
      previous=next;
    }
    device.queue.submit([encoder.finish()]);
    return target;
  }
  // Limit decode concurrency to bound transient memory on phones.
  let pointer=0,stopped=false;
  async function next(){
    try{
      while(!stopped&&pointer<keys.length){
        check();
        const key=keys[pointer++];
        const source=await track(loadImage(data,key));
        if(stopped)return;
        check();
        const image=await fit(source);
        try{
          if(stopped)return;
          check();
          maps[key]=upload(key,image);
        }finally{
          if(image!==source)image.close();
        }
      }
    }catch(problem){
      if(stopped)return;
      stopped=true;
      throw problem;
    }
  }
  try{await Promise.all([next(),next(),next()])}
  finally{scratch.width=scratch.height=1}
  return maps;
}

// Non-blocking snapshots. Skip the next sample whenever the previous query is
// still mapped. No stalls on adapters that do not expose timestamp queries.
function gpuClock(device){
  if(!device.features.has('timestamp-query'))return null;
  const capacity=80;
  const queries=device.createQuerySet({type:'timestamp',count:capacity});
  const resolve=device.createBuffer({size:capacity*8,usage:GPUBufferUsage.QUERY_RESOLVE|GPUBufferUsage.COPY_SRC});
  const readback=device.createBuffer({size:capacity*8,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ});
  let names=null,busy=false;
  const metrics={total:0,stages:{},samples:0};
  return {
    metrics,
    begin(wanted){if(wanted&&!busy)names=[]},
    mark(name){
      if(!names||names.length*2>=capacity)return undefined;
      const i=names.length*2;
      names.push(name);
      return {querySet:queries,beginningOfPassWriteIndex:i,endOfPassWriteIndex:i+1};
    },
    resolve(encoder){
      if(!names)return;
      encoder.resolveQuerySet(queries,0,names.length*2,resolve,0);
      encoder.copyBufferToBuffer(resolve,0,readback,0,names.length*16);
    },
    submit(){
      if(!names)return;
      busy=true;
      const stages=names;names=null;
      readback.mapAsync(GPUMapMode.READ).then(()=>{
        const ticks=new BigUint64Array(readback.getMappedRange());
        const durations={};
        let total=0;
        // On tile GPUs pass timings can overlap. Count only the extra span.
        let edge=ticks[0];
        for(let i=0;i<stages.length;i++){
          const finish=ticks[i*2+1];
          const ms=Math.max(0,Number(finish-edge)/1e6);
          if(finish>edge)edge=finish;
          durations[stages[i]]=(durations[stages[i]]||0)+ms;
          total+=ms;
        }
        readback.unmap();
        if(total>0&&total<250){
          metrics.total=total;metrics.stages=durations;metrics.samples++;
        }
      }).catch(()=>{}).finally(()=>busy=false);
    }
  };
}
