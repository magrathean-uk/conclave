import { build } from 'esbuild';
import { cp, lstat, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const assetRoot = join(root, 'assets');
const out = resolve(process.env.CONCLAVE_OUTDIR || join(root, 'public'));
if (out === root || root.startsWith(out + sep) || out === assetRoot || assetRoot.startsWith(out + sep) || out.startsWith(assetRoot + sep)) {
  throw new Error('The output directory must not contain the source.');
}
// This source package includes the assets for the fixed native-QHD balanced path.
const quality = await readFile(join(root, 'src/render-quality.ts'), 'utf8');
const flags = [...quality.matchAll(/^\s*export\s+const\s+(QHD_RENDERING|BALANCED_RENDERING|ADAPTIVE_RENDERING)\s*=\s*(true|false)\s*;/gm)];
const expectedFlags = new Map([['QHD_RENDERING', 'true'], ['BALANCED_RENDERING', 'true'], ['ADAPTIVE_RENDERING', 'false']]);
if (flags.length !== expectedFlags.size || flags.some(([, flag, value]) => expectedFlags.get(flag) !== value) || new Set(flags.map(([, flag]) => flag)).size !== expectedFlags.size) {
  throw new Error('Render mode changed; update the asset closure before building.');
}
const manifest = JSON.parse(await readFile(join(root, 'asset-manifest.json'), 'utf8'));
if (manifest.version !== 1 || manifest.base !== 'assets/' || !manifest.files || !manifest.originals) throw new Error('Invalid asset manifest.');
const safePath = (name) => typeof name === 'string' && /^[A-Za-z0-9_./-]+$/.test(name) && !name.startsWith('/') && name.split('/').every((part) => part && part !== '.' && part !== '..');
const expected = new Map();
for (const [name, original] of Object.entries(manifest.originals)) {
  if (!safePath(name) || !Number.isSafeInteger(original.bytes) || original.bytes <= 0 || !/^[a-f0-9]{64}$/.test(original.sha256)) throw new Error(`Invalid original asset: ${name}`);
  const packed = manifest.files[name];
  if (!packed) {
    if (expected.has(name)) throw new Error(`Duplicate asset: ${name}`);
    expected.set(name, original.bytes);
    continue;
  }
  if (packed.originalBytes !== original.bytes || !Number.isSafeInteger(packed.packedBytes) || packed.packedBytes <= 0 || !Array.isArray(packed.chunks) || !packed.chunks.length || !/^(model\/gltf-binary|image\/[A-Za-z0-9.+-]+)$/.test(packed.mime)) throw new Error(`Invalid packed asset: ${name}`);
  let total = 0;
  for (let i = 0; i < packed.chunks.length; i++) {
    const chunk = packed.chunks[i];
    if (!safePath(chunk) || chunk !== `${name}.part-${String(i).padStart(4, '0')}.bin` || expected.has(chunk)) throw new Error(`Invalid or duplicate chunk: ${chunk}`);
    const info = await lstat(join(assetRoot, chunk));
    if (!info.isFile() || info.isSymbolicLink() || info.size <= 0 || info.size >= 40 * 1024 ** 2) throw new Error(`Invalid chunk size: ${chunk}`);
    expected.set(chunk, info.size);
    total += info.size;
  }
  if (total !== packed.packedBytes) throw new Error(`Packed length mismatch: ${name}`);
}
for (const name of Object.keys(manifest.files)) if (!Object.hasOwn(manifest.originals, name)) throw new Error(`Unlisted original asset: ${name}`);
let assetBytes = 0, assetCount = 0;
async function inspect(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) { await inspect(path); continue; }
    if (!entry.isFile() || entry.isSymbolicLink()) throw new Error('Assets must be ordinary files.');
    const name = relative(assetRoot, path).split(sep).join('/');
    const info = await lstat(path);
    if (!expected.has(name) || expected.get(name) !== info.size || info.size >= 40 * 1024 ** 2) throw new Error(`Unexpected or incorrectly sized asset: ${name}`);
    expected.delete(name); assetBytes += info.size; assetCount++;
  }
}
await inspect(assetRoot);
if (expected.size) throw new Error(`Missing assets: ${[...expected.keys()].join(', ')}`);

const [template, css, base, license, licensing, notice, world] = await Promise.all(
  ['index.html', 'styles.css', 'site-base.js', 'LICENSE', 'LICENSING.md', 'NOTICE.md', 'WORLD-ASSETS.md'].map((name) => readFile(join(root, name), 'utf8')),
);
if (template.split('<!--STYLE-->').length !== 2 || template.split('<!--SCRIPT-->').length !== 2) throw new Error('Invalid HTML template.');
const js = (await build({ entryPoints: [join(root, 'src/main.ts')], bundle: true, format: 'iife', platform: 'browser', target: ['es2020'], legalComments: 'eof', charset: 'ascii', write: false })).outputFiles[0].text;
const html = template.replace('<!--STYLE-->', `<script>${base.replaceAll('</script', '<\\/script')}</script>\n  <link rel="stylesheet" href="styles.css">`)
  .replace('<!--SCRIPT-->', '<script src="asset-manifest.js" defer></script>\n  <script src="conjuring.js" defer></script>');
const manifestJs = `window.__CONCLAVE_WEB_ASSET_MANIFEST__=${JSON.stringify({ version: manifest.version, base: manifest.base, files: manifest.files }).replaceAll('<', '\\u003c')};\n`;
const textFiles = { 'index.html': html, 'styles.css': css, 'conjuring.js': js, 'asset-manifest.js': manifestJs, LICENSE: license, 'LICENSING.md': licensing, 'NOTICE.md': notice, 'WORLD-ASSETS.md': world };
let bytes = assetBytes + Object.values(textFiles).reduce((sum, value) => sum + Buffer.byteLength(value), 0);
async function addDirectoryBytes(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) await addDirectoryBytes(path);
    else if (entry.isFile()) bytes += (await lstat(path)).size;
    else throw new Error('Credit files must be ordinary files.');
  }
}
await addDirectoryBytes(join(root, 'licenses'));
await addDirectoryBytes(join(root, 'reports'));
await mkdir(out);
await cp(assetRoot, join(out, 'assets'), { recursive: true, errorOnExist: true });
await cp(join(root, 'licenses'), join(out, 'licenses'), { recursive: true, errorOnExist: true });
await cp(join(root, 'reports'), join(out, 'reports'), { recursive: true, errorOnExist: true });
await Promise.all(Object.entries(textFiles).map(([name, value]) => writeFile(join(out, name), value)));
console.log(`Built ${assetCount} asset files; site size ${bytes} bytes.`);
