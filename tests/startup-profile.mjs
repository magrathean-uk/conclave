// Make disposable probes of the real packed player for a BC-capable device.
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {buildOf,hash,requireCurrentBuild} from '../tools/inputs.mjs';

const standalone=requireCurrentBuild(),hosted=requireCurrentBuild('dist/site/index.html');
assert.equal(buildOf(standalone),buildOf(hosted),'Startup probe needs both editions of the same build');
const probe=readFileSync(new URL('./startup-probe.js',import.meta.url),'utf8');

function profile(html){
  function replace(before,after){
    const at=html.indexOf(before);
    assert(at>=0&&html.indexOf(before,at+before.length)<0,'Startup probe needs one match for '+before);
    html=html.slice(0,at)+after+html.slice(at+before.length);
  }
  const adapter="  if(!adapter||adapter.info?.isFallbackAdapter)throw Error('Hardware WebGPU unavailable');";
  replace(adapter,`  startupProbe.adapter=adapter&&{
    architecture:adapter.info?.architecture,fallback:adapter.info?.isFallbackAdapter,
    bc:adapter.features.has('texture-compression-bc')
  };
${adapter}`);
  replace("  const features=['texture-compression-bc','timestamp-query'].filter(feature=>adapter.features.has(feature));",
    `  const features=['texture-compression-bc','timestamp-query'].filter(feature=>
    adapter.features.has(feature)&&(startupProbe.variant!=='rgba'||feature!=='texture-compression-bc'));`);

  const upload='  function upload(key,image){';
  const compress='bc&&colourKeys.has(key)&&w===h&&w<=2048&&(w&(w-1))===0';
  replace(upload,`  const usesBC=(key,w,h)=>${compress};
${upload}`);
  replace(`    if(${compress}){`,'    if(usesBC(key,w,h)){\n      const started=performance.now();');
  replace('      const bytes=engine.compress(w);',`      const copied=performance.now();
      const bytes=engine.compress(w);
      const encoded=performance.now();`);
  const count="      if(offset!==bytes)throw Error('Texture block count for '+key);";
  replace(count,`${count}
      startupProbe.blocks.push({key,side:w,rgbaBytes:w*w*4,bytes,
        readCopyMs:copied-started,encodeMs:encoded-copied,uploadMs:performance.now()-encoded});
      if(startupProbe.verify)startupProbe.digests.push(startupDigest(stream.slice()).then(hash=>({key,hash})));`);

  replace('  let pointer=0,stopped=false;',`  let pointer=0,stopped=false;
  let uploads=Promise.resolve();
  function writeMap(key,image){
    if(stopped)return;
    check();
    startupProbe.uploads.push(key);
    maps[key]=upload(key,image);
    startupSampleHeap();
  }`);
  replace('          if(stopped)return;\n          check();\n          maps[key]=upload(key,image);',`          if(startupProbe.variant==='yield'){
            const write=uploads.then(async()=>{
              if(stopped)return;
              if(usesBC(key,image.width,image.height))await startupYield();
              writeMap(key,image);
            });
            uploads=write.catch(()=>{});
            await write;
          }else writeMap(key,image);`);
  const draw='    renderer.draw(sceneTime,view,fixed?1:1-Math.exp(-dt*9),mobile?36:48);';
  replace(draw,`${draw}\n    startupProbe.noteFrame?.(now);`);
  replace('\nstart();\n</script>',`\n${probe}\nstart();\n</script>`);
  return html;
}

const path='build/startup-profile/'+buildOf(hosted).slice(0,12);
const pages=[profile(standalone),profile(hosted)];
const marker='const bundle=',at=hosted.indexOf(marker);
assert(at>=0,'Missing hosted bundle');
const start=at+marker.length;
const {images,binary}=JSON.parse(hosted.slice(start,hosted.indexOf(';\n',start)));
const preview=/<meta property="og:image" content="[^"]*\/(assets\/objects\/[^"/]+)">/.exec(hosted)?.[1];
const files=new Set([...Object.values(images),...Object.values(binary),preview]);
const objects=[...files].map(file=>{
  const digest=/^assets\/objects\/([a-f0-9]{64})\.(?:jpg|webp|bin)$/.exec(file)?.[1];
  assert(digest,'Unexpected hosted object '+file);
  const bytes=readFileSync('dist/site/'+file);
  assert.equal(hash(bytes),digest,'Hosted object changed while generating the probe');
  return [file,bytes];
});
mkdirSync(path+'/hosted/assets/objects',{recursive:true});
for(const [file,bytes] of objects)writeFileSync(path+'/hosted/'+file,bytes);
writeFileSync(path+'/standalone.html',pages[0]);
writeFileSync(path+'/hosted/index.html',pages[1]);
console.log('Startup probes written to '+path);
