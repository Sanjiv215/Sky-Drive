'use strict';
const assert=require('node:assert/strict'),C=require('./core.js'),W=require('./world.js');
let checks=0;
function check(name,fn){fn();checks++;console.log('PASS',name)}
check('four bounded original terrains and safe start/gates',()=>{
 assert.equal(W.LEVELS.length,4);
 for(const def of W.LEVELS){
  const level=W.levelInfo(def.id);assert.equal(level.gates.length,6);
  assert(level.spawn[1]>W.altitude(level,level.spawn[0],level.spawn[2])+180);
  for(const gate of level.gates){assert(gate.pos[1]-W.altitude(level,gate.pos[0],gate.pos[2])>=180);assert(gate.radius>=100);}
  for(let x=-2000;x<=2000;x+=500)for(let z=-2500;z<=2500;z+=500)assert(Number.isFinite(W.terrain(level,x,z)));
 }
});
check('flight basis normalized and orthogonal over randomized input',()=>{
 const rand=C.rng(7);
 for(let i=0;i<300;i++){
  const b=C.flightBasis(rand()*C.TAU,rand()*.8-.4,rand()*1.8-.9);
  for(const v of [b.f,b.r,b.up])assert(Math.abs(C.length(v)-1)<1e-9);
  assert(Math.abs(C.dot(b.f,b.r))<1e-9);assert(Math.abs(C.dot(b.f,b.up))<1e-9);assert(Math.abs(C.dot(b.up,b.r))<1e-9);
 }
});
check('keyboard-equivalent pitch turn/roll and boost respond, bounded speed',()=>{
 const l=W.levelInfo('canyon'),s=C.createFlight(l);s.mode='flying';s.pos[1]=850;
 const floor=()=>0;
 for(let i=0;i<180;i++)C.step(s,{turn:.7,pitch:.6,boost:true,throttle:.8},1/60,l,floor);
 assert(s.pos[1]>880);assert(s.pos[0]>100);assert(s.yaw>.3);assert(s.bank>.2);assert(s.speed>390&&s.speed<=535);assert(s.throttle===.8);
});
check('boost reserve drains, exhausted boost locks until released, and resets on new flight',()=>{
 const l={spawn:[0,500,0],yaw:0,ceiling:3000,limit:1e6,gates:[]},s=C.createFlight(l);s.mode='flying';
 const step=(n,boost)=>{for(let i=0;i<n;i++)C.step(s,{boost,throttle:1},1/60,l,()=>0)};
 step(180,true);assert(s.boost&&s.boostCharge<.51&&s.boostCharge>.49);
 step(240,true);assert(!s.boost&&s.boostLocked&&s.boostCharge===0);
 step(120,true);assert.equal(s.boostCharge,0);
 step(60,false);assert(s.boostLocked&&s.boostCharge<.11);
 step(120,false);assert(!s.boostLocked&&s.boostCharge>.29);
 step(1,true);assert(s.boost);assert(s.boostCharge>=0);
 C.resetFlight(s,l);assert.equal(s.boostCharge,1);assert.equal(s.boostLocked,false);
});
check('frame delta clamp and pause freeze',()=>{
 const l=W.levelInfo('canyon'),s=C.createFlight(l);s.mode='flying';s.pos[1]=850;
 C.step(s,{turn:1},100,l,()=>0);assert(s.elapsed<=.05001);
 s.mode='paused';const before=JSON.stringify(s);C.step(s,{boost:true},1,l,()=>0);assert.equal(JSON.stringify(s),before);
});
check('continuous segment gate crossing and route completion',()=>{
 const l={spawn:[0,500,0],yaw:0,ceiling:3000,limit:10000,gates:[{pos:[0,500,25],radius:5},{pos:[0,500,50],radius:5}]};
 const s=C.createFlight(l);s.mode='flying';s.speed=510;s.targetSpeed=510;
 for(let i=0;i<20&&s.mode==='flying';i++)C.step(s,{throttle:1,boost:true},1/60,l,()=>0);
 assert.equal(s.mode,'complete');assert.equal(s.gate,2);assert(s.score>=200);
});
check('ring plane rejects near-side and reverse passage, accepts real forward crossing',()=>{
 const l={spawn:[0,500,0],yaw:0,ceiling:3000,limit:10000,gates:[{pos:[0,500,100],radius:20}]};
 const run=(pos,yaw,frames)=>{const s=C.createFlight(l);s.mode='flying';s.pos=pos;s.yaw=yaw;s.speed=125;s.targetSpeed=125;for(let i=0;i<frames;i++)C.step(s,{throttle:0},1/60,l,()=>0);return s};
 assert.equal(run([0,500,88],0,3).gate,0,'entering old sphere is not crossing');
 assert.equal(run([25,500,90],0,10).gate,0,'outside aperture');
 assert.equal(run([0,500,110],Math.PI,10).gate,0,'reverse passage');
 const pass=run([0,500,90],0,10);assert.equal(pass.gate,1);assert.equal(pass.score,200);
});
check('expedition medals and journal require completion and retain independent personal bests',()=>{
 const l={gates:Array.from({length:6},()=>({}))};
 const base={mode:'complete',gate:6,score:900,elapsed:32,cleanGates:5,recoveries:0};
 assert.equal(C.expeditionSummary({...base,mode:'flying'},l),null);
 const gold=C.expeditionSummary(base,l);assert.equal(gold.medal,'Gold');
 const silver=C.expeditionSummary({...base,cleanGates:3,recoveries:1,score:1000,elapsed:40},l);assert.equal(silver.medal,'Silver');
 const bronze=C.expeditionSummary({...base,cleanGates:2,recoveries:0,score:700,elapsed:25},l);assert.equal(bronze.medal,'Bronze');
 let record=C.recordExpedition(null,gold);record=C.recordExpedition(record,silver);record=C.recordExpedition(record,bronze);
 assert.deepEqual(record,{completions:3,bestScore:1000,fastestMs:25000,bestMedal:'Gold'});
 assert(C.validExpeditionRecord(record));assert.equal(C.validExpeditionRecord({completions:1,bestScore:'bad',fastestMs:10,bestMedal:'Gold'}),false);
 assert.equal(C.recordExpedition(record,null),null);
});
check('automatic collision recovery never destroys route progress',()=>{
 const l=W.levelInfo('canyon'),s=C.createFlight(l);s.mode='flying';s.gate=2;s.score=500;s.pos[1]=10;
 C.step(s,{},1/60,l,()=>900);
 assert.equal(s.recoveries,1);assert.equal(s.gate,2);assert(s.pos[1]>1050);assert.equal(s.score,400);assert(s.recovery>0);assert.equal(s.mode,'flying');
});
check('recovery reorients to the next ring without repeated penalty during grace',()=>{
 const l={spawn:[0,500,0],yaw:0,ceiling:3000,limit:1000,gates:[{pos:[0,500,100],radius:30},{pos:[200,500,100],radius:30}]};
 const s=C.createFlight(l);s.mode='flying';s.gate=1;s.score=500;s.checkpoint=[0,500,100];s.checkpointYaw=0;s.pos=[0,10,200];
 C.step(s,{},1/60,l,()=>100);
 assert.equal(s.recoveries,1);assert.equal(s.gate,1);assert.equal(s.score,400);assert(Math.abs(s.yaw-Math.PI/2)<1e-9);
 s.pos=[1200,500,100];C.step(s,{},1/60,l,()=>100);
 assert.equal(s.recoveries,1);assert.equal(s.score,400);assert.equal(s.gate,1);assert(Math.abs(s.pos[0])<=l.limit);
 s.pos=[100,1,100];C.step(s,{},1/60,l,()=>100);
 assert.equal(s.recoveries,1);assert(s.pos[1]>=280);assert.equal(s.gate,1);
});
check('missed ring has a retry hint and checkpoint return never awards progress',()=>{
 const l={spawn:[0,500,0],yaw:0,ceiling:3000,limit:10000,gates:[{pos:[0,500,100],radius:20}]};
 const s=C.createFlight(l);s.mode='flying';s.pos=[30,500,95];s.speed=125;s.targetSpeed=125;s.score=500;
 for(let i=0;i<5;i++)C.step(s,{throttle:0},1/60,l,()=>0);
 assert.equal(s.gate,0);assert.equal(s.missedGate,true);assert.match(s.message,/Ring missed/);
 const t=s.elapsed;assert(C.returnToCheckpoint(s,l,()=>0));
 assert.equal(s.gate,0);assert.equal(s.score,400);assert.equal(s.recoveries,1);
 assert.equal(s.missedGate,false);assert.equal(s.elapsed,t);assert.match(s.message,/Retry/);
 assert.equal(C.returnToCheckpoint(s,l,()=>0),false);assert.equal(s.recoveries,1);
 s.mode='paused';s.recovery=0;assert.equal(C.returnToCheckpoint(s,l,()=>0),false);
});
check('30 original deterministic spectral components and stable bounded normals',()=>{
 const w=C.waveSpectrum(2027);assert.equal(w.length,30);assert.deepEqual(w,C.waveSpectrum(2027));
 for(let i=0;i<100;i++){const q=C.waveAt(w,i*233-9000,i*271,i*.31);assert(Number.isFinite(q.height)&&Math.abs(q.height)<40);assert(Math.abs(C.length(q.normal)-1)<1e-8);}
});
function meshOK(mesh){
 assert.equal(mesh.vertices.length%12,0);assert(mesh.vertices.every(Number.isFinite));assert(mesh.indices.every(x=>x<mesh.vertices.length/12));assert.equal(mesh.indices.length%3,0);
}
check('procedural terrain and forest meshes are finite and bounded',()=>{
 for(const def of W.LEVELS){const l=W.levelInfo(def.id);const m=W.terrainMesh(l,42);meshOK(m);assert.equal(m.indices.length,42**2*6);
 if(l.id!=='city'){const f=W.forest(l,80);meshOK(f.mesh);assert(f.count<=80);assert(f.count>0);}}
});
check('original procedural city buildings, roads, and recessed-facade material',()=>{
 const m=W.city(W.levelInfo('city'));assert(m.count>150);meshOK(m.mesh);meshOK(m.roads);
 assert(m.mesh.vertices.some((n,i)=>i%12===9&&n===3));
});
check('fictional detailed aerodynamic-form model and gate geometry valid',()=>{
 const j=W.jet(),t=W.torus();meshOK(j);meshOK(t);assert(j.indices.length>2000);
 const z=[];for(let i=2;i<j.vertices.length;i+=12)z.push(j.vertices[i]);
 assert(Math.max(...z)>25&&Math.min(...z)<-16);
});
check('rendered route states have distinct palette but identical ring geometry',()=>{
 const meshes=['active','upcoming','missed'].map(style=>W.torus(155,5.3,48,8,style));
 meshes.forEach(meshOK);
 const tuple=(m)=>Array.from(m.vertices),a=tuple(meshes[0]),b=tuple(meshes[1]),c=tuple(meshes[2]);
 for(let i=0;i<a.length;i++)if(i%12<6||i%12>8){assert.equal(a[i],b[i]);assert.equal(a[i],c[i]);}
 assert.deepEqual(meshes[0].indices,meshes[1].indices);assert.deepEqual(meshes[0].indices,meshes[2].indices);
 assert(a.some((v,i)=>i%12>=6&&i%12<=8&&v!==b[i]));assert(a.some((v,i)=>i%12>=6&&i%12<=8&&v!==c[i]));
 assert(a.filter((v,i)=>i%12===6&&v>.9).length>0,'active luminous collars');
});
console.log(checks+' focused checks passed');