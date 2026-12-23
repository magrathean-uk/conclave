import fs from 'node:fs';
import {createHash} from 'node:crypto';
const read=path=>fs.readFileSync(path,'utf8');
const base64=path=>fs.readFileSync(path).toString('base64');
const files=(dir,test)=>fs.readdirSync(dir).sort().filter(file=>test.test(file));
if(!fs.existsSync('assets/cast/index.json'))throw Error('Run npm run cast -- /path/to/Conclave-original-cast.zip first.');
const site='dist/site.new';
const shaders=Object.fromEntries(['shaders','gpu'].flatMap(dir=>files(dir,/\.(vert|frag|glsl|wgsl)$/).map(file=>[file,read(dir+'/'+file)])));
const data={plants:JSON.parse(read('assets/plants.json')),foliage:base64('assets/plants.bin.gz'),wasm:base64('build/scene.wasm'),shaders,spells:JSON.parse(read('assets/spells.json')),cast:JSON.parse(read('assets/cast/index.json'))};
const decoder=read('node_modules/meshoptimizer/meshopt_decoder.mjs').replace('export { MeshoptDecoder };','');
const scripts=[decoder,...['resources','cast','renderer','device','vegetation','gpu','audio','director','export','player'].map(k=>read('web/'+k+'.js'))];
const {version}=JSON.parse(read('package.json'));
const html=read('web/index.html').replace('/*STYLE*/',()=>read('web/site.css'))
  .replace('<title>',()=>'<meta name="version" content="'+version+'">\n<title>')
  .replace('<html lang="en">',()=>'<!-- Original palette and character asset notices\n'+read('assets/SPELLS-LICENSE.txt')+read('assets/cast/NOTICE.md')+'\n'+read('PHOTO-CREDITS.md')+'\nMeshoptimizer\n'+read('node_modules/meshoptimizer/LICENSE.md')+'-->\n<html lang="en">');
// The scripts are not in the page yet, so only the policy tag may match.
if(html.split("connect-src 'none'").length!==2||!/<meta [^>]*connect-src 'none'/.test(html))
  throw Error("Expected connect-src 'none' exactly once, in the policy tag of web/index.html");
// Everything in dist/site is published, so other images stop the build.
if(data.cast.map(actor=>actor.name).join()!==Object.keys(data.spells).join())throw Error('Unexpected cast in assets/cast/index.json');
const pictures={
  'assets':[...['ash','bark','coals','crag','earth','fibre','rock','sky','slag','soil','stone','terrain'].map(k=>k+'.jpg'),
    ...['fern','grass','needles','pine'].map(k=>k+'.webp')].sort(),
  'assets/cast':data.cast.flatMap(({name})=>['coat','cloth','face','skin','portrait'].map(k=>name+k+'.webp')).sort()
};
for(const [dir,names] of Object.entries(pictures)){
  const found=files(dir,/\.(jpg|webp)$/);
  for(const file of names)if(!found.includes(file))throw Error('Missing image '+dir+'/'+file);
  for(const file of found)if(!names.includes(file))throw Error('Unexpected image '+dir+'/'+file);
}
fs.rmSync(site,{recursive:true,force:true});
fs.mkdirSync(site+'/assets/objects',{recursive:true});
for(const external of [false,true]){
  const images={},binary={};
  function asset(path,ext){
    const raw=fs.readFileSync(path);
    if(!external)return raw.toString('base64');
    const hash=createHash('sha256').update(raw).digest('hex');
    const file='assets/objects/'+hash+'.'+ext;
    fs.writeFileSync(site+'/'+file,raw);
    return file;
  }
  for(const [dir,names] of Object.entries(pictures)){
    for(const file of names){
      const [key,ext]=file.split('.');
      images[key]=asset(dir+'/'+file,ext);
    }
  }
  for(const key of ['performance',...data.cast.map(actor=>actor.name)]){
    binary[key]=asset('assets/cast/'+key+'.bin.gz','bin');
  }
  const app=['"use strict";','const bundle='+JSON.stringify({...data,images,binary,external})+';',...scripts].join('\n');
  let page=html.replace('/*APP*/',()=>app);
  if(external)page=page.replace("connect-src 'none'","connect-src 'self'");
  fs.writeFileSync((external?site:'dist')+'/index.html',page);
}
// The new build is complete, so the last one can go.
fs.rmSync('dist/site',{recursive:true,force:true});
fs.renameSync(site,'dist/site');
