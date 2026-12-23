// The snow that Ping crosses, in world x and z.
const PRINT_XMIN=0.68;
const PRINT_XMAX=2.18;
const PRINT_ZMIN=-1.35;
const PRINT_ZMAX=3.4;
// His walk is monotone in z. The nearest stride is PRINT_WALK-PRINT_RATE*z.
// Two short pivot steps by the fire sit at nearly the same depth, so nearer
// than PRINT_TURN it is PRINT_PIVOT-PRINT_RATE*z.
const PRINT_WALK=17.12;
const PRINT_PIVOT=19.12;
const PRINT_TURN=0.125;
const PRINT_RATE=5.0;
// Strides to test on each side of that estimate, and seconds between strikes.
const PRINT_REACH=2;
const PRINT_STEP=0.263;
fn parallax(uv:vec2f,v:vec3f,lod:f32)->vec2f{
    if(lod>3.6||v.y<0.105||f.style.x<0.45){return uv;}
    let offset=-v.xz*0.0088/(v.y+0.22);
    var a=uv-offset*0.5;
    var lastHeight=1.0;
    for(var i=0;i<9;i++){
        let delta=1.0-f32(i)/8.0-sat((textureSampleLevel(terrain,tiles,a,lod).r-0.25)*4.85+0.5);
        if(delta<0.0){
            return a-offset*0.125*sat(-delta/(lastHeight-delta+0.00001));
        }
        a+=offset*0.125;
        lastHeight=delta;
    }
    return a;
}
fn knots(p:vec2f,t:f32)->vec2f{
    let grid=floor(p);
    let random=rand(grid);
    let d=fract(p)-0.19-0.62*vec2f(random,rand(grid+4.5));
    let age=fract(t*1.85+random*29.3);
    return d*exp(-abs(length(d)-age*0.48)*52.0)*(1.0-age);
}

@fragment fn shade(a:Model)->Surface{
    let pos=a.world;
    let v=norm(f.eye.xyz-pos);
    var n=norm(a.normal);
    if(dot(n,v)<0.0){n=-n;}
    let geometric=n;
    let t=f.aim.w;
    let d=length(pos.xz);

    let span=pixelSpan(pos,n,v);
    let dx=span.dx;
    let dy=span.dy;

    var m=Material(a.colour*a.colour,0.72,0.0,0.0,0.0);
    var emission=vec3f(0);
    var ao=1.0;
    let wet=f.wind.z;
    let snow=f.wind.w;
    let tex=parallax(pos.xz*0.299,v,max(0.0,log2(max(1.0,span.size*0.137*f32(textureDimensions(soil).x)))));
    let albedo=textureSampleGrad(earth,tiles,tex,dx.xz*0.299,dy.xz*0.299).rgb;
    let normal=textureSampleGrad(soil,tiles,tex,dx.xz*0.299,dy.xz*0.299).rg*2.0-1.0;
    let atlas=textureSampleGrad(terrain,tiles,tex,dx.xz*0.299,dy.xz*0.299).rgb;
    let broad=noise(pos*1.36)+0.32*noise(pos*4.1);
    let puddle=wet*smoothstep(0.54,0.9,broad-0.37*atlas.r+0.19*wet)*smoothstep(0.72,1.31,d);
    let rings=knots(pos.xz*2.42,t)+knots(pos.zx*3.73+29.0,0.73*t).yx;
    let micro=textureSampleGrad(soil,tiles,tex*2.7,dx.xz*0.807,dy.xz*0.807).rg*2.0-1.0;
    let delta=(normal*1.27+micro*0.32)*(1.0-0.98*puddle);
    // Ripples are already in world x and z, unlike the normal map.
    let ripple=rings*0.45*f.weather.x*puddle;
    n=norm(n+vec3f(delta.x+ripple.x,0,-delta.y+ripple.y));
    let largeTint=mix(vec3f(0.56,0.48,0.39),vec3f(0.91,0.97,0.76),sat(broad));
    m.base=albedo*albedo*largeTint*1.32*mix(0.31,1.0,smoothstep(0.43,1.33,d));
    let baked=smoothstep(0.159,0.293,atlas.r);
    m.base*=(0.51+0.58*baked)*(1.0-0.32*wet-0.21*puddle);
    ao*=mix(0.66,1.0,baked);
    m.rough=mix(0.41+0.51*atlas.g,0.14,puddle);
    ao*=mix(0.25,1.0,smoothstep(0.016,0.26,abs(d-0.715)));
    for(var i=0;i<5;i++){
        let delta2=pos.xz-feet[i].xz;
        ao*=mix(0.10,1.0,smoothstep(0.202,0.56,length(delta2)));
    }
    if(f.extra.z>-.5){
        let d=pos.xz-f.extra.yw;
        let h=max(0.0,f.extra.z-pos.y);
        ao*=1.0-.87*exp2(-dot(d,d)/(.022+.16*h)-5.5*h);
    }
    if(f.book.w>=0.0&&f.book.y>-.1&&f.book.y<.155){
        let rel=pos.xz-f.book.xz;
        let d=abs(vec2f(dot(rel,vec2f(-.522,.853)),dot(rel,vec2f(.853,.522))))-vec2f(.074,.05);
        let h=abs(f.book.y-pos.y);
        ao*=1.0-.81*exp2(-dot(max(d,vec2f(0)),max(d,vec2f(0)))/(.00033+h*.009)-h*18.0);
    }
    let angle=atan2(pos.x,pos.z);
    let radial=abs(fract(angle*11.4591559)-0.5);
    let band=min(abs(d-1.61),abs(d-1.48));
    let mark=max(1.0-smoothstep(0.001,0.007,band),step(radial,0.038)*step(abs(d-1.545),0.046));
    emission=flameLight*mark*(0.124+f.power.x*0.79)*smoothstep(0.34,0.75,noise(pos*12.0));
    n=weathered(&m,n,geometric,pos,1.0);
    // Test the nearest strides only, then sculpt a compressed sole and three
    // rounded toes.
    if(f.book.w>=0.0&&snow>.015&&pos.z<PRINT_ZMAX&&pos.z>PRINT_ZMIN&&pos.x>PRINT_XMIN&&pos.x<PRINT_XMAX){
        let index=i32(clamp(select(PRINT_WALK,PRINT_PIVOT,pos.z<PRINT_TURN)-PRINT_RATE*pos.z,0.0,25.0));
        var best=.009;
        var q=vec2f(0);
        var toe=vec2f(0,1);
        var weight=0.0;
        for(var k=max(0,index-PRINT_REACH);k<=min(25,index+PRINT_REACH);k++){
            let strike=f32(select(k,k+18,k>=18))*PRINT_STEP;
            let p=f.prints[k];
            let delta=pos.xz-p.xy;
            let dist=dot(delta,delta);
            if(dist<best&&strike<=f.book.w+.022){
                best=dist;q=delta;toe=p.zw;
                weight=smoothstep(-.022,.075,f.book.w-strike);
            }
        }
        if(best<.0062&&weight>0.0){
            let across=vec2f(toe.y,-toe.x);
            let local=vec2f(dot(q,across),dot(q,toe));
            let heel=length(local*vec2f(1.37,1))-.049;
            let outer=min(1.0,abs(round(local.x/.021)));
            let tip=length((vec2f(abs(local.x),local.y)-vec2f(.021*outer,.043-.008*outer))*vec2f(1.25,1))-.016;
            let edge=min(heel,tip)+.005*(noise(pos*350.0)-.5);
            let ice=weight*snow*smoothstep(.91,1.76,d);
            let deep=(1.0-smoothstep(-.009,.004,edge))*ice;
            let rim=exp2(-sq((edge-.004)*164.0))*ice;
            let dip=exp2(-sq((edge+.004)*131.0))*ice;
            ao*=1.0-.305*deep-.197*dip;
            m.base=mix(m.base,vec3f(.53,.624,.77),deep*.71)+.17*rim;
            m.rough=mix(m.rough,.506,deep);
            let slope=norm(vec3f(q.x,0,q.y));
            n=norm(n+slope*(.25*rim-.46*dip));
        }
    }
    let reflection=clamp(puddle+wet*smoothstep(0.72,1.0,n.y)*0.18,0.0,1.0);
    return surfaceData(vec4f(sqrt(positive(m.base)),m.rough),vec4f(n*0.5+0.5,reflection),
        vec4f(encode(emission),0),vec4f(0,0,ao,0),motionVector(a.old,a.position));
}
