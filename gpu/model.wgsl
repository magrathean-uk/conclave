@group(1) @binding(0) var earth:texture_2d<f32>;
@group(1) @binding(1) var soil:texture_2d<f32>;
@group(1) @binding(2) var stone:texture_2d<f32>;
@group(1) @binding(3) var rock:texture_2d<f32>;
@group(1) @binding(4) var bark:texture_2d<f32>;
@group(1) @binding(5) var fibre:texture_2d<f32>;
@group(1) @binding(6) var ash:texture_2d<f32>;
@group(1) @binding(7) var slag:texture_2d<f32>;
@group(1) @binding(8) var terrain:texture_2d<f32>;
@group(1) @binding(9) var coals:texture_2d<f32>;
@group(1) @binding(10) var crag:texture_2d<f32>;

struct Model{
    @builtin(position) position:vec4f,
    @location(0) world:vec3f, @location(1) normal:vec3f, @location(2) colour:vec3f,
    @location(3) @interpolate(flat) kind:f32, @location(4) old:vec4f
}
@vertex fn scene(@location(0) p:vec3f,@location(1) n:vec3f,@location(2) c:vec3f,@location(3) kind:f32,@location(4) previous:vec3f)->Model{
    let position=displaced(p,kind);
    return Model(project(position),position,n,c,kind,previousClip(displacedAt(previous,kind,f.prevAim.w)));
}
struct Material{
    base:vec3f, rough:f32, metal:f32, aniso:f32, scatter:f32
}
fn glowing(c:vec3f,a:Model)->Surface{
    return surfaceData(vec4f(0),vec4f(0.5,0.5,0.5,0),vec4f(encode(c),1),vec4f(0),motionVector(a.old,a.position));
}
