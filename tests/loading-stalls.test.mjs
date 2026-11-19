import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('..', import.meta.url));
const compiled = await build({
  stdin: { contents: "export { loadIndexLods } from './src/index-lod.ts'; export * from './src/load-progress.ts'; export { createCompressedTextureLoader } from './src/compressed-textures.ts'; export { Texture } from 'three';", resolveDir: root, loader: 'ts' },
  bundle: true, platform: 'node', format: 'esm', write: false,
});
const api = await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].contents).toString('base64')}`);

async function within(promise, ms = 400) {
  let timer;
  try {
    return await Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Request stayed pending past the test deadline')), ms); })]);
  } finally { clearTimeout(timer); }
}

async function withServer(check) {
  let closed, started;
  const stallClosed = new Promise(resolve => { closed = resolve; });
  const stallStarted = new Promise(resolve => { started = resolve; });
  const server = createServer((req, res) => {
    if (req.url === '/good') {
      const data = new Uint32Array([0x31444f4c, 1, 3, 0, 1, 2]);
      res.writeHead(200, { 'Content-Length': data.byteLength }); res.end(Buffer.from(data.buffer));
    } else if (req.url === '/scene-good') {
      res.writeHead(200, { 'Content-Type': 'application/json' }); res.end('{"scene":"ready"}');
    } else {
      res.on('close', closed);
      started();
      if (req.url !== '/headers') { res.writeHead(200, { 'Content-Length': 4096 }); res.write('A'); }
    }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try { await check(`http://127.0.0.1:${server.address().port}`, stallClosed, stallStarted); }
  finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
}

test('a stalled LOD body times out and a fresh request can succeed', async () => {
  await withServer(async (base, stallClosed) => {
    await assert.rejects(within(api.loadIndexLods(`${base}/stall`, { idleMs: 40 })), /No model data arrived/);
    await within(stallClosed);
    const lists = await within(api.loadIndexLods(`${base}/good`, { idleMs: 40 }));
    assert.deepEqual([...lists[0]], [0, 1, 2]);
  });
});

test('a stalled scene contract times out and a fresh request can succeed', async () => {
  await withServer(async (base, stallClosed) => {
    await assert.rejects(within(api.loadSceneData(`${base}/stall`, { idleMs: 40 })), /No model data arrived/);
    await within(stallClosed);
    assert.deepEqual(await within(api.loadSceneData(`${base}/scene-good`, { idleMs: 40 })), { scene: 'ready' });
  });
});

test('a stalled response before headers can be aborted by its caller', async () => {
  await withServer(async (base, stallClosed, stallStarted) => {
    const controller = new AbortController();
    const pending = api.loadIndexLods(`${base}/headers`, { signal: controller.signal, idleMs: 1000 });
    await within(stallStarted);
    controller.abort(new Error('Startup cancelled'));
    await assert.rejects(within(pending), /Startup cancelled/);
    await within(stallClosed);
  });
});

test('an original texture that stalls times out and the loader can retry', async () => {
  await withServer(async (base, stallClosed) => {
    let route = '/stall';
    const oldDocument = globalThis.document;
    globalThis.document = { createElementNS(_namespace, tag) {
      assert.equal(tag, 'img');
      const handlers = new Map();
      return {
        addEventListener(type, handler) { handlers.set(type, handler); },
        removeEventListener(type) { handlers.delete(type); },
        set src(value) {
          if (route === '/good') queueMicrotask(() => handlers.get('load')?.call(this));
          this.currentSrc = value;
        },
      };
    } };
    const renderer = { extensions: { has: () => false } };
    const loader = api.createCompressedTextureLoader(renderer, () => `${base}${route}`, () => {}, { idleMs: 40 });
    try {
      await assert.rejects(within(loader.loadAsync('world/v8/ground-earth-nor_gl.png')), /No model data arrived/);
      await within(stallClosed);
      route = '/good';
      const texture = await within(loader.loadAsync('world/v8/ground-earth-nor_gl.png'));
      assert.equal(texture.flipY, true);
      texture.dispose();
    } finally {
      loader.dispose();
      globalThis.document = oldDocument;
    }
  });
});

test('disposing the texture loader aborts a stalled transfer', async () => {
  await withServer(async (base, stallClosed, stallStarted) => {
    const renderer = { extensions: { has: () => false } };
    const loader = api.createCompressedTextureLoader(renderer, () => `${base}/stall`, () => {}, { idleMs: 1000 });
    const pending = loader.loadAsync('world/v8/ground-earth-nor_gl.png');
    await within(stallStarted);
    loader.dispose();
    await assert.rejects(within(pending), /disposed during load/);
    await within(stallClosed);
  });
});

test('disposing during image decode revokes its URL and disposes a late texture', async () => {
  await withServer(async base => {
    let image, imageStarted;
    const started = new Promise(resolve => { imageStarted = resolve; });
    const oldDocument = globalThis.document;
    const oldDispose = api.Texture.prototype.dispose;
    const oldRevoke = URL.revokeObjectURL;
    let disposals = 0, revocations = 0;
    api.Texture.prototype.dispose = function () { disposals++; return oldDispose.call(this); };
    URL.revokeObjectURL = function (url) { revocations++; return oldRevoke.call(this, url); };
    globalThis.document = { createElementNS() {
      const handlers = new Map();
      image = {
        addEventListener(type, handler) { handlers.set(type, handler); },
        removeEventListener(type) { handlers.delete(type); },
        set src(_value) { imageStarted(); },
        finish() { handlers.get('load')?.call(this); },
      };
      return image;
    } };
    const loader = api.createCompressedTextureLoader({ extensions: { has: () => false } }, () => `${base}/good`);
    try {
      const pending = loader.loadAsync('world/sky/overcast-blue-hour-v1.jpg');
      await within(started);
      loader.dispose();
      await assert.rejects(within(pending), /disposed during load/);
      assert.equal(revocations, 1);
      image.finish();
      await new Promise(resolve => setTimeout(resolve, 0));
      assert.equal(disposals, 1);
    } finally {
      loader.dispose();
      globalThis.document = oldDocument;
      api.Texture.prototype.dispose = oldDispose;
      URL.revokeObjectURL = oldRevoke;
    }
  });
});
