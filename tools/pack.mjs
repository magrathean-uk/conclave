import fs from 'node:fs';
import {createHash} from 'node:crypto';
const read=path=>fs.readFileSync(path,'utf8');
const base64=path=>fs.readFileSync(path).toString('base64');
const files=(dir,test)=>fs.readdirSync(dir).sort().filter(file=>test.test(file));
const shaders=Object.fromEntries(['shaders','gpu'].flatMap(dir=>files(dir,/\.(vert|frag|glsl|wgsl)$/).map(file=>[file,read(dir+'/'+file)])));
const data={plants:JSON.parse(read('assets/plants.json')),foliage:base64('assets/plants.bin.gz'),wasm:base64('build/scene.wasm'),shaders,spells:JSON.parse(read('assets/spells.json'))};
const scripts=['resources','renderer','device','vegetation','gpu','audio','director','export','player'].map(k=>read('web/'+k+'.js'));
const html=read('web/index.html').replace('/*STYLE*/',()=>read('web/site.css'))
  .replace('<html lang="en">',()=>'<!-- Original palette licence\n'+read('assets/SPELLS-LICENSE.txt')+'-->\n<html lang="en">');
const site='dist/site';
fs.mkdirSync(site+'/assets',{recursive:true});
for(const external of [false,true]){
  const images={};
  for(const file of files('assets',/\.(jpg|webp)$/)){
    const raw=fs.readFileSync('assets/'+file);
    const name=file.split('.')[0];
    if(external){
      const hash=createHash('sha256').update(raw).digest('hex').slice(0,24);
      images[name]='assets/'+name+'-'+hash+'.'+file.split('.')[1];
      fs.writeFileSync(site+'/'+images[name],raw);
    }else images[name]=raw.toString('base64');
  }
  const app=['"use strict";','const bundle='+JSON.stringify({...data,images,external})+';',...scripts].join('\n');
  let page=html.replace('/*APP*/',()=>app);
  if(external)page=page.replace("connect-src 'none'","connect-src 'self'");
  fs.writeFileSync((external?site:'dist')+'/index.html',page);
}
