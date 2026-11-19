// @ts-expect-error Runtime Three module has no local declarations.
import { Texture } from 'three';

/** Borrowed by vista; the world loader retains ownership and disposal. */
export interface VistaRockMaps { albedo: Texture; normal: Texture; roughness: Texture; generated?: boolean; chapel?: VistaRockMaps }

/** Reflected stone projection; generated maps opt into full-image sampling. */
export const VISTA_STONE_GLSL = /* glsl */`
uniform sampler2D uStoneAlbedo;uniform sampler2D uStoneNormal;uniform sampler2D uStoneRoughness;uniform float uStonePbr;uniform float uStoneGenerated;
// Full-image generated surfaces use reflected tiles: colour is continuous at
// every boundary even when the source image itself is not a seamless tile.
// The default zero uniform retains the chapel's interior Boulder01 patch.
vec2 stonePatch(vec2 p){vec2 cell=floor(p),f=fract(p),uv=mix(f,1.0-f,mod(cell,2.0));return uStoneGenerated>.5?mix(vec2(.001),vec2(.999),uv):vec2(.15,.71)+uv*vec2(.29,.23);}
vec2 stoneReflection(vec2 p){return 1.0-2.0*mod(floor(p),2.0);}
vec3 stoneWeights(vec3 n){vec3 w=pow(abs(n),vec3(4.0));return w/max(.00001,w.x+w.y+w.z);}
vec3 stoneColour(vec3 p,vec3 w){return texture2D(uStoneAlbedo,stonePatch(p.yz)).rgb*w.x+texture2D(uStoneAlbedo,stonePatch(p.xz)).rgb*w.y+texture2D(uStoneAlbedo,stonePatch(p.xy)).rgb*w.z;}
float stoneRoughness(vec3 p,vec3 w){return texture2D(uStoneRoughness,stonePatch(p.yz)).g*w.x+texture2D(uStoneRoughness,stonePatch(p.xz)).g*w.y+texture2D(uStoneRoughness,stonePatch(p.xy)).g*w.z;}
vec3 stoneBump(vec3 p,vec3 n,vec3 w,float strength){
 vec3 a=texture2D(uStoneNormal,stonePatch(p.yz)).xyz*2.0-1.0,b=texture2D(uStoneNormal,stonePatch(p.xz)).xyz*2.0-1.0,c=texture2D(uStoneNormal,stonePatch(p.xy)).xyz*2.0-1.0;
 a.xy*=stoneReflection(p.yz);b.xy*=stoneReflection(p.xz);c.xy*=stoneReflection(p.xy);
 // Add tangent slopes to the geometric normal, preserving all face signs.
 vec3 perturb=vec3(0.0,a.x,a.y)*w.x+vec3(b.x,0.0,b.y)*w.y+vec3(c.x,c.y,0.0)*w.z;
 perturb-=n*dot(n,perturb);return normalize(n+perturb*strength*uStonePbr);
}
`;
