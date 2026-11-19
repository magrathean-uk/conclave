import { downloadModel, mapConcurrent, readModelResponse, updateLoad, withDownload } from './load-progress';
import type { DownloadOptions } from './load-progress';
import { downloadEmbeddedModel } from './embedded-model';
import type { EmbeddedModelAsset } from './embedded-model';

interface PackedAsset { originalBytes: number; packedBytes: number; mime: string; chunks: string[] }
interface WebManifest { version: 1; base: string; files: Record<string, PackedAsset>; direct?: Record<string, string> }
declare global {
  interface Window {
    __CONCLAVE_WEB_ASSET_MANIFEST__?: WebManifest;
    __CONCLAVE_EMBEDDED_MODELS__?: Record<string, EmbeddedModelAsset>;
  }
}
const safePath = (path: string): boolean => /^[a-zA-Z0-9_./-]+$/.test(path) && !path.startsWith('/') && !path.split('/').some(part => !part || part === '.' || part === '..');
const overrides = new Map<string, string>();
let checked: WebManifest | null | undefined;
export function validateWebManifest(value: unknown): WebManifest {
  const manifest = value as WebManifest;
  if (!manifest || manifest.version !== 1 || manifest.base !== 'assets/' || !manifest.files || typeof manifest.files !== 'object' || Array.isArray(manifest.files)) throw new Error('Invalid web asset manifest.');
  const entries = Object.entries(manifest.files);
  if (entries.length > 256) throw new Error('Too many packed web assets.');
  const usedChunks = new Set<string>();
  for (const [name, asset] of entries) {
    if (!safePath(name) || !asset || !Number.isSafeInteger(asset.originalBytes) || asset.originalBytes <= 0 || asset.originalBytes > 2 ** 31 || !Number.isSafeInteger(asset.packedBytes) || asset.packedBytes <= 0 || asset.packedBytes > 2 ** 31 || !/^(image\/[a-zA-Z0-9.+-]+|model\/gltf-binary|application\/octet-stream)$/.test(asset.mime) || !Array.isArray(asset.chunks) || !asset.chunks.length || asset.chunks.length > 256) throw new Error(`Invalid packed asset metadata: ${name}`);
    for (const chunk of asset.chunks) {
      if (!safePath(chunk)) throw new Error(`Invalid packed asset chunk: ${name}`);
      if (/^objects\/[0-9a-f]{64}\.bin$/.test(chunk)) continue;
      if (!chunk.startsWith(`${name}.part-`) || !/\.part-\d{4}\.bin$/.test(chunk) || usedChunks.has(chunk)) throw new Error(`Invalid packed asset chunk: ${name}`);
      usedChunks.add(chunk);
    }
  }
  const direct = manifest.direct ?? {};
  if (!direct || typeof direct !== 'object' || Array.isArray(direct) || Object.keys(direct).length > 1024) throw new Error('Invalid direct web asset map.');
  for (const [name, object] of Object.entries(direct)) {
    if (!safePath(name) || Object.prototype.hasOwnProperty.call(manifest.files, name) || !safePath(object) || !/^objects\/[0-9a-f]{64}\.[a-z0-9]{1,10}$/.test(object)) throw new Error(`Invalid direct web asset: ${name}`);
  }
  return manifest;
}
function manifest(): WebManifest | null {
  if (checked === undefined) checked = window.__CONCLAVE_ASSETS__ ? null : window.__CONCLAVE_WEB_ASSET_MANIFEST__ ? validateWebManifest(window.__CONCLAVE_WEB_ASSET_MANIFEST__) : null;
  return checked;
}
export function webAssetUrl(name: string): string {
  const config = manifest();
  const direct = config?.direct?.[name];
  return window.__CONCLAVE_ASSETS__?.[name] ?? overrides.get(name) ?? (config ? `${config.base}${direct ?? name}` : `assets/${name}`);
}

export async function unpackWebAsset(url: string, asset: PackedAsset, base: string, options: DownloadOptions = {}): Promise<ArrayBuffer> {
  if (typeof DecompressionStream === 'undefined') throw new Error('This browser cannot decompress the web scene. Please use a current browser.');
  return withDownload(url, options, async (signal, tick, fetcher) => {
    let index = 0, packed = 0;
    let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
    updateLoad(url, { received: 0, total: asset.packedBytes, phase: 'download' });
    const source = new ReadableStream<Uint8Array>({
      async pull(controller) {
        try {
          while (true) {
            if (!reader) {
              if (index === asset.chunks.length) {
                if (packed !== asset.packedBytes) throw new Error('Packed scene download length differs from its manifest.');
                controller.close(); return;
              }
              const response = await fetcher(`${base}${asset.chunks[index++]}`, { signal });
              if (!response.ok || !response.body) throw new Error(`Unable to download a scene chunk (${response.status}).`);
              reader = response.body.getReader();
            }
            const { value, done } = await reader.read();
            if (done) { reader.releaseLock(); reader = null; continue; }
            packed += value.byteLength;
            if (packed > asset.packedBytes) throw new Error('Packed scene download exceeded its manifest length.');
            tick(); updateLoad(url, { received: packed });
            controller.enqueue(value); return;
          }
        } catch (error) { await reader?.cancel(error).catch(() => {}); reader?.releaseLock(); reader = null; controller.error(error); }
      },
      async cancel(reason) { await reader?.cancel(reason).catch(() => {}); reader?.releaseLock(); reader = null; },
    });
    // The gzip stream crosses chunk boundaries. Never assemble a packed buffer.
    const decoded = source.pipeThrough(new DecompressionStream('gzip'));
    return readModelResponse(new Response(decoded, { headers: { 'content-length': String(asset.originalBytes) } }), () => {});
  });
}
export function downloadWebModel(url: string, options: DownloadOptions = {}): Promise<ArrayBuffer> {
  const embeddedName = url.startsWith('assets/') ? url.slice('assets/'.length) : null;
  const embedded = embeddedName && window.__CONCLAVE_EMBEDDED_MODELS__?.[embeddedName];
  if (embedded) return downloadEmbeddedModel(embedded, options.signal, (received, total) => updateLoad(url, { received, total, phase: 'download' }));
  const config = manifest();
  const logicalName = config && url.startsWith(config.base) ? url.slice(config.base.length) : null;
  const asset = config && logicalName ? config.files[logicalName] : null;
  return asset ? unpackWebAsset(url, asset, config!.base, options) : downloadModel(url, options);
}
export async function prepareWebImages(signal: AbortSignal): Promise<void> {
  const config = manifest();
  if (!config) return;
  const images = Object.entries(config.files).filter(([name]) => !name.endsWith('.glb'));
  const controller = new AbortController();
  const abort = () => controller.abort(signal.reason);
  signal.addEventListener('abort', abort, { once: true });
  if (signal.aborted) abort();
  try {
    await mapConcurrent(images, 2, async ([name, asset]) => {
      try {
        if (!asset.mime.startsWith('image/')) throw new Error(`Unsupported packed web image: ${name}`);
        const bytes = await unpackWebAsset(`${config.base}${name}`, asset, config.base, { signal: controller.signal });
        if (controller.signal.aborted) throw controller.signal.reason;
        overrides.set(name, URL.createObjectURL(new Blob([bytes], { type: asset.mime })));
        updateLoad(`${config.base}${name}`, { phase: 'complete' });
      } catch (error) { controller.abort(error); throw error; }
    });
  } finally { signal.removeEventListener('abort', abort); }
}
export function releaseWebImages(): void { for (const url of overrides.values()) URL.revokeObjectURL(url); overrides.clear(); }
