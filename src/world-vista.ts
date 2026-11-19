import { createAlpineMountains, worldMountainRelief } from './world-vista-mountains';
import { VALLEY_LAKE_LEVEL, valleyLakeSection, valleyBaseHeight } from './world-valley-terrain';
import { ENVIRONMENT_ATMOSPHERE_GLSL } from './world-atmosphere';
import { createValleyWater, type ValleySkyReflection } from './world-valley-water';
import { createVistaChapel } from './world-vista-chapel';
import type { VistaRockMaps } from './world-vista-materials';
import type { SharedWeatherRuntime } from './weather-runtime';
// @ts-expect-error Runtime Three module has no local declarations.
import { BufferGeometry, DoubleSide, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, ShaderMaterial, Texture, Vector3 } from 'three';

const smooth=(a:number,b:number,x:number)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
export { VALLEY_LAKE_LEVEL, valleyLakeSection } from './world-valley-terrain';
export function worldTerrainHeight(x:number,z:number):number {
  return valleyBaseHeight(x,z)+worldMountainRelief(x,z);
}

const HAZE_VERTEX=/* glsl */`varying vec2 vUv;varying vec3 vWorld;void main(){vUv=uv;vWorld=(modelMatrix*vec4(position,1.0)).xyz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`;
const HAZE_FRAGMENT=/* glsl */`
uniform float uSeconds;uniform float uMotionScale;varying vec2 vUv;varying vec3 vWorld;
${ENVIRONMENT_ATMOSPHERE_GLSL}
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(h(i),h(i+vec2(1.0,0.0)),f.x),mix(h(i+vec2(0.0,1.0)),h(i+vec2(1.0)),f.x),f.y);}
void main(){float phase=uSeconds*uMotionScale*6.28318530718/120.0;vec2 drift=vec2(sin(phase),cos(phase)-1.0);
  float noise=n(vWorld.xz*.24+drift*.32)*.68+n(vWorld.xz*.61+drift*.17)*.32;
  float edge=smoothstep(.0,.20,vUv.y)*(1.0-smoothstep(.38,1.0,vUv.y));
  edge*=smoothstep(.0,.13,vUv.x)*(1.0-smoothstep(.85,1.0,vUv.x));
  float a=edge*smoothstep(.25,.71,noise)*.072;
  if(a<.004)discard;vec3 air=environmentHorizonRadiance(normalize(vWorld-cameraPosition))*1.12;gl_FragColor=vec4(air,a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** Filled stone terrace/skirt follows the actual transformed chapel footprint. */
function createChapelFoundation(chapel:Group):{mesh:Mesh;triangles:number} {
  chapel.updateMatrixWorld(true);
  const outline:Array<[number,number]>=[[-3.8,-4.3],[3.8,-4.3],[3.8,4.2],[-.5,4.2],[-.5,4.9],[-2.0,4.9],[-2.0,4.2],[-3.8,4.2]];
  const positions:number[]=[],uv:number[]=[];
  const top=(x:number,z:number)=>{const p=new Vector3(x,0,z).applyMatrix4(chapel.matrixWorld);p.y=chapel.position.y+.006-.115*smooth(3.66,4.90,z);return p;};
  const triangle=(a:Vector3,b:Vector3,c:Vector3)=>{for(const p of [a,b,c]){positions.push(p.x,p.y,p.z);uv.push(p.x*.5,p.z*.5);}};
  // Separate the broad flat terrace from the stair transition. Whole-polygon
  // triangles previously spread the stair drop across the nave, cutting into
  // its support even though all outline vertices cleared the terrain.
  const strip=(x0:number,x1:number,z0:number,z1:number)=>{
    const A=top(x0,z0),B=top(x1,z0),C=top(x1,z1),D=top(x0,z1);
    triangle(A,C,B);triangle(A,D,C);
  };
  strip(-3.8,3.8,-4.3,3.66);
  for(let i=0;i<4;i++)strip(-3.8,3.8,3.66+.54*i/4,3.66+.54*(i+1)/4);
  for(let i=0;i<5;i++)strip(-2.0,-.5,4.2+.70*i/5,4.2+.70*(i+1)/5);
  for(let edge=0;edge<outline.length;edge++){
    const a=outline[edge],b=outline[(edge+1)%outline.length];
    for(let segment=0;segment<12;segment++){
      const t0=segment/12,t1=(segment+1)/12;
      const A=top(a[0]+(b[0]-a[0])*t0,a[1]+(b[1]-a[1])*t0),B=top(a[0]+(b[0]-a[0])*t1,a[1]+(b[1]-a[1])*t1);
      const C=B.clone(),D=A.clone();C.y=Math.min(B.y-.018,worldTerrainHeight(B.x,B.z)-.035);D.y=Math.min(A.y-.018,worldTerrainHeight(A.x,A.z)-.035);
      triangle(A,B,D);triangle(B,C,D);
    }
  }
  const geometry=new BufferGeometry();geometry.setAttribute('position',new Float32BufferAttribute(positions,3));geometry.setAttribute('uv',new Float32BufferAttribute(uv,2));geometry.computeVertexNormals();
  const material=new MeshStandardMaterial({color:'#58615b',roughness:.95,fog:false});
  const mesh=new Mesh(geometry,material);mesh.name='Terrain-fitted solid chapel foundation terrace and masonry skirt';return {mesh,triangles:positions.length/9};
}

/** Real geometry in the valley opening and every orbit direction, within the retained sky dome. */
export function createWorldVista(map:Texture,weather:SharedWeatherRuntime,scannedRock?:Texture,rockMaps?:VistaRockMaps,mountainMaps?:VistaRockMaps,skyReflection?:ValleySkyReflection):{root:Group;state:()=>Record<string,unknown>;disposeTextures:()=>void;bindContinuousTerrain:(geometry:BufferGeometry,material:MeshStandardMaterial)=>void} {
  const root=new Group();root.name='Three dimensional living alpine valley and gothic chapel';
  const mountain=createAlpineMountains(root,map,scannedRock,mountainMaps??rockMaps),chapel=createVistaChapel(map,scannedRock,rockMaps);
  const chapelX=3.4,chapelZ=-26.5;chapel.root.position.set(chapelX,worldTerrainHeight(chapelX,chapelZ)+.02,chapelZ);chapel.root.rotation.y=-.82;chapel.root.scale.setScalar(.38);root.add(chapel.root);
  const foundation=createChapelFoundation(chapel.root);root.add(foundation.mesh);
  const water=createValleyWater(weather,worldTerrainHeight,skyReflection);root.add(water.mesh);
  const hazeMaterial=new ShaderMaterial({uniforms:{uSeconds:weather.visibleSeconds,uMotionScale:weather.motionScale},vertexShader:HAZE_VERTEX,fragmentShader:HAZE_FRAGMENT,transparent:true,depthWrite:false,side:DoubleSide});
  let hazeTriangles=0;
  // Three localized curved fog banks separate north valley depths; fully
  // feathered ends avoid a continuous ring curtain in other orbit directions.
  for(let layer=0;layer<3;layer++){
    const positions:number[]=[],uv:number[]=[],indices:number[]=[],radius=29+layer*11,segments=72;
    for(let height=0;height<2;height++)for(let s=0;s<=segments;s++){
      const angle=4.02+s/segments*1.40,x=Math.cos(angle)*radius,z=Math.sin(angle)*radius,y=worldTerrainHeight(x,z)+.22+layer*.30+height*(1.2+layer*.38);
      positions.push(x,y,z);uv.push(s/segments,height);
    }
    for(let s=0;s<segments;s++){const a=s,b=s+segments+1;indices.push(a,a+1,b,a+1,b+1,b);}
    const g=new BufferGeometry();g.setAttribute('position',new Float32BufferAttribute(positions,3));g.setAttribute('uv',new Float32BufferAttribute(uv,2));g.setIndex(indices);g.computeVertexNormals();const mist=new Mesh(g,hazeMaterial);mist.name=`World anchored drifting valley mist depth ${layer+1}`;root.add(mist);hazeTriangles+=indices.length/3;
  }
  return {root,disposeTextures:mountain.disposeTextures,bindContinuousTerrain:mountain.bindContinuousTerrain,state:()=>({vistaGeometry:true,renderedPhotoPlate:false,retainedChapelReference:'world/v8/chapel-woodland-imagegen.png',mountainLayers:3,mountainNoiseVolume:mountain.state().continuousTerrainBound?'owned periodic64^3 RGBA on shared terrain geology':'owned periodic64^3 RGBA, shared between3materials',mountainRockGrain:mountainMaps?.generated?'full generated cliff image at two physical scales; approximate derived normal/roughness':rockMaps?'retained native2K scan albedo, normal and roughness; clean atlas patch, triplanar':scannedRock?'shared retained boulder albedo stone patch, triplanar':'retained earth grain fallback',mountainDetail:'one continuous relief envelope; sculpted asymmetric north crest, directional drainage and real bedding benches; strong face light and shared aerial radiance',mountainTriangles:mountain.state().triangles,mountainDrawCalls:mountain.state().draws,mountainMaximumOriginRadius:Number(mountain.maxRadius.toFixed(3)),chapelPosition:chapel.root.position.toArray(),chapelScale:.38,...chapel.state(),chapelFoundation:'solid terrace, perimeter skirt fitted to shared terrain',chapelFoundationTriangles:foundation.triangles,valleyLakeShore:'one contour for bed, bank and water; depth absorption and soft contact edge',...water.state(),valleyMistTriangles:hazeTriangles,valleyMotionClock:'shared visible weather seconds',vistaExtraDrawCalls:mountain.state().draws+chapel.root.children.length+5,continuousTerrainBound:mountain.state().continuousTerrainBound})};
}
