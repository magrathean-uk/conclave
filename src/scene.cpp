#include "mesh.hpp"
#include "woodland.hpp"
#define API(name) extern "C" __attribute__((export_name(#name)))
Storage<990000,3600000> worldData;
Storage<215000,1010000> castData;
Mesh world,cast;
API(buffers) Mesh* buffers(int dynamic){return dynamic?&cast:&world;}
API(init) U init(int plants){Mesh w=worldData.mesh();wood::make(w,plants!=0);world=w;cast=castData.mesh(true);return world.nv;}
API(hearthStart) U hearthStart(){return wood::hearthOffset;}
#include "circle.hpp"
#include "atmosphere.hpp"
#include "guest.hpp"
struct State {
    V orbs[5],colours[5];
    V eye,target;
    F fov,pulse,fire,time;
} state;
double clock=0;
U actorRanges[7],baseCount=0,hairStart=0;
API(baseVertices) U baseVertices(){return baseCount;}
API(guestHairStart) U guestHairStart(){return hairStart;}
// The drive and the settled snow come from conditions() for the same moment.
// Without them, as in WebGL, the guest keeps the look of the default snow.
API(guestCue) void guestCue(double t,F breeze,F drive,F snow){
    guest::cue=t;ensemble::visit=F(t);
    guest::wind=drive>=0?breeze*drive/air::snowDrive:breeze;
    guest::flakes=snow>=0?sat(snow):1.f;
}
API(guestShot) int guestShot(double t){return t<0?-1:guest::shotAt(F(t));}
API(frame) State* frame(double t){
    clock=t;
    cast=castData.mesh(true);
    // The WebGL shaders and the scarf count in 32 bits. They start again when the
    // wind stands almost as it does at the start, as gpu.js does.
    state.time=looped(t,28186.97);
    state.pulse=sq(sq(sq(.5f+.5f*cs(looped(t,24)*tau/24-.96f))));
    state.fire=.94f+.09f*sn(angleAt(t,13))+.08f*cs(angleAt(t,18.1f))+.064f*sn(angleAt(t,23.9f))+.26f*state.pulse;
    const F loop=looped(t,ensemble::seconds);
    for(int j=0;j<5;j++){
        actorRanges[j]=cast.ni;
        state.orbs[j]=circle::actor(cast,j,loop,state.pulse);
        state.colours[j]=rgb(circle::colours[j]);
    }
    actorRanges[5]=cast.ni;
    baseCount=cast.nv;
    guest::animate(cast,state.time);
    actorRanges[6]=cast.ni;
    hairStart=guest::cue<0?cast.ni:guest::hairs;
    return &state;
}
// What the last camera() call aims for, before it blends with the previous view.
F aimLens=0,aimFit=0,aimPitch=0;
API(viewLens) F viewLens(){return aimLens;}
API(viewFit) F viewFit(){return aimFit;}
API(viewPitch) F viewPitch(){return aimPitch;}
API(guestCamera) void guestCamera(F aspect){
    guest::camera(state.eye,state.target,state.fov,aspect);
    aimFit=0;
}
struct Shot {V target; F angle,pitch,range,lens;};
Shot live;
API(camera) State* camera(int mode,F orbit,F pitch,F zoom,F aspect,F blend,F detail){
    const F portrait=detail>0?sat(detail):0.f;
    const F pair=mode==5?ensemble::fade(F(guest::cue),12.59f,13.32f):0.f;
    Shot s={{0,1.07f,-.45f},0,.146f,6.55f,.685f};
    if(mode==1)s={{0,.57f,0},.22f,.419f,2.51f,.773f};
    if(mode>=2&&mode<=6){
        int id=mode-2;
        // Frame face and palms with a longer lens than the wide scene.
        constexpr F side[]={-.33f,-.28f,.29f,.303f,.32f};
        constexpr F y[]={1.43f,1.276f,1.28f,1.317f,1.34f};
        V centre=circle::feet[id]+up*y[id]+ring(circle::turns[id])*.147f;
        const Space& face=ensemble::skull[id];
        // The eyes move with the original breathing track. Keep a little
        // movement in frame, without transmitting each glance to the camera.
        V eye=ensemble::heads[id]-unit(face.z)*.041f;
        V close=mix(eye,circle::feet[id]+up*(y[id]+.205f)+ring(circle::turns[id])*.129f,.24f)-up*.068f;
        s={mix(centre,close,portrait),circle::turns[id]+side[id]*(1-.32f*portrait),
           .058f-.036f*portrait,1.603f-.307f*portrait,.659f-.249f*portrait};
        // Give the rider room without following every bob of his head.
        if(pair>0){
            V sideSeat=ring(circle::turns[id]+pi*.5f);
            s.target=s.target+(sideSeat*(.053f+.056f*portrait)+up*(.026f*portrait))*pair;
            s.lens+=.039f*portrait*pair;
        }
    }
    if(mode==7){
        F a=angleAt(clock,.14f);
        s={{0,1.f,-.55f},sn(a)*.64f,.19f+.105f*cs(angleAt(clock,.14f*.87f)),5.95f+.46f*cs(a),.68f};
    }
    s.angle+=orbit;
    const F level=s.pitch,tilted=level+pitch;
    s.pitch=max(-.076f,min(1.25f,tilted));
    s.range*=max(.45f,min(1.26f,zoom));
    V aim=ring(s.angle);
    // Five across is only a thin band on an upright screen. Start there with
    // the whole circle, just inside the frame. Then drift to each side in turn
    // and move closer on the way. Wider screens keep the still shot.
    const F tall=mode==0?smooth((.85f-aspect)/.3f):0.f;
    const F swing=sn(angleAt(clock,.12f));
    s.target=s.target+ring(s.angle+pi*.5f)*(swing*tall);
    if(mode==0||mode==7){
        // Lift the rear orbit gradually so the viewer can see over their shoulders.
        s.pitch=max(s.pitch,.11f+.39f*smooth((.6f-aim.z)*.67f));
        // The drift takes a little of the room allowed behind the camera.
        F safe=(6.92f-.08f*tall)/max(.01f,cs(s.pitch));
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
    // Mark spreads his palms further to the sides. Protect that width on
    // tall screens while keeping the same close framing on the eyes.
    F handsFit=mode==3?.91f:.68f;
    F fit=(mode==0||mode==7)?mix(1.51f,mix(1.25f,.9f,swing*swing),tall):mode==1?1.19f:handsFit+(.757f-handsFit)*portrait;
    fit=mix(fit,.771f+.28f*portrait,pair);
    s.lens*=max(1,fit/max(.33f,aspect));
    aimLens=s.lens;aimFit=fit;
    // Return the argument itself when no limit applied, without rounding.
    aimPitch=s.pitch==tilted?pitch:s.pitch-level;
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

#include "spatial.hpp"
#include "compress.hpp"
// Both renderers upload the forest once and never read it again. The block encoder
// then takes its memory for the pixels and the temporary sort space for the blocks.
static_assert(sizeof(worldData.v)>=bc::edge*bc::edge*sizeof(U));
U* bc::pixels=reinterpret_cast<U*>(worldData.v);
U* bc::output=spatial::scratch;
// WebGL needs the same draw ranges, but has no probe texture.
API(sortWorld) U sortWorld(){
    spatial::sort(world,wood::hearthOffset);
    return spatial::total;
}
API(prepare) U prepare(){
    U count=sortWorld();
    spatial::bake(world);
    return count;
}
API(groups) spatial::Range* groups(){return spatial::ranges;}
API(probes) unsigned char* probes(){return spatial::baked;}
API(texels) U* texels(){return bc::pixels;}
API(compress) U compress(U n){return bc::encode(n);}
API(blocks) U* blocks(){return bc::output;}
// Vertices from first to last as the renderers upload them, with what moves apart
// from the colours, which never change. They borrow the sort space too, so a batch
// lasts until the next call of streams() or compress(). The cast fits in one batch.
struct Dye {V c; F mat;};
struct Streams {V* p; short* n; Dye* dye; U count;} streamed;
API(streams) Streams* streams(int dynamic,U first,U last,bool dyes){
    using Lanes=F __attribute__((ext_vector_type(4),aligned(4)));
    using Whole=int __attribute__((ext_vector_type(4)));
    using Packed=short __attribute__((ext_vector_type(4)));
    constexpr U batch=sizeof(castData.v)/sizeof(Vertex);
    static_assert(sizeof(spatial::scratch)>=batch*(sizeof(V)+sizeof(Packed)+sizeof(Dye)));
    U* room=spatial::scratch;
    streamed={reinterpret_cast<V*>(room),reinterpret_cast<short*>(room+3*batch),
        reinterpret_cast<Dye*>(room+5*batch),last-first<batch?last-first:batch};
    const Vertex* v=(dynamic?cast:world).v+first;
    auto* n=reinterpret_cast<Packed*>(streamed.n);
    for(U i=0;i<streamed.count;i++){
        streamed.p[i]=v[i].p;
        // The fourth lane is part of the colour, and no shader reads it. A normal of a
        // very small face can be longer than 1 by rounding, and must not wrap round.
        const Whole four=__builtin_convertvector(*reinterpret_cast<const Lanes*>(&v[i].n)*32767.f,Whole);
        n[i]=__builtin_convertvector(__builtin_elementwise_min(__builtin_elementwise_max(four,Whole(-32767)),Whole(32767)),Packed);
    }
    if(dyes)for(U i=0;i<streamed.count;i++)streamed.dye[i]={v[i].c,v[i].mat};
    return &streamed;
}
API(spans) U* spans(){return actorRanges;}
API(conditions) air::Conditions* conditions(double t,int weather,double since,F wet,F snow,F dawn,F wind,F rain0,F flake0,F drive0){
    return air::evaluate(t,weather,since,wet,snow,dawn,wind,rain0,flake0,drive0);
}
API(airDrive) F airDrive(){return air::drive;}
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
        V p=wood::clearPath(wood::ground(ring(a)*d),.52f);
        p.y-=k==0?.09f:.015f;
        F spin=rng()*tau;
        undergrowth[i]={p,scale,cs(spin),sn(spin),rng(.72f,1.23f),F(k)};
    }
    return count;
}

API(crownVertices) canopy::Vertex* crownVertices(){return canopy::foliage;}
API(crownIndices) U* crownIndices(){return canopy::order;}
API(crownCount) U crownCount(){return canopy::count;}
