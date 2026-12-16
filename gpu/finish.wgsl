@group(1) @binding(0) var sourceTexture:texture_2d<f32>;
@group(1) @binding(1) var bloom:texture_2d<f32>;
@group(1) @binding(2) var depth:texture_depth_2d;
@group(1) @binding(3) var velocity:texture_2d<f32>;
@group(1) @binding(4) var material:texture_2d<u32>;
@group(1) @binding(5) var response:texture_2d<f32>;
@group(1) @binding(6) var firstSample:texture_2d<f32>;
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
        let pos=clamp(vec2i(uv*f.screen.xy),vec2i(0),vec2i(f.screen.xy)-1);
        let v=textureLoad(velocity,pos,0);
        let speed=v.xy*f.screen.xy+f.screen.zw-f.last.xy;
        let lengthPx=length(speed);
        if(v.w>.5&&lengthPx>1.0){
            let tag=f32(textureLoad(material,pos,0).a)/255.0;
            let keep=textureLoad(response,pos,0).a;
            // Hands have a separate material flag. Keep the eye highlights
            // intact even during a fast turn or a camera move.
            let gain=select(1.0,.16,abs(tag-.25)<.008);
            motion=speed*min(16.0/lengthPx,f.style.y)*keep*gain;
        }
    }
    let span=length(motion);
    if(radius<.56&&span<.63){return centre;}
    let count=select(6,12,f.style.w>0.0||radius>3.4||span>5.0);
    var sum=centre;
    var weight=1.0;
    for(var j=0;j<count;j++){
        let a=f32(j)*2.39996;
        let d=(f32(j)+0.5)/f32(count);
        let sampleUV=uv+(vec2f(cos(a),sin(a))*sqrt(d)*radius+motion*(d-.5))/f.screen.xy;
        let neighbour=textureSampleLevel(sourceTexture,linearClamp,sampleUV,0);
        let other=exp2(neighbour.w*6.5)-1.0;
        let depthWeight=1.0-smoothstep(.06,.2,abs(other-distance)/max(.45,distance));
        let defocus=select(.076,1.0,other>.75*distance||distance<focus);
        let w=mix(defocus,depthWeight,smoothstep(.55,1.85,span));
        sum+=neighbour.rgb*w;
        weight+=w;
    }
    return sum/weight;
}
@fragment fn grade(q:Quad)->@location(0) vec4f{
    let uv=q.uv;
    let px=1.0/vec2f(textureDimensions(sourceTexture));
    let depthPos=clamp(vec2i(uv*vec2f(textureDimensions(depth))),vec2i(0),vec2i(textureDimensions(depth))-1);
    let z=textureLoad(depth,depthPos,0);
    let centre=textureLoad(sourceTexture,vec2i(q.position.xy),0).rgb;
    var c=lensSample(uv,z,centre);
    let a=textureSampleLevel(sourceTexture,linearClamp,uv+vec2f(px.x,0),0).rgb;
    let b=textureSampleLevel(sourceTexture,linearClamp,uv-vec2f(px.x,0),0).rgb;
    let d=textureSampleLevel(sourceTexture,linearClamp,uv+vec2f(0,px.y),0).rgb;
    let e=textureSampleLevel(sourceTexture,linearClamp,uv-vec2f(0,px.y),0).rgb;
    let edge=max(length(a-b),length(d-e));
    let soften=select(0.24,0.093,f.last.z>0.01);
    c=mix(c,(centre*2.0+a+b+d+e)/6.0,soften*smoothstep(0.067,0.37,edge));
    let halo=textureSampleLevel(bloom,linearClamp,uv,0).rgb;
    let screen=uv-0.5;
    let vignette=1.0-0.86*dot(screen,screen);
    var linear=decode(c)+halo*0.49;
    // Two real shutter samples in the film. Resolve light before the SDR
    // response curve, so a moving spark keeps the same exposure.
    if(f.capture.x==1.0){return vec4f(encode(linear),1.0);}
    if(f.capture.x==2.0){
        linear=.5*(linear+decode(textureLoad(firstSample,vec2i(q.position.xy),0).rgb));
    }
    let mapped=curve(positive(linear-0.002)*f.style.z*vignette);
    let colour=srgb(mapped)+vec3f((rand(q.position.xy)-0.5)*0.0061);
    return vec4f(colour,1);
}
