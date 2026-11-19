import type { ScalarUniform, SharedWeatherRuntime } from './weather-runtime';
// @ts-expect-error Runtime Three module has no local declarations.
import { BackSide, ClampToEdgeWrapping, Mesh, RepeatWrapping, ShaderMaterial, SphereGeometry, SRGBColorSpace, Texture } from 'three';

export type WorldSkyUniforms = {
  uSeconds: ScalarUniform;
  uMotionScale: ScalarUniform;
  uSkyPanorama: { value: Texture };
};

/** Shared dome/reflection radiance in LINEAR colour space. The panorama is an
 * sRGB texture, decoded by the renderer; callers tone map/convert only once.
 * Directions are WORLD-space, normalized internally, independent of eye. */
export const ENVIRONMENT_SKY_RADIANCE_GLSL = /* glsl */`
uniform sampler2D uSkyPanorama;
vec3 environmentSkyRadiance(vec3 direction,float seconds,float motionScale){
  vec3 d=normalize(direction);
  float phase=6.283185307179586*mod(mod(seconds,120.0)+120.0,120.0)/120.0;
  // An oscillating azimuth returns to the same position every 120 seconds,
  // including reduced-motion settings. The opening faces the chapel/valley.
  float azimuth=atan(d.z,d.x+0.000001)*0.15915494309189535+.5+.294;
  azimuth+=sin(phase)*.012*clamp(motionScale,0.0,1.0);
  // This image contains the upper sky with its horizon near the lower edge.
  // Remap it to the shallow rays visible above the distant terrain and let
  // lower rays continue the horizon rather than showing an empty hemisphere.
  float elevation=.04*clamp((d.y+1.0)/.80,0.0,1.0)
    +.96*clamp((d.y+.20)/1.20,0.0,1.0);
  vec2 uv=vec2(azimuth,elevation);
  // atan wraps at one meridian. Correct derivatives there so mipmapping does
  // not turn a seamless wrap into a blurred vertical line during orbit.
  vec2 dx=dFdx(uv),dy=dFdy(uv);
  dx.x-=floor(dx.x+.5);dy.x-=floor(dy.x+.5);
  vec3 radiance=textureGrad(uSkyPanorama,uv,dx,dy).rgb;
  // Azimuth is undefined at the poles; fade to the image's pole-row mean.
  radiance=mix(radiance,vec3(.05385,.10007,.21607),smoothstep(.98,.999,d.y));
  radiance=mix(radiance,vec3(.06337,.09808,.16807),smoothstep(.94,.995,-d.y));
  float luma=dot(radiance,vec3(.2126,.7152,.0722));
  return mix(vec3(luma),radiance,.52)*.78;
}
`;

export const WORLD_SKY_VERTEX = /* glsl */`
varying vec3 vEnvironmentSkyDirection;
void main(){
  // The lake evaluates the same world-direction field with reflected rays.
  vEnvironmentSkyDirection=(modelMatrix*vec4(position,1.0)).xyz-cameraPosition;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);
  gl_Position.z=gl_Position.w;
}
`;
export const WORLD_SKY_FRAGMENT = /* glsl */`
uniform float uSeconds;uniform float uMotionScale;
varying vec3 vEnvironmentSkyDirection;
${ENVIRONMENT_SKY_RADIANCE_GLSL}
void main(){
  gl_FragColor=vec4(environmentSkyRadiance(vEnvironmentSkyDirection,uSeconds,uMotionScale),1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** Sky owns the panorama; the lake borrows its sampler and clock uniforms.
 * Dome geometry/material are disposed by the world traverse. */
export function createWorldSky(weather: SharedWeatherRuntime, panorama: Texture): {
  mesh: Mesh;
  uniforms: WorldSkyUniforms;
  state: () => Record<string, unknown>;
  disposeTextures: () => void;
} {
  panorama.name = 'Owned sRGB blue-hour sky panorama';
  panorama.colorSpace = SRGBColorSpace;
  panorama.wrapS = RepeatWrapping;
  panorama.wrapT = ClampToEdgeWrapping;
  panorama.flipY = true;
  panorama.needsUpdate = true;
  const uniforms: WorldSkyUniforms = {
    uSeconds: weather.visibleSeconds,
    uMotionScale: weather.motionScale,
    uSkyPanorama: { value: panorama },
  };
  const geometry = new SphereGeometry(70, 32, 16);
  const mesh = new Mesh(geometry, new ShaderMaterial({
    uniforms, vertexShader: WORLD_SKY_VERTEX, fragmentShader: WORLD_SKY_FRAGMENT,
    side: BackSide, depthWrite: false, fog: false,
  }));
  mesh.name = 'World blue-hour cloud panorama';
  // Fill uncovered depth after the opaque landscape and before transparent water.
  mesh.renderOrder = 1000;
  let disposed = false;
  return {
    mesh, uniforms,
    state: () => ({
      skyWorldStable: true, skyRadius: 70, skyLoopSeconds: 120,
      skyCloudStructure: 'sRGB imagegen blue-hour cloud banks, shared with lake',
      skyHorizon: 'upper-hemisphere panorama remapped across shallow scene rays',
      skyPanorama: 'owned sRGB 1774x887 JPEG; lake borrows the sampler',
      skyPanoramaDisposed: disposed, skyDrawCalls: 1, skyTriangles: geometry.index.count / 3,
      skyTextureSamplesPerRadiance: 1, skyRevision: 'directional imagegen panorama v1',
    }),
    disposeTextures: () => {
      if (disposed) return;
      disposed = true;
      panorama.dispose();
    },
  };
}
