// Exercise both file-based guides, the full-resolution originals and every view.
import {chromium,webkit} from 'playwright-core';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {readFileSync,mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
const people=JSON.parse(readFileSync('references/photos.json'));
const screen={width:1680,height:890};
mkdirSync('build',{recursive:true});
for(const name of ['chrome','webkit']){
  const browser=await (name==='chrome'?chromium:webkit).launch({headless:true,...name==='chrome'?{channel:'chrome'}:{}});
  try{
    const page=await browser.newPage({viewport:screen,reducedMotion:'reduce'});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',req=>{if(/^https?:/.test(req.url()))errors.push('External request')});
    const ready=selector=>page.locator(selector).evaluateAll(async imgs=>{
      if(!imgs.length)throw Error('Missing image');
      for(const img of imgs)await img.decode();
      return imgs.map(e=>[e.naturalWidth,e.naturalHeight]);
    });
    const fits=async()=>assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&
      [...document.querySelectorAll('dialog[open]')].every(d=>d.scrollWidth<=d.clientWidth+1)));
    for(const file of ['references/index.html','dist/cast.html']){
      await page.goto(pathToFileURL(resolve(file)).href);
      assert.equal(await page.locator('.card').count(),5);
      assert.equal(await page.locator('#sources a').count(),10);
      assert.deepEqual(await ready('.frame img'),people.map(()=>[1120,1400]));
      if(name==='chrome'&&file==='dist/cast.html')
        await page.screenshot({path:'build/portraits.jpg',type:'jpeg',quality:97});
      await fits();
      for(let m=0;m<5;m++){
        await page.locator('#modes button').nth(m).click();
        assert.equal((await ready('.frame img')).length,5);
        await page.locator('.card').nth(m).click();
        assert.equal(await page.locator('#title').textContent(),people[m].name);
        await ready('.pair img');
        await page.keyboard.press('ArrowRight');
        assert.equal(await page.locator('#title').textContent(),people[(m+1)%5].name);
        await page.keyboard.press('ArrowLeft');
        await page.click('#compare button[value="2"]');
        await ready('.pair img');
        assert.equal(await page.locator('#note a').first().getAttribute('href'),people[m].url);
        if(file==='dist/cast.html'){
          const bytes=await page.locator('.pair a').last().evaluate(a=>a.getAttribute('href').split(',')[1]);
          assert(readFileSync('references/photos/'+people[m].key+'.jpg').equals(Buffer.from(bytes,'base64')));
        }
        await page.keyboard.press('Escape');
      }
      await page.setViewportSize({width:375,height:812});
      await page.click('#modes button[value="0"]');
      await ready('.frame img');await fits();
      await page.locator('.card').first().click();
      await ready('.pair img');await fits();
      await page.click('#inspect [data-close]');
      for(const [id,width] of [['#scene',3840],['#cloth',1254]]){
        await page.click(id);
        assert.equal((await ready('.pair img'))[0][0],width);
        await fits();await page.keyboard.press('Escape');
      }
      await page.click('#info');
      assert(await page.isVisible('#credits'));
      await fits();await page.keyboard.press('Escape');
      await page.setViewportSize(screen);
      assert.deepEqual(errors,[]);
      console.log(name,file,'· 27 local images, five comparisons, credits, keyboard and narrow screen passed');
    }
  }finally{await browser.close()}
}
