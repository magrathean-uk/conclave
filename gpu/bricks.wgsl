// Mark which bricks of 4 x 4 x 4 cells hold heat or smoke, so that the march
// through the fire can pass over the others. One more cell on every side takes
// in all that the linear filter reads for a sample inside the brick.
@group(1) @binding(0) var gas:texture_3d<f32>;
@group(1) @binding(1) var bricksOut:texture_storage_3d<rgba8unorm,write>;
@compute @workgroup_size(4,4,4)
fn bricks(@builtin(global_invocation_id) id:vec3u){
    if(any(id>=textureDimensions(bricksOut))){return;}
    let first=vec3i(id)*4-1;
    let last=min(first+5,vec3i(textureDimensions(gas))-1);
    var most=0.0;
    for(var z=max(first.z,0);z<=last.z;z++){
        for(var y=max(first.y,0);y<=last.y;y++){
            for(var x=max(first.x,0);x<=last.x;x++){
                let cell=textureLoad(gas,vec3i(x,y,z),0);
                most=max(most,cell.g+cell.b);
            }
        }
    }
    // The march ignores less than 0.015. Stored cells count in steps of 1/255.
    textureStore(bricksOut,vec3i(id),vec4f(select(0.0,1.0,most*255.0>3.5)));
}
