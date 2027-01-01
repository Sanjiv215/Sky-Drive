'use strict';
const assert=require('node:assert/strict');
global.SkyCore=require('./core.js');global.SkyWorld=require('./world.js');
require('./renderer.js');
const {SkyRenderer,QUALITY}=global.SkyRender;
const r=Object.create(SkyRenderer.prototype);
const coast=SkyWorld.levelInfo('coast'),city=SkyWorld.levelInfo('city');
Object.assign(r,{lost:true,quality:'medium',params:QUALITY.medium,level:coast,
  meshes:[{dispose(){throw Error('GPU disposal while lost')}}],
  resize(){throw Error('GPU framebuffer allocation while lost')}});
assert.doesNotThrow(()=>r.setQuality('low'));
assert.equal(r.params,QUALITY.low);assert.equal(r.quality,'low');
assert.doesNotThrow(()=>r.loadLevel(city));
assert.equal(r.level,city);
let rebuilt=false,loaded=null;
r.setup=()=>{rebuilt=true;assert.equal(r.params,QUALITY.low)};
r.loadLevel=level=>{assert.equal(r.lost,false);loaded=level};
r.onContextRestored();
assert(rebuilt);assert.equal(loaded,city);
console.log('PASS deferred route and quality apply after context restoration');
