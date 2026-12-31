'use strict';
// Executes the actual index.html non-renderer script entry point with a minimal
// synthetic DOM and stub renderer; not a browser/WebGL or screenshot test.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),test=require('node:test');
function boot(saved={}){
 const html=fs.readFileSync(path.join(__dirname,'index.html'),'utf8'),els=new Map(),touch=[],frames=[],storage=new Map([['sky-drive-v100-state',JSON.stringify(saved)]]);
 let doc;
 class Element{
  constructor(tag='div',id=''){this.tag=tag;this.id=id;this.hidden=false;this.dataset={};this.style={};this.children=[];this.events={};this.classes=new Set();this.captures=new Set();this.classList={add:c=>this.classes.add(c),remove:c=>this.classes.delete(c),contains:c=>this.classes.has(c),toggle:(c,v)=>{if(v)this.classes.add(c);else this.classes.delete(c);}};}
  append(...nodes){this.children.push(...nodes)}
  replaceChildren(...nodes){this.children=nodes}
  setAttribute(k,v){this[k]=v}
  focus(){doc.activeElement=this}
  addEventListener(k,fn){(this.events[k]??=[]).push(fn)}
  dispatch(k,data={}){const e={target:this,preventDefault(){this.prevented=true},...data};for(const fn of this.events[k]||[])fn(e);return e}
  closest(){return ['button','a','input','select','textarea'].includes(this.tag)?this:null}
  querySelector(q){assert.equal(q,'span');return this.span??=new Element('span')}
  querySelectorAll(){return (this.id==='dialog'?['resume','restart','nextLevel','home']:['settingsClose','settingsGraphics','cameraSelect']).map(id=>els.get(id)).filter(x=>!x.hidden)}
  setPointerCapture(id){this.captures.add(id)}
  hasPointerCapture(id){return this.captures.has(id)}
  releasePointerCapture(id){this.captures.delete(id)}
 }
 for(const m of html.matchAll(/<([a-z0-9]+)\b([^>]*?)>/g)){
  const id=/\bid="([^"]+)"/.exec(m[2]),input=/\bdata-input="([^"]+)"/.exec(m[2]);
  if(id){const el=new Element(m[1],id[1]);el.hidden=/\bhidden\b/.test(m[2]);els.set(id[1],el)}
  if(input){const el=new Element(m[1]);el.dataset.input=input[1];touch.push(el)}
 }
 doc={hidden:false,activeElement:null,getElementById:id=>els.get(id),createElement:tag=>new Element(tag),querySelectorAll:q=>q==='[data-input]'?touch:touch.filter(e=>e.classList.contains('active')),addEventListener(k,fn){this[k]=fn}};
 class Renderer{
  constructor(){this.stats={renders:0,resolution:[1280,720]};this.eye=null;this.target=null;}
  loadLevel(l){this.level=l}
  render(){this.stats.renders++}
  setQuality(q){this.quality=q}
  project(){return {x:.5,y:.5,w:1,visible:true}}
  onContextLost(){}onContextRestored(){}
 }
 const events={};let stamp=1000;
 const ctx={document:doc,navigator:{maxTouchPoints:2,getGamepads:()=>[]},localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},requestAnimationFrame:fn=>frames.push(fn),console,Math,JSON,
  addEventListener(k,fn){(events[k]??=[]).push(fn)},SkyRender:{QUALITY:{low:1,medium:1,high:1},SkyRenderer:Renderer}};
 ctx.window=ctx;ctx.globalThis=ctx;vm.createContext(ctx);
 const scripts=[...html.matchAll(/<script src="([^"]+)"/g)].map(x=>x[1]);assert.deepEqual(scripts,['core.js','world.js','renderer.js','game.js']);
 for(const script of scripts){if(script==='renderer.js')continue;vm.runInContext(fs.readFileSync(path.join(__dirname,script),'utf8'),ctx,{filename:script})}
 const $=id=>els.get(id),snapshot=()=>JSON.parse(JSON.stringify(ctx.SkyDriveQA.snapshot()));
 const tick=(n=1)=>{for(let i=0;i<n;i++){const f=frames.shift();assert(f);stamp+=1000/60;f(stamp)}};
 const dispatch=(name,data={})=>{const e={target:doc.activeElement,preventDefault(){this.prevented=true},...data};for(const fn of events[name]||[])fn(e);return e};
 const button=name=>touch.find(x=>x.dataset.input===name);
 return {ctx,$,doc,touch:button,tick,snapshot,dispatch,storage};
}
test('real entry scripts initialize menu, start, pause, and restore focus without stealing native button keys',()=>{
 const x=boot();x.tick(3);assert.equal(x.snapshot().mode,'ready');assert.equal(x.$('levelCards').children.length,4);
 x.$('start').focus();assert(!x.dispatch('keydown',{code:'Space'}).prevented);assert.equal(x.snapshot().mode,'ready');
 x.$('start').onclick();x.tick(15);assert.equal(x.snapshot().mode,'flying');assert.equal(x.doc.activeElement,x.$('scene'));
 const e=x.dispatch('keydown',{code:'Space'});assert(e.prevented);x.tick(30);assert(x.snapshot().boost);x.dispatch('keyup',{code:'Space'});
 x.dispatch('keydown',{code:'Escape'});assert.equal(x.snapshot().mode,'paused');assert.equal(x.doc.activeElement,x.$('resume'));const t=x.snapshot().time;x.tick(45);assert.equal(x.snapshot().time,t);
 assert(!x.dispatch('keydown',{code:'Space'}).prevented);assert.equal(x.snapshot().mode,'paused');
 x.$('home').focus();assert(x.dispatch('keydown',{code:'Tab'}).prevented);assert.equal(x.doc.activeElement,x.$('resume'));
 x.$('resume').onclick();assert.equal(x.snapshot().mode,'flying');assert.equal(x.doc.activeElement,x.$('scene'));x.tick(20);assert(x.snapshot().time>t);
});
test('two pointers on the same actual touch control retain ownership until each releases',()=>{
 const x=boot();x.$('start').onclick();x.tick(5);const b=x.touch('turnRight');
 b.dispatch('pointerdown',{pointerId:1});b.dispatch('pointerdown',{pointerId:2});x.tick(20);const yaw=x.snapshot().yaw;
 b.dispatch('pointerup',{pointerId:1});assert(b.classList.contains('active'));x.tick(35);assert(x.snapshot().yaw>yaw+.1);
 b.dispatch('pointercancel',{pointerId:2});assert(!b.classList.contains('active'));x.tick(80);assert(Math.abs(x.snapshot().bank)<.05);
});
test('settings freezes flight, offers native controls, and does not silently resume a hidden page',()=>{
 const x=boot();x.$('start').onclick();x.tick(20);x.$('settingsBtn').onclick();assert.equal(x.snapshot().mode,'paused');assert.equal(x.doc.activeElement,x.$('settingsClose'));const time=x.snapshot().time;x.tick(40);assert.equal(x.snapshot().time,time);
 x.doc.hidden=true;x.$('settingsClose').onclick();assert.equal(x.snapshot().mode,'paused');assert(!x.$('dialog').hidden);
 x.doc.hidden=false;x.$('resume').onclick();assert.equal(x.snapshot().mode,'flying');
});
test('valid local journal record renders while malformed and legacy records stay distinct',()=>{
 const x=boot({best:{coast:123},journal:{canyon:{completions:2,bestScore:1000,fastestMs:32000,bestMedal:'Gold'},storm:{completions:'bad'}}});
 const records=x.snapshot().journal;assert.deepEqual(Object.keys(records),['canyon']);
 const cards=x.$('levelCards').children;assert.match(cards[0].children[2].textContent,/Gold.*0:32.*1000/);assert.match(cards[1].children[2].textContent,/Legacy best 123/);assert.match(cards[2].children[2].textContent,/Uncompleted/);
});

test('checkpoint retry shortcut and button preserve progress and reject repeat during cooldown',()=>{
 const x=boot();x.$('start').onclick();x.tick(35);
 const before=x.snapshot();assert.equal(before.recoveries,0);assert.equal(before.gate,0);
 assert(x.dispatch('keydown',{code:'KeyX'}).prevented);assert.equal(x.snapshot().recoveries,1);
 assert.equal(x.snapshot().gate,before.gate);assert.equal(x.snapshot().time,before.time);assert(x.$('checkpoint').disabled);
 assert.equal(x.doc.activeElement,x.$('scene'));assert.match(x.$('message').textContent,/Checkpoint return/);
 x.$('checkpoint').onclick();assert.equal(x.snapshot().recoveries,1);
 x.dispatch('keyup',{code:'KeyX'});x.tick(180);assert(!x.$('checkpoint').disabled);
 x.$('checkpoint').focus();assert(!x.dispatch('keydown',{code:'Space'}).prevented);
 x.$('checkpoint').onclick();assert.equal(x.snapshot().recoveries,2);
 x.dispatch('keydown',{code:'Escape'});x.$('checkpoint').onclick();assert.equal(x.snapshot().recoveries,2);
});
