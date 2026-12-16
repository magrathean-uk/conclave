#pragma once
#include "mesh.hpp"
// Small opaque BC1 encoder for terrain albedos. Decode the compressed download
// once, then build mipmaps and upload native 4x4 blocks on BC-capable adapters.
namespace bc {
constexpr U edge=2048;
extern U* pixels;
extern U* output;
U pack(V a){
    return (U(a.x*(31.f/255)+.5f)<<11)|(U(a.y*(63.f/255)+.5f)<<5)|U(a.z*(31.f/255)+.5f);
}
V unpack(U c){
    return {F(c>>11)*(255.f/31),F((c>>5)&63)*(255.f/63),F(c&31)*(255.f/31)};
}
void block(U* p,U stride,U* dst){
    V a{255,255,255}, b{},v[16],mean{};
    for(U j=0;j<16;j++){
        U q=p[(j/4)*stride+(j&3)];
        V c={F(q&255),F((q>>8)&255),F((q>>16)&255)};
        v[j]=c;
        mean=mean+c*(1.f/16);
        a={min(a.x,c.x),min(a.y,c.y),min(a.z,c.z)};
        b={max(b.x,c.x),max(b.y,c.y),max(b.z,c.z)};
    }
    F cr=0,cb=0;
    for(V c:v){cr+=(c.x-mean.x)*(c.y-mean.y);cb+=(c.z-mean.z)*(c.y-mean.y);}
    if(cr<0){F x=a.x;a.x=b.x;b.x=x;}
    if(cb<0){F z=a.z;a.z=b.z;b.z=z;}
    V inset=(b-a)*.055f;
    U c0=pack(b-inset),c1=pack(a+inset);
    if(c0<c1){U t=c0;c0=c1;c1=t;}
    dst[0]=c0|(c1<<16);
    U ids=0;
    if(c0!=c1){
        V lo=unpack(c1),axis=unpack(c0)-lo;
        axis=axis*(3.f/dot(axis,axis));
        const U remap[4]={1,3,2,0};
        for(U j=0;j<16;j++){
            U k=U(max(0,min(3,dot(v[j]-lo,axis)+.5f)));
            ids|=remap[k]<<(j*2);
        }
    }
    dst[1]=ids;
}
U encode(U width){
    if(width>edge||width<4||(width&(width-1)))__builtin_trap();
    U offset=0;
    for(U w=width;w>=4;w/=2){
        for(U y=0;y<w;y+=4)for(U x=0;x<w;x+=4){
            block(pixels+y*w+x,w,output+offset);
            offset+=2;
        }
        if(w==4)break;
        for(U y=0;y<w;y+=2)for(U x=0;x<w;x+=2){
            U* a=pixels+y*w+x;
            constexpr U mask=0xff00ff;
            U rb=((a[0]&mask)+(a[1]&mask)+(a[w]&mask)+(a[w+1]&mask)+0x20002)>>2;
            U g=((a[0]&0xff00)+(a[1]&0xff00)+(a[w]&0xff00)+(a[w+1]&0xff00)+0x200)>>2;
            pixels[y*w/4+x/2]=(rb&mask)|(g&0xff00);
        }
    }
    return offset*4;
}
}
