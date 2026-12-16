// Asset preparation only. Estimate cosine-weighted sky visibility in the
// bind pose with orthographic rasterisation over a Fibonacci sphere.
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstdint>
#include <vector>
using namespace std;
struct Vec {
    float x,y,z;
    Vec operator-(Vec b)const{return {x-b.x,y-b.y,z-b.z};}
};
float dot(Vec a,Vec b){return a.x*b.x+a.y*b.y+a.z*b.z;}
Vec cross(Vec a,Vec b){return {a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x};}
struct Vertex {
    int16_t p[4];
    int8_t n[4];
    uint8_t other[20];
};
static_assert(sizeof(Vertex)==32);
constexpr int edge=768;
float depth[edge*edge];
inline void raster(Vec a,Vec b,Vec c){
    Vec u=b-a,v=c-a;
    float det=u.x*v.y-u.y*v.x;
    if(abs(det)<1e-7f)return;
    int x0=ceil(min({a.x,b.x,c.x})),x1=floor(max({a.x,b.x,c.x}));
    int y0=ceil(min({a.y,b.y,c.y})),y1=floor(max({a.y,b.y,c.y}));
    for(int y=y0;y<=y1;y++)for(int x=x0;x<=x1;x++){
        float s=((x-a.x)*v.y-(y-a.y)*v.x)/det;
        float t=(u.x*(y-a.y)-u.y*(x-a.x))/det;
        if(s<0||t<0||s+t>1)continue;
        float &h=depth[y*edge+x];
        h=max(h,a.z+s*u.z+t*v.z);
    }
}
template<class T>bool take(T* buffer,size_t n=1){return fread(buffer,sizeof(T),n,stdin)==n;}
int main(){
    uint32_t count,indices;
    if(!take(&count)||!take(&indices)||indices%3)return 1;
    vector<Vertex> mesh(count);
    vector<uint32_t> order(indices);
    if(!take(mesh.data(),count)||!take(order.data(),indices))return 2;
    vector<Vec> world(count),norm(count),projected(count);
    vector<float> visible(count),total(count);
    float radius=0;
    Vec centre=mesh[0].p[3]?Vec{0,.19f,.052f}:Vec{};
    for(size_t i=0;i<count;i++){
        auto p=mesh[i].p;auto n=mesh[i].n;
        auto x=Vec{p[0]/32767.f,p[1]/32767.f,p[2]/32767.f}-centre;
        radius=max(radius,sqrt(dot(x,x)));
        world[i]=x;norm[i]={n[0]/127.f,n[1]/127.f,n[2]/127.f};
    }
    float zoom=(edge/2-4)/radius;
    constexpr int rays=52;
    for(int j=0;j<rays;j++){
        fill_n(depth,edge*edge,-10000.f);
        float a=2.39996323f*j,h=1-(2*j+1.f)/rays,w=sqrt(1-h*h);
        Vec z={cos(a)*w,h,sin(a)*w},x={-sin(a),0,cos(a)},y=cross(z,x);
        for(size_t i=0;i<count;i++){
            auto p=world[i];
            projected[i]={dot(p,x)*zoom+edge/2,dot(p,y)*zoom+edge/2,dot(p,z)*zoom};
        }
        for(size_t i=0;i<indices;i+=3)raster(projected[order[i]],projected[order[i+1]],projected[order[i+2]]);
        for(size_t i=0;i<count;i++){
            float weight=dot(norm[i],z);
            if(weight<=0)continue;
            auto p=projected[i];
            float delta=depth[int(p.y+.5f)*edge+int(p.x+.5f)]-p.z;
            total[i]+=weight;
            if(delta<1.12f/max(.1f,weight))visible[i]+=weight;
        }
    }
    vector<unsigned char> result(count);
    for(size_t i=0;i<count;i++){
        float value=total[i]>0?visible[i]/total[i]:1;
        result[i]=round(127*(.22f+.78f*value));
    }
    return fwrite(result.data(),1,count,stdout)==count?0:3;
}
