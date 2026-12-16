#pragma once
#include "mesh.hpp"
// The garland follows the local axes of the abbey. Bulbs, ribbons and
// ornaments are geometry so the moving cameras see proper silhouettes.
namespace winter {
const V gold=rgb(0xe5b358),wine=rgb(0xae1326);
const V candle={1.f,.68f,.346f},ivory={1.f,.851f,.597f};
void bulb(Mesh& m,V p,F radius,V heat){
    m.oval({p},{radius,radius*1.04f,radius},heat,LAMP,7,4);
}
void bauble(Mesh& m,V p,F r,V col){
    m.oval({p},{r,r,r},col,BAUBLE,10,7);
    m.rod(p+up*(r*.9f),p+up*(r*1.28f),r*.24f,r*.21f,gold,METAL,6);
}
void spray(Mesh& m,Random& rnd,V p,V tip,V side,bool textured,canopy::Mount support=canopy::Fir){
    if(textured)canopy::branch(p,tip,side,support);
    V n=unit(side);
    V width=n*min(.051f,len(tip-p)*.17f);
    V mid=mix(p,tip,.47f);
    V col=rgb(0x205436)*rnd(.53f,1.15f);
    m.quad(p-width*.19f,p+width*.21f,mid+width,mid-width,col,PINE);
    m.quad(mid-width,mid+width,tip+width*.05f,tip,col*.87f,PINE);
}
void star(Mesh& m,Space s,F r){
    auto peak=[&](int i){F a=i*tau*.1f;F w=i%2?r*.424f:r;return s(w*sn(a),w*cs(a),0);};
    for(int face=-1;face<=1;face+=2){
        for(int j=0;j<10;j++){
            V a=peak(j),b=peak(j+1),c=s(0,0,r*.186f*face);
            V centre=mix(a,b,.5f);
            m.quad(a,centre,b,c,j%2?V{1,.766f,.377f}:V{.72f,.41f,.12f},LAMP);
            if(face==1)m.rod(a,b,r*.042f,r*.037f,gold,METAL,5);
        }
    }
}
void ribbon(Mesh& m,Space s,F width,V col){
    for(int sign=-1;sign<=1;sign+=2){
        m.surface(24,4,[&](F u,F v){
            F a=tau*u,k=sn(a),g=1-cs(a);
            F y=(.24f*k+.086f*g+.19f*(v-.5f));
            return s(width*sign*(g*.295f+.046f*sn(v*pi)),width*y,width*(.165f*k+.053f*cs(a*2+v)));
        },col,RIBBON,false);
        m.surface(6,13,[&](F u,F v){
            F len=v*(.98f-.127f*absf(2*u-1));
            return s(width*sign*(.08f+.16f*v+(u-.5f)*.19f+.117f*sn(v*3.17f)),
                -width*len,width*(.083f*cs(v*8+u)+v*.27f));
        },col,RIBBON,false);
    }
    m.oval(s,{width*.152f,width*.134f,width*.162f},col,RIBBON,9,5);
}
void parcel(Mesh& m,V p,F w,F h,F angle,V paper){
    Space s=yaw(p+up*h,angle);
    V thread=paper.x>.8f?wine:gold;
    V r={w,h,w*.84f};
    m.box(s,r,paper,CLOTH);
    Space t=s;t.p=s(0,h*.79f,0);
    m.box(t,{w*1.02f,h*.225f,w*.866f},paper*1.13f,CLOTH);
    m.box(s,{w*.125f,h*1.023f,w*.873f},thread,RIBBON);
    m.box(s,{w*1.027f,h*1.031f,w*.126f},thread,RIBBON);
    t.p=s(0,h*1.04f,0);
    ribbon(m,t,w*.73f,thread);
}
void fir(Mesh& m,Random& rnd,V centre,F h,F w,bool full,bool large){
    const int tiers=large?19:14;
    m.rod(centre,centre+up*h,.074f,.013f,rgb(0x634533),BARK,9);
    auto envelope=[&](F t){return w*(1-.895f*t+.043f*sn(7*t));};
    for(int j=0;j<tiers;j++){
        F f=F(j)/tiers;
        int count=int(9+9*(1-f));
        for(int k=0;k<count;k++){
            F a=k*tau/count+j*2.4f+rnd(-.063f,.063f);
            F length=envelope(f)*rnd(.77f,1.08f);
            V d=ring(a),side=ring(a+pi/2);
            V base=centre+up*(h*(.209f+.74f*f)+rnd(-.04f,.04f));
            auto point=[&](F t){
                return base+d*(length*t)+up*(.11f*t-(.37f+.054f*sn(t*pi))*(1-f)*t*t);
            };
            m.rod(base,point(.64f),.017f,.007f,rgb(0x35271e),BARK,4);
            const int twigs=large?7:5;
            for(int l=0;l<twigs;l++){
                F t=(l+.72f)/twigs;
                V end=point(t),branch=point(t-.21f);
                for(int i=-1;i<=1;i++){
                    V tip=end+(side*(i*.16f)+up*rnd(.039f,.21f)+d*.068f)*(.98f-.48f*f);
                    spray(m,rnd,branch,tip,side+up*(.87f*i),full);
                    if(full&&l%2==0)canopy::branch(branch,tip+side*.055f-up*.064f,up-side*.31f,canopy::Fir);
                }
            }
            if((k+2*j)%4==0&&j+1<tiers){
                V spot=point(.978f)+d*.073f-up*rnd(.017f,.091f);
                bauble(m,spot,rnd(.041f,.073f)*(large?1.f:.806f),(j+k)%3==2?gold:wine);
            }
        }
    }
    // A spiral of warm bulbs climbing towards the crown.
    const int count=large?223:144;
    auto string=[&](F t){
        F a=(large?8.38f:6.34f)*tau*t;
        return centre+ring(a)*(envelope(t)*1.039f+.038f)
            +up*(h*(.134f+.856f*t)+.029f*sn(a*3));
    };
    m.wire(count,string,.004f,rgb(0x10281d),PINE,3);
    for(int j=0;j<count;j++){
        auto p=string(F(j)/count);
        bulb(m,p,rnd(.014f,.023f),j%6?candle:ivory);
    }
    F size=large?.237f:.165f;
    m.rod(centre+up*(h-.04f),centre+up*(h+.54f*size),.017f,.009f,gold,METAL,6);
    star(m,yaw(centre+up*(h+size*.56f),large?.24f:-.42f),size);
}
void wreath(Mesh& m,Random& rnd,const Space& s,bool full){
    auto pt=[&](F a,F rad,F dz){return s(sn(a)*rad,cs(a)*rad,dz);};
    m.wire(82,[&](F t){return pt(t*tau,.712f,0);},.107f,rgb(0x173a26),PINE,8);
    for(int i=0;i<435;i++){
        F a=tau*i/435.f;
        V p=pt(a,rnd(.604f,.818f),rnd(.01f,.116f));
        V tip=pt(a+rnd(.096f,.36f),rnd(.501f,.978f),rnd(.046f,.222f));
        spray(m,rnd,p,tip,s.dir({sn(a),cs(a),rnd(-.7f,.6f)}),full,canopy::Wreath);
        if(i%21==0)bauble(m,pt(a,rnd(.592f,.826f),.204f),rnd(.034f,.06f),i%2?gold:wine);
        if(i%7==0)bulb(m,pt(a,.706f+.127f*sn(a*13),.223f),.023f,i%4?candle:ivory);
    }
    Space knot=s;knot.p=s(0,-.651f,.267f);
    ribbon(m,knot,.641f,wine);
}
void strand(Mesh& m,V from,V to,F sag,int count,bool fir){
    auto cable=[&](F t){return mix(from,to,t)-up*(4*t*(1-t)*sag);};
    m.wire(count,cable,fir?.019f:.008f,rgb(0x1c3028),PINE,5);
    for(int j=0;j<count;j++){
        F t=(j+.5f)/count;
        V p=cable(t);
        V b=p-up*(.066f+.02f*cs(t*42));
        m.rod(p,b,.008f,.014f,rgb(0x574831),METAL,5);
        bulb(m,b,.026f+(j%3?.002f:.007f),j%5?candle:ivory);
        if(fir&&j%3==0)bauble(m,b-up*.119f,.064f,j%2?gold:wine);
    }
}
void make(Mesh& m,bool full){
    Random rnd{113577};
    V left=wood::ground({-4.19f,0,-3.28f}),right=wood::ground({4.48f,0,-3.95f});
    fir(m,rnd,left,3.09f,1.003f,full,true);
    fir(m,rnd,right,2.599f,.919f,full,false);
    for(int i=0;i<8;i++){
        V centre=i<4?left:right;
        V p=wood::ground(centre+ring((i%4-1.6f)*.62f)*rnd(.976f,1.15f));
        parcel(m,p,rnd(.129f,.247f),rnd(.105f,.197f),rnd(-.8f,.8f),i%3==2?rgb(0xebbd73):i%3?wine:rgb(0x125441));
    }
    Space arch=yaw({1,0,-9},-.19f);
    Space s=arch;s.p=arch(0,3.41f,.89f);
    wreath(m,rnd,s,full);
    V a=arch(-1.45f,3.37f,.63f),b=arch(1.45f,3.37f,.63f);
    strand(m,{-8.36f,4.135f,-3.71f},a,1.53f,34,true);
    strand(m,b,{8.7f,4.64f,-2.52f},1.66f,32,true);
    strand(m,{-8.28f,3.6f,2.74f},{-8.36f,4.135f,-3.71f},1.45f,26,false);
    strand(m,{8.7f,4.64f,-2.52f},{8.75f,3.24f,4.71f},1.52f,24,false);
    for(int k=0;k<2;k++){
        V top=k?a:b;
        auto rope=[&](F t){return top-up*(t*3.16f)+ring(17.5f*t)*.298f;};
        m.wire(86,rope,.016f,rgb(0x214033),PINE,4);
        for(int i=0;i<47;i++)bulb(m,rope(F(i)/47),.024f,candle);
    }
}
}
