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
  replaceChildren(...nodes){if(this.children.includes(doc.activeElement))doc.activeElement=null;this.children=nodes}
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
  render(state,dt){this.stats.renders++;this.stats.renderDelta=dt;}
  setQuality(q){this.quality=q}
  project(){return {x:.5,y:.5,w:1,visible:true}}
  onContextLost(){}onContextRestored(){}
 }
 const events={};let stamp=1000;
 const ctx={document:doc,navigator:{maxTouchPoints:2,getGamepads:()=>[]},localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},requestAnimationFrame:fn=>frames.push(fn),console,Math,JSON,
  addEventListener(k,fn){(events[k]??=[]).push(fn)},SkyRender:{QUALITY:{low:1,medium:1,high:1},SkyRenderer:Renderer}};
 ctx.HTMLInputElement=class{};ctx.HTMLSelectElement=class{};ctx.window=ctx;ctx.globalThis=ctx;vm.createContext(ctx);
 const scripts=[...html.matchAll(/<script src="([^"]+)"/g)].map(x=>x[1]);assert.deepEqual(scripts,['core.js','world.js','renderer.js','game.js']);
 for(const script of scripts){if(script==='renderer.js')continue;vm.runInContext(fs.readFileSync(path.join(__dirname,script),'utf8'),ctx,{filename:script})}
 const $=id=>els.get(id),snapshot=()=>JSON.parse(JSON.stringify(ctx.SkyDriveQA.snapshot()));
 const tick=(n=1)=>{for(let i=0;i<n;i++){const f=frames.shift();assert(f);stamp+=1000/60;f(stamp)}};
 const dispatch=(name,data={})=>{const e={target:doc.activeElement,preventDefault(){this.prevented=true},...data};for(const fn of events[name]||[])fn(e);return e};
 const button=name=>touch.find(x=>x.dataset.input===name);
 return {ctx,$,doc,touch:button,tick,snapshot,dispatch,storage};
}

test('route selection keeps keyboard focus on the selected card after a refresh',()=>{
 const x=boot();
 const old=x.$('levelCards').children.find(b=>b.dataset.level==='coast');
 old.focus();old.onclick();
 const next=x.$('levelCards').children.find(b=>b.dataset.level==='coast');
 assert.notEqual(next,old);
 assert.equal(next['aria-pressed'],'true');
 assert.equal(x.doc.activeElement,next);
});

test('pause freezes the rendered scene clock, not just the route timer',()=>{
 const x=boot();x.$('start').onclick();x.tick(12);
 assert(x.snapshot().graphics.renderDelta>0);
 x.dispatch('keydown',{code:'Escape'});x.tick(30);
 assert.equal(x.snapshot().mode,'paused');
 assert.equal(x.snapshot().graphics.renderDelta,0);
 const elapsed=x.snapshot().time;
 x.tick(60);assert.equal(x.snapshot().time,elapsed);
 x.dispatch('keydown',{code:'Escape'});x.tick(15);
 assert.equal(x.snapshot().mode,'flying');
 assert(x.snapshot().graphics.renderDelta>0);assert(x.snapshot().time>elapsed);
});
