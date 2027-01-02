'use strict';
const assert=require('node:assert/strict'),{pathToFileURL}=require('node:url'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--disable-background-networking','--proxy-server=http://127.0.0.1:1']});try{
 const errors=[],external=[],url=pathToFileURL(path.join(__dirname,'index.html')).href;
 for(const mobile of [false,true]){
  const context=await browser.newContext(mobile?{viewport:{width:390,height:844},hasTouch:true,isMobile:true}:{viewport:{width:1280,height:760}});
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/^https?:/.test(r.url()))external.push(r.url())});await page.goto(url);
  // A separate tab saves a valid faster record after this tab's initial state has loaded.
  const other=await context.newPage();await other.goto(url);await other.evaluate(()=>localStorage.setItem('skyLeagueBest','41'));
  assert.equal(await page.evaluate(()=>localStorage.getItem('skyLeagueBest')),'41');await other.close();await page.bringToFront();
  if(mobile)await page.locator('#start').tap();else await page.locator('#start').click();
  // Complete an actual two-lap race at normal speed, rather than injecting a finish state.
  await page.waitForFunction(()=>document.querySelector('#title').textContent.includes('Race complete'),null,{timeout:65000});
  const result=await page.locator('#summary').textContent();assert.match(result,/Best time 0:41\.0/);assert.equal(await page.evaluate(()=>localStorage.getItem('skyLeagueBest')),'41');
  console.log((mobile?'Mobile touch':'Desktop keyboard')+' real full race preserves faster stored record: '+result);await context.close();
 }
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
