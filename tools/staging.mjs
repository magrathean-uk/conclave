import assert from 'node:assert/strict';
import fs from 'node:fs';
import {join,resolve} from 'node:path';

export async function withStage(build,name,run){
  fs.mkdirSync(build,{recursive:true});
  const stage=fs.mkdtempSync(resolve(build,name+'-'));
  let preserve=false;
  try{return await run(stage)}catch(error){
    preserve=error.recoveryDirectory===stage;
    throw error;
  }finally{if(!preserve)fs.rmSync(stage,{recursive:true,force:true})}
}

// Preserve every previous file before changing any destination. Renaming each
// staged file avoids exposing a partial write. Restore the set on a failed move.
export function replaceSet(stage,moves){
  const backup=join(stage,'previous');
  fs.mkdirSync(backup);
  const previous=moves.map(([source,destination],i)=>{
    if(source)assert(fs.statSync(source).isFile(),source+' is not a file');
    const entry=fs.lstatSync(destination,{throwIfNoEntry:false});
    if(!entry)return null;
    assert(entry.isFile(),destination+' is not a regular file');
    const saved=join(backup,String(i));
    fs.linkSync(destination,saved);
    return saved;
  });
  let replaced=0;
  try{
    for(const [source,destination] of moves){
      if(source)fs.renameSync(source,destination);
      else if(previous[replaced])fs.unlinkSync(destination);
      replaced++;
    }
  }catch(error){
    const failures=[];
    while(replaced>0){
      const i=--replaced,[source,destination]=moves[i];
      try{
        if(previous[i])fs.renameSync(previous[i],destination);
        else if(source)fs.unlinkSync(destination);
      }catch(failure){failures.push(failure)}
    }
    if(!failures.length)throw error;
    const failure=new AggregateError([error,...failures],'Replacement and recovery failed. Previous files are in '+backup);
    failure.recoveryDirectory=stage;
    throw failure;
  }
}
