'use strict';
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const url=pathToFileURL(path.join(__dirname,'index.html')).href;
(async()=>{
  const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--disable-background-networking','--proxy-server=http://127.0.0.1:1']});
  try{
    const errors=[],external=[];
    const focused=page=>page.evaluate(()=>document.activeElement.id||document.activeElement.textContent.trim());
    const verifyDialog=async(page)=>{
      assert(await page.getByRole('dialog').isVisible());
      assert.equal(await focused(page),'start');
      assert(await page.evaluate(()=>[...document.querySelector('#shell').children].filter(x=>x.id!=='panel').every(x=>x.inert)));
      for(let i=0;i<4;i++){
        await page.keyboard.press('Tab');assert.equal(await focused(page),'Return to scenic flight');
        await page.keyboard.press('Tab');assert.equal(await focused(page),'start');
      }
      await page.keyboard.press('Shift+Tab');assert.equal(await focused(page),'Return to scenic flight');
      await page.keyboard.press('Shift+Tab');assert.equal(await focused(page),'start');
    };
    for(const mobile of [false,true]){
      const page=await browser.newPage(mobile?{viewport:{width:390,height:844},hasTouch:true,isMobile:true}:{viewport:{width:1280,height:760}});
      page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/^https?:/.test(r.url()))external.push(r.url())});
      await page.goto(url);await verifyDialog(page);
      await page.keyboard.press('Enter');assert(await page.locator('#panel').isHidden());
      assert.equal(await focused(page),'shell');
      assert(await page.evaluate(()=>[...document.querySelector('#shell').children].every(x=>!x.inert)));
      await page.keyboard.down(' ');await page.waitForFunction(()=>document.querySelector('#draft').textContent==='Boost engaged');await page.keyboard.up(' ');
      if(mobile){await page.locator('#pause').tap()}else await page.keyboard.press('Escape');
      const t=await page.locator('#clock').textContent();await verifyDialog(page);
      assert.equal(await page.locator('#clock').textContent(),t);
      await page.keyboard.press('Enter');assert(await page.locator('#panel').isHidden());assert.equal(await focused(page),'shell');
      await page.waitForFunction(previous=>document.querySelector('#clock').textContent!==previous,t);
      if(mobile){let b=page.getByRole('button',{name:'Boost'});await b.dispatchEvent('pointerdown',{pointerId:2,pointerType:'touch'});await page.waitForFunction(()=>document.querySelector('#draft').textContent==='Boost engaged');await b.dispatchEvent('pointercancel',{pointerId:2,pointerType:'touch'});await page.waitForFunction(()=>document.querySelector('#draft').textContent!=='Boost engaged')}
      if(!mobile){await page.keyboard.down('Shift');await page.waitForFunction(()=>document.querySelector('#title').textContent.includes('Race complete'),null,{timeout:65000});await page.keyboard.up('Shift');await verifyDialog(page);await page.keyboard.press('Enter');assert(await page.locator('#panel').isHidden());}
      console.log((mobile?'Mobile':'Desktop')+' modal focus, inert controls, boost, pause and resume PASS');
      await page.close();
    }
    assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
