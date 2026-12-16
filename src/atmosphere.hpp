#pragma once
#include "mesh.hpp"

namespace air {
// Supply one wind field and one thermal cycle to the forest, hearth and particles.
// Weather transitions use the scene clock so a paused scene never dries out.
struct Conditions {
    F x,z,wet,snow, rain,flake,flash,dawn, burn,heat,ash,gust;
} now;
F logFuel(int j,F t){
    F phase=t/(115.f+6.f*(j%4))+.041f*j;
    // Each log smoulders and falls into the bed before the next one catches.
    F age=frac(phase);
    return 1.f-smooth(age*.986f)+smooth((age-.948f)*19.24f);
}
Conditions* evaluate(F t,int weather,F since,F wet0,F snow0,F dawn,F breeze){
    F rain=weather==1?.64f:weather==2?1.f:0.f;
    F snow=weather==3?1.f:0.f;
    F gust=.61f+.24f*cs(t*.57f)+.15f*sn(t*1.97f+.8f*sn(t*.29f));
    F speed=(.41f+rain*.6f+snow*.39f+(weather==2?.91f:0.f))*(.67f+.61f*gust)*breeze;
    F elapsed=max(0,t-since);
    F wet=wet0+(sat(rain*1.28f+snow*.22f)-wet0)*smooth(elapsed/(rain?9.f:25.f));
    F dust=snow0+(snow-snow0)*smooth(elapsed/(snow?16.f:23.f));
    F c=frac((elapsed+10.2f)/12.7f)*12.7f;
    F flash=weather==2?(max(0,1.f-c*6)+.68f*max(0,1.f-absf(c-.238f)*15.f)+.2f*max(0,1.f-absf(c-.41f)*6.f)):0.f;
    F heat=0, ash=0;
    for(int j=0;j<10;j++){
        F fuel=logFuel(j,t);
        heat+=fuel*(.09f+.01f*sn(8.1f*t+j));
        ash+=sq(1.f-fuel)*.1f;
    }
    now={speed*cs(.42f*sn(t*.22f)),speed*sn(.42f*sn(t*.22f)),wet,dust,
         rain,snow,flash,dawn,.72f+.47f*heat-.13f*rain,heat,ash,gust};
    return &now;
}
}
