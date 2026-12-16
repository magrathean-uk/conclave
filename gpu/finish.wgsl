@group(1) @binding(0) var sourceTexture:texture_2d<f32>;
@group(1) @binding(1) var bloom:texture_2d<f32>;
@group(1) @binding(2) var depth:texture_depth_2d;
fn curve(c:vec3f)->vec3f{
    let shoulder=(c*(2.51*c+0.03))/(c*(2.43*c+0.59)+0.14);
    return clamp(shoulder,vec3f(0),vec3f(1));
}
fn srgb(c:vec3f)->vec3f{
    return select(1.055*pow(c,vec3f(1.0/2.4))-0.055,c*12.92,c<=vec3f(0.0031308));
}
fn lensSample(uv:vec2f,z:f32,centre:vec3f)->vec3f{
    let distance=viewDepth(z);
    let focus=max(f.power.z,0.1);
    let radius=min(13.0,abs(distance-focus)/max(distance,0.1)*f.power.w*f.screen.y*0.008);
    var motion=vec2f(0);
    if(f.style.y>0.0&&f.last.z>0.0){
        let p=worldPos(uv,z);
        let prev=(p-f.prevEye.xyz)*basis(f.prevAim.xyz-f.prevEye.xyz);
        motion=clamp(toUV(clip(prev,f.prevEye.w,f.screen.zw))-uv,vec2f(-0.027),vec2f(0.027))*f.style.y;
    }
    if(radius<0.56&&dot(motion,motion)<0.00000048){return centre;}
    let count=select(6,12,f.style.w>0.0||radius>3.4||dot(motion,motion)>0.00004);
    var sum=centre;
    var weight=1.0;
    for(var j=0;j<count;j++){
        let a=f32(j)*2.39996;
        let d=(f32(j)+0.5)/f32(count);
        let sampleUV=uv+vec2f(cos(a),sin(a))*sqrt(d)*radius/f.screen.xy+motion*(d-0.5);
        let neighbour=textureSampleLevel(sourceTexture,linearClamp,sampleUV,0);
        let w=select(0.096,1.0,exp2(neighbour.w*6.5)-1.0>0.75*distance||distance<focus);
        sum+=neighbour.rgb*w;
        weight+=w;
    }
    return sum/weight;
}
@fragment fn grade(q:Quad)->@location(0) vec4f{
    let uv=q.uv;
    let px=1.0/f.screen.xy;
    let z=textureLoad(depth,vec2i(q.position.xy),0);
    let centre=textureLoad(sourceTexture,vec2i(q.position.xy),0).rgb;
    var c=lensSample(uv,z,centre);
    let a=textureSampleLevel(sourceTexture,linearClamp,uv+vec2f(px.x,0),0).rgb;
    let b=textureSampleLevel(sourceTexture,linearClamp,uv-vec2f(px.x,0),0).rgb;
    let d=textureSampleLevel(sourceTexture,linearClamp,uv+vec2f(0,px.y),0).rgb;
    let e=textureSampleLevel(sourceTexture,linearClamp,uv-vec2f(0,px.y),0).rgb;
    let edge=max(length(a-b),length(d-e));
    let soften=select(0.26,0.052,f.last.z>0.01);
    c=mix(c,(centre*2.0+a+b+d+e)/6.0,soften*smoothstep(0.067,0.37,edge));
    let halo=textureSampleLevel(bloom,linearClamp,uv,0).rgb;
    let screen=uv-0.5;
    let vignette=1.0-0.86*dot(screen,screen);
    let linear=decode(c)+halo*0.49;
    let mapped=curve(positive(linear-0.002)*f.style.z*vignette);
    let colour=srgb(mapped)+vec3f((rand(q.position.xy)-0.5)*0.0061);
    return vec4f(colour,1);
}
