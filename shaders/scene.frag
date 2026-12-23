in vec3 pos,n,col;
flat in int kind;
out vec4 frag;
#ifdef SKIN
uniform sampler2D coat,cloth,faceMap,skin,portrait;
in vec4 layer;
in vec3 garment;
flat in vec3 gaze;
flat in int actor;
const vec3 irisTones[5]=vec3[5](vec3(.35,.39,.34),vec3(.31,.419,.469),vec3(.258,.166,.122),
    vec3(.284,.353,.377),vec3(.321,.205,.105));
#else
// World space would let the grain stream across whatever moves.
in vec3 grain;
uniform sampler2D earth,soil,stone,rock;
#endif
uniform samplerCubeShadow fireDepth;
float fireVisibility(vec3 delta,vec3 N){
    vec3 d=-delta+N*.009;
    vec3 a=abs(d);
    float z=max(a.x,max(a.y,a.z))-.008;
    if(z<=candleNear||z>candleFar)return 1.;
    float compare=fireZ(z)*.5/z+.5;
    vec3 t=normalize(cross(d,abs(d.y)>.9*length(d)?vec3(1,0,0):vec3(0,1,0)))*z*.004;
    vec3 b=cross(normalize(d),t);
    float s=texture(fireDepth,vec4(d+t,compare))+texture(fireDepth,vec4(d-t,compare))
           +texture(fireDepth,vec4(d+b,compare))+texture(fireDepth,vec4(d-b,compare));
    return .19+.2025*s;
}
const vec2 feet[5]=vec2[5](vec2(-2.14,.18),vec2(-1.38,-1.58),vec2(0,-2.16),vec2(1.38,-1.58),vec2(2.14,.18));
vec3 light(vec3 N,vec3 V,vec3 L,vec3 base,float rough,float metal){
    float nl=dot(N,L);
    vec3 H=normalize(V+L);
    float nh=sat(dot(N,H)),nh2=nh*nh;
    float a2=sq(rough*rough);
    float spec=a2/(.00002+3.14*sq(nh2*(a2-1.)+1.));
    vec3 f0=mix(vec3(.042),base,metal);
    vec3 fres=f0+(1.-f0)*pow(1.-sat(dot(V,H)),5.);
    return (base*(1.-.71*metal)+spec*fres*.58)*max(nl,0.);
}
void main(){
    vec3 V=normalize(eye-pos);
    vec3 N=normalize(n);
    if(dot(V,N)<0.)N=-N;
    vec3 base=col*col;
    float metal=0.,rough=.74;
    float d=length(pos.xz);
    float ao=1.;
    vec3 ember=vec3(0);
#ifdef SKIN
    float head=step(.01,abs(layer.w));
    float pixel=lens/(resolution.y*gl_FragCoord.w);
    float lod=log2(max(1.,pixel*mix(663.,2400.,head)/max(.49,dot(V,N))));
    vec3 srgb=mix(textureLod(coat,col.xy,lod).rgb,textureLod(faceMap,col.xy,lod).rgb,head);
    float roughness=mix(textureLod(cloth,col.xy,lod-1.).g,textureLod(skin,col.xy,lod-1.).g,head);
    bool lid=layer.w>.025&&layer.w<.08;
    srgb=mix(srgb,textureLod(portrait,layer.xy,lod).rgb,lid?1.:sat((layer.w-.1)/.9));
    if(head>.5 && actor==3 && !lid){
        float dark=1.-smoothstep(.234,.448,dot(srgb,vec3(.3,.59,.11)));
        float crown=max(smoothstep(.292,.320,garment.y),smoothstep(.052,.068,abs(garment.x))*smoothstep(.270,.300,garment.y));
        float strand=smoothstep(.43,.72,noise3(garment*vec3(475.,135.,410.)));
        float grey=dark*crown*(.78+.21*strand);
        float luminance=dot(srgb,vec3(.299,.587,.114));
        srgb=mix(srgb,vec3(luminance*1.08+.132+.092*strand),grey);
        roughness=mix(roughness,.83,grey);
    }
    if(lid)srgb*=1.-(layer.w>.055?.59:.18)*col.x*(1.-smoothstep(.0002,.00104+pixel*.4,col.y*.025));
    if(head<.5)srgb=mix(srgb,vec3(.071,.062,.075),layer.x);
    float flesh=smoothstep(.04,.15,srgb.r-srgb.b)*smoothstep(.26,.55,srgb.r);
    base=srgb*srgb*(1.-.24*flesh);
    rough=.47+.31*roughness;
    if(head<.5){
        const float scale[5]=float[5](1.001,.8998,.9009,.9219,.9314);
        const float waist[5]=float[5](-.027,-.081,-.048,-.035,-.079);
        const float shine[5]=float[5](.416,.462,.366,.438,.489);
        float h=garment.y/scale[actor];
        float jean=smoothstep(-.809,-.79,h)*(1.-smoothstep(waist[actor]-.009,waist[actor]+.006,h));
        float colour=dot(srgb,vec3(.29,.59,.12));
        float hardware=smoothstep(.47,.76,colour)*(1.-jean);
        vec3 jacket=mix(vec3(.95,.97,1.)*(.035+.51*min(.319,colour)),vec3(.5),hardware);
        vec3 denim=mix(vec3(.093,.177,.291),vec3(.322,.456,.578),smoothstep(.065,.33,colour));
        vec3 look=mix(jacket,denim*(.84+.18*noise3(garment*115.)),jean);
        base=look*look;
        rough=mix(shine[actor]+(roughness-.48)*.16,.815,jean);
        metal=.78*hardware;
    }
    ao=mix(.3,1.,smoothstep(-.03,.17,pos.y))*(.19+.81*layer.z);
    if(layer.w<-.5){
        vec2 xy=layer.xy*.025;
        float r=length(xy-gaze.xy)/.0071;
        vec3 iris=irisTones[actor]*(1.-.52*smoothstep(.72,.96,r));
        vec3 col=mix(vec3(.042),iris,smoothstep(.36,.49,r));
        col=mix(col,vec3(.622,.571,.536),smoothstep(.92,1.08,r));
        base=col*col*(.46+.43*smoothstep(-.004,.001,-xy.y));
        rough=.32;
        vec2 window=(xy-gaze.xy-vec2(-.0024,.00189))/max(.00076,pixel*.63);
        ember=vec3(.78,.86,1.)*(pow(sat(dot(N,normalize(V+normalize(vec3(-.34,.62,.78))))),310.)+.75*exp(-dot(window,window)));
    }
#else
    if(kind==SOIL){
        vec2 uv=pos.xz*.297;
        vec3 surf=texture(earth,uv).rgb;
        vec3 normalMap=texture(soil,uv).xyz*2.-1.;
        N=normalize(N+vec3(normalMap.x,0.,-normalMap.y)*.85);
        base*=surf*surf*1.53;
        base*=mix(.38,1.,smoothstep(.5,1.3,d));
        ao*=mix(.32,1.,smoothstep(.03,.29,abs(d-.72)));
        for(int j=0;j<5;j++){
            vec2 delta=pos.xz-feet[j];
            ao*=mix(.10,1.,smoothstep(.24,.65,length(delta)));
            float k=clamp(dot(delta,feet[j])/dot(feet[j],feet[j]),0.,2.5);
            ao*=mix(.72,1.,smoothstep(.14,.51+.36*k,length(delta-feet[j]*k)));
        }
        // Ash and fragments of gilt inlay between the stones.
        float a=atan(pos.x,pos.z);
        float k=abs(fract(a*11.45916)-.5);
        float band=min(abs(d-1.61),abs(d-1.48));
        float marks=max(1.-smoothstep(.002,.009,band),step(k,.046)*step(abs(d-1.545),.053));
        ember=fireColour*marks*(.24+pulse)*smoothstep(.21,.72,noise3(pos*9.));
    }else if(kind==STONE||kind==MOSS||kind==CLIFF){
        vec3 an=abs(N);
        bool level=an.y>max(an.x,an.z),side=!level&&an.x>an.z;
        vec2 uv=level?pos.xz:side?pos.zy:pos.xy;
        vec3 surf=texture(stone,uv*.7).rgb;
        base*=surf*surf*2.1;
        vec3 bump=texture(rock,uv*.7).xyz*2.-1.;
        // Red tilts along u and green against v, which runs down the picture.
        vec3 relief=bump.x*(side?vec3(0,0,1):vec3(1,0,0))-bump.y*(level?vec3(0,0,1):vec3(0,1,0));
        N=normalize(N+.57*(relief-N*dot(relief,N)));
        rough=.54;
        ao=mix(.47,1.,smoothstep(-.02,.19,pos.y));
    }else if(kind==BARK||kind==LOG){
        vec3 q=pos*vec3(23.,2.,23.);
        float flake=noise3(q)*.62+noise3(q*3.6)*.38;
        base*=.34+1.47*flake;
        if(d<.78)ember=vec3(1.5,.11,.01)*smoothstep(.69,.85,flake)*blaze;
    }else if(kind==LEAF){
        base*=.8+.52*noise3(pos*2.);
        N=normalize(N+vec3(0,.33,0));
    }else if(kind==CLOTH){
        base*=.51+.60*noise3(pos*73.);
        rough=.91;
    }else if(kind==METAL){
        metal=.91;rough=.38;
        base*=.68+.57*noise3(grain*67.);
    }else if(kind==LIGHT){
        frag=vec4(encode(col*col*1.83),1);return;
    }else if(kind==CRYSTAL){
        float flick=noise3(pos*20.+clockTime*.8)+noise3(pos*42.-clockTime*1.4)*.52;
        vec3 c=base*(.73+4.*flick*flick+3.*pow(1.-sat(dot(N,V)),2.));
        frag=vec4(encode(c+vec3(1.28)*smoothstep(.76,1.15,flick)),1);return;
    }else if(kind==LAMP){
        frag=vec4(encode(base*base*(7.43+.5*sin(clockTime*1.87+dot(pos,vec3(9,17,31))))),1);return;
    }else if(kind==BAUBLE||kind==RIBBON){
        metal=kind==BAUBLE?.69:.03;rough=kind==BAUBLE?.16:.51;
        ember=base*(.48+.32*sat(N.y));
    }else if(kind==PINE){
        base*=.69+.52*noise3(pos*73.);
    }else if(kind==ACETATE){
        metal=.21;rough=.235;
    }else if(kind==DERMIS||kind==NAIL){
        base*=.75;rough=kind==DERMIS?.64:.39;
    }else if(kind==PLUSH||kind==WOOL||kind==FEATHER){
        if(kind==PLUSH){
            vec3 wool=mix(vec3(.077,.086,.122),vec3(.904,.806,.711),col.b);
            base=wool*wool;
        }
        base*=.61+.69*noise3(grain*271.);
        rough=.88;
        ember=vec3(.086,.097,.123)*pow(1.-sat(dot(N,V)),3.);
    }else if(kind==EYEBALL||kind==IRIS){
        rough=.235;
    }else if(kind==ALLOY||kind==BADGE){
        metal=kind==ALLOY?.58:0.;rough=.41;
        ember=base*.172;
    }else if(kind==LEATHER){
        rough=.49;
        base*=.72+.52*noise3(grain*251.);
    }else if(kind==COAL){
        ember=base*blaze*(.26+4.*smoothstep(.45,.91,noise3(pos*12.+vec3(clockTime*.27))));
    }
#endif
    float direct=(kind==DERMIS||kind==NAIL||kind>=PLUSH)?.47:1.;
    if(kind>=PLUSH)ember+=base*.3;
#ifdef SKIN
    direct=mix(.59,.47,head);
#endif
    float sky=sat(N.y*.5+.5);
    vec3 result=base*mix(vec3(.054,.04,.053),vec3(.23,.39,.68),sky);
    vec3 L=normalize(moon);
    float sun=visibility(pos+N*.014);
    result+=light(N,V,L,base,rough,metal)*vec3(.65,1.04,1.44)*sun;
    float rim=pow(1.-sat(dot(V,N)),3.);
    if(kind==LEAF)result+=vec3(.24,.46,.25)*(.1+sun*.48)*pow(sat(dot(L,-V)),4.);
    if(kind==CLOTH||kind==METAL||kind==LEATHER)result+=vec3(.13,.27,.45)*rim*(.24+.96*sat(dot(N,L)+.38));
#ifdef SKIN
    result+=base*(.12+.42*sat(dot(N,normalize(vec3(-.46,.54,1.)))))*vec3(.89,.91,1.);
    result+=vec3(.075,.114,.17)*rim*(.18+.95*sat(dot(N,L)+.47));
#endif
    if(d<9.){
        vec3 delta=sourcePos()-pos;
        float power=direct*blaze*8.7/(.37+dot(delta,delta));
        result+=light(N,V,normalize(delta),base,rough,metal)*fireColour*power*fireVisibility(delta,N);
        for(int j=0;j<5;j++){
            vec3 a=orb[j]-pos;
            float r2=dot(a,a);
            if(r2<2.25)result+=light(N,V,normalize(a),base,rough,metal)*tint[j]*tint[j]*direct*(.142+.1*pulse)*sq(1.-r2/2.25)/(.034+r2);
        }
    }
    frag=vec4(encode(result*ao+ember),1);
}
