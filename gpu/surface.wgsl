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
        return glowing(m.base*1.58,a);
    }else if(kind==9){
        return glowing(crystal(pos,n,v),a);
    }else if(kind==17){
        m.rough=.235;
        m.metal=.21;
        m.base*=.84;
    }else if(kind==18||kind==19){
        m.rough=select(.64,.39,kind==19);
        m.scatter=.22;
        m.base*=.59+.037*noise(pos*410.0);
    }else if(kind==21){
        m.base*=.63+.47*noise(pos*85.0);
        m.scatter=.23;
        m.rough=.78;
    }else if(kind==22){
        let ray=reflect(-v,n);
        let sky=smoothstep(.05,.61,ray.y);
        let glint=pow(sat(dot(ray,norm(vec3f(.17,.62,.4)))),52.0);
        let edge=pow(1.0-sat(dot(n,v)),3.0);
        emission=m.base*(.238+.78*sky)+vec3f(.85,.69,.39)*(glint*3.6+edge*.136);
        m.metal=.64;m.rough=.164;
    }else if(kind==23){
        let glimmer=.91+.086*sin(t*1.87+dot(pos,vec3f(9,17,31)));
        return glowing(m.base*m.base*(7.91*glimmer)+m.base*.37,a);
    }else if(kind==24){
        m.base*=.79+.45*noise(pos*113.0);
        m.aniso=.63;m.rough=.51;
        emission=m.base*(.153+.204*(1.0-abs(dot(n,v))));
    }else if(kind==25||kind==32||kind==26){
        let pile=kind==25;
        let yarn=kind==26;
        let uv=a.colour.xy*vec2f(.963,.51);
        let pt=select(pos,vec3f(uv,1.56),pile);
        let detail=1.0-smoothstep(.00076,.00241,pixel);
        let coarse=noise(pt*233.0);
        let strand=noise(pt*654.0+vec3f(coarse,.73,3.4));
        let crosswise=noise(pt*563.0+vec3f(.1,coarse,6.4));
        if(pile){
            let tone=mix(vec3f(.074,.078,.098),vec3f(.87,.754,.654),a.colour.b);
            m.base=tone*tone;
        }
        // Light and dark curls in the same coordinates as the plush surface.
        let curl=sin(tau*(coarse*1.94+.48*crosswise));
        let grain=.75+.24*coarse+(.52*(strand-.45)+.086*curl)*detail;
        m.base*=grain;
        let tangent=norm(cross(n,select(up,vec3f(0,0,1),abs(n.y)>.91)));
        let dir=cross(n,tangent);
        n=norm(n+(tangent*(strand-.5)+dir*(crosswise-.5))*(.47*detail));
        let rim=pow(1.0-sat(dot(v,n)),2.72);
        let sheen=vec3f(.071,.083,.114)+sqrt(m.base)*.137;
        emission=sheen*(.025+rim)*(.78+.74*strand);
        m.scatter=select(.17,.122,yarn);m.aniso=.69;m.rough=.858;
    }else if(kind==27||kind==28){
        m.rough=select(.28,.177,kind==28);
        emission=vec3f(.166,.221,.326)*pow(1.0-sat(dot(n,v)),4.7);
    }else if(kind==29){
        m.rough=.73;m.scatter=.083;
        m.base*=.80+.36*noise(pos*311.0);
        let grain=vec3f(noise(pos*553.0),noise(pos*534.0+2.41),noise(pos*553.0-17.1))-.5;
        n=norm(n+grain*.34*(1.0-smoothstep(.00071,.00191,pixel)));
    }else if(kind==30){
        m.rough=.394;m.metal=.68;emission=m.base*.089;
    }else if(kind==31){
        m.rough=.57;emission=m.base*.286;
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
    if(kind<8||kind==12||kind==13||kind==20||kind==21){
        m.rough=mix(m.rough,0.224,wet*(0.26+0.58*frost));
        m.base*=1.0-0.17*wet;
        let cover=snow*frost*smoothstep(0.21,0.55,noise(pos*8.1)+0.46*snow)*select(1.0,select(.047,.32,kind==21),kind>=20);
        m.base=mix(m.base,vec3f(0.71,0.77,0.85),cover);
        m.rough=mix(m.rough,0.78,cover);
        n=norm(mix(n,geometric,cover*0.63));
    }
    let reflection=clamp(puddle+wet*smoothstep(0.72,1.0,n.y)*0.18+0.16*m.metal,0.0,1.0);
    let layer=select(select(0.0,1.0,kind==5||kind==6||kind==20),.335,kind==18||kind==19);
    let tag=select(layer,.266,kind>=25);
    return surfaceData(vec4f(sqrt(positive(m.base)),m.rough),vec4f(n*0.5+0.5,reflection),
        vec4f(encode(emission),m.metal),vec4f(m.aniso,m.scatter,ao,tag),motionVector(a.old,a.position));
}
