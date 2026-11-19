// Localized char and ember treatment for the retained sixteen-log hearth.
// @ts-expect-error Three is consumed as an untyped runtime module in this app.
import { ClampToEdgeWrapping, CircleGeometry, Color, DoubleSide, Group, Material, Mesh, MeshStandardMaterial, NoColorSpace, Object3D, SRGBColorSpace, Texture, TextureLoader, Vector2, Vector3 } from 'three';
import type { WorldTextureLoader } from './compressed-textures';

export type AssetUrl = (name: string) => string;
export type HearthClock = { value: number };

const V11_GLOW_PROGRAM_KEY = 'v11-hearth-native-scan-char-ash-contact-heat-v5';

export interface V11HearthMaps {
  barkColor?: Texture;
  barkNormal?: Texture;
  barkRoughness?: Texture;
  crackEmission: Texture;
  ashColor: Texture;
  ashNormal: Texture;
  ashRoughness: Texture;
  all: Texture[];
}

const V8_LOG_NAME = /^V8(?:_Hearth_Log_| Hearth Log | scanned dead-tree hearth log )\d{2}$/i;

/** Match the same source material selection used by applyV11HearthMaterials. */
export function requiresV11BarkFallback(model: Group): boolean {
  const sources: Array<MeshStandardMaterial | undefined> = [];
  model.traverse((object: Object3D) => {
    const mesh = object as Mesh;
    if (!mesh.isMesh || !V8_LOG_NAME.test(mesh.name)) return;
    const originals: Material[] = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    sources.push(originals.find((material): material is MeshStandardMaterial => material instanceof MeshStandardMaterial));
  });
  return sources.length !== 16 || sources.some(source => !source?.map || !source.normalMap || !source.roughnessMap);
}

export async function loadV11HearthMaps(
  assetUrl: AssetUrl,
  loader: TextureLoader | WorldTextureLoader = new TextureLoader(),
  loadBarkFallbacks: boolean | Promise<boolean> = true,
  schedule: <T>(task: () => Promise<T>) => Promise<T> = task => task(),
): Promise<V11HearthMaps> {
  const barkPaths = {
    barkColor: 'world/v11/hearth/12-charred-bark/base-color.jpg',
    barkNormal: 'world/v11/hearth/12-charred-bark/normal-opengl.png',
    barkRoughness: 'world/v11/hearth/12-charred-bark/roughness.png',
  };
  const commonPaths = {
    crackEmission: 'world/v11/hearth/13-crack-emission/crack-emission-mask.png',
    ashColor: 'world/v8/ground-char-diff.jpg',
    ashNormal: 'world/v8/ground-char-nor_gl.webp',
    ashRoughness: 'world/v8/ground-char-rough.jpg',
  };
  type Entry = [keyof Omit<V11HearthMaps, 'all'>, string];
  const loadEntries = async (entries: Entry[]): Promise<Array<readonly [Entry[0], Texture]>> => {
    // Every texture is scheduled and tracked individually. Wait for late
    // successes as well as failures before the world releases ownership.
    const pending = entries.map(async ([key, path]) =>
      [key, await schedule(() => loader.loadAsync('diagnostics' in loader ? path : assetUrl(path)))] as const,
    );
    const settled = await Promise.allSettled(pending);
    const failure = settled.find(result => result.status === 'rejected');
    if (failure?.status === 'rejected') throw failure.reason;
    return settled.map(result => (result as PromiseFulfilledResult<readonly [Entry[0], Texture]>).value);
  };
  // Common maps can load while the log GLB is still decoding. The three bark
  // derivatives are requested only if the actual source materials need them.
  const common = loadEntries(Object.entries(commonPaths) as Entry[]);
  const bark = Promise.resolve(loadBarkFallbacks).then(required =>
    required ? loadEntries(Object.entries(barkPaths) as Entry[]) : [],
  );
  const settled = await Promise.allSettled([bark, common]);
  const failure = settled.find(result => result.status === 'rejected');
  if (failure?.status === 'rejected') throw failure.reason;
  const loaded = settled.flatMap(result => (result as PromiseFulfilledResult<Array<readonly [Entry[0], Texture]>>).value);
  const maps = Object.fromEntries(loaded) as Omit<V11HearthMaps, 'all'>;
  for (const [key, texture] of loaded) {
    // Match the glTFLoader convention used by the source log GLB so these
    // standalone derivatives use the very same 0–1 UV atlas orientation.
    texture.flipY = key === 'ashColor' || key === 'ashNormal' || key === 'ashRoughness';
    texture.wrapS = texture.wrapT = ClampToEdgeWrapping;
    texture.anisotropy = 8;
    texture.colorSpace = key === 'barkColor' || key === 'ashColor' ? SRGBColorSpace : NoColorSpace;
    texture.needsUpdate = true;
  }
  return { ...maps, all: loaded.map(([, texture]) => texture) };
}

type ShaderUniform = { value: unknown };
type CandidateShader = {
  uniforms: Record<string, ShaderUniform>;
  vertexShader: string;
  fragmentShader: string;
};
type HookMaterial = MeshStandardMaterial & {
  onBeforeCompile: (shader: CandidateShader) => void;
  customProgramCacheKey: () => string;
};

// Dominant baked POSITION axes measured from the retained V8 scanned-log GLB.
// The irregular photo UV atlas has no axial coordinate or isolated endcap strip.
const V11_LOG_AXES: readonly (readonly number[])[] = [
  [0.993158, 0.066673, -0.095875],
  [0.051056, 0.046385, -0.997618],
  [-0.802703, 0.019891, -0.596048],
  [0.654586, 0.079419, -0.751804],
  [-0.926659, 0.015568, -0.37558],
  [-0.955765, 0.058434, 0.288269],
  [0.997268, 0.068669, -0.027227],
  [-0.771353, 0.006273, 0.636377],
  [0.689551, 0.092633, 0.718289],
  [0.449958, 0.030249, -0.892537],
  [0.231696, 0.060779, 0.970888],
  [0.986347, 0.097502, -0.13271],
  [0.126702, 0.090151, -0.987836],
  [0.247119, 0.042406, 0.968057],
  [0.98432, 0.163488, -0.066227],
  [0.999714, 0.004614, -0.023456],
];

function createBarkMaterial(maps: V11HearthMaps, clock: HearthClock, logSeed: number, geometry: Mesh['geometry'], source?: MeshStandardMaterial): MeshStandardMaterial {
  // The source GLB already owns matching native 4K atlas maps. Borrow these
  // without cloning/loading; Hearth's retained source-material texture Set owns them.
  const nativeScan = Boolean(source?.map && source.normalMap && source.roughnessMap);
  const barkColor = nativeScan ? source!.map! : maps.barkColor;
  const barkNormal = nativeScan ? source!.normalMap! : maps.barkNormal;
  const barkRoughness = nativeScan ? source!.roughnessMap! : maps.barkRoughness;
  if (!barkColor || !barkNormal || !barkRoughness) throw new Error('V11 hearth logs need native scan maps or the complete bark fallback set.');
  for (const texture of [barkColor, barkNormal, barkRoughness]) texture.anisotropy = 8;
  const axisValues = V11_LOG_AXES[logSeed - 1];
  if (!axisValues) throw new Error(`Unknown retained hearth log ${logSeed}.`);
  const axis = new Vector3(...axisValues).normalize();
  const positions = geometry.getAttribute('position');
  let axialMin = Infinity, axialMax = -Infinity;
  for (let i = 0; i < positions.count; i++) {
    const projected = positions.getX(i) * axis.x + positions.getY(i) * axis.y + positions.getZ(i) * axis.z;
    axialMin = Math.min(axialMin, projected); axialMax = Math.max(axialMax, projected);
  }
  const extent = new Vector2(axialMin, Math.max(axialMax - axialMin, .001));
  const material = new MeshStandardMaterial({
    // Char is applied once in linear shader space; do not darken the atlas twice.
    color: new Color(1, 1, 1),
    map: barkColor,
    normalMap: barkNormal,
    normalScale: new Vector2(.74, .74),
    roughnessMap: barkRoughness,
    roughness: 1,
    metalness: 0,
    // The retained scan was double-sided: keep fractured/open-shell faces visible.
    side: DoubleSide,
    emissive: new Color('#ff4b15'),
    emissiveMap: maps.crackEmission,
    emissiveIntensity: 1.7,
  }) as HookMaterial;
  material.name = `V11 scanned char, broken ends and contact heat ${String(logSeed).padStart(2, '0')}`;
  material.onBeforeCompile = (shader: CandidateShader): void => {
    shader.uniforms.uV11HearthTime = clock;
    shader.uniforms.uV11HearthSeed = { value: logSeed };
    shader.uniforms.uV11NativeScan = { value: nativeScan ? 1 : 0 };
    shader.uniforms.uV11HearthAxis = { value: axis };
    shader.uniforms.uV11HearthExtent = { value: extent };
    shader.vertexShader = `varying vec3 vV11FuelPosition;
varying vec3 vV11FuelNormal;
${shader.vertexShader}`
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvV11FuelPosition = position;\nvV11FuelNormal = normal;');
    shader.fragmentShader = `uniform float uV11HearthTime;
uniform float uV11HearthSeed;
uniform float uV11NativeScan;
uniform vec3 uV11HearthAxis;
uniform vec2 uV11HearthExtent;
varying vec3 vV11FuelPosition;
varying vec3 vV11FuelNormal;
${shader.fragmentShader}`
      .replace('#include <color_fragment>', `
        #include <color_fragment>
        vec3 v11P = vV11FuelPosition;
        float v11Axial = (dot(v11P, uV11HearthAxis) - uV11HearthExtent.x) / uV11HearthExtent.y;
        float v11EndDistance = abs(v11Axial - .5) * 2.;
        float v11EndFacing = abs(dot(normalize(vV11FuelNormal), uV11HearthAxis));
        // Geometric end mask, conservative on irregular scanned knots/splinters.
        float v11End = smoothstep(.80, .96, v11EndDistance) * smoothstep(.48, .85, v11EndFacing);
        // The sampled photo atlas carries irregular grain/cracks in its actual UVs.
        // Preserve that contrast; no synthetic stripes or radial endcap coordinates.
        float v11ScanLuma = dot(diffuseColor.rgb, vec3(.2126, .7152, .0722));
        vec3 v11NeutralScan = mix(diffuseColor.rgb, vec3(v11ScanLuma), .68);
        float v11InwardChar = 1. - smoothstep(.20, .68, length(v11P.xz));
        float v11LowChar = 1. - smoothstep(.13, .47, v11P.y);
        float v11Char = .29 - .11 * v11InwardChar * (.35 + .65 * v11LowChar);
        // Fallback derivative is already charred, so it receives no second char pass.
        diffuseColor.rgb = v11NeutralScan * mix(1.55, v11Char, uV11NativeScan);
        float v11LightGrain = smoothstep(.022, .20, v11ScanLuma);
        float v11UpperSurface = smoothstep(.22, .82, normalize(vV11FuelNormal).y);
        float v11EndAsh = v11End * (.12 + .13 * v11LightGrain);
        float v11SurfaceAsh = v11UpperSurface * v11InwardChar * (.035 + .045 * v11LightGrain);
        vec3 v11Ash = vec3(.095, .099, .102) * (.65 + .55 * v11LightGrain);
        diffuseColor.rgb = mix(diffuseColor.rgb, v11Ash, max(v11EndAsh, v11SurfaceAsh));
      `)
      .replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        // Keep the source relief response rather than flattening every texel near 1.
        roughnessFactor = clamp(.84 + (roughnessFactor - .865) * 1.65, .68, .98);
      `)
      .replace('#include <emissivemap_fragment>', `
        #include <emissivemap_fragment>
        // Baked positions are hearth-local; strongest heat lies inside/below the pile.
        float v11Inward = 1. - smoothstep(.18, .61, length(vV11FuelPosition.xz));
        float v11Lower = 1. - smoothstep(.19, .49, vV11FuelPosition.y);
        float v11ContactHeat = .012 + 1.30 * v11Inward * (.08 + .92 * v11Lower);
        // Integer frequencies make every per-log pulse exactly 120 seconds periodic.
        float v11Loop = mod(max(uV11HearthTime, 0.), 120.) * .05235987755982989;
        float v11Slow = sin(v11Loop * 31. + uV11HearthSeed + dot(vV11FuelPosition, vec3(6.3, 4.1, 3.7)));
        float v11Fast = sin(v11Loop * 73. + uV11HearthSeed * 2.7 + vV11FuelPosition.y * 12.);
        float v11CrackPulse = .78 + .16 * (v11Slow * .5 + .5) + .06 * (v11Fast * .5 + .5);
        totalEmissiveRadiance *= v11ContactHeat * v11CrackPulse;
      `);
  };
  material.customProgramCacheKey = () => V11_GLOW_PROGRAM_KEY;
  material.userData.v11HearthLogSeed = logSeed;
  material.userData.v11NativeScan = nativeScan;
  material.userData.v11TextureResolution = { width: barkColor.image?.width ?? null, height: barkColor.image?.height ?? null };
  material.userData.v11FuelAxis = axis.toArray();
  material.userData.v11FuelExtent = extent.toArray();
  return material;
}

export interface AppliedV11HearthMaterials {
  materials: MeshStandardMaterial[];
  replacedSourceMaterials: Set<MeshStandardMaterial>;
  logNames: string[];
}

/**
 * Replaces only the sixteen V8 fuel meshes. Each keeps its own deterministic
 * pulse seed while all maps and the compiled shader program remain shared.
 */
export function applyV11HearthMaterials(model: Group, maps: V11HearthMaps, clock: HearthClock): AppliedV11HearthMaterials {
  const materials: MeshStandardMaterial[] = [];
  const replacedSourceMaterials = new Set<MeshStandardMaterial>();
  const logNames: string[] = [];
  model.traverse((object: Object3D) => {
    const mesh = object as Mesh;
    if (!mesh.isMesh || !V8_LOG_NAME.test(mesh.name)) return;
    const originals: Material[] = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    originals.forEach((original) => {
      if (original instanceof MeshStandardMaterial) replacedSourceMaterials.add(original);
    });
    const index = Number(mesh.name.match(/(\d{2})$/)?.[1]);
    const source = originals.find((material): material is MeshStandardMaterial => material instanceof MeshStandardMaterial);
    const bark = createBarkMaterial(maps, clock, index, mesh.geometry, source);
    mesh.material = bark;
    mesh.castShadow = mesh.receiveShadow = true;
    materials.push(bark);
    logNames.push(mesh.name);
  });
  if (materials.length !== 16) {
    materials.forEach((material) => material.dispose());
    throw new Error(`V11 hearth integration expected all 16 fuel logs; found ${materials.length}.`);
  }
  return { materials, replacedSourceMaterials, logNames };
}

/** Ash/coals surface hook for a restrained patch beneath the existing pile. */
export function createV11AshCoalsMaterial(maps: V11HearthMaps): MeshStandardMaterial {
  const material = new MeshStandardMaterial({
    color: new Color(.36, .38, .40),
    map: maps.ashColor,
    normalMap: maps.ashNormal,
    normalScale: new Vector2(.68, .68),
    roughnessMap: maps.ashRoughness,
    roughness: 1,
    metalness: 0,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    alphaTest: .005,
  }) as HookMaterial;
  // CircleGeometry maps its center to UV .5 and perimeter to radius 1 in q.
  // Only the rim fades; the charcoal center retains full alpha and scan detail.
  material.onBeforeCompile = (shader: CandidateShader): void => {
    shader.vertexShader = 'varying vec2 vV11AshUv;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvV11AshUv = uv;');
    shader.fragmentShader = 'varying vec2 vV11AshUv;\n' + shader.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        // The photographed ash carries bright straw fibres. Keep its scan relief
        // while cooling/desaturating pigment beneath the concentrated coal heat.
        float ashLuma = dot(diffuseColor.rgb, vec3(.2126, .7152, .0722));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(ashLuma), .78) * .62;
      `)
      .replace('#include <alphamap_fragment>', `#include <alphamap_fragment>
        vec2 q = (vV11AshUv - .5) * 2.;
        float radius = length(q);
        float angle = radius > .0001 ? atan(q.y, q.x) : 0.;
        float ragged = .035 * sin(angle * 7. + .4) + .020 * sin(angle * 13. - .8);
        diffuseColor.a *= 1. - smoothstep(.735 + ragged, .935 + ragged, radius);
      `);
  };
  material.customProgramCacheKey = () => 'hearth-local-cool-ash-contact-v2';
  return material;
}

export function createV11AshCoalsPatch(maps: V11HearthMaps): Mesh {
  const patch = new Mesh(new CircleGeometry(.48, 64), createV11AshCoalsMaterial(maps));
  patch.name = 'V11 restrained ash and coals surface';
  patch.rotation.x = -Math.PI / 2;
  patch.position.y = .012;
  patch.receiveShadow = true;
  return patch;
}

/** Chip/scale the existing 32 connected coal chunks; topology and base contact stay fixed. */
function shapeRetainedCoalChunks(geometry: Mesh['geometry']): void {
  if (geometry.userData.coalShapeVersion === 3 || !geometry.index) return;
  const positions = geometry.getAttribute('position'), index = geometry.index;
  const parent = Array.from({ length: positions.count }, (_, i) => i);
  const find = (start: number): number => {
    let i = start;
    while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; }
    return i;
  };
  for (let i = 0; i < index.count; i += 3) {
    const root = find(index.getX(i));
    parent[find(index.getX(i + 1))] = root; parent[find(index.getX(i + 2))] = root;
  }
  const chunks = new Map<number, number[]>();
  for (let i = 0; i < positions.count; i++) {
    const root = find(i); if (!chunks.has(root)) chunks.set(root, []); chunks.get(root)!.push(i);
  }
  if (chunks.size !== 32) throw new Error(`Retained coal shaping expected 32 chunks; found ${chunks.size}.`);
  let seed = 0;
  for (const vertices of chunks.values()) {
    let x = 0, z = 0, floor = Infinity;
    for (const i of vertices) { x += positions.getX(i); z += positions.getZ(i); floor = Math.min(floor, positions.getY(i)); }
    x /= vertices.length; z /= vertices.length;
    const unit = (n: number): number => { const v = Math.sin(n * 12.9898 + .73) * 43758.5453; return v - Math.floor(v); };
    const sx = .74 + unit(seed + 1) * .38, sz = .73 + unit(seed + 11) * .42, sy = .78 + unit(seed + 23) * .56;
    for (const i of vertices) {
      const dx = positions.getX(i) - x, dz = positions.getZ(i) - z;
      const angle = Math.atan2(dz, dx);
      const chip = 1. - .24 * Math.max(0, Math.sin(angle * 3 + seed * .71));
      positions.setXYZ(i, x + dx * sx * chip, floor + (positions.getY(i) - floor) * sy, z + dz * sz * chip);
    }
    seed++;
  }
  positions.needsUpdate = true; geometry.computeVertexNormals(); geometry.computeBoundingBox(); geometry.computeBoundingSphere();
  geometry.userData.coalShapeVersion = 3;
  geometry.userData.coalChunks = chunks.size;
}

/** Configure the single-material candidate GLB without adding mesh passes. */
export function configureV11CoalKit(model: Group, clock: HearthClock = { value: 0 }): MeshStandardMaterial[] {
  const materials = new Set<MeshStandardMaterial>();
  model.traverse((object: Object3D) => {
    const mesh = object as Mesh;
    if (!mesh.isMesh) return;
    shapeRetainedCoalChunks(mesh.geometry);
    const slots = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const slot of slots) {
      if (!(slot instanceof MeshStandardMaterial) || !slot.emissiveMap) continue;
      slot.emissive.set('#ff3b08');
      slot.emissiveIntensity = 1.8;
      slot.color.multiplyScalar(.56);
      slot.onBeforeCompile = (shader: CandidateShader): void => {
        shader.uniforms.uCoalTime = clock;
        shader.vertexShader = 'varying vec3 vCoalPosition; varying vec3 vCoalNormal;\n' + shader.vertexShader
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCoalPosition = position; vCoalNormal = normal;');
        shader.fragmentShader = 'uniform float uCoalTime; varying vec3 vCoalPosition; varying vec3 vCoalNormal;\n' + shader.fragmentShader
          .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
            float coalInward = 1. - smoothstep(.16, .46, length(vCoalPosition.xz));
            float coalContact = 1. - smoothstep(.025, .060, vCoalPosition.y);
            float coalPatch = smoothstep(-.28, .42, sin(vCoalPosition.x * 14. + .7) * sin(vCoalPosition.z * 11. - .3));
            float coalPhase = mod(max(uCoalTime, 0.), 120.) * .05235987755982989;
            float coalPulse = .91 + .09 * sin(coalPhase * 19. + vCoalPosition.x * 7. + vCoalPosition.z * 9.);
            float coalHeat = coalInward * (.12 + .88 * coalContact) * (.16 + .84 * coalPatch);
            // Sparse intersecting fractures keep broad top facets cool. The
            // derivative width filters their edge at distant/oblique views.
            float fractureA = abs(sin(vCoalPosition.x * 65. + vCoalPosition.z * 44. + sin(vCoalPosition.z * 21.) * .9));
            float fractureB = abs(sin(vCoalPosition.z * 71. - vCoalPosition.x * 33. + vCoalPosition.y * 37.));
            float fracture = min(fractureA, fractureB);
            float fractureWidth = max(.075, fwidth(fracture));
            float coalFissure = 1. - smoothstep(fractureWidth * .40, fractureWidth, fracture);
            totalEmissiveRadiance *= (.012 + 3.0 * coalHeat * coalFissure) * coalPulse;
            float coalSide = 1. - smoothstep(.20, .82, abs(normalize(vCoalNormal).y));
            totalEmissiveRadiance += vec3(1.10, .062, .0025) * coalHeat * coalSide * (.035 + .65 * coalFissure) * coalPulse;
          `);
      };
      slot.customProgramCacheKey = () => 'retained-coal-chipped-fissure-heat-v3';
      slot.roughness = .96; slot.flatShading = true; slot.needsUpdate = true;
      materials.add(slot);
    }
  });
  if (materials.size !== 1) throw new Error(`V11 ember kit expected one emissive PBR material; found ${materials.size}.`);
  return [...materials];
}

/** Keep glow deterministic and pause/seek stable by passing the scene clock. */
export function setV11HearthTime(clock: HearthClock, sceneTime: number): void {
  clock.value = Number.isFinite(sceneTime) ? Math.max(0, sceneTime) : 0;
}

/** Keep the scanned stone silhouette/maps; emphasize real crevices and buried contact. */
export function configureScannedHearthStone(material: MeshStandardMaterial): void {
  const previous = material.onBeforeCompile;
  material.onBeforeCompile = (shader: CandidateShader, renderer: unknown): void => {
    previous.call(material, shader, renderer);
    shader.vertexShader = 'varying vec3 vStonePosition; varying vec3 vStoneNormal;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvStonePosition = position; vStoneNormal = normal;');
    shader.fragmentShader = 'varying vec3 vStonePosition; varying vec3 vStoneNormal;\n' + shader.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 stoneNormal = normalize(vStoneNormal);
        vec2 outward = vStonePosition.xz / max(length(vStonePosition.xz), .0001);
        float inwardFace = smoothstep(.10, .65, -dot(stoneNormal.xz, outward));
        float lowerSoot = 1. - smoothstep(.08, .31, vStonePosition.y);
        float buriedContact = 1. - smoothstep(.025, .10, vStonePosition.y);
        float stoneLuma = dot(diffuseColor.rgb, vec3(.2126, .7152, .0722));
        float scanCrevice = 1. - smoothstep(.012, .075, stoneLuma);
        diffuseColor.rgb *= (1. - inwardFace * lowerSoot * .30)
          * (1. - buriedContact * .32) * (1. - scanCrevice * .16);
        // Dry top ash is subtle; retain the stone's photographed colour separation.
        float stoneAsh = smoothstep(.45, .92, stoneNormal.y) * inwardFace * .055;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.11, .115, .12), stoneAsh);
      `);
  };
  material.customProgramCacheKey = () => 'retained-scanned-stone-soot-contact-v1';
}
