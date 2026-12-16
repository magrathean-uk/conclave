@group(1) @binding(11) var brocade:texture_2d<f32>;
const velvetTones=array<vec3f,5>(vec3f(.215,.079,.279),vec3f(.54,.482,.41),
    vec3f(.056,.193,.151),vec3f(.063,.137,.259),vec3f(.316,.081,.056));
const clothStart=array<f32,5>(2,256,508,758,995);
const clothEnd=array<f32,5>(247,499,750,984,1248);
@fragment fn shade(a:Model)->Surface{
    let pos=a.world;
    let v=norm(f.eye.xyz-pos);
    var n=norm(a.normal);
    if(dot(n,v)<0.0){n=-n;}
    let geometric=n;
    let kind=i32(a.kind);
    let t=f.aim.w;
    let d=length(pos.xz);

    // Project adjacent rays onto the local tangent plane. This avoids
    // derivative quads changing mip levels with coverage on tile GPUs.
    let camera=basis(f.aim.xyz-f.eye.xyz);
    let width=max(nearZ,dot(pos-f.eye.xyz,camera[2]))*f.eye.w/f.screen.y;
    let slope=v/max(0.155,dot(v,n));
    let dx=width*(camera[0]-dot(camera[0],n)*slope);
    let dy=width*(camera[1]-dot(camera[1],n)*slope);
    let pixel=max(length(dx),length(dy));

    var m=Material(a.colour*a.colour,0.72,0.0,0.0,0.0);
    var emission=vec3f(0);
    var ao=1.0;
    var puddle=0.0;
    let wet=f.wind.z;
    let snow=f.wind.w;
    let frost=smoothstep(0.04,0.90,n.y)*smoothstep(0.82,2.3,d);
    if(kind==2||kind==12){
        // Blend across all three projections to keep boulders continuous
        // across both bevels and the irregular faces near the fire.
        let an=n*n;
        let weights=an*an/max(0.001,dot(an,an));
        let tex=pos*0.84;
        let level=log2(max(1.0,pixel*748.0));
        let albedo=textureSampleLevel(stone,tiles,tex.zy,level).rgb*weights.x+
                   textureSampleLevel(stone,tiles,tex.xz,level).rgb*weights.y+
                   textureSampleLevel(stone,tiles,tex.xy,level).rgb*weights.z;
        let bx=textureSampleLevel(rock,tiles,tex.zy,level).rg*2.0-1.0;
        let by=textureSampleLevel(rock,tiles,tex.xz,level).rg*2.0-1.0;
        let bz=textureSampleLevel(rock,tiles,tex.xy,level).rg*2.0-1.0;
        let rough=textureSampleLevel(terrain,tiles,tex.xz,level).b;
        let bump=vec3f(0,-bx.y,bx.x)*weights.x+vec3f(by.x,0,-by.y)*weights.y+
                 vec3f(bz.x,-bz.y,0)*weights.z;
        n=norm(n+0.54*(bump-n*dot(bump,n)));
        let patches=noise(pos*3.31)+0.46*noise(pos*8.57)+0.16*n.y;
        let moss=select(smoothstep(0.79,1.13,patches)*smoothstep(1.36,3.1,d),1.0,kind==12);
        m.base=mix(m.base*albedo*albedo*2.35,vec3f(0.09,0.135,0.036)*(0.38+noise(pos*64.0)),moss);
        m.scatter=0.19*moss;
        m.rough=mix(0.36+0.41*rough,0.97,moss);
        ao=mix(0.39,1.0,smoothstep(-0.02,0.187,pos.y));
    }else if(kind==3||kind==14||kind==15||kind==10){
        let log=kind==14||kind==15;
        let coal=kind==10;
        let cap=kind==15;
        let k=round(fract(a.kind)*16.0);
        let local=a.colour;
        let axial=local.x;
        let angle=atan2(local.y,local.z+0.000001)/tau;
        let wood=vec2f(axial*1.48,angle+0.007*sin(axial*54.0+k))+vec2f(k*0.37,k*0.28);
        let tree=vec2f(select(pos.z,pos.x,abs(n.x)<abs(n.z)),pos.y)*vec2f(0.81,0.44);
        let uv=select(select(tree,wood,log),pos.xz*2.0+pos.y*vec2f(0.55,0.8),coal);
        let lod=log2(max(pixel*select(740.0,1500.0,log||coal),1.0));
        let sb=textureSampleLevel(bark,tiles,uv,lod).rgb;
        let map=textureSampleLevel(coals,tiles,uv,lod).rgb;
        let a0=textureSampleLevel(ash,tiles,uv,lod).rgb;
        let bump=select(textureSampleLevel(fibre,tiles,uv,lod).rg,textureSampleLevel(slag,tiles,uv,lod).rg,coal||cap)*2.0-1.0;
        let tan=norm(cross(n,select(up,vec3f(1,0,0),abs(n.y)>0.92)));
        n=norm(n+0.76*(tan*bump.x+cross(n,tan)*bump.y));
        m.base=m.base*(0.19+sb*sb*4.82);
        m.rough=0.53+0.43*map.r;
        if(log||coal){
            let fuel=logFuel(k,t);
            let patches=noise(pos*14.5+vec3f(0,t*0.41,k))+noise(pos*38.0)*0.28;
            let redHeat=0.72+0.22*sin(k+2.76*t+4.0*patches)+0.12*sin(k*2.4+8.0*t);
            let hot=vec3f(3.57,0.282,0.009)*redHeat*f.power.y;
            if(coal){
                let cinder=0.64*patches+0.24*a0.r+0.19*a.colour.r;
                m.base=a0*a0*(0.09+0.38*f.hearth.z);
                m.rough=0.68+0.21*map.b;
                emission=hot*(0.016+smoothstep(0.52,0.861,cinder)*0.82);
            }else{
                let streaks=0.64*noise(vec3f(local.yz*156.0,axial*15.0))+0.36*noise(local*69.0);
                let charring=sat(1.0-fuel+noise(pos*11.0)*0.45-0.05+0.56*axial);
                m.base=mix(0.14*sb*sb,vec3f(0.008)+a0*a0*0.068,charring)*(0.64+0.71*streaks);
                m.rough=0.85;
                let exposed=smoothstep(0.012,0.101,map.g)+0.42*smoothstep(0.69,0.95,streaks);
                let crack=exposed*smoothstep(0.30,0.78,patches);
                let ember=smoothstep(0.55,0.93,patches+charring*0.19);
                emission=hot*(crack+0.36*ember*ember)*(0.36+0.55*fuel)*smoothstep(0.036,0.49,axial);
                if(cap){
                    let grain=length(local.yz)*610.0+2.4*noise(pos*32.0);
                    let rings=0.34+0.057*sin(grain)+0.31*streaks;
                    let split=1.0-smoothstep(0.002,0.022,abs(fract(5.0*angle+streaks*0.32)-0.5));
                    let burnt=smoothstep(0.036,0.076,length(local.yz));
                    m.base=vec3f(0.117,0.061,0.027)*rings*(1.0-0.87*burnt)*(1.0-split);
                    emission+=hot*(0.086*burnt+split)*smoothstep(0.31,0.81,patches);
                }
            }
        }else{
            let furrows=noise(pos*vec3f(46,5,46))*0.35+noise(pos*vec3f(23,3,23))*0.65;
            m.base*=0.36+smoothstep(0.19,0.81,furrows)*1.15;
            m.base=mix(m.base,vec3f(0.054,0.084,0.022)*noise(pos*71.0),smoothstep(0.52,0.9,noise(pos*2.1)-0.087*pos.y));
        }
    }else if(kind==4){
        m.base*=select(0.58,0.17,pos.y<0.07)+(0.36+0.42*noise(pos*32.0))*noise(pos*7.24);
        m.scatter=0.44;
        n=norm(n+vec3f(0,0.31,0));
    }else if(kind==5){
        let weave=noise(pos*150.0);
        m.base*=0.46+0.58*weave+0.27*noise(pos*35.0);
        m.rough=0.86; m.aniso=0.53;
    }else if(kind==6){
        m.metal=0.87; m.rough=0.325; m.aniso=0.45;
        m.base*=0.64+0.46*noise(pos*71.0);
    }else if(kind==7){
        m.base*=0.21;
    }else if(kind==8){
        return glowing(m.base*1.58);
    }else if(kind==9){
        return glowing(crystal(pos,n,v));
    }else if(kind==17){
        m.rough=.235;
        m.metal=.21;
        m.base*=.84;
    }else if(kind==18||kind==19){
        m.rough=select(.64,.39,kind==19);
        m.scatter=.29;
        m.base*=.75+.046*noise(pos*410.0);
    }else if(kind>=22&&kind<=24){
        let index=u32(round(a.colour.b));
        let dye=velvetTones[index];
        let panel=a.colour.xy;
        let lining=kind==24;
        let cape=kind==23;
        let border=abs(2.0*panel.x-1.0);
        var texcoord=vec2f(panel.x+.168,panel.y);
        var ornament=1.0;
        if(cape){
            // Mirror at the fold and keep the strongest embroidery near
            // the selvedge, letting the centre read as dark woven cloth.
            let bottom=smoothstep(.823,.88,panel.y);
            let strip=smoothstep(.823,.91,border);
            let sideBand=vec2f(panel.y+.103,1.0-sat((1.0-border)*6.0));
            let hem=vec2f(panel.x+.156,sat((panel.y-.836)/.158));
            texcoord=mix(sideBand,hem,bottom);
            ornament=.063+.733*max(strip,bottom);
        }
        if(lining){texcoord.y=1.0-texcoord.y;ornament=.21;}
        let lod=min(5.2,log2(max(1.0,pixel*927.0)));
        let top=clothStart[index];let bottom=clothEnd[index];
        let pad=.54*exp2(lod);
        let uv=vec2f(texcoord.x,mix(top+pad,bottom-pad,sat(texcoord.y))/1254.0);
        let c=textureSampleLevel(brocade,tiles,uv,lod).rgb;
        let value=dot(c,vec3f(.448,.481,.071));
        let thread=smoothstep(.284,.67,value)*ornament;
        let weft=noise(vec3f(panel*vec2f(731,227),a.colour.b));
        let tint=mix(dye,c*.77+dye*.29,ornament);
        m.base=tint*tint*(.727+.33*weft)*select(1.0,.63,lining);
        m.rough=mix(.858,.377,thread)-.078*wet;
        m.metal=.53*thread;
        m.aniso=.54;
        m.scatter=.095*(1-thread);
        ao=.84+.16*smoothstep(.04,.7,panel.y);
        let tangent=norm(cross(n,select(up,vec3f(0,0,1),abs(n.y)>.89)));
        n=norm(n+tangent*((weft-.5)*.093+(value-.38)*.13*ornament));
        emission=tint*pow(1.0-sat(dot(n,v)),3.2)*.117;
    }else if(kind==21){
        let grain=noise(pos*351.0);
        let sheen=pow(1.0-sat(dot(n,v)),3.0);
        m.base*=.71+.35*grain+.21*noise(pos*74.0);
        m.rough=.88-.14*wet;
        m.aniso=.59;
        m.scatter=.11;
        emission+=sqrt(m.base)*sheen*.115;
    }else if(kind==20){
        m.rough=.49-.18*wet;
        m.aniso=.17;
        m.base*=.72+.52*noise(pos*251.0);
    }else if(kind==13){
        let uv=vec2f(atan2(pos.x,pos.z)/tau*4.0,1.0-pos.y*0.046);
        let albedo=textureSampleLevel(crag,tiles,uv,1.0).rgb;
        m.base=albedo*albedo*0.44;
        m.base+=smoothstep(11.4,18.5,pos.y+noise(pos*0.68)*3.1)*vec3f(0.4,0.52,0.71);
    }
    if(kind<8||kind==12||kind==13||kind>=20){
        m.rough=mix(m.rough,0.224,wet*(0.26+0.58*frost));
        m.base*=1.0-0.17*wet;
        let cover=snow*frost*smoothstep(0.21,0.55,noise(pos*8.1)+0.46*snow);
        m.base=mix(m.base,vec3f(0.71,0.77,0.85),cover);
        m.rough=mix(m.rough,0.78,cover);
        n=norm(mix(n,geometric,cover*0.63));
    }
    let reflection=clamp(puddle+wet*smoothstep(0.72,1.0,n.y)*0.18+0.16*m.metal,0.0,1.0);
    let layer=select(select(0.0,1.0,kind==5||kind==6||kind>=20),.25,kind==18||kind==19);
    return Surface(vec4f(sqrt(positive(m.base)),m.rough),vec4f(n*0.5+0.5,reflection),
        vec4f(encode(emission),m.metal),vec4f(m.aniso,m.scatter,ao,layer));
}
