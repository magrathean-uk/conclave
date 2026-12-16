struct Box { lo:vec4f, hi:vec4f, args:vec4u }
struct Draw { count:u32, instances:u32, first:u32, base:i32, start:u32 }
@group(1) @binding(0) var<storage,read> boxes:array<Box>;
@group(1) @binding(1) var<storage,read_write> draws:array<Draw>;
@compute @workgroup_size(64)
fn cull(@builtin(global_invocation_id) id:vec3u){
    let i=id.x;
    if(i>=arrayLength(&boxes)){return;}
    let b=boxes[i];
    let centre=0.5*(b.lo.xyz+b.hi.xyz);
    let extent=0.5*(b.hi.xyz-b.lo.xyz);
    let axes=basis(f.aim.xyz-f.eye.xyz);
    let p=(centre-f.eye.xyz)*axes;
    let r=vec3f(dot(abs(axes[0]),extent),dot(abs(axes[1]),extent),dot(abs(axes[2]),extent));
    let far=p.z+r.z;
    let visible=far>nearZ&&p.z-r.z<farZ&&all(abs(p.xy)-r.xy<=far*0.505*f.eye.w*aspect());
    draws[i]=Draw(select(0u,b.args.y,visible),1,b.args.x,0,0);
}
