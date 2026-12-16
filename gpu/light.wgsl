@group(1) @binding(0) var sunMap: texture_depth_2d;
@group(1) @binding(1) var compareDepth: sampler_comparison;
fn sunVisibility(p:vec3f)->f32{
    let q=moonClip(p);
    let uv=toUV(q);
    if(any(abs(uv-0.5)>vec2f(0.5))){return 0.42;}
    return textureSampleCompareLevel(sunMap,compareDepth,uv,q.z-0.00051);
}
fn canopy(p:vec3f)->f32{
    return mix(0.61,1.03,smoothstep(0.18,0.67,noise(p*0.115+vec3f(-f.aim.w*0.059,2.3,0))));
}
