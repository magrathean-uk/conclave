import { VISTA_STONE_GLSL, type VistaRockMaps } from './world-vista-materials';
// @ts-expect-error Runtime Three module has no local declarations.
import { BufferGeometry, Float32BufferAttribute, MeshStandardMaterial, Texture } from 'three';

type CompileShader={uniforms:Record<string,unknown>;vertexShader:string;fragmentShader:string};
/** Adds geology to the shared soil material, preserving its scans, shadow
 * lighting and habitat coverage. No second surface or extra material draw. */
export function bindUnifiedMountainMaterial(geometry:BufferGeometry,material:MeshStandardMaterial,map:Texture,scannedRock:Texture|undefined,rockMaps:VistaRockMaps|undefined,noiseVolume:Texture,reliefAt:(x:number,z:number)=>number):void {
  const position=geometry.attributes.position,relief=new Float32Array(position.count);
  for(let i=0;i<position.count;i++)relief[i]=reliefAt(position.getX(i),position.getZ(i));
  geometry.setAttribute('ridgeRelief',new Float32BufferAttribute(relief,1));
  const before=material.onBeforeCompile,cacheKey=material.customProgramCacheKey();
  material.onBeforeCompile=(shader:CompileShader,renderer:unknown)=>{
    before.call(material,shader,renderer);
    if(!shader.vertexShader.includes('#include <begin_vertex>')||!shader.fragmentShader.includes('#include <lights_physical_fragment>'))throw new Error('Unified mountain material requires MeshStandardMaterial begin_vertex/lights_physical_fragment');
    Object.assign(shader.uniforms,{uStoneAlbedo:{value:rockMaps?.albedo??scannedRock??map},uStoneNormal:{value:rockMaps?.normal??map},uStonePbr:{value:rockMaps?1:0},uStoneGenerated:{value:rockMaps?.generated?1:0},uUnifiedMountainNoise:{value:noiseVolume}});
    shader.vertexShader='attribute float ridgeRelief;varying float vUnifiedMountainRelief;varying vec3 vUnifiedMountainPoint;varying vec3 vUnifiedMountainNormal;\n'+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
    vUnifiedMountainRelief=ridgeRelief;vUnifiedMountainPoint=(modelMatrix*vec4(position,1.0)).xyz;vUnifiedMountainNormal=normalize(mat3(modelMatrix)*normal);`);
    shader.fragmentShader=VISTA_STONE_GLSL+'\nuniform highp sampler3D uUnifiedMountainNoise;varying float vUnifiedMountainRelief;varying vec3 vUnifiedMountainPoint;varying vec3 vUnifiedMountainNormal;\n'+shader.fragmentShader.replace('#include <lights_physical_fragment>',/* glsl */`
    vec3 mountainP=vUnifiedMountainPoint,mountainN=normalize(vUnifiedMountainNormal);
    float mountainRadius=length(mountainP.xz),mountainSlope=clamp(mountainN.y,0.0,1.0);
    // Soil carries shallow slopes and terrace/lake banks. The mountain rock
    // appears through slope + genuine ridge elevation, rather than a ring edge.
    float mountainCover=smoothstep(23.0,30.0,mountainRadius)*smoothstep(.11,.68,vUnifiedMountainRelief)*(1.0-smoothstep(.48,.91,mountainSlope)*.46);
    float mountainAngle=atan(mountainP.z,mountainP.x)+6.28318530718;
    // Scope stronger geological structure to the visible north face. Each
    // bed changes mineral value and micro-normal, while geometry owns gullies.
    float northFace=smoothstep(4.30,4.43,mountainAngle)*(1.0-smoothstep(5.00,5.12,mountainAngle))*smoothstep(46.5,51.0,mountainRadius);
    float beddingPhase=(mountainP.y+mountainP.x*.14+mountainP.z*.055)*5.4;
    float bedding=sin(beddingPhase);
    float beddingCut=smoothstep(.70,.97,bedding);
    // Evaluate screen derivatives before coverage branches, so edge lanes
    // have defined gradients on every GPU.
    float beddingHeight=(bedding*.024-beddingCut*.021)*northFace;
    vec3 dp0=dFdx(mountainP),dp1=dFdy(mountainP),r1=cross(dp1,mountainN),r2=cross(mountainN,dp0);
    float mountainBedDet=dot(dp0,r1);
    vec3 mountainBedGradient=(dFdx(beddingHeight)*r1+dFdy(beddingHeight)*r2)*sign(mountainBedDet);
    if(mountainCover>.0001){
      vec3 mountainWeights=stoneWeights(mountainN);
      vec3 mountainScanPoint=mountainP*(uStoneGenerated>.5?.30:.58);
      vec3 mountainScan=stoneColour(mountainScanPoint,mountainWeights);
      // The generated image depicts a whole rock face, not a repeating close
      // stone sample. Map it once around the north ridge by world azimuth and
      // elevation; fade at the sector edges into the existing triplanar rock.
      vec2 faceUv=clamp(vec2((mountainAngle-4.30)/.82,1.0-(mountainP.y+9.25)/7.5),vec2(.002),vec2(.998));
      vec3 massifFace=texture2D(uStoneAlbedo,faceUv).rgb;
      mountainScan=mix(mountainScan,massifFace,northFace*uStoneGenerated*.96);
      float mountainLuminance=dot(mountainScan,vec3(.2126,.7152,.0722));
      float mountainBroad=texture(uUnifiedMountainNoise,(mountainP*vec3(2.8,4.6,3.12)+.5)/64.0).g;
      float mountainMineral=.022+.15*sqrt(max(mountainLuminance,0.0));
      vec3 mountainRock=mix(vec3(mountainMineral)*vec3(.90,.94,1.0),mountainScan*vec3(.56,.64,.70),.48)*(.91+mountainBroad*.10);
      mountainRock=mix(mountainRock,mountainScan*vec3(.92,.95,1.0),northFace*uStoneGenerated*.94);
      if(uStoneGenerated<.5)mountainRock=mix(vec3(mountainLuminance),mountainScan,.32)*vec3(.67,.75,.81)*(.78+.22*mountainBroad);
      float mountainFar=smoothstep(32.0,69.0,length(cameraPosition-mountainP));
      mountainRock=mix(mountainRock,vec3(dot(mountainRock,vec3(.2126,.7152,.0722))),mountainFar*.23);
      mountainRock*=mix(1.0,.86+.18*smoothstep(-.65,.62,bedding),northFace);
      mountainRock=mix(mountainRock,mountainRock*vec3(.79,.82,.87),beddingCut*northFace*.32);
      float faceKey=max(0.0,dot(mountainN,normalize(vec3(-2.8,3.1,6.5))));
      // Broad face contrast survives the overcast environment and aerial mix;
      // this is material value, while the native key/shadows still light it.
      float faceValue=.78+.50*smoothstep(.08,.84,faceKey);
      mountainRock*=mix(1.0,faceValue,northFace);
      float mountainSnow=smoothstep(5.15,6.65,vUnifiedMountainRelief)*smoothstep(.64,.90,mountainSlope)*smoothstep(.08,.72,-mountainN.z+mountainN.x*.36)*.50;
      mountainRock=mix(mountainRock,vec3(.45,.52,.57),mountainSnow);
      diffuseColor.rgb=mix(diffuseColor.rgb,mountainRock,mountainCover);
      // Shared ground + environment + key/fire shadows nearly fill WebGL's
      // minimum16 fragment units. Exposed stone keeps colour/normal scans;
      // one conservative analytic roughness frees the unused roughness sampler.
      float mountainRough=.89+.06*mountainBroad;
      roughnessFactor=mix(roughnessFactor,mountainRough,mountainCover);
      vec3 mountainBumped=stoneBump(mountainScanPoint,mountainN,mountainWeights,uStoneGenerated>.5?.22:.29);
      if(abs(mountainBedDet)>.000000001)mountainBumped=normalize(abs(mountainBedDet)*mountainBumped-mountainBedGradient*.72);
      normal=normalize(mix(normal,normalize(mat3(viewMatrix)*mountainBumped),mountainCover));
    }
    #include <lights_physical_fragment>`);
  };
  material.customProgramCacheKey=()=>cacheKey+'|unified-valley-geology-v5-ridge-face';material.needsUpdate=true;
}
