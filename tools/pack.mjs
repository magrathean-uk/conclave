import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {version,inputDigest} from './inputs.mjs';
const read=path=>fs.readFileSync(path,'utf8');
const once=(text,mark)=>{if(text.split(mark).length!==2)throw Error('Expected '+mark+' exactly once in web/')};
const files=(dir,test)=>fs.readdirSync(dir).sort().filter(file=>test.test(file));
if(!fs.existsSync('assets/cast/index.json'))throw Error('Run npm run cast -- /path/to/Conclave-original-cast.zip first.');
const site='dist/site.new';
const shaders=Object.fromEntries(['shaders','gpu'].flatMap(dir=>files(dir,/\.(vert|frag|glsl|wgsl)$/).map(file=>[file,read(dir+'/'+file)])));
// The shaders use the names of the C++ list, so a change to its order reaches them.
const materials=/enum Material \{([\w,\s]+)\}/.exec(read('src/mesh.hpp'))?.[1].split(',').map(name=>name.trim());
if(!materials?.every(Boolean))throw Error('Expected a plain list in enum Material in src/mesh.hpp');
for(const [file,type] of [['common.wgsl','const '],['common.glsl','const int ']])
  shaders[file]=materials.map((name,i)=>type+name+'='+i+';').join('\n')+'\n'+shaders[file];
const data={plants:JSON.parse(read('assets/plants.json')),shaders,spells:JSON.parse(read('assets/spells.json')),cast:JSON.parse(read('assets/cast/index.json'))};
const decoder=read('node_modules/meshoptimizer/meshopt_decoder.mjs').replace('export { MeshoptDecoder };','');
const scripts=[decoder,...['resources','cast','renderer','device','vegetation','gpu','audio','director','export','player'].map(k=>read('web/'+k+'.js'))];
// The notices use headings, lists, links and paragraphs. The words stay as they
// are. Links between the files lead nowhere on the page, so only their text stays.
const escape=text=>text.replace(/[&<>"]/g,c=>'&#'+c.charCodeAt()+';');
const inline=text=>escape(text).replace(/\[([^\]]+)\]\(([^)\s]+)\)/g,(_,label,url)=>
  /^https:/.test(url)?'<a href="'+url+'" target="_blank" rel="noreferrer">'+label+'</a>':label);
const notice=text=>text.trim().split(/\n\s*\n/).map(block=>{
  const [,marks,title]=/^(#+) (.+)$/.exec(block)||[];
  const tag=marks?.length>1?'h4>':'h3>';
  if(marks)return '<'+tag+inline(title)+'</'+tag;
  if(block.startsWith('- '))return '<ul>'+block.slice(2).split('\n- ').map(item=>'<li>'+inline(item)+'</li>').join('')+'</ul>';
  return '<p>'+inline(block)+'</p>';
}).join('\n');
const credits=[read('PHOTO-CREDITS.md'),'# Original palette and character asset notices',read('assets/SPELLS-LICENSE.txt'),read('assets/NOTICE.md'),
  '# Meshoptimizer',read('node_modules/meshoptimizer/LICENSE.md')].map(notice).join('\n');
const template=read('web/index.html'),style=read('web/site.css');
for(const mark of ['/*STYLE*/','<title>','<!--CREDITS-->','/*APP*/'])once(template,mark);
once(style,'/*STILL*/');
const still='data:image/webp;base64,'+fs.readFileSync('assets/opening.webp').toString('base64');
const html=template.replace('/*STYLE*/',()=>style.replace('/*STILL*/',()=>still))
  .replace('<title>',()=>'<meta name="version" content="'+version+'">\n<meta name="build" content="'+inputDigest()+'">\n<title>')
  .replace('<!--CREDITS-->',()=>credits);
const home=/<link rel="canonical" href="(https:[^"]+\/)">/.exec(html)?.[1];
if(!home)throw Error('Expected the canonical address in web/index.html');
// The scripts are not in the page yet, so only the policy tag may match.
if(html.split("connect-src 'none'").length!==2||!/<meta [^>]*connect-src 'none'/.test(html))
  throw Error("Expected connect-src 'none' exactly once, in the policy tag of web/index.html");
// Everything in dist/site is published, so other images stop the build. The
// opening still is part of the page, and only link previews load preview.jpg.
if(data.cast.map(actor=>actor.name).join()!==Object.keys(data.spells).join())throw Error('Unexpected cast in assets/cast/index.json');
const pictures={
  'assets':['opening.webp','preview.jpg',...['ash','bark','coals','crag','earth','fibre','rock','sky','slag','soil','stone','terrain'].map(k=>k+'.jpg'),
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
function publish(raw,ext){
  const hash=createHash('sha256').update(raw).digest('hex');
  const file='assets/objects/'+hash+'.'+ext;
  fs.writeFileSync(site+'/'+file,raw);
  return file;
}
const offline={images:{},binary:{}},hosted={images:{},binary:{}};
// Both editions use the same bytes. Read each payload once after validation.
function asset(kind,key,raw,ext){
  offline[kind][key]=raw.toString('base64');
  hosted[kind][key]=publish(raw,ext);
}
for(const [dir,names] of Object.entries(pictures)){
  for(const file of names){
    const [key,ext]=file.split('.');
    if(key!=='opening'&&key!=='preview')asset('images',key,fs.readFileSync(dir+'/'+file),ext);
  }
}
for(const key of ['performance',...data.cast.map(actor=>actor.name)]){
  asset('binary',key,fs.readFileSync('assets/cast/'+key+'.bin.gz'),'bin');
}
asset('binary','engine',gzipSync(fs.readFileSync('build/scene.wasm'),{level:9}),'bin');
asset('binary','foliage',fs.readFileSync('assets/plants.bin.gz'),'bin');
for(const external of [false,true]){
  const {images,binary}=external?hosted:offline;
  const app=['"use strict";','const bundle='+JSON.stringify({...data,images,binary,external})+';',...scripts].join('\n');
  let page=html.replace('/*APP*/',()=>app);
  if(external)page=page.replace("connect-src 'none'","connect-src 'self'")
    .replace('<title>',()=>'<meta property="og:image" content="'+home+publish(fs.readFileSync('assets/preview.jpg'),'jpg')+'">\n<title>')
    .replace('name="twitter:card" content="summary"','name="twitter:card" content="summary_large_image"');
  fs.writeFileSync((external?site:'dist')+'/index.html',page);
}
// The new build is complete, so the last one can go.
fs.rmSync('dist/site',{recursive:true,force:true});
fs.renameSync(site,'dist/site');
