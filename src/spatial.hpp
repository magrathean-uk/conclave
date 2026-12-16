#pragma once
#include "mesh.hpp"

namespace spatial {
// Contiguous, conservatively bounded index ranges for GPU indirect draws.
// The hearth stays outside the sort so its separate light passes stay cheap.
struct Range {V lo;F pad;V hi;F pad2;U first,count,start,spare;};
constexpr int dim=14;
Range ranges[dim*dim+2];
U buckets[dim*dim+2];
U scratch[2400000];
U total;
U bucket(const Mesh &m,U i){
    if(int(m.v[m.i[i]].mat)==SOIL)return 0;
    V c=m.v[m.i[i]].p+m.v[m.i[i+1]].p+m.v[m.i[i+2]].p;
    auto bin=[](F v){return U(max(0,min(dim-1,__builtin_floorf(v/15.f)+dim*.5f)));};
    return 1+bin(c.x)+dim*bin(c.z);
}
void add(Range& b,V p){
    b.lo={min(p.x,b.lo.x),min(p.y,b.lo.y),min(p.z,b.lo.z)};
    b.hi={max(p.x,b.hi.x),max(p.y,b.hi.y),max(p.z,b.hi.z)};
}
void sort(Mesh& m,U hearth){
    if(m.ni>sizeof(scratch)/sizeof(U))__builtin_trap();
    for(auto& b:ranges)b={{100,100,100},0,{-100,-100,-100},0,0,0,0,0};
    for(U i=0;i<hearth;i+=3)ranges[bucket(m,i)].count+=3;
    ranges[dim*dim+1].count=m.ni-hearth;
    U offset=0;
    for(U i=0;i<dim*dim+2;i++){
        auto& b=ranges[i];
        b.first=offset;
        buckets[i]=offset;
        offset+=b.count;
    }
    for(U i=0;i<m.ni;i+=3){
        U k=i>=hearth?dim*dim+1:bucket(m,i);
        for(U j=0;j<3;j++){
            U v=m.i[i+j];
            add(ranges[k],m.v[v].p);
            scratch[buckets[k]++]=v;
        }
    }
    for(U i=0;i<m.ni;i++)m.i[i]=scratch[i];
    total=0;
    for(auto& b:ranges)if(b.count){
        // Keep the maximum wind displacement inside each bounding box.
        b.lo=b.lo-V{.51f,.21f,.31f};
        b.hi=b.hi+V{.51f,.21f,.31f};
        ranges[total++]=b;
    }
}
// RGB holds interpolated sky irradiance. Alpha stores the transfer coefficient
// from a warm secondary emitter on the floor. Baked once from actual geometry.
using Four=F __attribute__((ext_vector_type(4)));
constexpr int X=48,Y=24,Z=48,N=X*Y*Z;
struct Probe { Four light,albedo; F cover; };
Probe grid[N];
unsigned char baked[N*4];
void bake(const Mesh& m){
    for(auto& g:grid)g={{.03f,.052f,.09f,0},{1,1,1,1},0};
    for(U i=0;i<m.nv;i++){
        auto& v=m.v[i];
        V p=v.p+V{24,1,24};
        if(p.x<0||p.y<0||p.z<0||p.x>=X||p.y>=Y||p.z>=Z)continue;
        int j=int(p.x)+X*(int(p.y)+Y*int(p.z));
        auto &g=grid[j];
        bool plant=int(v.mat)==LEAF;
        if(v.p.y<.72f&&int(v.mat)!=BARK)continue;
        g.cover=min(.96f,g.cover+(plant?.0011f:.007f));
        g.albedo=g.albedo*.935f+Four{v.c.x,v.c.y,v.c.z,1}*.065f;
    }
    for(int z=0;z<Z;z++)for(int x=0;x<X;x++){
        F sky=1;
        for(int y=Y-1;y>=0;y--){
            int i=x+X*(y+Y*z);
            Probe& g=grid[i];
            F d2=sq(x-23.5f)+sq(z-23.5f);
            sky*=1-.47f*g.cover;
            Four tint=Four{.72f,.84f,1.f,1.f}*(sky*.7f+.15f);
            tint[3]=y<=1?1.f/(1+.23f*d2):0.f;
            g.light=tint;
        }
    }
    for(int iter=0;iter<8;iter++){
        for(int z=1;z<Z-1;z++)for(int y=1;y<Y-1;y++)for(int x=1;x<X-1;x++){
            int i=x+X*(y+Y*z);
            Probe& g=grid[i];
            Four f=grid[i-1].light+grid[i+1].light+grid[i-X].light+grid[i+X].light+
                    grid[i-X*Y].light+grid[i+X*Y].light;
            Four bounce=(g.albedo*.48f+.52f)*(.161f-.063f*g.cover);
            Four next=g.light*.53f+f*bounce*.47f;
            if(y==1)next[3]=g.light[3];
            g.light=next;
        }
    }
    for(int k=0;k<N;k++)for(int i=0;i<4;i++)baked[k*4+i]=(unsigned char)(sat(grid[k].light[i])*255+.5f);
}
}
