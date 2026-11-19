// @ts-expect-error Runtime Three module has no local declarations.
import { Material } from 'three';

/** Source-to-target vector of the retained key at (-2.8,4,5.5), target (0,.9,-1).
 * Keep the mountain shader and main.ts key aligned with this vector. */
export const ENVIRONMENT_KEY_DIRECTION = Object.freeze([-2.8, 3.1, 6.5] as const);

/** Linear radiance, before tone mapping and output colour-space conversion.
 * No samplers or time uniforms; sky and land use the same horizon palette. */
export const ENVIRONMENT_ATMOSPHERE_GLSL = /* glsl */`
const vec3 environmentKeyDirection=normalize(vec3(-2.8,3.1,6.5));
vec3 environmentHorizonRadiance(vec3 direction){
  vec3 d=normalize(direction);
  float opening=pow(max(0.0,dot(d,environmentKeyDirection)),3.0);
  return mix(vec3(.052,.074,.089),vec3(.091,.116,.132),opening*.65);
}
vec3 environmentSkyClearRadiance(vec3 direction){
  vec3 d=normalize(direction);
  vec3 horizon=environmentHorizonRadiance(d);
  vec3 zenith=vec3(.021,.038,.059);
  vec3 clear=mix(horizon,zenith,smoothstep(.02,.80,max(0.0,d.y)));
  return mix(clear,vec3(.025,.039,.045),smoothstep(.04,.38,-d.y));
}
vec3 environmentAerialPerspective(vec3 colour,vec3 worldPoint,vec3 eye,float strength){
  vec3 ray=worldPoint-eye;
  float distanceM=length(ray);
  vec3 direction=distanceM>.0001?ray/distanceM:vec3(0.0,1.0,0.0);
  // Preserve the clearing. Distant low valley forms acquire stronger air
  // separation than high exposed peaks; this is bounded aerial haze, not
  // a claim of volumetric integration or scene-depth sampled fog.
  float lowAir=exp(-max(0.0,(eye.y+worldPoint.y)*.5+2.0)*.13);
  float extinction=1.0-exp(-max(0.0,distanceM-10.0)*.019);
  float amount=clamp(extinction*clamp(strength,0.0,1.0)*(.62+.38*lowAir),0.0,.65);
  return mix(colour,environmentHorizonRadiance(direction),amount);
}
`;

type AtmosphereShader = {
  uniforms: Record<string, unknown>;
  vertexShader: string;
  fragmentShader: string;
};

/** Opt-in land/chapel hook for built-in lit materials only. Install AFTER wind
 * hooks so transformed includes the actual displaced vertex. No targets,
 * textures, geometry or per-frame work. Removes native fog for this material
 * to avoid applying two atmospheric colour mixes. Custom shaders should use
 * ENVIRONMENT_ATMOSPHERE_GLSL directly, before tone mapping. */
export function installWorldAerialPerspective(material: Material, strength = .55): () => void {
  if (!Number.isFinite(strength) || strength < 0 || strength > 1) {
    throw new RangeError('atmosphere strength must be finite and within [0,1]');
  }
  const previousCompile = material.onBeforeCompile;
  const previousKey = material.customProgramCacheKey;
  const uniform = { value: strength };
  const compile = (shader: AtmosphereShader, renderer: unknown): void => {
    previousCompile.call(material, shader, renderer);
    if (!shader.vertexShader.includes('#include <project_vertex>') || !shader.fragmentShader.includes('#include <opaque_fragment>')) {
      throw new Error('World aerial perspective requires a built-in lit Three shader');
    }
    shader.uniforms.uEnvironmentAerialStrength = uniform;
    shader.vertexShader = 'varying vec3 vEnvironmentWorldPoint;\n' + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', `
      #include <project_vertex>
      vec4 environmentWorldPoint=vec4(transformed,1.0);
      #ifdef USE_BATCHING
        environmentWorldPoint=batchingMatrix*environmentWorldPoint;
      #endif
      #ifdef USE_INSTANCING
        environmentWorldPoint=instanceMatrix*environmentWorldPoint;
      #endif
      vEnvironmentWorldPoint=(modelMatrix*environmentWorldPoint).xyz;
    `);
    shader.fragmentShader = 'varying vec3 vEnvironmentWorldPoint;\nuniform float uEnvironmentAerialStrength;\n' + ENVIRONMENT_ATMOSPHERE_GLSL + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      outgoingLight=environmentAerialPerspective(outgoingLight,vEnvironmentWorldPoint,cameraPosition,uEnvironmentAerialStrength);
      #include <opaque_fragment>
    `).replace('#include <fog_fragment>', '');
  };
  const cacheKey = (): string => `${previousKey.call(material)}|world-aerial-perspective-v1`;
  material.onBeforeCompile = compile;
  material.customProgramCacheKey = cacheKey;
  material.needsUpdate = true;
  return () => {
    if (material.onBeforeCompile === compile) material.onBeforeCompile = previousCompile;
    if (material.customProgramCacheKey === cacheKey) material.customProgramCacheKey = previousKey;
    material.needsUpdate = true;
  };
}
