import type { SharedWeatherRuntime } from './weather-runtime';
// @ts-expect-error Runtime Three module has no local declarations.
import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Texture, Vector3 } from 'three';

import { worldTerrainHeight } from './world-vista';
import { createGrass } from './grass';

export interface Undergrowth {
  root: Group;
  update: (time: number, camera?: Group) => void;
  dispose: () => void;
  /** Drop grass and fern clumps that no runtime camera can see. */
  keepVisibleGrass: (isVisible: (center: Vector3, radius: number) => boolean) => void;
}

type Point = { x: number; y: number; z: number };

/** A tiny deterministic PRNG keeps the forest stable between pauses and reloads. */
class Seed {
  private state = 0x6d2b79f5;
  next(): number {
    this.state |= 0;
    this.state = (this.state + 0x6d2b79f5) | 0;
    let result = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    result = (result + Math.imul(result ^ (result >>> 7), 61 | result)) ^ result;
    return ((result ^ (result >>> 14)) >>> 0) / 4294967296;
  }
  range(min: number, max: number): number { return min + (max - min) * this.next(); }
  signed(amount: number): number { return this.range(-amount, amount); }
}

const palette = {
  root: [new Color('#30291e'), new Color('#453722'), new Color('#594329')],
};

const appendTriangle = (positions: number[], colors: number[], phases: number[], a: Point, b: Point, c: Point, color: Color, phase = 0): void => {
  for (const point of [a, b, c]) {
    positions.push(point.x, point.y, point.z);
    colors.push(color.r, color.g, color.b);
    phases.push(phase);
  }
};

const appendQuad = (positions: number[], colors: number[], phases: number[], a: Point, b: Point, c: Point, d: Point, color: Color, phase = 0): void => {
  appendTriangle(positions, colors, phases, a, b, c, color, phase);
  appendTriangle(positions, colors, phases, a, c, d, color, phase);
};

const geometryFrom = (positions: number[], colors: number[], phases: number[]): BufferGeometry => {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.setAttribute('aPhase', new Float32BufferAttribute(phases, 1));
  geometry.computeVertexNormals();
  return geometry;
};

const groundMaterial = (color: Color): MeshStandardMaterial => new MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 1, metalness: 0, side: DoubleSide });

/** There is no tall geometry in the actors' feet / hearth sight line. */
const isClear = (x: number, z: number, margin = 0): boolean => {
  const hearth = Math.hypot(x, z + 0.05) < 1.25 + margin;
  const castArc = Math.abs(x) < 3.05 + margin && z > -2.85 - margin && z < 1.52 + margin;
  return hearth || castArc;
};

const addTube = (positions: number[], colors: number[], phases: number[], points: Point[], radius: number, color: Color): void => {
  const sides = 5;
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1]; const b = points[i]; const dx = b.x - a.x; const dz = b.z - a.z;
    const length = Math.max(0.0001, Math.hypot(dx, dz)); const nx = -dz / length; const nz = dx / length;
    for (let side = 0; side < sides; side += 1) {
      const angleA = side / sides * Math.PI * 2; const angleB = (side + 1) / sides * Math.PI * 2;
      const rA = radius * (1 - (i - 1) / points.length * 0.48); const rB = radius * (1 - i / points.length * 0.58);
      const vertex = (point: Point, angle: number, r: number): Point => ({ x: point.x + nx * Math.cos(angle) * r, y: point.y + Math.sin(angle) * r, z: point.z + nz * Math.cos(angle) * r });
      appendQuad(positions, colors, phases, vertex(a, angleA, rA), vertex(a, angleB, rA), vertex(b, angleB, rB), vertex(b, angleA, rB), color);
    }
  }
};

const makeRoots = (seed: Seed): BufferGeometry => {
  const positions: number[] = []; const colors: number[] = []; const phases: number[] = [];
  for (let root = 0; root < 100; root += 1) {
    const x = seed.signed(5.8); const z = seed.range(-5.8, 4.2);
    if (isClear(x, z, 0.15) || Math.hypot(x, z) < 1.05) continue;
    const angle = seed.range(0, Math.PI * 2); const length = seed.range(0.13, 0.42); const points: Point[] = [];
    const bend=seed.signed(.13),phase=seed.range(0,Math.PI*2);
    for (let step = 0; step < 6; step += 1) {
      const t = step / 5;
      const curve=Math.sin(t*Math.PI)*bend+Math.sin(t*9+phase)*.012;
      const px=x+Math.cos(angle)*length*t-Math.sin(angle)*curve;
      const pz=z+Math.sin(angle)*length*t+Math.cos(angle)*curve;
      points.push({x:px,y:worldTerrainHeight(px,pz)+.003+Math.sin(t*Math.PI)*.004,z:pz});
    }
    if(points.some(point=>isClear(point.x,point.z,.22)))continue;
    addTube(positions, colors, phases, points, seed.range(0.006, 0.013), palette.root[root % palette.root.length]);
  }
  return geometryFrom(positions, colors, phases);
};

const makeLeaf = (): BufferGeometry => {
  const positions: number[]=[];const colors:number[]=[];const phases:number[]=[];
  // A cupped, lobed outline and a bent central vein avoid the former four-triangle
  // diamonds that read as bright paper confetti on the soil.
  for(let segment=0;segment<18;segment++){
    const cross=(t:number):Point[]=>{
      const x=-.13+t*.28;
      const width=Math.pow(Math.max(0,Math.sin(t*Math.PI)),.76)*.058*(.82+.18*Math.sin(t*Math.PI*10));
      const ridge=.006+Math.sin(t*Math.PI)*.012+t*t*.006;
      return [{x,y:ridge-.010*Math.sin(t*Math.PI)+.003*Math.sin(t*23),z:width},{x,y:ridge,z:0},{x,y:ridge-.011*Math.sin(t*Math.PI)-.002*Math.sin(t*17),z:-width}];
    };
    const a=cross(segment/18),b=cross((segment+1)/18);
    const color=new Color('#56452e').multiplyScalar(.82+.14*Math.sin(segment*1.72));
    appendQuad(positions,colors,phases,a[0],a[1],b[1],b[0],color);
    appendQuad(positions,colors,phases,a[1],a[2],b[2],b[1],color.clone().multiplyScalar(.86));
  }
  return geometryFrom(positions,colors,phases);
};

const makeTwig = (): BufferGeometry => {
  const positions: number[] = []; const colors: number[] = []; const phases: number[] = [];
  addTube(positions, colors, phases, [{ x: -0.22, y: 0, z: 0 }, { x: 0.24, y: 0.016, z: 0.01 }], 0.007, new Color('#44331f'));
  addTube(positions, colors, phases, [{ x: 0.02, y: 0.01, z: 0 }, { x: 0.13, y: 0.035, z: 0.13 }], 0.003, new Color('#4e3a22'));
  return geometryFrom(positions, colors, phases);
};

const matrix = new Matrix4(); const tempPosition = new Vector3(); const tempScale = new Vector3();

const edgePoint = (seed: Seed, foreground = false): { x: number; z: number } => {
  for (;;) {
    let x: number; let z: number;
    if (foreground) {
      z = seed.range(1.8, 4.2); x = seed.next() < 0.5 ? seed.range(-5.7, -1.75) : seed.range(1.75, 5.7);
    } else if (seed.next() < 0.52) {
      x = seed.next() < 0.5 ? seed.range(-6.2, -3.1) : seed.range(3.1, 6.2); z = seed.range(-5.8, 3.9);
    } else {
      x = seed.range(-5.9, 5.9); z = seed.range(-6.5, -2.6);
    }
    if (!isClear(x, z, 0.22)) return { x, z };
  }
};

/**
 * Camera-facing forest floor: photographed grass and fern variants, winding roots, leaf litter and small twigs. It intentionally leaves
 * the hearth and the five actors' ankle line open.
 */
export const createUndergrowth = (grassModel:Group,grassAlpha:Texture,grassDry:Texture,fernModel:Group,fernAlpha:Texture,weather?:SharedWeatherRuntime): Undergrowth => {
  const seed = new Seed(); const root = new Group(); root.name = 'Dense Diablo forest floor undergrowth';
  const resources: Array<{ dispose: () => void }> = [];
  const animated: Array<(time: number, camera?: Group) => void> = [];

  const meadow=createGrass(grassModel,grassAlpha,grassDry,false,weather);
  root.add(meadow.root);resources.push({dispose:meadow.dispose});animated.push(meadow.update);

  const ferns=createGrass(fernModel,fernAlpha,null,true,weather);
  root.add(ferns.root);resources.push({dispose:ferns.dispose});animated.push(ferns.update);

  const rootGeometry = makeRoots(seed); const roots = new Mesh(rootGeometry, groundMaterial(new Color('#473720'))); roots.name = 'Winding exposed forest floor roots'; roots.castShadow = true; roots.receiveShadow = true; root.add(roots); resources.push(rootGeometry, roots.material as MeshStandardMaterial);

  const leafGeometry = makeLeaf(); const leafMaterial = groundMaterial(new Color('#6a5331')); const leaves = new InstancedMesh(leafGeometry, leafMaterial, 1250); leaves.name = 'Abundant cupped fallen leaf litter';
  let leafCount=0;
  for (let index = 0; index < 1250; index += 1) {
    let x=0,z=0,accepted=false;
    for(let attempt=0;attempt<80;attempt++){
      x=seed.signed(7.2);z=index<375?seed.range(3.5,12):seed.range(-7.4,4.8);
      const cluster=.5+.5*Math.sin(x*.83+Math.sin(z*.71))*Math.cos(z*.94-x*.31);
      const rearLimit=9.9+1.15*Math.sin(x*.69+.4)+.55*Math.cos(x*1.73);
      const outer=Math.max(0,Math.min(1,Math.min(7.2-Math.abs(x),z+7.4,rearLimit-z)/1.7));
      const density=(.18+cluster*.72)*outer*(isClear(x,z,.1)?.22:1);
      if(seed.next()<density){accepted=true;break;}
    }
    if(!accepted)continue;
    const scale = seed.range(0.13, 0.38);
    tempPosition.set(x, worldTerrainHeight(x,z)+.008+seed.next()*.007, z); tempScale.set(scale, scale, scale * seed.range(0.72, 1.25));
    matrix.makeRotationY(seed.range(0, Math.PI * 2)); matrix.scale(tempScale); matrix.setPosition(tempPosition); leaves.setMatrixAt(leafCount, matrix);
    leaves.setColorAt(leafCount, new Color().setScalar(seed.range(.6, 1.25)));
    leafCount++;
  }
  leaves.count=leafCount;
  leaves.instanceMatrix.needsUpdate = true; if (leaves.instanceColor) leaves.instanceColor.needsUpdate = true;
  leaves.castShadow = false; leaves.receiveShadow = true; root.add(leaves); resources.push(leafGeometry, leafMaterial);

  const twigGeometry = makeTwig(); const twigMaterial = groundMaterial(new Color('#45331e')); const twigs = new InstancedMesh(twigGeometry, twigMaterial, 220); twigs.name = 'Scattered forked fallen twigs';
  for (let index = 0; index < 220; index += 1) {
    // Small woody pieces collect outside the stage rather than crossing bare soil.
    const point = edgePoint(seed, seed.next() < 0.25);
    const scale = seed.range(0.18, 0.48); tempPosition.set(point.x, worldTerrainHeight(point.x,point.z)+.007, point.z); tempScale.set(scale, scale, scale);
    matrix.makeRotationY(seed.range(0, Math.PI * 2)); matrix.scale(tempScale); matrix.setPosition(tempPosition); twigs.setMatrixAt(index, matrix);
    twigs.setColorAt(index, new Color().setScalar(seed.range(.72, 1.2)));
  }
  twigs.instanceMatrix.needsUpdate = true; if (twigs.instanceColor) twigs.instanceColor.needsUpdate = true;
  twigs.castShadow = true; twigs.receiveShadow = true; root.add(twigs); resources.push(twigGeometry, twigMaterial);

  return {
    root,
    update: (time: number, camera?: Group): void => { animated.forEach(update => update(time,camera)); },
    keepVisibleGrass: (isVisible: (center: Vector3, radius: number) => boolean): void => { meadow.keepVisible(isVisible); ferns.keepVisible(isVisible); },
    dispose: (): void => { resources.forEach(resource => resource.dispose()); root.clear(); },
  };
};
