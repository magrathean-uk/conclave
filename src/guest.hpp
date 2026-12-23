#pragma once
#include "guest-accessories.hpp"
namespace guest {
void feet(Mesh& m,const Pose& a){
    for(int k=0;k<2;k++){
        F side=k?1.f:-1.f;
        V anchor=a.torso(side*.067f,-.105f,.026f*a.ride);
        Space shoe=tilt(yaw(a.leg[k],a.turn[k]+side*.224f),.741f*a.ride+.341f*a.leap,0);
        m.rod(anchor,shoe(0,.002f,-.019f),.027f,.023f,toast,BEAK,12,a.torso.x);
        m.oval(local(shoe,{0,.007f,-.025f}),{.042f,.035f,.039f},amber,BEAK,14,8);
        m.oval(shoe,{.051f,.034f,.071f},amber,BEAK,21,11);
        for(int i=-1;i<=1;i++){
            Space toe=local(shoe,{i*.025f,-.004f,.046f-.009f*absf(F(i))},i*.315f);
            m.oval(toe,{.0227f,.022f,.032f},amber,BEAK,10,7);
        }
    }
}
void wings(Mesh& m,const Pose& a,F t){
    for(int j=-1;j<=1;j+=2){
        F side=j;
        V attach=a.torso(side*.139f,.061f,-.021f);
        V rest=a.torso(side*.161f,-.042f,.105f);
        V running=a.torso(side*.217f,-.046f+side*.032f*sn(12*t),side*.099f*sn(12*t));
        V warm=a.torso(side*(.075f+.027f*cs(8*t)),-.021f+.028f*sn(t*7+.34f*j),.206f);
        V dip=a.torso(side*.189f,-.061f,.094f);
        V end=mix(rest,running,a.walk);
        end=mix(end,dip,a.reach);
        end=mix(end,warm,a.warm);
        end=mix(end,a.torso(side*.332f,.072f+.129f*a.flap,-.046f),a.leap);
        if(j<0){
            end=mix(end,a.laptop(-.044f,-.013f,.029f),1-ramp(t,5.31f,5.9f));
            end=mix(end,a.torso(-.329f,-.041f,.168f),a.ride);
        }else{
            F wave=hold(t,13.21f,13.57f,14.67f,15.15f);
            end=mix(end,a.torso(.197f+.096f*wave,-.06f+(.208f+.063f*sn(18*t))*wave,.076f),a.ride);
        }
        V bend=a.torso(side*.254f,.022f,.092f);
        if(j<0)bend=mix(bend,a.laptop(-.106f,.033f,.055f),1-ramp(t,5.25f,5.9f));
        bend=mix(bend,(attach+end)*.5f+a.torso.x*(side*.048f)+up*.031f,max(a.leap,a.ride));
        V dir=unit(end-attach);
        // Carry the section from the resting flipper through its wave.
        const V out=a.torso.x*side;
        const V base=unit(out-a.torso.y*.85f+a.torso.z*.2f);
        const V edge=unit(out*.85f+a.torso.y);
        const V n=ensemble::swing({attach,edge,base,cross(edge,base)},base,dir).x;
        V b=unit(cross(dir,n));
        m.surface(16,19,[&](F u,F v){
            V p=mix(mix(attach,bend,v),mix(bend,end,v),v);
            F thickness=root(4.f*v*(1.f-v))*(1-.167f*v);
            return p+(n*(.053f*sn(u*tau))+b*(.034f*cs(u*tau)))*thickness;
        },black,FEATHER);
        m.oval({attach},{.038f,.041f,.042f},black,FEATHER,12,8);
    }
}
U vertices=0,indices=0,hairs=0;
void animate(Mesh& m,F sceneTime){
    // The first call reserves immutable topology. Hidden frames skip all
    // guest geometry work and upload just the animated hands and effects.
    if(cue<0&&vertices){m.nv=vertices;m.ni=indices;return;}
    const double time=cue>0?cue:0;
    const F t=F(time);
    perform(time);
    const Pose& a=pose;
    U first=m.nv;
    feet(m,a);
    coat(m,a.torso,false,false);
    m.oval(local(a.torso,{0,-.061f,-.151f},0,.41f),{.038f,.027f,.048f},black,FEATHER,14,9);
    coat(m,a.skull,false,true);
    face(m,a,time);
    scarf(m,a,time,sceneTime);
    wings(m,a,t);
    // Scale the one continuous model about its support point. The laptop
    // changes to a fixed world-space anchor once he puts it down.
    for(U i=first;i<m.nv;i++)m.v[i].p=mix(a.root,m.v[i].p,toyScale);
    first=m.nv;
    notebook(m,a.laptop);
    V bookPivot=mix(a.root,a.book,a.lay);
    for(U i=first;i<m.nv;i++)m.v[i].p=mix(bookPivot,m.v[i].p,toyScale);
    // The single hairs come last, so a small shadow map can leave them out.
    first=m.nv;hairs=m.ni;
    coat(m,a.torso,true,false);
    coat(m,a.skull,true,true);
    for(U i=first;i<m.nv;i++)m.v[i].p=mix(a.root,m.v[i].p,toyScale);
    pose.head=mix(a.root,a.head,toyScale);
    pose.eyes=mix(a.root,a.eyes,toyScale);
    pose.book=mix(bookPivot,a.book,toyScale);
    if(vertices&&(vertices!=m.nv||indices!=m.ni))__builtin_trap();
    vertices=m.nv;indices=m.ni;
}
}
API(guestPrints) guest::Stamp* guestPrints(){return guest::trackMarks();}
API(guestPosition) guest::Pose* guestPosition(){return &guest::pose;}
