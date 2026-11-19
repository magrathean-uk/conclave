// Full-resolution world derivatives; originals are retained as the recovery path.
// @ts-expect-error Three is consumed as an untyped runtime module in this app.
import { LoadingManager, NoColorSpace, SRGBColorSpace, TextureLoader } from 'three';
// @ts-expect-error Three example modules have no local declarations.
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { downloadModel } from './load-progress';
import type { DownloadOptions } from './load-progress';

export type TextureAssetUrl = (name: string) => string;
export type TextureDiagnostic = {
  source: string;
  mode: 'compressed' | 'original' | 'fallback';
  reason?: string;
  format?: number;
  width?: number;
  height?: number;
  mipLevels?: number;
  transcodedBufferBytes?: number;
};
const sourceSpecs: Array<[string, 'srgb' | 'linear', boolean]> = [
  ['world/v8/ground-earth-diff.jpg', 'srgb', true],
  ['world/v8/ground-char-diff.jpg', 'srgb', true],
  ['world/v8/ground-char-nor_gl.webp', 'linear', true],
  ['world/v8/ground-earth-rough.png', 'linear', true],
  ['world/v8/ground-earth-nor_gl.png', 'linear', true],
  ['world/v8/ground-needles-diff.jpg', 'srgb', true],
  ['world/v9/grass-dry-4k.jpg', 'srgb', false],
  ['world/v11/hearth/12-charred-bark/base-color.jpg', 'srgb', false],
  ['world/v11/hearth/12-charred-bark/normal-opengl.png', 'linear', false],
  ['world/v11/hearth/12-charred-bark/roughness.png', 'linear', false],
  ['world/v11/hearth/14-ash-coals/base-color.jpg', 'srgb', true],
  ['world/v11/hearth/14-ash-coals/normal-opengl.png', 'linear', true],
  ['world/v11/hearth/14-ash-coals/roughness.jpg', 'linear', true],
];
export const COMPRESSED_WORLD_TEXTURES = Object.fromEntries(sourceSpecs.map(([source, colorSpace, flipY]) => [source, {
  path: `world/compressed/${source.slice('world/'.length).replace(/\.[^.]+$/, '.ktx2')}`,
  colorSpace, flipY,
}])) as Record<string, { path: string; colorSpace: 'srgb' | 'linear'; flipY: boolean }>;

/** Pass original asset names to loadAsync(), not resolved Blob URLs.
 * Uses the supplied live renderer's actual capabilities. One instance serves
 * world and hearth. Keep alive until scene teardown, then call dispose().
 */
export function createCompressedTextureLoader(
  renderer: { extensions: { has(name: string): boolean } },
  assetUrl: TextureAssetUrl,
  onDiagnostic: (entry: TextureDiagnostic) => void = () => {},
  downloadOptions: DownloadOptions = {},
) {
  const diagnostics: TextureDiagnostic[] = [];
  const record = (entry: TextureDiagnostic): void => {
    diagnostics.push(entry);
    if (entry.mode === 'fallback') console.warn('[world textures] Original fallback', entry);
    try { onDiagnostic(entry); } catch (error) { console.warn('[world textures] Diagnostic callback failed', error); }
  };
  const manager = new LoadingManager();
  // KTX2Loader concatenates filenames to transcoderPath. A Blob URL is not a
  // directory: resolve each decoder asset individually using this manager.
  manager.setURLModifier((url: string): string => {
    if (url === 'basis_transcoder.js' || url === 'basis_transcoder.wasm') {
      return assetUrl(`world/compressed/basis/${url}`);
    }
    return url;
  });
  const original = new TextureLoader();
  const ktx = new KTX2Loader(manager).setTranscoderPath('').setWorkerLimit(2);
  let availability: string | undefined;
  try {
    ktx.detectSupport(renderer);
    if (!['WEBGL_compressed_texture_astc', 'EXT_texture_compression_bptc', 'WEBGL_compressed_texture_s3tc', 'WEBGL_compressed_texture_etc', 'WEBGL_compressed_texture_etc1', 'WEBGL_compressed_texture_pvrtc', 'WEBKIT_WEBGL_compressed_texture_pvrtc'].some(name => renderer.extensions.has(name))) {
      availability = 'Renderer exposes no supported GPU block-compressed texture format';
    }
    if (typeof Worker === 'undefined' || typeof WebAssembly === 'undefined') availability = 'Worker or WebAssembly unavailable';
  } catch (error) { availability = String(error); }
  let disposed = false;
  let decoderDisposed = false;
  let initSettled = false;
  let guardedInit: Promise<unknown> | undefined;
  const pendingCancels = new Set<() => void>();
  const lifetime = new AbortController();
  const abortLoads = (): void => {
    lifetime.abort(downloadOptions.signal?.reason ?? new Error('World texture loader disposed during load'));
    for (const cancel of pendingCancels) cancel();
  };
  downloadOptions.signal?.addEventListener('abort', abortLoads, { once: true });
  if (downloadOptions.signal?.aborted) abortLoads();
  const releaseDecoder = (): void => {
    // Three 0.180 init creates its worker Blob after decoder downloads settle.
    // Disposing earlier does not prevent that creation or future worker jobs.
    // Wait for settlement, then revoke the Blob and balance its loader counter.
    if (!decoderDisposed && initSettled && ktx.transcoderPending) {
      ktx.dispose(); decoderDisposed = true;
    }
  };
  const originalInit = ktx.init.bind(ktx);
  ktx.init = (): Promise<unknown> => {
    if (disposed) return Promise.reject(new Error('World texture loader disposed before decoder initialization'));
    if (!guardedInit) {
      try {
        guardedInit = Promise.resolve(originalInit()).then(value => {
          initSettled = true;
          if (disposed) { releaseDecoder(); throw new Error('World texture loader disposed during decoder initialization'); }
          return value;
        }, error => {
          initSettled = true;
          if (disposed) releaseDecoder();
          throw error;
        });
      } catch (error) {
        initSettled = true;
        if (disposed) releaseDecoder();
        return Promise.reject(error);
      }
    }
    return guardedInit;
  };
  // Protect the microtask boundary between guarded init and _createTexture's
  // worker post, as well as jobs whose texture download completes after teardown.
  const originalPost = ktx.workerPool.postMessage.bind(ktx.workerPool);
  ktx.workerPool.postMessage = (...args: unknown[]): Promise<unknown> => disposed
    ? Promise.reject(new Error('World texture loader disposed before worker dispatch'))
    : originalPost(...args);
  // A decoder worker error may leave a Three worker job pending. Bound that
  // wait so CSP/wasm failures cannot indefinitely prevent original fallback.
  const bounded = <T>(pending: Promise<T>): Promise<T> => new Promise((resolve, reject) => {
    let settled = false;
    const finish = (action: () => void): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      pendingCancels.delete(cancel);
      action();
    };
    const cancel = (): void => finish(() => reject(lifetime.signal.reason ?? new Error('World texture loader disposed during decode')));
    const timer = setTimeout(() => finish(() => reject(new Error('Texture decoder exceeded 30-second startup limit'))), 30000);
    pendingCancels.add(cancel);
    pending.then(value => finish(() => resolve(value)), error => finish(() => reject(error)));
  });
  return {
    diagnostics,
    async loadAsync(source: string) {
      if (disposed || lifetime.signal.aborted) throw lifetime.signal.reason ?? new Error('World texture loader has been disposed');
      const spec = COMPRESSED_WORLD_TEXTURES[source];
      let failure = availability;
      if (spec && !failure) {
        let timedOut = false;
        try {
          const pending = ktx.loadAsync(assetUrl(spec.path)).then((texture: any) => {
            if (timedOut || disposed) { texture.dispose(); if (disposed) releaseDecoder(); throw new Error('Texture completed after timeout or disposal'); }
            return texture;
          });
          const texture: any = await bounded(pending);
          // GPU-compressed uploads cannot apply UNPACK_FLIP_Y_WEBGL. The
          // encoder already applied the exact original texture orientation.
          texture.flipY = false;
          texture.colorSpace = spec.colorSpace === 'srgb' ? SRGBColorSpace : NoColorSpace;
          texture.userData.compressedSource = source;
          texture.userData.originalFlipY = spec.flipY;
          record({ source, mode: 'compressed', format: texture.format, width: texture.image.width, height: texture.image.height, mipLevels: texture.mipmaps.length, transcodedBufferBytes: texture.mipmaps.reduce((sum: number, mip: { data: { byteLength: number } }) => sum + mip.data.byteLength, 0) });
          return texture;
        } catch (error) {
          timedOut = true;
          failure = String(error);
        }
      }
      if (disposed || lifetime.signal.aborted) { releaseDecoder(); throw lifetime.signal.reason ?? new Error('World texture loader disposed during load'); }
      const mime = /\.png$/i.test(source) ? 'image/png' : /\.jpe?g$/i.test(source) ? 'image/jpeg' : /\.webp$/i.test(source) ? 'image/webp' : '';
      const blob = new Blob([await downloadModel(assetUrl(source), { ...downloadOptions, signal: lifetime.signal })], { type: mime });
      if (disposed || lifetime.signal.aborted) throw lifetime.signal.reason ?? new Error('World texture loader disposed during original load');
      const objectUrl = URL.createObjectURL(blob);
      let timedOut = false;
      let texture: any;
      try {
        const pending = original.loadAsync(objectUrl).then((result: any) => {
          if (timedOut || disposed || lifetime.signal.aborted) { result.dispose(); throw lifetime.signal.reason ?? new Error('Texture completed after timeout or disposal'); }
          return result;
        });
        try { texture = await bounded(pending); } catch (error) { timedOut = true; throw error; }
      } finally { URL.revokeObjectURL(objectUrl); }
      if (spec) {
        texture.flipY = spec.flipY;
        texture.colorSpace = spec.colorSpace === 'srgb' ? SRGBColorSpace : NoColorSpace;
      }
      record({ source, mode: spec ? 'fallback' : 'original', ...(spec ? { reason: failure } : {}) });
      return texture;
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      abortLoads();
      downloadOptions.signal?.removeEventListener('abort', abortLoads);
      releaseDecoder();
    },
  };
}
export type WorldTextureLoader = ReturnType<typeof createCompressedTextureLoader>;
