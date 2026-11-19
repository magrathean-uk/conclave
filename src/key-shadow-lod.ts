/**
 * Reuse the fire pass's owned skinned LODs only during the main scene's sky
 * shadow traversal. The visible geometry and the separate point pass remain
 * untouched. The Hearth owns and disposes the borrowed geometries.
 */
type Geometry = { isBufferGeometry?: boolean; index?: { count: number } | null; attributes?: { position?: { count: number } } };
type Mesh = { isMesh?: boolean; geometry: Geometry };
type Shadow = { autoUpdate?: boolean; needsUpdate?: boolean };
type Light = { isDirectionalLight?: boolean; shadow?: Shadow };
type ShadowRender = (this: ShadowMap, lights: unknown[], scene: unknown, camera: unknown) => unknown;
type ShadowMap = { enabled: boolean; autoUpdate: boolean; needsUpdate: boolean; render: ShadowRender };
type Renderer = {
  shadowMap: ShadowMap;
  domElement: { addEventListener: (name: string, fn: () => void) => void; removeEventListener: (name: string, fn: () => void) => void };
};
export type KeyShadowCaster = { source: Mesh; geometry: Geometry };
const count = (geometry: Geometry): number => geometry?.index?.count ?? geometry?.attributes?.position?.count ?? 0;

export function installKeyShadowLods(renderer: Renderer, scene: unknown, sky: Light, casters: readonly KeyShadowCaster[]) {
  if (!renderer?.shadowMap || typeof renderer.shadowMap.render !== 'function' || !renderer.domElement || !scene ||
      !sky?.isDirectionalLight || !sky.shadow || !Array.isArray(casters) || !casters.length ||
      new Set(casters.map(caster => caster.source)).size !== casters.length ||
      casters.some(({source, geometry}) => !source?.isMesh || !source.geometry?.isBufferGeometry || !geometry?.isBufferGeometry ||
        !Number.isSafeInteger(count(geometry)) || count(geometry) <= 0 || count(geometry) % 3 !== 0)) {
    throw new Error('Key shadow LODs require distinct cast meshes and valid borrowed shadow geometry.');
  }
  let disposed = false, calls = 0, swaps = 0;
  let active: Array<{ source: Mesh; geometry: Geometry }> | null = null;
  let installedMap: ShadowMap | null = null, previous: ShadowRender | null = null, installed: ShadowRender | null = null;
  const detach = (): void => {
    if (installedMap && previous && installed && installedMap.render === installed) installedMap.render = previous;
    installedMap = null; previous = null; installed = null;
  };
  const attach = (): void => {
    const map = renderer.shadowMap;
    if (disposed || map === installedMap) return;
    detach();
    if (!map || typeof map.render !== 'function') return;
    const original = map.render;
    const wrapped: ShadowRender = function(lights, shadowScene, camera) {
      if (disposed || installedMap !== map || installed !== wrapped) return original.call(this, lights, shadowScene, camera);
      // If a callback starts another shadow render, that render must see the
      // colour geometry, even while the outer key traversal is in progress.
      if (active) {
        const interrupted = active.map(({source}) => source.geometry);
        const nested = active;
        nested.forEach(({source, geometry}) => { source.geometry = geometry; });
        try { return original.call(this, lights, shadowScene, camera); }
        finally { nested.forEach(({source}, index) => { source.geometry = interrupted[index]; }); }
      }
      const onlySkyDue = Array.isArray(lights) && lights.filter(light => light === sky).length === 1 && lights.every(light => {
        if (light === sky) return true;
        const other = light as Light | null;
        return !!other?.shadow && other.shadow.autoUpdate === false && other.shadow.needsUpdate === false;
      });
      if (!map.enabled || (!map.autoUpdate && !map.needsUpdate) || shadowScene !== scene ||
          !(sky.shadow?.autoUpdate || sky.shadow?.needsUpdate) || !onlySkyDue) return original.call(this, lights, shadowScene, camera);
      const originals: Array<{source: Mesh; geometry: Geometry}> = [];
      for (const {source, geometry} of casters) {
        const current = source.geometry, currentCount = count(current), shadowCount = count(geometry);
        if (current !== geometry && current?.isBufferGeometry && Number.isSafeInteger(currentCount) &&
            currentCount % 3 === 0 && shadowCount < currentCount) {
          originals.push({source, geometry: current});
          source.geometry = geometry;
        }
      }
      active = originals; calls++; swaps += originals.length;
      try { return original.call(this, lights, shadowScene, camera); }
      finally { originals.forEach(({source, geometry}) => { source.geometry = geometry; }); active = null; }
    };
    map.render = wrapped; installedMap = map; previous = original; installed = wrapped;
  };
  attach();
  const onRestore = (): void => { attach(); };
  renderer.domElement.addEventListener('webglcontextrestored', onRestore);
  return {
    state: () => ({ casterMeshes: casters.length, calls, swaps }),
    dispose: () => {
      if (disposed) return;
      disposed = true;
      renderer.domElement.removeEventListener('webglcontextrestored', onRestore);
      detach();
    },
  };
}
