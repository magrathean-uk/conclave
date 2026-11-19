import {
  ACESFilmicToneMapping,
  AnimationMixer,
  Box3,
  Color,
  DirectionalLight,
  DepthTexture,
  FogExp2,
  Group,
  HalfFloatType,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PMREMGenerator,
  Raycaster,
  Scene,
  SRGBColorSpace,
  Sphere,
  Vector2,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
  // @ts-expect-error The installed Three.js package exposes runtime modules without declarations.
} from 'three';
import { loadGLB } from './load-glb';
import { createStartupLoadScheduler, loadSceneData, loadSnapshot, mapConcurrent, observeLoads, preparationPercent } from './load-progress';
import { prepareWebImages, releaseWebImages, webAssetUrl } from './web-assets';
import { loadIndexLods, makeIndexLod } from './index-lod';
// @ts-expect-error The installed Three.js addons are JavaScript runtime modules.
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
// @ts-expect-error The installed Three.js addons are JavaScript runtime modules.
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
// @ts-expect-error The installed Three.js addons are JavaScript runtime modules.
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
// @ts-expect-error The installed Three.js addons are JavaScript runtime modules.
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { SamSpell, SPELL_PALETTES } from './spell';
import { WorldStage } from './world';
import { createQhdFinish } from './qhd-finish';
import { lightSamPortrait } from './sam-portrait';
import { tryInstallRigidHeadSkinning } from './rigid-heads';
import { updateHeadDetails, type HeadDetailPolicy } from './head-detail';
import { installKeyShadowLods } from './key-shadow-lod';
import { skyShadowRefreshDue } from './hearth-shadow-cadence';
import { createSamBrowActingAdapter } from './sam-brow-acting';
import { ACTING_SCORE, createEnsembleActingAdapter, type ActorId } from './ensemble-acting';
import { createFingerActingAdapter } from './finger-acting';
import { HAND_CONTRACTS } from './hand-contracts';
import { createSpellEffectsSample, createHearthEffectsSample, sampleSpellEffectsInto, sampleHearthEffectsInto, effectsVisibleSeconds } from './deadline-effects';
import { sampleWeatherField } from './weather';
import { PROVISIONAL_WEATHER_FIXTURE } from './weather-fixture';
import { QHD_RENDERING as QHD, BALANCED_RENDERING as BALANCED, DRAWING_WIDTH, DRAWING_HEIGHT, PERFORMANCE_TARGET_FPS, playbackFrameRateCap, FramePacer } from './render-quality';
import { installPointLightSkip } from './point-light-skip';
import { assignEffectOverlayLayer, EffectOverlayPass } from './effect-overlay-pass';
import { createCompressedTextureLoader } from './compressed-textures';
import { applyBodyLod } from './body-lod';
import { CameraRig, findClearPersonOrbitAngle, framePerson, type PersonBounds, type OrbitPose } from './person-camera';

type Vec3Tuple = [number, number, number];
type QuaternionTuple = [number, number, number, number];

interface SceneContract {
  camera: { position: Vec3Tuple; quaternion: QuaternionTuple; fov: number; near: number; far: number };
  support: Vec3Tuple;
  shape: Vec3Tuple;
  orb: Vec3Tuple;
  samBounds: { min: Vec3Tuple; max: Vec3Tuple };
}

interface ConclaveApi {
  ready: boolean;
  state: () => Record<string, unknown>;
  setTime: (seconds: number) => void;
  pause: (paused: boolean) => void;
  reset: () => void;
}

declare global {
  interface Window {
    __CONCLAVE__?: ConclaveApi;
    __CONCLAVE_ASSETS__?: Record<string, string>;
  }
}

const LOOP_SECONDS = 240;
const CAST_SPEED = 2;
const CAST = [
  { id: 'elon', file: 'cast/elon/elon-runtime-v17-director.glb', balancedFile: 'cast/elon/elon-body-balanced-v1.glb', phase: 46 },
  { id: 'mark', file: 'cast/mark/mark-runtime-v17-director.glb', balancedFile: 'cast/mark/mark-body-balanced-v1.glb', phase: 94 },
  { id: 'jensen', file: 'cast/jensen/jensen-runtime-v17-director.glb', balancedFile: 'cast/jensen/jensen-body-balanced-v1.glb', phase: 142 },
  { id: 'sam', file: 'cast/sam/sam-runtime-v17-director.glb', balancedFile: 'cast/sam/sam-body-balanced-v1.glb', phase: 0 },
  { id: 'dario', file: 'cast/dario/dario-runtime-qhd.glb', balancedFile: 'cast/dario/dario-body-balanced-v1.glb', phase: 190 },
] as const;

// Proposal offsets are in millimetres and converted to scene metres once.
const GROUND_OFFSET_Y = {
  elon: -12.822616001470541 / 1000,
  mark: -12.14634477251737 / 1000,
  jensen: -12.751750004175403 / 1000,
  sam: -12.431329108983986 / 1000,
  dario: -12.77077596697708 / 1000,
} as const;

// Rigid placement around the hearth preserves each imported skeleton and its
// planted-foot animation. The open camera side keeps all five identities visible.
const CIRCLE = [
  { source: [-2.3646152, 0, -.6062079], sourceYaw: 1.1784, target: [-2.25, 0, .45], yaw: 1.43 },
  { source: [-1.1962025, 0, -1.0185816], sourceYaw: .7149, target: [-1.45, 0, -1.55], yaw: .752 },
  { source: [.0003700, 0, -1.1702546], sourceYaw: .01186, target: [0, 0, -2.1], yaw: 0 },
  { source: [1.1852520, 0, -1.0062432], sourceYaw: -.6998, target: [1.45, 0, -1.55], yaw: -.752 },
  { source: [2.3740487, 0, -.6100650], sourceYaw: -1.1729, target: [2.25, 0, .45], yaw: -1.43 },
] as const;

const element = <T extends HTMLElement>(id: string): T => {
  const found = document.getElementById(id);
  if (!found) throw new Error(`Missing #${id}`);
  return found as T;
};

// Retained reduced head indices. The detail selector promotes large visible
// heads; Dario's compact GLB already contains his selected head geometry.
const HEAD_LODS: Partial<Record<string, { node: string; file: string }>> = {
  sam: { node: 'Sam_Head', file: 'cast/sam/sam-head-bystander-v1.bin' },
  jensen: { node: 'Jensen_Head', file: 'cast/jensen/jensen-head-bystander-v1.bin' },
  elon: { node: 'Elon_Head', file: 'cast/elon/elon-head-seamlocked-v2.bin' },
  mark: { node: 'Mark_Head', file: 'cast/mark/mark-head-bystander-v1.bin' },
};

// Scene, portrait and fuel-detail poses share the smooth orbit controller.
const CAMERA_POSES = {
  scene: { position: [0, 2.72, 6.2], target: [0, .87, -.30], fov: 37 },
  hearth: { position: [0, 1.38, 2.65], target: [0, .55, 0], fov: 37 },
  default: { position: [1.45, 1.55, 1.55], target: [1.45, 1.45, -1.55], fov: 22 },
} as const;

const assetUrl = webAssetUrl;
const finite = (value: number): number => Number.isFinite(value) ? value : 0;
const vector = (value: Vec3Tuple): Vector3 => new Vector3(finite(value[0]), finite(value[1]), finite(value[2]));
const tuple = (value: Vector3): Vec3Tuple => [value.x, value.y, value.z];

const validateContract = (value: unknown): SceneContract => {
  const contract = value as Partial<SceneContract>;
  const isTuple = (candidate: unknown, count: number): boolean => Array.isArray(candidate) && candidate.length === count && candidate.every((item) => typeof item === 'number' && Number.isFinite(item));
  if (!contract || !contract.camera || !isTuple(contract.camera.position, 3) || !isTuple(contract.camera.quaternion, 4) ||
      !isTuple(contract.support, 3) || !isTuple(contract.shape, 3) || !isTuple(contract.orb, 3) || !contract.samBounds ||
      !isTuple(contract.samBounds.min, 3) || !isTuple(contract.samBounds.max, 3) ||
      !Number.isFinite(contract.camera.fov) || !Number.isFinite(contract.camera.near) || !Number.isFinite(contract.camera.far)) {
    throw new Error('assets/scene.json does not match the required camera/character contract.');
  }
  return contract as SceneContract;
};

const disposeObject = (root: Object3D): void => {
  const disposedMaterials = new Set<unknown>();
  root.traverse((object: Object3D) => {
    const mesh = object as Mesh;
    mesh.geometry?.dispose();
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      if (!material || disposedMaterials.has(material)) continue;
      disposedMaterials.add(material);
      for (const value of Object.values(material)) {
        if (value && typeof value === 'object' && 'isTexture' in value) (value as unknown as { dispose: () => void }).dispose();
      }
      material.dispose();
    }
  });
};

async function start(): Promise<void> {
  const canvas = element<HTMLCanvasElement>('scene');
  const loading = element('loading');
  const failure = element('failure');
  const failureMessage = element('failure-message');
  const loadingDetail = element('loading-detail');
  if (window.__CONCLAVE_ASSETS__) element('loading-hint').textContent = 'Preparing the embedded scene. Keep this tab open.';
  element<HTMLButtonElement>('retry-loading').addEventListener('click', () => window.location.reload());
  let loadingStage = 'Downloading cast and woodland assets';
  let preparationStage: 'cast' | 'woodland' | 'renderer' = 'cast';
  const modelJobs = [...CAST.map(actor => actor.file), ...(BALANCED ? CAST.map(actor => actor.balancedFile) : [])];
  let plannedCastUrls: string[] = [];
  let lastProgressPaint = 0;
  const paintProgress = (): void => {
    if (performance.now() - lastProgressPaint < 200) return;
    lastProgressPaint = performance.now();
    const tasks = loadSnapshot();
    const received = tasks.reduce((sum, task) => sum + task.received, 0);
    const decoding = tasks.filter(task => task.phase === 'decode').length;
    const downloading = tasks.filter(task => task.phase === 'download').length;
    const percent = preparationPercent(plannedCastUrls, tasks, preparationStage);
    loadingDetail.textContent = `${percent}% prepared · ${loadingStage} · ${(received / 1_000_000).toFixed(1)} MB received${decoding ? ` · decoding ${decoding} model${decoding === 1 ? '' : 's'}` : downloading ? ` · downloading ${downloading} asset${downloading === 1 ? '' : 's'}` : ''}`;
  };
  observeLoads(paintProgress);
  const progressTimer = window.setInterval(paintProgress, 500);
  const stopProgress = (): void => { clearInterval(progressTimer); observeLoads(null); };
  const pauseButton = element<HTMLButtonElement>('pause');
  const restartButton = element<HTMLButtonElement>('restart');
  const sceneCameraButton = element<HTMLButtonElement>('scene-camera');
  const wideCameraButton = element<HTMLButtonElement>('camera-wide');
  const hearthCameraButton = element<HTMLButtonElement>('camera-hearth');
  const personCameraButtons = CAST.map(actor => ({ id: actor.id, button: element<HTMLButtonElement>(`camera-${actor.id}`) }));
  const cameraLeftButton = element<HTMLButtonElement>('camera-left');
  const cameraRightButton = element<HTMLButtonElement>('camera-right');
  const cameraHint = element('camera-hint');
  const liveStatus = element<HTMLOutputElement>('live-status');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

  let sceneTime = 0;
  let effectiveSceneTime = 0;
  let paused = reducedMotion.matches;
  let hidden = document.hidden;
  let cameraMode: 'default' | 'scene' | 'person' | 'hearth' = 'scene';
  let cameraFocus: string | null = null;
  let cameraRig: CameraRig | null = null;
  const cameraTarget = new Vector3(...CAMERA_POSES.scene.target);
  const personBounds = new Map<string, PersonBounds>();
  let updateCamera = (_now: number): void => {};
  let ready = false;
  let disposed = false;
  let frame = 0;
  let previousFrame = 0;
  let lastGlError = 0;
  let lastGlCheckFrame = 0;
  let visibleError = '';
  let triangles = 0;
  let drawCalls = 0;
  let renderedFrames = 0;
  let renderedFrameIntervalMs = 0;
  let renderer: WebGLRenderer | null = null;
  let composer: EffectComposer | null = null;
  let finish:ReturnType<typeof createQhdFinish>|null=null;
  const headDetails: Array<{ id: string; mesh: Mesh; full: Mesh['geometry']; lod: Mesh['geometry']; policy: HeadDetailPolicy }> = [];
  const headShadowHints: Array<{ mesh: Mesh; geometry: Mesh['geometry'] }> = [];
  let world: WorldStage | null = null;
  let scene: Scene | null = null;
  let camera: PerspectiveCamera | null = null;
  let animationCount = 0;
  const actors: Array<{ id: string; phase: number; root: Group; mixer: AnimationMixer; acting: ReturnType<typeof createEnsembleActingAdapter>; fingers: ReturnType<typeof createFingerActingAdapter>; effect: ReturnType<typeof createSpellEffectsSample>; spell: SamSpell; support: Object3D; shape: Object3D; orb: Object3D; positions: { support: Vector3; shape: Vector3; orb: Vector3 } }> = [];
  let supportPosition = new Vector3();
  let shapePosition = new Vector3();
  let orbPosition = new Vector3();
  let resizeObserver: ResizeObserver | null = null;
  let contextLost = false;
  const drawingBuffer = new Vector2();
  const hearthEffects = createHearthEffectsSample();
  const hearthWeatherPosition = { x: 0, y: 0.5, z: 0 };
  const frameRateCap = playbackFrameRateCap(location.search);
  const pacer = new FramePacer(frameRateCap ?? 0);
  const internalWidth = DRAWING_WIDTH;
  const internalHeight = DRAWING_HEIGHT;
  let pointLightSkipMaterials = 0;
  let rigidHeadMaterials = 0;
  let samBrow: ReturnType<typeof createSamBrowActingAdapter> | null = null;
  let forceFireShadows = false;
  let skyKey: DirectionalLight | null = null;
  let keyShadowLods: ReturnType<typeof installKeyShadowLods> | null = null;
  let lastKeyShadowTick = -1;
  let compressedTextures: ReturnType<typeof createCompressedTextureLoader> | null = null;
  const bodyLodStats: Array<{ id: string; primitives: number; vertices: number; triangles: number }> = [];
  const resizeInternal = (): void => {
    if (!composer || !finish) return;
    composer.setSize(internalWidth, internalHeight);
    finish.uniforms.resolution.value.set(internalWidth, internalHeight);
    finish.uniforms.outputResolution.value.set(DRAWING_WIDTH, DRAWING_HEIGHT);
    finish.uniforms.upscaled.value = 0;
  };

  const api: ConclaveApi = {
    ready: false,
    state: () => ({
      ready,
      time: sceneTime,
      effectiveSceneTime,
      motionScale: reducedMotion.matches ? 0 : 1,
      paused,
      camera: cameraMode,
      cameraFocus,
      cameraMoving: cameraRig?.isMoving ?? false,
      cameraPose: camera ? { position: tuple(camera.position), target: tuple(cameraTarget), fov: camera.fov } : null,
      triangles,
      drawCalls,
      glError: lastGlError,
      error: visibleError,
      quality: 'native',
      upscaled: false,
      internalRender: { width: internalWidth, height: internalHeight },
      outputResolution: { width: DRAWING_WIDTH, height: DRAWING_HEIGHT },
      performanceTargetFps: PERFORMANCE_TARGET_FPS,
      frameRateCap,
      renderedFrames,
      renderedFrameIntervalMs,
      frameCadenceMs: 0,
      adaptiveResolutionChanges: 0,
      resolutionPolicy: 'native',
      pointLightSkipMaterials,
      keyShadowLods: keyShadowLods?.state() ?? null,
      rigidHeadMaterials,
      compressedTextures: compressedTextures?.diagnostics ?? null,
      castAssetProfile: BALANCED ? 'director-v17-balanced-body' : 'director-v17',
      bodyLods: bodyLodStats,
      fire: world?.fireState() ?? null,
      environment: world?.environmentState() ?? null,
      drawingBuffer: renderer ? (() => {
        renderer.getDrawingBufferSize(drawingBuffer);
        return { width: drawingBuffer.x, height: drawingBuffer.y };
      })() : { width: 0, height: 0 },
      animationCount,
      castSpeed: CAST_SPEED,
      samBrowWeight: samBrow?.weight ?? 0,
      loopSeconds: LOOP_SECONDS / CAST_SPEED,
      cast: actors.map(actor => ({ id: actor.id, phase: actor.phase, anchors: { support: tuple(actor.positions.support), shape: tuple(actor.positions.shape), orb: tuple(actor.positions.orb) } })),
      anchors: { support: tuple(supportPosition), shape: tuple(shapePosition), orb: tuple(orbPosition) },
    }),
    setTime: () => undefined,
    pause: () => undefined,
    reset: () => undefined,
  };
  window.__CONCLAVE__ = api;

  const announce = (message: string): void => { liveStatus.textContent = message; };
  const updateControls = (): void => {
    pauseButton.textContent = paused ? 'Resume' : 'Pause';
    pauseButton.setAttribute('aria-pressed', String(paused));
    sceneCameraButton.setAttribute('aria-pressed', String(cameraMode === 'default'));
    wideCameraButton.setAttribute('aria-pressed', String(cameraMode === 'scene'));
    hearthCameraButton.setAttribute('aria-pressed', String(cameraMode === 'hearth'));
    for (const { id, button } of personCameraButtons) {
      button.setAttribute('aria-pressed', String(cameraMode === 'person' && cameraFocus === id));
      button.disabled = !ready;
    }
    hearthCameraButton.disabled = wideCameraButton.disabled = sceneCameraButton.disabled = cameraLeftButton.disabled = cameraRightButton.disabled = !ready;
    const name = cameraMode === 'hearth' ? 'Fire and logs' : cameraFocus ? cameraFocus[0].toUpperCase() + cameraFocus.slice(1) : null;
    cameraHint.textContent = name ? `${name} · Left / Right to orbit` : 'Choose a person · Left / Right to orbit';
  };
  const reportError = (message: string): void => {
    visibleError = message;
    console.error(message);
    failureMessage.textContent = message;
    failure.hidden = false;
  };
  const render = (checkGlNow = false): void => {
    if (!ready || !renderer || !composer || disposed || contextLost) return;
    renderer.info.reset();
    if(finish){finish.uniforms.sceneTime.value=effectiveSceneTime;finish.uniforms.wideCamera.value=cameraMode==='scene'?1:0;}
    if (world && scene && camera) {
      if (QHD && skyKey) {
        const tick = Math.floor(effectiveSceneTime * 12);
        // Keep the two animated shadow passes on separate frames when the sky map can wait.
        // A seek or first render still updates both maps at exactly the requested pose.
        const refreshSky = forceFireShadows || !skyKey.shadow.map ||
          skyShadowRefreshDue(tick, lastKeyShadowTick, world.fireShadowUpdateDue());
        skyKey.shadow.needsUpdate = refreshSky;
        if (refreshSky) lastKeyShadowTick = tick;
      }
      scene.updateMatrixWorld(true);
      updateHeadDetails(headDetails, camera, cameraFocus, internalHeight);
      world.renderFireShadows(renderer, camera, forceFireShadows);
      forceFireShadows = false;
    }
    if (world && scene && camera) {
      // The explicit update above supplies the scene matrices to every composer pass.
      const originalMatrixWorldAutoUpdate = scene.matrixWorldAutoUpdate;
      scene.matrixWorldAutoUpdate = false;
      try {
        composer.render();
      } finally {
        scene.matrixWorldAutoUpdate = originalMatrixWorldAutoUpdate;
      }
    } else {
      composer.render();
    }
    renderedFrames++;
    triangles = renderer.info.render.triangles;
    drawCalls = renderer.info.render.calls;
    // WebGL keeps errors pending. Check on the next settled frame so a driver
    // round trip does not interrupt an orbit. Startup and seeks still report immediately.
    if (checkGlNow || !QHD || renderedFrames < 3 || (!cameraRig?.isMoving && (paused || renderedFrames - lastGlCheckFrame >= 30))) {
      lastGlCheckFrame = renderedFrames;
      lastGlError = renderer.getContext().getError();
      if (lastGlError !== 0) reportError(`WebGL error ${lastGlError}`);
    }
  };
  const stopFrame = (): void => {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    previousFrame = 0;
    pacer.reset();
    renderedFrameIntervalMs = 0;
  };
  const updateScene = (inputTime: number): void => {
    const motionScale = reducedMotion.matches ? 0 : 1;
    const time = effectsVisibleSeconds(inputTime, motionScale);
    effectiveSceneTime = time;
    for (const actor of actors) {
      actor.fingers.restoreBeforeMixer();
      actor.acting.restoreBeforeMixer();
      actor.mixer.setTime((time * CAST_SPEED + actor.phase) % LOOP_SECONDS);
      const actingSample = actor.acting.applyAfterMixer(time);
      actor.fingers.applyAfterMixer(time, actingSample, motionScale);
      actor.root.updateMatrixWorld(true);
      actor.support.getWorldPosition(actor.positions.support);
      actor.shape.getWorldPosition(actor.positions.shape);
      actor.orb.getWorldPosition(actor.positions.orb);
      actor.spell.root.position.copy(actor.positions.orb);
      sampleSpellEffectsInto(actor.effect, time, motionScale, actor.positions.support, actor.positions.shape, actor.positions.orb, actor.phase, actingSample);
      actor.spell.update(time * CAST_SPEED, actor.effect);
      actor.spell.setHandAnchors(actor.positions.support, actor.positions.shape);
      if (actor.id === 'sam') {
        samBrow?.applyAfterMixer(actingSample, motionScale);
        supportPosition.copy(actor.positions.support);
        shapePosition.copy(actor.positions.shape);
        orbPosition.copy(actor.positions.orb);
      }
    }
    sampleHearthEffectsInto(hearthEffects, time, motionScale, sampleWeatherField(hearthWeatherPosition, time, PROVISIONAL_WEATHER_FIXTURE));
    world?.update(time, camera, motionScale, hearthEffects);
  };
  const animate = (now: number): void => {
    frame = 0;
    if (hidden || disposed || contextLost || (paused && !cameraRig?.isMoving)) return;
    // Preference changes can arrive while assets load or before their event.
    // Freeze every pass and stop scheduling as soon as the current value changes.
    if (reducedMotion.matches) {
      cameraRig?.finish();
      updateCamera(now);
      updateScene(sceneTime);
      api.pause(true);
      return;
    }
    if (!pacer.shouldRender(now)) { frame = requestAnimationFrame(animate); return; }
    const intervalMs = previousFrame ? now - previousFrame : 0;
    const elapsed = Math.min(intervalMs / 1000, 0.25);
    previousFrame = now;
    renderedFrameIntervalMs = intervalMs;
    if (!paused) sceneTime += elapsed;
    updateCamera(now);
    updateScene(sceneTime);
    render();
    if (!paused || cameraRig?.isMoving) frame = requestAnimationFrame(animate);
    else stopFrame();
  };
  const resumeLoop = (): void => {
    if ((!paused || cameraRig?.isMoving) && !hidden && !disposed && !contextLost && !frame) frame = requestAnimationFrame(animate);
  };
  const applyTime = (seconds: number, pauseAfter: boolean): void => {
    forceFireShadows=true;
    sceneTime = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
    updateScene(sceneTime);
    if (pauseAfter) {
      paused = true;
      stopFrame();
      if ((cameraRig?.isMoving) && !reducedMotion.matches) resumeLoop();
    }
    updateControls();
    render(true);
  };

  // Loading can fail or navigation can occur before the normal scene teardown
  // listener is installed. Track resources as soon as they are created.
  const startupDisposers: Array<() => void> = [];
  const startupAbort = new AbortController();
  startupDisposers.push(releaseWebImages);
  window.addEventListener('pagehide', releaseWebImages, { once: true });
  const pendingModels = new Set<Group>();
  startupDisposers.push(() => { for (const model of pendingModels) disposeObject(model); pendingModels.clear(); });
  const releaseStartup = (): void => {
    while (startupDisposers.length) {
      try { startupDisposers.pop()!(); } catch (error) { console.warn('Startup resource cleanup failed', error); }
    }
  };
  window.addEventListener('pagehide', () => {
    if (ready) return;
    disposed = true;
    startupAbort.abort(new Error('Scene loading cancelled.'));
    stopProgress();
    stopFrame();
    releaseStartup();
  }, { once: true });

  try {
    // The renderer and KTX2 worker need only the canvas and device caps. Set
    // them up before downloads so woodland requests can overlap cast decode.
    scene = new Scene();
    scene.background = new Color('#182526');
    scene.fog = new FogExp2('#182526', 0.026);
    renderer = new WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
    startupDisposers.push(() => renderer?.dispose());
    renderer.outputColorSpace = SRGBColorSpace;
    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.00;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate = true;
    renderer.info.autoReset = false;
    renderer.debug.onShaderError = (gl: WebGLRenderingContext, program: WebGLProgram, vertexShader: WebGLShader, fragmentShader: WebGLShader) => {
      reportError(`Shader compile error. Vertex: ${gl.getShaderInfoLog(vertexShader) || 'unknown'} Fragment: ${gl.getShaderInfoLog(fragmentShader) || 'unknown'} Program: ${gl.getProgramInfoLog(program) || 'unknown'}`);
    };
    canvas.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      contextLost = true;
      stopFrame();
      if (!ready) startupAbort.abort(new Error('WebGL context was lost during scene loading.'));
      reportError('WebGL context was lost. Restore the page to continue.');
    });
    canvas.addEventListener('webglcontextrestored', () => window.location.reload());
    if (BALANCED) {
      compressedTextures = createCompressedTextureLoader(renderer, assetUrl, undefined, { signal: startupAbort.signal });
      startupDisposers.push(() => compressedTextures?.dispose());
    }
    await prepareWebImages(startupAbort.signal);

    const startupLoads = createStartupLoadScheduler();
    plannedCastUrls = modelJobs.map(assetUrl);
    const modelsPromise = mapConcurrent(modelJobs, 2, async file => {
      try {
        const model = await startupLoads('cast', () => loadGLB(assetUrl(file), startupAbort.signal), startupAbort.signal);
        if (disposed || startupAbort.signal.aborted) { disposeObject(model.scene); throw startupAbort.signal.reason; }
        pendingModels.add(model.scene);
        return model;
      } catch (error) { startupAbort.abort(error); throw error; }
    }).then(models => { startupLoads.finishCastPhase(); return models; });
    startupDisposers.push(() => world?.dispose());
    const worldPromise = WorldStage.create(assetUrl, new Vector3(0, 0, 0), compressedTextures, startupAbort.signal, startupLoads, error => startupAbort.abort(error)).then(loadedWorld => {
      if (disposed || startupAbort.signal.aborted) {
        loadedWorld.dispose();
        throw startupAbort.signal.reason ?? new Error('Scene loading cancelled.');
      }
      world = loadedWorld;
      return loadedWorld;
    });
    const [contract, loadedModels, headLodIndices, loadedWorld] = await Promise.all([
      loadSceneData(assetUrl('scene.json'), { signal: startupAbort.signal }).then(validateContract),
      modelsPromise,
      Promise.all(CAST.map(actor => { const lod = HEAD_LODS[actor.id]; return lod ? loadIndexLods(assetUrl(lod.file), { signal: startupAbort.signal }).then(([only]) => only) : null; })),
      worldPromise,
    ]);
    world = loadedWorld;
    const castModels = loadedModels.slice(0, CAST.length);
    const bodyModels = BALANCED ? loadedModels.slice(CAST.length) : [];
    if (disposed) return;
    CAST.forEach((actor, index) => {
      if (bodyModels[index]) bodyLodStats.push({ id: actor.id, ...applyBodyLod(castModels[index], bodyModels[index], actor.id) });
    });
    const gltf = castModels[3];
    const gltfRoot = gltf.scene as Group;
    const modelBounds = new Box3().setFromObject(gltfRoot);
    const suppliedBounds = new Box3(vector(contract.samBounds.min), vector(contract.samBounds.max));
    const bounds = suppliedBounds.isEmpty() ? modelBounds : suppliedBounds;
    const size = bounds.getSize(new Vector3());
    if (size.y <= 0 || !Number.isFinite(size.y)) throw new Error('Sam bounds have no usable height.');

    loadingStage = 'Preparing the woodland';
    preparationStage = 'woodland';
    lastProgressPaint = 0; paintProgress();
    releaseWebImages();
    if (disposed) { world.dispose(); return; }
    preparationStage = 'renderer';
    loadingStage = 'Preparing the renderer';
    lastProgressPaint = 0; paintProgress();
    scene.add(world.root);

    scene.add(new HemisphereLight('#8fa5aa', '#32271e', 0.42));
    const key = new DirectionalLight('#becbd1', 0.60);
    key.position.set(-2.8, 4.0, 5.5);
    key.target.position.set(0, .9, -1);
    key.castShadow = true;
    skyKey = key;
    key.shadow.autoUpdate = !QHD;
    const shadowSize = 2048;
    key.shadow.mapSize.set(shadowSize, shadowSize);
    key.shadow.normalBias = 0.004;
    key.shadow.bias = -0.00015;
    key.shadow.radius = 3;
    key.shadow.camera.left = -5;
    key.shadow.camera.right = 5;
    key.shadow.camera.top = 4;
    key.shadow.camera.bottom = -2;
    key.shadow.camera.near = 0.1;
    key.shadow.camera.far = 18;
    scene.add(key, key.target);
    const rim = new DirectionalLight('#8aa2a8', 0.64);
    rim.position.set(0, 5.5, -5.5);
    rim.target.position.set(0, 1.1, -1);
    scene.add(rim, rim.target);

    camera = new PerspectiveCamera(contract.camera.fov, 16 / 9, contract.camera.near, contract.camera.far);
    cameraRig = new CameraRig({ position: [...CAMERA_POSES.scene.position], target: [...CAMERA_POSES.scene.target], fov: CAMERA_POSES.scene.fov });
    const applyCameraTransform = (now = performance.now()): void => {
      if (!camera) return;
      const pose = cameraRig!.sample(now);
      camera.aspect = 16 / 9;
      camera.fov = pose.fov;
      camera.position.set(...pose.position);
      cameraTarget.set(...pose.target);
      camera.lookAt(cameraTarget);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
    };
    updateCamera = applyCameraTransform;
    // Cameras can now circle the whole clearing. Retain clumps for every angle;
    // Balanced spatial batches still cull against the active camera each frame.
    world.keepVisibleGrass(() => true);
    const useCamera = (mode: 'default' | 'scene' | 'person' | 'hearth', person: string | null = null, instant = false): void => {
      let orbit: OrbitPose;
      if (mode === 'person') {
        const bounds = person ? personBounds.get(person) : null;
        if (!bounds) return;
        const index = CAST.findIndex(actor => actor.id === person);
        const facing = CIRCLE[index].yaw;
        // Approach the authored facing direction, with a small three-quarter
        // offset toward the open clearing rather than a side-on profile.
        orbit = framePerson(bounds, { angle: facing - Math.sign(facing) * .32, padding: .18 });
      } else {
        const pose = CAMERA_POSES[mode];
        orbit = { target: [...pose.target], radius: pose.position[2] - pose.target[2], elevation: pose.position[1] - pose.target[1], angle: 0, fov: pose.fov };
      }
      cameraMode = mode;
      cameraFocus = mode === 'person' ? person : mode === 'default' ? 'sam' : null;
      cameraRig!.orbitTo(orbit, performance.now(), instant || reducedMotion.matches ? 0 : 900);
      if (!QHD || !cameraRig!.isMoving) {
        forceFireShadows = true;
        applyCameraTransform();
        updateScene(sceneTime);
        render();
      }
      updateControls();
      resumeLoop();
      announce(mode === 'scene' ? 'Scene camera selected' : mode === 'default' ? 'Sam close-up selected' : mode === 'hearth' ? 'Fire and logs close-up selected' : `${person} full body selected`);
    };
    const rotateCamera = (direction: -1 | 1): void => {
      const blockers = cameraMode === 'person' || cameraMode === 'default'
        ? [...personBounds].filter(([id]) => id !== cameraFocus).map(([, bounds]) => ({ center: bounds.center }))
        : null;
      cameraRig!.orbitBy(direction * Math.PI / 4, performance.now(), reducedMotion.matches ? 0 : 700,
        blockers ? (goal, turn) => findClearPersonOrbitAngle(goal, blockers, turn) : undefined);
      if (!QHD || !cameraRig!.isMoving) {
        applyCameraTransform();
        updateScene(sceneTime);
        render();
      }
      resumeLoop();
      announce(`Camera rotating ${direction < 0 ? 'left' : 'right'}${cameraMode === 'hearth' ? ' around the fire and logs' : cameraFocus ? ` around ${cameraFocus}` : ' around the scene'}`);
    };

    const pmrem = new PMREMGenerator(renderer);
    startupDisposers.push(() => pmrem.dispose());
    const room = new RoomEnvironment();
    startupDisposers.push(() => disposeObject(room));
    const environmentTarget = pmrem.fromScene(room, 0.04);
    startupDisposers.push(() => environmentTarget.dispose());
    scene.environment = environmentTarget.texture;
    (scene as Scene & { environmentIntensity?: number }).environmentIntensity = 0.15;
    renderer.setPixelRatio(1);
    const renderTarget = new WebGLRenderTarget(internalWidth, internalHeight, { type: HalfFloatType });
    renderTarget.depthTexture = new DepthTexture(internalWidth, internalHeight);
    composer = new EffectComposer(renderer, renderTarget);
    startupDisposers.push(() => { for (const pass of composer?.passes ?? []) pass.dispose?.(); composer?.dispose(); });
    // Separate depth ownership is required as the composer swaps every frame.
    composer.renderTarget2.depthTexture?.dispose();
    composer.renderTarget2.depthTexture = new DepthTexture(internalWidth, internalHeight);
    assignEffectOverlayLayer(world.fireEffectsRoot());
    composer.addPass(new RenderPass(scene, camera));
    const firePass = world.createFirePass(camera);
    firePass.setStepBudget(96);
    firePass.setVolumeScale(0.375);
    firePass.setProofFlameLook(true);
    firePass.setFastVolumeRendering(true);
    firePass.setCachedCombustionField(true);
    firePass.setCachedFieldSamples(128);
    composer.addPass(firePass);
    composer.addPass(new EffectOverlayPass(scene,camera));
    const bloomScale = 0.25;
    const bloom = new UnrealBloomPass(new Vector2(DRAWING_WIDTH * bloomScale, DRAWING_HEIGHT * bloomScale), 0.20, 0.18, 0.82);
    // Composer resizes passes on add and resize; retain the reduced bloom size.
    const resizeBloom = bloom.setSize.bind(bloom);
    bloom.setSize = (width: number, height: number) => resizeBloom(Math.max(1, Math.round(width * bloomScale)), Math.max(1, Math.round(height * bloomScale)));
    composer.addPass(bloom);
    // Tone mapping and sRGB output happen inside the finish pass (one full-screen pass fewer).
    finish=createQhdFinish(internalWidth,internalHeight,renderer);
    composer.addPass(finish);
    startupDisposers.push(() => {
      samBrow?.dispose();
      for (const detail of headDetails) (detail.mesh.geometry === detail.lod ? detail.full : detail.lod).dispose();
      for (const actor of actors) { actor.fingers.dispose(); actor.acting.dispose(); actor.spell.dispose(); actor.mixer.stopAllAction(); actor.mixer.uncacheRoot(actor.root); disposeObject(actor.root); }
    });
    castModels.forEach((model: { scene: Group; animations: unknown[] }, index: number) => {
      const definition = CAST[index];
      const actorRoot = model.scene;
      if (definition.id === 'sam') samBrow = createSamBrowActingAdapter(actorRoot);
      const staging = CIRCLE[index];
      const rotation = staging.yaw - staging.sourceYaw;
      actorRoot.rotation.y = rotation;
      const pivot = new Vector3(...staging.source).applyAxisAngle(new Vector3(0, 1, 0), rotation);
      actorRoot.position.set(staging.target[0], staging.target[1] + GROUND_OFFSET_Y[definition.id], staging.target[2]).sub(pivot);
      actorRoot.updateMatrixWorld(true);
      actorRoot.traverse((object: Object3D) => {
        const mesh = object as Mesh;
        if (!mesh.isMesh) return;
        mesh.castShadow = true;
        // Dense scanned faces already contain baked facial shading. Avoid
        // sub-pixel self-shadow acne while retaining their cast shadows.
        mesh.receiveShadow = !/Head/i.test(mesh.name);
        for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
          if (material && 'envMapIntensity' in material) {
            (material as MeshStandardMaterial).envMapIntensity = .18;
            if (definition.id === 'sam' && /head/i.test(mesh.name)) lightSamPortrait(material);
          }
        }
      });
      const headLod = HEAD_LODS[definition.id], lodIndices = headLodIndices[index];
      if (headLod && lodIndices) {
        const head = actorRoot.getObjectByName(headLod.node) as Mesh | undefined;
        if (!head?.isMesh) throw new Error(`${definition.id} is missing ${headLod.node}.`);
        if (QHD) rigidHeadMaterials += tryInstallRigidHeadSkinning(actorRoot, head).materials;
        const full = head.geometry;
        const lod = makeIndexLod(full, lodIndices, headLod.node);
        headDetails.push({ id: definition.id, mesh: head, full, lod, policy: 'screen' });
        headShadowHints.push({ mesh: head, geometry: lod });
      } else if (definition.id === 'dario') {
        const head = actorRoot.getObjectByName('Dario_Head') as (Mesh & { isSkinnedMesh: boolean; boundingBox: Box3 | null }) | undefined;
        if (!head?.isSkinnedMesh) throw new Error('dario is missing its skinned Dario_Head.');
        const original = head.geometry.userData.conclaveOriginalBounds as { min?: unknown; max?: unknown } | undefined;
        const posed = head.geometry.userData.conclaveInitialSkinnedBounds as { min?: unknown; max?: unknown } | undefined;
        const isBound = (value: unknown): value is Vec3Tuple => Array.isArray(value) && value.length === 3 && value.every(item => typeof item === 'number' && Number.isFinite(item));
        if (!original || !isBound(original.min) || !isBound(original.max)) throw new Error('Dario compact head is missing its original bounds.');
        if (!posed || !isBound(posed.min) || !isBound(posed.max)) throw new Error('Dario compact head is missing its initial skinned bounds.');
        const originalBox = new Box3(vector(original.min), vector(original.max));
        const posedBox = new Box3(vector(posed.min), vector(posed.max));
        if (originalBox.isEmpty() || !head.geometry.boundingBox || !originalBox.containsBox(head.geometry.boundingBox)) throw new Error('Dario compact head has invalid original bounds.');
        if (posedBox.isEmpty()) throw new Error('Dario compact head has invalid initial skinned bounds.');
        head.geometry.boundingBox = originalBox;
        head.geometry.boundingSphere = originalBox.getBoundingSphere(new Sphere());
        // Framing previously measured the full skinned head at the first pose.
        // Keep that authored box without loading or allocating the retired head.
        head.boundingBox = posedBox;
        if (QHD) rigidHeadMaterials += tryInstallRigidHeadSkinning(actorRoot, head).materials;
        // The embedded head is already the selected visible LOD; the fire
        // shadow still derives its own smaller, separately owned geometry.
        headShadowHints.push({ mesh: head, geometry: head.geometry });
      }
      const support = actorRoot.getObjectByName('HandSupportAnchor');
      const shape = actorRoot.getObjectByName('HandShapeAnchor');
      const orb = actorRoot.getObjectByName('OrbAnchor');
      if (!support || !shape || !orb) throw new Error(`${definition.id} is missing its hand/orb anchors.`);
      const actorMixer = new AnimationMixer(actorRoot);
      for (const clip of model.animations) actorMixer.clipAction(clip).play();
      const fingers = createFingerActingAdapter(actorRoot, definition.id, { phaseVisibleSeconds: definition.phase / CAST_SPEED, beats: ACTING_SCORE.flatMap(phrase => phrase.beats), contract: HAND_CONTRACTS[definition.id as ActorId] ?? null });
      const headTracks = model.animations.flatMap((clip: unknown) => (clip as { tracks: Array<{ name: string; times: ArrayLike<number>; values: ArrayLike<number>; getInterpolation?: () => number }> }).tracks).filter(track => track.name === 'Head.quaternion');
      if (headTracks.length !== 1 || (headTracks[0].getInterpolation && headTracks[0].getInterpolation() !== 2301)) throw new Error(`${definition.id}: expected one original LINEAR Head.quaternion track`);
      const sourceHeadTrack = { times: headTracks[0].times, values: headTracks[0].values, interpolation: 'LINEAR' as const };
      const acting = createEnsembleActingAdapter(actorRoot, definition.id as ActorId, { phaseVisibleSeconds: definition.phase / CAST_SPEED, enableSamRightIndex: false, enableSamEye: false, sourceHeadTrack });
      const effect = createSpellEffectsSample();
      const actorSpell = new SamSpell(SPELL_PALETTES[definition.id], LOOP_SECONDS);
      assignEffectOverlayLayer(actorSpell.root);
      scene?.add(actorRoot, actorSpell.root);
      actors.push({ id: definition.id, phase: definition.phase, root: actorRoot, mixer: actorMixer, acting, fingers, effect, spell: actorSpell, support, shape, orb, positions: { support: new Vector3(), shape: new Vector3(), orb: new Vector3() } });
      pendingModels.delete(actorRoot);
      animationCount += model.animations.length;
    });

    await world.configureFireShadowCasters(actors.map(actor=>actor.root),headShadowHints);
    if (disposed) return;
    if (QHD) {
      keyShadowLods = installKeyShadowLods(renderer, scene, key, world.keyShadowCasters());
      startupDisposers.push(keyShadowLods.dispose);
    }
    pointLightSkipMaterials = installPointLightSkip(scene);
    updateScene(0);
    for (const actor of actors) {
      const bounds = new Box3().setFromObject(actor.root);
      const extent = bounds.getSize(new Vector3()), center = bounds.getCenter(new Vector3());
      // Reserve room for the animated head and hand envelope, not just one pose.
      personBounds.set(actor.id, { center: tuple(center), height: extent.y + .18, radius: Math.hypot(extent.x, extent.z) / 2 + .12 });
    }
    // Frame the retained cast from the same full heads as the original camera
    // setup, then start the screen-size policy from its reduced detail state.
    for (const detail of headDetails) detail.mesh.geometry = detail.lod;

    const resize = (): void => {
      if (!renderer || !composer) return;
      applyCameraTransform();
      world?.update(effectiveSceneTime, camera, reducedMotion.matches ? 0 : 1, hearthEffects);
      renderer.setPixelRatio(1);
      renderer.setSize(DRAWING_WIDTH, DRAWING_HEIGHT, false);
      resizeInternal();
      render();
    };
    resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(canvas);
    useCamera('scene', null, true);
    resize();

    api.setTime = (seconds: number): void => applyTime(seconds, true);
    api.pause = (nextPaused: boolean): void => {
      paused = Boolean(nextPaused) || reducedMotion.matches;
      if (paused) stopFrame(); else resumeLoop();
      if ((cameraRig?.isMoving) && !reducedMotion.matches) resumeLoop();
      updateControls();
      render();
    };
    api.reset = (): void => applyTime(0, true);
    pauseButton.addEventListener('click', () => api.pause(!paused));
    restartButton.addEventListener('click', () => {
      if (reducedMotion.matches) api.reset();
      else {
        paused = false;
        applyTime(0, false);
        resumeLoop();
      }
      announce('Restarted at zero seconds');
    });
    sceneCameraButton.addEventListener('click', () => useCamera(cameraMode === 'default' ? 'scene' : 'default'));
    wideCameraButton.addEventListener('click', () => useCamera('scene'));
    hearthCameraButton.addEventListener('click', () => useCamera('hearth'));
    personCameraButtons.forEach(({ id, button }) => button.addEventListener('click', () => useCamera('person', id)));
    cameraLeftButton.addEventListener('click', () => rotateCamera(-1));
    cameraRightButton.addEventListener('click', () => rotateCamera(1));
    // A click on the rendered person uses the same frontal full-body view as
    // their named button. Raycast only cast meshes, never transparent effects.
    const personPicker = new Raycaster();
    const pickPoint = new Vector2();
    const personMeshes: Object3D[] = [];
    const meshPeople = new Map<Object3D, string>();
    for (const actor of actors) actor.root.traverse((object: Object3D) => {
      if ((object as Mesh).isMesh) { personMeshes.push(object); meshPeople.set(object, actor.id); }
    });
    let pointerStart: {id:number;x:number;y:number}|null = null;
    canvas.addEventListener('pointerdown', (event) => {
      if (event.button === 0) pointerStart = {id:event.pointerId,x:event.clientX,y:event.clientY};
    });
    canvas.addEventListener('pointercancel', () => { pointerStart = null; });
    canvas.addEventListener('pointerup', (event) => {
      const start = pointerStart; pointerStart = null;
      if (!start || start.id !== event.pointerId || event.button !== 0 || disposed || contextLost
        || Math.hypot(event.clientX-start.x,event.clientY-start.y) > 8) return;
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      pickPoint.set((event.clientX-rect.left)/rect.width*2-1,1-(event.clientY-rect.top)/rect.height*2);
      // Three caches skinned bounds. Refresh only for a deliberate click so
      // animated heads and hands cannot fall outside the raycast broad phase.
      for (const object of personMeshes) {
        const mesh = object as Mesh;
        if (mesh.isSkinnedMesh) {
          mesh.computeBoundingBox();
          mesh.boundingBox.getBoundingSphere(mesh.boundingSphere ??= new Sphere());
        }
      }
      personPicker.setFromCamera(pickPoint, camera);
      const hit = personPicker.intersectObjects(personMeshes, false)[0];
      const id = hit ? meshPeople.get(hit.object) : null;
      if (id) useCamera('person', id);
    });
    document.addEventListener('visibilitychange', () => {
      hidden = document.hidden;
      if (hidden) stopFrame(); else resumeLoop();
    });
    reducedMotion.addEventListener('change', (event) => {
      forceFireShadows = true;
      if (event.matches) {
        cameraRig?.finish();
        applyCameraTransform();
      }
      updateScene(sceneTime);
      if (event.matches) api.pause(true);
      else render();
    });
    window.addEventListener('pagehide', () => {
      disposed = true;
      stopFrame();
      keyShadowLods?.dispose();
      resizeObserver?.disconnect();
      samBrow?.dispose();
      for (const detail of headDetails) { (detail.mesh.geometry === detail.lod ? detail.full : detail.lod).dispose(); }
      for (const actor of actors) { actor.fingers.dispose(); actor.acting.dispose(); actor.spell.dispose(); actor.mixer.stopAllAction(); actor.mixer.uncacheRoot(actor.root); disposeObject(actor.root); }
      world?.dispose();
      compressedTextures?.dispose();
      disposeObject(room);
      environmentTarget.dispose();
      pmrem.dispose();
      for (const pass of composer?.passes ?? []) pass.dispose?.();
      composer?.dispose();
      renderer?.dispose();
    }, { once: true });

    paused = paused || reducedMotion.matches;
    ready = true;
    loadingDetail.textContent = '100% prepared · Scene ready';
    stopProgress();
    startupDisposers.length = 0;
    api.ready = true;
    loading.hidden = true;
    updateControls();
    applyTime(reducedMotion.matches ? 2 : 0, false);
    resumeLoop();
  } catch (error) {
    startupAbort.abort(error);
    stopProgress();
    releaseStartup();
    if (disposed) return;
    const message = error instanceof Error ? error.message : String(error);
    reportError(message);
    loading.hidden = true;
  }
}

void start();
