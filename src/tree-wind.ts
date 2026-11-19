import { WORLD_ANISOTROPY } from './render-quality';
import { applySharedWeatherCompile, createFoliageBinding, FOLIAGE_PROFILES } from './weather-runtime';
import type { FoliageBinding, SharedWeatherRuntime } from './weather-runtime';
// @ts-expect-error Runtime Three module has no local declarations.
import { DoubleSide, Matrix4, Mesh, MeshDepthMaterial, MeshDistanceMaterial, Object3D, RGBADepthPacking, Sphere } from 'three';

type Clock = { value: number };
type WindKind = 'conifer' | 'willow';
type CompileShader = { uniforms: Record<string, unknown>; vertexShader: string };

const WILLOW_SWAY_GAIN = 2.0;
const WILLOW_FLUTTER_GAIN = 1.35;
const WILLOW_TWIST_M = .026;
const WILLOW_LIFT_M = .016;

/** Flex the full hanging ribbon, with a wave travelling away from its fixed seam. */
function enhanceWillowBinding(binding: FoliageBinding, minX: number, width: number): void {
  for(const name of ['uSharedAmbientSwayM','uSharedGustSwayM']) binding.uniforms[name].value*=WILLOW_SWAY_GAIN;
  for(const name of ['uSharedAmbientFlutterM','uSharedGustFlutterM']) binding.uniforms[name].value*=WILLOW_FLUTTER_GAIN;
  binding.uniforms.uWillowMidX={value:minX+width*.5};
  binding.uniforms.uWillowWidth={value:Math.max(width,.001)};
  // The former smoothstep squared locks most of the visible upper leaves.
  // A pendulum bend distributes motion along the frond without moving its seam.
  binding.displacement=binding.displacement
    .replace('float sharedWeight=smoothstep(uSharedRootLock,1.0,sharedHeightWeight);','float sharedWeight=sin(sharedHeightWeight*1.570796326794897);')
    .replace('float sharedPhase=uSharedPhase+dot(sharedPivot.xz,vec2(.37,.53));','float sharedPhase=uSharedPhase+dot(sharedPivot.xz,vec2(.37,.53))-sharedHeightWeight*.75;')
    .replace('transformed+=sharedLocalOffset(mat3(sharedTransform),vec3(sharedOffset.x,0.0,sharedOffset.y));',`transformed+=sharedLocalOffset(mat3(sharedTransform),vec3(sharedOffset.x,0.0,sharedOffset.y));
    float willowAcross=clamp(2.0*(position.x-uWillowMidX)/uWillowWidth,-1.0,1.0);
    float willowFlex=sin(sharedHeightWeight*3.141592653589793);
    float willowTwist=willowAcross*willowFlex*sin(sharedLeafPhase+6.283185307179586*uSharedBroadCycles*sharedTime/120.0)*${WILLOW_TWIST_M};
    float willowLift=sin(sharedLeafPhase+6.283185307179586*uSharedFlutterCycles*sharedTime/120.0)*sharedHeightWeight*sharedHeightWeight*${WILLOW_LIFT_M};
    vec3 willowOffset=vec3(sharedAcross.x*willowTwist,willowLift,sharedAcross.y*willowTwist);
    transformed+=sharedLocalOffset(mat3(sharedTransform),willowOffset*uSharedCompliance*sharedSize*uSharedMotionScale);`);
}

const CONIFER_DISPLACEMENT = /* glsl */ `
  float windHeight = clamp((position.y - uWindMinY) / max(uWindHeight, 0.001), 0.0, 1.0);
  vec3 windOrigin = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  float gustPhase = uWindTime * 0.39 + uWindPhase + dot(windOrigin.xz, vec2(0.14, 0.11));
  float broadGust = sin(gustPhase) * 0.72 + sin(gustPhase * 0.53 + 1.1) * 0.28;
  float tipFlutter = sin(uWindTime * 1.63 + uWindPhase * 1.7 + position.x * 1.25 + position.z * 0.83);
  float branchWeight = pow(windHeight, 1.65);
  transformed.x += branchWeight * (broadGust * uWindAmplitude + tipFlutter * uWindAmplitude * 0.11);
  transformed.z += branchWeight * (broadGust * uWindAmplitude * 0.34 + sin(uWindTime * 1.31 + uWindPhase + position.x * 0.6) * uWindAmplitude * 0.08);
`;

const WILLOW_DISPLACEMENT = /* glsl */ `
  float hang = 1.0 - uv.y;
  vec3 windOrigin = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  float gustPhase = uWindTime * 0.34 + uWindPhase + dot(windOrigin.xz, vec2(0.11, 0.16));
  float broadGust = sin(gustPhase) * 0.76 + sin(gustPhase * 0.57 + 1.3) * 0.24;
  float flutter = sin(uWindTime * 1.37 + uWindPhase * 1.8 + position.x * 0.9 + position.y * 0.55);
  transformed.x += hang * hang * (broadGust * uWindAmplitude + flutter * 0.022);
  transformed.z += hang * hang * (broadGust * uWindAmplitude * 0.34 + cos(uWindTime * 1.12 + uWindPhase + position.x * 0.72) * 0.016);
`;

function applyWindCompile(shader: CompileShader, uniforms: Record<string, unknown>, displacement: string, binding?: FoliageBinding, attachment=false): void {
  if(attachment)shader.vertexShader=`attribute float windAttachment;\n${shader.vertexShader}`;
  if(binding?.uniforms.uWillowWidth)shader.vertexShader=`uniform float uWillowMidX; uniform float uWillowWidth;\n${shader.vertexShader}`;
  if(binding){ applySharedWeatherCompile(shader,binding); return; }
  Object.assign(shader.uniforms, uniforms);
  shader.vertexShader = `uniform float uWindTime; uniform float uWindPhase; uniform float uWindAmplitude; uniform float uWindMinY; uniform float uWindHeight;\n${shader.vertexShader}`
    .replace('#include <begin_vertex>', `#include <begin_vertex>\n${displacement}`);
}

function preserveCompileKey(material: { customProgramCacheKey: () => string }, suffix: string): void {
  const previous = material.customProgramCacheKey.bind(material);
  material.customProgramCacheKey = () => `${previous()}|${suffix}`;
}

/** Exact retained GLB needle slots; bark and woody branches stay opaque.
 * Call before installTreeWind so colour/depth/distance sample the same RGBA map.
 * Three alphaMap samples green, therefore this atlas belongs in map only.
 */
export const RETAINED_PINE_ALPHA_TEST = .35;
export function applyRetainedPineCutouts(root: Object3D): number {
  const needles=new Set<any>();
  root.traverse((object:Object3D)=>{
    const mesh=object as Mesh;if(!mesh.isMesh)return;
    for(const material of Array.isArray(mesh.material)?mesh.material:[mesh.material]){
      if(!/foliage.*pine \d{2} 02$/i.test(material.name))continue;
      if(!material.map)throw new Error(`Retained pine needle material lacks its RGBA map: ${material.name}`);
      material.alphaTest=RETAINED_PINE_ALPHA_TEST;material.alphaMap=null;
      material.transparent=false;material.depthWrite=true;material.side=DoubleSide;material.shadowSide=DoubleSide;
      material.map.anisotropy=WORLD_ANISOTROPY;material.needsUpdate=true;
      material.userData.retainedPineNeedleCutout=true;needles.add(material);
    }
  });
  return needles.size;
}

/** Retained scaffold proportions, applied before grounding/camera envelope fitting.
 * Three growth habits reuse the scan geometry; they are not new botanical assets.
 */
export const RETAINED_PINE_GROWTH_FORMS = [
  {name:'slender regeneration',width:.68,height:1.17,depth:.62},
  {name:'broad mature',width:1.16,height:.96,depth:1.30},
  {name:'short wind-shaped',width:1.28,height:.76,depth:1.00},
] as const;
export function applyRetainedPineGrowth(root:Object3D,scale:number,growth:number):void {
  if(!Number.isFinite(scale)||scale<=0||!Number.isInteger(growth)||growth<0||growth>=RETAINED_PINE_GROWTH_FORMS.length)throw new RangeError('Invalid retained pine growth form');
  const form=RETAINED_PINE_GROWTH_FORMS[growth];root.scale.set(scale*form.width,scale*form.height,scale*form.depth);
  root.userData.retainedPineGrowthForm=form.name;
}

/** Full conservative world-space conifer displacement, including cheap vista flutter. */
export const CONIFER_WIND_ENVELOPE_M = .65;

/** Adds absolute-time foliage motion and matching shadow deformation to a tree or hanging card. */
export function installTreeWind(root: Object3D, time: Clock, phase: number, kind: WindKind, amplitude: number, weather?: SharedWeatherRuntime, distant=false): () => void {
  const shadowMaterials: Array<MeshDepthMaterial | MeshDistanceMaterial> = [];
  const restoreBounds: Array<() => void> = [];
  const displacement = kind === 'willow' ? WILLOW_DISPLACEMENT : CONIFER_DISPLACEMENT;
  const suffix = `tree-wind-${kind}-${weather?"shared-v4":"v1"}${distant?"-distant":""}`;

  root.traverse((object: Object3D) => {
    const mesh = object as Mesh;
    if (!mesh.isMesh) return;

    mesh.geometry.computeBoundingBox();
    const bounds = mesh.geometry.boundingBox;
    const minY = bounds?.min.y ?? 0;
    const height = Math.max(0.001, (bounds?.max.y ?? 0.001) - minY);
    const attachment=kind==='willow'&&mesh.geometry.hasAttribute('windAttachment');
    const meshSuffix=attachment?`${suffix}-attachment-flex-v2`:suffix;
    const meshDisplacement=attachment?displacement.replace('1.0 - uv.y','clamp(windAttachment,0.0,1.0)'):displacement;
    const binding=weather?createFoliageBinding(weather,kind,minY,height,`retained-${kind}-${phase}-${mesh.name}`):undefined;
    if(binding&&distant){
      binding.displacement=binding.displacement
        .replace(/float sharedWave=.*?;/,'float sharedWave=sin(sharedPhase+6.283185307179586*uSharedBroadCycles*sharedTime/120.0);')
        .replace(/float sharedFlutter=.*?;/,'float sharedFlutter=0.0;');
    }
    if(binding&&attachment){
      const expression='clamp(1.0-uv.y,0.0,1.0)';
      if(binding.displacement.split(expression).length!==2)throw new Error('Expected one willow wind attachment expression.');
      binding.displacement=binding.displacement.replace(expression,'clamp(windAttachment,0.0,1.0)');
      enhanceWillowBinding(binding,bounds.min.x,bounds.max.x-bounds.min.x);
    }
    if(binding){
      const priorSphere=mesh.boundingSphere,priorCulling=mesh.frustumCulled;
      restoreBounds.push(()=>{if(priorSphere===undefined)delete mesh.boundingSphere;else mesh.boundingSphere=priorSphere;mesh.frustumCulled=priorCulling;});
      mesh.updateWorldMatrix(true,false);
      const inverse=new Matrix4().copy(mesh.matrixWorld);
      if(Math.abs(inverse.determinant())<1e-12){
        mesh.frustumCulled=false;
      }else{
        inverse.invert();
        const e=inverse.elements;
        // The inverse basis Frobenius norm bounds every world-to-local offset,
        // including nonuniform scale. Runtime trees/canopies keep fixed transforms.
        const inverseNorm=Math.hypot(e[0],e[1],e[2],e[4],e[5],e[6],e[8],e[9],e[10]);
        const p=FOLIAGE_PROFILES[kind],sizeLimit=kind==='conifer'?1:1.25;
        // Shader energy, gust, height weights and motion scale are all in [0,1];
        // both weighted sine waves have magnitude <= 1. Direction + .28 across
        // has length hypot(1,.28). This covers the complete gust, not sampled poses.
        const enhancedWillow=kind==='willow'&&attachment;
        const swayGain=enhancedWillow?WILLOW_SWAY_GAIN:1,flutterGain=enhancedWillow?WILLOW_FLUTTER_GAIN:1;
        const extraFlex=enhancedWillow?WILLOW_TWIST_M+WILLOW_LIFT_M:0;
        const worldPadding=p.compliance*sizeLimit*(Math.hypot(1,.28)*(p.ambientSwayM+p.gustSwayM)*swayGain+(p.ambientFlutterM+p.gustFlutterM)*flutterGain+extraFlex);
        // Three's main and shadow frustums prefer an object boundingSphere.
        // Keep this per mesh: tree/willow clones share their original geometry.
        const sphere=bounds.getBoundingSphere(new Sphere());
        sphere.radius+=worldPadding*inverseNorm+1e-5;
        mesh.boundingSphere=sphere;
        mesh.frustumCulled=true;
      }
    }
    const sharedUniforms = {
      uWindTime: time,
      uWindPhase: { value: phase },
      uWindAmplitude: { value: amplitude },
      uWindMinY: { value: minY },
      uWindHeight: { value: height },
    };
    const sourceMaterials: any[] = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const windMaterials = sourceMaterials.map((source) => {
      const material = source.clone();
      const priorCompile = source.onBeforeCompile;
      const sourceKey=source.customProgramCacheKey.bind(source);
      material.onBeforeCompile = (shader: CompileShader, renderer: any) => {
        priorCompile.call(material, shader, renderer);
        applyWindCompile(shader, sharedUniforms, meshDisplacement, binding, attachment);
      };
      material.customProgramCacheKey=()=>`${sourceKey()}|${meshSuffix}`;
      return material;
    });
    mesh.material = Array.isArray(mesh.material) ? windMaterials : windMaterials[0];

    const source = sourceMaterials[0];
    const alphaOptions = {
      map: source.map,
      alphaMap: source.alphaMap,
      alphaTest: source.alphaTest,
      side: source.side ?? DoubleSide,
    };
    const depthMaterial = new MeshDepthMaterial({ ...alphaOptions, depthPacking: RGBADepthPacking });
    const distanceMaterial = new MeshDistanceMaterial(alphaOptions);
    const setShadowShader = (material: MeshDepthMaterial | MeshDistanceMaterial): void => {
      const priorCompile = material.onBeforeCompile;
      material.onBeforeCompile = (shader: CompileShader, renderer: any) => {
        priorCompile.call(material, shader, renderer);
        applyWindCompile(shader, sharedUniforms, meshDisplacement, binding, attachment);
      };
      preserveCompileKey(material, `${meshSuffix}-shadow`);
      shadowMaterials.push(material);
    };
    setShadowShader(depthMaterial);
    setShadowShader(distanceMaterial);
    mesh.customDepthMaterial = depthMaterial;
    mesh.customDistanceMaterial = distanceMaterial;
  });

  return () => { shadowMaterials.forEach((material) => material.dispose()); restoreBounds.forEach(restore=>restore()); };
}
