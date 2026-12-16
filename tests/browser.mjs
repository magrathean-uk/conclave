import {chromium,webkit,firefox} from 'playwright-core';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import fs from 'node:fs';
const name=process.argv[2]||'chrome';
const engine={chrome:chromium,webkit,firefox}[name];
const browser=await engine.launch({headless:true,...(name==='chrome'?{channel:'chrome'}:{}),...(name==='firefox'?{firefoxUserPrefs:{'webgl.force-enabled':true}}:{})});
const url=process.env.SCENE_URL||pathToFileURL(resolve('dist/index.html')).href;
fs.mkdirSync('build',{recursive:true});
const errors=[];
try{
  const page=await browser.newPage({reducedMotion:'reduce',viewport:{width:1280,height:720}});
  page.on('pageerror',e=>errors.push(String(e)));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  page.on('request',r=>{if(!r.url().startsWith('data:')&&r.url()!==url)errors.push(r.url())});
  await page.goto(url);
  await page.waitForFunction(()=>document.body.dataset.ready||!document.querySelector('#failure').hidden,null,{timeout:25000});
  const failure=await page.locator('#failure p').textContent();
  assert(!failure,failure);
  assert.equal(await page.locator('#play').getAttribute('aria-label'),'Play');
  const check=async()=>{
    await page.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(()=>ok()))));
    assert.equal(await page.evaluate(()=>renderer.gl.getError()),0);
    assert.deepEqual(errors,[]);
  };
  await check();
  await page.screenshot({path:'build/'+name+'-wide.png'});
  for(let i=0;i<8;i++){
    await page.locator('[data-id="'+i+'"]').click();
    await check();
    assert.equal(await page.locator('nav [aria-pressed=true]').getAttribute('data-id'),String(i));
  }
  await page.waitForFunction(()=>sceneTime>.1);
  await page.locator('#play').click();
  const t=await page.evaluate(()=>sceneTime);
  await page.waitForTimeout(180);
  assert.equal(await page.evaluate(()=>sceneTime),t);
  await page.locator('#restart').click();
  assert.equal(await page.evaluate(()=>sceneTime),0);
  await page.keyboard.press('4');
  await page.mouse.move(420,370);await page.mouse.down();await page.mouse.move(670,410,{steps:4});await page.mouse.up();
  assert(await page.evaluate(()=>Math.abs(shot.yaw)>.24));
  await page.keyboard.press('+');
  assert(await page.evaluate(()=>shot.zoom<1));
  await page.locator('#sound').click();
  assert.equal(await page.getAttribute('#sound','aria-pressed'),'true');
  await page.locator('#sound').click();
  await page.keyboard.press('h');
  assert(await page.locator('#show').isVisible());
  await page.locator('#show').click();
  await page.locator('#settings').click();
  await page.locator('#quality').selectOption('720');
  if(name==='chrome'){
    const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#snapshot').click()]);
    const png=fs.readFileSync(await download.path());
    assert(png.length>50000 && png.readUInt32BE(16)===1280);
  }
  await page.keyboard.press('Escape');
  await page.locator('#restart').click();
  for(const [width,height] of [[390,844],[844,390],[320,568],[768,1024],[1024,768]]){
    await page.setViewportSize({width,height});await check();
    const clipped=await page.evaluate(()=>Array.from(document.querySelectorAll('header button,footer button')).filter(b=>{
      if(b.hidden)return false;
      const r=b.getBoundingClientRect();
      return r.x<0||r.y<0||r.right>innerWidth+1||r.bottom>innerHeight+1||!b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
    }).map(b=>b.outerHTML.slice(0,60)));
    assert.deepEqual(clipped,[],width+' × '+height+' '+clipped);
  }
  await check();
  console.log(name,'controls, playback, WebGL and responsive layouts passed');
}finally{await browser.close()}
