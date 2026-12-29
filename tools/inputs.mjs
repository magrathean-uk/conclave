import fs from 'node:fs';
import {createHash} from 'node:crypto';

const compiler='tools/compile.sh';
const single=[compiler,'tools/pack.mjs','tools/inputs.mjs','tools/engine-build.mjs',
  'tools/build-files.mjs','tools/build-lock.py','package.json','PHOTO-CREDITS.md',
  ...['meshopt_decoder.mjs','LICENSE.md'].map(file=>'node_modules/meshoptimizer/'+file)];
const collect=dirs=>dirs.flatMap(dir=>fs.readdirSync(dir,{recursive:true,withFileTypes:true})
  .filter(entry=>entry.isFile()&&!entry.name.startsWith('.')).map(entry=>entry.parentPath+'/'+entry.name));
const snapshot=files=>new Map(files.sort().map(file=>[file,fs.readFileSync(file)]));
const engineInput=file=>file===compiler||file.startsWith('src/');
export const projectInputs=()=>snapshot([...collect(['src','gpu','shaders','web','assets']),...single]);
export const engineInputs=()=>snapshot([...collect(['src']),compiler]);
export const engineSources=inputs=>new Map([...inputs].filter(([file])=>engineInput(file)));
export const versionOf=inputs=>JSON.parse(inputs.get('package.json')).version;
export const hash=bytes=>createHash('sha256').update(bytes).digest('hex');

function digest(inputs,engine){
  const sum=createHash('sha256');
  for(const [file,raw] of inputs)sum.update('\0'+file+'\0'+raw.length+'\0').update(raw);
  if(engine)sum.update('\0build/scene.wasm\0'+engine.length+'\0').update(engine);
  return sum.digest('hex');
}

export const engineSourceDigest=inputs=>digest(engineSources(inputs));
export const inputDigest=(inputs,engine)=>digest(inputs,engine);
export function readEngine(inputs=engineInputs()){
  const error=()=>Error('build/scene.wasm was not built from the current engine sources. Run npm run build first.');
  let record,engine;
  try{
    record=JSON.parse(fs.readFileSync('build/scene.json','utf8'));
    engine=fs.readFileSync('build/scene.wasm');
  }catch(e){
    if(e.code!=='ENOENT'&&!(e instanceof SyntaxError))throw e;
    throw error();
  }
  if(record?.source!==engineSourceDigest(inputs)||record.engine!==hash(engine))throw error();
  return engine;
}

export const buildOf=page=>/<meta name="build" content="([a-f0-9]{64})">/.exec(page)?.[1];
// Local output survives a pull, a branch switch and a failed build.
export function requireCurrentBuild(player='dist/index.html'){
  const page=fs.existsSync(player)?fs.readFileSync(player,'utf8'):'';
  const build=buildOf(page),inputs=projectInputs();
  if(build!==inputDigest(inputs,readEngine(inputs)))
    throw Error(player+' was not built from the current files. Run npm run build first.');
  console.log('Player',versionOf(inputs),'build',build.slice(0,12));
  return page;
}
