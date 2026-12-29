// Each actor shares one set of vertices across close, wide and shadow lists.
// Only the joint matrices and five expression vectors change after loading.
const actorMaps=['coat','cloth','face','skin','portrait'];
const skinMatrices=engine=>new Float32Array(engine.memory.buffer,engine.jointPalette(),210*12+5*4);
async function castMeshes(data,create,track){
  await MeshoptDecoder.ready;
  return Promise.all(data.cast.map(async({name,groups},actor)=>{
    const raw=await track(unpackAsset(data,name));
    let offset=0;
    function portion(n){
      const block=raw.subarray(offset,offset+n);
      offset+=n;
      if(block.length!==n)throw Error('Short mesh block for '+name);
      return block;
    }
    const parts=groups.map(({count,bytes,levels},i)=>{
      const vertex=new Uint8Array(count*32);
      MeshoptDecoder.decodeVertexBuffer(vertex,count,32,portion(bytes));
      let cursor=0;
      const index=new Uint32Array(levels.reduce((n,l)=>n+l.indices,0));
      const draws=levels.map(({indices,bytes})=>{
        const first=cursor;
        MeshoptDecoder.decodeIndexBuffer(new Uint8Array(index.buffer,4*first,4*indices),indices,4,portion(bytes));
        cursor+=indices;
        return {first,count:indices};
      });
      return create(name+(i?' head':' body'),vertex,index,draws);
    });
    if(offset!==raw.length)throw Error('Unexpected mesh data for '+name);
    return {actor,name,parts};
  }));
}
// Both renderers read the same moving head centres. Compute the camera axes
// once per draw, including the straight-down case in basis() in common.wgsl.
function castLevels(engine,count){
  const heads=new Float32Array(engine.memory.buffer,engine.headCentres(),count*3);
  const levels=new Int8Array(count);
  return (state,aspect)=>{
    const x=state[33]-state[30],y=state[34]-state[31],z=state[35]-state[32];
    const length=Math.hypot(x,y,z);
    const fx=x/length,fy=y/length,fz=z/length;
    const vertical=Math.abs(fy)>.99999;
    const side=vertical?Math.hypot(fy,-fx,0):Math.hypot(-fz,0,fx);
    const rx=(vertical?fy:-fz)/side,ry=vertical?-fx/side:0,rz=vertical?0:fx/side;
    const ux=ry*fz-rz*fy,uy=rz*fx-rx*fz,uz=rx*fy-ry*fx;
    // Over the whole cycle and the visit, the body fits within 1.05 m of
    // the point .75 m below the head. Leave room for jitter in films.
    const radius=1.25,h=.5*state[36],w=h*aspect;
    const horizontal=radius*Math.hypot(1,w),upright=radius*Math.hypot(1,h);
    for(let i=0;i<count;i++){
      const dx=heads[3*i]-state[30],dy=heads[3*i+1]-.75-state[31],dz=heads[3*i+2]-state[32];
      const depth=dx*fx+dy*fy+dz*fz;
      const visible=depth>-radius&&Math.abs(dx*rx+dy*ry+dz*rz)-depth*w<=horizontal&&
        Math.abs(dx*ux+dy*uy+dz*uz)-depth*h<=upright;
      // Detail depends on distance to the head itself.
      const height=heads[3*i+1]-state[31];
      levels[i]=!visible?-1:(dx*dx+height*height+dz*dz)*state[36]*state[36]<5.76?0:1;
    }
    return levels;
  };
}
function castsInto(face,id){
  if(!face)return true;
  if(face>=7)return id===face-7;
  // Conservative cube face membership with the arms fully extended.
  return (([0,24,3,31,0,17,14][face]>>id)&1)!==0;
}
async function gpuActors(data,device,tools,engine,track){
  const {VERTEX,INDEX,UNIFORM}=GPUBufferUsage;
  const skin=skinMatrices(engine);
  const levels=castLevels(engine,data.cast.length);
  const palette=tools.buffer('Rig matrices',UNIFORM|GPUBufferUsage.COPY_SRC,skin);
  const previous=tools.buffer('Previous rig matrices',UNIFORM,skin);
  const actors=await castMeshes(data,(name,v,i,draws)=>({
    vertex:tools.buffer(name,VERTEX,v),index:tools.buffer(name+' levels',INDEX,i),draws
  }),track);
  function submit(pass,actor,lod,face){
    for(const part of actor.parts){
      const {first,count}=part.draws[lod];
      pass.setVertexBuffer(0,part.vertex);
      pass.setIndexBuffer(part.index,'uint32');
      pass.drawIndexed(count,1,first,0,face);
    }
  }
  return {
    bind(pipelines,maps){
      const {people,peopleShadows}=pipelines;
      const shadow=peopleShadows.bind(palette);
      for(const actor of actors)actor.bind=people.bind(palette,...actorMaps.map(k=>maps[actor.name+k]),previous);
      return {
        upload(){device.queue.writeBuffer(palette,0,skin)},
        remember(encoder){encoder.copyBufferToBuffer(palette,0,previous,0,skin.byteLength)},
        draw(pass,common,state,aspect){
          pass.setPipeline(people.pipe);pass.setBindGroup(0,common);
          const lod=levels(state,aspect);
          for(const a of actors){
            if(lod[a.actor]<0)continue;
            pass.setBindGroup(1,a.bind);
            submit(pass,a,lod[a.actor],0);
          }
        },
        shadow(pass,common,face){
          pass.setPipeline(peopleShadows.pipe);pass.setBindGroup(0,common);pass.setBindGroup(1,shadow);
          for(const a of actors)if(castsInto(face,a.actor))submit(pass,a,2,face);
        }
      };
    }
  };
}

async function glActors(data,gl,engine,texture,track){
  const skin=skinMatrices(engine);
  const levels=castLevels(engine,data.cast.length);
  const matrices=gl.createBuffer();
  gl.bindBufferBase(gl.UNIFORM_BUFFER,0,matrices);
  gl.bufferData(gl.UNIFORM_BUFFER,skin.byteLength,gl.DYNAMIC_DRAW);
  const actors=await castMeshes(data,(name,vertices,index,draws)=>{
    const vao=gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,index,gl.STATIC_DRAW);
    for(let i=0;i<6;i++)gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(0,4,gl.SHORT,true,32,0);
    gl.vertexAttribPointer(1,4,gl.BYTE,true,32,8);
    gl.vertexAttribPointer(2,2,gl.UNSIGNED_SHORT,true,32,12);
    gl.vertexAttribIPointer(3,4,gl.UNSIGNED_BYTE,32,16);
    gl.vertexAttribPointer(4,4,gl.UNSIGNED_BYTE,true,32,20);
    gl.vertexAttribPointer(5,4,gl.SHORT,true,32,24);
    return {vao,draws};
  },track);
  await Promise.all(actors.map(async a=>{
    a.maps={};
    for(const key of actorMaps){
      const image=await track(loadImage(data,a.name+key));
      a.maps[key==='face'?'faceMap':key]=texture(gl.TEXTURE_2D,gl.LINEAR_MIPMAP_LINEAR);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
      gl.generateMipmap(gl.TEXTURE_2D);
    }
  }));
  function render(actor,lod){
    for(const {vao,draws} of actor.parts){
      const {first,count}=draws[lod];
      gl.bindVertexArray(vao);
      gl.drawElements(gl.TRIANGLES,count,gl.UNSIGNED_INT,first*4);
    }
  }
  return {
    upload(){
      gl.bindBuffer(gl.UNIFORM_BUFFER,matrices);
      gl.bufferSubData(gl.UNIFORM_BUFFER,0,skin);
    },
    draw(state,bind){
      const lod=levels(state,gl.canvas.width/gl.canvas.height);
      for(const a of actors)if(lod[a.actor]>=0){
        bind(a.maps);render(a,lod[a.actor]);
      }
    },
    shadow(face){
      for(const a of actors)if(castsInto(face,a.actor))render(a,2);
    }
  };
}
