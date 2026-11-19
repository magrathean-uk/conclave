import { createHash } from 'node:crypto';
import { copyFile, lstat, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, extname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, transform } from 'esbuild';

const root = dirname(fileURLToPath(import.meta.url));
const assetRoot = join(root, 'assets');
const out = resolve(process.env.CONCLAVE_OUTDIR || join(root, 'public'));
if (out === root || root.startsWith(out + sep) || out === assetRoot || assetRoot.startsWith(out + sep) || out.startsWith(assetRoot + sep)) {
  throw new Error('The output directory must not contain the source.');
}
const hash = (value) => createHash('sha256').update(value).digest('hex');
const safePath = (name) => typeof name === 'string' && /^[A-Za-z0-9_./-]+$/.test(name) && !name.startsWith('/') && name.split('/').every(part => part && part !== '.' && part !== '..');

// This source package includes the assets for the fixed native-QHD balanced path.
const quality = await readFile(join(root, 'src/render-quality.ts'), 'utf8');
const flags = [...quality.matchAll(/^\s*export\s+const\s+(QHD_RENDERING|BALANCED_RENDERING|ADAPTIVE_RENDERING)\s*=\s*(true|false)\s*;/gm)];
const expectedFlags = new Map([['QHD_RENDERING', 'true'], ['BALANCED_RENDERING', 'true'], ['ADAPTIVE_RENDERING', 'false']]);
if (flags.length !== expectedFlags.size || flags.some(([, flag, value]) => expectedFlags.get(flag) !== value) || new Set(flags.map(([, flag]) => flag)).size !== expectedFlags.size) {
  throw new Error('Render mode changed; update the asset closure before building.');
}

const sourceManifest = JSON.parse(await readFile(join(root, 'asset-manifest.json'), 'utf8'));
if (sourceManifest.version !== 1 || sourceManifest.base !== 'assets/' || !sourceManifest.files || !sourceManifest.originals) throw new Error('Invalid asset manifest.');
const expected = new Map();
const outputFiles = Object.create(null);
const direct = Object.create(null);
const objects = new Map();
let sourceAssetCount = 0;

for (const [name, original] of Object.entries(sourceManifest.originals)) {
  if (!safePath(name) || !Number.isSafeInteger(original.bytes) || original.bytes <= 0 || !/^[a-f0-9]{64}$/.test(original.sha256)) throw new Error(`Invalid original asset: ${name}`);
  const packed = sourceManifest.files[name];
  if (!packed) {
    if (expected.has(name)) throw new Error(`Duplicate asset: ${name}`);
    expected.set(name, { bytes: original.bytes, originalHash: original.sha256, logicalName: name });
    continue;
  }
  if (packed.originalBytes !== original.bytes || !Number.isSafeInteger(packed.packedBytes) || packed.packedBytes <= 0 || !Array.isArray(packed.chunks) || !packed.chunks.length || !/^(model\/gltf-binary|image\/[A-Za-z0-9.+-]+)$/.test(packed.mime)) throw new Error(`Invalid packed asset: ${name}`);
  let total = 0;
  outputFiles[name] = { originalBytes: packed.originalBytes, packedBytes: packed.packedBytes, mime: packed.mime, chunks: new Array(packed.chunks.length) };
  for (let index = 0; index < packed.chunks.length; index++) {
    const chunk = packed.chunks[index];
    if (!safePath(chunk) || chunk !== `${name}.part-${String(index).padStart(4, '0')}.bin` || expected.has(chunk)) throw new Error(`Invalid or duplicate chunk: ${chunk}`);
    const info = await lstat(join(assetRoot, chunk));
    if (!info.isFile() || info.isSymbolicLink() || info.size <= 0 || info.size >= 40 * 1024 ** 2) throw new Error(`Invalid chunk size: ${chunk}`);
    expected.set(chunk, { bytes: info.size, logicalName: name, chunkIndex: index });
    total += info.size;
  }
  if (total !== packed.packedBytes) throw new Error(`Packed length mismatch: ${name}`);
}
for (const name of Object.keys(sourceManifest.files)) if (!Object.prototype.hasOwnProperty.call(sourceManifest.originals, name)) throw new Error(`Unlisted original asset: ${name}`);

async function inspect(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) { await inspect(path); continue; }
    if (!entry.isFile() || entry.isSymbolicLink()) throw new Error('Assets must be ordinary files.');
    const name = relative(assetRoot, path).split(sep).join('/');
    const info = await lstat(path);
    const specification = expected.get(name);
    if (!specification || specification.bytes !== info.size || info.size >= 40 * 1024 ** 2) throw new Error(`Unexpected or incorrectly sized asset: ${name}`);
    expected.delete(name);
    const content = await readFile(path);
    const digest = hash(content);
    let objectPath;
    if (specification.originalHash) {
      if (digest !== specification.originalHash) throw new Error(`Original asset hash mismatch: ${name}`);
      const extension = extname(name).toLowerCase();
      if (!/^\.[a-z0-9]{1,10}$/.test(extension)) throw new Error(`Asset has no safe file extension: ${name}`);
      objectPath = `objects/${digest}${extension}`;
      direct[name] = objectPath;
    } else {
      objectPath = `objects/${digest}.bin`;
      outputFiles[specification.logicalName].chunks[specification.chunkIndex] = objectPath;
    }
    if (!objects.has(objectPath)) objects.set(objectPath, { source: path, bytes: info.size });
    sourceAssetCount++;
  }
}
await inspect(assetRoot);
if (expected.size) throw new Error(`Missing assets: ${[...expected.keys()].join(', ')}`);
for (const [name, packed] of Object.entries(outputFiles)) {
  if (packed.chunks.some(chunk => typeof chunk !== 'string')) throw new Error(`Missing packed object reference: ${name}`);
}

const [template, cssSource, baseSource, license, licensing, notice, worldAssets] = await Promise.all(
  ['index.html', 'styles.css', 'site-base.js', 'LICENSE', 'LICENSING.md', 'NOTICE.md', 'WORLD-ASSETS.md'].map(name => readFile(join(root, name), 'utf8')),
);
if (template.split('<!--STYLE-->').length !== 2 || template.split('<!--SCRIPT-->').length !== 2) throw new Error('Invalid HTML template.');
const js = (await build({
  entryPoints: [join(root, 'src/main.ts')], bundle: true, format: 'iife', platform: 'browser', target: ['es2020'],
  // Three serialises its Basis worker with Function.toString(). The worker must be self-contained.
  minify: true, legalComments: 'eof', charset: 'ascii', write: false,
})).outputFiles[0].text;
const css = (await transform(cssSource, { loader: 'css', minify: true, legalComments: 'eof' })).code;
const jsBytes = Buffer.from(js);
const cssBytes = Buffer.from(css);
const jsPath = `objects/${hash(jsBytes)}.js`;
const cssPath = `objects/${hash(cssBytes)}.css`;
objects.set(jsPath, { bytes: jsBytes });
objects.set(cssPath, { bytes: cssBytes });

const webManifest = { version: 1, base: 'assets/', files: outputFiles, direct };
const manifestScript = `window.__CONCLAVE_WEB_ASSET_MANIFEST__=${JSON.stringify(webManifest).replaceAll('<', '\\u003c')};`;
const html = template
  .replace('<!--STYLE-->', `<script>${baseSource.replaceAll('</script', '<\\/script')}</script>\n  <link rel="stylesheet" href="assets/${cssPath}">`)
  .replace('<!--SCRIPT-->', `<script>${manifestScript}</script>\n  <script src="assets/${jsPath}" defer></script>`);
const textFiles = {
  'index.html': html,
  LICENSE: license,
  'LICENSING.md': licensing,
  'NOTICE.md': notice,
  'WORLD-ASSETS.md': worldAssets,
};
let siteBytes = [...objects.values()].reduce((sum, object) => sum + (typeof object.bytes === 'number' ? object.bytes : object.bytes.byteLength), 0) + Object.values(textFiles).reduce((sum, value) => sum + Buffer.byteLength(value), 0);

async function addLicenseBytes(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) await addLicenseBytes(path);
    else if (entry.isFile()) siteBytes += (await lstat(path)).size;
    else throw new Error('Credit files must be ordinary files.');
  }
}
await addLicenseBytes(join(root, 'licenses'));
await mkdir(dirname(out), { recursive: true });
await mkdir(out, { recursive: false });
await mkdir(join(out, 'assets', 'objects'), { recursive: true });
await mkdir(join(out, 'licenses'), { recursive: true });
await Promise.all([...objects].map(async ([name, object]) => {
  const destination = join(out, 'assets', name);
  await mkdir(dirname(destination), { recursive: true });
  if ('source' in object) await copyFile(object.source, destination);
  else await writeFile(destination, object.bytes);
}));
async function copyLicenses(source, destination) {
  for (const entry of await readdir(source, { withFileTypes: true })) {
    const sourcePath = join(source, entry.name), destinationPath = join(destination, entry.name);
    if (entry.isDirectory()) { await mkdir(destinationPath, { recursive: true }); await copyLicenses(sourcePath, destinationPath); }
    else if (entry.isFile()) await copyFile(sourcePath, destinationPath);
    else throw new Error('Credit files must be ordinary files.');
  }
}
await copyLicenses(join(root, 'licenses'), join(out, 'licenses'));
await Promise.all(Object.entries(textFiles).map(([name, value]) => writeFile(join(out, name), value)));
console.log(`Built ${sourceAssetCount} source assets as ${objects.size} immutable objects; site size ${siteBytes} bytes.`);
