#pragma once
#include "mesh.hpp"

// Generate pine sprays in the same compact vertex format as the scanned
// undergrowth. Each strip samples only the left-hand sprig in the needle atlas.
namespace canopy {
struct Vertex {
    short x,y,z,w;
    signed char nx,ny,nz,nw;
    short u,v;
};
static_assert(sizeof(Vertex)==16);
constexpr U capacity=96000;
Vertex foliage[capacity*4];
U order[capacity*6];
U count=0;
short pack(F v){return short(max(-1,min(1,v))*32767.f);}
enum Mount { Forest, Fir, Wreath };
void branch(V base,V tip,V width,Mount support=Forest){
    if(count==capacity)__builtin_trap();
    V d=tip-base;
    V n=unit(cross(width,d));
    n=unit(n+up*.21f);
    F scale=min(.72f,max(.057f,len(d)*.31f));
    width=unit(width-d*(dot(width,d)/max(.00001f,dot(d,d))))*scale;
    // Store the tip weight and individual phase in unused packed lanes.
    // Fir sprays share the exact displacement of their ornaments. The
    // mounted wreath sits under the stone arch and remains fixed.
    F phase=sn(dot(base,{7.42f,3.21f,8.03f})+dot(tip,{.47f,.87f,1.61f}));
    F tipWeight=support==Forest?.853f+.147f*phase:0.f;
    U first=count*4;
    auto write=[&](int i,V p,F u,F v){
        foliage[first+i]={pack(p.x/48),pack(p.y/48),pack(p.z/48),pack(support==Fir?-1.f:i>=2?tipWeight:0.f),
            static_cast<signed char>(n.x*127),static_cast<signed char>(n.y*127),
            static_cast<signed char>(n.z*127),static_cast<signed char>(phase*127),pack(u/8),pack(v/8)};
    };
    write(0,base-width,.012f,.435f);
    write(1,base+width,.237f,.435f);
    write(2,tip+width*.97f,.237f,.024f);
    write(3,tip-width*.97f,.012f,.024f);
    U indices[]={0,1,2,0,2,3};
    for(U i=0;i<6;i++)order[count*6+i]=first+indices[i];
    count++;
}
}
