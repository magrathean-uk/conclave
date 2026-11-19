import { ENVIRONMENT_SKY_RADIANCE_GLSL, type WorldSkyUniforms } from './world-sky';
import { VALLEY_LAKE_LEVEL, valleyLakeSection } from './world-valley-terrain';
import type { SharedWeatherRuntime } from './weather-runtime';
// @ts-expect-error Runtime Three module has no local declarations.
import { BufferGeometry, DoubleSide, Float32BufferAttribute, Mesh, ShaderMaterial } from 'three';

/** Borrowed sky panorama/clock uniforms. The sky owns and disposes its texture. */
export type ValleySkyReflection=WorldSkyUniforms;
export const VALLEY_WAVES=Object.freeze([
  {x:2.75,z:.71,amplitude:.0035,cycles:7},
  {x:2.08,z:-2.83,amplitude:.0020,cycles:9},
]);
const WAVE_GLSL=/* glsl */`
float valleyPhase(float seconds){return 6.283185307179586*mod(mod(seconds,120.0)+120.0,120.0)/120.0;}
vec2 valleyWavePair(float q,float phase,float motion){
  if(motion<=0.0)return vec2(sin(q),cos(q));
  if(motion>=1.0)return vec2(sin(q-phase),cos(q-phase));
  return mix(vec2(sin(q),cos(q)),vec2(sin(q-phase),cos(q-phase)),motion);
}
vec3 valleyWaves(vec2 p,float phase,float motion){
  vec3 wave=vec3(0.0);
  ${VALLEY_WAVES.map(w=>`{float q=dot(p,vec2(${w.x},${w.z}));vec2 h=valleyWavePair(q,phase*${w.cycles.toFixed(1)},motion);wave+=vec3(h.x,h.y*${w.x},h.y*${w.z})*${w.amplitude};}`).join('\n')}
  return wave;
}
`;
export const WATER_VERTEX=/* glsl */`
uniform float uSeconds;uniform float uMotionScale;attribute float shoreDepth;attribute vec4 shoreDistance;
varying vec3 vWater;varying float vWaterDepth;varying vec4 vShoreDistance;
${WAVE_GLSL}
void main(){
  vWaterDepth=shoreDepth;vShoreDistance=shoreDistance;
  vec3 p=position;float edge=smoothstep(.015,.13,shoreDepth);
  p.y+=valleyWaves(p.xz,valleyPhase(uSeconds),clamp(uMotionScale,0.0,1.0)).x*edge;
  vWater=(modelMatrix*vec4(p,1.0)).xyz;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.0);
}`;
const FALLBACK_SKY=/* glsl */`
vec3 valleySkyRadiance(vec3 direction,vec3 worldPoint,float seconds,float motionScale){
  float altitude=smoothstep(-.10,.70,direction.y);
  return mix(vec3(.046,.066,.076),vec3(.076,.102,.118),altitude);
}`;
export function waterFragment(skyReflection?:ValleySkyReflection):string {return /* glsl */`
uniform float uSeconds;uniform float uMotionScale;
varying vec3 vWater;varying float vWaterDepth;varying vec4 vShoreDistance;
${WAVE_GLSL}
${skyReflection?ENVIRONMENT_SKY_RADIANCE_GLSL+`
vec3 valleySkyRadiance(vec3 direction,vec3 worldPoint,float seconds,float motionScale){return environmentSkyRadiance(direction,seconds,motionScale);}`:FALLBACK_SKY}
float valleySurfaceNoise(vec2 p){return .5+.22*sin(p.x*1.07+p.y*.38)*cos(p.y*.87-p.x*.27);}
float valleyRipple(float q,float phase,float cycles,float motion){
  float width=fwidth(q);
  float facet;
  if(motion<=0.0)facet=cos(q);
  else if(motion>=1.0)facet=cos(q-phase*cycles);
  else facet=mix(cos(q),cos(q-phase*cycles),motion);
  return facet/(1.0+.35*width*width);
}
void main(){
  float edge=smoothstep(.015,.13,vWaterDepth);
  float phase=valleyPhase(uSeconds),motion=clamp(uMotionScale,0.0,1.0);
  vec3 waves=valleyWaves(vWater.xz,phase,motion);
  // Small world-space ripples pick out broken glints. Filter subpixel facets
  // and blend to a stationary surface for reduced motion.
  vec2 p=vWater.xz;
  float warpA=sin(p.x*1.14+p.y*.27),warpB=sin(p.x*2.13-p.y*.49);
  float rip0=valleyRipple(dot(p,vec2(.5,5.5))+warpA*1.6,phase,11.0,motion);
  float rip1=valleyRipple(dot(p,vec2(-.8,9.2))+warpB*1.4,phase,17.0,motion);
  float rip2=valleyRipple(dot(p,vec2(1.5,13.7))+warpA*.7-warpB*.9,phase,23.0,motion);
  float facetPatch=.56+.24*sin(p.x*5.8+warpA*1.4)+.20*sin(p.x*9.3+warpB);
  float glints=max(0.0,rip0*.55+rip1*.30+rip2*.15-.03);
  glints=glints*glints*facetPatch*edge;
  // A placid surface keeps the panorama coherent instead of stretching its
  // high-contrast cloud bands across the lake as broad diagonal streaks.
  vec2 slopes=waves.yz*.12;
  vec3 N=normalize(vec3(-slopes.x*edge,1.0,-slopes.y*edge));
  vec3 V=normalize(cameraPosition-vWater);
  float facing=clamp(dot(N,V),0.0,1.0);
  float fresnel=.020+(1.0-.020)*pow(1.0-facing,5.0);
  vec3 reflected=reflect(-V,N);
  vec3 sky=valleySkyRadiance(reflected,vWater,uSeconds,uMotionScale);
  // Approximate a dark shore reflection from the actual section distances
  // and the viewing direction. It is a soft tint without object silhouettes.
  vec4 shore=1.0-smoothstep(vec4(.03),vec4(.70),vShoreDistance);
  vec4 toward=smoothstep(vec4(0.0),vec4(.22),vec4(-reflected.x,reflected.x,reflected.z,-reflected.z));
  float shoreReflection=max(max(shore.x*toward.x,shore.y*toward.y),max(shore.z*toward.z,shore.w*toward.w));
  float bankVariation=.75+.12*sin(p.x*5.7+p.y*2.7)+.13*sin(p.x*11.3-p.y*4.3);
  sky=mix(sky,vec3(.010,.018,.017),shoreReflection*bankVariation*.85);
  // Absorption and contact use actual sampled terrain depth, not a flat UV band.
  vec3 transmission=exp(-vec3(2.7,1.8,1.55)*vWaterDepth);
  float sediment=valleySurfaceNoise(vWater.xz*.83);
  vec3 deep=vec3(.011,.027,.030),bed=vec3(.060,.065,.048)*(.84+.28*sediment);
  vec3 colour=mix(deep,bed,transmission);
  colour=mix(colour,sky*.98,min(.82,fresnel));
  // Glints inherit the same sky colour and grazing-angle response.
  colour+=sky*glints*fresnel*1.2;
  float shoreBand=(1.0-smoothstep(.065,.22,vWaterDepth))*smoothstep(.003,.06,vWaterDepth);
  colour*=1.0-.10*shoreBand*(.35+.65*sediment)-shoreReflection*bankVariation*.18;
  vec3 L=normalize(vec3(-2.8,3.1,6.5));
  float glint=pow(max(0.0,dot(reflect(-L,N),V)),68.0)*.025*fresnel;
  colour+=vec3(.65,.75,.80)*glint;
  float contact=smoothstep(.003,.16+(sediment-.5)*.035,vWaterDepth);
  if(contact<.001)discard;
  gl_FragColor=vec4(colour,contact*.96);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;}

export function createValleyWater(weather:SharedWeatherRuntime,terrainHeight:(x:number,z:number)=>number,skyReflection?:ValleySkyReflection):{mesh:Mesh;state:()=>Record<string,unknown>} {
  const positions:number[]=[],uv:number[]=[],depth:number[]=[],shoreDistance:number[]=[],indices:number[]=[];
  const rows=64,columns=24,startZ=valleyLakeSection(0).z,endZ=valleyLakeSection(1).z;
  for(let row=0;row<=rows;row++)for(let col=0;col<=columns;col++){
    const v=row/rows,u=col/columns,section=valleyLakeSection(v),x=section.centre+(u-.5)*section.halfWidth*2,z=section.z;
    positions.push(x,VALLEY_LAKE_LEVEL,z);uv.push(u,v);depth.push(Math.max(0,VALLEY_LAKE_LEVEL-terrainHeight(x,z)));
    shoreDistance.push(Math.max(0,x-(section.centre-section.halfWidth)),Math.max(0,section.centre+section.halfWidth-x),Math.max(0,startZ-z),Math.max(0,z-endZ));
  }
  for(let row=0;row<rows;row++)for(let col=0;col<columns;col++){const a=row*(columns+1)+col,b=a+columns+1;indices.push(a,a+1,b,a+1,b+1,b);}
  const geometry=new BufferGeometry();geometry.setAttribute('position',new Float32BufferAttribute(positions,3));geometry.setAttribute('uv',new Float32BufferAttribute(uv,2));geometry.setAttribute('shoreDepth',new Float32BufferAttribute(depth,1));geometry.setAttribute('shoreDistance',new Float32BufferAttribute(shoreDistance,4));geometry.setIndex(indices);geometry.computeVertexNormals();geometry.computeBoundingSphere();geometry.boundingSphere.radius+=.006;
  const material=new ShaderMaterial({uniforms:{...skyReflection,uSeconds:weather.visibleSeconds,uMotionScale:weather.motionScale},vertexShader:WATER_VERTEX,fragmentShader:waterFragment(skyReflection),transparent:true,depthWrite:false,side:DoubleSide});
  const mesh=new Mesh(geometry,material);mesh.name='Valley lake with small anchored ripples, depth absorption and sky Fresnel';
  return {mesh,state:()=>({valleyLakeTriangles:indices.length/3,valleyWaterMaximumDisplacementM:.0055,valleyWaterResponse:'world-space wind ripples, filtered facets, terrain-depth shallows and section-based directional shore tint; reduced motion holds a still surface',valleyWaterReflection:skyReflection?'borrowed shared sky linear radiance with approximate dark shore':'analytic overcast fallback with approximate dark shore',valleyWaterRenderTargets:0,valleyWaterTexturesOwned:0})};
}
