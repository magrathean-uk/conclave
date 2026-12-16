// The five head transforms follow the source skeleton in the same UBO.
// Shadow and colour passes share the same eyelid and wrist articulation.
struct Cast {
    joint:array<mat3x4f,210>,
    expression:array<vec4f,5>
}
@group(1) @binding(0) var<uniform> rig:Cast;
@group(1) @binding(1) var coat:texture_2d<f32>;
@group(1) @binding(2) var cloth:texture_2d<f32>;
@group(1) @binding(3) var faceMap:texture_2d<f32>;
@group(1) @binding(4) var skin:texture_2d<f32>;
@group(1) @binding(5) var portrait:texture_2d<f32>;
struct VertexIn {
    @location(0) pos:vec4f, @location(1) normal:vec4f, @location(2) uv:vec2f,
    @location(3) bones:vec4u, @location(4) weights:vec4f, @location(5) detail:vec4f
}
struct Dressed {
    @builtin(position) pos:vec4f, @location(0) world:vec3f, @location(1) normal:vec3f,
    @location(2) uv:vec2f, @location(3) layer:vec4f, @location(4) @interpolate(flat) id:u32,
    @location(5) local:vec3f
}
struct SkinSurface {
    @location(0) albedo:vec4f, @location(1) normal:vec4f,
    @location(2) emit:vec4f, @location(3) params:vec4f
}
fn skinning(v:VertexIn)->mat3x4f{
    let b=v.bones;
    let w=v.weights;
    if(w.x==1.0){return rig.joint[b.x];}
    return rig.joint[b.x]*w.x+rig.joint[b.y]*w.y+rig.joint[b.z]*w.z+rig.joint[b.w]*w.w;
}
fn identity(b:u32)->u32{
    if(b>=205u){return b-205u;}
    return u32(b>=53u)+u32(b>=76u)+u32(b>=99u)+u32(b>=152u);
}
fn expressive(v:VertexIn,id:u32)->vec3f{
    let mood=rig.expression[id];
    var p=v.pos.xyz+vec3f(0,v.detail.zw)*(mood.x/64.0);
    if(v.pos.w>.025&&v.pos.w<.08){
        let follow=select(.21,.79,v.pos.w>.055);
        p.y+=v.uv.x*mood.z*mix(follow,.4,mood.x);
    }
    return p;
}
@vertex fn person(v:VertexIn)->Dressed{
    let id=identity(v.bones.x);
    let transform=skinning(v);
    let local=expressive(v,id);
    let p=vec4f(local,1)*transform;
    let n=vec4f(v.normal.xyz,0)*transform;
    return Dressed(project(p),p,n,v.uv,vec4f(v.detail.xy,v.normal.w,v.pos.w),id,local);
}
@vertex fn silhouette(v:VertexIn,@builtin(instance_index) passID:u32)->@builtin(position) vec4f{
    let p=vec4f(expressive(v,identity(v.bones.x)),1)*skinning(v);
    if(passID==0u){return moonClip(p);}
    return localView(p,passID-1u);
}
const irisTones=array<vec3f,5>(vec3f(.35,.39,.34),vec3f(.31,.419,.469),vec3f(.258,.166,.122),
    vec3f(.292,.394,.433),vec3f(.321,.205,.105));
// Intersect the viewing ray with the two curved spectacle lenses before
// shading the underlying surface. The bridge, arms and surrounds are 3D.
fn lensGlint(a:Dressed,v:vec3f)->vec3f{
    let roundFrame=a.id==4u;
    if((!roundFrame&&a.id!=2u)||a.local.z<.045||a.local.z>.201){return vec3f(0);}
    let headMatrix=rig.joint[205u+a.id];
    let ray=norm((headMatrix*v).xyz);
    if(ray.z<.19){return vec3f(0);}
    let param=select(vec4f(.00545,.2398,.039,.0317),vec4f(.0011,.2198,.0417,.0342),roundFrame);
    let height=select(.0195,.0229,roundFrame);
    let offset=a.local-vec3f(param.xy,select(.199,.1998,roundFrame));
    var p=offset-ray*(offset.z/ray.z);
    for(var i=0;i<2;i++){
        let sag=.094*p.y-.014*sq(p.x/.074);
        p=offset+ray*((sag-offset.z)/ray.z);
    }
    if(p.z<offset.z){return vec3f(0);}
    let shape=select(vec2f(.205,.19),vec2f(.69,.58),roundFrame);
    let x=(abs(p.x)-param.z)/param.w;
    let y=(p.y-.00124*x)/height;
    let uv=vec2f(x/(1+select(.035,.103,roundFrame)*y),y);
    if(any(abs(uv)>=vec2f(1))){return vec3f(0);}
    let angle=uv*uv*shape/(1.0-(1.0-shape)*uv*uv);
    let rad=angle.x+angle.y;
    if(rad>=1.0){return vec3f(0);}
    let normal=norm(vec4f(5.11*p.x+.06*x,.102*y-.094,1,0)*headMatrix);
    let direction=reflect(-v,normal);
    let fresnel=.023+.27*pow(1.0-sat(dot(v,normal)),3.0);
    let sky=vec3f(.195,.365,.59)*smoothstep(.02,.68,direction.y);
    let orbDir=norm(f.orb[a.id].xyz-a.world);
    let spell=f.tint[a.id].rgb*(6.0*pow(sat(dot(direction,orbDir)),48.0)+.55*smoothstep(.4,1.0,-y));
    let strip=vec3f(.46,.623,.85)*.42*smoothstep(.18,.06+1.0,direction.y+.29*x);
    return (sky+spell+strip)*fresnel*(1.0-smoothstep(.88,1.0,rad));
}
fn eye(a:Dressed,n:vec3f,v:vec3f,pixel:f32)->SkinSurface{
    let mood=rig.expression[a.id];
    let xy=a.layer.xy*.025;
    let iris=xy-mood.yz+vec2f(.00027*sign(a.local.x),0);
    let r=length(iris)/.0071;
    let aa=clamp(pixel*120.0,.021,.24);
    let angle=atan2(iris.y,iris.x+1e-8);
    let streaks=.091*sin(angle*48+r*6)+.083*cos(angle*33-r*4)+.056*sin(angle*71+r*3);
    var colour=irisTones[a.id]*(.89+streaks+.17*cos(r*8));
    colour*=1.0-.57*smoothstep(.77,.94,r);
    colour=mix(vec3f(.046,.034,.036),colour,smoothstep(.43-aa,.43+aa,r));
    let sclera=vec3f(.622,.571,.536)*(1.0-.39*smoothstep(.003,.015,abs(xy.x)));
    colour=mix(colour,sclera,smoothstep(1-aa,1+aa,r));
    let shadow=.57+.34*smoothstep(-.0047,.0008,-xy.y);
    let catchlight=pow(sat(dot(n,norm(v+norm(vec3f(-.34,.62,.78))))),310.0);
    let magic=pow(sat(dot(n,norm(v+norm(f.orb[a.id].xyz-a.world)))),420.0);
    let window=(iris-vec2f(-.0024,.00189))/max(.00076,pixel*.63);
    let pin=exp(-dot(window,window))*.75;
    let glint=vec3f(.78,.86,1)*(pin+catchlight)+f.tint[a.id].rgb*magic*1.42+lensGlint(a,v);
    return SkinSurface(vec4f(colour*shadow,.34),vec4f(n*.5+.5,.22),
        vec4f(encode(glint),0),vec4f(.02,.04,.85,.25));
}
fn poreHeight(coord:vec2f,mip:f32)->f32{
    return dot(textureSampleLevel(portrait,tiles,coord,mip).rgb,vec3f(.2,.62,.18));
}
@fragment fn dress(a:Dressed)->SkinSurface{
    let v=norm(f.eye.xyz-a.world);
    var n=norm(a.normal);
    n=select(n,-n,dot(n,v)<0.0);
    let uv=a.uv;
    // An analytic projected footprint avoids derivatives across unrelated
    // UV islands on tiny hair triangles. The same frame can be replayed.
    let pixel=f.eye.w/(max(1e-5,a.pos.w)*f.screen.y);
    let footprint=pixel/max(.49,abs(dot(n,v)));
    let head=a.layer.w>.01;
    if(a.layer.w<-.5){return eye(a,n,v,pixel);}
    var c=vec3f(0);
    var r=0.0;
    let lid=head&&a.layer.w<.08;
    let mixPlate=select(sat((a.layer.w-.1)/.9),1.0,lid);
    if(head){
        let mip=log2(max(1.0,footprint*2350.0));
        let coord=a.layer.xy;
        let level=log2(max(1.0,footprint*2450.0));
        let plate=textureSampleLevel(portrait,tiles,coord,level).rgb;
        c=mix(textureSampleLevel(faceMap,tiles,uv,mip).rgb,plate,mixPlate);
        r=mix(textureSampleLevel(skin,tiles,uv,mip-1).g,.74,mixPlate);
        if(mixPlate>.01&&pixel<.0015){
            let px=exp2(level)/1254.0;
            let X=vec2f(px,0);let Y=vec2f(0,px);
            let gx=poreHeight(coord-X,level)-poreHeight(coord+X,level);
            let gy=poreHeight(coord+Y,level)-poreHeight(coord-Y,level);
            let grad=vec4f(gx,gy,0,0)*rig.joint[205u+a.id];
            let grain=noise(a.local*1103.0)-.5;
            n=norm(n+(grad*.64+vec3f(0,grain*.044,grain*.019))*mixPlate);
        }
    }else{
        let mip=log2(max(1.0,footprint*663.0));
        c=textureSampleLevel(coat,tiles,uv,mip).rgb;
        r=textureSampleLevel(cloth,tiles,uv,mip-1).g;
        let lining=vec3f(.071,.062,.075)*(.94+.12*sin(a.layer.y*2460.0));
        c=mix(c,lining,a.layer.x);
        r=mix(r,.95,a.layer.x);
    }
    var shine=vec3f(0);
    if(head){shine=lensGlint(a,v);}
    if(lid){
        // A fine lash line, occluded upper lid fold and a damp lower rim.
        let upper=a.layer.w>.055;
        let margin=a.uv.y*.025;
        let edge=(1.0-smoothstep(.00022,.00104+pixel*.4,margin))*a.uv.x;
        let crease=1.0-smoothstep(0.0,.00162,abs(margin-.0041));
        c*=1.0-select(.18,.591,upper)*edge-select(.046,.153,upper)*crease*a.uv.x;
        r=mix(r,.21,edge);
        shine+=vec3f(.023,.017,.016)*edge*select(1.0,.23,upper);
    }
    let flesh=smoothstep(.042,.148,c.r-c.b)*smoothstep(.26,.55,c.r);
    let hair=select(0.0,1.0-flesh,head);
    let clothMask=select(1.0-flesh,0.0,head);
    let wet=f.wind.z*(1.0-.79*flesh);
    let weave=noise(a.local*143.0);
    let fibre=vec3f(1.0+(weave-.5)*.22*clothMask);
    let tint=norm(f.tint[a.id].rgb);
    var base=c*c*fibre;
    base*=mix(vec3f(1),vec3f(.67,.69,.72)+tint*.84,clothMask);
    base*=mix(vec3f(1),vec3f(.71,.69,.68),flesh);
    var gloss=mix(.44+.34*r,.54+.143*r,flesh);
    gloss=mix(gloss,.79,hair);
    let frost=smoothstep(.54,.98,n.y)*f.wind.w*(1.0-flesh);
    let cover=frost*smoothstep(.31,.67,noise(a.world*13.0)+.32*frost);
    base=mix(base*(1.0-.19*wet),vec3f(.67,.77,.86),cover);
    gloss=mix(gloss,.316,wet*.63);
    let ao=mix(.35,1.0,smoothstep(-.03,.15,a.world.y))*(.19+.81*a.layer.z);
    let aniso=hair*.37+clothMask*.27;
    return SkinSurface(vec4f(sqrt(positive(base)),gloss),vec4f(n*.5+.5,.12*wet),
        vec4f(encode(shine),0),vec4f(aniso,flesh*.232,ao,select(.84,.25,head||flesh>.18)));
}
