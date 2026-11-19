// @ts-expect-error three@0.180 is installed without declaration files in this project.
import * as THREE from 'three';
import { HeldSpellVolumeV2Prototype } from './held-volume';
import type { SpellEffectsSample } from './deadline-effects';

const TAU = Math.PI * 2;
const SPELL_EXTENT = 0.115;

type Disposable = THREE.BufferGeometry | THREE.Material;
export type SpellColour = readonly [number, number, number];

/** Linear-RGB palette values. Values above 1 retain a coloured HDR highlight for shared bloom. */
export interface SpellPalette {
  readonly id: string;
  readonly dark: SpellColour;
  readonly core: SpellColour;
  readonly primary: SpellColour;
  readonly secondary: SpellColour;
  readonly filamentPrimary: SpellColour;
  readonly filamentSecondary: SpellColour;
  readonly filamentTertiary: SpellColour;
  readonly sparkPrimary: SpellColour;
  readonly sparkSecondary: SpellColour;
  readonly bridge: SpellColour;
  readonly lightColor: number;
  readonly seed: number;
}

const colour = (value: SpellColour): THREE.Color => new THREE.Color(value[0], value[1], value[2]);

/** Starting palettes for the five approved two-handed spell identities. */
export const SPELL_PALETTES: Readonly<Record<'elon' | 'mark' | 'jensen' | 'sam' | 'dario', SpellPalette>> = {
  elon: {
    id: 'elon-shadow-bolt', dark: [0.004, 0.0005, 0.012], core: [0.012, 0.002, 0.075],
    primary: [0.44, 0.025, 1.7], secondary: [1.35, 0.025, 0.72],
    filamentPrimary: [0.30, 0.012, 1.0], filamentSecondary: [0.78, 0.02, 0.66], filamentTertiary: [1.15, 0.035, 0.92],
    sparkPrimary: [0.62, 0.035, 1.7], sparkSecondary: [1.25, 0.04, 0.76], bridge: [0.38, 0.015, 1.25], lightColor: 0x8b35ff, seed: 0x0e10,
  },
  mark: {
    id: 'mark-ivory', dark: [0.018, 0.019, 0.021], core: [0.10, 0.11, 0.12],
    primary: [1.18, 1.14, 0.91], secondary: [0.45, 0.57, 0.92],
    filamentPrimary: [0.82, 0.80, 0.67], filamentSecondary: [0.63, 0.70, 0.96], filamentTertiary: [1.0, 0.98, 0.82],
    sparkPrimary: [0.76, 0.78, 0.82], sparkSecondary: [0.59, 0.68, 1.0], bridge: [0.95, 0.92, 0.75], lightColor: 0xdfe8ff, seed: 0x4d41,
  },
  jensen: {
    id: 'jensen-emerald', dark: [0.001, 0.014, 0.005], core: [0.004, 0.08, 0.026],
    primary: [0.06, 1.20, 0.31], secondary: [0.28, 1.65, 0.64],
    filamentPrimary: [0.03, 0.68, 0.19], filamentSecondary: [0.11, 1.0, 0.38], filamentTertiary: [0.38, 1.25, 0.64],
    sparkPrimary: [0.08, 0.86, 0.25], sparkSecondary: [0.32, 1.34, 0.57], bridge: [0.04, 0.72, 0.22], lightColor: 0x45ff78, seed: 0x6a31,
  },
  sam: {
    id: 'sam-electric-blue', dark: [0.002, 0.008, 0.04], core: [0.005, 0.024, 0.10],
    primary: [0.11, 0.55, 2.4], secondary: [0.8, 0.15, 2.1],
    filamentPrimary: [0.018500220124016652, 0.26225065751888765, 1.0], filamentSecondary: [0.16202937562896222, 0.08021982030622662, 1.0], filamentTertiary: [0.3277780980458375, 0.13843161502267545, 1.0],
    sparkPrimary: [0.15, 0.48, 1.0], sparkSecondary: [0.57, 0.22, 1.0], bridge: [0.18, 0.45, 2.1], lightColor: 0x268cff, seed: 0,
  },
  dario: {
    id: 'dario-terracotta', dark: [0.045, 0.008, 0.001], core: [0.16, 0.035, 0.006],
    primary: [1.45, 0.25, 0.035], secondary: [1.80, 0.68, 0.12],
    filamentPrimary: [0.95, 0.16, 0.025], filamentSecondary: [1.26, 0.38, 0.045], filamentTertiary: [1.75, 0.65, 0.12],
    sparkPrimary: [1.18, 0.27, 0.035], sparkSecondary: [1.80, 0.64, 0.12], bridge: [1.15, 0.20, 0.03], lightColor: 0xff9a3d, seed: 0xda70,
  },
};

const seededRandom = (seed: number): (() => number) => {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
};

const saturate = (value: number): number => Math.min(1, Math.max(0, value));

const easeOut = (value: number): number => 1 - (1 - value) ** 3;

const cloudVertex = /* glsl */ `
  attribute vec3 aBase;
  attribute float aSeed;
  attribute float aSize;
  uniform float uTime;
  uniform float uFormation;
  varying float vSeed;
  varying float vCharge;

  void main() {
    float time = uTime * (0.48 + aSeed * 0.31);
    vec3 p = aBase * (0.42 + uFormation * 0.58);
    p.x += sin(time * 1.7 + aSeed * 31.0 + aBase.y * 13.0) * 0.009;
    p.y += sin(time * 1.2 + aSeed * 19.0) * 0.012 + cos(time * 2.1 + aBase.x * 21.0) * 0.005;
    p.z += cos(time * 1.5 + aSeed * 27.0 + aBase.y * 11.0) * 0.009;
    vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    gl_PointSize = aSize * (5.5 / max(1.0, -mvPosition.z));
    vSeed = aSeed;
    vCharge = 0.38 + 0.62 * uFormation;
  }
`;

const cloudFragment = /* glsl */ `
  uniform float uTime;
  uniform vec3 uPrimary;
  uniform vec3 uSecondary;
  varying float vSeed;
  varying float vCharge;

  float hash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float valueNoise(vec2 p) {
    vec2 cell = floor(p);
    vec2 local = fract(p);
    local = local * local * (3.0 - 2.0 * local);
    float a = hash(cell);
    float b = hash(cell + vec2(1.0, 0.0));
    float c = hash(cell + vec2(0.0, 1.0));
    float d = hash(cell + vec2(1.0, 1.0));
    return mix(mix(a, b, local.x), mix(c, d, local.x), local.y);
  }

  void main() {
    vec2 uv = gl_PointCoord * 2.0 - 1.0;
    float r = length(uv);
    float edge = 1.0 - smoothstep(0.18, 1.0, r);
    vec2 drift = vec2(uTime * 0.21, -uTime * 0.16) + vSeed * 9.0;
    float broad = valueNoise(uv * 3.0 + drift);
    float mid = valueNoise(uv * 7.0 - drift * 1.7 + broad * 2.0);
    float fine = valueNoise(uv * 15.0 + drift * 2.4);
    float breakup = smoothstep(0.28, 0.76, broad * 0.52 + mid * 0.31 + fine * 0.17);
    float breathing = 0.62 + 0.38 * sin(uTime * (1.4 + vSeed * 1.6) + vSeed * 29.0);
    float alpha = edge * breakup * breathing * vCharge * 0.17;
    vec3 tint = mix(uPrimary, uSecondary, 0.35 + 0.35 * sin(vSeed * 36.0 + uTime * 0.8));
    gl_FragColor = vec4(tint, alpha);
  }
`;

const filamentVertex = /* glsl */ `
  uniform float uTime;
  uniform float uFormation;
  uniform float uPhase;
  varying float vArc;

  void main() {
    vArc = uv.x;
    vec3 displaced = position;
    float crest = sin(uv.x * 3.14159265);
    // Move the tube centreline coherently. Expanding each radial normal made
    // tiny filaments turn into broad faceted strips in the close-up.
    displaced += vec3(sin(uTime*24.0+uPhase+uv.x*8.0),cos(uTime*18.0+uPhase+uv.x*7.0),sin(uTime*21.0+uPhase-uv.x*6.0))*crest*.005*uFormation;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
  }
`;

const filamentFragment = /* glsl */ `
  uniform float uTime;
  uniform float uFormation;
  uniform float uPhase;
  uniform vec3 uColour;
  varying float vArc;

  void main() {
    float taper = sin(vArc * 3.14159265);
    float travelling = 0.62 + 0.38 * sin(vArc * 17.0 - uTime * 84.0 + uPhase);
    float alpha = taper * taper * (0.14 + travelling * 0.42) * uFormation;
    gl_FragColor = vec4(uColour * (0.45 + travelling * 0.8), alpha);
  }
`;

const sparkVertex = /* glsl */ `
  attribute vec3 aBase;
  attribute float aSeed;
  attribute float aRate;
  uniform float uTime;
  uniform float uFormation;
  varying float vBrightness;

  void main() {
    float cycle = fract(uTime / 6.28318530718 * aRate + aSeed);
    float angle = aSeed * 41.0 + uTime * (floor(aSeed * 9.0) + 19.0);
    float orbit = mix(0.025, 0.165, cycle) * (0.72 + aSeed * 0.42);
    vec3 position = aBase * (0.34 + uFormation * 0.66);
    position.x += cos(angle) * orbit;
    position.z += sin(angle) * orbit;
    position.y += (cycle - 0.5) * (0.055 + aSeed * 0.08);
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    gl_PointSize = (1.35 + aSeed * 2.35) * (0.55 + uFormation * 0.45) * (6.0 / max(1.0, -mvPosition.z));
    float birth = sin(cycle * 3.14159265);
    vBrightness = birth * birth * (0.50 + aSeed * 0.35) * uFormation;
  }
`;

const sparkFragment = /* glsl */ `
  uniform vec3 uPrimary;
  uniform vec3 uSecondary;
  varying float vBrightness;

  void main() {
    vec2 centered = gl_PointCoord * 2.0 - 1.0;
    float radius = dot(centered, centered);
    float edge = max(0.0, 1.0 - radius);
    float alpha = edge * edge * vBrightness;
    vec3 colour = mix(uPrimary, uSecondary, centered.y * 0.5 + 0.5);
    gl_FragColor = vec4(colour * (0.8 + vBrightness * 1.4), alpha);
  }
`;

/** A deterministic electric-blue spell centred at the origin for a hand-anchor parent. */
export class SamSpell {
  public readonly root = new THREE.Group();

  private readonly disposables: Disposable[] = [];
  private readonly cloudMaterial: THREE.ShaderMaterial;
  private readonly cloudGeometry: THREE.BufferGeometry;
  private readonly heldVolume: HeldSpellVolumeV2Prototype;
  private readonly filamentMaterials: THREE.ShaderMaterial[] = [];
  private readonly sparkMaterial: THREE.ShaderMaterial;
  private readonly light: THREE.PointLight;
  private readonly palette: SpellPalette;
  private formationValue = 0;
  private currentPhase = 0;
  private readonly sourceLoopSeconds: number;
  // Reused bridge frames: no vectors are created while sampling the palms.
  private readonly bridgeRadial = new THREE.Vector3();
  private readonly bridgeTangent = new THREE.Vector3();
  private readonly bridgeCross = new THREE.Vector3();
  private readonly bridgeEnd = new THREE.Vector3();
  private readonly bridgeCentre = new THREE.Vector3();
  private readonly bridges: THREE.Mesh[] = [];
  private readonly bridgePoints = [new THREE.Vector3(), new THREE.Vector3()];

  public constructor(palette: Partial<SpellPalette> = {}, sourceLoopSeconds = 60) {
    if (!Number.isFinite(sourceLoopSeconds) || sourceLoopSeconds <= 0) throw new TypeError('Positive finite spell source-loop duration required.');
    this.sourceLoopSeconds = sourceLoopSeconds;
    this.palette = { ...SPELL_PALETTES.sam, ...palette };
    this.root.name = `${this.palette.id}Spell`;

    this.cloudGeometry = this.createCloudGeometry(28);
    this.cloudMaterial = new THREE.ShaderMaterial({
      vertexShader: cloudVertex,
      fragmentShader: cloudFragment,
      uniforms: {
        uTime: { value: 0 },
        uFormation: { value: 0 },
        uPrimary: { value: colour(this.palette.primary) },
        uSecondary: { value: colour(this.palette.secondary) },
      },
      transparent: true,
      depthTest: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const cloud = new THREE.Points(this.cloudGeometry, this.cloudMaterial);
    cloud.name = 'SamSpellEnergyCloud';
    cloud.renderOrder = 1;
    this.root.add(cloud);
    this.disposables.push(this.cloudGeometry, this.cloudMaterial);
    this.heldVolume = new HeldSpellVolumeV2Prototype({
      id: this.palette.id,
      dark: this.palette.dark,
      core: this.palette.core,
      primary: this.palette.primary,
      secondary: this.palette.secondary,
      seed: this.palette.seed,
    }, SPELL_EXTENT, cloud, sourceLoopSeconds);
    this.root.add(this.heldVolume.root);
    this.heldVolume.setCandidateMode(true);

    this.addFilaments();
    // Fixed topology: only these small vertex buffers move with the palms.
    for (let hand = 0; hand < 2; hand++) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(25 * 6 * 3), 3));
      const indices: number[] = [];
      for (let j = 0; j < 24; j++) for (let k = 0; k < 6; k++) {
        const a = j * 6 + k, b = j * 6 + (k + 1) % 6;
        indices.push(a, b, a + 6, b, b + 6, a + 6);
      }
      geometry.setIndex(indices);
      const material = new THREE.MeshBasicMaterial({ color: colour(this.palette.bridge), transparent: true, opacity: .7, blending: THREE.AdditiveBlending, depthWrite: false });
      const bridge = new THREE.Mesh(geometry, material);
      bridge.frustumCulled = false;
      this.bridges.push(bridge); this.root.add(bridge); this.disposables.push(geometry, material);
    }

    const sparkGeometry = this.createSparkGeometry(24);
    this.sparkMaterial = new THREE.ShaderMaterial({
      vertexShader: sparkVertex,
      fragmentShader: sparkFragment,
      uniforms: {
        uTime: { value: 0 },
        uFormation: { value: 0 },
        uPrimary: { value: colour(this.palette.sparkPrimary) },
        uSecondary: { value: colour(this.palette.sparkSecondary) },
      },
      transparent: true,
      depthTest: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const sparks = new THREE.Points(sparkGeometry, this.sparkMaterial);
    sparks.name = 'SamSpellSparks';
    sparks.renderOrder = 3;
    this.root.add(sparks);
    this.disposables.push(sparkGeometry, this.sparkMaterial);

    this.light = new THREE.PointLight(this.palette.lightColor, 0.12, 0.62, 2);
    this.light.name = 'SamSpellLight';
    this.light.castShadow = false;
    this.root.add(this.light);

    this.update(0);
  }

  /** 0 during gathering, rising through formation, then held at 1. */
  public get formation(): number {
    return this.formationValue;
  }

  /** Drives gathering (0–1s), formation (1–2s), and a continuously moving hold. */
  public update(timeSeconds: number, effects?: SpellEffectsSample): void {
    const time = effects ? effects.sourceSeconds : Math.max(0, timeSeconds);
    // All shaders and CPU bridges share one normalized periodic phase. The
    // effects sample supplies the frozen clock for pause/reduced motion.
    this.currentPhase = ((time % this.sourceLoopSeconds) + this.sourceLoopSeconds) % this.sourceLoopSeconds / this.sourceLoopSeconds * TAU;
    const gathering = easeOut(saturate(time));
    const forming = easeOut(saturate(time - 1));
    this.formationValue = effects ? .88 + effects.energy01 * .12 : time < 1 ? gathering * 0.56 : 0.56 + forming * 0.44;

    const pulse = 0.975 + Math.sin(this.currentPhase * 15.0) * 0.016 + Math.sin(this.currentPhase * 27.0) * 0.006;
    this.root.scale.setScalar((0.06 + this.formationValue * 0.94) * pulse * (effects?.radiusScale ?? 1));
    this.heldVolume.update(time, effects?.radiusScale ?? 1, effects?.energy01 ?? 1, effects?.motionScale ?? 1);
    this.cloudMaterial.uniforms.uTime.value = time;
    this.cloudMaterial.uniforms.uFormation.value = this.formationValue;
    this.sparkMaterial.uniforms.uTime.value = this.currentPhase;
    this.sparkMaterial.uniforms.uFormation.value = this.formationValue;
    for (const material of this.filamentMaterials) {
      material.uniforms.uTime.value = this.currentPhase;
      material.uniforms.uFormation.value = this.formationValue;
    }
    this.light.intensity = (0.012 + this.formationValue * 0.09) * (0.95 + Math.sin(this.currentPhase * 17.0 + this.palette.seed) * 0.05) * (effects?.lightScale ?? 1);
  }

  /** World-space palm anchors, sampled after skeletal animation and orb positioning. */
  public setHandAnchors(support: THREE.Vector3, shape: THREE.Vector3): void {
    this.root.updateMatrixWorld(true);
    this.bridgePoints[0].copy(support); this.bridgePoints[1].copy(shape);
    for (let h = 0; h < 2; h++) {
      const start = this.root.worldToLocal(this.bridgePoints[h]);
      const radial = this.bridgeRadial.copy(start).normalize();
      const tangent = this.bridgeTangent.set(0, 0, Math.abs(radial.z) > .96 ? 0 : 1);
      if (Math.abs(radial.z) > .96) tangent.y = 1;
      tangent.cross(radial).normalize();
      const cross = this.bridgeCross.copy(radial).cross(tangent).normalize();
      const end = this.bridgeEnd.set((h === 0 ? -1 : 1) * .018, -0.008 + h * 0.016, 0.012);
      const buffer = this.bridges[h].geometry.attributes.position;
      for (let j = 0; j <= 24; j++) {
        const u = j / 24;
        const wave = Math.sin(u * Math.PI * 2.0 + h * 1.8 + this.currentPhase * 30.0);
        const centre = this.bridgeCentre.copy(start).lerp(end, u)
          .addScaledVector(tangent, Math.sin(u * Math.PI) * (.018 + wave * .004))
          .addScaledVector(cross, Math.sin(u * Math.PI * 3.0 + h) * .006 * Math.sin(u * Math.PI));
        const radius = .0032 * Math.sin(Math.PI * (.04 + u * .91));
        for (let k = 0; k < 6; k++) {
          const angle = k / 6 * TAU;
          buffer.setXYZ(j * 6 + k, centre.x + radius * (Math.cos(angle) * tangent.x + Math.sin(angle) * cross.x), centre.y + radius * (Math.cos(angle) * tangent.y + Math.sin(angle) * cross.y), centre.z + radius * (Math.cos(angle) * tangent.z + Math.sin(angle) * cross.z));
        }
      }
      buffer.needsUpdate = true;
      this.bridges[h].material.opacity = this.formationValue * .6;
    }
  }

  public dispose(): void {
    this.heldVolume.dispose();
    for (const disposable of this.disposables) disposable.dispose();
    this.disposables.length = 0;
    this.filamentMaterials.length = 0;
    this.root.clear();
  }

  private addFilaments(): void {
    const random = seededRandom(0x5a4d ^ this.palette.seed);
    const colours = [colour(this.palette.filamentPrimary), colour(this.palette.filamentSecondary), colour(this.palette.filamentTertiary)];
    for (let index = 0; index < 11; index += 1) {
      const phase = random() * TAU;
      const tilt = (random() - 0.5) * 0.72;
      const radius = 0.025 + random() * 0.07;
      const sweep = 0.8 + random() * 1.6;
      const height = 0.13 + random() * 0.045;
      const points: THREE.Vector3[] = [];
      for (let step = 0; step < 12; step += 1) {
        const progress = step / 11;
        const angle = phase + (progress - 0.5) * sweep;
        const wobble = Math.sin(progress * TAU + phase * 1.7) * 0.019
          + Math.sin(progress * Math.PI) * Math.sin(phase * 1.3) * 0.018;
        const localRadius = radius + wobble;
        points.push(new THREE.Vector3(
          Math.cos(angle) * localRadius + Math.sin(progress * Math.PI * 2.0 + phase) * 0.012,
          (progress - 0.5) * height + Math.sin(angle * 1.7 + phase) * 0.022 + wobble * 0.4,
          Math.sin(angle) * localRadius + Math.cos(progress * Math.PI * 2.3 + phase) * 0.01,
        ));
      }
      const geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, false, 'centripetal'), 40, 0.0016 + random() * 0.0012, 5, false);
      const material = new THREE.ShaderMaterial({
        vertexShader: filamentVertex,
        fragmentShader: filamentFragment,
        uniforms: {
          uTime: { value: 0 },
          uFormation: { value: 0 },
          uPhase: { value: phase },
          uColour: { value: colours[index % colours.length] },
        },
        transparent: true,
        depthTest: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const filament = new THREE.Mesh(geometry, material);
      filament.name = `SamSpellFilament${index + 1}`;
      filament.rotation.set(tilt, phase, (random() - 0.5) * 0.4);
      filament.renderOrder = 2;
      this.root.add(filament);
      this.filamentMaterials.push(material);
      this.disposables.push(geometry, material);
    }
  }

  private createSparkGeometry(count: number): THREE.BufferGeometry {
    const random = seededRandom(0x51a9 ^ this.palette.seed);
    const bases = new Float32Array(count * 3);
    const seeds = new Float32Array(count);
    const rates = new Float32Array(count);
    for (let index = 0; index < count; index += 1) {
      const radius = 0.025 + random() * 0.06;
      const angle = random() * TAU;
      bases[index * 3] = Math.cos(angle) * radius;
      bases[index * 3 + 1] = (random() - 0.5) * 0.16;
      bases[index * 3 + 2] = Math.sin(angle) * radius;
      seeds[index] = random();
      // Whole lifecycles per loop. Birth/death opacity has zero slope, so the
      // repeated path stays continuous even at fractional-cycle resets.
      rates[index] = Math.max(1, Math.round((0.23 + random() * 0.22) * this.sourceLoopSeconds));
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    geometry.setAttribute('aBase', new THREE.BufferAttribute(bases, 3));
    geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
    geometry.setAttribute('aRate', new THREE.BufferAttribute(rates, 1));
    geometry.computeBoundingSphere();
    return geometry;
  }

  private createCloudGeometry(count: number): THREE.BufferGeometry {
    const random = seededRandom(0xc10d ^ this.palette.seed);
    const positions = new Float32Array(count * 3);
    const seeds = new Float32Array(count);
    const sizes = new Float32Array(count);
    for (let index = 0; index < count; index += 1) {
      // A biased, broken-up ellipsoid leaves a few open gaps in the haze.
      const angle = random() * TAU;
      const radius = 0.025 + Math.sqrt(random()) * 0.105;
      const lobe = index % 4 === 0 ? 1.25 : 0.78 + random() * 0.35;
      positions[index * 3] = Math.cos(angle) * radius * lobe;
      positions[index * 3 + 1] = (random() - 0.46) * 0.18 + Math.sin(angle * 2.0) * 0.012;
      positions[index * 3 + 2] = Math.sin(angle) * radius * 0.78;
      seeds[index] = random();
      sizes[index] = 32 + random() * 30;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aBase', new THREE.BufferAttribute(positions.slice(), 3));
    geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geometry.computeBoundingSphere();
    return geometry;
  }
}
