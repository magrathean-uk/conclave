@group(1) @binding(0) var inputColour:texture_2d<f32>;
@group(1) @binding(1) var history:texture_2d<f32>;
@group(1) @binding(2) var depth:texture_depth_2d;
@fragment fn resolve(q:Quad)->@location(0) vec4f{
    let pixel=1.0/f.screen.xy;
    let uv=q.uv;
    let pos=vec2i(q.position.xy);
    let z=textureLoad(depth,pos,0);
    let current=textureLoad(inputColour,pos,0).rgb;
    let encodedZ=log2(1.0+viewDepth(z))/6.5;
    // A cut must never read old history. A zero-weight blend alone can
    // preserve rounding differences on some Metal backends.
    if(f.last.z==0.0){return vec4f(current,encodedZ);}
    let p=worldPos(uv,z);
    let prev=(p-f.prevEye.xyz)*basis(f.prevAim.xyz-f.prevEye.xyz);
    let old=toUV(clip(prev,f.prevEye.w,f.last.xy));
    let prior=textureSampleLevel(history,linearClamp,old,0);
    let a=textureSampleLevel(inputColour,linearClamp,uv+vec2f(pixel.x,0),0).rgb;
    let b=textureSampleLevel(inputColour,linearClamp,uv-vec2f(pixel.x,0),0).rgb;
    let c=textureSampleLevel(inputColour,linearClamp,uv+vec2f(0,pixel.y),0).rgb;
    let d=textureSampleLevel(inputColour,linearClamp,uv-vec2f(0,pixel.y),0).rgb;
    let minimum=min(current,min(min(a,b),min(c,d)));
    let maximum=max(current,max(max(a,b),max(c,d)));
    let priorColour=clamp(prior.rgb,minimum-0.005,maximum+0.005);
    let error=abs(prior.a-log2(1.0+max(prev.z,0.0))/6.5);
    let reject=any(abs(old-0.5)>vec2f(0.5))||prev.z<nearZ;
    let confidence=(1.0-smoothstep(0.006,0.031,error))*(1.0-smoothstep(0.015,0.26,length(priorColour-current)));
    let historyWeight=select(f.last.z*confidence,0.0,reject);
    let colour=mix(current,priorColour,historyWeight);
    return vec4f(colour,encodedZ);
}
