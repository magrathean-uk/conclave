import { createReadStream } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGunzip } from 'node:zlib';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
const manifest = JSON.parse(await readFile(join(root, 'asset-manifest.json'), 'utf8'));
if (manifest.version !== 1 || manifest.base !== 'assets/' || !manifest.originals || !manifest.files) throw new Error('Invalid asset manifest.');
const safe = (name) => typeof name === 'string' && /^[A-Za-z0-9_./-]+$/.test(name) && !name.startsWith('/') && name.split('/').every((part) => part && part !== '.' && part !== '..');
let count = 0, bytes = 0;
for (const [name, original] of Object.entries(manifest.originals)) {
  if (!safe(name) || !Number.isSafeInteger(original.bytes) || original.bytes <= 0 || !/^[a-f0-9]{64}$/.test(original.sha256)) throw new Error(`Invalid asset metadata: ${name}`);
  const packed = manifest.files[name];
  let stream, completion;
  if (packed) {
    if (!Array.isArray(packed.chunks) || !packed.chunks.length || packed.originalBytes !== original.bytes) throw new Error(`Invalid chunk metadata: ${name}`);
    for (const [index, chunk] of packed.chunks.entries()) if (!safe(chunk) || chunk !== `${name}.part-${String(index).padStart(4, '0')}.bin`) throw new Error(`Invalid chunk name: ${name}`);
    const source = Readable.from((async function* () { for (const chunk of packed.chunks) yield* createReadStream(join(root, 'assets', chunk)); })());
    stream = createGunzip();
    completion = pipeline(source, stream);
    completion.catch(() => {});
  } else stream = createReadStream(join(root, 'assets', name));
  const hash = createHash('sha256');
  let size = 0;
  try {
    for await (const part of stream) { hash.update(part); size += part.length; }
    if (completion) await completion;
  } finally { stream.destroy(); if (completion) await completion.catch(() => {}); }
  if (size !== original.bytes || hash.digest('hex') !== original.sha256) throw new Error(`Asset bytes differ from the recorded original: ${name}`);
  count++; bytes += size;
}
for (const name of Object.keys(manifest.files)) if (!Object.hasOwn(manifest.originals, name)) throw new Error(`Unlisted packed asset: ${name}`);
console.log(`Verified ${count} decoded assets (${bytes} bytes) against the recorded SHA-256 values.`);
