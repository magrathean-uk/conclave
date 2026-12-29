import fs from 'node:fs';
import {spawnSync} from 'node:child_process';

const staging='dist/.build-staging',transaction='dist/.build-transaction';
const movesFile=transaction+'/moves.json',complete=transaction+'/complete';
const saved=(dir,path)=>dir+'/previous/'+path;
const copy=(dir,path)=>dir+'/next/'+path;

export function buildMode(){
  const [flag,...args]=process.argv.slice(2);
  if(flag==='--lock-held')return args[0];
  const result=spawnSync('python3',['tools/build-lock.py',process.execPath,...process.execArgv,
    'tools/pack.mjs','--lock-held',flag??'--pack-only',...args],{stdio:'inherit'});
  if(result.error)throw result.error;
  process.exit(result.status??1);
}

function finishSwap(){
  if(!fs.existsSync(transaction))return;
  if(!fs.existsSync(complete)){
    const moves=JSON.parse(fs.readFileSync(movesFile,'utf8'));
    for(const path of moves.reverse()){
      const next=copy(transaction,path),old=saved(transaction,path);
      // Restore the staged copy first, so a second rollback can resume here.
      if(!fs.existsSync(next))fs.renameSync(path,next);
      if(fs.existsSync(old))fs.renameSync(old,path);
    }
  }
  fs.mkdirSync(staging,{recursive:true});
  // Remove the journal from its active name before deleting any of its files.
  fs.renameSync(transaction,staging+'/retired');
}

export function stageBuild(build){
  finishSwap();
  fs.mkdirSync('build',{recursive:true});
  fs.rmSync(staging,{recursive:true,force:true});
  fs.mkdirSync(staging,{recursive:true});
  const dir=fs.mkdtempSync(staging+'/outputs-');
  try{
    for(const kind of ['next','previous']){
      for(const folder of ['build','dist'])fs.mkdirSync(dir+'/'+kind+'/'+folder,{recursive:true});
    }
    const moves=build(dir+'/next');
    fs.writeFileSync(dir+'/moves.json',JSON.stringify(moves));
    fs.renameSync(dir,transaction);
    try{
      for(const path of moves){
        if(fs.existsSync(path))fs.renameSync(path,saved(transaction,path));
        fs.renameSync(copy(transaction,path),path);
      }
      fs.mkdirSync(complete);
    }catch(error){
      try{finishSwap()}catch(rollback){
        throw new AggregateError([error,rollback],'Build replacement and rollback failed. The previous files are in '+transaction);
      }
      throw error;
    }
    finishSwap();
  }finally{
    fs.rmSync(staging,{recursive:true,force:true});
  }
}
