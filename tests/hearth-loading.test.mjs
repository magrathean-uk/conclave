import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { BufferGeometry, Group, Mesh, MeshBasicMaterial, Texture, Vector3 } from 'three';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const compiled = await build({
  stdin: {
    contents: "export { WorldStage } from './src/world'; export { createStartupLoadScheduler } from './src/load-progress'; export { loadV11HearthMaps, requiresV11BarkFallback } from './src/hearth-material'; export { Group as RuntimeGroup, Mesh as RuntimeMesh, MeshStandardMaterial as RuntimeMaterial, Texture as RuntimeTexture } from 'three';",
    resolveDir: root,
  },
  bundle: true,
  format: 'esm',
  platform: 'node',
  write: false,
  plugins: [{
    name: 'hearth-input-fixture',
    setup(hooks) {
      hooks.onResolve({ filter: /^\.\/(load-glb|index-lod|shadow-sidecar)$/ }, args => ({ path: args.path, namespace: 'hearth-fixture' }));
      hooks.onLoad({ filter: /.*/, namespace: 'hearth-fixture' }, args => ({ contents: ({
        './load-glb': 'export const loadGLB = (...args) => globalThis.__hearthLoadFixture(...args);',
        './index-lod': 'export const loadIndexLods = async () => []; export const applyStaticIndexLods = () => {}; export const makeIndexLod = () => {}; export const compactIndexGeometry = () => {};',
        './shadow-sidecar': 'export const CAST_SHADOW_SIDECAR_PATH = "fixture"; export const loadShadowSidecar = async () => null; export const matchShadowSidecar = async () => new Map();',
      })[args.path] }));
    },
  }],
});
const api = await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].contents).toString('base64')}`);
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};
const waitTurn = () => new Promise(resolve => setTimeout(resolve, 30));

for (const scheduled of [false, true]) {
  test(`world cancellation drains and disposes a late hearth parse (${scheduled ? 'scheduled' : 'direct'})`, async () => {
    const late = deferred(), firstStarted = deferred(), secondStarted = deferred();
    const geometry = new BufferGeometry(), material = new MeshBasicMaterial(), group = new Group();
    group.add(new Mesh(geometry, material));
    let geometryDisposals = 0, materialDisposals = 0;
    geometry.addEventListener('dispose', () => geometryDisposals++);
    material.addEventListener('dispose', () => materialDisposals++);
    const controller = new AbortController(), cancellation = new Error('Scene loading cancelled.');
    globalThis.__hearthLoadFixture = (path, signal) => {
      if (path === 'world/scene-hearth.glb') { firstStarted.resolve(); return late.promise; }
      if (path === 'world/v7/scanned-hearth.glb') {
        secondStarted.resolve();
        return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
      }
      return Promise.resolve({ scene: new Group() });
    };
    const scheduler = scheduled ? api.createStartupLoadScheduler() : undefined;
    scheduler?.finishCastPhase();
    let settled = false, failure;
    const pending = api.WorldStage.create(name => name, new Vector3(), {
      diagnostics: [], loadAsync: async () => new Texture(),
    }, controller.signal, scheduler).then(
      () => { settled = true; }, error => { settled = true; failure = error; },
    );
    try {
      await Promise.all([firstStarted.promise, secondStarted.promise]);
      controller.abort(cancellation);
      await waitTurn();
      const rejectedBeforeDrain = settled;
      late.resolve({ scene: group });
      await pending;
      assert.equal(rejectedBeforeDrain, false, 'world must not release ownership while a hearth parse can still finish');
      assert.equal(failure, cancellation);
      assert.equal(geometryDisposals, 1, 'late geometry is disposed exactly once');
      assert.equal(materialDisposals, 1, 'late material is disposed exactly once');
    } finally {
      late.resolve({ scene: group });
      delete globalThis.__hearthLoadFixture;
    }
  });
}

test('partial hearth maps are tracked and drained after another map fails', async () => {
  const late = deferred(), started = deferred(), failure = new Error('Map failed');
  const lateTexture = new Texture(), tracked = [];
  const loader = {
    diagnostics: [],
    loadAsync(path) {
      if (path.includes('crack-emission-mask')) return Promise.reject(failure);
      if (path.includes('ground-char-nor_gl')) { started.resolve(); return late.promise; }
      return Promise.resolve(new Texture());
    },
  };
  const schedule = async task => { const value = await task(); tracked.push(value); return value; };
  let settled = false, error;
  const pending = api.loadV11HearthMaps(name => name, loader, true, schedule).then(
    () => { settled = true; }, reason => { settled = true; error = reason; },
  );
  await started.promise;
  await waitTurn();
  const rejectedBeforeDrain = settled;
  late.resolve(lateTexture);
  await pending;
  assert.equal(rejectedBeforeDrain, false, 'map preparation must drain late successful textures before rejecting');
  assert.equal(error, failure);
  assert.ok(tracked.includes(lateTexture), 'the late texture is registered for cleanup');
});


test('a hearth input failure aborts siblings promptly and drains their late parse', async () => {
  const late = deferred(), failing = deferred(), firstStarted = deferred(), secondStarted = deferred();
  const geometry = new BufferGeometry(), material = new MeshBasicMaterial(), group = new Group();
  group.add(new Mesh(geometry, material));
  let geometryDisposals = 0, materialDisposals = 0, parseSignal, reported;
  geometry.addEventListener('dispose', () => geometryDisposals++);
  material.addEventListener('dispose', () => materialDisposals++);
  globalThis.__hearthLoadFixture = (path, signal) => {
    if (path === 'world/scene-hearth.glb') { parseSignal = signal; firstStarted.resolve(); return late.promise; }
    if (path === 'world/v7/scanned-hearth.glb') { secondStarted.resolve(); return failing.promise; }
    return Promise.resolve({ scene: new Group() });
  };
  const scheduler = api.createStartupLoadScheduler(); scheduler.finishCastPhase();
  const failure = new Error('Scanned hearth failed');
  let settled = false, result;
  const pending = api.WorldStage.create(name => name, new Vector3(), {
    diagnostics: [], loadAsync: async () => new Texture(),
  }, undefined, scheduler, error => { reported = error; }).then(
    () => { settled = true; }, error => { settled = true; result = error; },
  );
  try {
    await Promise.all([firstStarted.promise, secondStarted.promise]);
    failing.reject(failure);
    await waitTurn();
    assert.equal(reported, failure, 'the original failure is reported before a non-cancellable parse finishes');
    assert.equal(parseSignal.aborted, true, 'the sibling parse receives cancellation promptly');
    assert.equal(settled, false, 'cleanup still waits for the late parse');
    late.resolve({ scene: group });
    await pending;
    assert.equal(result, failure);
    assert.equal(geometryDisposals, 1);
    assert.equal(materialDisposals, 1);
  } finally {
    late.resolve({ scene: group });
    delete globalThis.__hearthLoadFixture;
  }
});

test('bark fallbacks follow the actual sixteen retained source materials', () => {
  const group = new api.RuntimeGroup();
  for (let index = 1; index <= 16; index++) {
    const material = new api.RuntimeMaterial();
    material.map = new api.RuntimeTexture();
    material.normalMap = new api.RuntimeTexture();
    material.roughnessMap = new api.RuntimeTexture();
    const mesh = new api.RuntimeMesh(undefined, material);
    mesh.name = `V8_Hearth_Log_${String(index).padStart(2, '0')}`;
    group.add(mesh);
  }
  assert.equal(api.requiresV11BarkFallback(group), false);
  group.children[4].material.normalMap = null;
  assert.equal(api.requiresV11BarkFallback(group), true);
  group.children[4].material.normalMap = new api.RuntimeTexture();
  group.remove(group.children[0]);
  assert.equal(api.requiresV11BarkFallback(group), true);
});

test('independent hearth maps start before the log-bed bark decision', async () => {
  const decision = deferred(), requested = [];
  const loader = { diagnostics: [], loadAsync: async path => { requested.push(path); return new api.RuntimeTexture(); } };
  const pending = api.loadV11HearthMaps(name => name, loader, decision.promise);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(requested.length, 4);
  assert.ok(requested.includes('world/v8/ground-char-nor_gl.webp'));
  assert.ok(requested.every(path => !path.includes('12-charred-bark')));
  decision.resolve(false);
  const maps = await pending;
  assert.equal(maps.all.length, 4);
  assert.equal(maps.barkColor, undefined);
  assert.equal(requested.length, 4);
  const fallbackPaths = [];
  await api.loadV11HearthMaps(name => name, { diagnostics: [], loadAsync: async path => { fallbackPaths.push(path); return new api.RuntimeTexture(); } }, true);
  assert.equal(fallbackPaths.length, 7);
  assert.equal(fallbackPaths.filter(path => path.includes('12-charred-bark')).length, 3);
});

test('a failed hearth map aborts siblings promptly and releases a late texture', async () => {
  const late = deferred(), failing = deferred(), lateStarted = deferred(), failureStarted = deferred();
  const lateTexture = new Texture(), failure = new Error('Hearth emission failed');
  let disposals = 0, reported, settled = false, result;
  lateTexture.addEventListener('dispose', () => disposals++);
  globalThis.__hearthLoadFixture = async () => ({ scene: new Group() });
  const pending = api.WorldStage.create(name => name, new Vector3(), {
    diagnostics: [],
    loadAsync(path) {
      if (path.includes('crack-emission-mask')) { failureStarted.resolve(); return failing.promise; }
      if (path === 'world/v8/ground-char-rough.jpg') { lateStarted.resolve(); return late.promise; }
      return Promise.resolve(new Texture());
    },
  }, undefined, undefined, error => { reported = error; }).then(
    () => { settled = true; }, error => { settled = true; result = error; },
  );
  try {
    await Promise.all([lateStarted.promise, failureStarted.promise]);
    failing.reject(failure);
    await waitTurn();
    assert.equal(reported, failure, 'the failure is reported while the texture is still decoding');
    assert.equal(settled, false, 'world cleanup must wait for the late texture');
    late.resolve(lateTexture);
    await pending;
    assert.equal(result, failure);
    assert.equal(disposals, 1, 'the late texture is disposed exactly once');
  } finally {
    late.resolve(lateTexture);
    delete globalThis.__hearthLoadFixture;
  }
});
