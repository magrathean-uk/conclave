// One digest over everything that goes into a build. The packer writes it into
// the page, so a tool can tell whether a player belongs to the current files.
import fs from 'node:fs';
import {createHash} from 'node:crypto';
const single=['tools/compile.sh','tools/pack.mjs','tools/inputs.mjs','PHOTO-CREDITS.md',
  ...['meshopt_decoder.mjs','LICENSE.md'].map(file=>'node_modules/meshoptimizer/'+file)];
export const {version}=JSON.parse(fs.readFileSync('package.json','utf8'));
export function inputDigest(){
  const files=['src','gpu','shaders','web','assets'].flatMap(dir=>fs.readdirSync(dir,{recursive:true,withFileTypes:true})
    .filter(entry=>entry.isFile()&&!entry.name.startsWith('.')).map(entry=>entry.parentPath+'/'+entry.name));
  const sum=createHash('sha256').update(version);
  for(const file of [...files,...single].sort()){
    const raw=fs.readFileSync(file);
    sum.update('\0'+file+'\0'+raw.length+'\0').update(raw);
  }
  return sum.digest('hex');
}
export const buildOf=page=>/<meta name="build" content="([a-f0-9]{64})">/.exec(page)?.[1];
// dist/ survives a pull, a branch switch and a failed build.
export function requireCurrentBuild(){
  const player='dist/index.html';
  const build=fs.existsSync(player)?buildOf(fs.readFileSync(player,'latin1')):null;
  if(build!==inputDigest())throw Error(player+' was not built from the current files. Run npm run build first.');
  console.log('Player',version,'build',build.slice(0,12));
}
