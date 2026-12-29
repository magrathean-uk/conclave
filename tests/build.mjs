import assert from 'node:assert/strict';
import fs from 'node:fs';
import {join,resolve} from 'node:path';
import {execFile,spawnSync} from 'node:child_process';
import {setTimeout as wait} from 'node:timers/promises';
import {buildOf,hash,readEngine} from '../tools/inputs.mjs';

readEngine();
const root=fs.mkdtempSync('build/test-build-'),cwd=resolve(root);
const file=path=>join(cwd,path);
const read=path=>fs.readFileSync(file(path));
const write=(path,bytes)=>fs.writeFileSync(file(path),bytes);
const tracked=['build/scene.wasm','build/scene.json','dist/index.html','dist/site/index.html'];
function output(){
  const objects=fs.readdirSync(file('dist/site/assets/objects')).sort();
  for(const name of objects){
    assert.equal(hash(read('dist/site/assets/objects/'+name)),name.split('.')[0]);
  }
  const build=buildOf(read('dist/index.html'));
  assert(build);
  assert.equal(buildOf(read('dist/site/index.html')),build);
  return {build,objects,files:tracked.map(path=>hash(read(path)))};
}

const fault=String.raw`
import fs from 'node:fs';
import assert from 'node:assert/strict';
const mode=process.env.BUILD_TEST_FAULT;
if(process.argv.includes('--lock-held')){
  const {readFileSync,renameSync,writeFileSync}=fs;
  let sawInput=false,paused=false;
  fs.readFileSync=(path,...args)=>{
    const raw=readFileSync(path,...args);
    if(mode==='changed-input'&&path==='assets/plants.json'&&!sawInput){
      sawInput=true;
      fs.appendFileSync(path,'\n');
    }
    return raw;
  };
  fs.renameSync=(from,to)=>{
    if(from==='dist/.build-transaction/next/dist/site'){
      if(mode==='rename')throw Error('Injected rename failure');
      if(mode==='kill')process.kill(process.pid,'SIGKILL');
    }
    return renameSync(from,to);
  };
  fs.writeFileSync=(path,...args)=>{
    if(String(path).includes('/assets/objects/')){
      if(mode==='write')throw Error('Injected object write failure');
      if(mode==='pause'&&!paused){
        paused=true;
        writeFileSync('packing','');
        const deadline=Date.now()+15000;
        while(!fs.existsSync('resume')){
          assert(Date.now()<deadline,'Timed out waiting to finish the first pack');
          Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,20);
        }
      }
    }
    return writeFileSync(path,...args);
  };
}
`;
const run=(args,mode)=>spawnSync(process.execPath,args,{
  cwd,encoding:'utf8',timeout:args.includes('--compile')?120000:30000,
  env:{...process.env,BUILD_TEST_FAULT:mode??''}
});
const pack=['--import','./fault.mjs','tools/pack.mjs'];
const check=(args,mode,message)=>{
  const result=run(args,mode);
  assert.ifError(result.error);
  if(message){
    assert.equal(result.status,1,result.stderr);
    assert.match(result.stderr,message);
  }else assert.equal(result.status,0,result.stderr);
};
const start=mode=>new Promise(resolve=>{
  execFile(process.execPath,pack,{cwd,timeout:30000,env:{...process.env,BUILD_TEST_FAULT:mode}},(error,stdout,stderr)=>
    resolve({error,stderr}));
});

try{
  for(const path of ['src','gpu','shaders','web','assets','tools','tests','package.json','PHOTO-CREDITS.md'])
    fs.cpSync(path,file(path),{recursive:true});
  fs.symlinkSync(resolve('node_modules'),file('node_modules'));
  if(fs.existsSync('.venv'))fs.symlinkSync(resolve('.venv'),file('.venv'));
  fs.mkdirSync(file('build'));
  for(const path of tracked.slice(0,2))fs.copyFileSync(path,file(path));
  write('fault.mjs',fault);
  check(pack);
  const original=output(),plants=read('assets/plants.json');
  const freshness="import {requireCurrentBuild} from './tools/inputs.mjs'; requireCurrentBuild('dist/site/index.html')";
  check(['--eval',freshness]);

  check(pack,'changed-input',/Build inputs changed while packing/);
  assert.deepEqual(output(),original);
  for(const path of ['tests/site.mjs','tests/hosted.mjs'])
    check([path],null,/dist\/site\/index.html was not built from the current files/);
  check(pack,'write',/Injected object write failure/);
  assert.deepEqual(output(),original);
  check(pack,'rename',/Injected rename failure/);
  assert.deepEqual(output(),original);

  assert.equal(run(pack,'kill').status,1);
  assert(fs.existsSync(file('dist/.build-transaction')));
  check(pack,'write',/Injected object write failure/);
  assert.deepEqual(output(),original);

  const first=start('pause');
  const deadline=Date.now()+12000;
  while(!fs.existsSync(file('packing'))){
    assert(Date.now()<deadline,'Timed out waiting for the first pack');
    await wait(20);
  }
  const second=start('');
  const blocked=await Promise.race([second.then(()=>false),wait(400,true)]);
  write('resume','');
  assert(blocked,'A competing pack completed while the first held the build lock');
  for(const {error,stderr} of await Promise.all([first,second]))assert(!error,stderr);
  const changed=output();
  assert.notEqual(changed.build,original.build);
  assert.deepEqual(changed.objects,original.objects);
  check(['--eval',freshness]);

  write('assets/plants.json',plants);
  check(pack);
  assert.deepEqual(output(),original);
  for(const path of ['assets/extra.jpg','assets/cast/extra.webp']){
    write(path,'extra');
    check(pack,null,/Unexpected image/);
    fs.unlinkSync(file(path));
  }
  assert.deepEqual(output(),original);

  fs.appendFileSync(file('src/scene.cpp'),'\nextern "C" __attribute__((export_name("test_build_generation"))) int test_build_generation(){return 1;}\n');
  for(const args of [pack,['--eval',freshness],['tools/live.mjs','http://127.0.0.1:1/']])
    check(args,null,/scene.wasm was not built from the current engine sources/);
  check([...pack,'--compile']);
  const recompiled=output();
  assert.notEqual(recompiled.files[0],original.files[0]);
  assert.notEqual(recompiled.build,original.build);
  check(['--eval',freshness]);
  fs.copyFileSync('build/scene.wasm',file('build/scene.wasm'));
  check(pack,null,/scene.wasm was not built from the current engine sources/);
  console.log('Build overlap, rollback, interruption, input snapshots, engine provenance and website freshness passed');
}finally{
  fs.rmSync(root,{recursive:true,force:true});
}
