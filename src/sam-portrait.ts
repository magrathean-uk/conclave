// @ts-expect-error Runtime Three module has no local declarations.
import { MeshStandardMaterial } from 'three';

/** A broad, cool sky bounce opposite the warm practical fire on the scanned head. */
export function lightSamPortrait(material: MeshStandardMaterial): void {
  material.envMapIntensity = .52;
  if (material.normalScale) material.normalScale.multiplyScalar(.82);
  const previous = material.onBeforeCompile;
  const previousKey = material.customProgramCacheKey();
  material.onBeforeCompile = function (shader: {fragmentShader: string}, renderer: unknown) {
    previous.call(this, shader, renderer);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <map_fragment>', `#include <map_fragment>
        float skinValue = dot(diffuseColor.rgb, vec3(.2126,.7152,.0722));
        float skinMask = smoothstep(.035,.16,diffuseColor.r - diffuseColor.g)
          * smoothstep(.025,.12,skinValue);
        diffuseColor.rgb = mix(diffuseColor.rgb,vec3(skinValue),skinMask*.16);`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        vec3 skySide = normalize(mat3(viewMatrix)*vec3(-.65,.72,.39));
        float skyWrap = .32+.68*smoothstep(-.35,.85,dot(normal, skySide));
        reflectedLight.indirectDiffuse += diffuseColor.rgb*skyWrap*vec3(.060,.094,.146);`);
  };
  material.customProgramCacheKey = () => previousKey + '|sam-portrait-sky-v1';
  material.needsUpdate = true;
}
