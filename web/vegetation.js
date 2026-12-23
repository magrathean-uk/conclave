async function plantMeshes(data,engine,tools,track){
  const raw=(await track(unpackAsset(data,'foliage'))).buffer;
  let offset=0;
  const meshes=data.plants.map(({texture,variant,vertices,indices})=>{
    // Bake each scan's root-to-tip flexibility once. Its instances then
    // share identical attachment points in shadow and colour passes.
    const points=new Int16Array(raw,offset,vertices*8);
    const size=emptyBox();
    for(let i=0;i<points.length;i+=8){
      widen(size,points,i,12/32767);
      const y=12*points[i+1]/32767;
      const u=Math.max(0,Math.min(1,variant?(y-.015)/.177:(y-.65)/3.35));
      points[i+3]=Math.round(32767*u*u*(3-2*u));
    }
    const vertex=tools.buffer(texture,GPUBufferUsage.VERTEX,new Uint8Array(raw,offset,vertices*16));
    offset+=vertices*16;
    const bytes=Math.ceil(indices/2)*4;
    const index=tools.buffer(texture,GPUBufferUsage.INDEX,new Uint8Array(raw,offset,bytes));
    offset+=bytes;
    const count=engine.plantBatch(variant);
    const places=new Float32Array(engine.memory.buffer,engine.plantData(),count*8);
    const instances=tools.buffer('Positions '+texture,GPUBufferUsage.VERTEX,places);
    const mesh={texture,vertex,index,instances,count,indices,part:variant<5?0:1};
    // The pines hold most of the triangles, so each one is culled by itself.
    if(!variant){
      mesh.blocks=[];
      for(let at=0;at<places.length;at+=8){
        const [x,y,z,scale,c,s]=places.subarray(at,at+6);
        const box=emptyBox();
        for(const u of [size[0],size[3]])for(const v of [size[1],size[4]])for(const w of [size[2],size[5]])
          widen(box,[x+scale*(c*u+s*w),y+scale*v,z+scale*(c*w-s*u)]);
        mesh.blocks.push({box,first:0,count:indices});
      }
    }
    return mesh;
  });
  if(raw.byteLength!==offset)throw Error('Plant data length mismatch');
  const n=engine.crownCount(),mem=engine.memory.buffer;
  const sprays=new Int16Array(mem,engine.crownVertices(),n*32);
  const topology=new Uint32Array(mem,engine.crownIndices(),n*6);
  // Sort the sprays into cells of five metres, as the engine does with the forest.
  const cells=new Map();
  for(let i=0;i<n;i++){
    const key=[0,2].map(k=>Math.floor((sprays[i*32+k]+sprays[i*32+16+k])*24/32767/5)).join();
    let cell=cells.get(key);
    if(!cell)cells.set(key,cell={box:emptyBox(),order:[]});
    for(let at=i*32;at<i*32+32;at+=8)widen(cell.box,sprays,at,48/32767);
    cell.order.push(...topology.subarray(i*6,i*6+6));
  }
  const order=new Uint32Array(n*6),blocks=[];
  let first=0;
  for(const cell of cells.values()){
    order.set(cell.order,first);
    blocks.push({box:cell.box,first,count:cell.order.length});
    first+=cell.order.length;
  }
  meshes.push({
    texture:'needles',count:1,indices:n*6,format:'uint32',part:2,blocks,
    vertex:tools.buffer('Crown sprays',GPUBufferUsage.VERTEX,sprays),
    index:tools.buffer('Spray topology',GPUBufferUsage.INDEX,order),
    instances:tools.buffer('Forest extent',GPUBufferUsage.VERTEX,new Float32Array([0,0,0,4,1,0,.91,-1]))
  });
  function each(pass,pipeline,common,maps,draw){
    pass.setPipeline(pipeline.pipe);pass.setBindGroup(0,common);
    const sets={};
    for(const mesh of meshes){
      const key=mesh.texture;
      sets[key]??=pipeline.bind(maps[key]);
      pass.setBindGroup(1,sets[key]);
      pass.setVertexBuffer(0,mesh.vertex);pass.setVertexBuffer(1,mesh.instances);
      pass.setIndexBuffer(mesh.index,mesh.format||'uint16');
      draw(mesh);
    }
  }
  const culled=meshes.flatMap(mesh=>mesh.blocks||[]);
  // The same layout as the bounds of the forest. The margin is the furthest that
  // the strongest storm bends a tip with the wind slider at its end.
  const bounds=new Float32Array(culled.length*12),words=new Uint32Array(bounds.buffer);
  culled.forEach(({box,first,count},i)=>{
    [.6,.5,.31].forEach((margin,k)=>{bounds[i*12+k]=box[k]-margin;bounds[i*12+4+k]=box[k+3]+margin});
    words.set([first,count],i*12+8);
  });
  return {
    bounds,sections:culled.length,
    // The commands of the culled blocks begin at byte `at`. An indirect draw must
    // start at instance 0, so the buffer is bound at the place of its pine.
    draw(pass,pipeline,common,maps,commands,at){
      each(pass,pipeline,common,maps,mesh=>{
        if(!mesh.blocks)return pass.drawIndexed(mesh.indices,mesh.count);
        for(let i=0;i<mesh.blocks.length;i++,at+=20){
          if(mesh.count>1)pass.setVertexBuffer(1,mesh.instances,i*32);
          pass.drawIndexedIndirect(commands,at);
        }
      });
    },
    // One part of all the plants, for the moon: 0 and 1 are half the pines and the
    // ferns or the grass, 2 is the sprays. The map also needs what is out of view.
    shadow(pass,pipeline,common,maps,part){
      each(pass,pipeline,common,maps,mesh=>{
        const pines=mesh.blocks&&mesh.count>1;
        if(pines&&part<2)pass.drawIndexed(mesh.indices,mesh.count/2,0,0,part*mesh.count/2);
        else if(!pines&&mesh.part===part)pass.drawIndexed(mesh.indices,mesh.count);
      });
    }
  };
}
const emptyBox=()=>[1e9,1e9,1e9,-1e9,-1e9,-1e9];
function widen(box,data,at=0,scale=1){
  for(let k=0;k<3;k++){
    const v=data[at+k]*scale;
    if(v<box[k])box[k]=v;
    if(v>box[k+3])box[k+3]=v;
  }
}
