@group(1) @binding(2) var localMap:texture_depth_2d_array;
@group(1) @binding(3) var irradiance:texture_3d<f32>;
@group(1) @binding(4) var albedo:texture_2d<f32>;
@group(1) @binding(5) var normals:texture_2d<f32>;
@group(1) @binding(6) var emit:texture_2d<f32>;
@group(1) @binding(7) var params:texture_2d<f32>;
@group(1) @binding(8) var depth:texture_depth_2d;
fn visibility(p:vec3f,side:u32,spread:f32)->f32{
    let s=localView(p,side);
    let uv=toUV(s);
    let compare=s.z/max(s.w,0.001)-0.00053;
    if(s.w<0.06||compare>1.0||compare<0.0||any(abs(uv-0.5)>vec2f(0.5))){return 1.0;}
    let pixel=spread/f32(textureDimensions(localMap).x);
    let radius=vec2f(0.83,0.49)*pixel;
    let b=vec2f(-radius.y,radius.x);
    let a=textureSampleCompareLevel(localMap,compareDepth,uv+radius,side,compare)+
          textureSampleCompareLevel(localMap,compareDepth,uv-radius,side,compare);
    let c=textureSampleCompareLevel(localMap,compareDepth,uv+b,side,compare)+
          textureSampleCompareLevel(localMap,compareDepth,uv-b,side,compare);
    var sum=0.25*(a+c);
    if(side<6u&&p.y<0.21&&p.x*p.x+p.z*p.z>0.53){
        let r=vec2f(0.201,0.979)*pixel*3.11;
        let l=vec2f(r.y,-r.x);
        let extras=textureSampleCompareLevel(localMap,compareDepth,uv+r,side,compare)+
                   textureSampleCompareLevel(localMap,compareDepth,uv-r,side,compare)+
                   textureSampleCompareLevel(localMap,compareDepth,uv+l,side,compare)+
                   textureSampleCompareLevel(localMap,compareDepth,uv-l,side,compare);
        sum=mix(sum,extras*0.25,0.45);
    }
    return 0.137+0.863*sum;
}
fn softMoon(p:vec3f)->f32{
    let q=moonClip(p);
    let uv=toUV(q);
    if(any(abs(uv-0.5)>vec2f(0.5))){return 0.42;}
    if(dot(p,p)>120.0&&f.style.w<0.5){return sunVisibility(p);}
    let r=vec2f(1.38,0.82)/f32(textureDimensions(sunMap).x);
    let l=vec2f(-r.y,r.x);
    let z=q.z-0.00068;
    return 0.25*(textureSampleCompareLevel(sunMap,compareDepth,uv+r,z)+
                 textureSampleCompareLevel(sunMap,compareDepth,uv-r,z)+
                 textureSampleCompareLevel(sunMap,compareDepth,uv+l,z)+
                 textureSampleCompareLevel(sunMap,compareDepth,uv-l,z));
}
fn cubeSide(d:vec3f)->u32{
    let v=abs(d);
    if(v.x>max(v.y,v.z)){return select(1u,0u,d.x>0.0);}
    if(v.y>v.z){return select(3u,2u,d.y>0.0);}
    return select(5u,4u,d.z>0.0);
}
// Smith visibility and anisotropic GGX for brushed gilt and woven cloth.
struct Material{
    base:vec3f, rough:f32, metal:f32, aniso:f32, scatter:f32
}
fn brdf(m:Material,n:vec3f,v:vec3f,l:vec3f,tan:vec3f)->vec3f{
    let h=norm(v+l);
    let nh=sat(dot(n,h));
    let nl=sat(dot(n,l));
    let nv=max(0.05,dot(n,v));
    let vh=sat(dot(v,h));
    let aa=max(0.065,sq(m.rough));
    let ax=aa*(1.0+m.aniso);
    let ay=aa*(1.0-0.64*m.aniso);
    let ht=dot(h,tan);
    let hb=dot(h,cross(n,tan));
    let ndf=1.0/(pi*ax*ay*sq(sq(ht/ax)+sq(hb/ay)+sq(nh))+0.00003);
    let vis=0.5/(nl*(nv*(1.0-aa)+aa)+nv*(nl*(1.0-aa)+aa)+0.0001);
    let f0=mix(vec3f(0.039),m.base,m.metal);
    let fres=f0+(1.0-f0)*pow(1.0-vh,5.0);
    let diffuse=m.base*(1.0-m.metal)*(1.0-fres);
    let wrapped=sat((dot(n,l)+0.33)/1.33);
    let back=pow(sat(dot(-v,l)),4.0)*(1.0-nl)*0.62;
    let through=m.base*m.scatter*vec3f(1.0,0.88,0.69)*(wrapped+back);
    return (diffuse*(1.0-m.scatter)+min(vec3f(5),fres*ndf*vis*1.65))*nl+through;
}

@fragment fn lighting(q:Quad)->@location(0) vec4f{
    let xy=vec2i(q.position.xy);
    let z=textureLoad(depth,xy,0);
    let glow=textureLoad(emit,xy,0);
    let surface=textureLoad(params,xy,0);
    if(z>=0.999999||surface.b==0.0){return vec4f(glow.rgb,1);}
    let a=textureLoad(albedo,xy,0);
    let normal=textureLoad(normals,xy,0);
    let m=Material(a.rgb*a.rgb,a.a,glow.a,surface.x,surface.y);
    let portrait=surface.a>.12&&surface.a<.4;
    let jacket=surface.a>.44&&surface.a<.49;
    let ao=surface.b;
    let emission=decode(glow.rgb);
    let reflection=normal.a;
    let n=norm(normal.rgb*2.0-1.0);
    let pos=worldPos(q.uv,z);
    let geometric=n;
    let v=norm(f.eye.xyz-pos);
    let l=norm(moon);
    let d=length(pos.xz);
    let tan=norm(cross(n,select(up,vec3f(0,0,1),abs(n.y)>0.89)));
    let sky=0.5+0.5*n.y;
    let gi=textureSampleLevel(irradiance,linearClamp,(pos+vec3f(24,1,24)+0.39*n)/vec3f(48,24,48),0);
    let flash=f.weather.z;
    let day=f.weather.w;
    let amb=mix(vec3f(0.047,0.046,0.061),vec3f(0.225,0.372,0.61),sky);
    var result=m.base*amb*(0.31+gi.rgb)*(1.0+1.3*day+1.9*flash);
    result+=m.base*gi.a*flameLight*f.power.y*0.83*(0.48+sat(-n.y));
    if(portrait){
        // Broad sky bounce, with a cool modelling light opposite the hearth.
        let key=norm(vec3f(-pos.x-1.48,2.55,1.92-pos.z));
        let soft=sat(.32+.68*dot(n,key));
        result+=m.base*vec3f(.59,.68,.83)*(.16+.94*soft)*(1.0+.38*day);
    }
    if(jacket){
        // A wide strip of sky reflected in the curved leather shoulders.
        let ray=reflect(-v,n);
        let softbox=pow(sat(dot(ray,norm(vec3f(.62,.82,.41)))),7.0)+
            .74*pow(sat(dot(ray,norm(vec3f(-.72,.56,.59)))),13.0);
        result+=vec3f(.105,.125,.162)*softbox*(1.0-m.rough)*.82+m.base*vec3f(.34,.4,.52);
    }
    // Soft illumination from the two firs and the lights on the arcade.
    if(d<12.0&&pos.z<.4){
        let fir=select(vec3f(-4.19,1.51,-3.28),vec3f(4.48,1.42,-3.95),pos.x>0.0);
        let e=(pos-fir)*vec3f(1,.59,1);
        let wreath=pos-vec3f(.81,3.41,-7.98);
        let warmth=1.16*exp2(-dot(e,e)*.85)+1.4*exp2(-dot(wreath,wreath)*.84);
        result+=m.base*vec3f(1.17,.48,.153)*warmth;
    }
    let offset=pos+geometric*select(.012,.0045,portrait);
    if(dot(n,l)>0.0||m.scatter>0.0){
        let sun=softMoon(offset)*canopy(pos);
        result+=brdf(m,n,v,l,tan)*skyIrradiance()*(sun+0.24*flash);
    }
    let fresnel=pow(1.0-sat(dot(v,n)),3.0);
    if(portrait){result+=vec3f(.036,.059,.092)*fresnel*(.18+sat(dot(n,l)+.28));}
    if(surface.a>0.5){result+=vec3f(0.078,0.146,0.25)*fresnel*(0.22+1.13*sat(dot(n,l)+0.51));}
    if(d<9.0){
        let delta=source()-pos;
        let intensity=f.power.y*8.85/(0.36+dot(delta,delta));
        if(dot(n,delta)>0.0||m.scatter>0.0){
            result+=brdf(m,n,v,norm(delta),tan)*flameLight*intensity*select(select(1.0,.55,jacket),.42,portrait)*visibility(offset,cubeSide(-delta),0.98+0.37*d);
        }
        for(var j=0u;j<5u;j++){
            let dir=f.orb[j].xyz-pos;
            let d2=dot(dir,dir);
            if(d2<3.1&&(dot(n,dir)>0.0||m.scatter>0.0)){
                let light=f.tint[j].rgb*f.tint[j].rgb;
                let s=visibility(offset,6u+j,1.07);
                let falloff=(0.225+0.1*f.power.x)*sq(1.0-d2/3.1)/(0.033+d2);
                result+=brdf(m,n,v,norm(dir),tan)*light*falloff*s*select(select(1.0,.285,jacket),.48,portrait);
            }
        }
    }
    result+=fresnel*reflection*vec3f(0.04,0.085,0.115);
    return vec4f(encode(result*ao+emission),1);
}
