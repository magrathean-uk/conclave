import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {existsSync,readFileSync} from 'node:fs';
import {join} from 'node:path';

const load=name=>readFileSync(name,'utf8');
const sum=raw=>createHash('sha256').update(raw).digest('hex');

export function readGuide({accept=false,capture=false}={}){
  const metadata={'photos.json':load('references/photos.json'),'prompts.json':load('references/prompts.json')};
  const actors=JSON.parse(metadata['photos.json']);
  const markup=load('web/index.html');
  const spells=JSON.parse(load('assets/spells.json'));
  assert.deepEqual(actors.map(a=>a.key),Object.keys(spells),'Reference order does not match the player cast');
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
  const prompts=JSON.parse(metadata['prompts.json']);
  assert.equal(prompts.length,actors.length);
  for(const {asset,inputs} of prompts){
    assert(files.includes(asset));
    for(const input of inputs)assert(files.includes(input));
  }
  const original=new Map(files.filter(file=>!file.startsWith('renders/')).map(file=>[file,readFileSync('references/'+file)]));
  if(!accept){
    const sumFile='references/SHA256SUMS';
    const recorded=existsSync(sumFile)?load(sumFile):'';
    const known=new Map(recorded.split('\n').map(line=>[line.slice(66),line.slice(0,64)]));
    const sources=capture?[...original,...Object.entries(metadata)]:[...original];
    const changed=sources.filter(([file,raw])=>known.get(file)!==sum(raw)).map(([file])=>file);
    assert(!changed.length,'New or changed originals: '+changed.join(', ')+'. Restore them, or run npm run gallery -- --accept to record them.');
  }
  return {actors,people,files,original,metadata};
}

export function galleryOutputs({people,files,original,metadata},renders='references/renders'){
  const images=new Map(files.map(file=>[file,original.get(file)??readFileSync(join(renders,file.slice('renders/'.length)))]));
  const template=load('tools/gallery.html');
  const page=bundled=>{
    const media=Object.fromEntries([...images].map(([path,raw])=>{
      const mime=path.endsWith('.png')?'image/png':'image/jpeg';
      return [path,bundled?'data:'+mime+';base64,'+raw.toString('base64'):path];
    }));
    const js=JSON.stringify({people,media}).replaceAll('</','<\\/');
    return template.replace('/*DATA*/',()=>js);
  };
  const index=page(false),credits=load('PHOTO-CREDITS.md');
  const sums=[...images,...Object.entries(metadata),['index.html',index],['PHOTO-CREDITS.md',credits]]
    .sort(([a],[b])=>a<b?-1:a>b?1:0).map(([file,raw])=>sum(raw)+'  '+file);
  return {
    'references/index.html':index,
    'references/PHOTO-CREDITS.md':credits,
    'references/SHA256SUMS':sums.join('\n')+'\n',
    'dist/cast.html':page(true)
  };
}
