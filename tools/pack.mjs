import fs from 'node:fs';
import {createHash} from 'node:crypto';
const read=path=>fs.readFileSync(path,'utf8');
const base64=path=>fs.readFileSync(path).toString('base64');
const files=(dir,test)=>fs.readdirSync(dir).sort().filter(file=>test.test(file));
if(!fs.existsSync('assets/cast/index.json'))throw Error('Run npm run cast -- /path/to/Conclave-original-cast.zip first.');
const shaders=Object.fromEntries(['shaders','gpu'].flatMap(dir=>files(dir,/\.(vert|frag|glsl|wgsl)$/).map(file=>[file,read(dir+'/'+file)])));
const data={plants:JSON.parse(read('assets/plants.json')),foliage:base64('assets/plants.bin.gz'),wasm:base64('build/scene.wasm'),shaders,spells:JSON.parse(read('assets/spells.json')),cast:JSON.parse(read('assets/cast/index.json'))};
const decoder=read('node_modules/meshoptimizer/meshopt_decoder.mjs').replace('export { MeshoptDecoder };','');
const scripts=[decoder,...['resources','cast','renderer','device','vegetation','gpu','audio','director','export','player'].map(k=>read('web/'+k+'.js'))];
const html=read('web/index.html').replace('/*STYLE*/',()=>read('web/site.css'))
  .replace('<html lang="en">',()=>'<!-- Original palette and character asset notices\n'+read('assets/SPELLS-LICENSE.txt')+read('assets/cast/NOTICE.md')+'\n'+read('PHOTO-CREDITS.md')+'\nMeshoptimizer\n'+read('node_modules/meshoptimizer/LICENSE.md')+'-->\n<html lang="en">');
const site='dist/site';
fs.mkdirSync(site+'/assets',{recursive:true});
const published=new Set();
for(const external of [false,true]){
  const images={},binary={};
  function asset(path,name,ext){
    const raw=fs.readFileSync(path);
    if(!external)return raw.toString('base64');
    const hash=createHash('sha256').update(raw).digest('hex').slice(0,24);
    const file='assets/'+name+'-'+hash+'.'+ext;
    fs.writeFileSync(site+'/'+file,raw);
    published.add(file);
    return file;
  }
  for(const dir of ['assets','assets/cast']){
    for(const file of files(dir,/\.(jpg|webp)$/)){
      const [key,ext]=file.split('.');
      images[key]=asset(dir+'/'+file,key,ext);
    }
  }
  for(const key of ['performance',...data.cast.map(actor=>actor.name)]){
    binary[key]=asset('assets/cast/'+key+'.bin.gz',key,'bin');
  }
  const app=['"use strict";','const bundle='+JSON.stringify({...data,images,binary,external})+';',...scripts].join('\n');
  let page=html.replace('/*APP*/',()=>app);
  if(external)page=page.replace("connect-src 'none'","connect-src 'self'");
  fs.writeFileSync((external?site:'dist')+'/index.html',page);
}
// Remove only stale generated digests in the local build directory.
for(const file of files(site+'/assets',/^[a-z]+-[a-f0-9]{24}\.(jpg|webp|bin)$/)){
  if(!published.has('assets/'+file))fs.unlinkSync(site+'/assets/'+file);
}
