'use strict';
// Shaders and the order things are drawn in.
const SUN=(()=>{const a=2.45,e=.36;return[cos(a)*cos(e),sin(e),-sin(a)*cos(e)]})();

const COMMON=`
precision highp float;precision highp int;precision highp sampler2DArray;
uniform vec3 uCam,uSun;uniform float uT,uEnc;uniform sampler2D uNoise;uniform samplerCube uEnv;
const vec3 SC=vec3(2.15,1.72,1.24);
vec3 hemi(vec3 n){return mix(vec3(.20,.19,.17),vec3(.50,.58,.67),n.y*.5+.5);}
float cloudShade(vec2 p){return smoothstep(.28,.6,texture(uNoise,p*.00031+vec2(uT*.0005,.1)).b);}
vec3 haze(vec3 d){float s=max(dot(d,uSun),0.);return mix(vec3(.46,.55,.62),vec3(.98,.86,.70),pow(s,7.)*.62);}
vec3 fog(vec3 c,vec3 p){vec3 v=p-uCam;float l=length(v),h=mix(1.15,.40,smoothstep(8.,480.,p.y));return mix(haze(v/l),c,exp(-l*.00058*h));}
vec3 tone(vec3 c){c*=.95;c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14);return pow(clamp(c,0.,1.),vec3(.4545));}
vec4 outc(vec3 c){return vec4(uEnc>.5?sqrt(min(c,vec3(4.))*.25):tone(c),1.);}
vec3 env(vec3 d,float lod){vec3 c=textureLod(uEnv,d,lod).rgb;return c*c*4.;}
// diffuse + sun highlight + sky reflection
vec3 lit(vec3 alb,vec3 N,vec3 V,float ro,float me,float ao,vec3 P){
  float sh=cloudShade(P.xz),nl=max(dot(N,uSun),0.),nv=max(dot(N,V),.03);
  vec3 H=normalize(uSun+V);float nh=max(dot(N,H),0.),vh=max(dot(V,H),0.),a=max(ro*ro,.004),a2=a*a,q=nh*nh*(a2-1.)+1.;
  vec3 F0=mix(vec3(.04),alb,me),F=F0+(1.-F0)*pow(1.-vh,5.);
  vec3 sp=min(a2/(3.14*q*q)*.5/mix(2.*nl*nv,nl+nv,a),40.)*F*nl*SC*sh;
  vec3 c=alb*(1.-me)*(hemi(N)*ao+SC*nl*sh*.62)+min(sp,vec3(9.));
  if(ro<.8){vec3 G=F0+(max(vec3(1.-ro),F0)-F0)*pow(1.-nv,5.);c+=env(reflect(-V,N),ro*6.5)*G*ao;}
  return c;}
`;

const SKY_VS=`out vec2 vP;void main(){vP=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2))*2.-1.;gl_Position=vec4(vP,1.,1.);}`;
const SKY_FS=COMMON+`
in vec2 vP;uniform mat4 uIV;out vec4 o;
void main(){
  vec4 h=uIV*vec4(vP,1.,1.);vec3 d=normalize(h.xyz/h.w-uCam);float y=max(d.y,0.);
  vec3 c=mix(vec3(.60,.67,.70),vec3(.17,.28,.39),pow(y,.42));
  vec2 p=d.xz/(d.y+.13)*.075;
  float n=texture(uNoise,p+uT*.0009).b*.5+texture(uNoise,p*2.7+uT*.0016).b*.3+texture(uNoise,p*7.3).b*.2;
  float cl=smoothstep(.34,.60,n),sd=max(dot(d,uSun),0.);
  vec3 cc=mix(vec3(.95,.95,.93),vec3(.33,.38,.44),smoothstep(.40,.74,n));
  cc+=vec3(1.,.78,.5)*pow(sd,7.)*.55*(1.3-cl);
  c=mix(c,cc,cl*smoothstep(-.02,.2,d.y)*.92);
  c=mix(c,haze(d),smoothstep(.17,-.01,d.y)*.85);
  c+=vec3(1.,.83,.6)*(pow(sd,420.)*5.*(1.-cl*.8)+pow(sd,30.)*.4+pow(sd,6.)*.12);
  if(d.y<0.)c=mix(c,vec3(.075,.08,.082),smoothstep(0.,-.05,d.y));
  o=outc(c);}`;

const STAT_VS=`
layout(location=0)in vec3 aP;layout(location=1)in vec4 aN;layout(location=2)in vec2 aU;layout(location=3)in vec4 aC;layout(location=4)in vec4 aM;
uniform mat4 uVP;out vec3 vW,vN;out vec2 vU;out vec4 vC;flat out vec4 vM;
void main(){vW=aP;vN=aN.xyz;vU=aU;vC=vec4(aC.rgb*aC.rgb,aN.w*.5+.5);vM=aM;gl_Position=uVP*vec4(aP,1.);}`;
const STAT_FS=COMMON+`
in vec3 vW,vN;in vec2 vU;in vec4 vC;flat in vec4 vM;uniform sampler2DArray uTex;out vec4 o;
void main(){
  vec4 t=texture(uTex,vec3(vU,vM.x));
  if(vM.w>.5&&vM.w<1.5&&t.a<.42)discard;
  if(vM.w>1.5){o=outc(vC.rgb*3.4);return;}
  vec3 N=normalize(vN),v=uCam-vW;float l=length(v);vec3 V=v/l;if(dot(N,V)<0.)N=-N;
  if(vM.x>.5&&vM.x<8.5&&vM.x!=6.&&l<60.){ // bump from the height kept in alpha
    vec3 X=dFdx(vW),Y=dFdy(vW),a=cross(Y,N),b=cross(N,X);float D=dot(X,a),k=.05*(1.-l/60.);
    vec3 g=sign(D)*(dFdx(t.a)*a+dFdy(t.a)*b)*k;N=normalize(abs(D)*N-g);}
  vec3 alb=vC.rgb*t.rgb*t.rgb;
  float st=texture(uNoise,vec2(vW.x+vW.z,vW.y*.6)*.05).b;if(vM.x>.5&&vM.x<8.5)alb*=.72+.5*st;
  o=outc(fog(lit(alb,N,V,vM.y/255.,vM.z/255.,vC.a,vW),vW));}`;

const LAND_VS=`
layout(location=0)in vec3 aP;layout(location=1)in vec4 aN;layout(location=2)in vec2 aU;
uniform mat4 uVP;out vec3 vW,vN;out vec2 vU;void main(){vW=aP;vN=aN.xyz;vU=aU;gl_Position=uVP*vec4(aP,1.);}`;
const LAND_FS=COMMON+`
in vec3 vW,vN;in vec2 vU;uniform sampler2D uMN;uniform float uMt;out vec4 o;
void main(){
  float l=length(uCam-vW);vec3 N=normalize(uMt>.5?texture(uMN,vU).xyz*2.-1.:vN);
  vec4 a=texture(uNoise,vW.xz*.06),b=texture(uNoise,vW.xz*.0079),c=texture(uNoise,vec2(vW.x+vW.z*.7,vW.y*1.6)*.013);
  float nr=smoothstep(260.,10.,l);
  vec3 q=vec3(b.r-.5,0.,b.g-.5)*(uMt>.5?1.5:.7)+vec3(a.r-.5,0.,a.g-.5)*1.3*nr+vec3(c.r-.5,c.g-.5,c.r-.5)*.8;
  N=normalize(N-q*.75);
  float sl=1.-N.y,dt=.55+.9*a.b;
  vec3 rock=mix(vec3(.12,.115,.11),vec3(.34,.32,.29),c.b)*dt,grass=mix(vec3(.034,.044,.018),vec3(.112,.108,.048),b.b)*dt*(.7+.6*texture(uNoise,vW.xz*.23).b);
  vec3 alb;
  if(uMt>.5){
    float h=vW.y+(b.b-.5)*170.+(c.b-.5)*70.;
    alb=mix(vec3(.10,.115,.055)*dt,rock,smoothstep(.10,.30,sl+(b.b-.5)*.2));
    alb=mix(alb,vec3(.028,.046,.028)*(.5+1.*a.b),smoothstep(300.,150.,h)*smoothstep(.62,.40,sl));
    alb=mix(alb,vec3(.80,.85,.93),smoothstep(290.,410.,h+(N.y-.6)*150.)*smoothstep(.80,.45,sl));
  }else{
    alb=mix(grass,rock,smoothstep(.24,.44,sl+(b.b-.5)*.3));
    alb=mix(alb,vec3(.105,.082,.05)*dt,smoothstep(.55,.75,c.b)*.5);
    alb*=mix(.35,1.,smoothstep(.1,1.6,vW.y));
  }
  vec3 C=alb*(hemi(N)*(uMt>.5?1.:.85)+SC*max(dot(N,uSun),0.)*cloudShade(vW.xz)*.8);
  C=fog(C,vW);
  if(uMt>.5){ // a torn belt of cloud across the slopes
    float m=texture(uNoise,vec2(vU.x*9.+uT*.0012,vW.y*.0019)).b*.6+texture(uNoise,vec2(vU.x*31.-uT*.002,vW.y*.006)).b*.4;
    float k=smoothstep(.46,.72,m)*smoothstep(120.,230.,vW.y)*smoothstep(520.,330.,vW.y);
    C=mix(C,mix(vec3(.72,.77,.80),haze(normalize(vW-uCam)),.35),k*.85);}
  o=outc(C);}`;

const ROAD_VS=`
layout(location=0)in vec3 aP;layout(location=1)in vec3 aN;layout(location=2)in vec2 aR;layout(location=3)in vec2 aS;
uniform mat4 uVP;out vec3 vW,vN;out vec2 vR,vS;void main(){vW=aP;vN=aN;vR=aR;vS=aS;gl_Position=uVP*vec4(aP,1.);}`;
const ROAD_FS=COMMON+`
in vec3 vW,vN;in vec2 vR,vS;uniform float uBlur,uLen;uniform vec2 uGal;out vec4 o;
float dash(float x){return floor(x/12.)*5.+min(mod(x,12.),5.);}
float band(float x,float w,float f){return 1.-smoothstep(w,w+f,abs(x));}
void main(){
  float d=vR.x,s=vR.y;vec3 v=uCam-vW;float l=length(v);vec3 V=v/l;
  float st=1./(1.+uBlur*7.),fw=fwidth(d)*1.2+.012,near=smoothstep(38.,4.,l);
  vec4 n1=texture(uNoise,vec2(d*.31,s*.31*st)),n2=texture(uNoise,vW.xz*.037),n3=texture(uNoise,vW.xz*.0083+.31);
  float g=texture(uNoise,vec2(d*.53,s*.53*st)).a,g2=texture(uNoise,vec2(d*1.37,s*1.37*st)).a;
  float track=exp(-pow((abs(abs(d)-2.45)-.86)/.34,2.));
  vec3 alb=vec3(.088,.087,.086)*(.62+.42*n1.b+.42*n3.b)*(1.-.20*track)*(1.+(g-.5)*.9*near+(g2-.5)*1.1*near);
  // old repairs and sealed cracks
  float pt=smoothstep(.70,.715,texture(uNoise,vec2(d*.021+.13,s*.0047)).b);alb*=1.-.30*pt;
  float ck=abs(d-1.9-(n2.b-.5)*3.2-(texture(uNoise,vec2(s*.013,.37)).b-.5)*5.);alb*=1.-.6*band(ck,.025,fw)*smoothstep(.45,.6,n3.b);
  float jn=abs(mod(s,46.)-23.);alb*=1.-.5*band(jn,.03,fwidth(s)*1.2+.02+uBlur*.5)*near;
  // paint
  float b=max(fwidth(s)*.7,uBlur*.5+.03),wear=.45+.55*smoothstep(.22,.55,n1.b+(g-.5)*.4);
  float mk=max(band(abs(d)-4.78,.065,fw),band(d,.07,fw)*(dash(s+b)-dash(s-b))/(2.*b))*wear;
  float ss=min(s,uLen-s);
  if(ss<1.4)mk=mix(mk,step(.5,fract((floor(d/.7)+floor((s<100.?s+1.4:s-uLen+1.4)/.7))*.5)),1.-smoothstep(1.36,1.4,ss));
  alb=mix(alb,vec3(.60,.60,.56),mk*.92);
  alb*=1.-.4*smoothstep(4.95,5.5,abs(d));
  // rain water in the low spots
  float wet=smoothstep(.50,.64,n3.b*.62+n2.b*.42+track*.05-mk*.06)*(1.-pt*.4);
  float ro=mix(.46+.12*g,.075,wet);alb*=mix(1.,.5,wet);
  vec3 N=normalize(vN),W=vec3(n1.r-.5,0.,n1.g-.5)*.10+vec3(g-.5,0.,g2-.5)*.13*near;N=normalize(N+W*(1.-wet*.93));
  float gal=smoothstep(uGal.x-3.,uGal.x+5.,s)*smoothstep(uGal.y+3.,uGal.y-5.,s);
  float sh=cloudShade(vW.xz)*(1.-gal*.85),nl=max(dot(N,uSun),0.),nv=max(dot(N,V),.02);
  vec3 H=normalize(uSun+V);float nh=max(dot(N,H),0.),a=ro*ro,a2=a*a,q=nh*nh*(a2-1.)+1.;
  vec3 R=reflect(-V,N);R.y=abs(R.y);
  float F=.03+.97*pow(1.-nv,5.);
  vec3 E=env(normalize(R+vec3(0.,.02,0.)),mix(5.2,1.6,wet));
  // the wooded hillside covers the right half of the sky
  float side=dot(normalize(R.xz),vS);E=mix(E,vec3(.055,.068,.045),smoothstep(.12,.62,side)*smoothstep(.62,.12,R.y)*.82);
  float open=mix(1.,mix(.16,.75,smoothstep(3.,-7.,d))*(1.-.35*band(mod(s,7.5)-3.75,.5,1.5)*smoothstep(1.,-6.,d)),gal);
  E*=mix(1.,.22,gal);vec3 c=alb*(hemi(N)*open+SC*nl*sh*.62)+E*F*mix(.30,.92,wet)*open;
  c+=min(a2/(3.14*q*q)*.25/max(nl+nv*.6,.12),14.)*nl*SC*sh*(.05+.95*F)*mix(.55,1.,wet);
  o=outc(fog(c,vW));}`;

const WATER_VS=`layout(location=0)in vec4 aP;uniform mat4 uVP;out vec3 vW;out float vD;void main(){vW=aP.xyz;vD=aP.w;gl_Position=uVP*vec4(aP.xyz,1.);}`;
const WATER_FS=COMMON+`
in vec3 vW;in float vD;out vec4 o;
void main(){
  vec3 v=uCam-vW;float l=length(v);vec3 V=v/l;vec2 p=vW.xz;
  vec2 a=texture(uNoise,p*.021+vec2(uT*.011,uT*.006)).rg-.5,b=texture(uNoise,p*.083-vec2(uT*.017,uT*.02)).rg-.5,c=texture(uNoise,p*.31+vec2(uT*.05,-uT*.03)).rg-.5;
  float calm=texture(uNoise,p*.0042+uT*.0012).b,f=mix(.10,.30,calm);
  vec2 n=(a*1.1+b*.9*smoothstep(700.,60.,l)+c*.6*smoothstep(130.,8.,l))*f;
  vec3 N=normalize(vec3(-n.x,1.,-n.y));float nv=max(dot(N,V),.02),F=.02+.98*pow(1.-nv,5.);
  vec3 R=reflect(-V,N);R.y=abs(R.y)+.01;R=normalize(R);
  float q=dot(vW,R),t=-q+sqrt(max(q*q-dot(p,p)+1690000.,0.));
  vec3 E=env(normalize(vW+R*t),1.2+f*7.);
  float sh=cloudShade(p);
  vec3 deep=mix(vec3(.012,.115,.125),vec3(.05,.33,.31),smoothstep(26.,2.,vD))*(.55+.6*sh);
  vec3 C=mix(deep,E,F);
  C+=SC*sh*pow(max(dot(R,uSun),0.),mix(900.,160.,f))*6.;
  float foam=smoothstep(3.4,.6,vD+(texture(uNoise,p*.13+uT*.01).b-.5)*4.5)*smoothstep(.45,.6,texture(uNoise,p*.6-uT*.02).b);
  C=mix(C,vec3(.72,.78,.78),foam*.6);
  o=outc(fog(C,vW));}`;

const TREE_VS=`
layout(location=0)in vec2 aQ;layout(location=1)in vec4 aI;layout(location=2)in vec4 aJ;
uniform mat4 uVP;uniform vec3 uCam;uniform float uT;out vec3 vW,vN;out vec2 vQ;flat out vec2 vL;
void main(){
  vec2 k=uCam.xz-aI.xz;k/=max(length(k),.01);vec3 r=vec3(k.y,0.,-k.x);
  float fl=fract(aJ.w*3.7)<.5?-1.:1.,sw=sin(uT*1.3+aJ.w)*.012*aQ.y*aI.w;
  vec3 p=aI.xyz+r*(aQ.x*aJ.x*.5+sw)+vec3(0.,aQ.y*aI.w,0.);
  vW=p;vN=r*aQ.x*.75+vec3(0.,aQ.y*1.3-.25,0.)+vec3(k.x,0.,k.y)*.55;vQ=vec2(aQ.x*fl*.5+.5,1.-aQ.y);vL=aJ.yz;gl_Position=uVP*vec4(p,1.);}`;
const TREE_FS=COMMON+`
in vec3 vW,vN;in vec2 vQ;flat in vec2 vL;uniform sampler2DArray uTree;out vec4 o;
void main(){
  vec4 t=texture(uTree,vec3(vQ,vL.x));vec2 dx=dFdx(vQ)*512.,dy=dFdy(vQ)*512.;float lod=max(0.,.5*log2(max(dot(dx,dx),dot(dy,dy))));
  float a=t.a*(1.+lod*.22);if(a<.35)discard;
  vec3 alb=t.rgb/max(t.a,.02);alb*=alb*vL.y*1.12;
  vec3 N=normalize(vN),V=normalize(uCam-vW);float y=1.-vQ.y,sh=cloudShade(vW.xz);
  float nl=clamp(dot(N,uSun)*.6+.4,0.,1.),th=pow(max(dot(-V,uSun),0.),3.);
  vec3 c=alb*(hemi(N)*mix(.35,1.,smoothstep(.05,.7,y))+SC*sh*(nl*.9*mix(.45,1.,y)+th*.8));
  o=vec4(outc(fog(c,vW)).rgb,uEnc>.5?1.:clamp((a-.35)/max(fwidth(a),.0001)+.5,0.,1.));}`;

const CAR_VS=`
layout(location=0)in vec3 aP;layout(location=1)in vec4 aN;layout(location=2)in vec2 aU;layout(location=3)in vec4 aC;layout(location=4)in vec4 aM;
uniform mat4 uVP,uM;uniform vec3 uTilt,uHub[4];uniform vec2 uWheel;
out vec3 vW,vN,vL;out vec2 vU;out vec4 vC;flat out vec4 vM;
void main(){
  vec3 p=aP,n=aN.xyz;vL=aP;
  if(aM.w>19.5){int i=int(aM.w-19.5);float c=cos(uWheel.x),s=sin(uWheel.x);mat2 r=mat2(c,s,-s,c);p.yz=r*p.yz;n.yz=r*n.yz;
    if(i>1){c=cos(uWheel.y);s=sin(uWheel.y);r=mat2(c,-s,s,c);p.xz=r*p.xz;n.xz=r*n.xz;}p+=uHub[i];}
  else{vec3 q=p-vec3(0.,.3,0.);float a=uTilt.x,b=uTilt.y;q.xy+=vec2(q.y,-q.x)*a;q.yz+=vec2(-q.z,q.y)*b;n.xy+=vec2(n.y,-n.x)*a;n.yz+=vec2(-n.z,n.y)*b;p=q+vec3(0.,.3+uTilt.z,0.);}
  vW=(uM*vec4(p,1.)).xyz;vN=mat3(uM)*n;vU=aU;vC=vec4(aC.rgb*aC.rgb,aN.w*.5+.5);vM=aM;gl_Position=uVP*vec4(vW,1.);}`;
const CAR_FS=COMMON+`
in vec3 vW,vN,vL;in vec2 vU;in vec4 vC;flat in vec4 vM;
uniform sampler2D uBadge;uniform vec3 uPaint;uniform vec4 uLamp;uniform vec2 uSide;out vec4 o; // lamp: brake, reverse, open sky, tail
vec3 around(vec3 r,float lod){
  vec3 e=env(vec3(r.x,abs(r.y)+.015,r.z),lod);float s=dot(r.xz,uSide);
  e=mix(e,vec3(.045,.058,.036),smoothstep(.10,.6,s)*smoothstep(.72,.2,r.y)*.85);
  e=mix(e,vec3(.075,.078,.082),smoothstep(.03,-.10,r.y));return e*uLamp.z;}
float gap(float d,float w){return 1.-smoothstep(w,w+fwidth(d)*1.4,abs(d));}
void main(){
  vec3 N=normalize(vN),V=normalize(uCam-vW),alb=vC.rgb,em=vec3(0.);if(dot(N,V)<0.)N=-N;
  float ro=vM.y/255.,me=vM.z/255.,coat=0.,ao=vC.a;int f=int(vM.w+.5);vec3 L=vL;float ax=abs(L.x);
  if(f==1||f==6){alb=uPaint;ro=.30;me=.45;coat=1.;}
  if(f==1){
    float a=length(vec2(L.z+1.28,L.y-.345)),b=length(vec2(L.z-1.34,L.y-.335));
    if(ax>.58&&min(a,b)<.405)discard;
    float dark=0.,ln=0.;
    if(ax>.62){float e=min(a,b);ao*=smoothstep(.36,.52,e)*.4+.6;
      if(L.z>-.62&&L.z<.70&&L.y>.2&&L.y<.76)ln=max(gap(L.z-.62-(L.y-.5)*.12,.006),gap(L.z+.50+(L.y-.5)*.25,.006));
      if(L.z>-1.0&&L.z<-.56&&ax>.8){float h=.56+(L.z+.56)*-.10;dark=max(dark,smoothstep(.115,.10,abs(L.y-h))*smoothstep(-.60,-.66,L.z)*smoothstep(-1.02,-.93,L.z));} // side intake
      if(L.y<.205)dark=1.;}
    if(L.z<-2.02&&ax>.70&&ax<.87&&L.y>.415&&L.y<.545)dark=max(dark,step(.35,fract((L.y-.415)*23.)));
    if(L.z<-1.2&&L.y>.8)ln=max(ln,gap(ax-.72,.005));
    if(L.z>1.02&&L.y>.55)ln=max(ln,gap(ax-.60-(L.z-1.)*-.10,.005));
    if(L.z>2.02&&L.y>.385&&L.y<.445&&ax>.40){em=vec3(1.,.96,.88)*2.6;}
    else if(L.z>2.0&&L.y<.33&&ax<.60)dark=1.;
    alb=mix(alb,vec3(.006),max(ln,dark));coat*=1.-max(ln,dark*.8);me*=1.-dark;ro=mix(ro,.5,dark);}
  if(f==2){
    float w=vU.y,z=L.z;bool glass=false;alb=uPaint;ro=.30;me=.45;coat=1.;
    if(w>2.16&&((z>.17&&z<.90)||(z<-.57&&z>-1.24)))glass=true;
    if(w>.16&&w<1.74&&z<.66-(w-.2)*.34&&z>-.86+(w-.2)*.13&&abs(z+.27)>.022)glass=true;
    if(z<-1.25&&z>-1.80&&w>2.2){alb=vec3(.008);me=0.;ro=.6;coat=.1;}
    if(glass){alb=vec3(.006,.008,.009);me=0.;ro=.06;coat=1.6;}
  }
  if(f==3){float y=(fract((L.y-.612)/.056)*.056-.0185)/.0185,s=L.y>.766?1.:exp(-y*y*2.6);em=vec3(1.,.040+.05*s*uLamp.x,.022)*(uLamp.w*.62+uLamp.x*3.4)*(.16+1.1*s);alb=vec3(.16,.006,.005);}
  if(f==5){vec3 t=texture(uBadge,vU).rgb;alb=t*t;}
  float sh=cloudShade(vW.xz)*uLamp.z,nl=max(dot(N,uSun),0.),nv=max(dot(N,V),.03);
  vec3 H=normalize(uSun+V);float nh=max(dot(N,H),0.),a=ro*ro,a2=a*a,q=nh*nh*(a2-1.)+1.;
  vec3 F0=mix(vec3(.04),alb,me),R=reflect(-V,N);
  vec3 c=alb*(1.-me)*(hemi(N)*ao*uLamp.z+SC*nl*sh*.62)+around(R,1.+ro*6.)*(F0+(max(vec3(1.-ro),F0)-F0)*pow(1.-nv,5.))*ao;
  c+=min(a2/(3.14*q*q)*.5/mix(2.*nl*nv,nl+nv,a),30.)*F0*nl*SC*sh;
  if(coat>0.){float F=(.045+.955*pow(1.-nv,5.))*min(coat,1.)*(coat>1.?1.15:1.);c=c*(1.-F*.8)+around(R,.6)*F*mix(.5,1.,ao);c+=SC*sh*pow(nh,1400.)*9.*coat;}
  o=outc(fog(c+em,vW));}`;

// flat patch on the road under a car: shadow, plus the red glow of the lamps on damp tarmac
const PATCH_VS=`uniform mat4 uVP,uM;out vec2 vQ;void main(){vec2 q=vec2(gl_VertexID&1,gl_VertexID>>1);vQ=vec2(mix(-1.9,1.9,q.x),mix(-7.5,3.1,q.y));gl_Position=uVP*uM*vec4(vQ.x,.028,vQ.y,1.);gl_Position.z-=.0006*gl_Position.w;}`;
const PATCH_FS=`precision highp float;in vec2 vQ;uniform vec2 uK;out vec4 o;
void main(){vec2 q=abs(vec2(vQ.x,vQ.y-.0))-vec2(.84,2.12);float d=length(max(q,0.))+min(max(q.x,q.y),0.);float s=(1.-smoothstep(-.42,.42,d))*.90;
  float b=-2.2-vQ.y,g=0.;if(b>0.)g=(exp(-pow((abs(vQ.x)-.66)*2.6,2.))+.25*exp(-vQ.x*vQ.x*1.5))*exp(-b*.75)*smoothstep(0.,.3,b)*smoothstep(5.2,3.,b);
  o=vec4(vec3(1.,.07,.04)*g*uK.x,s*uK.y);}`;

const SPR_VS=`layout(location=0)in vec2 aQ;layout(location=1)in vec4 aA;layout(location=2)in vec4 aB;uniform mat4 uVP;uniform vec3 uR,uU;out vec2 vQ;out vec4 vC;flat out float vK;
void main(){vQ=aQ;vC=vec4(aB.rgb,abs(aB.a));vK=aB.a<0.?1.:0.;gl_Position=uVP*vec4(aA.xyz+(uR*aQ.x+uU*aQ.y)*aA.w,1.);}`;
const SPR_FS=`precision highp float;in vec2 vQ;in vec4 vC;flat in float vK;out vec4 o;void main(){float r=dot(vQ,vQ);if(r>1.)discard;float k=(1.-r);k*=k;if(vK<.5)k=k*.35+exp(-r*26.)*.9;o=vec4(vC.rgb*vC.a*k,vK*vC.a*k);}`;

const SKID_VS=`layout(location=0)in vec4 aP;uniform mat4 uVP;out float vA;void main(){vA=aP.w;gl_Position=uVP*vec4(aP.xyz,1.);gl_Position.z-=.0004*gl_Position.w;}`;
const SKID_FS=`precision highp float;in float vA;out vec4 o;void main(){o=vec4(0.,0.,0.,vA);}`;

const POST_VS=`out vec2 vP;void main(){vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));vP=p;gl_Position=vec4(p*2.-1.,0.,1.);}`;
const POST_FS=`precision highp float;in vec2 vP;uniform sampler2D uS;uniform vec4 uK;uniform vec2 uA;out vec4 o; // blur, full quality, flash, time; aspect
void main(){
  vec2 c=vP-vec2(.5,.60);vec3 s=texture(uS,vP).rgb;
  if(uK.y>.5){
    float r=length(c*uA);vec2 q=(vP-vec2(.5,.30))*vec2(uA.x,1.15);float car=smoothstep(.20,.36,length(q)); // keep the car sharp
    vec2 k=c*uK.x*smoothstep(.12,.75,r)*car;
    s+=texture(uS,vP-k*.25).rgb+texture(uS,vP-k*.5).rgb+texture(uS,vP-k*.75).rgb+texture(uS,vP-k).rgb;s*=.2;
    vec3 b=textureLod(uS,vP,3.5).rgb*.5+textureLod(uS,vP,5.).rgb*.5;b*=smoothstep(.62,1.05,max(b.r,max(b.g,b.b)));s+=b*.30;}
  float y=dot(s,vec3(.3,.59,.11));s=mix(vec3(y),s,1.10);s=mix(s,s*s*(3.-2.*s),.30);
  s*=mix(vec3(.985,1.,1.025),vec3(1.04,1.01,.965),smoothstep(.1,.8,y));
  s*=1.-.42*smoothstep(.42,1.02,length((vP-.5)*vec2(1.05,1.)*1.35));
  s+=(fract(sin(dot(gl_FragCoord.xy+uK.w,vec2(12.98,78.2)))*43758.5)-.5)*.018;
  o=vec4(mix(s,vec3(1.),uK.z),1.);}`;

// ---------- renderer ----------
const R={scale:1,full:true,w:0,h:0};
let W3; // the built world
const sprites=[];                     // [x,y,z,size, r,g,b,a]; a<0 = smoke, a>0 = light
const SK=700,skid={d:new Float32Array(SK*4*4),n:0,at:0,dirty:false};

function initPrograms(){
  const mk={sky:[SKY_VS,SKY_FS],stat:[STAT_VS,STAT_FS],land:[LAND_VS,LAND_FS],road:[ROAD_VS,ROAD_FS],water:[WATER_VS,WATER_FS],tree:[TREE_VS,TREE_FS],car:[CAR_VS,CAR_FS],patch:[PATCH_VS,PATCH_FS],spr:[SPR_VS,SPR_FS],skid:[SKID_VS,SKID_FS],post:[POST_VS,POST_FS]};
  R.p={};for(const k in mk)R.p[k]=program(...mk[k]);
  R.empty=gl.createVertexArray();
  // sprites
  R.sv=gl.createVertexArray();gl.bindVertexArray(R.sv);buf(new Float32Array([-1,-1,1,-1,-1,1,1,1]));gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
  R.sb=buf(new Float32Array(8*400),gl.ARRAY_BUFFER,gl.DYNAMIC_DRAW);for(const i of[1,2]){gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,4,gl.FLOAT,false,32,(i-1)*16);gl.vertexAttribDivisor(i,1)}
  // skid marks
  R.kv=gl.createVertexArray();gl.bindVertexArray(R.kv);R.kb=buf(skid.d,gl.ARRAY_BUFFER,gl.DYNAMIC_DRAW);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,4,gl.FLOAT,false,0,0);
  const ix=new Uint16Array(SK*6);for(let i=0;i<SK;i++)ix.set([0,1,2,1,3,2].map(v=>v+i*4),i*6);buf(ix,gl.ELEMENT_ARRAY_BUFFER);gl.bindVertexArray(null);
}
const tex=(unit,type,t)=>{gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(type,t)};
function use(name,v){
  const P=R.p[name];gl.useProgram(P.p);const u=P.u;
  if(u.uVP)gl.uniformMatrix4fv(u.uVP,false,v.vp);if(u.uCam)gl.uniform3fv(u.uCam,v.e);if(u.uSun)gl.uniform3fv(u.uSun,SUN);
  gl.uniform1f(u.uT,v.t);gl.uniform1f(u.uEnc,v.enc||0);
  gl.uniform1i(u.uNoise,0);gl.uniform1i(u.uEnv,1);gl.uniform1i(u.uTex,2);gl.uniform1i(u.uTree,3);gl.uniform1i(u.uMN,4);gl.uniform1i(u.uBadge,5);
  return u;
}

// one-off picture of sky and mountains in all directions, used for every reflection
function buildEnv(){
  const N=256,t=gl.createTexture();tex(1,gl.TEXTURE_CUBE_MAP,t);gl.texStorage2D(gl.TEXTURE_CUBE_MAP,9,gl.RGBA8,N,N);
  gl.texParameteri(gl.TEXTURE_CUBE_MAP,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
  const spare=gl.createTexture();tex(1,gl.TEXTURE_CUBE_MAP,spare);for(let i=0;i<6;i++)gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X+i,0,gl.RGBA8,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,null);gl.texParameteri(gl.TEXTURE_CUBE_MAP,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
  const fb=gl.createFramebuffer(),rb=gl.createRenderbuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.bindRenderbuffer(gl.RENDERBUFFER,rb);gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT24,N,N);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,rb);
  gl.viewport(0,0,N,N);gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);
  const e=[0,9,0],dirs=[[[1,0,0],[0,-1,0]],[[-1,0,0],[0,-1,0]],[[0,1,0],[0,0,1]],[[0,-1,0],[0,0,-1]],[[0,0,1],[0,-1,0]],[[0,0,-1],[0,-1,0]]];
  dirs.forEach(([f,u],i)=>{
    const r=[f[1]*u[2]-f[2]*u[1],f[2]*u[0]-f[0]*u[2],f[0]*u[1]-f[1]*u[0]],d=a=>-(a[0]*e[0]+a[1]*e[1]+a[2]*e[2]);
    const view=new Float32Array([r[0],u[0],-f[0],0,r[1],u[1],-f[1],0,r[2],u[2],-f[2],0,d(r),d(u),-d(f),1]);
    const v={vp:M4.mul(M4.persp(PI/2,1,2,6000),view),e,t:0,enc:1};
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_CUBE_MAP_POSITIVE_X+i,t,0);gl.clear(gl.DEPTH_BUFFER_BIT);
    drawLand(v,null);drawSky(v)});
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.deleteFramebuffer(fb);gl.deleteRenderbuffer(rb);
  tex(1,gl.TEXTURE_CUBE_MAP,t);gl.generateMipmap(gl.TEXTURE_CUBE_MAP);return t;
}
function invert(m){ // general 4x4 inverse
  const a=Array.from(m),o=new Float32Array(16),b=[];
  const A=(i,j)=>a[j*4+i];for(let i=0;i<4;i++)b.push([A(i,0),A(i,1),A(i,2),A(i,3),+(i===0),+(i===1),+(i===2),+(i===3)]);
  for(let c=0;c<4;c++){let p=c;for(let r=c;r<4;r++)if(abs(b[r][c])>abs(b[p][c]))p=r;[b[c],b[p]]=[b[p],b[c]];const k=b[c][c];b[c]=b[c].map(v=>v/k);for(let r=0;r<4;r++)if(r!==c){const q=b[r][c];b[r]=b[r].map((v,i)=>v-q*b[c][i])}}
  for(let i=0;i<4;i++)for(let j=0;j<4;j++)o[j*4+i]=b[i][4+j];return o;
}
function drawSky(v){const u=use('sky',v);gl.uniformMatrix4fv(u.uIV,false,invert(v.vp));gl.bindVertexArray(R.empty);gl.depthMask(false);gl.drawArrays(gl.TRIANGLES,0,3);gl.depthMask(true)}
function drawLand(v,pl){
  const u=use('land',v);gl.bindVertexArray(W3.hills.vao);gl.uniform1f(u.uMt,0);
  for(let c=0;c<CHUNKS;c++){const m=W3.mid[c];
    if(!pl||seen(pl,m.hx,m.hy,m.hz,250))drawPart(W3.hills.part.get('h'+c));
    if(!pl||seen(pl,m.x,m.y,m.z,75))drawPart(W3.hills.part.get('b'+c))}
  gl.bindVertexArray(W3.mtn.vao);gl.uniform1f(u.uMt,1);
  for(let c=0;c<16;c++){const a=(c+.5)/16*TAU;if(!pl||[[900,380],[1700,620],[2700,820]].some(([r,q])=>seen(pl,r*cos(a),220,r*sin(a),q)))drawPart(W3.mtn.part.get('m'+c))}
}

function target(){
  const w=max(2,round(cv.clientWidth*R.scale)),h=max(2,round(cv.clientHeight*R.scale));
  if(w===R.w&&h===R.h)return;R.w=w;R.h=h;cv.width=w;cv.height=h;
  if(R.ms){gl.deleteFramebuffer(R.ms);gl.deleteFramebuffer(R.rs);gl.deleteRenderbuffer(R.mc);gl.deleteRenderbuffer(R.md);gl.deleteTexture(R.tx)}
  const sm=min(4,gl.getParameter(gl.MAX_SAMPLES));
  R.ms=gl.createFramebuffer();R.mc=gl.createRenderbuffer();R.md=gl.createRenderbuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,R.ms);
  gl.bindRenderbuffer(gl.RENDERBUFFER,R.mc);gl.renderbufferStorageMultisample(gl.RENDERBUFFER,sm,gl.RGBA8,w,h);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.RENDERBUFFER,R.mc);
  gl.bindRenderbuffer(gl.RENDERBUFFER,R.md);gl.renderbufferStorageMultisample(gl.RENDERBUFFER,sm,gl.DEPTH_COMPONENT24,w,h);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,R.md);
  R.tx=gl.createTexture();tex(6,gl.TEXTURE_2D,R.tx);gl.texStorage2D(gl.TEXTURE_2D,floor(Math.log2(max(w,h)))+1,gl.RGBA8,w,h);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);for(const k of[gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,k,gl.CLAMP_TO_EDGE);
  R.rs=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,R.rs);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,R.tx,0);gl.bindFramebuffer(gl.FRAMEBUFFER,null);
}
function treesFrom(from,to){
  const n=to-from;if(n<=0)return;gl.bindBuffer(gl.ARRAY_BUFFER,W3.trees.b);
  gl.vertexAttribPointer(1,4,gl.FLOAT,false,32,from*32);gl.vertexAttribPointer(2,4,gl.FLOAT,false,32,from*32+16);gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,n);
}

// cam={e,f,roll,fov}, cars=[{m,paint,brake,rev,open,spin,steer,tilt,side,glow}]
function render(cam,cars,t,fx){
  target();
  const v={e:cam.e,t,enc:0};v.vp=M4.mul(M4.persp(cam.fov,R.w/R.h,.25,5200),M4.view(cam.e,cam.f,cam.roll));const pl=planes(v.vp);
  gl.bindFramebuffer(gl.FRAMEBUFFER,R.ms);gl.viewport(0,0,R.w,R.h);gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.disable(gl.BLEND);gl.clear(gl.DEPTH_BUFFER_BIT|gl.COLOR_BUFFER_BIT);
  tex(0,gl.TEXTURE_2D,W3.noise);tex(1,gl.TEXTURE_CUBE_MAP,W3.env);tex(2,gl.TEXTURE_2D_ARRAY,W3.mats);tex(3,gl.TEXTURE_2D_ARRAY,W3.leaf);tex(4,gl.TEXTURE_2D,W3.mtn.tex);tex(5,gl.TEXTURE_2D,W3.badge);
  // cars first: they cover the most
  let u=use('car',v);gl.bindVertexArray(W3.car.vao);gl.uniform3fv(u.uHub,AX.flat());
  for(const c of cars){if(!seen(pl,c.m[12],c.m[13]+.6,c.m[14],3))continue;
    gl.uniformMatrix4fv(u.uM,false,c.m);gl.uniform3fv(u.uPaint,c.paint);gl.uniform4f(u.uLamp,c.brake,c.rev||0,c.open,.75);gl.uniform2f(u.uWheel,c.spin,c.steer);gl.uniform3fv(u.uTilt,c.tilt);gl.uniform2fv(u.uSide,c.side);
    gl.drawElements(gl.TRIANGLES,W3.car.total,gl.UNSIGNED_INT,0)}
  // roadside, nearest pieces first
  u=use('stat',v);gl.bindVertexArray(W3.stat.vao);const list=[];
  for(let c=0;c<CHUNKS;c++){const m=W3.mid[c],d=hypot(m.x-cam.e[0],m.z-cam.e[2]);if(seen(pl,m.x,m.y,m.z,62)||W3.wide.has(c)&&seen(pl,m.x,m.y+10,m.z,140))list.push([d,c])}
  list.sort((a,b)=>a[0]-b[0]);
  for(const[d,c]of list){drawPart(W3.stat.part.get(c+'|0'));if(d<330)drawPart(W3.stat.part.get(c+'|1'))}
  drawPart(W3.stat.part.get('boats'));
  u=use('road',v);gl.uniform1f(u.uBlur,fx.smear);gl.uniform1f(u.uLen,T.len);gl.uniform2f(u.uGal,GAL[0]*T.len,GAL[1]*T.len);gl.bindVertexArray(W3.road.vao);gl.drawElements(gl.TRIANGLES,W3.road.n,gl.UNSIGNED_INT,0);
  // trees in driving order, so the near ones hide the far ones
  use('tree',v);gl.bindVertexArray(W3.trees.vao);gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);const k=W3.trees.first[mod(fx.chunk,CHUNKS)];treesFrom(k,W3.trees.n);treesFrom(0,k);gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
  drawLand(v,pl);
  use('water',v);gl.bindVertexArray(W3.water.vao);gl.drawElements(gl.TRIANGLES,W3.water.n,gl.UNSIGNED_INT,0);
  drawSky(v);
  // see-through things
  gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false);
  if(skid.n){gl.bindBuffer(gl.ARRAY_BUFFER,R.kb);if(skid.dirty){gl.bufferSubData(gl.ARRAY_BUFFER,0,skid.d);skid.dirty=false}use('skid',v);gl.bindVertexArray(R.kv);gl.drawElements(gl.TRIANGLES,skid.n*6,gl.UNSIGNED_SHORT,0)}
  u=use('patch',v);gl.bindVertexArray(R.empty);
  for(const c of cars){if(!seen(pl,c.m[12],c.m[13],c.m[14],8))continue;gl.uniformMatrix4fv(u.uM,false,c.m);gl.uniform2f(u.uK,.10+c.brake*.42,1);gl.drawArrays(gl.TRIANGLE_STRIP,0,4)}
  const n=min(sprites.length,400);
  if(n){const d=new Float32Array(n*8);for(let i=0;i<n;i++)d.set(sprites[i],i*8);gl.bindBuffer(gl.ARRAY_BUFFER,R.sb);gl.bufferSubData(gl.ARRAY_BUFFER,0,d);
    u=use('spr',v);const f=cam.f,l=hypot(f[0],f[2]),r=[-f[2]/l,0,f[0]/l];gl.uniform3fv(u.uR,r);gl.uniform3f(u.uU,-f[1]*f[0]/l,l,-f[1]*f[2]/l);gl.bindVertexArray(R.sv);gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,n)}
  gl.depthMask(true);gl.disable(gl.BLEND);gl.disable(gl.DEPTH_TEST);
  // to the screen
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER,R.ms);gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,R.rs);gl.blitFramebuffer(0,0,R.w,R.h,0,0,R.w,R.h,gl.COLOR_BUFFER_BIT,gl.NEAREST);
  gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER,[gl.COLOR_ATTACHMENT0,gl.DEPTH_ATTACHMENT]);
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,R.w,R.h);tex(6,gl.TEXTURE_2D,R.tx);gl.generateMipmap(gl.TEXTURE_2D);
  u=use('post',v);gl.uniform1i(u.uS,6);gl.uniform4f(u.uK,fx.blur,R.full?1:0,fx.flash||0,(t*60)%97);gl.uniform2f(u.uA,R.w>R.h?1.6:1,1);gl.bindVertexArray(R.empty);gl.drawArrays(gl.TRIANGLES,0,3);
}

async function buildAll(step){
  const say=async(p,f)=>{await step(p);return f()};
  W3={};
  buildTrack();
  W3.noise=await say(.06,noiseTexture);
  W3.mats=await say(.14,materialArray);
  W3.leaf=await say(.30,treeArray);
  W3.badge=badgeTexture();
  W3.car=await say(.46,buildCar);
  W3.stat=await say(.54,buildStatic);
  W3.road=buildRoad();W3.water=buildWater();
  W3.hills=await say(.64,buildHills);
  W3.mtn=await say(.72,buildMountains);
  W3.trees=await say(.84,buildTrees);
  W3.mid=Array.from({length:CHUNKS},(_,c)=>{const s=(c+.5)*T.len/CHUNKS,p=fr(s),h=hill(s,190);return{x:p.x,y:p.y+4,z:p.z,hx:h[0],hy:h[1]-20,hz:h[2]}});
  const ch=T.len/CHUNKS;W3.wide=new Set();for(let c=0;c<CHUNKS;c++){const z=zone((c+.5)*ch);if(z.village>.02||floor(GATE/ch)===c)W3.wide.add(c)}
  await say(.90,initPrograms);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT,4);
  tex(0,gl.TEXTURE_2D,W3.noise);tex(2,gl.TEXTURE_2D_ARRAY,W3.mats);tex(3,gl.TEXTURE_2D_ARRAY,W3.leaf);tex(4,gl.TEXTURE_2D,W3.mtn.tex);tex(5,gl.TEXTURE_2D,W3.badge);
  W3.env=await say(.95,buildEnv);
  await step(1);
}
