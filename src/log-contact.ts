// @ts-expect-error Runtime Three module has no local declarations.
import { Box3, BufferGeometry, Float32BufferAttribute, Group, Matrix4, Mesh, Quaternion, ShaderMaterial, Vector3 } from 'three';

type Height=(x:number,z:number)=>number;
type SurfacePoint={x:number;y:number;z:number;gap:number};
const clamp=(value:number,min:number,max:number)=>Math.max(min,Math.min(max,value));
const heightAt=(height:Height,x:number,z:number)=>{const y=height(x,z);if(!Number.isFinite(y))throw new Error('Log contact requires finite shared terrain heights.');return y;};

function surfacePoints(holder:Group,height:Height):SurfacePoint[] {
  holder.updateWorldMatrix(true,true);const points:SurfacePoint[]=[],point=new Vector3();
  holder.traverse((object:Mesh)=>{
    if(!object.isMesh)return;
    const position=object.geometry.attributes.position;
    for(let i=0;i<position.count;i++){
      point.fromBufferAttribute(position,i).applyMatrix4(object.matrixWorld);
      if(![point.x,point.y,point.z].every(Number.isFinite))throw new Error('Log contact found a nonfinite scan vertex.');
      points.push({x:point.x,y:point.y,z:point.z,gap:point.y-heightAt(height,point.x,point.z)});
    }
  });
  if(!points.length)throw new Error('Log contact requires at least one scan mesh.');
  return points;
}

/** Rigid placement only: retain scan geometry/UV/PBR and authored yaw. Call
 * after normalising/positioning the clone; replace the old floating-only fix.
 * Tilt follows the dominant trunk axis, capped at 12 degrees; the lowest
 * actual transformed vertex seats 12 mm into the undisplaced terrain.
 */
export function seatFallenLog(holder:Group,height:Height):Record<string,unknown> {
  const before=surfacePoints(holder,height),bounds=new Box3();
  const inverse=new Matrix4().copy(holder.matrixWorld).invert(),p=new Vector3();
  for(const point of before)bounds.expandByPoint(p.set(point.x,point.y,point.z).applyMatrix4(inverse));
  const size=bounds.getSize(new Vector3()),center=bounds.getCenter(new Vector3()),axis=size.x>=size.z?'x':'z';
  const a=center.clone(),b=center.clone();a[axis]=bounds.min[axis];b[axis]=bounds.max[axis];a.applyMatrix4(holder.matrixWorld);b.applyMatrix4(holder.matrixWorld);
  const span=Math.hypot(b.x-a.x,b.z-a.z);
  const tilt=span>.0001?clamp(Math.atan2(heightAt(height,b.x,b.z)-heightAt(height,a.x,a.z),span),-.20944,.20944):0;
  holder.quaternion.multiply(new Quaternion().setFromAxisAngle(new Vector3(axis==='z'?-1:0,0,axis==='x'?1:0),tilt));
  const tilted=surfacePoints(holder,height),clearance=tilted.reduce((min,point)=>Math.min(min,point.gap),Infinity);
  const correction=-.012-clearance;
  // Convert a vertical world correction into the parent's coordinates without
  // assuming an identity parent transform or changing the clone's x/z/yaw.
  const origin=new Vector3().setFromMatrixPosition(holder.matrixWorld),moved=origin.clone();moved.y+=correction;
  if(holder.parent){holder.parent.worldToLocal(origin);holder.parent.worldToLocal(moved);}
  holder.position.add(moved.sub(origin));holder.updateWorldMatrix(true,true);
  const after=surfacePoints(holder,height);
  return {vertices:before.length,dominantAxis:axis,tiltRadians:tilt,verticalCorrection:correction,minimumClearanceBefore:before.reduce((min,point)=>Math.min(min,point.gap),Infinity),minimumClearanceAfter:after.reduce((min,point)=>Math.min(min,point.gap),Infinity),embeddingMetres:.012};
}

/** One merged terrain-conforming, texture-free contact mesh for all trunks.
 * Opacity is bounded and fades with actual lower-surface clearance; elevated
 * branches cannot cast broad painted ellipses. Build after seating, add to the
 * scene root, and let its normal geometry/material disposal own this mesh.
 */
export function createFallenLogContacts(holders:readonly Group[],height:Height):{mesh:Mesh;state:Record<string,unknown>} {
  const positions:number[]=[],opacity:number[]=[],indices:number[]=[];
  let maxOpacity=0,maximumSupportSamples=0;
  for(const holder of holders){
    const all=surfacePoints(holder,height),cells=new Map<string,SurfacePoint>();
    // Retain the lowest scan point in 6 cm world cells; only surfaces within
    // 22 cm of the ground contribute, so canopy-like dead branches stay clear.
    for(const point of all){if(point.gap>.22)continue;const key=`${Math.floor(point.x/.06)},${Math.floor(point.z/.06)}`;const old=cells.get(key);if(!old||point.gap<old.gap)cells.set(key,point);}
    const support=[...cells.values()];if(!support.length)continue;
    maximumSupportSamples=Math.max(maximumSupportSamples,support.length);
    const inverse=new Matrix4().copy(holder.matrixWorld).invert(),bounds=new Box3(),p=new Vector3();
    for(const point of support)bounds.expandByPoint(p.set(point.x,point.y,point.z).applyMatrix4(inverse));
    const worldScale=new Vector3();holder.getWorldScale(worldScale);
    const pad=.18/Math.max(.0001,Math.min(Math.abs(worldScale.x),Math.abs(worldScale.z)));
    bounds.min.x-=pad;bounds.max.x+=pad;bounds.min.z-=pad;bounds.max.z+=pad;
    const nx=bounds.max.x-bounds.min.x>=bounds.max.z-bounds.min.z?24:8,nz=nx===24?8:24,offset=positions.length/3;
    for(let z=0;z<=nz;z++)for(let x=0;x<=nx;x++){
      p.set(bounds.min.x+(bounds.max.x-bounds.min.x)*x/nx,0,bounds.min.z+(bounds.max.z-bounds.min.z)*z/nz).applyMatrix4(holder.matrixWorld);
      const y=heightAt(height,p.x,p.z);let shade=0;
      for(const point of support){const distance=(point.x-p.x)**2+(point.z-p.z)**2;shade=Math.max(shade,.27*Math.exp(-distance/.0121-Math.max(0,point.gap)**2/.0144));}
      // Transparent outer row prevents a straight-edged shadow rectangle.
      if(x===0||z===0||x===nx||z===nz)shade=0;
      maxOpacity=Math.max(maxOpacity,shade);positions.push(p.x,y+.014,p.z);opacity.push(shade);
    }
    for(let z=0;z<nz;z++)for(let x=0;x<nx;x++){const i=offset+z*(nx+1)+x;indices.push(i,i+nx+1,i+1,i+1,i+nx+1,i+nx+2);}
  }
  const geometry=new BufferGeometry();geometry.setAttribute('position',new Float32BufferAttribute(positions,3));geometry.setAttribute('contactOpacity',new Float32BufferAttribute(opacity,1));geometry.setIndex(indices);geometry.computeBoundingSphere();
  const material=new ShaderMaterial({transparent:true,depthWrite:false,toneMapped:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,
    vertexShader:'attribute float contactOpacity;varying float vContactOpacity;void main(){vContactOpacity=contactOpacity;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader:'varying float vContactOpacity;void main(){if(vContactOpacity<.003)discard;gl_FragColor=vec4(vec3(0.0),clamp(vContactOpacity,0.0,.27));\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}',
  });
  const mesh=new Mesh(geometry,material);mesh.name='Merged terrain-fitted fallen trunk contact occlusion';mesh.renderOrder=1;mesh.frustumCulled=true;
  return {mesh,state:{fallenLogContactDrawCalls:indices.length?1:0,fallenLogContactTriangles:indices.length/3,fallenLogContactVertices:positions.length/3,fallenLogContactMaximumOpacity:maxOpacity,fallenLogContactMaximumSupportSamples:maximumSupportSamples,fallenLogContactTextureBytes:0,fallenLogContactOffsetMetres:.014,fallenLogContactType:'static lower-surface clearance approximation; not a dynamic light shadow'}};
}
