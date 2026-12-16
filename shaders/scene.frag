in vec3 pos,n,col;
flat in int kind;
out vec4 frag;
uniform sampler2D earth,soil,stone,rock;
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
    if(kind==1){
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
    }else if(kind==2||kind==12||kind==13){
        vec3 an=abs(N);
        vec2 uv=an.y>max(an.x,an.z)?pos.xz:an.x>an.z?pos.zy:pos.xy;
        vec3 surf=texture(stone,uv*.7).rgb;
        base*=surf*surf*2.1;
        vec3 bump=texture(rock,uv*.7).xyz*2.-1.;
        vec3 T=normalize(cross(N,abs(N.y)>.91?vec3(0,0,1):vec3(0,1,0)));
        N=normalize(N+.57*(bump.x*T+bump.y*cross(T,N)));
        rough=.54;
        ao=mix(.47,1.,smoothstep(-.02,.19,pos.y));
    }else if(kind==3||kind==14){
        vec3 q=pos*vec3(23.,2.,23.);
        float flake=noise3(q)*.62+noise3(q*3.6)*.38;
        base*=.34+1.47*flake;
        if(d<.78)ember=vec3(1.5,.11,.01)*smoothstep(.69,.85,flake)*blaze;
    }else if(kind==4){
        base*=.8+.52*noise3(pos*2.);
        N=normalize(N+vec3(0,.33,0));
    }else if(kind==5){
        base*=.51+.60*noise3(pos*73.);
        rough=.91;
    }else if(kind==6){
        metal=.91;rough=.38;
        base*=.68+.57*noise3(pos*67.);
    }else if(kind==7){
        base*=.1;
    }else if(kind==8||kind==15){
        frag=vec4(encode(col*col*1.83),1);return;
    }else if(kind==9){
        float flick=noise3(pos*20.+clockTime*.8)+noise3(pos*42.-clockTime*1.4)*.52;
        vec3 c=base*(.73+4.*flick*flick+3.*pow(1.-sat(dot(N,V)),2.));
        frag=vec4(encode(c+vec3(1.28)*smoothstep(.76,1.15,flick)),1);return;
    }else if(kind==10){
        ember=base*blaze*(.26+4.*smoothstep(.45,.91,noise3(pos*12.+vec3(clockTime*.27))));
    }
    float sky=sat(N.y*.5+.5);
    vec3 result=base*mix(vec3(.054,.04,.053),vec3(.23,.39,.68),sky);
    vec3 L=normalize(moon);
    float sun=visibility(pos+N*.014);
    result+=light(N,V,L,base,rough,metal)*vec3(.65,1.04,1.44)*sun;
    float rim=pow(1.-sat(dot(V,N)),3.);
    if(kind==4)result+=vec3(.24,.46,.25)*(.1+sun*.48)*pow(sat(dot(L,-V)),4.);
    if(kind==5||kind==6)result+=vec3(.13,.27,.45)*rim*(.24+.96*sat(dot(N,L)+.38));
    if(d<9.){
        vec3 delta=sourcePos()-pos;
        float power=blaze*8.7/(.37+dot(delta,delta));
        result+=light(N,V,normalize(delta),base,rough,metal)*fireColour*power*fireVisibility(delta,N);
        for(int j=0;j<5;j++){
            vec3 a=orb[j]-pos;
            float r2=dot(a,a);
            if(r2<2.25)result+=light(N,V,normalize(a),base,rough,metal)*tint[j]*tint[j]*(.142+.1*pulse)*sq(1.-r2/2.25)/(.034+r2);
        }
    }
    frag=vec4(encode(result*ao+ember),1);
}
