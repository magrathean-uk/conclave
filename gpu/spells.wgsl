// Linear intensities and filament families from the original spell definitions.
fn bolt(q:vec3f,rim:f32,t:f32,p:Palette)->vec3f{
    let a=atan2(q.y,q.x);
    let fil=abs(sin(a*3.0+q.z*3.8+t*1.87+noise(q*4.0-t)*3.1));
    let arc=exp(-fil*17.0);
    let swirl=noise(vec3f(cos(a),sin(a),q.z*3.0+t)*2.75);
    return mix(p.dark.xyz,p.core.xyz,swirl)*2.2+mix(p.secondary.xyz,p.primary.xyz,swirl)*
           (0.018+2.63*pow(rim,1.6)+arc*(0.52+rim*2.26));
}
fn ivory(q:vec3f,rim:f32,t:f32,p:Palette)->vec3f{
    let a=q+0.18*sin(q.yzx*7.3+t);
    let faces=abs(fract((a.xzy+a.yxz)*2.6+t*0.3)-0.5);
    let facet=min(faces.x,min(faces.y,faces.z));
    let silver=0.31+smoothstep(0.06,0.21,facet)*1.23;
    return mix(p.secondary.xyz,p.primary.xyz,smoothstep(-0.2,0.46,q.y))*silver+
           p.f3.xyz*(1.75*rim+1.51*exp(-facet*62.0));
}
fn emerald(q:vec3f,rim:f32,t:f32,p:Palette)->vec3f{
    let a=q+q.yzx*0.3;
    let lattice=abs(fract(a*2.34+vec3f(0,t*0.45,-t*0.16))-0.5);
    let strand=exp(-min(lattice.x,min(lattice.y,lattice.z))*41.0);
    let plasma=noise(4.0*q+vec3f(0,-1.91*t,0))*noise(q*8.0+t);
    return p.core.xyz+mix(p.primary.xyz,p.secondary.xyz,strand)*(0.21+3.6*plasma+1.91*strand+1.46*rim);
}
fn electric(q:vec3f,rim:f32,t:f32,p:Palette)->vec3f{
    let jump=floor(t*16.0);
    let branch=sin(q.x*5.0+jump)*0.25+0.38*(noise(q*7.2+jump)-0.5);
    let arc=exp(-abs(q.y+branch)*27.0)+0.72*exp(-abs(q.z-branch*2.0)*43.0);
    return mix(p.f1.xyz,p.f2.xyz,noise(4.0*q+t))*0.39+
           p.primary.xyz*(0.25+1.77*rim+arc)+vec3f(0.95,1.52,2.57)*arc;
}
fn molten(q:vec3f,rim:f32,t:f32,p:Palette)->vec3f{
    let lava=noise(q*4.8-vec3f(t*0.63,-t,0))+0.28*noise(q*11.3+t);
    let crack=exp(-abs(lava-0.64)*28.0);
    return p.core.xyz*(lava+0.13)+p.primary.xyz*(0.19+0.88*rim+smoothstep(0.57,0.78,lava))+
           p.secondary.xyz*crack*2.5;
}
fn crystal(pos:vec3f,n:vec3f,v:vec3f)->vec3f{
    var k=0u;
    var r=10.0;
    for(var j=0u;j<5u;j++){
        let d=distance(pos,f.orb[j].xyz);
        if(d<r){r=d;k=j;}
    }
    let q=norm(pos-f.orb[k].xyz);
    let rim=1.0-sat(dot(n,v));
    let t=f.aim.w;
    let p=spells[k];
    var glow=vec3f(0);
    switch k{
        case 0u:{glow=bolt(q,rim,t,p);}
        case 1u:{glow=ivory(q,rim,t,p);}
        case 2u:{glow=emerald(q,rim,t,p);}
        case 3u:{glow=electric(q,rim,t,p);}
        default:{glow=molten(q,rim,t,p);}
    }
    let charge=.5*(f.fingers[2u*k].w+f.fingers[2u*k+1u].w);
    return glow*(.79+.43*charge+.57*f.power.x);
}
