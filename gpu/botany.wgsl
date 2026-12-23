@group(1) @binding(0) var plantMap:texture_2d<f32>;
struct PlantVertex{
    @location(0) p:vec4f, @location(1) n:vec4f, @location(2) uv:vec2f,
    @location(3) centre:vec4f, @location(4) rotation:vec4f
}
struct Sprig{
    @builtin(position) pos:vec4f, @location(0) n:vec3f, @location(1) uv:vec2f,
    @location(2) world:vec3f, @location(3) tint:vec2f, @location(4) old:vec4f
}
fn swaying(p:vec3f,t:f32,a:PlantVertex)->vec3f{
    let flex=a.p.w;
    if(flex<-.5){return displacedAt(p,PINE,t);}
    if(flex<=.0){return p;}
    let grass=a.rotation.w>.5;
    let phase=a.n.w*4.2+dot(a.centre.xz,vec2f(1.32,3.56));
    let gust=gustAt(p,t);
    let arc=select(min(4.0,max(0.0,p.y))*.025,.019,grass);
    let wave=sin(dot(p.xz,vec2f(2.8,3.1))+phase+t*select(2.3,4.7,grass));
    let flutter=wave*select(.012,.006,grass)*f.capture.w;
    return p+flex*(gust*arc+vec3f(flutter,-dot(gust,gust)*arc*.16,flutter*.6));
}
fn transform(a:PlantVertex)->Sprig{
    let c=a.rotation.x;
    let s=a.rotation.y;
    let rotation=mat3x3f(vec3f(c,0,-s),up,vec3f(s,0,c));
    let stem=rotation*a.p.xyz*(12.0*a.centre.w);
    let pos=a.centre.xyz+stem;
    let w=swaying(pos,f.aim.w,a);
    return Sprig(project(w),rotation*a.n.xyz,a.uv*8.0,w,a.rotation.zw,previousClip(swaying(pos,f.prevAim.w,a)));
}
@vertex fn foliage(a:PlantVertex)->Sprig{return transform(a);}
@vertex fn sprigShadow(a:PlantVertex)->Sprig{
    var v=transform(a);
    v.pos=moonClip(v.world);
    return v;
}
@fragment fn alphaDepth(v:Sprig){
    if(textureSample(plantMap,tiles,v.uv).a<select(0.41,0.248,v.tint.y<0.0)){discard;}
}
@fragment fn leaf(a:Sprig)->Surface{
    let sample=textureSample(plantMap,tiles,a.uv);
    if(sample.a<select(0.41,0.248,a.tint.y<0.0)){discard;}
    let eye=f.eye.xyz-a.world;
    var n=norm(a.n);
    if(dot(n,eye)<0.0){n=-n;}
    let ground=a.tint.y>0.1;
    let y=select(0.11,0.37,ground);
    n=norm(n+up*y);
    let shade=select(vec3f(0.64,0.76,0.69),vec3f(0.89,0.97,0.76),ground);
    let pigment=shade*sample.rgb*a.tint.x*(1.0-0.21*f.wind.z);
    let snow=f.wind.w*smoothstep(0.08,0.91,n.y+0.19*noise(a.world*18.0));
    let litFir=length((abs(a.world.xz)-vec2f(4.34,3.53)))<1.61&&a.world.z<0.0;
    let c=mix(pigment,vec3f(0.83,0.88,0.97),snow*select(1.0,.56,litFir));
    return surfaceData(vec4f(c,0.84-0.34*f.wind.z),vec4f(n*0.5+0.5,0),vec4f(0),vec4f(0.1,0.36,0.90,0),motionVector(a.old,a.pos));
}
