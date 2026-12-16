// Semi-Lagrangian fuel, temperature and soot advection. The second volume
// carries velocity and a pressure estimate relaxed once each fixed substep.
@group(1) @binding(0) var gas:texture_3d<f32>;
@group(1) @binding(1) var velocity:texture_3d<f32>;
@group(1) @binding(2) var gasOut:texture_storage_3d<rgba8unorm,write>;
@group(1) @binding(3) var velocityOut:texture_storage_3d<rgba8unorm,write>;
@group(1) @binding(4) var<uniform> stepData:vec4f;
const domain=vec3f(2.4,3.6,2.4);

fn vel(p:vec3i)->vec4f{
    return (textureLoad(velocity,clamp(p,vec3i(0),vec3i(textureDimensions(velocity))-1),0)-0.5)*4.8;
}
fn nozzle(p:vec3f,t:f32)->f32{
    var rate=0.0;
    if(p.y>0.52||dot(p.xz,p.xz)>0.46){return rate;}
    for(var j=0;j<10;j++){
        let k=f32(j);
        let a=k*2.4;
        let fuel=logFuel(k,t);
        let d=vec2f(sin(a),cos(a));
        let along=clamp(dot(d,p.xz),0.0,0.51);
        let delta=p.xz-d*along;
        let h=0.248-0.24*along-0.044*(1.0-fuel);
        let distance2=dot(delta,delta)+sq(p.y-h);
        rate+=exp(-distance2*78.0)*(0.38+0.58*fuel)*(0.76+0.19*sin(t*(5.1+0.32*k)+k));
    }
    return sat(rate);
}
@compute @workgroup_size(4,4,4)
fn combustion(@builtin(global_invocation_id) id:vec3u){
    let dim=textureDimensions(gas);
    if(any(id>=dim)){return;}
    let ijk=vec3i(id);
    let uv=(vec3f(id)+0.5)/vec3f(dim);
    let p=uv*domain-vec3f(1.2,0,1.2);
    let t=stepData.x;
    let dt=stepData.y;
    let h=uv.y;
    let q=p*vec3f(4.0,2.2,4.0)-vec3f(0.51*t,2.6*t,0);
    let turb=vec3f(noise(q),noise(q.yzx+7.32),noise(q.zxy+14.5))-0.5;
    let prevV=vel(ijk);
    let coord=clamp(uv-dt*prevV.xyz/domain,vec3f(0),vec3f(1));
    let oldGas=textureSampleLevel(gas,linearClamp,coord,0);
    let oldV=(textureSampleLevel(velocity,linearClamp,coord,0)-0.5)*4.8;
    let xp=vel(ijk+vec3i(1,0,0));let xm=vel(ijk-vec3i(1,0,0));
    let yp=vel(ijk+vec3i(0,1,0));let ym=vel(ijk-vec3i(0,1,0));
    let zp=vel(ijk+vec3i(0,0,1));let zm=vel(ijk-vec3i(0,0,1));
    let divergence=0.5*(xp.x-xm.x+yp.y-ym.y+zp.z-zm.z);
    var pressure=(xp.w+xm.w+yp.w+ym.w+zp.w+zm.w-divergence)*0.164;
    let gradient=0.5*vec3f(xp.w-xm.w,yp.w-ym.w,zp.w-zm.w);
    let inject=nozzle(p,t);
    let taper=max(0.0,1.0-p.y*0.83);
    let wind=vec3f(f.wind.x,0,f.wind.y)*0.28;
    let hotSpot=p.xz-wind.xz*p.y*0.63-turb.xz*0.27;
    let seed=sat((0.44*taper-length(hotSpot))*3.26+0.44*turb.y)*smoothstep(0.06,0.25,p.y);
    var fuel=oldGas.r;
    var heat=oldGas.g;
    var smoke=oldGas.b;
    var speed=oldV.xyz;
    if(stepData.z>0.5){
        speed=wind*(0.42+p.y*0.29)+vec3f(0,0.61+seed*1.13,0)+turb*0.46;
        heat=sat(seed*1.38+inject);
        fuel=seed;
        smoke=0.4*exp(-5.0*dot(hotSpot,hotSpot))*smoothstep(0.36,1.5,p.y);
        pressure=0.0;
    }else{
        speed-=0.51*gradient;
    }
    let tempBias=(0.87+0.27*f.hearth.y)*stepData.w;
    fuel=sat(fuel+inject*dt*15.0);
    heat=max(heat,inject*tempBias);
    let burn=min(fuel,dt*(1.32+2.64*fuel)*smoothstep(0.13,0.58,heat));
    fuel=max(0.0,fuel-burn-0.026*dt);
    heat=sat(heat+burn*0.97-dt*(0.58+0.61*heat+0.77*p.y+0.31*turb.x));
    smoke=sat(smoke*(1.0-0.47*dt)+burn*0.49+0.08*dt*heat);
    let buoyancy=1.41+4.65*heat+1.3*smoke;
    let curl=vec3f(turb.z-turb.y,turb.x-turb.z,turb.y-turb.x);
    let pull=vec3f(-p.x,0,-p.z)*taper*1.55;
    speed+=dt*(up*buoyancy+pull+wind*2.35+curl*(2.95+4.42*heat)-speed*2.17);
    let boundary=smoothstep(0.0,0.078,min(min(uv.x,1.0-uv.x),min(uv.z,1.0-uv.z)))*(1.0-smoothstep(0.83,1.0,h));
    let radiance=sat(heat*(0.81+0.39*turb.x)+burn*0.67);
    textureStore(gasOut,ijk,vec4f(fuel,heat,smoke,radiance)*boundary);
    textureStore(velocityOut,ijk,vec4f(speed,pressure)/4.8+0.5);
}
