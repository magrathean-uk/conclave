in vec2 uv;
out vec4 frag;
uniform sampler2D source,bloom;
vec3 curve(vec3 c){
    return clamp(c*(2.51*c+.03)/(c*(2.43*c+.59)+.14),0.,1.);
}
void main(){
    vec3 c=texture(source,uv).rgb;
    vec2 px=1./resolution;
    vec3 a=texture(source,uv+vec2(px.x,0)).rgb;
    vec3 b=texture(source,uv-vec2(px.x,0)).rgb;
    vec3 d=texture(source,uv+vec2(0,px.y)).rgb;
    vec3 e=texture(source,uv-vec2(0,px.y)).rgb;
    float edge=max(length(a-b),length(d-e));
    c=mix(c,(a+b+d+e+c*2.)/6.,.73*smoothstep(.053,.4,edge));
    vec3 halo=texture(bloom,uv).rgb;
    vec2 q=uv-.5;
    c=decode(c)+halo*.49;
    c*=1.-.92*dot(q,q);
    c=pow(curve(max(c-.002,vec3(0.))*.84),vec3(.47));
    c+=.012*(hash(gl_FragCoord.xy)-.5);
    frag=vec4(c,1);
}
