#pragma once
#include "guest-plush.hpp"
namespace guest {
void scarf(Mesh& m,const Pose& a,double time,F sceneTime){
    // Match the travelling spatial gust used by the foliage shader.
    V location=a.torso.p;
    F phase=location.x*.31f+location.z*.19f-sceneTime*.72f;
    F envelope=.5f+.5f*sn(phase+.55f*sn(phase*.37f+1.4f));
    F variation=.5f+.5f*sn(-location.x*.17f+location.z*.29f-sceneTime*.43f+2.1f);
    // Wool gives way to a strong wind less and less. The ends then also stream
    // along with it, but never forward through his body.
    const F excess=max(0,wind-1)/(1+.25f*max(0,wind-1)),force=min(1,wind)+excess;
    F gust=.38f+.82f*envelope*variation;
    const F way=air::bearing(sceneTime);
    V stream={cs(way),0,sn(way)};
    stream=(stream-a.torso.z*max(0,dot(stream,a.torso.z)))*(.1f*gust*excess);
    gust*=force;
    auto wrap=[&](F u,F v,F thick){
        F w=tau*u+.29f*v,x=sn(w),z=cs(w);
        F y=.103f+.028f*v+.016f*x-.034f*z+.006f*cs(w*2+v);
        return a.torso((.17f+thick)*x,y,(.156f+thick)*z+.004f);
    };
    for(int j=-1;j<=1;j++){
        m.wire(72,[&](F u){return wrap(u,j,0);},.0201f,red*.68f,WOOL,9,a.torso.y);
        for(int k=0;k<3;k++){
            m.wire(168,[&](F u){
                F w=tau*(k/3.f+24*u)+.46f*j;
                return wrap(u,j,.0142f*cs(w))+a.torso.y*(.0139f*sn(w));
            },.0091f,red*(.89f+.097f*k),WOOL,6,a.torso.y);
        }
    }
    const F six=angleAt(time,6),seven=angleAt(time,7),ten=angleAt(time,10);
    auto tail=[&](F u,F v,int strand){
        F w=u*gust;
        F sail=.12f*a.walk+.129f*a.leap+.012f*a.ride;
        F flutter=.026f*sn(seven-u*7+strand)*w+.009f*cs(ten-11*u)*w;
        F x=.053f+v*.021f+u*(.131f+strand*.05f)+.039f*w*sn(six-5*u);
        F y=.103f+v*.014f-.277f*u*u+(sail+.039f*strand)*u+flutter;
        F z=-.144f-u*(.086f+.179f*a.walk+.113f*a.leap)-v*.007f;
        return a.torso(x,y,z)+stream*(u*u);
    };
    for(int strand=0;strand<2;strand++){
        for(int k=-2;k<=2;k++){
            for(int p=-1;p<=1;p+=2){
                m.wire(51,[&](F u){
                    F angle=tau*8*u+k*.37f;
                    return tail(u,k*.77f,strand)+(a.torso.x*sn(angle)+a.torso.y*cs(angle))*(.0056f*p);
                },.0089f,red*(p==1?1.061f:.836f),WOOL,5,a.torso.x);
            }
            V tip=tail(1,k*.77f,strand),tangent=unit(tip-tail(.965f,k*.77f,strand));
            // Split the loose ends into strands as the braid unwinds.
            F length=.059f+.015f*cs(k*21+strand*.91f);
            for(int p=-1;p<=1;p++){
                m.wire(11,[&](F u){
                    F f=u*tau*.817f+k*2.38f+strand;
                    F wave=sn(seven+k+.617f*p+u*4)*gust;
                    V twist=a.torso.x*cs(f)+a.torso.y*sn(f);
                    return tip+tangent*(u*(length+.009f*p))+
                        a.torso.x*(u*(.009f*k+.005f*p))+up*((.012f*wave-.011f*u)*u)+
                        twist*(p*(.0035f+.0015f*u));
                },p==0?.0046f:.0031f,red*(.89f+.14f*p),WOOL,5,a.torso.x);
            }
        }
    }
}
void notebook(Mesh& m,const Space& s){
    // The lid and base have a superelliptic perimeter with a bevel. A slim
    // dark gasket runs between the shells and continues around the hinge.
    V metal=rgb(0x939aa8),edge=rgb(0x535b68);
    auto slab=[&](Space plane,F x,F y,F depth,F exponent,V colour,Material mat){
        auto signPow=[&](F t){return t/root(exponent+(1.f-exponent)*t*t);};
        m.surface(60,8,[&](F u,F v){
            F a=tau*u,arc=(v-.5f)*pi;
            F e=1-.027f*sq(sn(arc));
            if(v==0||v==1)e=.0003f;
            return plane(x*signPow(sn(a))*e,y*signPow(cs(a))*e,depth*sn(arc));
        },colour,mat);
    };
    slab(local(s,{0,0,-.006f}),.113f,.078f,.0053f,.036f,edge,ALLOY);
    slab(local(s,{0,0,.0023f}),.1132f,.0783f,.0054f,.036f,metal,ALLOY);
    m.rod(s(-.101f,-.076f,-.004f),s(.101f,-.076f,-.004f),.0048f,.0048f,edge,ALLOY,9,s.z);
    // A small dark fir with three boughs and a trunk.
    V ink=rgb(0x0c111c);
    auto disc=[&](F x,F y,F depth,F w,F h,F turn,V colour,Material mat){
        m.oval(local(s,{x,y,.008f+depth},0,0,turn),{w,h,.00057f},colour,mat,17,9);
    };
    disc(0,-.0085f,0,.0136f,.0058f,0,ink,MATTE);
    disc(0,.0005f,0,.0103f,.0061f,0,ink,MATTE);
    disc(0,.0098f,0,.0064f,.0074f,0,ink,MATTE);
    disc(0,-.0157f,0,.0024f,.0046f,0,ink,MATTE);
    // Sticker art on the lid. The tab on the left has a snow crystal and says BRRR!
    slab(local(s,{-.061f,-.049f,.0086f}),.034f,.012f,.0007f,.12f,ink,MATTE);
    slab(local(s,{.057f,.049f,.0086f},0,0,.123f),.0306f,.0084f,.00065f,.08f,rgb(0x5255b5),BADGE);
    slab(local(s,{-.076f,.046f,.0086f},0,0,-.126f),.0167f,.0134f,.00063f,.08f,rgb(0xdee1e6),ALLOY);
    V white=rgb(0xeef6fa);
    auto line=[&](F x,F y,F u,F v,V colour,F r=.00086f){
        m.rod(s(x,y,.0097f),s(u,v,.0097f),r,r,colour,BADGE,5,s.z);
    };
    for(int k=0;k<3;k++){
        F x=.0082f*sn(k*tau/6),y=.0082f*cs(k*tau/6);
        line(-.083f-x,-.049f-y,-.083f+x,-.049f+y,white);
        for(int side=-1;side<2;side+=2){
            F p=side*.52f*x,q=side*.52f*y;
            line(-.083f+p-.26f*y,-.049f+q+.26f*x,-.083f+p+.26f*y,-.049f+q-.26f*x,white,.0007f);
        }
    }
    // Five small, block-printed letters. Rows are bit fields, high bit first.
    constexpr U letters[3][7]={{30,17,17,30,17,17,30},{30,17,17,30,20,18,17},{4,4,4,4,4,0,4}},text[]={0,1,1,1,2};
    for(int l=0;l<5;l++)for(int y=0;y<7;y++)for(int x=0;x<5;x++)if(letters[text[l]][y]&(1u<<(4-x))){
        F a=-.072f+(6*l+x)*.00138f,b=-.044f-y*.00172f;
        m.box(local(s,{a,b,.00965f}),{.00071f,.00088f,.00016f},white,BADGE);
    }
    auto six=[&](F v){
        F a=(1.31f-v*1.74f)*tau;
        F r=.0167f+.029f*sq(max(0,1-v*2.38f));
        return s( .067f-cs(a)*r,-.030f+sn(a)*r,.0099f);
    };
    for(int i=0;i<37;i++){
        F u=i/37.f;
        m.rod(six(u),six((i+1)/37.f),.0063f,.0063f,mix(rgb(0x7de6cb),rgb(0xae72e6),u),BADGE,8,s.z);
    }
}
}
