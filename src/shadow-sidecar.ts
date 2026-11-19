import { shadowGeometryIdentity } from './shadow-identity';

export const CAST_SHADOW_SIDECAR_SHA256 = '893f3972a6df2f7ab0504c04c9f5be3c8524068e244de36b97f9c38ab60f8268';
export const CAST_SHADOW_SIDECAR_PATH = 'world/optimized/cast-shadow-lods-v1.bin';

const MAX_PACKED_BYTES = 4 * 1024 * 1024;
const MAX_RAW_BYTES = 8 * 1024 * 1024;

type ShadowGroup = { start: number; count: number; materialIndex: number };
export type ShadowRecord = {
  name: string;
  identity: string;
  inputVertices: number;
  inputIndices: number;
  target: number;
  indices: Uint32Array;
  groups: ShadowGroup[];
  relativeError: number;
};
export type ShadowSidecar = ReadonlyMap<string, readonly ShadowRecord[]>;
export type ShadowMatch = { geometry: any; records: readonly ShadowRecord[] };

const shaHex = (value: ArrayBuffer): string =>
  [...new Uint8Array(value)].map(byte => byte.toString(16).padStart(2, '0')).join('');
const positive = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n > 0;
const nonnegative = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;

/** Parse only an independently hashed, decompressed sidecar. */
export function parseShadowSidecar(raw: ArrayBuffer): ShadowSidecar {
  if (raw.byteLength < 8 || raw.byteLength > MAX_RAW_BYTES) throw new Error('Invalid shadow sidecar size.');
  const bytes = new Uint8Array(raw);
  const view = new DataView(raw);
  if (bytes[0] !== 67 || bytes[1] !== 83 || bytes[2] !== 76 || bytes[3] !== 49) {
    throw new Error('Invalid shadow sidecar magic.');
  }
  const headerLength = view.getUint32(4, true);
  const dataStart = 8 + headerLength;
  if (headerLength < 2 || dataStart > raw.byteLength) throw new Error('Invalid shadow sidecar header.');
  const header = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(8, dataStart)));
  if (header?.version !== 1 || !Array.isArray(header.entries) || !header.entries.length || header.entries.length > 128) {
    throw new Error('Invalid shadow sidecar records.');
  }

  const buckets = new Map<string, ShadowRecord[]>();
  let cursor = 0;
  for (const item of header.entries) {
    if (typeof item.name !== 'string' || !item.name || item.name.length > 256 || !/^[0-9a-f]{64}$/.test(item.identity) ||
        !positive(item.inputVertices) || !positive(item.inputIndices) || !positive(item.target) || !nonnegative(item.offset) ||
        !positive(item.count) || item.count % 3 !== 0 || item.offset !== cursor || item.offset + item.count * 4 > raw.byteLength - dataStart ||
        !Array.isArray(item.groups) || item.groups.length > 256 || typeof item.relativeError !== 'number' || !Number.isFinite(item.relativeError)) {
      throw new Error('Invalid shadow sidecar entry.');
    }
    let grouped = 0;
    const groups: ShadowGroup[] = item.groups.map((group: any) => {
      if (!nonnegative(group.start) || !positive(group.count) || group.count % 3 !== 0 ||
          group.start !== grouped || !nonnegative(group.materialIndex)) {
        throw new Error('Invalid shadow sidecar group.');
      }
      grouped += group.count;
      return { start: group.start, count: group.count, materialIndex: group.materialIndex };
    });
    if (grouped !== item.count) throw new Error('Incomplete shadow sidecar groups.');

    const indices = new Uint32Array(item.count);
    for (let i = 0; i < indices.length; i++) indices[i] = view.getUint32(dataStart + item.offset + i * 4, true);
    cursor += item.count * 4;
    const entry: ShadowRecord = {
      name: item.name,
      identity: item.identity,
      inputVertices: item.inputVertices,
      inputIndices: item.inputIndices,
      target: item.target,
      indices,
      groups,
      relativeError: item.relativeError,
    };
    const prior = buckets.get(item.name) ?? [];
    if (prior.some(other => other.identity === entry.identity && other.target === entry.target)) {
      throw new Error('Duplicate shadow sidecar entry.');
    }
    prior.push(entry);
    buckets.set(item.name, prior);
  }
  if (dataStart + cursor !== raw.byteLength) throw new Error('Trailing shadow sidecar bytes.');
  return buckets;
}

/** Missing, stale, malformed, unsupported or slow assets use the original path. */
export async function loadShadowSidecar(
  url: string,
  signal?: AbortSignal,
  fetcher: typeof fetch = fetch,
  subtle: SubtleCrypto | undefined = globalThis.crypto?.subtle,
): Promise<ShadowSidecar | null> {
  if (!subtle || typeof DecompressionStream === 'undefined' || signal?.aborted) return null;
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener('abort', abort, { once: true });
  if (signal?.aborted) abort();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetcher(url, { signal: controller.signal });
    if (!response.ok) return null;
    const declared = Number(response.headers.get('content-length'));
    if (Number.isFinite(declared) && declared > MAX_PACKED_BYTES) return null;
    const packed = await response.arrayBuffer();
    if (controller.signal.aborted || !packed.byteLength || packed.byteLength > MAX_PACKED_BYTES ||
        shaHex(await subtle.digest('SHA-256', packed)) !== CAST_SHADOW_SIDECAR_SHA256) return null;
    const stream = new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'));
    const raw = await new Response(stream).arrayBuffer();
    if (controller.signal.aborted) return null;
    return parseShadowSidecar(raw);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}

/** Hash only plausible names/sizes; each hit requires a full input fingerprint. */
export async function matchShadowSidecar(
  sidecar: ShadowSidecar | null,
  meshes: readonly any[],
  hints: ReadonlyMap<any, any>,
  isDisposed: () => boolean = () => false,
  subtle: SubtleCrypto | undefined = globalThis.crypto?.subtle,
): Promise<Map<any, ShadowMatch>> {
  const matched = new Map<any, ShadowMatch>();
  if (!sidecar || !subtle || isDisposed()) return matched;
  const jobs = meshes.flatMap(source => {
    const geometry = hints.get(source) ?? source.geometry;
    const vertices = geometry?.attributes?.position?.count;
    const indices = geometry?.index?.count ?? vertices;
    const records = (sidecar.get(source?.name) ?? []).filter(entry =>
      entry.inputVertices === vertices && entry.inputIndices === indices,
    );
    return records.length ? [{ source, geometry, records }] : [];
  });
  let cursor = 0;
  const worker = async (): Promise<void> => {
    while (!isDisposed()) {
      const job = jobs[cursor++];
      if (!job) return;
      try {
        const identity = await shadowGeometryIdentity(job.source, job.geometry, subtle);
        const records = job.records.filter(entry => entry.identity === identity);
        if (records.length && !isDisposed()) matched.set(job.source, { geometry: job.geometry, records });
      } catch {
        // Unsupported or changed geometry takes the original simplifier.
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, jobs.length) }, () => worker()));
  return matched;
}
