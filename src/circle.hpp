#pragma once
#include "costume.hpp"
namespace circle {
constexpr V feet[]={{-2.14f,-.019f,.18f},{-1.38f,-.019f,-1.58f},{0,-.019f,-2.16f},{1.38f,-.019f,-1.58f},{2.14f,-.019f,.18f}};
constexpr F turns[]={.96f,.46f,0,-.46f,-.96f};
constexpr U colours[]={0x8b35ff,0xdfe8ff,0x45ff78,0x268cff,0xff9a3d};

// The time runs from 0 to 240 s, the length of the cast's loop.
V actor(Mesh& m,int id,F time,F pulse){
    V orb=ensemble::pose(id,time,feet[id],turns[id]);
    attire::glasses(m,id);
    for(int i=0;i<2;i++)attire::glove(m,id,i,orb,time,pulse);
    V glow=rgb(colours[id]);
    const F phase=(32+2*id)*tau*time/240.f+id*1.88f;
    // Let the light contract when both palms move in.
    F span=len(ensemble::hands[id*2]-ensemble::hands[id*2+1]);
    F energy=ensemble::fingertips[id*2].w+ensemble::fingertips[id*2+1].w;
    F radius=.069f+.010f*pulse+.0026f*sn(phase*3)+.015f*smooth((span-.26f)/.14f)+.005f*energy;
    // The crystal material is indexed by its nearest light in both renderers.
    m.oval({orb},{radius,radius,radius},glow,CRYSTAL,40,26);
    for(int chip=0;chip<(id==1?12:id==4?9:0);chip++){
        F a=chip*2.4f+(id==1?27.f:59.f)*tau*time/240.f+id*.77f;
        V p=orb+ring(a)*(.147f+.035f*sn(phase+chip))+up*(.084f*cs(3*a+chip));
        V y=unit(p-orb+up*(.12f*sn(phase+chip)));
        if(id==1){
            m.rod(p-y*.043f,p,.001f,.014f,rgb(0xd2d8f2),METAL,5,ring(a+pi/2));
            m.rod(p,p+y*.026f,.014f,.0003f,glow,LIGHT,5,ring(a+pi/2));
        }else m.oval({p},{.014f,.009f,.016f},rgb(0xc33a0c),COAL,6,5,.22f);
    }
    for(int j=0;j<(id==1?2:id==2?3:0);j++){
        F a=phase+j*2.0944f;
        const F tilt=(id==1?24.f:25.f)*tau*time/240.f+1.316f*id+j*1.466f;
        V x=ring(a),y=up*cs(tilt)+ring(a+pi/2)*sn(tilt);
        m.wire(id==2?6:42,[&](F t){return orb+(x*sn(t*tau)+y*cs(t*tau))*(radius*(1.31f+.139f*j));},.0021f,glow*1.8f,LIGHT,4,cross(x,y));
    }
    return orb;
}
}
