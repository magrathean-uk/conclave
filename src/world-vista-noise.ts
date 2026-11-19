// @ts-expect-error Runtime Three module has no local declarations.
import { Data3DTexture, LinearFilter, RepeatWrapping, RGBAFormat, UnsignedByteType } from 'three';

/** Small periodic coherent fields, precomputed once per owned texture.
 * R = lattice noise, G = four-octave field, B = independent lattice noise.
 * Hardware trilinear filtering replaces dozens of corner hashes per pixel.
 */
export function createWorldNoiseVolume():Data3DTexture {
  const size=64,data=new Uint8Array(size*size*size*4);
  const hash=(x:number,y:number,z:number,seed=0):number=>{
    let n=Math.imul(x,374761393)^Math.imul(y,668265263)^Math.imul(z,2147483647)^seed;
    n=Math.imul(n^(n>>>13),1274126177);return ((n^(n>>>16))>>>0)/4294967295;
  };
  const wrap=(v:number,period:number)=>((v%period)+period)%period;
  const smooth=(v:number)=>v*v*(3-2*v);
  const value=(x:number,y:number,z:number,period:number):number=>{
    const ix=Math.floor(x),iy=Math.floor(y),iz=Math.floor(z),fx=smooth(x-ix),fy=smooth(y-iy),fz=smooth(z-iz);
    let total=0;
    for(let dz=0;dz<2;dz++)for(let dy=0;dy<2;dy++)for(let dx=0;dx<2;dx++)total+=hash(wrap(ix+dx,period),wrap(iy+dy,period),wrap(iz+dz,period))*(dx?fx:1-fx)*(dy?fy:1-fy)*(dz?fz:1-fz);
    return total;
  };
  for(let z=0;z<size;z++)for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    let fractal=0,weight=.5,frequency=.25;
    for(let octave=0;octave<4;octave++){fractal+=value(x*frequency,y*frequency,z*frequency,size*frequency)*weight;frequency*=2;weight*=.5;}
    const offset=((z*size+y)*size+x)*4;data[offset]=Math.round(hash(x,y,z)*255);data[offset+1]=Math.round(fractal/.9375*255);data[offset+2]=Math.round(hash(x,y,z,174763)*255);data[offset+3]=255;
  }
  const texture=new Data3DTexture(data,size,size,size);texture.name='Owned periodic woodland weather/geology noise volume';texture.format=RGBAFormat;texture.type=UnsignedByteType;texture.minFilter=texture.magFilter=LinearFilter;texture.wrapS=texture.wrapT=texture.wrapR=RepeatWrapping;texture.unpackAlignment=1;texture.generateMipmaps=false;texture.needsUpdate=true;
  return texture;
}
export function disposeWorldNoiseVolume(texture:Data3DTexture):void {
  texture.dispose();texture.image.data=new Uint8Array(0);
}
