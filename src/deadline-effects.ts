/**
 * Deadline effects candidate. Renderer-independent, absolute visible seconds.
 * Allocate output records once; sampleInto functions allocate nothing.
 * Weather is supplied by Environment's reviewed sampleWeatherField contract.
 */
export const EFFECTS_LOOP_SECONDS = 120;
export const EFFECTS_SCENE_SEED = 20260930;
export const EFFECTS_GUST_ID = 'environment.gust.primary-01';

export interface EffectPoint { readonly x: number; readonly y: number; readonly z: number }
export interface EffectsWeatherSample {
  readonly windVelocityMps: EffectPoint;
  readonly gust01: number;
}
export interface GestureEnergyInput {
  readonly mode?: string;
  readonly pressure01?: number;
  readonly energy01?: number;
  readonly gestureEnergy?: number;
  readonly channels?: Readonly<Record<string, number>> | null;
}
export interface SpellEffectsSample {
  clockSeconds: number;
  sourceSeconds: number;
  motionScale: number;
  pressure01: number;
  energy01: number;
  radiusScale: number;
  lightScale: number;
  phase: 'quiet' | 'gather' | 'peak' | 'return';
}
export interface HearthEffectsSample {
  clockSeconds: number;
  motionScale: number;
  smokeDriftX: number;
  smokeDriftZ: number;
  emberDriftX: number;
  emberDriftZ: number;
  riseGain: number;
  lightScale: number;
  gust01: number;
}

const TAU = Math.PI * 2;
const finite = (value: number, fallback = 0): number => Number.isFinite(value) ? value : fallback;
const clamp = (value: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, value));
const unit = (value: number): number => clamp(finite(value), 0, 1);
const smooth = (value: number): number => { const x = unit(value); return x * x * (3 - 2 * x); };
const distance = (a: EffectPoint, b: EffectPoint): number =>
  Math.hypot(finite(a.x - b.x), finite(a.y - b.y), finite(a.z - b.z));

/** Exact frozen reference at zero motion; callers use this clock for posed anchors too. */
export function effectsVisibleSeconds(sceneVisibleSeconds: number, motionScale = 1): number {
  if (unit(motionScale) === 0) return 0;
  const t = finite(sceneVisibleSeconds);
  return ((t % EFFECTS_LOOP_SECONDS) + EFFECTS_LOOP_SECONDS) % EFFECTS_LOOP_SECONDS;
}

// One modest director envelope; no actor-specific independent clock.
const SCORE_TIMES = [0, 14, 34, 44, 54, 76, 98, 112, 120] as const;
const SCORE_ENERGY = [.48, .48, .74, .82, .66, .62, .58, .48, .48] as const;
function scoreEnergy(t: number): number {
  for (let i = 1; i < SCORE_TIMES.length; i++) {
    if (t <= SCORE_TIMES[i]) {
      const p = smooth((t - SCORE_TIMES[i - 1]) / (SCORE_TIMES[i] - SCORE_TIMES[i - 1]));
      return SCORE_ENERGY[i - 1] + (SCORE_ENERGY[i] - SCORE_ENERGY[i - 1]) * p;
    }
  }
  return SCORE_ENERGY[0];
}

export function createSpellEffectsSample(): SpellEffectsSample {
  return { clockSeconds: 0, sourceSeconds: 0, motionScale: 1, pressure01: 0,
    energy01: .48, radiusScale: 1, lightScale: .82, phase: 'quiet' };
}
export function createHearthEffectsSample(): HearthEffectsSample {
  return { clockSeconds: 0, motionScale: 1, smokeDriftX: 0, smokeDriftZ: 0,
    emberDriftX: 0, emberDriftZ: 0, riseGain: 1, lightScale: 1, gust01: 0 };
}

/**
 * Pass accepted pilot.output, the deadline acting adapter, or undefined.
 * no-op/null means fallback, never a stale previous pressure write.
 * Actor phase supplies a stable breathing phase only; body source conversion remains root-owned.
 */
export function sampleSpellEffectsInto(
  out: SpellEffectsSample, sceneVisibleSeconds: number, motionScale: number,
  support: EffectPoint, shape: EffectPoint, orb: EffectPoint,
  actorPhaseSourceSeconds = 0, gesture?: GestureEnergyInput | null,
): SpellEffectsSample {
  const m = unit(motionScale);
  const t = effectsVisibleSeconds(sceneVisibleSeconds, m);
  const span = distance(support, shape);
  const envelope = scoreEnergy(t);
  const posedPressure = unit((.36 - span) / .20);
  const acceptsGesture = gesture != null && gesture.mode !== 'no-op';
  const suppliedPressure = acceptsGesture
    ? gesture.pressure01 ?? gesture.channels?.['spell.pressure-delta-01'] ?? gesture.gestureEnergy : undefined;
  const fallbackPressure = unit(posedPressure * .55 + (envelope - .48) * .65);
  const pressure = m === 0 ? 0 : unit(
    suppliedPressure !== undefined && Number.isFinite(suppliedPressure) ? suppliedPressure : fallbackPressure,
  ) * m;
  const suppliedEnergy = acceptsGesture ? gesture.energy01 : undefined;
  const energy = m === 0 ? .48 : unit(
    suppliedEnergy !== undefined && Number.isFinite(suppliedEnergy)
      ? suppliedEnergy : envelope + pressure * .08,
  );
  const breath = Math.sin(TAU * 15 * t / 120 + finite(actorPhaseSourceSeconds) * .17) * .015 * m;
  const spanScale = clamp(span / .32, .78, 1.06);
  // Anchor-centre clearance is a conservative guard, not a mesh-contact certificate.
  const clearance = Math.max(0, Math.min(distance(support, orb), distance(shape, orb)) - .020);
  const safeScale = clamp(clearance / (.115 * 1.08), .15, 1.06);
  const radiusScale = Math.min(safeScale, spanScale * (1 - pressure * .10) + breath);
  out.clockSeconds = t;
  out.sourceSeconds = t * 2; // exactly one visible -> source conversion
  out.motionScale = m;
  out.pressure01 = pressure;
  out.energy01 = energy;
  out.radiusScale = clamp(radiusScale, .15, 1.06);
  out.lightScale = .70 + energy * .30; // never brighter than the retained light cap
  out.phase = t < 14 || t >= 112 ? 'quiet' : t < 34 ? 'gather' : t < 54 ? 'peak' : 'return';
  return out;
}

/**
 * Bounded age-weighted displacement, derived from the same Environment sample
 * as foliage. This approximates transport without particle state or integration.
 * Shader rise remains buoyant; this sample only adds modest gust lift/drift.
 */
export function sampleHearthEffectsInto(
  out: HearthEffectsSample, sceneVisibleSeconds: number, motionScale: number,
  weather: EffectsWeatherSample,
): HearthEffectsSample {
  const m = unit(motionScale);
  const t = effectsVisibleSeconds(sceneVisibleSeconds, m);
  let x = finite(weather.windVelocityMps.x);
  let z = finite(weather.windVelocityMps.z);
  const speed = Math.hypot(x, z);
  if (speed > 1) { x /= speed; z /= speed; }
  const gust = unit(weather.gust01) * m;
  out.clockSeconds = t;
  out.motionScale = m;
  out.smokeDriftX = x * .65 * m;
  out.smokeDriftZ = z * .65 * m;
  out.emberDriftX = x * .42 * m;
  out.emberDriftZ = z * .42 * m;
  out.riseGain = 1 + gust * .10;
  out.gust01 = gust;
  out.lightScale = 1 + m * (
    .025 * Math.sin(TAU * 17 * t / 120) + .015 * Math.sin(TAU * 29 * t / 120 + .8)
  ) - gust * .015;
  return out;
}
