@group(1) @binding(0) var colour:texture_2d<f32>;
@group(1) @binding(1) var depth:texture_depth_2d;
@group(1) @binding(2) var normals:texture_2d<f32>;
@group(1) @binding(3) var fog:texture_2d<f32>;
@group(1) @binding(4) var fire:texture_2d<f32>;
@group(1) @binding(6) var contact:texture_2d<f32>;
@group(1) @binding(5) var panorama:texture_2d<f32>;
@group(1) @binding(7) var reflections:texture_2d<f32>;

fn atZ(uv:vec2f)->f32{
    return textureLoad(depth,clamp(vec2i(uv*f.screen.xy),vec2i(0),vec2i(f.screen.xy)-1),0);
}
fn sky(ray:vec3f)->vec3f{
    let y=max(0.0,ray.y);
    let t=f.aim.w;
    let uv=vec2f(atan2(ray.x,ray.z)/tau+0.5+t*0.0007,0.5-asin(y)/pi);
    let clouds=textureSampleLevel(panorama,tiles,uv,0).rgb;
    let storm=f.weather.x;
    let d=length(ray-norm(moon));
    let haze=0.68*noise(7.0*ray+t*0.012)+0.32*noise(17.0*ray);
    let layer=mix(vec3f(0.188,0.346,0.455),vec3f(0.012,0.041,0.108),smoothstep(0.0,0.67,y));
    let night=layer*(0.45+0.84*haze)+clouds*clouds*vec3f(0.12,0.24,0.44);
    let dawn=vec3f(0.28,0.36,0.51)*clouds+vec3f(0.62,0.31,0.092)*exp(-3.4*y-1.8*d);
    let orb=0.013/(0.012+d*d)+3.0*(1.0-smoothstep(0.032,0.035,d));
    return mix(night,dawn,f.weather.w)*(1.0-storm*0.61)+skyIrradiance()*orb*(1.0-storm*0.91)+f.weather.z*0.56;
}
fn reflection(p:vec3f,ray:vec3f,n:vec3f,rough:f32,seed:f32)->vec3f{
    let d=reflect(ray,n);
    let env=sky(d)*0.24;
    let origin=p+n*0.029;
    var stepSize=0.049;
    var travel=stepSize*(1.0+seed);
    var result=env;
    let axes=basis(f.aim.xyz-f.eye.xyz);
    let start=(origin-f.eye.xyz)*axes;
    let direction=d*axes;
    for(var i=0;i<16;i++){
        let point=start+direction*travel;
        let screen=clip(point,f.eye.w,f.screen.zw);
        let uv=toUV(screen);
        if(screen.w<=0.0||any(abs(uv-0.5)>vec2f(0.499))){break;}
        let delta=screen.w-viewDepth(atZ(uv));
        if(delta>0.0&&delta<stepSize*1.7+0.06){
            let border=1.0-smoothstep(0.31,0.497,max(abs(uv.x-0.5),abs(uv.y-0.5)));
            let hit=decode(textureSampleLevel(colour,linearClamp,uv,0).rgb);
            result=mix(env,hit,border*(1.0-rough));
            break;
        }
        stepSize*=1.218;
        travel+=stepSize;
    }
    // The volumetric flame itself has no surface depth to trace against.
    let centre=source()-origin;
    let t=dot(centre,d);
    let miss=length(centre-d*max(0.0,t));
    return result+flameLight*1.96*f.power.y*exp(-4.7*miss);
}
fn reflectivity(n:vec3f,ray:vec3f,coverage:f32)->f32{
    return coverage*(0.15+0.69*pow(1.0-sat(dot(-ray,n)),3.0));
}
// In rain, multiple nearby pixels trace almost the same reflected ray.
// At high display resolutions sample one per 2x2 block. Retain coverage
// in the full resolution pass so reflections end at the material boundary.
@fragment fn puddles(input:Quad)->@location(0) vec4f{
    let uv=(floor(input.uv*f.screen.xy)+0.5)/f.screen.xy;
    let xy=vec2i(uv*f.screen.xy);
    let attrs=textureLoad(normals,xy,0);
    if(attrs.a<=0.073){return vec4f(0);}
    let n=attrs.rgb*2.0-1.0;
    let ray=norm(rawRay(uv));
    if(reflectivity(n,ray,attrs.a)<=0.047){return vec4f(0);}
    let p=worldPos(uv,textureLoad(depth,xy,0));
    let seed=rand(input.position.xy+f.last.w*0.63);
    return vec4f(encode(reflection(p,ray,norm(n),0.18,seed)),1.0);
}
fn glow(ray:vec3f,pos:vec3f,dist:f32,r:f32)->f32{
    let d=pos-f.eye.xyz;
    let t=dot(d,ray);
    let offset=d-ray*t;
    return smoothstep(-r,r,dist-t)*step(0.0,t)*sq(r)/(sq(r)+dot(offset,offset));
}
// Integrate a softly bounded, depth-clipped ellipsoid around each crystal.
// Three samples give a layered volume without a screen-space rectangle.
fn spellVolume(ray:vec3f,dist:f32,j:u32)->vec3f{
    let centre=f.orb[j].xyz;
    var scale=vec3f(1.0);
    switch j {
        case 0u:{scale=vec3f(1.0,0.87,1.0);}
        case 1u:{scale=vec3f(0.84,1.18,0.84);}
        case 2u:{scale=vec3f(1.04,0.97,1.04);}
        case 3u:{scale=vec3f(1.12,0.90,1.12);}
        default:{scale=vec3f(0.89,1.17,0.89);}
    }
    let origin=(f.eye.xyz-centre)/scale;
    let direction=ray/scale;
    let a=dot(direction,direction);
    let b=dot(origin,direction);
    let charge=.5*(f.fingers[2u*j].w+f.fingers[2u*j+1u].w);
    let radius=.236+.072*charge;
    let disc=b*b-a*(dot(origin,origin)-radius*radius);
    if(disc<=0.0){return vec3f(0);}
    let span=sqrt(disc);
    let begin=max(0.0,(-b-span)/a);
    let end=min(dist,(-b+span)/a);
    if(end<=begin){return vec3f(0);}
    let dt=(end-begin)/3.0;
    var density=0.0;
    for(var k=0;k<3;k++){
        let q=(origin+direction*(begin+(f32(k)+0.5)*dt))/radius;
        let edge=sq(sat(1.0-dot(q,q)));
        let phase=f.aim.w;
        let cloudiness=noise(q*2.7+vec3f(0.13*phase,-0.19*phase,0.07*phase));
        var form=0.55+0.7*cloudiness;
        switch j {
            case 0u:{form*=0.65+0.35*abs(sin(atan2(q.z,q.x)*3.0+q.y*4.0-phase));}
            case 1u:{form*=0.70+0.30*abs(cos(q.y*9.0+phase));}
            case 2u:{form*=0.68+0.32*abs(cos(atan2(q.z,q.x)*3.0));}
            case 3u:{form*=0.64+0.36*abs(sin(q.y*9.0+q.x*4.0-phase*3.0));}
            default:{form*=0.68+0.32*cloudiness;}
        }
        density+=edge*form*dt;
    }
    let colour=mix(spells[j].primary.xyz,spells[j].secondary.xyz,0.28);
    return colour*density*(.67+.46*charge+.32*f.power.x);
}
@fragment fn atmosphere(input:Quad)->@location(0) vec4f{
    let uv=input.uv;
    let z=atZ(uv);
    let ray=norm(rawRay(uv));
    let p=worldPos(uv,z);
    let dist=distance(f.eye.xyz,p);
    let seed=rand(input.position.xy+f.last.w*0.63);
    let atmos=textureSampleLevel(fog,linearClamp,uv,0);
    let attrs=textureLoad(normals,vec2i(input.position.xy),0);
    let n=attrs.rgb*2.0-1.0;
    var coord=uv;
    let centre=vec3f(0.15*f.wind.x,1.16,0)-f.eye.xyz;
    let t=dot(ray,centre);
    let x=centre-ray*t;
    let plumes=smoothstep(0.0,0.6,1.0-length(x*vec3f(1.86,0.89,1.86)))*step(0.0,t)*step(t,dist);
    if(plumes>0.0){
        let heat=noise(x*7.12+vec3f(0,f.aim.w*3.6,0))-0.5;
        coord+=vec2f(heat,0.29*heat)*plumes*0.0098;
    }
    var spill=vec3f(0);
    var magic=vec3f(0);
    for(var j=0;j<5;j++){
        let d=f.orb[j].xyz-f.eye.xyz;
        let along=dot(d,ray);
        let offset=ray*along-d;
        let r=length(offset);
        if(r<.37 && along>0.0 && along<dist+.37){magic+=spellVolume(ray,dist,u32(j));}
        let visible=step(0.0,along)*smoothstep(-0.15,0.1,dist-along);
        let intensity=visible*sq(0.14)/(sq(0.14)+sq(r));
        let pulse=0.72+0.18*sin(f.aim.w*5.0+f32(j))+0.4*f.power.x;
        let shade=f.tint[j].xyz;
        spill+=shade*shade*intensity*.27*pulse;
        let twist=(1.0-smoothstep(0.09,0.276,r))*visible;
        if(twist>0.0){
            let plane=(offset*basis(f.aim.xyz-f.eye.xyz)).xy;
            let ripple=sin(44.0*r-f.aim.w*(3.9+f32(j)*1.37));
            coord+=vec2f(-plane.y,plane.x)*twist*ripple*select(0.011,0.032,j==0)/max(1.0,along);
        }
    }
    var c=decode(textureSampleLevel(colour,linearClamp,coord,0).rgb);
    var fogThrough=atmos.a;
    if(z>=0.999999){
        c=sky(ray);
        fogThrough=max(0.58,fogThrough);
    }else{
        c*=textureSampleLevel(contact,linearClamp,uv,0).r;
        if(attrs.a>0.073){
            let strength=reflectivity(n,ray,attrs.a);
            var gloss=vec3f(0.016,0.036,0.058);
            if(f.extra.x>0.5){
                let tap=textureSampleLevel(reflections,linearClamp,uv,0);
                let reflected=decode(tap.rgb/max(0.18,tap.a));
                gloss=mix(gloss,reflected,smoothstep(0.12,0.69,tap.a));
            }else if(strength>0.047||f.style.w>0.5){
                gloss=reflection(p,ray,norm(n),0.18,seed);
            }
            c+=strength*gloss;
        }
    }
    c=c*fogThrough+atmos.rgb*atmos.rgb;
    let flame=textureSampleLevel(fire,linearClamp,uv,0);
    c=c*flame.a+decode(flame.rgb);
    c+=flameLight*glow(ray,source(),dist,0.38)*f.power.y*0.115+spill+magic;
    // Alpha carries usable history through additive splats. No full-frame
    // colour copy or second fire sample is needed in reconstruction.
    let reaction=smoothstep(.002,.08,length(flame.rgb)+.3*(1.0-flame.a));
    return vec4f(encode(c),1.0-reaction);
}
