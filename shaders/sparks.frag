in vec3 colour;
in float fly;
out vec4 frag;
void main(){
    vec2 p=gl_PointCoord*2.-1.;
    p.x*=mix(1.65,1.,fly);
    float r=dot(p,p);
    frag=vec4(colour*(exp(-r*15.)+.182*exp(-r*2.9)),1);
}
