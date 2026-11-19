import { worldTerrainHeight } from './world-vista';
// @ts-expect-error Runtime Three module has no local declarations.
import { BufferGeometry, Float32BufferAttribute } from 'three';

/** One surface and one material from the clearing to the outer forest.
 * Denser inner rings preserve clearing detail without another
 * overlapping outer mesh, duplicate seams or a separately coloured horizon.
 */
export function createContinuousForestTerrain(adaptive:boolean):BufferGeometry {
  const radius=66,baseRings=adaptive?80:180,baseSegments=adaptive?384:768;
  const stations=new Set<number>();
  const addRadius=(r:number)=>stations.add(Math.round(r*1e6)/1e6);
  for(let i=1;i<=baseRings;i++)addRadius(radius*Math.pow(i/baseRings,1.5));
  // Resolve the northern outlet, narrow banks and authored summit. The old
  // broad grid missed these slopes between samples even at matching heights.
  for(const [start,end,step] of [[6.4,11,.2],[19.5,36,.25],[50,62,.4]]){
    for(let r=start;r<=end+1e-8;r+=step)addRadius(r);addRadius(end);
  }
  const radii=[...stations].sort((a,b)=>a-b),angles=new Set<number>();
  for(let i=0;i<baseSegments;i++)angles.add(i*Math.PI*2/baseSegments);
  if(adaptive)for(let i=0;i<768;i++){const angle=i*Math.PI*2/768;if(angle>=4.30&&angle<=5.12)angles.add(angle);}
  const azimuths=[...angles].sort((a,b)=>a-b),segments=azimuths.length,rings=radii.length;
  const positions:number[]=[0,worldTerrainHeight(0,0),0];
  const uvs:number[]=[.5,.5],indices:number[]=[];
  for(let ring=1;ring<=rings;ring++){
    const r=radii[ring-1];
    for(let sector=0;sector<=segments;sector++){
      const angle=sector===segments?Math.PI*2:azimuths[sector],x=Math.cos(angle)*r,z=Math.sin(angle)*r;
      positions.push(x,worldTerrainHeight(x,z),z);
      uvs.push(x/80+.5,.5-z/80);
    }
  }
  // This winding points upward in Three's x/z ground plane.
  for(let sector=0;sector<segments;sector++)indices.push(0,sector+2,sector+1);
  for(let ring=1;ring<rings;ring++)for(let sector=0;sector<segments;sector++){
    const a=1+(ring-1)*(segments+1)+sector,b=a+segments+1;
    indices.push(a,a+1,b,a+1,b+1,b);
  }
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(positions,3));
  geometry.setAttribute('uv',new Float32BufferAttribute(uvs,2));
  geometry.setIndex(indices);geometry.computeVertexNormals();
  // The duplicated wrap vertex preserves continuous UVs; join its lighting
  // normals as well so the azimuth seam cannot become a visible dark stripe.
  const normals=geometry.attributes.normal;
  for(let ring=1;ring<=rings;ring++){
    const a=1+(ring-1)*(segments+1),b=a+segments;
    const x=normals.getX(a)+normals.getX(b),y=normals.getY(a)+normals.getY(b),z=normals.getZ(a)+normals.getZ(b),length=Math.hypot(x,y,z);
    normals.setXYZ(a,x/length,y/length,z/length);normals.setXYZ(b,x/length,y/length,z/length);
  }
  geometry.computeBoundingBox();geometry.computeBoundingSphere();
  geometry.userData={continuousTerrain:true,radius,segments,rings,triangles:indices.length/3};
  return geometry;
}
