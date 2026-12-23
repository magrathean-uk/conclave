@vertex fn shadow(@location(0) p:vec3f,@location(3) kind:f32,@builtin(instance_index) passID:u32)->@builtin(position) vec4f{
    let v=displaced(p,kind);
    if(passID==0u){return moonClip(v);}
    // Skip luminous cores themselves in spell maps.
    if(passID>=7u && (i32(kind)==CRYSTAL||i32(kind)==LIGHT)){return vec4f(0,0,2,1);}
    return localView(v,passID-1u);
}
