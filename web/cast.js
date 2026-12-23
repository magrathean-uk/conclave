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
function nearActor(engine,state,actor){
  const head=new Float32Array(engine.memory.buffer,engine.headCentres()+actor*12,3);
  const dx=head[0]-state[30],dy=head[1]-state[31],dz=head[2]-state[32];
  return (dx*dx+dy*dy+dz*dz)*state[36]*state[36]<5.76;
}
// Can any part of a sphere be in the picture? The view is symmetric, so one test
// covers both the left and right plane, and one the upper and lower plane.
function performerVisible(state,aspect,centre,radius){
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const unit=a=>a.map(x=>x/Math.hypot(...a));
  const front=unit([33,34,35].map(i=>state[i]-state[i-3]));
  // The same axes as basis() in common.wgsl, also for a view straight down.
  const [x,y,z]=front;
  const right=unit(Math.abs(y)>.99999?[y,-x,0]:[-z,0,x]);
  const up=[right[1]*z-right[2]*y,right[2]*x-right[0]*z,right[0]*y-right[1]*x];
  const from=[0,1,2].map(i=>centre[i]-state[30+i]);
  const depth=dot(from,front);
  const inside=(axis,slope)=>Math.abs(dot(from,axis))-depth*slope<=radius*Math.hypot(1,slope);
  return depth>-radius&&inside(right,.5*state[36]*aspect)&&inside(up,.5*state[36]);
}
// Over the whole cycle and Ping's visit, no part of a performer gets further than
// 1.05 m from this point. The rest is room for the jitter in films.
function bodyVisible(engine,state,aspect,actor){
  const head=new Float32Array(engine.memory.buffer,engine.headCentres()+actor*12,3);
  return performerVisible(state,aspect,[head[0],head[1]-.75,head[2]],1.25);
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
          for(const a of actors){
            if(!bodyVisible(engine,state,aspect,a.actor))continue;
            pass.setBindGroup(1,a.bind);
            submit(pass,a,nearActor(engine,state,a.actor)?0:1,0);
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
      const aspect=gl.canvas.width/gl.canvas.height;
      for(const a of actors)if(bodyVisible(engine,state,aspect,a.actor)){
        bind(a.maps);render(a,nearActor(engine,state,a.actor)?0:1);
      }
    },
    shadow(face){
      for(const a of actors)if(castsInto(face,a.actor))render(a,2);
    }
  };
}
