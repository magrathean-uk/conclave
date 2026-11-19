import { ADAPTIVE_RENDERING, BALANCED_RENDERING, QHD_RENDERING, WORLD_ANISOTROPY } from './render-quality';
import type { HearthEffectsSample } from './deadline-effects';
import { createSharedWeatherRuntime } from './weather-runtime';
// @ts-expect-error Runtime Three module has no local declarations.
import { Box3, BufferGeometry, Camera, Color, DoubleSide, Float32BufferAttribute, Group, InstancedMesh, Matrix4, Mesh, MeshLambertMaterial, MeshStandardMaterial, Object3D, PlaneGeometry, RepeatWrapping, NoColorSpace, SRGBColorSpace, ShaderMaterial, Texture, TextureLoader, Vector2, Vector3 } from 'three';
import { loadGLB } from './load-glb';
import { applyStaticIndexLods, loadIndexLods, makeIndexLod } from './index-lod';
import { createHearth } from './hearth';
import type { FireShadowGeometryHint } from './hearth';
import { createUndergrowth } from './undergrowth';
import { groundHeight } from './ground-height';
import { installTreeWind, applyRetainedPineCutouts, applyRetainedPineGrowth } from './tree-wind';
import { createWillowCanopy, RETAINED_WILLOW_PLACEMENTS, clearWillowCameraEnvelope, WILLOW_VERTICAL_WIND_ALLOWANCE_M } from './willow-canopy';
import { createSurroundingEnvironment, enableVistaNeedleFlutter } from './surrounding-environment';
import { createWorldVista, worldTerrainHeight } from './world-vista';
import type { WorldTextureLoader } from './compressed-textures';
import { createForestGroundMaterial } from './forest-ground-material';
import { createGeneratedRockMaps } from './generated-material';
import { createContinuousForestTerrain } from './world-ground-continuation';
import { createWorldSky } from './world-sky';
import { installWorldAerialPerspective } from './world-atmosphere';
import { seatFallenLog, createFallenLogContacts } from './log-contact';
import type { VistaRockMaps } from './world-vista-materials';
import type { StartupLoadScheduler } from './load-progress';

type AssetUrl = (name: string) => string;
/** Temporary ownership until WorldStage assembly succeeds. Observe disposal
 * events so subsystem teardown and leftover source cleanup cannot double-own
 * shared textures, geometries or materials. */
class WorldCreationResources {
  private readonly resources = new Map<any, { disposed: boolean; listener: () => void }>();
  add(resource: any): void {
    if (!resource?.dispose || this.resources.has(resource)) return;
    const entry = { disposed: false, listener: () => { entry.disposed = true; } };
    resource.addEventListener?.('dispose', entry.listener);
    this.resources.set(resource, entry);
  }
  collect(value: any): void {
    if (value?.isTexture) { this.add(value); return; }
    const root = value?.scene ?? value?.root ?? value;
    if (root && typeof root === 'object' && typeof root.traverse !== 'function') {
      for (const item of Object.values(root)) if ((item as any)?.isTexture) this.add(item);
    }
    root?.traverse?.((object: any) => {
      if (!object.isMesh) return;
      this.add(object.geometry);
      if (object.isInstancedMesh) this.add(object);
      for (const material of [...(Array.isArray(object.material) ? object.material : [object.material]), object.customDepthMaterial, object.customDistanceMaterial]) {
        if (!material) continue;
        this.add(material);
        for (const item of Object.values(material)) if ((item as any)?.isTexture) this.add(item);
        for (const uniform of Object.values(material.uniforms ?? {})) if ((uniform as any)?.value?.isTexture) this.add((uniform as any).value);
      }
    });
  }
  release(dispose: boolean): void {
    for (const [resource, entry] of this.resources) {
      if (dispose && !entry.disposed) {
        try { resource.dispose(); } catch (error) { console.warn('World creation resource cleanup failed', error); }
      }
      resource.removeEventListener?.('dispose', entry.listener);
    }
    this.resources.clear();
  }
}
const MIST_VERTEX = /* glsl */`varying vec2 vUv;varying vec3 vMistPoint;void main(){vUv=uv;vMistPoint=(modelMatrix*vec4(position,1.0)).xyz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`;
const MIST_FRAGMENT = /* glsl */`
  uniform float uTime; uniform float uPhase; uniform float uMotionScale;varying vec2 vUv;varying vec3 vMistPoint;
  float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
  float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1)),f.x),f.y);}
  void main(){
    float phase=uTime*uMotionScale*6.283185307179586/120.0;
    vec2 drift=vec2(sin(phase),cos(phase)-1.0)*.55;
    vec2 flow=vMistPoint.xz*.37+vec2(uPhase,uPhase*.7)+drift;
    float f=n(flow)*.62+n(flow*2.13-drift*.32)*.26+n(flow*4.81)*.12;
    float edge=smoothstep(.0,.21,vUv.y)*(1.0-smoothstep(.40,1.0,vUv.y));
    float a=edge*smoothstep(.25,.72,f)*.055;if(a<.003)discard;gl_FragColor=vec4(.030,.056,.070,a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/** A densely layered forest, arranged for the retained five-person camera. */
export class WorldStage {
  readonly root = new Group();
  readonly fireLight;
  private readonly hearth;
  private readonly undergrowth;
  private readonly time = { value: 0 };
  readonly sharedWeather = createSharedWeatherRuntime();
  private readonly auxiliaryTextures: Texture[] = [];
  private groundMaterialState:Record<string,unknown>={};
  private terrainGeometry?:BufferGeometry;
  private terrainMaterial?:MeshStandardMaterial;
  private sky?:ReturnType<typeof createWorldSky>;
  private readonly canopyEnvelopeAdjustments:Array<Record<string,unknown>>=[];
  private readonly windDisposers: Array<() => void> = [];
  private vista?: ReturnType<typeof createWorldVista>;
  private environment?: ReturnType<typeof createSurroundingEnvironment>;
  private constructor(center: Vector3, hearth: Awaited<ReturnType<typeof createHearth>>,grassModel:Group,grassAlpha:Texture,grassDry:Texture,fernModel:Group,fernAlpha:Texture) {
    this.undergrowth=createUndergrowth(grassModel,grassAlpha,grassDry,fernModel,fernAlpha,this.sharedWeather);
    this.root.name = 'Dense dark woodland clearing'; this.root.position.copy(center);
    this.hearth = hearth; this.fireLight = hearth.fireLight;
    this.root.add(hearth.root, this.undergrowth.root);
  }
  static async create(assetUrl: AssetUrl, center: Vector3, compressedTextures: WorldTextureLoader | null = null, signal?: AbortSignal, scheduler?: StartupLoadScheduler, onLoadFailure?: (reason: unknown) => void): Promise<WorldStage> {
    const resources = new WorldCreationResources();
    let world: WorldStage | undefined;
    let loadedHearth: Awaited<ReturnType<typeof createHearth>> | undefined;
    const creationAbort = new AbortController();
    const inheritAbort = (): void => { creationAbort.abort(signal?.reason ?? new Error('World loading cancelled.')); };
    signal?.addEventListener('abort', inheritAbort, { once: true });
    if (signal?.aborted) inheritAbort();
    const creationSignal = creationAbort.signal;
    const runWorldLoad = <T>(load: () => T | Promise<T>): Promise<T> => {
      const run = () => Promise.resolve().then(load);
      return (scheduler ? scheduler('world', run, creationSignal) : run()).catch(error => {
        if (!creationSignal.aborted) { creationAbort.abort(error); onLoadFailure?.(error); }
        throw error;
      });
    };
    const track = <T>(load: () => T | Promise<T>): Promise<T> => runWorldLoad(load).then(value => { resources.collect(value); return value; });
    const loader = new TextureLoader();
    const loadTexture = (name: string): Promise<Texture> => track(() => compressedTextures ? compressedTextures.loadAsync(name) : loader.loadAsync(assetUrl(name)));
    const loadModel = (name: string) => track(() => loadGLB(assetUrl(name), creationSignal));
    const loadIndices = (name: string) => runWorldLoad(() => loadIndexLods(assetUrl(name), { signal: creationSignal }));
    // Hearth inputs must be tracked even when no shared scheduler is supplied.
    const hearthScheduler: StartupLoadScheduler = async (lane, task, taskSignal) => {
      const value = await (scheduler ? scheduler(lane, task, taskSignal) : task());
      resources.collect(value);
      return value;
    };
    try {
    // Start the largest world models first, while casts are still downloading.
    // The shared scheduler bounds active work and admits queued cast jobs first.
    const coniferModel = loadModel(BALANCED_RENDERING ? 'world/optimized/conifer-balanced-v1.glb' : 'world/v7/woodland-v7.glb');
    const propsModel = loadModel('world/woodland-props.glb');
    const grassModel = loadModel(BALANCED_RENDERING ? 'world/optimized/grass-balanced-v1.glb' : 'world/v9/grass-medium-02-lod.glb');
    const fernModel = loadModel(BALANCED_RENDERING ? 'world/optimized/fern-balanced-v1.glb' : 'world/v9/fern-02.glb');
    const hearthPromise = Promise.resolve().then(() => createHearth(assetUrl, compressedTextures, creationSignal, hearthScheduler, error => {
      if (!creationSignal.aborted) { creationAbort.abort(error); onLoadFailure?.(error); }
    })).then(value => {
      loadedHearth = value;
      resources.collect(value);
      return value;
    }, error => {
      if (!creationSignal.aborted) { creationAbort.abort(error); onLoadFailure?.(error); }
      throw error;
    });
    const pending = [
      coniferModel, propsModel, grassModel, fernModel, hearthPromise,
      loadTexture('world/v8/ground-earth-diff.jpg'),
      loadTexture('world/v8/ground-char-diff.jpg'),
      loadTexture('world/v8/ground-earth-rough.png'),
      loadTexture('world/v8/ground-earth-nor_gl.png'),
      loadTexture('world/v8/ground-earth-disp.png'),
      loadTexture('world/v8/willow-imagegen.png'),
      loadTexture('world/v9/grass-alpha-4k.png'),
      loadTexture('world/v9/grass-dry-4k.jpg'),
      loadTexture('world/v9/fern-alpha-4k.png'),
      loadIndices(BALANCED_RENDERING ? 'world/optimized/boulder-balanced-v1.bin' : 'world/lod/boulder-lod-v1.bin').then(([only]) => only),
      loadIndices(BALANCED_RENDERING ? 'world/optimized/gravel-balanced-v1.bin' : 'world/lod/gravel-lod-v1.bin').then(([only]) => only),
      !BALANCED_RENDERING ? loadIndices('world/lod/conifer-fast-v1.bin') : null,
      QHD_RENDERING ? loadIndices('world/optimized/qhd-conifer-middle-v1.bin') : null,
      QHD_RENDERING ? loadIndices('world/optimized/qhd-conifer-far-v1.bin') : null,
      ADAPTIVE_RENDERING && !BALANCED_RENDERING ? loadIndices('world/lod/grass-fast-v1.bin') : null,
      ADAPTIVE_RENDERING && !BALANCED_RENDERING ? loadIndices('world/lod/fern-fast-v1.bin') : null,
      loadTexture('world/material-realism/boulder-albedo-2k.jpg'),
      loadTexture('world/material-realism/boulder-normal-2k.webp'),
      loadTexture('world/material-realism/boulder-roughness-2k.webp'),
      loadTexture('world/generated-woodland/mountain-face-imagegen-v3.png'),
      loadTexture('world/generated-woodland/clearing-albedo-imagegen-v2.png'),
      loadTexture('world/generated-woodland/leaf-atlas-v1.png'),
      loadTexture('world/oct03-surfaces/chapel-rubble-albedo-v2.png'),
    ] as const;
    // Wait for later successes even when an earlier input rejects; their
    // fulfilled resources must become owned before failure cleanup runs.
    const settled = await Promise.allSettled(pending);
    const failed = settled.find(result => result.status === 'rejected');
    if (failed?.status === 'rejected') throw failed.reason;
    if (creationSignal.aborted) throw creationSignal.reason ?? new Error('World loading cancelled.');
    const [woodland, props, grassModelLoaded, fernModelLoaded, hearth, ground, burned, roughness, normal, displacement, willow, grassAlpha, grassDry, fernAlpha, boulderLod, gravelLod, coniferFast, qhdConiferMiddle, qhdConiferFar, grassFast, fernFast, rockAlbedo, rockNormal, rockRoughness, mountainAlbedo, generatedGround, leafAtlas, chapelAlbedo] = await Promise.all(pending);
    if (coniferFast && ADAPTIVE_RENDERING) applyStaticIndexLods(woodland, coniferFast, 'Fast conifer');
    if (grassFast) applyStaticIndexLods(grassModelLoaded, grassFast, 'Fast grass');
    if (fernFast) applyStaticIndexLods(fernModelLoaded, fernFast, 'Fast fern');
    world = new WorldStage(center, hearth,grassModelLoaded.scene,grassAlpha,grassDry,fernModelLoaded.scene,fernAlpha);
    const mountainMaps=createGeneratedRockMaps(mountainAlbedo);
    mountainMaps.normal.anisotropy=mountainMaps.roughness.anisotropy=WORLD_ANISOTROPY;
    for(const map of [mountainAlbedo,generatedGround,leafAtlas]){map.colorSpace=SRGBColorSpace;map.flipY=false;map.anisotropy=WORLD_ANISOTROPY;}
    // Atlas geometry uses conventional bottom-origin UV quadrants.
    leafAtlas.flipY=true;
    world.auxiliaryTextures.push(mountainAlbedo,mountainMaps.normal,mountainMaps.roughness,leafAtlas);
    world.addTerrain(ground, burned, roughness, normal, displacement, generatedGround);
    const rockMaps:VistaRockMaps={albedo:rockAlbedo,normal:rockNormal,roughness:rockRoughness};
    const chapelMaps=createGeneratedRockMaps(chapelAlbedo,'chapel rubble sandstone');
    for(const map of [chapelAlbedo,chapelMaps.normal,chapelMaps.roughness]){map.flipY=false;map.anisotropy=WORLD_ANISOTROPY;}
    chapelAlbedo.colorSpace=SRGBColorSpace;rockMaps.chapel=chapelMaps;
    world.auxiliaryTextures.push(chapelAlbedo,chapelMaps.normal,chapelMaps.roughness);
    for(const [map,colour] of [[rockAlbedo,SRGBColorSpace],[rockNormal,NoColorSpace],[rockRoughness,NoColorSpace]]){map.colorSpace=colour;map.flipY=false;map.repeat.set(1,1);map.offset.set(0,0);map.rotation=0;map.anisotropy=WORLD_ANISOTROPY;}
    // Original Boulder01 atlas UVs were retained in the normalized GLTF export.
    // All boundary LODs retain those UV attributes; the vista borrows the maps.
    world.auxiliaryTextures.push(rockAlbedo,rockNormal,rockRoughness);
    props.scene.traverse((object:Object3D)=>{const mesh=object as Mesh;if(!mesh.isMesh||!/boulder/i.test(mesh.name))return;for(const material of Array.isArray(mesh.material)?mesh.material:[mesh.material]){
      for(const old of [material.map,material.normalMap,material.roughnessMap])if(old&&![rockAlbedo,rockNormal,rockRoughness].includes(old))world!.auxiliaryTextures.push(old);
      material.map=rockAlbedo;material.normalMap=rockNormal;material.normalScale=new Vector2(.85,.85);material.roughnessMap=rockRoughness;material.roughness=.95;material.metalness=0;material.color.set('#ffffff');material.needsUpdate=true;
    }});
    const skyTexture=await loadTexture('world/sky/overcast-blue-hour-v1.jpg');
    world.sky=createWorldSky(world.sharedWeather,skyTexture);world.root.add(world.sky.mesh);
    world.vista=createWorldVista(ground,world.sharedWeather,rockAlbedo,rockMaps,mountainMaps,world.sky.uniforms);
    if(world.terrainGeometry&&world.terrainMaterial)world.vista.bindContinuousTerrain(world.terrainGeometry,world.terrainMaterial);
    world.root.add(world.vista.root); world.addRetainedWoodland(woodland.scene,coniferFast,ground,leafAtlas,qhdConiferMiddle,qhdConiferFar); world.addBoundaryProps(props.scene,boulderLod,gravelLod); world.addMist();world.addWillow(willow);
    const atmosphericMaterials=new Set<MeshStandardMaterial>();
    world.root.traverse((object:Object3D)=>{const mesh=object as Mesh;if(!mesh.isMesh)return;for(const material of Array.isArray(mesh.material)?mesh.material:[mesh.material]){
      if((material.isMeshStandardMaterial||material.isMeshLambertMaterial)&&!atmosphericMaterials.has(material)){atmosphericMaterials.add(material);world!.windDisposers.push(installWorldAerialPerspective(material,.55));}
    }});
    world.groundMaterialState.aerialPerspectiveMaterials=atmosphericMaterials.size;
    if (creationSignal.aborted) throw creationSignal.reason ?? new Error('World loading cancelled.');
    resources.release(false);
    signal?.removeEventListener('abort', inheritAbort);
    return world;
    } catch (error) {
      if (!creationSignal.aborted) { creationAbort.abort(error); onLoadFailure?.(error); }
      signal?.removeEventListener('abort', inheritAbort);
      if (world) {
        resources.collect(world.root);
        world.auxiliaryTextures.forEach(texture => resources.add(texture));
        try { world.dispose(); } catch (cleanupError) { console.warn('Partial world cleanup failed', cleanupError); }
      } else if (loadedHearth) {
        try { loadedHearth.dispose(); } catch (cleanupError) { console.warn('Loaded hearth cleanup failed', cleanupError); }
      }
      resources.release(true);
      throw error;
    }
  }
  /** Drop grass clumps that no runtime camera can see. */
  keepVisibleGrass(isVisible:(center:Vector3,radius:number)=>boolean):void{this.undergrowth.keepVisibleGrass(isVisible);}
  createFirePass(camera:Camera){return this.hearth.createFirePass(camera);}
  async configureFireShadowCasters(castRoots:readonly Group[],geometryHints:readonly FireShadowGeometryHint[]=[]):Promise<void>{await this.hearth.configureFireShadowCasters(castRoots,geometryHints);}
  keyShadowCasters(){return this.hearth.keyShadowCasters();}
  fireShadowUpdateDue(force = false): boolean { return this.hearth.fireShadowUpdateDue(force); }
  renderFireShadows(renderer:unknown,camera:Camera,force=false):void{this.hearth.renderFireShadows(renderer,camera,force);}
  fireState(): Record<string, unknown> | null { return this.hearth.fireState(); }
  fireEffectsRoot(): Group { return this.hearth.effectsRoot(); }
  environmentState(): Record<string,unknown> {
    return {anchored:true,groundMistGeometry:'three continuous curved world ribbons',groundMistLoopSeconds:120,closeTreesGrounded:true,canopyEnvelopeAdjustments:this.canopyEnvelopeAdjustments,...this.vista?.state(),...this.environment?.state(),...this.groundMaterialState,...this.sky?.state(),weatherSeconds:this.sharedWeather.visibleSeconds.value,motionScale:this.sharedWeather.motionScale.value};
  }
  update(time: number, camera?: Camera, motionScale=1, effects?: HearthEffectsSample): void {
    this.sharedWeather.update(time,motionScale);
    this.hearth.update(time, camera, effects); this.undergrowth.update(time,camera);
    if(camera) this.environment?.updateCamera(camera);
    this.time.value = Math.max(0, time);
  }
  dispose(): void {
    this.hearth.dispose(); this.root.remove(this.hearth.root);
    this.undergrowth.dispose(); this.root.remove(this.undergrowth.root);
    this.windDisposers.forEach(dispose => dispose()); this.windDisposers.length = 0;
    this.environment?.disposeWind();this.vista?.disposeTextures();this.sky?.disposeTextures();
    const geometries = new Set<{dispose:()=>void}>(), materials = new Set<MeshStandardMaterial>(), textures = new Set<Texture>();
    this.root.traverse((o:Object3D)=>{const m=o as Mesh;if(!m.isMesh)return;if(m.isInstancedMesh)m.dispose();geometries.add(m.geometry);for(const mat of Array.isArray(m.material)?m.material:[m.material])materials.add(mat);});
    for(const m of materials){for(const v of Object.values(m))if(v instanceof Texture)textures.add(v);m.dispose();}
    geometries.forEach(g=>g.dispose());
    // Shader-only borrowed scan maps and attached PBR maps share one owner Set.
    this.auxiliaryTextures.forEach(t=>textures.add(t));textures.forEach(t=>t.dispose());this.auxiliaryTextures.length=0;this.root.clear();
  }
  private addTerrain(ground:Texture,burned:Texture,roughness:Texture,normal:Texture,displacement:Texture,woodland:Texture):void {
    burned.colorSpace=SRGBColorSpace;
    const layer=createForestGroundMaterial(ground,roughness,normal,displacement,woodland),material=layer.material;
    this.groundMaterialState=layer.state;
    // Coverage and packed-earth scan are shader-only maps, owned by the world.
    this.auxiliaryTextures.push(ground,layer.ownedCoverage);
    const geometry=createContinuousForestTerrain(ADAPTIVE_RENDERING || BALANCED_RENDERING);
    this.terrainGeometry=geometry;this.terrainMaterial=material;
    Object.assign(this.groundMaterialState,{continuousForestFloor:true,terrainRadius:66,terrainTriangles:geometry.userData.triangles,terrainSurface:'single continuous radial mesh, ImageGen woodland and scanned relief'});
    const floor=new Mesh(geometry,material);floor.receiveShadow=true;floor.name='Woodland clearing with ImageGen ground and scanned relief';this.root.add(floor);
    burned.wrapS=burned.wrapT=RepeatWrapping;burned.repeat.set(1,1);burned.anisotropy=WORLD_ANISOTROPY;
    const scorchMaterial=new MeshStandardMaterial({color:'#9f9585',map:burned,roughness:1,transparent:true,depthWrite:false,opacity:.88});
    scorchMaterial.onBeforeCompile=(shader:{vertexShader:string;fragmentShader:string})=>{
      shader.vertexShader='varying vec2 vScorch;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvScorch=uv;');
      shader.fragmentShader='varying vec2 vScorch;\n'+shader.fragmentShader.replace('#include <alphamap_fragment>',`#include <alphamap_fragment>
      vec2 q=(vScorch-.5)*2.;float r=length(q);float angle=atan(q.y,q.x);float ragged=.065*sin(angle*11.)+.04*sin(angle*23.+1.);
      diffuseColor.a *= 1.-smoothstep(.42+ragged,.96+ragged,r);`);
    };
    const scorch=new Mesh(new PlaneGeometry(2.65,2.35),scorchMaterial);scorch.rotation.x=-Math.PI/2;scorch.position.y=.003;scorch.receiveShadow=true;scorch.name='4K ash and charcoal around the hearth';this.root.add(scorch);
  }
  private addRetainedWoodland(woodland:Group,distantLists:Uint32Array[]|null,groundMap:Texture,leafAtlas:Texture|undefined,qhdMiddleLists:Uint32Array[]|null,qhdFarLists:Uint32Array[]|null):void {
    const closePineCutoutMaterials=applyRetainedPineCutouts(woodland);
    this.groundMaterialState.closePineCutoutMaterials=closePineCutoutMaterials;
    const sourceMaterials=new Set<MeshStandardMaterial>();
    woodland.traverse((object:Object3D)=>{const mesh=object as Mesh;if(!mesh.isMesh)return;mesh.castShadow=true;mesh.receiveShadow=true;for(const material of Array.isArray(mesh.material)?mesh.material:[mesh.material]){sourceMaterials.add(material);material.roughness=.95;material.color.multiply(new Color('#9caba1'));if(material.map)material.map.anisotropy=WORLD_ANISOTROPY;}});
    const originals=[...woodland.children];
    this.environment=createSurroundingEnvironment(originals[0],this.sharedWeather,this.time,BALANCED_RENDERING||ADAPTIVE_RENDERING?null:distantLists,groundMap,leafAtlas,QHD_RENDERING?qhdMiddleLists:null,QHD_RENDERING?qhdFarLists:null);
    this.root.add(this.environment.root);
    const sideMiddle=new Map<Mesh['geometry'],Mesh['geometry']>();
    // The close needles used to fill the picture. Move whole trees out to the
    // clearing boundary, leaving a layered distant vista through the center.
    for(let side=-1;side<=1;side+=2){
      for(let i=0;i<7;i++){
        const tree=originals[(i*3+(side+1))%originals.length].clone(true);
        const scale=.35+(i%4)*.06;
        applyRetainedPineGrowth(tree,scale,(i+(side<0?0:1))%3);tree.rotation.y=i*2.39996+side*.6;
        // Ground the actual retained tree bounds on the sculpted valley.
        // The former photo-era burial offsets left rear trunks floating/sunken
        // when orbiting away from the original camera.
        const x=side*(4.45+(i%3)*1.3),z=-4-i*2.1;
        tree.position.set(x,0,z);tree.updateMatrixWorld(true);
        tree.position.y=worldTerrainHeight(x,z)-new Box3().setFromObject(tree).min.y;
        const originalPosition=tree.position.toArray();
        const radialMinimum=()=>{const b=new Box3().setFromObject(tree),nearX=Math.max(b.min.x,Math.min(0,b.max.x)),nearZ=Math.max(b.min.z,Math.min(-.30,b.max.z));return Math.hypot(nearX,nearZ+.30);};
        tree.updateMatrixWorld(true);const beforeRadius=radialMinimum();
        // Scene and person camera reach plus inward sight lines stay clear of foliage.
        // Include the existing maximum wind bound instead of moving shapes
        // or changing their deformation. Only colliding close trees adjust.
        for(let fit=0;fit<4&&radialMinimum()<9.10;fit++){
          const radius=Math.hypot(tree.position.x,tree.position.z+.30),shift=9.10-radialMinimum()+.025;
          tree.position.x+=tree.position.x/radius*shift;tree.position.z+=(tree.position.z+.30)/radius*shift;
          tree.position.y=0;tree.updateMatrixWorld(true);tree.position.y=worldTerrainHeight(tree.position.x,tree.position.z)-new Box3().setFromObject(tree).min.y;tree.updateMatrixWorld(true);
        }
        if(beforeRadius<9.10)this.canopyEnvelopeAdjustments.push({kind:'retained close conifer',beforePosition:originalPosition,afterPosition:tree.position.toArray(),beforeRestMinimumRadius:beforeRadius,afterRestMinimumRadius:radialMinimum(),windBoundM:.65,maximumCameraRadialReach:8.4,sceneOrbitRadius:6.5});
        tree.name='Side forest tree with readable silhouette';
        const distant=BALANCED_RENDERING&&i>=3,temporaryMaterials:MeshLambertMaterial[]=[];
        let primitive=0;
        tree.traverse((o:Object3D)=>{const m=o as Mesh;if(m.isMesh){
          const full=m.geometry,middle=qhdMiddleLists?.[primitive++];
          if(distant&&middle&&middle.length<(full.index?.count??full.attributes.position.count)){
            let reduced=sideMiddle.get(full);
            if(!reduced){reduced=makeIndexLod(full,middle,'QHD side conifer');sideMiddle.set(full,reduced);}
            m.geometry=reduced;
          }
          m.castShadow=i<2;m.receiveShadow=i<3;
          if(distant){const convert=(source:MeshStandardMaterial)=>{const material=new MeshLambertMaterial({map:source.map,alphaMap:source.alphaMap,alphaTest:source.alphaTest,side:source.side,color:source.color.clone(),aoMap:source.aoMap,aoMapIntensity:source.aoMapIntensity});temporaryMaterials.push(material);return material;};m.material=Array.isArray(m.material)?m.material.map(convert):convert(m.material);}
        }});this.root.add(tree);
        this.windDisposers.push(installTreeWind(tree,this.time,(i*1.73)+(side<0?.61:2.17),'conifer',.20,this.sharedWeather,distant));
        if(distant)enableVistaNeedleFlutter(tree);
        temporaryMaterials.forEach(material=>material.dispose());
      }
    }
    // Source materials are no longer attached to the scene; the tree clones
    // retain their own materials and shared texture references.
    sourceMaterials.forEach(material=>material.dispose());
  }
  private addBoundaryProps(props:Group,boulderLod:Uint32Array,gravelLod:Uint32Array):void {
    const fallenLogs:Group[]=[];
    const fallenLogSeating:Array<Record<string,unknown>>=[];
    props.updateMatrixWorld(true);let boulder:Mesh|undefined,log:Mesh|undefined;
    props.traverse((o:Object3D)=>{const m=o as Mesh;if(!m.isMesh)return;if(/boulder/i.test(m.name))boulder=m;if(/DeadTree/i.test(m.name))log=m;});
    // The 14k-triangle scan is far denser than 0.15-0.75 m rocks and 3-14 cm gravel can show.
    const fullBoulder=boulder?.geometry;
    if(boulder)boulder.geometry=makeIndexLod(boulder.geometry,boulderLod,'Scanned boulder');
    const place=(source:Mesh,x:number,z:number,length:number,angle:number,name:string):void=>{
      const mesh=source.clone();mesh.matrix.copy(source.matrixWorld);mesh.matrix.decompose(mesh.position,mesh.quaternion,mesh.scale);
      const holder=new Group();holder.add(mesh);const box=new Box3().setFromObject(holder),size=box.getSize(new Vector3()),center=box.getCenter(new Vector3());
      mesh.position.sub(new Vector3(center.x,box.min.y,center.z));
      holder.scale.setScalar(length/Math.max(size.x,size.z));holder.rotation.y=angle;holder.position.set(x,groundHeight(x,z)-.025,z);holder.name=name;
      if(source===log){
        fallenLogSeating.push(seatFallenLog(holder,worldTerrainHeight));fallenLogs.push(holder);
      }
      mesh.castShadow=mesh.receiveShadow=true;this.root.add(holder);
    };
    if(boulder)for(let i=0;i<28;i++){
      const a=i*2.399963,r=3.6+(i%7)*.46;let x=Math.cos(a)*r,z=Math.sin(a)*r*.68-1.7;
      if(Math.abs(x)<3&&z>-.8)z=-3.8-(i%6)*.45;
      place(boulder,x,z,.15+(i%6)*.12,a,'Mossy scanned clearing rock');
    }
    if(boulder){
      const gravelGeometry=makeIndexLod(fullBoulder,gravelLod,'Scanned gravel').clone();gravelGeometry.applyMatrix4(boulder.matrixWorld);gravelGeometry.computeBoundingBox();
      const bounds=gravelGeometry.boundingBox,mid=bounds.getCenter(new Vector3()),span=bounds.getSize(new Vector3());
      gravelGeometry.translate(-mid.x,-bounds.min.y,-mid.z);gravelGeometry.scale(1/Math.max(span.x,span.z),1/Math.max(span.x,span.z),1/Math.max(span.x,span.z));
      const gravelMaterial=boulder.material.clone();gravelMaterial.color.multiplyScalar(.76);gravelMaterial.roughness=.97;
      const stones=new InstancedMesh(gravelGeometry,gravelMaterial,180),matrix=new Matrix4();
      for(let i=0;i<180;i++){
        const angle=i*2.399963,r=.98+(Math.sin(i*17.13)*.5+.5)*4.0;
        let x=Math.cos(angle)*r,z=Math.sin(angle)*r;
        if([[-2.25,.45],[-1.45,-1.55],[0,-2.1],[1.45,-1.55],[2.25,.45]].some(([a,b])=>Math.hypot(x-a,z-b)<.48)){x*=1.6;z*=1.6;}
        const length=.028+(Math.sin(i*12.7)*.5+.5)**3*.115;
        matrix.makeRotationY(angle);matrix.scale(new Vector3(length,length*.28,length*.74));matrix.setPosition(x,groundHeight(x,z)+.002,z);stones.setMatrixAt(i,matrix);
      }
      stones.name='Scanned low stone fragments and gravel';stones.receiveShadow=true;stones.castShadow=false;this.root.add(stones);
    }
    if(log)for(const [x,z,length,a] of [[-3.7,1.5,2.0,.15],[3.7,1.35,2.0,-.65],[-3.4,-3.8,1.9,1.2],[3.5,-4.2,2.2,.4],[-4.5,-5.5,3.3,2.7],[4.7,-6.2,3.1,.65]] as const)place(log,x,z,length,a,'Weathered fallen trunk');
    if(fallenLogs.length){const contacts=createFallenLogContacts(fallenLogs,worldTerrainHeight);this.root.add(contacts.mesh);Object.assign(this.groundMaterialState,contacts.state,{fallenLogSeating});}
  }
  private addWillow(texture:Texture):void {
    const canopy=createWillowCanopy(texture,this.sharedWeather,this.time,[...RETAINED_WILLOW_PLACEMENTS,[-6.4,4.45,5.7,.55,-.08,.9],[6.4,4.45,5.7,-.55,.08,.9]]);
    for(const adjustment of clearWillowCameraEnvelope(canopy.root))this.canopyEnvelopeAdjustments.push({kind:'retained willow overhead framing',...adjustment,cameraHeight:2.72,maximumAuditedTransitionCameraY:2.930873,verticalWindAllowanceM:WILLOW_VERTICAL_WIND_ALLOWANCE_M});
    this.root.add(canopy.root);this.windDisposers.push(canopy.disposeWind);
  }
  private addMist():void {
    // Three low curved ribbons replace 17 front-facing planes. World-space
    // noise meets continuously around their seams, so every orbit sees the
    // same living ground haze and the loop returns to its initial phase.
    for(let layer=0;layer<3;layer++){
      const radius=[5.4,9.2,16.4][layer],segments=72,height=[.55,.80,1.10][layer];
      const positions:number[]=[],uv:number[]=[],indices:number[]=[];
      for(let row=0;row<2;row++)for(let s=0;s<=segments;s++){
        const a=s/segments*Math.PI*2,x=Math.cos(a)*radius,z=Math.sin(a)*radius;
        positions.push(x,worldTerrainHeight(x,z)+.08+row*height,z);uv.push(s/segments,row);
      }
      for(let s=0;s<segments;s++){const a=s,b=s+segments+1;indices.push(a,a+1,b,a+1,b+1,b);}
      const geometry=new BufferGeometry();geometry.setAttribute('position',new Float32BufferAttribute(positions,3));geometry.setAttribute('uv',new Float32BufferAttribute(uv,2));geometry.setIndex(indices);geometry.computeVertexNormals();
      const material=new ShaderMaterial({uniforms:{uTime:this.sharedWeather.visibleSeconds,uMotionScale:this.sharedWeather.motionScale,uPhase:{value:layer*3.71}},vertexShader:MIST_VERTEX,fragmentShader:MIST_FRAGMENT,transparent:true,depthWrite:false,depthTest:true,side:DoubleSide});
      const patch=new Mesh(geometry,material);patch.name=`Continuous world anchored forest-floor mist ring ${layer+1}`;this.root.add(patch);
    }
  }
}
