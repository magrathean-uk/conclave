import { applySharedWeatherCompile, createFoliageBinding } from './weather-runtime';
import type { SharedWeatherRuntime } from './weather-runtime';
import { worldTerrainHeight } from './world-vista';
import { createWoodlandGeometry, WOODLAND_FORMS } from './woodland-vegetation';
import type { WoodlandForm } from './woodland-vegetation';
// @ts-expect-error Runtime Three module has no local declarations.
import { Color, DoubleSide, Group, InstancedMesh, Matrix4, MeshDepthMaterial, MeshDistanceMaterial, MeshStandardMaterial, Quaternion, RGBADepthPacking, ShaderChunk, Texture, Vector3 } from 'three';

const MOTION_ENVELOPE=.30,REST_CLEARANCE=8.80,VARIANTS=2;
const sample=(seed:number)=>{const v=Math.sin(seed*127.1+311.7)*43758.5453;return v-Math.floor(v);};
type Placement={x:number;z:number;scale:number;heightScale:number;rotation:Quaternion;burial:number};

/** Six ecological forms in irregular mixed-age colonies. All roots use the shared terrain. */
export function createVistaUnderstory(weather:SharedWeatherRuntime,leafAtlas?:Texture):{root:Group;disposeShadowMaterials:()=>void;state:()=>Record<string,unknown>} {
  const root=new Group();root.name='Mixed fern shrub sedge sapling moss and fallen twig woodland';
  const geometries=WOODLAND_FORMS.flatMap(form=>Array.from({length:VARIANTS},(_,variant)=>createWoodlandGeometry(form,variant)));
  const buckets:Placement[][]=Array.from({length:WOODLAND_FORMS.length*VARIANTS*2},()=>[]);
  const formCounts:Record<string,number>={};
  const shadows:Array<{dispose:()=>void}>=[];
  let minimumRestPlantRadius=Infinity,maximumRootRadius=0,adjustments=0,triangles=0,corridorSkips=0;
  const sectorCounts=Array.from({length:8},()=>0),depthCounts={transition:0,middle:0,deep:0};
  const matrix=new Matrix4(),axis=new Vector3(0,1,0);
  const add=(form:WoodlandForm,variant:number,x:number,z:number,scale:number,heightScale:number,angle:number)=>{
    const kind=WOODLAND_FORMS.indexOf(form),geometry=geometries[kind*VARIANTS+variant];
    const rotation=new Quaternion(),burial=form==='moss'?.006:form==='deadwood'?.015:.012;
    const compose=()=>{
      // Low colonies follow the slope; only woody regeneration stays upright.
      const grounding=form!=='sapling'&&form!=='sedge';
      if(grounding){
        const step=.20,dx=(worldTerrainHeight(x+step,z)-worldTerrainHeight(x-step,z))/(step*2),dz=(worldTerrainHeight(x,z+step)-worldTerrainHeight(x,z-step))/(step*2);
        rotation.setFromUnitVectors(axis,new Vector3(-dx,1,-dz).normalize());
        rotation.multiply(new Quaternion().setFromAxisAngle(axis,angle));
      }else rotation.setFromAxisAngle(axis,angle);
      matrix.compose(new Vector3(x,0,z),rotation,new Vector3(scale,heightScale,scale));
      return geometry.boundingBox.clone().applyMatrix4(matrix);
    };
    const minimum=()=>{const b=compose(),nearX=Math.max(b.min.x,Math.min(0,b.max.x)),nearZ=Math.max(b.min.z,Math.min(-.30,b.max.z));return Math.hypot(nearX,nearZ+.30);};
    const before=minimum();
    for(let fit=0;fit<8&&minimum()<REST_CLEARANCE;fit++){
      const r=Math.hypot(x,z+.30),shift=REST_CLEARANCE-minimum()+.035;x+=x/r*shift;z+=(z+.30)/r*shift;
    }
    const footprint=compose().expandByScalar(MOTION_ENVELOPE);
    // Include full rotated footprint plus maximum wind, rather than only the root.
    if(footprint.min.z<-7&&footprint.min.x<6&&footprint.max.x>-6){corridorSkips++;return;}
    if(before<REST_CLEARANCE)adjustments++;
    minimumRestPlantRadius=Math.min(minimumRestPlantRadius,minimum());
    const radius=Math.hypot(x,z);maximumRootRadius=Math.max(maximumRootRadius,radius);
    const sector=Math.floor(((Math.atan2(z,x)+Math.PI*2)%(Math.PI*2))/(Math.PI/4));sectorCounts[sector]++;
    depthCounts[radius<15?'transition':radius<28?'middle':'deep']++;
    buckets[(kind*VARIANTS+variant)*2+(x<0?0:1)].push({x,z,scale,heightScale,rotation:rotation.clone(),burial});
    formCounts[form]=(formCounts[form]||0)+1;triangles+=geometry.attributes.position.count/3;
  };
  const communities:WoodlandForm[][]=[['fern','fern','moss','broadleaf','moss','deadwood'],['broadleaf','broadleaf','sapling','moss','fern','moss'],['sedge','sedge','sedge','deadwood','moss','broadleaf'],['fern','broadleaf','moss','sapling','moss','fern'],['broadleaf','sedge','moss','deadwood','fern','moss']];
  const rearCommunities:WoodlandForm[][]=[['fern','fern','moss','moss','fern','deadwood'],['fern','broadleaf','moss','fern','moss','moss'],['moss','fern','moss','deadwood','fern','moss'],['fern','moss','fern','broadleaf','moss','fern'],['fern','moss','moss','deadwood','fern','moss']];
  // Interleaved depth populations overlap substantially; irregular elongated colonies
  // and small satellites soften the photographed clearing band without a planted ring.
  for(let patch=0;patch<116;patch++){
    const depth=patch%3,bearing=patch*2.399963+.42*(sample(patch+3)-.5);
    const radius=depth===0?9.7+sample(patch+41)*8.0:depth===1?14+sample(patch+72)*16:24+sample(patch+99)*20;
    const cx=Math.cos(bearing)*radius,cz=Math.sin(bearing)*radius,habitat=patch%5,members=4+Math.floor(sample(patch+141)*3);
    const orientation=sample(patch+174)*Math.PI*2,elongation=.65+sample(patch+181)*1.6;
    for(let member=0;member<members;member++){
      const form=(cz>0?rearCommunities:communities)[habitat][member],phase=member*2.399963+patch*.83,spread=.38+sample(patch*7+member+207)*1.5;
      const along=Math.cos(phase)*spread*elongation,across=Math.sin(phase)*spread*.70;
      const age=.42+sample(patch*13+member+263)*.78;
      const scale=form==='moss'?.88+age*.65:form==='deadwood'?.60+age*.65:form==='fern'&&cz>0?.90+age*.75:age;
      const heightScale=form==='sapling'?.62+age*.59:form==='moss'?.58+age*.18:.53+age*.58;
      add(form,(patch+member)%VARIANTS,cx+Math.cos(orientation)*along-Math.sin(orientation)*across,cz+Math.sin(orientation)*along+Math.cos(orientation)*across,scale,heightScale,phase+orientation);
    }
    // Small outliers bridge nearby colonies, rather than terminating every patch cleanly.
    const satellite=cz>0||patch%3!==0?'moss':'sedge',offset=2.0+sample(patch+318)*1.5;
    add(satellite,patch%VARIANTS,cx+Math.cos(orientation)*offset,cz+Math.sin(orientation)*offset,.48+sample(patch+341)*.60,.54+sample(patch+354)*.35,orientation);
  }
  // Rear slope cover must have visible AREA, not just counted tiny plants. Broad low
  // fronds and creeping-leaf satellites overlap between the clearing edge and pines.
  for(let patch=0;patch<68;patch++){
    const bearing=(patch+.5)/68*Math.PI+.10*(sample(patch+407)-.5),radius=11.7+sample(patch+429)*22;
    const cx=Math.cos(bearing)*radius,cz=Math.sin(bearing)*radius,orientation=sample(patch+451)*Math.PI*2;
    for(let member=0;member<9;member++){
      const form:WoodlandForm=member<4?'fern':'moss',phase=member*2.399963+patch*.31;
      const spread=.50+Math.sqrt(member/9)*(1.5+sample(patch+member+476)),along=Math.cos(phase)*spread*1.30,across=Math.sin(phase)*spread*.76;
      const x=cx+Math.cos(orientation)*along-Math.sin(orientation)*across,z=cz+Math.sin(orientation)*along+Math.cos(orientation)*across;
      const scale=form==='fern'?1.25+sample(patch*9+member+503)*.65:1.35+sample(patch*9+member+547)*.85;
      add(form,(patch+member)%VARIANTS,x,z,scale,form==='fern'?.60+sample(patch+member+578)*.32:.76+sample(patch+member+591)*.20,phase+orientation);
    }
    if(patch%5===0)add('deadwood',patch%VARIANTS,cx+.9,cz+.7,.90,.68,orientation);
  }
  for(let kind=0;kind<WOODLAND_FORMS.length;kind++){
    const form=WOODLAND_FORMS[kind],staticForm=form==='moss'||form==='deadwood';
    for(let variant=0;variant<VARIANTS;variant++){
    const geometry=geometries[kind*VARIANTS+variant];
    const binding=createFoliageBinding(weather,form==='sedge'?'grass':'fern',geometry.boundingBox.min.y,geometry.boundingBox.max.y-geometry.boundingBox.min.y,`mixed-woodland-${form}-${variant}`);
    binding.uniforms.uSharedRootLock.value=form==='sapling'?.20:.12;
    for(const key of ['uSharedAmbientSwayM','uSharedAmbientFlutterM','uSharedGustSwayM','uSharedGustFlutterM'])binding.uniforms[key].value*=staticForm?0:form==='sapling'?.65:.8;
    const material=new MeshStandardMaterial({vertexColors:true,color:'#e8e8d9',roughness:form==='deadwood'?.94:.81,metalness:0,side:DoubleSide,map:leafAtlas||null});
    material.onBeforeCompile=(shader:{uniforms:Record<string,unknown>;vertexShader:string;fragmentShader:string})=>{
      applySharedWeatherCompile(shader,binding);
      shader.vertexShader='attribute float botanicalPigment; varying float vBotanicalPigment; varying float vWoodlandHeight;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvBotanicalPigment=botanicalPigment;\nvWoodlandHeight=clamp((position.y-uSharedMinY)/uSharedHeight,0.0,1.0);');
      shader.fragmentShader='varying float vBotanicalPigment; varying float vWoodlandHeight;\n'+shader.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\ndiffuseColor.rgb*=mix(.73,1.0,smoothstep(0.0,.32,vWoodlandHeight));');
      if(!staticForm){
        const direct='RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
        shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_begin>',ShaderChunk.lights_fragment_begin.replaceAll(direct,direct+'\nreflectedLight.directDiffuse+=directLight.color*diffuseColor.rgb*pow(max(0.0,dot(-geometryNormal,directLight.direction)),1.4)*.12*vBotanicalPigment;'));
      }
      if(leafAtlas){
        shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>','vec4 botanicalColour=texture2D(map,vMapUv); diffuseColor.rgb*=mix(vec3(1.0),botanicalColour.rgb,botanicalColour.a*vBotanicalPigment);');
      }
    };
    material.customProgramCacheKey=()=>`solid-woodland-${form}-pigment-${!!leafAtlas}-v3`;
    const depth=new MeshDepthMaterial({depthPacking:RGBADepthPacking,side:DoubleSide}),distance=new MeshDistanceMaterial({side:DoubleSide});
    shadows.push(depth,distance);
    for(const shadow of [depth,distance]){shadow.onBeforeCompile=(shader:{uniforms:Record<string,unknown>;vertexShader:string})=>applySharedWeatherCompile(shader,binding);shadow.customProgramCacheKey=()=>`solid-woodland-${form}-shadow-v3`;}
    for(let half=0;half<2;half++){
      const placements=buckets[(kind*VARIANTS+variant)*2+half];if(!placements.length)continue;
      const batch=new InstancedMesh(geometry,material,placements.length);
      placements.forEach((p,i)=>{
        matrix.compose(new Vector3(p.x,worldTerrainHeight(p.x,p.z)-p.burial,p.z),p.rotation,new Vector3(p.scale,p.heightScale,p.scale));batch.setMatrixAt(i,matrix);
        batch.setColorAt(i,new Color().setRGB(.80+.16*Math.sin(i*1.3+kind)**2,.83+.15*Math.sin(i*.9+kind)**2,.74+.19*Math.sin(i*1.7)**2));
      });
      batch.instanceMatrix.needsUpdate=true;batch.instanceColor.needsUpdate=true;batch.computeBoundingSphere();batch.boundingSphere.radius+=MOTION_ENVELOPE;batch.computeBoundingBox();batch.boundingBox.expandByScalar(MOTION_ENVELOPE);
      batch.name=`Cupped ${form} growth ${variant+1} colonies ${half===0?'west':'east'}`;batch.castShadow=form!=='moss';batch.receiveShadow=true;batch.customDepthMaterial=depth;batch.customDistanceMaterial=distance;
      batch.userData.woodlandVariant=variant;batch.userData.woodlandForm=form;batch.userData.woodlandMotionEnvelopeM=MOTION_ENVELOPE;root.add(batch);
    }
    }
  }
  return {root,disposeShadowMaterials:()=>shadows.forEach(shadow=>shadow.dispose()),state:()=>({geometricUnderstoryArrangement:'116 mixed colonies plus 68 broad overlapping low fern/creeping-leaf rear communities across 10–44m depths; rear woody/sedge dominance removed; wind-inclusive north vista corridor clear',geometricUnderstorySectorCounts:sectorCounts,geometricUnderstoryDepthCounts:depthCounts,geometricUnderstoryMaximumRootRadiusM:maximumRootRadius,geometricUnderstoryCorridorSkips:corridorSkips,geometricUnderstoryGrowthVariants:VARIANTS,geometricUnderstoryForms:formCounts,geometricUnderstoryMinimumRestRadiusM:minimumRestPlantRadius,geometricUnderstoryMotionEnvelopeM:MOTION_ENVELOPE,geometricUnderstoryCameraClearanceM:minimumRestPlantRadius-MOTION_ENVELOPE,geometricUnderstoryRadiusAdjustments:adjustments,geometricUnderstoryShrubs:Object.values(formCounts).reduce((a,b)=>a+b,0),geometricUnderstoryTriangles:triangles,geometricUnderstoryDrawCalls:root.children.length,geometricUnderstoryMaterial:leafAtlas?'retained generated 2x2 pigment atlas on cupped geometric foliage; alpha blends pigment only; subtle shadowed thin-leaf transmission':'cupped geometric foliage; optional generated pigment atlas awaiting integration',geometricUnderstoryMotion:'shared 120 second world field; locked roots; matching depth and distance shadows; static moss/deadwood',geometricUnderstoryLeafForm:WOODLAND_FORMS.join(', ')})};
}
