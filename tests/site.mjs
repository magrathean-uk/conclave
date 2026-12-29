// Open the website edition from a subdirectory, as on the live site.
import {createServer} from 'node:http';
import {readFileSync,readdirSync} from 'node:fs';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {requireCurrentBuild} from '../tools/inputs.mjs';
const prefix='/conclave/';
const types={jpg:'image/jpeg',webp:'image/webp',bin:'application/octet-stream'};
const index=requireCurrentBuild('dist/site/index.html');
const published=readdirSync('dist/site/assets/objects').filter(file=>file!=='.DS_Store').map(file=>'assets/objects/'+file);
// The scene loads every file but the preview, which is for links to the page.
const preview=/<meta property="og:image" content="https:\/\/[^"]*?(assets\/objects\/[a-f0-9]{64}\.jpg)"/.exec(index)?.[1];
assert(published.includes(preview),'No preview picture for links');
const objects=published.filter(file=>file!==preview);
const counts=Object.fromEntries(objects.map(file=>[file,0]));
// What to do with the next request for a file: 'refuse' it or 'cut' it short.
const faults={};
const errors=[];
const server=createServer((req,res)=>{
  const path=req.url.split('?')[0];
  const send=(mime,body,status=200)=>{
    res.writeHead(status,{'Content-Type':mime,'Cache-Control':'no-store'});res.end(body);
  };
  if(path===prefix)return send('text/html;charset=utf-8',index);
  if(path==='/favicon.ico')return send('image/x-icon','',204);
  const file=path.slice(prefix.length);
  if(path.startsWith(prefix)&&objects.includes(file)){
    counts[file]++;
    const fault=faults[file];
    delete faults[file];
    if(fault==='refuse')return send('text/plain','Busy',503);
    if(fault==='cut'){
      const body=readFileSync('dist/site/'+file);
      res.writeHead(200,{'Content-Type':types[file.split('.').at(-1)],'Content-Length':body.length});
      return res.write(body.subarray(0,body.length>>1),()=>res.destroy());
    }
    return send(types[file.split('.').at(-1)],readFileSync('dist/site/'+file));
  }
  send('text/plain','Unknown',404);
});
let browser;
try{
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  browser=await chromium.launch({channel:'chrome',headless:true});
  const page=await browser.newPage({reducedMotion:'reduce',viewport:{width:1280,height:720}});
  page.on('pageerror',e=>errors.push(String(e)));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  page.on('request',r=>{if(!/^(data|blob):/.test(r.url())&&new URL(r.url()).origin!==origin)errors.push('Request to '+r.url())});
  // WebGL loads only some of the maps, so a silent fallback would fail the count.
  await page.goto(origin+prefix+'?renderer=gpu');
  await page.waitForFunction(()=>document.body.dataset.ready||!document.querySelector('#failure').hidden,null,{timeout:25000});
  assert(await page.locator('#failure').isHidden(),'The start failed: '+await page.textContent('#failure code'));
  assert.deepEqual(counts,Object.fromEntries(objects.map(file=>[file,1])),'Each asset should be requested once');
  assert.deepEqual(errors,[]);
  console.log('Website edition started with',objects.length,'assets, each requested once');
  async function checkCache(){
    const cached=await page.evaluate(async count=>{
      const store=await caches.open('conclave-materials-v2'),end=performance.now()+10000;
      let names;
      do{
        await new Promise(done=>setTimeout(done,50));
        names=(await store.keys()).map(request=>request.url.split('/conclave/')[1]);
      }while(performance.now()<end&&(names.length!==count||names.some(name=>name.includes('0'.repeat(64)))));
      return names;
    },objects.length);
    assert.deepEqual(cached.sort(),objects.sort(),`The cache should hold this edition and nothing else (found ${cached.length}, expected ${objects.length})`);
  }
  await checkCache();
  // Leave a file of an earlier edition in the cache and damage three others.
  // Two of them also fail on the first new request.
  const damaged=await page.evaluate(async()=>{
    const store=await caches.open('conclave-materials-v2');
    await store.put(new URL('assets/objects/'+'0'.repeat(64)+'.jpg',document.baseURI).href,new Response('old'));
    const files=[bundle.images.sky,bundle.images.elonface,bundle.binary.performance];
    for(const file of files){
      const path=new URL(file,document.baseURI).href;
      const bytes=new Uint8Array(await (await store.match(path)).arrayBuffer());
      await store.put(path,new Response(bytes.fill(0,bytes.length>>1)));
    }
    return files;
  });
  for(const file of objects)counts[file]=0;
  Object.assign(faults,{[damaged[1]]:'refuse',[damaged[2]]:'cut'});
  await page.reload();
  await page.waitForFunction(()=>document.body.dataset.ready||!document.querySelector('#failure').hidden,null,{timeout:25000});
  assert(await page.locator('#failure').isHidden(),'The start failed: '+await page.textContent('#failure code'));
  assert.deepEqual(Object.entries(counts).filter(([,n])=>n).sort(),
    [[damaged[0],1],[damaged[1],2],[damaged[2],2]].sort(),'Only the damaged files should load again');
  await checkCache();
  console.log('Damaged cached files replaced, after a refused and a broken download, and an old file removed');
}finally{
  await browser?.close();
  server.close();
  server.closeAllConnections();
}
