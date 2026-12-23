// Open the website edition from a subdirectory, as on the live site.
import {createServer} from 'node:http';
import {readFileSync,readdirSync} from 'node:fs';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
const prefix='/conclave/';
const types={jpg:'image/jpeg',webp:'image/webp',bin:'application/octet-stream'};
const index=readFileSync('dist/site/index.html');
const objects=readdirSync('dist/site/assets/objects').filter(file=>file!=='.DS_Store').map(file=>'assets/objects/'+file);
assert(objects.length>0,'No files in dist/site/assets/objects');
const counts=Object.fromEntries(objects.map(file=>[file,0]));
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
  const failure=await page.locator('#failure p').textContent();
  assert(!failure,failure);
  assert.deepEqual(counts,Object.fromEntries(objects.map(file=>[file,1])),'Each asset should be requested once');
  assert.deepEqual(errors,[]);
  console.log('Website edition started with',objects.length,'assets, each requested once');
}finally{
  await browser?.close();
  server.close();
  server.closeAllConnections();
}
