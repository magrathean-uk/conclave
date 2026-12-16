#pragma once
#include "rig.hpp"

namespace attire {
// Frames and metalwork follow the same head transform as the eye sockets.
// Jensen wears a narrow brow line with a fine lower rim. Dario's deeper
// acetate rounds taper below the cheeks and have a visible keyhole bridge.
void glasses(Mesh& m,int id){
    if(id!=2&&id!=4)return;
    const Space& s=ensemble::skull[id];
    const bool round=id==4;
    const F x0=round?.0011f:.00545f, y0=round?.2198f:.2398f;
    const F width=round?.0342f:.0317f, height=round?.0229f:.0195f;
    const F centre=round?.0417f:.039f;
    const F lensZ=round?.1998f:.199f;
    const V frame=rgb(round?0x161827:0x1b1919),metal=rgb(round?0x91877e:0x94816b);
    const F scale=len(s.y);
    for(int k=-1;k<=1;k+=2){
        auto rim=[&](F a){
            F u=sn(a),v=cs(a);
            F h=round?.69f:.205f;
            F t=round?.58f:.19f;
            F x=centre+width*u/root(h+(1-h)*u*u)*(1+(round?.103f:.035f)*v);
            F y=height*v/root(t+(1-t)*v*v)+.00124f*u;
            return s(x0+k*x,y0+y,lensZ-.014f*sq(x/.074f)+.094f*y);
        };
        auto mould=[&](F u,F v){
            F a=tau*v;
            V p=rim(a);
            V d=unit(rim(a+.008f)-rim(a-.008f)), across=unit(cross(d,s.z));
            F radius=round?.00215f+.00096f*cs(a):.00083f+.00177f*smooth(.74f+2.4f*cs(a));
            return p+across*(sn(tau*u)*radius*scale)+s.z*(cs(tau*u)*(.00098f+radius*.63f));
        };
        U start=m.nv;
        m.surface(8,60,mould,frame,ACETATE);
        if(!round)for(U i=start;i<m.nv;i++){
            F a=tau*((i-start)/8)/60.f;
            m.v[i].c=mix(frame,metal*.79f,smooth(-cs(a)*7));
        }
        // A fine polished bevel catches the moving spell below the lens.
        m.wire(24,[&](F t){return rim((.274f+.45f*t)*tau)+s.z*.0016f;},.00037f,metal*1.08f,METAL,4,s.z);
        V pin=rim(1.19f),hinge=s(x0+k*.0875f,y0+.0102f,lensZ-.034f);
        m.rod(pin,hinge,.00394f,.00305f,frame,ACETATE,9,s.y);
        m.oval({pin+s.z*.0038f},{.00122f,.00124f,.0011f},metal,METAL,7,5);
        m.wire(18,[&](F v){
            return mix(hinge,s(x0+k*.104f,y0-.008f,.010f),v)+s.x*(k*.0024f*sn(v*pi))+s.y*(.006f*sn(v*pi));
        },round?.00342f:.00249f,frame,ACETATE,7,s.x);
        m.rod(hinge,hinge-s.z*.006f,.0038f,.0038f,metal,METAL,7,s.y);
    }
    m.wire(18,[&](F t){
        F v=2*t-1;
        return s(x0+.0118f*v,y0+(round?.0146f:.0135f)-.0042f*v*v,lensZ+.0031f-.002f*v*v);
    },round?.0031f:.0021f,frame,ACETATE,8,s.z);
}

F rounded(F c,F square){return c/root(square+(1-square)*c*c);}
// Tapered elliptical sections follow a flexing finger. Use the same section
// count every frame so both renderers can retain their immutable index list.
V finger(Mesh& m,const Space& palm,V base,F length,F radius,F spread,F initial,
            F curl,V skin,bool ringFinger,V alloy,bool thumb){
    constexpr int levels=15;
    V path[levels+1],across[levels+1],out[levels+1];
    F radii[levels+1];
    V forward=unit(palm.y*cs(spread)+palm.x*sn(spread));
    V width=unit(palm.x*cs(spread)-palm.y*sn(spread));
    V p=base;
    for(int j=0;j<=levels;j++){
        F u=F(j)/levels;
        F bend=initial+curl*(.10f*u+.55f*smooth((u-.31f)*6.6f)+.35f*smooth((u-.66f)*7.f));
        V d=forward*cs(bend)+palm.z*sn(bend);
        if(j)p=p+d*(length/levels);
        path[j]=p;
        across[j]=width;
        out[j]=palm.z*cs(bend)-forward*sn(bend);
        F joints=.092f*sq(sat(1-absf(u-.41f)*8))+.064f*sq(sat(1-absf(u-.74f)*9));
        F tip=root(1-sq(sat((u-.842f)/.158f)));
        radii[j]=radius*(1-.216f*u+joints)*tip;
    }
    U start=m.nv;
    m.surface(10,levels,[&](F t,F u){
        int j=int(levels*u+.5f);
        return path[j]+(across[j]*sn(t*tau)+out[j]*cs(t*tau)*.91f)*radii[j];
    },skin,DERMIS);
    for(U i=start;i<m.nv;i++){
        F u=F((i-start)/10)/levels;
        const F a=tau*((i-start)%10)/10.f;
        const F crease=sq(sat(1-absf(u-.40f)*13))+.63f*sq(sat(1-absf(u-.73f)*17));
        const F warm=.07f*smooth((u-.62f)*2.6f)+.045f*crease;
        const F tint=(.52f+.435f*smooth(u*4.6f))*(1-.13f*crease*(.58f+.42f*cs(a)));
        m.v[i].c=skin*V{tint,tint*(1-warm),tint*(1-.67f*warm)};
    }
    // The last phalanx carries a slightly curved nail bed.
    V a=path[13]-out[13]*(radii[13]*.85f);
    Space bed={a,width,unit(path[14]-path[12]),out[13]};
    m.oval(bed,{radius*.526f,radius*.613f,radius*.077f},mix(skin,rgb(0xeab5a5),.38f),NAIL,10,5);
    if(ringFinger)m.rod(path[3],path[4],radii[3]*1.13f,radii[4]*1.14f,alloy,METAL,12,width);
    if(thumb)m.oval({base+forward*.007f,width,forward,palm.z},{.016f,.023f,.015f},skin,DERMIS,10,7);
    return path[levels];
}

void glove(Mesh& m,int id,int side,V orb,F time,F pulse){
    const auto& who=ensemble::motion.people[id];
    const Space& hand=ensemble::global[who.first+(side?13:8)];
    const Space& fore=ensemble::global[who.first+(side?11:6)];
    const F h=who.scale;
    const V wrist=hand.p;
    V d=unit(hand.y);
    V toLamp=unit(orb-wrist);
    // The source exports use opposite palm normals on their two rig families.
    V natural=unit(hand.z)*((id==1||id==2)?1.f:-1.f);
    V normal=unit(mix(natural,toLamp,.46f));
    V x=unit(cross(d,normal));
    V z=unit(cross(x,d));
    x=x*(side?-1.f:1.f);
    Space palm={wrist,x,d,z};
    const V trim=rgb(0x555258),leather=rgb(0x18191d);
    constexpr U tones[]={0xd1987c,0xd6a082,0xc48661,0xd49c80,0xd79879};
    V skin=rgb(tones[id]);
    const auto& motion=ensemble::grip[2*id+side];
    const F phase=frac(time/240.f)*tau*(46+2*id+side)+1.47f*side+id*2.1f;
    const F tension=motion.effort*(.66f+.34f*motion.lead);
    const F pressure=.19f*pulse+.05f*cs(phase)+.05f*sn(phase*2);
    // A continuous cuff spans the sleeve end through flexion and pronation.
    V foreDir=unit(wrist-fore.p);
    // Reference the rotating forearm instead of switching world axes as
    // the sleeve passes the camera. Cuff vertices then track continuously.
    V seam=unit(fore.x-foreDir*dot(fore.x,foreDir));
    Space arm={wrist,seam,foreDir,cross(seam,foreDir)};
    auto cuff=[&](F u,F v){
        V radial=arm.dir(ring(u*tau));
        F width=.0535f-.0125f*v+.002f*cs(10*u*tau)*sn(pi*v);
        V p=wrist-foreDir*(.091f-.106f*v);
        return p+radial*(width*h);
    };
    m.surface(20,6,cuff,leather,LEATHER);
    for(int i=0;i<2;i++){
        F t=i?.86f:.062f;
        m.wire(22,[&](F u){return cuff(u,t);},i?.0028f:.0017f,trim,METAL,5,foreDir);
    }
    m.oval({wrist,d,x,z},{.042f*h,.037f*h,.031f*h},leather,LEATHER,14,8);
    auto body=[&](F u,F v){
        F a=tau*u;
        F breadth=.031f+.014f*sn(v*2.46f);
        F depth=.024f-.007f*v+.0028f*sn(v*pi);
        F w=rounded(sn(a),.5f),b=rounded(cs(a),.45f);
        F q=.008f*sq(w)+.005f*max(0,-w);
        return wrist+palm.dir({w*breadth,.084f*v-v*v*q,b*depth+.006f*sq(w)})*h;
    };
    m.surface(26,9,body,leather,LEATHER);
    m.oval({wrist+d*(.069f*h),x,d,z},{.042f*h,.022f*h,.018f*h},leather,LEATHER,16,9);
    m.wire(30,[&](F t){return body(t,.94f);},.00126f,trim*.87f,METAL,4,d);
    for(int j=0;j<4;j++){
        const F off=1.5f-j;
        const F baseY=.075f-.0039f*sq(off)-.0033f*j;
        V root=palm(h*off*.0204f,h*baseY,h*.004f*sq(off));
        // The little and ring fingers close first. The index leads the
        // release. Flexion naturally increases towards the little finger.
        const F stamp=motion.beat-.082f;
        const F tighten=ensemble::phrase(stamp+.044f*j,-1.48f,-.63f,-.27f,.31f);
        const F point=ensemble::phrase(stamp-.047f*j,-.27f,.15f,.37f,1.07f);
        const F catchUp=ensemble::phrase(stamp-.068f*j,.39f,.91f,.98f,1.65f);
        const F idle=.058f*sn(phase+.39f*j)+.034f*sn(phase*2-.58f*j)+.022f*cs(phase*3+1.8f*j);
        const F curl=.342f+.119f*j+idle+pressure*.6f+
            tension*(.37f*tighten-(.26f-.02f*j)*point+.14f*catchUp);
        constexpr F lengths[]={.082f,.089f,.082f,.066f};
        F length=lengths[j]*h;
        F radius=(.0104f-.00041f*j)*h;
        F spread=off*(.086f+.013f*cs(phase+.21f*j)+
                       tension*(.095f*point-.032f*tighten));
        F inclination=.017f+.034f*j+.024f*cs(phase+.4f*j)+
                      tension*(.067f*tighten-.121f*point+.048f*catchUp);
        const V tip=finger(m,palm,root,length,radius,spread,inclination,curl,skin,j==2,trim,false);
        if(!j)ensemble::fingertips[2*id+side]={tip.x,tip.y,tip.z,motion.charge};
        m.rod(root-d*.005f,root+d*.015f,radius*1.11f,radius*1.054f,leather,LEATHER,12,palm.x);
    }
    // Opposed thumb, separately angled at its base.
    V thumb=palm(.030f*h,.031f*h,.011f*h);
    F opposition=.36f+.18f*tension*(motion.curl-motion.release)+.041f*cs(phase);
    F spread=.79f+.143f*tension*motion.release-.113f*tension*motion.curl+.038f*sn(phase);
    finger(m,palm,thumb,.077f*h,.013f*h,spread,opposition,
           .54f+.138f*motion.curl-.18f*motion.release+.066f*cs(phase),skin,false,trim,true);
    m.oval({thumb,x,d,z},{.017f*h,.026f*h,.016f*h},leather,LEATHER,12,8);
}
}
