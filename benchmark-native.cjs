'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
  let browser;
  try{
    browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--disable-background-networking','--no-first-run','--disable-default-apps','--host-resolver-rules=MAP * ~NOTFOUND','--proxy-server=http://127.0.0.1:1','--enable-gpu']});
    const p=await browser.newPage({viewport:{width:1280,height:720},deviceScaleFactor:1});
    const errors=[],external=[];p.on('pageerror',e=>errors.push(String(e)));p.on('request',r=>{if(/^https?:/i.test(r.url()))external.push(r.url());});
    await p.goto(pathToFileURL(path.join(process.cwd(),'index.html')).href);
    await p.waitForFunction(()=>window.SkyDriveQA||!document.getElementById('fatal').hidden,{},{timeout:20000});
    assert(!(await p.locator('#fatal').isVisible()),await p.locator('#fatalText').textContent());
    const renderer=await p.evaluate(()=>{const g=document.getElementById('scene').getContext('webgl2'),e=g.getExtension('WEBGL_debug_renderer_info');return e?g.getParameter(e.UNMASKED_RENDERER_WEBGL):g.getParameter(g.RENDERER);});
    console.log('RENDERER',renderer);
    const results=[];
    for(const q of ['low','medium','high']){
      await p.locator('#graphics').selectOption(q);
      for(const level of ['canyon','coast','storm','city']){
        await p.locator('[data-level="'+level+'"]').click();await p.locator('#start').click();
        await p.waitForTimeout(1700);
        const result=await p.evaluate(async()=>{const a=SkyDriveQA.snapshot(),start=performance.now();await new Promise(r=>setTimeout(r,3000));const b=SkyDriveQA.snapshot();return {quality:b.quality,level:b.level,resolution:b.graphics.resolution,frames:b.graphics.renders-a.graphics.renders,wallMs:Math.round(performance.now()-start),simulationDelta:Math.round((b.time-a.time)*100)/100,mode:b.mode};});
        result.fps=+(result.frames/(result.wallMs/1000)).toFixed(1);
        assert.equal(result.mode,'flying');assert(result.frames>0);
        results.push(result);console.log(JSON.stringify(result));
        await p.keyboard.press('Escape');await p.locator('#home').click();
      }
    }
    assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
    fs.writeFileSync('qa-native/performance.json',JSON.stringify({renderer,viewport:[1280,720],warmupMs:1700,sampleMs:3000,results,errors,external},null,2));
  }finally{if(browser)await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
