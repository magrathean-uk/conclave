#pragma once
#include "mesh.hpp"

namespace air {
// Supply one wind field and one thermal cycle to the forest, hearth and particles.
// Weather transitions use the scene clock so a paused scene never dries out.
struct Conditions {
    F x,z,wet,snow, rain,flake,flash,dawn, burn,heat,ash,gust;
} now;
// Wind before gusts and the visitor's setting. The visitor changes the weather
// from snow, so other parts measure the wind against that value.
constexpr F calm=.41f,flurry=.39f,snowDrive=calm+flurry;
F drive=snowDrive;
F bearing(double t){return .42f*sn(angleAt(t,.22f));}
F logFuel(int j,double t){
    // Each log smoulders and falls into the bed before the next one catches.
    F age=looped(t/(115+6*(j%4))+.041f*j,1);
    return 1.f-smooth(age*.986f)+smooth((age-.948f)*19.24f);
}
Conditions* evaluate(double t,int weather,double since,F wet0,F snow0,F dawn,F breeze,F rain0,F flake0,F drive0){
    F rain=weather==1?.64f:weather==2?1.f:0.f;
    F snow=weather==3?1.f:0.f;
    F gust=.61f+.24f*cs(angleAt(t,.57f))+.15f*sn(angleAt(t,1.97f)+.8f*sn(angleAt(t,.29f)));
    F elapsed=max(0,F(t-since));
    F wet=wet0+(sat(rain*1.28f+snow*.22f)-wet0)*smooth(elapsed/(rain?9.f:25.f));
    F dust=snow0+(snow-snow0)*smooth(elapsed/(snow?16.f:23.f));
    drive=calm+rain*.6f+snow*flurry+(weather==2?.91f:0.f);
    // Plants and embers take their place from the wind, so a sudden change
    // would move them all at once. A negative or missing drive has no past.
    if(drive0>=0){
        const F k=smooth(elapsed/1.6f);
        rain=mix(rain0,rain,k);snow=mix(flake0,snow,k);drive=mix(drive0,drive,k);
    }
    const F speed=drive*(.67f+.61f*gust)*breeze,way=bearing(t);
    F c=frac((elapsed+10.2f)/12.7f)*12.7f;
    F flash=weather==2?(max(0,1.f-c*6)+.68f*max(0,1.f-absf(c-.238f)*15.f)+.2f*max(0,1.f-absf(c-.41f)*6.f)):0.f;
    F heat=0, ash=0;
    for(int j=0;j<10;j++){
        F fuel=logFuel(j,t);
        heat+=fuel*(.09f+.01f*sn(angleAt(t,8.1f)+j));
        ash+=sq(1.f-fuel)*.1f;
    }
    now={speed*cs(way),speed*sn(way),wet,dust,
         rain,snow,flash,dawn,.72f+.47f*heat-.13f*rain,heat,ash,gust};
    return &now;
}
}
