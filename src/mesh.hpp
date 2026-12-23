#pragma once
// Freestanding C++20. The buffers stay at fixed addresses for browser GPU uploads.
using U = unsigned;
using F = float;
constexpr F pi=3.14159265f, tau=2*pi;
constexpr F min(F a,F b){return a<b?a:b;}
constexpr F max(F a,F b){return a>b?a:b;}
F sat(F a){return min(1,max(0,a));}
F smooth(F a){a=sat(a);return a*a*(3-2*a);}
F sq(F a){return a*a;}
F root(F a){return __builtin_sqrtf(max(0,a));}
F absf(F a){return __builtin_fabsf(a);}
F frac(F a){return a-__builtin_floorf(a);}
// The clocks run for days. Take off whole cycles in 64 bits first, because a
// 32-bit clock moves on in visible steps after some hours.
F looped(double t,double period){return F(t-period*__builtin_floor(t/period));}
F angleAt(double t,F rate){return looped(t*rate,tau);}
F sn(F x){
    x=tau*(frac(x/tau+.5f)-.5f);
    x=max(-pi-x,min(pi-x,x));
    F t=x*x;
    return x*(1+t*(-.16666667f+t*(.008333333f+t*(-.0001984127f+t*(.00000275573f-t*.00000002505f)))));
}
F cs(F x){return sn(x+pi/2);}
struct V {
    F x=0,y=0,z=0;
    V operator+(V a)const{return {x+a.x,y+a.y,z+a.z};}
    V operator-(V a)const{return {x-a.x,y-a.y,z-a.z};}
    V operator*(F k)const{return {x*k,y*k,z*k};}
    V operator*(V a)const{return {x*a.x,y*a.y,z*a.z};}
};
constexpr V up{0,1,0}, right{1,0,0}, front{0,0,1};
F dot(V a,V b){return a.x*b.x+a.y*b.y+a.z*b.z;}
V cross(V a,V b){return {a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x};}
F len(V a){return root(dot(a,a));}
V unit(V a){return a*(1/max(.000001f,len(a)));}
constexpr F mix(F a,F b,F t){return a+(b-a)*t;}
V mix(V a,V b,F t){return a+(b-a)*t;}
V ring(F a){return {sn(a),0,cs(a)};}
V rgb(U c){return V{F(c>>16),F((c>>8)&255),F(c&255)}*(1.f/255);}
struct Space {
    V p={},x=right,y=up,z=front;
    V dir(V a)const{return x*a.x+y*a.y+z*a.z;}
    V operator()(F a,F b,F c)const{return p+x*a+y*b+z*c;}
};
Space yaw(V p,F a){return {p,ring(a+pi/2),up,ring(a)};}
Space axis(V p,V d){
    V y=unit(d), x=unit(cross(y,absf(y.z)>.96f?right:front));
    return {p,x,y,cross(x,y)};
}
// A moving tube needs the same radial reference in every frame. A ring
// can look identical after a rotation, but its vertex velocities cannot.
// A still tube that turns through the z axis needs one too. Without it the
// reference can flip there, which pinches the tube to a point.
Space anchored(V p,V d,V guide){
    if(dot(guide,guide)<.0001f)return axis(p,d);
    const V y=unit(d),x=unit(guide-y*dot(guide,y));
    return {p,x,y,cross(x,y)};
}
struct Random {
    U s;
    F operator()(){s^=s<<13;s^=s>>17;s^=s<<5;return (s>>8)*(1.f/16777216);}
    F operator()(F lo,F hi){return lo+(hi-lo)*(*this)();}
};
enum Material {MATTE,SOIL,STONE,BARK,LEAF,CLOTH,METAL,DARK,LIGHT,CRYSTAL,COAL,WATER,MOSS,CLIFF,LOG,SCORIA,PRISM,ACETATE,DERMIS,NAIL,LEATHER,PINE,BAUBLE,LAMP,RIBBON,PLUSH,WOOL,EYEBALL,IRIS,BEAK,ALLOY,BADGE,FEATHER};
struct Vertex {V p,n,c; F mat;};
struct Mesh {
    Vertex* v; U* i; U cap,ic, nv=0,ni=0;
    bool moving=false;
    void check(U n,U k){if(nv+n>cap||ni+k>ic)__builtin_trap();}
    void tri(U a,U b,U c){i[ni++]=a;i[ni++]=b;i[ni++]=c;}
    void quad(V a,V b,V c,V d,V col,Material m){
        check(4,6); U o=nv; V n=unit(cross(b-a,d-a));
        V points[]={a,b,c,d};
        for(V p: points)v[nv++]={p,n,col,F(m)};
        tri(o,o+1,o+2);tri(o,o+2,o+3);
    }
    void triangle(V a,V b,V c,V col,Material m){
        check(3,3); U o=nv; V n=unit(cross(b-a,c-a));
        V points[]={a,b,c};
        for(V p: points)v[nv++]={p,n,col,F(m)};
        tri(o,o+1,o+2);
    }
    // Every tube in an animated mesh must bring its reference, or its vertices
    // jump around the tube when it passes a certain angle.
    Space tube(V p,V d,V guide){
        if(moving&&dot(guide,guide)<.0001f)__builtin_trap();
        return anchored(p,d,guide);
    }
    template<class Pos> void surface(int w,int h,Pos point,V col,Material m,bool wrap=true){
        int stride=w+!wrap; check(stride*(h+1),w*h*6);
        U base=nv;
        for(int j=0;j<=h;j++)for(int k=0;k<stride;k++)
            v[nv++]={point(F(k)/w,F(j)/h),{},col,F(m)};
        for(int j=0;j<=h;j++)for(int k=0;k<stride;k++){
            U a=base+j*stride+k;
            U b=k==stride-1?(wrap?a-k:a):a+1;
            U l=k==0?(wrap?a+stride-1:a):a-1;
            V dx=v[b].p-v[l].p,dy=v[j==h?a:a+stride].p-v[j==0?a:a-stride].p;
            v[a].n=unit(cross(dx,dy));
            if(j<h&&k<w){tri(a,b,a+stride);tri(b,b+stride,a+stride);}
        }
    }
    void oval(Space s,V r,V c,Material m,int w=12,int h=8,F rag=0){
        surface(w,h,[&](F u,F v0){
            F a=tau*u,b=pi*(v0-.5f)*.998f;
            V d=ring(a)*cs(b)+up*sn(b);
            V offset=s.dir(d*r);
            if(rag==0)return s.p+offset;
            return s.p+offset*(1+rag*sn(d.z*5+d.x*7)*cs(d.y*7+d.x*3));
        },c,m);
    }
    void rod(V a,V b,F r,F t,V c,Material m,int w=8,V guide={}){
        Space s=tube(a,b-a,guide);
        surface(w,1,[&](F u,F v0){return mix(a,b,v0)+s.dir(ring(u*tau))*(r+(t-r)*v0);},c,m);
    }
    template<class Path> void wire(int n,Path p,F r,V c,Material m,int w=5,V guide={}){
        // Each row of surface() starts at u=0. All its vertices share one
        // path point and tangent, including the more expensive cloth seams.
        Space section;
        surface(w,n,[&](F u,F t){
            if(u==0)section=tube(p(t),p(t+.001f)-p(t-.001f),guide);
            return section.p+section.dir(ring(u*tau))*r;
        },c,m);
    }
    void box(Space s,V r,V c,Material m){
        V d[]={s.x*r.x,s.y*r.y,s.z*r.z};
        for(int a=0;a<3;a++)for(int sign=-1;sign<2;sign+=2){
            V p=s.p+d[a]*sign,x=d[(a+1)%3]*sign,y=d[(a+2)%3];
            quad(p-x-y,p+x-y,p+x+y,p-x+y,c,m);
        }
    }
};
template<U N,U K> struct Storage {
    Vertex v[N]; U i[K];
    Mesh mesh(bool moving=false){return {v,i,N,K,0,0,moving};}
};
