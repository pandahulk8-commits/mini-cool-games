'use strict';
// Maths, random numbers and small WebGL2 helpers shared by every other file.
const {sin,cos,tan,abs,min,max,sqrt,floor,round,ceil,exp,atan2,hypot,PI,sign,pow}=Math;
const TAU=PI*2;
const clamp=(v,a=0,b=1)=>v<a?a:v>b?b:v;
const lerp=(a,b,t)=>a+(b-a)*t;
const smooth=(a,b,x)=>{x=clamp((x-a)/(b-a));return x*x*(3-2*x)};
const mod=(a,n)=>((a%n)+n)%n;
const wrapA=a=>mod(a+PI,TAU)-PI;

let seed=7;
const rnd=()=>{seed=(seed+0x6D2B79F5)|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
const rr=(a,b)=>a+rnd()*(b-a);
const pick=a=>a[floor(rnd()*a.length)];

const hsh=(x,y)=>{let n=(Math.imul(x,374761393)+Math.imul(y,668265263))|0;n=Math.imul(n^n>>>13,1274126177);return((n^n>>>16)>>>0)/4294967296};
// value noise; also leaves its slope in nX, nY
let nX=0,nY=0;
function noise(x,y){
  const i=floor(x),j=floor(y),f=x-i,g=y-j;
  const u=f*f*f*(f*(f*6-15)+10),v=g*g*g*(g*(g*6-15)+10),du=30*f*f*(f*(f-2)+1),dv=30*g*g*(g*(g-2)+1);
  const a=hsh(i,j),b=hsh(i+1,j),c=hsh(i,j+1),d=hsh(i+1,j+1),k1=b-a,k2=c-a,k4=a-b-c+d;
  nX=du*(k1+k4*v);nY=dv*(k2+k4*u);
  return a+k1*u+k2*v+k4*u*v;
}
function fbm(x,y,o=4){let s=0,a=.5,t=0;for(let i=0;i<o;i++){s+=a*noise(x,y);t+=a;a*=.5;const X=1.6*x-1.2*y;y=1.2*x+1.6*y;x=X}return s/t}
// eroded-looking mountains: steep places get less fine detail
function crag(x,y,o=8){let s=0,b=1,dx=0,dy=0;for(let i=0;i<o;i++){const n=noise(x,y);dx+=nX;dy+=nY;s+=b*n/(1+dx*dx+dy*dy);b*=.5;const X=1.6*x-1.2*y;y=1.2*x+1.6*y;x=X}return s}

// ---------- 4x4 matrices, column major ----------
const M4={
  persp(fy,asp,n,f){const t=1/tan(fy/2);return new Float32Array([t/asp,0,0,0,0,t,0,0,0,0,(f+n)/(n-f),-1,0,0,2*f*n/(n-f),0])},
  view(e,f,roll=0){
    let rx=-f[2],rz=f[0];const l=hypot(rx,rz)||1;rx/=l;rz/=l;
    let r=[rx,0,rz],u=[r[1]*f[2]-r[2]*f[1],r[2]*f[0]-r[0]*f[2],r[0]*f[1]-r[1]*f[0]];
    if(roll){const c=cos(roll),s=sin(roll),a=r.map((v,i)=>v*c+u[i]*s),b=u.map((v,i)=>v*c-r[i]*s);r=a;u=b}
    const d=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
    return new Float32Array([r[0],u[0],-f[0],0,r[1],u[1],-f[1],0,r[2],u[2],-f[2],0,-d(r,e),-d(u,e),d(f,e),1]);
  },
  mul(a,b){const o=new Float32Array(16);for(let c=0;c<4;c++)for(let r=0;r<4;r++)o[c*4+r]=a[r]*b[c*4]+a[4+r]*b[c*4+1]+a[8+r]*b[c*4+2]+a[12+r]*b[c*4+3];return o},
  basis(r,u,f,p){return new Float32Array([r[0],r[1],r[2],0,u[0],u[1],u[2],0,f[0],f[1],f[2],0,p[0],p[1],p[2],1])}
};
// is a sphere at least partly on screen?
function planes(m){const p=[];for(const[a,s]of[[0,1],[0,-1],[1,1],[1,-1],[2,1]]){const q=[0,1,2,3].map(i=>m[i*4+3]+s*m[i*4+a]);const l=hypot(q[0],q[1],q[2]);p.push(q.map(v=>v/l))}return p}
const seen=(pl,x,y,z,r)=>pl.every(p=>p[0]*x+p[1]*y+p[2]*z+p[3]>-r);

// ---------- WebGL ----------
const cv=document.getElementById('cv');
const gl=cv.getContext('webgl2',{antialias:false,alpha:false,depth:false,stencil:false,powerPreference:'high-performance'});

function program(vs,fs){
  const mk=(t,src)=>{const s=gl.createShader(t);gl.shaderSource(s,'#version 300 es\n'+src);gl.compileShader(s);
    if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(s)+'\n'+src.split('\n').map((l,i)=>(i+2)+' '+l).join('\n').slice(0,6000));return s};
  const p=gl.createProgram();gl.attachShader(p,mk(gl.VERTEX_SHADER,'precision highp float;precision highp int;\n'+vs));gl.attachShader(p,mk(gl.FRAGMENT_SHADER,fs));gl.linkProgram(p);
  if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(p));
  const u={};for(let i=gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS)-1;i>=0;i--){const n=gl.getActiveUniform(p,i).name;u[n.replace('[0]','')]=gl.getUniformLocation(p,n)}
  return{p,u};
}
const buf=(data,type=gl.ARRAY_BUFFER,use=gl.STATIC_DRAW)=>{const b=gl.createBuffer();gl.bindBuffer(type,b);gl.bufferData(type,data,use);return b};

// Collects triangles. 16 numbers per corner: place, normal, shade, uv, colour, then layer/rough/metal/flag.
class Geo{
  constructor(){this.a=[];this.n=0;this.sets=new Map();this.use('0');this.mat(0)}
  use(k){let s=this.sets.get(k);if(!s)this.sets.set(k,s=[]);this.i=s;return this}
  mat(layer,col=[200,200,200],rough=.8,metal=0,flag=0){this.L=layer;this.C=col;this.R=rough*255;this.M=metal*255;this.G=flag;this.A=1;return this}
  v(x,y,z,nx,ny,nz,u=0,w=0){this.a.push(x,y,z,nx,ny,nz,this.A,u,w,this.C[0],this.C[1],this.C[2],this.L,this.R,this.M,this.G);return this.n++}
  quad(a,b,c,d){this.i.push(a,b,c,a,c,d)}
  tri(a,b,c){this.i.push(a,b,c)}
  // flat four-corner face; uv = [u0,v0,u1,v1]
  face(p,q,r,s,uv=[0,1,1,0]){
    const ax=q[0]-p[0],ay=q[1]-p[1],az=q[2]-p[2],bx=s[0]-p[0],by=s[1]-p[1],bz=s[2]-p[2];
    let nx=ay*bz-az*by,ny=az*bx-ax*bz,nz=ax*by-ay*bx;const l=hypot(nx,ny,nz)||1;nx/=l;ny/=l;nz/=l;
    this.quad(this.v(...p,nx,ny,nz,uv[0],uv[1]),this.v(...q,nx,ny,nz,uv[2],uv[1]),this.v(...r,nx,ny,nz,uv[2],uv[3]),this.v(...s,nx,ny,nz,uv[0],uv[3]));
  }
  // box in a local frame F={o,r,u,f}: x along r, y along u, z along f; uv in metres/sc
  box(F,x0,x1,y0,y1,z0,z1,sc=1,bottom=true){
    const P=(x,y,z)=>[F.o[0]+F.r[0]*x+F.u[0]*y+F.f[0]*z,F.o[1]+F.r[1]*x+F.u[1]*y+F.f[1]*z,F.o[2]+F.r[2]*x+F.u[2]*y+F.f[2]*z];
    const add=(n,c,uv)=>{const N=[0,1,2].map(i=>F.r[i]*n[0]+F.u[i]*n[1]+F.f[i]*n[2]);const k=c.map((p,i)=>this.v(...P(...p),...N,uv[i][0]/sc,uv[i][1]/sc));this.quad(...k)};
    const wall=(n,c)=>add(n,c,c.map(p=>[n[0]?p[2]:p[0],-p[1]]));
    wall([1,0,0],[[x1,y0,z0],[x1,y0,z1],[x1,y1,z1],[x1,y1,z0]]);wall([-1,0,0],[[x0,y0,z0],[x0,y0,z1],[x0,y1,z1],[x0,y1,z0]]);
    wall([0,0,1],[[x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1]]);wall([0,0,-1],[[x0,y0,z0],[x1,y0,z0],[x1,y1,z0],[x0,y1,z0]]);
    const flat=(n,y)=>{const c=[[x0,y,z0],[x1,y,z0],[x1,y,z1],[x0,y,z1]];add(n,c,c.map(p=>[p[0],p[2]]))};
    flat([0,1,0],y1);if(bottom)flat([0,-1,0],y0);
  }
  // surface of revolution around the frame's up axis; prof = [[radius,height],...]
  lathe(F,x,z,prof,seg=12,sc=1){
    const rows=[];let acc=0;
    for(let j=0;j<prof.length;j++){
      const a=prof[max(0,j-1)],b=prof[min(prof.length-1,j+1)];let nr=b[1]-a[1],ny=a[0]-b[0];const l=hypot(nr,ny)||1;nr/=l;ny/=l;
      if(j)acc+=hypot(prof[j][0]-prof[j-1][0],prof[j][1]-prof[j-1][1]);
      const row=[];
      for(let i=0;i<=seg;i++){const t=i/seg*TAU,c=cos(t),s=sin(t),R=prof[j][0],lx=x+R*c,lz=z+R*s,h=prof[j][1];
        row.push(this.v(...[0,1,2].map(k=>F.o[k]+F.r[k]*lx+F.u[k]*h+F.f[k]*lz),...[0,1,2].map(k=>F.r[k]*c*nr+F.u[k]*ny+F.f[k]*s*nr),i/seg*TAU*max(prof[0][0],.3)/sc,-acc/sc))}
      rows.push(row);
    }
    for(let j=1;j<rows.length;j++)for(let i=0;i<seg;i++)this.quad(rows[j-1][i],rows[j-1][i+1],rows[j][i+1],rows[j][i]);
  }
  build(){
    const b=new ArrayBuffer(this.n*32),f=new Float32Array(b),i8=new Int8Array(b),u8=new Uint8Array(b),a=this.a;
    for(let i=0,s=0,w=0,o=0;i<this.n;i++,s+=16,w+=8,o+=32){
      f[w]=a[s];f[w+1]=a[s+1];f[w+2]=a[s+2];
      i8[o+12]=round(a[s+3]*127);i8[o+13]=round(a[s+4]*127);i8[o+14]=round(a[s+5]*127);i8[o+15]=round((a[s+6]*2-1)*127);
      f[w+4]=a[s+7];f[w+5]=a[s+8];
      u8[o+24]=clamp(a[s+9],0,255);u8[o+25]=clamp(a[s+10],0,255);u8[o+26]=clamp(a[s+11],0,255);u8[o+27]=255;
      u8[o+28]=a[s+12];u8[o+29]=a[s+13];u8[o+30]=a[s+14];u8[o+31]=a[s+15];
    }
    let total=0;for(const s of this.sets.values())total+=s.length;
    const idx=new Uint32Array(total),part=new Map();let o=0;
    for(const[k,s]of this.sets){idx.set(s,o);part.set(k,{at:o*4,n:s.length});o+=s.length}
    const vao=gl.createVertexArray();gl.bindVertexArray(vao);buf(b);
    [[3,gl.FLOAT,false,0],[4,gl.BYTE,true,12],[2,gl.FLOAT,false,16],[4,gl.UNSIGNED_BYTE,true,24],[4,gl.UNSIGNED_BYTE,false,28]].forEach(([n,t,z,off],i)=>{gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,n,t,z,32,off)});
    buf(idx,gl.ELEMENT_ARRAY_BUFFER);gl.bindVertexArray(null);
    this.a=null;this.sets=null;
    return{vao,part,total,verts:this.n};
  }
}
const drawPart=p=>{if(p&&p.n)gl.drawElements(gl.TRIANGLES,p.n,gl.UNSIGNED_INT,p.at)};
