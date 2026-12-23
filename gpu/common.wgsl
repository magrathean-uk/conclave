// All output is standard dynamic range, sRGB. World units are metres.
struct Frame {
    eye: vec4f, aim: vec4f, prevEye: vec4f, prevAim: vec4f,
    screen: vec4f, last: vec4f, power: vec4f,
    wind: vec4f, weather: vec4f, hearth: vec4f, style: vec4f, extra: vec4f,
    orb: array<vec4f,5>, tint: array<vec4f,5>,
    book: vec4f, beak: vec4f, breath: vec4f, prints: array<vec4f,26>, fingers: array<vec4f,10>, capture: vec4f
}
// Two integer attachments preserve all eight bits per channel while
// leaving room for velocity within WebGPU's 32-byte colour budget.
struct Surface {
    @location(0) albedo:vec4f, @location(1) normal:vec4f,
    @location(2) emit:vec4u, @location(3) params:vec4u, @location(4) velocity:vec4f
}
fn store8(v:vec4f)->vec4u{
    return vec4u(clamp(v,vec4f(0),vec4f(1))*255.0+0.5);
}
fn surfaceData(base:vec4f,n:vec4f,light:vec4f,m:vec4f,velocity:vec4f)->Surface{
    return Surface(base,n,store8(light),store8(m),velocity);
}
struct Palette {
    dark: vec4f, core: vec4f, primary: vec4f, secondary: vec4f,
    f1: vec4f, f2: vec4f, f3: vec4f, s1: vec4f, s2: vec4f, bridge: vec4f
}
@group(0) @binding(0) var<uniform> f: Frame;
@group(0) @binding(1) var tiles: sampler;
@group(0) @binding(2) var linearClamp: sampler;
@group(0) @binding(3) var cloud: texture_3d<f32>;
@group(0) @binding(4) var<uniform> spells: array<Palette,5>;
const pi=3.14159265;
const tau=6.283185307;
const nearZ=0.045;
const farZ=82.0;
const up=vec3f(0,1,0);
const moon=vec3f(-0.423,0.378,-0.823);
const flameLight=vec3f(1.0,0.309,0.080);
const feet=array<vec3f,5>(vec3f(-2.14,0,0.18),vec3f(-1.38,0,-1.58),vec3f(0,0,-2.16),vec3f(1.38,0,-1.58),vec3f(2.14,0,0.18));

fn sq(x:f32)->f32{return x*x;}
fn sat(x:f32)->f32{return clamp(x,0.0,1.0);}
fn positive(x:vec3f)->vec3f{return max(x,vec3f(0));}
fn norm(v:vec3f)->vec3f{return v*inverseSqrt(max(1e-9,dot(v,v)));}
fn rand(p:vec2f)->f32{
    var v=fract(p.xyx*0.1031);
    v+=dot(v,v.yzx+33.33);
    return fract((v.x+v.y)*v.z);
}
fn noise(q:vec3f)->f32{return textureSampleLevel(cloud,tiles,q/48.0,0).x;}
fn basis(dir:vec3f)->mat3x3f{
    let front=norm(dir);
    let right=norm(cross(front,select(up,vec3f(0,0,1),abs(front.y)>0.99999)));
    return mat3x3f(right,cross(right,front),front);
}
fn aspect()->vec2f{return vec2f(f.screen.x/f.screen.y,1);}
fn clip(q:vec3f,lens:f32,jitter:vec2f)->vec4f{
    let xy=2.0*q.xy/(lens*aspect())+jitter*q.z*vec2f(2,-2)/f.screen.xy;
    return vec4f(xy,farZ*(q.z-nearZ)/(farZ-nearZ),q.z);
}
fn project(p:vec3f)->vec4f{
    return clip((p-f.eye.xyz)*basis(f.aim.xyz-f.eye.xyz),f.eye.w,f.screen.zw);
}
fn previousClip(p:vec3f)->vec4f{
    return clip((p-f.prevEye.xyz)*basis(f.prevAim.xyz-f.prevEye.xyz),f.prevEye.w,f.last.xy);
}
fn motionVector(old:vec4f,pos:vec4f)->vec4f{
    return vec4f(toUV(old)-pos.xy/f.screen.xy,old.w,1.0);
}
fn toUV(q:vec4f)->vec2f{return q.xy/max(0.0001,q.w)*vec2f(0.5,-0.5)+0.5;}
fn rawRay(uv:vec2f)->vec3f{
    let plane=(uv-0.5-f.screen.zw/f.screen.xy)*vec2f(1,-1)*f.eye.w*aspect();
    return basis(f.aim.xyz-f.eye.xyz)*vec3f(plane,1);
}
fn viewDepth(z:f32)->f32{return nearZ*farZ/(farZ-z*(farZ-nearZ));}
fn worldPos(uv:vec2f,z:f32)->vec3f{return f.eye.xyz+rawRay(uv)*viewDepth(z);}
fn moonClip(p:vec3f)->vec4f{
    let q=p*basis(-moon);
    return vec4f(q.xy/13.0,q.z/64.0+0.5,1);
}
fn source()->vec3f{
    return vec3f(sin(9.0*f.aim.w)*0.048+0.047*f.wind.x,0.57+f.power.y*0.107,cos(7.0*f.aim.w)*0.04);
}
fn logFuel(j:f32,t:f32)->f32{
    let age=fract(t/(115.0+6.0*(j%4.0))+0.041*j);
    return 1.0-smoothstep(0.0,1.0142,age)+smoothstep(0.948,1.0,age);
}
// Smooth, deterministic travelling gust shared by plants and airborne particles.
fn gustAt(p:vec3f,t:f32)->vec3f{
    let phase=dot(p.xz,vec2f(0.31,0.19))-t*0.72;
    let envelope=0.5+0.5*sin(phase+0.55*sin(phase*0.37+1.4));
    let variation=0.5+0.5*sin(dot(p.xz,vec2f(-0.17,0.29))-t*0.43+2.1);
    let wind=select(f.wind.xy,f.capture.yz,t==f.prevAim.w);
    return vec3f(wind.x,0,wind.y)*(0.38+0.82*envelope*variation)+
        vec3f(0.13,0,0.08)*sin(phase*1.7+variation)*f.capture.w;
}
fn displaced(p:vec3f,kind:f32)->vec3f{return displacedAt(p,kind,f.aim.w);}
fn displacedAt(p:vec3f,kind:f32,t:f32)->vec3f{
    let mat=i32(kind);
    if(mat!=BARK&&mat!=LEAF&&mat!=METAL&&mat!=LOG&&mat!=SCORIA&&mat!=PINE&&mat!=BAUBLE&&mat!=LAMP){return p;}
    let treeDistance=min(length(p.xz-vec2f(-4.19,-3.28)),length(p.xz-vec2f(4.48,-3.95)));
    let tree=(1.0-smoothstep(1.18,1.40,treeDistance))*smoothstep(0.12,0.55,p.y)*(1.0-smoothstep(3.65,3.95,p.y));
    let firPart=mat==BARK||mat==PINE||mat==BAUBLE||mat==LAMP||mat==METAL;
    if(mat==LEAF || (firPart && tree>0.0)){
        let gust=gustAt(p,t);
        // Leaves bring their own flexibility, which is zero where they are attached.
        let weight=select(smoothstep(0.025,0.65,p.y)*min(4.0,p.y),fract(kind)*4.0,mat==LEAF);
        let flutter=sin(dot(p.xz,vec2f(2.8,3.1))+t*3.3)*0.006*weight*(1.0-tree)*f.capture.w;
        return p+(gust*(0.025*weight)+vec3f(flutter,-dot(gust,gust)*0.004*weight,flutter*0.6))*select(tree,1.0,mat==LEAF);
    }
    if(mat==LOG||mat==SCORIA){
        let j=round(fract(kind)*16.0);
        let k=1.0-logFuel(j,t);
        let drop=0.21*k+0.36*smoothstep(0.47,0.55,k);
        return vec3f(p.x+0.021*k*sin(j),p.y-max(0.0,p.y-0.042)*drop,p.z-0.03*k*cos(j));
    }
    return p;
}
fn localView(p:vec3f,side:u32)->vec4f{
    var q=vec3f(0);
    let d=p-source();
    var close=0.05;
    var end=9.0;
    switch side {
        case 0u:{q=vec3f(-d.z,d.y,d.x);}
        case 1u:{q=vec3f(d.z,d.y,-d.x);}
        case 2u:{q=vec3f(d.x,-d.z,d.y);}
        case 3u:{q=vec3f(d.x,d.z,-d.y);}
        case 4u:{q=d;}
        case 5u:{q=vec3f(-d.x,d.y,-d.z);}
        default:{
            let i=min(4u,side-6u);
            let o=f.orb[i].xyz;
            q=(p-o)*basis(feet[i]+vec3f(0,1.06,0)-o);
            q=vec3f(q.xy*0.52,q.z);
            close=0.152;end=2.6;
        }
    }
    return vec4f(q.xy,end*(q.z-close)/(end-close),q.z);
}
fn skyIrradiance()->vec3f{
    return mix(vec3f(0.57,0.89,1.26),vec3f(1.48,1.12,0.83),f.weather.w)+
            vec3f(2.8,3.52,5.1)*f.weather.z;
}
fn encode(c:vec3f)->vec3f{return sqrt(positive(c)*0.125);}
fn decode(c:vec3f)->vec3f{return c*c*8.0;}
struct Quad { @builtin(position) position:vec4f, @location(0) uv:vec2f }
@vertex fn plane(@builtin(vertex_index) i:u32)->Quad{
    let uv=vec2f(f32((i<<1u)&2u),f32(i&2u));
    return Quad(vec4f(uv*vec2f(2,-2)+vec2f(-1,1),0,1),uv);
}
