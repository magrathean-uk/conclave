@group(1) @binding(0) var inputColour:texture_2d<f32>;
@group(1) @binding(1) var history:texture_2d<f32>;
@group(1) @binding(2) var depth:texture_depth_2d;
@group(1) @binding(3) var velocity:texture_2d<f32>;

@fragment fn resolve(q:Quad)->@location(0) vec4f{
    // Keep the history lattice at output resolution. A different subpixel
    // position each frame supplies the edges missing from the smaller input.
    let pixel=1.0/f.screen.xy;
    let uv=q.uv;
    let pos=clamp(vec2i(uv*f.screen.xy),vec2i(0),vec2i(f.screen.xy)-1);
    let z=textureLoad(depth,pos,0);
    let tap=textureSampleLevel(inputColour,linearClamp,uv,0);
    let current=tap.rgb;
    let encodedZ=log2(1.0+viewDepth(z))/6.5;
    if(f.last.z==0.0){return vec4f(current,encodedZ);}
    let velocityTap=textureLoad(velocity,pos,0);
    var motion=velocityTap.xy+(f.screen.zw-f.last.xy)*pixel;
    var previousDepth=velocityTap.z;
    if(velocityTap.w<.5){
        let p=worldPos(uv,z);
        let prev=(p-f.prevEye.xyz)*basis(f.prevAim.xyz-f.prevEye.xyz);
        motion=toUV(clip(prev,f.prevEye.w,f.screen.zw))-uv;
        previousDepth=prev.z;
    }
    let old=uv+motion;
    if(any(abs(old-.5)>vec2f(.5))||previousDepth<nearZ||tap.a<.015){
        return vec4f(current,encodedZ);
    }
    let prior=textureSampleLevel(history,linearClamp,old,0);
    let error=abs(prior.a-log2(1.0+previousDepth)/6.5);
    if(error>.017){return vec4f(current,encodedZ);}
    let a=textureSampleLevel(inputColour,linearClamp,uv+vec2f(pixel.x,0),0).rgb;
    let b=textureSampleLevel(inputColour,linearClamp,uv-vec2f(pixel.x,0),0).rgb;
    let c=textureSampleLevel(inputColour,linearClamp,uv+vec2f(0,pixel.y),0).rgb;
    let d=textureSampleLevel(inputColour,linearClamp,uv-vec2f(0,pixel.y),0).rgb;
    let lo=min(current,min(min(a,b),min(c,d)));
    let hi=max(current,max(max(a,b),max(c,d)));
    let priorColour=clamp(prior.rgb,lo-.003,hi+.003);
    let confidence=(1.0-smoothstep(.0035,.016,error))*
        (1.0-smoothstep(.025,.237,length(prior.rgb-current)));
    let scale=f.screen.y/f32(textureDimensions(history).y);
    let reconstructed=clamp(current+(1.0-scale)*.62*(current-.25*(a+b+c+d)),lo,hi);
    let motionPixels=length(motion*f.screen.xy);
    let confidenceMoving=1-.39*smoothstep(.6,15.0,motionPixels);
    let weight=f.last.z*confidence*tap.a*confidenceMoving;
    return vec4f(mix(reconstructed,priorColour,weight),encodedZ);
}
