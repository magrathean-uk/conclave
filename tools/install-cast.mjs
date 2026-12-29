import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {replaceSet} from './staging.mjs';

export function installCast(stage,engine,assets='assets'){
  const stagedAssets=join(stage,'assets'),cast=join(stagedAssets,'cast'),destination=join(assets,'cast');
  fs.copyFileSync(join(assets,'spells.json'),join(stagedAssets,'spells.json'));
  const test=fileURLToPath(new URL('../tests/cast.mjs',import.meta.url));
  execFileSync(process.execPath,[test,resolve(engine)],{cwd:stage,stdio:'inherit'});
  const files=fs.readdirSync(cast).map(file=>[join(cast,file),join(destination,file)]);
  const names=JSON.parse(fs.readFileSync(join(cast,'index.json'))).map(actor=>actor.name);
  const obsolete=['brocade',...names.map(name=>name+'pores')].map(name=>[null,join(destination,name+'.webp')]);
  fs.mkdirSync(destination,{recursive:true});
  replaceSet(stage,[...files,...obsolete]);
}
