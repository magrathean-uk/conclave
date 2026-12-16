#include "mesh.hpp"
#include "woodland.hpp"
#define API(name) extern "C" __attribute__((export_name(#name)))
Storage<990000,3600000> worldData;
Storage<190000,900000> castData;
Mesh world,cast;
API(buffers) Mesh* buffers(int dynamic){return dynamic?&cast:&world;}
API(init) U init(int plants){Mesh w=worldData.mesh();wood::make(w,plants!=0);world=w;cast=castData.mesh();return world.nv;}
API(hearthStart) U hearthStart(){return wood::hearthOffset;}
API(count) U count(int dynamic,int indices){Mesh& m=dynamic?cast:world;return indices?m.ni:m.nv;}
#include "circle.hpp"
struct State {
    V orbs[5],colours[5];
    V eye,target;
    F fov,pulse,fire,time;
} state;
U actorRanges[6];
API(frame) State* frame(F t){
    cast=castData.mesh();
    state.time=t;
    state.pulse=sq(sq(sq(.5f+.5f*cs(t*tau/24-.96f))));
    state.fire=.94f+.09f*sn(13*t)+.08f*cs(18.1f*t)+.064f*sn(23.9f*t)+.26f*state.pulse;
    for(int j=0;j<5;j++){
        actorRanges[j]=cast.ni;
        state.orbs[j]=circle::actor(cast,j,t,state.pulse);
        state.colours[j]=rgb(circle::colours[j]);
    }
    actorRanges[5]=cast.ni;
    return &state;
}
struct Shot {V target; F angle,pitch,range,lens;};
Shot live;
API(camera) State* camera(int mode,F orbit,F pitch,F zoom,F aspect,F blend){
    Shot s={{0,1.07f,-.45f},0,.146f,6.55f,.685f};
    if(mode==1)s={{0,.57f,0},.22f,.419f,2.51f,.773f};
    if(mode>=2&&mode<=6){
        int id=mode-2;
        // Look across the casting arm to keep each face above the orb.
        // The central crest needs a little more vertical room.
        constexpr F side[]={-.57f,-.56f,.48f,.56f,.665f};
        F y=(id==2?1.432f:1.365f)*circle::scales[id];
        s={circle::feet[id]+up*y+ring(circle::turns[id])*.26f,
           circle::turns[id]+side[id],id==2?.007f:.062f,1.56f,id==2?1.035f:.945f};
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
    // Fixed shots must be independent of the previous view. Interpolating a
    // full turn through the nearest angle can retain a few bits of rounding.
    if(blend>=1.f)live=s;
    else{
        F shortest=tau*(frac((s.angle-live.angle)/tau+.5f)-.5f);
        live.target=mix(live.target,s.target,blend);
        live.angle+=shortest*blend;
        live.pitch+=(s.pitch-live.pitch)*blend;
        live.range+=(s.range-live.range)*blend;
        live.lens+=(s.lens-live.lens)*blend;
    }
    state.target=live.target;
    state.eye=live.target+(ring(live.angle)*cs(live.pitch)+up*sn(live.pitch))*live.range;
    F clearance=.22f+.69f*smooth((len(state.eye*V{1,0,1})-2.7f)/.68f);
    state.eye.y=max(state.eye.y,wood::height(state.eye.x,state.eye.z)+clearance);
    state.fov=live.lens;
    return &state;
}

#include "atmosphere.hpp"
#include "spatial.hpp"
#include "compress.hpp"
// The block encoder reuses the temporary sort space after prepare().
U textureBytes[bc::edge*bc::edge];
U* bc::pixels=textureBytes;
U* bc::output=spatial::scratch;
API(prepare) U prepare(){
    spatial::sort(world,wood::hearthOffset);
    spatial::bake(world);
    return spatial::total;
}
API(groups) spatial::Range* groups(){return spatial::ranges;}
API(probes) unsigned char* probes(){return spatial::baked;}
API(texels) U* texels(){return bc::pixels;}
API(compress) U compress(U n){return bc::encode(n);}
API(blocks) U* blocks(){return bc::output;}
API(spans) U* spans(){return actorRanges;}
API(conditions) air::Conditions* conditions(F t,int weather,F since,F wet,F snow,F dawn,F wind){
    return air::evaluate(t,weather,since,wet,snow,dawn,wind);
}
API(groundLevel) F groundLevel(F x,F z){return wood::height(x,z);}

// Per-instance transforms for the scanned foliage. The glTF source is packed
// into a shared, quantised mesh for each variant at asset preparation time.
struct Plant {V centre;F scale,cosine,sine,colour,kind;};
Plant undergrowth[84];
API(plantData) Plant* plantData(){return undergrowth;}
API(plantBatch) int plantBatch(int k){
    if(k<0||k>=10)return 0;
    Random rng{254813u+U(k)*8881u};
    int count=k==0?12:k<5?26:64;
    for(int i=0;i<count;i++){
        F a=F(i)*2.399963f+.71f*k+rng(-.2f,.2f);
        F d=rng(3.03f,k<5?7.35f:6.62f);
        F scale=k<5?rng(.72f,1.51f):rng(1.17f,2.27f);
        if(k==0){
            // Make space for the chapel's window and the camera track.
            a=F(i)*tau/count+.134f;
            d=rng(9.63f,13.47f);
            if(cs(a)<-.77f)d+=3.1f;
            scale=rng(.64f,1.16f);
        }
        V p=wood::ground(ring(a)*d);
        p.y-=k==0?.09f:.015f;
        F spin=rng()*tau;
        undergrowth[i]={p,scale,cs(spin),sn(spin),rng(.72f,1.23f),F(k)};
    }
    return count;
}

API(crownVertices) canopy::Vertex* crownVertices(){return canopy::foliage;}
API(crownIndices) U* crownIndices(){return canopy::order;}
API(crownCount) U crownCount(){return canopy::count;}
