import {execFileSync} from 'node:child_process';
import {copyFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {checkImage} from './image-check.mjs';
import {replaceSet,withStage} from './staging.mjs';

const world=process.argv[2];
if(!world)throw Error('Provide the assets/world directory');
const root=fileURLToPath(new URL('../',import.meta.url));
const maps=[
  ['earth','v8/ground-earth-diff.jpg',2048,2048,'91'],
  ['soil','v8/ground-earth-nor_gl.png',2048,2048,'90'],
  ['stone','material-realism/boulder-albedo-2k.jpg',1024,1024,'89'],
  ['rock','material-realism/boulder-normal-2k.webp',1024,1024,'90'],
  ['bark','v11/hearth/12-charred-bark/base-color.jpg',1024,1024,'90'],
  ['fibre','v11/hearth/12-charred-bark/normal-opengl.png',1024,1024,'90'],
  ['ash','v11/hearth/14-ash-coals/base-color.jpg',1024,1024,'90'],
  ['slag','v11/hearth/14-ash-coals/normal-opengl.png',1024,1024,'90'],
  ['crag','generated-woodland/mountain-face-imagegen-v3.png',1536,512,'91']
];
const packed=[
  ['terrain','v8/ground-earth-disp.png','v8/ground-earth-rough.png','material-realism/boulder-roughness-2k.webp'],
  ['coals','v11/hearth/12-charred-bark/roughness.png','v11/hearth/13-crack-emission/crack-emission-mask.png','v11/hearth/14-ash-coals/roughness.jpg']
];
const encode=quality=>['-strip','-sampling-factor','4:4:4','-quality',quality];
await withStage(join(root,'build'),'materials',stage=>{
  const target=name=>join(stage,name+'.jpg');
  for(const [name,input,width,height,quality] of maps){
    execFileSync('magick',[join(world,input),'-filter','Lanczos','-resize',width+'x'+height,...encode(quality),target(name)]);
    checkImage(target(name),'JPEG',width,height);
  }
  copyFileSync(join(world,'sky/overcast-blue-hour-v1.jpg'),target('sky'));
  checkImage(target('sky'),'JPEG',1774,887);
  for(const [name,...inputs] of packed){
    execFileSync('magick',[...inputs.map(input=>join(world,input)),'-resize','1024x1024!','-colorspace','Gray','-combine',
      '-set','colorspace','sRGB',...encode('91'),target(name)]);
    checkImage(target(name),'JPEG',1024,1024,{colour:true});
  }
  const names=[...maps.map(([name])=>name),'sky',...packed.map(([name])=>name)];
  replaceSet(stage,names.map(name=>[target(name),join(root,'assets',name+'.jpg')]));
});
