(function(root,factory){
  const api=factory(typeof module==='object'&&module.exports?require('./core.js'):root.SkyCore);
  if(typeof module==='object'&&module.exports)module.exports=api;else root.SkyWorld=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(C){
  'use strict';
  const {clamp,mix,smooth,fbm,rng,add,sub,mul,cross,norm}=C;
  const LEVELS=[
    {id:'canyon',name:'Crimson Divide',tag:'01 / High desert',description:'Cut through the sandstone gorge and clear six gates as the sun sinks.',seed:1407,
      spawn:[0,350,-4300],yaw:.04,limit:11200,ceiling:2900,sun:[-.58,.46,.68],sunColor:[1,.84,.66],sky:[.19,.39,.57],fog:[.66,.61,.53],fogRate:.000082,clouds:.22,cloudBase:1200,cloudTop:2150,water:false,
      route:[[70,0,-3600],[220,0,-2500],[90,0,-1350],[-220,0,-150],[-340,0,1100],[-50,0,2400]]},
    {id:'coast',name:'Cerulean Passage',tag:'02 / Island chain',description:'Skim the endless ocean, banking past wooded headlands and sea stacks.',seed:3782,
      spawn:[-1550,300,-4450],yaw:.08,limit:11300,ceiling:3000,sun:[-.61,.48,.62],sunColor:[1,.96,.84],sky:[.19,.43,.58],fog:[.61,.73,.73],fogRate:.000069,clouds:.32,cloudBase:1050,cloudTop:2000,water:true,
      route:[[-1500,0,-3580],[-1270,0,-2500],[-700,0,-1350],[-120,0,-200],[650,0,980],[1100,0,2450]]},
    {id:'storm',name:'Thunder Crown',tag:'03 / Mountain storm',description:'Climb into a layered storm and trace a serpentine ridge route.',seed:7341,
      spawn:[-680,860,-4450],yaw:.08,limit:11200,ceiling:3600,sun:[.42,.33,.84],sunColor:[.79,.83,1],sky:[.15,.26,.42],fog:[.34,.42,.54],fogRate:.000094,clouds:.82,cloudBase:620,cloudTop:2000,water:false,
      route:[[-540,0,-3600],[-210,0,-2460],[300,0,-1360],[-90,0,-60],[-400,0,1300],[180,0,2500]]},
    {id:'city',name:'Lumen District',tag:'04 / Skyline',description:'Follow the river through an original neon-dusk metropolis.',seed:5068,
      spawn:[0,420,-4400],yaw:0,limit:11000,ceiling:3000,sun:[-.45,.17,.88],sunColor:[1,.58,.38],sky:[.12,.22,.43],fog:[.37,.36,.48],fogRate:.000104,clouds:.36,cloudBase:900,cloudTop:1700,water:true,
      route:[[0,0,-3550],[10,0,-2450],[-50,0,-1400],[-80,0,-250],[25,0,1000],[0,0,2500]]}
  ];
  const canyonCenter=z=>260*Math.sin(z*.00092)+100*Math.sin(z*.0021);
  function terrain(level,x,z) {
    const n=fbm(x*.00118,z*.00118,level.seed,5), fine=fbm(x*.0051,z*.0051,level.seed+19,4);
    if(level.id==='canyon'){
      const bend=canyonCenter(z)+78*(fbm(z*.002,13,level.seed+46,3)-.5);
      const dist=Math.abs(x-bend),ridge=smooth(210,1030,dist);
      const undulate=90*(n-.45)+34*(fine-.5);
      const fracture=1-Math.abs(2*fbm(x*.003,z*.003,level.seed+77,4)-1);
      const mesa=330+570*Math.pow(n,.73)+100*Math.sin(z*.0025+x*.0007);
      const erosion=118*(fbm(x*.006,z*.0038,level.seed+141,4)-.5);
      const shelf=32*Math.sin(dist*.019+fine*2.4)+16*Math.sin(dist*.044+fine*3.5);
      return 40+undulate+ridge*(mesa+155*(fine-.4)+95*(fracture-.65)+erosion+shelf);
    }
    if(level.id==='coast'){
      const islands=Math.exp(-((x-1750)**2/(2050**2)+(z+1000)**2/(3600**2)))
        +.8*Math.exp(-((x+2650)**2/(1250**2)+(z-1200)**2/(1700**2)));
      return -95+(islands*.95+(n-.5)*.65-.25)*760+40*(fine-.5);
    }
    if(level.id==='storm'){
      const ridge=smooth(330,1350,Math.abs(x-Math.sin(z*.0012)*500));
      return 420+380*(n-.38)+ridge*(370+520*n)+95*(fine-.5);
    }
    const river=Math.abs(x+50*Math.sin(z*.0009));
    return mix(-30,23,smooth(130,190,river))+smooth(2000,5200,river)*210*n;
  }
  function levelInfo(id) {
    const base=LEVELS.find(l=>l.id===id)||LEVELS[0];
    const spawn=base.spawn.slice();spawn[1]=Math.max(spawn[1],terrain(base,spawn[0],spawn[2])+195);
    const gates=base.route.map(([x,_,z],i)=>{
      const y=terrain(base,x,z)+ (base.id==='storm'?290:base.id==='canyon'?260:base.id==='city'?360:245);
      return {pos:[x,Math.max(y,base.id==='coast'?235:200),z],radius:base.id==='city'?155:155,
        label:'Gate '+(i+1)};
    });
    return {...base,spawn,gates};
  }
  function altitude(level,x,z) {
    return Math.max(level.water?4:-Infinity,terrain(level,x,z));
  }
  const color=(r,g,b)=>[r,g,b];
  class Builder{
    constructor(){this.v=[];this.i=[];}
    vert(p,n,c,m=0,r=.7,met=0){const i=this.v.length/12;this.v.push(...p,...n,...c,m,r,met);return i;}
    tri(a,b,c,col,m=0,r=.7,met=0){
      const n=norm(cross(sub(b,a),sub(c,a)));let k=this.v.length/12;
      this.vert(a,n,col,m,r,met);this.vert(b,n,col,m,r,met);this.vert(c,n,col,m,r,met);this.i.push(k,k+1,k+2);
    }
    quad(a,b,c,d,col,m=0,r=.7,met=0){this.tri(a,b,c,col,m,r,met);this.tri(a,c,d,col,m,r,met);}
    box(cx,y,cz,w,h,d,col,m=0,r=.65,met=0){
      const x=cx-w/2,X=cx+w/2,z=cz-d/2,Z=cz+d/2,Y=y+h;
      const p=[[x,y,z],[X,y,z],[X,y,Z],[x,y,Z],[x,Y,z],[X,Y,z],[X,Y,Z],[x,Y,Z]];
      this.quad(p[0],p[4],p[5],p[1],col,m,r,met);this.quad(p[1],p[5],p[6],p[2],col,m,r,met);
      this.quad(p[2],p[6],p[7],p[3],col,m,r,met);this.quad(p[3],p[7],p[4],p[0],col,m,r,met);
      this.quad(p[4],p[7],p[6],p[5],mul(col,1.06),1,r,met);this.quad(p[0],p[1],p[2],p[3],col,1,r,met);
    }
    cone(x,y,z,r,h,col,sides=7,m=1,rgh=.84,met=0,top=.0) {
      for(let i=0;i<sides;i++){
        const a=i*2*Math.PI/sides,b=(i+1)*2*Math.PI/sides;
        const p=[x+Math.cos(a)*r,y,z+Math.sin(a)*r],q=[x+Math.cos(b)*r,y,z+Math.sin(b)*r];
        if(top>0)this.quad(p,[x+Math.cos(a)*top,y+h,z+Math.sin(a)*top],[x+Math.cos(b)*top,y+h,z+Math.sin(b)*top],q,col,m,rgh,met);
        else this.tri(p,[x,y+h,z],q,col,m,rgh,met);
      }
    }
    mesh(){return {vertices:new Float32Array(this.v),indices:new Uint32Array(this.i)};}
  }
  function terrainMesh(level,segments=180){
    const B=new Builder(),n=segments+1,half=11750;
    // Denser geodesic sampling near the flight corridor without growing the mesh.
    const coordinates=Array.from({length:n},(_,i)=>{const t=i/segments*2-1;return half*(.44*t+.56*t*t*t);});
    const heights=new Float32Array(n*n);
    for(let j=0;j<n;j++)for(let i=0;i<n;i++)heights[j*n+i]=terrain(level,coordinates[i],coordinates[j]);
    const sample=(i,j)=>heights[clamp(j,0,n-1)*n+clamp(i,0,n-1)];
    const span=i=>coordinates[Math.min(i+1,n-1)]-coordinates[Math.max(i-1,0)];
    for(let j=0;j<n;j++)for(let i=0;i<n;i++){
      const y=sample(i,j),dx=(sample(i+1,j)-sample(i-1,j))/span(i),dz=(sample(i,j+1)-sample(i,j-1))/span(j);
      const N=norm([-dx,1,-dz]),slope=1-N[1],variation=fbm(coordinates[i]*.001,coordinates[j]*.001,level.seed,3);
      let col;
      if(level.id==='canyon'){
        const strata=smooth(-.3,.6,Math.sin(y*.026+coordinates[j]*.0024+variation*3.8));
        const pale=[.72,.59,.45],rust=[.46,.32,.23];
        col=pale.map((v,k)=>mix(rust[k],v,.25+.55*variation+.2*strata));
        if(y<170)col=col.map((v,k)=>mix(v,[.64,.52,.37][k],.65));
      }else if(level.id==='coast'){
        col=y<20?[.72,.65,.48]:[.21+.13*variation,.31+.16*variation,.19+.10*variation];
        if(slope>.32)col=col.map((v,k)=>mix(v,[.47,.46,.39][k],smooth(.32,.85,slope)));
      }else if(level.id==='storm'){
        col=[.30+.12*variation,.34+.1*variation,.31+.1*variation];
        const snow=smooth(1080,1500,y)*(1-smooth(.28,.65,slope));
        col=col.map((v,k)=>mix(v,[.76,.83,.87][k],snow));
      }else col=[.24+.08*variation,.28+.08*variation,.27+.06*variation];
      B.vert([coordinates[i],y,coordinates[j]],N,col,0,.94,0);
    }
    for(let j=0;j<segments;j++)for(let i=0;i<segments;i++){
      const a=j*n+i,b=a+1,c=a+n,d=c+1;B.i.push(a,c,b,b,c,d);
    }
    return B.mesh();
  }
  function forest(level,count){
    const B=new Builder(),random=rng(level.seed+47),extent=7800;let made=0;
    for(let i=0;i<count*6&&made<count;i++){
      const x=(random()-.5)*extent,z=(random()-.5)*extent*1.37;
      const y=terrain(level,x,z),h=22+random()*40;
      const slope=Math.abs(terrain(level,x+20,z)-y)+Math.abs(terrain(level,x,z+20)-y);
      if(y<38||slope>40||level.id==='canyon'&&Math.abs(x-canyonCenter(z))<320||level.id==='storm'&&y>1180||level.id==='city')continue;
      if(level.id==='canyon'){
        if(random()>.3)continue;
        // Sparse, low desert boulders and scrub, rather than tall cone pines.
        const r=7+random()*13,shade=.83+random()*.19;
        const tint=[.42*shade,.34*shade,.26*shade];
        B.cone(x,y,z,r*.78,r*.36,tint,7,1,.95,0,r*.38);
        B.cone(x+r*.65,y,z-r*.18,r*.48,r*.23,mul(tint,.86),6,1,.95,0,r*.22);
        if(random()>.65)B.cone(x-r*.15,y,z+r*.4,r*.45,r*.47,[.27,.30,.22],5,1,.95,0,r*.15);
        made++;continue;
      }
      const shadow=.75+random()*.25;
      B.cone(x,y,z,h*.065,h*.38,[.23,.15,.09],6,1,.92,0,h*.04);
      const distance=Math.min(...level.gates.map(g=>Math.hypot(x-g.pos[0],z-g.pos[2])),Math.hypot(x-level.spawn[0],z-level.spawn[2]));
      const detailed=count>=400&&distance<(count>=900?2050:1150),sides=detailed?8:6,tiers=detailed?4:3;
      const rotation=random()*Math.PI*2,lean=(random()-.5)*h*.08;
      // Distant foliage has fewer bough faces; the nearby canopy retains silhouette detail.
      for(let tier=0;tier<tiers;tier++){
        const k=tier/tiers,base=y+h*(.18+k*.66),radius=h*(.30-k*.20),top=base+h*(.42-k*.14);
        const tint=mul([.105+k*.10,.25+k*.17,.15+k*.07],shadow);
        const points=Array.from({length:sides},(_,j)=>{const a=rotation+j*Math.PI*2/sides+tier*.46,rr=radius*(.72+random()*.36);return [x+Math.cos(a)*rr+lean*k,base+h*(random()-.5)*.12,z+Math.sin(a)*rr];});
        for(let j=0;j<sides;j++){
          const a=points[j],b=points[(j+1)%sides],mid=[(a[0]+b[0]+x+lean*k)/3,base+h*.13,(a[2]+b[2]+z)/3];
          if(detailed){
            B.tri(a,[x+lean*(k+.3),top,z],mid,mul(tint,.9+j%3*.11),1,.91,0);
            B.tri(mid,[x+lean*(k+.3),top,z],b,tint,1,.91,0);
            B.tri(a,mid,b,mul(tint,.69),1,.95,0);
          }else B.tri(a,[x+lean*(k+.3),top,z],b,tint,1,.91,0);
        }
      }
      made++;
    }
    return {mesh:B.mesh(),count:made};
  }
  function city(level){
    const B=new Builder(),r=rng(level.seed+12),spacing=285;let buildings=0;
    const roads=new Builder(),street=46;
    for(let j=-15;j<=15;j++){
      const z=j*spacing;
      // Riverbanks have continuous streets; only selected blocks get a bridge.
      roads.box(-2230,24,z,4040,1.2,street,[.10,.12,.14],1,.95);
      roads.box(2230,24,z,4040,1.2,street,[.10,.12,.14],1,.95);
      if((j+15)%4===0){
        roads.box(0,25,z,430,5,street,[.105,.12,.135],1,.9);
        roads.box(0,30,z-street*.48,430,2.5,2.1,[.30,.34,.36],1,.66);
        roads.box(0,30,z+street*.48,430,2.5,2.1,[.30,.34,.36],1,.66);
      }
      for(let i=-13;i<=13;i++){
        const x=i*spacing;
        if(j===0)roads.box(x,25,0,street,1.2,9100,[.11,.13,.15],1,.95);
        if(Math.abs(x)<270||r()>.86)continue;
        const cx=x+spacing*.29,cz=z+spacing*.28,w=76+r()*110,d=70+r()*112,
          y=terrain(level,cx,cz),central=1-Math.min(Math.abs(x)/4100,1);
        const height=70+r()*160+Math.pow(r(),2)*central*310;
        const palette=[.25+r()*.20,.28+r()*.12,.33+r()*.14];
        const style=((i*73+j*47+733)%7+7)%7, setback=style===0||style===2||style===5;
        const roofW= setback ? w*.76:w, roofD=setback?d*.79:d;
        if(setback){
          const podium=height*(style===5?.38:.58);
          B.box(cx,y,cz,w,podium,d,palette,3,.46,.13);
          B.box(cx,y+podium,cz,roofW,height-podium,roofD,mul(palette,1.07),3,.38,.18);
          B.box(cx,y+podium-2,cz,w*1.015,3.4,d*1.015,mul(palette,.75),1,.65,.1);
        }else{
          B.box(cx,y,cz,w,height,d,palette,3,.42,.15);
          if(style===4)B.box(cx,y+height*.42,cz,w*1.017,2.7,d*1.017,mul(palette,.68),1,.58,.15);
        }
        B.box(cx,y+height,cz,roofW*.83,5+r()*9,roofD*.83,mul(palette,.85),1,.65,.15);
        B.box(cx-roofW*.16,y+height+5,cz+roofD*.12,roofW*.18,8+r()*12,roofD*.21,[.21,.24,.3],1,.55,.2);
        if(r()>.84)B.cone(cx,y+height+12,cz,3.2,23+r()*34,[.7,.67,.55],5,1,.4,.6,1.2);
        buildings++;
      }
    }
    // Center-lane dashes remain isolated from the river corridor.
    for(let z=-4300;z<4300;z+=75)for(let x of [-570,-1140,570,1140])roads.box(x,27,z,2.5,.8,22,[.73,.66,.42],1,.85);
    return {mesh:B.mesh(),roads:roads.mesh(),count:buildings};
  }
  function torus(radius=140,tube=4.2,segments=48,sides=8){
    const b=new Builder();
    for(let j=0;j<segments;j++){
      const a=j*2*Math.PI/segments,A=(j+1)*2*Math.PI/segments;
      for(let i=0;i<sides;i++){
        const v=i*2*Math.PI/sides,V=(i+1)*2*Math.PI/sides;
        const p=(s,t)=>[(radius+tube*Math.cos(t))*Math.cos(s),(radius+tube*Math.cos(t))*Math.sin(s),tube*Math.sin(t)];
        b.quad(p(a,v),p(A,v),p(A,V),p(a,V),[.17,.85,.94],4,.3,.04);
      }
    }
    return b.mesh();
  }
  function jet(){
    const B=new Builder(),segments=36,skin=[.78,.79,.72],dark=[.14,.20,.21],paint=[.045,.16,.19],accent=[.78,.45,.16];
    function lathe(rings,col,m=1,rough=.34,metal=.7){
      const start=B.v.length/12;
      const p=(r,t)=>[r[3]+Math.cos(t)*r[1],r[4]+Math.sin(t)*r[2],r[0]];
      const direction=Math.sign(rings[rings.length-1][0]-rings[0][0])||1;
      for(let j=0;j<rings.length;j++)for(let i=0;i<segments;i++){
        const a=i*Math.PI*2/segments,r=rings[j],previous=rings[Math.max(0,j-1)],next=rings[Math.min(rings.length-1,j+1)];
        const longitudinal=sub(p(next,a),p(previous,a)),around=[-Math.sin(a)*Math.max(.001,r[1]),Math.cos(a)*Math.max(.001,r[2]),0];
        const n=mul(norm(cross(around,longitudinal)),direction);
        B.vert(p(r,a),n,col,m,rough,metal);
      }
      for(let j=0;j<rings.length-1;j++)for(let i=0;i<segments;i++){
        const a=start+j*segments+i,b=start+j*segments+(i+1)%segments,c=a+segments,d=b+segments;
        if(direction>0)B.i.push(a,b,d,a,d,c);else B.i.push(a,d,b,a,c,d);
      }
    }
    const body=[[-17,.1,.1,0,0],[-16,3.1,2.8,0,0],[-12,4.1,3.2,0,0],[-5,4.7,3.5,0,0],[2,4.9,3.2,0,.05],[9,4.3,2.8,0,.2],[15,3.25,2.2,0,.25],[23,1.65,1.35,0,.05],[30,.06,.06,0,0]];
    lathe(body,skin,2,.32,.30);
    lathe([[12,2.55,.6,0,2.1],[10,3.1,1.1,0,2.55],[7,3.45,1.95,0,2.7],[3,3.2,1.62,0,2.8],[-1,2.32,.62,0,2.1]],paint,1,.08,.72);
    // Upper canopy glare ridge and trim, deliberately fictional proportions.
    lathe([[12,2.64,.07,0,2.05],[8,3.54,.12,0,2.7],[2,3.34,.10,0,2.67],[-1,2.45,.07,0,2.10]],dark,1,.22,.55);
    function wing(side,poly,col){
      const p=poly.map(([x,y,z])=>[side*x,y,z]),q=p.map(v=>[v[0],v[1]-.52,v[2]]);
      for(let i=1;i<p.length-1;i++){B.tri(p[0],p[i],p[i+1],col,2,.37,.28);B.tri(q[0],q[i+1],q[i],mul(col,.75),2,.44,.30);}
      for(let i=0;i<p.length;i++)B.quad(p[i],q[i],q[(i+1)%p.length],p[(i+1)%p.length],dark,1,.43,.6);
    }
    for(const side of [-1,1]){
      wing(side,[[3.9,-.1,10],[10.6,-.27,3],[22.6,-.94,-7.1],[25.2,-1.05,-9.2],[25.6,-1.05,-11.2],[23.6,-.96,-11.9],[13.8,-.5,-11.4],[4,-.2,-8.2]],skin);
      wing(side,[[3.4,.5,-9],[9.8,.6,-13],[15.4,.9,-19],[7.2,.65,-20.3],[3.5,.4,-17]],mul(skin,.87));
      wing(side,[[17.6,-.55,-5.6],[21.8,-.72,-7.3],[24.2,-.76,-9.1],[23.6,-.76,-10.25],[20.6,-.60,-8.8]],accent);
      const sx=side*3.6;
      B.quad([sx,1.2,-4.4],[side*5.1,9.7,-13.3],[side*5.8,10.6,-17.2],[side*3.1,1.5,-16.1],mul(skin,.88),2,.32,.66);
      B.quad([side*5.0,7.65,-12.0],[side*5.1,9.7,-13.3],[side*5.8,10.6,-17.2],[side*5.6,8.65,-16.7],accent,1,.34,.21);
      lathe([[-15,1.9,1.8,side*2.15,-.4],[-17.9,1.84,1.75,side*2.15,-.4],[-18.3,1.75,1.6,side*2.15,-.4]],dark,1,.35,.8);
      lathe([[-18.4,1.2,1.1,side*2.15,-.4],[-18.45,0,0,side*2.15,-.4]],[.34,.37,.34],1,.48,.46);
      // Stylized side panels, no external stores or weapons.
      lathe([[11,1.02,.62,side*3.8,-.65],[8.9,1.23,.85,side*3.8,-.65],[2,1.44,.98,side*3.9,-.65],[-9,1.15,.86,side*3.8,-.65]],mul(skin,.7),2,.34,.48);
      B.box(side*2.4,-3.1,3,1.1,.55,8.4,[.22,.27,.31],2,.31,.76);
    }
    B.quad([-.42,3.6,-.5],[.42,3.6,-.5],[.39,3.46,-4.5],[-.39,3.46,-4.5],accent,1,.39,.12);
    return B.mesh();
  }
  return {LEVELS,levelInfo,terrain,altitude,Builder,terrainMesh,forest,city,torus,jet,canyonCenter};
});
