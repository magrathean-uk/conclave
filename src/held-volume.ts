// Reviewed V11 held-volume source used by the active scene.
// @ts-expect-error three@0.180 is installed without declaration files in this project.
import * as THREE from 'three';

const SPELL_LOOP_SECONDS = 240;
const TAU = Math.PI * 2;

const cloudVertexShader = /* glsl */ `
  attribute vec3 aBase;
  attribute float aSeed;
  attribute float aSize;
  uniform float uTime;
  uniform float uFormation;
  varying float vSeed;
  varying float vCharge;
  void main() {
    float phase = uTime * 9.0 + aSeed * 6.28318530718;
    vec3 p = aBase * (0.42 + uFormation * 0.58);
    p.x += sin(phase * 2.0 + aBase.y * 13.0) * 0.009;
    p.y += sin(phase * 3.0 + aSeed * 19.0) * 0.012 + cos(phase * 5.0 + aBase.x * 21.0) * 0.005;
    p.z += cos(phase * 4.0 + aSeed * 27.0 + aBase.y * 11.0) * 0.009;
    vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    gl_PointSize = aSize * (5.5 / max(1.0, -mvPosition.z));
    vSeed = aSeed;
    vCharge = 0.38 + 0.62 * uFormation;
  }
`;

const cloudFragmentShader = /* glsl */ `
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
    float radius = length(uv);
    float edge = 1.0 - smoothstep(0.18, 1.0, radius);
    float phase = uTime * 9.0 + vSeed * 6.28318530718;
    vec2 flow = vec2(sin(phase * 2.0), cos(phase * 3.0));
    float broad = valueNoise(uv * 2.5 + flow * 0.7);
    float breakup = smoothstep(0.18, 0.84, broad);
    float breathing = 0.90 + 0.10 * sin(phase * 12.0 + broad * 4.0);
    // A restrained diffuse veil supports the dimensional core. Fine sprite
    // noise and per-pixel discard made this veil look like digital spray.
    float alpha = pow(edge, 1.4) * breakup * breathing * vCharge * 0.090;
    vec3 tint = mix(uPrimary, uSecondary, 0.35 + 0.18 * sin(phase * 9.0 + vSeed * 36.0));
    gl_FragColor = vec4(tint, alpha);
  }
`;

export type SpellVolumeColour = readonly [number, number, number];

/** Subset of the active spell palette needed to shade the central volume. */
export interface SpellVolumePalette {
  readonly id: string;
  readonly dark: SpellVolumeColour;
  readonly core: SpellVolumeColour;
  readonly primary: SpellVolumeColour;
  readonly secondary: SpellVolumeColour;
  readonly seed: number;
}

// A broad field preserves shape under magnification. No screen-space hash,
// high-frequency pocks or thresholded alpha: the energy lives inside the sphere.
const noiseField = /* glsl */ `
  float hash31(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }
  float noise3(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    float a = mix(hash31(i), hash31(i + vec3(1,0,0)), f.x);
    float b = mix(hash31(i + vec3(0,1,0)), hash31(i + vec3(1,1,0)), f.x);
    float c = mix(hash31(i + vec3(0,0,1)), hash31(i + vec3(1,0,1)), f.x);
    float d = mix(hash31(i + vec3(0,1,1)), hash31(i + vec3(1,1,1)), f.x);
    return mix(mix(a, b, f.y), mix(c, d, f.y), f.z);
  }
  vec3 currentSpace(vec3 p, float phase, float seed) {
    float turn = phase * 12.0 + p.y * 2.1 + seed * 6.28318530718;
    float c = cos(turn), s = sin(turn);
    p.xz = mat2(c, -s, s, c) * p.xz;
    p += vec3(sin(phase * 9.0 + seed), cos(phase * 9.0 + seed), sin(phase * 6.0 + seed)) * 0.32;
    return p;
  }
`;

const vertexShader = /* glsl */ `
  uniform float uTime;
  uniform float uFormation;
  uniform float uLayer;
  uniform float uSeed;
  varying vec3 vLocal;
  varying vec3 vViewLocal;
  ${noiseField}
  void main() {
    vec3 direction = normalize(position);
    float broad = noise3(currentSpace(direction * 2.1, uTime, uSeed));
    float lobe = sin(direction.y * 5.0 + uTime * 12.0 + uSeed * 6.0)
      * sin(direction.x * 3.0 + direction.z * 4.0 - uTime * 9.0);
    // Centimetric broad lobes, never the faceted high-frequency shell crawl.
    float displacement = -(1.0 - broad) * (0.14 + uLayer * 0.055)
      + lobe * (0.018 + uLayer * 0.003) * uFormation;
    vec3 p = direction * (1.0 + displacement);
    vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
    // The spell hierarchy uses uniform scales. Column dot products transform
    // the eye ray into local space without inverse-matrix work per fragment.
    vViewLocal = vec3(dot(modelViewMatrix[0].xyz, -mvPosition.xyz),
      dot(modelViewMatrix[1].xyz, -mvPosition.xyz), dot(modelViewMatrix[2].xyz, -mvPosition.xyz));
    vLocal = direction;
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const fragmentShader = /* glsl */ `
  uniform float uTime;
  uniform float uFormation;
  uniform float uLayer;
  uniform float uSeed;
  uniform vec3 uDark;
  uniform vec3 uCore;
  uniform vec3 uPrimary;
  uniform vec3 uSecondary;
  varying vec3 vLocal;
  varying vec3 vViewLocal;
  ${noiseField}
  void main() {
    vec3 local = normalize(vLocal);
    vec3 toEye = normalize(vViewLocal);
    float facing = max(0.0, dot(local, toEye));
    float chord = 2.0 * facing;
    vec3 colour;
    float alpha;
    if (uLayer < 0.5) {
      // Five fixed interior samples give parallax, depth and darker cavities.
      // Only the core takes this path; the two corona layers stay inexpensive.
      vec3 light = vec3(0.0);
      float transmission = 1.0;
      for (int step = 0; step < 5; step++) {
        float depth = (float(step) + 0.5) / 5.0;
        vec3 p = local - toEye * chord * depth;
        vec3 flow = currentSpace(p, uTime, uSeed);
        float broad = noise3(flow * 2.9 + uSeed * 7.0);
        float ribbon = 0.5 + 0.5 * sin(flow.y * 6.5 + flow.x * 3.1
          + sin(flow.z * 4.0) * 1.7 + uTime * 18.0);
        float radial = 1.0 - smoothstep(0.40, 1.0, length(p));
        // Sparse coherent lanes leave real gaps through the integrated body.
        // The previous nonzero density floor homogenized these five samples
        // into a solid bright marble under the scene's bloom/exposure.
        float lane = smoothstep(0.69, 0.94, ribbon);
        float islands = smoothstep(0.27, 0.67, broad);
        float density = (0.015 + broad * 0.055 + lane * islands * 0.56) * (0.25 + radial * 0.75);
        float absorption = 1.0 - exp(-density * chord * 0.58);
        vec3 emission = mix(uCore, uPrimary, 0.32 + broad * 0.46);
        emission = mix(emission, uSecondary, lane * 0.25);
        light += emission * absorption * transmission * (0.55 + lane * 0.35);
        transmission *= 1.0 - absorption;
      }
      float body = 1.0 - transmission;
      // Broad absorption supports the coloured inner currents without turning
      // them into a white point or a flat emissive surface.
      colour = mix(uDark, light / max(body, 0.001), 0.80 + facing * 0.20);
      alpha = body * uFormation * 0.56;
    } else {
      vec3 flow = currentSpace(local, uTime, uSeed);
      float broad = noise3(flow * 3.0 + uSeed * 7.0);
      float ribbon = 0.5 + 0.5 * sin(flow.y * 6.5 + flow.x * 3.1
        + sin(flow.z * 4.0) * 1.7 + uTime * 18.0);
      float islands = smoothstep(0.34, 0.70, broad + ribbon * 0.12);
      float current = smoothstep(0.67, 0.96, ribbon) * islands;
      colour = mix(uPrimary, uSecondary, 0.20 + ribbon * 0.34) * 0.72;
      if (uLayer < 1.5) {
        alpha = (current * 0.145 + islands * 0.010) * uFormation;
      } else {
        // Surface lanes disappear with the field, not camera-facing Fresnel.
        // A continuous rim term made the first candidate a clean bubble ring.
        alpha = (current * 0.105 + islands * 0.006) * uFormation;
      }
    }
    gl_FragColor = vec4(colour, min(alpha, 0.42));
  }
`;

/**
 * Three deterministic layers: an integrated inner energy field and two soft
 * broken corona envelopes for a sustained dimensional held spell.
 * Parent this group to the existing orb anchor; keep the active bridge, filament,
 * spark and palette systems around it. All motion is derived from absolute time.
 */
export class HeldSpellVolumeV2Prototype {
  public readonly root = new THREE.Group();
  private readonly materials: THREE.ShaderMaterial[] = [];
  private readonly layers: THREE.Mesh[] = [];
  private readonly geometry: THREE.SphereGeometry;
  private readonly loopCloudMaterial?: THREE.ShaderMaterial;
  private readonly baselineCloudMaterial?: THREE.Material;
  private readonly baselineCloudParent?: THREE.Object3D;
  private formationValue = 0;
  private candidateMode = false;

  public constructor(
    private readonly palette: SpellVolumePalette,
    private readonly baseRadius = 0.115,
    private readonly retainedCloud?: THREE.Object3D,
    private readonly loopSeconds = SPELL_LOOP_SECONDS,
  ) {
    this.root.name = `${palette.id}HeldVolumeV2Candidate`;
    if (this.retainedCloud) {
      const points = this.retainedCloud as THREE.Points;
      this.baselineCloudMaterial = points.material as THREE.Material;
      this.baselineCloudParent = this.retainedCloud.parent ?? undefined;
      if (!(points.material instanceof THREE.ShaderMaterial)) {
        throw new Error(`${palette.id} retained spell cloud is not a ShaderMaterial.`);
      }
      this.loopCloudMaterial = new THREE.ShaderMaterial({
        vertexShader: cloudVertexShader,
        fragmentShader: cloudFragmentShader,
        uniforms: {
          uTime: { value: 0 },
          uFormation: { value: 1 },
          uPrimary: { value: new THREE.Color(...palette.primary) },
          uSecondary: { value: new THREE.Color(...palette.secondary) },
        },
        transparent: true,
        depthTest: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
    }
    this.geometry = new THREE.SphereGeometry(1, 32, 24);
    const layers = [
      { name: 'Core', scale: 0.76, layer: 0.0 },
      { name: 'InnerEnergy', scale: 0.88, layer: 1.0 },
      { name: 'BrokenEnvelope', scale: 1.08, layer: 2.0 },
    ];
    for (const { name, scale, layer } of layers) {
      // Keep glslVersion unset: this non-raw ShaderMaterial uses gl_FragColor
      // through Three's GLSL1-to-WebGL2 compatibility macro. Do not set GLSL3
      // unless the fragment output is migrated to an explicit declaration.
      const material = new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms: {
          uTime: { value: 0 },
          uFormation: { value: 0.72 },
          uLayer: { value: layer },
          uSeed: { value: (palette.seed % 997) / 997 },
          uDark: { value: new THREE.Color(...palette.dark) },
          uCore: { value: new THREE.Color(...palette.core) },
          uPrimary: { value: new THREE.Color(...palette.primary) },
          uSecondary: { value: new THREE.Color(...palette.secondary) },
        },
        transparent: true,
        depthTest: true,
        depthWrite: false,
        blending: layer === 0 ? THREE.NormalBlending : THREE.AdditiveBlending,
        side: THREE.FrontSide,
      });
      const mesh = new THREE.Mesh(this.geometry, material);
      mesh.name = `${palette.id}${name}`;
      mesh.scale.setScalar(this.baseRadius * scale);
      mesh.renderOrder = 1 + layer;
      mesh.frustumCulled = false;
      this.root.add(mesh);
      this.materials.push(material);
      this.layers.push(mesh);
      mesh.visible = false;
    }
    this.update(0);
  }

  public get formation(): number {
    return this.formationValue;
  }

  /** Preserve the active V10 cloud for baseline; candidate uses a loop-periodic shader on the same points. */
  public setCandidateMode(candidate: boolean): void {
    this.candidateMode = candidate;
    for (const layer of this.layers) layer.visible = candidate;
    if (!this.retainedCloud || !this.baselineCloudParent) return;
    const points = this.retainedCloud as THREE.Points;
    if (candidate) {
      if (points.material !== this.loopCloudMaterial || points.parent !== this.root) {
        points.material = this.loopCloudMaterial!;
        this.root.add(points);
      }
    } else {
      if (points.material !== this.baselineCloudMaterial || points.parent !== this.baselineCloudParent) {
        points.material = this.baselineCloudMaterial!;
        this.baselineCloudParent.add(points);
      }
    }
  }

  /**
   * Call with absolute spell-clock seconds. Phase and pulse close at the
   * configured source-loop seam, including when the score duration changes.
   */
  public update(absoluteSeconds: number, radiusScale = 1, energy01 = 1, motionScale = 1): void {
    const time = Math.max(0, absoluteSeconds);
    const loopTime = time % this.loopSeconds;
    const phase = loopTime / this.loopSeconds * TAU;
    this.formationValue = .88 + .12 * Math.max(0, Math.min(1, energy01));
    const activity = Math.max(0, Math.min(1, motionScale));
    const pulse = 0.985 + activity * (0.012 * Math.sin(phase * 2.0) + 0.006 * Math.sin(phase * 5.0 + this.palette.seed));
    // SamSpell's parent root has a first-seconds formation ramp. Counter-scale
    // only this spell-ball group so the core/cloud do not shrink at 120→0.
    const parentScale = Math.max(0.06, Math.abs(this.root.parent?.scale.x ?? 1));
    this.root.scale.setScalar(pulse / parentScale * Math.max(.15, Math.min(1.06, radiusScale)));
    for (const material of this.materials) {
      material.uniforms.uTime.value = phase;
      material.uniforms.uFormation.value = this.formationValue;
    }
    if (this.candidateMode && this.loopCloudMaterial) {
      this.loopCloudMaterial.uniforms.uTime.value = phase;
      this.loopCloudMaterial.uniforms.uFormation.value = this.formationValue;
    }
  }

  public dispose(): void {
    if (this.retainedCloud && this.baselineCloudMaterial && this.baselineCloudParent) {
      const points = this.retainedCloud as THREE.Points;
      points.material = this.baselineCloudMaterial;
      this.baselineCloudParent.add(points);
    }
    for (const material of this.materials) material.dispose();
    this.loopCloudMaterial?.dispose();
    this.materials.length = 0;
    this.layers.length = 0;
    this.geometry.dispose();
    this.root.clear();
  }
}
