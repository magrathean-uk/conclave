// @ts-expect-error Runtime Three module has no local declarations.
import { Camera, Group, Material, Mesh, MeshStandardMaterial, Object3D, PointLight, Scene, WebGLRenderTarget, MeshBasicMaterial, Color, Vector4, PlaneGeometry, Texture, TextureLoader, Vector3 } from 'three';
import { loadGLB } from './load-glb';
import { compactIndexGeometry, loadIndexLods, makeIndexLod } from './index-lod';
import type { StartupLoadScheduler } from './load-progress';
import { MeshoptSimplifier } from 'meshoptimizer/simplifier';
import { CAST_SHADOW_SIDECAR_PATH, loadShadowSidecar, matchShadowSidecar, type ShadowSidecar } from './shadow-sidecar';
import { CampfireVolume } from './fire-volume';
import { FireRaymarchPass, deriveFuelSources, type FuelSource } from './fire-raymarch';
import type { HearthEffectsSample } from './deadline-effects';
import { applyV11HearthMaterials, configureScannedHearthStone, configureV11CoalKit, createV11AshCoalsPatch, loadV11HearthMaps, requiresV11BarkFallback, type V11HearthMaps } from './hearth-material';
import { BALANCED_RENDERING } from './render-quality';
import type { WorldTextureLoader } from './compressed-textures';
import { FIRE_SHADOW_CADENCE_HZ, fireShadowBucket, fireShadowRefreshDue, shouldInvalidateFireShadowBucket } from './hearth-shadow-cadence';

type AssetUrl = (name: string) => string;

const CAST_SHADOW_TRIANGLES_PER_ACTOR = 16_000;
const HEARTH_SHADOW_TRIANGLES = 30_000;
export interface FireShadowGeometryHint { mesh: Mesh; geometry: Mesh['geometry'] }

function visibleToRoot(mesh: Object3D): boolean {
  let object: Object3D | null = mesh;
  while (object) { if (!object.visible) return false; object = object.parent; }
  return true;
}
function triangleCount(geometry: Mesh['geometry']): number {
  return (geometry.index?.count ?? geometry.attributes.position.count) / 3;
}

/** Owned compact attributes prevent LOD disposal from deleting visible GPU buffers. */
function createShadowLod(source: Mesh, geometry: Mesh['geometry'], targetTriangles: number): Mesh['geometry'] {
  const count = geometry.attributes.position.count;
  const positions = new Float32Array(count * 3), p = geometry.attributes.position;
  for (let i = 0; i < count; i++) { positions[i*3] = p.getX(i); positions[i*3+1] = p.getY(i); positions[i*3+2] = p.getZ(i); }
  const all = geometry.index ? Uint32Array.from(geometry.index.array) : Uint32Array.from({length:count},(_,i)=>i);
  const joints = geometry.attributes.skinIndex, weights = geometry.attributes.skinWeight;
  let skin: Float32Array | undefined;
  if (source.isSkinnedMesh && joints && weights) {
    skin = new Float32Array(count * 8);
    const jointScale = 1 / Math.max(1, source.skeleton.bones.length);
    for (let i = 0; i < count; i++) for (let c = 0; c < 4; c++) {
      skin[i*8+c] = joints.getComponent(i,c) * jointScale;
      skin[i*8+4+c] = weights.getComponent(i,c);
    }
  }
  const materialGroups = Array.isArray(source.material) && geometry.groups.length
    ? geometry.groups : [{ start: 0, count: all.length, materialIndex: 0 }];
  const lists: Uint32Array[] = [], groups: Array<{start:number;count:number;materialIndex:number}> = [];
  let offset = 0, maxError = 0;
  for (const group of materialGroups) {
    const start = Math.max(group.start,geometry.drawRange.start), end = Math.min(group.start+group.count,geometry.drawRange.start+geometry.drawRange.count,all.length);
    if (end<=start) continue;
    const input = all.subarray(start,end), target = Math.max(3,Math.floor(targetTriangles*3*input.length/all.length/3)*3);
    let list = input, error = 0;
    if (input.length > target) {
      // Keep original positions and skin values; only collapse the triangle list.
      // UV colour seams do not constrain a distance-only silhouette.
      for (const tolerance of [.025,.08,.25,1]) {
        [list,error] = skin
          ? MeshoptSimplifier.simplifyWithAttributes(input,positions,3,skin,8,[.08,.08,.08,.08,.65,.65,.65,.65],null,target,tolerance,['Permissive'])
          : MeshoptSimplifier.simplify(input,positions,3,target,tolerance,['Permissive']);
        if (list.length <= target) break;
      }
    }
    if (list.length > target + 3) throw new Error(`Fire shadow LOD cannot meet its triangle budget for ${source.name}.`);
    groups.push({start:offset,count:list.length,materialIndex:group.materialIndex});
    lists.push(list); offset += list.length; maxError = Math.max(maxError,error);
  }
  const indices = new Uint32Array(offset); let write = 0;
  for (const list of lists) { indices.set(list,write); write += list.length; }
  const lod = compactIndexGeometry(geometry,indices,`${source.name} fire shadow`);
  if (Array.isArray(source.material)) for (const group of groups) lod.addGroup(group.start,group.count,group.materialIndex);
  lod.userData.fireShadowSourceTriangles = all.length/3;
  lod.userData.fireShadowRelativeError = maxError;
  return lod;
}

/** Scanned fuel bed with depth-occluded 3D flame gas, separate smoke and embers. */
export class Hearth {
  readonly root = new Group();
  readonly fireLight = new PointLight('#ffac64', 5.6, 9, 2);
  private readonly bounce = new PointLight('#f27835', .85, 4.5, 2);
  private readonly fire: CampfireVolume;
  private readonly fuelSources: FuelSource[];
  private firePass?: FireRaymarchPass;
  private lastEffects?: HearthEffectsSample;
  private readonly materials = new Set<Material>();
  private readonly textures = new Set<Texture>();
  private readonly time = { value: 0 };
  private readonly shadowScene = new Scene();
  private readonly shadowTarget = new WebGLRenderTarget(1, 1, { depthBuffer: false, stencilBuffer: false });
  private readonly shadowOnlyMaterial = new MeshBasicMaterial({ colorWrite: false, depthWrite: false, depthTest: false });
  private readonly shadowCasterGroup = new Group();
  private readonly shadowSentinelGeometry = new PlaneGeometry(1, 1);
  private readonly shadowSentinel = new Mesh(this.shadowSentinelGeometry, this.shadowOnlyMaterial);
  private readonly shadowFuelRoots: Group[] = [];
  private shadowBucket = -1;
  private shadowUpdates = 0;
  private shadowCasterCount = 0;
  private shadowTriangles = 0;
  private shadowConfigured = false;
  private readonly shadowPairs: Array<{ source: Mesh; proxy: Mesh }> = [];
  private castShadowPairCount = 0;
  private readonly shadowGeometries = new Set<Mesh['geometry']>();
  private shadowLodBytes = 0;
  private shadowSourceTriangles = 0;
  private shadowSidecarHits = 0;
  private shadowSidecarFallbacks = 0;
  private disposed = false;
  private readonly savedViewport = new Vector4();
  private readonly savedScissor = new Vector4();
  private readonly savedClearColor = new Color();
  private readonly fallbackCamera = { getWorldPosition: (v: Vector3) => v.set(0, 2.55, 14) };

  static async prepareShadowGeometry(): Promise<void> {
    if (!MeshoptSimplifier.supported) throw new Error('Fire shadow LOD requires WebAssembly support.');
    await MeshoptSimplifier.ready;
  }

  constructor(model: Group, scannedRing: Group, logBed: Group, hearthMaps: V11HearthMaps, coalKit: Group, private readonly shadowSidecar: Promise<ShadowSidecar|null> = Promise.resolve(null)) {
    this.fire=new CampfireVolume({radius:.58,height:1.10,tongueCount:6,renderFlames:false,smokeCount:64,emberCount:76,intensity:.94,pixelRatio:1,seed:9272026});
    this.root.name = 'Retained hearth with charred wood, ember bed, layered flames and smoke';
    model.traverse((object: Object3D) => {
      const mesh = object as Mesh;
      if (!mesh.isMesh) return;
      if (/stone|charred[ _]split[ _]log|coal/i.test(mesh.name)) { mesh.visible = false; return; }
      mesh.castShadow = true; mesh.receiveShadow = true;
      const originals: Material[] = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      originals.forEach(m => this.materials.add(m));
      const material = new MeshStandardMaterial({
        color: '#33261d',
        roughness: .99, metalness: 0,
        emissive: '#ff3d05', emissiveIntensity: .02,
      });
      mesh.material = material; this.materials.add(material);
    });
    this.root.add(model);
    logBed.name = 'V8 small irregular charred log bed with fractured ends';
    logBed.traverse((object: Object3D) => {
      const mesh = object as Mesh; if (!mesh.isMesh) return;
      mesh.castShadow = mesh.receiveShadow = true;
      const originals: Material[] = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const materials = originals.map(original => {
        if (!original.name.includes('fractured end grain')) {
          const bark = original as MeshStandardMaterial;
          bark.color.set('#403a34');
          bark.roughness = .98; bark.emissive.set('#ff3b0a'); bark.emissiveIntensity = .16;
          bark.onBeforeCompile = (shader: { uniforms: Record<string, unknown>; vertexShader: string; fragmentShader: string }) => {
            shader.uniforms.uHearthTime = this.time;
            shader.vertexShader = `varying vec2 vHearthUv;\n${shader.vertexShader}`
              .replace('#include <uv_vertex>', '#include <uv_vertex>\nvHearthUv = uv;');
            shader.fragmentShader = `uniform float uHearthTime; varying vec2 vHearthUv;\n${shader.fragmentShader}`
              .replace('#include <emissivemap_fragment>', `
                #include <emissivemap_fragment>
                vec2 logUv = vHearthUv;
                float grainWarp = sin(logUv.y * 23.0 + sin(logUv.y * 7.0) * 2.1);
                float fissureField = abs(sin(logUv.x * 48.0 + grainWarp + sin(logUv.y * 41.0) * .18));
                float charSeam = (1.0 - smoothstep(.014, .052, fissureField));
                float heatPatch = smoothstep(.16, .52, sin(logUv.x * 9.0 + logUv.y * 5.0) * .5 + .5);
                float heat = .58 + .14 * sin(uHearthTime * 1.17 + logUv.y * 5.0 + logUv.x * 8.0);
                totalEmissiveRadiance *= charSeam * heatPatch * heat;
              `);
          };
          bark.customProgramCacheKey = () => 'hearth-v8-sparse-hot-fissures';
          this.materials.add(bark);
          for (const value of Object.values(bark)) if (value instanceof Texture) this.textures.add(value);
          return bark;
        }
        const end = original as MeshStandardMaterial;
        end.color.set('#403027'); end.roughness = .98;
        this.materials.add(end);
        for (const value of Object.values(end)) if (value instanceof Texture) this.textures.add(value);
        return end;
      });
      mesh.material = Array.isArray(mesh.material) ? materials : materials[0];
    });
    this.root.add(logBed);
    const applied = applyV11HearthMaterials(logBed, hearthMaps, this.time);
    applied.materials.forEach(material => this.materials.add(material));
    hearthMaps.all.forEach(texture => this.textures.add(texture));
    scannedRing.name = 'Detailed scanned hearth stone ring';
    scannedRing.scale.set(1.18, .80, 1.18);
    scannedRing.position.y = -.05;
    scannedRing.traverse((object: Object3D) => {
      const mesh = object as Mesh; if (!mesh.isMesh) return;
      mesh.castShadow = mesh.receiveShadow = true;
      const material = mesh.material as MeshStandardMaterial;
      material.color.set('#a39c90'); material.roughness = .96;
      configureScannedHearthStone(material);
      this.materials.add(material);
    });
    this.root.add(scannedRing);
    const ashPatch = createV11AshCoalsPatch(hearthMaps);
    this.materials.add(ashPatch.material as Material);
    const coalMaterials = configureV11CoalKit(coalKit, this.time);
    coalMaterials.forEach(material => this.materials.add(material));
    coalKit.traverse((object: Object3D) => {
      const mesh = object as Mesh;
      if (mesh.isMesh) mesh.castShadow = mesh.receiveShadow = true;
    });
    this.root.add(ashPatch, coalKit);
    this.shadowFuelRoots.push(model, logBed, scannedRing, coalKit);
    // Six 256-square faces packed into Three's 1024 x 512 atlas.
    // It is refreshed separately, so the global directional map stays unchanged.
    this.fireLight.name = 'Bounded moving hearth firelight';
    this.fireLight.shadow.mapSize.set(256, 256);
    this.fireLight.shadow.camera.near = .06;
    this.fireLight.shadow.bias = -.00035;
    this.fireLight.shadow.normalBias = .006;
    this.fireLight.shadow.intensity = .86;
    this.fireLight.shadow.radius = 1;
    this.fireLight.shadow.autoUpdate = false;
    this.shadowScene.name = 'Original cast and scanned fuel fire shadow prepass';
    this.shadowSentinel.name = 'Fire shadow state sentinel';
    this.shadowSentinel.frustumCulled = false;
    this.shadowScene.add(this.shadowSentinel);
    this.fire.object3d.position.set(0, .26, 0);
    this.root.add(this.fire.object3d);
    this.fuelSources=deriveFuelSources(logBed,this.root);
    this.fireLight.position.set(0, 1.06, .04);
    this.bounce.position.set(0, .29, .58);
    this.root.add(this.fireLight, this.bounce);
    this.update(0);
  }

  /** Composer integration: immediately after RenderPass, before bloom. */
  createFirePass(camera: Camera): FireRaymarchPass {
    if(!this.firePass){this.firePass=new FireRaymarchPass(this.root,camera,this.fuelSources);this.firePass.update(this.time.value,this.lastEffects);}
    return this.firePass;
  }

  fireState(): Record<string,unknown> | null {
    return this.firePass ? { ...this.firePass.state(), shadows: {
      enabled: this.shadowConfigured, faceSize: 256, atlas: [1024, 512], cadenceHz: FIRE_SHADOW_CADENCE_HZ,
      updates: this.shadowUpdates, bucket: this.shadowBucket, updateDue: this.fireShadowUpdateDue(), casterMeshes: this.shadowCasterCount,
      casterTriangles: this.shadowTriangles, originalVisibleTriangles: this.shadowSourceTriangles,
      maxSubmittedTriangles: this.shadowTriangles*6, castTriangleBudget: CAST_SHADOW_TRIANGLES_PER_ACTOR*5,
      hearthTriangleBudget: HEARTH_SHADOW_TRIANGLES, lodBytes: this.shadowLodBytes, geometryMode: 'cached-skinned-compact-index-lod', range: this.fireLight.distance,
      position: this.fireLight.position.toArray(), originalGeometryOnly: true,
      sidecarHits:this.shadowSidecarHits, sidecarFallbacks:this.shadowSidecarFallbacks,
    } } : null;
  }

  /** Cached distance-only LODs share original bones/materials, never visible geometry. */
  async configureFireShadowCasters(castRoots: readonly Group[], geometryHints: readonly FireShadowGeometryHint[] = []): Promise<void> {
    if (castRoots.length !== 5 || new Set(castRoots).size !== 5 || castRoots.some(root => !root?.isObject3D)) {
      throw new Error('Fire shadows require the five distinct retained cast roots.');
    }
    if (this.shadowConfigured) { this.shadowBucket = -1; return; }
    const hints = new Map(geometryHints.map(hint=>[hint.mesh,hint.geometry]));
    const collect = (roots: readonly Group[]): Mesh[] => {
      const meshes: Mesh[] = [];
      for (const root of roots) root.traverseVisible((object: Object3D) => {
        const mesh = object as Mesh;
        if (mesh.isMesh && mesh.castShadow && visibleToRoot(mesh)) meshes.push(mesh);
      });
      return meshes;
    };
    // The sidecar covers the cast only. Fuel and changed/unknown inputs retain
    // the exact original simplifier path; no scene geometry is modified.
    const sidecar = await this.shadowSidecar;
    if (this.disposed) return;
    const matches = await matchShadowSidecar(sidecar, castRoots.flatMap(root => collect([root])), hints, () => this.disposed);
    if (this.disposed) return;
    const add = (source: Mesh, target: number): void => {
      const original = hints.get(source) ?? source.geometry;
      const match = matches.get(source);
      const precomputed = match && match.geometry === original ? match.records.find(record => record.target === target) : undefined;
      let geometry: Mesh['geometry'];
      if (precomputed) {
        geometry = compactIndexGeometry(original,precomputed.indices,`${source.name} fire shadow`);
        if (Array.isArray(source.material)) for (const group of precomputed.groups) geometry.addGroup(group.start,group.count,group.materialIndex);
        geometry.userData.fireShadowSourceTriangles = (original.index?.count ?? original.attributes.position.count)/3;
        geometry.userData.fireShadowRelativeError = precomputed.relativeError;
        this.shadowSidecarHits++;
      } else {
        geometry = createShadowLod(source,original,target);
        this.shadowSidecarFallbacks++;
      }
      this.shadowGeometries.add(geometry);
      const proxy = source.clone(false) as Mesh;
      proxy.name = `${source.name} cached fire shadow`;
      proxy.geometry = geometry; proxy.material = source.material;
      proxy.customDepthMaterial = source.customDepthMaterial; proxy.customDistanceMaterial = source.customDistanceMaterial;
      proxy.onBeforeShadow = source.onBeforeShadow; proxy.onAfterShadow = source.onAfterShadow;
      proxy.matrixAutoUpdate = false; proxy.matrixWorldAutoUpdate = false;
      proxy.frustumCulled = false; // posed bounds cannot reject an animated limb
      this.shadowPairs.push({source,proxy}); this.shadowCasterGroup.add(proxy);
      this.shadowSourceTriangles += triangleCount(source.geometry);
      this.shadowTriangles += triangleCount(geometry);
      this.shadowLodBytes += geometry.index.array.byteLength;
      for (const attribute of Object.values(geometry.attributes) as any[]) this.shadowLodBytes += attribute.array.byteLength;
      for (const attributes of Object.values(geometry.morphAttributes) as any[][]) for (const attribute of attributes) this.shadowLodBytes += attribute.array.byteLength;
    };
    const allocate = (meshes: Mesh[], budget: number): void => {
      const small = meshes.filter(mesh=>triangleCount(hints.get(mesh)??mesh.geometry)<=256);
      for (const mesh of small) { const count=triangleCount(hints.get(mesh)??mesh.geometry); add(mesh,count); budget-=count; }
      const large = meshes.filter(mesh=>!small.includes(mesh));
      const total = large.reduce((sum,mesh)=>sum+triangleCount(hints.get(mesh)??mesh.geometry),0);
      if (budget < large.length) throw new Error('Fire shadow material groups exceed the geometry budget.');
      for (const mesh of large) add(mesh,Math.max(1,Math.floor(budget*triangleCount(hints.get(mesh)??mesh.geometry)/total)));
    };
    try {
      for (const root of castRoots) {
        const meshes=collect([root]), heads=meshes.filter(mesh=>/head|hair|face|eye|brow|lash/i.test(mesh.name)), bodies=meshes.filter(mesh=>!heads.includes(mesh));
        const before=this.shadowTriangles;
        allocate(heads,Math.min(CAST_SHADOW_TRIANGLES_PER_ACTOR*.20,heads.reduce((sum,mesh)=>sum+triangleCount(hints.get(mesh)??mesh.geometry),0)));
        allocate(bodies,CAST_SHADOW_TRIANGLES_PER_ACTOR-(this.shadowTriangles-before));
      }
      this.castShadowPairCount = this.shadowPairs.length;
      allocate(collect(this.shadowFuelRoots),HEARTH_SHADOW_TRIANGLES);
      if (this.shadowTriangles > CAST_SHADOW_TRIANGLES_PER_ACTOR*5+HEARTH_SHADOW_TRIANGLES+128) throw new Error('Fire shadow LOD exceeded its global triangle bound.');
    } catch (error) {
      this.shadowGeometries.forEach(geometry=>geometry.dispose()); this.shadowGeometries.clear();
      this.shadowPairs.length=0; this.castShadowPairCount=0; this.shadowCasterGroup.clear(); this.shadowTriangles=0; this.shadowSidecarHits=0; this.shadowSidecarFallbacks=0; this.shadowLodBytes=0; this.shadowSourceTriangles=0;
      throw error;
    }
    this.shadowCasterCount=this.shadowPairs.length;
    this.shadowConfigured=true; this.fireLight.castShadow=true;
    this.fireLight.shadow.needsUpdate=true; this.shadowBucket=-1;
  }

  /** Borrow only cast LODs; Hearth retains sole geometry ownership. */
  keyShadowCasters(): Array<{source: Mesh; geometry: Mesh['geometry']}> {
    if (!this.shadowConfigured || this.disposed) return [];
    return this.shadowPairs.slice(0, this.castShadowPairCount).map(({source,proxy}) => ({source, geometry:proxy.geometry}));
  }

  /** Whether the next enabled render can refresh the current 8 Hz fire map. */
  fireShadowUpdateDue(force = false): boolean {
    if (!this.shadowConfigured || this.disposed) return false;
    return fireShadowRefreshDue(fireShadowBucket(this.time.value), this.shadowBucket, Boolean(this.fireLight.shadow.map), force);
  }

  /** Call before the main composer, after cast/world transforms are evaluated. */
  renderFireShadows(renderer: any, camera: Camera, force = false): void {
    if (!renderer.shadowMap.enabled || !this.fireShadowUpdateDue(force)) return;
    const bucket = fireShadowBucket(this.time.value);
    const target = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel();
    const autoClear = renderer.autoClear, shadowAuto = renderer.shadowMap.autoUpdate, shadowNeeds = renderer.shadowMap.needsUpdate;
    const clearAlpha = renderer.getClearAlpha(), scissorTest = renderer.getScissorTest();
    renderer.getViewport(this.savedViewport); renderer.getScissor(this.savedScissor); renderer.getClearColor(this.savedClearColor);
    try {
      this.shadowBucket = -1; // a failed forced refresh must never reuse a partial map
      // No simplification/allocation here: follow exact current original rig pose.
      this.shadowSourceTriangles=0;
      for (const {source,proxy} of this.shadowPairs) {
        proxy.matrixWorld.copy(source.matrixWorld); proxy.layers.mask=source.layers.mask;
        proxy.visible=visibleToRoot(source); proxy.castShadow=source.castShadow;
        if (proxy.visible && proxy.castShadow) this.shadowSourceTriangles+=triangleCount(source.geometry);
        proxy.material=source.material;
        if (source.isSkinnedMesh) {
          proxy.skeleton=source.skeleton; proxy.bindMode=source.bindMode;
          proxy.bindMatrix.copy(source.bindMatrix); proxy.bindMatrixInverse.copy(source.bindMatrixInverse);
        }
        if (source.morphTargetInfluences) proxy.morphTargetInfluences=source.morphTargetInfluences;
      }
      renderer.autoClear = true;
      renderer.shadowMap.autoUpdate = true;
      this.fireLight.shadow.needsUpdate = true;
      renderer.setRenderTarget(this.shadowTarget);
      // ShadowMap.render needs an active Three render state. The sentinel hook
      // supplies that state without drawing the cast a seventh time in colour.
      // The helper scene contains no lights, so no automatic shadow traversal runs.
      let shadowFailed = false, shadowError: unknown;
      this.shadowSentinel.onBeforeRender = () => {
        try { renderer.shadowMap.render([this.fireLight], this.shadowCasterGroup, camera); }
        catch (error) {
          shadowFailed = true; shadowError = error;
          // Let the outer render finish and unwind Three's internal render-state
          // and render-list stacks before propagating the original shadow error.
          renderer.setRenderTarget(this.shadowTarget);
        }
      };
      renderer.render(this.shadowScene, camera);
      if (shadowFailed) throw shadowError;
      this.shadowBucket = bucket; this.shadowUpdates++;
    } finally {
      this.shadowSentinel.onBeforeRender = () => {};
      this.fireLight.shadow.needsUpdate = false;
      renderer.shadowMap.autoUpdate = shadowAuto; renderer.shadowMap.needsUpdate = shadowNeeds;
      renderer.autoClear = autoClear;
      renderer.setRenderTarget(target, face, mip);
      renderer.setViewport(this.savedViewport); renderer.setScissor(this.savedScissor); renderer.setScissorTest(scissorTest);
      renderer.setClearColor(this.savedClearColor, clearAlpha);
    }
  }
  effectsRoot(): Group { return this.fire.object3d; }

  update(time: number, camera?: Camera, effects?: HearthEffectsSample): void {
    const raw = effects ? effects.clockSeconds : time;
    const t = effects?.motionScale === 0 ? 0 : Number.isFinite(raw) ? Math.max(0, raw) % 120 : 0;
    if (shouldInvalidateFireShadowBucket(this.time.value,t,this.lastEffects?.motionScale === 0,effects?.motionScale === 0)) this.shadowBucket = -1;
    this.time.value = t;
    this.lastEffects=effects;
    this.fire.setTime(t);
    this.fire.setEffectFlow(effects?.smokeDriftX ?? 0, effects?.smokeDriftZ ?? 0, effects?.emberDriftX ?? 0, effects?.emberDriftZ ?? 0, effects?.riseGain ?? 1, effects?.motionScale ?? 1);
    this.fire.update(camera ?? this.fallbackCamera);
    this.firePass?.update(t,effects);
    const phase=t*Math.PI*2/120;
    const flutter = Math.sin(phase * 52) * .36 + Math.sin(phase * 118 + .8) * .19 + Math.sin(phase * 199) * .08;
    this.fireLight.intensity = effects ? 5.6 * effects.lightScale : 5.6 + flutter * .85;
    this.bounce.intensity = effects ? .85 * effects.lightScale : .85 + flutter * .10;
    // Keep the sampled light and its cached shadow map at one consistent origin.
    const lightTime = fireShadowBucket(t) / FIRE_SHADOW_CADENCE_HZ;
    const lightPhase = lightTime * Math.PI * 2 / 120;
    this.fireLight.position.set(Math.sin(lightPhase * 23) * .065,
      1.02 + Math.sin(lightPhase * 31 + .8) * .045, .04 + Math.sin(lightPhase * 19 + .4) * .055);
  }

  dispose(): void {
    if (this.disposed) return; this.disposed = true;
    this.fireLight.shadow.dispose(); this.bounce.shadow.dispose();
    this.shadowCasterGroup.clear();
    this.shadowGeometries.forEach(geometry=>geometry.dispose()); this.shadowGeometries.clear(); this.shadowPairs.length=0;
    this.shadowScene.clear(); this.shadowSentinelGeometry.dispose();
    this.shadowTarget.dispose(); this.shadowOnlyMaterial.dispose();
    this.fire.dispose();
    this.firePass?.dispose();
    const geometries = new Set<{dispose: () => void}>();
    this.root.traverse((o: Object3D) => { const m = o as Mesh; if (m.isMesh && m.geometry) geometries.add(m.geometry); });
    for (const geometry of geometries) geometry.dispose();
    for (const material of this.materials) {
      for (const value of Object.values(material)) if (value instanceof Texture) this.textures.add(value);
      material.dispose();
    }
    this.textures.forEach(t => t.dispose()); this.root.clear();
  }
}

export async function createHearth(assetUrl: AssetUrl, compressedTextures: WorldTextureLoader | null = null, signal?: AbortSignal, scheduler?: StartupLoadScheduler, onLoadFailure?: (reason: unknown) => void): Promise<Hearth> {
  const controller = new AbortController();
  const inheritAbort = (): void => { controller.abort(signal?.reason ?? new Error('Hearth loading cancelled.')); };
  signal?.addEventListener('abort', inheritAbort, { once: true });
  if (signal?.aborted) inheritAbort();
  const loadSignal = controller.signal;
  let failed = false, firstFailure: unknown;
  const fail = (error: unknown): void => {
    if (loadSignal.aborted) return;
    failed = true; firstFailure = error;
    controller.abort(error);
    onLoadFailure?.(error);
  };
  const loader = new TextureLoader();
  const schedule = <T>(task: () => Promise<T>): Promise<T> => {
    const run = (): Promise<T> => {
      if (loadSignal.aborted) throw loadSignal.reason ?? new Error('Hearth loading cancelled.');
      return task();
    };
    return Promise.resolve().then(() => scheduler ? scheduler('world', run, loadSignal) : run()).catch(error => {
      fail(error);
      throw error;
    });
  };
  // The sidecar is optional. A queued abort or missing file keeps the native
  // simplifier path, and its timeout starts only when the job is admitted.
  const sidecarJob = () => loadShadowSidecar(assetUrl(CAST_SHADOW_SIDECAR_PATH), loadSignal);
  const shadowSidecar = Promise.resolve().then(() => scheduler ? scheduler('world', sidecarJob, loadSignal) : sidecarJob()).catch(() => null);
  const model = schedule(() => loadGLB(assetUrl('world/scene-hearth.glb'), loadSignal));
  const scannedRing = schedule(() => loadGLB(assetUrl('world/v7/scanned-hearth.glb'), loadSignal));
  const logBed = schedule(() => loadGLB(assetUrl('world/v8/hearth-log-bed.glb'), loadSignal));
  const barkFallback = logBed.then(loaded => requiresV11BarkFallback(loaded.scene)).catch(error => {
    fail(error);
    throw error;
  });
  const hearthMaps = loadV11HearthMaps(assetUrl, compressedTextures ?? loader, barkFallback, schedule).catch(error => {
    fail(error);
    throw error;
  });
  const coalKit = schedule(() => loadGLB(assetUrl('world/v11/hearth/15-ember-kit/ember-coal-kit.glb'), loadSignal));
  const logLods = schedule(() => loadIndexLods(assetUrl(BALANCED_RENDERING ? 'world/optimized/hearth-log-bed-balanced-v1.bin' : 'world/lod/hearth-log-bed-lod-v1.bin'), { signal: loadSignal }));
  const pending = [model, scannedRing, logBed, hearthMaps, coalKit, logLods, shadowSidecar] as const;
  try {
    // GLTF parsing and texture decoding can finish after abort. Do not let the
    // world release its tracked inputs until every started job has settled.
    const settled = await Promise.allSettled(pending);
    if (failed) throw firstFailure;
    const rejected = settled.find(result => result.status === 'rejected');
    if (rejected?.status === 'rejected') throw rejected.reason;
    if (loadSignal.aborted) throw loadSignal.reason ?? new Error('Hearth loading cancelled.');
    const [loadedModel, loadedRing, loadedLogBed, loadedMaps, loadedCoalKit, loadedLogLods, loadedSidecar] = await Promise.all(pending);
    // Reduced triangle lists for the sixteen scanned logs, in source node order.
    const logs: Mesh[] = [];
    loadedLogBed.scene.traverse((object: Object3D) => { if ((object as Mesh).isMesh) logs.push(object as Mesh); });
    logs.sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
    if (logs.length !== loadedLogLods.length) throw new Error(`Hearth log levels of detail cover ${loadedLogLods.length} of ${logs.length} logs.`);
    logs.forEach((log, index) => { log.geometry = makeIndexLod(log.geometry, loadedLogLods[index], log.name); });
    await Hearth.prepareShadowGeometry();
    if (loadSignal.aborted) throw loadSignal.reason ?? new Error('Hearth loading cancelled.');
    return new Hearth(loadedModel.scene, loadedRing.scene, loadedLogBed.scene, loadedMaps, loadedCoalKit.scene, Promise.resolve(loadedSidecar));
  } catch (error) {
    fail(error);
    throw error;
  } finally {
    signal?.removeEventListener('abort', inheritAbort);
  }
}
