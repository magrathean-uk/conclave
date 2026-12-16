#pragma once
#include "costume.hpp"
namespace attire {
F breeze=1;
// The shoulder yoke follows the chest. The farther the cloth hangs from
// its pins, the more it hangs vertically and responds to the wind.
void mantle(Mesh& m,int id,F t,F pulse,V glow,V feet,F turn){
    Finish f=tailoring(id);
    const auto& who=ensemble::motion.people[id];
    const Space& s=ensemble::global[who.first+3];
    const F h=who.scale;
    const Space base=yaw(feet,turn);
    const bool silk=id==1||id==3;
    const bool tall=id==2||id==0;
    const F wave=1.28f*t+id*2.1f;
    constexpr F length[]={1.305f,1.258f,1.364f,1.196f,1.345f};
    constexpr F fronts[]={.206f,.19f,.204f,.183f,.207f};
    const F chest=fronts[id];
    const V braid=f.trim*.77f;
    // Cloth UVs are sewn into the undeformed panels. A second copy of the
    // seam column keeps the brocade continuous when the mantle turns.
    auto panel=[&](int nx,int ny,auto evaluate,Material finish){
        U start=m.nv;
        m.surface(nx,ny,evaluate,{},finish,false);
        for(U i=start;i<m.nv;i++){
            U k=i-start;
            m.v[i].c={F(k%(nx+1))/nx,F(k/(nx+1))/ny,F(id)};
        }
    };
    // Folded cloak with the outer corners brought around the shoulder.
    auto fall=[&](F u,F v){
        F x=2*u-1;
        F angle=x*(1.43f+.35f*v);
        F fold=sn((id==4?9:7)*pi*x+.71f*sn(v*5+1.7f*x)+.89f*cs(12*x+v*4));
        F flute=.020f*fold+.0075f*sn(13*pi*x+v*3.95f);
        F gust=sn(wave-3.63f*v+1.2f*x)*.048f+.018f*cs(2.2f*wave+1.69f*x-5*v);
        F rad=.302f+.135f*v+flute*(.62f+.69f*v);
        F depth=.157f+.114f*v+.084f*v*v+flute;
        V shoulder=s(rad*sn(angle),.312f-.056f*x*x,-depth*cs(angle)+.004f);
        V hem=base.p+base.dir({h*rad*sn(angle),shoulder.y-feet.y,-(.117f+depth*cs(angle))*h});
        V p=mix(shoulder,hem,smooth(v*1.37f));
        F rise=.138f*x*x+.013f*cs(7*pi*x)+.085f*sn(id*1.54f)*x;
        F sweep=(.047f+.067f*pulse+gust*breeze)*v*v;
        p.y-=(length[id]-rise)*v*h;
        p=p-base.z*(sweep+.044f*v)+base.x*(breeze*gust*v*.79f);
        p.y=max(.032f,p.y);
        return p;
    };
    panel(80,21,fall,CAPE);
    for(int side=0;side<2;side++){
        m.wire(30,[&](F v){return fall(side,v);},.0061f,braid,METAL,5);
        m.wire(30,[&](F v){return fall(.021f+side*.958f,v);},.0021f,f.trim,METAL,4);
    }
    m.wire(88,[&](F u){return fall(u,.973f);},.0042f,braid,METAL,4);
    m.wire(88,[&](F u){return fall(u,.989f);},.0019f,f.trim,METAL,4);

    // Bias-cut mantle. The wing on Sam and Dario's left shoulder hangs
    // lower. The other three have an even, more structured cut.
    auto yoke=[&](F u,F v){
        F a=tau*u,x=sn(a),z=cs(a);
        F front=max(0,z);
        F pleats=sn((id==4?14.f:19.f)*a+.32f*sn(9*a+2*v));
        F drape=(id==4?.065f:id==3?-.054f:.012f)*x*v*v;
        F w=.111f+.206f*(v+.108f*sn(v*pi))+.012f*v*pleats;
        F neck=.014f+.012f*front;
        F y=.410f-.070f*v-.112f*v*v*v-.077f*sq(front)-drape;
        y+=.012f*sn(a*8+1.23f)*v+.0048f*cs(27*a+v*6)*v;
        y+=.008f*pleats*v+.011f*sn(a*3+v*1.5f)*v;
        F r=.108f+.056f*sn(1.58f*v)+(chest-.146f)*front+.009f*pleats*v;
        r+=front*(.008f*sn(18*v+3*x+.7f*id)+.022f*sn(4*a+v*2+id)*v);
        F point=id==0?.067f*sq(sq(front))*v*v:0.f;
        return s(w*x,y-point,r*z+neck);
    };
    auto neckSeam=[&](F u){
        F front=max(0,cs(tau*u));
        return .294f+.19f*front+.056f*sn(tau*2*u+id)+.097f*(id==3||id==4?1.f:0.f);
    };
    panel(112,18,[&](F u,F v){F seam=neckSeam(u);return yoke(u,seam+(1-seam)*v);},BROCADE);
    m.wire(92,[&](F u){return yoke(u,1);},.007f,braid,METAL,6);
    m.wire(92,[&](F u){return yoke(u,.946f);},.0025f,f.trim,METAL,4);

    // One closed, rolled collar. The lower seam follows the actual yoke
    // surface and the upper one turns back inside the jacket. This keeps
    // the lining continuous over the shoulders in profile and close-ups.
    auto collar=[&](F u,F v){
        F a=tau*u,x=sn(a),z=cs(a);
        F front=max(0,z),back=max(0,-z);
        F high=tall?.051f:id==4?.032f:.016f;
        F height=.423f-.047f*front+high*back+.006f*sn(3*a+id);
        F w=.105f+high*(1.03f-front*.94f);
        F r=.116f+high*back+.025f*front;
        V roll=s(w*x,height,r*z+.009f);
        V hem=yoke(u,neckSeam(u));
        V radial=s.dir({x,.28f,z});
        F fold=sn((silk?5.f:3.f)*pi*v+x*1.26f+sn(4*a+id)*.57f);
        F bias=sn(pi*v)*(.022f+(silk?.012f:.0065f)*fold);
        return mix(roll,hem,v)+radial*bias+s.y*(.005f*cs(4*a+v*5+id)*sn(pi*v));
    };
    panel(112,18,collar,LINING);
    m.surface(112,6,[&](F u,F v){
        F a=tau*u;
        V inside=s(.072f*sn(a),.317f+.015f*sn(a+id),.083f*cs(a)+.012f);
        return mix(inside,collar(u,0),v);
    },f.cloth*.52f,VELVET);
    m.wire(112,[&](F u){return collar(u,1);},.0022f,braid,METAL,5);
    m.wire(112,[&](F u){return collar(u,0);},.0039f,f.cloth*.74f,VELVET,6);
    // A fitted inner neckband covers the two original jacket openings.
    m.surface(52,6,[&](F u,F v){
        F a=tau*u,front=max(0,cs(a));
        F height=.313f+.102f*v-.036f*front;
        F radius=.11f-.012f*v+.009f*sn(pi*v);
        return s(radius*sn(a),height,.012f+(.124f+.031f*front-.012f*v)*cs(a));
    },f.cloth*.42f,VELVET);
    // Side seams carry narrow metal piping and hammered studs.
    for(int k=-1;k<=1;k+=2){
        for(int j=0;j<2;j++){
            auto seam=[&](F v){
                F u=k*(.151f+.016f*j+.018f*sn(v*pi+.74f*j));
                F seam=neckSeam(u);
                return yoke(u,seam+(1-seam)*v)+s.y*.0015f;
            };
            m.wire(26,seam,j?.00136f:.0027f,j?f.trim:braid,METAL,5);
            if(!j)for(int l=1;l<5;l++){
                V p=seam(.16f+.174f*l);
                m.oval({p},{.0046f,.0046f,.0046f},f.trim,METAL,7,5);
            }
        }
    }

    // The clasp and its hanging chains sit in front of the jacket zips.
    const F offset=id==4?.042f:id==3?-.038f:0;
    const F lower=id==0?.188f:id==1?.172f:.191f;
    V pin=s(offset,lower,chest+.079f);
    for(int side=-1;side<=1;side+=2){
        V shoulder=yoke(.092f*side,.865f)+s.z*.023f;
        for(int j=0;j<(id==1?1:2);j++){
            m.wire(28,[&](F v){
                return mix(shoulder,pin,v)+s.z*(.029f*sn(v*pi))-s.y*((.036f+.017f*j)*sn(v*pi));
            },j?.00185f:.00254f,j?braid:f.trim,METAL,5);
        }
        m.oval({shoulder,s.x,s.y,s.z},{.014f,.014f,.007f},f.trim,METAL,12,6);
    }
    const F radius=id==1?.025f:.030f;
    Space medallion={pin,s.x,s.y,s.z};
    m.oval(medallion,{radius,radius,.009f},rgb(0x131419),LEATHER,24,8);
    int sides=id==0?6:id==1?3:id==2?8:id==3?4:12;
    auto seal=[&](F t){
        F a=t*tau;
        return medallion(radius*sn(a),radius*cs(a),.008f);
    };
    for(int j=0;j<sides;j++){
        V p=seal(F(j)/sides),q=seal(F(j+1)/sides);
        m.rod(p,q,.0029f,.0029f,f.trim,METAL,6);
        m.rod(p,pin+s.z*.011f,.0015f,.0007f,f.trim,METAL,4);
    }
    medallion.p=pin+s.z*.011f;
    m.oval(medallion,{.0105f,.0148f,.006f},glow*(.71f+.25f*pulse),LIGHT,10,6);
}
}
API(clothWind) void clothWind(F f){attire::breeze=max(0,min(f,2.4f));}
