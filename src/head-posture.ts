// Head-only compensation for the inherited forward bias in the original cast clips.
// @ts-expect-error Runtime Three module has no local declarations.
import { Quaternion, Vector3 } from 'three';
import type { PoseNode } from './ensemble-acting';

type WorldPoseNode = PoseNode & {
  getWorldQuaternion?: (target: Quaternion) => Quaternion;
};

/**
 * Call after the original mixer and expressive Head overlay. The parent pose is
 * read, never changed. The source's local head expression survives while the
 * inherited chest/spine pitch no longer makes every head lean forward.
 */
export function createHeadPostureCorrection(node: PoseNode) {
  const head = node as WorldPoseNode;
  const parent = head.parent as WorldPoseNode | null | undefined;
  if (!head.getWorldQuaternion || !parent?.getWorldQuaternion) return null;
  const parentQ = new Quaternion(), worldQ = new Quaternion(), localQ = new Quaternion();
  const inverseParent = new Quaternion(), delta = new Quaternion();
  const right = new Vector3(), forward = new Vector3(), parentUp = new Vector3();
  const up = new Vector3(0, 1, 0);
  let lastRadians = 0;
  return {
    apply() {
      parent.getWorldQuaternion!(parentQ);
      // Horizontal actor-right is stable under scene yaw and retained torso roll.
      right.set(1, 0, 0).applyQuaternion(parentQ); right.y = 0;
      if (right.lengthSq() < 1e-8) { lastRadians = 0; return; }
      right.normalize(); forward.crossVectors(right, up);
      parentUp.set(0, 1, 0).applyQuaternion(parentQ);
      const inheritedPitch = Math.atan2(parentUp.dot(forward), parentUp.y);
      // Original local source Head pitch is ~2–4 degrees. Remove inherited
      // torso flexion and half a degree of shared bias, preserving that motion.
      const requested = -inheritedPitch - Math.PI / 360;
      // This safety envelope is well beyond the audited source path, but bounded
      // for malformed/future poses; ordinary source samples never hit its cap.
      lastRadians = Math.max(-Math.PI / 10, Math.min(Math.PI / 10, requested));
      localQ.set(head.quaternion.x, head.quaternion.y, head.quaternion.z, head.quaternion.w);
      worldQ.copy(parentQ).multiply(localQ);
      delta.setFromAxisAngle(right, lastRadians);
      inverseParent.copy(parentQ).invert();
      localQ.copy(inverseParent).multiply(delta).multiply(worldQ).normalize();
      head.quaternion.set(localQ.x, localQ.y, localQ.z, localQ.w);
    },
    state: () => ({ correctionDegrees: lastRadians * 180 / Math.PI })
  };
}
