import { WORLD_ANISOTROPY } from './render-quality';
// @ts-expect-error Runtime Three module has no local declarations.
import { ClampToEdgeWrapping, DataTexture, LinearFilter, LinearMipmapLinearFilter, MeshStandardMaterial, NoColorSpace, RepeatWrapping, RGBAFormat, SRGBColorSpace, Texture, UnsignedByteType, Vector2 } from 'three';

/** Static, world-anchored habitat coverage over the existing 132 m terrain. */
function createCoverageTexture():Texture {
  const size=256,data=new Uint8Array(size*size*4);
  const hash=(x:number,y:number,seed:number)=>{let n=Math.imul(x+seed*71,374761393)^Math.imul(y+seed*113,668265263);n=Math.imul(n^(n>>>13),1274126177);return ((n^(n>>>16))>>>0)/4294967295;};
  const noise=(u:number,v:number,cells:number,seed:number)=>{const x=u*cells,y=v*cells,ix=Math.floor(x),iy=Math.floor(y),a=x-ix,b=y-iy,fx=a*a*(3-2*a),fy=b*b*(3-2*b),h=(dx:number,dy:number)=>hash((ix+dx)%cells,(iy+dy)%cells,seed);return (h(0,0)*(1-fx)+h(1,0)*fx)*(1-fy)+(h(0,1)*(1-fx)+h(1,1)*fx)*fy;};
  for(let y=0;y<size;y++)for(let x=0;x<size;x++)for(let channel=0;channel<4;channel++)data[(y*size+x)*4+channel]=channel===3?255:Math.round(255*(noise(x/size,y/size,4,channel+3)*.55+noise(x/size,y/size,11,channel+17)*.30+noise(x/size,y/size,29,channel+29)*.15));
  const smooth=(a:number,b:number,t:number)=>{const q=Math.max(0,Math.min(1,(t-a)/(b-a)));return q*q*(3-2*q);};
  // Keep the retained clearing, grove and rock-shelter habitat placement.
  const rocks=Array.from({length:28},(_,i)=>{const a=i*2.399963,r=3.6+(i%7)*.46;const rx=Math.cos(a)*r;let rz=Math.sin(a)*r*.68-1.7;if(Math.abs(rx)<3&&rz>-.8)rz=-3.8-(i%6)*.45;return [rx,rz];});
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const wx=((x+.5)/size-.5)*132,wz=((y+.5)/size-.5)*132,index=(y*size+x)*4;
    const macro=data[index]/255,u=x/size,v=y/size;
    const leafPatch=.65*noise(u,v,37,53)+.35*noise(u,v,71,61);
    const stonePatch=.60*noise(u,v,31,71)+.40*noise(u,v,61,79);
    const mossPatch=.60*noise(u,v,37,83)+.40*noise(u,v,67,97);
    const clearing=Math.hypot(wx,wz+.6),outer=smooth(2.4,6.8,clearing+(macro-.5)*3.0);
    const grove=smooth(3.3,8.5,Math.abs(wx))*(1-smooth(-4,2,wz));
    let rockShelter=0;for(const [rx,rz] of rocks)rockShelter=Math.max(rockShelter,1-smooth(.25,1.25,Math.hypot(wx-rx,wz-rz)));
    const shelter=Math.max(rockShelter,grove*.85,outer*.55);
    // Two gently irregular worn routes pass either side of the hearth. They
    // fade before the trees and remain broad enough for the half-metre map.
    const bend=(macro-.5)*.8+(leafPatch-.5)*.45;
    const left=-1.7-.10*wz+bend,right=1.8+.07*wz+bend*.7;
    const trailDistance=Math.min(Math.abs(wx-left),Math.abs(wx-right));
    const wear=(1-smooth(.20,.95,trailDistance))*(1-smooth(2.5,5.2,Math.abs(wz+.3)));
    data[index]=Math.round(255*wear);
    data[index+1]=Math.round(255*outer*(.16+.84*smooth(.30,.72,leafPatch))*(1-wear*.65));
    data[index+2]=Math.round(255*Math.min(.90,shelter*smooth(.34,.70,mossPatch)*(.62+.38*macro)));
    data[index+3]=Math.round(255*Math.min(.90,smooth(.43,.72,stonePatch)*(.35+.40*outer)+rockShelter*.22));
  }
  const texture=new DataTexture(data,size,size,RGBAFormat,UnsignedByteType);
  texture.name='Owned static woodland habitat coverage';texture.colorSpace=NoColorSpace;texture.wrapS=texture.wrapT=ClampToEdgeWrapping;texture.magFilter=LinearFilter;texture.minFilter=LinearMipmapLinearFilter;texture.generateMipmaps=true;texture.needsUpdate=true;
  return texture;
}

/** One generated colour tile, with retained scanned relief and a little packed earth. */
export function createForestGroundMaterial(earth:Texture,roughness:Texture,normal:Texture,displacement:Texture,woodland:Texture):{material:MeshStandardMaterial;ownedCoverage:Texture;state:Record<string,unknown>} {
  earth.colorSpace=woodland.colorSpace=SRGBColorSpace;
  for(const map of [roughness,normal,displacement])map.colorSpace=NoColorSpace;
  for(const map of [earth,roughness,normal,displacement]){map.wrapS=map.wrapT=RepeatWrapping;map.repeat.set(20,20);map.anisotropy=WORLD_ANISOTROPY;}
  woodland.wrapS=woodland.wrapT=RepeatWrapping;woodland.repeat.set(1,1);woodland.offset.set(0,0);woodland.rotation=0;woodland.flipY=false;woodland.anisotropy=WORLD_ANISOTROPY;woodland.needsUpdate=true;
  const coverage=createCoverageTexture();
  const material=new MeshStandardMaterial({color:'#ffffff',map:woodland,normalMap:normal,normalScale:new Vector2(.85,.85),roughnessMap:roughness,roughness:1,metalness:0,displacementMap:displacement,displacementScale:.009,displacementBias:-.0045});
  material.name='ImageGen woodland floor with scanned earth relief';
  material.onBeforeCompile=(shader:{uniforms:Record<string,unknown>;vertexShader:string;fragmentShader:string})=>{
    Object.assign(shader.uniforms,{uForestCoverage:{value:coverage},uForestBareEarth:{value:earth}});
    shader.vertexShader='varying vec3 vForestRestWorld; varying vec3 vForestRestNormal;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvForestRestWorld=(modelMatrix*vec4(position,1.)).xyz;vForestRestNormal=normalize(mat3(modelMatrix)*normal);');
    // Overlapping, rotated patches hide both the source image edges and regular
    // mirrored repeats. Explicit world-space gradients keep mip selection stable
    // at patch boundaries as the camera moves.
    shader.fragmentShader=`varying vec3 vForestRestWorld; varying vec3 vForestRestNormal;
      uniform sampler2D uForestCoverage; uniform sampler2D uForestBareEarth;
      vec3 forestPatch(sampler2D art,vec2 uv,vec2 cell,vec2 dx,vec2 dy){
        vec2 p=uv-cell*.5;
        float turn=floor(fract(sin(dot(cell,vec2(127.1,311.7)))*43758.5453)*4.0);
        if(turn<1.0){p=vec2(-p.y,p.x);dx=vec2(-dx.y,dx.x);dy=vec2(-dy.y,dy.x);}
        else if(turn<2.0){p=-p;dx=-dx;dy=-dy;}
        else if(turn<3.0){p=vec2(p.y,-p.x);dx=vec2(dx.y,-dx.x);dy=vec2(dy.y,-dy.x);}
        return textureGrad(art,p+vec2(.5),dx,dy).rgb;
      }\n`+shader.fragmentShader
      .replace('#include <map_fragment>',`vec4 forestCoverage=texture2D(uForestCoverage,vForestRestWorld.xz/132.0+vec2(.5));
        float forestShelf=1.0-smoothstep(.16,.58,1.0-normalize(vForestRestNormal).y);
        float forestWear=forestCoverage.r;
        float forestLitter=smoothstep(.18,.78,forestCoverage.g)*mix(.55,1.0,forestShelf);
        float forestMoss=smoothstep(.08,.50,forestCoverage.b)*forestShelf;
        float forestStone=smoothstep(.12,.70,forestCoverage.a);
        float forestCool=smoothstep(3.0,9.0,length(vForestRestWorld.xz)+(forestCoverage.g-.4)*2.0);
        vec2 forestEarthUv=vForestRestWorld.xz*vec2(.25,-.25);
        vec2 forestArtUv=vForestRestWorld.xz*vec2(1.0,-1.0)/2.7;
        vec2 forestCell=floor(forestArtUv*2.0),forestPart=fract(forestArtUv*2.0);
        vec2 forestBlend=smoothstep(vec2(.32),vec2(.68),forestPart);
        vec2 forestDx=dFdx(forestArtUv),forestDy=dFdy(forestArtUv);
        vec3 forestArt=mix(mix(forestPatch(map,forestArtUv,forestCell,forestDx,forestDy),forestPatch(map,forestArtUv,forestCell+vec2(1.,0.),forestDx,forestDy),forestBlend.x),
          mix(forestPatch(map,forestArtUv,forestCell+vec2(0.,1.),forestDx,forestDy),forestPatch(map,forestArtUv,forestCell+vec2(1.),forestDx,forestDy),forestBlend.x),forestBlend.y);
        // The same two colour maps provide packed wear, leaf litter and
        // stone-speckled soil. The habitat map clusters these at metre scale.
        vec3 forestPacked=texture2D(uForestBareEarth,forestEarthUv).rgb;
        vec3 forestFloor=mix(forestArt,forestPacked,clamp(.20+forestWear*.48+forestStone*.18,0.0,.72));
        float forestGrey=dot(forestFloor,vec3(.2126,.7152,.0722));
        forestFloor=mix(forestFloor,vec3(forestGrey)*vec3(1.04,1.02,.98),forestStone*.38);
        vec3 forestTone=mix(vec3(1.02,1.04,1.02),vec3(1.23,1.10,.91),forestLitter);
        forestTone*=mix(vec3(1.0),vec3(.84,.92,1.02),forestCool*.80);
        forestTone*=mix(vec3(1.0),vec3(.75,1.05,.78),forestMoss*.48);
        diffuseColor.rgb*=forestFloor*forestTone;`)
      .replace('#include <roughnessmap_fragment>',`float forestRough=texture2D(roughnessMap,forestEarthUv).g;
        float roughnessFactor=clamp(mix(.74,.98,forestRough)-forestMoss*.08,.72,.99);`)
      .replace('#include <normal_fragment_maps>',`vec3 forestMapN=texture2D(normalMap,forestEarthUv).xyz*2.0-1.0;
        forestMapN.xy*=normalScale*mix(1.0,.55,forestMoss);
        normal=normalize(tbn*normalize(forestMapN));`);
  };
  material.customProgramCacheKey=()=> 'forest-imagegen-overlap-scan-detail-v2';
  return {material,ownedCoverage:coverage,state:{groundMaterial:'ImageGen woodland floor with scanned earth relief',groundTileMetres:2.7,groundGeneratedPixels:1254,groundNativePixels:4096,groundCoverageTextureBytes:256**2*4,groundCoverageSpanMetres:132,groundMacroBandsRemoved:true,groundMossColourPaint:false,groundPhysicalDisplacementMetres:.009,groundRoughnessBounds:[.72,.99],groundShelfCoverage:true,groundGeneratedColourLayers:1,groundGeneratedWrapping:'overlapping rotated patches with stable mip gradients',groundGeneratedRelief:'retained 4K scanned soil normal and roughness, softened in moss',groundFragmentTextureFetches:8,groundEcologicalCoverage:'worn clearing paths, clustered litter, sheltered moss and stone-speckled soil'}};
}
