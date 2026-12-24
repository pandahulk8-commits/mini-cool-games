'use strict';
// The place: a closed road around a lake (lake on the left, hills on the right).
// Everything is laid out in road coordinates: s = metres along the lap, d = metres right of the centre line.
const HALF=5.5,RAIL=5.95,WALL=8.35,CHUNKS=48;
const GATE=148;                       // the clock-tower gate, metres after the start line
const GAL=[.452,.500];                // covered gallery, as fractions of a lap
const START=.35;                      // where on the lake the start line sits (angle)
const dent=(t,c,w,a)=>{const d=wrapA(t-c)/w;return a*exp(-d*d)};
const radius=t=>455+56*sin(2*t+.9)+30*sin(3*t+2.2)+13*sin(5*t+.6)+4.5*sin(8*t+1.9)+dent(t,2.05,.18,-50)+dent(t,4.25,.21,54)+dent(t,5.4,.14,-27);
const roadY=t=>10.6+3.4*sin(2*t+1)+2.2*sin(5*t+2)+1*sin(9*t+.4);

// ---------- track tables, one entry about every 2 m ----------
const T={};
function buildTrack(){
  const M=8192,px=[],py=[],pz=[],L=[0];
  for(let i=0;i<=M;i++){const t=START+i/M*TAU,r=radius(t);px.push(r*cos(t));pz.push(-r*sin(t));py.push(roadY(t));if(i)L.push(L[i-1]+hypot(px[i]-px[i-1],pz[i]-pz[i-1]))}
  const len=T.len=L[M],N=T.N=round(len/2),ds=T.ds=len/N,A=()=>new Float32Array(N);
  for(const k of['x','y','z','tx','tz','k','b','sl','kw','vp'])T[k]=A();
  for(let i=0,j=0;i<N;i++){const s=i*ds;while(L[j+1]<s)j++;const f=(s-L[j])/(L[j+1]-L[j]);T.x[i]=lerp(px[j],px[j+1],f);T.y[i]=lerp(py[j],py[j+1],f);T.z[i]=lerp(pz[j],pz[j+1],f)}
  const ps=[];
  for(let i=0;i<N;i++){const a=(i+N-1)%N,b=(i+1)%N,x=T.x[b]-T.x[a],z=T.z[b]-T.z[a],l=hypot(x,z);T.tx[i]=x/l;T.tz[i]=z/l;ps.push(atan2(x,-z));T.sl[i]=(T.y[b]-T.y[a])/(2*ds)}
  const raw=ps.map((p,i)=>wrapA(ps[(i+1)%N]-ps[(i+N-1)%N])/(2*ds));
  const blur=(src,w)=>src.map((_,i)=>{let s=0;for(let j=-w;j<=w;j++)s+=src[(i+j+N)%N];return s/(2*w+1)});
  const k=blur(raw,3),kw=blur(raw,14);
  for(let i=0;i<N;i++){T.k[i]=k[i];T.kw[i]=kw[i];T.b[i]=clamp(-kw[i]*5,-.05,.05)}
  // fastest sensible speed everywhere: limited by the bend, then by braking distance
  for(let i=0;i<N;i++)T.vp[i]=min(72,sqrt(13/max(1e-4,abs(blur1(k,i,2)))));
  for(let p=0;p<2;p++)for(let i=N-1;i>=0;i--)T.vp[i]=min(T.vp[i],sqrt(T.vp[(i+1)%N]**2+2*10*ds));
}
const blur1=(a,i,w)=>{let s=0;for(let j=-w;j<=w;j++)s+=a[(i+j+a.length)%a.length];return s/(2*w+1)};
// the road at distance s: place, direction t, right r, bend k, camber b, slope sl
function fr(s){
  const n=T.N,q=mod(s,T.len)/T.ds,i=floor(q)%n,j=(i+1)%n,t=q-floor(q),L=a=>a[i]+(a[j]-a[i])*t;
  const x=L(T.tx),z=L(T.tz),l=hypot(x,z);
  return{x:L(T.x),y:L(T.y),z:L(T.z),tx:x/l,tz:z/l,rx:-z/l,rz:x/l,k:L(T.k),b:L(T.b),sl:L(T.sl),psi:atan2(x,-z),i};
}
const at=(s,d=0,h=0,turn=0)=>{const f=fr(s),c=cos(turn),q=sin(turn);
  return{o:[f.x+f.rx*d,f.y+f.b*clamp(d,-9,9)+h,f.z+f.rz*d],r:[f.rx*c+f.tx*q,0,f.rz*c+f.tz*q],u:[0,1,0],f:[f.tx*c-f.rx*q,0,f.tz*c-f.rz*q]}};

const span=(p,a,b,e=.012)=>smooth(a-e,a+e,p)*(1-smooth(b-e,b+e,p));
const zone=s=>{const p=mod(s,T.len)/T.len;return{p,village:span(p,.05,.165),cliff:span(p,.405,.56,.02),gallery:span(p,GAL[0],GAL[1],.0014),pine:span(p,.56,.765),gold:span(p,.77,.985)}};

// ground to the right of the road, e metres beyond the wall
function hill(s,e){
  const f=fr(s),z=zone(s),w=smooth(8,60,e),r=hypot(f.x,f.z);
  let dx=lerp(f.rx,f.x/r,w),dz=lerp(f.rz,f.z/r,w);const l=hypot(dx,dz);
  const x=f.x+f.rx*WALL+dx/l*e,q=f.z+f.rz*WALL+dz/l*e,n=fbm(x*.011+3,q*.011+7,4),m=noise(x*.06,q*.06);
  let h=.45+e*lerp(.31,.46,z.cliff)*(1-.4*smooth(120,420,e))+z.cliff*26*smooth(1,16,e)*(.55+.9*n)+(n-.42)*80*smooth(6,170,e)+(m-.5)*3.4*smooth(1,12,e)-z.village*min(e,60)*.13;
  h=lerp(h,max(h,7.2+min(e,16)*.5),z.gallery);
  return[x,f.y+h,q];
}
// ground to the left, down into the lake
function bank(s,e){
  const f=fr(s),x=f.x-f.rx*(WALL+e),z=f.z-f.rz*(WALL+e),t=clamp(e/((f.y+4)*1.2));
  return[x,lerp(f.y-.12,-4,pow(t,.92))+(noise(x*.21,z*.21)-.5)*2.4*smooth(.2,3,e),z];
}

// ---------- extrude a cross-section along the road (points go left to right, faces look up/left) ----------
function sweep(G,s0,s1,step,prof,lay=0,sc=1,round_=false){
  const n=max(1,round((s1-s0)/step)),seg=[];let acc=0;
  for(let j=0;j<prof.length-1;j++){const a=prof[j],b=prof[j+1],dd=b[0]-a[0],dy=b[1]-a[1],l=hypot(dd,dy)||1e-6;seg.push({a,b,n:[-dy/l,dd/l],m:[-dy/l,dd/l],o:[-dy/l,dd/l],v0:acc/sc,v1:(acc+l)/sc});acc+=l}
  if(round_)seg.forEach((q,j)=>{const mixn=(p,r)=>{const x=p[0]+r[0],y=p[1]+r[1],l=hypot(x,y)||1;return[x/l,y/l]};if(j)q.m=mixn(q.n,seg[j-1].n);if(j<seg.length-1)q.o=mixn(q.n,seg[j+1].n)});
  let prev=null;
  for(let i=0;i<=n;i++){
    const s=lerp(s0,s1,i/n),f=fr(s),row=[];
    for(const q of seg)for(const e of[0,1]){const p=e?q.b:q.a,m=e?q.o:q.m;row.push(G.v(f.x+f.rx*p[0],f.y+f.b*clamp(p[0],-9,9)+p[1],f.z+f.rz*p[0],f.rx*m[0],m[1],f.rz*m[0],s/sc,-(e?q.v1:q.v0)))}
    if(prev){G.at(lerp(s0,s1,(i-.5)/n),lay);for(let j=0;j<seg.length;j++)G.quad(prev[2*j],prev[2*j+1],row[2*j+1],row[2*j])}
    prev=row;
  }
}

const lamps=[];
const P0=0,STONE=1,CONC=2,BRICK=3,ROOF=4,FACE=5,FENCE=6,SIGN=7,PAVE=8,BAN=9;
const IRON=[46,49,52];

function lamp(G,s,d){
  const F=at(s,d,.13);G.at(s,1);G.mat(P0,IRON,.45,.5);
  G.lathe(F,0,0,[[.17,0],[.17,.22],[.1,.34],[.07,.7],[.055,3.5],[.1,3.56],[.05,3.66],[.12,3.76]],7);
  for(const x of[-.15,.15])for(const z of[-.15,.15])G.box(F,x-.015,x+.015,3.76,4.26,z-.015,z+.015);
  G.lathe(F,0,0,[[.3,4.26],[.06,4.5],[.03,4.66],[0,4.7]],4);
  G.mat(P0,[255,222,160],.5,0,2);G.box(F,-.12,.12,3.8,4.22,-.12,.12);
  lamps.push([F.o[0],F.o[1]+4,F.o[2]]);
}
function chevron(G,s,right){
  const d=right?-6.95:6.95,F=at(s,d,.13);G.at(s,1);
  G.mat(P0,[120,124,126],.5,.6);for(const x of[-.35,.35])G.box(F,x-.03,x+.03,0,2.1,.03,.09);
  G.box(F,-.6,.6,.86,2.14,.0,.03);G.mat(SIGN,[255,255,255],.5);
  const u=right?.5:0,L=(x,y,z)=>[F.o[0]+F.r[0]*x+F.f[0]*z,F.o[1]+y,F.o[2]+F.r[2]*x+F.f[2]*z];
  G.face(L(-.6,.86,-.012),L(.6,.86,-.012),L(.6,2.14,-.012),L(-.6,2.14,-.012),[u+.004,.496,u+.496,.004]);
}
function banner(G,F,x0,x1,y0,y1,z,row,back){
  G.mat(BAN,[255,255,255],.6);const L=(x,y,z)=>[F.o[0]+F.r[0]*x+F.f[0]*z,F.o[1]+y,F.o[2]+F.r[2]*x+F.f[2]*z],uv=[.004,(row+1)/8-.005,.996,row/8+.005];
  G.face(L(x0,y0,z),L(x1,y0,z),L(x1,y1,z),L(x0,y1,z),uv);
  if(back)G.face(L(x1,y0,-z),L(x0,y0,-z),L(x0,y1,-z),L(x1,y1,-z),uv);
}
function gantry(G){
  const F=at(7);G.at(7,0);G.mat(P0,[58,64,68],.45,.6);
  for(const x of[-7.3,7.3]){for(const a of[-.3,.3])for(const b of[-.3,.3])G.box(F,x+a-.05,x+a+.05,0,7.6,b-.05,b+.05);for(let y=.5;y<7.5;y+=.75){G.box(F,x-.3,x+.3,y-.03,y+.03,-.32,-.28);G.box(F,x-.3,x+.3,y-.03,y+.03,.28,.32)}}
  for(const y of[5.85,7.5])for(const b of[-.3,.3])G.box(F,-7.3,7.3,y-.06,y+.06,b-.06,b+.06);
  banner(G,F,-6.7,6.7,6,7.4,-.38,0,true);
}
function hoarding(G,s,row,e=2.2){
  const p=hill(s,e),F=at(s,0,0,.45);F.o=p;G.at(s,0);G.mat(P0,[90,84,76],.8);for(const x of[-3.6,0,3.6])G.box(F,x-.1,x+.1,-1.5,3.3,.05,.25);
  G.box(F,-4.4,4.4,2,3.3,-.02,.06);banner(G,F,-4.35,4.35,2.05,3.25,-.05,row);
}
function gate(G){
  const F=at(GATE);G.at(GATE,0);
  const L=(x,y,z)=>[F.o[0]+F.r[0]*x+F.f[0]*z,F.o[1]+y,F.o[2]+F.r[2]*x+F.f[2]*z];
  const pale=[232,220,198],brick=[236,214,200];
  // arch over the road
  const R=7.55,sp=4.3,ry=3.9,top=10.1,n=22,Z=1.5,arc=i=>{const a=PI*(1-i/n);return[R*cos(a),sp+ry*sin(a)]};
  for(const sd of[-1,1]){const z=sd*Z;G.mat(BRICK,brick,.85);
    for(let i=0;i<n;i++){const a=arc(i),b=arc(i+1),v=y=>-y/2.2;const N=[F.f[0]*sd,0,F.f[2]*sd],c=[[a[0],a[1]],[b[0],b[1]],[b[0],top],[a[0],top]].map(p=>G.v(...L(p[0],p[1],z),...N,p[0]/2.2,v(p[1])));G.quad(...c)}
    G.mat(STONE,pale,.85);
    for(let i=0;i<n;i++){const a=arc(i),b=arc(i+1),k=q=>[q[0]*1.075,sp+(q[1]-sp)*1.14+.02],c=[a,b,k(b),k(a)].map(p=>G.v(...L(p[0],p[1],z+sd*.12),F.f[0]*sd,0,F.f[2]*sd,p[0]/1.4,-p[1]/1.4));G.quad(...c)}}
  G.mat(STONE,pale,.85);G.A=.55;
  for(let i=0;i<n;i++){const a=arc(i),b=arc(i+1),m=[(a[0]+b[0])/2/R,((a[1]+b[1])/2-sp)/ry],N=[-F.r[0]*m[0],-m[1],-F.r[2]*m[0]];G.quad(G.v(...L(a[0],a[1],-Z-.12),...N,0,i/2),G.v(...L(a[0],a[1],Z+.12),...N,2,i/2),G.v(...L(b[0],b[1],Z+.12),...N,2,i/2+.5),G.v(...L(b[0],b[1],-Z-.12),...N,0,i/2+.5))}
  G.mat(BRICK,brick,.85);G.box(F,R,10.6,-3,top,-Z,Z,2.2);G.box(F,-8.6,-R,-3,top,-Z,Z,2.2);
  G.mat(STONE,pale,.85);G.box(F,R-.15,10.75,-3,1.1,-Z-.15,Z+.15,1.4);G.box(F,-8.6,-R+.15,-3,1.1,-Z-.15,Z+.15,1.4);
  G.box(F,R-.1,10.7,sp-.25,sp+.1,-Z-.18,Z+.18,1.4);G.box(F,-8.6,-R+.1,sp-.25,sp+.1,-Z-.18,Z+.18,1.4);
  G.box(F,-8.6,10.8,top,top+.45,-Z-.28,Z+.28,1.4);
  G.mat(BRICK,brick,.85);for(let x=-8;x<10.4;x+=1.62)for(const z of[-Z-.1,Z-.35])G.box(F,x,x+.95,top+.45,top+1.4,z,z+.45,2.2);
  // clock tower
  const x0=-13.6,x1=-8.5,zz=2.55,cx=(x0+x1)/2;
  G.mat(BRICK,brick,.85);G.box(F,x0,x1,-14,14.6,-zz,zz,2.2);
  G.mat(STONE,pale,.85);G.box(F,x0-.25,x1+.25,-14,1.6,-zz-.25,zz+.25,1.4);
  for(const x of[x0,x1])for(const z of[-zz,zz])G.box(F,x-.32,x+.32,1.6,14.6,z-.32,z+.32,1.4);
  for(const y of[5.2,9.4,14.4])G.box(F,x0-.4,x1+.4,y,y+.42,-zz-.4,zz+.4,1.4);
  for(const y of[2.6,6.4]){G.mat(STONE,pale,.85);G.box(F,cx-.75,cx+.75,y-.15,y+2.45,-zz-.1,zz+.1,1.4);G.box(F,x0-.1,x1+.1,y-.15,y+2.45,-.75,.75,1.4);
    G.mat(P0,[22,24,26],.3);G.box(F,cx-.5,cx+.5,y,y+2.2,-zz-.13,zz+.13);G.box(F,x0-.13,x1+.13,y,y+2.2,-.5,.5)}
  // clock faces on all four sides
  G.mat(SIGN,[255,250,240],.5);const q=1.75,cy=11.95,uv=[.01,.985,.49,.515],e=.08;
  G.face(L(cx-q,cy-q,-zz-e),L(cx+q,cy-q,-zz-e),L(cx+q,cy+q,-zz-e),L(cx-q,cy+q,-zz-e),uv);G.face(L(cx+q,cy-q,zz+e),L(cx-q,cy-q,zz+e),L(cx-q,cy+q,zz+e),L(cx+q,cy+q,zz+e),uv);
  G.face(L(x1+e,cy-q,-q),L(x1+e,cy-q,q),L(x1+e,cy+q,q),L(x1+e,cy+q,-q),uv);G.face(L(x0-e,cy-q,q),L(x0-e,cy-q,-q),L(x0-e,cy+q,-q),L(x0-e,cy+q,q),uv);
  // open belfry, turquoise-tiled dome
  G.mat(STONE,pale,.85);for(const x of[x0+.5,cx,x1-.5])for(const z of[-zz+.5,0,zz-.5])if(x!==cx||z)G.box(F,x-.36,x+.36,14.8,18.2,z-.36,z+.36,1.4);
  G.box(F,x0-.2,x1+.2,18.2,18.9,-zz-.2,zz+.2,1.4);G.box(F,x0-.5,x1+.5,18.9,19.2,-zz-.5,zz+.5,1.4);
  G.mat(P0,[150,116,60],.35,.8);G.lathe(F,cx,0,[[.05,17.9],[.28,17.6],[.42,16.7],[.62,16.3],[.6,16.25]],10);
  G.mat(P0,[38,150,152],.28);G.lathe(F,cx,0,[[2.35,19.2],[2.35,19.8],[2.62,20.6],[2.5,21.5],[1.95,22.5],[1.1,23.3],[.42,23.9],[.12,24.4]],20);
  G.mat(P0,[232,226,210],.6);G.lathe(F,cx,0,[[2.5,19.2],[2.5,19.75],[2.36,19.85]],20);
  G.mat(P0,[214,172,82],.25,.9);G.lathe(F,cx,0,[[.12,24.4],[.26,24.65],[.1,24.95],[.05,25.2],[.02,26.3]],8);
  for(const x of[x0+.1,x1-.1])for(const z of[-zz+.1,zz-.1]){G.mat(P0,[38,150,152],.28);G.lathe(F,x,z,[[.42,19.2],[.5,19.7],[.3,20.3],[.03,20.9]],8)}
  // lanterns under the arch
  for(const x of[-6.9,6.9]){G.mat(P0,IRON,.4,.5);G.box(F,x-.04,x+.04,5.3,5.9,-.04,.04);G.mat(P0,[255,222,160],.5,0,2);G.box(F,x-.17,x+.17,4.75,5.3,-.17,.17);lamps.push(L(x,5,0))}
}
function gallery(G){
  const a=GAL[0]*T.len,b=GAL[1]*T.len,grey=[205,203,196];
  G.mat(STONE,grey,.85);G.A=.5;sweep(G,a,b,4,[[7.75,.13],[7.75,6.2]],0,1.8);
  G.mat(CONC,grey,.85);G.A=.35;sweep(G,a,b,4,[[7.75,6.2],[-7.65,6.2]],0,3);
  G.A=1;sweep(G,a,b,4,[[-7.65,5.6],[-7.65,7.4],[8.4,7.4]],0,3);G.A=.6;sweep(G,a,b,4,[[-6.95,6.2],[-6.95,5.6],[-7.65,5.6]],0,3);
  const n=round((b-a)/7.5);
  for(let i=0;i<=n;i++){const s=lerp(a,b,i/n),F=at(s);G.at(s,0);G.mat(CONC,grey,.85);G.A=.9;G.box(F,-7.6,-6.95,0,5.6,-.45,.45,2);G.box(F,-7.7,-6.85,0,.5,-.55,.55,2);
    if(i<n){const H=at(s+3.7);G.mat(P0,[255,236,196],.5,0,2);G.box(H,1.9,2.2,6.08,6.16,-.9,.9);lamps.push([H.o[0]+H.r[0]*2,H.o[1]+6,H.o[2]+H.r[2]*2])}}
  for(const s of[a,b]){const F=at(s);G.at(s,0);G.mat(STONE,[214,204,188],.85);G.box(F,7.75,24,-2,9.6,-.6,.6,1.8);G.box(F,-8.1,24,6.1,8.3,-.65,.65,1.8);G.box(F,-8.3,24.2,8.3,8.65,-.8,.8,1.8);G.box(F,-8.1,-6.8,-4,6.1,-.65,.65,1.8)}
}
function house(G,s,e,w,l,fl,tint,roof){
  const p=hill(s,e),F=at(s);F.o=[p[0],p[1]+.35,p[2]];G.at(s,0);const H=fl*3.2,rg=H+w*.3;
  G.mat(STONE,[200,190,172],.9);G.box(F,-.15,w+.15,-5,.05,-.15,l+.15,1.8);
  G.mat(FACE,tint,.85);G.box(F,0,w,0,H,0,l,3.2,false);
  const L=(x,y,z)=>[F.o[0]+F.r[0]*x+F.f[0]*z,F.o[1]+y,F.o[2]+F.r[2]*x+F.f[2]*z];
  G.mat(P0,tint.map(v=>v*.9),.9);for(const z of[0,l]){const k=[[0,H],[w,H],[w/2,rg]].map(q=>G.v(...L(q[0],q[1],z),F.f[0]*(z?1:-1),0,F.f[2]*(z?1:-1),q[0],q[1]));G.tri(...k)}
  G.mat(ROOF,roof,.8);const o=.6,sl=w*.3/(w/2)*o,lw=hypot(w/2+o,rg-H+sl)/2.6;
  G.face(L(-o,H-sl,-o),L(-o,H-sl,l+o),L(w/2,rg+.05,l+o),L(w/2,rg+.05,-o),[0,0,(l+2*o)/2.6,-lw]);
  G.face(L(w+o,H-sl,l+o),L(w+o,H-sl,-o),L(w/2,rg+.05,-o),L(w/2,rg+.05,l+o),[0,0,(l+2*o)/2.6,-lw]);
  G.mat(BRICK,[220,200,190],.9);G.box(F,w*.62,w*.62+.7,H,rg+.9,l*.3,l*.3+.7,2);
}
function boat(G,x,z,a,k){
  const c=cos(a),q=sin(a),F={o:[x,0,z],r:[c*k,0,q*k],u:[0,k,0],f:[q*k,0,-c*k]},L=(x,y,z)=>[0,1,2].map(i=>F.o[i]+F.r[i]*x+F.u[i]*y+F.f[i]*z);
  G.use('boats');G.mat(P0,[236,232,222],.5);
  const h=[[0,.7,3.4],[1,.6,1],[.95,.6,-2.4],[-.95,.6,-2.4],[-1,.6,1]],b=[[0,-.2,2.6],[.55,-.3,.6],[.5,-.3,-2.2],[-.5,-.3,-2.2],[-.55,-.3,.6]];
  for(let i=0;i<5;i++){const j=(i+1)%5;G.face(L(...b[i]),L(...b[j]),L(...h[j]),L(...h[i]))}
  G.mat(P0,[150,104,66],.7);G.quad(...[h[1],h[2],h[3],h[4]].map(p=>G.v(...L(...p),0,1,0)));G.tri(...[h[0],h[1],h[4]].map(p=>G.v(...L(...p),0,1,0)));
  G.mat(P0,[120,90,62],.6);G.box(F,-.05,.05,.5,8,.35,.45);
  G.mat(P0,[250,246,236],.8);G.face(L(0,1.2,.3),L(.7,1.2,-2.7),L(.12,7.6,.2),L(0,7.7,.3));G.mat(P0,[214,92,54],.8);G.face(L(0,1.1,.6),L(-.4,1.1,3.1),L(0,6.4,.7),L(0,6.4,.6));
}

// ---------- everything solid beside the road ----------
function buildStatic(){
  const G=new Geo(),len=T.len,CH=len/CHUNKS;G.at=(s,l)=>G.use((floor(mod(s,len)/CH)%CHUNKS)+'|'+l);
  const pale=[210,205,196];
  G.mat(STONE,[214,204,186],.9);sweep(G,0,len,4,[[-8.35,-.9],[-8.35,.5]],0,1.6);sweep(G,0,len,4,[[-7.95,.5],[-7.95,.13]],0,1.6);
  G.mat(CONC,pale,.85);sweep(G,0,len,4,[[-8.42,.5],[-8.42,.62],[-7.88,.62],[-7.88,.5]],0,2);
  G.mat(PAVE,[214,209,200],.8);sweep(G,0,len,4,[[-7.95,.13],[-5.75,.13]],0,1.7);sweep(G,0,len,4,[[5.75,.13],[7.95,.13]],0,1.7);
  G.mat(CONC,[222,220,212],.75);sweep(G,0,len,4,[[-5.75,.13],[-5.53,.13],[-5.5,0]],0,1.2);sweep(G,0,len,4,[[5.5,0],[5.53,.13],[5.75,.13]],0,1.2);
  G.mat(STONE,[206,196,178],.9);sweep(G,0,len,4,[[7.95,.13],[7.95,1]],0,1.6);G.mat(CONC,pale,.85);sweep(G,0,len,4,[[7.88,1],[7.88,1.12],[8.44,1.12],[8.44,.2]],0,2);
  // steel guard rails
  const beam=[[6.03,.40],[5.95,.44],[5.95,.51],[6.03,.555],[6.03,.60],[5.95,.645],[5.95,.715],[6.03,.755]];
  G.mat(P0,[188,194,198],.34,.85);sweep(G,0,len,4,beam,0,1,true);sweep(G,0,len,4,beam.map(p=>[-p[0],p[1]]).reverse(),0,1,true);
  const np=round(len/4);
  for(let i=0;i<np;i++){const s=i*len/np;for(const d of[-1,1]){const F=at(s,d*6.1);G.at(s,1);G.mat(P0,[128,132,134],.5,.6);G.box(F,-.055,.055,0,.78,-.05,.05,1,false);
    if(i%4===0){G.box(F,-.05,.05,.78,1.02,-.03,.03,1,false);G.mat(P0,d>0?[222,60,40]:[250,244,226],.35);G.box(F,-.036,.036,.88,.98,-.042,-.028,1,false)}}}
  // railing beside the lake
  const nq=round(len/16);
  for(let i=0;i<nq;i++){const s=i*len/nq,F=at(s,-8.15);G.at(s,1);G.mat(STONE,[220,210,192],.9);G.box(F,-.34,.34,-.5,1.5,-.34,.34,1.4,false);G.mat(CONC,pale,.85);G.box(F,-.42,.42,1.5,1.64,-.42,.42,2);G.box(F,-.26,.26,1.64,1.76,-.26,.26,2)}
  G.mat(FENCE,IRON,.5,.4,1);sweep(G,0,len,4,[[-8.15,.6],[-8.15,1.35]],1,.75);
  G.mat(P0,IRON,.45,.5);sweep(G,0,len,4,[[-8.19,1.32],[-8.19,1.38],[-8.11,1.38],[-8.11,1.32]],1);
  const nl=round(len/42);for(let i=0;i<nl;i++)lamp(G,20+i*len/nl,-7.35);
  for(let s=.045*len;s<.175*len;s+=42)lamp(G,s,7.35);
  // arrow boards on the outside of the bends
  for(let s=24,q=0;s<len-20;s+=4){const k=T.kw[floor(s/T.ds)%T.N];if(abs(k)>.0062&&s-q>24&&abs(s-GATE)>9&&!zone(s).gallery){chevron(G,s,k>0);q=s}}
  gantry(G);gate(G);gallery(G);
  // village on the slope
  const tints=[[244,226,190],[236,200,150],[230,176,146],[240,236,224],[214,222,214],[226,190,170]],roofs=[[255,240,230],[230,200,186],[255,220,200]];
  for(let s=.052*len;s<.165*len;s+=rr(15,20))if(abs(s-GATE-6)>12)house(G,s,rr(3,7),6.4,3.2*pick([2,3,3,4]),pick([2,2,3]),pick(tints),pick(roofs));
  for(let s=.05*len;s<.17*len;s+=rr(17,26))house(G,s,rr(27,44),6.4,3.2*pick([2,3,4]),pick([2,2,3]),pick(tints),pick(roofs));
  for(let s=.06*len;s<.16*len;s+=rr(26,42))house(G,s,rr(64,96),6.4,3.2*pick([2,3]),2,pick(tints),pick(roofs));
  [[.012,4,3.5],[.2,2,2],[.29,3,2],[.385,6,2],[.6,5,2],[.72,3,2],[.8,7,2],[.93,2,2]].forEach(([p,row,e])=>hoarding(G,p*len,row,e));
  for(let i=0;i<13;i++){const a=rnd()*TAU,q=rr(70,350);boat(G,cos(a)*q,sin(a)*q,rnd()*TAU,rr(1,1.5))}
  return G.build();
}

function buildRoad(){
  const n=T.N,v=[],ix=[];
  for(let i=0;i<=n;i++){const s=i*T.ds,f=fr(min(s,T.len-1e-3)),l=sqrt(1+f.b*f.b+f.sl*f.sl);
    // right x forward
    const nx=(f.b*f.tz-f.rz*f.sl)/l,ny=(f.rz*f.tx-f.rx*f.tz)/l,nz=(f.rx*f.sl-f.b*f.tx)/l;
    for(const d of[-HALF,HALF])v.push(f.x+f.rx*d,f.y+f.b*d,f.z+f.rz*d,nx,ny,nz,d,s,f.rx,f.rz);
    if(i<n){const a=i*2;ix.push(a,a+1,a+3,a,a+3,a+2)}}
  const vao=gl.createVertexArray();gl.bindVertexArray(vao);buf(new Float32Array(v));
  [[3,0],[3,12],[2,24],[2,32]].forEach(([c,o],i)=>{gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,c,gl.FLOAT,false,40,o)});
  buf(new Uint32Array(ix),gl.ELEMENT_ARRAY_BUFFER);gl.bindVertexArray(null);
  return{vao,n:ix.length};
}

// a grid of ground points turned into a lit surface, split into chunks along the road
function ground(G,rows,cols,point,key,closed=true){
  const P=[];for(let i=0;i<cols;i++)for(let j=0;j<rows.length;j++)P.push(point(i,rows[j]));
  const g=(i,j)=>P[mod(i,cols)*rows.length+clamp(j,0,rows.length-1)],id=[];
  for(let i=0;i<cols;i++)for(let j=0;j<rows.length;j++){
    const a=g(i-1,j),b=g(i+1,j),c=g(i,j-1),d=g(i,j+1),p=g(i,j),u=[b[0]-a[0],b[1]-a[1],b[2]-a[2]],w=[d[0]-c[0],d[1]-c[1],d[2]-c[2]];
    let x=u[1]*w[2]-u[2]*w[1],y=u[2]*w[0]-u[0]*w[2],z=u[0]*w[1]-u[1]*w[0];const l=(hypot(x,y,z)||1)*(y<0?-1:1);id.push(G.v(p[0],p[1],p[2],x/l,y/l,z/l,i,rows[j]))}
  for(let i=0;i<cols;i++){G.use(key(i));for(let j=0;j<rows.length-1;j++){const a=i*rows.length+j,b=((i+1)%cols)*rows.length+j;G.quad(id[a],id[b],id[b+1],id[a+1])}}
}
function buildHills(){
  const G=new Geo(),cols=round(T.len/6),st=T.len/cols,key=t=>i=>t+floor(i/cols*CHUNKS);
  G.mat(0,[255,255,255]);
  ground(G,[0,1.2,3,6,10,15,22,31,43,58,78,104,138,182,240,310,400],cols,(i,e)=>hill(i*st,e),key('h'));
  ground(G,[0,1.5,3.5,6.5,10,14.5,20,27],cols,(i,e)=>bank(i*st,e),key('b'));
  return G.build();
}
const MR0=600,MR1=3300;
function peak(x,z){
  const r=hypot(x,z),env=smooth(520,1850,r),c=crag(x*.0016+11.3,z*.0016+4.7,9),b=noise(x*.00075+2.2,z*.00075+9.1);
  return 12+env*c*680*(.5+.85*b)*(1-.5*smooth(2700,3300,r));
}
function buildMountains(){
  const NA=960,NR=140,H=new Float32Array(NA*NR),dr=(MR1-MR0)/(NR-1),pos=(i,j)=>{const a=i/NA*TAU,r=MR0+j*dr;return[r*cos(a),r*sin(a)]};
  for(let j=0;j<NR;j++)for(let i=0;i<NA;i++){const p=pos(i,j);H[j*NA+i]=peak(p[0],p[1])}
  const nm=new Uint8Array(NA*NR*4),h=(i,j)=>H[clamp(j,0,NR-1)*NA+mod(i,NA)];
  for(let j=0;j<NR;j++)for(let i=0;i<NA;i++){const a=i/NA*TAU,r=MR0+j*dr,hr=(h(i,j+1)-h(i,j-1))/(2*dr),ha=(h(i+1,j)-h(i-1,j))/(2*r*TAU/NA);
    let x=-hr*cos(a)+ha*sin(a),z=-hr*sin(a)-ha*cos(a);const l=hypot(x,1,z),o=(j*NA+i)*4;nm[o]=(x/l*.5+.5)*255;nm[o+1]=(1/l*.5+.5)*255;nm[o+2]=(z/l*.5+.5)*255;nm[o+3]=255}
  const tex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,tex);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,NA,NR,0,gl.RGBA,gl.UNSIGNED_BYTE,nm);gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  const G=new Geo(),ia=2,ja=3,ca=NA/ia,cr=floor((NR-1)/ja)+1;G.mat(0,[255,255,255]);
  for(let i=0;i<=ca;i++)for(let j=0;j<cr;j++){const p=pos(i*ia,j*ja);G.v(p[0],h(i*ia,j*ja),p[1],0,1,0,i/ca,(j*ja+.5)/NR)}
  for(let i=0;i<ca;i++){G.use('m'+floor(i/ca*16));for(let j=0;j<cr-1;j++){const a=i*cr+j,b=a+cr;G.quad(a,b,b+1,a+1)}}
  return{...G.build(),tex};
}
function buildWater(){
  const n=360,f=[-.004,.012,.03,.06,.12,.24,.45,.7,1],v=[],ix=[];
  for(let i=0;i<=n;i++){const q=fr(i/n*T.len),x=q.x-q.rx*8.6,z=q.z-q.rz*8.6;f.forEach((k,j)=>{v.push(x*(1-k),0,z*(1-k),max(0,k)*450);if(i<n&&j<f.length-1){const a=i*f.length+j,b=a+f.length;ix.push(a,b,b+1,a,b+1,a+1)}})}
  const vao=gl.createVertexArray();gl.bindVertexArray(vao);buf(new Float32Array(v));gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,4,gl.FLOAT,false,16,0);
  buf(new Uint32Array(ix),gl.ELEMENT_ARRAY_BUFFER);gl.bindVertexArray(null);return{vao,n:ix.length};
}
function buildTrees(){
  const out=[],len=T.len,add=(s,p,type,h,w)=>out.push([mod(s,len),p[0],p[1]-.03*h,p[2],h,w,type,rr(.78,1.16),rnd()*TAU]);
  const plant=(n,e0,e1,big)=>{for(let i=0;i<n;i++){
    const s=rnd()*len,e=lerp(e0,e1,rnd()),z=zone(s),q=rnd();
    if(z.village>.3&&rnd()<(e<52?.86:.4))continue;if(z.cliff>.3&&e<20&&rnd()<.72)continue;if(z.gallery>.02&&e<5)continue;
    let t;if(z.pine>.5||z.cliff>.5)t=q<.55?TREE.deodar:q<.93?TREE.pine:TREE.elm;else if(z.gold>.5)t=q<.5?TREE.poplar:q<.74?TREE.apricot:q<.88?TREE.elm:TREE.oak;else t=q<.36?TREE.oak:q<.64?TREE.elm:q<.8?TREE.deodar:q<.95?TREE.pine:TREE.apricot;
    const h={[TREE.oak]:rr(8.5,14),[TREE.elm]:rr(8,13),[TREE.deodar]:rr(13,23),[TREE.pine]:rr(10,17),[TREE.poplar]:rr(12,20),[TREE.apricot]:rr(6,9)}[t]*big;
    add(s,hill(s,e),t,h,h*{[TREE.oak]:1,[TREE.elm]:1,[TREE.deodar]:.5,[TREE.pine]:.6,[TREE.poplar]:.27,[TREE.apricot]:1.05}[t])}};
  plant(1300,4,28,.85);plant(2100,28,100,1);plant(1500,100,260,1.25);
  for(let i=0;i<1500;i++){const s=rnd()*len,e=rr(.6,14),z=zone(s);if(z.gallery>.02&&e<3||z.village>.4&&rnd()<.5)continue;const h=rr(1.2,3)*(e>5?1.3:1);add(s,hill(s,e),z.gold>.5&&rnd()<.6||rnd()<.12?TREE.scrub:TREE.bush,h,h*1.75)}
  for(let i=0;i<420;i++){const s=rnd()*len,e=rr(.8,9),p=bank(s,e),h=rr(.8,1.9);if(p[1]>.8)add(s,p,rnd()<.3?TREE.scrub:TREE.bush,h,h*1.8)}
  for(let i=0;i<46;i++){const s=(rnd()<.6?rr(.79,.97):rr(.2,.75))*len,e=rr(2.5,6),p=bank(s,e),g=zone(s).gold>.5;if(p[1]>1&&!zone(s).gallery)add(s,p,g?TREE.poplar:TREE.pine,g?rr(10,15):rr(8,12),g?3.4:5)}
  out.sort((a,b)=>a[0]-b[0]);
  const d=new Float32Array(out.length*8);out.forEach((t,i)=>d.set(t.slice(1),i*8));
  const b=buf(d),vao=gl.createVertexArray();gl.bindVertexArray(vao);buf(new Float32Array([-1,0,1,0,-1,1,1,1]));gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
  for(const i of[1,2]){gl.enableVertexAttribArray(i);gl.vertexAttribDivisor(i,1)}gl.bindVertexArray(null);
  // index of the first tree in each chunk
  const first=[];for(let c=0,j=0;c<=CHUNKS;c++){while(j<out.length&&out[j][0]<c*len/CHUNKS)j++;first.push(j)}
  return{vao,b,n:out.length,first};
}
