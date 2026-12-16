import fs from 'node:fs';
const read=path=>fs.readFileSync(path,'utf8');
const base64=path=>fs.readFileSync(path).toString('base64');
const data={
  wasm:base64('build/scene.wasm'),
  shaders:Object.fromEntries(fs.readdirSync('shaders').sort().filter(f=>/\.(vert|frag|glsl)$/.test(f)).map(f=>[f,read('shaders/'+f)])),
  images:Object.fromEntries(['earth','soil','stone','rock'].map(k=>[k,base64('assets/'+k+'.jpg')]))
};
const bundle=read('web/index.html').replace('/*STYLE*/',()=>read('web/site.css'))
  .replace('/*APP*/',()=>['"use strict";','const bundle='+JSON.stringify(data)+';',...['renderer','audio','player'].map(k=>read('web/'+k+'.js'))].join('\n'));
fs.mkdirSync('dist',{recursive:true});
fs.writeFileSync('dist/index.html',bundle);
