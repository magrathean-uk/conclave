// @ts-expect-error Runtime Three module has no local declarations.
import { Material, ShaderChunk } from 'three';

const installed = new WeakSet<object>();
const keySuffix = '|point-zero-contribution-skip-v1';

/** Preserve prior hooks, including grass's already-expanded thin-leaf code. */
export function guardPointLightBlock(fragmentShader: string): string {
  const include = '#include <lights_fragment_begin>';
  const includeCount = fragmentShader.split(include).length - 1;
  if (includeCount > 1) throw new Error('Expected at most one direct-light include.');
  const expanded = includeCount ? fragmentShader.replace(include, ShaderChunk.lights_fragment_begin) : fragmentShader;
  const pointHeader = '#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )';
  if (expanded.split(pointHeader).length !== 2) throw new Error('Expected exactly one point-light block.');
  const pointStart = expanded.indexOf(pointHeader);
  const info = 'getPointLightInfo( pointLight, geometryPosition, directLight );';
  const infoStart = expanded.indexOf(info, pointStart);
  if (infoStart < 0) throw new Error('Point-light information call is missing.');
  const bodyStart = infoStart + info.length;
  const loopEnd = '\n\t}\n\t#pragma unroll_loop_end';
  const bodyEnd = expanded.indexOf(loopEnd, bodyStart);
  if (bodyEnd < 0) throw new Error('Point-light loop ending is missing.');
  const body = expanded.slice(bodyStart, bodyEnd);
  if (body.split('RE_Direct(').length !== 2) throw new Error('Expected exactly one direct response inside point loop.');
  // getPointLightInfo already sets visible by testing the final attenuated
  // color against exact zero. Keep all active-light arithmetic and ordering.
  // The enclosed prior body includes grass's custom thin-leaf contribution.
  return expanded.slice(0, bodyStart) + '\n\t\tif ( directLight.visible ) {' + body
    + '\n\t\t}' + expanded.slice(bodyEnd);
}

/** Apply only to Standard/Physical materials attached to the finished scene. */
export function installPointLightSkip(root: any): number {
  const materials = new Set<any>();
  root.traverse((object: any) => {
    if (!object.isMesh) return;
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      if (material?.isMeshStandardMaterial && !installed.has(material)) materials.add(material);
    }
  });
  for (const material of materials) {
    const previousCompile = material.onBeforeCompile;
    // Three's default cache key reads this.onBeforeCompile dynamically. Keep
    // the prior function text; preserve custom cache functions as functions.
    const previousKey = material.customProgramCacheKey === Material.prototype.customProgramCacheKey
      ? () => previousCompile.toString()
      : material.customProgramCacheKey.bind(material);
    material.onBeforeCompile = (shader: { fragmentShader: string }, renderer: any) => {
      previousCompile.call(material, shader, renderer);
      shader.fragmentShader = guardPointLightBlock(shader.fragmentShader);
    };
    material.customProgramCacheKey = () => previousKey() + keySuffix;
    material.needsUpdate = true;
    installed.add(material);
  }
  return materials.size;
}
