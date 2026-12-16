in vec2 uv;
out vec4 frag;
uniform sampler2D source;
uniform vec2 delta;
uniform int first;
void main(){
    vec3 sum=vec3(0);
    for(int i=-6;i<=6;i++){
        float w=exp(-.083*float(i*i));
        vec3 c=texture(source,uv+delta*float(i)).rgb;
        if(first==1)c=max(vec3(0),c-.283)*1.39;
        sum+=c*w;
    }
    frag=vec4(sum*.163,1.);
}
