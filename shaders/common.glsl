precision highp float;
precision highp sampler2D;
precision highp sampler3D;
precision highp sampler2DShadow;
precision highp samplerCubeShadow;
uniform vec3 eye, target, orb[5], tint[5];
uniform float clockTime, lens, pulse, blaze;
uniform vec2 resolution;
uniform sampler2DShadow shadows;
uniform sampler3D cloud;
const float nearZ=.045, farZ=82.;
const vec3 moon=vec3(-.423,.378,-.823);
const vec3 fireColour=vec3(1.,.286,.058);
const vec3 fire=vec3(0,.59,0);
vec3 sourcePos(){
    return fire+vec3(sin(9.*clockTime)*.055,blaze*.124,cos(clockTime*7.)*.04);
}
const float candleNear=.054,candleFar=9.;
float fireZ(float w){
    return (w*(candleFar+candleNear)-2.*candleFar*candleNear)/(candleFar-candleNear);
}
float sat(float a){return clamp(a,0.,1.);}
float sq(float a){return a*a;}
float hash(vec2 p){
    vec3 q=fract(p.xyx*.1031);
    q+=dot(q,q.yzx+33.33);
    return fract((q.x+q.y)*q.z);
}
float noise3(vec3 p){return texture(cloud,p/48.).r;}
vec3 sceneGust(vec3 p,float t){
    float phase=dot(p.xz,vec2(.31,.19))-t*.72;
    float envelope=.5+.5*sin(phase+.55*sin(phase*.37+1.4));
    float variation=.5+.5*sin(dot(p.xz,vec2(-.17,.29))-t*.43+2.1);
    return vec3(.35,0.,.12)*(.38+.82*envelope*variation)+vec3(.13,0.,.08)*sin(phase*1.7+variation);
}
mat3 basis(vec3 forward){
    vec3 x=normalize(cross(forward,abs(forward.y)>.99999?vec3(0,0,1):vec3(0,1,0)));
    return mat3(x,cross(x,forward),forward);
}
vec4 project(vec3 p){
    vec3 q=(p-eye)*basis(normalize(target-eye));
    return vec4(q.xy/(lens*.5*vec2(resolution.x/resolution.y,1)),
      (q.z*(farZ+nearZ)-2.*farZ*nearZ)/(farZ-nearZ),q.z);
}
vec3 shadowCoord(vec3 p){
    vec3 q=p*basis(-normalize(moon));
    return q/vec3(13.,13.,32.);
}
float visibility(vec3 p){
    vec3 q=shadowCoord(p)*.5+.5;
    float lit=texture(shadows,q-vec3(0,0,.001));
    return any(greaterThan(abs(q.xy-.5),vec2(.5)))?.42:lit;
}
vec3 encode(vec3 c){return sqrt(max(c,vec3(0))*.125);}
vec3 decode(vec3 c){return c*c*8.;}
