'use strict';
// Driving, rivals, race rules, sound and the on-screen controls.
const $=i=>document.getElementById(i);
const LAPS=2,LEN=4.5,WID=1.98;
const PAINTS=[['Kaali',[.012,.016,.022],'#20262c'],['Laal',[.44,.016,.012],'#c5281f'],['Neeli',[.012,.075,.32],'#1f58ba'],['Safaid',[.60,.60,.58],'#ebe9e2'],['Hari',[.010,.12,.065],'#14643f'],['Peeli',[.66,.36,.015],'#e5a511']];
const LEVELS={asaan:{name:'Asaan',skill:.63,help:.62,wait:.20},normal:{name:'Normal',skill:.76,help:.40,wait:.12},mushkil:{name:'Mushkil',skill:.86,help:.2,wait:.06}};
const NAMES=['Shaheen','Toofan','Bijli','Cheetah','Baaz'];
let opt={paint:0,level:'asaan',sound:true,cam:0,best:0};
try{Object.assign(opt,JSON.parse(localStorage.getItem('neeli-jheel')||'{}'))}catch{}
if(!LEVELS[opt.level])opt.level='asaan';if(!PAINTS[opt.paint])opt.paint=0;
const save=()=>{try{localStorage.setItem('neeli-jheel',JSON.stringify(opt))}catch{}};

// ---------- state ----------
let mode='load',back='menu',clock=0,count=0,lapAt=0,lastLap=0,T0=0,shake=0,msgT=0,wrongT=0,orbit=0,doneAt=0;
const me={},rivals=[],bits=[]; // bits = sparks and smoke
const GEAR=[0,3.3,2.32,1.73,1.36,1.12,.94],RPM=114.8,RED=8200;
const gapTo=(a,b)=>mod(a-b+T.len/2,T.len)-T.len/2; // signed distance along the lap

function reset(){
  const L=LEVELS[opt.level],slot=i=>({tot:-(9+i*8.5),d:i%2?-2.35:2.35});
  rivals.length=0;const cols=PAINTS.map((p,i)=>i).filter(i=>i!==opt.paint);
  for(let i=0;i<5;i++)rivals.push({...slot(i),v:0,vd:0,a:0,yaw:0,spin:0,brake:0,name:NAMES[i],paint:PAINTS[cols[i%5]][1],css:PAINTS[cols[i%5]][2],skill:L.skill*(1.035-i*.022),bias:[-.9,.8,-.3,1.2,.3][i],push:1,hit:0,roll:0,pitch:0,end:0});
  const p=slot(5),f=fr(p.tot);
  Object.assign(me,{tot:p.tot,s:mod(p.tot,T.len),d:p.d,x:f.x+f.rx*p.d,z:f.z+f.rz*p.d,psi:f.psi,vx:0,vz:0,vf:0,vl:0,w:0,st:0,gas:0,gear:1,rpm:1100,man:false,shift:0,spin:0,brake:0,slip:0,roll:0,pitch:0,hand:0,end:0,a:0,rev:false,skill:.8,push:1,bias:0,vd:0,v:0,auto:false});
  bits.length=0;skid.n=skid.at=0;clock=0;lapAt=0;lastLap=0;shake=0;wrongT=0;cam.yaw=me.psi;cam.ready=false;
}

// ---------- the player's car ----------
const input={steer:0,gas:0,brake:0,hand:0};
function drive(dt){
  const f=fr(me.s),L=LEVELS[opt.level],fx=sin(me.psi),fz=-cos(me.psi),rx=-fz,rz=fx;
  let vf=me.vx*fx+me.vz*fz,vl=me.vx*rx+me.vz*rz;const sp=abs(vf),wasV=vf;
  me.gas+=(input.gas-me.gas)*min(1,dt*10);me.brake=input.brake;me.hand=input.hand;
  me.st+=(input.steer-me.st)*min(1,dt*(abs(input.steer)>abs(me.st)?7:10));
  // gearbox
  const at=g=>max(1000,sp*GEAR[g]*RPM);me.shift=max(0,me.shift-dt);
  if(!me.man&&me.shift<=0){if(at(me.gear)>7700&&me.gear<6&&me.gas>.2){me.gear++;me.shift=.16}else if(me.gear>1&&at(me.gear-1)<(me.brake?6800:5200)){me.gear--;me.shift=.08}}
  const rt=max(at(me.gear),sp<9?1000+me.gas*4600:0);me.rpm+=(min(rt,RED+100)-me.rpm)*min(1,dt*14);
  // forward force
  let a=0;const q=me.rpm/RED,torque=clamp(.72+.62*q-.42*q*q*q,0,1)*(me.rpm>RED?0:1);
  me.rev=false;
  if(me.gas>.02&&!me.shift)a+=11.2*torque*GEAR[me.gear]/3.3*me.gas+(sp<14?1.6*me.gas:0);
  if(me.brake){if(vf>.6)a-=15*me.brake;else{me.rev=true;a-=vf>-9?6:0}}else if(me.gas<.05)a-=sign(vf)*1.5*min(1,sp);
  if(me.hand&&sp>.3)a-=sign(vf)*4.5;
  a-=sign(vf)*(.25+.00063*vf*vf)*min(1,sp)+9.8*f.sl*cos(me.psi-f.psi)*(sp>.4||me.gas?1:0);
  vf+=a*dt;if(!me.gas&&!me.brake&&abs(vf)<.12)vf=0;
  // tyres: sideways speed is scrubbed off, but only as fast as they grip
  const mu=me.hand?6:15,want=-vl*13*dt,got=clamp(want,-mu*dt,mu*dt);vl+=got;me.slip=me.slip*.86+.14*min(1,abs(vl)/6+(abs(want)>mu*dt*1.2?.25:0));
  let wt=me.st*min(sp*.23,1.2*15/max(sp,3))*(me.hand?1.35:1)*sign(vf||1);
  const off=wrapA(f.psi-me.psi),along=cos(off)>0?1:0; // steering help follows the bend for you
  if(along&&!me.hand)wt+=L.help*(vf*fr(me.s+vf*.12).k+off*1.6*(1-abs(me.st)*.8))*min(1,sp/12);
  me.w+=(wt-me.w)*min(1,dt*9);
  me.vx=fx*vf+rx*vl;me.vz=fz*vf+rz*vl;me.psi+=me.w*dt;me.x+=me.vx*dt;me.z+=me.vz*dt;
  // body movement
  const lat=me.w*vf;me.a+=((vf-wasV)/dt-me.a)*min(1,dt*8);me.roll+=(clamp(-lat*.0042,-.06,.06)-me.roll)*min(1,dt*7);me.pitch+=(clamp(me.a*.0032,-.045,.035)-me.pitch)*min(1,dt*7);
  me.vf=vf;me.vl=vl;me.v=hypot(vf,vl);me.spin+=vf*dt/.345*(me.hand?0:1);
  place(dt);
}
// where the car is along the road, and the guard rails
function place(dt){
  let f=fr(me.s),ds=(me.x-f.x)*f.tx+(me.z-f.z)*f.tz;me.s=mod(me.s+ds,T.len);me.tot+=ds;f=fr(me.s);
  me.d=(me.x-f.x)*f.rx+(me.z-f.z)*f.rz;
  const off=wrapA(me.psi-f.psi),lim=RAIL-.06-(WID/2*abs(cos(off))+LEN*.47*abs(sin(off))),side=sign(me.d);
  if(abs(me.d)>lim){
    const e=lim*side-me.d;me.x+=f.rx*e;me.z+=f.rz*e;me.d=lim*side;
    const vn=(me.vx*f.rx+me.vz*f.rz)*side,vt=me.vx*f.tx+me.vz*f.tz;
    if(vn>0){
      const nt=vt*(1-min(.32,vn*.026))-sign(vt)*min(abs(vt),3.2*dt),nn=-vn*.22*side;
      me.vx=f.tx*nt+f.rx*nn;me.vz=f.tz*nt+f.rz*nn;
      me.psi-=off*min(1,.10+vn*.05+dt*5)*(cos(off)>0?1:0);me.w*=.6;
      if(abs(vt)>7){sparks(me.x+f.rx*side*1,me.z+f.rz*side*1,f,vt,min(9,1+vn*2)|0)}
      if(vn>1.4){shake=max(shake,min(.5,vn*.055));thump(min(1,vn/8))}
    }
  }
}
function sparks(x,z,f,vt,n){for(let i=0;i<n&&bits.length<150;i++)bits.push({k:1,x:x+rr(-.3,.3),y:f.y+rr(.35,.75),z:z+rr(-.3,.3),vx:f.tx*vt*rr(.3,.8)+rr(-2,2),vy:rr(.5,3.6),vz:f.tz*vt*rr(.3,.8)+rr(-2,2),t:rr(.2,.55),s:rr(.02,.055)})}

// ---------- rivals ----------
function think(q,dt,all){
  const s=q.tot,i=floor(mod(s+q.v*.12,T.len)/T.ds)%T.N,j=floor(mod(s+q.v*.75+5,T.len)/T.ds)%T.N;
  let vt=T.vp[i]*q.skill*q.push,want=clamp(T.kw[j]*400,-2.7,2.7)+q.bias;
  for(const o of all){if(o===q)continue;const g=gapTo(o.tot,s);
    if(g>0&&g<9+q.v*.4&&abs(o.d-q.d)<2.35){let side=q.d<o.d?-1:1;if(abs(o.d+side*2.6)>4.4)side=-side;want=o.d+side*2.6;if(g<7.5&&abs(o.d-q.d)<2)vt=min(vt,o.v-.4)}
    else if(abs(g)<5&&abs(want-o.d)<2.4)want=o.d+(q.d<o.d?-2.5:2.5)}
  want=clamp(want,-4.25,4.25);
  q.vd+=(clamp((want-q.d)*1.4,-3.3,3.3)*min(1,q.v/9)-q.vd)*min(1,dt*4);q.d=clamp(q.d+q.vd*dt,-4.75,4.75);
  const a=clamp((vt-q.v)*2.3,-13,10.4*(1-pow(clamp(q.v/77),1.5)));q.brake=a<-3?1:0;q.a+=(a-q.a)*min(1,dt*8);q.v=max(0,q.v+a*dt);
  const f=fr(s);q.tot+=q.v*dt/(1-f.k*q.d);q.spin+=q.v*dt/.345;q.yaw=atan2(q.vd,max(q.v,5));
  q.roll+=(clamp(-f.k*q.v*q.v*.004,-.05,.05)-q.roll)*min(1,dt*6);q.pitch=clamp(q.a*.003,-.04,.03);
}
function bump(dt){
  for(const q of rivals){
    const g=gapTo(q.tot,me.tot),e=q.d-me.d;if(abs(g)>LEN||abs(e)>WID)continue;
    const f=fr(me.s),pg=LEN-abs(g),pe=WID-abs(e),vt=me.vx*f.tx+me.vz*f.tz,vn=me.vx*f.rx+me.vz*f.rz;let hit=0;
    if(pe<pg*.55){const sd=sign(e)||1,m=(pe+.02)*.5;me.x-=f.rx*sd*m;me.z-=f.rz*sd*m;q.d=clamp(q.d+sd*m,-4.75,4.75);const rel=(vn-q.vd)*sd;hit=max(0,rel);if(rel>0){me.vx-=f.rx*sd*rel*.7;me.vz-=f.rz*sd*rel*.7;q.vd+=sd*(rel*.6+.4)}}
    else{const sd=sign(g)||1,rel=(vt-q.v)*sd;hit=max(0,rel);me.x-=f.tx*sd*pg*.5;me.z-=f.tz*sd*pg*.5;q.tot+=sd*pg*.5;if(rel>0){me.vx-=f.tx*sd*rel*.62;me.vz-=f.tz*sd*rel*.62;q.v=max(0,q.v+sd*rel*.5)}}
    if(hit>1.2&&clock>q.hit){q.hit=clock+.3;thump(min(1,hit/9));shake=max(shake,min(.4,hit*.035));sparks((me.x+f.x+f.rx*q.d)/2,(me.z+f.z+f.rz*q.d)/2,f,vt,5)}
  }
  for(let i=0;i<5;i++)for(let j=i+1;j<5;j++){const a=rivals[i],b=rivals[j],g=gapTo(b.tot,a.tot),e=b.d-a.d;if(abs(g)<LEN&&abs(e)<WID){const m=(WID-abs(e))*.5,s=sign(e)||1;a.d=clamp(a.d-s*m,-4.75,4.75);b.d=clamp(b.d+s*m,-4.75,4.75);if(abs(e)<1){if(g>0)a.v=min(a.v,b.v);else b.v=min(b.v,a.v)}}}
}
function takeOver(){ // after the flag the computer drives your car
  me.auto=true;me.v=hypot(me.vx,me.vz);me.yaw=0;
}

// ---------- race ----------
const ranked=()=>[me,...rivals].sort((a,b)=>(b.end?1e7-b.end:b.tot)-(a.end?1e7-a.end:a.tot));
const mmss=t=>{const m=floor(t/60),s=t-m*60;return m+':'+(s<10?'0':'')+s.toFixed(1)};
function say(t,d=1.2){$('msg').textContent=t;msgT=d}
function startRace(){
  audioOn();reset();mode='count';count=3.6;show();say('');document.activeElement?.blur();
}
function finish(){
  me.end=clock;mode='done';doneAt=0;takeOver();
  const order=ranked(),pos=order.indexOf(me)+1,total=LAPS*T.len;
  if(!opt.best||clock<opt.best){opt.best=clock;$('rec').hidden=false}else $('rec').hidden=true;save();
  $('head').textContent=pos===1?'Pehli position!':pos===2?'Doosri position':pos===3?'Teesri position':pos+' number par aaye';
  $('table').replaceChildren(...order.map((q,i)=>{const tr=document.createElement('tr');if(q===me)tr.className='me';
    const t=q.end||clock*total/max(q.tot,total*.2);[i+1,q===me?'Tum':q.name,mmss(t)].forEach(v=>{const td=document.createElement('td');td.textContent=v;tr.append(td)});return tr}));
  $('bestT').textContent='Best time: '+mmss(opt.best);
  say(pos===1?'Jeet gaye!':'Race khatam',1.6);if(pos<4)chime(pos===1);
}
function step(dt){
  T0+=dt;if(msgT>0&&(msgT-=dt)<=0)$('msg').textContent='';shake=max(0,shake-dt*1.1);
  if(mode==='count'){
    const a=ceil(count);count-=dt;const b=ceil(count);if(b<a&&b>0&&b<4){say(String(b),1);beep(520,.13)}
    me.gas+=(input.gas-me.gas)*min(1,dt*8);me.rpm+=((1100+me.gas*5200)-me.rpm)*min(1,dt*6);
    if(count<=0){mode='race';say('Chalo!',.9);beep(1040,.4)}
  }else if(mode==='race'||mode==='done'){
    clock+=dt;const all=[me,...rivals],lead=me.tot;
    for(const q of rivals){const g=q.tot-lead;q.push+=((g>30?1-LEVELS[opt.level].wait*smooth(30,140,g):g<-30?1+.10*smooth(30,150,-g):1)-q.push)*min(1,dt);if(mode==='done'||q.end)q.push=min(q.push,.8);think(q,dt,all);if(!q.end&&q.tot>=LAPS*T.len)q.end=clock}
    if(me.auto){me.push=.62;think(me,dt,all);me.s=mod(me.tot,T.len);const f=fr(me.s);me.x=f.x+f.rx*me.d;me.z=f.z+f.rz*me.d;me.psi=f.psi+me.yaw;me.vx=f.tx*me.v;me.vz=f.tz*me.v;me.vf=me.v;me.slip=0;me.st=clamp(f.k*30,-1,1);me.gas=.3;me.rpm=2600+me.v*60;me.gear=4}
    else{const lap=floor(me.tot/T.len);drive(dt);bump(dt);const now=floor(me.tot/T.len);
      if(now>lap&&now>0&&now>lastLap){lastLap=now;lapAt=clock;if(now>=LAPS)finish();else say(now===LAPS-1?'Aakhri lap!':'Lap '+(now+1),1.4)}
      const f=fr(me.s),vt=me.vx*f.tx+me.vz*f.tz;wrongT=vt<-4?wrongT+dt:0;if(wrongT>1)say('Ulta ja rahe ho!',.4)}
    if(mode==='done'){doneAt+=dt;if(doneAt>1.7&&$('end').hidden)show()}
    effects(dt);
  }
}
function effects(dt){
  // smoke and black marks when the tyres slide
  const f=fr(me.s),c=cos(me.psi),s=sin(me.psi),w=k=>[me.x+c*k*.83-s*1.28,me.z+s*k*.83+c*1.28],slide=!me.auto&&(me.slip>.32&&me.v>7);
  for(const k of[-1,1]){const p=w(k),y=f.y+f.b*me.d+.02;
    if(slide){const o=me['p'+k];if(o&&hypot(p[0]-o[0],p[1]-o[1])>.35){const nx=c*.12,nz=s*.12,a=min(.62,me.slip*.75),i=skid.at*16;skid.d.set([o[0]-nx,o[2],o[1]-nz,o[3],o[0]+nx,o[2],o[1]+nz,o[3],p[0]-nx,y,p[1]-nz,a,p[0]+nx,y,p[1]+nz,a],i);skid.at=(skid.at+1)%SK;skid.n=min(SK,skid.n+1);skid.dirty=true;me['p'+k]=[p[0],p[1],y,a]}else if(!o)me['p'+k]=[p[0],p[1],y,0];
      if(bits.length<130&&rnd()<dt*34*me.slip)bits.push({k:0,x:p[0],y:y+.15,z:p[1],vx:me.vx*.25+rr(-.6,.6),vy:rr(.4,1.1),vz:me.vz*.25+rr(-.6,.6),t:rr(.6,1.1),s:.3,o:min(.30,me.slip*.35)})}
    else me['p'+k]=null}
  for(let i=bits.length-1;i>=0;i--){const b=bits[i];b.t-=dt;if(b.t<=0){bits.splice(i,1);continue}b.x+=b.vx*dt;b.y+=b.vy*dt;b.z+=b.vz*dt;if(b.k){b.vy-=9.8*dt;if(b.y<f.y+.03){b.y=f.y+.03;b.vy*=-.4}}else b.s+=dt*1.7}
}

// ---------- pictures: camera and cars ----------
const cam={yaw:0,e:[0,0,0],f:[0,0,1],roll:0,fov:.85,ready:false,k:0};
function pose(q,mine){
  const f=fr(mine?me.s:q.tot),d=q.d,off=mine?wrapA(me.psi-f.psi):q.yaw,p=f.psi+off,c=cos(p),s=sin(p),x=mine?me.x:f.x+f.rx*d,z=mine?me.z:f.z+f.rz*d;
  const fy=f.sl*cos(off)+f.b*sin(off),ry=f.b*cos(off)-f.sl*sin(off),F=[s,fy,-c],Q=[c,ry,s],U=[Q[1]*F[2]-Q[2]*F[1],Q[2]*F[0]-Q[0]*F[2],Q[0]*F[1]-Q[1]*F[0]].map(v=>v);
  const g=zone(mine?me.s:q.tot).gallery;
  return{m:M4.basis(Q,U,F,[x,f.y+f.b*d,z]),paint:mine?PAINTS[opt.paint][1]:q.paint,brake:mine?(me.auto?0:max(me.brake,me.hand*.6)):q.brake,open:1-.62*g,spin:q.spin,steer:mine?me.st*.38*clamp(1.2-me.v/60,.25,1):clamp(f.k*8+q.yaw,-.3,.3),tilt:[q.roll,q.pitch,mine?sin(T0*31)*.0016*min(1,me.v/20):0],side:[f.rx,f.rz],p:[x,f.y+f.b*d,z],F,Q};
}
function aim(dt,P){
  const port=cv.clientHeight>cv.clientWidth,f=fr(me.s);let e,l,fov,roll=0;
  if(mode==='menu'||mode==='done'&&doneAt>1.7){
    orbit+=dt*.16;const a=me.psi+2.5+orbit*(mode==='menu'?1:.9),r=port?7.2:5.4;
    // keep the car clear of the menu panel
    const cx=P.p[0],cz=P.p[2],h=1.05+.45*sin(orbit*.7);e=[cx+sin(a)*r,P.p[1]+h,cz-cos(a)*r];
    const fx=cx-e[0],fz=cz-e[2],n=hypot(fx,fz),sx=port?0:-.21*n,sy=port?-.95:0;l=[cx+(-fz/n)*sx,P.p[1]+.55+sy,cz+(fx/n)*sx];fov=port?.95:.72;cam.ready=false;
  }else{
    const va=me.v>5&&me.vf>0?atan2(me.vx,-me.vz):me.psi,want=me.psi+wrapA(va-me.psi)*.45+(me.rev?0:0);
    if(!cam.ready){cam.yaw=want;cam.ready=true}cam.yaw+=wrapA(want-cam.yaw)*(1-exp(-dt*7.5));
    const k=me.v,s=sin(cam.yaw),c=-cos(cam.yaw);
    if(opt.cam===2){const F=P.F,U=[0,1,0];e=[0,1,2].map(i=>P.p[i]+F[i]*.55+U[i]*1.17);l=[e[0]+F[0]*8,e[1]+F[1]*8-.55,e[2]+F[2]*8];fov=1.02+k*.0016;roll=me.roll*-.6}
    else{const far=opt.cam===1,r=(far?8.6:6.3)+k*.012-clamp(me.a*.03,-.35,.3),h=far?2.7:1.72;e=[P.p[0]-s*r,P.p[1]+h-f.sl*r*.6,P.p[2]-c*r];l=[P.p[0]+s*7,P.p[1]+(far?.9:.98)+f.sl*7,P.p[2]+c*7];fov=.80+k*.0036;roll=clamp(me.w*.012,-.02,.02)}
    if(port)fov=min(1.45,fov*1.5);
  }
  if(shake>0){const q=shake*.16;e=e.map(v=>v+rr(-q,q))}
  const g=[l[0]-e[0],l[1]-e[1],l[2]-e[2]],n=hypot(...g);cam.e=e;cam.f=g.map(v=>v/n);cam.fov=fov;cam.roll=roll;
}
function draw(dt){
  const P=pose(me,true);aim(dt,P);const cars=[P,...rivals.map(q=>pose(q))];
  sprites.length=0;const E=cam.e;
  for(const L of lamps){const x=L[0]-E[0],z=L[2]-E[2],q=hypot(x,z);if(q<260&&x*cam.f[0]+z*cam.f[2]>0)sprites.push([...L,.75+q*.006,1,.74,.42,.42*smooth(260,160,q)])}
  for(const c of cars)for(const k of[-1,1]){const at=(x,y,z)=>[0,1,2].map(i=>c.p[i]+c.Q[i]*x+c.F[i]*z+(i===1?y:0));
    sprites.push([...at(k*.67,.69,-2.32),.30+c.brake*.34,1,.10,.06,.22+c.brake*.75]);if(c!==P||opt.cam!==2)sprites.push([...at(k*.6,.42,2.42),.5,1,.95,.85,.55])}
  for(const b of bits)sprites.push(b.k?[b.x,b.y,b.z,b.s,1,.72,.34,min(1,b.t*5)]:[b.x,b.y,b.z,b.s,.70,.72,.74,-b.o*min(1,b.t*1.6)]);
  const v=mode==='race'||mode==='done'?me.v:0;
  render(cam,cars,T0,{smear:v/60*.95,blur:opt.cam===2?.05*clamp((v-15)/45):.052*clamp((v-18)/45),chunk:floor(mod(me.s-14,T.len)/T.len*CHUNKS),flash:0});
}

// ---------- dials ----------
let mapPic,mapK;
function makeMap(){
  const D=min(devicePixelRatio||1,2);mapK=.40*D;const S2=round(1240*mapK),c=document.createElement('canvas');c.width=c.height=S2;const g=c.getContext('2d');g.translate(S2/2,S2/2);g.scale(mapK,mapK);
  g.beginPath();for(let i=0;i<T.N;i+=4)g.lineTo(T.x[i],T.z[i]);g.closePath();g.fillStyle='rgba(38,140,142,.78)';g.fill();
  g.lineJoin='round';g.strokeStyle='rgba(12,18,20,.9)';g.lineWidth=22;g.stroke();g.strokeStyle='#f3f1ea';g.lineWidth=12;g.stroke();
  const f=fr(0);g.strokeStyle='#ff5b35';g.lineWidth=9;g.beginPath();g.moveTo(f.x-f.rx*15,f.z-f.rz*15);g.lineTo(f.x+f.rx*15,f.z+f.rz*15);g.stroke();mapPic=c;
}
function fit(c){const D=min(devicePixelRatio||1,2),w=round(c.clientWidth*D),h=round(c.clientHeight*D);if(c.width!==w||c.height!==h){c.width=w;c.height=h}return[c.getContext('2d'),w,h,D]}
function drawMap(){
  const c=$('map');if(!c.clientWidth)return;const[g,w,h,D]=fit(c),k=mapK;g.clearRect(0,0,w,h);g.save();g.beginPath();g.arc(w/2,h/2,w/2-D,0,TAU);g.fillStyle='rgba(18,26,28,.72)';g.fill();g.clip();
  g.translate(w/2,h*.6);g.rotate(-me.psi);g.drawImage(mapPic,-mapPic.width/2-me.x*k,-mapPic.height/2-me.z*k);
  for(const q of rivals){const f=fr(q.tot);g.beginPath();g.arc((f.x+f.rx*q.d-me.x)*k,(f.z+f.rz*q.d-me.z)*k,3.6*D,0,TAU);g.fillStyle=q.css;g.fill();g.lineWidth=1.3*D;g.strokeStyle='#fff';g.stroke()}
  g.restore();g.save();g.translate(w/2,h*.6);g.beginPath();g.moveTo(0,-7*D);g.lineTo(5*D,6*D);g.lineTo(0,3*D);g.lineTo(-5*D,6*D);g.closePath();g.fillStyle='#ff5b35';g.fill();g.lineWidth=1.5*D;g.strokeStyle='#fff';g.stroke();g.restore();
  g.beginPath();g.arc(w/2,h/2,w/2-D,0,TAU);g.lineWidth=1.4*D;g.strokeStyle='rgba(255,255,255,.55)';g.stroke();
}
function drawDial(){
  const c=$('dial');if(!c.clientWidth)return;const[g,w,h]=fit(c),r=w*.45,u=w/132,a0=PI*.78,a1=PI*2.22,A=v=>lerp(a0,a1,v/9000);
  g.clearRect(0,0,w,h);g.save();g.translate(w/2,h/2);g.beginPath();g.arc(0,0,r+4*u,0,TAU);g.fillStyle='rgba(14,20,23,.50)';g.fill();g.lineCap='butt';
  g.lineWidth=5*u;g.strokeStyle='rgba(255,255,255,.20)';g.beginPath();g.arc(0,0,r-3*u,a0,A(7600));g.stroke();g.strokeStyle='rgba(255,91,53,.65)';g.beginPath();g.arc(0,0,r-3*u,A(7600),a1);g.stroke();
  g.strokeStyle=me.rpm>7500?'#ff5b35':'#f6f4ee';g.beginPath();g.arc(0,0,r-3*u,a0,A(clamp(me.rpm,0,8900)));g.stroke();
  g.fillStyle='rgba(246,244,238,.85)';g.font=`600 ${9.5*u}px "Saira Semi Condensed",sans-serif`;g.textAlign='center';g.textBaseline='middle';
  for(let i=0;i<=9;i++){const a=A(i*1000);g.fillText(i,cos(a)*(r-14*u),sin(a)*(r-14*u))}
  g.fillStyle='#fff';g.font=`700 ${35*u}px "Saira Semi Condensed",sans-serif`;g.fillText(round(me.v*3.6),0,5*u);
  g.font=`500 ${10*u}px "Saira Semi Condensed",sans-serif`;g.fillStyle='rgba(246,244,238,.8)';g.fillText('km/h',0,25*u);
  g.fillStyle='#ff7a55';g.font=`700 ${17*u}px "Saira Semi Condensed",sans-serif`;g.fillText(me.rev?'R':(me.man?'M':'')+me.gear,0,-21*u);g.restore();
}
let hudN=0;
function hud(){
  if(++hudN%2===0)drawMap();else drawDial();
  if(hudN%4)return;
  const p=ranked().indexOf(me)+1;if($('pos').textContent!==String(p))$('pos').textContent=p;
  $('lap').textContent='Lap '+clamp(floor(me.tot/T.len)+1,1,LAPS)+'/'+LAPS;$('clock').textContent=mmss(clock);$('prog').style.width=clamp(me.tot/(LAPS*T.len))*100+'%';
  $('wheel').style.transform=`translateX(${me.st*44}px) rotate(${me.st*110}deg)`;
}

// ---------- sound, all made from numbers ----------
let ac,snd;
function audioOn(){
  if(!opt.sound)return;try{if(!ac)makeSound();ac.resume()}catch{ac=null}
}
function makeSound(){
  ac=new(window.AudioContext||window.webkitAudioContext)();const sr=ac.sampleRate,master=ac.createGain();master.gain.value=.8;
  const comp=ac.createDynamicsCompressor();master.connect(comp).connect(ac.destination);
  // eight cylinders firing at 3000 rpm, looped
  const n=round(sr*.48),b=ac.createBuffer(1,n,sr),d=b.getChannelData(0),amp=[1,.8,.93,.76,1,.85,.9,.79];
  for(let cy=0;cy<12;cy++)for(let c=0;c<8;c++){const i0=round((cy+c/8+rr(-.008,.008))*.04*sr),A=amp[c]*rr(.88,1.08),m=round(sr*.045);
    for(let j=0;j<m;j++){const t=j/sr,e=exp(-t*88);d[(i0+j+n)%n]+=A*e*(sin(TAU*92*t)+.62*sin(TAU*203*t+.4)+.34*sin(TAU*410*t+1)+.16*sin(TAU*860*t))+A*(rnd()-.5)*.55*exp(-t*240)}}
  let pk=0;for(const v of d)pk=max(pk,abs(v));for(let i=0;i<n;i++)d[i]=Math.tanh(d[i]/pk*2.1);
  const nb=ac.createBuffer(1,sr*2,sr),nd=nb.getChannelData(0);for(let i=0;i<nd.length;i++)nd[i]=rnd()*2-1;
  const loop=(buf,type,freq,Q)=>{const s=ac.createBufferSource(),f=ac.createBiquadFilter(),g=ac.createGain();s.buffer=buf;s.loop=true;f.type=type;f.frequency.value=freq;f.Q.value=Q;g.gain.value=0;s.connect(f).connect(g).connect(master);s.start();return{s,f,g}};
  snd={master,nb,eng:loop(b,'lowpass',1200,.8),other:loop(b,'lowpass',900,.6),wind:loop(nb,'bandpass',700,.5),tyre:loop(nb,'bandpass',1050,7)};
}
function sounds(){
  if(!ac||!snd)return;const t=ac.currentTime,on=opt.sound&&(mode==='race'||mode==='count'||mode==='done'),set=(p,v)=>p.setTargetAtTime(v,t,.05);
  set(snd.eng.s.playbackRate,clamp(me.rpm/3000,.3,3));set(snd.eng.f.frequency,700+me.gas*2600+me.rpm*.28);set(snd.eng.g.gain,on?(.12+.20*me.gas)*(mode==='done'?.5:1):0);
  let best=1e9,bq=null;for(const q of rivals){const g=abs(gapTo(q.tot,me.tot));if(g<best){best=g;bq=q}}
  set(snd.other.s.playbackRate,bq?clamp(.7+(bq.v%19)/19*1.1+bq.v/90,.4,3):1);set(snd.other.g.gain,on&&bq?.13/(1+best*best*.006):0);
  set(snd.wind.g.gain,on?min(.16,me.v*me.v*.000035):0);set(snd.wind.f.frequency,420+me.v*14);
  set(snd.tyre.g.gain,on&&me.slip>.25&&me.v>6?min(.22,(me.slip-.2)*.34):0);set(snd.tyre.f.frequency,850+me.v*8);
}
function beep(f,d,type='triangle',v=.22){if(!ac||!opt.sound)return;const o=ac.createOscillator(),g=ac.createGain(),t=ac.currentTime;o.type=type;o.frequency.value=f;g.gain.setValueAtTime(v,t);g.gain.exponentialRampToValueAtTime(.001,t+d);o.connect(g).connect(snd.master);o.start(t);o.stop(t+d)}
function chime(win){(win?[523,659,784,1046]:[523,659]).forEach((f,i)=>setTimeout(()=>beep(f,.45),i*130))}
function thump(k){if(!ac||!opt.sound)return;const s=ac.createBufferSource(),f=ac.createBiquadFilter(),g=ac.createGain(),t=ac.currentTime;s.buffer=snd.nb;f.type='lowpass';f.frequency.setValueAtTime(1800,t);f.frequency.exponentialRampToValueAtTime(120,t+.25);g.gain.setValueAtTime(.55*k+.1,t);g.gain.exponentialRampToValueAtTime(.001,t+.32);s.connect(f).connect(g).connect(snd.master);s.start(t,rnd());s.stop(t+.35)}

// ---------- controls ----------
const keys=new Set(),touch={steer:0,gas:0,brake:0,hand:0};
const K={ArrowLeft:'l',a:'l',ArrowRight:'r',d:'r',ArrowUp:'g',w:'g',ArrowDown:'b',s:'b',' ':'h'};
const kn=e=>e.key.length===1?e.key.toLowerCase():e.key;
function readInput(){
  const k=c=>keys.has(c)?1:0;input.steer=clamp(touch.steer+k('r')-k('l'),-1,1);input.gas=max(touch.gas,k('g'));input.brake=max(touch.brake,k('b'));input.hand=max(touch.hand,k('h'));
}
addEventListener('keydown',e=>{const k=kn(e);if(K[k]){keys.add(K[k]);if(mode==='race'||mode==='count')e.preventDefault()}
  if(e.repeat)return;if(k==='c')nextCam();if(k==='m')toggleSound();if(k==='p'||k==='Escape')pause();if(k==='e')gear(1);if(k==='q')gear(-1)});
addEventListener('keyup',e=>keys.delete(K[kn(e)]));
const letGo=()=>{keys.clear();for(const k in touch)touch[k]=0;document.querySelectorAll('.on').forEach(b=>b.classList.remove('on'))};
addEventListener('blur',letGo);addEventListener('contextmenu',e=>e.preventDefault());
for(const[id,k]of[['gas','gas'],['brk','brake'],['hb','hand']]){const b=$(id);let who=null;
  b.addEventListener('pointerdown',e=>{e.preventDefault();who=e.pointerId;try{b.setPointerCapture(who)}catch{}touch[k]=1;b.classList.add('on')});
  for(const n of['pointerup','pointercancel','lostpointercapture'])b.addEventListener(n,e=>{if(e.pointerId===who){who=null;touch[k]=0;b.classList.remove('on')}})}
{ // steering: press left or right on the pad, or slide a thumb anywhere on the left side
  const z=$('zone');let who=null,x0=0;
  const mv=e=>{if(e.pointerId===who)touch.steer=clamp((e.clientX-x0)/62,-1,1)};
  z.addEventListener('pointerdown',e=>{if(who!==null)return;e.preventDefault();who=e.pointerId;try{z.setPointerCapture(who)}catch{}const r=$('steer').getBoundingClientRect(),inPad=e.clientX>r.left&&e.clientX<r.right&&e.clientY>r.top-20;x0=inPad?r.left+r.width/2:e.clientX;mv(e);$('steer').classList.add('on')});
  z.addEventListener('pointermove',mv);for(const n of['pointerup','pointercancel','lostpointercapture'])z.addEventListener(n,e=>{if(e.pointerId===who){who=null;touch.steer=0;$('steer').classList.remove('on')}})
}
function gear(d){if(!me.man){me.man=true;$('gears').hidden=false}const g=clamp(me.gear+d,1,6);if(g!==me.gear&&!(d<0&&me.v*GEAR[g]*RPM>RED+500)){me.gear=g;me.shift=.12}}
$('gu').onclick=()=>gear(1);$('gd').onclick=()=>gear(-1);
$('dial').onclick=()=>{me.man=!me.man;$('gears').hidden=!me.man;say(me.man?'Gear: khud badlo':'Gear: automatic',1)};
function nextCam(){opt.cam=(opt.cam+1)%3;save()}
function toggleSound(){opt.sound=!opt.sound;save();if(opt.sound)audioOn();$('snd').classList.toggle('off',!opt.sound);$('snd').setAttribute('aria-label','Awaaz '+(opt.sound?'band karo':'chalao'))}
function pause(){if(mode==='race'||mode==='count'){back=mode;mode='pause';letGo();show()}else if(mode==='pause'){mode=back;show()}}
async function full(){try{if(document.fullscreenElement)await document.exitFullscreen();else{await document.documentElement.requestFullscreen({navigationUI:'hide'});await screen.orientation?.lock?.('landscape')}}catch{}}
$('cam').onclick=nextCam;$('snd').onclick=toggleSound;$('pse').onclick=pause;$('fs').onclick=full;
$('go').onclick=startRace;$('again').onclick=startRace;$('redo').onclick=startRace;$('cont').onclick=pause;
for(const i of['home','home2'])$(i).onclick=()=>{mode='menu';reset();show()};
// on the game's own website: a button that sends the link to a friend
if(window===top&&(navigator.share||navigator.clipboard)){
  const b=document.createElement('button'),url=location.origin+location.pathname;b.textContent='Dost ko bhejo';
  b.onclick=async()=>{try{if(navigator.share)await navigator.share({title:document.title,text:'Mera best time '+mmss(opt.best)+' hai. Mujhe hara kar dikhao!',url});else{await navigator.clipboard.writeText(url);b.textContent='Link copy ho gaya'}}catch{}};
  document.querySelector('claude-share').replaceWith(b);
}
document.addEventListener('visibilitychange',()=>{if(document.hidden){if(mode==='race'||mode==='count')pause();ac?.suspend?.()}else if(opt.sound)ac?.resume?.()});

function show(){
  const play=mode==='race'||mode==='count'||mode==='pause'||mode==='done'&&doneAt<=1.7;
  $('hud').hidden=!play||mode==='pause';$('menu').hidden=mode!=='menu';$('stop').hidden=mode!=='pause';$('end').hidden=!(mode==='done'&&doneAt>1.7);$('gears').hidden=!me.man;
}
function menuUI(){
  $('paints').replaceChildren(...PAINTS.map((p,i)=>{const b=document.createElement('button');b.style.setProperty('--c',p[2]);b.setAttribute('aria-label',p[0]);b.setAttribute('aria-pressed',i===opt.paint);b.onclick=()=>{opt.paint=i;save();reset();menuUI()};return b}));
  $('levels').replaceChildren(...Object.entries(LEVELS).map(([k,v])=>{const b=document.createElement('button');b.textContent=v.name;b.setAttribute('aria-pressed',k===opt.level);b.onclick=()=>{opt.level=k;save();reset();menuUI()};return b}));
}

// ---------- main loop; picture size follows what the phone can manage ----------
let was=0,slow=0,frames=0,fpsT=0,fps=60,calm=0,ceil_=0;
function tune(ms){
  frames++;fpsT+=ms;if(fpsT<700)return;fps=frames*1000/fpsT;frames=0;fpsT=0;$('fps').textContent=round(fps)+' FPS';
  if(document.hidden||mode==='pause')return;
  if(fps<48){calm=0;if(++slow>1){slow=0;ceil_=R.scale*.97;if(R.scale>.62)R.scale=max(.6,R.scale*(fps<30?.78:.88));else R.full=false}}
  else{slow=0;if(fps>57&&++calm>7&&R.scale*1.08<min(ceil_||9,min(devicePixelRatio||1,1.6))){calm=0;R.scale*=1.08}}
}
function frame(now){
  requestAnimationFrame(frame);const ms=min(250,now-was);was=now;if(mode==='load')return;
  let dt=min(.1,ms/1000);readInput();
  if(mode!=='pause'){const n=max(1,ceil(dt/.0125));for(let i=0;i<n;i++)step(dt/n);draw(dt);if(!$('hud').hidden)hud()}
  sounds();tune(ms);
}
async function boot(){
  if(!gl){$('note').textContent='Is phone ya browser par WebGL2 nahi chalta, is liye game nahi khul sakti.';return}
  try{
    try{await Promise.race([document.fonts.load('700 40px "Saira Semi Condensed"'),new Promise(r=>setTimeout(r,1500))])}catch{}
    await buildAll(p=>{$('bar').style.width=p*100+'%';return new Promise(r=>setTimeout(r,16))});
    makeMap();reset();menuUI();$('snd').classList.toggle('off',!opt.sound);
    R.scale=min(devicePixelRatio||1,1.3);mode='menu';show();$('loading').hidden=true;was=performance.now();
  }catch(e){$('note').textContent='Game load nahi hui: '+String(e.message||e).slice(0,160);console.error(e)}
}
cv.addEventListener('webglcontextlost',e=>{e.preventDefault();location.reload()});
requestAnimationFrame(frame);boot();
