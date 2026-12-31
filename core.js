(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SkyCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const PI = Math.PI, TAU = PI * 2;
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  const mix = (a,b,t) => a + (b-a)*t;
  const smooth = (a,b,x) => { const t=clamp((x-a)/(b-a),0,1); return t*t*(3-2*t); };
  const ease = (a,b,s,dt) => mix(a,b,1-Math.exp(-s*dt));
  const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const add = (a,b) => a.map((v,i)=>v+b[i]);
  const sub = (a,b) => a.map((v,i)=>v-b[i]);
  const mul = (a,s) => a.map(v=>v*s);
  const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const length = a=>Math.hypot(...a);
  const norm = a=>{const l=length(a);return l>1e-9?mul(a,1/l):[0,0,0];};
  const wrap = a=>((a+PI)%TAU+TAU)%TAU-PI;
  const FORWARD = [0,0,1];
  function flightBasis(yaw,pitch,bank) {
    const f=norm([Math.sin(yaw)*Math.cos(pitch), Math.sin(pitch), Math.cos(yaw)*Math.cos(pitch)]);
    const h=norm(cross([0,1,0],f)), u=cross(f,h);
    const r=add(mul(h,Math.cos(bank)),mul(u,-Math.sin(bank)));
    const up=cross(f,r);
    return {f,r,up};
  }
  function createFlight(level) {
    return {pos:level.spawn.slice(),yaw:level.yaw||0,pitch:0,bank:0,speed:235,targetSpeed:235,
      boost:false,boostCharge:1,boostLocked:false,throttle:0.62,shield:1,score:0,gate:0,cleanGates:0,elapsed:0,mode:'ready',
      recovery:0,recoveries:0,message:'',checkpoint:level.spawn.slice(),checkpointYaw:level.yaw||0,
      lastGateDistance:Infinity,gateSignal:0,missedGate:false,warning:false,trail:0};
  }
  function resetFlight(state, level) {
    Object.assign(state,createFlight(level));
    return state;
  }
  function approachGate(state, level, previous) {
    const gate=level.gates[state.gate];
    if (!gate) return;
    state.lastGateDistance=length(sub(gate.pos,state.pos));
    // Match the rendered ring plane, not a surrounding invisible sphere.
    const before=state.gate===0?level.spawn:level.gates[state.gate-1].pos;
    const forward=norm([gate.pos[0]-before[0],0,gate.pos[2]-before[2]]);
    if (length(forward)<1e-9) return;
    const from=dot(sub(previous,gate.pos),forward),to=dot(sub(state.pos,gate.pos),forward);
    if (!(from<0 && to>=0)) return; // A reverse or side approach is not a pass.
    const fraction=-from/(to-from);
    const crossing=add(previous,mul(sub(state.pos,previous),fraction));
    const d=length(sub(gate.pos,crossing));
    if (d<gate.radius) {
      const clean=clamp(1-d/gate.radius,0,1);
      state.score+=100+Math.round(clean*100);
      if (clean>=.65) state.cleanGates++;
      state.gate++;
      state.missedGate=false;
      state.gateSignal=1;
      state.checkpoint=state.pos.slice();
      state.checkpointYaw=state.yaw;
      state.message='Gate cleared +' + (100+Math.round(clean*100));
      if (state.gate===level.gates.length) {state.mode='complete';state.message='Route complete';}
    }else{
      state.missedGate=true;
      state.message='Ring missed • Turn back or return to your checkpoint';
    }
  }
  // Relocate only the fictional game craft. No route progress is awarded by recovery.
  function relocate(state,level,terrain,message) {
    if (state.recovery<=0) {
      state.recoveries++;
      state.shield=Math.max(.25,state.shield-.18);
      state.score=Math.max(0,state.score-100);
      state.recovery=2.5;
    }
    state.pos=state.checkpoint.slice();
    state.pos[1]=Math.max(state.pos[1]+38,terrain(state.pos[0],state.pos[2])+180);
    const next=level.gates[state.gate];
    const dx=next?next.pos[0]-state.pos[0]:0,dz=next?next.pos[2]-state.pos[2]:0;
    state.yaw=Math.hypot(dx,dz)>1e-6?Math.atan2(dx,dz):state.checkpointYaw;
    state.pitch=0;state.bank=0;state.speed=180;
    state.missedGate=false;state.warning=false;
    state.message=message;
  }
  // Explicit player choice: retry the current leg for the same penalty as a crash.
  function returnToCheckpoint(state,level,terrain) {
    if (state.mode!=='flying'||state.recovery>0||state.gate>=level.gates.length) return false;
    relocate(state,level,terrain,'Checkpoint return • Retry the current ring');
    return true;
  }
  function step(state, input, dt, level, terrain) {
    if (state.mode!=='flying') return state;
    dt=clamp(Number(dt)||0,0,0.05);
    if (!dt) return state;
    const prev=state.pos.slice();
    state.elapsed+=dt;
    state.gateSignal=Math.max(0,state.gateSignal-dt*0.5);
    state.recovery=Math.max(0,state.recovery-dt);
    const pitch=clamp(Number(input.pitch)||0,-1,1);
    const turn=clamp(Number(input.turn)||0,-1,1);
    const roll=clamp(Number(input.roll)||0,-1,1);
    if (Number.isFinite(input.throttle)) state.throttle=clamp(input.throttle,0,1);
    else state.throttle=clamp(state.throttle+(Number(input.throttleDelta)||0)*dt*.32,0,1);
    // A six-second fictional arcade boost creates a deliberate pacing choice.
    // Releasing recharges the reserve; empty reserve needs 20% before another use.
    if (!input.boost) {
      state.boostCharge=clamp(state.boostCharge+dt/10,0,1);
      if (state.boostCharge>=.2) state.boostLocked=false;
    }
    state.boost=!!input.boost&&!state.boostLocked&&state.boostCharge>0;
    if (state.boost) {
      state.boostCharge=clamp(state.boostCharge-dt/6,0,1);
      if (state.boostCharge<=0) {state.boostLocked=true;state.boost=false;}
    }
    state.targetSpeed=mix(125,395,state.throttle)+(state.boost?140:0);
    state.speed=ease(state.speed,state.targetSpeed,1.7,dt);
    state.pitch=ease(state.pitch,pitch*0.43,2.0,dt);
    state.bank=ease(state.bank,clamp(turn*.73+roll*.23,-.95,.95),2.5,dt);
    const turnRate=mix(.69,.43,clamp((state.speed-125)/410,0,1));
    state.yaw=wrap(state.yaw+(turn*.85+Math.sin(state.bank)*.2)*turnRate*dt);
    if (input.autoLevel && !pitch) state.pitch=ease(state.pitch,0,4,dt);
    const basis=flightBasis(state.yaw,state.pitch,state.bank);
    state.pos=add(state.pos,mul(basis.f,state.speed*dt));
    // Forgiving, nonphysical game rules: soft ceiling and automatic obstacle recovery.
    state.pos[1]=Math.min(state.pos[1],level.ceiling||3800);
    const surface=terrain(state.pos[0],state.pos[2]);
    const clearance=state.pos[1]-surface;
    state.warning=clearance<85;
    const outside=Math.abs(state.pos[0])>level.limit || Math.abs(state.pos[2])>level.limit;
    if (clearance<12 || outside) {
      // Grace prevents repeated deductions, not terrain or boundary penetration.
      relocate(state,level,terrain,'Flight assist • Safe recovery');
      return state; // A relocation never counts as a gate crossing.
    }
    approachGate(state,level,prev);
    return state;
  }
  const MEDALS=['Bronze','Silver','Gold'];
  function expeditionSummary(state, level) {
    const total=level.gates.length;
    if (state.mode!=='complete'||state.gate!==total||total<=0||!Number.isFinite(state.elapsed)||state.elapsed<=0) return null;
    const clean=clamp(Math.floor(state.cleanGates||0),0,total);
    const recoveries=Math.max(0,Math.floor(state.recoveries||0));
    const medal=recoveries===0&&clean>=Math.ceil(total*.8)?'Gold':recoveries<=1&&clean>=Math.ceil(total*.5)?'Silver':'Bronze';
    return {score:Math.max(0,Math.floor(state.score)),durationMs:Math.max(1,Math.round(state.elapsed*1000)),clean,total,recoveries,medal};
  }
  function validExpeditionRecord(value) {
    const positive=n=>Number.isSafeInteger(n)&&n>0;
    return !!value&&typeof value==='object'&&positive(value.completions)&&Number.isSafeInteger(value.bestScore)&&value.bestScore>=0&&
      positive(value.fastestMs)&&MEDALS.includes(value.bestMedal);
  }
  function recordExpedition(previous, summary) {
    if (!summary||!MEDALS.includes(summary.medal)||!Number.isSafeInteger(summary.score)||summary.score<0||
        !Number.isSafeInteger(summary.durationMs)||summary.durationMs<=0) return null;
    const old=validExpeditionRecord(previous)?previous:null;
    return {completions:Math.min(Number.MAX_SAFE_INTEGER,(old?.completions||0)+1),
      bestScore:Math.max(old?.bestScore||0,summary.score),
      fastestMs:Math.min(old?.fastestMs||Infinity,summary.durationMs),
      bestMedal:MEDALS[Math.max(MEDALS.indexOf(old?.bestMedal),MEDALS.indexOf(summary.medal))]};
  }
  function routeDirection(state, gate) {
    const v=sub(gate.pos,state.pos);
    const {f,r,up}=flightBasis(state.yaw,state.pitch,state.bank);
    return {range:length(v),side:dot(norm(v),r),vertical:dot(norm(v),up),ahead:dot(norm(v),f)};
  }
  function rng(seed) {
    let x=seed>>>0;
    return ()=>{x=(x+0x6D2B79F5)>>>0;let t=x;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return ((t^t>>>14)>>>0)/4294967296;};
  }
  function hash(ix,iz,s) {
    let n=(Math.imul(ix|0,374761393)^Math.imul(iz|0,668265263)^Math.imul(s|0,1597334677))|0;
    n=Math.imul(n^(n>>>13),1274126177);return ((n^(n>>>16))>>>0)/4294967295;
  }
  function noise(x,z,seed) {
    const ix=Math.floor(x),iz=Math.floor(z),u=x-ix,v=z-iz;
    const s=u*u*(3-2*u),t=v*v*(3-2*v);
    return mix(mix(hash(ix,iz,seed),hash(ix+1,iz,seed),s),
      mix(hash(ix,iz+1,seed),hash(ix+1,iz+1,seed),s),t);
  }
  function fbm(x,z,seed,steps=5) {
    let v=0,a=.53,sum=0;
    for(let i=0;i<steps;i++){v+=noise(x,z,seed+i*159)*a;sum+=a;x=x*2.09+13.3;z=z*2.09-7.9;a*=.49;}
    return v/sum;
  }
  function waveSpectrum(seed=2027) {
    const rnd=rng(seed), waves=[];
    for(let i=0;i<30;i++){
      const a=.0045*Math.pow(1.14,i)+rnd()*.0015, ang=-1.35+rnd()*2.7;
      const amp=(2.05*Math.exp(-i*.094)+.11)*(0.66+rnd()*.65);
      waves.push([Math.cos(ang)*a,Math.sin(ang)*a,amp,Math.sqrt(a*9.81)*(0.8+rnd()*.2)]);
    }
    return waves;
  }
  function waveAt(waves,x,z,t) {
    let y=0,nx=0,nz=0;
    for(const [kx,kz,a,w] of waves){const p=x*kx+z*kz+w*t;y+=a*Math.sin(p);nx+=a*kx*Math.cos(p);nz+=a*kz*Math.cos(p);}
    return {height:y,normal:norm([-nx,1,-nz])};
  }
  return {PI,TAU,clamp,mix,smooth,ease,dot,add,sub,mul,cross,length,norm,wrap,flightBasis,createFlight,resetFlight,step,returnToCheckpoint,expeditionSummary,validExpeditionRecord,recordExpedition,routeDirection,rng,hash,noise,fbm,waveSpectrum,waveAt};
});
