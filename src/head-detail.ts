// @ts-expect-error Runtime Three module has no local declarations.
import { Vector3 } from 'three';

export type HeadDetailPolicy = 'screen' | 'reduced';

interface HeadDetail {
  id: string;
  mesh: any;
  full: any;
  lod: any;
  policy: HeadDetailPolicy;
}

// Promote only when the head becomes large enough for the reduced scan to be
// conspicuous. Separate thresholds prevent repeated swaps near the boundary.
const PROMOTE_PIXELS = 260;
const DEMOTE_PIXELS = 230;
// Elon and Mark have roughly one million full-head triangles each. Their
// measured wide/fire views remain reduced without sacrificing the confirmed
// large foreground repair; Sam and Jensen can use the lower threshold.
const LARGE_SCAN_PROMOTE_PIXELS = 340;
const LARGE_SCAN_DEMOTE_PIXELS = 300;
const worldCenter = new Vector3();
const viewCenter = new Vector3();
const projectedCenter = new Vector3();

/** Keep every large visible head detailed, including a bystander during an orbit. */
export function updateHeadDetails(details: HeadDetail[], camera: any, focus: string | null, outputHeight: number): void {
  for (const detail of details) {
    const { mesh, full, lod } = detail;
    if (detail.policy === 'reduced') {
      mesh.geometry = lod;
      continue;
    }
    if (detail.id === focus) {
      mesh.geometry = full;
      continue;
    }
    if (!full.boundingSphere) full.computeBoundingSphere();
    const sphere = full.boundingSphere;
    if (!sphere || !Number.isFinite(sphere.radius) || sphere.radius <= 0 || !Number.isFinite(outputHeight) || outputHeight <= 0) {
      mesh.geometry = full;
      continue;
    }

    worldCenter.copy(sphere.center);
    // The retained heads are rigidly weighted to their head bone. Applying the
    // skin transform to the rest-space centre tracks the animated head, rather
    // than its unmoving rest position or the selected person's camera target.
    if (mesh.isSkinnedMesh) mesh.applyBoneTransform(0, worldCenter);
    worldCenter.applyMatrix4(mesh.matrixWorld);
    viewCenter.copy(worldCenter).applyMatrix4(camera.matrixWorldInverse);
    const depth = -viewCenter.z;
    const radius = sphere.radius * mesh.matrixWorld.getMaxScaleOnAxis();
    if (!Number.isFinite(depth) || !Number.isFinite(radius)) {
      mesh.geometry = full;
      continue;
    }
    if (depth + radius <= 0 || depth - radius > camera.far) {
      mesh.geometry = lod;
      continue;
    }
    if (depth <= radius) {
      mesh.geometry = full;
      continue;
    }

    const projection = camera.projectionMatrix.elements;
    const radiusX = radius * projection[0] / depth;
    const radiusY = radius * projection[5] / depth;
    projectedCenter.copy(worldCenter).project(camera);
    const visible = Math.abs(projectedCenter.x) <= 1 + radiusX && Math.abs(projectedCenter.y) <= 1 + radiusY;
    const pixels = radiusY * outputHeight;
    const largeScan = detail.id === 'elon' || detail.id === 'mark';
    const threshold = mesh.geometry === full
      ? (largeScan ? LARGE_SCAN_DEMOTE_PIXELS : DEMOTE_PIXELS)
      : (largeScan ? LARGE_SCAN_PROMOTE_PIXELS : PROMOTE_PIXELS);
    mesh.geometry = visible && pixels >= threshold ? full : lod;
  }
}
