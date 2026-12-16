// Camera-facing particles, ribbon filaments and articulated three-dimensional
// moths all use the same simulation clock, wind and world-space depth test.
struct Spark {
    @builtin(position) pos:vec4f,
    @location(0) uv:vec2f,
    @location(1) col:vec3f,
    @location(2) @interpolate(flat) kind:u32
}
const corners=array<vec2f,6>(vec2f(-1,-1),vec2f(1,-1),vec2f(-1,1),vec2f(1,-1),vec2f(1,1),vec2f(-1,1));
fn strand(j:u32,line:f32,q:f32,t:f32)->vec3f{
    let origin=f.orb[j].xyz;
    let seed=f.orb[j].w*0.0003;
    let angle=q*tau+t*(0.61+0.23*line)+line*2.12+seed;
    let radial=vec3f(cos(angle),sin(angle*2.0+line)*0.64,sin(angle));
    var p=origin;
    if(line>=4.0){
        let phase=q*9.7+f32(j)*1.256-t*2.1+line;
        let end=vec3f(0.118*cos(phase),0.98+0.11*f.power.x,0.118*sin(phase));
        let side=norm(cross(origin-end,up));
        p=mix(origin,end,q);
        p+=sin(q*pi)*(up*(0.28+0.082*sin(phase*1.6))+side*(0.112*cos(phase*1.31)));
        return p;
    }
    switch j{
        case 0u:{
            let r=0.131+0.018*sin(3.0*angle+t)+0.009*sin(angle*21.0+t*6.0);
            p+=vec3f(sin(angle),cos(angle),sin(angle*2.0+line)*0.91)*r;
        }
        case 1u:{
            let b=angle+0.46*sin(t*0.69);
            p+=vec3f(cos(b),sin(b)*cos(line+t*0.43),sin(b)*sin(line+t*0.43))*0.149;
        }
        case 2u:{
            let sector=angle/(pi/3.0);
            let a=floor(sector)*(pi/3.0);
            let b=a+pi/3.0;
            let xy=mix(vec2f(sin(a),cos(a)),vec2f(sin(b),cos(b)),fract(sector))*0.158;
            p+=vec3f(xy.x,xy.y*sin(line+t),xy.y*cos(line+t));
        }
        case 3u:{
            let k=rand(vec2f(q+line,floor(t*17.0)));
            let d=vec3f(sin(line*2.12+0.42*t),cos(line*2.12+0.42*t),sin(line+1.0));
            p+=d*(q-0.5)*0.432+radial*(0.056+0.068*k);
        }
        default:{
            p+=radial*(0.118+0.046*abs(sin(line+t)));
            p.y+=0.046*sin(angle+line);
        }
    }
    return p;
}
@vertex fn particle(@builtin(vertex_index) corner:u32,@builtin(instance_index) id:u32)->Spark{
    let uv=corners[corner];
    let i=f32(id);
    let r=vec3f(rand(vec2f(i,1.57)),rand(vec2f(i,3.4)),rand(vec2f(i,8.11)));
    let t=f.aim.w;
    let wind=vec3f(f.wind.x,0,f.wind.y);
    let axes=basis(f.aim.xyz-f.eye.xyz);
    var position=vec3f(0);
    var c=vec3f(0);
    var size=vec2f(0.007);
    var shape=0u;
    let angle=r.x*tau;
    let ring=vec3f(sin(angle),0,cos(angle));
    if(id>=9000u){
        // Small clouds of condensation on the exhale, dispersed by the wind.
        // Keep the muzzle in world space and let the breath cool as it rises.
        let time=f.book.w;
        let age=fract((time-.275-r.x*.186)/1.414)*1.414;
        let spread=(.006+.079*age)*sqrt(r.y);
        let taper=1.0-smoothstep(.15,.79,age);
        position=f.beak.xyz+f.breath.xyz*age+up*(.124+.043*r.y)*age;
        position+=axes*vec3f(cos(angle)*spread,sin(angle)*spread,0)+wind*(.058*age*age);
        size=vec2f(.018+.163*age)*(.74+.53*r.y);
        c=vec3f(.0027,.0034,.0044)*smoothstep(.017,.166,age)*taper*taper*f.wind.w;
        c*=smoothstep(2.2,2.7,time)*(1.0-smoothstep(6.4,8.6,time));
        if(age>.79){size=vec2f(0);}
    }else if(id<242u){
        let age=fract(r.y+t*(0.33+0.36*r.z));
        let heat=sqrt(r.z)*f.power.y;
        let rise=age*(1.72+2.35*heat)-sq(age)*1.25;
        let turbulence=0.124*sin(10.4*age+angle);
        position=ring*(0.08+0.29*r.z+age*0.29)+up*(0.148+rise)+wind*(sq(age)*0.97);
        position+=vec3f(turbulence,0,0.08*cos(13.0*age+angle));
        c=mix(vec3f(0.84,0.42,0.17),vec3f(0.29,0.061,0.016),age)*sin(age*pi)*heat;
        size=vec2f(0.0048,0.0084)*(0.58+1.7*r.x);
        if(id%9u==0u){
            c=vec3f(0.061,0.056,0.052)*(0.38+f.hearth.z)*sin(pi*age);
            size=vec2f(0.012,0.006);
        }
    }else if(id<572u){
        let j=id%5u;
        let s=spells[j];
        let age=fract(r.x+t*(0.24+r.z*0.36));
        let b=angle+t*(1.17+r.z*2.11)+r.y*4.62;
        let axis=vec3f(cos(b),sin(2.0*b+angle)*0.7,sin(b));
        let radius=0.092+0.184*age;
        position=f.orb[j].xyz+axis*radius;
        switch j{
            case 0u:{position=f.orb[j].xyz+axis*(0.266-0.155*age);}
            case 1u:{position.y+=0.103*sin(2.5*t+angle);}
            case 2u:{position=strand(j,floor(r.z*3.0),age,t)+ring*r.y*0.04;}
            case 3u:{position+=0.041*ring*sign(sin(b*17.0));}
            default:{position.y+=0.174*age-0.42*sq(age);}
        }
        c=sqrt(mix(s.s1.xyz,s.s2.xyz,r.z))*sin(age*pi)*0.62;
        size=vec2f(0.0044+r.z*0.007);
    }else if(id<932u){
        let b=t*0.37+angle;
        position=ring*(3.4+11.8*r.z)+vec3f(0.48*sin(b*1.14),r.y*4.6+0.29*cos(b),0.54*cos(b));
        c=mix(vec3f(0.32,0.203,0.061),vec3f(0.106,0.201,0.231),r.y)*(0.54+0.43*sin(b*2.31+r.z*10.0));
        c*=1.0-0.87*f.weather.x-0.91*f.weather.y;
        size=vec2f(0.007+0.025*r.z);
    }else if(id<2132u){
        let j=(id-932u)/240u;
        let line=f32(((id-932u)/40u)%6u);
        let k=f32((id-932u)%40u);
        let q=(k+0.5+0.5*uv.x)/40.0;
        let v0=strand(j,line,k/40.0,t);
        let v1=strand(j,line,(k+1.0)/40.0,t);
        let side=norm(cross(v1-v0,v0-f.eye.xyz));
        let s=spells[j];
        let fade=select(1.0,smoothstep(0.11+0.033*f32(j),0.82,f.power.x)*sin(q*pi),line>=4.0);
        let w=select(0.0043,0.007,line>=4.0)*fade;
        let pt=mix(v0,v1,uv.x*0.5+0.5)+side*uv.y*w;
        let c1=mix(s.f1.xyz,s.f2.xyz,0.5+0.5*sin(line+t+q*tau));
        let colour=mix(mix(c1,s.f3.xyz,0.28),s.bridge.xyz,step(4.0,line));
        c=sqrt(colour)*fade*0.52;
        return Spark(project(pt),uv,c,1u);
    }else if(id<2196u){
        let k=f32((id-2132u)/2u);
        let a=k*2.399+0.13*t;
        let sign1=select(-1.0,1.0,(id&1u)==1u);
        let flap=0.91+0.73*sin(23.0*t+5.7*k);
        let centre=vec3f(cos(a),0,sin(a))*(2.87+0.064*k)+vec3f(0.26*cos(2.1*t+a),1.24+0.76*sin(1.34*t+k),0.24*cos(t+a));
        let wing=vec3f(cos(a)*cos(flap)*sign1,sin(flap),sin(a)*cos(flap)*sign1);
        let pt=centre+wing*(uv.x+1.0)*0.014+vec3f(sin(a),0,-cos(a))*uv.y*0.013;
        return Spark(project(pt),uv,vec3f(0.183,0.156,0.078)*(1.0-f.weather.x),2u);
    }else if(id<2292u){
        let h=fract(r.y-0.112*t);
        let p=ring*(3.25+6.5*r.z)+vec3f(sin(t*1.5+angle),7.0*h,cos(t+angle));
        let tilt=angle+t*2.1;
        let pt=p+vec3f(cos(tilt),sin(tilt),0)*uv.x*0.037+vec3f(sin(tilt),0.27,cos(tilt))*uv.y*0.014;
        return Spark(project(pt),uv,vec3f(0.079,0.061,0.028)*sin(h*pi),2u);
    }else{
        let snow=f.weather.y>0.1;
        let fall=select(1.33,0.172,snow)*(0.85+r.z*0.31);
        let h=fract(r.y-t*fall);
        let distance=select(15.0,12.0,snow);
        position=vec3f((r.x-0.5)*distance,h*7.6,(r.z-0.5)*distance);
        position+=wind*(1.0-h)*1.68;
        if(snow){position+=vec3f(sin(t+angle),0,cos(t*0.85+angle))*0.31;}
        c=select(vec3f(0.109,0.133,0.153)*f.weather.x,vec3f(0.175,0.207,0.245)*f.weather.y,snow);
        let range=length(f.eye.xyz-position);
        c*=smoothstep(0.27,1.46,range)*(1.0-smoothstep(8.0,15.0,range))*smoothstep(0.0,0.065,h);
        c*=0.77+0.41*r.y+f.weather.z;
        size=select(vec2f(0.0039,0.098),vec2f(0.009+r.x*0.007),snow);
        if(!snow){
            position+=(up-0.219*wind)*uv.y*size.y;
            size.y=0.0;
            shape=3u;
        }
    }
    position+=axes*vec3f(uv*size,0);
    return Spark(project(position),uv,c,shape);
}
@fragment fn dust(s:Spark)->@location(0) vec4f{
    let r=dot(s.uv,s.uv);
    var mask=exp(-r*7.1)+0.14*exp(-r*2.8);
    if(s.kind==1u){mask=exp(-sq(s.uv.y)*4.17);}
    if(s.kind==2u){mask=1.0-smoothstep(0.55,1.0,r);}
    if(s.kind==3u){mask=exp(-sq(s.uv.x)*3.1)*(1.0-abs(s.uv.y));}
    return vec4f(s.col*mask,0);
}
