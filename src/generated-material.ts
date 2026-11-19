// @ts-expect-error Runtime Three module has no local declarations.
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, MirroredRepeatWrapping, NoColorSpace, RGBAFormat, SRGBColorSpace, Texture, UnsignedByteType } from 'three';

type Pixels={data:Uint8Array|Uint8ClampedArray;width:number;height:number;channels:number};

function readPixels(albedo:Texture):Pixels {
  const image=albedo.image;
  const width=image?.naturalWidth??image?.width,height=image?.naturalHeight??image?.height;
  if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width>2048||height>2048)throw new Error('Generated surface material requires a loaded image of at most 2048 x 2048 pixels.');
  if(image.data instanceof Uint8Array||image.data instanceof Uint8ClampedArray){
    const channels=image.data.length/(width*height);
    if(channels!==3&&channels!==4)throw new Error('Generated surface pixel input must have RGB or RGBA byte channels.');
    return {data:image.data,width,height,channels};
  }
  const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
  const context=canvas.getContext('2d',{willReadFrequently:true});
  if(!context)throw new Error('Canvas pixel access is unavailable for generated rock material.');
  try {
    context.drawImage(image,0,0,width,height);
    return {data:context.getImageData(0,0,width,height).data,width,height,channels:4};
  } finally {
    // Release even if an undecoded/tainted image rejects pixel access.
    canvas.width=canvas.height=0;
  }
}

/** One-time colour-derived PBR approximation, not measured height or roughness.
 * Does not edit the source image. All three textures are owned by the caller.
 */
export function createGeneratedRockMaps(albedo:Texture,surfaceLabel='rock'):{albedo:Texture;normal:Texture;roughness:Texture;generated:true} {
  const {data,width,height,channels}=readPixels(albedo),count=width*height;
  const linear=new Float32Array(256);
  for(let i=0;i<256;i++){const value=i/255;linear[i]=value<=.04045?value/12.92:((value+.055)/1.055)**2.4;}
  const luminance=new Float32Array(count),horizontal=new Float32Array(count);
  for(let i=0;i<count;i++){const p=i*channels;luminance[i]=.2126*linear[data[p]]+.7152*linear[data[p+1]]+.0722*linear[data[p+2]];}
  // Reflect neighbours like the texture's mirrored repeat, including tiny inputs.
  const mirror=(index:number,size:number)=>{const wrapped=((index%(2*size))+2*size)%(2*size);return wrapped<size?wrapped:2*size-1-wrapped;};
  const weights=[1,4,6,4,1];
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    let sum=0;for(let k=-2;k<=2;k++)sum+=luminance[y*width+mirror(x+k,width)]*weights[k+2];
    horizontal[y*width+x]=sum/16;
  }
  // Reuse luminance storage for the separably smoothed height proxy.
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    let sum=0;for(let k=-2;k<=2;k++)sum+=horizontal[mirror(y+k,height)*width+x]*weights[k+2];
    luminance[y*width+x]=sum/16;
  }
  const normalBytes=new Uint8Array(count*4),roughnessBytes=new Uint8Array(count*4);
  const clampSlope=(value:number)=>Math.max(-.18,Math.min(.18,value));
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const index=y*width+x,p=index*4;
    // Conventional UV slopes (-dh/du,-dh/dv). A small arbitrary relative
    // relief scale and hard slope bound prevent photographed shadows becoming
    // deep canyons. This proxy carries no calibrated physical height claim.
    const nx=clampSlope(-(luminance[y*width+mirror(x+1,width)]-luminance[y*width+mirror(x-1,width)])*width*.00054*.5);
    const ny=clampSlope(-(luminance[mirror(y+1,height)*width+x]-luminance[mirror(y-1,height)*width+x])*height*.00054*.5);
    const invLength=1/Math.hypot(nx,ny,1);
    normalBytes[p]=Math.round((nx*invLength*.5+.5)*255);
    normalBytes[p+1]=Math.round((ny*invLength*.5+.5)*255);
    normalBytes[p+2]=Math.round((invLength*.5+.5)*255);normalBytes[p+3]=255;
    const source=index*channels,raw=.2126*linear[data[source]]+.7152*linear[data[source+1]]+.0722*linear[data[source+2]];
    const rough=Math.max(184,Math.min(239,Math.round((.84+(.5-luminance[index])*.06+Math.abs(raw-luminance[index])*.10)*255)));
    roughnessBytes[p]=roughnessBytes[p+1]=roughnessBytes[p+2]=rough;roughnessBytes[p+3]=255;
  }
  const normal=new DataTexture(normalBytes,width,height,RGBAFormat,UnsignedByteType);
  const roughness=new DataTexture(roughnessBytes,width,height,RGBAFormat,UnsignedByteType);
  albedo.colorSpace=SRGBColorSpace;normal.colorSpace=roughness.colorSpace=NoColorSpace;
  normal.name=`Generated ${surfaceLabel} approximate smoothed luminance normal`;roughness.name=`Generated ${surfaceLabel} approximate matte roughness`;
  // Typed array row order and colour row order must agree. No source pixels change.
  for(const map of [albedo,normal,roughness]){map.flipY=false;map.wrapS=map.wrapT=MirroredRepeatWrapping;map.repeat.set(1,1);map.offset.set(0,0);map.rotation=0;map.magFilter=LinearFilter;map.minFilter=LinearMipmapLinearFilter;map.generateMipmaps=true;map.anisotropy=albedo.anisotropy;map.needsUpdate=true;}
  return {albedo,normal,roughness,generated:true};
}
