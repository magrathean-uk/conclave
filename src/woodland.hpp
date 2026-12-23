#pragma once
#include "mesh.hpp"
#include "canopy.hpp"
namespace wood {
F height(F x,F z){
    F d=root(x*x+z*z);
    return -.018f+smooth((d-2.7f)/5)*(.36f+.22f*sn(x+z*.48f)+.21f*cs(z)+
            .11f*sn(2.31f*x+.57f*z)*cs(1.7f*z)+max(0,d-7)*(.13f+.1f*cs(.5f*x)*sn(z*.36f)));
}
V ground(V p){return {p.x,height(p.x,p.z),p.z};}
// Leave a path through the brush from the front of the clearing to the
// fire. Move props after sampling them to preserve the forest's random seed.
V clearPath(V p,F margin){
    if(p.z< -1.56f||p.z>5.17f)return p;
    F centre=1.34f-.123f*max(0,p.z-1.47f)+.49f*max(0,-p.z);
    F gap=.348f+margin+.177f*max(0,p.z-1.6f);
    if(absf(p.x-centre)>gap)return p;
    p.x=centre+(p.x>centre?1.f:-1.f)*(gap+.46f+absf(p.x-centre));
    if(p.z<1.43f&&p.x<1.15f)p.x+=2.69f;
    return ground(p);
}
// Leaves carry a quarter of their flexibility in the fraction of the material
// number. It grows with the height above the soil at the root. Leaves without
// it, such as the ivy on the wall, do not move.
void supple(Mesh& m,U first,F base){
    for(U k=first;k<m.nv;k++){
        F h=m.v[k].p.y-base;
        m.v[k].mat+=smooth((h-.025f)*1.6f)*min(4,h)/4.0001f;
    }
}
}
#include "forest-detail.hpp"
#include "winter.hpp"
namespace wood {
void tree(Mesh& m,Random& r,V p,F h,F radius,bool near,bool plants){
    V lean=ring(tau*r())*r(.1f,1.6f);
    auto centre=[&](F t){return p+up*(t*h)+lean*(t*t)+right*(.09f*sn(t*7));};
    V bark=rgb(0x614a3b)*r(.6f,1.2f);
    m.surface(near?24:7,near?18:4,[&](F u,F t){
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
        if(plants&&!near)m.rod(b,end,.052f,.009f,bark,BARK,3);
        V colour=rgb(0x375540)*r(.65f,1.18f);
        int shoots=near?11:5;
        for(int k=0;k<shoots;k++){
            F v0=F(k)/shoots;
            V l=mix(b,end,v0), side=x*((k%2?-1:1)*w*.34f*(1.2f-v0));
            V tip=l+side+d*.32f-up*r(.06f,.42f);
            V e=d*r(.12f,.4f);
            if(plants){
                if(near)l=v0<.6f?mix(b,elbow,v0/.6f):mix(elbow,end,(v0-.6f)/.4f);
                canopy::branch(l,tip,e+up*(.08f*sn(a+k)));
                if(!near){
                    canopy::branch(l,tip+d*.31f+up*.19f,e+up*.37f);
                    canopy::branch(l,tip-side*1.56f-up*.29f,e-up*.32f);
                }
            }else{
                m.quad(l-e,l+e,tip+e*.25f,tip-e*.2f,colour,LEAF);
                supple(m,m.nv-2,p.y);
            }
            if(near){
                for(int q=0;q<4;q++){
                    V u=mix(l,tip,r()), f=d*r(-.23f,.23f)+side*.2f-up*r(.08f,.32f);
                    V z=ring(tau*r())*.105f;
                    F shade=r(.75f,1.22f);
                    if(plants)canopy::branch(u,u+f*shade,z);
                    else{
                        m.quad(u-z,u+z,u+f+z*.19f,u+f-z*.1f,colour*shade,LEAF);
                        supple(m,m.nv-2,p.y);
                    }
                }
            }
        }
    }
}
void fern(Mesh& m,Random& r,V p,F size){
    U first=m.nv;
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
    supple(m,first,p.y);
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
void hearth(Mesh& m,Random& r,bool detailed){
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
        U start=m.nv;
        F a=j*2.4f;
        V p=ring(a)*.56f+up*.106f;
        V b=ring(a+2.7f)*r(.12f,.32f)+up*r(.21f,.39f);
        F w=r(.054f,.094f);
        Space trunk=axis(p,b-p);
        auto rim=[&](F u,F t){
            F radius=w*(1-.18f*t)*(.986f+.062f*sn(11*tau*u+2*t)+.04f*sn(7*t+6*u*tau)+.029f*cs(17*tau*u+3*t));
            return mix(p,b,t)+trunk.dir(ring(tau*u))*radius;
        };
        m.surface(32,14,rim,rgb(0x6d4736),LOG);
        for(int cap=0;cap<2;cap++){
            V centre=cap?b:p;
            m.surface(32,4,[&](F u,F v){
                F nick=sn(6*tau*u+.78f*sn(8*tau*u))*v*(1-v);
                return mix(centre,rim(u,cap),v)+trunk.y*(.015f*nick);
            },rgb(0x513122),detailed?SCORIA:LOG);
        }
        // Store log-local coordinates in the unused albedo field. The shader
        // keeps the grain and fissures attached as each trunk burns down.
        for(U k=start;k<m.nv;k++){
            Vertex& vertex=m.v[k];
            vertex.mat+=F(j)/16.f;
            V d=vertex.p-p;
            if(detailed)vertex.c={dot(d,trunk.y),dot(d,trunk.x),dot(d,trunk.z)};
        }
    }
}
U hearthOffset;
constexpr int cells=148;
// Height of the terrain mesh itself, which is the first thing in the buffer.
F soil(const Mesh& m,V p){
    F x=(p.x/70+.5f)*cells,z=(.5f-p.z/70)*cells;
    int i=int(x),j=int(z);
    x-=i;z-=j;
    auto y=[&](int a,int b){return m.v[(j+b)*(cells+1)+i+a].p.y;};
    return x+z<1?y(0,0)+x*(y(1,0)-y(0,0))+z*(y(0,1)-y(0,0))
                :y(1,1)+(1-x)*(y(0,1)-y(1,1))+(1-z)*(y(1,0)-y(1,1));
}
void make(Mesh& m,bool plants=false){
    canopy::count=0;
    Random r{567982};
    m.surface(cells,cells,[](F u,F v){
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
        tree(m,r,p-up*.26f,r(8,19),r(.105f,.415f),d<11,plants);
    }
    for(int i=0;i<820;i++){
        F a=r()*tau,d=r(1,13);
        F s=d<3?r(.012f,.061f):r(.045f,d<7.4f?.35f:.62f);
        V p=clearPath(ground(ring(a)*d),s);
        U base=m.nv,sunk=0;
        m.oval(yaw(p,a),{s,s*r(.33f,1.1f),s*r(.54f,1.31f)},rgb(0x817871)*r(.54f,1.03f),STONE,8,5,.24f);
        // Drop the rows of the stone below the highest ring that lies in the soil.
        for(U row=8;row<=16;row+=8){
            bool buried=true;
            for(U k=0;k<16;k++){
                // Corners and the middle of each edge, where the soil can dip.
                V q=mix(m.v[base+row+k/2].p,m.v[base+row+(k+1)/2%8].p,.5f);
                buried&=q.y<soil(m,q);
            }
            if(buried)sunk=row;
        }
        // The triangles of the remaining rows are numbered in the same way.
        m.nv-=sunk;m.ni-=sunk*6;
        for(U k=base;k<m.nv;k++)m.v[k]=m.v[k+sunk];
    }
    for(int i=0;i<2700;i++){
        F a=tau*r(),d=r(2.58f,10.9f);
        V p=clearPath(ground(ring(a)*d),.39f);
        F size=r(.095f,.55f)*smooth((d-2.2f)/1.7f);
        V col=rgb(0x828447)*r(.48f,1.19f);
        U first=m.nv;
        for(int j=0;j<11;j++){
            V b=p+ring(j*2.4f)*r(0,.16f)-up*.045f;
            V h=up*(size*r(.38f,1.13f)),w=ring(j*2.1f)*r(.008f,.022f),lean=ring(j*2.4f)*(r(.17f,.94f)*size);
            V mid=b+h*.6f+lean*.25f, tip=b+h+lean;
            if(plants){
                w=w*.62f;
                V bend=b+h*.89f+lean*.58f;
                tip=tip-h*(.11f+.125f*sn(.51f*i+j));
                m.quad(b-w,b+w,mid+w*.71f,mid-w*.71f,col*.74f,LEAF);
                m.quad(mid-w*.71f,mid+w*.71f,bend+w*.37f,bend-w*.37f,col*.88f,LEAF);
                m.triangle(bend-w*.37f,bend+w*.37f,tip,col,LEAF);
                continue;
            }
            m.quad(b-w,b+w,mid+w*.67f,mid-w*.67f,col,LEAF);
            m.triangle(mid-w*.67f,mid+w*.67f,tip,col,LEAF);
        }
        supple(m,first,p.y);
    }
    if(!plants)for(int i=0;i<74;i++)fern(m,r,clearPath(ground(ring(tau*r())*r(3.15f,7.9f)),.53f),r(.33f,1));
    // Slender trunks behind the main stand break up gaps in the far silhouette.
    for(int i=0;i<320;i++){
        V p=ground(ring(r()*tau)*r(18,33));
        V b=p+up*r(10,21)+ring(tau*r())*r(.12f,2.f);
        m.rod(p-up,b,r(.09f,.31f),.025f,rgb(0x3c3431),BARK,5);
        if(plants)for(int j=0;j<19;j++){
            F f=j/19.f,a=j*2.4f+i;
            V v=mix(p,b,.43f+.57f*f);
            V tip=v+ring(a)*(.63f+1.74f*(1-f))-up*(.32f+.51f*sn(a*3));
            canopy::branch(v,tip,ring(a+pi*.5f)+up*(.84f*cs(a)));
        }
    }
    ruin(m,r,yaw({1,0,-9},-.19f));
    Random extra{72389};
    litter(m,extra);
    tracery(m,extra,yaw({1,0,-9},-.19f));
    mountains(m);
    winter::make(m,plants);
    hearthOffset=m.ni;
    hearth(m,r,plants);
}
}
