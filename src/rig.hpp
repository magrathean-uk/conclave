#pragma once
#include "mesh.hpp"

// Fixed storage lets WebGL and WebGPU share the same pose without per-frame
// allocation. See tools/rig.mjs for the little-endian motion stream.
namespace ensemble {
using Sample=unsigned short;
constexpr U jointCount=205, maxKeys=8*1024*1024;
constexpr F seconds=240;
struct Q { F x,y,z,w; };
struct Channel {
    Q base;
    F step;
    U offset,hz;
    bool expand(U dims,U& cursor,U end)const;
    Q at(F t,U dims=3)const;
};
struct Person {
    U first,count;
    V pivot;
    F angle,scale;
    Channel orb,palm[2];
};
struct Joint {
    U parent;
    Space inverse;
    Channel translation,rotation;
};
struct Motion {
    U tag,keys;
    Person people[5];
    Joint bone[jointCount];
    Sample sample[maxKeys];
} motion;
static_assert(sizeof(Joint)==108&&sizeof(Person)==112);
struct Rows {Q x,y,z;};
Space global[jointCount];
struct PoseBuffer {
    Rows joint[jointCount+5];
    Q expression[5];
} palette;
static_assert(sizeof(PoseBuffer)==10160);
Space skull[5];
V hands[10],heads[5];
bool ready=false;
F visit=-1;

bool Channel::expand(U dims,U& cursor,U end)const{
    if(offset!=cursor)return false;
    if(!hz)return true;
    if(hz!=24&&hz!=48)return false;
    U n=(240*hz+1)*dims;
    if(n>end-cursor)return false;
    // Invert the two passes of modular differencing used before compression.
    for(U j=0;j<dims;j++){
        U velocity=0,value=0;
        for(U k=offset+j;k<offset+n;k+=dims){
            velocity+=motion.sample[k];
            value+=velocity;
            motion.sample[k]=Sample(value);
        }
    }
    cursor+=n;
    return true;
}
bool unpack(U bytes){
    ready=false;
    if(motion.tag!=0x52494731||motion.keys>maxKeys||
       bytes!=sizeof(Motion)-sizeof(motion.sample)+motion.keys*2)return false;
    U index=0,cursor=0;
    for(const auto& p:motion.people){
        if(p.first!=index||(p.count!=53&&p.count!=23)||index+p.count>jointCount)return false;
        if(!p.orb.expand(3,cursor,motion.keys))return false;
        for(const auto& h:p.palm)if(!h.expand(3,cursor,motion.keys))return false;
        for(U k=0;k<p.count;k++,index++){
            const auto& b=motion.bone[index];
            if(b.parent!=0xffffffffu&&(b.parent<p.first||b.parent>=index))return false;
            if(!b.translation.expand(3,cursor,motion.keys)||!b.rotation.expand(4,cursor,motion.keys))return false;
        }
    }
    ready=cursor==motion.keys&&index==jointCount;
    return ready;
}
Q Channel::at(F t,U dims)const{
    if(!hz)return base;
    const F frame=t*hz;
    const U i=U(min(frame,hz*240-1));
    const F a=frame-i;
    const Sample* v=motion.sample+offset+i*dims;
    auto sample=[&](U k){
        F lo=static_cast<short>(v[k]),hi=static_cast<short>(v[k+dims]);
        return step*(lo+(hi-lo)*a);
    };
    return {base.x+sample(0),base.y+sample(1),base.z+sample(2),dims==4?base.w+sample(3):0.f};
}
V point(Q q){return {q.x,q.y,q.z};}
Space local(Q q,V offset){
    // Normalised linear quaternion interpolation. Source samples are
    // hemisphere-continuous and at most 1/24 second apart.
    F s=2.f/(q.x*q.x+q.y*q.y+q.z*q.z+q.w*q.w);
    F xx=s*q.x*q.x,yy=s*q.y*q.y,zz=s*q.z*q.z;
    F xy=s*q.x*q.y,xz=s*q.x*q.z,yz=s*q.y*q.z;
    F wx=s*q.w*q.x,wy=s*q.w*q.y,wz=s*q.w*q.z;
    return {offset,{1-yy-zz,xy+wz,xz-wy},{xy-wz,1-xx-zz,yz+wx},{xz+wy,yz-wx,1-xx-yy}};
}
Space compose(const Space& parent,const Space& child){
    return {parent.p+parent.dir(child.p),parent.dir(child.x),parent.dir(child.y),parent.dir(child.z)};
}
Rows rows(const Space& m){
    return {{m.x.x,m.y.x,m.z.x,m.p.x},{m.x.y,m.y.y,m.z.y,m.p.y},{m.x.z,m.y.z,m.z.z,m.p.z}};
}
V pose(U id,F clock,V feet,F turn){
    if(!ready)__builtin_trap();
    const Person& p=motion.people[id];
    const F t=clock-seconds*__builtin_floorf(clock/seconds);
    const V centre=feet+up*p.pivot.y;
    Space root=yaw(centre,turn);
    root.x=root.x*p.scale;root.y=root.y*p.scale;root.z=root.z*p.scale;
    for(U i=p.first;i<p.first+p.count;i++){
        const Joint& b=motion.bone[i];
        const Space& parent=b.parent==0xffffffffu?root:global[b.parent];
        global[i]=compose(parent,local(b.rotation.at(t,4),point(b.translation.at(t))));
        palette.joint[i]=rows(compose(global[i],b.inverse));
    }
    const Space relocate=yaw(centre,turn-p.angle);
    auto anchor=[&](const Channel& c){return centre+relocate.dir(point(c.at(t))-p.pivot);};
    for(U j=0;j<2;j++)hands[2*id+j]=anchor(p.palm[j]);
    const V orb=anchor(p.orb);

    // Rotate about the joint behind the jaw so the throat stays within
    // the collar. Each performer periodically looks from the light in his
    // palms to the opposite side of the circle. Motion wraps at 240 s.
    const Space& neck=global[p.first+14];
    const F cycle=t*tau/seconds;
    const F phase=cycle*(20+id*2)+id*2.03f;
    const F glance=smooth((cs(phase)+.19f)*1.43f);
    const V lamp=unit(orb-neck(0,.238f,.15f));
    auto timeRamp=[&](F a,F b){return smooth((visit-a)/(b-a));};
    const F watch=id==3?timeRamp(9.22f,10.31f)*(1.f-timeRamp(15.06f,16.22f)):0;
    const F raised=watch*timeRamp(11.84f,12.64f);
    const F dip=watch*(timeRamp(12.59f,12.77f)-timeRamp(12.78f,13.23f));
    const F nod=.056f+.194f*glance+.029f*sn(phase*2.5f)+.028f*sn(11*cycle)+watch*(.31f-.213f*glance)-.493f*raised+.157f*dip;
    const F pan=dot(lamp,neck.x)*(.09f+.22f*glance)+.066f*sn(phase+.72f)+watch*.416f+.275f*raised;
    const F roll=.026f*sn(phase*1.5f)+.115f*raised-.11f*dip;
    const F scale=id==0?.928f:id==4?.904f:.925f;
    Space h=compose(neck,yaw({},pan));
    V y=h.y*cs(nod)+h.z*sn(nod);
    h.z=(h.z*cs(nod)-h.y*sn(nod))*scale;
    h.y=(y*cs(roll)-h.x*sn(roll))*scale;
    h.x=(h.x*cs(roll)+y*sn(roll))*scale;
    h.p=neck(0,.117f,.037f)-h.dir({0,.117f,.037f});
    skull[id]=h;
    palette.joint[jointCount+id]=rows(h);
    constexpr V eyes[]={{.0027f,.262f,.166f},{.0058f,.238f,.152f},{.0055f,.243f,.178f},
                        {-.0073f,.258f,.144f},{.0011f,.226f,.1715f}};
    heads[id]=h.p+h.dir(eyes[id]);
    // Two different cadences, with a faster downstroke and a slower return.
    F stamp=t*(47+id*3)/seconds+.29f*id+.045f*sn(phase*1.5f);
    F blinkTime=(frac(stamp+.5f)-.5f)*seconds/(47+id*3);
    auto close=[](F x){return smooth(1-absf(x)/(x<0?.074f:.127f));};
    F blink=max(close(blinkTime),close(blinkTime-.254f)*smooth(.5f+sn(phase*1.5f)));
    V sight=unit(orb-heads[id]);
    F focus=smooth(.9f*cs(phase+.13f)+.56f);
    F saccade=smooth(.5f+sn(phase*5)*6)-.5f;
    F across=max(-.0032f,min(.0032f,.009f*dot(sight,unit(h.x))));
    F vertical=max(-.00238f,min(.00158f,.0043f*dot(sight,unit(h.y))));
    palette.expression[id]={blink,
        .00066f*saccade+(.25f+.75f*focus)*across,
        .00015f*sn(phase*7)+.00013f*(1-focus)+focus*vertical,
        .5f+.31f*cs(phase)+.19f*sn(phase*2)};
    auto& mood=palette.expression[id];
    mood.y=mood.y*(1-watch)+.00312f*watch+.00119f*raised;
    mood.z=mood.z*(1-watch)+.00159f*raised-.00193f*(watch-raised);
    mood.w=id==3?timeRamp(12.92f,14.17f)*(1-timeRamp(16.12f,16.93f)):0.f;
    return orb;
}
}
API(rigBuffer) ensemble::Motion* rigBuffer(){return &ensemble::motion;}
API(rigCapacity) U rigCapacity(){return sizeof(ensemble::Motion);}
API(bindRig) bool bindRig(U bytes){return ensemble::unpack(bytes);}
API(jointPalette) ensemble::PoseBuffer* jointPalette(){return &ensemble::palette;}
API(handAnchors) V* handAnchors(){return ensemble::hands;}
API(headCentres) V* headCentres(){return ensemble::heads;}
