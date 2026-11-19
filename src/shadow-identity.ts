/**
 * Fingerprint exactly the inputs used by Hearth's simplifier. WebCrypto hashes
 * the existing typed-array views without a JavaScript loop over the vertices.
 * Unexpected layouts fail closed to the original simplifier.
 */
type AttributeIdentity = Record<string, unknown>;

function numberToken(value: number): number | string {
  if (Number.isFinite(value)) return value;
  if (value === Infinity) return 'Infinity';
  if (value === -Infinity) return '-Infinity';
  return 'NaN';
}

function hex(data: ArrayBuffer): string {
  return [...new Uint8Array(data)].map(value => value.toString(16).padStart(2, '0')).join('');
}

async function attributeIdentity(attribute: any, subtle: SubtleCrypto): Promise<AttributeIdentity | null> {
  if (!attribute) return null;
  const interleaved = attribute.isInterleavedBufferAttribute === true;
  const array = interleaved ? attribute.data?.array : attribute.array;
  if (!array || !ArrayBuffer.isView(array) || array instanceof DataView ||
      !Number.isSafeInteger(attribute.count) || !Number.isSafeInteger(attribute.itemSize) || attribute.itemSize < 1 ||
      (interleaved && (!Number.isSafeInteger(attribute.data.stride) || !Number.isSafeInteger(attribute.offset)))) {
    throw new Error('Unsupported shadow fingerprint attribute layout.');
  }
  const bytes = new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
  const digest = hex(await subtle.digest('SHA-256', bytes));
  return {
    type: array.constructor.name,
    count: attribute.count,
    itemSize: attribute.itemSize,
    normalized: attribute.normalized === true,
    interleaved,
    stride: interleaved ? attribute.data.stride : attribute.itemSize,
    offset: interleaved ? attribute.offset : 0,
    float16: attribute.isFloat16BufferAttribute === true,
    bytes: bytes.byteLength,
    sha256: digest,
  };
}

export async function shadowGeometryIdentity(
  source: any,
  geometry: any,
  subtle: SubtleCrypto = globalThis.crypto?.subtle,
): Promise<string> {
  if (!subtle || !geometry?.isBufferGeometry || !geometry.attributes?.position || !geometry.drawRange ||
      !Array.isArray(geometry.groups) || !source?.isMesh) {
    throw new Error('Unsupported shadow fingerprint input.');
  }
  const skinned = source.isSkinnedMesh === true;
  const hasSkin = !!(geometry.attributes.skinIndex && geometry.attributes.skinWeight);
  const bones = skinned && hasSkin ? source.skeleton?.bones?.length : null;
  if (skinned && hasSkin && (!Number.isSafeInteger(bones) || bones < 0)) {
    throw new Error('Invalid shadow fingerprint skeleton.');
  }
  // Property order is part of version 1's canonical JSON representation.
  const data = {
    version: 1,
    skinned,
    hasSkin,
    bones,
    materialArray: Array.isArray(source.material),
    drawRange: { start: numberToken(geometry.drawRange.start), count: numberToken(geometry.drawRange.count) },
    groups: geometry.groups.map((group: any) => ({
      start: numberToken(group.start),
      count: numberToken(group.count),
      materialIndex: numberToken(group.materialIndex),
    })),
    position: await attributeIdentity(geometry.attributes.position, subtle),
    index: await attributeIdentity(geometry.index, subtle),
    skinIndex: skinned && hasSkin ? await attributeIdentity(geometry.attributes.skinIndex, subtle) : null,
    skinWeight: skinned && hasSkin ? await attributeIdentity(geometry.attributes.skinWeight, subtle) : null,
  };
  return hex(await subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(data))));
}
