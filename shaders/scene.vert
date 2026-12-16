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
        vec2 corner=vec2((abs(live.x+.007)-.022)/.014,(live.y-.204)/.014);
        float pull=exp(-dot(corner,corner))*mood.w;
        live.x+=sign(live.x+.007)*pull*.00316;
        live.y+=pull*.0068;
    }
    if(vertex.w>.025&&vertex.w<.08){
        live.y+=texcoord.x*mood.z*mix(vertex.w>.055?.79:.21,.4,mood.x);
    }
    pos=vec4(live,1.)*skin;
    n=vec4(normal.xyz,0.)*skin;
    col=vec3(texcoord,vertex.w);
    kind=17;
#else
    kind=int(type);
    n=normal;
    col=colour;
    pos=position;
    if(kind==4){
        float wind=sin(position.x*.88+position.z*.38+clockTime*1.35)+sin(clockTime*2.32+position.z*1.22)*.47;
        pos.x+=wind*(.012+.017*min(4.,position.y))*smoothstep(.06,.5,position.y);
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
