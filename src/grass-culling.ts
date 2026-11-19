// @ts-expect-error Runtime Three module has no local declarations.
import { Frustum, Matrix4, Object3D, Sphere, Vector3 } from 'three';

export type GrassCullState = {
  readonly sourceCount: number;
  readonly matrices: Float32Array;
  readonly colours: Float32Array | null;
  readonly localSpheres: Float64Array;
  readonly worldSpheres: Float64Array;
  readonly sourceBounds: Sphere;
  readonly worldBounds: Sphere;
  readonly meshWorld: Float64Array;
  readonly frustumPlanes: Float64Array;
  visible: Uint32Array;
  nextVisible: Uint32Array;
  visibleCount: number;
  hasMeshWorld: boolean;
  hasFrustum: boolean;
  swayMargin: number;
  worldTransformRevision: number;
  visibilityPasses: number;
};

/** Use exact culling in QHD by default; retain an explicit off switch for comparison. */
export function grassCullEnabled(search: string, qhd: boolean): boolean {
  return qhd && new URLSearchParams(search).get('grassCull') !== '0';
}

/** Restore the original strict distance thresholds and 85% aggregate rule. */
export function grassMaterialForDistance<T>(nearest: number, threshold: number, near: T, far: T): T {
  return nearest > threshold ? far : near;
}

export function grassAggregateUsesWhole(visibleSourceCount: number, sourceCount: number): boolean {
  return visibleSourceCount >= sourceCount * 0.85;
}

/** Cache original transforms, tints, clump bounds, and the full aggregate bound. */
export function captureGrassCullState(mesh: any): GrassCullState {
  const sourceCount = mesh.count as number;
  const geometry = mesh.geometry as { boundingSphere: Sphere | null; computeBoundingSphere: () => void };
  if (!geometry.boundingSphere) geometry.computeBoundingSphere();
  if (!mesh.boundingSphere) mesh.computeBoundingSphere();

  const matrixArray = mesh.instanceMatrix.array as Float32Array;
  const colourArray = mesh.instanceColor?.array as Float32Array | undefined;
  const matrices = matrixArray.slice(0, sourceCount * 16);
  const localSpheres = new Float64Array(sourceCount * 4);
  const localMatrix = new Matrix4();
  const sphere = new Sphere(new Vector3(), 0);
  for (let index = 0; index < sourceCount; index += 1) {
    localMatrix.fromArray(matrices, index * 16);
    sphere.copy(geometry.boundingSphere!).applyMatrix4(localMatrix);
    const offset = index * 4;
    localSpheres[offset] = sphere.center.x;
    localSpheres[offset + 1] = sphere.center.y;
    localSpheres[offset + 2] = sphere.center.z;
    localSpheres[offset + 3] = sphere.radius;
  }

  const visible = new Uint32Array(sourceCount);
  for (let index = 0; index < sourceCount; index += 1) visible[index] = index;
  return {
    sourceCount,
    matrices,
    colours: colourArray ? colourArray.slice(0, sourceCount * 3) : null,
    localSpheres,
    worldSpheres: new Float64Array(sourceCount * 4),
    sourceBounds: mesh.boundingSphere.clone(),
    worldBounds: mesh.boundingSphere.clone(),
    meshWorld: new Float64Array(16),
    frustumPlanes: new Float64Array(24),
    visible,
    nextVisible: new Uint32Array(sourceCount),
    visibleCount: sourceCount,
    hasMeshWorld: false,
    hasFrustum: false,
    swayMargin: Number.NaN,
    worldTransformRevision: 0,
    visibilityPasses: 0,
  };
}

/** Build a frustum from the current camera without changing its world transform. */
export function setGrassCullFrustum(frustum: any, projectionView: any, worldInverse: any, camera: any): boolean {
  const view = camera as Object3D & { projectionMatrix?: Matrix4 };
  if (!view.projectionMatrix) return false;
  camera.updateWorldMatrix(true, false);
  worldInverse.copy(camera.matrixWorld).invert();
  frustum.setFromProjectionMatrix(projectionView.multiplyMatrices(view.projectionMatrix, worldInverse));
  return true;
}

function cacheWorldSpheres(mesh: any, state: GrassCullState): boolean {
  const matrix = mesh.matrixWorld.elements as number[];
  let changed = !state.hasMeshWorld;
  for (let index = 0; !changed && index < 16; index += 1) changed = state.meshWorld[index] !== matrix[index];
  if (!changed) return false;

  state.meshWorld.set(matrix);
  state.hasMeshWorld = true;
  state.worldTransformRevision += 1;
  const e = matrix;
  const maxScale = Math.max(
    Math.hypot(e[0], e[1], e[2]),
    Math.hypot(e[4], e[5], e[6]),
    Math.hypot(e[8], e[9], e[10]),
  );
  for (let index = 0; index < state.sourceCount; index += 1) {
    const offset = index * 4;
    const x = state.localSpheres[offset];
    const y = state.localSpheres[offset + 1];
    const z = state.localSpheres[offset + 2];
    state.worldSpheres[offset] = e[0] * x + e[4] * y + e[8] * z + e[12];
    state.worldSpheres[offset + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
    state.worldSpheres[offset + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
    state.worldSpheres[offset + 3] = state.localSpheres[offset + 3] * maxScale;
  }
  state.worldBounds.copy(state.sourceBounds).applyMatrix4(mesh.matrixWorld);
  return true;
}

function cacheFrustum(frustum: any, state: GrassCullState): boolean {
  const planes = frustum.planes as Array<{ normal: Vector3; constant: number }>;
  let changed = !state.hasFrustum;
  let offset = 0;
  for (const plane of planes) {
    for (let component = 0; component < 4; component += 1) {
      const value = component === 0 ? plane.normal.x : component === 1 ? plane.normal.y : component === 2 ? plane.normal.z : plane.constant;
      if (!changed && state.frustumPlanes[offset] !== value) changed = true;
      if (changed) state.frustumPlanes[offset] = value;
      offset += 1;
    }
  }
  state.hasFrustum = true;
  return changed;
}

/** Count the original batch budget when its cached full bounds touch the view. */
export function grassVisibleBatchSourceCount(state: GrassCullState, frustum: any): number {
  return frustum.intersectsSphere(state.worldBounds) ? state.sourceCount : 0;
}

/** Compact visible clumps only when the view or mesh transform changes. */
export function updateGrassCullVisibility(mesh: any, state: GrassCullState, frustum: any, swayMargin = 0.3): boolean {
  mesh.updateWorldMatrix(true, false);
  const transformChanged = cacheWorldSpheres(mesh, state);
  const frustumChanged = cacheFrustum(frustum, state);
  const marginChanged = state.swayMargin !== swayMargin;
  if (!transformChanged && !frustumChanged && !marginChanged) return false;
  state.swayMargin = swayMargin;
  state.visibilityPasses += 1;

  const planes = frustum.planes as Array<{ normal: Vector3; constant: number }>;
  let nextCount = 0;
  for (let index = 0; index < state.sourceCount; index += 1) {
    const offset = index * 4;
    const x = state.worldSpheres[offset];
    const y = state.worldSpheres[offset + 1];
    const z = state.worldSpheres[offset + 2];
    const radius = state.worldSpheres[offset + 3] + swayMargin;
    let visible = true;
    for (const plane of planes) {
      if (plane.normal.x * x + plane.normal.y * y + plane.normal.z * z + plane.constant < -radius) {
        visible = false;
        break;
      }
    }
    if (visible) state.nextVisible[nextCount++] = index;
  }

  let changed = nextCount !== state.visibleCount;
  for (let index = 0; !changed && index < nextCount; index += 1) {
    changed = state.nextVisible[index] !== state.visible[index];
  }
  if (!changed) return false;

  const matrixTarget = mesh.instanceMatrix.array as Float32Array;
  const colourTarget = mesh.instanceColor?.array as Float32Array | undefined;
  for (let targetIndex = 0; targetIndex < nextCount; targetIndex += 1) {
    const sourceIndex = state.nextVisible[targetIndex];
    const matrixSourceOffset = sourceIndex * 16;
    const matrixTargetOffset = targetIndex * 16;
    for (let element = 0; element < 16; element += 1) {
      matrixTarget[matrixTargetOffset + element] = state.matrices[matrixSourceOffset + element];
    }
    if (state.colours && colourTarget) {
      const colourSourceOffset = sourceIndex * 3;
      const colourTargetOffset = targetIndex * 3;
      for (let channel = 0; channel < 3; channel += 1) {
        colourTarget[colourTargetOffset + channel] = state.colours[colourSourceOffset + channel];
      }
    }
  }
  mesh.count = nextCount;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

  const previous = state.visible;
  state.visible = state.nextVisible;
  state.nextVisible = previous;
  state.visibleCount = nextCount;
  return true;
}
