// Browser boundary. C++ owns the scene, animation, cameras and mesh memory.
async function makeWebGL(canvas, data, settings, progress) {
  const gl=canvas.getContext('webgl2',{alpha:false,antialias:false,depth:false,powerPreference:'high-performance'});
  if (!gl) throw Error('Enable WebGL 2 in a browser with hardware acceleration.');
  const surfaces=['earth','soil','stone','rock'];
  // These pictures, the engine, its motion, and each performer's mesh and maps.
  const track=countLoads(surfaces.length+2+data.cast.length*(1+actorMaps.length),progress);
  // This opens two files, the engine and its motion.
  const opening=openEngine(data,0);
  track(opening);
  const engine=await track(opening);
  const mem=engine.memory.buffer;
  const shader=(type,file,defines='')=>{
    const sh=gl.createShader(type);
    const code=data.shaders[file]??'void main(){}';
    gl.shaderSource(sh,'#version 300 es\n'+defines+'\n'+data.shaders['common.glsl']+'\n'+code);
    gl.compileShader(sh);
    if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(file+' '+gl.getShaderInfoLog(sh));
    return sh;
  };
  function program(v,f,defines){
    const p=gl.createProgram();
    for(const s of [shader(gl.VERTEX_SHADER,v,defines),shader(gl.FRAGMENT_SHADER,f,defines)]){
      gl.attachShader(p,s);
      gl.deleteShader(s);
    }
    gl.linkProgram(p);
    if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(f+' '+gl.getProgramInfoLog(p));
    const u={};
    for(let i=0;i<gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);i++){
      const name=gl.getActiveUniform(p,i).name;
      u[name.replace('[0]','')]=gl.getUniformLocation(p,name);
    }
    return {p,u};
  }
  const scene=program('scene.vert','scene.frag');
  const shadow=program('scene.vert',null,'#define SHADOW');
  const candle=program('scene.vert',null,'#define CANDLE');
  const people=program('scene.vert','scene.frag','#define SKIN');
  const silhouettes=program('scene.vert',null,'#define SKIN\n#define CANDLE');
  const air=program('screen.vert','air.frag');
  const combine=program('screen.vert','air.frag','#define COMBINE');
  const sparks=program('sparks.vert','sparks.frag');
  const bloom=program('screen.vert','bloom.frag');
  const finish=program('screen.vert','finish.frag');
  let guest=-1;
  function geometry(dynamic){
    const desc=new Uint32Array(mem,engine.buffers(dynamic),6);
    const vao=gl.createVertexArray();
    gl.bindVertexArray(vao);
    const stream=(bytes,usage,...lanes)=>{
      const b=gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER,b);
      gl.bufferData(gl.ARRAY_BUFFER,desc[4]*bytes,usage);
      for(const [at,size,type,offset] of lanes){
        gl.enableVertexAttribArray(at);
        gl.vertexAttribPointer(at,size,type,type===gl.SHORT,bytes,offset);
      }
      return b;
    };
    const moving=dynamic?gl.STREAM_DRAW:gl.STATIC_DRAW,at=(place,offset=0)=>[place,3,gl.FLOAT,offset];
    // The grain sticks to the place where a point stands at the start of the clock.
    const places=stream(12,moving,at(0),...dynamic?[]:[at(4)]),normals=stream(8,moving,[1,3,gl.SHORT,0]);
    const dyes=stream(16,gl.STATIC_DRAW,at(2),[3,1,gl.FLOAT,12]),rest=dynamic&&stream(12,gl.STATIC_DRAW,at(4));
    const fill=(b,offset,view)=>{gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferSubData(gl.ARRAY_BUFFER,offset,view)};
    meshStreams(engine,dynamic,desc[4],true,(first,place,normal,dye)=>{
      fill(places,first*12,place);fill(normals,first*8,normal);fill(dyes,first*16,dye);
      if(rest)fill(rest,first*12,place);
    });
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint32Array(mem,desc[1],desc[5]),gl.STATIC_DRAW);
    // The cast fits in one batch. New storage for each frame spares the wait for the GPU.
    function upload(){
      meshStreams(engine,dynamic,guest<0?engine.baseVertices():desc[4],false,(_,place,normal)=>{
        for(const [b,view] of [[places,place],[normals,normal]]){
          gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,view,moving);
        }
      });
    }
    const spans=new Uint32Array(mem,engine.spans(),7);
    const total=()=>dynamic&&guest<0?spans[5]:desc[5];
    return {upload,draw(start=0,count=total()-start){
      gl.bindVertexArray(vao);
      gl.drawElements(gl.TRIANGLES,count,gl.UNSIGNED_INT,start*4);
    },shadow(face){
      gl.bindVertexArray(vao);
      // Ping's guard hairs come last and are too fine for this map. By 12.67 s he
      // sits on Sam's shoulder, so only the faces Sam reaches can see him.
      for(let i=0;i<6;i++)if(i<5?castsInto(face,i):guest>=0&&(guest<12.67||castsInto(face,3)))
        gl.drawElements(gl.TRIANGLES,(i<5?spans[i+1]:engine.guestHairStart())-spans[i],gl.UNSIGNED_INT,spans[i]*4);
    }};
  }
  // Sort the forest into sections before its indices are uploaded.
  const sections=engine.sortWorld();
  const bounds=new Float32Array(mem,engine.groups(),sections*12),ranges=new Uint32Array(mem,engine.groups(),sections*12);
  engine.frame(0);
  const world=geometry(0),cast=geometry(1);
  // Neighbouring sections in view share one draw.
  function forest(){
    const eye=state.subarray(30,33),aspect=base.w/base.h;
    const ahead=[0,1,2].map(i=>state[33+i]-eye[i]);
    const long=Math.hypot(...ahead);
    if(!long){world.draw();return}
    const front=ahead.map(x=>x/long),[fx,fy,fz]=front;
    // Match basis() in common.glsl. Near the switch, float rounding may
    // give the shader either basis, so keep the depth test only.
    const vertical=Math.abs(fy),sideCull=Math.abs(vertical-.99999)>1e-6;
    const across=vertical>.99999?[fy,-fx,0]:[-fz,0,fx];
    const span=Math.hypot(...across);
    const right=across.map(x=>x/span),[rx,ry,rz]=right;
    const above=[ry*fz-rz*fy,rz*fx-rx*fz,rx*fy-ry*fx];
    let start=0,count=0,reach=0;
    const middle=(axis,at)=>{
      let sum=reach=0;
      for(let k=0;k<3;k++){
        const lo=bounds[at+k],hi=bounds[at+4+k];
        sum+=axis[k]*(.5*(lo+hi)-eye[k]);
        reach+=Math.abs(axis[k])*.5*(hi-lo);
      }
      return sum;
    };
    for(let i=0;i<sections;i++){
      const at=i*12;
      const z=middle(front,at),far=z+reach,limit=far*.505*state[36];
      if(far<=.045||z-reach>=82)continue;
      if(sideCull&&(Math.abs(middle(right,at))-reach>limit*aspect||Math.abs(middle(above,at))-reach>limit))continue;
      if(ranges[at+8]!==start+count){
        if(count)world.draw(start,count);
        start=ranges[at+8];count=0;
      }
      count+=ranges[at+9];
    }
    if(count)world.draw(start,count);
  }
  const tex2=gl.TEXTURE_2D,tex3=gl.TEXTURE_3D;
  function texture(target,filter,repeat=false){
    const t=gl.createTexture();
    gl.bindTexture(target,t);
    for(const axis of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])
      gl.texParameteri(target,axis,repeat?gl.REPEAT:gl.CLAMP_TO_EDGE);
    gl.texParameteri(target,gl.TEXTURE_MIN_FILTER,filter);
    gl.texParameteri(target,gl.TEXTURE_MAG_FILTER,filter===gl.NEAREST?filter:gl.LINEAR);
    return t;
  }
  const textures={};
  await Promise.all(surfaces.map(async name=>{
    const image=await track(loadImage(data,name));
    textures[name]=texture(tex2,gl.LINEAR_MIPMAP_LINEAR,true);
    gl.texImage2D(tex2,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
    gl.generateMipmap(tex2);
  }));
  const actors=await glActors(data,gl,engine,texture,track);
  textures.cloud=texture(tex3,gl.LINEAR,true);
  gl.texImage3D(tex3,0,gl.R8,48,48,48,0,gl.RED,gl.UNSIGNED_BYTE,volumeNoise());
  function target(w,h,depth=false,compare=false){
    const f=gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER,f);
    let c,z;
    if(compare){
      gl.drawBuffers([gl.NONE]);gl.readBuffer(gl.NONE);
    }else{
      c=texture(tex2,gl.LINEAR);
      gl.texStorage2D(tex2,1,gl.RGBA8,w,h);
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,tex2,c,0);
    }
    if(depth){
      z=texture(tex2,compare?gl.LINEAR:gl.NEAREST);
      gl.texStorage2D(tex2,1,gl.DEPTH_COMPONENT24,w,h);
      if(compare)gl.texParameteri(tex2,gl.TEXTURE_COMPARE_MODE,gl.COMPARE_REF_TO_TEXTURE);
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,tex2,z,0);
    }
    if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Incomplete render target');
    return {w,h,f,c,z,free(){gl.deleteTexture(c??null);gl.deleteTexture(z??null);gl.deleteFramebuffer(f);}};
  }
  const sun=target(Math.min(2048,gl.getParameter(gl.MAX_TEXTURE_SIZE)),Math.min(2048,gl.getParameter(gl.MAX_TEXTURE_SIZE)),true,true);
  textures.shadows=sun.z;
  const fireMap={f:gl.createFramebuffer(),w:384,h:384};
  const cube=gl.TEXTURE_CUBE_MAP;
  textures.fireDepth=texture(cube,gl.LINEAR);
  gl.texStorage2D(cube,1,gl.DEPTH_COMPONENT24,fireMap.w,fireMap.h);
  gl.texParameteri(cube,gl.TEXTURE_COMPARE_MODE,gl.COMPARE_REF_TO_TEXTURE);
  gl.bindFramebuffer(gl.FRAMEBUFFER,fireMap.f);
  gl.drawBuffers([gl.NONE]);gl.readBuffer(gl.NONE);
  const hearthStart=engine.hearthStart();
  let base,half,lit,small,soft,state,lastTime,moonReady=false;
  function resize(w,h){
    if(soft && base.w===w && base.h===h)return;
    for(const buf of [base,half,lit,small,soft])buf?.free();
    // If a target cannot be made, the next resize must start afresh.
    base=half=lit=small=soft=undefined;
    canvas.width=w;canvas.height=h;
    base=target(w,h,true);lit=target(w,h);
    half=target(Math.ceil(w/2),Math.ceil(h/2));
    small=target(Math.ceil(w/4),Math.ceil(h/4));soft=target(small.w,small.h);
  }
  function pass({p,u},out,inputs={}){
    gl.bindFramebuffer(gl.FRAMEBUFFER,out?.f??null);
    gl.viewport(0,0,out?.w??base.w,out?.h??base.h);
    gl.useProgram(p);
    if(u.eye)gl.uniform3fv(u.eye,state,30,3);
    if(u.target)gl.uniform3fv(u.target,state,33,3);
    if(u.orb)gl.uniform3fv(u.orb,state,0,15);
    if(u.tint)gl.uniform3fv(u.tint,state,15,15);
    if(u.resolution)gl.uniform2f(u.resolution,base.w,base.h);
    if(u.lens)gl.uniform1f(u.lens,state[36]);
    if(u.pulse)gl.uniform1f(u.pulse,state[37]);
    if(u.blaze)gl.uniform1f(u.blaze,state[38]);
    if(u.clockTime)gl.uniform1f(u.clockTime,state[39]);
    let unit=0;
    for(const [name,t] of Object.entries(inputs)){
      if(!u[name])continue;
      gl.activeTexture(gl.TEXTURE0+unit);
      gl.bindTexture(name==='cloud'?tex3:name==='fireDepth'?cube:tex2,t);
      gl.uniform1i(u[name],unit++);
    }
    return u;
  }
  function plane(){gl.bindVertexArray(null);gl.drawArrays(gl.TRIANGLES,0,3);}
  function draw(t,shot,blend,quality){
    // The browser reports a lost context later, and starts afresh from there.
    if(gl.isContextLost())return;
    const moved=lastTime!==t||guest!==(shot.guest??-1);
    if(moved){
      guest=shot.guest??-1;
      engine.guestCue(guest,settings.breeze);
      state=new Float32Array(mem,engine.frame(t),40);
      cast.upload();actors.upload();
    }
    updateCamera(engine,state,shot,base.w/base.h,blend);
    gl.enable(gl.DEPTH_TEST);
    if(!moonReady){
      const {clockTime}=pass(shadow,sun);
      // The WebGL moon map is static. Use the same foliage pose for every
      // renderer, regardless of the view's starting time or a film reset.
      gl.uniform1f(clockTime,0);gl.clear(gl.DEPTH_BUFFER_BIT);
      world.draw();
      moonReady=true;
    }
    if(moved){
      for(let side=0;side<6;side++){
        const u=pass(candle,fireMap);
        gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_CUBE_MAP_POSITIVE_X+side,textures.fireDepth,0);
        if(lastTime===undefined&&gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)
          throw Error('Incomplete fire shadow map');
        gl.uniform1i(u.face,side);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        world.draw(hearthStart);cast.shadow(side+1);
        const shadowUniforms=pass(silhouettes,fireMap);
        gl.uniform1i(shadowUniforms.face,side);
        actors.shadow(side+1);
      }
    }
    lastTime=t;
    pass(scene,base,textures);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    forest();cast.draw();
    actors.draw(state,maps=>pass(people,base,{...textures,...maps}));
    gl.disable(gl.DEPTH_TEST);
    pass(air,half,{...textures,depthMap:base.z});
    gl.uniform1i(air.u.steps,quality);plane();
    pass(combine,lit,{cloud:textures.cloud,colourMap:base.c,depthMap:base.z,marched:half.c});plane();
    pass(sparks,lit);
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,tex2,base.z,0);
    gl.enable(gl.DEPTH_TEST);gl.depthMask(false);
    gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE);
    gl.drawArrays(gl.POINTS,0,state[37]>.09?2550:1050);
    gl.disable(gl.BLEND);gl.disable(gl.DEPTH_TEST);gl.depthMask(true);
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,tex2,null,0);
    pass(bloom,small,{source:lit.c});
    gl.uniform2f(bloom.u.delta,1/small.w,0);gl.uniform1i(bloom.u.first,1);plane();
    pass(bloom,soft,{source:small.c});
    gl.uniform2f(bloom.u.delta,0,1/small.h);gl.uniform1i(bloom.u.first,0);plane();
    pass(finish,null,{source:lit.c,bloom:soft.c});plane();
  }
  return {resize,draw,gl,kind:'WebGL 2',engine,errors:[],settle:async()=>gl.finish(),reset(){lastTime=undefined},state:()=>state};
}
