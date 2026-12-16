@group(1) @binding(0) var sourceTexture:texture_2d<f32>;
fn gauss(uv:vec2f,dir:vec2f,first:bool)->vec4f{
    var sum=vec3f(0);
    for(var i=-6;i<=6;i++){
        let weight=exp(-0.079*f32(i*i));
        var c=textureSampleLevel(sourceTexture,linearClamp,uv+dir*f32(i),0).rgb;
        if(first){c=positive(c-0.235)*1.32;}
        sum+=c*weight;
    }
    return vec4f(sum*0.1599,1);
}
@fragment fn horizontal(q:Quad)->@location(0) vec4f{
    return gauss(q.uv,vec2f(3.6/f.screen.x,0),true);
}
@fragment fn vertical(q:Quad)->@location(0) vec4f{
    return gauss(q.uv,vec2f(0,3.6/f.screen.y),false);
}
