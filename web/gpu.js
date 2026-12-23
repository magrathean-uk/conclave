async function makeWebGPU(canvas,data,platform,settings,onLoss,progress){
  const {device,adapter,format}=platform;
  const {queue}=device;
  const errors=[];
  let released=false,ready=false,early;
  const lose=(reason,memory=false)=>{
    // The caller handles a failed start itself. Keep the first reason for it.
    if(!ready){early??=reason||'WebGPU error';return}
    if(released)return;
    released=true;
    onLoss(reason,memory);
  };
  device.lost.then(info=>lose(info.message||'WebGPU device lost'));
  device.addEventListener('uncapturederror',event=>{
    errors.push(event.error.message);
    console.error(event.error.message);
    lose(event.error.message,event.error instanceof GPUOutOfMemoryError);
  });
  const check=()=>{if(early)throw Error(early)};
  const watch=()=>{device.pushErrorScope('validation');device.pushErrorScope('out-of-memory')};
  const verify=async()=>{
    // Scopes form a stack, so memory comes off first.
    const [memory,invalid]=await Promise.all([device.popErrorScope(),device.popErrorScope()]);
    check();
    if(memory)throw Error(memory.message||'WebGPU out of memory');
    if(invalid)throw Error(invalid.message);
  };
  watch();
  const tools=gpuTools(device);
  const {buffer,texture,group,base}=tools;
  const shaders=tools.compile(data,format);
  // A throw before the shared wait below must not leave this rejection unhandled.
  shaders.catch(()=>{});
  const track=countLoads(Object.keys(data.images).length+data.cast.length+3,(done,total)=>{if(!early)progress(done,total)});
  // This opens two files, the engine and its motion.
  const opening=openEngine(data);
  track(opening);
  const engine=await track(opening);
  check();
  const groups=engine.prepare();
  const memory=engine.memory.buffer;
  const {STORAGE,INDIRECT,UNIFORM,VERTEX,INDEX}=GPUBufferUsage;
  // Keep the strike points fixed. Only the local clock reveals the trail.
  const g=new Float32Array(100+26*4+10*4+4);
  const fingerTips=new Float32Array(memory,engine.spellFingers(),40);
  g.set(new Float32Array(memory,engine.guestPrints(),26*4),100);
  const uniforms=buffer('Camera, weather, spells and snow tracks',UNIFORM,g.byteLength);
  const noise=texture('Turbulence','r8unorm',48,48,48,'volume');
  queue.writeTexture({texture:noise.tex},volumeNoise(),{bytesPerRow:48,rowsPerImage:48},[48,48,48]);
  const probe=texture('Sky and fire transfer','rgba8unorm',48,24,48,'volume');
  queue.writeTexture({texture:probe.tex},new Uint8Array(memory,engine.probes(),48*24*48*4),{bytesPerRow:192,rowsPerImage:24},[48,24,48]);
  const tiles=device.createSampler({addressModeU:'repeat',addressModeV:'repeat',addressModeW:'repeat',minFilter:'linear',magFilter:'linear',mipmapFilter:'linear'});
  const clampLinear=device.createSampler({minFilter:'linear',magFilter:'linear'});
  const compare=device.createSampler({compare:'less-equal',minFilter:'linear',magFilter:'linear'});
  const spectrum=Object.values(data.spells);
  const colours=spectrum.flatMap(s=>['dark','core','primary','secondary','filamentPrimary','filamentSecondary','filamentTertiary','sparkPrimary','sparkSecondary','bridge'].flatMap(part=>[...s[part],0]));
  const common=group(base,[uniforms,tiles,clampLinear,noise,buffer('Five original spell palettes',UNIFORM,new Float32Array(colours))]);
  let state=new Float32Array(memory,engine.frame(0),40);
  const spans=new Uint32Array(memory,engine.spans(),7);
  function mesh(dynamic){
    const info=new Uint32Array(memory,engine.buffers(dynamic),6);
    const name=dynamic?'Ensemble':'Forest';
    const places=buffer(name+' positions',VERTEX|GPUBufferUsage.COPY_SRC,info[4]*12);
    const normals=buffer(name+' normals',VERTEX,info[4]*8);
    const dyes=buffer(name+' colours and materials',VERTEX,info[4]*16);
    const prev=dynamic?buffer(name+' previous positions',VERTEX,info[4]*12):places;
    // Where every point stands at the start of the clock. The grain of a surface
    // sticks to that place while the surface moves.
    const rest=dynamic?buffer(name+' positions at rest',VERTEX,info[4]*12):places;
    const send=(last,all)=>meshStreams(engine,dynamic,last,all,(first,place,normal,dye)=>{
      queue.writeBuffer(places,first*12,place);
      queue.writeBuffer(normals,first*8,normal);
      if(!all)return;
      queue.writeBuffer(dyes,first*16,dye);
      if(dynamic)for(const copy of [prev,rest])queue.writeBuffer(copy,first*12,place);
    });
    send(info[4],true);
    const visible=()=>guest>=0?info[4]:engine.baseVertices();
    const ibo=buffer(name+' topology',INDEX,new Uint32Array(memory,info[1],info[5]));
    return {
      vertices:info[4],count:info[5],
      bind(pass){[places,dyes].forEach((b,i)=>pass.setVertexBuffer(i,b));pass.setIndexBuffer(ibo,'uint32')},
      bindMotion(pass){this.bind(pass);[normals,prev,rest].forEach((b,i)=>pass.setVertexBuffer(2+i,b))},
      upload(){send(visible(),false)},
      remember(encoder){encoder.copyBufferToBuffer(places,0,prev,0,visible()*12)}
    };
  }
  const forest=mesh(0),cast=mesh(1);
  // The texture compression takes the memory of the forest, so it may only start here.
  const mapsPromise=materials(device,engine,tools,data,track,check);
  mapsPromise.catch(()=>{});
  const hearth=engine.hearthStart();
  const coarse=matchMedia('(pointer: coarse)').matches;
  const moonSize=coarse?1536:2048;
  const lightSize=coarse?256:384;
  // One map is in use while the next one fills.
  const sun=[0,1].map(i=>texture('Moon visibility '+i,'depth24plus',moonSize,moonSize));
  const near=texture('Six hearth faces and five spell projections','depth24plus',lightSize,lightSize,11);
  const faces=Array.from({length:11},(_,i)=>near.layer(i));
  const grid=coarse?[32,48,32]:[48,72,48];
  const field=label=>[0,1].map(i=>texture(label+' '+i,'rgba8unorm',...grid,'field'));
  const gas=field('Fuel, heat, smoke and emission'),flow=field('Velocity and pressure');
  const bricks=texture('Bricks with heat or smoke','rgba8unorm',...grid.map(n=>n/4),'field');
  const [pipelines,maps,plants,people]=await Promise.all([
    shaders,mapsPromise,plantMeshes(data,engine,tools,track),gpuActors(data,device,tools,engine,track)
  ]);
  check();
  await verify();
  watch();
  const actors=people.bind(pipelines,maps);
  const sections=groups+plants.sections;
  const boxes=buffer('Forest and plant bounds',STORAGE,sections*48);
  queue.writeBuffer(boxes,0,new Uint8Array(memory,engine.groups(),groups*48));
  queue.writeBuffer(boxes,groups*48,plants.bounds);
  const draws=buffer('Visible section commands',INDIRECT|STORAGE,sections*20);
  const cull=pipelines.cull.bind(boxes,draws);
  const surfaces=['earth','soil','stone','rock','bark','fibre','ash','slag','terrain','coals','crag'].map(k=>maps[k]);
  const terrain=pipelines.surface.bind(...surfaces);
  const soil=pipelines.ground.bind(...surfaces);
  const steps=Array.from({length:5},(_,j)=>{
    const tick=buffer('Substep '+j,UNIFORM,16);
    return {tick,bind:[0,1].map(i=>pipelines.combustion.bind(gas[i],flow[i],gas[1-i],flow[1-i],tick))};
  });
  const search=gas.map(field=>pipelines.bricks.bind(field,bricks));
  const rw='rgba8unorm';
  const bundle=device.createRenderBundleEncoder({colorFormats:surfaceFormats,depthStencilFormat:'depth24plus'});
  // The ground costs the most per pixel, so what stands on it comes first.
  // The plants find their outline in the fragment stage and come last.
  bundle.setPipeline(pipelines.surface.pipe);
  bundle.setBindGroup(0,common);bundle.setBindGroup(1,terrain);
  cast.bindMotion(bundle);
  bundle.drawIndexed(spans[5]);
  forest.bindMotion(bundle);
  for(let i=1;i<groups;i++)bundle.drawIndexedIndirect(draws,i*20);
  bundle.setPipeline(pipelines.ground.pipe);bundle.setBindGroup(1,soil);
  bundle.drawIndexedIndirect(draws,0);
  plants.draw(bundle,pipelines.botany,common,maps,draws,groups*20);
  const surface=bundle.finish({label:'Culled clearing and ensemble'});
  const cameo=device.createRenderBundleEncoder({colorFormats:surfaceFormats,depthStencilFormat:'depth24plus'});
  cameo.setPipeline(pipelines.surface.pipe);
  cameo.setBindGroup(0,common);cameo.setBindGroup(1,terrain);
  cast.bindMotion(cameo);
  cameo.drawIndexed(spans[6]-spans[5],1,spans[5]);
  const penguin=cameo.finish({label:'Penguin'});
  const plantShadows=[0,1,2].map(part=>{
    const encoder=device.createRenderBundleEncoder({colorFormats:[],depthStencilFormat:'depth24plus'});
    plants.shadow(encoder,pipelines.plantShadows,common,maps,part);
    return encoder.finish();
  });
  await verify();
  // Claim the visible canvas only after every module and texture is ready.
  check();
  const context=canvas.getContext('webgpu');
  if(!context)throw Error('Cannot create a WebGPU canvas');
  context.configure({device,format,alphaMode:'opaque',colorSpace:'srgb'});
  let guest=-1;
  let internalWidth=0,internalHeight=0;
  let waiting,wanted,box;
  let buffers,bindings,previous,oldTime,oldWeather,oldBreeze,lastShot,lastEdit,moonTime,moonMap=0,moonPart=0,frame=0,index=0,simFrame=-1,fieldIndex=0;
  const timer=gpuClock(device);
  const result={timings:timer?.metrics,kind:'WebGPU',adapter:adapter.info?.architecture||'hardware',compression:device.features.has('texture-compression-bc')?'BC1':'RGBA',groups,engine,
    errors,draw,resize,device,clearShutter,get internal(){return [internalWidth,internalHeight]},settle:()=>queue.onSubmittedWorkDone(),state:()=>state,
    reset(){previous=null;oldTime=moonTime=undefined;simFrame=-1;frame=0;index=0;fieldIndex=0},
    dispose(){released=true;clearTimeout(waiting);context.unconfigure();device.destroy()}
  };
  const boxSize=()=>canvas.clientWidth+' '+canvas.clientHeight;
  function resize(w,h,scale=1){
    // While the window changes, CSS stretches the picture. Make new targets once
    // its size has been stable for 100 ms. Films and the first frame cannot wait.
    if(!recording&&box&&box!==boxSize()&&(canvas.width!==w||canvas.height!==h)){
      clearTimeout(waiting);
      wanted=[w,h,scale];
      waiting=setTimeout(()=>{if(!released){allocate(...wanted);redraw()}},100);
      return;
    }
    allocate(w,h,scale);
  }
  function allocate(w,h,scale){
    clearTimeout(waiting);wanted=null;
    // A film has its own size. After it the window gets its targets back at once.
    box=recording?null:boxSize();
    const iw=Math.max(1,Math.round(w*scale)),ih=Math.max(1,Math.round(h*scale));
    const same=buffers&&canvas.width===w&&canvas.height===h;
    if(same&&internalWidth===iw&&internalHeight===ih)return;
    // The history has the output size. It survives a change of the internal size,
    // once the last jitter is in the new pixels.
    if(same&&previous){previous[18]*=iw/internalWidth;previous[19]*=ih/internalHeight}
    else previous=null;
    internalWidth=iw;internalHeight=ih;
    clearShutter();
    const kept=same?{ping:buffers.ping,pong:buffers.pong}:{};
    if(buffers)for(const [name,b] of Object.entries(buffers))if(!kept[name])b.free();
    // An internal tier change must leave the presented surface intact.
    if(canvas.width!==w)canvas.width=w;
    if(canvas.height!==h)canvas.height=h;
    const target=(label,div=1,fmt=rw)=>texture(label,fmt,Math.ceil(iw/div),Math.ceil(ih/div));
    const display=label=>texture(label,rw,w,h);
    buffers={
      albedo:target('Albedo'),emit:target('Emissive',1,'rgba8uint'),params:target('Material',1,'rgba8uint'),shade:target('Opaque light'),shape:target('Normals and reflection'),
      z:target('View depth',1,'depth24plus'),air:target('Integrated fog',2),flame:target('Fire volume',2),contact:target('Horizon occlusion',2,'r8unorm'),
      gloss:target('Wet reflections',2),lit:target('Volume and sparks'),velocity:target('Motion',1,'rgba16float'),ping:kept.ping??display('Temporal A'),pong:kept.pong??display('Temporal B'),
      small:target('Bloom X',4),soft:target('Bloom Y',4)
    };
    const {shade,shape,albedo,params,emit,z,air,flame,contact,lit,velocity,ping,pong,small,soft}=buffers;
    const history=[ping,pong];
    bindings={
      lighting:sun.map(map=>pipelines.lighting.bind(map,compare,near,probe,albedo,shape,emit,params,z)),
      aerial:sun.map(map=>gas.map(field=>pipelines.aerial.bind(map,compare,z,shape,field,bricks))),
      puddles:pipelines.puddles.bind(shade,z,shape,air,flame,maps.sky),
      atmosphere:pipelines.atmosphere.bind(shade,z,shape,air,flame,maps.sky,contact,buffers.gloss),
      history,temporal:history.map((_,i)=>pipelines.temporal.bind(lit,history[1-i],z,velocity)),
      horizontal:history.map(tex=>pipelines.horizontal.bind(tex)),
      vertical:pipelines.vertical.bind(small),
      finish:history.map(tex=>pipelines.finish.bind(tex,soft,z,velocity,params,lit,lit))
    };
  }
  const jitter=[[0,-.1667],[-.25,.1667],[.25,-.3889],[-.375,-.0556],[.125,.2778],[-.125,-.2778],[.375,.0556],[-.4375,.3889]];
  // Shaders count time in 32 bits, which move on in steps of 4 ms after nine
  // hours and make slow motion stutter. Start again before that, at a moment when
  // the logs and the wind stand almost as they do at the start.
  const cycle=28186.97;
  function clearShutter(){
    if(!buffers?.shutter)return;
    buffers.shutter.free();
    delete buffers.shutter;
    delete bindings.expose;
  }
  function writeFrame(t,shot,blend,quality,sample){
    const visit=(shot.guest??-1);
    const guestChanged=visit!==guest;
    const newScene=(visit>=0)!==(guest>=0);
    const weather=climate(engine,settings,t);
    const posed=t!==oldTime||guestChanged||oldBreeze!==settings.breeze||oldWeather!==settings.weather;
    if(posed){
      guest=visit;
      engine.guestCue(guest,settings.breeze,engine.airDrive(),weather[3]);
      state=new Float32Array(memory,engine.frame(t),40);
      cast.upload();actors.upload();
    }
    updateCamera(engine,state,shot,canvas.width/canvas.height,blend);
    const changed=oldWeather!==settings.weather||oldBreeze!==settings.breeze;
    const cut=!previous||newScene||changed||t<oldTime||t-oldTime>.25||(lastShot!==shot.id&&blend===1)||lastEdit!==shot.edit;
    const jittering=!shot.still&&!settings.noTAA;
    if(cut)frame=0;
    // An opposed pair keeps the centre of every film frame stationary.
    const delta=!jittering?[0,0]:sample===1?[-.25,.25]:sample===2?[.25,-.25]:jitter[frame%8];
    const distance=Math.hypot(state[30]-state[33],state[31]-state[34],state[32]-state[35]);
    let focus=settings.focus||shot.pose?.focus||distance;
    let aperture=settings.aperture;
    // Focus on Ping's face where he is the subject of the shot.
    const take=shot.followGuest?engine.guestShot(guest):-1;
    if([0,1,2,5].includes(take)){
      const face=new Float32Array(memory,engine.guestPosition()+24,3);
      let z=0;
      for(let i=0;i<3;i++)z+=(face[i]-state[30+i])*(state[33+i]-state[30+i]);
      if(!settings.focus)focus=Math.max(.2,z/distance-.114);
      aperture=Math.min(1,(take===0?.38:take===5?.56:.86)*(settings.aperture/modes.aperture));
    }
    if(!shot.pose&&shot.id>=2&&shot.id<=6){
      // Automatic focus measures depth along the optical axis, not the
      // distance to the far side of the face or the nearer fingertips.
      if(!settings.focus){
        const eyes=new Float32Array(memory,engine.headCentres()+12*(shot.id-2),3);
        let z=0;
        for(let i=0;i<3;i++)z+=(eyes[i]-state[30+i])*(state[33+i]-state[30+i]);
        focus=Math.max(.1,z/Math.max(.01,distance));
      }
      aperture=Math.min(1,aperture*(1.83+1.27*(shot.portrait||0)));
    }
    shown.focus=focus;
    g.set(state.subarray(30,33));g[3]=state[36];
    g.set(state.subarray(33,36),4);g[7]=t%cycle;
    g.set(cut?g.subarray(0,8):previous.subarray(0,8),8);
    g.set([internalWidth,internalHeight,...delta],16);
    g.set([cut?0:previous[18],cut?0:previous[19],cut||!jittering ? 0 : sample ? .46 : .81,frame%8],20);
    g.set([state[37],state[38]*weather[8],focus,aperture],24);
    g.set(weather,28);
    g.set([Math.min(1,quality/48)*settings.detail,(sample||reduced.matches?0:settings.motion),settings.exposure,quality>48?1:0],40);
    if(guest>=0)g.set(new Float32Array(memory,engine.guestPosition(),3),45);
    else{g[45]=0;g[46]=-5;g[47]=0}
    g[44]=quality<=48&&weather[2]>.04&&canvas.width*canvas.height>=3200000?1:0;
    g[91]=guest;
    if(guest>=0){
      const pose=new Float32Array(memory,engine.guestPosition(),21);
      g.set(pose.subarray(9,12),88);
      g.set(pose.subarray(15,18),92);
      g.set(pose.subarray(18,21),96);
    }
    for(let j=0;j<5;j++){
      g.set(state.subarray(j*3,j*3+3),48+4*j);g[51+j*4]=spectrum[j].seed;
      g.set(state.subarray(15+j*3,18+j*3),68+4*j);
    }
    g.set(fingerTips,204);
    g.set([sample,cut?g[28]:previous[28],cut?g[29]:previous[29],settings.breeze],244);
    queue.writeBuffer(uniforms,0,g);
    if(!previous)previous=new Float32Array(30);
    previous.set(g.subarray(0,30));
    oldWeather=settings.weather;oldBreeze=settings.breeze;lastShot=shot.id;lastEdit=shot.edit;
    return {cut,changed,posed};
  }
  function dispatch(encoder,stage,bind,x,y=1,z=1){
    const pass=encoder.beginComputePass({label:stage,timestampWrites:timer?.mark(stage)});
    pass.setPipeline(pipelines[stage].pipe);pass.setBindGroup(0,common);pass.setBindGroup(1,bind);
    pass.dispatchWorkgroups(x,y,z);pass.end();
  }
  function simulate(encoder,t,changed){
    const target=Math.floor(t*30+0.00001);
    const reset=simFrame<0||simFrame>target||target-simFrame>steps.length;
    // Warm the gas on a seek. Keep simulation independent of camera cuts.
    if(reset)simFrame=target-steps.length;
    // While the clock stands, a new wind or weather still has to reach the smoke.
    else if(changed&&t===oldTime)simFrame=target-steps.length;
    if(simFrame===target)return;
    for(let j=0;simFrame<target;j++){
      const step=steps[j];
      simFrame++;
      queue.writeBuffer(step.tick,0,new Float32Array([(Math.max(0,simFrame)/30)%cycle,1/30,reset&&j===0?1:0,g[25]]));
      dispatch(encoder,'combustion',step.bind[fieldIndex],...grid.map(n=>n/4));
      fieldIndex=1-fieldIndex;
    }
    dispatch(encoder,'bricks',search[fieldIndex],...grid.map(n=>Math.ceil(n/16)));
  }
  const depth=(view,load='clear')=>({view,depthClearValue:1,depthLoadOp:load,depthStoreOp:'store'});
  const attachment=(target,load='clear')=>({view:target.view,loadOp:load,storeOp:'store',clearValue:[0,0,0,0]});
  // The moon map has five parts of about the same number of triangles. The order
  // cannot matter, because a depth map keeps the nearest surface.
  const middle=Math.floor(forest.count/6)*3;
  function moonShadow(encoder,map,first,last){
    const pass=encoder.beginRenderPass({label:'Moon shadow',timestampWrites:timer?.mark('moon'),colorAttachments:[],depthStencilAttachment:depth(sun[map].view,first?'load':'clear')});
    for(let part=first;part<=last;part++){
      if(part<2){pass.executeBundles([plantShadows[part]]);continue}
      pass.setPipeline(pipelines.shadows.pipe);pass.setBindGroup(0,common);
      if(part<4){
        const start=part===2?0:middle;
        forest.bind(pass);
        pass.drawIndexed((part===2?middle:forest.count)-start,1,start);
        continue;
      }
      // The cast moves the most, so it comes last and its shadows are the newest.
      cast.bind(pass);
      pass.drawIndexed(guest>=0?spans[6]:spans[5]);
      actors.shadow(pass,common,0);
      pass.executeBundles([plantShadows[2]]);
    }
    pass.end();
  }
  // Live playback fills the next map in five frames. The plants that come first are
  // then four frames older than the cast. At 60 fps they move by less than a texel in
  // that time, and by two in the strongest storm.
  // Films, cuts and a stopped clock need the exact time, all in one frame.
  function moonlight(encoder,t,cut,sample){
    if(cut||(t!==moonTime&&(sample>0||t===oldTime))){
      moonShadow(encoder,moonMap,0,4);
      moonTime=t;moonPart=0;
    }else if(t!==moonTime){
      moonShadow(encoder,1-moonMap,moonPart,moonPart);
      moonPart=(moonPart+1)%5;
      if(!moonPart){moonMap=1-moonMap;moonTime=undefined}
    }
  }
  function shadow(encoder,view,face){
    const pass=encoder.beginRenderPass({label:'Shadow '+face,timestampWrites:timer?.mark('shadow'),colorAttachments:[],depthStencilAttachment:depth(view)});
    pass.setPipeline(pipelines.shadows.pipe);pass.setBindGroup(0,common);
    if(face<=6){
      forest.bind(pass);
      pass.drawIndexed(forest.count-hearth,1,hearth,0,face);
    }
    cast.bind(pass);
    for(let i=0;i<5;i++){
      // Caster bounds are expanded to include all extremities throughout the cycle.
      if(!castsInto(face,i))continue;
      pass.drawIndexed(spans[i+1]-spans[i],1,spans[i],0,face);
    }
    // By 12.67 s he sits on Sam's shoulder, so only the faces Sam reaches can see him.
    // Single guard hairs are finer than a texel of these maps.
    if(guest>=0&&(guest<12.67||castsInto(face,3)))pass.drawIndexed(engine.guestHairStart()-spans[5],1,spans[5],0,face);
    actors.shadow(pass,common,face);
    pass.end();
  }
  function screen(encoder,stage,target,bind){
    const pass=encoder.beginRenderPass({label:stage,timestampWrites:timer?.mark(stage),colorAttachments:(Array.isArray(target)?target:[target]).map(t=>attachment(t))});
    pass.setPipeline(pipelines[stage].pipe);pass.setBindGroup(0,common);pass.setBindGroup(1,bind);
    pass.draw(3);pass.end();
  }
  function draw(t,shot,blend=1,quality=48,sample=0){
    if(released)return;
    // A still takes the new size of the window even while that is changing.
    if(wanted&&quality>48)allocate(...wanted);
    const {cut,changed,posed}=writeFrame(t,shot,blend,quality,sample);
    if(sample&&!buffers.shutter){
      const {soft,z,velocity,params,lit}=buffers;
      buffers.shutter=texture('First exposure',format,canvas.width,canvas.height);
      bindings.expose=bindings.history.map(tex=>pipelines.finish.bind(tex,soft,z,velocity,params,lit,buffers.shutter));
    }
    const encoder=device.createCommandEncoder({label:'Clearing '+frame});
    timer?.begin(frame%24===0||frame===8||settings.profile);
    dispatch(encoder,'cull',cull,Math.ceil(sections/64));
    simulate(encoder,t,changed);
    moonlight(encoder,t,cut,sample);
    if(t!==oldTime||changed||cut)for(let j=0;j<11;j++)shadow(encoder,faces[j],j+1);
    const {shade,shape,albedo,params,emit,z,air,flame,contact,lit,velocity,small,soft}=buffers;
    const pass=encoder.beginRenderPass({label:'PBR surfaces',timestampWrites:timer?.mark('materials'),colorAttachments:[attachment(albedo),attachment(shape),attachment(emit),attachment(params),attachment(velocity)],depthStencilAttachment:depth(z.view)});
    actors.draw(pass,common,state,canvas.width/canvas.height);pass.executeBundles(guest>=0?[penguin,surface]:[surface]);pass.end();
    screen(encoder,'lighting',shade,bindings.lighting[moonMap]);
    screen(encoder,'aerial',[air,flame,contact],bindings.aerial[moonMap][fieldIndex]);
    if(g[44])screen(encoder,'puddles',buffers.gloss,bindings.puddles);
    screen(encoder,'atmosphere',lit,bindings.atmosphere);
    const sparks=encoder.beginRenderPass({label:'Particles and spells',timestampWrites:timer?.mark('particles'),colorAttachments:[attachment(lit,'load')],depthStencilAttachment:depth(z.view,'load')});
    sparks.setPipeline(pipelines.particles.pipe);sparks.setBindGroup(0,common);
    sparks.draw(6,2292+(settings.weather?(coarse?2100:6600):0));
    if(guest>=0&&guest<8.8&&settings.weather===3)sparks.draw(6,42,0,9000);
    sparks.end();
    screen(encoder,'temporal',bindings.history[index],bindings.temporal[index]);
    screen(encoder,'horizontal',small,bindings.horizontal[index]);
    screen(encoder,'vertical',soft,bindings.vertical);
    const target=sample===1?buffers.shutter:{view:context.getCurrentTexture().createView()};
    screen(encoder,'finish',target,sample===2?bindings.expose[index]:bindings.finish[index]);
    // Copy only the vertices submitted this frame. Do this after rendering
    // so a paused camera sees the same pose in both motion bindings.
    if(posed){cast.remember(encoder);actors.remember(encoder)}
    timer?.resolve(encoder);
    queue.submit([encoder.finish()]);
    timer?.submit();
    oldTime=t;index=1-index;frame++;
  }
  ready=true;
  return result;
}
