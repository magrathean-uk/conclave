// Three 0.180 is JavaScript-only in this project; consumers with @types/three retain full inferred types.
// @ts-ignore -- no declaration file is installed for the runtime dependency.
import * as THREE from "three";

const PARTICLE_LOOP_SECONDS = 120;

type ThreeCamera = InstanceType<typeof THREE.Camera>;
type ThreeGroup = InstanceType<typeof THREE.Group>;
type ThreeInstancedMesh = InstanceType<typeof THREE.InstancedMesh>;
type ThreePoints = InstanceType<typeof THREE.Points>;
type ThreeBufferGeometry = InstanceType<typeof THREE.BufferGeometry>;
type ThreeShaderMaterial = InstanceType<typeof THREE.ShaderMaterial>;
type ThreeVector3 = InstanceType<typeof THREE.Vector3>;

interface ScalarUniform {
  value: number;
}

interface FlameSource {
  x: number;
  z: number;
  width: number;
  height: number;
  phase: number;
}

export interface FireVolumeOptions {
  /** Radius of the glowing portion of the log bed, in world units. */
  radius?: number;
  /** Maximum flame height above the object's origin, in world units. */
  height?: number;
  /** Number of distinct flame tongues. Each uses two crossed slices. */
  tongueCount?: number;
  /** Number of looping smoke puffs. Set to zero to omit smoke. */
  smokeCount?: number;
  /** Number of looping flying embers. Set to zero to omit embers. */
  emberCount?: number;
  /** Stable seed used for all source placement and particle motion. */
  seed?: number;
  /** Initial flame strength. The useful range is 0 to 2. */
  intensity?: number;
  /** Display pixel ratio used to size point sprites. Defaults to devicePixelRatio, capped at 2. */
  pixelRatio?: number;
  flameTexture?: InstanceType<typeof THREE.Texture>;
  /** Omit procedural slices when the depth-occluded raymarch supplies visible gas. */
  renderFlames?: boolean;
}

const FLAME_VERTEX_SHADER = /* glsl */ `
  attribute float aPhase;
  attribute float aSeed;

  uniform float uTime;

  varying vec2 vFlameUv;
  varying float vSeed;
  varying vec3 vWorldPosition;
  varying vec3 vSliceNormal;

  #include <common>
  #include <logdepthbuf_pars_vertex>
  void main() {
    float y = uv.y;
    vec3 p = position;
    float curl = sin(uTime * 1.43 + aPhase + y * 4.7);
    float counterCurl = sin(uTime * 2.17 + aSeed * 13.1 - y * 7.3);
    p.y *= .83 + .15 * sin(uTime * 2.93 + aPhase) + .045 * sin(uTime * 6.17 + aSeed * 23.);
    p.x += (curl * 0.23 + counterCurl * 0.055) * pow(y, 1.28);
    p.z += cos(uTime * 1.19 + aPhase * 1.7 + y * 5.4) * 0.045 * y;

    vec4 world = modelMatrix * instanceMatrix * vec4(p, 1.0);
    vFlameUv = uv;
    vSeed = aSeed;
    vWorldPosition = world.xyz;
    vSliceNormal = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * vec3(0.0, 0.0, 1.0));
    gl_Position = projectionMatrix * viewMatrix * world;
    #include <logdepthbuf_vertex>
  }
`;

const FLAME_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;
  #include <logdepthbuf_pars_fragment>

  uniform float uTime;
  uniform float uIntensity;
  uniform vec3 uCameraWorld;
  uniform sampler2D uFlameTexture;
  uniform float uHasFlameTexture;

  varying vec2 vFlameUv;
  varying float vSeed;
  varying vec3 vWorldPosition;
  varying vec3 vSliceNormal;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float valueNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm(vec2 p) {
    float sum = 0.0;
    float amplitude = 0.53;
    for (int i = 0; i < 4; i++) {
      sum += valueNoise(p) * amplitude;
      p = mat2(1.62, 1.18, -1.18, 1.62) * p + 7.13;
      amplitude *= 0.48;
    }
    return sum;
  }

  void main() {
    #include <logdepthbuf_fragment>
    float y = clamp(vFlameUv.y, 0.0, 1.0);
    float x = vFlameUv.x * 2.0 - 1.0;
    vec2 flow = vec2(
      x * 1.65 + vWorldPosition.x * 0.72 + vSeed * 8.1,
      y * 3.1 - uTime * 1.52 + vWorldPosition.z * 0.48
    );
    float warp = fbm(flow * 0.72);
    float detail = fbm(flow * 1.56 + vec2(warp * 1.8, -warp * 0.9));
    float lateral = (warp - 0.5) * (0.14 + y * 0.22);
    float halfWidth = mix(0.92, 0.035, pow(y, 0.72));
    float body = 1.0 - smoothstep(halfWidth - 0.13, halfWidth + 0.07, abs(x + lateral));
    float brokenEdge = smoothstep(0.19, 0.63, detail + (1.0 - y) * 0.24);

    // A second, faster field removes pockets instead of merely roughening the silhouette.
    float pockets = fbm(flow * 2.7 + vec2(9.2, uTime * 0.42));
    float hole = smoothstep(0.48, 0.72, pockets) * smoothstep(0.15, 0.58, y);
    float density = body * mix(0.12, 1.0, brokenEdge) * (1.0 - hole * 0.86);
    density *= smoothstep(0.0, 0.065, y) * (1.0 - smoothstep(0.86, 1.0, y));

    float centre = 1.0 - smoothstep(0.0, max(halfWidth, 0.08), abs(x + lateral));
    float alpha = smoothstep(0.035, 0.76, density) * mix(0.13, 0.26, centre);
    alpha *= clamp(uIntensity, 0.0, 2.5);

    vec3 deepRed = vec3(1.0, 0.055, 0.006);
    vec3 orange = vec3(1.0, 0.245, 0.012);
    vec3 yellow = vec3(1.0, 0.72, 0.13);
    vec3 whiteHot = vec3(1.0, 0.94, 0.62);
    float heat = clamp((1.0 - y) * 0.72 + centre * 0.43 + density * 0.22, 0.0, 1.0);
    vec3 colour = mix(deepRed, orange, smoothstep(0.12, 0.42, heat));
    colour = mix(colour, yellow, smoothstep(0.40, 0.76, heat));
    colour = mix(colour, whiteHot, smoothstep(0.79, 1.0, heat) * (1.0 - y) * .18);

    vec3 toCamera = normalize(uCameraWorld - vWorldPosition);
    float facing = abs(dot(toCamera, normalize(vSliceNormal)));
    alpha *= mix(0.72, 1.0, smoothstep(0.05, 0.55, facing));
    float emission = mix(.72, 1.3, heat) * mix(0.75, 1.18, min(uIntensity, 2.0));

    if (uHasFlameTexture > .5) {
      vec2 uv = vFlameUv;
      float lean = sin(uTime * 1.8 + vSeed * 17. + y * 4.2) * .045
        + sin(uTime * 3.1 + vSeed * 31. - y * 6.0) * .018;
      uv.x += lean * y;
      uv.y = clamp(uv.y + sin(uTime * 2.3 + vSeed * 13. + y * 3.) * .012 * y, .004, .996);
      uv = clamp(uv, .004, .996);
      float tile = floor(vSeed * 3.999);
      vec2 tileOrigin = vec2(mod(tile, 2.), floor(tile / 2.));
      vec4 photograph = texture2D(uFlameTexture, (uv + tileOrigin) * .5);
      alpha = photograph.a * .33 * uIntensity * mix(.72, 1., smoothstep(.22,.66,detail));
      alpha *= smoothstep(0., .13 + vSeed * .08, y) * (1.-smoothstep(.985,1.,y));
      colour = photograph.rgb * vec3(1.0, .91, .78);
      emission = 1.03;
    }
    if(alpha<.004)discard;
    gl_FragColor = vec4(colour * alpha * emission, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const SMOKE_VERTEX_SHADER = /* glsl */ `
  attribute float aPhase;
  attribute float aSeed;
  attribute float aScale;

  uniform float uTime;
  uniform float uIntensity;
  uniform float uPixelRatio;
  uniform vec3 uEffectDriftWorld;
  uniform float uEffectRiseGain;
  uniform float uEffectsMotionScale;

  varying float vAge;
  varying float vSeed;

  #include <common>
  #include <logdepthbuf_pars_vertex>
  void main() {
    // Whole births per visible loop; all field drift uses integer harmonics.
    float cycles = floor(mix(9.0, 14.0, aSeed) + 0.5);
    float rate = cycles / 120.0;
    float effectTime = uEffectsMotionScale > 0.0 ? uTime : 0.0;
    float age = fract(aPhase + effectTime * rate);
    float phase = effectTime / 120.0 * 6.28318530718;
    vec3 p = position;
    p.y += age * mix(1.35, 2.25, aSeed) * uEffectRiseGain;
    float spread = age * age;
    p.x += sin(aSeed * 31.7 + age * 8.2 + phase * 4.0) * spread * 0.58;
    p.z += cos(aSeed * 23.9 + age * 7.1 + phase * 3.0) * spread * 0.48;

    vec4 world = modelMatrix * vec4(p, 1.0);
    world.xyz += uEffectDriftWorld * age * age;
    vec4 mv = viewMatrix * world;
    float perspective = 3.5 / max(1.0, -mv.z);
    gl_PointSize = clamp(aScale * mix(42.0, 185.0, age) * perspective * uPixelRatio, 1.0, 160.0);
    gl_Position = projectionMatrix * mv;
    #include <logdepthbuf_vertex>
    vAge = age;
    vSeed = aSeed;
  }
`;

const SMOKE_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;
  #include <logdepthbuf_pars_fragment>

  uniform float uIntensity;

  varying float vAge;
  varying float vSeed;

  void main() {
    #include <logdepthbuf_fragment>
    vec2 q = gl_PointCoord * 2.0 - 1.0;
    float turn = vSeed * 6.28318530718 + vAge * 1.3;
    float c = cos(turn), s = sin(turn);
    q = mat2(c, -s, s, c) * q;
    // Smooth overlapping density lobes replace pixel-hash grain. Their
    // broad asymmetry reads as diffuse smoke at both the wide and close view.
    vec2 mainLobe = q * vec2(1.06, 0.92);
    vec2 sideLobe = (q - vec2(0.23, -0.17)) * vec2(1.25, 1.14);
    vec2 farLobe = (q + vec2(0.25, 0.18)) * vec2(1.12, 1.38);
    float density = exp(-dot(mainLobe, mainLobe) * 3.7) * 0.62
      + exp(-dot(sideLobe, sideLobe) * 5.2) * 0.24
      + exp(-dot(farLobe, farLobe) * 4.6) * 0.22;
    float edge = 1.0 - smoothstep(0.65, 1.0, length(q));
    float cloud = density * edge * edge;
    float life = smoothstep(0.0, 0.12, vAge) * (1.0 - smoothstep(0.56, 1.0, vAge));
    float alpha = cloud * life * 0.075 * min(uIntensity, 1.6);
    vec3 fireTint = vec3(0.24, 0.155, 0.09);
    vec3 ash = vec3(0.105, 0.102, 0.098);
    vec3 colour = mix(fireTint, ash, smoothstep(0.04, 0.32, vAge));
    gl_FragColor = vec4(colour, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const EMBER_VERTEX_SHADER = /* glsl */ `
  attribute float aPhase;
  attribute float aSeed;
  attribute float aScale;

  uniform float uTime;
  uniform float uIntensity;
  uniform float uPixelRatio;
  uniform vec3 uEffectDriftWorld;
  uniform float uEffectRiseGain;
  uniform float uEffectsMotionScale;

  varying float vAge;
  varying float vHeat;
  varying vec2 vTrailDirection;
  varying float vFleck;

  #include <common>
  #include <logdepthbuf_pars_vertex>
  void main() {
    float cycles = floor(mix(16.0, 30.0, aSeed) + 0.5);
    float rate = cycles / 120.0;
    float effectTime = uEffectsMotionScale > 0.0 ? uTime : 0.0;
    float age = fract(aPhase + effectTime * rate);
    float phase = effectTime / 120.0 * 6.28318530718;
    float xAngle = aSeed * 47.0 + age * 4.8 + phase * 3.0;
    float zAngle = aSeed * 39.0 + age * 4.2 + phase * 4.0;
    float rise = mix(1.15, 2.8, aSeed) * uEffectRiseGain;
    vec3 p = position;
    p.y += age * rise;
    p.x += sin(xAngle) * age * 0.26;
    p.z += cos(zAngle) * age * 0.22;
    // Project the analytic velocity to orient a short ember tail inside the
    // existing point sprite. No extra line/trail geometry or frame history.
    vec3 velocity = vec3((sin(xAngle) + age * 4.8 * cos(xAngle)) * 0.26,
      rise, (cos(zAngle) - age * 4.2 * sin(zAngle)) * 0.22);
    vec3 viewVelocity = mat3(viewMatrix) * mat3(modelMatrix) * velocity
      + mat3(viewMatrix) * uEffectDriftWorld * (1.4 * pow(age, 0.4));
    vTrailDirection = viewVelocity.xy / max(length(viewVelocity.xy), 0.0001);
    vFleck = mix(0.18, 0.85, smoothstep(0.56, 0.90, aSeed));
    vec4 world = modelMatrix * vec4(p, 1.0);
    world.xyz += uEffectDriftWorld * pow(age, 1.4);
    vec4 mv = viewMatrix * world;
    float perspective = 3.5 / max(1.0, -mv.z);
    gl_PointSize = clamp(aScale * mix(6.5, 2.0, age) * perspective * uPixelRatio, 1.0, 11.0);
    gl_Position = projectionMatrix * mv;
    #include <logdepthbuf_vertex>
    vAge = age;
    vHeat = (0.92 + 0.08 * sin(aSeed * 91.0 + phase * 115.0)) * min(uIntensity, 2.0) * (1.0 - smoothstep(0.15, 0.95, age));
  }
`;

const EMBER_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;
  #include <logdepthbuf_pars_fragment>

  uniform float uIntensity;

  varying float vAge;
  varying float vHeat;
  varying vec2 vTrailDirection;
  varying float vFleck;

  void main() {
    #include <logdepthbuf_fragment>
    vec2 q = gl_PointCoord * 2.0 - 1.0;
    vec2 direction = normalize(vTrailDirection + vec2(0.0001, 0.0));
    float along = dot(q, direction);
    float across = dot(q, vec2(-direction.y, direction.x));
    float head = exp(-(across * across * 16.0 + (along - 0.16) * (along - 0.16) * 13.0));
    float tail = exp(-across * across * 28.0) * exp(-(along + 0.28) * (along + 0.28) * 5.0) * 0.28;
    float edge = 1.0 - smoothstep(0.62, 1.0, length(q));
    float spark = (head + tail) * edge * edge;
    float life = smoothstep(0.0, 0.075, vAge) * (1.0 - smoothstep(0.48, 1.0, vAge));
    float alpha = spark * life * vFleck * min(uIntensity, 1.8);
    vec3 cool = vec3(1.0, 0.10, 0.006);
    vec3 hot = vec3(1.0, 0.69, 0.20);
    vec3 colour = mix(cool, hot, head * vHeat);
    gl_FragColor = vec4(colour, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

function finiteOr(value: number | undefined, fallback: number): number {
  return value !== undefined && Number.isFinite(value) ? value : fallback;
}

function integerOption(value: number | undefined, fallback: number, minimum: number): number {
  return Math.max(minimum, Math.floor(finiteOr(value, fallback)));
}

function makeRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function makeSources(
  count: number,
  radius: number,
  height: number,
  random: () => number,
): FlameSource[] {
  const sources: FlameSource[] = [];
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));

  for (let index = 0; index < count; index += 1) {
    const centre = index === 0;
    const radial = centre ? 0 : radius * (0.10 + 0.62 * Math.sqrt(index / count));
    const angle = index * goldenAngle + (random() - 0.5) * 0.48;
    const outerScale = 1 - radial / Math.max(radius, 0.001);
    sources.push({
      x: Math.cos(angle) * radial,
      z: Math.sin(angle) * radial * 0.78,
      width: radius * (centre ? 1.45 : 0.78 + random() * 0.46),
      height: height * (centre ? 1 : 0.36 + random() * 0.47 + outerScale * 0.12),
      phase: random() * Math.PI * 2,
    });
  }

  return sources;
}

/**
 * A deterministic, depth-tested campfire volume made from crossed procedural
 * slices plus optional smoke and ember point fields. Place the group origin at
 * the top of the log bed and drive it with absolute scene time.
 */
export class CampfireVolume {
  readonly object3d: ThreeGroup;
  readonly flameSliceCount: number;
  readonly smokeParticleCount: number;
  readonly emberParticleCount: number;

  private readonly flames: ThreeInstancedMesh;
  private readonly smoke: ThreePoints;
  private readonly embers: ThreePoints;
  private readonly flameGeometry: ThreeBufferGeometry;
  private readonly smokeGeometry: ThreeBufferGeometry;
  private readonly emberGeometry: ThreeBufferGeometry;
  private readonly flameMaterial: ThreeShaderMaterial;
  private readonly smokeMaterial: ThreeShaderMaterial;
  private readonly emberMaterial: ThreeShaderMaterial;
  private readonly timeUniform: ScalarUniform;
  private readonly particleTimeUniform: ScalarUniform;
  private readonly intensityUniform: ScalarUniform;
  private readonly cameraWorld: ThreeVector3;
  private readonly smokeDrift = { value: new THREE.Vector3() };
  private readonly emberDrift = { value: new THREE.Vector3() };
  private readonly effectRise = { value: 1 };
  private readonly effectMotion = { value: 1 };
  private disposed = false;

  constructor(options: FireVolumeOptions = {}) {
    const radius = Math.max(0.05, finiteOr(options.radius, 0.72));
    const height = Math.max(0.1, finiteOr(options.height, 1.75));
    const tongueCount = integerOption(options.tongueCount, 8, 3);
    const smokeCount = integerOption(options.smokeCount, 28, 0);
    const emberCount = integerOption(options.emberCount, 72, 0);
    const seed = Math.floor(finiteOr(options.seed, 0xc0ffee)) >>> 0;
    const random = makeRandom(seed);
    const sources = makeSources(tongueCount, radius, height, random);
    const defaultPixelRatio = typeof window === "undefined" ? 1 : Math.min(window.devicePixelRatio, 2);
    const pixelRatio = clamp(finiteOr(options.pixelRatio, defaultPixelRatio), 0.5, 3);

    this.timeUniform = { value: 0 };
    this.particleTimeUniform = { value: 0 };
    this.intensityUniform = { value: 1 };
    this.cameraWorld = new THREE.Vector3();
    this.object3d = new THREE.Group();
    this.object3d.name = "CampfireVolume";

    const sliceCount = tongueCount * 2;
    this.flameSliceCount = sliceCount;
    this.smokeParticleCount = smokeCount;
    this.emberParticleCount = emberCount;

    this.flameGeometry = new THREE.PlaneGeometry(1, 1, 1, 8);
    this.flameGeometry.translate(0, 0.5, 0);
    const flamePhases = new Float32Array(sliceCount);
    const flameSeeds = new Float32Array(sliceCount);
    this.flameGeometry.setAttribute("aPhase", new THREE.InstancedBufferAttribute(flamePhases, 1));
    this.flameGeometry.setAttribute("aSeed", new THREE.InstancedBufferAttribute(flameSeeds, 1));

    this.flameMaterial = new THREE.ShaderMaterial({
      name: "CampfireVolumeFlames",
      uniforms: {
        uTime: this.timeUniform,
        uIntensity: this.intensityUniform,
        uCameraWorld: { value: this.cameraWorld },
        uFlameTexture: { value: options.flameTexture ?? null },
        uHasFlameTexture: { value: options.flameTexture ? 1 : 0 },
      },
      vertexShader: FLAME_VERTEX_SHADER,
      fragmentShader: FLAME_FRAGMENT_SHADER,
      transparent: true,
      depthTest: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      premultipliedAlpha: true,
    });
    this.flameMaterial.forceSinglePass = true;

    this.flames = new THREE.InstancedMesh(this.flameGeometry, this.flameMaterial, sliceCount);
    this.flames.name = "CampfireVolumeFlameSlices";
    this.flames.frustumCulled = false;
    this.flames.renderOrder = 2;
    this.flames.visible = options.renderFlames !== false;
    const transform = new THREE.Object3D();
    let sliceIndex = 0;
    for (let sourceIndex = 0; sourceIndex < sources.length; sourceIndex += 1) {
      const source = sources[sourceIndex];
      for (let plane = 0; plane < 2; plane += 1) {
        transform.position.set(source.x, 0.018 + random() * 0.025, source.z);
        transform.rotation.set(0, source.phase * 0.11 + plane * Math.PI / 2, 0);
        transform.scale.set(source.width, source.height * (0.92 + random() * 0.12), 1);
        transform.updateMatrix();
        this.flames.setMatrixAt(sliceIndex, transform.matrix);
        flamePhases[sliceIndex] = source.phase + plane * 0.83;
        flameSeeds[sliceIndex] = random();
        sliceIndex += 1;
      }
    }
    this.flames.instanceMatrix.needsUpdate = true;
    this.flameGeometry.getAttribute("aPhase").needsUpdate = true;
    this.flameGeometry.getAttribute("aSeed").needsUpdate = true;

    this.smokeGeometry = this.makeParticleGeometry(smokeCount, sources, random, 0.12, 0.56);
    this.smokeMaterial = new THREE.ShaderMaterial({
      name: "CampfireVolumeSmoke",
      uniforms: {
        uTime: this.particleTimeUniform,
        uIntensity: this.intensityUniform,
        uPixelRatio: { value: pixelRatio },
        uEffectDriftWorld: this.smokeDrift,
        uEffectRiseGain: this.effectRise,
        uEffectsMotionScale: this.effectMotion,
      },
      vertexShader: SMOKE_VERTEX_SHADER,
      fragmentShader: SMOKE_FRAGMENT_SHADER,
      transparent: true,
      depthTest: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });
    this.smoke = new THREE.Points(this.smokeGeometry, this.smokeMaterial);
    this.smoke.name = "CampfireVolumeSmoke";
    this.smoke.frustumCulled = false;
    this.smoke.renderOrder = 1;
    this.smoke.visible = smokeCount > 0;

    this.emberGeometry = this.makeParticleGeometry(emberCount, sources, random, 0.52, 1.28);
    this.emberMaterial = new THREE.ShaderMaterial({
      name: "CampfireVolumeEmbers",
      uniforms: {
        uTime: this.particleTimeUniform,
        uIntensity: this.intensityUniform,
        uPixelRatio: { value: pixelRatio },
        uEffectDriftWorld: this.emberDrift,
        uEffectRiseGain: this.effectRise,
        uEffectsMotionScale: this.effectMotion,
      },
      vertexShader: EMBER_VERTEX_SHADER,
      fragmentShader: EMBER_FRAGMENT_SHADER,
      transparent: true,
      depthTest: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.embers = new THREE.Points(this.emberGeometry, this.emberMaterial);
    this.embers.name = "CampfireVolumeEmbers";
    this.embers.frustumCulled = false;
    this.embers.renderOrder = 3;
    this.embers.visible = emberCount > 0;

    this.object3d.add(this.smoke, this.flames, this.embers);
    this.setIntensity(finiteOr(options.intensity, 1));
  }

  /** Sets absolute animation time. Repeating a value reproduces the same frame. */
  setTime(seconds: number): void {
    if (!Number.isFinite(seconds)) {
      throw new RangeError("CampfireVolume time must be finite");
    }
    this.timeUniform.value = seconds;
    this.particleTimeUniform.value = ((seconds % PARTICLE_LOOP_SECONDS) + PARTICLE_LOOP_SECONDS) % PARTICLE_LOOP_SECONDS;
  }

  /** Sets flame, smoke and ember strength without changing their deterministic phase. */
  setIntensity(intensity: number): void {
    if (!Number.isFinite(intensity)) {
      throw new RangeError("CampfireVolume intensity must be finite");
    }
    this.intensityUniform.value = clamp(intensity, 0, 2.5);
    this.object3d.visible = this.intensityUniform.value > 0;
  }

  /** Bounded world drift uniforms. No geometry buffers or particle state are written. */
  setEffectFlow(smokeX: number, smokeZ: number, emberX: number, emberZ: number, riseGain: number, motionScale: number): void {
    this.smokeDrift.value.set(clamp(finiteOr(smokeX, 0), -.65, .65), 0, clamp(finiteOr(smokeZ, 0), -.65, .65));
    this.emberDrift.value.set(clamp(finiteOr(emberX, 0), -.42, .42), 0, clamp(finiteOr(emberZ, 0), -.42, .42));
    this.effectRise.value = clamp(finiteOr(riseGain, 1), 1, 1.10);
    this.effectMotion.value = clamp(finiteOr(motionScale, 1), 0, 1);
  }

  /** Updates the view-dependent slice compensation. No particle state advances here. */
  update(camera: ThreeCamera): void {
    camera.getWorldPosition(this.cameraWorld);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.object3d.remove(this.smoke, this.flames, this.embers);
    this.flames.dispose();
    this.flameGeometry.dispose();
    this.smokeGeometry.dispose();
    this.emberGeometry.dispose();
    this.flameMaterial.dispose();
    this.smokeMaterial.dispose();
    this.emberMaterial.dispose();
  }

  private makeParticleGeometry(
    count: number,
    sources: FlameSource[],
    random: () => number,
    minimumScale: number,
    maximumScale: number,
  ): ThreeBufferGeometry {
    const geometry = new THREE.BufferGeometry();
    const positions = new Float32Array(count * 3);
    const phases = new Float32Array(count);
    const seeds = new Float32Array(count);
    const scales = new Float32Array(count);

    for (let index = 0; index < count; index += 1) {
      const source = sources[Math.floor(random() * sources.length)];
      positions[index * 3] = source.x + (random() - 0.5) * source.width * 0.45;
      positions[index * 3 + 1] = 0.10 + random() * source.height * 0.24;
      positions[index * 3 + 2] = source.z + (random() - 0.5) * source.width * 0.36;
      phases[index] = random();
      seeds[index] = random();
      scales[index] = minimumScale + random() * (maximumScale - minimumScale);
    }

    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));
    geometry.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 1));
    geometry.setAttribute("aScale", new THREE.BufferAttribute(scales, 1));
    return geometry;
  }
}
