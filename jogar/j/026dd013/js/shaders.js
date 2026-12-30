// Shaders do jogo. As técnicas pedidas nos vídeos estão marcadas com [n]:
// [1] ruído procedural [2] normal map [3] roughness map [4] oclusão de ambiente
// [5] sombras direcionais suaves [6] subsurface scattering [7] reflexo planar
// [8] cáusticas [9] rim light de Fresnel [10] névoa volumétrica [11] bloom
// [12] ACES [13] instâncias [14] PBR [15] luz volumétrica [16] color grading

export const FRAME = `
layout(std140) uniform Frame{ mat4 uVP,uVPn,uPVP,uIVP,uV,uMV0,uMV1; vec4 uCam,uRes,uJit,uMoonD,uMoonC,uAmbT,uAmbB,uFog,uFogC,uMI,uWind,uGrid,uMap,uTog,uTog2,uMis,uPl,uClip,uSol; }; // uSol: poças, haze do sol, chave de exposição, claridade
`;
const LIGHTS = `
layout(std140) uniform Lights{ vec4 uL[192]; mat4 uLM[16]; };
uniform usampler2D uGridT; uniform sampler2DShadow uAtlas,uSh0,uSh1; uniform sampler2D uSkyV,uNoise,uHgt; uniform sampler2DArray uCaus;
float IGN(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(0.06711056,0.00583715)))); }
float hgt(vec2 w){ return texture(uHgt,(w-uMap.xy)*uMap.z).x; }
float skyVis(vec3 P){ float s=texture(uSkyV,(P.xz-uMap.xy)*uMap.z).x; return mix(s,1.0,smoothstep(5.0,15.0,P.y)); }
float gIgn;
// [5] PCF em espiral girada por pixel: penumbra macia, o TAA limpa o grão
float pcf(sampler2DShadow t, vec3 q, float R){ float s=0.0; for(int i=0;i<MTAPS;i++){ float a=float(i)*2.39996+gIgn*6.28318,r=sqrt((float(i)+0.5)/float(MTAPS))*R; s+=texture(t,vec3(q.xy+vec2(cos(a),sin(a))*r,q.z)); } return s/float(MTAPS); }
float moonSh(vec3 P, vec3 N){ if(uTog.z<0.0) return 1.0; vec3 q=(uMV0*vec4(P+N*0.05,1.0)).xyz; if(all(lessThan(abs(q.xy-0.5),vec2(0.48)))&&q.z<1.0) return pcf(uSh0,q-vec3(0,0,uMI.z),uMI.x); q=(uMV1*vec4(P+N*0.16,1.0)).xyz; if(all(lessThan(abs(q.xy-0.5),vec2(0.49)))&&q.z<1.0) return pcf(uSh1,q-vec3(0,0,uMI.w),uMI.y); return smoothstep(7.0,17.0,P.y)*0.55; }
float spotSh(int t, vec3 P, float d){ if(uTog.z<0.0) return 1.0; vec4 q=uLM[t]*vec4(P,1.0); vec3 c=q.xyz/q.w; vec2 o=vec2(float(t&3),float(t>>2))*0.25; vec2 lo=o+0.0015,hi=o+0.2485; float s=0.0; c.z-=0.00035+0.0009/max(d,0.5); for(int i=0;i<STAPS;i++){ float a=float(i)*2.39996+gIgn*6.28318,r=sqrt((float(i)+0.5)/float(STAPS))*SRAD; s+=texture(uAtlas,vec3(clamp(c.xy+vec2(cos(a),sin(a))*r,lo,hi),c.z)); } return s/float(STAPS); }
float D_G(float NH,float a){ float a2=a*a,d=NH*NH*(a2-1.0)+1.0; return a2/(3.14159*d*d); }
float V_S(float NV,float NL,float a){ float k=a*0.5; return 0.25/((NV*(1.0-k)+k)*(NL*(1.0-k)+k)); }
struct Surf{ vec3 P,N,V,alb,em; float r,m,ao,sss,wrap; vec3 trans; };
#ifdef DAY
vec3 ceuDia(vec3 d){ float h=max(d.y,0.0),s=max(dot(d,uMoonD.xyz),0.0); vec3 c=mix(vec3(0.60,0.76,0.95),mix(vec3(0.24,0.47,0.86),vec3(0.07,0.20,0.54),smoothstep(0.10,0.80,h)),1.0-exp(-h*5.6)); c+=vec3(1.0,0.82,0.56)*(pow(s,5.0)*0.16+pow(s,40.0)*0.45); return c*uSol.y; }
vec3 envc(vec3 R, float sv){ vec3 c=ceuDia(vec3(R.x,max(R.y,0.02),R.z)); float mata=smoothstep(0.42,0.10,R.y); vec3 verde=vec3(0.045,0.062,0.030)*uSol.y; c=mix(c,verde,mata*0.72); c=mix(uAmbB.rgb*0.8,c,smoothstep(-0.12,0.04,R.y)); return c*mix(0.16,1.0,sv); }
#else
vec3 envc(vec3 R, float sv){ float h=clamp(R.y,0.0,1.0); vec3 hz=uFogC.rgb*2.6+uAmbT.rgb*0.5; vec3 c=mix(hz,uAmbT.rgb*1.4,smoothstep(0.0,0.45,h)); c=mix(uAmbB.rgb,c,smoothstep(-0.15,0.05,R.y)); return c*mix(0.25,1.0,sv); }
#endif
// caminho único de luz para tudo: lua com sombra em cascata + luzes locais pela grade
float gSpc=1.0,gEnv=1.0,gTrA=0.0,gAmb=1.0;
vec4 shade(Surf s){
  float NV=max(dot(s.N,s.V),1e-3), a=max(s.r*s.r,0.002), sv=skyVis(s.P); vec3 F0=mix(vec3(0.04),s.alb,s.m), dc=s.alb*(1.0-s.m); vec3 dif=vec3(0.0),spc=vec3(0.0),tr=vec3(0.0);
  float caus=0.0, dep=uAmbB.w-s.P.y; if(uTog2.x>0.5&&dep>0.0){ vec2 cu=s.P.xz*0.30+s.N.xz*0.05; float fr=fract(uCam.w*0.32)*16.0; float c0=texture(uCaus,vec3(cu,floor(fr))).x,c1=texture(uCaus,vec3(cu,mod(floor(fr)+1.0,16.0))).x; caus=mix(c0,c1,fract(fr))*exp(-dep*0.9)*smoothstep(0.0,0.12,dep); }
  // lua
  { vec3 L=uMoonD.xyz; float nl=dot(s.N,L); float w=s.wrap; float d=max((nl+w)/((1.0+w)*(1.0+w)),0.0); float sh=(d>0.0||s.sss>0.0)?moonSh(s.P,s.N):0.0; vec3 E=uMoonC.rgb*uMoonD.w*sh; E*=1.0+caus*5.0; dif+=E*d; vec3 H=normalize(L+s.V); float n2=max(nl,0.0); if(n2>0.0){ float NH=max(dot(s.N,H),0.0),VH=max(dot(s.V,H),0.0); vec3 F=F0+(1.0-F0)*pow(1.0-VH,5.0); spc+=E*F*min(D_G(NH,a)*V_S(NV,n2,a),40.0)*n2*3.14159; }
    if(s.sss>0.0) tr+=E*s.sss*(pow(max(dot(-s.V,normalize(L+s.N*0.35)),0.0),3.0)*1.1+max(-nl,0.0)*0.30); }
  // luzes locais
  ivec2 c=ivec2(floor((s.P.xz-uGrid.xy)*uGrid.z)); int gn=int(uGrid.w);
  if(c.x>=0&&c.y>=0&&c.x<gn&&c.y<gn){ uvec4 ga=texelFetch(uGridT,ivec2(c.x*2,c.y),0),gb=texelFetch(uGridT,ivec2(c.x*2+1,c.y),0);
    for(int k=0;k<NLOC;k++){ uint id=k<4?ga[k]:gb[k-4]; if(id==255u) break; int j=int(id)*4; vec4 p=uL[j],q=uL[j+1],d=uL[j+2],o=uL[j+3]; vec3 lv=p.xyz-s.P; float d2=dot(lv,lv),x=d2*p.w; if(x>=1.0) continue; float w=(1.0-x)*(1.0-x),at=w/(d2+0.18); vec3 L=lv*inversesqrt(d2);
      // rebote no chão: preenche as sombras com a cor da lâmpada
      if(q.w>0.0){ vec3 bv=p.xyz+d.xyz*o.w-s.P; float b2=dot(bv,bv); dif+=q.rgb*q.w*w/(b2+2.2)*(dot(s.N,bv)*inversesqrt(b2+0.01)*0.5+0.5); }
      float cn=o.x<-1.5?1.0:smoothstep(o.x,o.y,dot(-L,d.xyz)); if(cn<=0.0) continue; float nl=dot(s.N,L),wr=s.wrap,df=max((nl+wr)/((1.0+wr)*(1.0+wr)),0.0); if(df<=0.0&&s.sss<=0.0) continue; float sh=d.w>=0.0?spotSh(int(d.w),s.P+s.N*(0.03+0.02*sqrt(d2)*0.2),sqrt(d2)):1.0; vec3 E=q.rgb*at*cn*sh*(1.0+caus*4.0); dif+=E*df;
      float n2=max(nl,0.0); if(n2>0.0){ float al=min(1.0,a+o.z/(sqrt(d2)*3.0)); vec3 H=normalize(L+s.V); float NH=max(dot(s.N,H),0.0),VH=max(dot(s.V,H),0.0); vec3 F=F0+(1.0-F0)*pow(1.0-VH,5.0); spc+=E*F*min(D_G(NH,al)*(a/al)*(a/al)*V_S(NV,n2,a),60.0)*n2*3.14159; }
      if(s.sss>0.0) tr+=E*s.sss*(pow(max(dot(-s.V,normalize(L+s.N*0.35)),0.0),3.0)*1.5+max(-nl,0.0)*0.45); } }
  
#ifdef DAY
  vec3 amb=mix(uAmbB.rgb*mix(0.45,1.0,sv),uAmbT.rgb*mix(0.20,1.0,sv),smoothstep(0.0,1.0,s.N.y*0.5+0.5)); amb=mix(amb*vec3(0.86,1.06,0.74),amb,smoothstep(0.15,0.75,sv));
#else
  vec3 amb=mix(uAmbB.rgb,uAmbT.rgb,s.N.y*0.5+0.5)*mix(0.10,1.0,sv);
#endif
   vec3 aD=amb*s.ao*dc; vec3 R=reflect(-s.V,s.N); vec3 Fe=F0+(max(vec3(1.0-s.r),F0)-F0)*pow(1.0-NV,5.0); vec3 aS=envc(R,sv)*Fe*s.ao*mix(1.0,0.35,s.r)*gEnv;
#ifdef DAY
  aS=mix(aS,vec3(dot(aS,vec3(0.3,0.5,0.2))),s.r*0.75); aD+=amb*s.trans*gTrA*s.ao; aD*=gAmb;
#endif
 
  if(dep>0.0){ vec3 ab=exp(-dep*vec3(1.5,0.95,1.25)); dif*=ab; aD*=ab; spc*=0.2; aS*=0.1; }
  vec3 col=dif*dc*mix(1.0,s.ao,0.55)+tr*s.trans*s.ao+spc*s.ao*gSpc+aD+aS+s.em; float t=dot(col,vec3(0.33)),am=dot(aD+aS+dif*dc*0.18,vec3(0.33)); return vec4(col,clamp(am/max(t,1e-5),0.0,0.98)); }
mat3 cotan(vec3 N, vec3 p, vec2 uv){ vec3 a=dFdx(p),b=dFdy(p); vec2 c=dFdx(uv),d=dFdy(uv); vec3 bp=cross(b,N),ap=cross(N,a); vec3 T=bp*c.x+ap*d.x,B=bp*c.y+ap*d.y; float k=inversesqrt(max(max(dot(T,T),dot(B,B)),1e-20)); return mat3(T*k,B*k,N); }
// gotas de chuva em poças e no lago
vec2 ripples(vec2 u, float t){ vec2 g=vec2(0.0); for(int l=0;l<2;l++){ vec2 p=u*(l==0?2.2:3.1)+float(l)*7.3; vec2 i=floor(p),f=fract(p)-0.5; vec3 h=fract(sin(vec3(dot(i,vec2(127.1,311.7)),dot(i,vec2(269.5,183.3)),dot(i,vec2(419.2,371.9))))*43758.5453); float tt=fract(t*(0.7+h.z*0.5)+h.x); vec2 d=f-(h.xy-0.5)*0.5; float r=length(d),w=r-tt*0.42; float e=sin(w*62.0)*exp(-w*w*480.0)*(1.0-tt)*step(0.35,h.z); g+=d/max(r,1e-3)*e; } return g; }
uniform sampler2D uRefl;
// [7] a mesma imagem espelhada serve ao lago e às poças, com correção de paralaxe
vec3 planar(vec3 P, vec3 N, vec3 V, float g, vec3 fb){ if(uTog2.z<0.5) return fb; vec3 R=reflect(-V,N); R.y=max(R.y,0.015); vec3 Q=P+R*g; Q.y=2.0*uClip.y-Q.y; vec4 c=uVPn*vec4(Q,1.0); if(c.w<0.01) return fb; vec2 u=c.xy/c.w*0.5+0.5; vec2 e=smoothstep(vec2(0.0),vec2(0.05),u)*smoothstep(vec2(1.0),vec2(0.95),u); vec3 r=texture(uRefl,u).rgb; return mix(fb,r,e.x*e.y); }
#ifdef REFL
void clipR(vec3 P){ if(P.y<uClip.x) discard; }
#else
void clipR(vec3 P){}
#endif
`;

const INST = `layout(location=0) in vec3 aPos; in vec4 aNrm; in vec2 aUV; in vec4 aMat; in vec4 aCol; in vec4 aI0,aI1,aI2,aI3;
vec3 iP(vec3 p){ return vec3(dot(aI0,vec4(p,1.0)),dot(aI1,vec4(p,1.0)),dot(aI2,vec4(p,1.0))); } vec3 iN(vec3 n){ return normalize(vec3(dot(aI0.xyz,n),dot(aI1.xyz,n),dot(aI2.xyz,n))); }
`;
// vento: balanço do galho + tremor das folhas
const WINDG = `vec3 wind(vec3 P, float w, float s){ if(w<=0.0) return P; float t=uWind.w; float g=0.55+0.45*sin(t*0.45+P.x*0.05+P.z*0.07); float a=sin(t*1.15+P.x*0.22+P.z*0.17+s*6.0)*0.10+sin(t*2.6+P.x*0.7+s*11.0)*0.035; float f=sin(t*6.3+dot(P,vec3(3.1,2.3,2.7)))*0.018; P.xz+=uWind.xy*(a+0.05)*w*g*uWind.z; P.y+=(f+a*0.25)*w*uWind.z; return P; }`;

export const VS_STATIC = FRAME + INST + `invariant gl_Position; out vec3 vP; out vec3 vN; out vec2 vU; flat out vec4 vM; out vec4 vC;
void main(){ vec3 P=iP(aPos); vP=P; vN=iN(aNrm.xyz); vU=aUV; vM=aMat; vC=vec4(aCol.rgb*aCol.rgb*aI3.rgb,aCol.a); gl_Position=uVP*vec4(P,1.0); }`;
export const FS_STATIC = FRAME + LIGHTS + `in vec3 vP; in vec3 vN; in vec2 vU; flat in vec4 vM; in vec4 vC; out vec4 o; uniform sampler2DArray uAlb,uNrm,uDet; uniform vec4 uTint;
// microdetalhe por material: camada, repetições por ladrilho, força
const vec3 DT[23]=vec3[23](vec3(1,9.3,0.9),vec3(1,7.1,0.9),vec3(0,6.7,0.9),vec3(0,5.3,0.8),vec3(0,10.7,0.85),vec3(0,8.0,1.0),vec3(2,5.2,1.0),vec3(2,5.2,0.7),vec3(2,4.8,0.85),vec3(0,5.3,0.7),vec3(0,4.0,0.8),vec3(4,5.45,0.55),vec3(3,8.3,0.9),vec3(4,4.5,0.7),vec3(1,9.3,0.9),vec3(0,8.0,0.7),vec3(4,4.5,0.6),vec3(4,1.36,0.5),vec3(0,5.2,0.7),vec3(0,5.3,0.6),vec3(1,2.5,0.8),vec3(4,5.45,0.22),vec3(4,2.3,0.35));
float h21(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
void main(){ clipR(vP); gIgn=IGN(gl_FragCoord.xy+uMis.x*5.588); vec3 Ng=normalize(vN),V=normalize(uCam.xyz-vP); float L=vM.x; int fl=int(vM.w+0.5); Surf s; s.P=vP; s.V=V; s.em=vec3(0.0); s.sss=0.0; s.wrap=0.0; s.trans=vec3(0.0); mat3 tb=cotan(Ng,vP,vU);
  if((fl&48)!=0){ // horizonte: janelas acesas da cidade e a catedral iluminada
    vec3 c; if((fl&32)!=0) c=vec3(0.55,0.60,0.80)*(0.10+0.55*exp(-vP.y*0.016))*(0.55+0.45*max(dot(Ng,normalize(vec3(0.3,0.1,0.9))),0.0))*0.55; else { vec2 g=vU*vec2(0.42,0.32); vec2 i=floor(g),f=fract(g); float r=h21(i),r2=h21(i+9.7); float w=step(0.22,f.x)*step(f.x,0.78)*step(0.30,f.y)*step(f.y,0.78); float on=step(0.72,r)*step(abs(Ng.y),0.5); vec3 wc=mix(vec3(1.0,0.62,0.30),vec3(0.75,0.88,1.0),step(0.70,r2)); c=vec3(0.010,0.012,0.018)+wc*w*on*(0.25+1.1*r2)*0.55; if(Ng.y<0.5&&fract(vU.y*0.32*0.142)<0.05) c+=vec3(0.02); } 
#ifdef DAY
    { float r=h21(floor(vP.xz*0.03)+3.1); vec3 par=mix(vec3(0.62,0.60,0.56),mix(vec3(0.70,0.62,0.52),vec3(0.50,0.54,0.58),step(0.6,r)),step(0.35,r)); if((fl&32)==0){ vec2 g=vU*vec2(0.42,0.32),f=fract(g); float w=step(0.20,f.x)*step(f.x,0.80)*step(0.28,f.y)*step(f.y,0.80)*step(abs(Ng.y),0.5); par=mix(par,vec3(0.10,0.13,0.16)+0.20*h21(floor(g)),w); par*=0.88+0.12*step(0.10,f.y); } else par=vec3(0.66,0.66,0.64)*(0.86+0.14*step(0.12,fract(vP.y*0.22))); c=par*(uMoonC.rgb*max(dot(Ng,uMoonD.xyz),0.0)*0.62+uAmbT.rgb*0.75); vec3 vis=normalize(vP-uCam.xyz); float fg=1.0-exp(-length(vP-uCam.xyz)*0.0034); o=vec4(mix(c,ceuDia(vec3(vis.x,0.035,vis.z)),fg*0.86),0.0); return; }
#endif
    vec3 hz=uFogC.rgb*2.4; float fg=1.0-exp(-length(vP-uCam.xyz)*0.0022); o=vec4(mix(c,hz,fg*0.75),0.0); return; }
  if((fl&2)!=0){ o=vec4(vC.rgb*vC.a*uTint.rgb*uTint.a,0.0); return; }
  float dst=length(uCam.xyz-vP),dk=DT[int(L)].z*smoothstep(11.0,2.5,dst); vec4 dt=vec4(0.5); vec4 A,Nn; if((fl&1)!=0){ vec3 w=pow(abs(Ng),vec3(5.0)); w/=w.x+w.y+w.z; vec3 q=vP*(L>14.5&&L<15.5?1.15:0.42); A=texture(uAlb,vec3(q.zy,L),uJit.z)*w.x+texture(uAlb,vec3(q.xz,L),uJit.z)*w.y+texture(uAlb,vec3(q.xy,L),uJit.z)*w.z; vec4 nx=texture(uNrm,vec3(q.zy,L),uJit.z),ny=texture(uNrm,vec3(q.xz,L),uJit.z),nz=texture(uNrm,vec3(q.xy,L),uJit.z); Nn=nx*w.x+ny*w.y+nz*w.z; vec3 tn=vec3(0.0,nx.y*2.0-1.0,nx.x*2.0-1.0)*w.x+vec3(ny.x*2.0-1.0,0.0,ny.y*2.0-1.0)*w.y+vec3(nz.x*2.0-1.0,nz.y*2.0-1.0,0.0)*w.z; vec3 dq=vP*3.33; float gz=gIgn; vec2 du=gz<w.x?dq.zy:gz<w.x+w.y?dq.xz:dq.xy; dt=texture(uDet,vec3(du,DT[int(L)].x),uJit.z*0.5); vec2 dn=(dt.xy*2.0-1.0)*dk; tn+=gz<w.x?vec3(0.0,dn.y,dn.x):gz<w.x+w.y?vec3(dn.x,0.0,dn.y):vec3(dn,0.0); s.N=normalize(Ng+tn*uTog.x*1.15); }
  else { A=texture(uAlb,vec3(vU,L),uJit.z); Nn=texture(uNrm,vec3(vU,L),uJit.z); vec2 n=Nn.xy*2.0-1.0; if(dk>0.01){ dt=texture(uDet,vec3(vU*DT[int(L)].y,DT[int(L)].x),uJit.z*0.5); n+=(dt.xy*2.0-1.0)*dk; } n*=uTog.x; s.N=normalize(tb*vec3(n,sqrt(max(0.05,1.0-min(dot(n,n),0.95))))); }
  // musgo de verdade: cresce para cima, nas fendas, perto da água e no pé dos troncos
  float mk=0.0; vec3 mAl=vec3(0.0); if((L==5.0||L==6.0||L==7.0)&&uTog2.w>0.5&&dst<70.0){ vec4 mz=texture(uNoise,vP.xz*0.19+vP.y*vec2(0.11,0.07)),mx=texture(uNoise,vP.xz*0.9+vP.y*0.6); float hy=vP.y-hgt(vP.xz);
    if(L==5.0) mk=smoothstep(0.585,0.715,0.26*smoothstep(-0.25,0.75,Ng.y)+0.30*mz.x+0.52*mx.x+0.16*(0.6-A.a)+0.06*smoothstep(1.0,0.0,vP.y-uAmbB.w)-0.04)*smoothstep(0.38,0.52,mz.x*0.4+mx.x*0.6); else mk=smoothstep(0.44,0.74,0.50*smoothstep(1.9,0.0,hy)+0.26*mz.x+0.46*mx.x-0.12+0.11*dot(Ng.xz,vec2(-0.77,-0.64)));
    if(mk>0.01){ vec3 aw=abs(Ng); vec2 mu=aw.y>max(aw.x,aw.z)?vP.xz:aw.x>aw.z?vP.zy:vP.xy; vec4 mA=texture(uAlb,vec3(mu*2.0,20.0),uJit.z),mN=texture(uNrm,vec3(mu*2.0,20.0),uJit.z); float hb=L==5.0?A.a:clamp(dot(A.rgb,vec3(0.47))-0.12,0.0,1.0); mk=smoothstep(0.0,0.34,mk*1.55-0.62+(0.5-hb)*0.75+(mA.a-0.4)*0.55); mAl=mA.rgb*mA.rgb; vec2 mn=(mN.xy*2.0-1.0)*uTog.x; vec3 up=abs(Ng.y)<0.9?vec3(0,1,0):vec3(1,0,0),t1=normalize(cross(up,Ng)),t2=cross(Ng,t1); vec3 nM=normalize(Ng+t1*mn.x+t2*mn.y); s.N=normalize(mix(s.N,nM,mk)); Nn.w=mix(Nn.w,mN.w,mk); Nn.z=mix(Nn.z,0.94,mk); } }
  vec3 al=A.rgb*A.rgb*mix(1.0,dt.z*2.0,dk*0.9*(1.0-mk)); al=mix(al,mAl,mk); if(uTog2.w<0.5) al=vec3(0.45); float tm=A.a*(1.0-mk); s.alb=al*mix(vec3(1.0),vC.rgb,tm); s.m=vM.z/255.0*mix(0.3,1.0,tm); s.r=clamp((uTog.y>0.5?Nn.z:0.75)*vM.y/128.0,0.05,1.0); s.ao=(abs(uTog.z)>0.5?Nn.w:1.0)*vC.a; if(uTog.y>0.5) s.r=clamp(s.r+(dt.w-0.5)*0.45*dk,0.05,1.0);
#ifdef DAY
  s.alb=max(s.alb,mix(vec3(0.020,0.020,0.022),vec3(0.085,0.087,0.092),smoothstep(0.4,0.8,s.m))); // de dia nem o preto é preto
#endif
  // terra roxa: respingo na base de tudo que toca o chão, escorridos nas paredes e variação larga de tom
  if(uTog2.w>0.5&&s.m<0.5){ vec4 mz=texture(uNoise,vP.xz*0.23+vP.y*0.17),my=texture(uNoise,vec2((vP.x+vP.z)*0.62,vP.y*0.045)); s.alb*=0.80+0.42*mz.x; float hy=vP.y-hgt(vP.xz); float hr=(fl&1)!=0?(L>14.5?0.13:0.36):0.62; float sp=smoothstep(hr,0.0,hy+(mz.y-0.5)*hr*0.88)*step(-0.4,hy)*smoothstep(0.75,-0.1,Ng.y)*(0.35+0.65*mz.z); s.alb=mix(s.alb,vec3(0.105,0.036,0.018)*(0.6+0.9*A.a),sp*0.62); s.r=mix(s.r,0.88,sp*0.6); if(abs(Ng.y)<0.4&&L>3.5) s.alb*=mix(1.0,0.62,smoothstep(0.52,0.72,my.x)*0.7); }
  // respingo e água escorrida: faces para cima ficam molhadas
  float up=smoothstep(0.35,0.95,s.N.y)*uAmbT.w*smoothstep(0.35,0.7,skyVis(vP)+0.25); s.alb*=mix(1.0,0.62,up*0.8); s.r=mix(s.r,min(s.r,0.22),up*0.65);
  // cáustica refletida nas superfícies perto da água
  if(uTog2.x>0.5&&vP.y<3.2&&s.N.y<0.35){ float b=hgt(vP.xz); if(b<uAmbB.w-0.1&&vP.y>uAmbB.w){ float fr=fract(uCam.w*0.32)*16.0; float c0=texture(uCaus,vec3(vP.xz*0.5+vP.y*0.25,floor(fr))).x; s.em+=s.alb*c0*c0*vec3(1.0,0.78,0.5)*0.30*(0.5-0.5*s.N.y)*exp(-(vP.y-uAmbB.w)*0.7); } }
  // refletido no tom do ambiente: [9] fio de luz nas bordas
  o=shade(s);
#ifndef DAY
  o.rgb+=uMoonC.rgb*uTog2.y*pow(1.0-max(dot(s.N,V),0.0),5.0)*0.05*s.ao*skyVis(vP);
#endif
}`;

export const VS_FOL = FRAME + INST + WINDG + `invariant gl_Position; out vec3 vP; out vec3 vN; out vec2 vU; flat out vec2 vM; out vec4 vC; uniform vec4 uTint;
void main(){ vec3 P=iP(aPos); float sc=length(aI1.xyz); P=wind(P,aNrm.w*uTint.w,aI3.w); 
#ifndef REFL
  // moita e capim cedem quando o jogador passa
  if(uTint.y>0.5){ vec2 d=P.xz-uPl.xz; float r=length(d); float k=smoothstep(0.95,0.15,r)*smoothstep(0.0,0.6,P.y-uPl.y); P.xz+=d/max(r,0.05)*k*0.38; P.y-=k*0.16; }
#endif
  vP=P; vN=iN(aNrm.xyz); vU=aUV; vM=vec2(aMat.x,aMat.z/255.0); vC=vec4(aCol.rgb*aI3.rgb,aCol.a); gl_Position=uVP*vec4(P,1.0); }`;
export const FS_FOL = FRAME + LIGHTS + `in vec3 vP; in vec3 vN; in vec2 vU; flat in vec2 vM; in vec4 vC; out vec4 o; uniform sampler2DArray uFol,uFon;
void main(){ clipR(vP); gIgn=IGN(gl_FragCoord.xy+uMis.x*5.588); vec4 A=texture(uFol,vec3(vU,vM.x),uJit.z); float w=max(fwidth(A.a),0.001); float al=clamp((A.a-0.5)/w+0.5,0.0,1.0); 
#ifndef PRE
  float near=smoothstep(0.25,0.9,length(uCam.xyz-vP)); if(al*near<gIgn*0.9+0.05) discard;
#endif
  vec4 n4=texture(uFon,vec3(vU,vM.x),uJit.z); vec3 N=normalize(vN),V=normalize(uCam.xyz-vP); vec2 n=(n4.xy*2.0-1.0)*uTog.x; mat3 tb=cotan(N,vP,vU); Surf s; s.P=vP; s.V=V; s.N=normalize(tb*vec3(n*0.8,1.0)); if(dot(s.N,V)<0.0) s.N=normalize(s.N-V*dot(s.N,V)*1.6); 
  s.alb=A.rgb*A.rgb*vC.rgb; if(uTog2.w<0.5) s.alb=vec3(0.10,0.16,0.06); s.alb*=mix(1.0,0.82,uAmbT.w); s.em=vec3(0.0); float dl=length(uCam.xyz-vP); s.r=mix(mix(0.66,0.46,uAmbT.w),0.86,smoothstep(7.0,30.0,dl)); if(uTog.y<0.5) s.r=0.85; s.m=0.0; s.ao=vC.a; s.wrap=0.35; s.sss=uTog.w*vM.y*mix(0.75,0.16,smoothstep(18.0,60.0,dl)); 
#ifdef DAY
  s.alb=mix(vec3(dot(s.alb,vec3(0.3,0.6,0.1))),s.alb,0.80); s.trans=s.alb*vec3(1.18,1.26,0.58);
#else
  s.trans=s.alb*vec3(1.25,1.38,0.50);
#endif
  gSpc=0.34; gEnv=0.55; // [6]
#ifdef DAY
  gTrA=0.95; gAmb=1.25; s.ao=mix(s.ao,1.0,0.25); s.sss*=1.25;
#endif
 
  o=shade(s); }`;

// só profundidade: decide o que fica na frente antes de calcular luz, cada pixel é iluminado uma vez
export const FS_FPRE = FRAME + `in vec3 vP; in vec2 vU; flat in vec2 vM; uniform sampler2DArray uFol; float IGN(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(0.06711056,0.00583715)))); }
void main(){ float ig=IGN(gl_FragCoord.xy+uMis.x*5.588); float a=texture(uFol,vec3(vU,vM.x),uJit.z).a; float w=max(fwidth(a),0.001); float al=clamp((a-0.5)/w+0.5,0.0,1.0); float near=smoothstep(0.25,0.9,length(uCam.xyz-vP));
  // folhagem entre a câmera e o jogador fica rala: escondido na moita dá para ver onde ele está
  if(uPl.w>0.0){ vec3 b=vec3(uPl.x,uPl.y+uPl.w,uPl.z)-uCam.xyz,q=vP-uCam.xyz; float t=dot(q,b)/max(dot(b,b),0.01); if(t>0.02&&t<0.95){ float R=mix(0.20,0.66,t); near*=mix(0.14,1.0,smoothstep(R*0.55,R,length(q-b*t))); } }
  if(al*near<ig*0.9+0.05) discard; }`;

// ---------- terreno ----------
export const VS_TER = FRAME + `invariant gl_Position; layout(location=0) in vec3 aPos; in vec4 aNrm; out vec3 vP; out vec3 vN; void main(){ vP=aPos; vN=aNrm.xyz; gl_Position=uVP*vec4(aPos,1.0); }`;
export const FS_TER = FRAME + LIGHTS + `in vec3 vP; in vec3 vN; out vec4 o; uniform sampler2DArray uAlb,uNrm,uDet; uniform sampler2D uSpl,uEnv;
void main(){ gIgn=IGN(gl_FragCoord.xy+uMis.x*5.588); vec2 w=vP.xz,mu=(w-uMap.xy)*uMap.z; vec3 Ng=normalize(vN),V=normalize(uCam.xyz-vP); float dist=length(uCam.xyz-vP);
  vec4 sd=(0.5-texture(uSpl,mu))*4.0,ev=texture(uEnv,mu),n1=texture(uNoise,w*0.115),n2=texture(uNoise,w*0.83+0.31),n3=texture(uNoise,w*0.031); float e=(n2.x-0.5)*0.42+(n1.y-0.5)*0.30; float mb=exp2(uJit.z); vec2 wu=w-Ng.xz/(1.0+Ng.y)*clamp(vP.y-uAmbB.w,-2.5,0.6),dx=dFdx(wu)*mb,dy=dFdy(wu)*mb; // no barranco a textura acompanha a ladeira em vez de esticar
  // [1] camada de base: serrapilheira x capim x lama
  #define TX(T,l,s) textureGrad(T,vec3(wu*s,l),dx*s,dy*s)
  vec4 aL=TX(uAlb,0.0,0.3846),nL=TX(uNrm,0.0,0.3846); float gr=clamp(ev.r+(n1.x-0.5)*0.9*step(0.02,ev.r),0.0,1.0); if(gr>0.02){ vec4 aG=TX(uAlb,1.0,0.5),nG=TX(uNrm,1.0,0.5); float k=smoothstep(-0.18,0.18,(aG.a+gr*1.5-0.75)-(aL.a+(1.0-gr)*0.9-0.45)); aL=mix(aL,aG,k); nL=mix(nL,nG,k); }
  float shore=smoothstep(uAmbB.w+0.34,uAmbB.w+0.02,vP.y+(n2.x-0.5)*0.20); if(shore>0.01){ vec4 aM=TX(uAlb,14.0,0.3846),nM=TX(uNrm,14.0,0.3846); aL=mix(aL,aM,shore); nL=mix(nL,nM,shore); }
  float por=1.0,pud=0.0; vec4 kd=sd; float wt=0.0,ly=-1.0,sc=0.5; float dm=min(min(kd.x,kd.y),kd.z);
  float wC=smoothstep(0.16,-0.16,kd.x+e),wK=smoothstep(0.05,-0.05,kd.y+e*0.28),wP=smoothstep(0.03,-0.03,kd.z),wD=smoothstep(0.55,-0.45,kd.w+e*1.2);
  if(wD>0.01){ vec4 aM=TX(uAlb,14.0,0.3846),nM=TX(uNrm,14.0,0.3846); float k=smoothstep(-0.12,0.12,wD*1.6-0.75+(aM.a-aL.a)*0.6); aL=mix(aL,aM,k*0.85); nL=mix(nL,nM,k*0.85); pud=max(pud,k*0.55); }
  if(wC>0.01){ ly=2.0;sc=0.5;wt=wC;pud=0.85; } if(wK>0.5){ ly=4.0;sc=0.3125;wt=wK;pud=0.95; } if(wP>0.5){ ly=3.0;sc=0.625;wt=wP;pud=0.6; } if(ev.b>0.5){ ly=19.0;sc=0.625;wt=1.0;pud=0.0; }
  float hB=aL.a; vec2 off=vec2(0.0);
#ifdef POM
  // relevo por paralaxe nos paralelepípedos perto da câmera
  if(ly>1.5&&ly<4.5&&dist<9.0){ float D=(ly<2.5?0.045:0.012)*smoothstep(9.0,5.0,dist); vec2 st=-V.xz/max(V.y,0.25)*D/7.0; float h=1.0; for(int i=0;i<7;i++){ float t=textureGrad(uAlb,vec3((w+off)*sc,ly),dx*sc,dy*sc).a; if(t>h) break; h-=1.0/7.0; off+=st; } }
#endif
  if(ly>=0.0){ vec2 q=w+off; vec4 aP=textureGrad(uAlb,vec3(q*sc,ly),dx*sc,dy*sc),nP=textureGrad(uNrm,vec3(q*sc,ly),dx*sc,dy*sc); float lit=smoothstep(0.62,0.80,n1.z*0.6+n2.y*0.45)*(ly==2.0?0.75:0.40)*(1.0-smoothstep(-0.2,-1.3,dm)*0.75); float k=smoothstep(-0.10,0.10,(aP.a*0.8+wt*1.7-0.85)-(hB*0.8*(0.45+lit)+lit*0.32)); aL=mix(aL,aP,k); nL=mix(nL,nP,k); por=mix(1.0,0.55,k); }
  vec2 n=(nL.xy*2.0-1.0)*(ly>=0.0?1.15:1.0); float dk=smoothstep(10.0,2.0,dist); vec4 dt=vec4(0.5); if(dk>0.01){ dt=texture(uDet,vec3(w*3.37+n1.xy*0.05,por<0.8?0.0:1.0),uJit.z*0.5); n+=(dt.xy*2.0-1.0)*dk*0.95; } n*=uTog.x; vec3 al=aL.rgb*aL.rgb*mix(1.0,dt.z*2.0,dk*0.95); if(uTog2.w<0.5) al=vec3(0.22,0.20,0.17); al*=0.70+0.58*n3.x; al=mix(al,al*vec3(1.25,0.82,0.66),smoothstep(0.50,0.72,n1.y)*0.55); float r=uTog.y>0.5?clamp(nL.z+(dt.w-0.5)*0.4*dk,0.05,1.0):0.8,ao=abs(uTog.z)>0.5?nL.w:1.0;
#ifdef DAY
  if(ly==2.0){ al*=vec3(0.88,0.82,0.74); r=mix(r,0.90,0.55); } else if(ly==4.0) al*=vec3(0.92,0.87,0.79);
#endif
  // terra roxa junta no fundo do sulco e na beira da trilha
  if(ly>=0.0&&uTog2.w>0.5){ float bx=ly==2.0?smoothstep(0.62,0.22,aL.a):smoothstep(0.42,0.12,aL.a); float bd=smoothstep(-0.9,0.0,dm)*smoothstep(0.30,0.70,n1.x*0.6+n2.y*0.5); float tr=clamp(bx*(0.35+0.65*n1.z)+bd*0.55,0.0,0.88); al=mix(al,vec3(0.200,0.074,0.040)*(0.55+0.9*n2.x),tr); r=mix(r,0.93,tr*0.8); }
  // [14] chão molhado: poros escurecem, sulcos viram espelho
  float W=uAmbT.w,bei=smoothstep(uAmbB.w+0.20,uAmbB.w+0.03,vP.y+(n2.x-0.5)*0.16+0.02*sin(uCam.w*0.9+w.x*0.8+w.y*0.6)); al*=mix(1.0,0.55,bei); r=mix(r,0.24,bei*0.75); al*=mix(1.0,mix(0.58,0.74,1.0-por),W); r=mix(r,r*mix(0.62,0.42,1.0-por),W*(1.0-0.85*gr*step(ly,-0.5))); 
#ifdef DAY
  float pm=smoothstep(0.800,0.850,n1.x*0.55+n3.y*0.45+n2.x*0.10+ev.a*0.25)*pud*1.05;
#else
  float pm=smoothstep(0.50,0.66,n1.x*0.55+n3.y*0.45+n2.x*0.10+ev.a*0.25)*pud*uSol.x;
#endif
  float lvl=pm*1.12-aL.a*0.72; float water=smoothstep(0.02,0.16,lvl)*step(uAmbB.w,vP.y);
#ifdef DAY
  // borda úmida em volta da poça: pedra escura e com brilho
  float umi=smoothstep(-0.34,0.03,lvl)*smoothstep(0.05,0.5,pm)*step(uAmbB.w,vP.y); al*=mix(1.0,0.52,umi); r=mix(r,r*0.55,umi);
#endif
  Surf s; s.P=vP; s.V=V; vec3 N=normalize(vec3(n.x,1.0,n.y)); N=normalize(vec3(N.x+Ng.x,N.y*Ng.y,N.z+Ng.z)); vec2 rp=dist<16.0&&uMoonC.w>0.01?ripples(w,uCam.w)*uMoonC.w*0.35:vec2(0.0); vec3 Nw=normalize(vec3(Ng.x*0.2+rp.x,1.0,Ng.z*0.2+rp.y)); s.N=normalize(mix(N,Nw,water)); 
#ifdef DAY
  s.alb=al*mix(1.0,0.80,water);
#else
  s.alb=al*mix(1.0,0.55,water);
#endif
  s.r=mix(r,0.05,water); s.m=0.0; s.ao=mix(ao,1.0,water*0.7); s.em=vec3(0.0); s.sss=0.0; s.wrap=0.0; s.trans=vec3(0.0);
#ifdef DAY
  gEnv=1.0-water; // na poça o espelho vem só do reflexo planar
#endif
  o=shade(s); float NV=max(dot(s.N,V),0.0); float gl=max(water,(1.0-por)*W*0.30*smoothstep(0.75,0.30,r)); if(gl>0.01&&vP.y>uAmbB.w){ vec3 fb=envc(reflect(-V,s.N),skyVis(vP)); float F=0.02+0.98*pow(1.0-NV,5.0); vec3 nn=normalize(mix(Nw,s.N,0.35*(1.0-water))); vec3 rf=planar(vP,nn,V,7.0,fb);
#ifdef DAY
    rf=mix(rf,vec3(dot(rf,vec3(0.3,0.5,0.2))),0.45)*0.92;
#endif
    o.rgb=mix(o.rgb,rf,clamp(F*gl*1.25,0.0,1.0)); }
}`;

// ---------- água ----------
export const VS_WAT = FRAME + `layout(location=0) in vec3 aPos; out vec3 vP; void main(){ vP=aPos; gl_Position=uVP*vec4(aPos,1.0); }`;
export const FS_WAT = FRAME + LIGHTS + `in vec3 vP; out vec4 o; uniform sampler2D uWN; uniform sampler2DArray uFol; uniform vec4 uBo[10];
vec3 hs3(vec2 i){ return fract(sin(vec3(dot(i,vec2(127.1,311.7)),dot(i,vec2(269.5,183.3)),dot(i,vec2(419.2,371.9))))*43758.5453); }
// [7] espelho do lago: perto da borda da tela repete a última linha em vez de clarear, e a imagem escorre na vertical como em água de verdade
vec3 espelho(vec3 P, vec3 N, vec3 V, float g, vec3 fb, float sm){ if(uTog2.z<0.5) return fb; vec3 R=reflect(-V,N); R.y=max(R.y,0.015); vec3 Q=P+R*g; Q.y=2.0*uClip.y-Q.y; vec4 c=uVPn*vec4(Q,1.0); if(c.w<0.01) return fb; vec2 u=c.xy/c.w*0.5+0.5; vec2 fo=max(abs(u-0.5)-0.5,vec2(0.0)); float k=smoothstep(0.30,0.02,max(fo.x,fo.y)); float a=(gIgn-0.5)*sm,b=(fract(gIgn+0.5)-0.5)*sm; vec3 r=texture(uRefl,clamp(u+vec2(0.0,a),0.004,0.996)).rgb*0.5+texture(uRefl,clamp(u+vec2(0.0,b),0.004,0.996)).rgb*0.5; return mix(fb,r,k); }
void main(){ gIgn=IGN(gl_FragCoord.xy+uMis.x*5.588); vec2 w=vP.xz; float dep=uAmbB.w-hgt(w); if(dep<-0.03) discard; vec3 V=uCam.xyz-vP; float dist=length(V); V/=dist; float t=uCam.w;
  // rajada: manchas encrespadas que correm o lago, entre trechos lisos
  float raj=smoothstep(0.36,0.64,texture(uNoise,w*0.015-vec2(t*0.0040,t*0.0024)).x*0.60+texture(uNoise,w*0.043-vec2(t*0.0072,t*0.0050)).y*0.40);
  // ondas em cinco escalas, da marola larga ao encrespado de dois dedos, que só se vê de perto
  vec2 a=texture(uWN,w*0.085+vec2(t*0.011,t*0.007)).xy-0.5,b=texture(uWN,w*0.21-vec2(t*0.016,-t*0.012)).xy-0.5,c=texture(uWN,w*0.62+vec2(-t*0.03,t*0.022)).xy-0.5; vec2 g=(a*0.92+b*0.72)*mix(0.74,1.12,raj)+c*0.55*mix(0.40,1.35,raj)*smoothstep(38.0,8.0,dist);
#ifdef FINA
  if(dist<17.0){ vec2 d=texture(uWN,w*1.87+vec2(t*0.058,-t*0.046)).xy-0.5; g+=d*0.46*mix(0.22,1.55,raj)*smoothstep(17.0,5.0,dist); if(dist<7.0){ vec2 e=texture(uWN,vec2(w.y,-w.x)*4.9-vec2(t*0.11,-t*0.13)).xy-0.5; g+=e*0.36*mix(0.18,1.45,raj)*smoothstep(7.0,2.0,dist); } }
#endif
  g*=0.30*uTog.x*mix(0.42,1.0,smoothstep(0.02,0.45,dep)); if(dist<22.0&&uMoonC.w>0.01) g+=ripples(w*0.8,t)*uMoonC.w*0.22;
  // anéis: peixe que belisca a flor da água e a marola que bate nos pedalinhos e caiaques
  if(dist<28.0&&dep>0.15){ vec2 p=w/5.5,i=floor(p),f=(p-i-0.5)*5.5; vec3 h=hs3(i); float T=t*(0.075+0.05*h.z)+h.x*7.0,k=fract(T)*13.0; if(k<3.4){ vec3 z=hs3(i+floor(T)*3.7); vec2 d=f-(z.xy-0.5)*2.4; float r=length(d),q=r-k*0.40; g+=d/max(r,1e-3)*sin(q*36.0)*exp(-q*q*64.0)*0.15*smoothstep(3.4,0.6,k)*smoothstep(0.0,0.12,k); } }
  if(dist<40.0) for(int i=0;i<10;i++){ vec4 q=uBo[i]; if(q.w<=0.0) break; vec2 d=w-q.xy; float r=length(d),u=r-q.z; if(u>2.6) continue; g+=d/max(r,1e-3)*sin(u*17.0-t*3.1+q.w)*exp(-max(u,0.0)*1.45)*0.050*smoothstep(-0.9,-0.1,u); }
  vec3 N=normalize(vec3(g.x,1.0,g.y)); float NV=max(dot(N,V),0.02),F=0.02+0.98*pow(1.0-NV,5.0); vec3 fb=envc(reflect(-V,N),1.0); float ok=smoothstep(0.7,0.2,abs(uClip.y-uAmbB.w)); vec3 rf=mix(fb,espelho(vP,normalize(vec3(g.x*0.8,1.0,g.y*0.8)),V,14.0,fb,mix(0.006,0.055,smoothstep(3.0,45.0,dist))*mix(0.7,1.25,raj)),ok);
  Surf s; s.P=vP+vec3(0,0.01,0); s.N=N; s.V=V;
#ifdef DAY
  s.alb=vec3(0.0165,0.0235,0.0105); s.r=0.055+0.09*smoothstep(8.0,60.0,dist);
  #define ABS 1.15
#else
  s.alb=vec3(0.052,0.064,0.036); s.r=0.09+0.10*smoothstep(8.0,60.0,dist);
  #define ABS 2.3
#endif
  s.m=0.0; s.ao=1.0; s.em=vec3(0.0); s.sss=0.0; s.wrap=0.5; s.trans=vec3(0.0); float al=1.0-exp(-max(dep,0.0)*ABS/max(NV,0.25)),ed=smoothstep(0.0,0.10,dep); al*=ed; float R=F*ed;
  // beira: linha de espuma e pólen que vai e vem com a marola; mais para dentro, folhas caídas da mata boiando
  float nb=texture(uNoise,w*0.93+vec2(t*0.006,0.0)).x,n2=texture(uNoise,w*3.9-vec2(0.0,t*0.008)).y; float li=dep+0.022*sin(t*0.9+w.x*0.8+w.y*0.6)+(nb-0.5)*0.17; float es=max(smoothstep(0.060,0.010,abs(li-0.060))*smoothstep(0.40,0.62,nb*0.5+n2*0.5),smoothstep(0.60,0.72,nb*0.55+n2*0.45)*smoothstep(0.55,0.10,dep)*0.55)*smoothstep(26.0,10.0,dist); if(es>0.01){ s.alb=mix(s.alb,vec3(0.30,0.27,0.17)*(0.6+0.8*n2),es*0.85); s.r=mix(s.r,0.75,es); al=mix(al,1.0,es*0.62); R*=1.0-es*0.70; }
#ifdef FINA
  if(dist<24.0){ vec2 q=(w-vec2(t*0.011,t*0.006))/0.80,i=floor(q); vec3 h=hs3(i); float ch=0.020+0.85*smoothstep(1.7,0.10,dep)*smoothstep(0.36,0.58,texture(uNoise,w*0.055).y); if(h.z<ch){ vec3 z=hs3(i+41.0); float an=h.x*6.283+sin(t*0.23+h.y*6.0)*0.22,tm=mix(0.070,0.150,z.x); vec2 d=(q-i-0.5-(z.yz-0.5)*0.62)*0.80,l=mat2(cos(an),sin(an),-sin(an),cos(an))*d/tm; if(max(abs(l.x),abs(l.y))<0.48){ vec2 k=floor(h.xy*3.99); vec4 L=textureLod(uFol,vec3((k+l+0.5)*0.25,12.0),clamp(log2(dist*0.42/tm*0.10),0.0,4.0)); float f=smoothstep(0.35,0.55,L.a); s.alb=mix(s.alb,L.rgb*L.rgb*(0.75+0.5*z.x),f); s.r=mix(s.r,0.42,f); s.N=normalize(mix(N,normalize(vec3(g.x*0.4+l.x*0.25,1.0,g.y*0.4+l.y*0.25)),f)); s.wrap=mix(0.5,0.1,f); al=mix(al,1.0,f); R*=1.0-f; } } }
#endif
#if defined(DAY)&&defined(FINA)
  { float fr=fract(t*0.32)*16.0; float k0=texture(uCaus,vec3(w*0.13+g*0.55,floor(fr))).x,k1=texture(uCaus,vec3(w*0.13+g*0.55,mod(floor(fr)+1.0,16.0))).x; float lz=smoothstep(0.02,0.55,mix(k0,k1,fract(fr))); s.alb*=mix(1.0,mix(0.62,1.75,lz)*mix(1.18,0.80,raj),smoothstep(40.0,12.0,dist)*(1.0-step(0.10,s.alb.r))); } // o sol entra na água turva em feixes que dançam com a marola
#endif
  vec4 q=shade(s); vec3 body=q.rgb*al;
  // rastro das lâmpadas na água: distribuição de inclinação das ondinhas em torno do meio-vetor
  vec3 st=vec3(0.0); if(uTog2.z>0.5){ float sg=mix(0.030,0.055,smoothstep(4.0,40.0,dist)); sg=1.0/(2.0*sg*sg); for(int i=0;i<14;i++){ vec4 p=uL[i*4]; if(p.w<=0.0) break; vec3 l=p.xyz-vP; float d=length(l); if(d>34.0||l.y<0.2) continue; l/=d; vec3 H=normalize(l+V); vec2 ds=H.xz/max(H.y,0.05)-g*0.9; float D=exp(-dot(ds,ds)*sg)*sg*0.318; float Fh=0.02+0.98*pow(1.0-max(dot(H,V),0.0),5.0); st+=uL[i*4+1].rgb*(D*Fh/(NV*4.0+0.12)/(d*d+3.0))*smoothstep(34.0,16.0,d); } } vec3 cc=body*(1.0-R)+rf*R+min(st,vec3(6.0))*ed*0.55*(1.0-es*0.6); o=vec4(cc,1.0-(1.0-al)*(1.0-R)); }`;

// ---------- céu ----------
export const FS_SKY = FRAME + `in vec2 vUV; out vec4 o; uniform sampler2D uNoise; uniform float uRef;
float hs(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
#ifdef DAY
vec3 ceuDia(vec3 d){ float h=max(d.y,0.0),s=max(dot(d,uMoonD.xyz),0.0); vec3 c=mix(vec3(0.60,0.76,0.95),mix(vec3(0.24,0.47,0.86),vec3(0.07,0.20,0.54),smoothstep(0.10,0.80,h)),1.0-exp(-h*5.6)); c+=vec3(1.0,0.82,0.56)*(pow(s,5.0)*0.16+pow(s,40.0)*0.45); return c*uSol.y; }
float nuv(vec2 u){ return texture(uNoise,u).x*0.50+texture(uNoise,u*2.3+0.3).x*0.27+texture(uNoise,u*5.1).y*0.15+texture(uNoise,u*11.7).z*0.08; }
void main(){ vec4 p=uIVP*vec4(vUV*2.0-1.0,1.0,1.0); vec3 d=normalize(p.xyz/p.w-uCam.xyz); float h=max(d.y,0.0); vec3 c=ceuDia(d); float md=max(dot(d,uMoonD.xyz),0.0); // cúmulos de manhã úmida: base cinza, topo aceso pelo sol
  vec2 q=d.xz/(h+0.13),u=q*0.036+uCam.w*vec2(0.0009,0.0004)+0.37; float n=nuv(u),n2=nuv(u+normalize(uMoonD.xz)*0.011); float cl=smoothstep(0.50,0.68,n)*smoothstep(0.015,0.11,h); float luz=clamp((n-n2)*4.2+0.55,0.0,1.0); vec3 cc=mix(vec3(0.58,0.64,0.72),vec3(1.22,1.17,1.08),luz)*uSol.y; cc+=vec3(1.0,0.86,0.62)*pow(md,12.0)*0.6*uSol.y; c=mix(c,cc,cl*0.90); // mata ao longe fecha o vão entre os troncos
  float az=atan(d.z,d.x); float bt=0.030+0.030*texture(uNoise,vec2(az*0.9,0.3)).x+0.022*texture(uNoise,vec2(az*4.1,0.7)).y; float mt=smoothstep(bt+0.004,bt-0.004,d.y); vec3 vd=mix(vec3(0.050,0.072,0.030),vec3(0.13,0.17,0.075),texture(uNoise,vec2(az*9.0,d.y*26.0)).x*smoothstep(0.0,bt,d.y))*(uMoonC.rgb*0.30+uAmbT.rgb*0.5); c=mix(c,mix(vd,ceuDia(vec3(d.x,0.03,d.z)),0.26),mt);
  c+=vec3(1.0,0.90,0.70)*(smoothstep(0.99985,0.99996,md)*60.0+pow(md,1400.0)*9.0+pow(md,180.0)*0.9)*(1.0-cl*0.85)*(1.0-mt); o=vec4(c,0.0); }
#else
void main(){ vec4 p=uIVP*vec4(vUV*2.0-1.0,1.0,1.0); vec3 d=normalize(p.xyz/p.w-uCam.xyz); float h=max(d.y,0.0); vec3 z=uAmbT.rgb*1.25,hz=uFogC.rgb*2.6; float az=dot(normalize(d.xz+1e-5),normalize(vec2(-0.75,-0.45))); vec3 c=mix(hz*(1.0+0.9*max(az,0.0)),z,1.0-exp(-h*4.2)); 
  // nuvens rasgadas da tempestade que passou, acesas pela lua e pela cidade
  vec2 q=d.xz/(h+0.16); vec2 u=q*0.055+uCam.w*vec2(0.0016,0.0007); float n=texture(uNoise,u).x*0.55+texture(uNoise,u*2.3+0.3).x*0.28+texture(uNoise,u*5.1).y*0.17; float cl=smoothstep(0.46,0.66,n); float md=max(dot(d,uMoonD.xyz),0.0); float n2=texture(uNoise,u+uMoonD.xz*0.012).x*0.55+texture(uNoise,(u+uMoonD.xz*0.012)*2.3+0.3).x*0.28+0.085; float edge=clamp((n-n2)*3.0+0.35,0.0,1.0);
  vec3 cc=z*0.75+hz*0.30*exp(-h*3.0)+uMoonC.rgb*uMoonD.w*(0.10+1.1*pow(md,10.0)+0.35*pow(md,3.0))*edge*0.75; float fade=smoothstep(0.02,0.16,h); 
  vec2 sp=d.xz/(abs(d.y)+0.6)*190.0; float st=hs(floor(sp)); float tw=0.7+0.3*sin(uCam.w*3.0+st*90.0); c+=vec3(0.75,0.85,1.0)*step(0.9955,st)*smoothstep(0.5,0.1,length(fract(sp)-0.5))*(1.0-cl)*0.30*tw*smoothstep(0.08,0.4,h);
  float disc=smoothstep(0.99968,0.99980,md); float mt=0.80+0.35*texture(uNoise,d.xz*7.0).x; c+=uMoonC.rgb*(disc*7.0*mt+pow(md,900.0)*0.9+pow(md,60.0)*0.07)*(1.0-cl*0.88); c=mix(c,cc,cl*fade*0.92); o=vec4(c,0.0); }
#endif
`;

// ---------- sombras ----------
export const VS_SHS = FRAME + INST + `uniform mat4 uM; void main(){ gl_Position=uM*vec4(iP(aPos),1.0); }`;
export const FS_SHS = `void main(){}`;
export const VS_SHF = FRAME + INST + WINDG + `uniform mat4 uM; uniform vec4 uTint; out vec2 vU; flat out float vL; void main(){ vec3 P=wind(iP(aPos),aNrm.w*uTint.w,aI3.w); vU=aUV; vL=aMat.x; gl_Position=uM*vec4(P,1.0); }`;
export const FS_SHF = `in vec2 vU; flat in float vL; uniform sampler2DArray uFol; void main(){ if(texture(uFol,vec3(vU,vL)).a<0.42) discard; }`;

// ---------- letreiros ----------
export const VS_DEC = FRAME + INST + `out vec3 vP; out vec3 vN; out vec2 vU; void main(){ vec3 n=iN(aNrm.xyz); vec3 P=iP(aPos)+n*0.004; vP=P; vN=n; vU=aUV; gl_Position=uVP*vec4(P,1.0); gl_Position.z-=0.00006*gl_Position.w; }`;
export const FS_DEC = FRAME + LIGHTS + `in vec3 vP; in vec3 vN; in vec2 vU; out vec4 o; uniform sampler2D uDec; uniform vec4 uTint; void main(){ clipR(vP); gIgn=IGN(gl_FragCoord.xy+uMis.x*5.588); vec4 A=texture(uDec,vU); if(A.a<0.3+0.4*gIgn) discard; Surf s; s.P=vP; s.N=normalize(vN); s.V=normalize(uCam.xyz-vP); s.alb=A.rgb*A.rgb; s.r=0.6; s.m=0.0; s.ao=1.0; s.em=vec3(0.0); s.sss=0.0; s.wrap=0.0; s.trans=vec3(0.0); o=shade(s); }`;

// ---------- personagens (malha com ossos) ----------
export const VS_SKIN = FRAME + `invariant gl_Position; layout(location=0) in vec3 aPos; in vec4 aNrm; in vec4 aMat; in vec4 aCol; in vec4 aBone; in vec4 aWgt; in vec2 aUV; in vec4 aTan; layout(std140) uniform Bones{ vec4 uB[96]; };
#ifdef SHADOW
uniform mat4 uM;
#endif
out vec3 vP,vN,vR,vRn,vT; out vec2 vU; flat out vec4 vM; out vec4 vC;
void main(){ ivec4 b=ivec4(aBone+0.5)*3; vec4 w=aWgt/(aWgt.x+aWgt.y+aWgt.z+aWgt.w); vec4 r0=uB[b.x]*w.x+uB[b.y]*w.y+uB[b.z]*w.z+uB[b.w]*w.w,r1=uB[b.x+1]*w.x+uB[b.y+1]*w.y+uB[b.z+1]*w.z+uB[b.w+1]*w.w,r2=uB[b.x+2]*w.x+uB[b.y+2]*w.y+uB[b.z+2]*w.z+uB[b.w+2]*w.w; vec4 p=vec4(aPos,1.0); vec3 P=vec3(dot(r0,p),dot(r1,p),dot(r2,p)); vP=P; vN=vec3(dot(r0.xyz,aNrm.xyz),dot(r1.xyz,aNrm.xyz),dot(r2.xyz,aNrm.xyz)); vT=vec3(dot(r0.xyz,aTan.xyz),dot(r1.xyz,aTan.xyz),dot(r2.xyz,aTan.xyz)); vU=aUV; vR=aPos; vRn=aNrm.xyz; vM=aMat; vC=aCol;
#ifdef SHADOW
  gl_Position=uM*vec4(P,1.0);
#else
  gl_Position=uVP*vec4(P,1.0);
#endif
}`;
export const FS_SKIN = FRAME + LIGHTS + `in vec3 vP,vN,vR,vRn,vT; in vec2 vU; flat in vec4 vM; in vec4 vC; out vec4 o; uniform sampler2DArray uDet; uniform sampler2D uPA,uPB,uDec; uniform vec4 uTint; uniform float uFlag,uGhost,uXray,uTx; uniform vec4 uDc[24];
// [14] escultura de milhões de pontos assada em mapas de normal, oclusão, aspereza e cor; a trama do tecido entra por cima, de perto
// microdetalhe por material: camada, repetições por metro, força da normal, força do tom
const vec4 DS[7]=vec4[7](vec4(3,16.7,0.62,0.44),vec4(6,20.0,0.80,0.52),vec4(8,23.8,0.85,0.50),vec4(4,9.0,0.55,0.35),vec4(5,22.0,0.8,0.4),vec4(7,11.0,0.85,0.55),vec4(4,4.0,0.05,0.0));
void main(){ clipR(vP); gIgn=IGN(gl_FragCoord.xy+uMis.x*5.588); vec3 Ng=normalize(vN),V=normalize(uCam.xyz-vP),rn=normalize(vRn);
  { vec3 q=cross(dFdx(vP),dFdy(vP)); float l=length(q); if(l>1e-12){ q/=dot(q,V)<0.0?-l:l; Ng=normalize(mix(Ng,q,0.85*smoothstep(0.74,0.28,dot(Ng,q)))); } } // na axila e na virilha o tecido estica e a normal mente: ali vale a da face
  float NVg=max(dot(Ng,V),0.0);
  if(uGhost>0.0){ float f=pow(1.0-NVg,1.6); float sc=0.6+0.4*sin(vP.y*60.0-uCam.w*6.0); if(f*uGhost*sc<gIgn*0.55) discard; o=vec4(vec3(0.75,0.88,1.0)*(0.30+f*1.3)*uGhost,2.0); return; }
  if(uXray>0.0){ float f=0.35+0.65*pow(1.0-NVg,1.4); o=vec4(uTint.rgb*f*uXray,6.0); return; }
  int id=int(vM.x+0.5); vec3 N=Ng,alb=vC.rgb*vC.rgb; float ao=vC.a,ro=vM.y/128.0; vec4 dt=vec4(0.5);
  if(uTx>0.0){ vec4 a=texture(uPA,vU,uJit.z),b=texture(uPB,vU,uJit.z); vec2 t=(a.xy*2.0-1.0)*1.12; vec4 q=DS[min(id,6)]; float dk=smoothstep(4.6,1.1,length(uCam.xyz-vP)); if(dk>0.01){ dt=texture(uDet,vec3(vU*uTx*q.y,q.x),uJit.z*0.5); t+=(dt.xy*2.0-1.0)*dk*q.z; } t*=uTog.x; vec3 T=normalize(vT-Ng*dot(Ng,vT)),B=cross(Ng,T); N=normalize(T*t.x+B*t.y+Ng*sqrt(max(0.05,1.0-min(dot(t,t),0.95)))); alb=b.rgb*b.rgb*mix(1.0,dt.z*2.0,dk*q.w); ao=abs(uTog.z)>0.5?a.z:1.0; ro=uTog.y>0.5?clamp(a.w+(dt.w-0.5)*0.30*dk*q.w,0.05,1.0):0.8; }
  alb*=uTint.rgb;
  if(uFlag>0.5&&uFlag<1.5&&id<=2){ vec3 rx=dFdx(vR),ry=dFdy(vR); for(int i=0;i<6;i++){ vec4 a=uDc[i*4],b=uDc[i*4+1],c=uDc[i*4+2],e=uDc[i*4+3]; vec3 d=vR-a.xyz,m=cross(b.xyz,c.xyz); vec2 t=vec2(dot(d,b.xyz)*b.w,dot(d,c.xyz)*c.w)+0.5; if(all(greaterThan(t,vec2(0.0)))&&all(lessThan(t,vec2(1.0)))&&abs(dot(d,m))<a.w&&dot(rn,m)>0.30){ vec2 z=(e.zw-e.xy)*0.75; vec4 q=textureGrad(uDec,mix(e.xy,e.zw,t),vec2(dot(rx,b.xyz)*b.w,dot(rx,c.xyz)*c.w)*z,vec2(dot(ry,b.xyz)*b.w,dot(ry,c.xyz)*c.w)*z); alb=mix(alb,q.rgb*q.rgb*(0.45+0.5*dt.z),q.a); } } }
  if(id<=2) gEnv=0.42;
#ifdef DAY
  gAmb=1.75; gEnv=id<=2?0.70:1.35;
#endif
  Surf s; s.P=vP; s.V=V; s.N=dot(N,V)<0.02?normalize(N+V*(0.03-dot(N,V))):N; s.alb=uTog2.w<0.5?vec3(0.25):alb;
#ifdef DAY
  s.alb=max(s.alb,vec3(0.013,0.014,0.013));
#endif
  s.em=vec3(0.0); s.m=vM.z/255.0; s.r=clamp(ro,0.06,1.0); s.ao=ao; s.wrap=id<=2?0.10:0.0; s.sss=0.0; s.trans=vec3(0.0); float sv=skyVis(vP);
  if(id==4){ s.alb=mix(vec3(dot(s.alb,vec3(0.30,0.52,0.18))),s.alb,0.58); s.sss=0.5*uTog.w; s.wrap=0.25; s.trans=s.alb*vec3(0.42,0.16,0.10); } if(id==6){ s.m=0.0; }
  float up=smoothstep(0.2,0.9,s.N.y)*uAmbT.w; s.r=mix(s.r,s.r*(id<=2?0.62:0.45),up*0.8); s.alb*=mix(1.0,0.74,up);
  o=shade(s); // [9] contorno de Fresnel da lua, destaca a silhueta no escuro
  vec3 Nr=normalize(mix(Ng,s.N,0.4)); float rim=pow(1.0-max(dot(Nr,V),0.0),3.6)*(0.45+0.55*Nr.y*0.5+0.25)*s.ao*s.ao; 
#ifdef DAY
  o.rgb+=uTog2.y*rim*uAmbT.rgb*0.10;
#else
  o.rgb+=uTog2.y*rim*(uMoonC.rgb*min(uMoonD.w,1.0)*0.24*mix(0.30,1.0,sv)+uAmbT.rgb*0.9)*(id<=2?vec3(1.0):vec3(0.55));
#endif
   if(vM.w>0.5) o.rgb+=vC.rgb*vC.rgb*uTint.a; o.a+=uFlag*2.0; }`;

// ---------- pós-processamento ----------
const LIN = `float lin(float d){ return 2.0*NEAR*FAR/(FAR+NEAR-(d*2.0-1.0)*(FAR-NEAR)); } `;
// [4] oclusão de ambiente por horizonte, em meia resolução
export const FS_AO = FRAME + LIN + `in vec2 vUV; out vec4 o; uniform sampler2D uD; uniform vec4 uK; // fx,fy,raio,_
vec3 vp(vec2 u){ float z=lin(texture(uD,u).x); return vec3((u*2.0-1.0)*uK.xy*z,-z); }
void main(){ float d0=texture(uD,vUV).x; if(d0>=0.99999){ o=vec4(1.0,1.0,0,0); return; } vec3 P=vp(vUV); vec2 px=uRes.zw*2.0; vec3 r=vp(vUV+vec2(px.x,0))-P,l=P-vp(vUV-vec2(px.x,0)),t=vp(vUV+vec2(0,px.y))-P,b=P-vp(vUV-vec2(0,px.y)); vec3 dx=abs(r.z)<abs(l.z)?r:l,dy=abs(t.z)<abs(b.z)?t:b; vec3 N=normalize(cross(dx,dy)); float ig=fract(52.9829189*fract(dot(gl_FragCoord.xy+uMis.x*5.588,vec2(0.06711056,0.00583715)))); float R=uK.z,occ=0.0; float pr=min(R/(-P.z*uK.y)*0.5,0.22);
  for(int i=0;i<AON;i++){ float f=(float(i)+ig)/float(AON),a=float(i)*2.39996+ig*6.28318; vec2 of=vec2(cos(a)*uRes.y/uRes.x,sin(a))*pr*(0.08+f*f*0.92); vec3 S=vp(vUV+of)-P; float dd=dot(S,S),di=sqrt(dd)+1e-4; float c=max(dot(N,S)/di-0.10,0.0); occ+=c*smoothstep(R*1.6,R*0.2,di); } o=vec4(pow(clamp(1.0-occ/float(AON)*2.5,0.0,1.0),1.25),-P.z*0.01,0,0); }`;
export const FS_AOB = FRAME + `in vec2 vUV; out vec4 o; uniform sampler2D uA; uniform vec2 uS; void main(){ vec2 c=texture(uA,vUV).xy; float s=c.x,w=1.0; for(int i=-2;i<=2;i++){ if(i==0) continue; vec2 q=texture(uA,vUV+uS*float(i)).xy; float k=exp(-abs(q.y-c.y)*180.0)*(1.0-abs(float(i))*0.28); s+=q.x*k; w+=k; } o=vec4(s/w,c.y,0,0); }`;

// [10][15] névoa e luz volumétrica: marcha pelo ar somando lua e lâmpadas com sombra
export const FS_VOL = FRAME + LIGHTS + LIN + `
#ifdef DAY
#define FLK 0.12
#define AMBV 0.42
#else
#define FLK 1.35
#define AMBV 1.0
#endif
in vec2 vUV; out vec4 o; uniform sampler2D uD;
float phase(float c,float g){ float k=1.0+g*g-2.0*g*c; return (1.0-g*g)/(k*sqrt(k))*0.25; }
void main(){ float d=texture(uD,vUV).x; vec4 q=uIVP*vec4(vUV*2.0-1.0,d*2.0-1.0,1.0); vec3 W=q.xyz/q.w,ro=uCam.xyz,rd=W-ro; float D=length(rd); rd/=D; float M=min(D,VMAX); float ig=fract(52.9829189*fract(dot(gl_FragCoord.xy+uMis.x*5.588,vec2(0.06711056,0.00583715)))); float T=1.0; vec3 S=vec3(0.0); float pm=phase(dot(rd,uMoonD.xyz),0.72)+0.10; int gn=int(uGrid.w); float pt=0.0; vec2 wd=uWind.xy*uCam.w*0.22;
  for(int i=0;i<VSTEPS;i++){ float f=(float(i)+ig)/float(VSTEPS); float t=M*f*mix(f,1.0,0.35); float dt=max(t-pt,0.0); pt=t; vec3 P=ro+rd*t; vec4 nz=texture(uNoise,P.xz*0.035+wd*0.03+P.y*0.02),n2=texture(uNoise,P.xz*0.11-wd*0.05+vec2(P.y*0.08,0.0)); float n=nz.x*0.62+n2.y*0.38; float h=P.y-uFog.z; float de=uFog.x*exp(-max(h,0.0)*uFog.y)*smoothstep(0.22,0.72,n)*1.7; float lk=smoothstep(uAmbB.w+0.25,uAmbB.w-0.3,hgt(P.xz)); de+=uFog.x*FLK*lk*exp(-max(P.y-uAmbB.w,0.0)*1.5)*smoothstep(0.35,0.75,n); 
    vec3 L=uFogC.rgb*AMBV*mix(0.45,1.0,skyVis(P)); vec3 m=(uMV0*vec4(P,1.0)).xyz; float sh; if(all(lessThan(abs(m.xy-0.5),vec2(0.49)))) sh=texture(uSh0,vec3(m.xy,m.z-0.001)); else { m=(uMV1*vec4(P,1.0)).xyz; sh=all(lessThan(abs(m.xy-0.5),vec2(0.49)))?texture(uSh1,vec3(m.xy,m.z-0.002)):0.5; } L+=uMoonC.rgb*uMoonD.w*sh*pm*uFogC.w;
    ivec2 c=ivec2(floor((P.xz-uGrid.xy)*uGrid.z)); if(c.x>=0&&c.y>=0&&c.x<gn&&c.y<gn){ uvec4 ga=texelFetch(uGridT,ivec2(c.x*2,c.y),0),gb=texelFetch(uGridT,ivec2(c.x*2+1,c.y),0); for(int k=0;k<VLOC;k++){ uint id=k<4?ga[k]:gb[k-4]; if(id==255u) break; int j=int(id)*4; vec4 p=uL[j],e=uL[j+1],g=uL[j+2],r=uL[j+3]; vec3 lv=p.xyz-P; float d2=dot(lv,lv),x=d2*p.w; if(x>=1.0) continue; vec3 l=lv*inversesqrt(d2); float cn=r.x<-1.5?1.0:smoothstep(r.x,r.y,dot(-l,g.xyz)); if(cn<=0.0) continue; float s=1.0; if(g.w>=0.0){ int tt=int(g.w); vec4 u=uLM[tt]*vec4(P,1.0); vec3 v=u.xyz/u.w; vec2 oo=vec2(float(tt&3),float(tt>>2))*0.25; s=texture(uAtlas,vec3(clamp(v.xy,oo+0.001,oo+0.249),v.z-0.0004)); } L+=e.rgb*(1.0-x)*(1.0-x)/(d2+0.55)*cn*s*(phase(dot(rd,-l),0.35)+0.05)*uFogC.w; } }
    float a=exp(-de*dt); S+=T*(1.0-a)*L; T*=a; }
  // resto do caminho até o fundo, em forma fechada
  if(D>M){ float far=min(D,320.0)-M; float hh=max(ro.y+rd.y*M*1.5-uFog.z,0.0); float a=exp(-uFog.x*0.55*far*exp(-hh*uFog.y)); S+=T*(1.0-a)*uFogC.rgb*0.95; T*=a; }
  o=vec4(S,T); }`;
export const FS_VOLB = FRAME + LIN + `in vec2 vUV; out vec4 o; uniform sampler2D uA,uD; uniform vec2 uS; void main(){ float z=lin(texture(uD,vUV).x); vec4 s=texture(uA,vUV)*0.30; float w=0.30; for(int i=-3;i<=3;i++){ if(i==0) continue; vec2 u=vUV+uS*float(i); float zz=lin(texture(uD,u).x); float k=exp(-abs(zz-z)/(0.06*z+0.15))*exp(-float(i*i)*0.14)*0.30; s+=texture(uA,u)*k; w+=k; } o=s/w; }`;

// junta cor + oclusão (só no ambiente) + névoa
export const FS_COMB = FRAME + LIN + `in vec2 vUV; out vec4 o; uniform sampler2D uC,uA,uVl,uD; uniform vec2 uOn; void main(){ vec4 c=texture(uC,vUV); float fl=floor(c.a*0.5+0.001); float am=c.a-fl*2.0; float ao=uOn.x>0.5?texture(uA,vUV).x:1.0; vec3 r=c.rgb*mix(1.0,ao,clamp(am*1.15,0.38,1.0)); if(uOn.y>0.5&&fl<2.5){ vec4 v=texture(uVl,vUV); r=r*v.a+v.rgb; } o=vec4(max(r,vec3(0.0)),fl); }`;

// Reconstrução temporal: cada quadro desenha poucos pixels em posições levemente diferentes;
// somando os quadros na resolução da tela aparece detalhe que um quadro só não tem.
export const FS_TAA = FRAME + `in vec2 vUV; out vec4 o; uniform sampler2D uC,uH,uD; uniform vec4 uPd,uOut; uniform float uRst;
vec3 ty(vec3 c){ return vec3(dot(c,vec3(0.25,0.5,0.25)),dot(c,vec3(0.5,0.0,-0.5)),dot(c,vec3(-0.25,0.5,-0.25))); } vec3 fy(vec3 c){ return vec3(c.x+c.y-c.z,c.x+c.z,c.x-c.y-c.z); }
vec3 tm(vec3 c){ return c/(1.0+max(c.r,max(c.g,c.b))); } vec3 ti(vec3 c){ return c/max(1.0-max(c.r,max(c.g,c.b)),1e-3); }
vec4 cat(vec2 uv){ vec2 s=uOut.xy,p=uv*s,c=floor(p-0.5)+0.5,f=p-c; vec2 w0=f*(-0.5+f*(1.0-0.5*f)),w1=1.0+f*f*(-2.5+1.5*f),w2=f*(0.5+f*(2.0-1.5*f)),w3=f*f*(-0.5+0.5*f); vec2 w12=w1+w2,o12=w2/w12; vec2 a=(c-1.0)/s,b=(c+2.0)/s,m=(c+o12)/s; vec4 mid=texture(uH,m); vec3 r=texture(uH,vec2(m.x,a.y)).rgb*w12.x*w0.y+texture(uH,vec2(a.x,m.y)).rgb*w0.x*w12.y+mid.rgb*w12.x*w12.y+texture(uH,vec2(b.x,m.y)).rgb*w3.x*w12.y+texture(uH,vec2(m.x,b.y)).rgb*w12.x*w3.y; float w=w12.x*w0.y+w0.x*w12.y+w12.x*w12.y+w3.x*w12.y+w12.x*w3.y; return vec4(max(r/w,vec3(0.0)),mid.a); }
void main(){ vec2 jit=uJit.xy*0.5; ivec2 mxp=ivec2(uRes.xy)-1; vec2 q=(vUV-jit)*uRes.xy; ivec2 b=ivec2(floor(q)); vec2 rat=uOut.xy*uRes.zw;
  vec3 cs=vec3(0.0),cw=vec3(0.0),m1=vec3(0.0),m2=vec3(0.0),mn=vec3(9.0),mx=vec3(-9.0); float ws=0.0,ww=0.0,wm=0.0,zb=2.0,fl=0.0; vec2 zp=vUV;
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){ ivec2 t=clamp(b+ivec2(i,j),ivec2(0),mxp); vec2 p=(vec2(t)+0.5); vec4 c4=texelFetch(uC,t,0); vec3 y=ty(tm(c4.rgb)); vec2 d=(p-q)*rat; float r2=dot(d,d); float k=exp(-2.0*r2),kw=exp(-0.55*r2); cs+=y*k; ws+=k; cw+=y*kw; ww+=kw; wm=max(wm,k); m1+=y; m2+=y*y; mn=min(mn,y); mx=max(mx,y); float z=texelFetch(uD,t,0).x; if(z<zb){ zb=z; zp=p*uRes.zw; fl=c4.a; } }
  cw/=ww; if(uRst>0.5){ o=vec4(ti(fy(cw)),0.6); return; } cs=ws>0.02?cs/ws:cw;
  vec4 w=uIVP*vec4(zp*2.0-1.0,zb*2.0-1.0,1.0); vec3 W=w.xyz/w.w; if(fl>0.5&&fl<1.5) W-=uPd.xyz; vec4 pc=uPVP*vec4(W,1.0); vec2 mv=pc.xy/pc.w*0.5+0.5-(zp+jit),hu=vUV+mv;
  if(any(lessThan(hu,vec2(0.0)))||any(greaterThan(hu,vec2(1.0)))||pc.w<=0.0){ o=vec4(ti(fy(cw)),0.6); return; }
  vec4 h4=cat(hu); vec3 h=ty(tm(h4.rgb)); float sp=length(mv*uOut.xy),still=smoothstep(1.2,0.1,sp); m1/=9.0; vec3 sg=sqrt(max(m2/9.0-m1*m1,vec3(0.0))); float gm=mix(1.15,1.9,still); vec3 lo=mix(max(mn,m1-sg*gm),mn-sg*0.35,still),hi=mix(min(mx,m1+sg*gm),mx+sg*0.35,still); if(fl>0.5){ lo=max(mn,m1-sg*1.2); hi=min(mx,m1+sg*1.2); }
  vec3 ce=(lo+hi)*0.5,ex=(hi-lo)*0.5+1e-4,dv=h-ce; float k=max(max(abs(dv.x/ex.x),abs(dv.y/ex.y)),abs(dv.z/ex.z)); float cut=clamp(k-1.0,0.0,1.0); if(k>1.0) h=ce+dv/k;
  float lim=mix(7.0,18.0,still); if(fl>0.5) lim=fl<1.5?5.5:3.0; float N=min(h4.a*(1.0-0.65*cut),lim); float wt=mix(0.10,1.0,wm); vec3 c=mix(cw,cs,smoothstep(0.02,0.35,wm)); float al=wt/(N+wt); o=vec4(ti(fy(mix(h,c,al))),min(N+wt,lim)); }`;

// [11] bloom em pirâmide
export const FS_DOWN = `in vec2 vUV; out vec4 o; uniform sampler2D uC; uniform vec4 uP; vec3 s(vec2 d){ return min(texture(uC,vUV+d*uP.xy).rgb,vec3(60.0)); } void main(){ vec3 a=s(vec2(-2,2)),b=s(vec2(0,2)),c=s(vec2(2,2)),d=s(vec2(-2,0)),e=s(vec2(0)),f=s(vec2(2,0)),g=s(vec2(-2,-2)),h=s(vec2(0,-2)),i=s(vec2(2,-2)),j=s(vec2(-1,1)),k=s(vec2(1,1)),l=s(vec2(-1,-1)),m=s(vec2(1,-1)); vec3 r; if(uP.z>0.5){ vec3 q0=(j+k+l+m)*0.25,q1=(a+b+d+e)*0.25,q2=(b+c+e+f)*0.25,q3=(d+e+g+h)*0.25,q4=(e+f+h+i)*0.25; float w0=0.5/(1.0+max(q0.r,max(q0.g,q0.b))),w1=0.125/(1.0+max(q1.r,max(q1.g,q1.b))),w2=0.125/(1.0+max(q2.r,max(q2.g,q2.b))),w3=0.125/(1.0+max(q3.r,max(q3.g,q3.b))),w4=0.125/(1.0+max(q4.r,max(q4.g,q4.b))); r=(q0*w0+q1*w1+q2*w2+q3*w3+q4*w4)/(w0+w1+w2+w3+w4); } else r=e*0.125+(a+c+g+i)*0.03125+(b+d+f+h)*0.0625+(j+k+l+m)*0.125; o=vec4(max(r,vec3(0.0)),1.0); }`;
export const FS_UP = `in vec2 vUV; out vec4 o; uniform sampler2D uC; uniform vec4 uP; vec3 s(vec2 d){ return texture(uC,vUV+d*uP.xy).rgb; } void main(){ vec3 r=s(vec2(0))*4.0+(s(vec2(-1,0))+s(vec2(1,0))+s(vec2(0,1))+s(vec2(0,-1)))*2.0+s(vec2(-1,-1))+s(vec2(1,-1))+s(vec2(-1,1))+s(vec2(1,1)); o=vec4(r/16.0*uP.z,1.0); }`;
export const FS_ADAPT = `in vec2 vUV; out vec4 o; uniform sampler2D uC,uP; uniform float uK; void main(){ float l=0.0; for(int j=0;j<4;j++)for(int i=0;i<4;i++){ vec2 u=(vec2(i,j)+0.5)/4.0; vec2 c=u-0.5; float w=1.0-0.7*dot(c,c)*2.0; l+=log(max(dot(texture(uC,u).rgb,vec3(0.2126,0.7152,0.0722)),1e-4))*w; } l=exp(l/13.0); float p=texture(uP,vec2(0.5)).x; if(!(p>0.0)) p=l; o=vec4(mix(p,l,uK),0,0,1); }`;

// composição final: [11] bloom, [12] ACES, [16] color grading, grão e vinheta
export const FS_FINAL = FRAME + LIN + `in vec2 vUV; out vec4 o; uniform sampler2D uC,uB,uL1,uD,uNoise; uniform vec4 uG,uG2,uG3; uniform vec2 uPx; uniform float uShp,uG2x; // uG: exposição, bloom, aces, grading | uG2: nvg, alerta, escondido, clarão ao ligar a visão | uG3: vinheta, grão, aberração, foco
vec3 aces(vec3 v){ v=mat3(0.59719,0.07600,0.02840,0.35458,0.90834,0.13383,0.04823,0.01566,0.83777)*v; vec3 a=v*(v+0.0245786)-0.000090537,b=v*(0.983729*v+0.4329510)+0.238081; return clamp(mat3(1.60475,-0.10208,-0.00327,-0.53108,1.10813,-0.07276,-0.07367,-0.00605,1.07602)*(a/b),0.0,1.0); }
#ifdef DAY
#define EXA(x) clamp(pow(x,0.66)*1.10,0.70,2.10)
#else
#define EXA(x) clamp(x,0.62,2.35)
#endif
vec3 smp(vec2 u){ return texture(uC,u).rgb; }
void main(){ vec2 u=vUV,cc=u-0.5; float r2=dot(cc,cc); vec3 c; if(uG3.w>0.01){ float z=lin(texture(uD,u).x); float co=clamp(abs(z-uG3.w)/uG3.w*0.9-0.12,0.0,1.0)*0.0065; vec3 a=vec3(0.0); float w=0.0; for(int i=0;i<22;i++){ float t=float(i)*2.39996,r=sqrt((float(i)+0.5)/22.0); vec3 q=min(smp(u+vec2(cos(t)*uPx.x/uPx.y,sin(t))*r*co*vec2(1.0,1.0)),vec3(24.0)); float k=1.0+max(q.r,q.g)*0.25; a+=q*k; w+=k; } c=a/w; } else { vec2 ca=cc*r2*uG3.z; c=vec3(smp(u+ca).r,smp(u).g,smp(u-ca).b); 
    // nitidez que respeita o contraste local: repõe borda fina sem criar halo
    #define TN(x) ((x)*kx/(1.0+(x)*kx))
    float kx=uG.x*EXA(uSol.z/max(texture(uL1,vec2(0.5)).x,0.0045))*2.2; vec3 C=TN(c),n=TN(smp(u+vec2(0,uPx.y))),s=TN(smp(u-vec2(0,uPx.y))),e=TN(smp(u+vec2(uPx.x,0))),w=TN(smp(u-vec2(uPx.x,0))); vec3 mn=min(min(n,s),min(e,w)),mx=max(max(n,s),max(e,w)); vec3 hn=mn/max(4.0*mx,vec3(1e-4)),hx=(1.0-mx)/min(4.0*mn-4.0,vec3(-1e-4)); vec3 lb=max(-hn,hx); float lo=clamp(max(lb.r,max(lb.g,lb.b)),-0.1875,0.0)*uShp; C=clamp((lo*(n+s+e+w)+C)/(4.0*lo+1.0),0.0,0.995); c=C/((1.0-C)*kx); }
  c=mix(c,texture(uB,u).rgb,0.0)+texture(uB,u).rgb*uG.y; float L=texture(uL1,vec2(0.5)).x; float ex=uG.x*EXA(uSol.z/max(L,0.0045));
  if(uG2.x>0.0){ // visão noturna de fósforo branco
    
#ifdef DAY
    float l=dot(c,vec3(0.45,0.45,0.10))*ex*1.7;
#else
    float l=dot(c,vec3(0.45,0.45,0.10))*ex*9.0;
#endif
    l*=1.0+uG2.w*2.4; l=l/(1.0+l*0.75); float g=fract(sin(dot(gl_FragCoord.xy+uMis.x*17.0,vec2(12.9898,78.233)))*43758.5453); l+=(g-0.5)*0.10*(1.0-l*0.6); vec3 nv=vec3(0.70,0.93,1.0)*pow(max(l,0.0),0.86)*1.12; float ln=0.97+0.03*sin(gl_FragCoord.y*1.6); nv*=ln*smoothstep(0.62,0.28,length(cc*vec2(uPx.y/uPx.x*0.62,1.0))); o=vec4(nv,1.0); if(uG2.x>0.995) return; }
  if(uSol.w>0.0){ float a=dot(c,vec3(0.2126,0.7152,0.0722)),b=dot(texture(uB,u).rgb,vec3(0.2126,0.7152,0.0722))/uG2x; c*=pow(clamp((a+0.004)/(b+0.004),0.30,3.2),uSol.w); } // contraste local: compara o ponto com a vizinhança larga
  c*=ex; c=uG.z>0.5?aces(c*1.32):clamp(c,0.0,1.0); c=pow(c,vec3(1.0/2.2));
  #ifdef DAY
  if(uG.w>0.5){ c=max(c-0.056,0.0)/0.944; float l=dot(c,vec3(0.2126,0.7152,0.0722)); vec3 sh=vec3(0.94,1.015,1.00),hi=vec3(1.030,1.00,0.945); c*=mix(sh,hi,smoothstep(0.05,0.62,l)); c=mix(vec3(l),c,mix(0.60,0.77,smoothstep(0.04,0.60,l))); c=mix(c,c*c*(3.0-2.0*c),0.60); }
  #else
  if(uG.w>0.5){ float l=dot(c,vec3(0.2126,0.7152,0.0722)); vec3 sh=vec3(0.90,1.02,1.10),hi=vec3(1.06,1.00,0.91); c*=mix(sh,hi,smoothstep(0.08,0.72,l)); c=mix(vec3(l),c,1.10-0.22*smoothstep(0.35,0.0,l)); c=mix(c,c*c*(3.0-2.0*c),0.30); c+=vec3(0.004,0.007,0.011)*(1.0-l); }
  #endif
  c=mix(c,vec3(dot(c,vec3(0.3,0.59,0.11)))*vec3(0.94,1.0,1.04),uG2.z*0.42); c=mix(c,c*vec3(1.15,0.78,0.74),uG2.y*0.35*smoothstep(0.1,0.5,r2));
  c*=1.0-uG3.x*smoothstep(0.12,0.72,r2*1.5); float g=fract(sin(dot(gl_FragCoord.xy+fract(uMis.x*0.61803)*97.0,vec2(12.9898,78.233)))*43758.5453)-0.5; c+=g*uG3.y*(1.0-0.6*dot(c,vec3(0.33))); if(uG2.x>0.0){ float b=1.0-u.y+0.9*cc.x*cc.x,m=smoothstep(b,b+0.34,uG2.x*1.60); c=mix(c,o.rgb,m)*(1.0-0.92*4.0*m*(1.0-m)); } o=vec4(c,1.0); }`; // o copo do óculos passa de cima para baixo na vista

// ---------- partículas, chuva, halos ----------
export const VS_PART = FRAME + `layout(location=0) in vec4 aPos; in vec4 aNrm; in vec4 aUV; out vec2 vU; out vec4 vC; out float vZ; flat out float vK; void main(){ vec3 P=aPos.xyz; float s=aPos.w,an=aUV.x; vec2 q=vec2(float(gl_VertexID&1),float(gl_VertexID>>1))*2.0-1.0; vU=q; vC=aNrm; vK=aUV.y; vec3 R=vec3(uV[0][0],uV[1][0],uV[2][0]),U=vec3(uV[0][1],uV[1][1],uV[2][1]); vec2 k=vec2(q.x*cos(an)-q.y*sin(an),q.x*sin(an)+q.y*cos(an)); if(aUV.y>1.5&&aUV.y<2.5){ vec3 d=vec3(aUV.z,-1.0,aUV.w); vec3 v=normalize(uCam.xyz-P); vec3 sd=normalize(cross(d,v)); P+=d*q.y*s*9.0+sd*q.x*s*0.22; } else P+=(R*k.x+U*k.y)*s; vec4 c=uVPn*vec4(P,1.0); vZ=c.w; gl_Position=c; }`;
export const FS_PART = FRAME + LIN + `in vec2 vU; in vec4 vC; in float vZ; flat in float vK; out vec4 o; uniform sampler2D uD,uNoise; uniform vec2 uPo; void main(){ float z=lin(texture(uD,gl_FragCoord.xy*uPo).x); float sf=clamp((z-vZ)*(vK<0.5?1.6:vK<1.5?30.0:6.0),0.0,1.0); if(sf<=0.0) discard; float r=length(vU),a; if(vK<0.5){ float n=texture(uNoise,vU*0.22+vC.w*3.0+uCam.w*0.01).x; a=smoothstep(1.0,0.0,r)*smoothstep(0.25,0.7,n)*vC.a; o=vec4(vC.rgb*a*sf,a*sf*0.7); } else if(vK<1.5){ a=exp(-r*r*7.0)*vC.a; o=vec4(vC.rgb*a*sf,0.0); } else if(vK<2.5){ a=(1.0-abs(vU.x))*(1.0-abs(vU.y))*vC.a; o=vec4(vC.rgb*a*sf,0.0); } else if(vK<3.5){ a=smoothstep(1.0,0.75,max(abs(vU.x),abs(vU.y)))*vC.a; o=vec4(vC.rgb*a*sf,a*sf); } else { float y=vU.y*2.7; if(abs(y)>1.0) discard; float h=sqrt(1.0-y*y),e=vU.x>0.62?0.80:1.0; if(abs(y)>e) discard; a=smoothstep(1.0,0.94,abs(vU.x))*vC.a; vec3 c=vC.rgb*(0.16+0.62*h+1.9*pow(clamp(h*0.80+y*0.60,0.0,1.0),16.0))*(abs(vU.x+0.86)<0.05?0.45:1.0); o=vec4(c*a*sf,a*sf); } }`;
// texto e marcas projetados no mundo
export const VS_MARK = FRAME + `layout(location=0) in vec3 aPos; in vec2 aUV; out vec2 vU; out vec3 vP; void main(){ vU=aUV; vP=aPos; gl_Position=uVPn*vec4(aPos,1.0); }`;
export const FS_MARK = FRAME + LIN + `in vec2 vU; in vec3 vP; out vec4 o; uniform sampler2D uT,uD; uniform vec4 uTint; uniform vec2 uPo; void main(){ float z=lin(texture(uD,gl_FragCoord.xy*uPo).x); float d=lin(gl_FragCoord.z); if(d>z+0.12+d*0.004) discard; float a=texture(uT,vU).a; o=vec4(uTint.rgb*a*uTint.a,0.0); }`;
