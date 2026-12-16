layout(location=0) in vec3 position;
layout(location=1) in vec3 normal;
layout(location=2) in vec3 colour;
layout(location=3) in float type;
out vec3 pos,n,col;
flat out int kind;
uniform int face;
void main(){
    kind=int(type);
    n=normal;
    col=colour;
    pos=position;
    if(kind==4){
        float wind=sin(position.x*.88+position.z*.38+clockTime*1.35)+sin(clockTime*2.32+position.z*1.22)*.47;
        pos.x+=wind*(.012+.017*min(4.,position.y))*smoothstep(.06,.5,position.y);
    }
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
