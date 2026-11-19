/** Drive the proof asset's actual head morph from the existing acting envelope. */
interface SamBrowHead {
  isSkinnedMesh?: boolean;
  morphTargetDictionary?: Record<string, number>;
  morphTargetInfluences?: number[];
}
interface SamBrowRoot {
  getObjectByName(name: string): unknown;
}
interface SamBrowSample {
  controlledPeak: number;
}

export function createSamBrowActingAdapter(root: SamBrowRoot) {
  const head = root.getObjectByName('Sam_Head') as SamBrowHead | undefined;
  const index = head?.morphTargetDictionary?.SamBrowConcentration;
  const influences = head?.morphTargetInfluences;
  if (!head?.isSkinnedMesh || !influences || !Number.isInteger(index) || index! < 0 || index! >= influences.length) {
    throw new Error('Sam brow proof is missing its skinned head morph.');
  }
  const slot = index!;
  return {
    get weight(): number { return influences[slot]; },
    applyAfterMixer(sample: SamBrowSample, motionScale: number): void {
      if (!Number.isFinite(sample.controlledPeak) || !Number.isFinite(motionScale)) {
        throw new TypeError('Sam brow inputs must be finite.');
      }
      const peak = Math.max(0, Math.min(1, sample.controlledPeak));
      const motion = Math.max(0, Math.min(1, motionScale));
      influences[slot] = peak * motion;
    },
    dispose(): void { influences[slot] = 0; },
  };
}
