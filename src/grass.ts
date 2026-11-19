import { BALANCED_RENDERING, QHD_RENDERING, WORLD_ANISOTROPY } from './render-quality';
import { applySharedWeatherCompile, createFoliageBinding } from './weather-runtime';
import type { SharedWeatherRuntime } from './weather-runtime';
import { captureGrassCullState, grassAggregateUsesWhole, grassCullEnabled as shouldCullGrass, grassMaterialForDistance, grassVisibleBatchSourceCount, setGrassCullFrustum, updateGrassCullVisibility } from './grass-culling';
import type { GrassCullState } from './grass-culling';
// @ts-expect-error Runtime Three module has no local declarations.
import { Color, DoubleSide, MeshDepthMaterial, MeshDistanceMaterial, RGBADepthPacking, Group, InstancedMesh, Frustum, Matrix4, Mesh, MeshLambertMaterial, MeshStandardMaterial, Object3D, ShaderChunk, SRGBColorSpace, Texture, Vector2, Vector3 } from 'three';
import { worldTerrainHeight } from './world-vista';

/** Five photographed, curved grass plants with native 4K surface maps. */
export function createGrass(source: Group, alpha: Texture, dry: Texture | null, fern=false, weather?: SharedWeatherRuntime): {root: Group; update: (time:number,camera?:Object3D)=>void; dispose:()=>void; keepVisible:(isVisible:(center:Vector3,radius:number)=>boolean)=>void} {
  const grassCullEnabled=shouldCullGrass(window.location.search,QHD_RENDERING)&&!fern;
  const root=new Group();root.name=fern?'Scanned fern fronds':'Textured woodland grasses: five growth forms in uneven patches';
  const geometries=new Set<{dispose:()=>void}>(),materials=new Set<MeshStandardMaterial>(),textures=new Set<Texture>(dry?[alpha,dry]:[alpha]);
  const instances:InstancedMesh[]=[];
  const levels=new Map<InstancedMesh,{near:MeshStandardMaterial;far:MeshLambertMaterial}>();
  const grassCullStates=new Map<InstancedMesh,GrassCullState>();
  const cameraPosition=new Vector3(),batchCenter=new Vector3(),frustum=new Frustum(),viewProjection=new Matrix4(),cameraWorldInverse=new Matrix4();
  const aggregates:Array<{whole:InstancedMesh;batches:InstancedMesh[];sourceCount:number}>=[];
  const shadowMaterials:Array<MeshDepthMaterial|MeshDistanceMaterial>=[];
  const clock={value:0};let seed=902710,partitioned=false;
  const random=():number=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  alpha.flipY=false;alpha.anisotropy=WORLD_ANISOTROPY;if(dry){dry.flipY=false;dry.anisotropy=WORLD_ANISOTROPY;dry.colorSpace=SRGBColorSpace;}
  const sourceMeshes:Mesh[]=[];
  source.traverse((o:Object3D)=>{const m=o as Mesh;if(m.isMesh)sourceMeshes.push(m);});
  for(const [variant,plant] of sourceMeshes.entries()){
    const geometry=plant.geometry;geometry.computeBoundingBox();
    const bounds=geometry.boundingBox,height=bounds.max.y-bounds.min.y;
    geometry.translate(-(bounds.min.x+bounds.max.x)*.5,-bounds.min.y,-(bounds.min.z+bounds.max.z)*.5);
    geometries.add(geometry);
    const weatherBinding=weather?createFoliageBinding(weather,fern?"fern":"grass",0,height,`retained-${fern?"fern":"grass"}-${variant}`):undefined;
    const material=(plant.material as MeshStandardMaterial).clone();materials.add(material);
    material.name='4K photographed grass with root shading and thin-leaf light';
    material.transparent=false;material.depthWrite=true;material.alphaMap=alpha;material.alphaTest=.42;material.alphaToCoverage=true;
    material.aoMap=material.roughnessMap;material.aoMapIntensity=.8;
    material.side=DoubleSide;material.color.set(fern?'#a7b49b':'#d1d4bd');material.roughness=.88;material.metalness=0;material.normalScale=new Vector2(.45,.45);
    for(const value of Object.values(material))if(value instanceof Texture){(value as {anisotropy:number}).anisotropy=WORLD_ANISOTROPY;textures.add(value);}
    const farBinding=weatherBinding?{...weatherBinding,displacement:weatherBinding.displacement
      .replace(/float sharedWave=.*?;/,'float sharedWave=sin(sharedPhase+6.283185307179586*uSharedBroadCycles*sharedTime/120.0);')
      .replace(/float sharedFlutter=.*?;/,'float sharedFlutter=0.0;')}:undefined;
    const compileGrass=(shader:{uniforms:Record<string,unknown>;vertexShader:string;fragmentShader:string},far=false)=>{
      shader.uniforms.uGrassTime=clock;shader.uniforms.uDryGrass={value:dry??material.map};shader.uniforms.uGrassHeight={value:height};
      shader.vertexShader=`uniform float uGrassTime;uniform float uGrassHeight;varying float vGrassHeight;varying float vGrassDry;\n${shader.vertexShader}`
        .replace('#include <begin_vertex>',`#include <begin_vertex>
          vec3 grassBase=(modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.)).xyz;
          float bladeHeight=clamp(position.y/uGrassHeight,0.,1.);
          vGrassHeight=bladeHeight;
          vGrassDry=.04+.14*(.5+.5*sin(grassBase.x*.83+grassBase.z*1.34));
          float gust=sin(uGrassTime*.83+grassBase.x*.59+grassBase.z*.44);
          float flutter=sin(uGrassTime*2.05+grassBase.x*2.3+position.y*13.);
          transformed.x+=bladeHeight*bladeHeight*(gust*.011+flutter*.003);
          transformed.z+=bladeHeight*bladeHeight*cos(uGrassTime*.65+grassBase.z*.79)*.008;
        `);
      if(weatherBinding){
        shader.vertexShader=shader.vertexShader.replace(`          float gust=sin(uGrassTime*.83+grassBase.x*.59+grassBase.z*.44);
          float flutter=sin(uGrassTime*2.05+grassBase.x*2.3+position.y*13.);
          transformed.x+=bladeHeight*bladeHeight*(gust*.011+flutter*.003);
          transformed.z+=bladeHeight*bladeHeight*cos(uGrassTime*.65+grassBase.z*.79)*.008;`, "");
        applySharedWeatherCompile(shader,far?farBinding!:weatherBinding);
      }
      shader.fragmentShader=`uniform sampler2D uDryGrass;varying float vGrassHeight;varying float vGrassDry;\n${shader.fragmentShader}`
        .replace('#include <map_fragment>',`#include <map_fragment>
          diffuseColor.rgb=mix(diffuseColor.rgb,texture2D(uDryGrass,vMapUv).rgb*diffuse,vGrassDry);
          diffuseColor.rgb*=mix(.40,1.,smoothstep(0.,.38,vGrassHeight));
        `);
      // Light through a thin blade is driven by the actual shadowed light colour.
      const direct='RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
      if(!far)shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_begin>',ShaderChunk.lights_fragment_begin.replaceAll(direct,direct+`\nreflectedLight.directDiffuse+=directLight.color*diffuseColor.rgb*pow(max(0.,dot(-geometryNormal,directLight.direction)),1.4)*.16;`));
    };
    material.onBeforeCompile=(shader:any)=>compileGrass(shader);
    const farMaterial=BALANCED_RENDERING?new MeshLambertMaterial({map:material.map,alphaMap:alpha,alphaTest:material.alphaTest,alphaToCoverage:true,side:DoubleSide,color:material.color.clone(),aoMap:material.aoMap,aoMapIntensity:material.aoMapIntensity}):null;
    if(farMaterial){materials.add(farMaterial);farMaterial.onBeforeCompile=(shader:any)=>compileGrass(shader,true);farMaterial.customProgramCacheKey=()=>`grass-balanced-far-v1-${fern}-${variant}`;}
    material.customProgramCacheKey=()=>`grass-v9-${fern}-${variant}-${weather?"shared-v4":"original"}`;
    const count=fern?42:1200,mesh=new InstancedMesh(geometry,material,count),matrix=new Matrix4();
    if(farMaterial)levels.set(mesh,{near:material,far:farMaterial});
    if(weatherBinding){
      const alphaOptions={map:material.map,alphaMap:material.alphaMap,alphaTest:material.alphaTest,side:material.side};
      const depth=new MeshDepthMaterial({...alphaOptions,depthPacking:RGBADepthPacking});
      const distance=new MeshDistanceMaterial(alphaOptions);
      for(const shadow of [depth,distance]){
        shadow.onBeforeCompile=(shader:any)=>applySharedWeatherCompile(shader,weatherBinding);
        shadow.customProgramCacheKey=()=>`grass-shared-v4-shadow-${fern}-${variant}`;
        shadowMaterials.push(shadow);
      }
      mesh.customDepthMaterial=depth;mesh.customDistanceMaterial=distance;
      mesh.frustumCulled=false; // retained instance matrices/counts; conservative moving bounds
    }
    // Source dimensions also bound plants along the low orbit-camera corridor.
    const footprint=Math.hypot(bounds.max.x-bounds.min.x,bounds.max.z-bounds.min.z)*.5;
    let placed=0;
    for(let i=0;i<count;i++){
      let x=0,z=0,inner=false,transition=0,accepted=false;
      for(let attempt=0;attempt<200;attempt++){
        // The same bounded instance budget now extends through every quadrant.
        // A small foreground preference retains the original wide composition.
        x=random()*14.8-7.4;z=random()*12.2-7.4;
        if(i<count*.30){x=random()*14.8-7.4;z=3.5+random()*8.5;}
        else if(i<count*.44){x=random()*11.6-5.8;z=1.3+random()*3.5;}
        const radius=Math.hypot(x,z);
        if(radius<1.35)continue;
        if([[-2.25,.45],[-1.45,-1.55],[0,-2.1],[1.45,-1.55],[2.25,.45]].some(([a,b])=>Math.hypot(x-a,z-b)<.46))continue;
        // Signed distance to the retained actor region, rounded at its corners.
        const qx=Math.abs(x)-2.85,qz=Math.abs(z+.6)-2.2;
        const stageDistance=Math.hypot(Math.max(qx,0),Math.max(qz,0))+Math.min(Math.max(qx,qz),0);
        inner=stageDistance<0;
        const edge=.16*Math.sin(x*2.1+z*.73)+.11*Math.cos(z*2.6-x*.65);
        const t=Math.max(0,Math.min(1,(stageDistance+edge+.15)/1.6));
        transition=t*t*(3-2*t);
        if(inner&&(fern||random()<.96))continue;
        if(fern&&(stageDistance<.15||radius<2.7))continue;
        const broad=.5+.5*Math.sin(x*.77+Math.sin(z*.58)*1.4)*Math.cos(z*.69-x*.23);
        const small=.5+.5*Math.sin(x*2.37+z*.41)*Math.cos(z*1.81-x*.56);
        const patch=(fern?.18:.30)+broad*(fern?.54:.48)+small*.14;
        // Ragged rear tongues overlap the near bed and reach outer understory.
        const rearLimit=9.9+1.15*Math.sin(x*.69+.4)+.55*Math.cos(x*1.73);
        const outer=Math.max(0,Math.min(1,Math.min(7.4-Math.abs(x),z+7.4,rearLimit-z)/1.7));
        const density=patch*(inner?.055:.16+.84*transition)*outer;
        if(random()>density)continue;
        accepted=true;break;
      }
      // Rejection exhaustion must not place a clump inside a protected area.
      if(!accepted)continue;
      const age=.5+.5*Math.sin(x*.91+z*1.21+variant*.8);
      let scale=(fern?.48+random()*.56:.46+random()*.92)*(inner?.22:.48+.52*transition)*(.88+age*.12),rotation=random()*Math.PI*2;
      // Include horizontal plant extent and wind in the camera-radius test.
      // Height caps are derived from each actual photographed source geometry.
      const radius=Math.hypot(x,z),reach=footprint*scale*1.4+.3;
      if(radius+reach>7.4&&radius-reach<9.4)scale=Math.min(scale,(fern?.38:.20)/Math.max(height*1.1,.001));
      matrix.makeRotationY(rotation);matrix.scale(new Vector3(scale*(.95+random()*.45),scale*(.78+random()*.32),scale*1.15));
      matrix.setPosition(x,worldTerrainHeight(x,z)-.004,z);mesh.setMatrixAt(placed,matrix);
      mesh.setColorAt(placed,new Color().setRGB(.76+random()*.18,.80+random()*.17,.70+random()*.18));
      placed++;
    }
    mesh.count=placed;
    if(grassCullEnabled){geometry.computeBoundingSphere();grassCullStates.set(mesh,captureGrassCullState(mesh));mesh.frustumCulled=false;}
    mesh.name=`Photographed ${fern?"fern":"grass"} variant ${variant+1}, ${placed} irregular clumps`;mesh.receiveShadow=true;mesh.castShadow=fern;
    mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;root.add(mesh);instances.push(mesh);
  }
  // Original materials are no longer referenced; the clones share their textures.
  const originals=new Set<MeshStandardMaterial>();sourceMeshes.forEach(m=>originals.add(m.material));originals.forEach(m=>m.dispose());
  // Keep the caller's retained viewing region; movable orbit cameras retain all
  // clumps and use per-frame spatial frustum culling in Balanced mode.
  // Per-clump colour and wind come from position, so order is free. Ferns cast
  // shadows away from the camera, so they keep a wider margin for shadows entering view.
  const keepVisible=(isVisible:(center:Vector3,radius:number)=>boolean):void=>{
    if(BALANCED_RENDERING&&partitioned)return;
    root.updateMatrixWorld(true);
    const local=new Matrix4(),world=new Matrix4(),colour=new Color(),center=new Vector3();
    for(const mesh of [...instances]){
      const geometry=mesh.geometry;if(!geometry.boundingSphere)geometry.computeBoundingSphere();
      const sphere=geometry.boundingSphere,kept:Array<[Matrix4,Color|null]>=[];
      const cullState=grassCullEnabled?grassCullStates.get(mesh):undefined;
      if(cullState){
        for(let i=0;i<cullState.sourceCount;i++){
          local.fromArray(cullState.matrices,i*16);
          const tint=cullState.colours?colour.fromArray(cullState.colours,i*3).clone():null;
          kept.push([local.clone(),tint]);
        }
      }else{
        for(let i=0;i<mesh.count;i++){
          mesh.getMatrixAt(i,local);world.multiplyMatrices(mesh.matrixWorld,local);
          center.copy(sphere.center).applyMatrix4(world);
          // 0.3 m covers the largest wind sway of a blade tip.
          if(isVisible(center,sphere.radius*world.getMaxScaleOnAxis()+(fern?1.5:.3)))kept.push([local.clone(),mesh.instanceColor?(mesh.getColorAt(i,colour),colour.clone()):null]);
        }
      }
      kept.forEach(([matrix,tint],i)=>{mesh.setMatrixAt(i,matrix);if(tint)mesh.setColorAt(i,tint);});
      mesh.count=kept.length;mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
      if(BALANCED_RENDERING){
        // Partition the already retained clumps, preserving every transform and tint.
        // Rear tongues share the last near-row cells: retained transforms and
        // computed bounds cover them without increasing the 30-cell draw ceiling.
        const cells=new Map<string,Array<[Matrix4,Color|null]>>();
        for(const entry of kept){const e=entry[0].elements,key=`${Math.floor(e[12]/2.5)}:${Math.min(1,Math.floor(e[14]/2.5))}`;const cell=cells.get(key)??[];cell.push(entry);cells.set(key,cell);}
        const level=levels.get(mesh)!,batches:InstancedMesh[]=[];
        for(const [key,cell] of cells){
          const batch=new InstancedMesh(geometry,level.near,cell.length);batch.name=`${mesh.name}, spatial cell ${key}`;
          batch.castShadow=mesh.castShadow;batch.receiveShadow=true;batch.customDepthMaterial=mesh.customDepthMaterial;batch.customDistanceMaterial=mesh.customDistanceMaterial;
          cell.forEach(([matrix,tint],i)=>{batch.setMatrixAt(i,matrix);if(tint)batch.setColorAt(i,tint);});
          batch.computeBoundingSphere();batch.boundingSphere.radius+=fern?1.5:.3;batch.frustumCulled=!grassCullEnabled;
          if(grassCullEnabled)grassCullStates.set(batch,captureGrassCullState(batch));
          root.add(batch);instances.push(batch);levels.set(batch,level);batches.push(batch);
        }
        // Keep the original merged draw when a view sees most cells. This avoids
        // adding dozens of draws to the wide scene camera with no triangle saving.
        // Merged wide draws intentionally retain near lighting/full wind and fern
        // shadows; distance material/shadow reductions apply to spatial batches.
        levels.delete(mesh);aggregates.push({whole:mesh,batches,sourceCount:kept.length});
      }
    }
    partitioned=BALANCED_RENDERING;
  };
  return {root,keepVisible,update:(time:number,camera?:Object3D)=>{
    clock.value=Math.max(0,time);
    if(BALANCED_RENDERING&&camera){camera.getWorldPosition(cameraPosition);root.updateWorldMatrix(true,false);for(const [mesh,level] of levels){
      const sphere=mesh.boundingSphere;if(!sphere)continue;
      batchCenter.copy(sphere.center).applyMatrix4(mesh.matrixWorld);
      const nearest=cameraPosition.distanceTo(batchCenter)-sphere.radius*mesh.matrixWorld.getMaxScaleOnAxis();
      mesh.material=grassMaterialForDistance(nearest,fern?8:7,level.near,level.far);mesh.castShadow=fern&&nearest<=8;
    }
    const view=camera as Object3D & {projectionMatrix:Matrix4;matrixWorldInverse:Matrix4};
    if(grassCullEnabled){
      if(setGrassCullFrustum(frustum,viewProjection,cameraWorldInverse,camera))for(const [mesh,state] of grassCullStates)updateGrassCullVisibility(mesh,state,frustum,.3);
    }else frustum.setFromProjectionMatrix(viewProjection.multiplyMatrices(view.projectionMatrix,view.matrixWorldInverse));
    for(const {whole,batches,sourceCount} of aggregates){
      let visibleCount=0;for(const batch of batches){batch.updateWorldMatrix(true,false);const state=grassCullStates.get(batch);visibleCount+=state?grassVisibleBatchSourceCount(state,frustum):frustum.intersectsObject(batch)?batch.count:0;}
      const merged=grassAggregateUsesWhole(visibleCount,sourceCount);whole.visible=merged;for(const batch of batches)batch.visible=!merged;
    }
    }
  },dispose:()=>{shadowMaterials.forEach(m=>m.dispose());instances.forEach(m=>m.dispose());geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());textures.forEach(t=>t.dispose());root.clear();}};
}
