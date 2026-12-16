#pragma once
// Included in the ensemble namespace after the rig has declared its local
// frames. All cues are functions of presentation time, including the guest.
// Seeking a shot never depends on a spring left running in the previous one.
F ease(F x){
    x=sat(x);
    return x*x*x*(10.f+x*(6.f*x-15.f));
}
F fade(F x,F a,F b){return ease((x-a)/(b-a));}
F phrase(F x,F a,F b,F c,F d){return fade(x,a,b)*(1.f-fade(x,c,d));}
F centred(F t,F period){return (frac(t/period+.5f)-.5f)*period;}
F clampAngle(F x,F radius){return max(-radius,min(radius,x));}
Space bend(F pan,F nod,F roll){
    Space h=yaw({},pan);
    const V x=h.x,y=h.y*cs(nod)+h.z*sn(nod);
    h.z=h.z*cs(nod)-h.y*sn(nod);
    h.y=y*cs(roll)-x*sn(roll);
    h.x=x*cs(roll)+y*sn(roll);
    return h;
}
// Rotate the entire frame through the shortest arc between unit vectors.
// The joint limits below keep the two directions far from antipodal.
Space swing(const Space& h,V from,V to){
    V k=cross(from,to);
    F inv=1.f/max(.0001f,1+dot(from,to));
    auto turn=[&](V v){const V t=cross(k,v);return v+t+cross(k,t)*inv;};
    return {h.p,turn(h.x),turn(h.y),turn(h.z)};
}
struct Beat {
    F gather,cast,settle,open;
};
Beat beatAt(F time){
    // Inhale, hold, lead into the release, absorb the return.
    return {phrase(time,-2.12f,-.69f,-.37f,.27f),
            phrase(time,-.47f,.18f,.25f,1.39f),
            phrase(time,.36f,.94f,1.07f,2.12f),
            phrase(time,-1.74f,-.96f,-.61f,.34f)};
}
struct Performance {
    F cycle,clock,beat,strength,breath,sideway,handOff,watch,raised,land,smile;
    Beat lead;
    F after,across,lift,linger;
};
struct Grip {
    F beat,effort,lead,curl,release,charge;
};
Grip grip[10];
Q fingertips[10];
Performance direction(U id,F t){
    // The first five portrait shots have an accent of their own. Each
    // performer then repeats at a different tempo with measured rubato.
    constexpr F accents[]={12.18f,15.03f,19.79f,23.37f,27.31f};
    constexpr U count[]={32,37,35,40,30};
    const F c=t*tau/seconds;
    const F a=c*(13+id)+id*1.783f;
    F period=seconds/count[id];
    const F time=t-accents[id]+.212f*sn(a)+.145f*sn(23*c+1.6f*id);
    const F beat=centred(time,period);
    // Choose a sightline for the gap after this cast. The choice switches
    // only while looking at the orb, when its weight is exactly zero.
    const F after=frac(time/period)*period;
    const F index=__builtin_floorf(time/period);
    const F phase=tau*frac(index/count[id]);
    const F choice=sn(11*phase+id*1.54f);
    constexpr F bias[]={.046f,.033f,0,-.033f,-.046f};
    const F across=bias[id]+.215f*choice+.039f*cs(8*phase+id*.39f);
    const F lift=.051f*cs(7*phase+id*1.32f);
    const F linger=.5f+.5f*cs(9*phase-id);
    F effort=.79f+.137f*cs(a)+.073f*sn(c*31+id);
    F watch=id==3?phrase(visit,9.29f,10.38f,15.05f,16.85f):0;
    F raised=watch*fade(visit,11.81f,12.72f);
    F land=watch*(phrase(visit,12.60f,12.937f,12.95f,13.44f)-
                   .16f*phrase(visit,13.11f,13.49f,13.53f,14.08f));
    F smile=id==3?phrase(visit,12.93f,14.14f,16.13f,16.97f):0;
    // Breathing in the source moves pelvis and spine. Add a little late
    // chest expansion. The legs keep their original planted foot solution.
    F breath=sn(c*(52+id*2)+.315f*sn(a)+id*1.38f);
    F sideway=sn(17*c+.31f*cs(7*c)+id*1.89f);
    F clock=t+.19f*sn(c*(25+id)+1.97f*id)+.077f*sn(c*48+.56f*id);
    clock-=seconds*__builtin_floorf(clock/seconds);
    F handOff=.5f+.5f*sn(c*(9+id)+1.57f*id);
    return {c,clock,beat,effort*(1.f-.68f*watch),breath,sideway,handOff,
            watch,raised,land,smile,beatAt(beat+.128f),after,across,lift,linger};
}
struct Look {
    F down,other,tilt,lift;
};
Look glance(U id,const Performance& a,F delay,F width){
    const F t=a.beat-delay;
    const F interest=.906f+.091f*cs(a.cycle*16+id*.63f);
    const F start=-2.145f+.149f*sn(a.cycle*9+id);
    const F finish=.421f+.224f*a.sideway;
    const F w=width*(1.045f+.106f*cs(a.cycle*7+id));
    const F follow=phrase(t,start,start+w,finish,finish+1.16f*w);
    // Rest on a target, occasionally check a neighbour, then return to
    // the next spell. The eyes get shorter travel times than the head.
    const F pause=a.after-delay;
    const F check=fade(pause,1.83f+a.linger,1.83f+a.linger+.93f*w);
    const F target=a.across*(1-.64f*check*(1-a.linger))+.016f*a.sideway;
    const F level=(.082f+a.lift-.024f*check)*(1-follow);
    return {follow*interest,target*(1-follow),.018f*sn(19*a.cycle+id*1.9f),level};
}
Space torso(U id,const Performance& a,const Space& base){
    const Look aim=glance(id,a,.194f,.93f);
    const F draw=a.strength*(a.lead.gather-a.lead.cast*.73f);
    const F nod=.011f*a.breath+.019f*aim.down-.184f*aim.lift-.028f*draw+.013f*a.watch+.021f*a.land;
    const F pan=.245f*aim.other+.025f*a.sideway+.018f*(1-2*a.handOff)*draw+
                a.watch*.068f+a.raised*.052f;
    const F roll=.012f*a.sideway-.014f*(1-2*a.handOff)*draw-.067f*a.land-.024f*a.raised;
    auto chest=compose(base,bend(pan,nod,roll));
    chest.p=chest.p+up*(.0031f*a.breath-.010f*a.land-.004f*a.raised);
    return chest;
}
V inFrame(const Space& before,const Space& after,V point){
    const V d=point-before.p;
    const F inv=1.f/dot(before.x,before.x);
    return after.p+after.dir({dot(d,before.x),dot(d,before.y),dot(d,before.z)})*inv;
}
// The rig supplies a full elbow configuration. Project it into the plane
// of the new wrist path so both arm lengths, both twist helpers and the
// glove cuff stay attached without an arbitrary up-vector flip.
void reach(U id,U side,const Performance& a,V orb,const Space& chest){
    const Person& actor=motion.people[id];
    const U j=actor.first+5+5*side;
    Space& upper=global[j];
    Space& fore=global[j+1];
    Space& twist=global[j+2];
    Space& hand=global[j+3];
    const V shoulder=upper.p,elbow=fore.p,wrist=hand.p;
    const V u=elbow-shoulder,l=wrist-elbow;
    const F A=len(u),B=len(l);
    const F leader=side?1.f-a.handOff:a.handOff;
    constexpr F reachScale[]={1.05f,.90f,.82f,.96f,1.12f};
    const F strength=a.strength*reachScale[id];
    const F direction=side?1.f:-1.f;
    const F time=a.beat+.185f*(leader-.5f);
    const Beat b=beatAt(time),w=beatAt(time-.094f);
    const F reach=strength*(.56f+.44f*leader);
    const V centre=wrist+hand.y*.075f;
    const V radial=unit(centre-orb);
    const V tangent=unit(cross(chest.z,radial));
    // The shaping hand traces a longer arc. The lower palm catches the
    // return. The elbow starts around the arc just ahead of the wrist.
    // Each hand has its own return path. A slight rotation during the
    // hold keeps the palm alive without shaking the light or the fingers.
    const F arc=a.cycle*(31+3*id+side)+2.68f*side+1.19f*id;
    constexpr F shape[]={1.14f,.89f,.76f,1.11f,.85f};
    const F idle=shape[id]*(1-.6f*w.cast);
    F turn=direction*reach*shape[id]*(-.021f*b.open+.033f*b.cast-.007f*b.settle)
          +idle*(.0063f*sn(arc)+.0031f*cs(arc*2.f+1.3f));
    F relax=((id==1||id==2)?.0035f:.0018f)+reach*(.036f*b.cast-.0085f*b.gather+.005f*b.settle);
    F lift=reach*(.017f*b.gather+.019f*b.cast-.012f*b.settle)+idle*.0036f*cs(arc);
    F push=reach*(-.015f*b.gather+.028f*b.cast-.006f*b.settle)+idle*.0052f*sn(arc+.9f);
    V target=wrist+radial*relax+tangent*turn+chest.y*lift+chest.z*push;
    const V line=unit(target-shoulder);
    F length=len(target-shoulder);
    const F limit=(A+B)*.982f;
    const F soft=.037f;
    if(length>limit-soft){
        F x=(length-limit+soft)/soft;
        length=limit-soft/(1.f+x);
    }
    target=shoulder+line*length;
    const F along=(A*A-B*B+length*length)/(2.f*length);
    const V pole=u+chest.x*(direction*.022f*reach*(a.lead.cast-.5f*a.lead.open));
    const V elbowNow=shoulder+line*along+unit(pole-line*dot(pole,line))*root(A*A-along*along);
    const V oldDir=unit(l),nextDir=unit(target-elbowNow);
    upper=swing(upper,unit(u),unit(elbowNow-shoulder));
    fore=swing(fore,oldDir,nextDir);
    fore.p=elbowNow;
    twist=swing(twist,oldDir,nextDir);
    twist.p=elbowNow+nextDir*len(twist.p-elbow);
    // The two short rigs have a separate forearm skinning helper.
    const U helper=actor.first+actor.count-2+side;
    global[helper]=swing(global[helper],oldDir,nextDir);
    global[helper].p=elbowNow;
    const V was=unit(orb-centre);
    const V now=unit(orb-(target+hand.y*.075f));
    hand=swing(hand,was,unit(mix(was,now,.76f)));
    hand.p=target;
    const F sign=(id==1||id==2)?1.f:-1.f;
    F flex=sign*reach*(.078f*w.open-.094f*w.cast+.021f*w.settle);
    F roll=direction*reach*(.082f*w.gather-.118f*w.cast+.038f*w.settle);
    flex+=sign*.039f*idle*sn(arc-.17f);
    roll+=.044f*idle*cs(arc-.39f);
    hand=compose(hand,bend(roll,flex,.053f*direction*reach*(w.cast-w.gather)+.026f*sn(arc)));
    // A gentle correction keeps extension in the original rig's range.
    const V d=unit(hand.y);
    const F flexion=1.f-dot(d,nextDir);
    const F easeOff=.057f+.242f*flexion/(.198f+flexion);
    hand=swing(hand,d,unit(mix(d,nextDir,easeOff)));
    hands[id*2+side]=hand.p+hand.y*.075f;
    grip[id*2+side]={time,strength,leader,w.gather,w.cast,
        sat(.12f+strength*(.36f*b.gather+.96f*b.cast))};
}
