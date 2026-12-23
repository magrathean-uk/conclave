@group(1) @binding(0) var sourceTexture:texture_2d<f32>;
// The glow keeps the width it has at 1080 lines as a share of the height. More
// lines take more taps instead of wider gaps, where bright points would be lost.
fn gauss(uv:vec2f,dir:vec2f,lines:f32,first:bool)->vec4f{
    let scale=lines/1080.0;
    let reach=i32(ceil(6.0*scale));
    var sum=vec3f(0);
    var total=0.0;
    for(var i=-reach;i<=reach;i++){
        let weight=exp(-0.079*sq(f32(i)/scale));
        var c=textureSampleLevel(sourceTexture,linearClamp,uv+dir*(f32(i)*3.6/lines),0).rgb;
        if(first){c=positive(c-0.235)*1.32;}
        sum+=c*weight;
        total+=weight;
    }
    return vec4f(sum/total,1);
}
@fragment fn horizontal(q:Quad)->@location(0) vec4f{
    // This pass reads the output, which can have more lines than the frame.
    return gauss(q.uv,vec2f(f.screen.y/f.screen.x,0),f32(textureDimensions(sourceTexture).y),true);
}
@fragment fn vertical(q:Quad)->@location(0) vec4f{
    return gauss(q.uv,vec2f(0,1),f.screen.y,false);
}
