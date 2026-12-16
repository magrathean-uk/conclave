#pragma once
#include "mesh.hpp"
namespace circle {
constexpr V feet[]={{-2.14f,0,.18f},{-1.38f,0,-1.58f},{0,0,-2.16f},{1.38f,0,-1.58f},{2.14f,0,.18f}};
constexpr F turns[]={1.18f,.55f,0,-.55f,-1.18f};
constexpr F scales[]={.97f,.94f,1.07f,.99f,1.02f};
constexpr U fabrics[]={0x3d284c,0x5f5753,0x193f35,0x243456,0x5b3020};
constexpr U colours[]={0x8b35ff,0xdfe8ff,0x45ff78,0x268cff,0xff9a3d};
const V gold=rgb(0xe5aa59), iron=rgb(0x453026),black=rgb(0x0d0a11);

void mask(Mesh& m,Space s,int id,V glow,V cloth){
    // Sculpted hood, rolled edging and a recessed lacquer mask.
    m.oval({s(0,.01f,-.035f),s.x,s.y,s.z},{.184f,.214f,.187f},cloth,CLOTH,28,17,.046f);
    m.oval({s(0,0,.07f),s.x,s.y,s.z},{.143f,.176f,.104f},black,DARK,24,14);
    auto edge=[&](F t){
        F a=t*tau;
        return s(.151f*sn(a)*(1-.23f*cs(a)),.172f*cs(a)+.026f*sq(cs(a)),.127f+.049f*cs(a));
    };
    m.wire(45,edge,.026f,cloth,CLOTH,8);
    m.wire(45,[&](F t){return edge(t)+s.z*.025f;},.0045f,gold,METAL);
    V alloy=mix(gold,rgb(0xd4e1dc),id==3?.77f:.13f*id);
    auto face=[&](F a,F y){
        F w=.103f*(.55f+.45f*sn(pi*(.15f+.77f*y)));
        F z=.114f+.082f*cs(a)+.035f*sq(max(0,1-absf(a)*2.9f))*sn(pi*y);
        return s(sn(a)*w,.24f*y-.122f,z-.025f*sq(2*y-1));
    };
    m.surface(23,13,[&](F u,F v){return face((u-.5f)*2.69f,v);},alloy,METAL,false);
    for(int k=-1;k<=1;k+=2){
        auto eye=[&](F t){return face(k*(.17f+t*.85f),.55f+.12f*t+.026f*sn(t*pi))+s.z*.003f;};
        m.wire(12,eye,.012f,black,DARK,7);
        m.wire(12,[&](F t){return eye(.12f+t*.7f)+s.z*.011f;},.0037f,glow*2.2f,LIGHT);
        for(int j=0;j<3;j++){
            m.wire(9,[&](F t){return face(k*(.18f+j*.19f+.3f*t),.12f+.087f*j+.22f*t)+s.z*.002f;},.0024f,iron,DARK);
        }
        // Silhouette differs for each of the five orders.
        V last=s(.127f*k,.109f,.04f);
        int branches=id==2?7:(id==0||id==4?5:3);
        for(int j=1;j<=branches;j++){
            F t=F(j)/branches;
            F reach=id==2?.177f:id==1?.082f:.129f;
            V next=s(k*(.127f+reach*sn(t*(id==3?2.95f:1.95f))),.109f+t*(id==2?.275f:.14f)+.03f*t*t,.04f-.094f*t);
            m.rod(last,next,.034f*(1-t)+.008f,.032f*(1-t)+.002f,alloy,METAL);
            if((id==0||id==2)&&j%2&&j<branches)
                m.rod(next,next+s.y*.104f-s.x*(k*.034f),.014f,.001f,alloy,METAL);
            last=next;
        }
    }
    for(int j=-2;j<=2;j++){
        V base=s(.042f*j,.118f-.006f*j*j,.18f-.008f*j*j);
        m.rod(base,base+s.y*((id==2?.166f:.106f)-.016f*j*j)+s.x*(j*.024f),.025f,.001f,alloy,METAL,5);
    }
    m.oval({s(0,.115f,.202f),s.x,s.y,s.z},{.013f,.022f,.012f},glow*1.5f,LIGHT,8,5);
}
void limb(Mesh& m,V a,V b,F r0,F r1,V col,F phase){
    Space q=axis(a,b-a);
    auto sleeve=[&](F u,F v){
        F a0=u*tau;
        return mix(a,b,v)+q.dir(ring(a0))*((r0+(r1-r0)*v)*(1+.074f*sn(7*a0+v*3)+.067f*sn(v*25+sn(a0*3)+phase)))-up*(.032f*sq(sn(pi*v)));
    };
    m.surface(17,11,sleeve,col,CLOTH);
    for(int j=0;j<2;j++)
        m.rod(mix(a,b,.84f+.108f*j),mix(a,b,.887f+.108f*j),r1*1.144f,r1*1.144f,gold,METAL,16);
}
void hand(Mesh& m,Space s,V wrist,V target,int k,F phase){
    V d=unit(target-wrist), palm=wrist+d*.067f;
    m.oval({wrist},{.064f,.062f,.06f},black,MATTE);
    m.rod(wrist,palm,.047f,.038f,iron,METAL);
    V x=unit(cross(d,s.y))*k, y=unit(cross(x,d))*k;
    m.oval({palm,x,d,y},{.045f,.070f,.024f},iron,METAL);
    for(int i=0;i<5;i++){
        V p=palm+x*((i-2)*.019f)+d*(i==0?-.015f:.043f);
        F l=(i==0?.074f:.104f)-.007f*absf(i-2);
        for(int j=0;j<3;j++){
            F curl=.67f*j+.38f*sn(phase+i*.47f);
            V q=p+(d*cs(curl)+y*sn(curl)+x*((i-2)*.143f))*(l*.343f);
            m.oval({p},{.011f,.011f,.011f},iron,METAL,6,4);
            m.rod(p,q,.011f-.0019f*j,.009f-.0019f*j,j==1?iron:gold,METAL,6);
            p=q;
        }
    }
}
V actor(Mesh& m,int id,F time,F pulse){
    F phase=time*(.84f+.041f*id)+id*1.88f;
    F call=smooth((pulse-.05f)/.86f);
    F turn=sn(time*.39f+id*1.3f);
    F answer=sn(time*.64f+id*1.11f);
    F breath=sn(phase*1.49f)*.013f;
    F twist=(sn(phase*.72f)*.14f+turn*.072f)*(1-.64f*call);
    Space s=yaw(feet[id],turns[id]+twist);
    F h=scales[id];
    V cloth=rgb(fabrics[id]),glow=rgb(colours[id]);
    F shoulder=1.42f*h+breath;
    auto robe=[&](F u,F v){
        F a=tau*u, b=a+v*.13f+sn(a*3+v*4)*.045f-.9f*twist*sq(1-v);
        F fold=.029f*sn(b*13)+.013f*sn(21*b+.55f)+.006f*cs(b*31);
        F radius=.208f+.226f*sq(1-v)+.094f*smooth((v-.65f)/.35f)+fold*(1.14f-.6f*v);
        F wind=(.029f*sn(phase*1.7f+a*2+v*3)-.046f*call)*sq(1-v);
        return s(sn(a)*radius+wind,-.012f+v*(shoulder+.012f)+.013f*sn(7*a)*(1-v),cs(a)*radius*.81f-.052f*(1-v));
    };
    m.surface(85,21,robe,cloth,CLOTH);
    for(int j=0;j<2;j++){
        m.wire(96,[&](F t){return robe(t,.032f+.017f*j);},j?.004f:.009f,gold,METAL);
    }
    for(int k=-1;k<=1;k+=2){
        m.wire(45,[&](F t){return robe(k*(.048f+.016f*cs(pi*t)),t)+s.z*.009f;},.009f,gold,METAL);
    }
    // Embroidered front panels and a two-layer cowl bridge the torso and hood.
    for(int side=-1;side<=1;side+=2){
        m.wire(74,[&](F t){
            F v=.061f+t*.52f;
            F u=side*(.029f+.012f*cs(t*13*pi)+.008f*cs(pi*v));
            return robe(u,v)+s.z*.008f;
        },.0038f,gold*.79f,METAL,4);
    }
    m.oval({s(0,shoulder+.025f,0),s.x,s.y,s.z},{.24f,.106f,.193f},cloth*.62f,CLOTH,21,9,.05f);
    m.rod(s(0,shoulder,0),s(0,shoulder+.198f,.039f),.147f,.123f,cloth*.5f,CLOTH,16);
    // Embroidered mantle over the shoulders, with a scalloped lower edge.
    auto mantle=[&](F u,F t){
        F a=tau*u;
        F width=.155f+.203f*sn(t*1.95f)+.011f*sn(11*a+t);
        return s(sn(a)*width,shoulder+.074f-.35f*t*t-.076f*t*sq(cs(a))+.017f*sn(13*a)*t,cs(a)*width*.79f);
    };
    m.surface(70,12,mantle,cloth*.68f,CLOTH);
    for(int j=0;j<2;j++)
        m.wire(84,[&](F t){return mantle(t,1-j*.038f);},j?.004f:.011f,gold,METAL,6);
    for(int j=0;j<3;j++){
        m.wire(64,[&](F t){
            F a=t*2.72f-1.36f;
            return s(sn(a)*(.325f+.008f*j),shoulder-.024f-(.148f+j*.038f)*cs(a),cs(a)*(.299f+.007f*j));
        },.0037f,gold,METAL);
    }
    for(int side=-1;side<=1;side+=2){
        for(int j=1;j<=5;j++){
            F a=.243f*j*side;
            V b=s(sn(a)*.341f,shoulder-.024f-.224f*cs(a),cs(a)*.313f);
            m.rod(b,b-s.y*.053f,.012f,.001f,gold,METAL,5);
        }
    }
    m.oval({s(0,shoulder-.14f,.309f),s.x,s.y,s.z},{.063f,.081f,.021f},gold,METAL);
    m.oval({s(0,shoulder-.14f,.33f),s.x,s.y,s.z},{.027f,.042f,.017f},glow,LIGHT);
    m.surface(64,3,[&](F u,F v){
        F a=tau*u;
        return s(.284f*sn(a),(.867f+v*.102f)*h+.032f*sn(a),.222f*cs(a)-.017f);
    },iron,MATTE);
    for(int j=0;j<2;j++)
        m.wire(56,[&](F t){
            F a=t*tau;
            return s(.284f*sn(a),(.867f+j*.102f)*h+.032f*sn(a),.222f*cs(a)-.017f);
        },.006f,gold,METAL);
    // A recessed enamel fastening with a gilt bezel and a faceted centre.
    F waist=.917f*h;
    m.oval({s(0,waist,.207f),s.x,s.y,s.z},{.079f,.063f,.018f},iron,METAL,16,8);
    m.oval({s(0,waist,.221f),s.x,s.y,s.z},{.055f,.043f,.008f},cloth*.58f,CLOTH,16,7);
    for(int k=0;k<2;k++){
        m.wire(32,[&](F t){
            return s((.064f-.016f*k)*sn(tau*t),waist+(.053f-.015f*k)*cs(tau*t),.223f+.004f*k);
        },.0042f,gold*.78f,METAL,5);
    }
    for(int k=0;k<4;k++){
        F a=tau*k*.25f,b=a+pi*.5f;
        m.rod(s(.025f*sn(a),waist+.034f*cs(a),.233f),
              s(.025f*sn(b),waist+.034f*cs(b),.233f),.004f,.003f,gold,METAL,5);
    }
    m.oval({s(0,waist,.233f),s.x,s.y,s.z},{.011f,.016f,.009f},glow*.84f, METAL,7,5);
    F lift=.114f*sn(phase)*(1-.6f*call)+call*.256f+.04f*answer;
    V orb=s(.092f*cs(phase*.8f)+.036f*turn,1.235f*h+lift,.626f+.055f*sn(phase*.65f)+.079f*call);
    F nod=.163f+.08f*sn(phase+.6f)-lift*.43f;
    Space head=yaw(s(0,shoulder+.233f,.062f),turns[id]+twist+.13f*cs(phase*.8f));
    head.y=up*cs(nod)+head.z*sn(nod);
    head.z=cross(head.x,head.y);
    mask(m,head,id,glow,cloth);
    for(int k=-1;k<=1;k+=2){
        F roll=k*(sn(phase*1.23f)*.123f+.05f*answer)*(1-.64f*call);
        V arm=s(k*.274f,shoulder-.019f,0);
        V elbow=s(k*(.377f+roll*.28f+.046f*call),shoulder-.335f+lift*.62f,.241f+.036f*call);
        m.oval({arm},{.145f,.122f,.146f},cloth,CLOTH,14,9,.055f);
        V wrist=orb+s.dir({k*(.237f+.018f*sn(phase*2)+call*.036f),-.076f+roll,-.078f});
        limb(m,arm,elbow,.139f,.112f,cloth,phase);
        limb(m,elbow,wrist,.111f,.071f,cloth,phase);
        m.oval({elbow},{.114f,.117f,.112f},cloth,CLOTH);
        hand(m,s,wrist,orb+s.y*(roll-.063f),k,phase);
    }
    F radius=.091f+pulse*.019f+.005f*sn(phase*3);
    // The crystal material is indexed by its nearest light in both renderers.
    m.oval({orb},{radius,radius,radius},glow,CRYSTAL,28,18);
    for(int chip=0;chip<(id==1?12:id==4?9:0);chip++){
        F a=chip*2.4f+phase*(id==1?.8f:1.47f);
        V p=orb+ring(a)*(.147f+.035f*sn(phase+chip))+up*(.084f*cs(3*a+chip));
        V y=unit(p-orb+up*(.12f*sn(phase+chip)));
        if(id==1){
            m.rod(p-y*.043f,p,.001f,.014f,rgb(0xd2d8f2),METAL,5);
            m.rod(p,p+y*.026f,.014f,.0003f,glow,LIGHT,5);
        }else m.oval({p},{.014f,.009f,.016f},rgb(0xc33a0c),COAL,6,5,.22f);
    }
    for(int j=0;j<(id==1?2:id==2?3:0);j++){
        F a=phase+j*2.0944f;
        V x=ring(a),y=up*cs(a*.7f)+ring(a+pi/2)*sn(a*.7f);
        m.wire(id==2?6:42,[&](F t){return orb+(x*sn(t*tau)+y*cs(t*tau))*(radius*(1.31f+.139f*j));},.0021f,glow*1.8f,LIGHT,4);
    }
    return orb;
}
}
