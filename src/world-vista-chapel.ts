import { VISTA_STONE_GLSL, type VistaRockMaps } from './world-vista-materials';
// @ts-expect-error Runtime Three module has no local declarations.
import { BoxGeometry, BufferGeometry, Color, CylinderGeometry, DoubleSide, ExtrudeGeometry, Float32BufferAttribute, Group, Matrix4, Mesh, MeshStandardMaterial, Path, Shape, ShapeGeometry, Texture, Vector3 } from 'three';
// @ts-expect-error Runtime Three addon has no local declarations.
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

type Batch = {material:MeshStandardMaterial; pieces:BufferGeometry[];name:string};
const smooth=(a:number,b:number,x:number)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};

/** Stonework and slate are modelled separately; the retained woodland image is a reference only. */
export function createVistaChapel(groundMap:Texture,scannedRock?:Texture,rockMaps?:VistaRockMaps):{root:Group;state:()=>Record<string,unknown>} {
  const root=new Group();root.name='Gothic valley chapel, carved windows, slate roof and open bell tower';
  // The optional dedicated surface travels with the borrowed map bundle. This
  // leaves the mountain/boulder atlas and every existing call signature intact.
  const masonryMaps=rockMaps?.chapel??rockMaps;
  const stone=new MeshStandardMaterial({color:'#acb5b3',roughness:.91});
  const trim=new MeshStandardMaterial({color:'#b7bbb1',roughness:.89});
  const slate=new MeshStandardMaterial({color:'#69767f',roughness:.72,metalness:0,vertexColors:true,side:DoubleSide});
  // The shared rock sampler uses YZ on X-facing surfaces. Rubble has a visible
  // up direction, so its side-wall projection and normal slopes must use ZY.
  const uprightMasonry=/* glsl */`
    vec3 chapelStoneColour(vec3 p,vec3 w){return texture2D(uStoneAlbedo,stonePatch(p.zy)).rgb*w.x+texture2D(uStoneAlbedo,stonePatch(p.xz)).rgb*w.y+texture2D(uStoneAlbedo,stonePatch(p.xy)).rgb*w.z;}
    float chapelStoneRoughness(vec3 p,vec3 w){return texture2D(uStoneRoughness,stonePatch(p.zy)).g*w.x+texture2D(uStoneRoughness,stonePatch(p.xz)).g*w.y+texture2D(uStoneRoughness,stonePatch(p.xy)).g*w.z;}
    vec3 chapelStoneBump(vec3 p,vec3 n,vec3 w,float strength){
      vec3 a=texture2D(uStoneNormal,stonePatch(p.zy)).xyz*2.0-1.0,b=texture2D(uStoneNormal,stonePatch(p.xz)).xyz*2.0-1.0,c=texture2D(uStoneNormal,stonePatch(p.xy)).xyz*2.0-1.0;
      a.xy*=stoneReflection(p.zy);b.xy*=stoneReflection(p.xz);c.xy*=stoneReflection(p.xy);
      vec3 perturb=vec3(0.0,a.y,a.x)*w.x+vec3(b.x,0.0,b.y)*w.y+vec3(c.x,c.y,0.0)*w.z;
      perturb-=n*dot(n,perturb);return normalize(n+perturb*strength*uStonePbr);
    }
  `;
  const patch=(material:MeshStandardMaterial,kind:'wall'|'trim'|'slate')=>{
    material.onBeforeCompile=(shader:{uniforms:Record<string,unknown>;vertexShader:string;fragmentShader:string})=>{
      Object.assign(shader.uniforms,{uStoneAlbedo:{value:masonryMaps?.albedo??scannedRock??groundMap},uStoneNormal:{value:masonryMaps?.normal??groundMap},uStoneRoughness:{value:masonryMaps?.roughness??groundMap},uStonePbr:{value:masonryMaps?1:0},uStoneGenerated:{value:masonryMaps?.generated?1:0}});
      shader.vertexShader='varying vec3 vMasonry;varying vec3 vMasonryNormal;varying vec3 vStoneX;varying vec3 vStoneY;varying vec3 vStoneZ;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvMasonry=position;vMasonryNormal=normal;vStoneX=normalMatrix*vec3(1,0,0);vStoneY=normalMatrix*vec3(0,1,0);vStoneZ=normalMatrix*vec3(0,0,1);');
      shader.fragmentShader='varying vec3 vMasonry;varying vec3 vMasonryNormal;varying vec3 vStoneX;varying vec3 vStoneY;varying vec3 vStoneZ;\n'+VISTA_STONE_GLSL+(kind==='wall'?uprightMasonry:'')+shader.fragmentShader;
      shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
        vec3 masonryP=vMasonry*${kind==='slate'?'2.1':kind==='trim'?'1.1':'.30'},masonryN=normalize(vMasonryNormal),masonryW=stoneWeights(masonryN);
        vec3 scan=${kind==='wall'?'chapelStoneColour':'stoneColour'}(masonryP,masonryW);float scanL=dot(scan,vec3(.2126,.7152,.0722));
        float masonryOcclusion=1.0;
        ${kind==='slate'?`// Keep geological grain quiet on blue-grey cleavage plates. The
        // actual overlapping tile geometry supplies the roof course relief.
        diffuseColor.rgb*=clamp(.88+scanL*.08,.88,.96);
        masonryOcclusion=mix(.86,1.0,smoothstep(.0,.09,abs(vMasonry.x)));`:`// Readable stone variation without an artificial second grid:
        // The generated rubble supplies irregular courses and weathering at the
        // actual wall scale. Dressed mouldings retain only its finer grain.
        ${kind==='trim'?`diffuseColor.rgb*=.67+scanL*.12;`:`diffuseColor.rgb*=mix(vec3(.62),scan*1.6,.55);`}
        vec2 masonryPoint=abs(masonryN.x)>.6?vMasonry.zy:vMasonry.xy;
        // Local static occlusion beneath eaves and beside nave buttresses;
        // applies to indirect light so the shared key can still light the wall.
        float naveFace=smoothstep(1.92,2.04,abs(vMasonry.x))*(1.0-smoothstep(2.35,2.56,abs(vMasonry.x)))*(1.0-smoothstep(3.55,3.80,abs(vMasonry.z)));
        float underEaves=(1.0-smoothstep(.0,.40,abs(vMasonry.y-4.08)))*naveFace;
        float buttressDistance=abs(mod(vMasonry.z+.875,1.75)-.875);
        float besideButtress=(1.0-smoothstep(.25,.52,buttressDistance))*naveFace*(1.0-smoothstep(2.65,3.5,vMasonry.y));
        float footing=1.0-smoothstep(.0,.38,vMasonry.y);
        float weatherStreak=pow(.5+.5*sin(masonryPoint.x*11.3+sin(masonryPoint.x*3.7)*1.9),3.0);
        float facadeFace=smoothstep(3.52,3.65,abs(vMasonry.z))*(1.0-smoothstep(3.90,4.10,abs(vMasonry.z)));
        float gableRoofLine=6.48-abs(vMasonry.x)*(2.33/2.05);
        float gableEave=(1.0-smoothstep(.0,.55,abs(vMasonry.y-gableRoofLine)))*facadeFace;
        float towerFace=smoothstep(.55,.82,max(abs(vMasonry.x-1.20),abs(vMasonry.z+2.35)))*(1.0-smoothstep(1.12,1.40,max(abs(vMasonry.x-1.20),abs(vMasonry.z+2.35))));
        float belowCoping=(1.0-smoothstep(.0,.52,abs(vMasonry.y-6.80)))*towerFace+(1.0-smoothstep(.0,.48,abs(vMasonry.y-8.96)))*towerFace;
        float eaveWeather=clamp(underEaves+gableEave+belowCoping,0.0,1.0)*(.30+.70*weatherStreak);
        float weatherFooting=1.0-smoothstep(.10,.60+.35*weatherStreak,vMasonry.y);
        diffuseColor.rgb*=1.0-eaveWeather*.14-weatherFooting*.10;
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.096,.108,.079),weatherFooting*(.08+.10*weatherStreak));
        masonryOcclusion*=clamp(1.0-underEaves*.30-besideButtress*.18-footing*.16,.54,1.0);`}`);
      if(kind!=='slate')shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
        vec3 stoneNormal=${kind==='wall'?'chapelStoneBump':'stoneBump'}(masonryP,masonryN,masonryW,${kind==='trim'?'.12':'.25'});
        normal=normalize(vStoneX*stoneNormal.x+vStoneY*stoneNormal.y+vStoneZ*stoneNormal.z)*faceDirection;`);
      shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
        ${kind==='slate'?`// Slate cleavage is smoother than masonry; use grain as a small
        // roughness variation rather than inheriting the whole stone response.
        roughnessFactor=clamp(.66+stoneRoughness(masonryP,masonryW)*.13,.66,.79);`:`roughnessFactor=mix(roughnessFactor,clamp(${kind==='wall'?'chapelStoneRoughness':'stoneRoughness'}(masonryP,masonryW),${kind==='trim'?'.78,.95':'.82,.99'}),uStonePbr*.55);`}`);
      shader.fragmentShader=shader.fragmentShader.replace('#include <aomap_fragment>','#include <aomap_fragment>\nreflectedLight.indirectDiffuse*=masonryOcclusion;reflectedLight.indirectSpecular*=masonryOcclusion;');
    };
    material.customProgramCacheKey=()=> 'vista-chapel-rubble-contact-v5-'+kind;
  };
  patch(stone,'wall');patch(trim,'trim');patch(slate,'slate');
  const wood=new MeshStandardMaterial({color:'#252a23',roughness:.94});
  const lead=new MeshStandardMaterial({color:'#182525',roughness:.72,metalness:.23});
  const glass=new MeshStandardMaterial({color:'#27383e',roughness:.32,metalness:.08,emissive:'#385056',emissiveIntensity:.12,side:DoubleSide});
  const warmGlass=new MeshStandardMaterial({color:'#394245',roughness:.36,emissive:'#96723f',emissiveIntensity:.075,side:DoubleSide});
  const batches:Record<string,Batch>={
    masonry:{material:stone,pieces:[],name:'Weathered coursed stone shell with real pointed openings'},
    trim:{material:trim,pieces:[],name:'Chamfered arch mouldings, buttresses, coping and tracery'},
    timber:{material:wood,pieces:[],name:'Recessed oak doors and bell louvres'},
    lead:{material:lead,pieces:[],name:'Iron mullions, roof finials and bell'},
    glass:{material:glass,pieces:[],name:'Recessed leaded lancet glass'},
    warm:{material:warmGlass,pieces:[],name:'Dim chapel window glow'},
  };
  const add=(key:string,geometry:BufferGeometry,x=0,y=0,z=0,ry=0)=>{
    const matrix=new Matrix4().makeRotationY(ry);matrix.setPosition(x,y,z);geometry.applyMatrix4(matrix);
    // Consistent attributes allow batching shaped extrusions with simple trim.
    if(geometry.index){const nonindexed=geometry.toNonIndexed();geometry.dispose();geometry=nonindexed;}
    geometry.deleteAttribute('uv');batches[key].pieces.push(geometry);
  };
  const block=(key:string,x:number,y:number,z:number,w:number,h:number,d:number,ry=0)=>add(key,new BoxGeometry(w,h,d),x,y,z,ry);
  const points=(x:number,y:number,width:number,height:number):Array<[number,number]>=>{
    const r=width*.5,stem=height-width*.7,p:Array<[number,number]>=[[x-r,y],[x+r,y],[x+r,y+stem]];
    for(let i=1;i<=10;i++){const t=i/10;p.push([x+r*(1-t*t),y+stem+(height-stem)*t]);}
    for(let i=1;i<=10;i++){const t=i/10;p.push([x-r*(2*t-t*t),y+height-(height-stem)*t]);}
    p.push([x-r,y]);return p;
  };
  const outline=(p:Array<[number,number]>,hole=false)=>{const path=hole?new Path():new Shape();path.moveTo(...p[0]);for(const point of p.slice(1))path.lineTo(...point);path.closePath();return path;};
  const pointed=(x:number,y:number,w:number,h:number)=>outline(points(x,y,w,h));
  const extrude=(shape:Shape,depth:number,bevel=false)=>new ExtrudeGeometry(shape,{depth,bevelEnabled:bevel,bevelSegments:1,steps:1,bevelSize:.025,bevelThickness:.025,curveSegments:10});
  const window=(u:number,y:number,z:number,w:number,h:number,ry:number,tx=0,tz=0,warm=false)=>{
    // All elements share the wall transform. Glass sits inside the stone reveal.
    const transform=(key:string,g:BufferGeometry,depth:number)=>{
      g.translate(u,0,depth);add(key,g,tx,0,tz,ry);
    };
    const frame=pointed(0,y-.075,w+.20,h+.20);frame.holes.push(outline(points(0,y+.045,w-.10,h-.10),true));
    transform('trim',extrude(frame,.10,true),z+.025);
    transform(warm?'warm':'glass',new ShapeGeometry(pointed(0,y+.03,w-.07,h-.08)),z-.075);
    // Three real mullions, not a bright flat window patch.
    for(let i=-1;i<=1;i++){const top=h-(i===0?.13:.5);const bar=new BoxGeometry(.036,top,.052);bar.translate(i*w*.22,y+top*.5,z-.045);bar.translate(u,0,0);add('lead',bar,tx,0,tz,ry);}
    const cross=new BoxGeometry(w*.84,.04,.05);cross.translate(u,y+h*.49,z-.039);add('lead',cross,tx,0,tz,ry);
    block('trim',tx+Math.cos(ry)*u+Math.sin(ry)*(z+.06),y-.04,tz-Math.sin(ry)*u+Math.cos(ry)*(z+.06),w+.29,.12,.23,ry);
  };
  const half=2.05,depth=7.2,eaves=4.15,ridge=6.48;
  const facade=outline([[-half,0],[half,0],[half,eaves],[0,ridge],[-half,eaves]]) as Shape;
  facade.holes.push(outline(points(0,1.25,1.42,3.05),true));
  // A low door beside the nave's main window keeps the tall facade legible.
  facade.holes.push(outline(points(-1.24,.07,.72,1.73),true));
  add('masonry',extrude(facade,.27),0,0,depth*.5);
  window(0,1.25,.29,1.42,3.05,0,0,depth*.5,true);
  const doorFrame=pointed(-1.24,0,.90,1.94);doorFrame.holes.push(outline(points(-1.24,.07,.71,1.73),true));add('trim',extrude(doorFrame,.10,true),0,0,depth*.5+.29);
  add('timber',extrude(pointed(-1.24,.07,.69,1.69),.07),0,0,depth*.5+.07);
  for(let i=0;i<6;i++)block('lead',-1.55+i*.12,.84,depth*.5+.155,.012,1.4,.015);
  const back=outline([[-half,0],[half,0],[half,eaves],[0,ridge],[-half,eaves]]) as Shape;
  back.holes.push(outline(points(0,1.3,1.08,2.5),true));add('masonry',extrude(back,.27),0,0,-depth*.5-.27);
  window(0,1.3,.0,1.08,2.5,Math.PI,0,-depth*.5-.27);
  for(const side of [-1,1]){
    const wall=outline([[-depth*.5,0],[depth*.5,0],[depth*.5,eaves],[-depth*.5,eaves]]) as Shape;
    for(const u of [-2.6,-.85,.85,2.6])wall.holes.push(outline(points(u,1.35,.82,2.25),true));
    const ry=side*Math.PI*.5;add('masonry',extrude(wall,.27),side*half,0,0,ry);
    for(const u of [-2.6,-.85,.85,2.6])window(u,1.35,.27,.82,2.25,ry,side*half,0,u===-.85);
    // Tapered supporting buttresses: each has a real sloped shoulder and foot.
    for(const z of [-3.45,-1.75,0,1.75,3.45]){
      const buttress=outline([[-.26,0],[.26,0],[.23,2.75],[.11,3.48],[-.11,3.48],[-.23,2.75]]) as Shape;
      add('trim',extrude(buttress,.53,true),side*(half+.1),0,z,side*Math.PI*.5);
      block('trim',side*(half+.30),.10,z,.69,.2,.78);
      block('trim',side*(half+.24),2.84,z,.51,.14,.59);
    }
    block('trim',side*(half+.12),eaves-.03,0,.27,.23,depth+.62);
    block('trim',side*(half+.12),.22,0,.31,.32,depth+.51);
  }
  // Slates overlap each course on both planes of an actual pitched roof.
  const slatePositions:number[]=[],slateColors:number[]=[],slateUvs:number[]=[];
  const slateQuad=(a:Vector3,b:Vector3,c:Vector3,d:Vector3,brightness:number)=>{
    for(const p of [a,b,d,b,c,d]){slatePositions.push(p.x,p.y,p.z);slateColors.push(.62*brightness,.77*brightness,.84*brightness);slateUvs.push(p.x,p.z);}
  };
  const span=half+.27,roofTop=ridge+.07,roofBottom=eaves+.10;
  const roofPoint=(side:number,t:number,z:number,offset:number)=>new Vector3(side*span*t,roofTop-(roofTop-roofBottom)*t+offset,z);
  const rows=17,columns=27;
  for(const side of [-1,1])for(let row=0;row<rows;row++)for(let col=0;col<columns;col++){
    const t0=row/rows,t1=Math.min(1,(row+1.28)/rows),w=(depth+.74)/columns;
    const z0=-depth*.5-.37+(col+(row%2)*.5)*w,z1=Math.min(depth*.5+.37,z0+w*.97);
    const variation=.76+.24*(.5+.5*Math.sin(row*18.1+col*7.9+side));
    slateQuad(roofPoint(side,t0,z0,.035),roofPoint(side,t0,z1,.035),roofPoint(side,t1,z1,.022),roofPoint(side,t1,z0,.022),variation);
  }
  const roofGeometry=new BufferGeometry();roofGeometry.setAttribute('position',new Float32BufferAttribute(slatePositions,3));roofGeometry.setAttribute('color',new Float32BufferAttribute(slateColors,3));roofGeometry.setAttribute('uv',new Float32BufferAttribute(slateUvs,2));roofGeometry.computeVertexNormals();
  for(let col=0;col<24;col++){const cap=new CylinderGeometry(.105,.105,(depth+.76)/24,7,1,false,0,Math.PI);cap.rotateZ(Math.PI*.5);cap.rotateY(Math.PI*.5);add('lead',cap,0,roofTop+.05,-depth*.5-.38+(col+.5)*(depth+.76)/24);}
  // The tower rises behind the nave. Four pierced walls give the belfry genuine depth.
  const towerX=1.20,towerZ=-2.35,towerWidth=1.78,towerBase=eaves-.38,belfryBottom=7.12,belfryTop=9.03;
  for(const side of [-1,1])for(const axis of [0,1]){
    const wall=outline([[-towerWidth*.5,0],[towerWidth*.5,0],[towerWidth*.5,belfryTop],[-towerWidth*.5,belfryTop]]) as Shape;
    wall.holes.push(outline(points(0,belfryBottom,.94,1.58),true));
    wall.holes.push(outline(points(0,5.2,.57,1.07),true));
    const ry=axis===0?(side===1?0:Math.PI):side*Math.PI*.5;
    const tx=towerX+(axis===1?side*towerWidth*.5:0),tz=towerZ+(axis===0?side*towerWidth*.5:0);
    add('masonry',extrude(wall,.18),tx,0,tz,ry);
    window(0,5.2,.18,.57,1.07,ry,tx,tz);
    // A shaded interior surface at the far wall gives the inset louvres depth
    // while leaving the bell inside the tower in front of the dark backing.
    const recess=new ShapeGeometry(pointed(0,belfryBottom+.02,.92,1.54));recess.translate(0,0,-towerWidth+.13);add('timber',recess,tx,0,tz,ry);
    // Five dark horizontal louvres inset from the reveal.
    for(let row=0;row<5;row++){const bar=new BoxGeometry(.88,.055,.17);bar.translate(0,belfryBottom+.14+row*.20,.025);add('timber',bar,tx,0,tz,ry);}
    const frame=pointed(0,belfryBottom-.04,1.10,1.71);frame.holes.push(outline(points(0,belfryBottom+.03,.88,1.50),true));add('trim',extrude(frame,.07,true),tx,0,tz,ry);
  }
  // Corner quoins, cornices, eight-sided steep spire and iron cross.
  for(const x of [-1,1])for(const z of [-1,1])for(let row=17;row<42;row++)block('trim',towerX+x*(towerWidth*.5+.015),row*.215,towerZ+z*(towerWidth*.5+.015),.24,.19,.24);
  for(const y of [towerBase,6.83,belfryTop])block('trim',towerX,y,towerZ,towerWidth+.31,.19,towerWidth+.31);
  const towerRoofPositions:number[]=[],towerRoofColors:number[]=[],towerRoofUvs:number[]=[];
  const towerRadius=1.43;
  for(let i=0;i<4;i++){
    const a=Math.PI*.25+i*Math.PI*.5,b=a+Math.PI*.5;
    const p1=new Vector3(towerX+Math.cos(a)*towerRadius,belfryTop+.14,towerZ+Math.sin(a)*towerRadius),p2=new Vector3(towerX+Math.cos(b)*towerRadius,belfryTop+.14,towerZ+Math.sin(b)*towerRadius),top=new Vector3(towerX,10.82,towerZ);
    for(const p of [p1,p2,top]){towerRoofPositions.push(p.x,p.y,p.z);towerRoofColors.push(.38+i*.045,.48+i*.045,.54+i*.045);towerRoofUvs.push(p.x,p.z);}
    // Hip ridges make the tower silhouette and material seams visible.
    const direction=new Vector3().subVectors(top,p1),beam=new CylinderGeometry(.026,.026,direction.length(),5);
    const matrix=new Matrix4().lookAt(p1,top,new Vector3(0,1,0));beam.rotateX(Math.PI*.5);beam.applyMatrix4(matrix);beam.translate((p1.x+top.x)*.5,(p1.y+top.y)*.5,(p1.z+top.z)*.5);add('lead',beam);
  }
  const towerRoof=new BufferGeometry();towerRoof.setAttribute('position',new Float32BufferAttribute(towerRoofPositions,3));towerRoof.setAttribute('color',new Float32BufferAttribute(towerRoofColors,3));towerRoof.setAttribute('uv',new Float32BufferAttribute(towerRoofUvs,2));towerRoof.computeVertexNormals();
  const combinedRoof=mergeGeometries([roofGeometry,towerRoof],false);if(!combinedRoof)throw new Error('Unable to batch chapel slate roofs');
  roofGeometry.dispose();towerRoof.dispose();const roof=new Mesh(combinedRoof,slate);roof.name='Staggered slate nave and pitched tower roofs';root.add(roof);
  block('lead',towerX,11.13,towerZ,.05,.89,.05);block('lead',towerX,11.26,towerZ,.48,.045,.045);
  const bell=new CylinderGeometry(.27,.38,.46,12,1,true);add('lead',bell,towerX,7.88,towerZ);block('lead',towerX,7.55,towerZ,.035,.25,.035);
  // Worn stairs and an enclosing ruin wall give the chapel a grounded footprint.
  for(let step=0;step<5;step++)block('trim',-1.24,-.20+step*.055,depth*.5+.91-step*.13,1.19,.16,.23);
  for(const side of [-1,1])for(let bay=0;bay<7;bay++){
    const z=-3.7+bay*1.17,height=.52+.18*(.5+.5*Math.sin(bay*4.7+side));
    block('masonry',side*3.45,height*.5-.18,z,.40,height,1.10);
    block('trim',side*3.45,height-.12,z,.49,.13,1.15);
  }
  for(const [key,batch] of Object.entries(batches)){
    const geometry=mergeGeometries(batch.pieces,false);batch.pieces.forEach(g=>g.dispose());
    if(!geometry)throw new Error(`Unable to batch chapel ${key}`);
    // The source ground texture repeats 20 times. Scale chapel UVs back so its
    // stone grain stays small without mutating that shared texture transform.
    const uv=new Float32Array(geometry.attributes.position.count*2),p=geometry.attributes.position,n=geometry.attributes.normal;
    for(let i=0;i<p.count;i++){uv[i*2]=(Math.abs(n.getX(i))>.6?p.getZ(i):p.getX(i))*.025;uv[i*2+1]=p.getY(i)*.025;}
    geometry.setAttribute('uv',new Float32BufferAttribute(uv,2));geometry.computeBoundingSphere();
    const mesh=new Mesh(geometry,batch.material);mesh.name=batch.name;mesh.castShadow=false;mesh.receiveShadow=false;root.add(mesh);
  }
  let triangles=0;root.traverse((o:Mesh)=>{if(o.isMesh)triangles+=(o.geometry.index?o.geometry.index.count:o.geometry.attributes.position.count)/3;});
  return {root,state:()=>({chapelGeometry:true,chapelWindows:'pierced lancets with recessed glass and shaded belfry louvres',chapelHeight:11.58,chapelRoof:'pitched, overlapping staggered slate; batched nave and tower',chapelTriangles:triangles,chapelDrawCalls:root.children.length,chapelReference:'world/v8/chapel-woodland-imagegen.png',chapelMaterial:masonryMaps?.generated?'dedicated generated rubble image; approximate colour-derived relief; separate wall/trim/slate responses':rockMaps?'retained2k Boulder01 clean-patch fallback; separate wall/trim/slate responses':'retained scan fallback',chapelLocalOcclusion:'eaves, buttress and footing; shaded belfry recesses',chapelFog:true,chapelMasonryFullImage:!!masonryMaps?.generated})};
}
