// Periodic, coherent combustion fields: broad curls survive spatial upscaling.
// @ts-expect-error Runtime Three module has no local declarations.
import { Data3DTexture, LinearFilter, RepeatWrapping, RGBAFormat, UnsignedByteType } from 'three';

export function createCombustionTexture(): Data3DTexture {
  const side = 64, data = new Uint8Array(side ** 3 * 4);
  let seed = 9272026;
  const random = (): number => { seed = (Math.imul(seed,1664525)+1013904223) >>> 0; return seed/4294967296; };
  const smooth = (x: number): number => x*x*x*(x*(x*6-15)+10);
  for(let channel=0;channel<4;channel++) {
    const bands = channel===3 ? [3,6,10] : [3,6,10];
    const grids=bands.map(n=>Float32Array.from({length:n**3},random));
    // Fine reaction energy must remain resolvable by bounded ray integration.
    const weights=channel===3?[.64,.28,.08]:[.56,.30,.14];
    for(let z=0;z<side;z++)for(let y=0;y<side;y++)for(let x=0;x<side;x++) {
      let value=0;
      for(let b=0;b<bands.length;b++) {
        const n=bands[b],grid=grids[b];
        const px=x*n/side,py=y*n/side,pz=z*n/side;
        const ix=Math.floor(px),iy=Math.floor(py),iz=Math.floor(pz);
        const tx=smooth(px-ix),ty=smooth(py-iy),tz=smooth(pz-iz);
        let sampled=0;
        for(let dz=0;dz<2;dz++)for(let dy=0;dy<2;dy++)for(let dx=0;dx<2;dx++) {
          sampled+=grid[(((iz+dz)%n)*n+(iy+dy)%n)*n+(ix+dx)%n]
            *(dx?tx:1-tx)*(dy?ty:1-ty)*(dz?tz:1-tz);
        }
        value+=sampled*weights[b];
      }
      data[((z*side+y)*side+x)*4+channel]=Math.round(value*255);
    }
  }
  const texture=new Data3DTexture(data,side,side,side);
  texture.name='64-cubed periodic combustion density, curl and fine reaction fields';
  texture.format=RGBAFormat;texture.type=UnsignedByteType;
  texture.minFilter=texture.magFilter=LinearFilter;
  texture.wrapS=texture.wrapT=texture.wrapR=RepeatWrapping;
  texture.unpackAlignment=1;texture.generateMipmaps=false;texture.needsUpdate=true;
  return texture;
}
