out vec3 colour;
out float fly;
void main(){
    float i=float(gl_VertexID);
    vec3 s=vec3(hash(vec2(i,22.)),hash(vec2(i,13.)),hash(vec2(i,7.)));
    float a=s.x*6.283;
    float t=fract(s.y+clockTime*(.19+s.z*.33));
    vec3 pos;
    float size;
    fly=0.;
    if(i<186.){
        pos=vec3(cos(a),0,sin(a))*(.17+t*.52)*(.3+s.z)+vec3(.25*t+.09*sin(t*12.+a),.14+t*(1.2+s.z*1.47),.093*sin(8.*t+s.x*5.));
        pos+=sceneGust(pos,clockTime)*t*t*.38;
        colour=vec3(1.,.51,.13)*sin(3.14159*t);
        size=.008+s.z*.021;
    }else if(i<426.){
        int id=(gl_VertexID-186)%5;
        float b=a+clockTime*(.71+s.z*1.84);
        pos=orb[id]+vec3(cos(b),sin(2.*b+a)*.72,sin(b))*(.106+.17*t);
        colour=tint[id]*sin(t*3.14159)*.77;
        size=.009+s.z*.011;
    }else if(i>=1050.){
        // Each constellation follows a curved path from the palm to the hearth.
        int id=(gl_VertexID-1050)%5;
        float strength=smoothstep(.09+.032*float(id),.81,pulse);
        float u=fract(s.y+clockTime*(.37+.23*s.z));
        float spread=sin(u*3.14159265);
        float b=u*11.3+float(id)*1.2566-clockTime*3.;
        vec3 dst=vec3(.17*cos(b),.87+.12*pulse,.17*sin(b));
        pos=mix(orb[id],dst,u);
        vec3 side=normalize(cross(orb[id]-dst,vec3(0,1,0)));
        float curl=b*1.6+a*.19;
        pos+=spread*(vec3(0,.22+.10*sin(curl),0)+side*(.16*cos(curl)+.047*s.x));
        pos+=vec3(sin(a),cos(a),cos(a*2.))*.065*s.z;
        colour=mix(tint[id],vec3(1.,.67,.26),u*u)*strength*spread*(.42+.56*s.z);
        size=(.008+.023*s.z)*strength;
        fly=1.;
    }else{
        float b=clockTime*.37+a;
        pos=vec3(cos(a),0,sin(a))*(2.75+s.z*10.)+vec3(.48*sin(b*1.14),s.y*4.+.29*cos(b),.54*cos(b));
        colour=mix(vec3(.97,.71,.26),vec3(.37,.85,.91),s.y)*(.39+.34*sin(b*2.31+s.z*10.));
        size=.031+s.z*.057;
        fly=1.;
    }
    gl_Position=project(pos);
    gl_PointSize=clamp(size*resolution.y/(lens*max(.01,gl_Position.w)),1.4,37.);
}
