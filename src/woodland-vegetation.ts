// @ts-expect-error Runtime Three module has no local declarations.
import { BufferGeometry, Color, Float32BufferAttribute, Vector3 } from 'three';

export const WOODLAND_FORMS=['fern','broadleaf','sedge','sapling','moss','deadwood'] as const;
export type WoodlandForm=typeof WOODLAND_FORMS[number];

/** Actual folded surfaces: the generated atlas supplies pigment, never silhouette/opacity. */
export function createWoodlandGeometry(form:WoodlandForm,variant=0):BufferGeometry {
  const positions:number[]=[],colors:number[]=[],uvs:number[]=[],pigment:number[]=[];
  const green=new Color(variant?'#819762':'#78925c'),wood=new Color('#75664c');
  const tri=(a:Vector3,b:Vector3,c:Vector3,color:Color,uv:number[][],weight=0)=>{
    [a,b,c].forEach((p,i)=>{positions.push(p.x,p.y,p.z);colors.push(color.r,color.g,color.b);uvs.push(...uv[i]);pigment.push(weight);});
  };
  const stem=(a:Vector3,b:Vector3,width:number,color=wood)=>{
    const d=b.clone().sub(a).normalize(),u=new Vector3(-d.z,0,d.x);
    if(u.lengthSq()<.001)u.set(1,0,0);u.normalize().multiplyScalar(width);
    const v=new Vector3().crossVectors(d,u).normalize().multiplyScalar(width);
    // A small tapered pentagonal branch has actual side depth in reverse orbits.
    for(let side=0;side<5;side++){
      const offset=(i:number)=>u.clone().multiplyScalar(Math.cos(i*Math.PI*2/5)).addScaledVector(v,Math.sin(i*Math.PI*2/5));
      const p=offset(side),q=offset(side+1),A=a.clone().add(p),B=a.clone().add(q),C=b.clone().addScaledVector(q,.48),D=b.clone().addScaledVector(p,.48);
      tri(A,B,C,color,[[0,0],[0,0],[0,0]]);tri(A,C,D,color,[[0,0],[0,0],[0,0]]);
    }
  };
  const leaf=(base:Vector3,angle:number,length:number,width:number,rise:number,tile:number,tint=green)=>{
    const direction=new Vector3(Math.cos(angle),rise,Math.sin(angle)),across=new Vector3(-Math.sin(angle),0,Math.cos(angle));
    const tip=base.clone().addScaledVector(direction,length),mid=base.clone().addScaledVector(direction,length*.44),fold=mid.clone();fold.y+=width*(.46+.12*Math.sin(angle*1.7)**2);
    const left=mid.clone().addScaledVector(across,width),right=mid.clone().addScaledVector(across,-width*.91);
    left.y-=width*(.10+.08*Math.sin(angle));right.y+=width*.12*Math.cos(angle*1.3);
    const upper=base.clone().addScaledVector(direction,length*.76),upperFold=upper.clone();upperFold.y+=width*.38;
    const upperLeft=upper.clone().addScaledVector(across,width*.57),upperRight=upper.clone().addScaledVector(across,-width*.49);
    upperLeft.y-=width*.13;upperRight.y+=width*.09*Math.sin(angle+.7);tip.y-=width*.10;
    // Atlas order in image: top-left fern, top-right broadleaf, bottom-left sedge, bottom-right sapling.
    // Stay inside each tile with a margin to prevent mip bleeding.
    const col=tile%2,row=tile<2?1:0;
    const uv=(u:number,v:number)=>[col*.5+.025+u*.45,row*.5+.025+v*.45];
    tri(base,left,fold,tint,[uv(.5,0),uv(0,.48),uv(.5,.48)],1);
    tri(base,fold,right,tint,[uv(.5,0),uv(.5,.48),uv(1,.48)],1);
    tri(fold,left,upperLeft,tint,[uv(.5,.48),uv(0,.48),uv(.2,.76)],1);
    tri(fold,upperLeft,upperFold,tint,[uv(.5,.48),uv(.2,.76),uv(.5,.76)],1);
    tri(right,fold,upperFold,tint,[uv(1,.48),uv(.5,.48),uv(.5,.76)],1);
    tri(right,upperFold,upperRight,tint,[uv(1,.48),uv(.5,.76),uv(.8,.76)],1);
    tri(upperFold,upperLeft,tip,tint,[uv(.5,.76),uv(.2,.76),uv(.5,1)],1);
    tri(upperRight,upperFold,tip,tint,[uv(.8,.76),uv(.5,.76),uv(.5,1)],1);
  };
  if(form==='fern')for(let branch=0;branch<(variant?5:6);branch++){
    const angle=branch*2.399963+variant*.62,reach=.62+.26*Math.sin(branch*1.7+variant)**2;
    const point=(t:number)=>{const curve=angle+.24*Math.sin(t*2.3+branch);return new Vector3(Math.cos(curve)*reach*t,(variant?.33:.26)*Math.sin(t*Math.PI*.85)+.015*t,Math.sin(curve)*reach*t);};
    const points=Array.from({length:5},(_,i)=>point(i/4));
    for(let i=0;i<4;i++)stem(points[i],points[i+1],.003);
    for(let i=1;i<=5;i++)for(const side of [-1,1])leaf(point(i/6),angle+side*(1.05+.07*Math.sin(i+branch)),.235*(1-i/7),.044*(1-i/7),-.10+.06*Math.sin(i+branch),0);
  }
  if(form==='broadleaf')for(let branch=0;branch<(variant?7:5);branch++){
    const angle=branch*2.399963+variant*.41,base=new Vector3(.08*Math.cos(angle),-.018,.08*Math.sin(angle));
    const knee=new Vector3(Math.cos(angle)*.25,.075+.05*Math.sin(branch*2.1)**2,Math.sin(angle)*.25);
    const tip=new Vector3(Math.cos(angle)*(.51+variant*.11),.22+.13*Math.sin(branch*2.1+.4)**2,Math.sin(angle)*(.51+variant*.11));
    stem(base,knee,.007);stem(knee,tip,.005);
    // Leaves start close to the ground and overlap stems, avoiding exposed pot-like legs.
    for(let j=0;j<=4;j++)leaf(knee.clone().lerp(tip,j/4),angle+(j%2?-.88:.88),.26+.025*j,.085+.009*j,.16-j*.075,1);
  }
  if(form==='sedge')for(let blade=0;blade<(variant?20:29);blade++){
    const angle=blade*2.399963+variant*.7,height=.18+(.28+variant*.11)*Math.sin(blade*3.7)**2,reach=.28+(.22+variant*.14)*Math.sin(blade*1.1)**2;
    const base=new Vector3(Math.cos(angle)*.024,-.012,Math.sin(angle)*.024),mid=new Vector3(Math.cos(angle)*reach*.48,height*.73,Math.sin(angle)*reach*.48),tip=new Vector3(Math.cos(angle)*reach,height,Math.sin(angle)*reach);
    // Two narrow folded sections form the upright, bending strap instead of a fern rosette.
    const a=new Vector3(-Math.sin(angle)*.010,0,Math.cos(angle)*.010),left=mid.clone().addScaledVector(a,.72),right=mid.clone().addScaledVector(a,-.72);
    tri(base.clone().addScaledVector(a,.18),base.clone().addScaledVector(a,-.18),left,green,[[.27,.03],[.28,.03],[.27,.29]],1);
    tri(base.clone().addScaledVector(a,-.18),right,left,green,[[.28,.03],[.28,.29],[.27,.29]],1);
    tri(left,right,tip,green,[[.27,.29],[.28,.29],[.275,.47]],1);
  }
  if(form==='sapling'){
    const tip=new Vector3(variant?-.17:.08,variant?1.75:1.38,variant?.10:-.035);stem(new Vector3(0,-.025,0),tip,.024);
    for(let branch=0;branch<(variant?11:8);branch++){
      const angle=branch*2.399963+variant*.4,base=tip.clone().multiplyScalar(.19+branch*.068),reach=(variant?.47:.38)-branch*.019,end=base.clone().add(new Vector3(Math.cos(angle)*reach,.12+.08*Math.sin(branch)**2,Math.sin(angle)*reach));
      stem(base,end,.007);
      for(let j=1;j<=4;j++)leaf(base.clone().lerp(end,j/4),angle+(j%2?.8:-.8),.17+.035*Math.sin(branch+j)**2,.060,.12,3);
    }
  }
  if(form==='moss')for(let tuft=0;tuft<20;tuft++){
    const angle=tuft*2.399963+variant*.51,r=.62*Math.sqrt(tuft/20),base=new Vector3(Math.cos(angle)*r*(variant?1.32:1),.018+.012*Math.sin(tuft*2.7)**2,Math.sin(angle)*r*(variant?.76:1)),tint=new Color(variant?'#879364':'#7e8e60').multiplyScalar(.80);
    // More compact individually cupped leaves occupy the same colony footprint.
    // Heading, pitch and base lift vary, rather than a single flat radial stipple.
    leaf(base,angle+.8+.55*Math.sin(tuft*1.8+variant),.12+.05*Math.sin(tuft*2.2)**2,.051+.008*Math.sin(tuft*1.1)**2,.04+.35*Math.sin(tuft*2.13+.6)**2,1,tint);
  }
  if(form==='deadwood'){
    // One fallen forked limb, or a scattered small twig group, instead of an upright rosette.
    const mainA=new Vector3(-.52,-.008,-.18),mainB=new Vector3(.57,.025,.19);stem(mainA,mainB,.032);
    for(let branch=0;branch<(variant?5:3);branch++){
      const t=.20+branch*.13,angle=(branch%2?1:-1)*(1.0+branch*.16),base=mainA.clone().lerp(mainB,t),end=base.clone().add(new Vector3(.25*Math.cos(angle),.02+.035*Math.sin(branch)**2,.36*Math.sin(angle)));
      stem(base,end,.011);stem(end,end.clone().add(new Vector3(.15,.01,.04)),.006);
    }
  }
  const geometry=new BufferGeometry();geometry.setAttribute('position',new Float32BufferAttribute(positions,3));geometry.setAttribute('color',new Float32BufferAttribute(colors,3));geometry.setAttribute('uv',new Float32BufferAttribute(uvs,2));geometry.setAttribute('botanicalPigment',new Float32BufferAttribute(pigment,1));geometry.computeVertexNormals();geometry.computeBoundingBox();geometry.computeBoundingSphere();geometry.name=`Solid cupped woodland ${form} growth ${variant+1}`;return geometry;
}
