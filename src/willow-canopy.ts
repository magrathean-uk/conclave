import { WORLD_ANISOTROPY } from './render-quality';
import { installTreeWind } from './tree-wind';
import type { SharedWeatherRuntime } from './weather-runtime';
// @ts-expect-error Runtime Three module has no local declarations.
import { Box3, BufferGeometry, CatmullRomCurve3, DoubleSide, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, PlaneGeometry, ShaderChunk, SRGBColorSpace, Texture, TubeGeometry, Vector3 } from 'three';

export type WillowPlacement = readonly [x:number,y:number,z:number,turn:number,roll:number,scale:number];
export const RETAINED_WILLOW_PLACEMENTS:ReadonlyArray<WillowPlacement>=[[-4.3,3.65,-.3,.3,-.16,1],[4.3,3.9,-1,-.3,.12,1.05],[-3.9,4.05,-4.6,.16,.1,.75]];
export const WILLOW_CAMERA_REST_MINIMUM_Y=3.10;
export const WILLOW_VERTICAL_WIND_ALLOWANCE_M=.055;

type GeometryParts={position:number[];uv:number[];attachment:number[];index:number[]};
const emptyParts=():GeometryParts=>({position:[],uv:[],attachment:[],index:[]});
function appendGeometry(parts:GeometryParts,geometry:BufferGeometry):void {
  const offset=parts.attachment.length,p=geometry.attributes.position,uv=geometry.attributes.uv,attachment=geometry.attributes.windAttachment;
  for(let i=0;i<p.count;i++){
    parts.position.push(p.getX(i),p.getY(i),p.getZ(i));parts.uv.push(uv.getX(i),uv.getY(i));parts.attachment.push(attachment?.getX(i)??0);
  }
  if(geometry.index)for(let i=0;i<geometry.index.count;i++)parts.index.push(offset+geometry.index.getX(i));
  else for(let i=0;i<p.count;i++)parts.index.push(offset+i);
}
function finishGeometry(parts:GeometryParts):BufferGeometry {
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(parts.position,3));
  geometry.setAttribute('uv',new Float32BufferAttribute(parts.uv,2));
  geometry.setAttribute('windAttachment',new Float32BufferAttribute(parts.attachment,1));
  geometry.setIndex(parts.index);geometry.computeVertexNormals();return geometry;
}

// Small fully covered pigment regions of the retained 1254-square atlas, checked
// as 7x7 opaque leaf interiors. The folded geometry supplies the new silhouettes;
// the whole retained image still supplies the original branch/frond detail.
const LEAF_PIGMENT_PIXELS=[[80,270],[690,310],[325,390],[1005,435],[960,575],[335,885]] as const;
const leafWidthProfile=[0,.68,1,.54,0];

/** Shadowed scene light passes through thin leaves; bark stays on its own material. */
function installWillowLeafLight(material:MeshStandardMaterial):void {
  const priorCompile=material.onBeforeCompile,priorKey=material.customProgramCacheKey.bind(material);
  material.onBeforeCompile=(shader:any,renderer:any)=>{
    priorCompile.call(material,shader,renderer);
    const direct='RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
    // Three removes each light loop's outer braces when unrolling it. Retain
    // a scope per insertion so point/directional/spot lights cannot redeclare locals.
    shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_begin>',ShaderChunk.lights_fragment_begin.replaceAll(direct,direct+`
      {
        float willowBackLight=pow(max(0.0,dot(-geometryNormal,directLight.direction)),1.35);
        float willowWrappedLight=max(0.0,(dot(geometryNormal,directLight.direction)+.28)/1.28)-max(0.0,dot(geometryNormal,directLight.direction));
        reflectedLight.directDiffuse+=directLight.color*diffuseColor.rgb*(willowBackLight*.23+willowWrappedLight*.09);
      }
    `));
  };
  material.customProgramCacheKey=()=>`${priorKey()}|willow-thin-leaf-v2-scoped`;
}

/** Root integration may call this before adding the canopy to the world stage.
 * Existing camera paths reach Y=2.931; the retained 3.10m rest floor includes the
 * conservative .055m vertical wind allowance. Inspect every complete branch,
 * including new folded leaves, rather than assuming its original card bounds.
 */
export function clearWillowCameraEnvelope(root:Group,minimumRestY=WILLOW_CAMERA_REST_MINIMUM_Y):Array<{beforePosition:number[];afterPosition:number[];beforeRestMinimumY:number;afterRestMinimumY:number}> {
  const adjustments:Array<{beforePosition:number[];afterPosition:number[];beforeRestMinimumY:number;afterRestMinimumY:number}>=[];
  for(const branch of root.children){
    branch.updateWorldMatrix(true,true);const beforeRestMinimumY=new Box3().setFromObject(branch).min.y;
    if(beforeRestMinimumY>=minimumRestY)continue;
    const beforePosition=branch.position.toArray();branch.position.y+=minimumRestY-beforeRestMinimumY;branch.updateWorldMatrix(true,true);
    adjustments.push({beforePosition,afterPosition:branch.position.toArray(),beforeRestMinimumY,afterRestMinimumY:new Box3().setFromObject(branch).min.y});
  }
  return adjustments;
}

/** Retained willow image with separated fronds, folded leaves and upper branching.
 * All additions remain inside the original local height envelope. Geometry is
 * merged per frond: no extra transparent canopy layers or leaf draw calls.
 */
export function createWillowCanopy(texture: Texture, weather: SharedWeatherRuntime, time: {value:number}, placements:ReadonlyArray<WillowPlacement>=RETAINED_WILLOW_PLACEMENTS): {root:Group;disposeWind:()=>void} {
  texture.colorSpace=SRGBColorSpace;texture.anisotropy=WORLD_ANISOTROPY;
  const root=new Group();root.name='Layered hanging willow branches with folded leaves and independently swaying fronds';
  const foliage=new MeshStandardMaterial({map:texture,color:'#cbd3bd',alphaTest:.45,alphaToCoverage:true,side:DoubleSide,roughness:.86});
  const wood=new MeshStandardMaterial({color:'#494838',roughness:.94});
  const disposers:Array<()=>void>=[];
  let sharedRibbonGeometries:Array<BufferGeometry>|undefined;
  let sharedBoughGeometry:BufferGeometry|undefined;
  for(const [canopy,[x,y,z,turn,roll,scale]] of placements.entries()){
    const branch=new Group();branch.name=`Willow canopy ${canopy+1}`;
    branch.position.set(x,y,z);branch.rotation.set(0,turn,roll);branch.scale.setScalar(scale);root.add(branch);
    const frondDepth=(worldX:number,hang:number,strand:number):number=>
      .16*Math.sin(worldX*1.5)+.08*Math.cos((.72-hang*.72-.5)*3.8*1.4)+
      hang*hang*(.48*Math.sin(strand*2.399+canopy)+.12*Math.sin(hang*Math.PI));
    const addRibbon=(u0:number,u1:number,v0:number,v1:number,strand:number):void=>{
      const sharedGeometry=canopy>=3?sharedRibbonGeometries?.[strand+1]:undefined;
      let geometry=sharedGeometry;
      if(!geometry){
        const plane=new PlaneGeometry((u1-u0)*3.5,(v1-v0)*3.8,strand<0?24:4,strand<0?4:24);
        const p=plane.attributes.position,uv=plane.attributes.uv,attachment=new Float32Array(p.count);
        const center=((u0+u1)*.5-.5)*3.5;
        for(let i=0;i<p.count;i++){
          const across=uv.getX(i),along=uv.getY(i),u=u0+across*(u1-u0),v=v0+along*(v1-v0),hang=1-along;
          const restX=(u-.5)*3.5;
          // Compress slightly toward the tips so neighbouring flat strip edges
          // separate, but retain their shared atlas coordinates at the root seam.
          const lean=strand<0?0:.042*Math.sin(strand*1.71)*Math.sin(hang*Math.PI);
          const frondX=strand<0?restX:center+(restX-center)*(1-.16*hang*hang)+lean;
          const baseDepth=.16*Math.sin(restX*1.5)+.08*Math.cos((v-.5)*3.8*1.4);
          p.setXYZ(i,frondX,(v-.5)*3.8,strand<0?baseDepth:frondDepth(restX,hang,strand)+.065*Math.sin(across*Math.PI)*Math.sin(hang*Math.PI));
          uv.setXY(i,u,v);attachment[i]=strand<0?0:hang;
        }
        plane.setAttribute('windAttachment',new Float32BufferAttribute(attachment,1));
        if(strand<0){plane.computeVertexNormals();geometry=plane;}
        else {
          const parts=emptyParts();appendGeometry(parts,plane);plane.dispose();
          for(let leaf=0;leaf<12;leaf++){
            const hang=.14+leaf*.063,side=leaf%2?1:-1;
            const cx=center+.042*Math.sin(strand*1.71)*Math.sin(hang*Math.PI),cy=(.72-hang*.72-.5)*3.8;
            const cz=frondDepth(center,hang,strand),length=.14+.095*(.5+.5*Math.sin(leaf*2.17+strand)),halfWidth=.020+.012*(.5+.5*Math.cos(leaf*1.31+strand));
            const angle=strand*2.399+leaf*1.93+canopy*.3,dx=side*.045,dz=.10*Math.sin(angle),base=parts.attachment.length;
            const pigment=LEAF_PIGMENT_PIXELS[(leaf+strand)%LEAF_PIGMENT_PIXELS.length];
            // Five stations, three vertices across: a true cupped leaf with a
            // raised midrib. Different azimuths expose silhouettes in side views.
            for(let row=0;row<5;row++)for(let col=0;col<3;col++){
              const along=row/4,across=col-1,w=halfWidth*leafWidthProfile[row]*across;
              const px=cx+dx*along+w*Math.cos(angle),py=cy-length*along,pz=cz+dz*along+w*Math.sin(angle)+(1-Math.abs(across))*.016*Math.sin(along*Math.PI);
              parts.position.push(Math.max(-1.75,Math.min(1.75,px)),Math.max(-1.9,py),pz);
              parts.uv.push((pigment[0]+across*2)/1254,1-(pigment[1]+(along-.5)*4)/1254);
              // Full-frond weight is independent of these pigment UVs; leaf
              // roots follow their ribbon rather than fluttering as loose cards.
              parts.attachment.push(Math.min(1,hang+length*along/(.72*3.8)));
            }
            for(let row=0;row<4;row++)for(let col=0;col<2;col++){
              const a=base+row*3+col,b=a+3;
              if(row>0)parts.index.push(a,b,a+1);
              if(row<3)parts.index.push(a+1,b,b+1);
            }
          }
          geometry=finishGeometry(parts);
        }
      }
      if(canopy===0){sharedRibbonGeometries??=[];sharedRibbonGeometries.push(geometry);}
      const mesh=new Mesh(geometry,foliage);mesh.name=strand<0?'Willow textured upper bough':`Willow hanging frond ${strand+1} with folded leaves`;
      mesh.castShadow=canopy<3;mesh.receiveShadow=true;branch.add(mesh);
    };
    addRibbon(0,1,.72,1,-1);
    for(let strand=0;strand<12;strand++)addRibbon(strand/12,(strand+1)/12,0,.72,strand);
    let boughGeometry=canopy>=3?sharedBoughGeometry:undefined;
    if(!boughGeometry){
      const curve=new CatmullRomCurve3([new Vector3(-1.70,1.81,.14),new Vector3(-1.0,1.34,.13),new Vector3(-.15,1.00,.07),new Vector3(.72,1.33,.22),new Vector3(1.53,.80,.12)]);
      const parts=emptyParts(),support=new TubeGeometry(curve,32,.024,6,false);
      // Taper the round support along its actual centreline.
      const p=support.attributes.position,uv=support.attributes.uv;
      for(let i=0;i<p.count;i++){
        const t=uv.getX(i),center=curve.getPointAt(t),taper=1-.65*t;
        p.setXYZ(i,center.x+(p.getX(i)-center.x)*taper,center.y+(p.getY(i)-center.y)*taper,center.z+(p.getZ(i)-center.z)*taper);
      }
      appendGeometry(parts,support);support.dispose();
      for(let twig=0;twig<12;twig++){
        const x=((twig+.5)/12-.5)*3.5;
        // Upper forks stay fixed with the image bough and terminate at the
        // hanging seam. Lower twig detail remains in the retained frond image.
        const t=Math.max(0,Math.min(1,(x+1.70)/3.23)),origin=curve.getPoint(t);
        const end=new Vector3(x,.836,frondDepth(x,0,twig));
        const fork=new CatmullRomCurve3([origin,origin.clone().lerp(end,.55).add(new Vector3(0,.06,.05*Math.sin(twig))),end]);
        const tube=new TubeGeometry(fork,8,.0065,4,false);appendGeometry(parts,tube);tube.dispose();
      }
      boughGeometry=finishGeometry(parts);
    }
    if(canopy===0)sharedBoughGeometry=boughGeometry;
    const bough=new Mesh(boughGeometry,wood);bough.name='Tapered willow supporting bough and fixed upper forks';bough.castShadow=canopy<3;bough.receiveShadow=true;branch.add(bough);
    disposers.push(installTreeWind(branch,time,1.1+canopy*2.07,'willow',.125,weather));
    // Wrap the installed material so its existing wind callback and cache key
    // survive regardless of whether Three's source material clone copies hooks.
    for(const mesh of branch.children)if(mesh.material.map===texture)installWillowLeafLight(mesh.material);
  }
  // WorldStage owns resulting geometry, colour materials and retained texture;
  // this closure owns only matching depth/distance shadow materials and bounds.
  foliage.dispose();wood.dispose();
  return {root,disposeWind:()=>disposers.forEach(dispose=>dispose())};
}
