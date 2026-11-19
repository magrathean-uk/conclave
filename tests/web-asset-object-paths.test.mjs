import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { test } from 'node:test';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const compiled = await build({
  entryPoints: [`${root}/src/web-assets.ts`],
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false,
});
const moduleSource = Buffer.from(compiled.outputFiles[0].contents).toString('base64');
let importId = 0;
async function moduleWithWindow(windowValue) {
  globalThis.window = windowValue;
  return import(`data:text/javascript;base64,${moduleSource}#asset-test-${importId++}`);
}

test('new object manifests route direct assets and packed chunks by immutable object path', async () => {
  const packed = gzipSync(Buffer.from('glTF test bytes'));
  const splitAt = Math.floor(packed.byteLength / 2);
  const chunks = [packed.subarray(0, splitAt), packed.subarray(splitAt)];
  const chunkHashes = chunks.map((chunk, index) => `${String(index + 1).repeat(64)}`);
  const directHash = 'a'.repeat(64);
  const calls = [];
  const api = await moduleWithWindow({
    __CONCLAVE_WEB_ASSET_MANIFEST__: {
      version: 1,
      base: 'assets/',
      files: {
        'cast/demo.glb': {
          originalBytes: Buffer.byteLength('glTF test bytes'),
          packedBytes: packed.byteLength,
          mime: 'model/gltf-binary',
          chunks: chunkHashes.map(hash => `objects/${hash}.bin`),
        },
      },
      direct: { 'world/compressed/basis/basis_transcoder.wasm': `objects/${directHash}.wasm` },
    },
  });

  assert.equal(api.webAssetUrl('cast/demo.glb'), 'assets/cast/demo.glb');
  assert.equal(api.webAssetUrl('world/compressed/basis/basis_transcoder.wasm'), `assets/objects/${directHash}.wasm`);
  const result = await api.downloadWebModel('assets/cast/demo.glb', {
    idleMs: 1000,
    fetcher: async url => {
      calls.push(url);
      const index = calls.length - 1;
      return new Response(chunks[index]);
    },
  });
  assert.equal(Buffer.from(result).toString(), 'glTF test bytes');
  assert.deepEqual(calls, chunkHashes.map(hash => `assets/objects/${hash}.bin`));
});

test('legacy logical chunk manifests and embedded URL overrides remain supported', async () => {
  const packed = gzipSync(Buffer.from('legacy model bytes'));
  const api = await moduleWithWindow({
    __CONCLAVE_WEB_ASSET_MANIFEST__: {
      version: 1,
      base: 'assets/',
      files: {
        'cast/legacy.glb': {
          originalBytes: Buffer.byteLength('legacy model bytes'),
          packedBytes: packed.byteLength,
          mime: 'model/gltf-binary',
          chunks: ['cast/legacy.glb.part-0000.bin'],
        },
      },
    },
  });
  assert.equal(api.webAssetUrl('cast/legacy.glb'), 'assets/cast/legacy.glb');
  const result = await api.downloadWebModel('assets/cast/legacy.glb', {
    idleMs: 1000,
    fetcher: async url => {
      assert.equal(url, 'assets/cast/legacy.glb.part-0000.bin');
      return new Response(packed);
    },
  });
  assert.equal(Buffer.from(result).toString(), 'legacy model bytes');

  const overrideApi = await moduleWithWindow({ __CONCLAVE_ASSETS__: { 'cast/offline.glb': 'assets/cast/offline.glb' } });
  assert.equal(overrideApi.webAssetUrl('cast/offline.glb'), 'assets/cast/offline.glb');

  const embeddedBytes = Uint8Array.from([0, 1, 254, 255]);
  const embeddedId = 'conclave-model-0-0';
  const oldDocument = globalThis.document;
  globalThis.document = { getElementById: id => id === embeddedId ? {
    textContent: btoa(String.fromCharCode(...embeddedBytes)),
    remove() {},
  } : null };
  try {
    const embeddedApi = await moduleWithWindow({
      __CONCLAVE_WEB_ASSET_MANIFEST__: {
        version: 1,
        base: 'assets/',
        files: {
          'cast/embedded.glb': {
            originalBytes: embeddedBytes.byteLength,
            packedBytes: 1,
            mime: 'model/gltf-binary',
            chunks: [`objects/${'c'.repeat(64)}.bin`],
          },
        },
      },
      __CONCLAVE_EMBEDDED_MODELS__: { 'cast/embedded.glb': { bytes: embeddedBytes.byteLength, chunks: [embeddedId] } },
    });
    const loaded = await embeddedApi.downloadWebModel(embeddedApi.webAssetUrl('cast/embedded.glb'));
    assert.deepEqual([...new Uint8Array(loaded)], [...embeddedBytes]);
  } finally { globalThis.document = oldDocument; }
});

test('object manifest validation rejects path traversal and non-canonical extensions', async () => {
  const api = await moduleWithWindow({});
  const base = { version: 1, base: 'assets/', files: {} };
  assert.throws(() => api.validateWebManifest({ ...base, direct: { 'bad/asset.bin': 'objects/../secret.bin' } }), /Invalid direct web asset/);
  assert.throws(() => api.validateWebManifest({ ...base, direct: { 'bad/asset.bin': `objects/${'b'.repeat(64)}.WASM` } }), /Invalid direct web asset/);
  assert.throws(() => api.validateWebManifest({ ...base, direct: { 'bad/asset.bin': `objects/${'b'.repeat(64)}.extensionlong` } }), /Invalid direct web asset/);
});
