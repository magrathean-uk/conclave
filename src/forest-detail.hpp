#pragma once
#include "mesh.hpp"
namespace wood {
// Tangled roots, bark chips and fallen leaves break up the wet soil between
// grass clumps. Skip the dolly track and the five actor footprints.
void litter(Mesh& m,Random& r){
    for(int j=0;j<2700;j++){
        F a=tau*r(),d=r(1.02f,7.7f);
        V p=clearPath(ground(ring(a)*d),.061f)+up*.003f;
        if(d<2.65f&&(r()<.72f||absf(d-1.54f)<.106f))continue;
        Space s=yaw(p,r()*tau);
        if(j%4==0){
            V end=ground(s(r(.01f,.11f),0,r(.11f,.33f)))+up*r(0,.015f);
            m.rod(p,end,.009f,.004f,rgb(0x71553e),BARK,4);
            m.rod(mix(p,end,.69f),end+s.x*.057f,.006f,.001f,rgb(0x654c35),BARK,3);
        }else{
            V col=rgb(j%3?0x997043:0x786334)*r(.5f,1.16f);
            F w=r(.006f,.032f),l=w*r(2,4);
            for(int k=-1;k<=1;k+=2)
                m.quad(p,s(k*w,.007f,l*.34f),s(k*w*.68f,.002f,l*.76f),s(0,.009f,l),col,LEAF);
        }
    }
    for(int j=0;j<94;j++){
        F a=r()*tau,d=r(4.1f,11.4f);
        V p=ground(ring(a)*d);
        auto root=[&](F f){
            V v=p+ring(a+.35f*sn(3*f+j))*(.68f*f);
            return ground(v)+up*(.065f*sn(4.6f*f)+.031f);
        };
        V c=rgb(0x5f4834)*r(.65f,1.24f);
        m.wire(9,root,.039f,c,BARK,5,up);
        for(int k=0;k<8;k++){
            V v=root(r());
            m.oval({v+up*.028f},{.068f,.032f,.055f},rgb(0x57602a)*r(.6f,1.21f),MOSS,6,4,.29f);
        }
    }
}
// Tapered broken pinnacles, crockets, ribbed mouldings and creeping ivy.
void tracery(Mesh& m,Random& r,Space s){
    V stone=rgb(0x9a9386);
    for(int side=-1;side<=1;side+=2){
        F x=side*1.68f;
        for(int k=0;k<5;k++){
            F y=6.4f+.33f*k,r0=.42f-.072f*k;
            m.rod(s(x,y,-.42f),s(x,y+.077f,-.42f),r0*1.21f,r0*1.29f,stone,STONE,8);
            for(int q=0;q<4;q++){
                V p=s(x,y,-.42f)+s.dir(ring(q*pi*.5f))*(r0*1.17f);
                m.rod(p,p+up*.242f,.067f,.007f,stone,STONE,5);
            }
        }
        for(int j=0;j<4;j++){
            F w=1.18f+j*.077f;
            m.wire(22,[&](F t){
                F a=t*1.18f;
                return s(side*((w+.92f)*cs(a)-.92f),4.33f+(w+.92f)*sn(a),.42f+.03f*j);
            },.041f,stone,STONE,7);
        }
    }
    for(int i=0;i<58;i++){
        F x=(i%2?1:-1)*r(1.24f,1.98f);
        if(i%3==1)x=(i%2?1:-1)*r(4.59f,5.f);
        F y=r(.68f,absf(x)>3?2.f:4.55f);
        auto trail=[&](F t){
            return s(x+.15f*sn(5*t+i)+.035f*cs(t*17+i),y-1.4f*t,.54f+.063f*sn(4*t+i));
        };
        m.wire(12,trail,.009f,rgb(0x524432),BARK,4);
        for(int j=0;j<22;j++){
            V a=trail(j/22.f);
            V d=s.x*((j%2?1:-1)*r(.04f,.116f))-up*r(.045f,.119f)+s.z*.044f;
            V n=unit(cross(d,s.z))*r(.024f,.068f);
            m.quad(a,a+d*.34f+n,a+d,a+d*.42f-n,rgb(0x68824a)*r(.7f,1.13f),LEAF);
        }
    }
    for(int i=0;i<148;i++){
        V p=ground(s(r(-5.5f,5.5f),0,r(-1.1f,1.24f)));
        m.oval({p+up*.22f},{.24f,.14f,.22f},rgb(0x515e2d)*r(.54f,1.23f),MOSS,8,6,.25f);
    }
}
void mountains(Mesh& m){
    m.surface(384,21,[&](F u,F v){
        F a=u*tau;
        F ridge=11+5.7f*sn(7*a)+2.3f*sn(19*a+1)+1.63f*cs(34*a)+.88f*sn(95*a);
        F flank=32+v*18+2.1f*sn(26*a+v)+sn(85*a+6*v)+.65f*sn(150*a+17*v);
        return ring(a)*flank+up*(-1+v*(ridge+1));
    },rgb(0x808996),CLIFF);
}
}
