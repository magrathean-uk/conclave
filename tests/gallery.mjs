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
      assert.equal(await page.locator('#sources a').count(),16);
      assert.deepEqual(await ready('.frame img'),people.map(()=>[1120,1400]));
      if(name==='chrome'&&file==='dist/cast.html')
        await page.screenshot({path:'build/portraits.jpg',type:'jpeg',quality:97});
      await fits();
      const count=await page.evaluate(()=>Object.keys(media).length);
      assert.equal(count,36,'The guide lost or gained an image');
      for(let m=0;m<5;m++){
        const button=page.locator('#modes button').nth(m);
        await button.click();
        assert.equal(await button.getAttribute('aria-pressed'),'true');
        assert(await page.evaluate(m=>[...document.querySelectorAll('.frame img')].every((img,k)=>
          img.getAttribute('src')===media[people[k].paths[m]]),m),'Wrong images in view '+m);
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
        if(people[m].studies){
          assert.equal(await page.locator('#studies button').count(),3);
          for(const [i,p] of people[m].studies.entries()){
            await page.locator('#studies button').nth(i).click();
            await ready('.pair img');await fits();
            assert.equal(await page.locator('#note a').first().getAttribute('href'),p.url);
            const src=await page.locator('.pair a').last().getAttribute('href');
            const bytes=src.startsWith('data:')?Buffer.from(src.split(',')[1],'base64'):readFileSync('references/'+src);
            assert(readFileSync('references/'+p.path).equals(bytes));
          }
        }else assert.equal(await page.locator('#studies').isVisible(),false);
        await page.keyboard.press('Escape');
      }
      await page.setViewportSize({width:375,height:812});
      await page.click('#modes button[value="0"]');
      await ready('.frame img');await fits();
      await page.locator('.card').first().click();
      await ready('.pair img');await fits();
      await page.click('#inspect [data-close]');
      for(const [id,width] of [['#scene',3840],['#penguin',2560]]){
        await page.click(id);
        assert.equal((await ready('.pair img'))[0][0],width);
        if(id==='#penguin'){
          assert.equal(await page.locator('#compare').isVisible(),false);
          assert.equal(await page.locator('#guest-views button').count(),4);
          for(const n of [1,2,3,0]){
            const images=await ready('.pair img');
            assert.equal(images.length,n===3?1:2);
            assert.equal(images[0][0],n===3?3840:2560);
            if(n!==3){
              const ref=['back','front','face'][n];
              const src=await page.locator('.pair a').last().getAttribute('href');
              const bytes=src.startsWith('data:')?Buffer.from(src.split(',')[1],'base64'):readFileSync('references/'+src);
              assert(readFileSync('references/penguin/'+ref+'.png').equals(bytes));
            }
            await fits();await page.keyboard.press('ArrowRight');
          }
        }
        await fits();await page.keyboard.press('Escape');
      }
      await page.click('#info');
      assert(await page.isVisible('#credits'));
      await fits();await page.keyboard.press('Escape');
      await page.setViewportSize(screen);
      assert.deepEqual(errors,[]);
      console.log(name,file,'· '+count+' local images, five portraits, four penguin views, credits, keyboard and narrow screen passed');
    }
  }finally{await browser.close()}
}
