import { applyRetainedPineCutouts, CONIFER_WIND_ENVELOPE_M, RETAINED_PINE_GROWTH_FORMS, installTreeWind } from './tree-wind';
import { makeIndexLod } from './index-lod';
import { worldTerrainHeight } from './world-vista';
import { createVistaUnderstory } from './world-vista-understory';
import type { SharedWeatherRuntime } from './weather-runtime';
import { CameraFrustumCache, ConservativeInstanceCuller } from './conifer-frustum-culling';
// @ts-expect-error Runtime Three module has no local declarations.
import { Box3, Color, Group, InstancedMesh, Matrix4, Mesh, MeshLambertMaterial, Object3D, Quaternion, Texture, Vector3, type Camera } from 'three';

/** Restore a cheap leaf response in the retained distant-tree shader.
 * One additional sine uses local rest coordinates and the existing rooted
 * shared field; no tree/instance transforms or per-frame buffers are changed.
 * Existing conifer wind bounds already cover the full flutter amplitude.
 */
export function enableVistaNeedleFlutter(root:Object3D):void {
  root.traverse((object:Object3D)=>{
    const mesh=object as Mesh;if(!mesh.isMesh)return;
    const materials=[...(Array.isArray(mesh.material)?mesh.material:[mesh.material]),mesh.customDepthMaterial,mesh.customDistanceMaterial].filter(Boolean);
    for(const material of materials){
      const previousCompile=material.onBeforeCompile,previousKey=material.customProgramCacheKey.bind(material);
      material.onBeforeCompile=(shader:{uniforms:Record<string,unknown>;vertexShader:string},renderer:unknown)=>{
        previousCompile.call(material,shader,renderer);
        const quiet='float sharedFlutter=0.0;';
        if(!shader.vertexShader.includes(quiet))throw new Error('Vista needle flutter requires the retained distant shared-wind shader');
        shader.vertexShader=shader.vertexShader.replace(quiet,`float sharedFlutter=sin(sharedPhase+position.y*3.1+position.x*.91+position.z*1.13+6.283185307179586*uSharedFlutterCycles*sharedTime/120.0)*(uSharedAmbientFlutterM*sharedAmbientEnergy+uSharedGustFlutterM*sharedField.z)*.60;`);
      };
      material.customProgramCacheKey=()=>`${previousKey()}|vista-cheap-needle-flutter-v1`;
    }
  });
}

/** Staggered forest depths and overlapping rear crown clumps in the same spatial batches. */
export function createSurroundingEnvironment(source:Object3D,weather:SharedWeatherRuntime,time:{value:number},distantLists:Uint32Array[]|null,groundMap?:Texture,leafAtlas?:Texture,qhdMiddleLists?:Uint32Array[]|null,qhdFarLists?:Uint32Array[]|null):{root:Group;updateCamera:(camera:Camera)=>void;disposeWind:()=>void;state:()=>Record<string,unknown>} {
  const root=new Group();root.name='World anchored layered forest and continuous understory';
  const understory=createVistaUnderstory(weather,leafAtlas);root.add(understory.root);
  const template=source.clone(true);template.position.set(0,0,0);template.quaternion.identity();template.scale.setScalar(1);template.updateMatrixWorld(true);
  const needleMaterialCount=applyRetainedPineCutouts(template);
  if ((qhdMiddleLists || qhdFarLists) && (!qhdMiddleLists || !qhdFarLists || qhdMiddleLists.length !== 3 || qhdFarLists.length !== 3)) {
    throw new Error('QHD conifer levels need three primitive lists for both distance bands.');
  }
  const bounds=new Box3().setFromObject(template);
  const rootBounds:Array<{box:Box3;matrix:Matrix4}>=[];
  template.traverse((object:Object3D)=>{const mesh=object as Mesh;if(!mesh.isMesh)return;mesh.geometry.computeBoundingBox();rootBounds.push({box:mesh.geometry.boundingBox.clone(),matrix:mesh.matrixWorld.clone()});});
  const sectors:Array<Array<{matrix:Matrix4;layer:number;growth:number}>>=Array.from({length:8},()=>[]);
  const growthCounts=[0,0,0];
  let treeCount=0,minimumRestCanopyRadius=Infinity,canopyRadiusAdjustments=0,rearClumpTrees=0;
  const rearDepthCounts=[0,0],sectorCounts=Array.from({length:8},()=>0);
  for(let layer=0;layer<4;layer++)for(let i=0;i<(layer===3?42:24);i++){
    const rear=layer===3,clump=Math.floor(i/3),member=i%3;
    const originalAngle=rear?Math.PI*.5+(clump/13-.5)*Math.PI*1.10+.065*Math.sin(clump*3.7):(i+(layer%2)*.48)*Math.PI*2/24+.025*Math.sin(i*2.39+layer*1.7);
    // Rear crowns overlap in irregular three-tree clumps, two depths each.
    // Their southern arc never enters the retained north valley opening.
    if(Math.sin(originalAngle)<-.94)continue;
    const northGuard=1-Math.max(0,(-Math.sin(originalAngle)-.78)/.22);
    const angle=rear?originalAngle+(member===2?.35:member===1?1:-1)*(1.65+.45*Math.sin(i*2.1))/(member===2?44:25):originalAngle+(.105*Math.sin(Math.floor(i/3)*4.11+layer*1.7)+.043*Math.sin(i*2.93))*Math.max(0,northGuard);
    const xDirection=Math.cos(angle),zDirection=Math.sin(angle);
    // The modelled chapel and mountain valley remain readable through the
    // north opening, framed by retained live conifers.
    const radius=rear?(member===2?44:25)+2.35*Math.sin(clump*2.19)+.65*Math.sin(i*4.9):[12.5,18.5,25.4][layer]+[1.65,2.70,3.10][layer]*Math.sin(i*1.71+layer)+.47*Math.sin(i*4.9);
    const growth=rear?((clump+member)%3===0?1:2):(Math.floor(i/3)+layer)%3;
    // Reuse retained crown/branch scaffold: slender regeneration, broad mature
    // crowns and short wind-shaped crowns have different full silhouettes.
    const age=rear?(member===2?.86:.55)+.18*(.5+.5*Math.sin(i*2.1+clump*.8)):[.44,.59,.73][layer]+.19*(.5+.5*Math.sin(i*2.1+layer*2.4));
    const form=RETAINED_PINE_GROWTH_FORMS[growth],scale=age*form.height*(rear?(member===2?.96:.84):layer>0&&growth!==0?.91:1),width=age*form.width*(rear?1.18:.86+.16*Math.sin(i*3.73+layer)**2),depth=age*form.depth*(rear?1.12:1);
    let x=xDirection*radius,z=zDirection*radius;
    const rotation=new Quaternion().setFromAxisAngle(new Vector3(0,1,0),i*2.399963+layer*1.8);
    if(growth===2)rotation.multiply(new Quaternion().setFromAxisAngle(new Vector3(0,0,1),.055*Math.sin(i*2.71)));
    const matrix=new Matrix4().compose(new Vector3(x,0,z),rotation,new Vector3(width,scale,depth));
    const ground=()=>{
      matrix.setPosition(x,0,z);
      const minimumY=Math.min(...rootBounds.map(bound=>bound.box.clone().applyMatrix4(new Matrix4().multiplyMatrices(matrix,bound.matrix)).min.y));
      matrix.setPosition(x,worldTerrainHeight(x,z)-minimumY,z);
    };ground();
    const canopyRadius=()=>{const box=bounds.clone().applyMatrix4(matrix),nearX=Math.max(box.min.x,Math.min(0,box.max.x)),nearZ=Math.max(box.min.z,Math.min(-.30,box.max.z));return Math.hypot(nearX,nearZ+.30);};
    const beforeCanopyRadius=canopyRadius();
    for(let fit=0;fit<4&&canopyRadius()<9.10;fit++){
      const r=Math.hypot(x,z+.30),shift=9.10-canopyRadius()+.025;x+=x/r*shift;z+=(z+.30)/r*shift;
      ground();
    }
    // Reject entire crown bounds crossing the vista corridor, including wind.
    const footprint=bounds.clone().applyMatrix4(matrix);
    if(footprint.min.z-CONIFER_WIND_ENVELOPE_M<-9&&footprint.min.x-CONIFER_WIND_ENVELOPE_M<6&&footprint.max.x+CONIFER_WIND_ENVELOPE_M>-6)continue;
    if(beforeCanopyRadius<9.10)canopyRadiusAdjustments++;
    minimumRestCanopyRadius=Math.min(minimumRestCanopyRadius,canopyRadius());
    const sector=Math.floor(((angle%(Math.PI*2)+Math.PI*2)%(Math.PI*2))/(Math.PI/4));
    sectors[sector].push({matrix,layer,growth});growthCounts[growth]++;sectorCounts[sector]++;treeCount++;
    if(rear){rearClumpTrees++;rearDepthCounts[Math.floor(member/2)]++;}
  }
  // One nearest tree per populated sector contributes directional forest contact.
  // All trees keep matching depth/distance materials; deeper trees are omitted
  // from shadow submission to bound cost at eight retained tree instances.
  const shadowPlacements=new Set<Matrix4>();
  for(const sector of sectors){
    const nearest=sector.filter(p=>p.layer===0).sort((a,b)=>Math.hypot(a.matrix.elements[12],a.matrix.elements[14])-Math.hypot(b.matrix.elements[12],b.matrix.elements[14]))[0];
    if(nearest)shadowPlacements.add(nearest.matrix);
  }
  const disposers:Array<()=>void>=[];
  const cullers:ConservativeInstanceCuller[]=[];
  let primitive=0,drawCalls=0,triangles=0,shadowDrawCalls=0,shadowTriangles=0,shadowTrees=0,qhdMiddleTrees=0,qhdFarTrees=0;
  let templateTriangles=0;
  const qhdFrustumCulling=!!qhdMiddleLists&&!!qhdFarLists;
  template.traverse((object:Object3D)=>{
    const mesh=object as Mesh;if(!mesh.isMesh)return;
    templateTriangles+=(mesh.geometry.index?mesh.geometry.index.count:mesh.geometry.attributes.position.count)/3;
    const primitiveIndex=primitive++;
    const geometry=distantLists?makeIndexLod(mesh.geometry,distantLists[primitiveIndex],`Surrounding conifer primitive ${primitiveIndex}`):mesh.geometry;
    const qhdGeometries=qhdMiddleLists&&qhdFarLists?[
      geometry,
      makeIndexLod(mesh.geometry,qhdMiddleLists[primitiveIndex],`QHD middle conifer primitive ${primitiveIndex}`),
      makeIndexLod(mesh.geometry,qhdFarLists[primitiveIndex],`QHD far conifer primitive ${primitiveIndex}`),
    ]:null;
    for(let sector=0;sector<sectors.length;sector++){
      // Keep the clearing trees detailed. Reduce the two receding forest bands
      // while retaining the source leaf cards, trunk surfaces, cutout maps and wind.
      for(const shadowBand of [true,false]){
        const bandPlacements=sectors[sector].filter(p=>shadowPlacements.has(p.matrix)===shadowBand);
        const colourIndices=new Map(bandPlacements.map((placement,index)=>[placement.matrix,index]));
        for(const lodBand of (qhdGeometries?[0,1,2]:[0])){
        const placements=bandPlacements.filter(p=>!qhdGeometries||(p.layer===0?0:p.layer===1?1:2)===lodBand);
        if(!placements.length)continue;
        const drawGeometry=qhdGeometries?.[lodBand]??geometry;
        if(primitiveIndex===0){
          if(lodBand===1)qhdMiddleTrees+=placements.length;
          if(lodBand===2)qhdFarTrees+=placements.length;
        }
      const convert=(material:any)=>{const result=new MeshLambertMaterial({map:material.map,alphaMap:material.alphaMap,alphaTest:material.alphaTest,side:material.side,color:material.color.clone(),aoMap:material.aoMap,aoMapIntensity:material.aoMapIntensity});result.name=material.name;return result;};
      const materials=Array.isArray(mesh.material)?mesh.material.map(convert):[convert(mesh.material)];
      const trees=new InstancedMesh(drawGeometry,Array.isArray(mesh.material)?materials:materials[0],placements.length);
      trees.name=`Surrounding forest sector ${sector+1} ${shadowBand?'near shadow depth':'far depth'} primitive ${primitiveIndex}, lod ${lodBand}`;trees.castShadow=shadowBand;trees.receiveShadow=shadowBand;
      for(let i=0;i<placements.length;i++){
        trees.setMatrixAt(i,new Matrix4().multiplyMatrices(placements[i].matrix,mesh.matrixWorld));
        // Subtle depth separation without another material or texture upload.
        const p=placements[i],pigment=[1.0,.94,.88][p.growth],ageTone=.035*Math.sin((colourIndices.get(p.matrix)??i)*2.71+sector);
        trees.setColorAt(i,new Color().setRGB((.76+p.layer*.08+ageTone)*pigment,(.81+p.layer*.07+ageTone)*pigment,(.83+p.layer*.075)*pigment));
      }
      trees.instanceMatrix.needsUpdate=true;trees.instanceColor.needsUpdate=true;root.add(trees);
      disposers.push(installTreeWind(trees,time,5.7+primitive+sector*.83,'conifer',.20,weather,true));
      enableVistaNeedleFlutter(trees);
      materials.forEach((material:any)=>material.dispose());
      // Union every transformed instance AFTER wind installation, then expand
      // in world metres. Spatial sectors let unseen forest batches be culled.
      trees.boundingSphere=null;trees.computeBoundingSphere();trees.boundingSphere.radius+=CONIFER_WIND_ENVELOPE_M;
      trees.boundingBox=null;trees.computeBoundingBox();trees.boundingBox.expandByScalar(CONIFER_WIND_ENVELOPE_M);
      if(qhdGeometries&&!shadowBand){
        const windBounds=placements.map(placement=>bounds.clone().applyMatrix4(placement.matrix).expandByScalar(CONIFER_WIND_ENVELOPE_M));
        cullers.push(new ConservativeInstanceCuller(trees,windBounds));
      }
      drawCalls+=Array.isArray(mesh.material)?materials.length:1;
      const submitted=(drawGeometry.index?drawGeometry.index.count:drawGeometry.attributes.position.count)/3*placements.length;triangles+=submitted;
      if(shadowBand){shadowDrawCalls+=materials.length;shadowTriangles+=submitted;if(primitiveIndex===1)shadowTrees+=placements.length;}
        }
      }
    }
  });
  const cameraFrustum=new CameraFrustumCache();
  const updateCamera=(camera:Camera)=>{
    if(!cullers.length)return;
    const frustum=cameraFrustum.update(camera);
    if(frustum)for(const culler of cullers)culler.update(frustum);
  };
  return {root,updateCamera,disposeWind:()=>{disposers.forEach(dispose=>dispose());understory.disposeShadowMaterials();},state:()=>({surroundingNeedleFlutter:true,surroundingTrunksRootLocked:true,surroundingMinimumRestCanopyRadiusM:minimumRestCanopyRadius,surroundingMaximumWindEnvelopeM:CONIFER_WIND_ENVELOPE_M,surroundingCameraClearanceTargetM:8.4,surroundingCanopyRadiusAdjustments:canopyRadiusAdjustments,surroundingNeedleCutoutMaterialCount:needleMaterialCount,surroundingNeedleAlphaTest:.35,surroundingTreeShadowTrees:shadowTrees,surroundingTreeShadowDrawCalls:shadowDrawCalls,surroundingTreeShadowTriangles:shadowTriangles,surroundingTreeArrangement:'three irregular near depths plus fourteen overlapping broad/short rear crown clumps at 25 and 44m; full north corridor clear',surroundingTreeGrowthFormCounts:growthCounts,surroundingTreeSectorCounts:sectorCounts,surroundingRearClumpTrees:rearClumpTrees,surroundingRearClumps:14,surroundingRearClumpDepthCounts:rearDepthCounts,surroundingTrees:treeCount,surroundingTreeLayers:5,surroundingTreeSectors:8,surroundingTreeDrawCalls:drawCalls,surroundingTreeTriangles:triangles,surroundingTreeFullTriangles:treeCount*templateTriangles,surroundingTreeQhdMiddleTrees:qhdMiddleTrees,surroundingTreeQhdFarTrees:qhdFarTrees,surroundingTreeFrustumCulling:qhdFrustumCulling,valleyOpeningDirection:[0,0,-1],continuousForestFloor:true,...understory.state(),distantTreeShadows:'one nearest tree per populated sector, at most eight; matching animated RGBA cutout depth and distance on every batch'})};
}
