// @ts-expect-error The scene uses the installed Three.js runtime without local declarations.
import { Frustum, Matrix4, type Box3, type Camera, type InstancedMesh } from 'three';

/** One camera-space frustum shared by every forest batch; null means the view is unchanged. */
export class CameraFrustumCache {
  private readonly frustum = new Frustum();
  private readonly viewProjection = new Matrix4();
  private readonly projection = new Matrix4();
  private readonly worldInverse = new Matrix4();
  private initialized = false;
  private coordinateSystem = 0;
  private reversedDepth = false;

  update(camera: Camera): Frustum | null {
    camera.updateWorldMatrix(true, false);
    if (
      this.initialized &&
      this.projection.equals(camera.projectionMatrix) &&
      this.worldInverse.equals(camera.matrixWorldInverse) &&
      this.coordinateSystem === camera.coordinateSystem &&
      this.reversedDepth === camera.reversedDepth
    ) return null;

    this.viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.viewProjection, camera.coordinateSystem, camera.reversedDepth);
    this.projection.copy(camera.projectionMatrix);
    this.worldInverse.copy(camera.matrixWorldInverse);
    this.coordinateSystem = camera.coordinateSystem;
    this.reversedDepth = camera.reversedDepth;
    this.initialized = true;
    return this.frustum;
  }
}

/** Repack only when the visible tree indices change, preserving source order. */
export class ConservativeInstanceCuller {
  private readonly sourceMatrices: Float32Array;
  private readonly sourceColours: Float32Array | null;
  private visibleIndices: number[];

  constructor(
    private readonly mesh: InstancedMesh,
    private readonly bounds: readonly Box3[],
  ) {
    const instanceCount = mesh.count;
    if (bounds.length !== instanceCount) throw new Error('Conifer bounds must match the source instance count.');
    this.sourceMatrices = (mesh.instanceMatrix.array as Float32Array).slice();
    this.sourceColours = mesh.instanceColor
      ? (mesh.instanceColor.array as Float32Array).slice()
      : null;
    this.visibleIndices = Array.from({length: instanceCount}, (_, index) => index);
  }

  /** Bounds already include the full geometry transform and wind envelope. */
  update(frustum: Frustum): boolean {
    const nextIndices: number[] = [];
    for (let index = 0; index < this.bounds.length; index += 1) {
      if (frustum.intersectsBox(this.bounds[index])) nextIndices.push(index);
    }
    if (this.sameIndices(nextIndices)) return false;

    const matrices = this.mesh.instanceMatrix.array as Float32Array;
    const colours = this.mesh.instanceColor?.array as Float32Array | undefined;
    for (let target = 0; target < nextIndices.length; target += 1) {
      const source = nextIndices[target];
      matrices.set(this.sourceMatrices.subarray(source * 16, source * 16 + 16), target * 16);
      if (colours && this.sourceColours) {
        colours.set(this.sourceColours.subarray(source * 3, source * 3 + 3), target * 3);
      }
    }

    this.mesh.count = nextIndices.length;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (colours) this.mesh.instanceColor!.needsUpdate = true;
    this.visibleIndices = nextIndices;
    return true;
  }

  get visibleCount(): number { return this.visibleIndices.length; }

  private sameIndices(next: readonly number[]): boolean {
    if (next.length !== this.visibleIndices.length) return false;
    return next.every((value, index) => value === this.visibleIndices[index]);
  }
}
