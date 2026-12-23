in vec2 uv;
out vec4 frag;
uniform sampler2D source;
uniform vec2 delta;
uniform int first;
void main(){
    // The glow keeps the width it has at 1080 lines as a share of the height.
    // More lines take more taps, not wider gaps where bright points would be lost.
    float scale=resolution.y/1080.,total=0.;
    int reach=int(ceil(6.*scale));
    vec3 sum=vec3(0);
    for(int i=-reach;i<=reach;i++){
        float w=exp(-.083*sq(float(i)/scale));
        vec3 c=texture(source,uv+delta*float(i)).rgb;
        if(first==1)c=max(vec3(0),c-.283)*1.39;
        sum+=c*w;
        total+=w;
    }
    frag=vec4(sum/total,1.);
}
