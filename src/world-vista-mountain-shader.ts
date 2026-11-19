import { ENVIRONMENT_ATMOSPHERE_GLSL } from './world-atmosphere';
import { VISTA_STONE_GLSL } from './world-vista-materials';

export const ROCK_VERTEX=/* glsl */`
attribute float ridgeRelief;attribute float cameraMountainWeight;
varying vec3 vRockPoint;varying vec3 vRockNormal;varying float vRelief;varying float vCameraMountainWeight;
void main(){vRockPoint=(modelMatrix*vec4(position,1.0)).xyz;vRockNormal=normalize(mat3(modelMatrix)*normal);vRelief=ridgeRelief;vCameraMountainWeight=cameraMountainWeight;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}
`;
export const ROCK_FRAGMENT=/* glsl */`
${VISTA_STONE_GLSL}
${ENVIRONMENT_ATMOSPHERE_GLSL}
uniform float uLayer;uniform sampler2D uGroundAlbedo;varying vec3 vRockPoint;varying vec3 vRockNormal;varying float vRelief;varying float vCameraMountainWeight;
uniform highp sampler3D uNoiseVolume;
float rockNoise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return texture(uNoiseVolume,(i+f+.5)/64.0).r;}
float rockFbm(vec3 p){return texture(uNoiseVolume,(p*4.0+.5)/64.0).g;}
void main(){
  vec3 p=vRockPoint,N=normalize(vRockNormal);
  float layerValue=smoothstep(30.0,37.0,length(p.xz))+smoothstep(44.0,50.0,length(p.xz));
  // Generated colour carries wide mineral beds plus finer fracture detail.
  // Normal/roughness use only the detail projection (three samples each).
  vec3 scanPoint=p*(uStoneGenerated>.5?.30:.58),scanWeights=stoneWeights(N);
  vec3 scan=stoneColour(scanPoint,scanWeights);
  if(uStoneGenerated>.5){
    vec3 macro=stoneColour(p*.067+vec3(.17,.39,.61),scanWeights);
    scan=mix(scan,macro,.72);
  }
  N=stoneBump(scanPoint,N,scanWeights,uStoneGenerated>.5?.16:.42);
  float rough=mix(.88,clamp(stoneRoughness(scanPoint,scanWeights),.64,.98),uStonePbr);
  float broad=rockFbm(p*vec3(.70,1.15,.78));
  float fine=rockFbm(p*vec3(4.2,5.8,4.3));
  float seams=rockNoise(p*vec3(3.7,.43,3.9));
  float cleft=smoothstep(.69,.88,seams);
  float strata=rockNoise(vec3(p.x*.31,(p.y+p.x*.11+p.z*.055)*3.1,p.z*.37));
  // Relief-derived bump changes lighting at pixel scale while the silhouette
  // and primary crevices remain actual geometry.
  float detail=broad*.16+fine*.09-cleft*.012;
  vec3 q0=dFdx(p),q1=dFdy(p),R1=cross(q1,N),R2=cross(N,q0);
  float determinant=dot(q0,R1);vec3 gradient=(dFdx(detail)*R1+dFdy(detail)*R2)*sign(determinant);
  if(abs(determinant)>.000000001)N=normalize(abs(determinant)*N-gradient*.018);
  // The retained scan carries mineral colour and fracture structure. Broad
  // tonal geology modulates it gently, rather than engraving noise into stone.
  float luminance=dot(scan,vec3(.2126,.7152,.0722));
  vec3 neutralRock=mix(vec3(luminance),scan,uStoneGenerated>.5?.57:.32);
  // The generated source is pale. Compress its colour range into weathered
  // exposed stone; leave genuinely bright snow to the sheltered-ledge mask.
  if(uStoneGenerated>.5)neutralRock*= (.085+.42*luminance)/max(luminance,.001);
  vec3 rock=neutralRock*mix(vec3(.67,.75,.81),vec3(.78,.81,.83),uStoneGenerated)*(.78+.22*broad);
  // Broad bedding follows elevation with a tilted fault, subdued enough to
  // leave the generated mineral colour and real geometric gullies readable.
  rock*=.83+.23*strata;
  float runoff=pow(.5+.5*sin(p.x*1.67+p.y*.18+p.z*.27+(broad-.5)*2.3),8.0);
  rock*=1.0-cleft*.095-runoff*.13*(1.0-smoothstep(.48,.85,N.y));
  float slope=clamp(N.y,0.0,1.0);
  // Most of the visible massif is exposed dark rock. Snow collects above
  // the high snowline in narrow erosion channels, sheltered faces and ledges.
  float snowHeight=smoothstep(5.15,6.65,vRelief+broad*.18);
  float ledge=smoothstep(.64,.90,slope+fine*.035);
  float sheltered=smoothstep(.08,.72,-N.z+N.x*.36);
  float channelVein=smoothstep(.77,.91,seams)*smoothstep(.37,.68,slope);
  float snow=clamp(snowHeight*sheltered*(ledge*.60+channelVein*.12)*(layerValue>1.5?1.0:0.0),0.0,.57);
  vec3 snowColour=mix(vec3(.40,.47,.52),vec3(.62,.69,.73),fine);
  vec3 albedo=mix(rock,snowColour,snow*.92);
  float forestCover=(1.0-smoothstep(1.05,3.1,vRelief))*smoothstep(.17,.67,slope)*(layerValue<1.5?1.0:.25);
  float canopyGrain=rockNoise(p*vec3(7.7,2.7,7.4));
  vec3 forest=mix(vec3(.014,.032,.026),vec3(.035,.068,.055),canopyGrain);
  // Broken canopy exposes rock on the nearer shoulder instead of covering
  // that entire landform with one smooth blue-green material.
  forestCover*=.58+.42*smoothstep(.25,.69,canopyGrain);
  albedo=mix(albedo,forest,forestCover*.72);
  // Same source-to-target direction as main.ts key at (-2.8,4,5.5),
  // targeting (0,.9,-1). This shader shades in world space.
  vec3 lightDirection=environmentKeyDirection;float direct=max(0.0,dot(N,lightDirection));
  float skyLight=.39+.25*clamp(N.y,0.0,1.0),occlusion=.73+.27*smoothstep(.12,.62,broad);
  vec3 halfVector=normalize(lightDirection+normalize(cameraPosition-p));
  float specular=pow(max(0.0,dot(N,halfVector)),mix(34.0,5.0,rough))*.035*(1.0-rough*.65);
  vec3 colour=albedo*(vec3(.65,.80,.92)*skyLight+vec3(.90,.94,1.0)*direct*.73)*occlusion+vec3(.72,.82,.90)*specular;
  float distance=length(cameraPosition-p),aerial=smoothstep(26.0,82.0,distance)*(.18+layerValue*.055);

  // The normal cameras expose the upper northern massif. A baked weight
  // restricts this treatment to that region; camera motion cannot morph it.
  // Large geometric face planes carry the light. Mineral detail stays quiet
  // and reuses the existing samples, avoiding a new texture/noise fetch.
  float cameraWork=clamp(vCameraMountainWeight,0.0,1.0);
  if(cameraWork>0.0){
  float mineral=.022+.15*sqrt(max(luminance,0.0));
  vec3 weathered=vec3(mineral)*mix(vec3(.86,.93,1.0),vec3(.95,.97,1.0),direct);
  weathered*=.91+broad*.10+(strata-.5)*.07;
  weathered*=1.0-runoff*.11-cleft*.065;
  vec3 exposed=mix(weathered,snowColour,snow*.84);
  exposed=mix(exposed,forest,forestCover*.72);
  float faceLight=pow(direct,1.3);
  vec3 cameraColour=exposed*(vec3(.64,.77,.91)*(.16+.14*slope)+vec3(.94,.96,1.0)*faceLight*.68)*(.78+.18*broad);
  cameraColour*=layerValue<1.5?1.22:1.0;
  cameraColour+=vec3(.72,.82,.90)*specular*.55;

  colour=mix(colour,cameraColour,cameraWork);
  }
  float rockCoverage=smoothstep(22.5,29.0,length(p.xz))*smoothstep(.08,.65,vRelief)*(1.0-smoothstep(.48,.91,slope)*.70);
  vec3 soil=texture2D(uGroundAlbedo,p.xz*vec2(.25,-.25)).rgb*vec3(.48,.49,.43)*(.22+.42*direct);
  colour=mix(soil,colour,rockCoverage);
  colour=environmentAerialPerspective(colour,p,cameraPosition,.40+layerValue*.08);
  gl_FragColor=vec4(colour,1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
