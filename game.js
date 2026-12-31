(function(){
  'use strict';
  const C=window.SkyCore,W=window.SkyWorld,R=window.SkyRender,$=id=>document.getElementById(id);
  const ui={scene:$('scene'),menu:$('menu'),hud:$('flightHUD'),touch:$('touchPad'),dialog:$('dialog'),settings:$('settingsPanel'),fatal:$('fatal')};
  const key=new Set(),touch=new Map(),fixed=1/60;
  let level=W.levelInfo('canyon'),state=C.createFlight(level),renderer,camera='chase',quality='medium';
  let pausedBySettings=false,settingsPrevious='ready',accumulator=0,last=0,lastDraw=0,running=true,lastHUD=0,fpsStart=0,fpsFrames=0,visualFPS=0;
  let gamepadPresent=false,gamepadMode='Keyboard & touch',gpuLost=false;
  const STORAGE='sky-drive-v100-state';
  function loadSaved(){
    try{const s=JSON.parse(localStorage.getItem(STORAGE)||'{}');if(R.QUALITY[s.quality])quality=s.quality;
      if(['chase','wide','nose'].includes(s.camera))camera=s.camera;return s;
    }catch(e){return {};}
  }
  const saved=loadSaved(),best={},journal={};
  // Keep legacy score records distinct: the ring scoring rule changed in this review.
  for(const l of W.LEVELS){
    const legacy=saved.best?.[l.id];if(Number.isSafeInteger(legacy)&&legacy>=0)best[l.id]=legacy;
    const record=saved.journal?.[l.id];if(C.validExpeditionRecord(record))journal[l.id]={...record};
  }
  function formatDuration(ms){const sec=Math.floor(ms/1000);return Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0');}
  function save(){try{localStorage.setItem(STORAGE,JSON.stringify({quality,camera,best,journal}));}catch(e){}}
  function showFatal(e){running=false;ui.menu.hidden=true;ui.hud.hidden=true;ui.dialog.hidden=true;ui.settings.hidden=true;ui.fatal.hidden=false;
    $('fatalText').textContent='The graphics engine could not start: '+e.message+'. Try a WebGL2 browser with hardware acceleration.';console.error(e);}
  function setSelect(){
    $('graphics').value=quality;$('settingsGraphics').value=quality;$('cameraSelect').value=camera;
  }
  function createCards(){
    $('levelCards').replaceChildren();
    W.LEVELS.forEach((l,i)=>{
      const b=document.createElement('button');b.className='level-card'+(l.id===level.id?' active':'');b.type='button';b.dataset.level=l.id;
      b.setAttribute('aria-pressed',String(l.id===level.id));
      const n=document.createElement('span');n.className='n';n.textContent=String(i+1).padStart(2,'0');
      const t=document.createElement('strong');t.textContent=l.name;
      const d=document.createElement('em'),record=journal[l.id];
      d.textContent=l.tag.split(' / ')[1]+(record?' · '+record.bestMedal+' · Fastest '+formatDuration(record.fastestMs)+' · Best '+record.bestScore:best[l.id]?' · Legacy best '+best[l.id]:' · Uncompleted');
      b.append(n,t,d);b.onclick=()=>selectLevel(l.id);$('levelCards').append(b);
    });
  }
  function selectLevel(id){
    if(state.mode!=='ready')return;
    level=W.levelInfo(id);state=C.createFlight(level);renderer.loadLevel(level);createCards();$('start').innerHTML='Start expedition <span>↗</span>';
  }
  function updateProgress(){
    $('gatePips').replaceChildren();
    level.gates.forEach((_,i)=>{const p=document.createElement('span');if(i<state.gate)p.classList.add('on');$('gatePips').append(p);});
    $('gateProgress').textContent=state.gate+' / '+level.gates.length+' gates';
  }
  function start(){
    state=C.createFlight(level);state.mode='flying';renderer.eye=null;renderer.target=null;renderer.particles=[];
    ui.menu.hidden=true;ui.dialog.hidden=true;ui.hud.hidden=false;ui.settings.hidden=true;ui.touch.hidden=!('ontouchstart' in window||navigator.maxTouchPoints>0);
    closeKeys();accumulator=0;setSelect();updateProgress();state.message='Follow the illuminated route gates';
    $('levelTag').textContent=level.tag;$('levelName').textContent=level.name;
    $('throttleSlider').value=Math.round(state.throttle*100);
    ui.scene.focus?.();
  }
  function closeKeys(){key.clear();touch.clear();document.querySelectorAll('.touch .active').forEach(b=>b.classList.remove('active'));}
  const touchActive=name=>Array.from(touch.values()).some(button=>button.dataset.input===name);
  function titleDialog(mode){
    ui.dialog.hidden=false;ui.touch.hidden=true;closeKeys();$('resume').hidden=mode==='complete';$('nextLevel').hidden=mode!=='complete';
    if(mode==='complete'){
      $('dialogKicker').textContent='Expedition complete';
      $('dialogTitle').textContent=level.name+' conquered.';
      const summary=C.expeditionSummary(state,level),record=journal[level.id];
      $('dialogText').textContent=summary?summary.medal+' medal • '+summary.score+' points • '+summary.clean+'/'+summary.total+' clean rings • '+formatDuration(summary.durationMs)+' • '+summary.recoveries+(summary.recoveries===1?' recovery':' recoveries')+(record?' • Best time '+formatDuration(record.fastestMs):'')+'. Take another route or replay this one.': 'Route complete.';
    }else{
      $('dialogKicker').textContent=gpuLost?'Graphics interrupted':'Flight paused';
      $('dialogTitle').textContent=gpuLost?'Recovering the view.':'Take a breath.';
      $('dialogText').textContent=gpuLost?'The browser lost its graphics context. We will pause the simulation until graphics return.':'Your route and timer are frozen. Resume whenever you are ready.';
    }
    $(mode==='complete'?'nextLevel':'resume').focus();
  }
  function pause(){if(state.mode!=='flying')return;state.mode='paused';titleDialog('paused');}
  function resume(){
    if(gpuLost||state.mode!=='paused')return;
    state.mode='flying';ui.dialog.hidden=true;ui.touch.hidden=!('ontouchstart'in window||navigator.maxTouchPoints>0);accumulator=0;closeKeys();ui.scene.focus();
  }
  function checkpoint(){
    if(gpuLost||!ui.settings.hidden||!ui.dialog.hidden)return false;
    if(!C.returnToCheckpoint(state,level,(x,z)=>W.altitude(level,x,z)))return false;
    closeKeys();accumulator=0;
    renderer.eye=null;renderer.target=null;renderer.particles=[];
    updateHUD();ui.scene.focus();return true;
  }
  function home(){state=C.createFlight(level);state.mode='ready';ui.hud.hidden=true;ui.touch.hidden=true;ui.dialog.hidden=true;ui.settings.hidden=true;ui.menu.hidden=false;closeKeys();renderer.loadLevel(level);createCards();$('start').focus();}
  function nextLevel(){const i=W.LEVELS.findIndex(x=>x.id===level.id);level=W.levelInfo(W.LEVELS[(i+1)%W.LEVELS.length].id);renderer.loadLevel(level);start();}
  function updateSettings(q){
    try{if(R.QUALITY[q]){quality=q;renderer.setQuality(quality);setSelect();save();}}
    catch(e){showFatal(e);}
  }
  function openSettings(){
    settingsPrevious=state.mode;pausedBySettings=state.mode==='flying';
    if(pausedBySettings){state.mode='paused';closeKeys();}
    ui.settings.hidden=false;setSelect();ui.touch.hidden=true;$('settingsClose').focus();
  }
  function closeSettings(){
    ui.settings.hidden=true;
    if(pausedBySettings&&state.mode==='paused'&&!gpuLost&&!document.hidden){state.mode='flying';ui.touch.hidden=!('ontouchstart'in window||navigator.maxTouchPoints>0);ui.scene.focus();}
    else if(pausedBySettings&&state.mode==='paused')titleDialog('paused');
    else if(!ui.dialog.hidden)$(state.mode==='complete'?'nextLevel':'resume').focus();
    else $('settingsBtn').focus();
    pausedBySettings=false;accumulator=0;closeKeys();
  }
  function toggleCamera(){camera=['chase','wide','nose'][(['chase','wide','nose'].indexOf(camera)+1)%3];setSelect();save();}
  const pressed=(...names)=>names.some(n=>key.has(n));
  function getInput(){
    let turn=+(pressed('KeyD','ArrowRight')||touchActive('turnRight'))-+(pressed('KeyA','ArrowLeft')||touchActive('turnLeft'));
    let pitch=+(pressed('KeyW','ArrowUp')||touchActive('pitchUp'))-+(pressed('KeyS','ArrowDown')||touchActive('pitchDown'));
    let throttleDelta=+(pressed('Equal','NumpadAdd','KeyR'))-+(pressed('Minus','NumpadSubtract','KeyF'));
    let boost=pressed('ShiftLeft','ShiftRight','Space')||touchActive('boost');
    try{
      const gp=Array.from(navigator.getGamepads?.()||[]).find(x=>x&&x.connected);
      gamepadPresent=Boolean(gp);gamepadMode=gp?'Gamepad / keyboard':'Keyboard & touch';
      if(gp){const dz=x=>Math.abs(x)>.15?Math.sign(x)*(Math.abs(x)-.15)/.85:0;
        if(!turn)turn=dz(gp.axes[0]||0);
        if(!pitch)pitch=-dz(gp.axes[1]||0);
        boost=boost||!!gp.buttons[0]?.pressed;
        throttleDelta=throttleDelta+(gp.buttons[7]?.value||0)-(gp.buttons[6]?.value||0);
      }
    }catch(e){gamepadPresent=false;gamepadMode='Keyboard & touch';}
    return {turn,pitch,throttleDelta:C.clamp(throttleDelta,-1,1),boost,autoLevel:true};
  }
  function updateHUD(){
    $('speed').textContent=Math.round(state.speed);
    $('altitude').textContent=Math.round(state.pos[1]);
    $('heading').textContent=String(Math.round(((state.yaw*180/Math.PI)%360+360)%360)).padStart(3,'0')+'°';
    $('throttlePct').textContent=Math.round(state.throttle*100)+'%';
    $('throttleSlider').value=Math.round(state.throttle*100);
    $('throttleFill').style.width=(state.throttle*100)+'%';
    $('boostPct').textContent=Math.round(state.boostCharge*100)+'%';
    $('boostMeter').value=Math.round(state.boostCharge*100);
    $('score').textContent=String(state.score).padStart(4,'0');
    const sec=Math.floor(state.elapsed);$('time').textContent=Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0');
    $('warning').hidden=!state.warning;
    const text=state.recovery>0?state.message:state.boost?'Boost active • Higher speed':state.boostLocked?'Boost reserve empty • Release to recharge':state.message;
    $('message').textContent=text||'Follow the illuminated route gates';
    $('checkpoint').disabled=state.mode!=='flying'||state.recovery>0;
    if(state.gate<level.gates.length){
      const dir=C.routeDirection(state,level.gates[state.gate]),plot=renderer.project(level.gates[state.gate].pos),marker=$('routeIndicator');
      marker.hidden=false;const side=dir.side;const up=dir.vertical;
      const behind=dir.ahead<-.05, missed=state.missedGate;
      marker.classList.toggle('is-behind',behind);marker.classList.toggle('is-missed',missed);
      const xx=plot.w>0?C.clamp(plot.x,.16,.84):side>0?.84:.16;
      const yy=plot.w>0?C.clamp(plot.y,.19,.76):C.clamp(.48-up*.35,.19,.76);
      marker.style.left=(xx*100)+'%';marker.style.top=(yy*100)+'%';
      marker.querySelector('span').textContent=behind?(Math.abs(side)<.08?'↶':side>0?'›':'‹'):plot.visible?'◇':side>0?'›':side<0?'‹':'◇';
      $('gateDistance').textContent=(behind?'Ring behind':missed?'Ring missed':'Gate '+String(state.gate+1).padStart(2,'0'))+' • '+Math.round(dir.range)+' u';
    }else $('routeIndicator').hidden=true;
    if(renderer.stats.resolution)$('fps').textContent=quality[0].toUpperCase()+quality.substring(1)+' · '+Math.round(visualFPS||0)+' FPS';
  }
  function simulate(dt){
    if(state.mode!=='flying')return;
    let before=state.gate;
    C.step(state,getInput(),dt,level,(x,z)=>W.altitude(level,x,z));
    if(state.gate!==before)updateProgress();
    if(state.mode==='complete'){const summary=C.expeditionSummary(state,level),record=C.recordExpedition(journal[level.id],summary);if(record)journal[level.id]=record;save();titleDialog('complete');}
  }
  function frame(ts){
    if(!running)return;requestAnimationFrame(frame);
    if(gpuLost)return;
    const dt=last?Math.min(.10,(ts-last)/1000):fixed;last=ts;
    if(state.mode==='flying'){
      accumulator=Math.min(.15,accumulator+dt);
      while(accumulator>=fixed){simulate(fixed);accumulator-=fixed;}
    }else accumulator=0;
    if(state.mode==='ready'&&ts-lastDraw<32)return;
    if((state.mode==='paused'||state.mode==='complete')&&ts-lastDraw<130)return;
    lastDraw=ts;
    try{renderer.render(state,Math.min(.066,dt),camera,state.mode==='ready');}
    catch(e){showFatal(e);return;}
    if(!fpsStart)fpsStart=ts;fpsFrames++;
    if(ts-fpsStart>=1200){visualFPS=fpsFrames*1000/(ts-fpsStart);fpsStart=ts;fpsFrames=0;}
    if(ts-lastHUD>110){lastHUD=ts;updateHUD();}
  }
  try{renderer=new R.SkyRenderer(ui.scene,quality);renderer.loadLevel(level);}catch(e){showFatal(e);return;}
  ui.scene.addEventListener('webglcontextlost',e=>{
    e.preventDefault();gpuLost=true;renderer.onContextLost();
    if(state.mode==='flying'){state.mode='paused';titleDialog('paused');}
    $('fps').textContent='Restoring graphics';
  });
  ui.scene.addEventListener('webglcontextrestored',()=>{
    try{renderer.onContextRestored();gpuLost=false;last=0;
      if(state.mode==='paused'){titleDialog('paused');$('dialogText').textContent='Graphics recovered. Resume when ready.';}
    }catch(e){showFatal(e);}
  });
  window.addEventListener('keydown',e=>{
    if(e.code==='Tab'&&(!ui.settings.hidden||!ui.dialog.hidden)){
      const modal=!ui.settings.hidden?ui.settings:ui.dialog;
      const controls=Array.from(modal.querySelectorAll('button:not([hidden]),select:not([hidden])'));
      if(controls.length&&((e.shiftKey&&document.activeElement===controls[0])||(!e.shiftKey&&document.activeElement===controls[controls.length-1]))){
        e.preventDefault();controls[e.shiftKey?controls.length-1:0].focus();
      }
      return;
    }
    // Leave native button activation, slider/select controls and links intact.
    // Escape still operates the current game dialog.
    if(e.code!=='Escape'&&e.target?.closest?.('button,a,input,select,textarea,[contenteditable=true]'))return;
    if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space','KeyW','KeyA','KeyS','KeyD','ShiftLeft','ShiftRight','Escape','KeyX'].includes(e.code))e.preventDefault();
    if(!e.repeat){
      if(e.code==='Escape'){if(!ui.settings.hidden)closeSettings();else if(state.mode==='flying')pause();else if(state.mode==='paused')resume();}
      if(e.code==='KeyC')toggleCamera();
      if(e.code==='KeyX'&&checkpoint())return;
      if(e.code==='Enter'&&state.mode==='ready'&&ui.settings.hidden)start();
    }
    key.add(e.code);
  });
  window.addEventListener('keyup',e=>key.delete(e.code));
  window.addEventListener('blur',()=>{if(state.mode==='flying')pause();closeKeys();});
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&state.mode==='flying')pause();});
  document.querySelectorAll('[data-input]').forEach(b=>{
    const stop=e=>{if(touch.get(e.pointerId)!==b)return;touch.delete(e.pointerId);
      b.classList.toggle('active',Array.from(touch.values()).includes(b));
      if(b.hasPointerCapture?.(e.pointerId))b.releasePointerCapture(e.pointerId);};
    b.addEventListener('pointerdown',e=>{if(state.mode!=='flying'||touch.has(e.pointerId))return;
      e.preventDefault();b.setPointerCapture(e.pointerId);touch.set(e.pointerId,b);b.classList.add('active');});
    b.addEventListener('pointerup',stop);b.addEventListener('pointercancel',stop);b.addEventListener('lostpointercapture',stop);
  });
  $('start').onclick=start;$('resume').onclick=resume;$('restart').onclick=start;$('home').onclick=home;$('nextLevel').onclick=nextLevel;
  $('checkpoint').onclick=checkpoint;
  $('touchPause').onclick=pause;$('settingsBtn').onclick=()=>ui.settings.hidden?openSettings():closeSettings();
  $('settingsClose').onclick=closeSettings;$('graphics').onchange=e=>updateSettings(e.target.value);
  $('settingsGraphics').onchange=e=>updateSettings(e.target.value);$('cameraSelect').onchange=e=>{camera=e.target.value;setSelect();save();};
  $('throttleSlider').oninput=e=>{state.throttle=Number(e.target.value)/100;};
  setSelect();createCards();requestAnimationFrame(frame);
  // Read-only QA state for local deterministic browser checks.
  Object.defineProperty(window,'SkyDriveQA',{value:Object.freeze({
    snapshot:()=>({version:'1.0.0',level:level.id,mode:state.mode,position:state.pos.slice(),yaw:state.yaw,pitch:state.pitch,
      bank:state.bank,speed:state.speed,time:state.elapsed,gate:state.gate,score:state.score,cleanGates:state.cleanGates,recoveries:state.recoveries,missedGate:state.missedGate,journal:JSON.parse(JSON.stringify(journal)),boost:state.boost,boostCharge:state.boostCharge,boostLocked:state.boostLocked,quality,camera,
      fps:visualFPS,water:level.water,clouds:level.clouds,gamepadPresent,gamepadMode,
      graphicsLost:gpuLost,graphics:JSON.parse(JSON.stringify(renderer.stats))})
  })});
})();