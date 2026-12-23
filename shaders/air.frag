// Shafts, smoke and fire are marched at half size, into the light they add and
// the share of the scene they let through. COMBINE lays them over the scene.
in vec2 uv;
out vec4 frag;
uniform sampler2D colourMap,depthMap,marched;
uniform int steps;
float viewZ(float z){return nearZ*farZ/(farZ-z*(farZ-nearZ));}
vec3 direction(vec2 at){return vec3((at-.5)*lens*vec2(resolution.x/resolution.y,1.),1.);}
#ifdef COMBINE
vec3 sky(vec3 ray){
    float y=max(0.,ray.y);
    float f=length(ray-normalize(moon));
    vec3 c=mix(vec3(.29,.46,.52),vec3(.018,.046,.104),smoothstep(.0,.7,y));
    float haze=noise3(ray*7.+vec3(clockTime*.009,0,0))*.6+noise3(ray*17.)*.4;
    c*=.51+.74*haze;
    c+=vec3(.67,.88,1.)*(.012/(.014+f*f)+2.2*(1.-smoothstep(.041,.043,f)));
    return c;
}
float glow(vec3 ray,vec3 p,float dist,float radius){
    vec3 delta=p-eye;
    float t=dot(delta,ray);
    vec3 perp=delta-ray*t;
    return smoothstep(-radius,radius,dist-t)*step(.0,t)*sq(radius)/(sq(radius)+dot(perp,perp));
}
// Bilinear, but leave out samples from another depth: they would draw a halo of
// mist or flame around whatever stands in front. The march ends at 23 m.
vec4 upsample(float depth){
    ivec2 last=textureSize(marched,0)-1,edge=textureSize(depthMap,0)-1;
    vec2 q=gl_FragCoord.xy*.5-.5,part=fract(q);
    ivec2 corner=ivec2(floor(q));
    vec4 sum=vec4(0);
    float total=0.;
    for(int i=0;i<4;i++){
        ivec2 o=ivec2(i&1,i>>1),at=clamp(corner+o,ivec2(0),last);
        float z=min(23.,viewZ(texelFetch(depthMap,min(at*2+1,edge),0).r));
        vec2 b=mix(1.-part,part,vec2(o));
        float w=b.x*b.y/(.02+abs(z-depth)/depth);
        sum+=texelFetch(marched,at,0)*w;
        total+=w;
    }
    return sum/total;
}
void main(){
    vec3 dir=normalize(direction(uv));
    vec3 ray=basis(normalize(target-eye))*dir;
    float z=texture(depthMap,uv).r;
    float dist=viewZ(z)/dir.z;
    vec3 c=z>=.999999?sky(ray):decode(texture(colourMap,uv).rgb);
    float sun=sat(dot(ray,normalize(moon)));
    float farFog=max(dist-4.,0.);
    float fog=1.-exp(-.061*farFog*(1.-.67*smoothstep(.05,.41,ray.y)));
    vec3 mist=mix(vec3(.011,.044,.073),vec3(.085,.174,.219),pow(sun,5.));
    if(z>=.999999)fog*=.57;
    c=mix(c,mist,fog);
    vec4 air=upsample(min(23.,viewZ(z)));
    c=c*air.a+decode(air.rgb);
    c+=fireColour*glow(ray,fire,dist,.49)*blaze*.165;
    for(int j=0;j<5;j++)c+=tint[j]*tint[j]*glow(ray,orb[j],dist,.14)*.242;
    frag=vec4(encode(c),1.);
}
#else
vec4 flame(vec4 c,vec3 ray,float dist,float seed){
    vec3 offset=fire-eye;
    float mid=dot(ray,offset);
    float det=1.12-dot(offset,offset)+mid*mid;
    if(det<=0.||mid+sqrt(det)<0.)return c;
    float start=max(0.,mid-sqrt(det)),end=min(dist,mid+sqrt(det));
    if(end<=start)return c;
    float dt=(end-start)/float(steps);
    float T=1.;
    vec3 sum=vec3(0);
    for(int i=0;i<60;i++){
        if(i>=steps||T<.018)break;
        vec3 p=eye+ray*(start+(float(i)+seed)*dt);
        float h=(p.y-.10)/(.88+.12*blaze);
        if(h<0.||h>1.49)continue;
        vec2 x=p.xz-vec2(.115*sin(h*4.-clockTime*2.),.062*cos(h*3.+clockTime*2.))*h;
        vec3 q=vec3(x.x,h,x.y)*vec3(5.,2.2,5.)-vec3(clockTime*.39,clockTime*2.24,0);
        float a=noise3(q+noise3(q*1.44)*.89);
        float b=noise3(q*2.17+vec3(.31,-clockTime,1.31));
        float n=a*.54+b*.29+noise3(q*5.)*.17;
        float radius=.43*(1.-h*.92);
        float temp=(radius-length(x))*.78+(n-.51)*1.14-.069;
        float density=smoothstep(-.065,.081,temp)*smoothstep(0.,.17,h);
        float alpha=1.-exp(-density*dt*14.);
        vec3 colour=mix(vec3(3.2,.16,.008),vec3(6.8,1.46,.041),smoothstep(-.022,.078,temp));
        colour=mix(colour,vec3(8.,5.25,1.58),smoothstep(.08,.233,temp));
        sum+=colour*alpha*T;
        T*=1.-alpha;
    }
    return vec4(c.rgb*T+sum,c.a*T);
}
void main(){
    ivec2 size=textureSize(depthMap,0);
    ivec2 texel=min(ivec2(gl_FragCoord.xy)*2+1,size-1);
    vec3 dir=normalize(direction((vec2(texel)+.5)/vec2(size)));
    vec3 ray=basis(normalize(target-eye))*dir;
    float dist=viewZ(texelFetch(depthMap,texel,0).r)/dir.z;
    float seed=hash(gl_FragCoord.xy);
    float sun=sat(dot(ray,normalize(moon)));
    float shaft=0.;
    float lengthFog=min(23.,dist);
    for(int j=0;j<10;j++){
        vec3 p=eye+ray*lengthFog*((float(j)+seed)*.1);
        shaft+=visibility(p)*(.17+.83*noise3(p*.31+vec3(clockTime*.022,0.,0.)));
    }
    vec4 c=vec4(vec3(.49,.685,.84)*shaft*.00128*lengthFog*(.14+pow(sun,8.)),1.);
    // A drifting plume above the heat. Only march rays crossing the column.
    vec3 smokeCentre=vec3(.14,1.52,0.);
    float hit=dot(smokeCentre-eye,ray);
    vec3 q=eye+ray*hit-smokeCentre;
    if(dot(q,q)<1.81&&hit>0.&&hit<dist+1.25){
        float density=0.;
        for(int k=0;k<12;k++){
            float f=hit+(float(k)+seed-6.)*.19;
            if(f>dist||f<0.)continue;
            vec3 p=eye+ray*f;
            float h=p.y-.61;
            vec3 loc=p-vec3(.12*h+.112*sin(3.4*h-1.4*clockTime),clockTime*.59,.08*cos(2.*h-clockTime));
            float width=.26+max(0.,h)*.24;
            float smoke=noise3(loc*3.05)*.71+noise3(loc*8.)*.29;
            density+=max(smoke-.4,0.)*sat(1.-length(loc.xz)/width)*smoothstep(.0,.45,h)*(1.-smoothstep(.55,1.91,h));
        }
        c=mix(c,vec4(.169,.144,.138,0.),min(.44,density*.57));
    }
    c=flame(c,ray,dist,seed);
    frag=vec4(encode(c.rgb),c.a);
}
#endif
