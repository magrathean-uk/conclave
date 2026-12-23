// Browser boundary. C++ owns the scene, animation, cameras and mesh memory.
async function makeWebGL(canvas, data, settings) {
  const gl=canvas.getContext('webgl2',{alpha:false,antialias:false,depth:false,powerPreference:'high-performance'});
  if (!gl) throw Error('Enable WebGL 2 in a browser with hardware acceleration.');
  const engine=await openEngine(data,0);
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
  const sparks=program('sparks.vert','sparks.frag');
  const bloom=program('screen.vert','bloom.frag');
  const finish=program('screen.vert','finish.frag');
  let guest=-1;
  function geometry(dynamic){
    const desc=new Uint32Array(mem,engine.buffers(dynamic),6);
    const vao=gl.createVertexArray();
    gl.bindVertexArray(vao);
    const v=gl.createBuffer(),i=gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER,v);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,i);
    for(let j=0;j<4;j++){
      gl.enableVertexAttribArray(j);
      gl.vertexAttribPointer(j,j===3?1:3,gl.FLOAT,false,40,12*j);
    }
    function upload(){
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER,v);
      const usage=dynamic?gl.STREAM_DRAW:gl.STATIC_DRAW;
      const count=dynamic&&guest<0?engine.baseVertices():desc[4];
      gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(mem,desc[0],count*10),usage);
      if(!dynamic || !uploaded){
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint32Array(mem,desc[1],desc[5]),gl.STATIC_DRAW);
        uploaded=true;
      }
    }
    let uploaded=false;
    if(!dynamic)upload();
    const spans=new Uint32Array(mem,engine.spans(),7);
    return {upload,draw(start=0){
      gl.bindVertexArray(vao);
      gl.drawElements(gl.TRIANGLES,(dynamic&&guest<0?spans[5]:desc[5])-start,gl.UNSIGNED_INT,start*4);
    },shadow(face){
      gl.bindVertexArray(vao);
      for(let i=0;i<6;i++)if(i<5?castsInto(face,i):guest>=0)
        gl.drawElements(gl.TRIANGLES,spans[i+1]-spans[i],gl.UNSIGNED_INT,spans[i]*4);
    }};
  }
  const world=geometry(0),cast=geometry(1);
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
  await Promise.all(['earth','soil','stone','rock'].map(async name=>{
    const image=await loadImage(data,name);
    textures[name]=texture(tex2,gl.LINEAR_MIPMAP_LINEAR,true);
    gl.texImage2D(tex2,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
    gl.generateMipmap(tex2);
  }));
  const actors=await glActors(data,gl,engine,texture);
  const noise=new Uint8Array(48**3);
  let seed=37;
  for(let j=0;j<noise.length;j++){
    seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;
    noise[j]=seed&255;
  }
  textures.cloud=texture(tex3,gl.LINEAR,true);
  gl.texImage3D(tex3,0,gl.R8,48,48,48,0,gl.RED,gl.UNSIGNED_BYTE,noise);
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
  let base,lit,small,soft,state,lastTime;
  function resize(w,h){
    if(soft && base.w===w && base.h===h)return;
    for(const buf of [base,lit,small,soft])buf?.free();
    // If a target cannot be made, the next resize must start afresh.
    base=lit=small=soft=undefined;
    canvas.width=w;canvas.height=h;
    base=target(w,h,true);lit=target(w,h);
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
    const moved=lastTime!==t||guest!==(shot.guest??-1);
    if(moved){
      guest=shot.guest??-1;
      engine.guestCue(guest,settings.breeze);
      state=new Float32Array(mem,engine.frame(t),40);
      cast.upload();actors.upload();
    }
    updateCamera(engine,state,shot,base.w/base.h,blend);
    gl.enable(gl.DEPTH_TEST);
    if(lastTime===undefined){
      pass(shadow,sun);gl.clear(gl.DEPTH_BUFFER_BIT);
      world.draw();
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
    world.draw();cast.draw();
    actors.draw(state,maps=>pass(people,base,{...textures,...maps}));
    gl.disable(gl.DEPTH_TEST);
    pass(air,lit,{...textures,colourMap:base.c,depthMap:base.z});
    gl.uniform1i(air.u.steps,quality);plane();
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
