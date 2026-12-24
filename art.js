'use strict';
// Every picture in the game is painted here at load time: stone, brick, leaves, signs.
const canvas=(w,h=w)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c.getContext('2d',{willReadFrequently:true})};
const rgb=(c,k=1,a=1)=>`rgba(${c.map(v=>clamp(v*k,0,255)|0)},${a})`;
const S=512;

// ---------- tiling noise: r,g = slope, b = soft clouds, a = fine grain ----------
let cloud;
function noiseTexture(){
  const N=256,h=new Float32Array(N*N),g=new Float32Array(N*N),out=new Uint8Array(N*N*4);
  const layer=(dst,p,amp,k)=>{for(let y=0;y<N;y++)for(let x=0;x<N;x++){
    const X=x*p/N,Y=y*p/N,i=X|0,j=Y|0;let f=X-i,v=Y-j;f=f*f*(3-2*f);v=v*v*(3-2*v);
    const i1=(i+1)%p,j1=(j+1)%p;
    dst[y*N+x]+=amp*lerp(lerp(hsh(i+k,j+k),hsh(i1+k,j+k),f),lerp(hsh(i+k,j1+k),hsh(i1+k,j1+k),f),v)}};
  for(let o=0,p=4,a=1;o<6;o++,p*=2,a*=.55)layer(h,p,a,o*300);
  layer(g,64,.5,5000);layer(g,128,.8,6000);
  let lo=1e9,hi=-1e9,l2=1e9,h2=-1e9;for(let i=0;i<N*N;i++){lo=min(lo,h[i]);hi=max(hi,h[i]);l2=min(l2,g[i]);h2=max(h2,g[i])}
  for(let i=0;i<N*N;i++){h[i]=(h[i]-lo)/(hi-lo);g[i]=(g[i]-l2)/(h2-l2)}
  for(let y=0;y<N;y++)for(let x=0;x<N;x++){
    const i=y*N+x,dx=h[y*N+(x+1)%N]-h[y*N+(x+N-1)%N],dy=h[((y+1)%N)*N+x]-h[((y+N-1)%N)*N+x];
    out[i*4]=clamp(128-dx*900,0,255);out[i*4+1]=clamp(128-dy*900,0,255);out[i*4+2]=h[i]*255;out[i*4+3]=g[i]*255}
  cloud=h;
  const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,N,N,0,gl.RGBA,gl.UNSIGNED_BYTE,out);
  gl.generateMipmap(gl.TEXTURE_2D);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);aniso(gl.TEXTURE_2D);
  return t;
}
const anisoExt=gl&&gl.getExtension('EXT_texture_filter_anisotropic');
const aniso=t=>{if(anisoExt)gl.texParameterf(t,anisoExt.TEXTURE_MAX_ANISOTROPY_EXT,4)};

// ---------- building materials ----------
// adds stains and grain, and stores height in alpha for the bump effect
function weather(g,amt=.35,stain=.35){
  const im=g.getImageData(0,0,S,S),d=im.data;
  for(let y=0;y<S;y++)for(let x=0;x<S;x++){
    const i=(y*S+x)*4,c=cloud[(y>>1&255)*256+(x>>1&255)],q=cloud[((y*3)&255)*256+((x*3)&255)];
    const k=1+(c-.5)*stain+(hsh(x,y)-.5)*amt*.5+(q-.5)*amt;
    d[i]*=k;d[i+1]*=k;d[i+2]*=k;d[i+3]=clamp(d[i]*.4+d[i+1]*.4+d[i+2]*.2,1,255)}
  return new Uint8Array(d.buffer);
}
function masonry(g,{rows,n,cols,gap,wob=3}){
  g.fillStyle=gap;g.fillRect(0,0,S,S);const rh=S/rows;
  for(let r=0;r<rows;r++){
    const c=n+floor(rr(-1,2)),w=Array.from({length:c},()=>rr(.6,1.5)),t=w.reduce((a,b)=>a+b);let x=rr(0,S);
    for(const q of w){const W=q/t*S;for(const X of[x-S,x]){
      const col=pick(cols),k=rr(.8,1.14),j=()=>rr(-wob,wob),a=X+2,b=X+W-2,y0=r*rh+2,y1=(r+1)*rh-2;
      const e=[[a+j(),y0+j()],[(a+b)/2,y0+j()],[b+j(),y0+j()],[b+j(),(y0+y1)/2],[b+j(),y1+j()],[(a+b)/2,y1+j()],[a+j(),y1+j()],[a+j(),(y0+y1)/2]];
      const sh=g.createLinearGradient(0,y0,0,y1);sh.addColorStop(0,rgb(col,k*1.16));sh.addColorStop(.25,rgb(col,k));sh.addColorStop(1,rgb(col,k*.74));
      g.fillStyle=sh;g.lineJoin='round';g.beginPath();e.forEach((p,i)=>{const m=e[(i+1)%8];g.quadraticCurveTo(p[0],p[1],(p[0]+m[0])/2,(p[1]+m[1])/2)});g.closePath();g.fill()}
      x+=W}
  }
}
function facade(g){
  g.fillStyle='#ece4d4';g.fillRect(0,0,S,S);
  g.fillStyle='rgba(90,75,60,.18)';g.fillRect(0,S-26,S,26);
  // window with shutters and sill
  g.fillStyle='#cfc4b0';g.fillRect(166,112,180,268);g.fillStyle='#20282b';g.fillRect(182,128,148,236);
  const gr=g.createLinearGradient(0,128,0,364);gr.addColorStop(0,'#7e9199');gr.addColorStop(.5,'#3a474c');gr.addColorStop(1,'#1c2427');g.fillStyle=gr;g.fillRect(188,134,136,224);
  g.fillStyle='#e8e2d4';g.fillRect(251,128,10,236);g.fillRect(182,200,148,8);g.fillRect(182,280,148,8);
  for(const x of[84,350]){g.fillStyle='#3e5a50';g.fillRect(x,122,78,248);g.fillStyle='rgba(0,0,0,.3)';for(let y=132;y<360;y+=12)g.fillRect(x+9,y,60,4)}
  g.fillStyle='#b9ad99';g.fillRect(150,380,212,20);g.fillStyle='rgba(40,30,20,.35)';g.fillRect(150,400,212,9);
}
function fence(){
  const g=canvas(S);g.clearRect(0,0,S,S);g.fillStyle='#fff';
  g.fillRect(0,34,S,30);g.fillRect(0,436,S,30);
  for(let i=0;i<8;i++){g.fillRect(i*64+24,34,17,440);g.beginPath();g.arc(i*64+64,112,30,0,TAU);g.lineWidth=11;g.strokeStyle='#fff';g.stroke()}
  g.beginPath();g.arc(0,112,30,0,TAU);g.stroke();
  const d=g.getImageData(0,0,S,S).data;for(let i=0;i<d.length;i+=4)d[i]=d[i+1]=d[i+2]=200;
  return new Uint8Array(d.buffer);
}
function signs(g){
  const C=S/2;g.fillStyle='#fff';g.fillRect(0,0,S,S);
  for(const k of[0,1]){g.save();g.translate(k*C+C/2,C/2);if(k)g.scale(-1,1);g.fillStyle='#f3f0ea';g.fillRect(-C/2,-C/2,C,C);g.fillStyle='#c3202b';g.fillRect(-C/2+10,-C/2+10,C-20,C-20);
    g.fillStyle='#f7f4ee';g.beginPath();[[30,-104],[84,-104],[-14,0],[84,104],[30,104],[-70,0]].forEach(p=>g.lineTo(...p));g.fill();g.restore()}
  // clock face
  g.save();g.translate(C/2,C*1.5);g.fillStyle='#8d5a41';g.fillRect(-C/2,-C/2,C,C);g.fillStyle='#d8cbb0';g.beginPath();g.arc(0,0,124,0,TAU);g.fill();g.fillStyle='#f5efdf';g.beginPath();g.arc(0,0,108,0,TAU);g.fill();
  g.fillStyle='#2a221c';for(let i=0;i<12;i++){g.save();g.rotate(i/12*TAU);g.fillRect(i%3?-4:-7,-100,i%3?8:14,i%3?18:26);g.restore()}
  g.save();g.rotate(-.9);g.fillRect(-6,-60,12,72);g.restore();g.save();g.rotate(1.05);g.fillRect(-4,-90,8,106);g.restore();g.beginPath();g.arc(0,0,10,0,TAU);g.fill();g.restore();
  // lamp glass
  g.fillStyle='#fff3d2';g.fillRect(C,C,C,C);
}
const ADS=['NEELI JHEEL RACING','FINISH','KARAK CHAI  1 KM','MARKHOR TYRES','GHANTA GHAR','KHUBANI BAGH','AAHISTA CHALO','NEELI JHEEL'];
function banners(g){
  const bg=['#0f5f66','#c3202b','#e8b23a','#1d2226','#f2ede0','#d9772b','#1f6b45','#0f5f66'],fg=['#fff','#fff','#3a1d10','#f4d35e','#0f5f66','#fff8e8','#fff','#fff'];
  ADS.forEach((t,i)=>{g.fillStyle=bg[i];g.fillRect(0,i*64,S,64);g.fillStyle=fg[i];g.fillRect(8,i*64+5,S-16,2);g.fillRect(8,i*64+57,S-16,2);
    g.font='700 44px "Saira Semi Condensed","Arial Narrow",Arial,sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText(t,S/2,i*64+34,S-50)});
}
function materialArray(){
  const L=10,t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D_ARRAY,t);gl.texStorage3D(gl.TEXTURE_2D_ARRAY,10,gl.RGBA8,S,S,L);
  const put=(l,data)=>gl.texSubImage3D(gl.TEXTURE_2D_ARRAY,0,0,0,l,S,S,1,gl.RGBA,gl.UNSIGNED_BYTE,data);
  const g=canvas(S),plain=c=>{g.fillStyle=c;g.fillRect(0,0,S,S)};
  plain('#fff');put(0,weather(g,.05,.06));
  masonry(g,{rows:7,n:5,cols:[[176,166,150],[158,150,138],[188,176,156],[140,134,126]],gap:'#5c564c',wob:7});put(1,weather(g));
  plain('#c4c0b6');g.fillStyle='rgba(60,58,54,.5)';g.fillRect(0,0,S,3);g.fillRect(0,0,3,S);put(2,weather(g,.3,.4));
  masonry(g,{rows:16,n:8,cols:[[172,98,72],[158,86,64],[184,112,82],[146,82,64]],gap:'#8f7f6d',wob:1});put(3,weather(g,.3,.35));
  g.fillStyle='#4a3a34';g.fillRect(0,0,S,S);for(let r=0;r<12;r++)for(let c=-1;c<12;c++){const x=(c+(r%2)/2)*S/12+S/24,y=r*S/12,k=rr(.75,1.15);const h=g.createLinearGradient(0,y,0,y+46);h.addColorStop(0,rgb([120,84,70],k*.6));h.addColorStop(1,rgb([176,120,96],k));g.fillStyle=h;g.beginPath();g.roundRect(x-20,y,40,43,[0,0,14,14]);g.fill()}put(4,weather(g,.3,.4));
  facade(g);put(5,weather(g,.08,.22));
  put(6,fence());
  signs(g);put(7,weather(g,.05,.1));
  masonry(g,{rows:10,n:6,cols:[[168,162,152],[152,148,140],[180,172,160]],gap:'#6a655c',wob:1.5});put(8,weather(g,.3,.4));
  banners(g);put(9,weather(g,.04,.08));
  gl.generateMipmap(gl.TEXTURE_2D_ARRAY);gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);aniso(gl.TEXTURE_2D_ARRAY);
  return t;
}

// ---------- trees ----------
const TREE={oak:0,elm:1,deodar:2,pine:3,poplar:4,apricot:5,bush:6,scrub:7};
function leafy(g,o){ // o: crown centre/size, colours dark->light, leaf stretch
  g.clearRect(0,0,S,S);
  if(o.trunk){g.strokeStyle=o.trunk;g.lineCap='round';
    const limb=(x,y,a,l,w)=>{const X=x+cos(a)*l*o.sx,Y=y+sin(a)*l;g.lineWidth=w;g.beginPath();g.moveTo(x,y);g.quadraticCurveTo((x+X)/2+rr(-8,8),(y+Y)/2,X,Y);g.stroke();if(w>5)for(const d of[-.5,.45])limb(X,Y,a+d+rr(-.2,.2),l*.68,w*.6)};
    limb(256,512,-PI/2,150,26*o.sx)}
  const blob=[];for(let i=0;i<o.n;i++){const a=rnd()*TAU,q=sqrt(rnd());blob.push([256+cos(a)*q*o.rx,o.cy+sin(a)*q*o.ry,rr(.6,1.2)*o.r])}
  const leaf=(x,y,s,c,k,a)=>{g.fillStyle=rgb(c,k,a);g.beginPath();g.ellipse(x,y,s*o.sx,s*.62,rnd()*PI,0,TAU);g.fill()};
  for(const b of blob)for(let i=0;i<44;i++){const a=rnd()*TAU,q=sqrt(rnd())*b[2];leaf(b[0]+cos(a)*q*o.sx,b[1]+sin(a)*q,rr(4,9),o.dark,rr(.5,.95),1)}
  blob.sort((a,b)=>b[1]-a[1]);
  for(const b of blob)for(let i=0;i<o.leaves*2.2;i++){
    const a=rnd()*TAU,q=sqrt(rnd()),x=b[0]+cos(a)*q*b[2]*o.sx,y=b[1]+sin(a)*q*b[2];
    const up=clamp(.5-sin(a)*q*.55-cos(a)*q*.18),hi=clamp(1-(y-(o.cy-o.ry))/(2.1*o.ry)),l=clamp(up*.75+hi*.38+rr(-.18,.14));
    leaf(x,y,rr(1.7,4.1),o.dark.map((v,j)=>lerp(v,o.light[j],l*l)),rr(.78,1.15),1)}
  g.globalCompositeOperation='destination-out';
  for(let i=0;i<150;i++){const a=rnd()*TAU,q=rr(.55,1.25);leaf(256+cos(a)*(o.rx+o.r*.6)*q,o.cy+sin(a)*(o.ry+o.r*.6)*q,rr(2,7),[0,0,0],1,1)}
  g.globalCompositeOperation='source-over';
}
function conifer(g,o){
  g.clearRect(0,0,S,S);g.fillStyle='#3d2f25';g.beginPath();g.moveTo(236,512);g.lineTo(276,512);g.lineTo(258,30);g.fill();g.lineCap='round';
  const L=o.layers;
  for(let i=0;i<L;i++){const t=i/L,y=16+t*462,w=(14+pow(t,.85)*o.w)*rr(.72,1.08);
    for(const sd of[-1,1])for(let k=0;k<13;k++){
      const f=rr(.05,1),x=256+sd*w*f,dy=f*f*o.droop*(.4+t)+rr(-7,7),l=clamp(.35+f*.5-(sd>0?0:.12)+rr(-.25,.25)-t*.15);
      g.strokeStyle=rgb(o.dark.map((v,j)=>lerp(v,o.light[j],l)));g.lineWidth=rr(5,11);g.beginPath();g.moveTo(x-sd*rr(14,40),y+dy-6);g.lineTo(x+sd*rr(2,12),y+dy+rr(3,15));g.stroke()}}
}
function treeArray(){
  const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D_ARRAY,t);gl.texStorage3D(gl.TEXTURE_2D_ARRAY,8,gl.RGBA8,S,S,8);
  const g=canvas(S);let l=0;
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
  const put=()=>gl.texSubImage3D(gl.TEXTURE_2D_ARRAY,0,0,0,l++,S,S,1,gl.RGBA,gl.UNSIGNED_BYTE,g.canvas);
  leafy(g,{n:26,rx:165,ry:135,cy:200,r:66,sx:1,leaves:105,dark:[30,40,20],light:[118,132,62],trunk:'#40342a'});put();
  leafy(g,{n:24,rx:150,ry:150,cy:205,r:62,sx:1,leaves:105,dark:[40,48,24],light:[150,150,74],trunk:'#4a3d31'});put();
  conifer(g,{layers:62,w:196,droop:34,dark:[18,34,26],light:[84,112,72]});put();
  conifer(g,{layers:46,w:215,droop:14,dark:[24,38,24],light:[104,122,70]});put();
  leafy(g,{n:46,rx:120,ry:205,cy:238,r:44,sx:2.1,leaves:70,dark:[104,66,20],light:[232,186,82],trunk:'#6a5a48'});put();
  leafy(g,{n:24,rx:165,ry:120,cy:210,r:62,sx:1,leaves:105,dark:[98,42,22],light:[212,126,62],trunk:'#3c2f28'});put();
  leafy(g,{n:20,rx:180,ry:90,cy:360,r:70,sx:1,leaves:105,dark:[30,42,20],light:[128,142,66]});put();
  leafy(g,{n:18,rx:180,ry:80,cy:380,r:64,sx:1,leaves:95,dark:[84,60,26],light:[206,168,92]});put();
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);
  gl.generateMipmap(gl.TEXTURE_2D_ARRAY);gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
  for(const w of[gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D_ARRAY,w,gl.CLAMP_TO_EDGE);
  return t;
}
// car badge and number plate, one small picture
function badgeTexture(){
  const g=canvas(512,128);g.fillStyle='#111415';g.fillRect(0,0,512,128);
  g.fillStyle='#d9dcdd';g.font='600 46px "Saira Semi Condensed",Arial,sans-serif';g.textAlign='center';g.textBaseline='middle';
  'MARKHOR'.split('').forEach((c,i)=>g.fillText(c,46+i*70,33));
  g.fillStyle='#f3f1e6';g.fillRect(6,70,244,52);g.strokeStyle='#1c1c1c';g.lineWidth=3;g.strokeRect(9,73,238,46);
  g.fillStyle='#17191b';g.font='700 42px "Saira Semi Condensed",Arial,sans-serif';g.fillText('NJR 014',128,98);
  const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,gl.RGBA,gl.UNSIGNED_BYTE,g.canvas);gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);aniso(gl.TEXTURE_2D);
  return t;
}
