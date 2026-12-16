#pragma once
#include "mesh.hpp"
namespace wood {
F height(F x,F z){
    F d=root(x*x+z*z);
    return -.018f+smooth((d-2.7f)/5)*(.36f+.22f*sn(x+z*.48f)+.21f*cs(z)+
            .11f*sn(2.31f*x+.57f*z)*cs(1.7f*z)+max(0,d-7)*(.13f+.1f*cs(.5f*x)*sn(z*.36f)));
}
V ground(V p){return {p.x,height(p.x,p.z),p.z};}
void tree(Mesh& m,Random& r,V p,F h,F radius,bool near){
    V lean=ring(tau*r())*r(.1f,1.6f);
    auto centre=[&](F t){return p+up*(t*h)+lean*(t*t)+right*(.09f*sn(t*7));};
    V bark=rgb(0x614a3b)*r(.6f,1.2f);
    m.surface(near?12:6,near?9:3,[&](F u,F t){
        F a=tau*u;
        return centre(t)+ring(a+.15f*sn(t*7))*(radius*(1.03f-t+.6f*sq(sq(1-t)))*(.94f+.12f*sn(a*5+t)));
    },bark,BARK);
    if(near)for(int j=0;j<6;j++){
        V d=ring(j*tau/6+r()*.29f);
        m.rod(p+up*radius*2,ground(p+d*(radius*5)),radius*.7f,.025f,bark,BARK,6);
    }
    int levels=near?14:7;
    for(int j=0;j<levels;j++){
        F t=(j+r(.1f,.8f))/levels;
        F y=near?.34f+.65f*t:.14f+.85f*t;
        F a=j*2.4f+p.x;
        V d=ring(a), x=ring(a+1.57f), b=centre(y);
        F w=(1-t*.8f)*min(3.6f,h*.26f)*r(.64f,1.2f);
        V elbow=b+d*(w*.6f)+up*r(-.17f,.64f), end=elbow+d*(w*.4f)+up*r(.05f,.7f);
        if(near){
            m.rod(b,elbow,radius*.28f,.044f,bark,BARK,5);
            m.rod(elbow,end,.048f,.006f,bark,BARK,4);
            m.rod(elbow,elbow+x*r(-.65f,.65f)+d*.28f+up*.55f,.035f,.003f,bark,BARK,4);
        }
        if(y<.3f&&r()<.65f)continue;
        V colour=rgb(0x375540)*r(.65f,1.18f);
        int shoots=near?11:5;
        for(int k=0;k<shoots;k++){
            F v0=F(k)/shoots;
            V l=mix(b,end,v0), side=x*((k%2?-1:1)*w*.34f*(1.2f-v0));
            V tip=l+side+d*.32f-up*r(.06f,.42f);
            V e=d*r(.12f,.4f);
            m.quad(l-e,l+e,tip+e*.25f,tip-e*.2f,colour,LEAF);
            if(near){
                for(int q=0;q<4;q++){
                    V u=mix(l,tip,r()), f=d*r(-.23f,.23f)+side*.2f-up*r(.08f,.32f);
                    V z=ring(tau*r())*.105f;
                    m.quad(u-z,u+z,u+f+z*.19f,u+f-z*.1f,colour*r(.75f,1.22f),LEAF);
                }
            }
        }
    }
}
void fern(Mesh& m,Random& r,V p,F size){
    for(int j=0;j<7;j++){
        F a=j*2.4f+r()*.65f;
        V d=ring(a)*size,x=ring(a+1.57f)*size;
        F w=r(.5f,1), h=r(.34f,.8f);
        auto frond=[&](F t){return p+d*(w*t)+up*(size*(h*1.85f*t-1.36f*h*t*t));};
        V c=rgb(0x668342)*r(.56f,1.06f);
        for(int k=0;k<10;k++){
            F t=F(k)/10;
            V b=frond(t),e=frond(t+.1f);
            m.quad(b-x*.008f,b+x*.008f,e+x*.005f,e-x*.005f,c,LEAF);
            if(!k)continue;
            for(int s=-1;s<=1;s+=2){
                V tip=b+(x*(s*.17f)+d*.13f+up*(.045f*size))*sn(t*pi*.92f);
                m.quad(b,e,tip+d*.018f,tip,c*r(.8f,1.25f),LEAF);
            }
        }
    }
}
void ruin(Mesh& m,Random& r,Space s){
    V rock=rgb(0x978e80);
    auto block=[&](F x,F y,F z,F w,F h,F d){
        Space t=s;t.p=s(x,y,z);
        m.box(t,{w,h,d},rock*r(.74f,1.12f),STONE);
    };
    // A broken three-bay arcade beyond the circle.
    for(int j=-1;j<=1;j++){
        F centre=j*3.35f, h=j==0?4.35f:3.1f;
        for(int sign=-1;sign<=1;sign+=2){
            F x=centre+sign*1.45f;
            int count=j==1&&sign==1?4:10;
            for(int k=0;k<count;k++){
                F y=(k+.5f)*h/10;
                block(x,y,0,.235f+r(-.018f,.02f),h*.049f,.42f);
                for(int l=-1;l<=1;l+=2)
                    m.rod(s(x,k*h/10,l*.4f),s(x,(k+1)*h/10,l*.4f),.16f,.16f,rock,STONE);
            }
            if(count!=10)continue;
            block(x,h,0,.36f,.115f,.56f);
            block(x,h-.21f,0,.285f,.08f,.5f);
            int pieces=j==1?5:12;
            for(int k=0;k<pieces;k++){
                F a=(k+.5f)/12*1.18f;
                V radial=s.x*(sign*cs(a))+up*sn(a);
                V dir=up*cs(a)-s.x*(sign*sn(a));
                Space t={s(centre-sign*.92f,h,0)+radial*2.37f,radial,dir,s.z};
                m.box(t,{.24f,.116f,.36f},rock*r(.7f,1.14f),STONE);
                t.p=t.p-radial*.185f+s.z*.38f;
                m.box(t,{.065f,.11f,.065f},rock,STONE);
            }
        }
    }
    for(int j=-1;j<=1;j+=2){
        F x=j*1.68f;
        block(x,3.15f,-.42f,.32f,3.12f,.5f);
        block(x,6.3f,-.42f,.46f,.102f,.59f);
        m.rod(s(x,6.4f,-.42f),s(x,8.4f,-.42f),.56f,.012f,rock,STONE,4);
    }
    for(int k=0;k<8;k++){
        F a=k*pi/4;
        m.wire(18,[&](F t){return s(.74f*sn(a)+.33f*sn(t*tau),4.66f+.74f*cs(a)+.33f*cs(t*tau),0);},.048f,rock,STONE);
    }
    for(F rad=.41f;rad<1.25f;rad+=.78f)
        m.wire(45,[&](F t){return s(rad*sn(t*tau),4.66f+rad*cs(t*tau),0);},.082f,rock,STONE);
    for(int k=0;k<120;k++){
        V p=ground(s(r(-5,5),0,r(-1.6f,1.6f)));
        m.box(yaw(p,r()*tau),{r(.1f,.44f),r(.08f,.4f),r(.1f,.35f)},rock*r(.6f,1.04f),STONE);
    }
}
void hearth(Mesh& m,Random& r){
    for(int j=0;j<18;j++){
        F a=tau*j/18;
        Space s=yaw(ring(a)*r(.69f,.73f)+up*.055f,a);
        m.oval(s,{r(.122f,.17f),r(.095f,.18f),r(.11f,.18f)},rgb(0x817872)*r(.62f,1.05f),STONE,12,8,.17f);
    }
    for(int j=0;j<130;j++){
        V p=ring(tau*r())*(root(r())*.61f)+up*r(.01f,.07f);
        m.oval({p},{.077f,.047f,.072f},rgb(0xd43907)*r(.32f,1),COAL,7,4,.21f);
    }
    for(int j=0;j<10;j++){
        F a=j*2.4f;
        V p=ring(a)*.56f+up*.106f;
        V b=ring(a+2.7f)*r(.12f,.32f)+up*r(.21f,.39f);
        F w=r(.054f,.094f);
        m.rod(p,b,w,w*.82f,rgb(0x462720),BARK,12);
        m.oval(axis(p,b-p),{w,.008f,w},rgb(0x5f3521),MATTE);
        for(int k=0;k<6;k++){
            V off=axis(p,b-p).dir(ring(r()*tau));
            m.rod(mix(p,b,.26f)+off*(w*.96f),mix(p,b,.9f)+off*(w*.84f),.004f,.002f,rgb(0xff4607)*r(.6f,2.2f),LIGHT,4);
        }
    }
}
U hearthOffset;
void make(Mesh& m){
    Random r{567982};
    m.surface(148,148,[](F u,F v){
        F x=(u-.5f)*70,z=(.5f-v)*70;
        return ground({x,0,z});
    },rgb(0xe2d6c0),SOIL,false);
    for(int i=0;i<245;i++){
        F a=i*2.4f,d=r(6.7f,29);
        if(i<38)d=r(4.6f,10);
        // Reserve the camera's orbit. Keep the canopy above its line of sight.
        d=max(d,8.15f+1.08f*sq(sn(a*8)));
        V p=ground(ring(a)*d);
        if(absf(p.x)<5.2f&&p.z<-3&&p.z>-12)continue;
        if(absf(p.x)<2.5f&&p.z>0&&p.z<8)continue;
        tree(m,r,p-up*.26f,r(8,19),r(.105f,.415f),d<11);
    }
    for(int i=0;i<820;i++){
        F a=r()*tau,d=r(1,13);
        F s=d<3?r(.012f,.061f):r(.045f,d<7.4f?.35f:.62f);
        V p=ground(ring(a)*d);
        m.oval(yaw(p,a),{s,s*r(.33f,1.1f),s*r(.54f,1.31f)},rgb(0x817871)*r(.54f,1.03f),STONE,8,5,.24f);
    }
    for(int i=0;i<2700;i++){
        F a=tau*r(),d=r(2.58f,10.9f);
        V p=ground(ring(a)*d);
        F size=r(.095f,.55f)*smooth((d-2.2f)/1.7f);
        V col=rgb(0x828447)*r(.48f,1.19f);
        for(int j=0;j<11;j++){
            V b=p+ring(j*2.4f)*r(0,.16f)-up*.045f;
            V h=up*(size*r(.38f,1.13f)),w=ring(j*2.1f)*r(.008f,.022f),lean=ring(j*2.4f)*(r(.17f,.94f)*size);
            V mid=b+h*.6f+lean*.25f, tip=b+h+lean;
            m.quad(b-w,b+w,mid+w*.67f,mid-w*.67f,col,LEAF);
            m.quad(mid-w*.67f,mid+w*.67f,tip+w*.04f,tip,col,LEAF);
        }
    }
    for(int i=0;i<74;i++)fern(m,r,ground(ring(tau*r())*r(3.15f,7.9f)),r(.33f,1));
    // Slender trunks behind the main stand break up gaps in the far silhouette.
    for(int i=0;i<320;i++){
        V p=ground(ring(r()*tau)*r(18,33));
        V b=p+up*r(10,21)+ring(tau*r())*r(.12f,2.f);
        m.rod(p-up,b,r(.09f,.31f),.025f,rgb(0x3c3431),BARK,5);
    }
    ruin(m,r,yaw({1,0,-9},-.19f));
    hearthOffset=m.ni;
    hearth(m,r);
}
}
