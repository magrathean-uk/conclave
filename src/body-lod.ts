/** Transfer a conservative body sidecar onto the original animated/skinned cast.
 * Binding uses GLTFLoader parser mesh/primitive associations, never traversal order.
 */
export function applyBodyLod(original: any, sidecar: any, actorName: string): { primitives: number; vertices: number; triangles: number } {
  const contract = sidecar.parser?.json?.extras?.bodyLod;
  if (!contract || contract.version !== 1 || contract.actor !== actorName || contract.primitiveCount < 1) throw new Error(`${actorName}: invalid body sidecar contract.`);
  const sourceMesh = original.parser?.json?.meshes?.[contract.sourceMeshIndex];
  const node = original.parser?.json?.nodes?.find((n: any) => n.name === contract.sourceNodeName && n.mesh === contract.sourceMeshIndex && n.skin === contract.sourceSkinIndex);
  if (!node || sourceMesh?.primitives?.length !== contract.primitiveCount) throw new Error(`${actorName}: original body identity differs.`);
  const originals = new Map<number, any>(), replacements = new Map<number, any>();
  const collect = (model: any, map: Map<number, any>, meshIndex: number): void => {
    model.scene.traverse((object: any) => {
      if (!object.isMesh) return;
      const association = model.parser.associations.get(object);
      if (association?.meshes !== meshIndex || association.primitives === undefined) return;
      if (map.has(association.primitives)) throw new Error(`${actorName}: duplicate body primitive association.`);
      map.set(association.primitives, object);
    });
  };
  collect(original, originals, contract.sourceMeshIndex); collect(sidecar, replacements, 0);
  if (originals.size !== contract.primitiveCount || replacements.size !== contract.primitiveCount) throw new Error(`${actorName}: incomplete body primitive associations.`);
  let vertices = 0, triangles = 0;
  for (let i = 0; i < contract.primitiveCount; i++) {
    const mesh = originals.get(i), replacement = replacements.get(i), geometry = replacement?.geometry;
    if (!mesh?.isSkinnedMesh || !mesh.skeleton || !geometry?.index || sidecar.parser.json.meshes[0].primitives[i].extras?.sourcePrimitiveIndex !== i) throw new Error(`${actorName}: invalid body primitive ${i}.`);
    if (Object.keys(mesh.geometry.morphAttributes).length || Object.keys(geometry.morphAttributes).length) throw new Error(`${actorName}: body morph geometry requires an explicit matching contract.`);
    const keys = Object.keys(mesh.geometry.attributes).sort();
    if (keys.join(',') !== Object.keys(geometry.attributes).sort().join(',')) throw new Error(`${actorName}: body attribute names differ.`);
    const count = geometry.attributes.position.count;
    for (const key of keys) {
      const old = mesh.geometry.attributes[key], next = geometry.attributes[key];
      if (next.count !== count || old.itemSize !== next.itemSize || old.normalized !== next.normalized || old.array.constructor !== next.array.constructor) throw new Error(`${actorName}: body ${key} layout differs.`);
    }
    if (!geometry.attributes.skinIndex || !geometry.attributes.skinWeight || geometry.index.count % 3) throw new Error(`${actorName}: missing body skin or triangle attributes.`);
    const joints = geometry.attributes.skinIndex, weights = geometry.attributes.skinWeight;
    for (let v = 0; v < count; v++) for (let c = 0; c < 4; c++) {
      const joint = joints.array[v * 4 + c], weight = weights.array[v * 4 + c];
      if (!Number.isInteger(joint) || joint < 0 || joint >= mesh.skeleton.bones.length || !Number.isFinite(weight) || weight < 0) throw new Error(`${actorName}: invalid retained skin attribute.`);
    }
    for (const index of geometry.index.array) if (index >= count) throw new Error(`${actorName}: body index exceeds vertex count.`);
    vertices += count; triangles += geometry.index.count / 3;
  }
  // Validation above is complete before changing any original animated object.
  const previous = new Set<any>(), temporaryMaterials = new Set<any>();
  for (let i = 0; i < contract.primitiveCount; i++) {
    const mesh = originals.get(i), replacement = replacements.get(i);
    previous.add(mesh.geometry); mesh.geometry = replacement.geometry;
    // GLTFLoader normalizes skinned originals, but the sidecar is unskinned.
    mesh.normalizeSkinWeights();
    mesh.geometry.computeBoundingBox(); mesh.geometry.computeBoundingSphere();
    for (const material of Array.isArray(replacement.material) ? replacement.material : [replacement.material]) temporaryMaterials.add(material);
    replacement.parent?.remove(replacement);
  }
  for (const geometry of previous) geometry.dispose();
  for (const material of temporaryMaterials) material?.dispose();
  return { primitives: contract.primitiveCount, vertices, triangles };
}
