#include "mesh.hpp"
#include "woodland.hpp"
#define API(name) extern "C" __attribute__((export_name(#name)))
Storage<990000,3600000> worldData;
Storage<190000,900000> castData;
Mesh world,cast;
API(buffers) Mesh* buffers(int dynamic){return dynamic?&cast:&world;}
API(init) U init(){Mesh w=worldData.mesh();wood::make(w);world=w;cast=castData.mesh();return world.nv;}
API(hearthStart) U hearthStart(){return wood::hearthOffset;}
API(count) U count(int dynamic,int indices){Mesh& m=dynamic?cast:world;return indices?m.ni:m.nv;}
#include "circle.hpp"
struct State {
    V orbs[5],colours[5];
    V eye,target;
    F fov,pulse,fire,time;
} state;
API(frame) State* frame(F t){
    cast=castData.mesh();
    state.time=t;
    state.pulse=sq(sq(sq(.5f+.5f*cs(t*tau/24-.96f))));
    state.fire=.94f+.09f*sn(13*t)+.08f*cs(18.1f*t)+.064f*sn(23.9f*t)+.26f*state.pulse;
    for(int j=0;j<5;j++){
        state.orbs[j]=circle::actor(cast,j,t,state.pulse);
        state.colours[j]=rgb(circle::colours[j]);
    }
    return &state;
}
struct Shot {V target; F angle,pitch,range,lens;};
Shot live;
API(camera) State* camera(int mode,F orbit,F pitch,F zoom,F aspect,F blend){
    Shot s={{0,1.07f,-.45f},0,.146f,6.55f,.685f};
    if(mode==1)s={{0,.57f,0},.22f,.419f,2.51f,.773f};
    if(mode>=2&&mode<=6){
        int id=mode-2;
        s={circle::feet[id]+up*(1.335f*circle::scales[id])+ring(circle::turns[id])*.14f,
           circle::turns[id]*.81f+(id==2?.27f:0.f),.09f,1.51f,1.32f};
    }
    if(mode==7){
        F a=state.time*.14f;
        s={{0,1.f,-.55f},sn(a)*.64f,.19f+.105f*cs(a*.87f),5.95f+.46f*cs(a),.68f};
    }
    s.angle+=orbit;
    s.pitch=max(-.076f,min(1.25f,s.pitch+pitch));
    s.range*=max(.45f,min(1.26f,zoom));
    V aim=ring(s.angle);
    if(mode==0||mode==7){
        // Lift the rear orbit gradually so the viewer can see over the cloaks.
        s.pitch=max(s.pitch,.11f+.39f*smooth((.6f-aim.z)*.67f));
        F safe=6.92f/max(.01f,cs(s.pitch));
        if(s.range>safe){s.lens*=s.range/safe;s.range=safe;}
    }else{
        // Shorten the dolly in front of a neighbouring performer, opening
        // the lens by the same factor to preserve the framing of the subject.
        F limit=s.range;
        for(int j=0;j<5;j++){
            if(mode==j+2)continue;
            V delta=circle::feet[j]-s.target;
            delta.y=0;
            F along=dot(delta,aim);
            if(along<=0)continue;
            F side=len(delta-aim*along);
            F weight=1-smooth((side-.43f)/.48f);
            F cut=max(.82f,(along-.72f)/max(.01f,cs(s.pitch)));
            limit=min(limit,s.range+weight*(cut-s.range));
        }
        s.lens*=s.range/limit;s.range=limit;
    }
    F fit=(mode==0||mode==7)?1.51f:mode==1?1.19f:.63f;
    s.lens*=max(1,fit/max(.33f,aspect));
    F shortest=tau*(frac((s.angle-live.angle)/tau+.5f)-.5f);
    live.target=mix(live.target,s.target,blend);
    live.angle+=shortest*blend;
    live.pitch+=(s.pitch-live.pitch)*blend;
    live.range+=(s.range-live.range)*blend;
    live.lens+=(s.lens-live.lens)*blend;
    state.target=live.target;
    state.eye=live.target+(ring(live.angle)*cs(live.pitch)+up*sn(live.pitch))*live.range;
    F clearance=.22f+.69f*smooth((len(state.eye*V{1,0,1})-2.7f)/.68f);
    state.eye.y=max(state.eye.y,wood::height(state.eye.x,state.eye.z)+clearance);
    state.fov=live.lens;
    return &state;
}
