import { groundHeight } from './ground-height';

const smooth=(a:number,b:number,x:number)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
export const VALLEY_LAKE_LEVEL=-4.0;
export const VISTA_CLEARING_RADIUS=6.4;
// Retained clearing rock/log supports from world.ts. Their source placement
// stays untouched while the north outlet descends between these footprints.
const retainedSupports:Array<[number,number,number]>=[[-4.5,-5.5,2.15],[4.7,-6.2,2.05]];
for(let i=0;i<28;i++){
  const a=i*2.399963,r=3.6+(i%7)*.46,x=Math.cos(a)*r;let z=Math.sin(a)*r*.68-1.7;
  if(Math.abs(x)<3&&z>-.8)z=-3.8-(i%6)*.45;
  retainedSupports.push([x,z,(.15+(i%6)*.12)*.5+.13]);
}
function northOutletSupport(x:number,z:number):number {
  if(z>=-6.1||Math.hypot(x,z)>=11)return 1;
  let kept=0;for(const [cx,cz,r] of retainedSupports)kept=Math.max(kept,1-smooth(r,r+.35,Math.hypot(x-cx,z-cz)));
  return 1-kept;
}
/** Same lateral contour for the bank height and the water vertices. */
export function valleyLakeSection(v:number):{z:number;centre:number;halfWidth:number} {
  const t=Math.max(0,Math.min(1,v));
  // A western inlet broadens the visible side of the lake without moving
  // the chapel-facing eastern bank. It breaks the symmetric hill-like outline.
  const inlet=.66*smooth(.25,.43,t)*(1-smooth(.76,.94,t));
  return {z:-19.5-v*16.5,centre:-4.8+.83*Math.sin(t*4.1)-inlet,halfWidth:.12+(2.03+1.12*Math.sin(t*Math.PI)+.16*Math.sin(t*13+.6))*Math.max(0,Math.sin(t*Math.PI))**.58+inlet};
}
export function valleyLakeInfluence(x:number,z:number):number {
  const v=(-19.5-z)/16.5,section=valleyLakeSection(v);
  const across=Math.abs(x-section.centre)/section.halfWidth;
  const outside=Math.max(0,-v,v-1)*16.5;
  return (1-smooth(1.02,1.92,across))*(1-smooth(0,1.1,outside));
}
function fittedLakeBasin(x:number,z:number,base:number):number {
  const v=(-19.5-z)/16.5;if(v<-.08||v>1.08)return base;
  const t=Math.max(0,Math.min(1,v)),section=valleyLakeSection(t),across=Math.abs(x-section.centre)/section.halfWidth;
  const outside=Math.max(0,-v,v-1)*16.5;
  const end=1-smooth(0,.055,Math.min(t,1-t));
  const bed=VALLEY_LAKE_LEVEL-.42-.26*Math.sin(t*Math.PI);
  const rough=.5+.5*Math.sin(x*.73+Math.sin(z*.57)*1.7)*Math.cos(z*.81-x*.22);
  const bank=VALLEY_LAKE_LEVEL+.065+.045*rough;
  const target=bed+(bank-bed)*Math.max(smooth(.55,1,across),end);
  const fit=(1-smooth(1.05,1.94,across))*(1-smooth(0,1.1,outside));
  return base+(target-base)*fit;
}
/** Base soil surface. The mountain module adds its shared continuous relief. */
export function valleyBaseHeight(x:number,z:number):number {
  const radius=Math.hypot(x,z);
  const basin=-9.0*smooth(26,48,radius);
  const valley=-5.4*smooth(8,22,-z)*(1-smooth(9,21,Math.abs(x)))*(1-smooth(30,48,radius));
  const chapelHeadland=.82*Math.exp(-(((x-3.4)/6.5)**2)-((z+26.5)/6.0)**2)*smooth(9,17,-z);
  // Eroded outlet through the obstructing crest. Zero throughout the camera
  // clearing (r<=6.4 and z>=-6.1), with rounded entrance and recovery.
  // The camera envelope stays clear: only the north ground beyond the cast/
  // retained prop anchors descends; camera and canopy limits remain unchanged.
  const outlet=northOutletSupport(x,z)*1.75*smooth(VISTA_CLEARING_RADIUS,8.5,radius)*smooth(6.1,7.4,-z)*(1-smooth(12,19,-z))*(1-smooth(7.0,11.5,Math.abs(x+.45)));
  const woodland=smooth(9,15,radius)*(1-smooth(20,26,radius));
  const corridor=1-smooth(7,11,Math.abs(x))*(1-smooth(7,17,-z));
  const pockets=(.11*Math.sin(x*.49+z*.19)+.075*Math.cos(z*.58-x*.24))*woodland*(1-corridor);
  const raw=groundHeight(x,z)+basin+valley+chapelHeadland-outlet+pockets;
  // Plateau follows the actual chapel transform and the lowered entrance stair,
  // with a broad eroded headland transition instead of a floating stone card.
  const dx=x-3.4,dz=z+26.5,c=Math.cos(-.82),s=Math.sin(-.82);
  const localX=(c*dx-s*dz)/.38,localZ=(s*dx+c*dz)/.38;
  const terrace=(1-smooth(3.9,5.5,Math.abs(localX)))*(1-smooth(5.1,6.7,Math.abs(localZ)));
  const centreRadius=Math.hypot(3.4,-26.5);
  const chapelBase=groundHeight(3.4,-26.5)-9*smooth(26,48,centreRadius)-5.4*(1-smooth(30,48,centreRadius))+.82+1.6;
  const footing=chapelBase-.115*smooth(3.66,4.90,localZ);
  return fittedLakeBasin(x,z,raw+(footing-raw)*terrace);
}
/** Mountain sheets must never cover the lake bed or chapel footing. */
export function valleyReliefMask(x:number,z:number):number {
  const dx=x-3.4,dz=z+26.5,c=Math.cos(-.82),s=Math.sin(-.82);
  const lx=(c*dx-s*dz)/.38,lz=(s*dx+c*dz)/.38;
  const chapel=(1-smooth(4.0,6.0,Math.abs(lx)))*(1-smooth(5.2,7.2,Math.abs(lz)));
  const bank=valleyLakeInfluence(x,z);
  return 1-Math.max(chapel,bank);
}
