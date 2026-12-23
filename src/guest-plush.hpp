#pragma once
#include "guest-motion.hpp"

namespace guest {
const V black=rgb(0x1d2029),fleece=rgb(0xe9d7c3),red=rgb(0xb60e21);
const V amber=rgb(0xe27713),toast=rgb(0xb5530b);

F whitePatch(V d,bool head){
    if(!head){
        F bib=d.z-.27f-.35f*d.y-.164f*sq(d.x);
        return max(smooth((bib+.03f)*18),smooth((-.35f-d.y+.13f*d.z)*16));
    }
    F cheek=sq((absf(d.x)-.355f)/.466f)+sq((d.y+.084f)/.613f);
    F chin=sq(d.x/.735f)+sq((d.y+.459f)/.468f);
    F bridge=smooth((absf(d.x)-.037f+.72f*max(0,-d.y))/.092f);
    return smooth((d.z-.123f)*6.f)*smooth((1.061f-min(cheek,chin))*8.65f)*bridge;
}
V shape(V d,bool head){
    V r=head?V{.173f,.161f,.157f}:V{.179f,.172f,.154f};
    F breadth=head?1-.057f*d.y:1-.151f*d.y;
    return d*r*V{breadth,1,breadth};
}
V direction(F u,F v){
    F h=pi*(v-.5f)*.999f;
    return ring((u-.5f)*tau)*cs(h)+up*sn(h);
}
void pile(Mesh& m,bool head){
    int w=head?104:66,h=head?65:39;
    U start=m.nv;
    m.surface(w,h,[&](F u,F v){
        return shape(direction(u,v),head);
    },{},PLUSH,false);
    for(U i=start;i<m.nv;i++){
        int k=i-start;
        F u=F(k%(w+1))/w,v=F(k/(w+1))/h;
        V d=direction(u,v);
        m.v[i].c={u,v,whitePatch(d,head)};
        // Remove the seam from the normals at the duplicate meridian.
        m.v[i].n=unit(d*V{.926f,1,1.02f});
    }
}
void strands(Mesh& m,bool head){
    // Short, curled guard hairs break the silhouette. The same seed and
    // strand count keep the pile anchored to the head as it turns.
    int count=head?9600:6100;
    Random rnd{head?843671U:1984281U};
    m.check(count*3,count*3);
    for(int i=0;i<count;i++){
        F y=2.f*(F(i)+.5f)/count-1;
        F a=i*2.39996323f;
        V t=ring(a+pi*.5f),v=ring(a)*root(1-y*y)+up*y;
        V p=shape(v,head);
        F cover=whitePatch(v,head);
        F width=rnd(.00037f,.00102f);
        F size=rnd(.0021f,.0068f)*(head&&v.z>.62f?.69f:1.f);
        V flat=t*width,down=cross(t,v);
        V tip=p+v*size+down*(size*rnd(.18f,.79f))+flat*rnd(-2.4f,2.4f);
        V col=mix(black,fleece,cover)*rnd(.78f,1.116f);
        U first=m.nv;
        m.v[m.nv++]={p-flat-v*.0004f,v,col*.76f,F(FEATHER)};
        m.v[m.nv++]={p+flat-v*.0004f,v,col*.74f,F(FEATHER)};
        m.v[m.nv++]={tip,unit(v+down*.37f),col,F(FEATHER)};
        m.tri(first,first+1,first+2);
    }
}
// The pile and the guard hairs keep their shape. Build each part once in its own
// space. After that only turn it, because its colours and indices stay in the mesh.
struct Fur {V p,n;} fur[56710];
struct Part {U first,vertices,indices;} parts[4];
void coat(Mesh& m,const Space& s,bool hairs,bool head){
    Part& part=parts[hairs*2+head];
    const U start=m.nv;
    if(!part.vertices){
        static U used=0;
        const U index=m.ni;
        if(hairs)strands(m,head);else pile(m,head);
        part={used,m.nv-start,m.ni-index};
        used+=part.vertices;
        if(used>sizeof(fur)/sizeof(Fur))__builtin_trap();
        for(U i=0;i<part.vertices;i++)fur[part.first+i]={m.v[start+i].p,m.v[start+i].n};
    }else{m.nv+=part.vertices;m.ni+=part.indices;}
    for(U i=0;i<part.vertices;i++){
        const Fur& hair=fur[part.first+i];
        m.v[start+i].p=s.p+s.dir(hair.p);
        m.v[start+i].n=s.dir(hair.n);
    }
}
void face(Mesh& m,const Pose& a,double time){
    const F t=F(time);
    const auto& h=a.skull;
    F tired=1-smooth((t-5.61f)/1.165f);
    F gaze=.116f*sn(t*2.89f)-.53f*hold(t,13.12f,13.44f,14.4f,14.7f)+.16f*a.walk;
    F pitch=.148f*tired-.231f*a.look+.224f*a.ride-.276f*hold(t,15.79f,16.06f,17,17.5f);
    gaze=mix(gaze,.055f*sn(angleAt(time,1.02f)),a.resting)-.29f*a.glance;
    pitch+=.091f*a.glance;
    const F eyeR=.0415f;
    for(int k=-1;k<=1;k+=2){
        F centre=.064f*k;
        V eyePos={centre,.0105f,.1241f};
        Space base=local(h,eyePos,.227f*k);
        Space eye=local(h,eyePos,.069f*k+gaze,pitch);
        m.oval(local(base,{0,0,-.009f}),{.044f,.044f,.0391f},rgb(0x745040),MATTE,33,18);
        m.oval(base,{eyeR,eyeR,eyeR},rgb(0xe3dcd7),EYEBALL,32,21);
        auto disc=[&](F radius,F z,V colour,Material material){
            Space plane=eye;plane.p=eye(0,0,z);
            m.oval(plane,{radius,radius,.0066f},colour,material,30,13);
        };
        disc(.0247f,.0358f,rgb(0x241317),IRIS);
        disc(.0227f,.0363f,rgb(0x583220),IRIS);
        disc(.0175f,.0377f,rgb(0x0f080b),IRIS);
        m.oval({eye(-.0079f,.0107f,.042f)},{.00381f,.00348f,.0026f},{.683f,.696f,.622f},LAMP,8,6);
        m.oval({eye(.005f,.0065f,.0435f)},{.00138f,.00138f,.00138f},winter::ivory,LAMP,7,5);
        // Spherical lids slide over the iris and highlights. Raise the inner
        // brow before he warms up, then soften into a smile on the shoulder.
        auto point=[&](F u,F v,bool upper,F r){
            F angle=(u-.5f)*3.42f;
            F arch=cs(angle);
            F slope=.029f*sn(angleAt(time,1.35f)+k);
            F roll=-k*sn(angle)*(.084f+.395f*tired-.14f*a.smile);
            F top=.363f+.718f*arch+roll+.132f*a.look+slope;
            F low=-.13f-.94f*arch+.195f*a.smile;
            F shut=-.128f+.162f*arch;
            F edge=(upper?top:low)*(1-a.blink)+shut*a.blink;
            F lat=edge*(1-v)+(upper?1.73f:-1.74f)*v;
            return base(r*cs(lat)*sn(angle),r*sn(lat),r*cs(lat)*cs(angle));
        };
        for(int side=0;side<2;side++){
            bool top=side==1;
            m.surface(26,7,[&](F u,F v){return point(u,v,top,.0469f);},fleece,FEATHER,false);
            m.wire(24,[&](F u){return point(u,0,top,.0471f);},top?.00256f:.00136f,
                top?rgb(0x553b32):rgb(0xb5977d),MATTE,6,base.y);
            if(top)m.wire(24,[&](F u){return point(.095f+.81f*u,.079f,true,.0483f);},.0051f,fleece,FEATHER,7,base.y);
        }
    }
    const F worried=tired*(.014f+.0032f*sn(t*18));
    F open=worried+.0081f*a.smile+.0106f*a.look+.0099f*a.leap;
    Space bill=local(h,{0,-.043f,.141f});
    m.surface(32,14,[&](F u,F v){
        // Collapse the mouth to a dark rounded tip so the two sides meet
        // without a pinhole when the beak opens directly towards the camera.
        F width=.0481f*root(1-sq(v));
        F x=sn(u*tau);
        return bill(x*width,-v*.011f+open*(.112f+.985f*v)*cs(u*tau)*root(1-sq(sq(sq(v))))+(.009f*a.smile-.005f*tired)*x*x*(1-v*v),
            .064f*v);
    },rgb(0x2e0c0e),MATTE);
    for(int b=0;b<2;b++){
        F side=b?1:-1;
        U start=m.nv;
        m.surface(36,12,[&](F u,F v){
            F arc=tau*u,qs=sn(arc),cs1=cs(arc);
            F wide=.055f*root(1-sq(v*.9998f))*(.997f+.12f*sn(pi*v));
            F x=wide*qs;
            F curve=cs1>0?cs1:-.042f*cs1*cs1;
            F beak=(b?.049f:.024f)*curve*root(1-sq(v*.996f))*(1-.51f*v);
            F lift=(.009f*a.smile-.005f*tired)*sq(qs)*(1-v*v);
            return bill(x,lift+side*(beak+open*v)-.013f*v,(b?.073f:.067f)*v);
        },b?amber:rgb(0xda6c16),BEAK);
        for(U i=start;i<m.nv;i++)m.v[i].c=m.v[i].c*(.78f+.23f*F((i-start)/36)/12);
    }
    // Fresh snow clings to the top of the crown and to its outer edge. There is
    // only as much of it as on the ground.
    Random r{493112};
    for(int j=0;j<123;j++){
        F angle=tau*r(),v=r(.06f,.604f);
        V d=ring(angle)*sn(v)+up*cs(v);
        V p=h.p+h.dir(shape(d,true)+d*r(.0006f,.0049f));
        F size=r(.0013f,.0056f)*(1-.72f*ramp(t,6,9))*flakes;
        m.oval({p},{size*1.23f,size*.73f,size},rgb(0xe6f0f7),FEATHER,5,3,.19f);
    }
}
}
