// Low frequency, half-resolution integration of light shafts and low fog.
@group(1) @binding(2) var depth:texture_depth_2d;
@group(1) @binding(3) var normals:texture_2d<f32>;
@group(1) @binding(4) var gas:texture_3d<f32>;
@group(1) @binding(5) var bricks:texture_3d<f32>;
struct Medium {
    @location(0) fog:vec4f,
    @location(1) fire:vec4f,
    @location(2) contact:f32
}
fn atZ(uv:vec2f)->f32{
    return textureLoad(depth,clamp(vec2i(uv*f.screen.xy),vec2i(0),vec2i(f.screen.xy)-1),0);
}
// Analytic integration of visibility between two horizon angles in each slice.
fn integral(h:f32,n:f32)->f32{
    return (cos(n)+2.0*h*sin(n)-cos(2.0*h-n))*0.25;
}
fn horizon(uv:vec2f,p:vec3f,v:vec3f,n:vec3f,seed:f32,viewZ:f32)->f32{
    if(viewZ>17.0||dot(n,n)<0.5){return 1.0;}
    let axes=basis(f.aim.xyz-f.eye.xyz);
    // The limit is a share of the height, or the shade shrinks at more lines.
    let size=clamp(0.344*f.screen.y/(f.eye.w*viewZ),4.0,80.0*f.screen.y/1080.0);
    var sum=0.0;
    for(var i=0;i<2;i++){
        let a=(seed+f32(i)*0.5)*pi;
        let dir=vec2f(cos(a),sin(a));
        let tangent=norm(cross(v,cross(axes*vec3f(dir.x,-dir.y,0),v)));
        let slope=atan2(dot(n,tangent),max(0.022,dot(n,v)));
        var h=vec2f(-1);
        for(var j=0;j<3;j++){
            let range=(f32(j)+0.52+0.37*seed)/3.0;
            let stepUV=round(dir*(1.8+size*range*range))/f.screen.xy;
            for(var k=0;k<2;k++){
                let probe=uv+stepUV*select(-1.0,1.0,k==1);
                if(any(abs(probe-0.5)>vec2f(0.50))){continue;}
                let d=worldPos(probe,atZ(probe))-p;
                let l=length(d);
                let elevation=(dot(d,v)-0.004)/max(0.0001,l);
                h[k]=max(h[k],mix(elevation,-1.0,smoothstep(0.09,0.48,l)));
            }
        }
        let angles=acos(clamp(h,vec2f(-1),vec2f(1)));
        let lo=max(-angles.x,slope-pi*0.5);
        let hi=min(angles.y,slope+pi*0.5);
        sum+=sat(integral(lo,slope)+integral(hi,slope));
    }
    return 0.51+0.245*sum;
}
fn volume(ray:vec3f,dist:f32,seed:f32)->vec4f{
    let inv=1.0/(ray+vec3f(0.0000001));
    let a=(vec3f(-1.2,0,-1.2)-f.eye.xyz)*inv;
    let b=(vec3f(1.2,3.6,1.2)-f.eye.xyz)*inv;
    let lo=min(a,b);let hi=max(a,b);
    let start=max(0.0,max(lo.x,max(lo.y,lo.z)));
    let end=min(dist,min(hi.x,min(hi.y,hi.z)));
    if(end<=start){return vec4f(0,0,0,1);}
    let steps=clamp(i32(ceil((end-start)*mix(16.0,36.0,f.style.x))),8,92);
    let dt=(end-start)/f32(steps);
    var sum=vec3f(0);
    var trans=1.0;
    let t=f.aim.w;
    let wind=vec3f(f.wind.x,0,f.wind.y);
    let magic=(f.tint[0].xyz+f.tint[2].xyz+f.tint[3].xyz)*f.power.x*0.094;
    let cells=vec3f(textureDimensions(bricks));
    var leave=-1.0;
    var j=0;
    loop{
        if(j>=steps||trans<0.015){break;}
        let along=start+(f32(j)+seed)*dt;
        let p=f.eye.xyz+ray*along;
        let h=p.y;
        let coord=(p+vec3f(1.2,0,1.2))/vec3f(2.4,3.6,2.4);
        if(along>=leave){
            // Look at each brick once. In an empty one go on to the first sample
            // behind it. The samples that remain keep their places.
            let brick=clamp(floor(coord*cells),vec3f(0),cells-1.0);
            let edge=((brick+step(vec3f(0),ray))/cells*vec3f(2.4,3.6,2.4)-vec3f(1.2,0,1.2)-f.eye.xyz)*inv;
            leave=min(edge.x,min(edge.y,edge.z));
            if(textureLoad(bricks,vec3i(brick),0).x<0.5){
                // A brick exit that does not lie ahead must not stall the march.
                j=max(j+1,i32(ceil((leave-start)/dt-seed)));
                continue;
            }
        }
        let chan=textureSampleLevel(gas,linearClamp,coord,0);
        if(chan.g+chan.b<0.015){j=j+1;continue;}
        // Wind bends the whole plume. Small, faster eddies break it apart
        // along the reaction fronts, below the resolution of the fluid grid.
        let q=p*vec3f(7.3,3.8,7.3)-vec3f(0.39*t,4.98*t,0.17*t)-wind*h*0.72;
        let swirl=vec3f(noise(q.yzx*0.67+19.0),noise(q*0.74),noise(q.zxy*0.91+7.0))-0.5;
        let flow=q+swirl*1.24;
        let wisps=noise(flow)*0.63+noise(flow*2.32-0.69*t)*0.26+noise(flow*4.62)*0.11;
        let gust=wind.xz*sq(h)*0.145+vec2f(sin(h*5.1-t*2.21),cos(h*3.8-t*1.95))*0.073*h;
        let r=length(p.xz-gust+swirl.xz*(0.13+0.187*h));
        let extent=1.0+0.093*f.power.x+0.074*sin(t*5.7);
        let heat=0.47*chan.g+0.53*chan.a;
        let taper=0.326-0.262*h/extent;
        let energy=smoothstep(0.04,0.36,heat)*smoothstep(0.113,0.274,h);
        // Smoke without fire does not show the finest eddies.
        var eddies=0.0;
        if(energy>0.0){eddies=noise(flow*vec3f(1.74,0.65,1.74)+12.2);}
        let field=(taper-r)*0.94+(wisps-0.51)*0.79+0.32*heat-0.205+(eddies-0.5)*0.277;
        let front=1.0-smoothstep(0.003,0.071,abs(field-0.051));
        let folded=1.0-smoothstep(0.02,0.235,abs(eddies-0.46));
        let sheet=smoothstep(-0.023,0.037,field)*energy*(0.125+front*0.49+folded*0.57);
        let soot=chan.b*smoothstep(0.17,0.81,wisps)*(1.0-sheet);
        let extinction=sheet*8.75+soot*1.24;
        let alpha=1.0-exp(-extinction*dt);
        let warmth=field+0.134*front*folded+0.063*swirl.y;
        let red=vec3f(1.56,0.029,0.002);
        let yellow=vec3f(5.78,0.88,0.016);
        let white=vec3f(7.9,4.67,0.95);
        let fire=mix(mix(red,yellow,smoothstep(0.005,0.149,warmth)),white,smoothstep(0.125,0.32,warmth));
        let smoke=vec3f(0.069,0.080,0.107)+flameLight*0.46*exp(-h*1.97)+magic;
        sum+=trans*alpha*mix(smoke,fire,smoothstep(0.002,0.69,sheet));
        trans*=1.0-alpha;
        j=j+1;
    }
    return vec4f(encode(sum),trans);
}
@fragment fn aerial(input:Quad)->Medium{
    let uv=(floor(input.uv*f.screen.xy)+0.5)/f.screen.xy;
    let z=textureLoad(depth,vec2i(uv*f.screen.xy),0);
    let dir=rawRay(uv);
    let reach=viewDepth(z)*length(dir);
    let ray=norm(dir);
    let distanceFog=min(32.0,reach);
    let sun=sat(dot(ray,norm(moon)));
    let seed=rand(input.position.xy+f.last.w*0.377);
    // Near opaque objects truncate the ray before most of the mist. Begin
    // at the first non-zero extinction and keep longer walks in the distance.
    let samples=select(clamp(i32(distanceFog*0.73),4,12),12,f.style.w>0.0);
    let dt=max(0.0,distanceFog-2.74)/f32(samples);
    var scatter=vec3f(0);
    var trans=1.0;
    let storm=f.weather.x;
    let dawn=f.weather.w;
    let grey=vec3f(0.079,0.112,0.135)*storm;
    let fogColour=mix(vec3f(0.016,0.041,0.068),vec3f(0.103,0.181,0.243),pow(sun,4.6))+grey;
    let haze=mix(fogColour,vec3f(0.207,0.183,0.18)+vec3f(0.29,0.146,0.041)*pow(sun,5.0),dawn);
    let wind=vec3f(f.wind.x,0,f.wind.y);
    let sky=skyIrradiance();
    let forward=0.021+0.45*pow(sun,9.0);
    for(var j=0;j<samples&&dt>0.0;j++){
        let dist=2.74+(f32(j)+seed)*dt;
        let p=f.eye.xyz+ray*dist;
        let field=noise(p*0.285-wind*f.aim.w*0.051);
        let low=exp(-max(0.0,p.y)*1.89)*smoothstep(0.27,0.8,field);
        let extinction=0.039+0.028*storm+0.015*f.weather.y+0.105*low;
        let alpha=1.0-exp(-dt*extinction*smoothstep(2.74,8.8,dist));
        let visible=sunVisibility(p)*canopy(p);
        let shafts=sky*visible*forward*(0.16+0.94*field);
        scatter+=trans*alpha*(haze+shafts+vec3f(0.11,0.14,0.16)*low+0.13*f.weather.z);
        trans*=1.0-alpha;
    }
    let n=textureLoad(normals,vec2i(uv*f.screen.xy),0).rgb*2.0-1.0;
    let ao=horizon(uv,f.eye.xyz+ray*reach,-ray,n,seed,viewDepth(z));
    return Medium(vec4f(sqrt(positive(scatter)),trans),volume(ray,reach,seed),ao);
}
