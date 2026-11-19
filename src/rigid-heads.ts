// Optional QHD-only optimisation for scanned heads whose every vertex is
// rigidly weighted to skeleton bone 14. The SkinnedMesh and its geometry stay
// intact; only the three skinning shader chunks on exclusive standard
// materials are specialised.
// @ts-expect-error Runtime Three module has no local declarations.
import { Material } from 'three';

export const RIGID_HEAD_BONE_INDEX = 14;

const CACHE_KEY_SUFFIX = '|rigid-head-bone-14-v1';
const installedMaterials = new WeakSet<object>();

interface SkinAttribute {
  count: number;
  itemSize: number;
  getX(index: number): number;
  getY(index: number): number;
  getZ(index: number): number;
  getW(index: number): number;
}

interface StandardMaterialLike {
  isMeshStandardMaterial?: boolean;
  onBeforeCompile: (shader: { vertexShader: string }, renderer?: unknown) => void;
  customProgramCacheKey: () => string;
  needsUpdate?: boolean;
}

interface RigidHeadMeshLike {
  name?: string;
  isSkinnedMesh?: boolean;
  geometry?: { attributes?: Record<string, SkinAttribute | undefined> };
  skeleton?: { bones?: unknown[] };
  material?: StandardMaterialLike | StandardMaterialLike[];
}

interface SceneNodeLike {
  traverse: (callback: (object: RigidHeadMeshLike) => void) => void;
}

export interface RigidHeadSkinningResult {
  applied: boolean;
  materials: number;
  reason?: 'not-skinned-mesh' | 'unsupported-skin' | 'not-in-root' | 'shared-material' | 'unsupported-material' | 'already-installed';
}

/**
 * Confirm the exact unit-weight pattern using BufferAttribute accessors.
 * Three's accessors correctly handle both normalized typed arrays and
 * InterleavedBufferAttribute layouts, so this one-time scan does not assume a
 * particular GLTFLoader backing-array representation.
 */
export function hasRigidHeadSkin(mesh: RigidHeadMeshLike): boolean {
  if (!mesh?.isSkinnedMesh || !mesh.skeleton?.bones || mesh.skeleton.bones.length <= RIGID_HEAD_BONE_INDEX) return false;
  const attributes = mesh.geometry?.attributes;
  const joints = attributes?.skinIndex;
  const weights = attributes?.skinWeight;
  if (!joints || !weights || joints.itemSize !== 4 || weights.itemSize !== 4 ||
      !Number.isInteger(joints.count) || joints.count < 1 || joints.count !== weights.count ||
      typeof joints.getX !== 'function' || typeof joints.getY !== 'function' ||
      typeof joints.getZ !== 'function' || typeof joints.getW !== 'function' ||
      typeof weights.getX !== 'function' || typeof weights.getY !== 'function' ||
      typeof weights.getZ !== 'function' || typeof weights.getW !== 'function') return false;

  try {
    for (let vertex = 0; vertex < joints.count; vertex++) {
      if (joints.getX(vertex) !== RIGID_HEAD_BONE_INDEX || weights.getX(vertex) !== 1 ||
          weights.getY(vertex) !== 0 || weights.getZ(vertex) !== 0 || weights.getW(vertex) !== 0) return false;
    }
  } catch {
    // Malformed or unsupported attributes stay on Three's original path.
    return false;
  }
  return true;
}

/** Return a specialised vertex source only when all three stock chunks occur once. */
export function replaceRigidHeadSkinChunks(vertexShader: string): string | null {
  if (typeof vertexShader !== 'string') return null;
  const replacements: ReadonlyArray<readonly [string, string]> = [
    ['#include <skinbase_vertex>', `#ifdef USE_SKINNING\n\tmat4 rigidHeadBone = getBoneMatrix( ${RIGID_HEAD_BONE_INDEX}.0 );\n#endif`],
    ['#include <skinnormal_vertex>', `#ifdef USE_SKINNING
	mat4 skinMatrix = mat4( 0.0 );
	skinMatrix += 1.0 * rigidHeadBone;
	skinMatrix = bindMatrixInverse * skinMatrix * bindMatrix;
	objectNormal = vec4( skinMatrix * vec4( objectNormal, 0.0 ) ).xyz;
	#ifdef USE_TANGENT
		objectTangent = vec4( skinMatrix * vec4( objectTangent, 0.0 ) ).xyz;
	#endif
#endif`],
    ['#include <skinning_vertex>', `#ifdef USE_SKINNING
	vec4 skinVertex = bindMatrix * vec4( transformed, 1.0 );
	vec4 skinned = rigidHeadBone * skinVertex * 1.0;
	transformed = ( bindMatrixInverse * skinned ).xyz;
#endif`],
  ];

  for (const [include] of replacements) {
    if (vertexShader.split(include).length !== 2) return null;
  }

  let specialised = vertexShader;
  for (const [include, replacement] of replacements) specialised = specialised.replace(include, replacement);
  return specialised;
}

function materialIsExclusiveToMesh(root: SceneNodeLike, target: RigidHeadMeshLike, material: StandardMaterialLike): boolean {
  let targetUsesMaterial = false;
  let anotherMeshUsesMaterial = false;
  root.traverse((object) => {
    if (!object.isSkinnedMesh && !object.geometry) return;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    if (!materials.includes(material)) return;
    if (object === target) targetUsesMaterial = true;
    else anotherMeshUsesMaterial = true;
  });
  return targetUsesMaterial && !anotherMeshUsesMaterial;
}

/**
 * Opt in for a validated QHD Head after loading and before the first render.
 * Pass the actor root as well as the SkinnedMesh so shared materials are left
 * untouched. Call only from the QHD path; every failed check keeps Three's
 * original four-influence shader.
 */
export function tryInstallRigidHeadSkinning(root: SceneNodeLike, mesh: RigidHeadMeshLike): RigidHeadSkinningResult {
  if (!mesh?.isSkinnedMesh) return { applied: false, materials: 0, reason: 'not-skinned-mesh' };
  if (!hasRigidHeadSkin(mesh)) return { applied: false, materials: 0, reason: 'unsupported-skin' };
  if (!root || typeof root.traverse !== 'function') return { applied: false, materials: 0, reason: 'not-in-root' };

  let foundInRoot = false;
  root.traverse((object) => { if (object === mesh) foundInRoot = true; });
  if (!foundInRoot) return { applied: false, materials: 0, reason: 'not-in-root' };

  const candidates = new Set(Array.isArray(mesh.material) ? mesh.material : [mesh.material]);
  let installed = 0;
  let rejectedShared = false;
  let rejectedMaterial = false;
  let alreadyInstalled = false;

  for (const candidate of candidates) {
    if (!candidate || typeof candidate !== 'object') continue;
    if (!materialIsExclusiveToMesh(root, mesh, candidate)) {
      rejectedShared = true;
      continue;
    }
    if (!candidate.isMeshStandardMaterial || typeof candidate.onBeforeCompile !== 'function' ||
        typeof candidate.customProgramCacheKey !== 'function') {
      rejectedMaterial = true;
      continue;
    }
    if (installedMaterials.has(candidate)) {
      alreadyInstalled = true;
      continue;
    }

    const material = candidate;
    const previousCompile = material.onBeforeCompile;
    // Match Three's default cache-key behaviour while retaining the original
    // hook source; preserve an explicit custom key as a live chained function.
    const isDefaultCacheKey = material.customProgramCacheKey === Material.prototype.customProgramCacheKey ||
      material.customProgramCacheKey.toString() === Material.prototype.customProgramCacheKey.toString();
    const previousKey = isDefaultCacheKey
      ? () => previousCompile.toString()
      : material.customProgramCacheKey.bind(material);

    material.onBeforeCompile = function (shader: { vertexShader: string }, renderer?: unknown): void {
      previousCompile.call(this, shader, renderer);
      const specialised = replaceRigidHeadSkinChunks(shader.vertexShader);
      if (specialised !== null) shader.vertexShader = specialised;
    };
    material.customProgramCacheKey = () => `${previousKey()}${CACHE_KEY_SUFFIX}`;
    material.needsUpdate = true;
    installedMaterials.add(material);
    installed++;
  }

  if (installed) return { applied: true, materials: installed };
  return {
    applied: false,
    materials: 0,
    reason: rejectedShared ? 'shared-material' : rejectedMaterial ? 'unsupported-material' : alreadyInstalled ? 'already-installed' : 'unsupported-material',
  };
}
