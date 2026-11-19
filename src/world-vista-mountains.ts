import type { VistaRockMaps } from './world-vista-materials';
import { ROCK_VERTEX, ROCK_FRAGMENT } from './world-vista-mountain-shader';
import { createWorldNoiseVolume, disposeWorldNoiseVolume } from './world-vista-noise';
import { valleyBaseHeight, valleyReliefMask } from './world-valley-terrain';
import { bindUnifiedMountainMaterial } from './world-valley-mountain-material';
// @ts-expect-error Runtime Three module has no local declarations.
import { BufferGeometry, Float32BufferAttribute, Group, Mesh, ShaderMaterial, Texture } from 'three';

const TAU=Math.PI*2;
const clamp=(v:number)=>Math.max(0,Math.min(1,v));
const smooth=(a:number,b:number,v:number)=>{const t=clamp((v-a)/(b-a));return t*t*(3-2*t);};
const fract=(v:number)=>v-Math.floor(v);
const hash=(x:number,z:number)=>fract(Math.sin(x*127.1+z*311.7)*43758.5453);
function noise(x:number,z:number):number {const ix=Math.floor(x),iz=Math.floor(z),fx=smooth(0,1,x-ix),fz=smooth(0,1,z-iz);return (hash(ix,iz)*(1-fx)+hash(ix+1,iz)*fx)*(1-fz)+(hash(ix,iz+1)*(1-fx)+hash(ix+1,iz+1)*fx)*fz;}
type Peak={angle:number;radius:number;height:number;width:number;reach:number};
const ranges=[[22.5,39.5],[33,54.1],[46.5,65.3]];
function peaksForLayer(layer:number):Peak[] {
  const peaks:Peak[]=[],count=[16,19,21][layer];
  for(let i=0;i<count;i++){
    const angle=(i+.21*layer)*TAU/count+.095*Math.sin(i*7.1+layer),north=Math.max(0,-Math.sin(angle));
    // The north is individually composed below. Regular seeds must not leak
    // into that aperture as a row of equal triangular cones.
    if(layer>0&&angle>4.28&&angle<5.16)continue;
    const span=ranges[layer][1]-ranges[layer][0],radius=ranges[layer][0]+span*(.42+.21*Math.sin(i*3.17+layer));
    const height=[1.55,3.9,5.3][layer]*(.64+.36*north)*(.34+.66*(.5+.5*Math.sin(i*5.11+layer)));
    peaks.push({angle,radius,height,width:[.20,.17,.15][layer]*(.58+.92*(.5+.5*Math.sin(i*2.39))),reach:span*(.34+.28*(.5+.5*Math.sin(i*5.3)))});
  }
  if(layer===2){
    // One dominant compound massif, an offset western shoulder and a narrow
    // attached eastern arete. Far lower flanks sit at unequal depths/widths.
    for(const [angle,radius,height,width,reach] of [[4.45,60.1,4.15,.112,8.3],[4.585,58.9,3.15,.121,8.1],[4.655,57.7,4.90,.066,7.5],[4.713,56.9,6.05,.074,8.4],[4.743,57.6,5.48,.028,6.2],[4.757,58.4,4.45,.046,6.6],[4.825,61.3,3.25,.081,8.5],[4.963,56.1,3.95,.154,9.1]])peaks.push({angle,radius,height,width,reach});
  }else if(layer===1){
    for(const [angle,radius,height,width,reach] of [[4.42,45.2,2.8,.15,8.0],[4.64,44.7,1.65,.24,10.1],[4.83,42.7,2.50,.18,8.7],[5.06,47.1,3.00,.13,8.9]])peaks.push({angle,radius,height,width,reach});
  }
  return peaks;
}
function reliefAt(radius:number,angle:number,peaks:Peak[],layer:number):number {
  let height=0,winning:Peak|undefined,winningDistance=1;
  for(const p of peaks){let da=angle-p.angle;da=Math.atan2(Math.sin(da),Math.cos(da));const dx=da/p.width,dy=(radius-p.radius)/p.reach;
    // Unequal face slopes and a slanted summit ridge make genuine alpine
    // pyramids/aretes. Maximum envelopes join peaks along sharp saddles.
    // Wind-eroded faces lean in different directions. Asymmetric radial
    // spurs break the perfect straight triangle without rounding the summit.
    const skew=dy*.12+Math.sin(dy*5.4+p.angle*3.7)*.035;
    const ridgeAcross=dx+skew;
    const distance=Math.hypot(ridgeAcross*(ridgeAcross<0?.73:1.28),dy*(dy<0?1.16:.69));
    const candidate=p.height*Math.max(0,1-distance)**.83;
    if(candidate>height){height=candidate;winning=p;winningDistance=distance;}
  }
  const t=(radius-ranges[layer][0])/(ranges[layer][1]-ranges[layer][0]);
  const foothold=Math.max(0,Math.sin(Math.PI*t))*[.18,.34,.65][layer];
  const northMass=layer===2?.62*Math.exp(-(((angle-4.713)/.23)**2))*Math.max(0,Math.sin(Math.PI*t)):0;
  const connectedBase=foothold+northMass;
  if(!winning||height<.001)return connectedBase;
  const x=Math.cos(angle)*radius,z=Math.sin(angle)*radius;
  const flank=smooth(.015,.36,winningDistance),support=smooth(.05,.9,height);
  // Branching glacial gullies cut down from the summit. Erosion follows a
  // peak's radial spine, with small world-space fractures layered underneath.
  const da=Math.atan2(Math.sin(angle-winning.angle),Math.cos(angle-winning.angle));
  const across=da*radius,down=radius-winning.radius;
  // Drainage widens downslope and tributaries merge into the main cuts.
  // Unequal phase/spacing per peak avoids a regular comb of parallel grooves.
  const drainage=across/(.67+Math.abs(down)*.085);
  const phase=drainage*(2.15+.36*Math.sin(winning.angle*17.1))+
    Math.sin(down*.62+winning.angle*9.4)*.42+(noise(x*.34,z*.39)-.5)*1.15;
  const channel=Math.abs(Math.sin(phase));
  const tributary=Math.abs(Math.sin(phase*1.73+down*.39+noise(x*.73,z*.67)*1.4));
  const cut=(1-smooth(.025,.18,channel))+(1-smooth(.015,.11,tributary))*.34*smooth(.15,.8,winningDistance);
  const crevice=cut*height*.17*flank;
  const erosion=(noise(x*.86,z*.86)-.5)*[.08,.23,.45][layer]+(noise(x*2.3+7.1,z*2.3)-.5)*[.025,.085,.18][layer]+(noise(x*5.7,z*5.7+11)-.5)*[.009,.022,.045][layer];
  return Math.max(0,height-crevice+erosion*support*flank)+connectedBase;
}


// Unequal high points connected by saddles and long, broken shoulders.
// Stations describe a single eroded crest, not a collection of peak cones.
const northCrest:Array<[number,number,number]>=[
  [4.30,60.7,1.15],[4.38,60.2,2.05],[4.405,60.0,2.72],
  [4.425,59.8,2.94],[4.44,59.6,3.36],[4.46,59.3,3.56],
  [4.49,58.9,4.27],[4.505,58.7,4.36],[4.53,58.3,5.08],
  [4.545,58.0,5.19],[4.565,57.7,5.84],[4.59,57.4,6.18],
  [4.61,57.2,5.96],[4.635,57.1,5.43],[4.65,57.1,5.54],
  [4.67,57.3,5.86],[4.685,57.5,5.50],[4.715,57.9,4.62],
  [4.74,58.1,4.88],[4.77,58.5,5.35],[4.795,58.9,5.52],
  [4.82,59.3,5.16],[4.85,59.6,4.45],[4.87,59.7,4.18],
  [4.90,59.8,3.55],[4.925,59.7,3.48],[4.95,59.4,3.05],
  [5.02,59.0,2.30],[5.12,59.1,1.00],
];
// Shape-preserving Hermite interpolation rounds summits and saddles without
// introducing overshoot or a straight-sided tooth at each height station.
function crestValue(station:number,t:number,component:1|2):number {
  const a=northCrest[station],b=northCrest[station+1],span=b[0]-a[0];
  const tangent=(index:number):number=>{
    if(index===0||index===northCrest.length-1)return 0;
    const p=northCrest[index-1],c=northCrest[index],n=northCrest[index+1];
    const left=(c[component]-p[component])/(c[0]-p[0]);
    const right=(n[component]-c[component])/(n[0]-c[0]);
    if(left*right<=0)return 0;
    return Math.sign(left)*Math.min(Math.abs((left+right)*.5),3*Math.abs(left),3*Math.abs(right));
  };
  const t2=t*t,t3=t2*t;
  return (2*t3-3*t2+1)*a[component]+(t3-2*t2+t)*span*tangent(station)+(-2*t3+3*t2)*b[component]+(t3-t2)*span*tangent(station+1);
}
function cameraMountainWeight(angle:number,baselineY:number,layer:number):number {
  if(layer!==2)return 0;
  // The camera also sees a narrow lower rock band below the reshaped crest.
  // Blend its material into the same massif without moving its geometry.
  const elevation=smooth(-8.8,-7.4,baselineY);
  return smooth(4.10,4.30,angle)*(1-smooth(5.12,5.35,angle))*elevation;
}
function exposedNorthRelief(radius:number,angle:number,baseline:number,layer:number):number {
  if(layer!==2||angle<=4.30||angle>=5.12)return baseline;
  // Blend at the sides only. Gating on the old cone height makes those old
  // cones reappear through the new ridge, especially between the summits.
  const weight=smooth(4.30,4.41,angle)*(1-smooth(5.01,5.12,angle));
  let station=0;while(station<northCrest.length-2&&angle>northCrest[station+1][0])station++;
  const a=northCrest[station],b=northCrest[station+1],t=clamp((angle-a[0])/(b[0]-a[0]));
  const crestRadius=crestValue(station,t,1),crestHeight=crestValue(station,t,2);
  const down=radius-crestRadius,front=Math.max(0,-down),back=Math.max(0,down);
  // Large, unequal planes: the main west wall is broader than the broken
  // east wall. A downslope knee produces a real attached foreground buttress.
  const wallSlope=.58+.18*smooth(4.55,4.78,angle)+.11*Math.sin(angle*21.0);
  const knee=Math.max(0,front-2.15)*.23;
  let massif=crestHeight-front*wallSlope-knee-back*.49;
  // Unequal drainage ribs descend from this one crest. Paths merge and
  // widen down the wall; secondary shoulders are attached geological spurs.
  const across=(angle-4.695)*58.0;
  const gullies:Array<[number,number,number,number]>=[[-6.5,.10,1.25,.38],[-2.8,-.08,1.45,.55],[2.25,.18,1.30,.47],[6.6,-.10,1.10,.30]];
  const descent=smooth(.10,.72,front)*(1-smooth(6.8,9.4,front));
  for(const [origin,lean,width,depth] of gullies){
    const path=origin+lean*front+.034*front*front*Math.sign(origin);
    const opening=width+front*.09;
    const vee=Math.max(0,1-Math.abs(across-path)/opening);
    massif-=vee**.72*depth*descent;
  }
  const spurA=Math.exp(-(((across+1.9-front*.24)/.73)**2))*.38;
  const spurB=Math.exp(-(((across-4.05+front*.17)/.64)**2))*.24;
  massif+=(spurA+spurB)*smooth(.45,1.3,front)*(1-smooth(5.8,8.0,front));
  // Tilted bedding steps cut real benches into the front face. Broad
  // fractures follow these beds; they are not a blanket fractal displacement.
  const bedFront=front+across*.14;
  massif-=.16*smooth(1.10,1.65,bedFront)+.20*smooth(2.72,3.30,bedFront)+.15*smooth(4.30,4.90,bedFront);
  const x=Math.cos(angle)*radius,z=Math.sin(angle)*radius;
  const weathering=(noise(x*.73,z*.57)-.5)*.38+(noise(x*1.8+3.1,z*1.6)-.5)*.11;
  const crestChips=(noise(x*.66+9.1,z*.59)-.5)*.16;
  massif+=(weathering*smooth(.40,1.25,front)+crestChips*(1-smooth(.15,1.4,front)))*(1-smooth(7.0,9.0,front));
  const foothold=Math.max(0,Math.sin(Math.PI*(radius-46.5)/(65.3-46.5)))*.48;
  const target=Math.max(0,massif)+foothold;
  return baseline+(target-baseline)*weight;
}

const mountainPeaks=[peaksForLayer(0),peaksForLayer(1),peaksForLayer(2)];
/** One upper envelope, shared by floor, bank, trees, rocks and chapel support. */
export function worldMountainRelief(x:number,z:number):number {
  const radius=Math.hypot(x,z);if(radius<=22.5||radius>=65.3)return 0;
  const angle=(Math.atan2(z,x)+TAU)%TAU;
  let relief=0;
  for(let layer=0;layer<3;layer++){
    const [inner,outer]=ranges[layer];if(radius<inner||radius>outer)continue;
    const raw=reliefAt(radius,angle,mountainPeaks[layer],layer);
    const shape=exposedNorthRelief(radius,angle,raw,layer);
    // Fade only sheet limits; preserve the authored far summit/front wall.
    const weight=smooth(inner,inner+1.5,radius)*(1-smooth(outer-1.6,outer,radius));
    relief=Math.max(relief,shape*weight);
  }
  return relief*valleyReliefMask(x,z);
}

/** Contiguous exact edge stations, retained 165888-triangle/three-draw budget.
 * During coordinator integration bindContinuousTerrain hides these fallback
 * meshes and adds rock coverage to the single shared soil mesh instead. */
export function createAlpineMountains(root:Group,map:Texture,scannedRock?:Texture,rockMaps?:VistaRockMaps):{triangles:number;draws:number;maxRadius:number;disposeTextures:()=>void;bindContinuousTerrain:(geometry:BufferGeometry,material:ShaderMaterial)=>void;state:()=>{draws:number;triangles:number;continuousTerrainBound:boolean}} {
  let triangles=0,maxRadius=0,continuousTerrainBound=false;
  const noiseVolume=createWorldNoiseVolume(),meshes:Mesh[]=[];
  const joinedRanges=[[22.5,33],[33,46.5],[46.5,65.3]];
  for(let layer=0;layer<3;layer++){
    const limits=joinedRanges[layer],radial=layer===0?12:48,segments=768;
    const positions:number[]=[],reliefs:number[]=[],cameraWeights:number[]=[],indices:number[]=[];
    for(let ring=0;ring<=radial;ring++)for(let segment=0;segment<=segments;segment++){
      const angle=segment/segments*TAU,radius=limits[0]+(limits[1]-limits[0])*ring/radial,x=Math.cos(angle)*radius,z=Math.sin(angle)*radius;
      const relief=worldMountainRelief(x,z),base=valleyBaseHeight(x,z),y=base+relief;
      positions.push(x,y,z);reliefs.push(relief);cameraWeights.push(cameraMountainWeight(angle,base+relief,2)*smooth(45,48,radius));maxRadius=Math.max(maxRadius,Math.hypot(x,y,z));
    }
    for(let ring=0;ring<radial;ring++)for(let s=0;s<segments;s++){const a=ring*(segments+1)+s,b=a+segments+1;indices.push(a,a+1,b,a+1,b+1,b);}
    const geometry=new BufferGeometry();geometry.setAttribute('position',new Float32BufferAttribute(positions,3));geometry.setAttribute('ridgeRelief',new Float32BufferAttribute(reliefs,1));geometry.setAttribute('cameraMountainWeight',new Float32BufferAttribute(cameraWeights,1));geometry.setIndex(indices);geometry.computeVertexNormals();geometry.computeBoundingSphere();
    const material=new ShaderMaterial({uniforms:{uStoneAlbedo:{value:rockMaps?.albedo??scannedRock??map},uStoneNormal:{value:rockMaps?.normal??map},uStoneRoughness:{value:rockMaps?.roughness??map},uStonePbr:{value:rockMaps?1:0},uStoneGenerated:{value:rockMaps?.generated?1:0},uGroundAlbedo:{value:map},uLayer:{value:layer},uNoiseVolume:{value:noiseVolume}},vertexShader:ROCK_VERTEX,fragmentShader:ROCK_FRAGMENT,fog:false});
    const mesh=new Mesh(geometry,material);mesh.name=['Near connected valley shoulders','Middle continuous alpine ridges','Distant asymmetric weathered massif'][layer];root.add(mesh);meshes.push(mesh);triangles+=indices.length/3;
  }
  return {triangles,draws:3,maxRadius,disposeTextures:()=>disposeWorldNoiseVolume(noiseVolume),state:()=>({draws:continuousTerrainBound?0:3,triangles:continuousTerrainBound?0:triangles,continuousTerrainBound}),bindContinuousTerrain:(geometry,material)=>{
    bindUnifiedMountainMaterial(geometry,material,map,scannedRock,rockMaps,noiseVolume,worldMountainRelief);
    meshes.forEach(mesh=>{mesh.visible=false;root.remove(mesh);mesh.geometry.dispose();mesh.material.dispose();});meshes.length=0;continuousTerrainBound=true;
  }};
}
