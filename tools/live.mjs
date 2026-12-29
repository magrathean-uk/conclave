// Compare a published page with this checkout. It only reads.
// npm run check:live -- https://magrathean.uk/conclave/
import {gunzipSync} from 'node:zlib';
import {projectInputs,readEngine,versionOf,inputDigest,buildOf,hash} from './inputs.mjs';
const address=process.argv[2]||'https://magrathean.uk/conclave/';
const inputs=projectInputs(),engine=readEngine(inputs);
const problems=[],settings=[];
const expect=(found,wanted,name)=>{if(found!==wanted)problems.push(name+' is '+(found||'missing')+', expected '+wanted)};
const get=async(url,headers={})=>{
  const response=await fetch(url,{headers,signal:AbortSignal.timeout(60000)});
  return {response,bytes:Buffer.from(await response.arrayBuffer())};
};
// Settings of the server, as docs/build-and-capture.md lists them. The page works
// without them, so they are listed apart.
const header=({response},name,wanted,what)=>{
  const found=response.headers.get(name)||'';
  if(!wanted.test(found)&&!settings.some(line=>line.startsWith(what+' '+name)))settings.push(what+' '+name+': '+(found||'missing'));
};
const page=await get(address);
if(!page.response.ok)throw Error(address+' answered with HTTP '+page.response.status);
const html=page.bytes.toString();
const policy=text=>/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/.exec(text)?.[1];
expect(policy(html),policy(inputs.get('web/index.html').toString('utf8')).replace("connect-src 'none'","connect-src 'self'"),'Policy');
expect(/<meta name="version" content="([^"]+)">/.exec(html)?.[1],versionOf(inputs),'Version');
expect(buildOf(html),inputDigest(inputs,engine),'Build');
const marker='const bundle=',start=html.indexOf(marker);
if(start<0)throw Error('No player at '+address);
const {images,binary}=JSON.parse(html.slice(start+marker.length,html.indexOf(';\n',start)));
if(!binary.engine)problems.push('No compiled engine is named');
const preview=/<meta property="og:image" content="[^"]*\/(assets\/objects\/[^"/]+)">/.exec(html)?.[1];
if(!preview)problems.push('No preview picture is named');
const files=[...new Set([...Object.values(images),...Object.values(binary),...preview?[preview]:[]])];
const types={jpg:/^image\/jpeg/,webp:/^image\/webp/,bin:/^application\/octet-stream/};
for(let i=0;i<files.length;i+=6)await Promise.all(files.slice(i,i+6).map(async file=>{
  const [,digest,ext]=/^assets\/objects\/([a-f0-9]{64})\.(jpg|webp|bin)$/.exec(file)||[];
  if(!digest)return problems.push('Unexpected file name '+file);
  try{
    const answer=await get(new URL(file,page.response.url));
    if(!answer.response.ok)return problems.push(file+' answered with HTTP '+answer.response.status);
    if(hash(answer.bytes)!==digest)problems.push(file+' has the wrong content');
    if(file===binary.engine&&!gunzipSync(answer.bytes).equals(engine))problems.push(file+' differs from the current compiled engine');
    header(answer,'content-type',types[ext],'.'+ext);
    header(answer,'cache-control',/max-age=31536000.*immutable/,'.'+ext);
  }catch(e){problems.push(file+' could not be read: '+(e.cause?.message||e.message))}
}));
header(page,'cache-control',/^(?!.*no-store).*no-cache/,'Page');
header(page,'content-security-policy',/frame-ancestors 'none'/,'Page');
header(page,'x-frame-options',/^DENY$/i,'Page');
header(page,'etag',/./,'Page');
const etag=page.response.headers.get('etag');
if(etag){
  const {response}=await get(page.response.url,{'If-None-Match':etag});
  if(response.status!==304)settings.push('Page with If-None-Match: HTTP '+response.status+', expected 304');
}
console.log(address,'·',files.length,'files read');
for(const line of settings)console.log('Server setting to correct ·',line);
for(const line of problems)console.error('Problem ·',line);
if(problems.length)process.exitCode=1;
else console.log('The published page matches this checkout');
