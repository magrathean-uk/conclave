#pragma once
#include "mesh.hpp"

// Fixed storage lets WebGL and WebGPU share the same pose without per-frame
// allocation. See tools/rig.mjs for the little-endian motion stream.
namespace ensemble {
using Sample=unsigned short;
constexpr U jointCount=205, maxKeys=8*1024*1024;
constexpr U fullRig=0x52494731, compactRig=0x52494732;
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
    const bool compact=motion.tag==compactRig;
    if((!compact&&motion.tag!=fullRig)||motion.keys>maxKeys||
       bytes!=sizeof(Motion)-sizeof(motion.sample)+motion.keys*2)return false;
    U index=0,cursor=0;
    for(const auto& p:motion.people){
        if(p.first!=index||(p.count!=53&&p.count!=23)||index+p.count>jointCount)return false;
        if(!p.orb.expand(3,cursor,motion.keys))return false;
        for(const auto& h:p.palm){
            if((compact&&(h.hz||h.step!=0.f))||!h.expand(3,cursor,motion.keys))return false;
        }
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
    const Sample* v=motion.sample+offset;
    // Periodic, centred tangents give matching angular velocity at every
    // key and at the wrap. The matrix construction normalises the result.
    const U last=hz*240;
    const U prev=(i?i-1:last-1)*dims, next=(i+2>last?1:i+2)*dims;
    auto sample=[&](U k){
        const F l=static_cast<short>(v[prev+k]),r=static_cast<short>(v[next+k]);
        const F x=static_cast<short>(v[i*dims+k]),y=static_cast<short>(v[(i+1)*dims+k]);
        const F d=(y-l)*.5f,e=(r-x)*.5f;
        return step*(x+a*(d+a*(3*(y-x)-2*d-e+a*(2*(x-y)+d+e))));
    };
    return {base.x+sample(0),base.y+sample(1),base.z+sample(2),dims==4?base.w+sample(3):0.f};
}
V point(Q q){return {q.x,q.y,q.z};}
Space local(Q q,V offset){
    // The source quaternions are hemisphere-continuous.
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
#include "acting.hpp"
V pose(U id,F time,V feet,F turn){
    if(!ready)__builtin_trap();
    const Person& p=motion.people[id];
    const Performance a=direction(id,time);
    const F t=a.clock;
    const V centre=feet+up*p.pivot.y;
    Space root=yaw(centre,turn);
    root.x=root.x*p.scale;root.y=root.y*p.scale;root.z=root.z*p.scale;
    Space baseChest;
    auto readJoint=[&](U k){
        const U i=p.first+k;
        const Joint& b=motion.bone[i];
        const Space& parent=b.parent==0xffffffffu?root:global[b.parent];
        global[i]=compose(parent,local(b.rotation.at(t,4),point(b.translation.at(t))));
    };
    for(U k=0;k<21;k++){
        readJoint(k);
        if(k==3){
            baseChest=global[p.first+3];
            global[p.first+3]=torso(id,a,baseChest);
        }
    }
    // Two copies of the forearm are skinned into the same sleeve.
    readJoint(p.count-2);readJoint(p.count-1);
    const Space& chest=global[p.first+3];
    const Space relocate=yaw(centre,turn-p.angle);
    V light=centre+relocate.dir(point(p.orb.at(t))-p.pivot);
    light=inFrame(baseChest,chest,light);
    for(U j=0;j<2;j++)reach(id,j,a,light,chest);
    // The source hand tracks move the orb. Give its secondary lift a
    // little inertia so the light follows rather than towing the wrists.
    const Beat late=beatAt(a.beat-.115f);
    const V orb=light+(chest.y*(.009f*late.gather+.021f*late.cast-.005f*late.settle)+
                       chest.z*(.018f*late.cast-.009f*late.gather))*a.strength;
    for(U j=21;j<p.count-2;j++)readJoint(j);
    for(U k=p.first;k<p.first+p.count;k++)palette.joint[k]=rows(compose(global[k],motion.bone[k].inverse));

    // Each look has three separate movements. The eye lands first, the
    // neck eases out, and a small delayed turn carries into the chest.
    const Space& neck=global[p.first+14];
    const F c=a.cycle;
    const Look face=glance(id,a,.019f,.873f+.028f*id);
    const Look eyesNow=glance(id,a,-.163f,.137f);
    const V sightline=unit(orb-neck(0,.241f,.151f));
    const F localX=dot(sightline,unit(neck.x));
    const F handPan=clampAngle(.565f*localX,.212f);
    const F rider=fade(visit,10.24f,11.78f)*a.watch;
    F nod=.019f+.346f*face.down-face.lift+.012f*a.breath+
          .018f*a.lead.cast+.009f*sn(29*c+id*1.4f);
    F pan=face.other+handPan*(.146f+.854f*face.down)+.017f*a.sideway;
    F roll=face.tilt-.086f*pan+.012f*face.down*a.sideway;
    // Let the shoulder take the impact. The head follows a fraction later.
    const F yield=id==3?phrase(visit,12.678f,13.058f,13.07f,13.61f):0.f;
    nod=nod*(1-a.watch)+a.watch*.337f+.081f*rider-.588f*a.raised+.051f*yield;
    pan=pan*(1-a.watch)+a.watch*.198f+.195f*rider+.203f*a.raised;
    roll=roll*(1-a.watch)+.063f*a.raised-.034f*yield;
    const F scale=id==0?.928f:id==4?.904f:.925f;
    Space h=compose(neck,bend(pan,nod,roll));
    h.x=h.x*scale;h.y=h.y*scale;h.z=h.z*scale;
    // Rotate around the atlanto-occipital joint, not the base of the mesh.
    h.p=neck(0,.117f,.037f)-h.dir({0,.117f,.037f});
    skull[id]=h;
    palette.joint[jointCount+id]=rows(h);
    constexpr V eyes[]={{.0027f,.262f,.166f},{.0058f,.238f,.152f},{.0055f,.243f,.178f},
                        {-.0073f,.258f,.144f},{.0011f,.226f,.1715f}};
    heads[id]=h.p+h.dir(eyes[id]);
    // Short closing stroke and slower opening. A small subset of glances
    // gets a second blink. Keep the pupil shift under the moving lids.
    const F interval=seconds/(51+id*2);
    const F blinkTime=centred(time-.762f+1.17f*id+.48f*sn(13*c+id)+.17f*sn(24*c+id*.8f),interval);
    auto close=[](F dt){return phrase(dt,-.085f,-.009f,.024f,.176f);};
    const F blink=max(close(blinkTime),close(blinkTime-.307f)*fade(cs(9*c+id*.75f),.72f,.94f));
    const V sight=unit(orb-heads[id]);
    const F across=clampAngle(.00735f*dot(sight,unit(h.x)),.00294f);
    const F vertical=clampAngle(.00532f*dot(sight,unit(h.y)),.00327f);
    const F small=.00041f*(smooth(.5f+4.f*sn(117*c+id*4.31f))-.5f);
    const F eyePan=.0088f*(eyesNow.other-face.other)+.0058f*eyesNow.other;
    F px=small+eyePan+(.11f+.89f*eyesNow.down)*across;
    F py=.00023f*sn(73*c+id)-.00017f+eyesNow.down*vertical+
         .00119f*(face.down-eyesNow.down)+.0056f*eyesNow.lift;
    F attend=id==3?phrase(visit,9.2f,9.52f,15.12f,15.74f):0.f;
    F sky=attend*fade(visit,11.795f,12.493f);
    px=px*(1-attend)+.00289f*attend+.00095f*sky;
    py=py*(1-attend)+.00144f*sky-.00231f*(attend-sky);
    palette.expression[id]={blink,clampAngle(px,.0041f),clampAngle(py,.00338f),a.smile};
    return orb;
}
}
API(rigBuffer) ensemble::Motion* rigBuffer(){return &ensemble::motion;}
API(rigCapacity) U rigCapacity(){return sizeof(ensemble::Motion);}
API(bindRig) bool bindRig(U bytes){return ensemble::unpack(bytes);}
API(jointPalette) ensemble::PoseBuffer* jointPalette(){return &ensemble::palette;}
API(spellFingers) ensemble::Q* spellFingers(){return ensemble::fingertips;}
API(headCentres) V* headCentres(){return ensemble::heads;}
