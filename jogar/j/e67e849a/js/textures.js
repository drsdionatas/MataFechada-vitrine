// Todas as texturas do jogo nascem aqui, sem nenhuma imagem externa.
//  - materiais PBR (cor, normal, rugosidade, oclusão) por ruído procedural na GPU
//  - folhagem, camuflado rajado e letreiros desenhados em canvas
import { gl, Program, texture, rgba8, target, bindTarget, fullscreen, freeTex, FSVS } from './gl.js';
import { rng, TAU, PI, clamp, lerp, smooth } from './math.js';

// ordem das camadas do material
export const M = {
  LITTER: 0, GRASS: 1, COBBLE: 2, PAVER: 3, CONCRETE: 4, ROCK: 5, BARK: 6, BARK2: 7, WOOD: 8, TILE: 9,
  BRICK: 10, PAINT: 11, CLOTH: 12, DOCK: 13, MUD: 14, PLASTER: 15, METAL: 16, POLY: 17, KAWARA: 18, GRAVEL: 19, MOSS: 20,
  FIBRA: 21, BORRACHA: 22, // casco de fibra pintada; pneu e borracha
};
// tamanho real, em metros, de uma repetição de cada textura
export const TILE_M = [2.6, 2.0, 2.0, 1.6, 3.2, 2.4, 1.3, 1.3, 1.2, 1.6, 1.2, 1.2, 0.5, 1.0, 2.6, 2.4, 1.0, 0.3, 1.56, 1.6, 0.7, 1.2, 0.5];
const DEPTH_M = [0.045, 0.05, 0.030, 0.008, 0.007, 0.15, 0.042, 0.014, 0.005, 0.07, 0.010, 0.0022, 0.006, 0.022, 0.03, 0.006, 0.0015, 0.0010, 0.05, 0.02, 0.018, 0.0012, 0.0012];
export const NLAYERS = 23;

const NOISE = `
uvec2 pcg2(uvec2 v){ v=v*1664525u+1013904223u; v.x+=v.y*1664525u; v.y+=v.x*1664525u; v^=v>>16u; v.x+=v.y*1664525u; v.y+=v.x*1664525u; v^=v>>16u; return v; }
vec2 h22(ivec2 p){ return vec2(pcg2(uvec2(p+ivec2(40000))))*(1.0/4294967295.0); }
float h21(ivec2 p){ return h22(p).x; }
ivec2 wr(ivec2 p, ivec2 n){ return ((p%n)+n)%n; }
float vn(vec2 p, int n, int s){ ivec2 i=ivec2(floor(p)); vec2 f=fract(p); f=f*f*f*(f*(f*6.0-15.0)+10.0); ivec2 N=ivec2(n); ivec2 S=ivec2(s*131,s*57);
  float a=h21(wr(i,N)+S),b=h21(wr(i+ivec2(1,0),N)+S),c=h21(wr(i+ivec2(0,1),N)+S),d=h21(wr(i+ivec2(1,1),N)+S);
  return mix(mix(a,b,f.x),mix(c,d,f.x),f.y); }
// p em [0,1): repete sem emenda
float fbm(vec2 uv, int n, int o, int s){ float a=0.5,r=0.0,w=0.0; for(int i=0;i<o;i++){ r+=a*vn(uv*float(n),n,s+i*7); w+=a; a*=0.5; n*=2; } return r/w; }
float rid(vec2 uv, int n, int o, int s){ float a=0.5,r=0.0,w=0.0; for(int i=0;i<o;i++){ float v=1.0-abs(vn(uv*float(n),n,s+i*7)*2.0-1.0); r+=a*v*v; w+=a; a*=0.5; n*=2; } return r/w; }
// anisotrópico: frequências diferentes em x e y
float vn2(vec2 p, ivec2 N, int s){ ivec2 i=ivec2(floor(p)); vec2 f=fract(p); f=f*f*(3.0-2.0*f); ivec2 S=ivec2(s*131,s*57);
  float a=h21(wr(i,N)+S),b=h21(wr(i+ivec2(1,0),N)+S),c=h21(wr(i+ivec2(0,1),N)+S),d=h21(wr(i+ivec2(1,1),N)+S);
  return mix(mix(a,b,f.x),mix(c,d,f.x),f.y); }
float fb2(vec2 uv, ivec2 n, int o, int s){ float a=0.5,r=0.0,w=0.0; for(int i=0;i<o;i++){ r+=a*vn2(uv*vec2(n),n,s+i*7); w+=a; a*=0.5; n*=2; } return r/w; }
float lnh(vec2 p, ivec2 n, int o, int s, float g0){ float e=0.0015,v=fb2(p,n,o,s)-0.5; vec2 g=vec2(fb2(p+vec2(e,0.0),n,o,s)-0.5-v,fb2(p+vec2(0.0,e),n,o,s)-0.5-v)/e; return abs(v)/max(length(g),g0); }
vec4 voro(vec2 uv, ivec2 n, float jit, int s){ vec2 p=uv*vec2(n); ivec2 ip=ivec2(floor(p)); vec2 f=fract(p); float a=9.0,b=9.0; ivec2 id=ivec2(0); vec2 off=vec2(0.0);
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){ ivec2 g=ivec2(i,j),c=wr(ip+g,n)+ivec2(s*71,s*37); vec2 r=vec2(g)+mix(vec2(0.5),h22(c),jit)-f; float d=dot(r,r); if(d<a){b=a;a=d;id=c;off=r;}else if(d<b)b=d; }
  return vec4(sqrt(a),sqrt(b),h21(id+ivec2(5,9)),atan(off.y,off.x)); }
mat2 rot(float a){ float c=cos(a),s=sin(a); return mat2(c,-s,s,c); }
float rbox(vec2 p, vec2 b, float r){ vec2 d=abs(p)-b+r; return length(max(d,0.0))+min(max(d.x,d.y),0.0)-r; }
`;

// passo 1: altura + máscaras
const GEN1 = NOISE + `
in vec2 vUV; layout(location=0) out vec4 o; uniform float uTexel;
// folha caída: x distância normalizada, y posição ao longo da nervura
vec2 leaf(vec2 p, float L, float W){ float t=clamp(p.x/L*0.5+0.5,0.0,1.0); float w=W*pow(sin(3.14159*pow(t,0.8)),0.75); return vec2(abs(p.y)-w, t); }
void main(){ vec2 uv=vUV; float h=0.0; vec3 m=vec3(0.0);
#if MAT==0
  // terra roxa com serrapilheira
  float soil=fbm(uv,7,5,1)*0.7+fbm(uv,40,3,2)*0.3; h=0.12+soil*0.22; m=vec3(0.0,soil,fbm(uv,3,4,9));
  for(int l=0;l<11;l++){ int n=6+l; vec2 p=uv*float(n)+vec2(h21(ivec2(l,3)),h21(ivec2(l,8))); ivec2 ip=ivec2(floor(p));
    for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){ ivec2 g=ip+ivec2(i,j); ivec2 c=wr(g,ivec2(n))+ivec2(l*97,l*41); vec2 r=h22(c),r2=h22(c+13); if(r2.x>0.86) continue;
      vec2 q=(p-vec2(g)-r)/float(n)*2.6; q=rot(r2.y*6.283)*q; q.y+=q.x*q.x*(r.x-0.5)*5.0; float L=0.055+0.06*r.y, W=L*(0.30+0.25*r2.x);
      vec2 d=leaf(q,L,W); if(d.x<0.0){ float e=smoothstep(0.0,-0.006,d.x); float curl=abs(q.y)/W; float hh=0.30+float(l)*0.048+curl*curl*0.10+sin(q.x*300.0+q.y*160.0*sign(q.y))*0.010-exp(-abs(q.y)*600.0)*0.03; if(hh>h||e>0.99){ h=mix(h,hh,e); m=vec3(0.25+0.75*r.x,r2.y,d.y); } } } }
  // gravetos
  { int n=4; vec2 p=uv*float(n); ivec2 ip=ivec2(floor(p)); for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){ ivec2 g=ip+ivec2(i,j),c=wr(g,ivec2(n))+77; vec2 r=h22(c); vec2 q=rot(h21(c+5)*6.283)*((p-vec2(g)-r)/float(n)*2.6); q.y+=sin(q.x*14.0+r.x*6.0)*0.010; float d=max(abs(q.y)-0.006,abs(q.x)-0.16-0.2*r.x); if(d<0.0){ h=max(h,0.86-q.y*q.y*4000.0); m=vec3(0.1,2.0,0.5);} } }
#elif MAT==1
  // grama baixa: folha fina, curta, penteada em tufos, com palha seca por baixo
  float b=fbm(uv,6,5,1),bf=fbm(uv,60,3,2); h=0.08+b*0.18+bf*0.07; m=vec3(0.12,b,bf);
  for(int l=0;l<14;l++){ int n=26+l*3; vec2 p=uv*float(n)+vec2(h21(ivec2(l,3)),h21(ivec2(l,8))); ivec2 ip=ivec2(floor(p)); float pal=float(l)<4.0?1.0:0.0;
    for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){ ivec2 g=ip+ivec2(i,j),c=wr(g,ivec2(n))+ivec2(l*97,l*41); vec2 r=h22(c),r2=h22(c+13); if(r2.x<0.10) continue; vec2 ce=(vec2(g)+r)/float(n); float an=(vn(ce*5.0,5,61)+vn(ce*11.0,11,62)*0.5)*9.0+(r2.y-0.5)*2.2; vec2 q=(p-vec2(g)-r)/float(n)*2.0; q=rot(an)*q; q.y+=q.x*q.x*(r.x-0.5)*7.0; float L=0.046+0.030*r.y,t=clamp(q.x/L+0.5,0.0,1.0); float w=0.0026*sqrt(1.0-t)*(0.75+0.55*r.y); float d=abs(q.y)-w; if(d<0.0&&abs(q.x)<L*0.5){ float hh=0.18+float(l)*0.042+t*0.26-abs(q.y)/w*0.035; if(hh>h){ h=hh; m=vec3(0.36+0.64*t,mix(r2.x*0.84,0.90+0.1*r2.x,pal*step(0.35,r.x)),r.x);} } } }
#elif MAT==2
  // paralelepípedo de basalto: faces lascadas, cantos gastos, junta funda com terra
  vec2 q=uv+(vec2(fbm(uv,7,4,1),fbm(uv,7,4,2))-0.5)*0.030; float R=14.0,C=9.0; int ir=int(floor(q.y*R)); float x=q.x*C+h21(ivec2(wr(ivec2(ir),ivec2(14)).x,7))*3.0;
  ivec2 id=wr(ivec2(int(floor(x)),ir),ivec2(9,14)); vec2 f=vec2(fract(x),fract(q.y*R))-0.5; vec2 r=h22(id+11),r2=h22(id+37); vec2 cell=vec2(0.2222,0.1428);
  vec2 pm=rot((r.x-0.5)*0.16)*(f*cell); vec2 sm=(vec2(0.5)-vec2(0.012+0.034*r.x,0.020+0.050*r.y))*cell; float n=fbm(uv,26,5,3),n2=fbm(uv,84,4,4),n3=fbm(uv,150,3,8); vec4 fc=voro(uv+(vec2(n,n2)-0.5)*0.03,ivec2(34,30),0.95,12),pt=voro(uv,ivec2(96),0.9,14);
  float chip=smoothstep(0.58,0.74,fbm(uv,20,4,15)); float sd=rbox(pm,sm,0.018+0.020*r2.x)+(n-0.5)*0.020+(n2-0.5)*0.008+chip*0.010; float e=smoothstep(0.002,-0.020,sd); e=pow(e,0.62);
  float facet=dot(vec2(cos(fc.w),sin(fc.w))*fc.x,h22(ivec2(int(fc.z*900.0),3))-0.5); float pit=smoothstep(0.34,0.12,pt.x)*step(0.62,pt.z); float gr=fbm(uv,40,4,5),gv=voro(uv,ivec2(110),0.95,16).x;
  h=e*(0.60+0.16*(1.0-1.6*dot(f,f))+dot(f,r2-0.5)*0.34+(r.y-0.5)*0.15+facet*0.30+(n-0.5)*0.20+(n2-0.5)*0.12+(n3-0.5)*0.05-pit*0.10)+(1.0-e)*(0.05+0.16*gr+0.10*smoothstep(0.6,0.1,gv)); m=vec3(e,h21(id+3),clamp(n*0.35+n2*0.35+n3*0.45-pit*0.25,0.0,1.0));
#elif MAT==3
  // paver em espinha de peixe
  float K=16.0; vec2 p=uv*K; ivec2 c=ivec2(floor(p)); vec2 f=fract(p); int k=((c.x-c.y)%4+4)%4; vec2 lp; vec2 hs; ivec2 id;
  if(k==0){id=c;lp=f-vec2(1.0,0.5);hs=vec2(1.0,0.5);} else if(k==1){id=c-ivec2(1,0);lp=f+vec2(1.0,0.0)-vec2(1.0,0.5);hs=vec2(1.0,0.5);} else if(k==2){id=c-ivec2(0,1);lp=f+vec2(0.0,1.0)-vec2(0.5,1.0);hs=vec2(0.5,1.0);} else {id=c;lp=f-vec2(0.5,1.0);hs=vec2(0.5,1.0);}
  id=wr(id,ivec2(16)); vec2 r=h22(id+3); float n=fbm(uv,48,4,2); float sd=rbox(lp,hs-0.045,0.07)+(n-0.5)*0.05; float e=smoothstep(0.03,-0.09,sd);
  h=e*(0.72+(r.x-0.5)*0.22+dot(lp,r-0.5)*0.22+(n-0.5)*0.22)+(1.0-e)*0.08*n; m=vec3(e,r.y,n);
#elif MAT==4
  // concreto rachado, como o da entrada do jardim
  float n=fbm(uv,5,6,1), f=fbm(uv,60,4,2); vec2 w=(vec2(fbm(uv,6,5,3),fbm(uv,6,5,4))-0.5)*0.16; vec4 v=voro(uv+w,ivec2(4),0.95,1); vec4 v2=voro(uv+w*1.6,ivec2(9),0.95,2);
  float pres=smoothstep(0.42,0.60,fbm(uv,3,3,8)); float cr=smoothstep(0.028,0.0,v.y-v.x)*mix(0.35,1.0,pres); cr=max(cr,smoothstep(0.030,0.0,v2.y-v2.x)*pres*0.8);
  float pit=smoothstep(0.75,0.9,vn(uv*120.0,120,6)); h=0.72+(n-0.5)*0.35+(f-0.5)*0.22-cr*0.62-pit*0.12+(v.z-0.5)*0.10; m=vec3(cr,n,f);
#elif MAT==5
  // rocha: planos de clivagem em duas escalas, estratos inclinados, fendas finas, poros e grão
  vec2 w=(vec2(fbm(uv,3,5,3),fbm(uv,3,5,4))-0.5)*0.24; float big=fbm(uv+w*0.4,3,6,1); vec4 v=voro(uv+w,ivec2(4,5),1.0,1),v2=voro(uv+w*1.4,ivec2(11,13),1.0,2);
  float fa=dot(vec2(cos(v.w),sin(v.w))*v.x,h22(ivec2(int(v.z*997.0),3))-0.5),fb=dot(vec2(cos(v2.w),sin(v2.w))*v2.x,h22(ivec2(int(v2.z*997.0),7))-0.5); float st=fb2(uv+vec2(w.x,w.y*0.7+0.5*w.x),ivec2(2,17),5,4);
  float g1=fbm(uv,28,5,6),g2=fbm(uv,104,3,7),pr=fbm(uv,4,4,21); vec4 v3=voro(uv+w*0.5+(vec2(g1,g2)-0.5)*0.012,ivec2(5,3),1.0,31); float cr=smoothstep(0.030,0.0,v3.y-v3.x)*smoothstep(0.42,0.56,pr); cr=max(cr,smoothstep(0.040,0.0,v2.y-v2.x)*0.55*smoothstep(0.50,0.62,fbm(uv,7,3,22)));
  vec4 p=voro(uv,ivec2(40),0.95,14); float pit=smoothstep(0.32,0.10,p.x)*step(0.72,p.z); h=0.10+0.56*big+0.60*fa+0.44*fb+0.30*(st-0.5)+0.26*(g1-0.5)+0.11*(g2-0.5)-0.26*cr-0.07*pit; m=vec3(fbm(uv,3,5,19),g1*0.6+g2*0.4,cr);
#elif MAT==6
  // casca grossa: placas verticais que se entrelaçam, sulco fundo, quebras atravessadas e fibras
  vec2 w=vec2((fbm(uv,4,4,3)-0.5)*0.15,(fbm(uv,4,4,4)-0.5)*0.12),p=uv+w; float g1=fbm(uv,26,4,6),g2=fbm(uv,80,3,16),a=lnh(p,ivec2(10,1),3,1,1.8)+(g1-0.5)*0.016,b=lnh(p+0.31,ivec2(19,3),3,5,2.6)+(g1-0.5)*0.010,c=lnh(p+0.7,ivec2(7,12),3,8,2.0);
  float wd=0.55+0.9*fbm(uv,5,3,17),f1=smoothstep(0.0,0.034*wd,a),f2=smoothstep(0.0,0.017*wd,b),fib=fb2(uv+w*0.6,ivec2(64,6),4,5),q=smoothstep(0.0075,0.0,c)*smoothstep(0.46,0.60,fbm(uv,7,3,11)); vec4 es=voro(p,ivec2(17,9),0.95,7);
  h=f1*(0.34+0.18*fbm(p,5,3,12)+0.14*es.z+0.09*es.x)+f1*f2*0.20+(fib-0.5)*0.24+(g1-0.5)*0.17+(g2-0.5)*0.08-q*0.15*f1; m=vec3(fbm(uv,4,5,8),fib*0.6+g1*0.4,f1*(0.35+0.65*f2)*(1.0-q*0.7));
#elif MAT==7
  // casca clara e lisa: fissuras curtas, lenticelas, nós e crostas de líquen
  float n=fbm(uv,4,6,1),f=fb2(uv,ivec2(34,7),4,2),g1=fbm(uv,34,4,6); vec2 w=(vec2(fbm(uv,7,4,3),fbm(uv,7,4,4))-0.5)*0.09; float fi=smoothstep(0.020,0.0,abs(fb2(uv+w,ivec2(12,3),3,9)-0.5))*smoothstep(0.50,0.62,fbm(uv,6,3,10));
  vec2 lp=uv*vec2(9.0,38.0); float lr=h21(wr(ivec2(int(floor(lp.y)),5),ivec2(38,7))); lp.x+=lr*9.0; ivec2 li=wr(ivec2(floor(lp)),ivec2(9,38)); vec2 lf=fract(lp)-0.5,lh=h22(li+41); float len=step(0.72,lh.x)*smoothstep(1.0,0.4,length((lf+vec2(0.0,(lh.y-0.5)*0.4))*vec2(2.3,3.6)));
  vec2 z=uv+w*0.35+(vec2(fbm(uv,40,3,12),fbm(uv,40,3,13))-0.5)*0.030; vec4 a1=voro(z,ivec2(7),0.95,21),a2=voro(z+0.37,ivec2(15),0.95,22); float pz=fbm(uv,3,4,23),r1=(0.18+0.34*a1.z)*step(1.0-0.62*smoothstep(0.40,0.60,pz),fract(a1.z*7.3)),r2=(0.16+0.34*a2.z)*step(1.0-0.55*smoothstep(0.36,0.60,pz),fract(a2.z*5.7)); float l1=smoothstep(0.0,0.045,r1-a1.x),l2=smoothstep(0.0,0.06,r2-a2.x),g3=fbm(uv,84,3,15);
  h=0.50+(n-0.5)*0.42+(f-0.5)*0.30+(g1-0.5)*0.20-fi*0.34+len*0.10+max(l1,l2)*(0.05+0.24*(g3-0.42)); m.x=max(l1*step(0.45,fract(a1.z*3.1)),l2*step(0.5,fract(a2.z*3.1))); m=vec3(m.x,n*0.5+f*0.3+g1*0.2,min(fi,0.95)+step(0.5,max(l1,l2)*(1.0-m.x))*2.0);
#elif MAT==8
  // madeira com veios ao longo de y
  // o veio desvia do nó e fecha em volta dele; lenho escuro em linhas finas, fibra solta e rachadura de sol
  float w=fb2(uv,ivec2(3,1),4,1),fr=fb2(uv,ivec2(8,1),4,8); vec4 kn=voro(uv,ivec2(2,2),0.9,5); vec2 dm=kn.x*vec2(cos(kn.w),sin(kn.w))*vec2(0.5,0.5)*vec2(1.0,0.42); float dk=length(dm),Rk=0.007+0.010*fract(kn.z*7.7); float x=uv.x+(w-0.5)*0.11+dm.x*0.80*exp(-dk*dk/0.0009); float g1=sin(x*6.2832*17.0+w*16.0+fr*11.0)*0.5+0.5,g2=sin(x*6.2832*49.0+w*21.0+fr*17.0)*0.5+0.5; float g=1.0-pow(g1,2.2)*0.34-pow(g2,3.0)*0.34*(0.35+0.65*fr); float fi=fb2(uv+vec2((w-0.5)*0.03,0.0),ivec2(120,5),4,2),po=smoothstep(0.76,0.88,fb2(uv,ivec2(170,22),2,12)); float crk=smoothstep(0.80,0.92,fb2(uv+vec2((w-0.5)*0.04,0.0),ivec2(26,2),3,9)); float kd=smoothstep(Rk,Rk*0.72,dk+(fi-0.5)*0.004),an=sin(dk*1500.0+fr*6.0)*0.5+0.5;
  g=mix(g,0.30+0.35*an,kd); h=0.55+(g-0.6)*0.16+(fi-0.5)*0.34-crk*0.55-po*0.16-kd*0.10-smoothstep(0.004,0.0,abs(dk-Rk))*0.22; m=vec3(clamp(g*0.62+fi*0.42-po*0.10,0.0,1.0),crk,kd);
#elif MAT==9
  // telha colonial
  float n=fbm(uv,20,4,1); float cx=uv.x*8.0; int ic=int(floor(cx)); float fx=fract(cx)-0.5; float ry=uv.y*4.0+((ic&1)==1?0.5:0.0)+(h21(ivec2(ic,3))-0.5)*0.12; int ir=int(floor(ry)); float fy=fract(ry); ivec2 id=wr(ivec2(ic,ir),ivec2(8,4)); vec2 r=h22(id+7);
  float arc=sqrt(max(0.0,1.0-fx*fx*3.4)); bool cap=(ic&1)==0; float b=cap?0.42+0.44*arc:0.40-0.34*arc; h=b+(1.0-fy)*0.13*(cap?1.0:0.7)+(n-0.5)*0.06; float lip=smoothstep(0.0,0.035,fy); h-=(1.0-lip)*0.10; m=vec3(r.x,n,fbm(uv,4,5,5)*(cap?0.7:1.0));
#elif MAT==10
  float R=16.0,C=5.0; int ir=int(floor(uv.y*R)); float x=uv.x*C+((ir&1)==1?0.5:0.0); ivec2 id=wr(ivec2(int(floor(x)),ir),ivec2(5,16)); vec2 f=vec2(fract(x),fract(uv.y*R))-0.5; float n=fbm(uv,40,4,2),n2=fbm(uv,14,4,6); vec2 pm=f*vec2(0.24,0.075); float sd=rbox(pm,vec2(0.114,0.0315),0.006)+(n-0.5)*0.006; float e=smoothstep(0.002,-0.004,sd); vec2 r=h22(id+3);
  h=e*(0.70+(r.x-0.5)*0.25+(n-0.5)*0.35)+(1.0-e)*(0.20+0.2*n2); m=vec3(e,r.y,n*0.5+n2*0.5);
#elif MAT==11
  // tinta velha: descascado miúdo que junta em manchas, riscos e casca de laranja
  float n=fbm(uv,5,6,1),f=fbm(uv,46,4,2),pz=smoothstep(0.50,0.70,fbm(uv,4,4,9)); float ch=smoothstep(0.735,0.750,fbm(uv,16,6,3)*0.62+f*0.38+pz*0.075-0.035); float sc=smoothstep(0.94,0.98,fb2(rot(0.5)*uv,ivec2(3,150),2,5))*step(0.55,n); h=0.7+(n-0.5)*0.18+(f-0.5)*0.12-ch*0.30-sc*0.12; m=vec3(max(ch,sc*0.6),n,f);
#elif MAT==12
  // tecido: trama, ripstop e vincos
  vec2 t=uv*vec2(170.0); float we=0.5+0.25*sin(t.x*6.2832)+0.25*sin(t.y*6.2832+3.14159*floor(mod(t.x,2.0))); vec2 g=abs(fract(uv*42.0)-0.5); float rip=smoothstep(0.42,0.5,max(g.x,g.y));
  vec2 w=vec2(fbm(uv,3,3,3),fbm(uv,3,3,4))*0.35; float wr1=rid(uv+w,3,3,5), wr2=rid(uv.yx+w.yx*0.7,5,3,9); h=0.30+0.42*wr1*wr1+0.18*wr2+we*0.020+rip*0.014; m=vec3(we,rip,wr1);
#elif MAT==13
  // píer modular de plástico, com pinos
  vec2 p=uv*2.0; vec2 f=fract(p)-0.5; float sd=rbox(f,vec2(0.485),0.05); float e=smoothstep(0.0,-0.02,sd); vec2 s=fract(p*vec2(5.0,8.0))-0.5; float st=smoothstep(0.04,-0.12,rbox(s,vec2(0.34,0.30),0.2)); float n=fbm(uv,30,4,1),d=fbm(uv,4,5,2); h=e*(0.45+0.40*st*smoothstep(-0.03,-0.07,sd))+(n-0.5)*0.05; m=vec3(e,st,d*0.7+n*0.3);
#elif MAT==14
  float n=fbm(uv,5,6,1),f=fbm(uv,34,4,2),f2=fbm(uv,90,3,5),on=fbm(uv,3,4,9); vec2 w=(vec2(f,f2)-0.5)*0.022; vec4 v=voro(uv+w,ivec2(24),1.0,3),v2=voro(uv+w+0.3,ivec2(56),1.0,4),v3=voro(uv+w,ivec2(120),1.0,6); float r1=(0.14+0.30*fract(v.z*7.3))*step(0.90,v.z),r2=(0.14+0.28*fract(v2.z*5.1))*step(0.80,v2.z)*smoothstep(0.44,0.58,on),p1=sqrt(clamp(1.0-v.x*v.x/max(r1*r1,1e-4),0.0,1.0)),p2=sqrt(clamp(1.0-v2.x*v2.x/max(r2*r2,1e-4),0.0,1.0)); float tor=sqrt(max(0.0,1.0-v3.x*v3.x*2.0))*step(0.45,v3.z); h=0.30+(n-0.5)*0.62+(f-0.5)*0.24+(f2-0.5)*0.12+tor*0.07+max(p1*0.34,p2*0.17); m=vec3(max(smoothstep(0.0,0.25,p1),smoothstep(0.0,0.3,p2)),n,mix(f,p1>0.0?fract(v.z*13.0):fract(v2.z*17.0),step(0.01,max(p1,p2))));
#elif MAT==15
  float n=fbm(uv,5,6,1),f=fbm(uv,50,4,2),pq=fbm(uv,7,6,4)+(f-0.5)*0.10; float pe=smoothstep(0.690,0.700,pq+(fbm(uv,22,3,14)-0.5)*0.16); float cr=smoothstep(0.016,0.0,abs(fbm(uv,9,4,7)-0.5))*smoothstep(0.46,0.58,fbm(uv,4,3,8)); float des=fb2(rot(0.35)*uv,ivec2(5,46),4,17); h=0.6+(n-0.5)*0.36+(f-0.5)*0.30+(des-0.5)*0.22-pe*0.30-cr*0.16+pe*(fbm(uv,30,4,9)-0.5)*0.5; m=vec3(max(pe,cr*0.45),n*0.7+des*0.3,f);
#elif MAT==16
  float n=fbm(uv,7,6,1),b=fb2(uv,ivec2(160,3),3,2),f=fbm(uv,64,3,3); float ru=smoothstep(0.60,0.72,fbm(uv,6,6,5)); h=0.6+(b-0.5)*0.35+(n-0.5)*0.2-ru*0.15+(f-0.5)*0.2*ru; m=vec3(ru,n,b);
#elif MAT==17
  // plástico injetado: grão fino do molde, ondulação leve e riscos de uso
  float n=fbm(uv,5,5,1),f=fbm(uv,72,4,2),s=0.0; for(int k=0;k<4;k++) s=max(s,smoothstep(0.952,0.984,fb2(rot(0.4+float(k)*0.83)*uv,ivec2(2,120),2,10+k))*smoothstep(0.48,0.70,fbm(uv,3,3,20+k))); h=0.5+(f-0.5)*0.24+(n-0.5)*0.26-s*0.12; m=vec3(n,f,s);
#elif MAT==18
  // telha japonesa
  float n=fbm(uv,24,4,1); float cx=uv.x*6.0; float fx=fract(cx)-0.5; float ry=uv.y*6.0; float fy=fract(ry); ivec2 id=wr(ivec2(int(floor(cx)),int(floor(ry))),ivec2(6)); float rd=smoothstep(0.17,0.0,abs(fx)-0.02); float wv=0.30-0.10*cos(fx*6.2832); h=mix(wv,0.80,rd*(1.0-0.3*abs(fx)/0.17))+(1.0-fy)*0.12; h-=(1.0-smoothstep(0.0,0.05,fy))*0.10; h+=(n-0.5)*0.05; m=vec3(h21(id+3),n,fbm(uv,4,5,4));
#elif MAT==21
  // fibra de vidro pintada: brilho de gel, marca do molde, risco de uso e lasca
  float n=fbm(uv,4,5,1),f=fbm(uv,96,3,2),s=0.0; for(int k=0;k<5;k++) s=max(s,smoothstep(0.960,0.986,fb2(rot(0.3+float(k)*0.71)*uv,ivec2(2,150),2,10+k))*smoothstep(0.50,0.70,fbm(uv,3,3,20+k))); vec4 v=voro(uv,ivec2(8),1.0,6); float la=smoothstep(0.075,0.045,v.x+(f-0.5)*0.12)*step(0.93,v.z); h=0.6+(n-0.5)*0.20+(f-0.5)*0.07-s*0.12-la*0.35; m=vec3(max(s*0.45,la),n,f);
#elif MAT==22
  // borracha: grão fosco, rachadura de sol e poeira
  float n=fbm(uv,6,5,1),f=fbm(uv,110,3,2),cr=smoothstep(0.020,0.0,abs(fbm(uv,20,4,7)-0.5))*smoothstep(0.50,0.62,n); h=0.5+(n-0.5)*0.30+(f-0.5)*0.34-cr*0.26; m=vec3(cr,n,f);
#else
  // brita / areia do jardim zen
  float n=fbm(uv,6,5,1); vec4 v=voro(uv,ivec2(52),0.95,3),v2=voro(uv+0.37,ivec2(80),0.95,5); h=max(0.75*sqrt(max(0.0,1.0-v.x*v.x*2.6))*(0.6+0.4*v.z),0.5*sqrt(max(0.0,1.0-v2.x*v2.x*2.8))*(0.6+0.4*v2.z))+(n-0.5)*0.1; m=vec3(v.z,n,v2.z);
#endif
#if MAT==20
  // musgo: almofadas de vários tamanhos com penugem
  { vec2 w=(vec2(fbm(uv,5,4,3),fbm(uv,5,4,4))-0.5)*0.16+(vec2(fbm(uv,34,3,13),fbm(uv,34,3,14))-0.5)*0.030; vec4 v=voro(uv+w,ivec2(8),1.0,3),v2=voro(uv+w,ivec2(19),1.0,5),v3=voro(uv+w*0.4,ivec2(74),1.0,6); float n=fbm(uv,5,5,1),f=fbm(uv,70,3,2),e3=sqrt(max(0.0,1.0-v3.x*v3.x*1.5))*(0.45+0.55*v3.z); h=0.06+0.40*sqrt(max(0.0,1.0-v.x*v.x*1.2))+0.24*sqrt(max(0.0,1.0-v2.x*v2.x*1.3))*(0.5+0.5*v2.z)+(f-0.5)*0.22+e3*0.17+(n-0.5)*0.34; m=vec3(v2.z,n,f*0.45+e3*0.55); }
#endif
  o=vec4(h,m); }`;

// passo 2: normal, oclusão, cor e rugosidade
const GEN2 = NOISE + `
in vec2 vUV; layout(location=0) out vec4 oA; layout(location=1) out vec4 oN; uniform sampler2D uH; uniform vec2 uK; // profundidade/texel, tamanho
vec3 srgb(float r,float g,float b){ return pow(vec3(r,g,b)/255.0,vec3(2.2)); }
void main(){ vec2 uv=vUV; vec4 d=texture(uH,uv); float h=d.x; vec3 m=d.yzw; float e=1.0/uK.y;
  float hx=texture(uH,uv+vec2(e,0)).x-texture(uH,uv-vec2(e,0)).x, hy=texture(uH,uv+vec2(0,e)).x-texture(uH,uv-vec2(0,e)).x;
  vec3 n=normalize(vec3(-hx*uK.x*0.5,-hy*uK.x*0.5,1.0)); float occ=0.0,av=0.0; for(int i=0;i<18;i++){ float a=float(i)*2.39996,r=1.5+float(i)*0.95*uK.y/512.0; float hh=texture(uH,uv+vec2(cos(a),sin(a))*r*e).x-h,dh=hh*uK.x/r; av-=hh; occ+=clamp(dh*0.9-0.05,0.0,1.2);} float ao=clamp(1.0-occ/18.0*2.1,0.12,1.0),cav=av/18.0;
  vec3 c=vec3(0.5); float rg=0.8; float tint=1.0; float mac=fbm(uv,3,5,21), mic=fbm(uv,70,3,22);
#if MAT==0
  vec3 soil=mix(srgb(74.,43.,31.),srgb(108.,68.,50.),m.y); if(m.x<0.02){ c=soil*(0.75+0.5*mic); rg=0.92; } else if(m.y>1.5){ c=srgb(78.,58.,42.); rg=0.9; } else { vec3 a=mix(srgb(94.,68.,48.),srgb(146.,112.,76.),m.x); a=mix(a,srgb(164.,136.,80.),step(0.90,m.y)); a=mix(a,srgb(80.,86.,48.),step(m.y,0.09)); a=mix(a,srgb(66.,46.,36.),step(0.58,m.y)*step(m.y,0.76)); a=mix(a,srgb(128.,114.,98.),step(0.40,m.y)*step(m.y,0.52)*0.7); c=a*(0.7+0.5*mic)*(0.75+0.35*sin(m.z*3.14)); rg=0.62; } c*=1.0+clamp(cav*2.0,-0.42,0.38); tint=h;
#elif MAT==1
  vec3 g=mix(srgb(40.,52.,26.),srgb(82.,98.,48.),m.x*0.75+0.25*m.z); g=mix(g,srgb(104.,108.,56.),smoothstep(0.55,0.95,m.z)*0.45); g=mix(g,srgb(128.,112.,76.)*(0.75+0.4*m.z),step(0.86,m.y)*0.80); g=mix(g,srgb(58.,78.,38.),smoothstep(0.55,0.40,mac)*0.55); c=m.x<0.2?mix(srgb(82.,66.,42.),srgb(112.,96.,60.),smoothstep(0.42,0.62,m.z)*0.8)*(0.72+0.5*mic):g*(0.67+0.40*mic); c*=1.0+clamp(cav*1.25,-0.26,0.26); ao=mix(1.0,ao,0.62); rg=0.84; tint=h;
#elif MAT==2
  vec3 st=mix(srgb(72.,68.,64.),srgb(130.,121.,109.),m.y*0.75+0.25*mac); st=mix(st,srgb(118.,102.,86.),step(0.84,m.y)*0.55); st*=1.0+clamp(cav*2.6,-0.45,0.40); float spk=fbm(uv,190,3,31); st*=0.62+0.62*m.z+0.34*(spk-0.5); st=mix(st,st*1.22+0.012,smoothstep(0.62,0.80,h)*0.55);
  vec3 gr=mix(srgb(92.,52.,35.),srgb(66.,43.,32.),mic); float moss=smoothstep(0.50,0.62,mac+(mic-0.5)*0.3); gr=mix(gr,mix(srgb(44.,58.,24.),srgb(78.,92.,38.),mic),moss*0.8); float sh=smoothstep(0.10,0.62,m.x); c=mix(gr*(0.55+0.7*mic),st,sh); c=mix(c,gr,(1.0-smoothstep(0.30,0.55,h))*0.45*sh); rg=mix(0.95,0.50+0.30*(1.0-m.z),sh); tint=h;
#elif MAT==3
  vec3 b=mix(srgb(142.,72.,54.),srgb(178.,104.,80.),m.y); c=mix(srgb(96.,80.,68.)*(0.6+0.6*mic),b*(0.72+0.5*m.z),m.x)*(0.85+0.3*mac); rg=0.80; tint=h;
#elif MAT==4
  c=mix(srgb(128.,120.,108.),srgb(168.,160.,146.),m.y)*(0.80+0.4*m.z); c=mix(c,srgb(104.,74.,54.),smoothstep(0.50,0.72,mac)*0.45); c*=1.0-0.72*m.x; rg=0.84; tint=h;
#elif MAT==5
  c=mix(srgb(84.,78.,70.),srgb(150.,140.,122.),clamp(h*0.62+m.y*0.62-0.22,0.0,1.0))*(0.76+0.48*mic); c=mix(c,srgb(146.,112.,80.)*(0.7+0.6*m.y),smoothstep(0.50,0.66,mac)*0.24); c=mix(c,srgb(92.,96.,92.)*(0.7+0.6*mic),smoothstep(0.52,0.36,mac)*0.40);
  float lq=fbm(uv,12,5,33)+(mic-0.5)*0.16,li=smoothstep(0.585,0.610,lq); c=mix(c,mix(srgb(168.,166.,150.),srgb(142.,140.,104.),step(0.5,fbm(uv,5,2,37))),li*0.40); c*=1.0-0.62*m.z; c*=1.0+clamp(cav*4.2,-0.60,0.62); rg=0.74+0.2*mic; tint=clamp(h,0.0,1.0);
#elif MAT==6
  vec3 pl=mix(srgb(86.,68.,54.),srgb(142.,128.,110.),clamp(m.y*0.9+0.45*(mac-0.5)+0.05,0.0,1.0)); c=mix(srgb(60.,45.,35.),pl,m.z)*(0.72+0.5*mic); vec4 lv=voro(uv+(vec2(mic,fbm(uv,44,3,34))-0.5)*0.035,ivec2(12),0.95,35); float li=smoothstep(0.0,0.05,(0.16+0.30*lv.z)*step(0.62,fract(lv.z*6.1))-lv.x)*smoothstep(0.42,0.56,fbm(uv,3,4,33))*smoothstep(0.35,0.7,m.z); c=mix(c,mix(srgb(150.,154.,136.),srgb(122.,130.,96.),step(0.5,fract(lv.z*3.7))),li*0.46); float moss=smoothstep(0.58,0.74,m.x+(mic-0.5)*0.2)*smoothstep(0.2,0.6,m.z); c=mix(c,srgb(84.,90.,50.)*(0.6+0.7*mic),moss*0.32); c*=1.0+clamp(cav*2.4,-0.42,0.46); rg=0.90; tint=1.0-moss*0.7;
#elif MAT==7
  float lb=step(1.0,m.z),fi=fract(m.z); c=mix(srgb(98.,86.,73.),srgb(156.,144.,126.),clamp(m.y*1.5-0.25,0.0,1.0))*(0.80+0.4*mic); c*=1.0-0.55*fi; float al=smoothstep(0.50,0.68,fb2(uv,ivec2(7,2),4,41)); c=mix(c,srgb(82.,84.,60.)*(0.7+0.6*mic),al*0.42); c=mix(c,srgb(176.,176.,158.)*(0.66+0.6*mic),m.x*0.56); c=mix(c,srgb(126.,130.,100.)*(0.66+0.65*mic),lb*0.46); c*=1.0+clamp(cav*4.0,-0.45,0.42); rg=0.86; tint=1.0-max(m.x,lb)*0.5;
#elif MAT==8
  c=mix(vec3(0.46,0.42,0.38),vec3(1.0),smoothstep(0.10,0.95,m.x))*(0.84+0.28*mic)*(0.84+0.32*mac); c*=1.0-0.66*m.y; c*=1.0-0.42*m.z; c*=1.0+clamp(cav*1.6,-0.22,0.16); rg=0.64+0.26*(1.0-m.x);
#elif MAT==9
  vec3 t=mix(srgb(150.,78.,50.),srgb(196.,116.,78.),m.x); c=t*(0.7+0.5*m.y); float gr=smoothstep(0.42,0.66,m.z+(mic-0.5)*0.3); c=mix(c,srgb(62.,54.,46.),gr*0.7); rg=0.86;
#elif MAT==10
  vec3 b=mix(srgb(120.,56.,44.),srgb(166.,88.,66.),m.y); c=mix(srgb(150.,142.,130.)*(0.6+0.5*mic),b*(0.65+0.7*m.z),m.x)*(0.8+0.35*mac); rg=0.88;
#elif MAT==11
  c=vec3(0.92)*(0.76+0.30*m.y)*(0.90+0.20*m.z); vec3 ru=mix(srgb(64.,40.,28.),srgb(116.,68.,40.),mic); c=mix(c,ru,m.x); float st=smoothstep(0.60,0.82,fb2(uv,ivec2(34,2),4,41))*0.35; c=mix(c,c*vec3(0.62,0.52,0.45),st); rg=mix(0.36+0.30*m.y,0.92,m.x); tint=1.0-m.x;
#elif MAT==12
  c=vec3(0.90)*(0.86+0.16*m.x)*(0.90+0.2*mac)*(1.0-0.10*m.y); rg=0.90;
#elif MAT==13
  c=vec3(0.90)*(0.70+0.35*m.y)*(0.62+0.6*m.z); c=mix(c*0.35,c,m.x); rg=0.55+0.2*m.z;
#elif MAT==14
  c=mix(srgb(74.,46.,32.),srgb(124.,84.,58.),m.y)*(0.75+0.4*m.z); c=mix(c,mix(srgb(98.,78.,64.),srgb(146.,134.,120.),m.z)*(0.8+0.4*mic),m.x*0.85); c*=1.0+clamp(cav*1.8,-0.35,0.25); rg=mix(0.86,0.62,m.x); tint=h;
#elif MAT==15
  c=vec3(0.92,0.905,0.87)*(0.74+0.30*m.y)*(0.94+0.12*m.z); c=mix(c,mix(srgb(96.,84.,72.),srgb(150.,136.,116.),mic),m.x*0.86); float enc=smoothstep(0.50,0.70,mac+(m.z-0.5)*0.3); c=mix(c,c*vec3(0.74,0.62,0.48),enc*0.55); c*=1.0+clamp(cav*3.2,-0.45,0.30); rg=0.90; tint=1.0-m.x*0.8;
#elif MAT==16
  c=vec3(0.90)*(0.80+0.3*m.z)*(0.85+0.25*m.y); vec3 ru=mix(srgb(84.,44.,28.),srgb(140.,80.,46.),mic); c=mix(c,ru,m.x*0.75); rg=mix(0.34+0.22*m.y,0.90,m.x); tint=1.0-m.x*0.75;
#elif MAT==17
  c=vec3(0.92)*(0.84+0.20*m.x+0.06*m.y)*(1.0+0.22*m.z); rg=clamp(0.60+0.22*(m.x-0.5)+0.26*(m.y-0.5)+0.18*m.z,0.1,1.0);
#elif MAT==18
  c=mix(srgb(58.,60.,66.),srgb(92.,94.,100.),m.x)*(0.75+0.5*m.y); float gr=smoothstep(0.52,0.70,m.z); c=mix(c,srgb(78.,84.,62.),gr*0.6); rg=0.52+0.2*m.y;
#elif MAT==21
  float es=smoothstep(0.50,0.80,fb2(uv+vec2((fbm(uv,6,3,43)-0.5)*0.03,0.0),ivec2(34,3),5,41))*smoothstep(0.35,0.62,fbm(uv,3,4,44)); c=vec3(0.93)*(0.96+0.07*(mic-0.5)); c*=mix(vec3(1.0),vec3(0.84,0.82,0.74),es*0.34); c=mix(c,vec3(0.50,0.48,0.42),m.x*0.45); rg=clamp(0.17+0.16*es+0.40*m.x+0.14*(m.y-0.5)+0.06*(mic-0.5),0.06,1.0); tint=1.0-m.x*0.3;
#elif MAT==22
  float po=smoothstep(0.52,0.74,mac+(mic-0.5)*0.25); c=vec3(0.82)*(0.78+0.34*m.y)*(0.84+0.3*m.z)*(1.0-0.4*m.x); c=mix(c,vec3(0.78,0.66,0.52),po*0.45); rg=0.92-0.10*m.y; tint=1.0-po*0.085;
#else
  c=mix(srgb(160.,152.,140.),srgb(206.,200.,188.),m.x)*(0.7+0.4*mic); rg=0.88; tint=h;
#endif
#if MAT==20
  { float t=clamp(h*0.80+(m.z-0.5)*0.55+0.05,0.0,1.0); c=mix(srgb(40.,50.,23.),srgb(80.,95.,44.),t); c=mix(c,srgb(104.,108.,56.),smoothstep(0.62,0.95,t)*0.40); c=mix(c,srgb(98.,84.,56.)*(0.6+0.5*t),smoothstep(0.54,0.70,m.y+(m.x-0.5)*0.2)*0.40); c=mix(c,srgb(66.,86.,40.)*(0.6+0.6*t),smoothstep(0.46,0.32,m.y)*0.5); c*=1.0+clamp(cav*1.7,-0.36,0.28); rg=0.95; tint=h; }
#endif
  oA=vec4(sqrt(clamp(c,0.0,1.0)),clamp(tint,0.0,1.0)); oN=vec4(n.xy*0.5+0.5,clamp(rg,0.04,1.0),ao); }`;

// microdetalhe visto de perto: normal, variação de cor e de brilho em ladrilhos pequenos
export const DET_M = [0.30, 0.28, 0.25, 0.060, 0.22, 0.045, 0.050, 0.090, 0.042]; // os três últimos: cordura, couro e malha de lã
const DET1 = NOISE + `in vec2 vUV; layout(location=0) out vec4 o; void main(){ vec2 uv=vUV; float h=0.5,c=0.5,r=0.5;
#if DET==0
  // pedra: cristais, poros e lascas
  float n=fbm(uv,9,6,1),f=fbm(uv,48,4,2); vec4 v=voro(uv,ivec2(44),1.0,3),v2=voro(uv+0.3,ivec2(90),1.0,4),p=voro(uv+0.6,ivec2(26),1.0,5); float pit=smoothstep(0.30,0.10,p.x)*step(0.55,p.z); h=0.5+(n-0.5)*0.55+(f-0.5)*0.35+(v.z-0.5)*0.10-pit*0.35; c=0.5+(v.z-0.5)*0.26+(v2.z-0.5)*0.22+(n-0.5)*0.35-pit*0.18; r=0.5+(v2.z-0.5)*0.30+pit*0.2;
#elif DET==1
  // terra: grumos, areia e fiapos
  vec4 v=voro(uv,ivec2(22),1.0,3),v2=voro(uv+0.37,ivec2(54),1.0,5); float n=fbm(uv,8,6,1); float a=sqrt(max(0.0,1.0-v.x*v.x*2.4))*step(0.35,v.z),b=sqrt(max(0.0,1.0-v2.x*v2.x*2.6)); float fi=smoothstep(0.90,0.96,fb2(rot(0.7)*uv,ivec2(5,90),2,8))+smoothstep(0.90,0.96,fb2(rot(-0.9)*uv,ivec2(6,80),2,9)); h=0.25+0.40*a*v.z+0.26*b*v2.z+(n-0.5)*0.45+fi*0.12; c=0.5+(v.z-0.5)*0.22*a+(v2.z-0.5)*0.26+(n-0.5)*0.40+fi*0.10; r=0.62-0.2*a;
#elif DET==2
  // madeira e casca: fibras, poros e farpas
  float a=fb2(uv,ivec2(46,3),5,1),b=fb2(uv+0.2,ivec2(120,8),3,2),p=smoothstep(0.80,0.90,fb2(uv,ivec2(80,14),2,5)); h=0.5+(a-0.5)*0.9+(b-0.5)*0.45-p*0.30; c=0.5+(a-0.5)*0.55+(b-0.5)*0.30-p*0.22; r=0.5+p*0.2-(a-0.5)*0.2;
#elif DET==3
  // tecido ripstop: sarja com fio reforçado a cada 7,5 mm
  float T=64.0; vec2 t=uv*T; ivec2 it=ivec2(floor(t)); vec2 f=fract(t)-0.5; int tw=((it.x+it.y)%4+4)%4; bool wa=tw<2; float w=wa?1.0-abs(f.x)*1.7:1.0-abs(f.y)*1.7; float along=wa?cos(f.y*3.1416):cos(f.x*3.1416); float th=sqrt(max(w,0.0))*(0.62+0.38*along); vec2 g=abs(fract(uv*8.0+0.5/64.0)-0.5); float rp=max(smoothstep(0.455,0.475,g.x),smoothstep(0.455,0.475,g.y)); float fz=fbm(uv,64,3,3),n=fbm(uv,6,4,1); h=0.20+0.55*th+rp*0.26+(fz-0.5)*0.25; c=0.5+(th-0.55)*0.30+(h21(wa?ivec2(it.x,1):ivec2(it.y,2))-0.5)*0.16+(fz-0.5)*0.22+(n-0.5)*0.16+rp*0.05; r=0.55+(fz-0.5)*0.3;
#elif DET==4
  // tinta, metal e plástico: casca de laranja, riscos finos, poeira
  float o1=fbm(uv,26,3,1),n=fbm(uv,5,5,2); float s=0.0; for(int k=0;k<4;k++) s=max(s,smoothstep(0.955,0.985,fb2(rot(0.4+float(k)*0.83)*uv,ivec2(2,170),2,10+k))*smoothstep(0.45,0.7,fbm(uv,4,3,20+k))); vec4 d=voro(uv,ivec2(60),1.0,6); float du=smoothstep(0.16,0.05,d.x)*step(0.86,d.z); h=0.5+(o1-0.5)*0.30-s*0.35+du*0.25; c=0.5+(n-0.5)*0.22+s*0.16+du*0.12; r=0.5+(n-0.5)*0.45+s*0.18+du*0.3;
#elif DET==6
  // cordura: náilon grosso em tela, fio achatado com brilho no alto e fiapo solto
  float T=40.0; vec2 t=uv*T; ivec2 it=ivec2(floor(t)); vec2 f=fract(t)-0.5; bool wa=((it.x+it.y)&1)==0; float ac=wa?f.x:f.y,lo=wa?f.y:f.x; float th=sqrt(max(0.0,1.0-ac*ac*3.4))*(0.50+0.50*cos(lo*3.0)); float fz=fbm(uv,80,3,3),n=fbm(uv,5,4,1),fi=smoothstep(0.90,0.96,fb2(rot(0.8)*uv,ivec2(6,70),2,8)); float vf=h21(wa?ivec2(it.x,1):ivec2(it.y,2)); h=0.16+0.62*th+(fz-0.5)*0.24+fi*0.18; c=0.5+(th-0.52)*0.46+(vf-0.5)*0.16+(fz-0.5)*0.18+(n-0.5)*0.22+fi*0.12; r=0.60-(th-0.5)*0.36+(fz-0.5)*0.2;
#elif DET==7
  // couro e camurça: poro miúdo, ruga que se cruza, riscado
  vec4 v=voro(uv+(vec2(fbm(uv,14,3,1),fbm(uv,14,3,2))-0.5)*0.03,ivec2(34),1.0,3),v2=voro(uv+0.4,ivec2(72),1.0,4); float n=fbm(uv,6,5,1),f=fbm(uv,60,3,5); float ru=smoothstep(0.10,0.0,v.y-v.x),r2=smoothstep(0.10,0.0,v2.y-v2.x); float s=smoothstep(0.93,0.98,fb2(rot(0.5)*uv,ivec2(3,110),2,10))*smoothstep(0.45,0.62,fbm(uv,4,3,20)); h=0.55-ru*0.34-r2*0.16+(n-0.5)*0.40+(f-0.5)*0.26-s*0.15; h+=ru*0.12; c=0.5-ru*0.10-r2*0.05+(n-0.5)*0.40+(f-0.5)*0.22+s*0.14; r=0.55+ru*0.16+(n-0.5)*0.35-s*0.1;
#elif DET==8
  // malha de lã: colunas de ponto em V com penugem
  vec2 t=uv*vec2(16.0,22.0); float fx=fract(t.x)-0.5,ry=t.y-abs(fx)*1.25,fy=fract(ry)-0.5; float th=sqrt(max(0.0,1.0-pow(abs(abs(fx)-0.25)*4.2,2.0)))*(0.55+0.45*cos(fy*6.2832)); float fz=fbm(uv,52,4,3),n=fbm(uv,5,4,1),fi=smoothstep(0.86,0.94,fb2(rot(0.7)*uv,ivec2(8,64),2,8))+smoothstep(0.86,0.94,fb2(rot(-0.9)*uv,ivec2(8,60),2,9)); h=0.15+0.60*th+(fz-0.5)*0.40+fi*0.16; c=0.5+(th-0.45)*0.42+(fz-0.5)*0.30+(n-0.5)*0.2+fi*0.10; r=0.6;
#else
  // pele: poros e linhas finas
  vec4 v=voro(uv,ivec2(30),0.9,3),v2=voro(uv+0.4,ivec2(16),0.9,4); float n=fbm(uv,7,5,1); h=0.5+0.28*smoothstep(0.05,0.45,v.x)-0.30*smoothstep(0.20,0.04,v2.x)+smoothstep(0.05,0.0,v2.y-v2.x)*-0.16+(n-0.5)*0.3; c=0.5+(n-0.5)*0.30-0.16*smoothstep(0.20,0.05,v2.x); r=0.5+(n-0.5)*0.3-0.1*smoothstep(0.4,0.1,v.x);
#endif
  o=vec4(h,c,r,1.0); }`;
const DET2 = `in vec2 vUV; layout(location=0) out vec4 o; uniform sampler2D uH; uniform vec2 uK; void main(){ float e=1.0/uK.y; vec4 d=texture(uH,vUV); float x=texture(uH,vUV+vec2(e,0)).x-texture(uH,vUV-vec2(e,0)).x,y=texture(uH,vUV+vec2(0,e)).x-texture(uH,vUV-vec2(0,e)).x; vec3 n=normalize(vec3(-x*uK.x,-y*uK.x,1.0)); o=vec4(n.xy*0.5+0.5,clamp(d.y,0.0,1.0),clamp(d.z,0.0,1.0)); }`;
export async function buildDetail(size, tick) {
  const N = DET_M.length, K = [5.5, 6.5, 5.0, 3.2, 3.0, 3.6, 3.6, 3.4, 3.8]; const out = texture({ target: gl.TEXTURE_2D_ARRAY, w: size, h: size, d: N, ifmt: gl.RGBA8, fmt: gl.RGBA, type: gl.UNSIGNED_BYTE, wrap: gl.REPEAT, mips: true, aniso: 8 }); const hT = texture({ w: size, h: size, ifmt: gl.RGBA16F, fmt: gl.RGBA, type: gl.HALF_FLOAT, wrap: gl.REPEAT, min: gl.NEAREST, mag: gl.NEAREST }), f = target([hT]); const P2 = new Program('det2', FSVS, DET2);
  for (let l = 0; l < N; l++) { bindTarget(f, size, size); const g = new Program('det' + l, FSVS, DET1, 'DET=' + l); g.use(); fullscreen(); const t = target([out], null, l); bindTarget(t); P2.use().tex('uH', hT).f2('uK', K[l] * size / 512, size); fullscreen(); gl.deleteFramebuffer(t.id); gl.deleteProgram(g.p); await tick(l / N); }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindTexture(gl.TEXTURE_2D_ARRAY, out.id); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); return out;
}

export async function buildMaterials(size, tick) {
  const alb = texture({ target: gl.TEXTURE_2D_ARRAY, w: size, h: size, d: NLAYERS, ifmt: gl.RGBA8, fmt: gl.RGBA, type: gl.UNSIGNED_BYTE, mips: true, wrap: gl.REPEAT, aniso: 8 });
  const nrm = texture({ target: gl.TEXTURE_2D_ARRAY, w: size, h: size, d: NLAYERS, ifmt: gl.RGBA8, fmt: gl.RGBA, type: gl.UNSIGNED_BYTE, mips: true, wrap: gl.REPEAT, aniso: 8 });
  const ht = texture({ w: size, h: size, ifmt: gl.RGBA16F, fmt: gl.RGBA, type: gl.HALF_FLOAT, wrap: gl.REPEAT });
  const hf = target([ht]);
  gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
  const ps = [];
  for (let i = 0; i < NLAYERS; i++) ps.push([new Program('mat' + i, FSVS, GEN1, 'MAT=' + i), new Program('matc' + i, FSVS, GEN2, 'MAT=' + i)]);
  for (let i = 0; i < NLAYERS; i++) {
    await tick(i / NLAYERS);
    const [a, b] = ps[i];
    bindTarget(hf); a.use(); fullscreen();
    const t = target([alb, nrm], null, i); bindTarget(t);
    b.use().tex('uH', ht).f2('uK', DEPTH_M[i] / (TILE_M[i] / size), size); fullscreen();
    gl.deleteFramebuffer(t.id); gl.deleteProgram(a.p); gl.deleteProgram(b.p);
  }
  gl.deleteFramebuffer(hf.id); gl.deleteTexture(ht.id);
  for (const t of [alb, nrm]) { gl.bindTexture(t.target, t.id); gl.generateMipmap(t.target); }
  return { alb, nrm };
}

// ruído genérico para uso em tempo real (névoa, vento, poças, variação)
export function buildNoise() {
  const s = 256, t = rgba8(s, s, null, { wrap: gl.REPEAT, mips: true });
  const p = new Program('noise', FSVS, NOISE + `in vec2 vUV; out vec4 o; void main(){ vec2 u=vUV; vec4 v=voro(u,ivec2(8),1.0,4); o=vec4(fbm(u,4,6,1),fbm(u,8,5,2),rid(u,4,5,3),clamp(v.x,0.0,1.0)); }`);
  const f = target([t]); bindTarget(f); p.use(); fullscreen(); gl.deleteFramebuffer(f.id); gl.deleteProgram(p.p);
  gl.bindTexture(gl.TEXTURE_2D, t.id); gl.generateMipmap(gl.TEXTURE_2D); return t;
}

// ondas: soma de senoides periódicas no espaço e no tempo
const WAVES = (() => { const r = rng(77), w = []; for (let i = 0; i < 14; i++) { const k = 1 + Math.floor(i * 0.62), a = r() * TAU; w.push([Math.round(Math.cos(a) * k) || 1, Math.round(Math.sin(a) * k), 0.52 / Math.pow(k, 1.35), 1 + (i % 3), r() * TAU]); } return w; })();
const WAVEGLSL = `const int NW=${WAVES.length}; const vec4 WV[NW]=vec4[NW](${WAVES.map(w => `vec4(${w[0].toFixed(1)},${w[1].toFixed(1)},${w[2].toFixed(5)},${w[4].toFixed(4)})`).join(',')}); const float WT[NW]=float[NW](${WAVES.map(w => w[3].toFixed(1)).join(',')});
vec3 wave(vec2 u, float t){ float h=0.0; vec2 g=vec2(0.0); for(int i=0;i<NW;i++){ float p=dot(WV[i].xy,u)*6.28318+WT[i]*t*6.28318+WV[i].w; h+=WV[i].z*sin(p); g+=WV[i].z*cos(p)*WV[i].xy; } return vec3(h,g); }`;

export function buildWaterNormal() {
  const s = 256, t = rgba8(s, s, null, { wrap: gl.REPEAT, mips: true, aniso: 4 });
  const p = new Program('wnorm', FSVS, NOISE + WAVEGLSL + `in vec2 vUV; out vec4 o; float H(vec2 u){ return fbm(u,5,5,3)*1.2+rid(u+0.02*vec2(fbm(u,4,3,8)),6,4,5)*0.5; }
   void main(){ vec2 e=vec2(1.0/256.0,0.0); float a=H(vUV+e.xy)-H(vUV-e.xy),b=H(vUV+e.yx)-H(vUV-e.yx); vec2 g=vec2(a,b)*7.0+wave(vUV,0.0).yz*0.05; vec3 n=normalize(vec3(-g,1.0)); o=vec4(n*0.5+0.5,H(vUV)*0.5); }`);
  const f = target([t]); bindTarget(f); p.use(); fullscreen(); gl.deleteFramebuffer(f.id); gl.deleteProgram(p.p);
  gl.bindTexture(gl.TEXTURE_2D, t.id); gl.generateMipmap(gl.TEXTURE_2D); return t;
}

// cáusticas de verdade: uma malha é refratada pela superfície e a luz se acumula onde dobra
export function buildCaustics(frames = 16, size = 256) {
  const arr = texture({ target: gl.TEXTURE_2D_ARRAY, w: size, h: size, d: frames, ifmt: gl.RGBA8, fmt: gl.RGBA, type: gl.UNSIGNED_BYTE, wrap: gl.REPEAT, mips: true });
  const acc = texture({ w: size, h: size, ifmt: gl.RGBA16F, fmt: gl.RGBA, type: gl.HALF_FLOAT }), af = target([acc]);
  const N = 150, p = new Program('caus', WAVEGLSL + `out vec2 vA,vB; uniform float uT; void main(){ int q=gl_VertexID/6,k=gl_VertexID%6; ivec2 c=ivec2(q%${N},q/${N}); ivec2 o=k==0?ivec2(0,0):k==1||k==3?ivec2(1,0):k==2||k==5?ivec2(0,1):ivec2(1,1); vec2 u=vec2(c+o)/float(${N})*1.5-0.25; vec3 w=wave(u,uT); vA=u; vB=u-w.yz*0.030; gl_Position=vec4(vB*2.0-1.0,0.0,1.0); }`,
    `in vec2 vA,vB; out vec4 o; void main(){ float a=length(dFdx(vA))*length(dFdy(vA)),b=length(dFdx(vB))*length(dFdy(vB)); o=vec4(vec3(clamp(a/max(b,1e-7),0.0,9.0)*0.35),1.0); }`);
  const q = new Program('causc', FSVS, `in vec2 vUV; out vec4 o; uniform sampler2D uH; void main(){ float s=0.0; for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++) s+=texture(uH,vUV+vec2(i,j)/256.0*0.8).x*(i==0?2.0:1.0)*(j==0?2.0:1.0); s/=16.0; o=vec4(vec3(clamp(pow(s*1.05,1.7)*0.42,0.0,1.0)),1.0); }`);
  const vao = gl.createVertexArray();
  for (let i = 0; i < frames; i++) {
    bindTarget(af); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.disable(gl.CULL_FACE);
    p.use().f1('uT', i / frames); gl.bindVertexArray(vao); gl.drawArrays(gl.TRIANGLES, 0, N * N * 6); gl.disable(gl.BLEND);
    const t = target([arr], null, i); bindTarget(t); q.use().tex('uH', acc); fullscreen(); gl.deleteFramebuffer(t.id);
  }
  gl.deleteFramebuffer(af.id); gl.deleteTexture(acc.id); gl.bindTexture(arr.target, arr.id); gl.generateMipmap(arr.target); arr.frames = frames; return arr;
}

// ===================================================================
// Folhagem em canvas: cor, normal e alfa desenhados folha por folha
// ===================================================================
export const F = { BROAD: 0, BROAD2: 1, PINNA: 2, BIPIN: 3, PALM: 4, FERN: 5, GRASS: 6, BAMBOO: 7, VINE: 8, PHILO: 9, REED: 10, SHRUB: 11, SINGLE: 12, PINE: 13 };
export const NFOL = 14;

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h || w; return c; }

class LeafPainter {
  constructor(s, bg) {
    this.s = s; this.c = [canvas(s), canvas(s), canvas(s)]; this.g = this.c.map(c => c.getContext('2d', { willReadFrequently: true }));
    this.g[0].fillStyle = bg; this.g[0].fillRect(0, 0, s, s); this.g[1].fillStyle = 'rgb(128,128,120)'; this.g[1].fillRect(0, 0, s, s);
    this.g[2].fillStyle = '#000'; this.g[2].fillRect(0, 0, s, s);
    for (const g of this.g) { g.scale(s / 512, s / 512); g.lineCap = 'round'; }
  }
  nrmCol(nx, ny, gl) { const l = Math.hypot(nx, ny, 1); return `rgb(${128 + 127 * nx / l | 0},${128 + 127 * ny / l | 0},${gl * 255 | 0})`; }
  // folha simples: base (x,y), ângulo, comprimento, largura, cor [r,g,b], sombra 0..1
  leaf(x, y, a, L, W, col, sh = 1, opt = {}) {
    const [g, n, al] = this.g, tip = opt.tip ?? 0.62, bend = opt.bend ?? 0, r = opt.r ?? 0.5, tx = opt.tx ?? 0, ty = opt.ty ?? 0;
    const path = (c, side) => {
      c.beginPath(); c.moveTo(0, 0);
      const mid = [L * 0.5, bend * L * 0.25], end = [L, bend * L * 0.6];
      if (side <= 0) c.bezierCurveTo(L * 0.18, -W * 0.72, L * tip, -W * 0.62 + bend * L * 0.3, end[0], end[1]);
      else { c.quadraticCurveTo(mid[0], mid[1], end[0], end[1]); }
      if (side >= 0) c.bezierCurveTo(L * tip, W * 0.62 + bend * L * 0.3, L * 0.18, W * 0.72, 0, 0);
      else c.quadraticCurveTo(mid[0], mid[1], 0, 0);
      c.closePath();
    };
    const cs = k => `rgb(${clamp(col[0] * k, 0, 255) | 0},${clamp(col[1] * k, 0, 255) | 0},${clamp(col[2] * k, 0, 255) | 0})`;
    for (const c of this.g) { c.save(); c.translate(x, y); c.rotate(a); }
    const gr = g.createLinearGradient(0, 0, L, 0); gr.addColorStop(0, cs(0.62 * sh)); gr.addColorStop(0.35, cs(0.95 * sh)); gr.addColorStop(1, cs(1.12 * sh));
    g.fillStyle = gr; path(g, 0); g.fill();
    g.save(); path(g, -1); g.clip(); g.fillStyle = 'rgba(255,255,220,0.07)'; g.fillRect(0, -W, L, W * 2); g.restore();
    if (W > 9) {
      g.strokeStyle = cs(1.45 * sh); g.lineWidth = Math.max(0.7, W * 0.045); g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(L * 0.5, bend * L * 0.25, L, bend * L * 0.6); g.stroke();
      g.globalAlpha = 0.35; g.lineWidth = Math.max(0.5, W * 0.022); const nv = W > 26 ? 8 : 5;
      for (let i = 1; i < nv; i++) { const t = i / nv, px = L * t * 0.9, py = bend * L * 0.25 * t * 1.6, w = W * 0.42 * Math.sin(PI * Math.pow(t, 0.8)); for (const s of [-1, 1]) { g.beginPath(); g.moveTo(px, py); g.quadraticCurveTo(px + w * 0.4, py + s * w * 0.6, px + w * 0.9, py + s * w); g.stroke(); } }
      g.globalAlpha = 1;
    }
    // normal: cada metade da folha inclina para um lado, girada para o espaço da textura
    const ca = Math.cos(a), sa = Math.sin(a), k = 0.55;
    n.fillStyle = this.nrmCol(tx + sa * k, -(ty - ca * k), r); path(n, -1); n.fill(); n.fillStyle = this.nrmCol(tx - sa * k, -(ty + ca * k), r); path(n, 1); n.fill();
    al.fillStyle = '#fff'; path(al, 0); al.fill();
    for (const c of this.g) c.restore();
  }
  stem(pts, w0, w1, col, sh = 1) {
    const [g, n, al] = this.g;
    for (let i = 0; i < pts.length - 1; i++) {
      const w = lerp(w0, w1, i / (pts.length - 1)), [a, b] = [pts[i], pts[i + 1]];
      for (const [c, s] of [[g, `rgb(${col.map(v => clamp(v * sh, 0, 255) | 0)})`], [n, 'rgb(128,128,140)'], [al, '#fff']]) { c.strokeStyle = s; c.lineWidth = w; c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); }
    }
  }
  data() {
    const s = this.s, A = this.g.map(g => g.getImageData(0, 0, s, s).data), col = new Uint8Array(s * s * 4), nr = new Uint8Array(s * s * 4);
    // o canvas tem y para baixo; a textura usa v para cima
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
      const i = (y * s + x) * 4, j = ((s - 1 - y) * s + x) * 4;
      for (let k = 0; k < 3; k++) { const v = Math.pow(A[0][i + k] / 255, 2.2); col[j + k] = Math.sqrt(v) * 255; nr[j + k] = A[1][i + k]; }
      col[j + 3] = A[2][i]; nr[j + 3] = 255;
    }
    return { col, nr };
  }
}
const vary = (r, c, k = 0.18) => { const b = 1 + (r() - 0.5) * 2 * k, h = (r() - 0.5) * 22; return [c[0] * b + h, c[1] * b, c[2] * b - h * 0.4]; };

function paintLeaves(kind, s) {
  const r = rng(1000 + kind * 17); let P;
  const G1 = [64, 86, 42], G2 = [45, 67, 37], G3 = [84, 102, 50], G4 = [108, 112, 58], G5 = [126, 104, 56];
  const tilt = () => ({ tx: (r() - 0.5) * 0.9, ty: (r() - 0.5) * 0.9, r: 0.36 + r() * 0.2 });
  const cluster = (P, n, Lm, Wr, cols, spread) => {
    const tw = []; for (let i = 0; i < 7; i++) { const a = -PI / 2 + (i - 3) * 0.40 + (r() - 0.5) * 0.3, L = 250 + r() * 130 - Math.abs(i - 3) * 22, bx = 256 + (r() - 0.5) * 30, by = 506 - r() * 90; const pts = [[bx, by]]; for (let k = 1; k <= 5; k++) pts.push([bx + Math.cos(a) * L * k / 5 + (r() - 0.5) * 10, by + Math.sin(a) * L * k / 5 + k * k * 1.2]); tw.push(pts); P.stem(pts, 5, 1.6, [70, 58, 40], 0.7); }
    for (let i = 0; i < n; i++) { const t = i / n, w = r.pick(tw), k = r.int(0, 4), f = r(), x = lerp(w[k][0], w[k + 1][0], f), y = lerp(w[k][1], w[k + 1][1], f); const d = Math.atan2(y - 300, x - 256); const a = d + (r() - 0.5) * spread, L = Lm * (0.65 + r() * 0.6); const ex = x + Math.cos(a) * L, ey = y + Math.sin(a) * L; if (ex < 8 || ex > 504 || ey < 8 || ey > 508) continue; P.leaf(x, y, a, L, L * Wr * (0.8 + r() * 0.4), vary(r, r.pick(cols)), 0.42 + 0.62 * t, { bend: (r() - 0.5) * 0.5, ...tilt() }); }
  };
  // ramo de verdade: galho que se divide e folhas alternadas dos dois lados, do fundo para a frente
  const spray = (P, Lm, Wr, cols, o = {}) => {
    const sub = [], nm = o.main ?? 7; for (let i = 0; i < nm; i++) { const a0 = -PI / 2 + (i - (nm - 1) / 2) * (2.7 / nm) + (r() - 0.5) * 0.25, L = 300 + r() * 120 - Math.abs(i - (nm - 1) / 2) * 26; let x = 256 + (r() - 0.5) * 40, y = 508 - r() * 60, a = a0; const pts = [[x, y]]; for (let k = 1; k <= 7; k++) { x += Math.cos(a) * L / 7; y += Math.sin(a) * L / 7; a += (r() - 0.5) * 0.22; pts.push([x, y, a]); } P.stem(pts, 4.2, 1.3, [72, 58, 42], 0.62);
      for (let k = 1; k <= 7; k++) for (const sd of [-1, 1]) { if (r() < 0.12) continue; const [qx, qy, qa] = pts[k], b = qa + sd * (0.55 + r() * 0.5), l = (62 + r() * 72) * (1.1 - k * 0.07); sub.push([qx, qy, b, l, r()]); } }
    sub.sort((p, q) => p[4] - q[4]); const N = sub.length; sub.forEach(([x, y, a, l], j) => { const n = Math.max(4, Math.round(l / (Lm * 0.34))), pts = []; let px = x, py = y, an = a; for (let k = 0; k <= n; k++) { pts.push([px, py, an]); px += Math.cos(an) * l / n; py += Math.sin(an) * l / n; an += (r() - 0.5) * 0.16; } P.stem(pts, 1.7, 0.7, [84, 78, 46], 0.7); const sh = 0.40 + 0.66 * Math.pow(j / N, 0.8), base = r.pick(cols); for (let k = 1; k <= n; k++) { const [qx, qy, qa] = pts[k], sd = k & 1 ? 1 : -1, end = k === n, L = Lm * (0.62 + r() * 0.62) * (end ? 1.1 : 1), la = end ? qa : qa + sd * (0.80 + r() * 0.5); if (qx < 10 || qx > 502 || qy < 10 || qy > 506) continue; const old = r() < 0.035; P.leaf(qx, qy, la, L, L * Wr * (0.8 + r() * 0.4), vary(r, old ? G5 : base, 0.16), sh * (0.86 + r() * 0.26), { bend: (r() - 0.5) * 0.7, tip: 0.55 + r() * 0.12, ...tilt() }); } });
  };
  const pinnate = (P, x, y, a, L, pairs, Ll, Wl, col, sh, curve = 0.3) => {
    const pts = []; let px = x, py = y, an = a; const st = L / pairs; for (let i = 0; i <= pairs; i++) { pts.push([px, py, an]); px += Math.cos(an) * st; py += Math.sin(an) * st; an += curve / pairs; }
    P.stem(pts, Math.max(1.4, Wl * 0.28), 1, [84, 92, 46], sh * 0.9);
    for (let i = 1; i <= pairs; i++) for (const s of [-1, 1]) { const [qx, qy, qa] = pts[i], t = i / pairs, k = Math.sin(PI * (0.16 + t * 0.72)); P.leaf(qx, qy, qa + s * (1.15 - t * 0.35), Ll * k * (0.9 + r() * 0.2), Wl * k, vary(r, col, 0.1), sh * (0.9 + r() * 0.2), { bend: s * 0.25, ...tilt() }); }
    const e = pts[pairs]; P.leaf(e[0], e[1], e[2], Ll * 0.7, Wl * 0.7, vary(r, col, 0.1), sh, tilt());
  };
  if (kind === F.BROAD) { P = new LeafPainter(s, 'rgb(52,78,34)'); spray(P, 36, 0.44, [G1, G2, G3, G1, G4], {}); }
  else if (kind === F.BROAD2) { P = new LeafPainter(s, 'rgb(38,62,32)'); spray(P, 50, 0.40, [G2, [38, 60, 34], [58, 80, 40]], { main: 6 }); }
  else if (kind === F.PINNA) { P = new LeafPainter(s, 'rgb(54,82,34)'); for (let i = 0; i < 46; i++) { const a = -PI / 2 + (r() - 0.5) * 3.0; pinnate(P, 256 + (r() - 0.5) * 230, 492 - r() * 320, a, 130 + r() * 70, 9, 38, 13, r.pick([G1, G3, [70, 94, 44], G4]), 0.40 + 0.66 * i / 46, (r() - 0.5) * 0.8); } }
  else if (kind === F.BIPIN) {
    P = new LeafPainter(s, 'rgb(58,84,36)');
    for (let f = 0; f < 7; f++) { const a0 = -PI / 2 + (f - 3) * 0.46 + (r() - 0.5) * 0.3, x0 = 256 + (r() - 0.5) * 40, y0 = 480 - r() * 90, L = 250 + r() * 70; let px = x0, py = y0, an = a0; const pts = [], N = 11; for (let i = 0; i <= N; i++) { pts.push([px, py, an]); px += Math.cos(an) * L / N; py += Math.sin(an) * L / N; an += (f - 3) * 0.035 + 0.02; } P.stem(pts, 3.4, 1, [90, 84, 50], 0.8);
      for (let i = 2; i <= N; i++) for (const sd of [-1, 1]) { const [qx, qy, qa] = pts[i], t = i / N, l = 78 * Math.sin(PI * (0.12 + t * 0.75)); let ax = qx, ay = qy, aa = qa + sd * 1.0; const n = 12, p2 = []; for (let k = 0; k <= n; k++) { p2.push([ax, ay, aa]); ax += Math.cos(aa) * l / n; ay += Math.sin(aa) * l / n; aa += 0.012 * sd; } P.stem(p2, 1.1, 0.5, [92, 104, 52], 0.9); const c = vary(r, [82, 112, 46], 0.12), sh = 0.55 + 0.5 * f / 7; for (let k = 1; k <= n; k++) for (const s2 of [-1, 1]) P.leaf(p2[k][0], p2[k][1], p2[k][2] + s2 * 1.2, 12.5 * Math.sin(PI * (0.2 + 0.7 * k / n)), 4.6, c, sh * (0.85 + r() * 0.3), tilt()); } }
  }
  else if (kind === F.PALM) {
    P = new LeafPainter(s, 'rgb(48,72,32)'); const pts = []; for (let i = 0; i <= 24; i++) pts.push([256, 510 - i * 21]); P.stem(pts, 8, 1.6, [112, 112, 60], 0.85);
    for (let k = 0; k < 2; k++) for (let i = 0; i < 52; i++) { const t = i / 52, y = 500 - t * 480, l = 236 * Math.pow(Math.sin(PI * (0.10 + t * 0.80)), 0.6); for (const sd of [-1, 1]) { const a = -PI / 2 + sd * (1.32 - t * 0.75) + (r() - 0.5) * 0.12; P.leaf(256, y + (r() - 0.5) * 6, a, l * (0.86 + r() * 0.14), 13, vary(r, [66, 96, 40], 0.16), (k ? 1 : 0.62) * (0.8 + r() * 0.3), { bend: sd * (0.18 + r() * 0.12), tip: 0.5, tx: sd * 0.25, ty: (r() - 0.5) * 0.5, r: 0.42 }); } }
  }
  else if (kind === F.FERN) { P = new LeafPainter(s, 'rgb(56,86,34)'); for (let f = 0; f < 11; f++) { const a0 = -PI / 2 + (f - 5) * 0.27 + (r() - 0.5) * 0.15, L = 330 + r() * 120, N = 24; let px = 256 + (f - 5) * 3, py = 508, an = a0 * 0.35 - PI / 2 * 0.65; const pts = []; for (let i = 0; i <= N; i++) { pts.push([px, py, an]); px += Math.cos(an) * L / N; py += Math.sin(an) * L / N; an += (a0 + PI / 2) * 0.07 + (f - 5) * 0.004; } P.stem(pts, 3, 0.8, [92, 84, 48], 0.8); const c = vary(r, [74, 112, 42], 0.15), sh = 0.55 + 0.5 * f / 11; for (let i = 2; i <= N; i++) for (const sd of [-1, 1]) { const [qx, qy, qa] = pts[i], t = i / N; P.leaf(qx, qy, qa + sd * 1.25, 62 * Math.pow(Math.sin(PI * (0.10 + t * 0.86)), 0.8) + 4, 11, c, sh * (0.85 + r() * 0.3), { bend: sd * 0.2, ...tilt() }); } } }
  else if (kind === F.GRASS) { P = new LeafPainter(s, 'rgb(70,92,38)'); for (let i = 0; i < 170; i++) { const x = 256 + r.gauss() * 340, L = 150 + r() * 300, a = -PI / 2 + r.gauss() * 1.0 + (x - 256) / 620; P.leaf(x, 514, a, L, 4.5 + r() * 5, vary(r, r.pick([[78, 98, 46], [62, 84, 40], [132, 124, 72], [92, 106, 52], [116, 104, 66]])), 0.45 + 0.6 * i / 170, { bend: (r() - 0.5) * 1.1, tip: 0.42, ...tilt() }); } }
  else if (kind === F.BAMBOO) { P = new LeafPainter(s, 'rgb(76,100,42)'); for (let b = 0; b < 9; b++) { const x0 = 256 + (r() - 0.5) * 60, a = -PI / 2 + (b - 4) * 0.36 + (r() - 0.5) * 0.2; let px = x0, py = 440, an = a; const pts = []; for (let i = 0; i <= 8; i++) { pts.push([px, py, an]); px += Math.cos(an) * 34; py += Math.sin(an) * 34; an += (b - 4) * 0.02 + 0.03 * (r() - 0.5); } P.stem(pts, 3, 1, [120, 124, 66], 0.8); for (let i = 1; i <= 8; i++) for (let k = 0; k < 3; k++) { const [qx, qy, qa] = pts[i]; P.leaf(qx, qy, qa + (r() - 0.5) * 2.2, 84 + r() * 46, 13 + r() * 5, vary(r, r.pick([[96, 124, 50], [82, 110, 44], [132, 138, 66]])), 0.55 + 0.5 * b / 9, { bend: (r() - 0.5) * 0.6, tip: 0.4, ...tilt() }); } } }
  else if (kind === F.VINE) { P = new LeafPainter(s, 'rgb(48,72,32)'); for (let v = 0; v < 8; v++) { let x = 50 + v * 59 + (r() - 0.5) * 20, y = -4; const pts = [], L = 300 + r() * 210; for (let i = 0; i <= 20; i++) { pts.push([x, y]); x += (r() - 0.5) * 9; y += L / 20; } P.stem(pts, 3.2, 1.4, [78, 62, 44], 0.8); for (let i = 1; i <= 20; i++) for (let k = 0; k < 2; k++) if (r() < 0.86) P.leaf(pts[i][0], pts[i][1], PI / 2 + (r() - 0.5) * 2.6, 32 + r() * 20, 21, vary(r, r.pick([G1, G2, G3])), 0.6 + r() * 0.45, tilt()); } }
  else if (kind === F.PHILO) {
    P = new LeafPainter(s, 'rgb(40,68,34)');
    for (let i = 0; i < 12; i++) { const a = -PI / 2 + (i - 5.5) * 0.24 + (r() - 0.5) * 0.2, L = 200 + r() * 160, x = 256 + (i - 5.5) * 4, ex = x + Math.cos(a) * L, ey = 508 + Math.sin(a) * L * 0.95; P.stem([[x, 510], [lerp(x, ex, 0.5) + (r() - 0.5) * 10, lerp(510, ey, 0.5)], [ex, ey]], 5, 3, [74, 96, 48], 0.7);
      const la = a + (r() - 0.5) * 0.9 + (i > 5.5 ? 0.5 : -0.5), LL = 118 + r() * 40, sh = 0.55 + 0.5 * i / 12, c = vary(r, r.pick([[46, 82, 40], [58, 94, 42], [38, 72, 36]]), 0.1), o = tilt(); P.leaf(ex, ey, la, LL, LL * 0.92, c, sh, { tip: 0.75, ...o });
      // recortes típicos das folhas de guaimbé
      const g = P.g[2]; g.save(); g.translate(ex, ey); g.rotate(la); g.fillStyle = '#000'; for (let k = 1; k < 6; k++) for (const sd of [-1, 1]) { const px = LL * (0.12 + k * 0.145); g.beginPath(); g.ellipse(px + 14, sd * LL * 0.42, LL * 0.21, 5.2, sd * 0.9, 0, TAU); g.fill(); } g.restore(); }
  }
  else if (kind === F.REED) { P = new LeafPainter(s, 'rgb(92,104,50)'); for (let i = 0; i < 46; i++) { const x = 256 + r.gauss() * 380, L = 330 + r() * 175, a = -PI / 2 + r.gauss() * 0.42; P.leaf(x, 514, a, L, 10 + r() * 6, vary(r, r.pick([[102, 118, 56], [84, 106, 48], [142, 130, 74]])), 0.55 + 0.5 * i / 46, { bend: (r() - 0.5) * 0.45, tip: 0.36, ...tilt() }); if (i % 9 === 4) { const hx = x + Math.cos(a) * 380, hy = 514 + Math.sin(a) * 380; P.stem([[x, 514], [hx, hy]], 3, 2.5, [120, 118, 66], 0.9); P.stem([[hx, hy], [hx + Math.cos(a) * 62, hy + Math.sin(a) * 62]], 14, 13, [96, 62, 38], 1); } } }
  else if (kind === F.SHRUB) { P = new LeafPainter(s, 'rgb(50,78,34)'); for (let i = 0; i < 900; i++) { const a0 = r() * TAU, d = Math.sqrt(r()) * 232, x = 256 + Math.cos(a0) * d, y = 262 + Math.sin(a0) * d; P.leaf(x, y, a0 + (r() - 0.5) * 2.4, 20 + r() * 13, 10.5 + r() * 5, vary(r, r.pick([G1, G3, G2, G4])), 0.34 + 0.72 * i / 900, tilt()); } }
  else if (kind === F.SINGLE) { P = new LeafPainter(s, 'rgb(96,70,42)'); const cs = [[124, 82, 46], [150, 108, 56], [98, 62, 40], [84, 92, 44], [168, 130, 62], [112, 70, 42], [70, 84, 38], [138, 92, 50]]; for (let i = 0; i < 16; i++) { const cx = (i % 4) * 128 + 8, cy = Math.floor(i / 4) * 128 + 64; P.leaf(cx, cy, (r() - 0.5) * 0.3, 112, 44 + r() * 22, vary(r, cs[i % 8], 0.1), 1, { bend: (r() - 0.5) * 0.5, ...tilt() }); } }
  else { P = new LeafPainter(s, 'rgb(58,86,46)'); for (let b = 0; b < 26; b++) { const a = r() * TAU, L = 120 + r() * 100; const pts = []; for (let i = 0; i <= 8; i++) pts.push([256 + Math.cos(a) * L * i / 8, 256 + Math.sin(a) * L * i / 8]); P.stem(pts, 3, 1, [92, 80, 52], 0.7); for (let i = 1; i <= 8; i++) for (let k = 0; k < 9; k++) P.leaf(pts[i][0], pts[i][1], a + (r() - 0.5) * 2.4, 30 + r() * 12, 4.6, vary(r, [84, 118, 62]), 0.5 + 0.55 * b / 26, tilt()); } }
  return P.data();
}

// reduz pela metade preservando a cobertura do alfa, para a mata não "sumir" ao longe
function mipAlpha(src, s) {
  const h = s >> 1, o = new Uint8Array(h * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < h; x++) {
    let r = 0, g = 0, b = 0, a = 0, w = 0;
    for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const k = ((y * 2 + j) * s + x * 2 + i) * 4, q = src[k + 3] + 6; r += src[k] * q; g += src[k + 1] * q; b += src[k + 2] * q; a += src[k + 3]; w += q; }
    const k = (y * h + x) * 4; o[k] = r / w; o[k + 1] = g / w; o[k + 2] = b / w; o[k + 3] = a >> 2;
  }
  return o;
}
function coverage(d, sc) { let c = 0; for (let i = 3; i < d.length; i += 4) if (d[i] * sc > 127) c++; return c / (d.length / 4); }

export async function buildFoliage(size, tick) {
  const mk = () => texture({ target: gl.TEXTURE_2D_ARRAY, w: size, h: size, d: NFOL, ifmt: gl.RGBA8, fmt: gl.RGBA, type: gl.UNSIGNED_BYTE, mips: true, aniso: 8 });
  const col = mk(), nrm = mk(); const thumbs = [];
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  for (let l = 0; l < NFOL; l++) {
    await tick(l / NFOL);
    const d = paintLeaves(l, size); let c = d.col, n = d.nr, s = size, lv = 0; const cov = coverage(c, 1);
    for (; ;) {
      gl.bindTexture(col.target, col.id); gl.texSubImage3D(col.target, lv, 0, 0, l, s, s, 1, gl.RGBA, gl.UNSIGNED_BYTE, c);
      gl.bindTexture(nrm.target, nrm.id); gl.texSubImage3D(nrm.target, lv, 0, 0, l, s, s, 1, gl.RGBA, gl.UNSIGNED_BYTE, n);
      if (s === 1) break;
      const nc = mipAlpha(c, s), nn = mipAlpha(n, s); c = nc; n = nn; s >>= 1; lv++;
      if (s >= 4) { let lo = 1, hi = 4; for (let i = 0; i < 8; i++) { const m = (lo + hi) / 2; coverage(c, m) < cov ? lo = m : hi = m; } const up = new Uint8Array(c); for (let i = 3; i < up.length; i += 4) up[i] = Math.min(255, up[i] * lo); const keep = c; gl.bindTexture(col.target, col.id); gl.texSubImage3D(col.target, lv, 0, 0, l, s, s, 1, gl.RGBA, gl.UNSIGNED_BYTE, up); c = up; void keep; }
    }
  }
  return { col, nrm, thumbs };
}

// ===================================================================
// Letreiros e insígnias
// ===================================================================
export const DECALS = {};
export function buildDecals() {
  const W = 1024, H = 2048, c = canvas(W, H), g = c.getContext('2d', { willReadFrequently: true }); g.clearRect(0, 0, W, H); g.textAlign = 'center'; g.textBaseline = 'middle';
  const put = (n, x, y, w, h, fn) => { DECALS[n] = [x / W, 1 - (y + h) / H, (x + w) / W, 1 - y / H, w / h]; g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); fn(w, h); g.restore(); };
  const txt = (s, x, y, font, col, max = x * 1.84) => { g.font = font; const m = g.measureText(s).width; g.save(); g.translate(x, y); if (m > max) g.scale(max / m, 1); g.fillStyle = col; g.fillText(s, 0, 0); g.restore(); };
  put('ARCO', 0, 0, 1024, 180, (w, h) => { txt('Parque do Ingá', w / 2, h / 2 + 6, '700 150px "Caveat Brush", "Segoe Print", cursive', '#e9efe9'); });
  put('MARINGA', 0, 184, 420, 96, (w, h) => { g.fillStyle = '#e8e2d0'; g.fillRect(0, 0, w, h); g.strokeStyle = '#1c1c1c'; g.lineWidth = 8; g.strokeRect(8, 8, w - 16, h - 16); txt('MARINGÁ', w / 2, h / 2 + 4, '800 66px "Saira Condensed", "Arial Narrow", sans-serif', '#1a1a1a'); });
  put('N608', 424, 184, 200, 200, (w, h) => { g.fillStyle = '#5a2c1c'; g.beginPath(); g.arc(100, 100, 96, 0, TAU); g.fill(); g.strokeStyle = '#d9a441'; g.lineWidth = 8; g.stroke(); txt('608', 100, 106, '800 92px "Saira Condensed", sans-serif', '#e8c46a'); });
  put('L608', 628, 184, 200, 96, (w, h) => { txt('608', w / 2, h / 2 + 4, '800 88px "Saira Condensed", sans-serif', '#d9a441'); });
  put('JARDIM', 0, 284, 420, 232, (w, h) => { g.fillStyle = '#d7772a'; g.fillRect(0, 0, w, h); g.fillStyle = '#8a2318'; g.fillRect(0, 0, w, 26); g.strokeStyle = '#f5e9d8'; g.lineWidth = 9; g.beginPath(); g.moveTo(166, 74); g.lineTo(254, 74); g.moveTo(174, 94); g.lineTo(246, 94); g.moveTo(186, 74); g.lineTo(184, 134); g.moveTo(234, 74); g.lineTo(236, 134); g.stroke(); txt('JARDIM JAPONÊS', w / 2, 178, '800 54px "Saira Condensed", sans-serif', '#fff6e8'); });
  put('FLAG', 424, 388, 200, 140, (w, h) => { g.fillStyle = '#2f5a33'; g.fillRect(0, 0, w, h); g.fillStyle = '#b79a35'; g.beginPath(); g.moveTo(w / 2, 14); g.lineTo(w - 16, h / 2); g.lineTo(w / 2, h - 14); g.lineTo(16, h / 2); g.fill(); g.fillStyle = '#24355f'; g.beginPath(); g.arc(w / 2, h / 2, 34, 0, TAU); g.fill(); g.strokeStyle = '#d9d9cf'; g.lineWidth = 6; g.beginPath(); g.arc(w / 2 - 6, h / 2 + 62, 66, -PI * 0.70, -PI * 0.32); g.stroke(); g.fillStyle = '#d9d9cf'; const r = rng(5); for (let i = 0; i < 9; i++) g.fillRect(w / 2 - 22 + r() * 44, h / 2 + 4 + r() * 20, 2.4, 2.4); g.strokeStyle = '#20301f'; g.lineWidth = 6; g.strokeRect(3, 3, w - 6, h - 6); });
  // tarjetas bordadas: fita verde com trama, barra costurada e letra preta em linha
  const fita = (w, h, t) => { const r = rng(t.length * 7), I = g.createLinearGradient(0, 0, 0, h); I.addColorStop(0, '#767d59'); I.addColorStop(0.5, '#6d7451'); I.addColorStop(1, '#5f6646'); g.fillStyle = I; g.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 3) { g.fillStyle = 'rgba(20,24,10,' + (0.10 + 0.08 * r()) + ')'; g.fillRect(0, y, w, 1); } for (let x = 0; x < w; x += 3) { g.fillStyle = 'rgba(214,220,170,' + 0.07 * r() + ')'; g.fillRect(x, 0, 1, h); } txt(t, w / 2, h / 2 + 5, '800 ' + Math.round(h * 0.78) + 'px "Saira Condensed", sans-serif', '#0a0b07', w * 0.93); g.globalAlpha = 0.20; for (let x = 0; x < w; x += 4) { g.fillStyle = '#cfd4b0'; g.fillRect(x, 0, 1, h); } g.globalAlpha = 1; g.strokeStyle = '#363b27'; g.lineWidth = 5; g.strokeRect(2, 2, w - 4, h - 4); g.setLineDash([9, 5]); g.strokeStyle = '#9aa178'; g.lineWidth = 2.5; g.strokeRect(9, 9, w - 18, h - 18); g.setLineDash([]); };
  put('EB', 0, 1030, 840, 120, (w, h) => fita(w, h, 'EXÉRCITO BRASILEIRO')); put('NOME', 0, 1156, 600, 87, (w, h) => fita(w, h, 'CARCARÁ   O+'));
  // tinta de estêncil, gasta de uso
  const gasta = (w, h, k = 1) => { const r = rng(Math.round(w + h)); g.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 260 * k; i++) { g.globalAlpha = 0.25 + 0.75 * r(); const q = Math.pow(r(), 3) * 9 + 0.7; g.beginPath(); g.ellipse(r() * w, r() * h, q * (1 + 2 * r()), q * 0.7, r() * 3, 0, TAU); g.fill(); } g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; };
  put('FRAGIL', 0, 1290, 400, 160, (w, h) => { txt('FRÁGIL', w * 0.42, h * 0.52, '800 128px "Saira Condensed", sans-serif', '#171310', w * 0.78); g.strokeStyle = g.fillStyle = '#171310'; g.lineWidth = 9; g.beginPath(); g.moveTo(326, 26); g.lineTo(386, 26); g.quadraticCurveTo(384, 82, 356, 86); g.quadraticCurveTo(328, 82, 326, 26); g.fill(); g.fillRect(351, 84, 10, 40); g.fillRect(332, 122, 48, 10); gasta(w, h); });
  put('LADO', 410, 1290, 190, 200, (w, h) => { g.fillStyle = '#171310'; for (const x of [52, 138]) { g.beginPath(); g.moveTo(x, 14); g.lineTo(x + 38, 66); g.lineTo(x + 14, 66); g.lineTo(x + 14, 160); g.lineTo(x - 14, 160); g.lineTo(x - 14, 66); g.lineTo(x - 38, 66); g.fill(); } g.fillRect(10, 172, 170, 12); gasta(w, h, 0.7); });
  put('ETIQUETA', 610, 1290, 170, 110, (w, h) => { g.fillStyle = '#d9d4c2'; g.fillRect(0, 0, w, h); g.fillStyle = '#1c1c1c'; g.fillRect(0, 0, w, 26); txt('CUIDADO AO ABRIR', w / 2, 14, '700 19px "Saira Condensed", sans-serif', '#d9d4c2'); g.fillStyle = '#333'; const r = rng(4); for (let x = 14; x < 156;) { const k = 2 + Math.floor(r() * 5); g.fillRect(x, 38, k, 40); x += k + 2 + Math.floor(r() * 4); } txt('LOTE 17', w / 2, 94, '600 20px "Saira Condensed", sans-serif', '#222'); });
  put('KVA', 610, 1406, 230, 86, (w, h) => { txt('45 kVA', w / 2, h / 2 + 4, '800 78px "Saira Condensed", sans-serif', '#1b1712'); });
  put('RECICLA', 850, 1290, 160, 160, (w, h) => { g.strokeStyle = g.fillStyle = '#e9ece2'; g.lineWidth = 15; g.translate(w / 2, h / 2 + 6); for (let i = 0; i < 3; i++) { g.save(); g.rotate(i * TAU / 3); g.beginPath(); g.moveTo(-36, 40); g.lineTo(8, 40); g.stroke(); g.beginPath(); g.moveTo(8, 18); g.lineTo(38, 40); g.lineTo(8, 62); g.fill(); g.restore(); } });
  put('LANCHES', 0, 1500, 840, 190, (w, h) => { g.fillStyle = '#8c1d14'; g.fillRect(0, 0, w, h); g.fillStyle = '#e9dfc4'; g.fillRect(14, 14, w - 28, h - 28); g.fillStyle = '#8c1d14'; g.fillRect(22, 22, w - 44, h - 44); txt('Lanches do Parque', w / 2, h / 2 + 8, '700 118px "Caveat Brush", "Segoe Print", cursive', '#f0e6cc', w * 0.88); gasta(w, h, 0.35); });
  put('CARDAPIO', 0, 1700, 250, 340, (w, h) => { g.fillStyle = '#4a3222'; g.fillRect(0, 0, w, h); g.fillStyle = '#1d2320'; g.fillRect(12, 12, w - 24, h - 24); txt('Hoje tem', w / 2, 50, '700 46px "Caveat Brush", cursive', '#e8d27a'); ['Pastel de queijo', 'Pão de queijo', 'Caldo de cana', 'Água de coco', 'Tereré gelado', 'Milho cozido'].forEach((t, i) => txt(t, w / 2, 104 + i * 39, '400 32px "Caveat Brush", cursive', i % 2 ? '#d7e0d6' : '#f0ece0', w * 0.84)); });
  put('PEDALINHO', 260, 1700, 740, 160, (w, h) => { g.fillStyle = '#e8e4d2'; g.fillRect(0, 0, w, h); g.fillStyle = '#1f4f86'; g.fillRect(12, 12, w - 24, h - 24); txt('PEDALINHO E CAIAQUE', w / 2, 60, '800 74px "Saira Condensed", sans-serif', '#f3efe0', w * 0.90); txt('Colete obrigatório. Crianças só com um adulto.', w / 2, 122, '500 34px "Saira Condensed", sans-serif', '#d8e2ea', w * 0.88); gasta(w, h, 0.14); });
  put('PERIGO', 628, 284, 200, 200, (w, h) => { g.fillStyle = '#e2b11c'; g.beginPath(); g.moveTo(100, 10); g.lineTo(192, 180); g.lineTo(8, 180); g.fill(); g.strokeStyle = '#161616'; g.lineWidth = 9; g.stroke(); g.fillStyle = '#161616'; g.beginPath(); g.moveTo(112, 54); g.lineTo(76, 116); g.lineTo(98, 116); g.lineTo(88, 160); g.lineTo(126, 98); g.lineTo(104, 98); g.fill(); });
  for (let i = 0; i < 6; i++) put('S' + (i + 1), 832 + (i % 2) * 96, 184 + Math.floor(i / 2) * 100, 92, 96, (w, h) => txt(String(i + 1), w / 2, h / 2 + 4, '800 90px "Saira Condensed", sans-serif', '#24486e'));
  const plate = (n, x, y, a, b) => put(n, x, y, 420, 150, (w, h) => { g.fillStyle = '#20402a'; g.fillRect(0, 0, w, h); g.strokeStyle = '#e6e0c8'; g.lineWidth = 5; g.strokeRect(32, 12, w - 64, h - 24); const cabe = (t, peso, px) => { const f = () => `${peso} ${px}px "Saira Condensed", sans-serif`; g.font = f(); while (g.measureText(t).width > w - 100 && px > 16) { px--; g.font = f(); } return f(); }; txt(a, w / 2, h * 0.37, cabe(a, 700, 50), '#f0ead4'); txt(b, w / 2, h * 0.68, cabe(b, 500, 34), '#d8d2ba'); }); // os esteios cobrem as pontas da placa
  plate('P_LAGO', 0, 650, '←  LAGO E PEDALINHOS', 'JARDIM JAPONÊS  ↑'); plate('P_608', 424, 650, '←  LOCOMOTIVA 608', 'PORTARIA AV. SÃO PAULO  ←'); plate('P_GRUTA', 0, 806, '↑  GRUTA N. SRA. APARECIDA', 'SILÊNCIO, POR FAVOR'); plate('P_BICHOS', 424, 806, 'NÃO ALIMENTE OS ANIMAIS', 'SAGUIS, QUATIS E CAPIVARAS');
  put('BILHETE', 850, 490, 170, 150, (w, h) => { g.fillStyle = '#eceae0'; g.fillRect(0, 0, w, h); g.fillStyle = '#b23a2a'; g.beginPath(); g.arc(w / 2, 34, 16, 0, TAU); g.fill(); g.fillStyle = '#777'; for (let i = 0; i < 7; i++) g.fillRect(18, 62 + i * 11, w - 36 - (i % 3) * 18, 4); });
  const d = g.getImageData(0, 0, W, H).data, o = new Uint8Array(d.length); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4, j = ((H - 1 - y) * W + x) * 4; o[j] = d[i]; o[j + 1] = d[i + 1]; o[j + 2] = d[i + 2]; o[j + 3] = d[i + 3]; }
  for (let i = 0; i < o.length; i += 4) for (let k = 0; k < 3; k++) o[i + k] = Math.sqrt(Math.pow(o[i + k] / 255, 2.2)) * 255;
  const t = rgba8(W, H, o, { mips: true, aniso: 8 }); gl.bindTexture(gl.TEXTURE_2D, t.id); gl.generateMipmap(gl.TEXTURE_2D); return t;
}

// ---------- pele dos personagens ----------
// Dois lençóis em cinza (normal x|y e oclusão|aspereza) mais a cor viram duas texturas RGBA na placa.
const PELE = `in vec2 vUV; layout(location=0) out vec4 a; layout(location=1) out vec4 b; uniform sampler2D uN,uM,uC; void main(){ vec2 p=vec2(vUV.x,vUV.y*0.5),q=p+vec2(0.0,0.5); a=vec4(texture(uN,p).r,texture(uN,q).r,texture(uM,p).r,texture(uM,q).r); b=vec4(texture(uC,vUV).rgb,1.0); }`;
export async function loadPele(nm, size, cores = [nm]) {
  const foto = async u => { const i = new Image(); i.decoding = 'async'; i.src = (self.BASE || '') + 'img/' + u + '.webp'; await i.decode(); return i; }, sobe = (i, ifmt, fmt) => { const t = texture({ w: i.naturalWidth, h: i.naturalHeight, ifmt, fmt, type: gl.UNSIGNED_BYTE }); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, fmt, gl.UNSIGNED_BYTE, i); return t; };
  const [n, m, ...cs] = await Promise.all([foto(nm + '_n'), foto(nm + '_m'), ...cores.map(c => foto(c + '_c'))]); const N = sobe(n, gl.R8, gl.RED), W = sobe(m, gl.R8, gl.RED), w = Math.min(size, cs[0].naturalWidth), P = new Program('pele', FSVS, PELE), out = []; const nova = () => texture({ w, h: w, ifmt: gl.RGBA8, fmt: gl.RGBA, type: gl.UNSIGNED_BYTE, mips: true, aniso: 8 }); let A = null;
  while (gl.getError()); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); for (const c of cs) { const C = sobe(c, gl.RGBA8, gl.RGBA), a = nova(), b = nova(), f = target([a, b]); bindTarget(f); P.use().tex('uN', N).tex('uM', W).tex('uC', C); fullscreen(); gl.deleteFramebuffer(f.id); freeTex(C); if (A) freeTex(a); else { A = a; gl.bindTexture(gl.TEXTURE_2D, a.id); gl.generateMipmap(gl.TEXTURE_2D); } gl.bindTexture(gl.TEXTURE_2D, b.id); gl.generateMipmap(gl.TEXTURE_2D); out.push([A, b]); }
  freeTex(N); freeTex(W); P.del && P.del(); gl.bindFramebuffer(gl.FRAMEBUFFER, null); const e = gl.getError(); if (e) { for (const [x, y] of out) { freeTex(x); freeTex(y); } throw new Error('placa recusou a textura (' + e + ')'); } return out;
}
