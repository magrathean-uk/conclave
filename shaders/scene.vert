#ifdef SKIN
layout(location=0) in vec4 vertex;
layout(location=1) in vec4 normal;
layout(location=2) in vec2 texcoord;
layout(location=3) in uvec4 bones;
layout(location=4) in vec4 weights;
layout(location=5) in vec4 detail;
layout(std140) uniform Palette {mat3x4 joint[210];vec4 expression[5];};
out vec4 layer;
out vec3 garment;
flat out vec3 gaze;
flat out int actor;
#else
layout(location=0) in vec3 position;
layout(location=1) in vec3 normal;
layout(location=2) in vec3 colour;
layout(location=3) in float type;
layout(location=4) in vec3 rest;
out vec3 grain;
#endif
out vec3 pos,n,col;
flat out int kind;
uniform int face;
void main(){
#ifdef SKIN
    mat3x4 skin=joint[bones.x]*weights.x+joint[bones.y]*weights.y+
                joint[bones.z]*weights.z+joint[bones.w]*weights.w;
    garment=vertex.xyz;
    actor=bones.x>=205u?int(bones.x)-205:int(bones.x>=53u)+int(bones.x>=76u)+int(bones.x>=99u)+int(bones.x>=152u);
    vec4 mood=expression[actor];
    gaze=mood.yzw;
    layer=vec4(detail.xy,normal.w,vertex.w);
    vec3 live=vertex.xyz+vec3(0.,detail.zw)*(mood.x/64.);
    if(mood.w>0.&&vertex.w>.08&&live.z>.056){
        float side=sign(live.x+.0073);
        vec2 region=vec2(abs(live.x+.0073),live.y);
        vec2 corner=(region-vec2(.034,.177))/vec2(.019,.015);
        vec2 cheek=(region-vec2(.044,.207))/vec2(.022,.023);
        float pull=exp(-dot(corner,corner))*mood.w*(1.+.127*side);
        float lift=exp(-dot(cheek,cheek))*mood.w;
        live.x+=side*pull*.00265;
        live.y+=pull*.0069+lift*.00245;
        live.z+=lift*.00168;
    }
    if(vertex.w>.025&&vertex.w<.08){
        float follow=vertex.w>.055?.79:.21;
        live.y+=texcoord.x*(mood.z*mix(follow,.4,mood.x)+(.001-.00138*follow)*mood.w*(1.-mood.x));
    }
    pos=vec4(live,1.)*skin;
    n=vec4(normal.xyz,0.)*skin;
    col=vec3(texcoord,vertex.w);
    kind=ACETATE;
#else
    kind=int(type);
    n=normal;
    col=colour;
    pos=position;
    grain=rest;
    float treeDistance=min(length(position.xz-vec2(-4.19,-3.28)),length(position.xz-vec2(4.48,-3.95)));
    float tree=(1.-smoothstep(1.18,1.40,treeDistance))*smoothstep(.12,.55,position.y)*(1.-smoothstep(3.65,3.95,position.y));
    bool firPart=kind==BARK||kind==PINE||kind==BAUBLE||kind==LAMP||kind==METAL;
    if(kind==LEAF || (firPart && tree>0.)){
        // Leaves bring their own flexibility, which is zero where they are attached.
        float weight=kind==LEAF?fract(type)*4.:smoothstep(.025,.65,position.y)*min(4.,position.y);
        vec3 gust=sceneGust(position,clockTime);
        float flutter=sin(dot(position.xz,vec2(2.8,3.1))+clockTime*3.3)*.006*weight*(1.-tree);
        pos+=(gust*(.025*weight)+vec3(flutter,-dot(gust,gust)*.004*weight,flutter*.6))*(kind==LEAF?1.:tree);
    }
#endif
#ifdef CANDLE
    vec3 d=pos-sourcePos();
    // Cube map convention, in +X, -X, +Y, -Y, +Z, -Z order.
    vec3 q=face==0?vec3(-d.z,-d.y,d.x):face==1?vec3(d.z,-d.y,-d.x):
           face==2?vec3(d.x,d.z,d.y):face==3?vec3(d.x,-d.z,-d.y):
           face==4?vec3(d.x,-d.y,d.z):vec3(-d.x,-d.y,-d.z);
    gl_Position=vec4(q.xy,fireZ(q.z),q.z);
#elif defined(SHADOW)
    gl_Position=vec4(shadowCoord(pos),1.);
#else
    gl_Position=project(pos);
#endif
}
