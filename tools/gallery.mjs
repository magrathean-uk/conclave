// Publish two versions of the same reference guide. Only the local source
// edition reads sibling files. The standalone copy includes the original bytes.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const load=name=>readFileSync(name,'utf8');
const actors=JSON.parse(load('references/photos.json'));
const markup=load('web/index.html');
const spells=JSON.parse(load('assets/spells.json'));
assert.deepEqual(actors.map(a=>a.key),Object.keys(spells));
const files=['renders/circle.jpg','renders/footprints.jpg','renders/arrival.jpg','renders/warm.jpg','renders/landing.jpg',
             'penguin/back.png','penguin/front.png','penguin/face.png'];
const people=actors.map((a,i)=>{
  const icon=markup.split('\n').find(s=>s.includes('data-id="'+(i+2)+'"'));
  const [,spell,hex,svg]=icon.match(/aria-label="[^·]+· ([^"]+)" .*?style="--tone:(#[\da-f]+)"><svg>(.*)<\/svg>/);
  assert.equal(a.hex,hex);
  const paths=['renders/'+a.key+'.jpg','renders/'+a.key+'-profile.jpg','photos/'+a.key+'.jpg',
               'casts/'+a.key+'.png','plates/'+a.key+'.png'];
  files.push(...paths,...(a.studies||[]).map(photo=>photo.path));
  return {...a,spell,svg,paths};
});
const prompts=JSON.parse(load('references/prompts.json'));
assert.equal(prompts.length,actors.length);
for(const {asset,inputs} of prompts){
  assert(files.includes(asset));
  for(const input of inputs)assert(files.includes(input));
}
const template=load('tools/gallery.html');
mkdirSync('dist',{recursive:true});
for(const bundled of [false,true]){
  const media=Object.fromEntries(files.map(path=>{
    const mime=path.endsWith('.png')?'image/png':'image/jpeg';
    return [path,bundled?'data:'+mime+';base64,'+readFileSync('references/'+path).toString('base64'):path];
  }));
  const js=JSON.stringify({people,media}).replaceAll('</','<\\/');
  const page=template.replace('/*DATA*/',()=>js);
  writeFileSync(bundled?'dist/cast.html':'references/index.html',page);
}
writeFileSync('references/PHOTO-CREDITS.md',load('PHOTO-CREDITS.md'));
const sums=[...files,'index.html','photos.json','prompts.json','PHOTO-CREDITS.md'].sort().map(file=>
  createHash('sha256').update(readFileSync('references/'+file)).digest('hex')+'  '+file
);
writeFileSync('references/SHA256SUMS',sums.join('\n')+'\n');
console.log(files.length+' images with credits in references/index.html and dist/cast.html');
