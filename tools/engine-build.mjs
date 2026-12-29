import fs from 'node:fs';
import {dirname,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {engineInputs,engineSources} from './inputs.mjs';

// Zig only reads this copy, so changing a header during compilation cannot
// produce an engine with the wrong source digest.
export function compileEngine(output,inputs=engineInputs()){
  output=resolve(output);
  const root=process.cwd(),source=fs.mkdtempSync(dirname(output)+'/.engine-source-');
  try{
    for(const [file,bytes] of engineSources(inputs)){
      const path=source+'/'+file;
      fs.mkdirSync(dirname(path),{recursive:true});
      fs.writeFileSync(path,bytes);
    }
    const result=spawnSync('sh',[source+'/tools/compile.sh',root,output],{stdio:'inherit'});
    if(result.error)throw result.error;
    if(result.status!==0)throw Error('Zig compilation failed');
    return fs.readFileSync(output);
  }finally{
    fs.rmSync(source,{recursive:true,force:true});
  }
}
