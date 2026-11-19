// Deadline wind 04: continuous ambient flex plus the existing canonical shared gust.
import { validateWeatherConfig, stableEventSeed, stableObjectPhaseRadians } from './weather';
import type { WeatherConfig } from './weather';
import { PROVISIONAL_WEATHER_FIXTURE } from './weather-fixture';

export type ScalarUniform = { value: number };
export type CompileShader = { uniforms: Record<string, unknown>; vertexShader: string };
export type SharedWeatherRuntime = {
  visibleSeconds: ScalarUniform;
  motionScale: ScalarUniform;
  config: WeatherConfig;
  declarations: string;
  update: (visibleSceneSeconds: number, motionScale: number) => void;
};
export type FoliageBinding = {
  runtime: SharedWeatherRuntime;
  uniforms: Record<string, ScalarUniform>;
  displacement: string;
};

const TAU = Math.PI * 2;
const literal = (value: number): string => {
  if (!Number.isFinite(value)) throw new RangeError('weather GLSL constant must be finite');
  const text = value.toPrecision(15);
  return text.includes('.') || text.includes('e') ? text : `${text}.0`;
};

/** Initialization only: derive shader coefficients from the existing immutable contract. */
export function createSharedWeatherRuntime(config: WeatherConfig = PROVISIONAL_WEATHER_FIXTURE): SharedWeatherRuntime {
  validateWeatherConfig(config);
  if (config.events.length !== 1 || config.events[0].id !== 'environment.gust.primary-01') {
    throw new RangeError('runtime candidate requires the single canonical gust event');
  }
  const event = config.events[0];
  const norm = (x: number, z: number) => Math.hypot(x, z);
  const frontLength = norm(event.frontDirectionXZ.x, event.frontDirectionXZ.z);
  const windLength = norm(event.windDirectionXZ.x, event.windDirectionXZ.z);
  const ambientLength = norm(config.ambient.directionXZ.x, config.ambient.directionXZ.z);
  const seedGain = 1 + (stableEventSeed(config.sceneSeed, event.id) / 4294967296 * 2 - 1) * event.seedGainVariation;
  const declarations = /* glsl */ `
uniform float uSharedVisibleSeconds;
uniform float uSharedMotionScale;
uniform float uSharedMinY;
uniform float uSharedHeight;
uniform float uSharedPhase;
uniform float uSharedCompliance;
uniform float uSharedAmbientSwayM;
uniform float uSharedAmbientFlutterM;
uniform float uSharedGustSwayM;
uniform float uSharedGustFlutterM;
uniform float uSharedBroadCycles;
uniform float uSharedFlutterCycles;
uniform float uSharedReferenceHeight;
uniform float uSharedRootLock;
uniform float uSharedResponseLag;
float sharedSmooth(float v) { float x=clamp(v,0.0,1.0); return x*x*x*(x*(x*6.0-15.0)+10.0); }
float sharedWindow(float d,float core,float feather) { return 1.0-sharedSmooth((abs(d)-core)/feather); }
// xy = world XZ wind velocity (m/s); z = gust01. Same field as WeatherSample.
vec3 sharedWeather(vec2 p,float absoluteTime) {
  float t=mod(mod(absoluteTime,120.0)+120.0,120.0);
  float ambient=${literal(config.ambient.meanSpeedMps)}+${literal(config.ambient.amplitudeMps)}*sin((p.x-p.y)*${literal(config.ambient.spatialWavenumberRadPerM)}+${literal(TAU*config.ambient.temporalCyclesPerLoop)}*t/120.0+${literal(stableObjectPhaseRadians(config.sceneSeed,config.ambient.id))});
  vec2 wind=vec2(${literal(config.ambient.directionXZ.x/ambientLength)},${literal(config.ambient.directionXZ.z/ambientLength)})*ambient;
  float age=t-${literal(event.startVisibleSeconds)};
  vec2 front=vec2(${literal(event.frontDirectionXZ.x/frontLength)},${literal(event.frontDirectionXZ.z/frontLength)});
  float envelope=sharedSmooth(age/${literal(event.temporalRampSeconds)})*sharedSmooth((${literal(event.durationSeconds)}-age)/${literal(event.temporalRampSeconds)});
  envelope*=sharedWindow(dot(p,front)-(${literal(event.startAlongM)}+${literal(event.frontSpeedMps)}*age),${literal(event.frontCoreHalfWidthM)},${literal(event.frontFeatherWidthM)});
  envelope*=sharedWindow(dot(p,vec2(-front.y,front.x))-${literal(event.crossCentreM)},${literal(event.crossCoreHalfWidthM)},${literal(event.crossFeatherWidthM)});
  float gust=clamp(${literal(event.peakGust01*seedGain)}*envelope,0.0,1.0);
  wind+=vec2(${literal(event.windDirectionXZ.x/windLength)},${literal(event.windDirectionXZ.z/windLength)})*${literal(event.peakWindSpeedMps*seedGain)}*envelope;
  float speed=length(wind); if(speed>${literal(config.maxWindSpeedMps)}) wind*=(${literal(config.maxWindSpeedMps)}/speed);
  return vec3(wind,gust);
}
// Invert the existing complete model/instance basis, including non-uniform scale.
vec3 sharedLocalOffset(mat3 basis,vec3 worldOffset) {
  vec3 a=cross(basis[1],basis[2]); float determinant=dot(basis[0],a);
  if(abs(determinant)<0.00000001) return vec3(0.0);
  return vec3(dot(a,worldOffset),dot(cross(basis[2],basis[0]),worldOffset),dot(cross(basis[0],basis[1]),worldOffset))/determinant;
}
`;
  const visibleSeconds = { value: 0 };
  const motionScale = { value: 1 };
  return {
    visibleSeconds, motionScale, config, declarations,
    update(visibleSceneSeconds, scale) {
      if (!Number.isFinite(visibleSceneSeconds) || !Number.isFinite(scale)) throw new RangeError('weather clock/scale must be finite');
      // Two scalar assignments. No sampling, allocation, accumulated time, or buffer writes.
      visibleSeconds.value = ((visibleSceneSeconds % 120) + 120) % 120;
      motionScale.value = Math.max(0, Math.min(1, scale));
    },
  };
}


export type FoliageProfile = Readonly<{ambientSwayM:number;ambientFlutterM:number;gustSwayM:number;gustFlutterM:number;broadCycles:number;flutterCycles:number;compliance:number;lagSeconds:number;referenceHeightM:number;rootLockFraction:number}>;
export const FOLIAGE_PROFILES: Readonly<Record<'conifer'|'willow'|'grass'|'fern',FoliageProfile>> = Object.freeze({
  conifer:Object.freeze({ambientSwayM:.15,ambientFlutterM:.056,gustSwayM:.40,gustFlutterM:.035,broadCycles:16,flutterCycles:144,compliance:.9,lagSeconds:.25,referenceHeightM:4.5,rootLockFraction:.30}),
  willow:Object.freeze({ambientSwayM:.070,ambientFlutterM:.044,gustSwayM:.17,gustFlutterM:.022,broadCycles:24,flutterCycles:132,compliance:.85,lagSeconds:.12,referenceHeightM:3.8,rootLockFraction:0}),
  grass:Object.freeze({ambientSwayM:.066,ambientFlutterM:.039,gustSwayM:.055,gustFlutterM:.018,broadCycles:24,flutterCycles:180,compliance:.9,lagSeconds:.05,referenceHeightM:.5,rootLockFraction:0}),
  fern:Object.freeze({ambientSwayM:.054,ambientFlutterM:.027,gustSwayM:.065,gustFlutterM:.013,broadCycles:24,flutterCycles:108,compliance:.8,lagSeconds:.1,referenceHeightM:.7,rootLockFraction:0}),
});

/** Ambient flex is in metres, rather than being attenuated by the tiny m/s/maxWind ratio twice. */
export function createFoliageBinding(runtime: SharedWeatherRuntime, kind: 'conifer'|'willow'|'grass'|'fern', minY: number, height: number, stableId: string): FoliageBinding {
  const p=FOLIAGE_PROFILES[kind];
  const direction=runtime.config.ambient.directionXZ,length=Math.hypot(direction.x,direction.z);
  const uniforms={
    uSharedVisibleSeconds:runtime.visibleSeconds,uSharedMotionScale:runtime.motionScale,
    uSharedMinY:{value:minY},uSharedHeight:{value:Math.max(height,.001)},
    uSharedPhase:{value:stableObjectPhaseRadians(runtime.config.sceneSeed,stableId)},
    uSharedCompliance:{value:p.compliance},uSharedResponseLag:{value:p.lagSeconds},
    uSharedAmbientSwayM:{value:p.ambientSwayM},uSharedAmbientFlutterM:{value:p.ambientFlutterM},
    uSharedGustSwayM:{value:p.gustSwayM},uSharedGustFlutterM:{value:p.gustFlutterM},
    uSharedBroadCycles:{value:p.broadCycles},uSharedFlutterCycles:{value:p.flutterCycles},
    uSharedReferenceHeight:{value:p.referenceHeightM},uSharedRootLock:{value:p.rootLockFraction},
  };
  const heightExpression=kind==='willow'?'clamp(1.0-uv.y,0.0,1.0)':'clamp((position.y-uSharedMinY)/uSharedHeight,0.0,1.0)';
  const displacement=/* glsl */ `
  if(uSharedMotionScale>0.0) {
    mat4 sharedTransform=modelMatrix;
    #ifdef USE_INSTANCING
      sharedTransform=modelMatrix*instanceMatrix;
    #endif
    vec3 sharedPivot=(sharedTransform*vec4(0.0,0.0,0.0,1.0)).xyz;
    vec3 sharedRestWorld=(sharedTransform*vec4(position,1.0)).xyz;
    float sharedHeightWeight=${heightExpression};
    float sharedWeight=smoothstep(uSharedRootLock,1.0,sharedHeightWeight);
    float sharedLeafWeight=${kind==='conifer'?'smoothstep(0.38,1.0,sharedHeightWeight)':'sharedWeight'};
    float sharedTime=uSharedVisibleSeconds-uSharedResponseLag;
    vec3 sharedField=sharedWeather(sharedPivot.xz,sharedTime);
    float sharedSpeed=length(sharedField.xy);
    vec2 sharedDirection=sharedSpeed>0.00000001?sharedField.xy/sharedSpeed:vec2(${literal(direction.x/length)},${literal(direction.z/length)});
    float sharedAmbientEnergy=0.65+0.35*clamp(sharedSpeed/0.08,0.0,1.0);
    float sharedPhase=uSharedPhase+dot(sharedPivot.xz,vec2(.37,.53));
    float sharedWave=0.75*sin(sharedPhase+${literal(TAU)}*uSharedBroadCycles*sharedTime/120.0)+0.25*sin(sharedPhase*1.31+${literal(TAU)}*(uSharedBroadCycles+3.0)*sharedTime/120.0);
    float sharedBroad=uSharedAmbientSwayM*sharedAmbientEnergy*sharedWave+uSharedGustSwayM*sharedField.z*(0.75+0.25*sharedWave);
    // Rest-position phase makes needles/blades flex differently; no new vertex attributes.
    float sharedLeafPhase=sharedPhase+dot(sharedRestWorld.xz,vec2(2.7,1.9))+sharedHeightWeight*2.1;
    float sharedFlutter=sin(sharedLeafPhase+${literal(TAU)}*uSharedFlutterCycles*sharedTime/120.0)*(uSharedAmbientFlutterM*sharedAmbientEnergy+uSharedGustFlutterM*sharedField.z);
    float sharedWorldHeight=uSharedHeight*length(sharedTransform[1].xyz);
    float sharedSize=clamp(sharedWorldHeight/uSharedReferenceHeight,0.15,${kind==='conifer'?'1.0':'1.25'});
    vec2 sharedAcross=vec2(-sharedDirection.y,sharedDirection.x);
    vec2 sharedOffset=(sharedDirection+sharedAcross*0.28)*sharedBroad*sharedWeight*sharedWeight+sharedAcross*sharedFlutter*sharedLeafWeight*sharedLeafWeight;
    sharedOffset*=uSharedCompliance*sharedSize*uSharedMotionScale;
    transformed+=sharedLocalOffset(mat3(sharedTransform),vec3(sharedOffset.x,0.0,sharedOffset.y));
  }
`;
  return {runtime,uniforms,displacement};
}

export function applySharedWeatherCompile(shader: CompileShader, binding: FoliageBinding): void {
  if (!shader.vertexShader.includes('#include <begin_vertex>')) throw new Error('Shared weather requires Three begin_vertex chunk');
  Object.assign(shader.uniforms,binding.uniforms);
  shader.vertexShader=binding.runtime.declarations+'\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n'+binding.displacement);
}
