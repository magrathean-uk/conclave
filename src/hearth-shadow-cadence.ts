export const FIRE_SHADOW_CADENCE_HZ = 8;
const FIRE_SHADOW_BUCKET_EPSILON = 0.000001;

export function fireShadowBucket(timeSeconds: number): number {
  return Math.floor(timeSeconds * FIRE_SHADOW_CADENCE_HZ + FIRE_SHADOW_BUCKET_EPSILON);
}

export function fireShadowRefreshDue(bucket: number, cachedBucket: number, hasMap: boolean, force = false): boolean {
  return force || bucket !== cachedBucket || !hasMap;
}

export function skyShadowRefreshDue(tick: number, lastTick: number, fireDue: boolean): boolean {
  // A backwards tick is a loop rollover or a seek, so the old map is stale.
  return tick < lastTick || tick - lastTick > 1 || (tick !== lastTick && !fireDue);
}

export function shouldInvalidateFireShadowBucket(
  previousTime: number,
  nextTime: number,
  previousMotionStopped: boolean,
  nextMotionStopped: boolean,
): boolean {
  return nextTime < previousTime || previousMotionStopped !== nextMotionStopped;
}
