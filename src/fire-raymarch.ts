// @ts-expect-error Runtime Three module has no local declarations.
import { AlwaysDepth, Box3, GLSL3, HalfFloatType, LinearFilter, Matrix4, NearestFilter, NoBlending, RawShaderMaterial, Vector2, Vector3, Vector4, WebGLRenderTarget } from 'three';
// @ts-expect-error Runtime addon has no local declarations.
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import type { HearthEffectsSample } from './deadline-effects';
import { createCombustionTexture } from './fire-turbulence';

const SOURCE_COUNT = 6;
export interface FuelSource { position: Vector3; radius: number; height: number; axis: Vector2; halfLength: number }

/** Six actual upper fuel surfaces, spread over the retained sixteen log meshes. */
export function deriveFuelSources(logBed: any, hearthRoot: any): FuelSource[] {
  hearthRoot.updateWorldMatrix(true, true);
  const inverse = new Matrix4().copy(hearthRoot.matrixWorld).invert();
  const transform = new Matrix4(), point = new Vector3(), box = new Box3();
  const candidates: FuelSource[] = [];
  logBed.traverse((mesh: any) => {
    if (!mesh.isMesh || !mesh.visible || !/Hearth[ _]Log/i.test(mesh.name)) return;
    transform.multiplyMatrices(inverse, mesh.matrixWorld);
    const positions = mesh.geometry.attributes.position;
    box.makeEmpty();
    for (let i = 0; i < positions.count; i++) box.expandByPoint(point.fromBufferAttribute(positions, i).applyMatrix4(transform));
    const center = box.getCenter(new Vector3()), size = box.getSize(new Vector3());
    const searchRadius = Math.max(.075, Math.max(size.x, size.z) * .28);
    const surface = new Vector3(center.x, -Infinity, center.z);
    let highest = new Vector3(center.x, box.min.y, center.z);
    let xx=0,xz=0,zz=0;
    for (let i = 0; i < positions.count; i++) {
      point.fromBufferAttribute(positions, i).applyMatrix4(transform);
      const dx=point.x-center.x,dz=point.z-center.z;xx+=dx*dx;xz+=dx*dz;zz+=dz*dz;
      if (point.y > highest.y) highest.copy(point);
      if (Math.hypot(point.x - center.x, point.z - center.z) < searchRadius && point.y > surface.y) surface.copy(point);
    }
    if (!Number.isFinite(surface.y)) surface.copy(highest);
    surface.y -= .018; // The luminous gas emerges from the bark; depth hides its embedded root.
    candidates.push({ position: surface, radius: Math.min(.27, Math.max(.17, .14 + Math.sqrt(size.x * size.z) * .22)), height: 1.12, axis: new Vector2(Math.cos(.5*Math.atan2(2*xz,xx-zz)),Math.sin(.5*Math.atan2(2*xz,xx-zz))), halfLength: Math.min(.34,Math.max(.20,Math.max(size.x,size.z)*.37)) });
  });
  if (candidates.length < SOURCE_COUNT) throw new Error(`Volumetric fire needs ${SOURCE_COUNT} fuel sources; found ${candidates.length} logs.`);
  candidates.sort((a, b) => b.position.y - a.position.y);
  const selected = [candidates.shift()!];
  while (selected.length < SOURCE_COUNT) {
    let best = 0, score = -Infinity;
    candidates.forEach((candidate, index) => {
      const distance = Math.min(...selected.map(source => Math.hypot(candidate.position.x - source.position.x, candidate.position.z - source.position.z)));
      const candidateScore = distance + candidate.position.y * .12;
      if (candidateScore > score) { score = candidateScore; best = index; }
    });
    selected.push(candidates.splice(best, 1)[0]);
  }
  const heights=[.76,.56,.68,.61,.83,.53];
  selected.forEach((source,index)=>{source.height=heights[index];});
  return selected;
}

const FRAGMENT = /* glsl */ `
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler3D;
uniform sampler2D tDiffuse;
uniform sampler2D tDepth;
uniform sampler3D uNoise;
uniform mat4 uInverseProjection;
uniform mat4 uCameraWorld;
uniform mat4 uWorldToHearth;
uniform vec3 uBoundsMin;
uniform vec3 uBoundsMax;
uniform vec4 uScreenBounds;
uniform vec4 uFuel[6];
uniform float uFuelHeight[6];
uniform vec3 uFuelAxis[6];
uniform vec2 uPlumeCentre;
uniform float uTime;
uniform float uMotion;
uniform float uCurlBound;
uniform float uIntensity;
uniform float uRise;
uniform vec2 uWind;
uniform int uSteps;
uniform float uProofFlameLook;
uniform float uProofSourceHeight[6];
uniform vec2 uProofWind;
#ifdef FIRE_FAST_MARCH
uniform vec3 uFuelSlabMin[18];
uniform vec3 uFuelSlabMax[18];
#endif
#ifdef FIRE_DEPTH_COMPOSITE
uniform sampler2D tVolume;
#endif
#ifdef FIRE_CACHED_FIELD
uniform sampler2D tFieldAtlas;
#endif
#if defined(FIRE_VOLUME_ONLY) || defined(FIRE_DEPTH_COMPOSITE)
uniform vec2 uVolumeSize;
#endif
in vec2 vUv;
out vec4 fragColour;

#if defined(FIRE_VOLUME_ONLY) || defined(FIRE_DEPTH_COMPOSITE)
// Select the same native depth texel for a reduced-resolution sample and
// its later reconstruction, including non-integer ratios such as 3/8.
ivec2 volumeDepthPixel(ivec2 volumePixel){
  ivec2 volumeSize=ivec2(uVolumeSize);
  volumePixel=clamp(volumePixel,ivec2(0),volumeSize-1);
  return ((volumePixel*2+ivec2(1))*textureSize(tDepth,0))/(volumeSize*2);
}
#endif

vec2 rayBox(vec3 origin,vec3 direction){
  vec3 directionSign=mix(vec3(-1.),vec3(1.),step(vec3(0.),direction));
  vec3 inverse=directionSign/max(abs(direction),vec3(0.0000001));
  vec3 a=(uBoundsMin-origin)*inverse,b=(uBoundsMax-origin)*inverse;
  vec3 nearPoint=min(a,b),farPoint=max(a,b);
  return vec2(max(max(nearPoint.x,nearPoint.y),nearPoint.z),min(min(farPoint.x,farPoint.y),farPoint.z));
}

// An emission palette following the red/orange/gold/ivory temperature gradient.
// Values are scene-linear HDR and are tone mapped once by the existing finish.
vec3 thermalEmission(float heat){
  // Wood flames have a small pale reaction front, not uniformly saturated
  // orange outlines around an opaque yellow tube. Keep the red fringe faint.
  vec3 colour=mix(vec3(.65,.024,.001),vec3(2.6,.38,.014),smoothstep(.08,.52,heat));
  colour=mix(colour,vec3(3.6,1.18,.10),smoothstep(.52,.83,heat));
  return mix(colour,vec3(4.1,2.05,.40),smoothstep(.90,.99,heat));
}

vec2 gas(vec3 point){
  // A cheap conservative sphere rejects empty samples before either fetch.
  bool possible=false;
  for(int i=0;i<6;i++){
    float h=point.y-uFuel[i].y;
    if(h<-.025||h>uFuelHeight[i]*1.16)continue;
    float across=uFuel[i].w*1.14*1.06;
    float along=max(uFuelAxis[i].z*1.10,across);
    float margin=uCurlBound*(.35+.65*clamp(h/(uFuelHeight[i]*.82),0.,1.));
    float convergence=(uProofFlameLook>.5?0.:.58)*smoothstep(.04,.44,h);
    vec2 centre=mix(uFuel[i].xz,uPlumeCentre,convergence);
    vec2 displacement=point.xz-centre-uWind*h*.30;
    if(length(displacement)<=max(across,along)*1.12+margin+.002){possible=true;break;}
  }
  if(!possible)return vec2(0.);
  float loopPhase=uTime*6.28318530718/120.;
  // Resolvable elongated curls, advected at flame rather than smoke rise speed.
  // Integer texture periods and harmonics close at 120 seconds.
  vec3 advection=vec3(-uWind.x*sin(loopPhase)*.12,-uTime*48./120.+(uRise-1.)*.2,-uWind.y*sin(loopPhase)*.12);
  vec4 field=texture(uNoise,point*vec3(.82,.48,.82)+advection);
  vec2 curl=(field.gb-.5)*.52;
  vec4 detail=texture(uNoise,point*vec3(.92,.60,.92)+vec3(advection.x,-uTime*72./120.,advection.z)+vec3(curl.x,0.,curl.y)*.18+vec3(.173,.291,.417));
  float billow=(field.r*.68+detail.a*.32-.49)*3.2;
  float density=0.,heat=0.;
  for(int source=0;source<6;source++){
    vec4 fuel=uFuel[source];
    float h=point.y-fuel.y;
    float heightScale=uProofFlameLook>.5?uProofSourceHeight[source]:1.;
    float age=h/(uFuelHeight[source]*(.82+.34*field.r)*heightScale);
    if(age<-.04||age>1.)continue;
    float heightWeight=clamp(age,0.,1.);
    // Broad fuel contact gives way early to slender curling reaction sheets.
    // A single shared curl bends neighboring sources together.
    vec2 bend=uWind*h*.30+curl*(.35+heightWeight*.65);
    if(uProofFlameLook>.5){
      // Convex mixing stays within the existing curl envelope while leaning
      // upper tips with the shared wind instead of spreading them as a plume.
      vec2 lean=uProofWind*uCurlBound*.82;
      bend=uWind*h*.30+mix(curl,lean,heightWeight*.62)*(.35+heightWeight*.65);
    }
    float neck=.88+.18*detail.g;
    float taper=smoothstep(.035,.90,heightWeight);
    float radius=fuel.w*mix(1.14,.08,taper)*neck;
    if(uProofFlameLook>.5)radius=fuel.w*mix(.72,.045,smoothstep(.015,.72,heightWeight))*neck;
    float convergence=(uProofFlameLook>.5?0.:.58)*smoothstep(.04,.44,h);
    vec2 centre=mix(fuel.xz,uPlumeCentre,convergence);
    vec2 offset=point.xz-centre-bend;
    vec2 axis=uFuelAxis[source].xy;
    float along=dot(offset,axis),across=dot(offset,vec2(-axis.y,axis.x));
    float rootLength=mix(uFuelAxis[source].z*(uProofFlameLook>.5?.86:1.10),radius,heightWeight);
    float crossSection=length(vec2(along/max(rootLength,.012),across/max(radius,.012)));
    float radial=1.-smoothstep(.18,1.12,crossSection);
    float vertical=smoothstep(-.018,.035,h)*(1.-smoothstep(.80,1.,heightWeight));
    // Reaction is concentrated near a warped diffusion front, not throughout
    // a filled ellipsoid. A smooth .045 m minimum half-support remains visible
    // to bounded quadrature; no hard/ultrafine isosurface or pixel noise.
    float sheetCentre=.58+(detail.b-.5)*.34+billow*.10;
    float sheetDistance=abs(crossSection-sheetCentre)*min(rootLength,radius);
    float sheetWidth=uProofFlameLook>.5?max(.032,radius*.18):max(.045,radius*.22);
    float sheet=1.-smoothstep(sheetWidth*.55,sheetWidth,sheetDistance);
    // The same advected 3D field tears angular continuity into folded arcs.
    // Height-dependent ignition removes pockets and splits thin upper tips.
    float ignition=uProofFlameLook>.5?-.16+heightWeight*.22:-.12+heightWeight*.27;
    float tear=smoothstep(ignition-.17,ignition+.18,billow);
    float brokenArc=uProofFlameLook>.5?.06+.94*smoothstep(.38,.60,detail.r):.08+.92*smoothstep(.30,.62,detail.r);
    float reaction=sheet*tear*brokenArc;
    reaction*=reaction; // suppress weak translucent skirts without thinning support
    // A connected hot root is shallow and restrained, preserving the fuel gaps.
    float rootWindow=1.-smoothstep(.025,.11,h);
    float rootContact=rootWindow*.17;
    float burning=radial*vertical*(reaction*.82+rootContact);
    density+=burning*(uProofFlameLook>.5?1.:.68);
    // Keep pale cores scarce: temperature follows the reaction sheet, while
    // accumulated overlap cannot turn the whole envelope into white bloom.
    float sourceHeat=(.44+.39*reaction)*(1.-heightWeight*.22)
      + rootWindow*smoothstep(.35,.82,reaction)*.08;
    // Sparse hot fronts rise from the fuel without brightening empty gas.
    if(uProofFlameLook>.5)sourceHeat+=.16*smoothstep(.50,.90,reaction)*radial*vertical*(1.-heightWeight*.40);
    heat=max(heat,sourceHeat);
  }
  return vec2(min(density,1.08),clamp(heat+max(billow,0.)*.025,0.,uProofFlameLook>.5?.97:.88));
}

#ifdef FIRE_CACHED_FIELD
// 96 slices of a 96x96 field in a 12x8 atlas. A duplicated one-pixel
// gutter surrounds every slice, so linear XY filtering cannot cross tiles.
vec2 atlasUv(float slice,vec2 cell){
  float column=mod(slice,12.);
  float row=floor(slice/12.);
  return (vec2(column,row)*98.+vec2(1.)+cell+.5)/vec2(1176.,784.);
}
vec2 cachedGas(vec3 point){
  vec3 cell=clamp((point-uBoundsMin)/(uBoundsMax-uBoundsMin),vec3(0.),vec3(1.))*95.;
  float slice0=floor(cell.z),slice1=min(slice0+1.,95.);
  vec2 a=texture(tFieldAtlas,atlasUv(slice0,cell.xy)).rg;
  vec2 b=texture(tFieldAtlas,atlasUv(slice1,cell.xy)).rg;
  vec2 field=mix(a,b,fract(cell.z));
  // Heat is density-weighted during interpolation to avoid dark fringes.
  return vec2(field.x,field.x>0.000001?field.y/field.x:0.);
}
#endif

#ifdef FIRE_DEPTH_COMPOSITE
// Each half-resolution sample was clipped against its own opaque depth.
// Weight only neighbours whose underlying surface matches this full pixel.
float cameraDepth(float depth){
  float z=depth*2.-1.;
  return abs((uInverseProjection[2][2]*z+uInverseProjection[3][2])
    /(uInverseProjection[2][3]*z+uInverseProjection[3][3]));
}
void accumulateVolume(ivec2 p,float spatialWeight,float surfaceDepth,float tolerance,inout vec4 sum,inout float total){
  ivec2 limit=ivec2(uVolumeSize)-1;
  p=clamp(p,ivec2(0),limit);
  float neighbourDepth=cameraDepth(texelFetch(tDepth,volumeDepthPixel(p),0).r);
  float matchWeight=1.-smoothstep(tolerance*.5,tolerance*1.5,abs(neighbourDepth-surfaceDepth));
  float weight=spatialWeight*matchWeight;
  sum+=texelFetch(tVolume,p,0)*weight;
  total+=weight;
}
bool reconstructVolume(float depth,out vec4 volume){
  vec2 position=vUv*uVolumeSize-.5;
  ivec2 base=ivec2(floor(position));
  vec2 fraction=fract(position);
  float surfaceDepth=cameraDepth(depth);
  float tolerance=max(.015,surfaceDepth*.003);
  vec4 sum=vec4(0.);float total=0.;
  accumulateVolume(base,(1.-fraction.x)*(1.-fraction.y),surfaceDepth,tolerance,sum,total);
  accumulateVolume(base+ivec2(1,0),fraction.x*(1.-fraction.y),surfaceDepth,tolerance,sum,total);
  accumulateVolume(base+ivec2(0,1),(1.-fraction.x)*fraction.y,surfaceDepth,tolerance,sum,total);
  accumulateVolume(base+ivec2(1,1),fraction.x*fraction.y,surfaceDepth,tolerance,sum,total);
  // Thin foreground edges may have no representative half-resolution sample.
  // Re-march them at the actual opaque depth instead of leaking fire over them.
  if(total<.25)return false;
  volume=sum/total;
  return true;
}
#endif

void main(){
#ifdef FIRE_FIELD_BUILD
  // Rasterise all 96 cubed samples in hearth space. Border pixels duplicate
  // the nearest voxel and isolate bilinear filtering between atlas tiles.
  ivec2 atlasPixel=ivec2(gl_FragCoord.xy);
  ivec2 tile=atlasPixel/98;
  ivec2 voxel=clamp(atlasPixel-tile*98-1,ivec2(0),ivec2(95));
  int slice=tile.y*12+tile.x;
  vec3 point=mix(uBoundsMin,uBoundsMax,vec3(vec2(voxel)/95.,float(slice)/95.));
  vec2 field=gas(point);
  fragColour=vec4(field.x,field.x*field.y,0.,1.);
#else
#ifdef FIRE_VOLUME_ONLY
  vec4 background=vec4(0.,0.,0.,1.);
  float depth=texelFetch(tDepth,volumeDepthPixel(ivec2(gl_FragCoord.xy)),0).r;
#else
  vec4 background=texture(tDiffuse,vUv);
  // Copy scene depth on every path for foreground smoke and sparks.
  float depth=texture(tDepth,vUv).r;
  gl_FragDepth=depth;
#endif
  if(vUv.x<uScreenBounds.x||vUv.y<uScreenBounds.y||vUv.x>uScreenBounds.z||vUv.y>uScreenBounds.w){fragColour=background;return;}
#ifdef FIRE_DEPTH_COMPOSITE
  vec4 volume;
  if(reconstructVolume(depth,volume)){
    fragColour=vec4(background.rgb*volume.a+volume.rgb,background.a);
    return;
  }
#endif
  vec2 ndc=vUv*2.-1.;
  vec4 farView=uInverseProjection*vec4(ndc,1.,1.);
  vec3 worldOrigin=uCameraWorld[3].xyz;
  vec3 worldDirection=normalize((uCameraWorld*vec4(farView.xyz/farView.w,0.)).xyz);
  vec3 localOrigin=(uWorldToHearth*vec4(worldOrigin,1.)).xyz;
  // Keep this direction unnormalized: ray distance remains in world metres.
  vec3 localDirection=(uWorldToHearth*vec4(worldDirection,0.)).xyz;
  vec2 interval=rayBox(localOrigin,localDirection);
  float start=max(interval.x,0.),end=interval.y;
  if(end<=start){fragColour=background;return;}
  vec4 surfaceView=uInverseProjection*vec4(ndc,depth*2.-1.,1.);
  vec3 surfaceWorld=(uCameraWorld*vec4(surfaceView.xyz/surfaceView.w,1.)).xyz;
  float surfaceDistance=dot(surfaceWorld-worldOrigin,worldDirection);
  end=min(end,surfaceDistance-.002);
  if(end<=start){fragColour=background;return;}
  // Opaque depth clips integration, not its lattice. Using the clipped
  // length here rephased every sample at each log edge and drew contours.
  float stepLength=(interval.y-start)/float(uSteps);
#ifdef FIRE_FAST_MARCH
  // Intersect conservative source/height slabs once per ray. The bounds include
  // both flame looks, maximum wind and the measured curl bound. Keep the
  // original full-box lattice and only omit samples outside their union.
  vec3 directionSign=mix(vec3(-1.),vec3(1.),step(vec3(0.),localDirection));
  vec3 inverse=directionSign/max(abs(localDirection),vec3(0.0000001));
  float supportNear=end,supportFar=start;
  for(int slab=0;slab<18;slab++){
#ifdef FIRE_CACHED_FIELD
    // Trilinear interpolation can extend support by one voxel per axis.
    vec3 slabPadding=(uBoundsMax-uBoundsMin)/95.;
#else
    vec3 slabPadding=vec3(0.);
#endif
    vec3 a=(uFuelSlabMin[slab]-slabPadding-localOrigin)*inverse;
    vec3 b=(uFuelSlabMax[slab]+slabPadding-localOrigin)*inverse;
    vec3 nearPoint=min(a,b),farPoint=max(a,b);
    float nearDistance=max(start,max(max(nearPoint.x,nearPoint.y),nearPoint.z));
    float farDistance=min(end,min(min(farPoint.x,farPoint.y),farPoint.z));
    if(farDistance>nearDistance){supportNear=min(supportNear,nearDistance);supportFar=max(supportFar,farDistance);}
  }
  if(supportFar<=supportNear){fragColour=background;return;}
  // Include one preceding cell for conservative floating-point rounding.
  int firstSample=max(0,int(floor((supportNear-start)/stepLength))-1);
#endif
  // Smooth, band-limited fields permit stable midpoint integration without
  // the fixed screen-door jitter visible inside the previous bright gas.
  vec3 emission=vec3(0.);float transmittance=1.;
#if defined(FIRE_FAST_MARCH) && defined(FIRE_CACHED_FIELD)
  for(int sampleIndex=firstSample;sampleIndex<144;sampleIndex++){
#elif defined(FIRE_FAST_MARCH)
  for(int sampleIndex=firstSample;sampleIndex<128;sampleIndex++){
#elif defined(FIRE_CACHED_FIELD)
  for(int sampleIndex=0;sampleIndex<144;sampleIndex++){
#else
  for(int sampleIndex=0;sampleIndex<128;sampleIndex++){
#endif
    if(sampleIndex>=uSteps||transmittance<.025)break;
    float segmentStart=start+float(sampleIndex)*stepLength;
#ifdef FIRE_FAST_MARCH
    if(segmentStart>=supportFar)break;
#else
    if(segmentStart>=end)break;
#endif
    float segmentLength=min(stepLength,end-segmentStart);
    float distance=segmentStart+segmentLength*.5;
#ifdef FIRE_CACHED_FIELD
    vec2 sampleGas=cachedGas(localOrigin+localDirection*distance);
#else
    vec2 sampleGas=gas(localOrigin+localDirection*distance);
#endif
    // Flame gas emits much more light than it extinguishes. Reducing the
    // extinction restores visible wood/air through thin luminous sheets.
    float alpha=1.-exp(-sampleGas.x*segmentLength*2.1);
    emission+=transmittance*alpha*thermalEmission(sampleGas.y)*uIntensity*.94;
    transmittance*=1.-alpha;
  }
#ifdef FIRE_VOLUME_ONLY
  fragColour=vec4(emission,transmittance);
#else
  fragColour=vec4(background.rgb*transmittance+emission,background.a);
#endif
#endif
}
`;

/** HDR gas integration after RenderPass; color/depth reads never target writes. */
export class FireRaymarchPass extends Pass {
  needsSwap = true;
  renderToScreen = false;
  readonly material;
  readonly uniforms;
  readonly fuelSources: readonly FuelSource[];
  private readonly quad;
  private readonly noise;
  private readonly projected = new Vector3();
  private readonly boundsCorners: Vector3[];
  private disposed = false;
  private sampleBudget = 96;
  private volumeScale = 1;
  private renderWidth = 1;
  private renderHeight = 1;
  private volumeTarget: any = null;
  private volumeMaterial: any = null;
  private compositeMaterial: any = null;
  private fastVolumeMaterial: any = null;
  private fastCompositeMaterial: any = null;
  private fastVolumeRendering = false;
  private cachedFieldEnabled = false;
  private cachedFieldDirty = true;
  private cachedFieldSamples = 96;
  private cachedFieldUpdates = 0;
  private fieldTarget: any = null;
  private fieldBuildMaterial: any = null;
  private cachedVolumeMaterial: any = null;
  private cachedCompositeMaterial: any = null;
  private cachedFastVolumeMaterial: any = null;
  private cachedFastCompositeMaterial: any = null;
  private fieldRenderer: any = null;
  private readonly onFieldContextRestored=():void=>{this.cachedFieldDirty=true;};

  constructor(private readonly hearthRoot: any, private readonly camera: any, sources: FuelSource[]) {
    super();
    if(sources.length!==SOURCE_COUNT || sources.some(source=>
      ![source.position.x,source.position.y,source.position.z,source.axis.x,source.axis.y,source.radius,source.height,source.halfLength].every(Number.isFinite)
      || source.radius<=0 || source.height<=0 || source.halfLength<source.radius*.1 || Math.abs(source.axis.length()-1)>.0001)) {
      throw new Error('Volumetric fire requires six finite fuel surfaces with unit horizontal axes and conservative aspect ratios.');
    }
    this.fuelSources = sources;
    this.noise = createCombustionTexture();
    const field=this.noise.image.data as Uint8Array;
    let curlBound=0;
    for(let i=0;i<field.length;i+=4)curlBound=Math.max(curlBound,Math.hypot(field[i+1]/255-.5,field[i+2]/255-.5)*.52);
    // Linear interpolation is convex, so no texture sample can exceed this norm.
    curlBound+=.0001;
    const plumeCentre = sources.reduce((sum, source) => sum.add(new Vector2(source.position.x,source.position.z)),new Vector2()).multiplyScalar(1/SOURCE_COUNT);
    const bounds = new Box3();
    for (const source of sources) {
      const reach = Math.max(source.radius*1.14*1.06,source.halfLength*1.10)*1.12
        + curlBound + .65*source.height*1.16*.30 + .002;
      bounds.expandByPoint(source.position.clone().add(new Vector3(-reach,-.025,-reach)));
      bounds.expandByPoint(source.position.clone().add(new Vector3(reach,source.height*1.16+.002,reach)));
      // Convex centre convergence is included in both CPU and shader bounds.
      bounds.expandByPoint(new Vector3(plumeCentre.x-reach,source.position.y-.025,plumeCentre.y-reach));
      bounds.expandByPoint(new Vector3(plumeCentre.x+reach,source.position.y+source.height*1.16+.002,plumeCentre.y+reach));
    }
    this.boundsCorners=[];
    for(const x of [bounds.min.x,bounds.max.x])for(const y of [bounds.min.y,bounds.max.y])for(const z of [bounds.min.z,bounds.max.z])this.boundsCorners.push(new Vector3(x,y,z));
    const slabMin: Vector3[]=[],slabMax: Vector3[]=[];
    const clamp=(value:number):number=>Math.max(0,Math.min(1,value));
    const smooth=(low:number,high:number,value:number):number=>{const t=clamp((value-low)/(high-low));return t*t*(3-2*t);};
    const lerp=(a:number,b:number,t:number):number=>a+(b-a)*t;
    for(const source of sources){
      const heights=[-.018,source.height*.25,source.height*.65,source.height*1.16];
      for(let slab=0;slab<3;slab++){
        const low=heights[slab],high=heights[slab+1],minAge=clamp(low/(source.height*1.16));
        const across=source.radius*lerp(1.14,.08,smooth(.035,.90,minAge))*1.06;
        const along=Math.max(across,lerp(source.halfLength*1.10,across,minAge));
        const reach=Math.max(along,.012)*1.12*1.0002+curlBound*(.35+.65*clamp(high/(source.height*.82)))
          +.65*.30*Math.max(Math.abs(low),Math.abs(high))+.004;
        // Include the independent proof tongues (zero convergence) and the
        // retained (.58) look at this slab's highest possible convergence.
        const minConvergence=0,maxConvergence=.58*smooth(.04,.44,high);
        const x0=lerp(source.position.x,plumeCentre.x,minConvergence),x1=lerp(source.position.x,plumeCentre.x,maxConvergence);
        const z0=lerp(source.position.z,plumeCentre.y,minConvergence),z1=lerp(source.position.z,plumeCentre.y,maxConvergence);
        slabMin.push(new Vector3(Math.min(x0,x1)-reach,source.position.y+low-.004,Math.min(z0,z1)-reach));
        slabMax.push(new Vector3(Math.max(x0,x1)+reach,source.position.y+high+.004,Math.max(z0,z1)+reach));
      }
    }
    this.uniforms = {
      tDiffuse:{value:null},tDepth:{value:null},uNoise:{value:this.noise},
      uInverseProjection:{value:new Matrix4()},uCameraWorld:{value:new Matrix4()},uWorldToHearth:{value:new Matrix4()},
      uBoundsMin:{value:bounds.min},uBoundsMax:{value:bounds.max},uScreenBounds:{value:new Vector4(0,0,1,1)},
      uFuel:{value:sources.map(source=>new Vector4(source.position.x,source.position.y,source.position.z,source.radius))},
      uPlumeCentre:{value:plumeCentre},
      uFuelHeight:{value:Float32Array.from(sources.map(source=>source.height))},
      uFuelAxis:{value:sources.map(source=>new Vector3(source.axis.x,source.axis.y,source.halfLength))},
      uTime:{value:0},uMotion:{value:1},uCurlBound:{value:curlBound},uIntensity:{value:.94},uRise:{value:1},uWind:{value:new Vector2()},uSteps:{value:48},
      uProofFlameLook:{value:0},uProofSourceHeight:{value:Float32Array.from([1.,.70,.80,.58,.86,.64])},uProofWind:{value:new Vector2(1,0)},
      tVolume:{value:null},uVolumeSize:{value:new Vector2(1,1)},tFieldAtlas:{value:null},
      uFuelSlabMin:{value:slabMin},uFuelSlabMax:{value:slabMax},
    };
    this.material = new RawShaderMaterial({name:'Fuel-bound three-dimensional flame gas',glslVersion:GLSL3,uniforms:this.uniforms,
      vertexShader:'precision highp float;in vec3 position;in vec2 uv;out vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader:FRAGMENT,depthTest:true,depthWrite:true,depthFunc:AlwaysDepth,blending:NoBlending,toneMapped:false});
    this.quad = new FullScreenQuad(this.material);
    this.needsSwap = true;
  }

  update(time: number, effects?: HearthEffectsSample): void {
    const oldTime=this.uniforms.uTime.value,oldMotion=this.uniforms.uMotion.value,oldIntensity=this.uniforms.uIntensity.value;
    const oldRise=this.uniforms.uRise.value,oldWindX=this.uniforms.uWind.value.x,oldWindY=this.uniforms.uWind.value.y;
    const finite = (value: number | undefined, fallback: number): number => Number.isFinite(value) ? value! : fallback;
    const motion = Math.max(0,Math.min(1,finite(effects?.motionScale,1)));
    this.uniforms.uTime.value = motion === 0 ? 0 : Math.max(0,Number.isFinite(time)?time:0)%120;
    this.uniforms.uMotion.value = motion;
    this.uniforms.uIntensity.value = .94*Math.max(0,Math.min(1.25,finite(effects?.lightScale,1)));
    this.uniforms.uRise.value = Math.max(1,Math.min(1.10,finite(effects?.riseGain,1)));
    this.uniforms.uWind.value.set(finite(effects?.smokeDriftX,0),finite(effects?.smokeDriftZ,0)).clampLength(0,.65);
    const wind=this.uniforms.uWind.value;
    this.uniforms.uProofWind.value.set(wind.x+.018,wind.y+.006).normalize();
    if(oldTime!==this.uniforms.uTime.value||oldMotion!==motion||oldIntensity!==this.uniforms.uIntensity.value
      ||oldRise!==this.uniforms.uRise.value||oldWindX!==wind.x||oldWindY!==wind.y)this.cachedFieldDirty=true;
  }

  setStepBudget(samples: number): void { this.sampleBudget=Math.max(24,Math.min(96,Number.isFinite(samples)?Math.floor(samples):96)); }

  /** Explicitly opt into the QHD proof; retained modes stay at native scale. */
  setVolumeScale(scale: number): void {
    if(this.disposed)throw new Error('Disposed volumetric fire cannot be reconfigured.');
    if(scale!==1&&scale!==.5&&scale!==.375)throw new RangeError('Volumetric fire scale must be 1, 0.5 or 0.375.');
    if(scale<1&&!this.volumeTarget){
      this.volumeTarget=new WebGLRenderTarget(1,1,{type:HalfFloatType,minFilter:NearestFilter,magFilter:NearestFilter,depthBuffer:false,stencilBuffer:false});
      this.volumeTarget.texture.name='Fire emission and transmittance';
      const shared={glslVersion:GLSL3,uniforms:this.uniforms,vertexShader:this.material.vertexShader,fragmentShader:FRAGMENT,blending:NoBlending,toneMapped:false};
      this.volumeMaterial=new RawShaderMaterial({...shared,name:'Half-resolution fire gas',defines:{FIRE_VOLUME_ONLY:1},depthTest:false,depthWrite:false});
      this.compositeMaterial=new RawShaderMaterial({...shared,name:'Depth-aware fire composite',defines:{FIRE_DEPTH_COMPOSITE:1},depthTest:true,depthWrite:true,depthFunc:AlwaysDepth});
    }
    this.volumeScale=scale;
    this.resizeVolumeTarget();
  }

  /** Separate internal switch for the QHD visual proof and diagnostic A/B. */
  setProofFlameLook(enabled: boolean): void {
    const value=enabled?1:0;
    if(this.uniforms.uProofFlameLook.value!==value)this.cachedFieldDirty=true;
    this.uniforms.uProofFlameLook.value=value;
  }

  /** Keep the original half-size/64-step path available for GPU comparison. */
  setFastVolumeRendering(enabled: boolean): void {
    if(this.disposed)throw new Error('Disposed volumetric fire cannot be reconfigured.');
    if(enabled&&!this.fastVolumeMaterial){
      const shared={glslVersion:GLSL3,uniforms:this.uniforms,vertexShader:this.material.vertexShader,fragmentShader:FRAGMENT,blending:NoBlending,toneMapped:false};
      this.fastVolumeMaterial=new RawShaderMaterial({...shared,name:'Half-resolution fast fire gas',defines:{FIRE_VOLUME_ONLY:1,FIRE_FAST_MARCH:1},depthTest:false,depthWrite:false});
      this.fastCompositeMaterial=new RawShaderMaterial({...shared,name:'Depth-aware fast fire composite',defines:{FIRE_DEPTH_COMPOSITE:1,FIRE_FAST_MARCH:1},depthTest:true,depthWrite:true,depthFunc:AlwaysDepth});
    }
    this.fastVolumeRendering=enabled;
  }

  /** Optional hearth-space density/heat cache; exact gas remains selectable. */
  setCachedCombustionField(enabled: boolean): void {
    if(this.disposed)throw new Error('Disposed volumetric fire cannot be reconfigured.');
    if(enabled&&!this.fieldTarget){
      this.fieldTarget=new WebGLRenderTarget(1176,784,{type:HalfFloatType,minFilter:LinearFilter,magFilter:LinearFilter,depthBuffer:false,stencilBuffer:false});
      this.fieldTarget.texture.name='96-cubed hearth combustion field atlas';
      this.uniforms.tFieldAtlas.value=this.fieldTarget.texture;
      const shared={glslVersion:GLSL3,uniforms:this.uniforms,vertexShader:this.material.vertexShader,fragmentShader:FRAGMENT,blending:NoBlending,toneMapped:false};
      this.fieldBuildMaterial=new RawShaderMaterial({...shared,name:'Build hearth combustion field',defines:{FIRE_FIELD_BUILD:1},depthTest:false,depthWrite:false});
      this.cachedVolumeMaterial=new RawShaderMaterial({...shared,name:'Cached-field fire gas',defines:{FIRE_VOLUME_ONLY:1,FIRE_CACHED_FIELD:1},depthTest:false,depthWrite:false});
      this.cachedCompositeMaterial=new RawShaderMaterial({...shared,name:'Depth-aware cached fire composite',defines:{FIRE_DEPTH_COMPOSITE:1,FIRE_CACHED_FIELD:1},depthTest:true,depthWrite:true,depthFunc:AlwaysDepth});
      this.cachedFastVolumeMaterial=new RawShaderMaterial({...shared,name:'Cached-field fast fire gas',defines:{FIRE_VOLUME_ONLY:1,FIRE_CACHED_FIELD:1,FIRE_FAST_MARCH:1},depthTest:false,depthWrite:false});
      this.cachedFastCompositeMaterial=new RawShaderMaterial({...shared,name:'Depth-aware cached fast fire composite',defines:{FIRE_DEPTH_COMPOSITE:1,FIRE_CACHED_FIELD:1,FIRE_FAST_MARCH:1},depthTest:true,depthWrite:true,depthFunc:AlwaysDepth});
    }
    if(enabled&&!this.cachedFieldEnabled)this.cachedFieldDirty=true;
    this.cachedFieldEnabled=enabled;
  }

  /** Use more cheap integration steps without changing the exact path budget. */
  setCachedFieldSamples(samples: number): void {
    if(this.disposed)throw new Error('Disposed volumetric fire cannot be reconfigured.');
    if(!Number.isInteger(samples)||samples<96||samples>144)throw new RangeError('Cached field samples must be an integer from 96 to 144.');
    this.cachedFieldSamples=samples;
  }

  private resizeVolumeTarget(): void {
    const width=Math.max(1,Math.ceil(this.renderWidth*this.volumeScale));
    const height=Math.max(1,Math.ceil(this.renderHeight*this.volumeScale));
    this.uniforms.uVolumeSize.value.set(width,height);
    if(this.volumeTarget&&this.volumeScale<1)this.volumeTarget.setSize(width,height);
  }

  setSize(width: number,height: number): void {
    if(!Number.isFinite(width)||!Number.isFinite(height)||width<1||height<1)throw new RangeError('Volumetric fire resolution must be positive and finite.');
    this.renderWidth=Math.floor(width);this.renderHeight=Math.floor(height);
    this.uniforms.uSteps.value=Math.min(this.sampleBudget,height>=1600?96:48);
    this.resizeVolumeTarget();
  }

  /** Small numeric receipt for window.__CONCLAVE__ / composer QA access. */
  state(): Record<string,unknown> {
    return {kind:'three-dimensional-fuel-volume',sources:this.fuelSources.map(source=>({position:source.position.toArray(),radius:source.radius,height:source.height,axis:source.axis.toArray(),halfLength:source.halfLength})),
      time:this.uniforms.uTime.value,motionScale:this.uniforms.uMotion.value,intensity:this.uniforms.uIntensity.value,
      rise:this.uniforms.uRise.value,wind:this.uniforms.uWind.value.toArray(),steps:this.uniforms.uSteps.value,
      stepBudget:this.volumeScale<1&&this.cachedFieldEnabled?this.cachedFieldSamples:this.sampleBudget,exactStepBudget:this.sampleBudget,curlBound:this.uniforms.uCurlBound.value,
      bounds:{min:this.uniforms.uBoundsMin.value.toArray(),max:this.uniforms.uBoundsMax.value.toArray()},
      morphology:'attached-reaction-sheets-v3',plumeCentre:this.uniforms.uPlumeCentre.value.toArray(),integration:this.volumeScale<1&&this.cachedFieldEnabled?'cached-field-midpoint':'band-limited-midpoint',noiseBytes:this.noise.image.data.byteLength,depthMode:'ordinary-perspective',
      depthBound:Boolean(this.uniforms.tDepth.value),screenBounds:this.uniforms.uScreenBounds.value.toArray(),
      volumeScale:this.volumeScale,volumeResolution:{width:this.uniforms.uVolumeSize.value.x,height:this.uniforms.uVolumeSize.value.y},
      flameLook:this.uniforms.uProofFlameLook.value?'proof':'retained',
      fastVolumeRendering:this.volumeScale<1&&this.fastVolumeRendering,marchSlabs:this.volumeScale<1&&this.fastVolumeRendering?18:0,
      cachedField:{enabled:this.volumeScale<1&&this.cachedFieldEnabled,resolution:[96,96,96],atlas:[1176,784],estimatedBytes:1176*784*8,samples:this.cachedFieldSamples,updates:this.cachedFieldUpdates,dirty:this.cachedFieldDirty}};
  }

  render(renderer: any,writeBuffer: any,readBuffer: any): void {
    if(!readBuffer.depthTexture)throw new Error('Volumetric fire requires RenderPass depthTexture.');
    if(!writeBuffer.depthTexture||readBuffer.depthTexture===writeBuffer.depthTexture)throw new Error('Volumetric fire requires a separate output depth texture.');
    if(readBuffer===writeBuffer||readBuffer.texture===writeBuffer.texture)throw new Error('Volumetric fire cannot read and write the same target.');
    if(renderer.capabilities.logarithmicDepthBuffer)throw new Error('Volumetric fire expects ordinary perspective depth, not logarithmic depth.');
    if(renderer.capabilities.reversedDepthBuffer)throw new Error('Volumetric fire expects ordinary perspective depth.');
    if(readBuffer.width!==this.renderWidth||readBuffer.height!==this.renderHeight)this.setSize(readBuffer.width,readBuffer.height);
    if(this.volumeScale<1&&(this.volumeTarget.texture===readBuffer.texture||this.volumeTarget.texture===writeBuffer.texture))throw new Error('Volumetric fire intermediate cannot alias composer targets.');
    const useField=this.volumeScale<1&&this.cachedFieldEnabled;
    if(useField&&(this.fieldTarget.texture===readBuffer.texture||this.fieldTarget.texture===writeBuffer.texture||this.fieldTarget.texture===this.volumeTarget.texture))throw new Error('Combustion field cannot alias another render target.');
    if(useField&&this.fieldRenderer!==renderer){
      this.fieldRenderer?.domElement?.removeEventListener?.('webglcontextrestored',this.onFieldContextRestored);
      this.fieldRenderer=renderer;this.fieldRenderer?.domElement?.addEventListener?.('webglcontextrestored',this.onFieldContextRestored);
      this.cachedFieldDirty=true;
    }
    this.camera.updateWorldMatrix(true,false);this.hearthRoot.updateWorldMatrix(true,false);
    this.uniforms.uInverseProjection.value.copy(this.camera.projectionMatrixInverse);
    this.uniforms.uCameraWorld.value.copy(this.camera.matrixWorld);
    this.uniforms.uWorldToHearth.value.copy(this.hearthRoot.matrixWorld).invert();
    let minX=1,minY=1,maxX=0,maxY=0,nearIntersection=false,allBehindCamera=true;
    for(const corner of this.boundsCorners){
      this.projected.copy(corner).applyMatrix4(this.hearthRoot.matrixWorld).applyMatrix4(this.camera.matrixWorldInverse);
      if(this.projected.z<0)allBehindCamera=false;
      if(this.projected.z>=-this.camera.near){nearIntersection=true;continue;}
      this.projected.applyMatrix4(this.camera.projectionMatrix);
      const x=this.projected.x*.5+.5,y=this.projected.y*.5+.5;
      minX=Math.min(minX,x);minY=Math.min(minY,y);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y);
    }
    // Projected convex bounds reject all other pixels before matrix/ray work.
    // When the near plane intersects, fall back to the conservative ray box.
    const marginX=2/this.uniforms.uVolumeSize.value.x,marginY=2/this.uniforms.uVolumeSize.value.y;
    if(allBehindCamera)this.uniforms.uScreenBounds.value.set(0,0,0,0);
    else this.uniforms.uScreenBounds.value.set(nearIntersection?0:Math.max(0,Math.min(1,minX-marginX)),nearIntersection?0:Math.max(0,Math.min(1,minY-marginY)),
      nearIntersection?1:Math.max(0,Math.min(1,maxX+marginX)),nearIntersection?1:Math.max(0,Math.min(1,maxY+marginY)));
    const projectedPixels=Math.max((maxX-minX)*readBuffer.width,(maxY-minY)*readBuffer.height);
    this.uniforms.uSteps.value=useField?this.cachedFieldSamples:Math.min(this.sampleBudget,nearIntersection||projectedPixels>650?96:projectedPixels>350?64:48);
    this.uniforms.tDiffuse.value=readBuffer.texture;this.uniforms.tDepth.value=readBuffer.depthTexture;
    if(useField&&this.cachedFieldDirty){
      const autoClear=renderer.autoClear,previousTarget=renderer.getRenderTarget();
      const previousFace=renderer.getActiveCubeFace(),previousMip=renderer.getActiveMipmapLevel();
      let renderedField=false;
      try{
        renderer.autoClear=false;
        renderer.setRenderTarget(this.fieldTarget);
        this.quad.material=this.fieldBuildMaterial;
        this.quad.render(renderer);
        renderedField=true;
      }finally{
        renderer.autoClear=autoClear;
        this.quad.material=this.material;
        if(!renderedField)renderer.setRenderTarget(previousTarget,previousFace,previousMip);
      }
      this.cachedFieldDirty=false;this.cachedFieldUpdates++;
    }
    if(this.volumeScale<1){
      this.uniforms.tVolume.value=this.volumeTarget.texture;
      const autoClear=renderer.autoClear,previousTarget=renderer.getRenderTarget();
      const previousFace=renderer.getActiveCubeFace(),previousMip=renderer.getActiveMipmapLevel();
      let renderedVolume=false;
      try{
        renderer.autoClear=false;
        renderer.setRenderTarget(this.volumeTarget);
        this.quad.material=useField?(this.fastVolumeRendering?this.cachedFastVolumeMaterial:this.cachedVolumeMaterial)
          :(this.fastVolumeRendering?this.fastVolumeMaterial:this.volumeMaterial);
        this.quad.render(renderer);
        renderedVolume=true;
      }finally{
        renderer.autoClear=autoClear;
        this.quad.material=this.material;
        if(!renderedVolume)renderer.setRenderTarget(previousTarget,previousFace,previousMip);
      }
      this.quad.material=useField?(this.fastVolumeRendering?this.cachedFastCompositeMaterial:this.cachedCompositeMaterial)
        :(this.fastVolumeRendering?this.fastCompositeMaterial:this.compositeMaterial);
    }
    try{
      renderer.setRenderTarget(this.renderToScreen?null:writeBuffer);
      this.quad.render(renderer);
    }finally{this.quad.material=this.material;}
  }

  dispose(): void {
    if(this.disposed)return;this.disposed=true;
    this.material.dispose();this.volumeMaterial?.dispose();this.compositeMaterial?.dispose();
    this.fastVolumeMaterial?.dispose();this.fastCompositeMaterial?.dispose();
    this.fieldBuildMaterial?.dispose();this.cachedVolumeMaterial?.dispose();this.cachedCompositeMaterial?.dispose();
    this.cachedFastVolumeMaterial?.dispose();this.cachedFastCompositeMaterial?.dispose();
    this.fieldRenderer?.domElement?.removeEventListener?.('webglcontextrestored',this.onFieldContextRestored);
    this.fieldTarget?.dispose();this.volumeTarget?.dispose();this.noise.dispose();this.quad.dispose();
  }
}
