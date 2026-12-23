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
    @location(3) @interpolate(flat) kind:f32, @location(4) old:vec4f, @location(5) rest:vec3f
}
@vertex fn scene(@location(0) p:vec3f,@location(1) n:vec3f,@location(2) c:vec3f,@location(3) kind:f32,@location(4) previous:vec3f,@location(5) rest:vec3f)->Model{
    let position=displaced(p,kind);
    return Model(project(position),position,n,c,kind,previousClip(displacedAt(previous,kind,f.prevAim.w)),rest);
}
struct Material{
    base:vec3f, rough:f32, metal:f32, aniso:f32, scatter:f32
}
// Project adjacent rays onto the local tangent plane. This avoids
// derivative quads changing mip levels with coverage on tile GPUs.
struct Span{dx:vec3f,dy:vec3f,size:f32}
fn pixelSpan(pos:vec3f,n:vec3f,v:vec3f)->Span{
    let camera=basis(f.aim.xyz-f.eye.xyz);
    let width=max(nearZ,dot(pos-f.eye.xyz,camera[2]))*f.eye.w/f.screen.y;
    let slope=v/max(0.155,dot(v,n));
    let dx=width*(camera[0]-dot(camera[0],n)*slope);
    let dy=width*(camera[1]-dot(camera[1],n)*slope);
    return Span(dx,dy,max(length(dx),length(dy)));
}
// Rain and snow on the ground and on everything that stands in it. One copy
// for both, so no edge shows where stones and trunks meet the soil.
fn weathered(m:ptr<function,Material>,n:vec3f,geometric:vec3f,pos:vec3f,hold:f32)->vec3f{
    let wet=f.wind.z;
    let snow=f.wind.w;
    let frost=smoothstep(0.04,0.90,geometric.y)*smoothstep(0.82,2.3,length(pos.xz));
    let cover=snow*frost*smoothstep(0.21,0.55,noise(pos*8.1)+0.46*snow)*hold;
    (*m).base=mix((*m).base*(1.0-0.17*wet),vec3f(0.71,0.77,0.85),cover);
    (*m).rough=mix(mix((*m).rough,0.224,wet*(0.26+0.58*frost)),0.78,cover);
    return norm(mix(n,geometric,cover*0.63));
}
fn glowing(c:vec3f,a:Model)->Surface{
    return surfaceData(vec4f(0),vec4f(0.5,0.5,0.5,0),vec4f(encode(c),1),vec4f(0),motionVector(a.old,a.position));
}
