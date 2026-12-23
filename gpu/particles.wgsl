// Camera-facing particles, ribbon filaments and articulated three-dimensional
// moths all use the same simulation clock, wind and world-space depth test.
struct Spark {
    @builtin(position) pos:vec4f,
    @location(0) uv:vec2f,
    @location(1) col:vec3f,
    @location(2) @interpolate(flat) kind:u32
}
const corners=array<vec2f,6>(vec2f(-1,-1),vec2f(1,-1),vec2f(-1,1),vec2f(1,-1),vec2f(1,1),vec2f(-1,1));
// All branches share the same parent curve at the fork. Refresh the
// small irregularities without stepping the ends off the moving fingers.
fn arcNoise(q:f32,t:f32,seed:f32)->vec2f{
    let tick=t*8.5+seed;
    let k=floor(tick);
    let blend=smoothstep(0.18,0.93,fract(tick));
    let p=vec2f(q*83.0+seed,k);
    let a=vec2f(rand(p),rand(p+vec2f(29,0)));
    let b=vec2f(rand(p+vec2f(0,1)),rand(p+vec2f(29,1)));
    return mix(a,b,blend)-0.5;
}
fn arc(q:f32,t:f32,i:f32)->vec3f{
    let tip=f.fingers[6u+u32(i)];
    let centre=f.orb[3].xyz;
    let axis=norm(tip.xyz-centre);
    let x=norm(cross(axis,vec3f(0.41,0.11,0.90)));
    let y=cross(axis,x);
    let root=centre+axis*.068;
    let jitter=arcNoise(q,t,i);
    let swing=vec2f(sin(q*8+t*4.5+i),cos(7*q-t*5-i))*.017;
    let offset=(jitter*.036+swing)*sin(q*pi)*(.68+.48*tip.w);
    return mix(root,tip.xyz,q)+x*offset.x+y*offset.y;
}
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
    let hand=f.fingers[2u*j+u32(line)%2u];
    let charge=.5*(f.fingers[2u*j].w+f.fingers[2u*j+1u].w);
    switch j{
        case 0u:{
            let phase=angle+1.3*line+.42*sin(2.0*angle-t);
            let r=.091+.036*q+.016*sin(2*angle+t+.51*line);
            let plume=vec3f(sin(phase),cos(phase)*.92,sin(angle+line)*.82)*r;
            let curve=origin+plume+up*.019*sin(3.0*angle-t*1.6);
            p=mix(curve,hand.xyz,smoothstep(.66,1.0,q));
        }
        case 1u:{
            let b=angle+0.46*sin(t*0.69);
            let radius=.155-.041*charge+.004*sin(b*3.0);
            let track=vec3f(cos(b),sin(b)*cos(.43*t),sin(b)*sin(.43*t));
            p+=track*radius+up*(.006*line+.008*sin(angle*2.0+line));
        }
        case 2u:{
            let sector=(q*tau+t*.88+line*2.094)/(pi/3.0);
            let a=floor(sector)*(pi/3.0);
            let b=a+pi/3.0;
            let xy=mix(vec2f(sin(a),cos(a)),vec2f(sin(b),cos(b)),fract(sector))*0.158;
            p+=vec3f(xy.x,xy.y*sin(line*(1.1-.53*charge)+t*.61),xy.y*cos(line*(1.1-.53*charge)+t*.61));
        }
        case 3u:{
            let side=f32(u32(line)%2u);
            if(line<2.0){return arc(q,t,side);}
            let fork=arc(.45,t,side);
            let axis=norm(hand.xyz-origin);
            let jolt=arcNoise(q,t,line)*.017;
            let end=fork+axis*.073+vec3f(.025,-.018,.054)*select(-1.0,1.0,side>.5);
            return mix(fork,end,q)+vec3f(jolt.x,jolt.y,-jolt.x)*sin(pi*q);
        }
        default:{
            p+=radial*(.095+.024*abs(sin(line+t)));
            p.y+=.043*sin(angle+line)+q*.078;
            p+=gustAt(origin,t)*q*q*.035;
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
        // The mean flame strength keeps each path fixed while the fire flickers.
        let rise=age*(1.72+2.35*sqrt(r.z)*0.94)-sq(age)*1.25;
        let turbulence=0.124*sin(10.4*age+angle);
        position=ring*(0.08+0.29*r.z+age*0.29)+up*(0.148+rise)+wind*(sq(age)*0.97);
        position+=vec3f(turbulence,0,0.08*cos(13.0*age+angle))+gustAt(position,t)*sq(age)*0.38;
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
            case 3u:{position+=.027*ring*sin(b*3.0); }
            default:{
                position=f.orb[j].xyz+ring*(.084+r.z*.057)+up*(.43*sq(age)-.056);
                position+=gustAt(position,t)*sq(age)*.25;
            }
        }
        let charge=.5*(f.fingers[j*2u].w+f.fingers[j*2u+1u].w);
        c=sqrt(mix(s.s1.xyz,s.s2.xyz,r.z))*sin(age*pi)*(.345+.28*charge);
        size=vec2f(0.0044+r.z*0.007);
        // Diffuse sprites form a soft, coloured volume around the crystal.
        if(id%4u==0u){
            // Distinct depth distributions for each spell, still close to the hands.
            switch j {
                case 0u:{position+=vec3f(0.035*sin(b*3.0),0.02*cos(b*2.0),0.025*cos(b*3.0)); size=vec2f(0.050,0.072);}
                case 1u:{position+=vec3f(0.022*cos(b*2.0),0.047*sin(b),0.022*sin(b*2.0)); size=vec2f(0.044,0.082);}
                case 2u:{position+=vec3f(0.025*sin(b*3.0),0.015,0.025*cos(b*3.0)); size=vec2f(0.062);}
                case 3u:{position+=axis*0.045*sin(b*9.0); size=vec2f(0.038,0.070);}
                default:{position.y+=0.08*age; size=vec2f(0.052,0.085);}
            }
            c*=0.17;
        }
        // A handful of sparks orbit the actual fingertips as charge builds.
        if(id%7u==0u){
            let tip=f.fingers[j*2u+(id%2u)];
            position=tip.xyz+axis*(0.012+0.028*age);
            size=vec2f(0.006+0.006*r.z);
            c*=tip.w;
        }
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
        let p=strand(j,line,q,t);
        // Coincident end vertices and a shared tangent avoid cracks where
        // two segments meet, even as a ribbon passes edge-on to the camera.
        let tangent=strand(j,line,min(1.0,q+.025),t)-strand(j,line,max(0.0,q-.025),t);
        let axis=norm(cross(tangent,p-f.eye.xyz));
        let s=spells[j];
        let charge=f.fingers[2u*j+u32(line)%2u].w;
        var power=.29+.57*charge;
        var w=.0034;
        if(line>=4.0){
            power=.295*smoothstep(.11+.033*f32(j),.82,f.power.x)*sin(q*pi);
        }else if(j==0u){
            let wave=.5+.5*cos(q*8.0+t*4.7+line);
            w=.005+.014*wave;
            power*=(.17+.28*wave)*smoothstep(.01,.33,q);
        }else if(j==1u){
            power*=select(.134,.75,line==0.0);
            w=.0021;
        }else if(j==2u){
            power*=.54;
            w=.0024;
        }else if(j==3u){
            power*=select(.64,.42*(1-q),line>1.0);
            w=select(.0032,.0018,line>1.0);
        }else{
            w=.009;
            power*=.22*sin(q*pi);
        }
        let pt=p+axis*uv.y*w;
        let c1=mix(s.f1.xyz,s.f2.xyz,0.5+0.5*sin(line+t+q*tau));
        let colour=mix(mix(c1,s.f3.xyz,0.28),s.bridge.xyz,step(4.0,line));
        c=sqrt(colour)*power;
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
        // Repeat the box where the camera looks. For the usual views its centre
        // is the hearth, so the flakes there stay put. Fade its walls, where a
        // moving camera makes them change sides.
        let centre=f.eye.xz+6.0*axes[2].xz;
        let place=fract((r.xz-0.5)-centre/distance+0.5)-0.5;
        let ground=centre+place*distance;
        position=vec3f(ground.x,h*7.6,ground.y);
        let wall=1.0-smoothstep(0.45,0.5,max(abs(place.x),abs(place.y)));
        position+=wind*(1.0-h)*1.68+gustAt(position,t)*(1.0-h)*0.72;
        if(snow){position+=vec3f(sin(t+angle),0,cos(t*0.85+angle))*0.31;}
        c=select(vec3f(0.109,0.133,0.153)*f.weather.x,vec3f(0.175,0.207,0.245)*f.weather.y,snow);
        let range=length(f.eye.xyz-position);
        c*=smoothstep(0.27,1.46,range)*(1.0-smoothstep(8.0,15.0,range))*smoothstep(0.0,0.065,h)*wall;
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
    let radiance=s.col*mask;
    return vec4f(radiance,smoothstep(.001,.046,length(radiance)));
}
