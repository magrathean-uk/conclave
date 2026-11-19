// @ts-expect-error Runtime Three module has no local declarations.
import { BufferAttribute, BufferGeometry } from 'three';
import { BALANCED_RENDERING } from './render-quality';
import { readModelResponse, withDownload } from './load-progress';
import type { DownloadOptions } from './load-progress';

/** Compact only vertices referenced by a reduced mesh, preserving raw attributes. */
export function compactIndexGeometry(source: BufferGeometry, indices: Uint32Array, name: string): BufferGeometry {
  const vertexCount = source.attributes.position.count;
  const oldToNew = new Int32Array(vertexCount).fill(-1);
  const vertices: number[] = [];
  const remapped = new Uint32Array(indices.length);
  for (let i = 0; i < indices.length; i++) {
    const original = indices[i];
    if (original >= vertexCount) throw new Error(`${name}: vertex ${original} exceeds ${vertexCount}.`);
    if (oldToNew[original] === -1) { oldToNew[original] = vertices.length; vertices.push(original); }
    remapped[i] = oldToNew[original];
  }
  const copyAttribute = (attribute: any): any => {
    if (attribute.count !== vertexCount) throw new Error(`${name}: attribute count differs from positions.`);
    const array = attribute.isInterleavedBufferAttribute ? attribute.data.array : attribute.array;
    const stride = attribute.isInterleavedBufferAttribute ? attribute.data.stride : attribute.itemSize;
    const offset = attribute.isInterleavedBufferAttribute ? attribute.offset : 0;
    const copied = new array.constructor(vertices.length * attribute.itemSize);
    for (let vertex = 0; vertex < vertices.length; vertex++) {
      const original = vertices[vertex] * stride + offset;
      for (let component = 0; component < attribute.itemSize; component++) copied[vertex * attribute.itemSize + component] = array[original + component];
    }
    const result = new BufferAttribute(copied, attribute.itemSize, attribute.normalized);
    result.name = attribute.name;
    result.gpuType = attribute.gpuType;
    return result;
  };
  const geometry = new BufferGeometry();
  for (const [key, attribute] of Object.entries(source.attributes)) geometry.setAttribute(key, copyAttribute(attribute));
  for (const [key, attributes] of Object.entries(source.morphAttributes)) geometry.morphAttributes[key] = (attributes as any[]).map(copyAttribute);
  geometry.morphTargetsRelative = source.morphTargetsRelative;
  geometry.setIndex(new BufferAttribute(vertices.length <= 65535 ? Uint16Array.from(remapped) : remapped, 1));
  if (!source.boundingSphere) source.computeBoundingSphere();
  if (!source.boundingBox) source.computeBoundingBox();
  geometry.boundingSphere = source.boundingSphere.clone();
  geometry.boundingBox = source.boundingBox.clone();
  geometry.name = `${name} compact level of detail`;
  return geometry;
}

/**
 * Index-only levels of detail built by tools/lod/build-index-lods.mjs. Each
 * file holds one triangle list per source primitive, in node order, and each
 * list references that primitive's original vertex buffer, so positions, UVs,
 * skin weights and textures are shared with the full mesh.
 */
export async function loadIndexLods(url: string, options: DownloadOptions = {}): Promise<Uint32Array[]> {
  const bytes = await withDownload(url, options, async (signal, tick, fetcher) => {
    const response = await fetcher(url, { signal });
    if (!response.ok) throw new Error(`Unable to load level of detail ${url}: HTTP ${response.status}`);
    return readModelResponse(response, () => tick());
  });
  const words = new Uint32Array(bytes);
  const count = words[1] ?? 0;
  if (words[0] !== 0x31444f4c || count === 0) throw new Error(`Level of detail ${url} has an unknown format.`);
  const lists: Uint32Array[] = [];
  let offset = 2 + count;
  for (let i = 0; i < count; i += 1) {
    const length = words[2 + i];
    if (length % 3 !== 0 || offset + length > words.length) throw new Error(`Level of detail ${url} is truncated.`);
    lists.push(words.subarray(offset, offset + length));
    offset += length;
  }
  if (offset !== words.length) throw new Error(`Level of detail ${url} has trailing data.`);
  return lists;
}

/** A geometry sharing every attribute of `source`, drawn with the reduced triangle list. */
export function makeIndexLod(source: BufferGeometry, indices: Uint32Array, name: string): BufferGeometry {
  if (BALANCED_RENDERING) return compactIndexGeometry(source, indices, name);
  const vertexCount = source.attributes.position.count;
  let highest = 0;
  for (let i = 0; i < indices.length; i += 1) if (indices[i] > highest) highest = indices[i];
  if (highest >= vertexCount) throw new Error(`${name}: level of detail references vertex ${highest} of ${vertexCount}.`);
  const lod = new BufferGeometry();
  for (const [key, attribute] of Object.entries(source.attributes)) lod.setAttribute(key, attribute);
  const narrow = vertexCount <= 65535 ? Uint16Array.from(indices) : indices;
  lod.setIndex(new BufferAttribute(narrow, 1));
  if (!source.boundingSphere) source.computeBoundingSphere();
  if (!source.boundingBox) source.computeBoundingBox();
  lod.boundingSphere = source.boundingSphere.clone();
  lod.boundingBox = source.boundingBox.clone();
  lod.name = `${name} level of detail`;
  return lod;
}

/** Bind static world lists by glTF mesh/primitive identity, independent of scene traversal order. */
export function applyStaticIndexLods(model: any, lists: Uint32Array[], name: string): void {
  const bindings = new Map<string, Uint32Array>();
  let cursor = 0;
  for (const node of model.parser.json.nodes) {
    if (node.mesh === undefined) continue;
    const primitives = model.parser.json.meshes[node.mesh].primitives;
    for (let primitive = 0; primitive < primitives.length; primitive++) {
      if (cursor >= lists.length) throw new Error(`${name}: missing level of detail list.`);
      const key = `${node.mesh}:${primitive}`;
      if (bindings.has(key)) throw new Error(`${name}: repeated mesh identity needs an explicit binding.`);
      bindings.set(key, lists[cursor++]);
    }
  }
  if (cursor !== lists.length) throw new Error(`${name}: unused level of detail lists.`);
  const applied = new Set<string>();
  model.scene.traverse((mesh: any) => {
    if (!mesh.isMesh) return;
    const association = model.parser.associations.get(mesh);
    const key = `${association?.meshes}:${association?.primitives ?? 0}`;
    const indices = bindings.get(key);
    if (!indices) throw new Error(`${name}: missing primitive identity for ${mesh.name}.`);
    mesh.geometry = makeIndexLod(mesh.geometry, indices, `${name} ${mesh.name}`);
    applied.add(key);
  });
  if (applied.size !== bindings.size) throw new Error(`${name}: not every static primitive was bound.`);
}
