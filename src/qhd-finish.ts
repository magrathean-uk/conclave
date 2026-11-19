// @ts-expect-error Runtime addon has no local declarations.
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
// @ts-expect-error Runtime Three module has no local declarations.
import { ACESFilmicToneMapping, ColorManagement, GLSL3, RawShaderMaterial, SRGBTransfer, Vector2 } from 'three';

/** One full-resolution finish pass with a low-cost, edge-aware FXAA filter. */
export function createQhdFinish(width: number, height: number, renderer: {
  toneMapping: number;
  toneMappingExposure: number;
  outputColorSpace: string;
}) {
  if (renderer.toneMapping !== ACESFilmicToneMapping) {
    throw new Error('The QHD finish expects ACES filmic tone mapping.');
  }
  if (ColorManagement.getTransfer(renderer.outputColorSpace) !== SRGBTransfer) {
    throw new Error('The QHD finish expects sRGB output.');
  }

  const material = new RawShaderMaterial({
    name: 'Woodland QHD edge-aware output finish',
    glslVersion: GLSL3,
    uniforms: {
      tDiffuse: { value: null },
      toneMappingExposure: { value: renderer.toneMappingExposure },
      resolution: { value: new Vector2(width, height) },
      outputResolution: { value: new Vector2(width, height) },
      upscaled: { value: 0 },
      sceneTime: { value: 0 },
      wideCamera: { value: 1 },
    },
    vertexShader: `precision highp float;
      uniform mat4 modelViewMatrix;uniform mat4 projectionMatrix;
      in vec3 position;in vec2 uv;out vec2 vUv;
      void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `precision highp float;
      precision highp sampler2D;
      uniform sampler2D tDiffuse;
      uniform vec2 resolution;
      uniform vec2 outputResolution;
      uniform float upscaled;
      uniform float sceneTime;
      uniform float wideCamera;
      in vec2 vUv;
      out highp vec4 fragColour;
      #include <tonemapping_pars_fragment>
      #include <colorspace_pars_fragment>

      vec3 outputTexel(ivec2 point){
        point=clamp(point,ivec2(0),ivec2(resolution)-1);
        vec4 colour=texelFetch(tDiffuse,point,0);
        colour.rgb=ACESFilmicToneMapping(colour.rgb);
        return sRGBTransferOETF(colour).rgb;
      }

      vec3 outputSample(vec2 uv){
        vec4 colour=texture(tDiffuse,clamp(uv,.5/resolution,1.-.5/resolution));
        colour.rgb=ACESFilmicToneMapping(colour.rgb);
        return sRGBTransferOETF(colour).rgb;
      }

      float luma(vec3 colour){return dot(colour,vec3(.299,.587,.114));}

      void main(){
        ivec2 point=ivec2(floor(vUv*resolution));
        vec3 centre=upscaled>.5?outputSample(vUv):outputTexel(point);
        vec3 colour=centre;

        // Five taps test the nearest cross. Only likely edge pixels take part
        // in the directional blend, which keeps eyes, hair and fine texture
        // sharp across most of the image.
        vec2 texel=1./resolution;
        vec3 north=upscaled>.5?outputSample(vUv+vec2(0.,texel.y)):outputTexel(point+ivec2(0,1));
        vec3 south=upscaled>.5?outputSample(vUv-vec2(0.,texel.y)):outputTexel(point-ivec2(0,1));
        vec3 east=upscaled>.5?outputSample(vUv+vec2(texel.x,0.)):outputTexel(point+ivec2(1,0));
        vec3 west=upscaled>.5?outputSample(vUv-vec2(texel.x,0.)):outputTexel(point-ivec2(1,0));

        float centreLuma=luma(centre);
        float northLuma=luma(north);
        float southLuma=luma(south);
        float eastLuma=luma(east);
        float westLuma=luma(west);
        float minimumLuma=min(centreLuma,min(min(northLuma,southLuma),min(eastLuma,westLuma)));
        float maximumLuma=max(centreLuma,max(max(northLuma,southLuma),max(eastLuma,westLuma)));
        float contrast=maximumLuma-minimumLuma;
        float threshold=max(.0312,maximumLuma*.125);

        if(contrast>threshold){
          bool horizontalEdge=abs(eastLuma-westLuma)>abs(northLuma-southLuma);
          vec3 low=horizontalEdge?west:south;
          vec3 high=horizontalEdge?east:north;
          float edgeStrength=horizontalEdge?abs(eastLuma-westLuma):abs(northLuma-southLuma);
          float blend=clamp((contrast-threshold)/max(contrast,1e-4),0.,.5)
            *smoothstep(threshold,threshold*3.,edgeStrength);
          colour=mix(centre,(low+centre*2.+high)*.25,blend);
        }

        float foreground=1.-smoothstep(.025,.18,vUv.y);
        float sideEdge=smoothstep(.37,.50,abs(vUv.x-.5));
        float softness=wideCamera*max(foreground*.18,sideEdge*.04);
        colour=mix(colour,(north+south+east+west)*.25,softness);

        float imageLuma=luma(colour);
        vec2 pixel=floor(vUv*outputResolution)+floor(sceneTime*12.)*vec2(13.,37.);
        float grain=fract(sin(dot(pixel,vec2(12.9898,78.233)))*43758.5453)-.5;
        colour+=grain*(.6/255.)*(1.-smoothstep(.10,.65,imageLuma));
        fragColour=vec4(max(colour,vec3(0.)),1.);
      }`,
  });
  return new ShaderPass(material);
}
