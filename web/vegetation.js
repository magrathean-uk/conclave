async function plantMeshes(data,engine,tools){
  const packed=decode64(data.foliage);
  const stream=new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'));
  const raw=await new Response(stream).arrayBuffer();
  let offset=0;
  const meshes=data.plants.map(({texture,variant,vertices,indices})=>{
    // Bake each scan's root-to-tip flexibility once. Its instances then
    // share identical attachment points in shadow and colour passes.
    const points=new Int16Array(raw,offset,vertices*8);
    for(let i=0;i<points.length;i+=8){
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
    const instances=tools.buffer('Positions '+texture,GPUBufferUsage.VERTEX,new Float32Array(engine.memory.buffer,engine.plantData(),count*8));
    return {texture,vertex,index,instances,count,indices};
  });
  if(raw.byteLength!==offset)throw Error('Plant data length mismatch');
  const n=engine.crownCount(),mem=engine.memory.buffer;
  meshes.push({
    texture:'needles',count:1,indices:n*6,format:'uint32',
    vertex:tools.buffer('Crown sprays',GPUBufferUsage.VERTEX,new Uint8Array(mem,engine.crownVertices(),n*64)),
    index:tools.buffer('Spray topology',GPUBufferUsage.INDEX,new Uint32Array(mem,engine.crownIndices(),n*6)),
    instances:tools.buffer('Forest extent',GPUBufferUsage.VERTEX,new Float32Array([0,0,0,4,1,0,.91,-1]))
  });
  return (pass,pipeline,common,maps)=>{
    pass.setPipeline(pipeline.pipe);pass.setBindGroup(0,common);
    const sets={};
    for(const mesh of meshes){
      const key=mesh.texture;
      sets[key]??=pipeline.bind(maps[key]);
      pass.setBindGroup(1,sets[key]);
      pass.setVertexBuffer(0,mesh.vertex);pass.setVertexBuffer(1,mesh.instances);
      pass.setIndexBuffer(mesh.index,mesh.format||'uint16');
      pass.drawIndexed(mesh.indices,mesh.count);
    }
  };
}
