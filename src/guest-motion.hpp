#pragma once
#include "circle.hpp"

namespace guest {
double cue=-1;
// Wind against the default snow, and the snow lying on the ground, 0 to 1.
F wind=1,flakes=1;
F ramp(F t,F a,F b){return smooth((t-a)/(b-a));}
F tween(F t,F a,F b){return sat((t-a)/(b-a));}
F hold(F t,F a,F b,F c,F d){return ramp(t,a,b)*(1-ramp(t,c,d));}
F stepDistance(F t,F duration,F edge){
    // Constant walking speed between matching ease-in and braking ramps.
    t=max(0,min(duration,t));
    F v=t<edge?.5f*t*t/edge:t>duration-edge?duration-edge-.5f*sq(duration-t)/edge:t-.5f*edge;
    return v/(duration-edge);
}
Space tilt(Space s,F pitch,F roll){
    V y=s.y*cs(pitch)+s.z*sn(pitch);
    s.z=s.z*cs(pitch)-s.y*sn(pitch);
    s.y=y*cs(roll)-s.x*sn(roll);
    s.x=s.x*cs(roll)+y*sn(roll);
    return s;
}
Space local(const Space& a,V p,F turn=0,F pitch=0,F roll=0){
    return ensemble::compose(a,tilt(yaw(p,turn),pitch,roll));
}
Space ortho(Space s){return {s.p,unit(s.x),unit(s.y),unit(s.z)};}
struct Pose {
    V root,seat,head,book,eyes,beak,breath;
    Space torso,skull,laptop;
    V leg[2];
    F turn[2];
    F yawAngle,walk,bounce,warm,leap,ride,look,relax,flap,reach,lay,shiver,smile,blink;
    F resting,glance;
} pose;
constexpr V hearthSpot={1.313f,0,.178f};
constexpr F toyScale=.727f;
V track(F t){
    F u=stepDistance(t,4.55f,.49f);
    F v=stepDistance(t-9.36f,2.12f,.37f);
    V p=mix({.848f,0,3.247f},hearthSpot,u)+right*(.183f*sn(pi*u));
    p=mix(p,{1.989f,0,-1.139f},v)+right*(.127f*sn(v*pi));
    return wood::ground(p);
}
F heading(F t){
    return -3.46f+.487f*ramp(t,.35f,4.21f)+1.667f*ramp(t,3.19f,4.61f)
        -1.331f*ramp(t,8.62f,9.65f)-1.061f*ramp(t,10.59f,11.67f)
        -3.046f*ramp(t,11.885f,12.762f);
}
F blink(F t,F time){return hold(t,time-.062f,time,time+.027f,time+.142f);}
constexpr F stride=.526f;
F walkingAt(F t){
    return hold(t,-.13f,.32f,4.12f,4.66f)+hold(t,9.24f,9.63f,11.18f,11.54f);
}
// A foot stands on one point of the ground and keeps its angle from the strike
// until toe-off. The body passes over it in the middle of that time.
struct Foothold {V p; F yaw;};
Foothold planted(F strike,int i,V now){
    const F middle=strike+stride*.26f,turn=heading(middle);
    const F width=mix(.065f,.059f,walkingAt(middle))*(i?1.f:-1.f);
    const V point=now+(track(middle)-now)*(1/toyScale);
    return {point+ring(turn+pi*.5f)*width+ring(turn)*.027f+up*.038f,turn};
}
Foothold ankle(F t,int i){
    // Alternate support phases, also while he stands. A turn on the spot then
    // becomes a few small steps, and a foot that has nowhere to go stays down.
    const F s=frac(t/stride+i*.5f),start=t-s*stride;
    const V now=track(t);
    const Foothold a=planted(start,i,now),b=planted(start+stride,i,now);
    const F swing=tween(s,.51f,1),k=smooth(swing),turn=mix(a.yaw,b.yaw,k);
    const F lift=smooth(12*len(b.p-a.p)+3*absf(b.yaw-a.yaw))*sn(pi*swing);
    // Swing out past the round belly while keeping the ankle below it.
    const V arc=up*.037f+ring(turn+pi*.5f)*((i?1.f:-1.f)*.034f);
    return {mix(a.p,b.p,k)+arc*lift,turn};
}
// One footprint per stance. The track is deterministic, so backing up or
// seeking straight to the last shot leaves the same impressions in the snow.
struct Stamp { F x,z,dx,dz; };
Stamp prints[26];
Stamp* trackMarks(){
    for(int j=0;j<26;j++){
        int k=j+(j<18?0:18),i=k%2;
        F t=k*stride*.5f;
        const Foothold foot=planted(t,i,track(t));
        V p=mix(track(t),foot.p,toyScale);
        V toe=ring(foot.yaw+(i?1.f:-1.f)*.224f);
        prints[j]={p.x,p.z,toe.x,toe.z};
    }
    return prints;
}
void perform(double time){
    const F t=F(time);
    // What goes on after the visit keeps its rhythm for days.
    auto wave=[&](F rate){return sn(angleAt(time,rate));};
    Pose& a=pose;
    const Space s=ortho(ensemble::global[ensemble::motion.people[3].first+3]);
    a.seat=s(.184f,.256f,-.069f);
    const F jump=tween(t,11.83f,12.67f);
    a.leap=sn(pi*jump);
    a.ride=ramp(t,12.42f,12.71f);
    F land=hold(t,12.64f,12.757f,12.77f,13.15f);
    F settle=sn((t-12.67f)*16)*hold(t,12.66f,12.69f,12.78f,13.53f);
    F crouch=hold(t,11.42f,11.77f,11.83f,12.04f);
    a.walk=walkingAt(t);
    a.warm=hold(t,5.74f,6.38f,8.36f,9.09f);
    a.lay=ramp(t,4.63f,5.52f);
    a.reach=hold(t,4.49f,5.35f,5.57f,6.14f);
    a.look=hold(t,8.25f,9.18f,11.62f,12.14f);
    a.smile=hold(t,6.19f,7.04f,8.53f,9.25f)+hold(t,11.76f,12.03f,12.55f,12.9f)+ramp(t,13.04f,13.56f);
    a.relax=hold(t,6.91f,7.31f,7.72f,8.07f)+hold(t,14.93f,15.4f,15.68f,16.02f);
    a.shiver=(1-ramp(t,5.91f,6.64f))*(.35f+.65f*sq(sn(2.21f*t)));
    a.flap=a.leap*sn(33*t);
    a.blink=max(a.relax,max(blink(t,1.87f),max(blink(t,3.71f),max(blink(t,5.54f),
        max(blink(t,8.664f),max(blink(t,10.155f),max(blink(t,11.754f),max(blink(t,12.73f),blink(t,14.41f)))))))));
    // After the wave the ride continues. Stagger his glances and blinks
    // independently of the cast loop, even when the viewer seeks or pauses.
    a.resting=ensemble::fade(t,17,18.32f);
    F glanceTime=ensemble::centred(looped(time,13.7f)-23.1f+.9f*wave(.221f),13.7f);
    a.glance=a.resting*ensemble::phrase(glanceTime,-1.2f,-.49f,.52f,1.35f);
    F blinkTime=ensemble::centred(looped(time,4.12f)-18.86f+.44f*wave(.67f)+.22f*wave(1.03f),4.12f);
    a.blink=max(a.blink,a.resting*blink(blinkTime,0));
    F beat=t*tau/.526f;
    F rock=sn(beat)*a.walk;
    F walkBob=sq(cs(beat))*.035f*a.walk;
    F direction=heading(t);
    V root=mix(track(t),a.seat,smooth(jump));
    root.y=(1-jump)*track(t).y+jump*a.seat.y+3.46f*jump*(1-jump);
    a.root=root;
    a.yawAngle=direction;
    F inhale=sn(angleAt(time,2.04f)+.26f*wave(.71f));
    a.bounce=walkBob-.048f*crouch-.029f*land-.013f*settle+.003f*mix(sn(3.4f*t),inhale,a.resting);
    Space b=yaw(root,direction);
    b.p=b(-rock*.028f,.205f+a.bounce-.037f*a.reach-.031f*a.ride+.0016f*a.shiver*sn(53*t),.022f*a.warm);
    a.torso=tilt(b,.107f*a.walk+.45f*a.reach+.059f*a.warm+.255f*crouch-.212f*a.leap-.112f*a.ride,
        .103f*rock-.087f*a.reach+.035f*a.warm+.103f*a.ride+.017f*a.shiver*sn(46*t)-.156f*a.leap);
    F lookAtSam=hold(t,13.08f,13.68f,14.285f,14.91f);
    F turn=.086f*sn(4.7f*t)-.186f*a.walk-.177f*a.reach-.723f*lookAtSam-.672f*hold(t,8.23f,8.79f,9.14f,9.83f);
    F angle=-.078f+.188f*sn(2.21f*t)*a.warm+.336f*a.reach-.417f*a.look-.36f*crouch+.23f*lookAtSam-.129f*a.relax;
    turn=mix(turn,.073f*wave(.87f)+.042f*wave(.41f),a.resting)-.38f*a.glance;
    angle+=a.resting*(.073f+.033f*wave(1.18f))+.115f*a.glance;
    F lift=mix(sn(t*3.6f),.66f*inhale,a.resting);
    F tiltHead=mix(.069f*cs(t*2.37f),.028f*cs(angleAt(time,1.41f)),a.resting)+.064f*a.glance;
    a.skull=local(a.torso,{.006f*sn(beat)*a.walk,.222f+.0035f*lift-.01f*crouch,.011f},turn,angle,
        -.042f*rock+tiltHead+.16f*lookAtSam-.085f*a.look+.084f*settle);
    a.head=a.skull.p;a.eyes=a.skull(0,.017f,.153f);
    a.beak=mix(root,a.skull(0,-.056f,.205f),toyScale);
    a.breath=a.skull.z*.29f-(track(t+.012f)-track(t-.012f))*14.f;
    for(int i=0;i<2;i++){
        F side=i?1.f:-1.f;
        const Foothold step=ankle(t,i);
        const F aloft=ramp(t,11.81f,11.976f);
        V airborne=a.torso(side*.065f,-.146f,.077f+.043f*sn(10*t+side));
        V sitting=s(.174f+side*.056f,.277f+.006f*sn(angleAt(time,7)+side)*(1-.79f*a.resting),.148f);
        a.leg[i]=mix(mix(step.p,airborne,aloft),sitting,ramp(t,12.33f,12.685f));
        a.turn[i]=mix(step.yaw,direction,aloft);
    }
    V floorBook=hearthSpot+V{-.132f,0,-.272f};
    floorBook=wood::ground(floorBook)+up*.0098f;
    Space carrying=local(a.torso,{-.082f,.008f,.131f},-.33f,-.168f,-.16f);
    a.book=mix(carrying.p,floorBook,a.lay);
    a.book.y+=.021f*sn(a.lay*pi);
    a.laptop=tilt(yaw(a.book,(direction-.33f)*(1-a.lay)-2.12f*a.lay),
        -.168f-1.403f*a.lay,-.16f*(1-a.lay));
}
// The cuts between his seven shots. The players ask for the number of the shot,
// so these times stand only here.
constexpr F cuts[]={2.431f,5.78f,8.779f,11.14f,13.18f,16.09f};
int shotAt(F t){
    int n=0;
    for(F cut:cuts)n+=t>=cut;
    return n;
}
void camera(V& eye,V& aim,F& lens,F aspect){
    const F t=max(0,F(cue));
    const int shot=shotAt(t);
    const F from=shot?cuts[shot-1]:0,to=cuts[shot<6?shot:5];
    const F u=smooth((t-from)/max(.001f,to-from));
    Pose& a=pose;
    V target=a.root+up*(.314f*toyScale);
    F fit=1;
    if(shot==0){
        // Rear tracking view. Leave space for the fire and the five men.
        aim=target+V{-.14f,.067f,-.46f};
        eye=target+V{.255f-.407f*u,.504f-.154f*u,1.184f+.098f*u};
        lens=.81f-.112f*u;
    }else if(shot==1){
        aim=target+V{-.023f,-.006f,-.022f};
        eye=V{.297f+.272f*u,.349f+.096f*u,.974f+.116f*u};
        lens=.548f+.038f*u;
    }else if(shot==2){
        aim=target+V{-.017f,.025f,.001f};
        eye=target+V{-.836f,.058f+.024f*u,.91f-.201f*u};
        lens=.437f-.042f*u;
    }else if(shot==3){
        aim=mix(target,V{1.46f,.686f,-1.314f},u*.75f);
        eye=mix(V{.331f,.608f,1.449f},V{.288f,.424f,.469f},u);
        lens=.87f+.241f*u;
    }else if(shot==4){
        F upshot=ramp(t,11.72f,12.9f);
        aim=V{1.558f,.967f+upshot*.402f,-1.352f};
        eye=V{.61f,1.04f,.91f}+V{.32f,.089f,-.434f}*upshot;
        lens=.921f-.189f*upshot;
        fit=1.04f;
    }else if(shot==5){
        aim=mix(ensemble::heads[3],a.head,.432f)-up*.058f;
        eye=aim+V{-.34f-.31f*u,.052f,1.328f-.127f*u};
        lens=.519f-.051f*u;fit=1.154f;
    }else{
        aim={.26f,1.146f,-.58f};eye={.746f,1.689f,6.306f};lens=.719f;fit=1.51f;
    }
    lens*=max(1.f,fit/max(.37f,aspect));
}
}
