'use strict';
const assert=require('node:assert/strict'),{pathToFileURL}=require('node:url'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{const b=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--disable-background-networking','--proxy-server=http://127.0.0.1:1']});try{
const errors=[],external=[];
for(const mobile of [false,true]){
 const p=await b.newPage(mobile?{viewport:{width:390,height:844},isMobile:true,hasTouch:true}:{viewport:{width:1280,height:760}});
 p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>{if(/^https?:/.test(r.url()))external.push(r.url())});
 await p.goto(pathToFileURL(path.join(__dirname,'index.html')).href);
 await p.locator('#start').click();
 const boost=p.getByRole('button',{name:'Boost'}),press=()=>mobile?boost.dispatchEvent('pointerdown',{pointerId:5,pointerType:'touch'}):p.keyboard.down('Shift'),release=()=>mobile?boost.dispatchEvent('pointerup',{pointerId:5,pointerType:'touch'}):p.keyboard.up('Shift');
 const energy=async()=>parseInt(await p.locator('#energy').textContent());
 await press();await p.waitForFunction(()=>document.querySelector('#draft').textContent==='Boost engaged');
 await p.waitForFunction(()=>document.querySelector('#draft').textContent==='Recovering reserve to 22%');
 await release();await p.waitForTimeout(180);let before=await energy();assert(before<18);
 await press();await p.waitForTimeout(200);let after=await energy();assert(after>=before);assert.equal(await p.locator('#draft').textContent(),'Recovering reserve to 22%');
 await release();await p.waitForFunction(()=>parseInt(document.querySelector('#energy').textContent)>=23,undefined,{timeout:12000});
 await press();await p.waitForFunction(()=>document.querySelector('#draft').textContent==='Boost engaged');await release();
 console.log((mobile?'Mobile touch':'Desktop keyboard')+' exhausted reserve release/repress stays locked; boost returns after recovery PASS');await p.close();
}
assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
