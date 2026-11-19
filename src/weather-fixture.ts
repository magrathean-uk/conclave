import type { WeatherConfig } from './weather';
import { WEATHER_LOOP_SECONDS } from './weather';

/**
 * Provisional CPU fixture only. The 54–76 s disturbance is a proposal for the
 * director's single authored score, not an independent runtime schedule.
 */
function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const child of Object.values(value as Record<string, unknown>)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}

const fixture: WeatherConfig = {
  loopSeconds: WEATHER_LOOP_SECONDS,
  sceneSeed: 20260930,
  maxWindSpeedMps: 1.0,
  ambient: {
    id: 'clearing-ambient-flow',
    directionXZ: { x: 1, z: 0 },
    meanSpeedMps: 0.055,
    amplitudeMps: 0.018,
    spatialWavenumberRadPerM: 0.16,
    temporalCyclesPerLoop: 3,
  },
  events: [
    {
      id: 'environment.gust.primary-01',
      startVisibleSeconds: 54,
      durationSeconds: 22,
      frontDirectionXZ: { x: 1, z: 0 },
      windDirectionXZ: { x: 1, z: 0 },
      startAlongM: -12,
      frontSpeedMps: 1,
      frontCoreHalfWidthM: 0.85,
      frontFeatherWidthM: 1.25,
      crossCentreM: 0,
      crossCoreHalfWidthM: 18,
      crossFeatherWidthM: 6,
      temporalRampSeconds: 3,
      peakGust01: 0.92,
      peakWindSpeedMps: 0.72,
      seedGainVariation: 0.04,
    },
  ],
  foliage: {
    tree: { maxSwayDisplacementM: 0.085, maxFlutterDisplacementM: 0.006, flutterCyclesPerLoop: 2, ambientWeight: 0.18, gustWeight: 0.82 },
    branch: { maxSwayDisplacementM: 0.15, maxFlutterDisplacementM: 0.018, flutterCyclesPerLoop: 8, ambientWeight: 0.12, gustWeight: 0.88 },
    'leaf-cluster': { maxSwayDisplacementM: 0.034, maxFlutterDisplacementM: 0.009, flutterCyclesPerLoop: 30, ambientWeight: 0.08, gustWeight: 0.92 },
    'willow-strand': { maxSwayDisplacementM: 0.13, maxFlutterDisplacementM: 0.019, flutterCyclesPerLoop: 14, ambientWeight: 0.12, gustWeight: 0.88 },
    'grass-clump': { maxSwayDisplacementM: 0.045, maxFlutterDisplacementM: 0.012, flutterCyclesPerLoop: 42, ambientWeight: 0.1, gustWeight: 0.9 },
    'fern-frond': { maxSwayDisplacementM: 0.052, maxFlutterDisplacementM: 0.012, flutterCyclesPerLoop: 24, ambientWeight: 0.12, gustWeight: 0.88 },
  },
  effects: {
    // Provisional values from the unintegrated director wind contract.
    smoke: { horizontalWindScale: 0.72, updraftBaseMps: 0.16, updraftAtFullGustMps: 0.22 },
    ember: { horizontalWindScale: 1.35, updraftBaseMps: 0.32, updraftAtFullGustMps: 0.18 },
    cloth: { horizontalWindScale: 0.055, updraftBaseMps: 0, updraftAtFullGustMps: 0 },
  },
};

/** Pinned fixture seed; future runtime wiring must source event data from score. */
export const PROVISIONAL_WEATHER_FIXTURE = deepFreeze(fixture);
