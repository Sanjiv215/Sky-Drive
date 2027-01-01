'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--disable-background-networking','--no-first-run','--host-resolver-rules=MAP * ~NOTFOUND','--proxy-server=http://127.0.0.1:1','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 try{
 const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
 let errors=[],network=[];
 page.on('pageerror',e=>errors.push(String(e)));
 page.on('request',r=>{if(/^https?:/i.test(r.url()))network.push(r.url())});
 const file=pathToFileURL(path.join(__dirname,'index.html')).href;
 const waitReady=()=>page.waitForFunction(()=>window.SkyDriveQA&&SkyDriveQA.snapshot().graphics.renders>=2,{},{timeout:60000});
 await page.goto(file);await waitReady();
 assert.equal(await page.evaluate(()=>SkyDriveQA.snapshot().level),'canyon');
 await page.locator('[data-level="coast"]').click();
 await page.reload();await waitReady();
 assert.equal(await page.evaluate(()=>SkyDriveQA.snapshot().level),'coast');
 assert.equal(await page.locator('[data-level="coast"]').getAttribute('aria-pressed'),'true');
 console.log('PASS actual menu route persistence and selected card');
 const canvas=page.locator('#scene');
 await page.waitForTimeout(250);
 const first=await canvas.screenshot();await page.waitForTimeout(450);
 const second=await canvas.screenshot();assert.deepEqual(first,second);
 console.log('PASS reduced-motion scenic preview is static');
 await page.locator('#start').click();
 await page.waitForFunction(()=>SkyDriveQA.snapshot().mode==='flying'&&SkyDriveQA.snapshot().time>.1);
 assert(await page.locator('#heading').isVisible());assert.match(await page.locator('#heading').innerText(),/^\d{3}°$/);
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 const time=await page.evaluate(()=>SkyDriveQA.snapshot().time);
 await page.waitForFunction(t=>SkyDriveQA.snapshot().time>t,time);
 console.log('PASS handset compass visible, chosen route flying with reduced motion');
 await page.keyboard.press('Escape');await page.waitForFunction(()=>SkyDriveQA.snapshot().mode==='paused');
 assert.equal(errors.length,0);assert.equal(network.length,0);
 console.log('3 actual entry point checks passed; no page errors or external requests');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
