(function(root,factory){
  const api=factory(root.SkyCore,root.SkyWorld);
  root.SkyRender=api;
})(globalThis,function(C,W){
  'use strict';
  const {add,sub,mul,dot,cross,norm,clamp,mix,flightBasis,waveSpectrum,rng}=C;
  const QUALITY={
    low:{terrain:112,trees:240,scale:.60,cap:580000,cloud:8,reflect:7,streak:0},
    medium:{terrain:164,trees:640,scale:.78,cap:1080000,cloud:15,reflect:14,streak:1},
    high:{terrain:220,trees:1050,scale:1,cap:1760000,cloud:24,reflect:22,streak:1}
  };
  const ID=new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]);
  function matMul(a,b){
    const m=new Float32Array(16);
    for(let c=0;c<4;c++)for(let r=0;r<4;r++){let x=0;for(let k=0;k<4;k++)x+=a[k*4+r]*b[c*4+k];m[c*4+r]=x;}
    return m;
  }
  function inverse(m){
    const a=Array.from({length:4},(_,r)=>Array.from({length:8},(_,c)=>c<4?m[c*4+r]:+(r===c-4)));
    for(let i=0;i<4;i++){
      let best=i;for(let j=i+1;j<4;j++)if(Math.abs(a[j][i])>Math.abs(a[best][i]))best=j;
      if(Math.abs(a[best][i])<1e-10)return ID.slice();
      [a[i],a[best]]=[a[best],a[i]];
      const d=a[i][i];for(let k=0;k<8;k++)a[i][k]/=d;
      for(let j=0;j<4;j++)if(j!==i){let f=a[j][i];for(let k=0;k<8;k++)a[j][k]-=f*a[i][k];}
    }
    return new Float32Array(Array.from({length:16},(_,i)=>a[i%4][4+(i>>2)]));
  }
  function perspective(fov,asp,near,far){
    const f=1/Math.tan(fov/2),nf=1/(near-far);
    return new Float32Array([f/asp,0,0,0,0,f,0,0,0,0,(far+near)*nf,-1,0,0,2*far*near*nf,0]);
  }
  function look(eye,target,up){
    const z=norm(sub(eye,target)),x=norm(cross(up,z)),y=cross(z,x);
    return new Float32Array([x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-dot(x,eye),-dot(y,eye),-dot(z,eye),1]);
  }
  function model(pos,r,up,f,scale=1){
    return new Float32Array([...mul(r,scale),0,...mul(up,scale),0,...mul(f,scale),0,...pos,1]);
  }
  function project(m,p){
    const x=p[0],y=p[1],z=p[2],w=m[3]*x+m[7]*y+m[11]*z+m[15];
    return [(m[0]*x+m[4]*y+m[8]*z+m[12])/w,(m[1]*x+m[5]*y+m[9]*z+m[13])/w,(m[2]*x+m[6]*y+m[10]*z+m[14])/w,w];
  }
  const HDR='#version 300 es\nprecision highp float;\n';
  const SCREEN_V=HDR+'out vec2 vUV;\nvoid main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);vUV=p;gl_Position=vec4(p*2.0-1.0,0,1);}';
  const OPAQUE_V=HDR+
  'layout(location=0) in vec3 aP;layout(location=1) in vec3 aN;layout(location=2) in vec3 aC;layout(location=3) in vec3 aMRM;\n'+
  'uniform mat4 uVP,uModel;out vec3 vP,vN,vC,vMRM,vLocal;\n'+
  'void main(){vec4 wp=uModel*vec4(aP,1);vP=wp.xyz;vN=normalize(mat3(uModel)*aN);vC=aC;vMRM=aMRM;vLocal=aP;gl_Position=uVP*wp;}';
  const COMMON=
  'float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}\n'+
  'vec3 unproject(vec2 uv,float z,mat4 inv){vec4 p=inv*vec4(uv*2.-1.,z*2.-1.,1.);return p.xyz/p.w;}\n'+
  'vec3 skyColor(vec3 rd,vec3 sun,vec3 sky,vec3 fog,vec3 sunColor){float h=clamp(rd.y,0.,1.);vec3 c=mix(fog*.93,sky,pow(h,.48));float rim=exp(-max(0.,rd.y)*12.);c+=sunColor*.052*rim;float s=max(dot(rd,sun),0.);c+=sunColor*.27*pow(s,11.);c+=sunColor*.9*pow(s,280.);c+=sunColor*1.8*smoothstep(.99948,.99988,s);c=mix(c,fog,.09*(1.-smoothstep(-.12,.02,rd.y)));return c;}\n';
  const SKY_F=HDR+'in vec2 vUV;out vec4 frag;uniform vec3 uEye,uSun,uSky,uFog,uSunColor;uniform mat4 uInvVP;\n'+COMMON+
  'void main(){vec3 rd=normalize(unproject(vUV,1.,uInvVP)-uEye);vec3 c=skyColor(rd,uSun,uSky,uFog,uSunColor);float haze=pow(max(0.,1.-abs(rd.y)*5.),2.);c+=uSunColor*.035*haze;frag=vec4(c,1.);}';
  const OPAQUE_F=HDR+
  'in vec3 vP,vN,vC,vMRM,vLocal;out vec4 frag;uniform vec3 uEye,uSun,uSky,uFog,uSunColor;uniform float uFogRate;uniform float uLight;\n'+COMMON+
  'const float PI=3.14159265;\n'+
  'float stoneNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }\n'+
  'float ggx(vec3 n,vec3 h,float r){float a=r*r,a2=a*a,nh=max(dot(n,h),0.);float d=nh*nh*(a2-1.)+1.;return a2/max(PI*d*d,.001);}\n'+
  'float smith(float v,float r){float k=(r+1.)*(r+1.)*.125;return v/max(v*(1.-k)+k,.001);}\n'+
  'vec3 brdf(vec3 c,vec3 n,vec3 v,vec3 l,float rough,float metal){vec3 h=normalize(v+l);float nv=max(dot(n,v),.001),nl=max(dot(n,l),0.);vec3 f0=mix(vec3(.04),c,metal),F=f0+(1.-f0)*pow(1.-clamp(dot(h,v),0.,1.),5.);vec3 sp=ggx(n,h,rough)*smith(nv,rough)*smith(nl,rough)*F/max(4.*nv*nl,.01);return ((1.-F)*(1.-metal)*c/PI+sp)*nl;}\n'+
  'void main(){vec3 N=normalize(vN);if(!gl_FrontFacing)N=-N;vec3 V=normalize(uEye-vP);float m=vMRM.x,rough=max(.08,vMRM.y),metal=vMRM.z;vec3 c=vC;float emiss=0.;\n'+
  'if(m<.5){float grain=stoneNoise(vP.xz*.035+vP.y*.008);float macro=stoneNoise(vP.xz*.013),chips=stoneNoise(vP.xz*.087+vP.y*.019),fractures=stoneNoise(vP.xz*.049+vec2(vP.y*.035,0.));float detail=.96+.04*sin(vP.y*.07+vP.z*.004+macro*2.);float distance=length(vP-uEye);float close=1.-smoothstep(700.,4200.,distance);vec2 rockP=vec2(vP.x*.05+vP.y*.017,vP.z*.047+vP.y*.021);float sediment=stoneNoise(rockP);float flake=stoneNoise(rockP*3.7);c*=detail*(.87+.20*macro+.06*chips+.04*sediment)*mix(1.,.97+.05*flake+.04*grain,close);N=normalize(N+vec3((chips-.5)*.08,0.,(fractures-.5)*.08)*close);float edge=clamp(1.-N.y,0.,1.);c=mix(c,c*vec3(.82,.84,.86),edge*.25);if(c.r>c.g*1.12&&c.g>c.b*1.1){float layers=sin(vP.y*.023+macro*1.7+vP.z*.0012);c*=1.-.13*smoothstep(.10,.55,layers)*edge;}}\n'+
  'else if(m>1.5&&m<2.5){float cell=vLocal.z*.14+vLocal.x*.035;float panel=abs(fract(cell)-.5);float a=max(fwidth(cell),.004);float seam=1.-smoothstep(.009,.019+a,panel);float fine=stoneNoise(vLocal.xz*.68);c*=1.-seam*.18;c*=.95+.10*fine;rough=clamp(rough+seam*.12+(fine-.5)*.08,.12,.75);}\n'+
  'else if(m>2.5&&m<3.5){vec2 uv=vec2(abs(N.x)>.6?vP.z:vP.x,vP.y);vec2 f=fract(uv/vec2(8.4,11.2));vec2 cell=floor(uv/vec2(8.4,11.2));float rw=h21(cell+floor(vP.xz*.005));float pix=max(fwidth(uv.x)/8.4,fwidth(uv.y)/11.2);float windowLOD=1.-smoothstep(.22,.78,pix);float inner=smoothstep(.11,.14,f.x)*(1.-smoothstep(.79,.84,f.x))*smoothstep(.16,.20,f.y)*(1.-smoothstep(.77,.82,f.y));float reveal=smoothstep(.19,.26,f.x)*(1.-smoothstep(.72,.78,f.x))*smoothstep(.26,.31,f.y)*(1.-smoothstep(.66,.73,f.y));vec2 viewT=vec2(abs(N.x)>.6?V.z:V.x,V.y)/max(.28,abs(dot(N,V)));vec2 roomUV=f-viewT*.10;float roomMask=smoothstep(.18,.25,roomUV.x)*(1.-smoothstep(.73,.81,roomUV.x))*smoothstep(.22,.29,roomUV.y)*(1.-smoothstep(.68,.78,roomUV.y));float curtain=step(.5,rw)*smoothstep(.61,.67,roomUV.x);float sill=smoothstep(.28,.31,roomUV.y)*(1.-smoothstep(.38,.40,roomUV.y));float mullion=step(.465,f.x)*(1.-step(.52,f.x));vec3 interior=mix(vec3(.085,.18,.24),vec3(.96,.67,.36),step(.48,rw)*uLight);float ceiling=.74+.26*smoothstep(.5,.75,roomUV.y);vec3 win=mix(vec3(.035,.06,.075),interior*ceiling,roomMask*reveal);win=mix(win,vec3(.15,.17,.19),curtain*.65);win*=1.-mullion*.82-sill*.43;float lit=step(.68,rw)*reveal*inner*max(.1,uLight);c=mix(c,win,inner*.96*windowLOD);c=mix(c,interior*.32,(1.-windowLOD)*.27);rough=mix(rough,.19,inner*windowLOD);metal=mix(metal,.48,inner*windowLOD);emiss=lit*.7*windowLOD;}\n'+
  'else if(m>3.5){float legacyRoute=1.-step(.005,length(c-vec3(.17,.85,.94)));vec3 signal=mix(c,vec3(.96,.71,.35),legacyRoute);frag=vec4(signal*1.035,1.);return;}\n'+
  'vec3 skyAmb=mix(uFog*.58,uSky*.78+.20,clamp(N.y*.5+.5,0.,1.));vec3 ref=skyColor(reflect(-V,N),uSun,uSky,uFog,uSunColor);vec3 lit=brdf(c,N,V,uSun,rough,metal)*uSunColor*3.15+c*skyAmb*1.08*(1.-metal*.48)+ref*mix(vec3(.035),c,metal)*(.22+.45*(1.-rough));lit+=c*emiss;float distance=length(vP-uEye);float fog=1.-exp(-distance*uFogRate);lit=mix(lit,uFog*.92,fog);frag=vec4(lit,1.);}\n';
  const WATER_V=HDR+'layout(location=0) in vec2 aXZ;uniform mat4 uVP;uniform float uTime;uniform vec4 uWaves[30];out vec3 vP,vN;out float vCrest;\n'+
  'void main(){vec2 xz=aXZ;float h=0.;vec2 sl=vec2(0.);for(int i=0;i<30;i++){vec4 w=uWaves[i];float ph=dot(w.xy,xz)+w.w*uTime;h+=w.z*sin(ph);sl+=w.xy*w.z*cos(ph);}vP=vec3(xz.x,h,xz.y);vN=normalize(vec3(-sl.x,1.,-sl.y));vCrest=h;gl_Position=uVP*vec4(vP,1.);}';
  const WATER_F=HDR+
  'in vec3 vP,vN;in float vCrest;out vec4 frag;uniform vec3 uEye,uSun,uSky,uFog,uSunColor;uniform mat4 uVP,uInvVP;uniform sampler2D uOpaque,uDepth;uniform vec2 uRes;uniform int uSteps;uniform float uTime,uFogRate;\n'+COMMON+
  'void main(){vec3 N=normalize(vN);vec3 V=normalize(uEye-vP);float fade=1.-smoothstep(650.,2500.,length(vP-uEye));float aa=1.-smoothstep(.5,2.5,max(fwidth(vP.x),fwidth(vP.z))*.19);vec2 ripple=vec2(.041*sin(vP.x*.12+vP.z*.19+uTime*2.1)+.025*sin(vP.x*.27-vP.z*.063-uTime*1.3),.037*sin(vP.z*.17-vP.x*.09+uTime*1.7)+.019*cos(vP.z*.23+vP.x*.21+uTime));N=normalize(N+vec3(ripple.x,0.,ripple.y)*fade*aa);vec3 ray=reflect(-V,N);float fres=.026+.974*pow(1.-max(dot(N,V),0.),5.);vec3 reflected=skyColor(ray,uSun,uSky,uFog,uSunColor);vec3 sampleColor=reflected;float hit=0.;float prev=0.;\n'+
  'for(int i=0;i<24;i++){if(i>=uSteps)break;float s=10.+float(i)*float(i)*6.;vec3 q=vP+ray*s+N*2.;vec4 clip=uVP*vec4(q,1.);if(clip.w<=0.)break;vec3 proj=clip.xyz/clip.w;vec2 uv=proj.xy*.5+.5;if(any(lessThan(uv,vec2(.005)))||any(greaterThan(uv,vec2(.995))))break;float d=texture(uDepth,uv).r;if(d<.99999&&proj.z*.5+.5>=d-.0001){vec3 p=unproject(uv,d,uInvVP);float e=length(p-q);if(e<max(145.,s*.21)){float lo=prev,hi=s;vec2 best=uv;for(int j=0;j<3;j++){float m=(lo+hi)*.5;vec4 cc=uVP*vec4(vP+ray*m+N*2.,1.);vec3 ndc=cc.xyz/cc.w;vec2 uu=ndc.xy*.5+.5;float dd=texture(uDepth,uu).r;if(ndc.z*.5+.5>=dd-.0001){hi=m;best=uu;}else lo=m;}sampleColor=texture(uOpaque,best).rgb;float edge=min(min(best.x,1.-best.x),min(best.y,1.-best.y));hit=smoothstep(.005,.10,edge)*(1.-smoothstep(1100.,2800.,s));}break;}prev=s;}\n'+
  'reflected=mix(reflected,sampleColor,hit*.88);float glint=pow(max(dot(normalize(reflect(-uSun,N)),V),0.),95.);float crest=smoothstep(5.,14.,vCrest)*smoothstep(.18,.65,1.-N.y);float flicker=.65+.35*sin(vP.x*.07+vP.z*.051+uTime*1.7);\n'+
  'vec3 sea=vec3(.025,.15,.20)+vec3(.022,.055,.060)*max(dot(N,uSun),0.);float bottom=texture(uDepth,gl_FragCoord.xy/uRes).r;vec3 seabed=unproject(gl_FragCoord.xy/uRes,bottom,uInvVP);float shoal=bottom<.99999?1.-smoothstep(5.,60.,max(0.,vP.y-seabed.y)):0.;sea=mix(sea,vec3(.067,.29,.26),shoal*.45);vec3 c=mix(sea,reflected*.83+sea*.17,fres*.84);c+=uSunColor*.72*glint;c=mix(c,vec3(.68,.83,.80),crest*.24*flicker);c=mix(c,uFog,1.-exp(-length(vP-uEye)*uFogRate));frag=vec4(c,1.);}\n';
  const PARTICLE_V=HDR+'layout(location=0) in vec3 aP;layout(location=1) in vec4 aColor;layout(location=2) in float aSize;uniform mat4 uVP;uniform float uScale;out vec4 vColor;void main(){vec4 p=uVP*vec4(aP,1.);gl_Position=p;gl_PointSize=clamp(aSize*uScale/max(p.w,.5),2.,160.);vColor=aColor;}';
  const PARTICLE_F=HDR+'in vec4 vColor;out vec4 frag;void main(){vec2 p=gl_PointCoord*2.-1.;float d=dot(p,p);float f=exp(-d*3.)*smoothstep(1.,.61,d);frag=vec4(vColor.rgb,vColor.a*f);}';
  const POST_F=HDR+
  'in vec2 vUV;out vec4 frag;uniform sampler2D uScene,uDepth;uniform mat4 uInvVP;uniform vec3 uEye,uSun,uSky,uFog,uSunColor,uJet,uF,uR,uUp;uniform vec2 uRes,uSunUV;uniform float uTime,uCloudBase,uCloudTop,uCover,uSunVisible,uVapor;uniform int uCloudSteps,uStreak;\n'+COMMON+
  'float hash3(vec3 p){p=fract(p*.3183099+vec3(.11,.21,.37));p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}\n'+
  'float n3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(hash3(i),hash3(i+vec3(1,0,0)),f.x),mix(hash3(i+vec3(0,1,0)),hash3(i+vec3(1,1,0)),f.x),f.y),mix(mix(hash3(i+vec3(0,0,1)),hash3(i+vec3(1,0,1)),f.x),mix(hash3(i+vec3(0,1,1)),hash3(i+vec3(1,1,1)),f.x),f.y),f.z);}\n'+
  'float cloud(vec3 p){float billow=70.*sin(p.x*.0009+sin(p.z*.0011))+55.*sin(p.z*.0007+p.x*.0003);float h=(p.y-uCloudBase-billow)/(uCloudTop-uCloudBase);float shape=smoothstep(0.,.14,h)*(1.-smoothstep(.75,1.,h));vec3 q=(p+vec3(uTime*7.,0.,uTime*3.))*.0016;float v=n3(q)*.68+.23*n3(q*2.11+3.4)+.09*n3(q*4.27-11.);return clamp((v-(.665-uCover*.20))*3.3*shape,0.,1.);}\n'+
  'void main(){vec2 uv=vUV;float dep=texture(uDepth,uv).r;vec3 end=unproject(uv,dep,uInvVP);vec3 rd=normalize(end-uEye);float limit=min(length(end-uEye),18000.);vec3 col=texture(uScene,uv).rgb;vec2 px=1./uRes;vec3 nl=texture(uScene,uv-vec2(px.x,0)).rgb,nr=texture(uScene,uv+vec2(px.x,0)).rgb,nt=texture(uScene,uv+vec2(0,px.y)).rgb,nb=texture(uScene,uv-vec2(0,px.y)).rgb;vec3 lum=vec3(.2126,.7152,.0722);float edgeX=abs(dot(nl-nr,lum)),edgeY=abs(dot(nt-nb,lum));float edge=smoothstep(.08,.34,max(edgeX,edgeY));vec3 across=edgeX>edgeY?(nl+nr)*.5:(nt+nb)*.5;col=mix(col,across,edge*.22);\n'+
  'float lo=0.,hi=limit;float dy=rd.y;if(abs(dy)>.00005){float t1=(uCloudBase-uEye.y)/dy,t2=(uCloudTop-uEye.y)/dy;lo=max(0.,min(t1,t2));hi=min(limit,max(t1,t2));}else if(uEye.y<uCloudBase||uEye.y>uCloudTop)hi=0.;\n'+
  'if(hi>lo&&lo<limit){int steps=min(26,uCloudSteps+int(clamp((hi-lo-2600.)/850.,0.,uCloudSteps<10?3.:8.)));float ds=(hi-lo)/float(steps);float jitter=.24+.52*h21(gl_FragCoord.xy);vec3 vol=vec3(0.);float tr=1.;for(int i=0;i<26;i++){if(i>=steps||tr<.015)break;float t=lo+(float(i)+.05+jitter*.90)*ds;vec3 p=uEye+rd*t;float den=cloud(p);if(den>.008){float shadow=clamp(.30+den-cloud(p+uSun*115.),.04,1.);float phase=.35+.65*pow(max(dot(rd,uSun),0.),7.);vec3 light=mix(uFog*.85,uSunColor*.92+vec3(.12,.16,.21),clamp(shadow*1.6,0.,1.));light+=uSunColor*phase*.22;float alpha=1.-exp(-den*ds*.00175);vol+=tr*alpha*light;tr*=1.-alpha;}}col=col*tr+vol;}\n'+
  // Ray-marched conical vapor shell, clipped to scene depth.
  'vec3 oc=uEye-(uJet-uF*24.);float b=dot(oc,rd),disc=b*b-dot(oc,oc)+67.*67.;if(uVapor>.02&&disc>0.){float a=max(0.,-b-sqrt(disc)),z=min(limit,-b+sqrt(disc));if(z>a){float ds=(z-a)/14.;float tr=1.;vec3 vol=vec3(0.);for(int i=0;i<14;i++){vec3 p=uEye+rd*(a+(float(i)+.5)*ds)-uJet;float along=-dot(p,uF);float r=length(vec2(dot(p,uR),dot(p,uUp)));float shell=5.+along*.57;float env=smoothstep(5.,14.,along)*(1.-smoothstep(46.,60.,along));float d=exp(-abs(r-shell)*.30)*env*uVapor;float alpha=1.-exp(-d*ds*.067);vol+=tr*alpha*vec3(.69,.82,.88);tr*=1.-alpha;}col=col*tr+vol;}}\n'+
  // Screen-space atmospheric shafts from visible sky and horizontal highlight streaks.
  'if(uSunVisible>.5){vec2 to=uSunUV-uv;float ray=0.;for(int i=1;i<=10;i++){vec2 p=uv+to*float(i)/12.;float d=texture(uDepth,p).r;ray+=smoothstep(.997,.99998,d)*pow(1.-float(i)/12.,.7);}col+=uSunColor*ray*.009*exp(-dot(to,to)*3.7)*max(0.,dot(rd,uSun));}\n'+
  'if(uStreak>0){vec3 streak=vec3(0.);for(int i=1;i<=5;i++){float dx=float(i)*4./uRes.x;vec3 a=texture(uScene,uv+vec2(dx,0)).rgb,b=texture(uScene,uv-vec2(dx,0)).rgb;streak+=(max(a-.86,vec3(0.))+max(b-.86,vec3(0.)))*(1.-float(i)/7.);}col+=streak*vec3(.065,.10,.14);}\n'+
  'float vig=1.-.15*pow(length(uv-.5)*1.4,1.7);col=pow(max(col,vec3(0.)),vec3(.94,.96,.98));col=col*vig*(.98+.02*vec3(.98,1.,1.12));col+=.0018*(h21(gl_FragCoord.xy)-.5);frag=vec4(clamp(col,0.,1.),1.);}\n';
  function compile(gl,kind,source){
    const s=gl.createShader(kind);gl.shaderSource(s,source);gl.compileShader(s);
    if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)){const log=gl.getShaderInfoLog(s);gl.deleteShader(s);throw Error('Shader compile failed: '+log);}
    return s;
  }
  function program(gl,v,f){
    const p=gl.createProgram(),vs=compile(gl,gl.VERTEX_SHADER,v),fs=compile(gl,gl.FRAGMENT_SHADER,f);
    gl.attachShader(p,vs);gl.attachShader(p,fs);gl.linkProgram(p);gl.deleteShader(vs);gl.deleteShader(fs);
    if(!gl.getProgramParameter(p,gl.LINK_STATUS)){const m=gl.getProgramInfoLog(p);gl.deleteProgram(p);throw Error('Shader link failed: '+m);}
    return {p,u:new Map()};
  }
  function loc(gl,p,n){if(!p.u.has(n))p.u.set(n,gl.getUniformLocation(p.p,n));return p.u.get(n);}
  function uniform(gl,p,n,v){
    const l=loc(gl,p,n);if(l===null)return;
    if(typeof v==='number')gl.uniform1f(l,v);else if(v.length===16)gl.uniformMatrix4fv(l,false,v);else if(v.length===4)gl.uniform4fv(l,v);else if(v.length===3)gl.uniform3fv(l,v);else if(v.length===2)gl.uniform2fv(l,v);
  }
  function int(gl,p,n,v){const l=loc(gl,p,n);if(l!==null)gl.uniform1i(l,v);}
  function tex(gl,p,n,t,i){gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,t);int(gl,p,n,i);}
  class GLMesh{
    constructor(gl,src){
      this.gl=gl;this.vao=gl.createVertexArray();this.v=gl.createBuffer();this.i=gl.createBuffer();this.count=src.indices.length;
      gl.bindVertexArray(this.vao);gl.bindBuffer(gl.ARRAY_BUFFER,this.v);gl.bufferData(gl.ARRAY_BUFFER,src.vertices,gl.STATIC_DRAW);
      for(let k=0;k<4;k++){gl.enableVertexAttribArray(k);gl.vertexAttribPointer(k,3,gl.FLOAT,false,48,k*12);}
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,this.i);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,src.indices,gl.STATIC_DRAW);gl.bindVertexArray(null);
    }
    draw(){const g=this.gl;g.bindVertexArray(this.vao);g.drawElements(g.TRIANGLES,this.count,g.UNSIGNED_INT,0);}
    dispose(){const g=this.gl;g.deleteVertexArray(this.vao);g.deleteBuffer(this.v);g.deleteBuffer(this.i);}
  }
  function createTarget(g,w,h){
    const fb=g.createFramebuffer();g.bindFramebuffer(g.FRAMEBUFFER,fb);
    const texColor=g.createTexture();g.bindTexture(g.TEXTURE_2D,texColor);
    g.texImage2D(g.TEXTURE_2D,0,g.RGBA8,w,h,0,g.RGBA,g.UNSIGNED_BYTE,null);
    g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,g.LINEAR);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MAG_FILTER,g.LINEAR);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_S,g.CLAMP_TO_EDGE);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_T,g.CLAMP_TO_EDGE);
    g.framebufferTexture2D(g.FRAMEBUFFER,g.COLOR_ATTACHMENT0,g.TEXTURE_2D,texColor,0);
    const depth=g.createTexture();g.bindTexture(g.TEXTURE_2D,depth);g.texImage2D(g.TEXTURE_2D,0,g.DEPTH_COMPONENT24,w,h,0,g.DEPTH_COMPONENT,g.UNSIGNED_INT,null);
    g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,g.NEAREST);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MAG_FILTER,g.NEAREST);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_S,g.CLAMP_TO_EDGE);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_T,g.CLAMP_TO_EDGE);
    g.framebufferTexture2D(g.FRAMEBUFFER,g.DEPTH_ATTACHMENT,g.TEXTURE_2D,depth,0);
    if(g.checkFramebufferStatus(g.FRAMEBUFFER)!==g.FRAMEBUFFER_COMPLETE)throw Error('Offscreen framebuffer unavailable');
    g.bindFramebuffer(g.FRAMEBUFFER,null);return {fb,color:texColor,depth};
  }
  function releaseTarget(g,t){if(t){g.deleteTexture(t.color);g.deleteTexture(t.depth);g.deleteFramebuffer(t.fb);}}
  class SkyRenderer{
    constructor(canvas,quality='medium'){
      this.canvas=canvas;this.gl=canvas.getContext('webgl2',{alpha:false,antialias:false,powerPreference:'high-performance',preserveDrawingBuffer:false});
      if(!this.gl)throw Error('WebGL2 context unavailable');
      this.quality=quality;this.params=QUALITY[quality];this.meshes=[];this.particles=[];this.pTimer=0;
      this.eye=null;this.target=null;this.lastCamera='';this.lost=false;this.time=0;this.lastRenderTime=0;this.stats={renders:0};
      this.setup();
    }
    setup(){
      const g=this.gl;
      this.sky=program(g,SCREEN_V,SKY_F);this.opaque=program(g,OPAQUE_V,OPAQUE_F);
      this.ocean=program(g,WATER_V,WATER_F);this.post=program(g,SCREEN_V,POST_F);this.pProgram=program(g,PARTICLE_V,PARTICLE_F);
      this.emptyVAO=g.createVertexArray();this.jet=new GLMesh(g,W.jet());
      this.gate=new GLMesh(g,W.torus(155,5.3));this.carBuilder=new W.Builder();this.carBuilder.box(0,0,0,9,5.5,19,[.73,.35,.24],1,.33,.28);
      this.carBuilder.box(0,5.5,-1,8.3,2.8,10,[.16,.27,.31],1,.23,.48);this.car=new GLMesh(g,this.carBuilder.mesh());
      this.pVAO=g.createVertexArray();this.pBuffer=g.createBuffer();g.bindVertexArray(this.pVAO);g.bindBuffer(g.ARRAY_BUFFER,this.pBuffer);
      [[0,3,0],[1,4,12],[2,1,28]].forEach(([a,n,o])=>{g.enableVertexAttribArray(a);g.vertexAttribPointer(a,n,g.FLOAT,false,32,o);});g.bindVertexArray(null);
      const n=144,water=[],ii=[],half=11750;
      const oceanGrid=i=>{const t=i/n*2-1;return half*(.34*t+.66*t*t*t);};
      for(let j=0;j<=n;j++)for(let i=0;i<=n;i++)water.push(oceanGrid(i),oceanGrid(j));
      for(let j=0;j<n;j++)for(let i=0;i<n;i++){const a=j*(n+1)+i,b=a+1,c=a+n+1,d=c+1;ii.push(a,c,b,b,c,d);}
      this.waterVAO=g.createVertexArray();this.waterBuffer=g.createBuffer();this.waterIndex=g.createBuffer();g.bindVertexArray(this.waterVAO);g.bindBuffer(g.ARRAY_BUFFER,this.waterBuffer);g.bufferData(g.ARRAY_BUFFER,new Float32Array(water),g.STATIC_DRAW);g.enableVertexAttribArray(0);g.vertexAttribPointer(0,2,g.FLOAT,false,8,0);g.bindBuffer(g.ELEMENT_ARRAY_BUFFER,this.waterIndex);g.bufferData(g.ELEMENT_ARRAY_BUFFER,new Uint32Array(ii),g.STATIC_DRAW);this.waterCount=ii.length;g.bindVertexArray(null);
      this.waves=new Float32Array(waveSpectrum(2027).flat());
      this.width=0;this.height=0;this.resize(true);
    }
    resize(force=false){
      const g=this.gl,p=this.params,clientW=Math.max(1,this.canvas.clientWidth),clientH=Math.max(1,this.canvas.clientHeight);
      const pixel=Math.min(window.devicePixelRatio||1,1.35)*p.scale;
      let w=Math.max(2,Math.floor(clientW*pixel)),h=Math.max(2,Math.floor(clientH*pixel));
      const fit=Math.min(1,Math.sqrt(p.cap/(w*h)));w=Math.max(2,Math.floor(w*fit));h=Math.max(2,Math.floor(h*fit));
      if(!force&&w===this.width&&h===this.height)return;
      this.width=w;this.height=h;this.canvas.width=w;this.canvas.height=h;
      releaseTarget(g,this.t0);releaseTarget(g,this.t1);this.t0=createTarget(g,w,h);this.t1=createTarget(g,w,h);
    }
    loadLevel(level){
      this.level=level;
      // Route changes during context loss are applied by onContextRestored.
      if(this.lost)return;
      const g=this.gl;
      this.meshes.forEach(m=>m.dispose());this.meshes=[new GLMesh(g,W.terrainMesh(level,this.params.terrain))];
      if(level.id==='city'){const city=W.city(level);this.meshes.push(new GLMesh(g,city.roads),new GLMesh(g,city.mesh));this.stats.buildings=city.count;this.stats.trees=0;}
      else{const f=W.forest(level,this.params.trees);this.meshes.push(new GLMesh(g,f.mesh));this.stats.trees=f.count;this.stats.buildings=0;}
      this.stats.triangles=this.meshes.reduce((a,m)=>a+m.count/3,0)+this.jet.count/3;
      this.eye=null;this.target=null;this.lastCamera='';this.particles=[];this.pTimer=0;
    }
    setQuality(q){
      if(!QUALITY[q]||q===this.quality)return;
      this.quality=q;this.params=QUALITY[q];
      // Keep the selected tier without allocating invalid lost-context resources.
      if(this.lost)return;
      this.resize(true);
      if(this.level)this.loadLevel(this.level);
    }
    onContextLost(){this.lost=true;}
    onContextRestored(){
      this.lost=false;this.meshes=[];this.t0=null;this.t1=null;this.setup();if(this.level)this.loadLevel(this.level);
    }
    updateParticle(state,dt,time){
      const {f,r,up}=flightBasis(state.yaw,state.pitch,state.bank);
      const pRate=state.mode==='flying'?(state.boost?115:45):0;
      this.pTimer+=pRate*dt;const rnd=rng(Math.floor(time*1000)+this.particles.length+21);
      while(this.pTimer>=1&&this.particles.length<750){
        this.pTimer--;
        const side=rnd()>.5?1:-1,smoke=rnd()>.48;
        const start=add(add(state.pos,mul(f,-18.6-rnd()*3)),mul(r,side*2.15));
        const v=add(mul(f,-36-rnd()*20),add(mul(r,(rnd()-.5)*12),mul(up,(rnd()-.5)*12)));
        const life=smoke?1.35+rnd()*1.2:.22+rnd()*.48;
        this.particles.push({p:start,v,life,max:life,smoke,size:smoke?6+rnd()*6:3.2+rnd()*3.5});
      }
      for(const p of this.particles){p.life-=dt;p.p=add(p.p,mul(p.v,dt));p.v[1]+=p.smoke?1.4*dt:-2*dt;}
      this.particles=this.particles.filter(p=>p.life>0);
    }
    camera(state,dt,mode,preview){
      const B=flightBasis(state.yaw,state.pitch,state.bank);
      // Fit the fictional craft in narrow portrait layouts without changing its model.
      const portrait=clamp(.82/Math.max(.35,this.width/this.height),1.,1.75);
      let target=add(state.pos,mul(B.f,115)),eye;
      if(preview){
        const a=this.time*.074;
        eye=add(state.pos,add(mul(B.f,-137+Math.sin(a)*15),add(mul(B.r,18*Math.cos(a)),mul(B.up,58))));
        target=add(state.pos,add(mul(B.f,42),mul(B.up,10)));
      }else if(mode==='wide')eye=add(state.pos,add(mul(B.f,-150*portrait),mul(B.up,58*portrait)));
      else if(mode==='nose'){eye=add(state.pos,add(mul(B.f,26),mul(B.up,3)));target=add(eye,mul(B.f,180));}
      else eye=add(state.pos,add(mul(B.f,-80*portrait),add(mul(B.up,24*portrait),mul(B.r,4))));
      if(!this.eye||this.lastCamera!==mode+preview){this.eye=eye;this.target=target;this.lastCamera=mode+preview;}
      else{const k=1-Math.exp(-dt*(preview?2.4:5.5));this.eye=this.eye.map((p,i)=>mix(p,eye[i],k));this.target=this.target.map((p,i)=>mix(p,target[i],k));}
      this.eye[1]=Math.max(this.eye[1],W.altitude(this.level,this.eye[0],this.eye[2])+20);
      const up=norm([B.up[0]*.43,.56+B.up[1]*.44,B.up[2]*.43]);
      const V=look(this.eye,this.target,up),P=perspective((preview?50:62)*Math.PI/180,this.width/this.height,2.0,24000);
      this.VP=matMul(P,V);this.invVP=inverse(this.VP);this.basis=B;
    }
    perLevel(p){
      const g=this.gl,l=this.level;
      for(const [n,v] of [['uEye',this.eye],['uSun',norm(l.sun)],['uSky',l.sky],['uFog',l.fog],['uSunColor',l.sunColor],['uFogRate',l.fogRate],['uTime',this.time],['uLight',l.id==='city'?1:.2]])uniform(g,p,n,v);
    }
    render(state,dt,camera='chase',preview=false){
      if(this.lost||!this.level)return;
      const g=this.gl,L=this.level;this.resize();this.time+=Math.min(dt,.1);
      this.camera(state,dt,camera,preview);
      const B=this.basis;
      // Opaque terrain + atmosphere. Render targets are bounded to avoid excessive VRAM.
      g.bindFramebuffer(g.FRAMEBUFFER,this.t0.fb);g.viewport(0,0,this.width,this.height);g.disable(g.BLEND);g.disable(g.CULL_FACE);g.disable(g.DEPTH_TEST);g.depthMask(true);g.clearColor(0,0,0,1);g.clear(g.COLOR_BUFFER_BIT|g.DEPTH_BUFFER_BIT);
      g.useProgram(this.sky.p);this.perLevel(this.sky);uniform(g,this.sky,'uInvVP',this.invVP);g.bindVertexArray(this.emptyVAO);g.drawArrays(g.TRIANGLES,0,3);
      g.enable(g.DEPTH_TEST);g.depthFunc(g.LEQUAL);g.useProgram(this.opaque.p);this.perLevel(this.opaque);uniform(g,this.opaque,'uVP',this.VP);
      uniform(g,this.opaque,'uModel',ID);this.meshes.forEach(m=>m.draw());
      if(L.id==='city'){
        for(let i=0;i<46;i++){
          const lane=i%8,dir=(i%2?1:-1),x=(lane-3.5)*570+dir*9,z=((i*713+this.time*(42+i%3*6)*dir+9500)%9000+9000)%9000-4500;
          if(Math.abs(x)<160)continue;
          uniform(g,this.opaque,'uModel',model([x,W.terrain(L,x,z)+3,z],[dir,0,0],[0,1,0],[0,0,dir]));
          this.car.draw();
        }
      }
      if(camera!=='nose'||preview){
        uniform(g,this.opaque,'uModel',model(state.pos,B.r,B.up,B.f));this.jet.draw();
      }
      if(!preview){
        for(let i=state.gate;i<Math.min(L.gates.length,state.gate+3);i++){
          const G=L.gates[i],before=i===0?L.spawn:L.gates[i-1].pos,forward=norm([G.pos[0]-before[0],0,G.pos[2]-before[2]]),right=norm(cross([0,1,0],forward));
          uniform(g,this.opaque,'uModel',model(G.pos,right,[0,1,0],forward,G.radius/155));this.gate.draw();
        }
      }
      // Copy opaque color and depth to a distinct water-composite FBO, allowing safe SSR texture sampling.
      const scene=L.water?this.t1:this.t0;
      if(L.water){
        g.bindFramebuffer(g.READ_FRAMEBUFFER,this.t0.fb);g.bindFramebuffer(g.DRAW_FRAMEBUFFER,this.t1.fb);
        g.blitFramebuffer(0,0,this.width,this.height,0,0,this.width,this.height,g.COLOR_BUFFER_BIT|g.DEPTH_BUFFER_BIT,g.NEAREST);
        g.bindFramebuffer(g.FRAMEBUFFER,this.t1.fb);
        g.useProgram(this.ocean.p);this.perLevel(this.ocean);uniform(g,this.ocean,'uVP',this.VP);uniform(g,this.ocean,'uInvVP',this.invVP);uniform(g,this.ocean,'uRes',[this.width,this.height]);
        const wl=loc(g,this.ocean,'uWaves[0]');if(wl!==null)g.uniform4fv(wl,this.waves);
        tex(g,this.ocean,'uOpaque',this.t0.color,0);tex(g,this.ocean,'uDepth',this.t0.depth,1);int(g,this.ocean,'uSteps',this.params.reflect);
        g.bindVertexArray(this.waterVAO);g.drawElements(g.TRIANGLES,this.waterCount,g.UNSIGNED_INT,0);
      }
      if(!preview&&dt>0)this.updateParticle(state,Math.min(dt,.08),this.time);
      if(this.particles.length&&camera!=='nose'){
        const sorted=this.particles.slice().sort((a,b)=>dot(sub(b.p,this.eye),B.f)-dot(sub(a.p,this.eye),B.f));const arr=[];
        for(const p of sorted){
          const k=clamp(p.life/p.max,0,1),s=p.smoke?1.4-k*.6:1;
          const color=p.smoke?[.64,.66,.66,k*.16]:[.88,.91,.88,k*(state.boost?.42:.12)];
          arr.push(...p.p,...color,p.size*s*(p.smoke?1.3:1));
        }
        g.useProgram(this.pProgram.p);uniform(g,this.pProgram,'uVP',this.VP);uniform(g,this.pProgram,'uScale',this.height*1.3);
        g.enable(g.BLEND);g.blendFunc(g.SRC_ALPHA,g.ONE_MINUS_SRC_ALPHA);g.depthMask(false);g.bindVertexArray(this.pVAO);g.bindBuffer(g.ARRAY_BUFFER,this.pBuffer);g.bufferData(g.ARRAY_BUFFER,new Float32Array(arr),g.DYNAMIC_DRAW);g.drawArrays(g.POINTS,0,sorted.length);g.depthMask(true);g.disable(g.BLEND);
      }
      g.bindFramebuffer(g.FRAMEBUFFER,null);g.viewport(0,0,this.width,this.height);g.disable(g.DEPTH_TEST);
      g.useProgram(this.post.p);this.perLevel(this.post);uniform(g,this.post,'uInvVP',this.invVP);uniform(g,this.post,'uRes',[this.width,this.height]);tex(g,this.post,'uScene',scene.color,0);tex(g,this.post,'uDepth',scene.depth,1);
      uniform(g,this.post,'uCloudBase',L.cloudBase);uniform(g,this.post,'uCloudTop',L.cloudTop);uniform(g,this.post,'uCover',L.clouds);int(g,this.post,'uCloudSteps',this.params.cloud);int(g,this.post,'uStreak',this.params.streak);
      uniform(g,this.post,'uJet',state.pos);uniform(g,this.post,'uF',B.f);uniform(g,this.post,'uR',B.r);uniform(g,this.post,'uUp',B.up);
      uniform(g,this.post,'uVapor',preview?.05:clamp((state.speed-285)/170,0,.95));
      const sp=project(this.VP,add(this.eye,mul(norm(L.sun),10500)));uniform(g,this.post,'uSunUV',[sp[0]*.5+.5,sp[1]*.5+.5]);
      uniform(g,this.post,'uSunVisible',sp[3]>0&&Math.abs(sp[0])<2&&Math.abs(sp[1])<2?1:0);
      g.bindVertexArray(this.emptyVAO);g.drawArrays(g.TRIANGLES,0,3);
      this.stats.renders++;this.stats.resolution=[this.width,this.height];this.stats.particles=this.particles.length;
    }
    project(p){const q=project(this.VP,p);return {x:q[0]*.5+.5,y:.5-q[1]*.5,visible:q[3]>0&&Math.abs(q[0])<1&&Math.abs(q[1])<1,w:q[3]};}
  }
  return {SkyRenderer,QUALITY,matMul,inverse,look,perspective,project};
});
