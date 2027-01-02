/* Sky League: fictional closed-course arcade racing, independent of scenic flight. */
(function(root,factory){const api=factory();if(typeof module==='object')module.exports=api;else root.SkyLeague=api})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const LENGTH=4000,LAPS=2,SECTORS=4,FINISH=LENGTH*LAPS;
  const clamp=(n,a,b)=>Math.max(a,Math.min(b,n)),mix=(a,b,t)=>a+(b-a)*t;
  const pilots=[['01','You','#f4e9ce'],['12','Mara','#d45d44'],['24','Kite','#5e9bb8'],['36','Vale','#d6a94d'],['51','Rook','#9e78b0']];
  function curve(d){return Math.sin(d/LENGTH*Math.PI*4+.4)*.82+Math.sin(d/LENGTH*Math.PI*8)*.18}
  function line(d){return clamp(curve(d+170)*-.72,-.72,.72)}
  function create(){
    return {time:0,status:'ready',racers:pilots.map(([number,name,color],i)=>({number,name,color,d:i===0?-68:-(i-1)*17,lane:[.12,-.53,.62,-.16,.86][i],speed:0,charge:65,finished:null,passes:0,boosting:false,drafting:false,exhausted:false})),input:{left:false,right:false,boost:false},best:0,laps:[],lastLap:0,place:5,notice:'Ready to race',noticeUntil:0};
  }
  function standings(s){return [...s.racers].sort((a,b)=>a.finished!==null&&b.finished!==null?a.finished-b.finished:a.finished!==null?-1:b.finished!==null?1:b.d-a.d)}
  function draft(s,r){return s.racers.some(q=>q!==r&&q.finished===null&&q.d>r.d+15&&q.d-r.d<135&&Math.abs(q.lane-r.lane)<.34)}
  function step(s,dt,input={}){
    if(s.status!=='racing'||!Number.isFinite(dt)||dt<=0)return s;
    dt=Math.min(dt,.1);
    const before=standings(s),oldPlace=before.indexOf(s.racers[0])+1;
    // Sample every pilot's slipstream against the same pre-step positions.
    const drafting=s.racers.map(r=>draft(s,r));s.time+=dt;
    for(let i=0;i<s.racers.length;i++){
      const r=s.racers[i];if(r.finished!==null)continue;
      const ideal=line(r.d),old=r.d,oldSpeed=r.speed;
      const steering=i?clamp((line(r.d+105)+Math.sin(r.d*.004+i*3)*.24-r.lane)*2.5,-1,1):(Number(!!input.right)-Number(!!input.left));
      r.lane=clamp(r.lane+steering*1.65*dt,-1,1);
      const proximity=1-clamp(Math.abs(r.lane-ideal)/1.45,0,1);
      r.drafting=drafting[i];
      const wantsBoost=i?(r.charge>24&&Math.sin(s.time*.86+i*2.1)>.55):!!input.boost;
      if(r.charge>=22)r.exhausted=false; if(r.charge<=.01)r.exhausted=true; r.boosting=wantsBoost&&!r.exhausted;
      r.charge=clamp(r.charge+(r.boosting?-27:3.5+proximity*4+(r.drafting?11:0))*dt,0,100);
      const base=i?[0,143,146,140,144][i]:151;
      const target=base+proximity*34+(r.boosting?53:0)+(r.drafting?9:0);
      r.speed=mix(oldSpeed,target,Math.min(1,dt*3.2));
      r.d+=r.speed*dt;
      const completed=Math.floor(Math.max(old,0)/LENGTH),next=Math.floor(Math.max(r.d,0)/LENGTH);
      if(i===0&&next>completed){const stamp=s.time-dt+(LENGTH*next-old)/Math.max(r.speed,.01);s.laps.push(stamp-s.lastLap);s.lastLap=stamp;}
      if(r.d>=FINISH){r.finished=s.time-dt+(FINISH-old)/Math.max(r.speed,.01);r.d=FINISH;r.boosting=false;}
    }
    s.place=standings(s).indexOf(s.racers[0])+1;
    if(s.place<oldPlace){s.racers[0].passes+=oldPlace-s.place;s.notice='Overtake! P'+s.place;s.noticeUntil=s.time+1.5;}
    if(s.racers[0].finished!==null){s.status='finished';s.time=s.racers[0].finished}
    return s;
  }
  function progress(r){const d=clamp(r.d,0,FINISH);return {lap:Math.min(LAPS,Math.floor(d/LENGTH)+1),sector:Math.min(SECTORS,Math.floor((d%LENGTH)/(LENGTH/SECTORS))+1),total:d/FINISH}}
  function bestTime(...times){const valid=times.map(Number).filter(t=>Number.isFinite(t)&&t>0);return valid.length?Math.min(...valid):0;}
  return {LENGTH,LAPS,SECTORS,FINISH,create,standings,curve,line,step,progress,clamp,bestTime};
});
