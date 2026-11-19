/**
 * Renderer-independent shared weather candidate for live-scene v11.
 *
 * Inputs are world metres, +Y up, and absolute visible seconds. The sampler
 * has no renderer, clock, mutable cache, or previous-frame state. Event data
 * is supplied by its caller so an eventual director-score adapter can own the
 * schedule. This file is a candidate only; it is not imported by active src/.
 */

export const WEATHER_LOOP_SECONDS = 120 as const;

export type Vec2XZ = Readonly<{ x: number; z: number }>;
export type Vec3 = Readonly<{ x: number; y: number; z: number }>;

export type GustEvent = Readonly<{
  /** Stable score event name; also names the event seed shared by consumers. */
  id: string;
  /** Visible seconds in one loop. Event windows may not cross the loop seam. */
  startVisibleSeconds: number;
  durationSeconds: number;
  /** Direction the spatial front travels through the clearing. */
  frontDirectionXZ: Vec2XZ;
  /** Horizontal airflow direction caused by the event. */
  windDirectionXZ: Vec2XZ;
  /** Front centre at event start, measured along frontDirectionXZ. */
  startAlongM: number;
  frontSpeedMps: number;
  frontCoreHalfWidthM: number;
  frontFeatherWidthM: number;
  crossCentreM: number;
  crossCoreHalfWidthM: number;
  crossFeatherWidthM: number;
  temporalRampSeconds: number;
  peakGust01: number;
  peakWindSpeedMps: number;
  /** Small stable event-level variation, not per-frame noise. Range [0,.25]. */
  seedGainVariation: number;
}>;

export type FoliageKind = 'tree' | 'branch' | 'leaf-cluster' | 'willow-strand' | 'grass-clump' | 'fern-frond';
export type EffectKind = 'smoke' | 'ember' | 'cloth';

export type FoliageResponse = Readonly<{
  /** Maximum broad displacement at full compliance and full root-to-tip weight. */
  maxSwayDisplacementM: number;
  /** Additional upper bound for the faster secondary flutter. */
  maxFlutterDisplacementM: number;
  flutterCyclesPerLoop: number;
  ambientWeight: number;
  gustWeight: number;
}>;

export type EffectResponse = Readonly<{
  horizontalWindScale: number;
  updraftBaseMps: number;
  updraftAtFullGustMps: number;
}>;

export type WeatherConfig = Readonly<{
  loopSeconds: typeof WEATHER_LOOP_SECONDS;
  sceneSeed: number;
  maxWindSpeedMps: number;
  ambient: Readonly<{
    id: string;
    directionXZ: Vec2XZ;
    meanSpeedMps: number;
    amplitudeMps: number;
    spatialWavenumberRadPerM: number;
    temporalCyclesPerLoop: number;
  }>;
  events: readonly GustEvent[];
  foliage: Readonly<Record<FoliageKind, FoliageResponse>>;
  effects: Readonly<Record<EffectKind, EffectResponse>>;
}>;

export type EventIdentity = Readonly<{ id: string; seed: number; gust01: number }>;

export type WeatherSample = Readonly<{
  /** Input time wrapped to [0, 120), in visible seconds. */
  visibleSeconds: number;
  /** Horizontal world airflow in metres per second; y is exactly zero. */
  windVelocityMps: Vec3;
  windDirectionXZ: Vec2XZ;
  windSpeedMps: number;
  gust01: number;
  /** Strongest active event at this position/time, shared by all consumers. */
  primaryEvent: EventIdentity | null;
}>;

export type VegetationMotionInput = Readonly<{
  worldPositionM: Vec3;
  visibleSeconds: number;
  stableObjectId: string;
  kind: FoliageKind;
  /** 0 at fixed root/attachment; 1 at free tip. */
  rootToTipWeight: number;
  /** 0 is fully compliant; 1 is rigid. High stiffness moves less. */
  stiffness01: number;
  /** Reduced-motion control, clamped to [0,1], applied once to final output. */
  motionScale: number;
}>;

export type VegetationMotionSample = Readonly<{
  /** World-space vertex displacement in metres, relative to its fixed pivot. */
  displacementM: Vec3;
  /** Stable identity values let consumers share QA/debug attribution. */
  objectSeed: number;
  phaseRadians: number;
  rootToTipWeight: number;
  stiffness01: number;
  compliance01: number;
  primaryEvent: EventIdentity | null;
}>;

export type EffectFlowSample = Readonly<{
  kind: EffectKind;
  /** Transport/updraft velocity in metres per second, including vertical rise. */
  flowVelocityMps: Vec3;
  gust01: number;
  primaryEvent: EventIdentity | null;
}>;

const TAU = Math.PI * 2;
const UINT32_RANGE = 0x1_0000_0000;
const EPSILON = 1e-12;
const FOLIAGE_KINDS: readonly FoliageKind[] = [
  'tree', 'branch', 'leaf-cluster', 'willow-strand', 'grass-clump', 'fern-frond',
];
const EFFECT_KINDS: readonly EffectKind[] = ['smoke', 'ember', 'cloth'];

function requireFinite(value: number, label: string): number {
  if (!Number.isFinite(value)) throw new RangeError(`${label} must be finite`);
  return value;
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function positiveModulo(value: number, period: number): number {
  return ((value % period) + period) % period;
}

function smoothQuintic(value: number): number {
  const x = clamp01(value);
  return x * x * x * (x * (x * 6 - 15) + 10);
}

function plateauWindow(distanceM: number, coreHalfWidthM: number, featherWidthM: number): number {
  const distance = Math.abs(distanceM);
  if (distance <= coreHalfWidthM) return 1;
  if (distance >= coreHalfWidthM + featherWidthM) return 0;
  return 1 - smoothQuintic((distance - coreHalfWidthM) / featherWidthM);
}

function normalizeXZ(vector: Vec2XZ): Vec2XZ {
  const x = requireFinite(vector.x, 'direction.x');
  const z = requireFinite(vector.z, 'direction.z');
  const length = Math.hypot(x, z);
  if (length <= EPSILON) throw new RangeError('horizontal direction must be non-zero');
  return Object.freeze({ x: x / length, z: z / length });
}

function validatePosition(position: Vec3): Vec3 {
  return {
    x: requireFinite(position.x, 'worldPositionM.x'),
    y: requireFinite(position.y, 'worldPositionM.y'),
    z: requireFinite(position.z, 'worldPositionM.z'),
  };
}

function validateMotionScale(motionScale: number): number {
  return clamp01(requireFinite(motionScale, 'motionScale'));
}

/**
 * Domain-separated, stable 32-bit hash. String IDs are intentionally required:
 * mesh traversal order and instance allocation order must not affect seeds.
 */
export function stableWeatherHash32(sceneSeed: number, domain: 'object' | 'event' | 'ambient', stableId: string): number {
  const seed = requireFinite(sceneSeed, 'sceneSeed');
  if (!Number.isInteger(seed)) throw new RangeError('sceneSeed must be an integer');
  if (!stableId || typeof stableId !== 'string') throw new RangeError('stableId must be a non-empty string');
  let hash = 0x811c9dc5 ^ (Math.trunc(seed) >>> 0);
  const input = `${domain}\u0000${stableId}`;
  for (const character of input) {
    const codePoint = character.codePointAt(0) ?? 0;
    hash = Math.imul(hash ^ codePoint, 0x01000193) >>> 0;
  }
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x7feb352d) >>> 0;
  hash ^= hash >>> 15;
  hash = Math.imul(hash, 0x846ca68b) >>> 0;
  hash ^= hash >>> 16;
  return hash >>> 0;
}

/** Same event ID and scene seed always give environment and effects the same seed. */
export function stableEventSeed(sceneSeed: number, eventId: string): number {
  return stableWeatherHash32(sceneSeed, 'event', eventId);
}

export function stableObjectSeed(sceneSeed: number, objectId: string): number {
  return stableWeatherHash32(sceneSeed, 'object', objectId);
}

export function stableObjectPhaseRadians(sceneSeed: number, objectId: string): number {
  return stableObjectSeed(sceneSeed, objectId) / UINT32_RANGE * TAU;
}

/** Validate immutable caller-supplied config without mutating it. */
export function validateWeatherConfig(config: WeatherConfig): void {
  if (config.loopSeconds !== WEATHER_LOOP_SECONDS) throw new RangeError('loopSeconds must be exactly 120 visible seconds');
  if (!Number.isInteger(config.sceneSeed)) throw new RangeError('sceneSeed must be an integer');
  requireFinite(config.sceneSeed, 'sceneSeed');
  const maxWind = requireFinite(config.maxWindSpeedMps, 'maxWindSpeedMps');
  if (maxWind <= 0) throw new RangeError('maxWindSpeedMps must be positive');
  if (!config.ambient.id) throw new RangeError('ambient.id must be a stable non-empty ID');
  normalizeXZ(config.ambient.directionXZ);
  const ambientMean = requireFinite(config.ambient.meanSpeedMps, 'ambient.meanSpeedMps');
  const ambientAmplitude = requireFinite(config.ambient.amplitudeMps, 'ambient.amplitudeMps');
  if (ambientMean < 0 || ambientAmplitude < 0 || ambientMean < ambientAmplitude) {
    throw new RangeError('ambient mean speed must be at least its non-negative amplitude');
  }
  if (ambientMean + ambientAmplitude > maxWind) throw new RangeError('ambient speed exceeds maxWindSpeedMps');
  if (requireFinite(config.ambient.spatialWavenumberRadPerM, 'ambient.spatialWavenumberRadPerM') < 0) {
    throw new RangeError('ambient spatial wavenumber must be non-negative');
  }
  const temporalCycles = requireFinite(config.ambient.temporalCyclesPerLoop, 'ambient.temporalCyclesPerLoop');
  if (!Number.isInteger(temporalCycles) || temporalCycles < 0) throw new RangeError('ambient temporal cycles must be a non-negative integer');

  const eventIds = new Set<string>();
  for (const event of config.events) {
    if (!event.id || eventIds.has(event.id)) throw new RangeError('event IDs must be non-empty and unique');
    eventIds.add(event.id);
    const start = requireFinite(event.startVisibleSeconds, `${event.id}.startVisibleSeconds`);
    const duration = requireFinite(event.durationSeconds, `${event.id}.durationSeconds`);
    const ramp = requireFinite(event.temporalRampSeconds, `${event.id}.temporalRampSeconds`);
    if (start < 0 || duration <= 0 || start + duration > WEATHER_LOOP_SECONDS) {
      throw new RangeError(`${event.id} must fit inside one 120-second loop without crossing the seam`);
    }
    if (ramp <= 0 || ramp * 2 > duration) throw new RangeError(`${event.id} has invalid temporal ramps`);
    normalizeXZ(event.frontDirectionXZ);
    normalizeXZ(event.windDirectionXZ);
    for (const [field, value] of Object.entries({
      startAlongM: event.startAlongM,
      frontSpeedMps: event.frontSpeedMps,
      frontCoreHalfWidthM: event.frontCoreHalfWidthM,
      frontFeatherWidthM: event.frontFeatherWidthM,
      crossCentreM: event.crossCentreM,
      crossCoreHalfWidthM: event.crossCoreHalfWidthM,
      crossFeatherWidthM: event.crossFeatherWidthM,
      peakGust01: event.peakGust01,
      peakWindSpeedMps: event.peakWindSpeedMps,
      seedGainVariation: event.seedGainVariation,
    })) requireFinite(value, `${event.id}.${field}`);
    if (event.frontSpeedMps <= 0 || event.frontCoreHalfWidthM < 0 || event.frontFeatherWidthM <= 0
      || event.crossCoreHalfWidthM < 0 || event.crossFeatherWidthM <= 0) {
      throw new RangeError(`${event.id} has invalid spatial front dimensions or speed`);
    }
    if (event.peakGust01 < 0 || event.peakGust01 > 1 || event.peakWindSpeedMps < 0
      || event.seedGainVariation < 0 || event.seedGainVariation > 0.25) {
      throw new RangeError(`${event.id} has out-of-range gust, speed, or seed variation`);
    }
    if (event.peakWindSpeedMps * (1 + event.seedGainVariation) + ambientMean + ambientAmplitude > maxWind) {
      throw new RangeError(`${event.id} can exceed maxWindSpeedMps when combined with ambient flow`);
    }
  }

  for (const kind of FOLIAGE_KINDS) {
    const response = config.foliage[kind];
    for (const [field, value] of Object.entries(response)) requireFinite(value, `foliage.${kind}.${field}`);
    if (response.maxSwayDisplacementM < 0 || response.maxFlutterDisplacementM < 0
      || !Number.isInteger(response.flutterCyclesPerLoop) || response.flutterCyclesPerLoop < 0
      || response.ambientWeight < 0 || response.gustWeight < 0
      || response.ambientWeight + response.gustWeight <= 0) {
      throw new RangeError(`foliage.${kind} has an invalid response policy`);
    }
  }
  for (const kind of EFFECT_KINDS) {
    const response = config.effects[kind];
    for (const [field, value] of Object.entries(response)) requireFinite(value, `effects.${kind}.${field}`);
    if (response.horizontalWindScale < 0 || response.updraftBaseMps < 0 || response.updraftAtFullGustMps < 0) {
      throw new RangeError(`effects.${kind} has a negative coefficient`);
    }
  }
}

/** Sample ambient flow and all caller-supplied events at absolute visible time. */
export function sampleWeatherField(worldPositionM: Vec3, visibleSeconds: number, config: WeatherConfig): WeatherSample {
  validateWeatherConfig(config);
  const position = validatePosition(worldPositionM);
  const inputSeconds = requireFinite(visibleSeconds, 'visibleSeconds');
  const time = positiveModulo(inputSeconds, config.loopSeconds);
  const ambientDirection = normalizeXZ(config.ambient.directionXZ);
  const ambientPhase = stableObjectPhaseRadians(config.sceneSeed, config.ambient.id);
  const ambientSpatial = (position.x - position.z) * config.ambient.spatialWavenumberRadPerM;
  const ambientTemporal = TAU * config.ambient.temporalCyclesPerLoop * time / config.loopSeconds;
  const ambientSpeed = config.ambient.meanSpeedMps
    + config.ambient.amplitudeMps * Math.sin(ambientSpatial + ambientTemporal + ambientPhase);
  let windX = ambientDirection.x * ambientSpeed;
  let windZ = ambientDirection.z * ambientSpeed;
  let gust01 = 0;
  let primaryEvent: EventIdentity | null = null;

  for (const event of config.events) {
    const age = time - event.startVisibleSeconds;
    if (age < 0 || age > event.durationSeconds) continue;

    const temporalEnvelope = smoothQuintic(age / event.temporalRampSeconds)
      * smoothQuintic((event.durationSeconds - age) / event.temporalRampSeconds);
    const frontDirection = normalizeXZ(event.frontDirectionXZ);
    const crossDirection = { x: -frontDirection.z, z: frontDirection.x };
    const alongM = position.x * frontDirection.x + position.z * frontDirection.z;
    const crossM = position.x * crossDirection.x + position.z * crossDirection.z;
    const frontCentreM = event.startAlongM + event.frontSpeedMps * age;
    const frontEnvelope = plateauWindow(alongM - frontCentreM, event.frontCoreHalfWidthM, event.frontFeatherWidthM);
    const crossEnvelope = plateauWindow(crossM - event.crossCentreM, event.crossCoreHalfWidthM, event.crossFeatherWidthM);
    const envelope = temporalEnvelope * frontEnvelope * crossEnvelope;
    if (envelope <= 0) continue;

    const eventSeed = stableEventSeed(config.sceneSeed, event.id);
    const seedUnit = eventSeed / UINT32_RANGE;
    const seedGain = 1 + (seedUnit * 2 - 1) * event.seedGainVariation;
    const eventGust01 = clamp01(event.peakGust01 * envelope * seedGain);
    const windDirection = normalizeXZ(event.windDirectionXZ);
    const eventSpeedMps = event.peakWindSpeedMps * envelope * seedGain;
    windX += windDirection.x * eventSpeedMps;
    windZ += windDirection.z * eventSpeedMps;

    if (eventGust01 > gust01 || (eventGust01 === gust01 && (!primaryEvent || event.id < primaryEvent.id))) {
      gust01 = eventGust01;
      primaryEvent = Object.freeze({ id: event.id, seed: eventSeed, gust01: eventGust01 });
    }
  }

  let windSpeedMps = Math.hypot(windX, windZ);
  if (windSpeedMps > config.maxWindSpeedMps) {
    const scale = config.maxWindSpeedMps / windSpeedMps;
    windX *= scale;
    windZ *= scale;
    windSpeedMps = config.maxWindSpeedMps;
  }
  const windDirectionXZ = windSpeedMps > EPSILON
    ? Object.freeze({ x: windX / windSpeedMps, z: windZ / windSpeedMps })
    : ambientDirection;

  return Object.freeze({
    visibleSeconds: time,
    windVelocityMps: Object.freeze({ x: windX, y: 0, z: windZ }),
    windDirectionXZ,
    windSpeedMps,
    gust01,
    primaryEvent,
  });
}

/**
 * Sample a per-vertex world-space offset. Stiffness is inverse compliance:
 * stiffness01=0 is fully compliant, stiffness01=1 is rigid. Root weight is
 * squared; motionScale is multiplied once, after all response terms are formed.
 */
export function sampleVegetationDisplacement(
  input: VegetationMotionInput,
  config: WeatherConfig,
): VegetationMotionSample {
  const objectId = input.stableObjectId;
  if (!objectId) throw new RangeError('stableObjectId must be a stable non-empty string');
  const weight = clamp01(requireFinite(input.rootToTipWeight, 'rootToTipWeight'));
  const stiffness01 = clamp01(requireFinite(input.stiffness01, 'stiffness01'));
  const compliance01 = 1 - stiffness01;
  const motionScale = validateMotionScale(input.motionScale);
  const weather = sampleWeatherField(input.worldPositionM, input.visibleSeconds, config);
  const policy = config.foliage[input.kind];
  const objectSeed = stableObjectSeed(config.sceneSeed, objectId);
  const phaseRadians = objectSeed / UINT32_RANGE * TAU;
  const windLevel01 = clamp01(weather.windSpeedMps / config.maxWindSpeedMps);
  const responseSignal01 = clamp01(
    policy.ambientWeight * windLevel01 + policy.gustWeight * weather.gust01,
  );
  const rootedCompliance = weight * weight * compliance01;
  const response01 = responseSignal01 * rootedCompliance;
  const broadDisplacementM = policy.maxSwayDisplacementM * response01;
  const flutterM = Math.sin(
    phaseRadians + TAU * policy.flutterCyclesPerLoop * weather.visibleSeconds / config.loopSeconds,
  ) * policy.maxFlutterDisplacementM * response01;
  const perpendicular = { x: -weather.windDirectionXZ.z, z: weather.windDirectionXZ.x };
  const unscaledX = weather.windDirectionXZ.x * broadDisplacementM + perpendicular.x * flutterM;
  const unscaledZ = weather.windDirectionXZ.z * broadDisplacementM + perpendicular.z * flutterM;

  return Object.freeze({
    displacementM: Object.freeze({ x: unscaledX * motionScale, y: 0, z: unscaledZ * motionScale }),
    objectSeed,
    phaseRadians,
    rootToTipWeight: weight,
    stiffness01,
    compliance01,
    primaryEvent: weather.primaryEvent,
  });
}

/**
 * Pure flow input for existing effects/animation solvers. Coefficients live in
 * the caller's immutable config and are provisional. The complete output,
 * including smoke/ember updraft, receives motionScale exactly once.
 */
export function sampleEffectFlow(
  worldPositionM: Vec3,
  visibleSeconds: number,
  kind: EffectKind,
  motionScale: number,
  config: WeatherConfig,
): EffectFlowSample {
  const scale = validateMotionScale(motionScale);
  const weather = sampleWeatherField(worldPositionM, visibleSeconds, config);
  const response = config.effects[kind];
  const riseMps = response.updraftBaseMps + response.updraftAtFullGustMps * weather.gust01;
  return Object.freeze({
    kind,
    flowVelocityMps: Object.freeze({
      x: weather.windVelocityMps.x * response.horizontalWindScale * scale,
      y: riseMps * scale,
      z: weather.windVelocityMps.z * response.horizontalWindScale * scale,
    }),
    gust01: weather.gust01,
    primaryEvent: weather.primaryEvent,
  });
}
