'use strict';
// Moteur 3D : quadtree de relief, neige, ombres, tracés, caméra.
// Repère : 1 unité = 1 km (à 46° N). x vers l'est, z vers le sud, y vers le haut.
// « px » = pixel Mercator au zoom 12, relatif au coin nord-ouest de la zone (32768 × 20480).
const PXW = 32768, PXH = 20480, S = 0.026549, OX = PXW / 2, OY = PXH / 2;
const wx = px => (px - OX) * S, wz = py => (py - OY) * S, pxx = x => x / S + OX, pxy = z => z / S + OY;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
const MOBILE = matchMedia('(pointer:coarse)').matches || Math.min(innerWidth, innerHeight) < 560;
const CALME = matchMedia('(prefers-reduced-motion:reduce)').matches;

const M = {
  foc: { x: 0, z: 0 }, mode: 0, neige: 1, relief: 1.5, heure: 15.4, dom: -1, survol: false, dirty: true, nua: 1,
  dif: [1, 1, 1, 1, 1, 1], lifts: 1, parcs: 1, front: 1, eau: 1,
  cur: { x: 0, z: 0, d: 620, az: 0, p: 50 }, goal: { x: 0, z: 0, d: 620, az: 0, p: 50 }, fly: null,
};

M.init = function (canvas) {
  const R = M.R = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', alpha: false });
  if (!R.capabilities.isWebGL2) throw new Error('WebGL2 indisponible');
  M.dprMax = Math.min(devicePixelRatio || 1, MOBILE ? 1.75 : 2); M.dpr = M.dprMax; M.lisse = M.dprMax >= 1.5; // écran fin : lissage dans l'image finale, plus léger que le suréchantillonnage
  R.outputColorSpace = THREE.LinearSRGBColorSpace; R.setPixelRatio(M.dpr); R.autoClear = true;
  M.scene = new THREE.Scene(); M.cam = new THREE.PerspectiveCamera(38, 1, .1, 4000);
  M.maxLvl = Math.min(R.capabilities.maxTextureSize, MOBILE ? 2048 : 4096);
  uniforms(); M.ciel(); grille(); M.nuages(); M.resize(); M.post(); controls(canvas.parentElement, canvas); soleil();
};
M.resize = function () {
  const w = M.R.domElement.parentElement.clientWidth, h = M.R.domElement.parentElement.clientHeight, b = Math.max(1, Math.sqrt((MOBILE ? 2.2e6 : 3.4e6) / (w * h || 1))); if (M.dpr > b) { M.dpr = b; M.R.setPixelRatio(b); } M.haut = Math.min(M.dprMax, b); // nombre de points raisonnable, même en plein écran
  M.w = w; M.h = h; M.R.setSize(w, h, false); M.cam.aspect = w / h; M.cam.fov = w < h ? 54 : 42; M.cam.updateProjectionMatrix();
  U.uRes.value.set(w * M.dpr, h * M.dpr); M.taillePost(); M.dirty = true;
};

// ───────────────────────── uniformes partagés
const tex1 = (r = 0) => { const t = new THREE.DataTexture(new Uint8Array([r, r, r, 255]), 1, 1); t.needsUpdate = true; return t; };
const U = {};
function uniforms() {
  const v = (k, x) => { U[k] = { value: x }; };
  v('uEx', M.relief / 1000); v('uSun', new THREE.Vector3(0, 1, 0)); v('uSunC', new THREE.Vector3(1, 1, 1)); v('uSkyC', new THREE.Vector3(.5, .6, .8));
  v('uHor', new THREE.Vector3(.8, .86, .92)); v('uShad', tex1(255)); v('uAO', tex1(255)); v('uFor', tex1(0)); v('uGla', tex1(0)); v('uMask', tex1(0));
  const s0 = new THREE.Data3DTexture(new Uint8Array(4), 1, 1, 1); s0.needsUpdate = true;
  v('uSnow', s0); v('uMode', 0); v('uNeige', 1); v('uParc', 1); v('uDomA', 1); v('uSel', -1); v('uFog', 1000); v('uRes', new THREE.Vector2(1, 1)); v('uT', 0); v('uCamD', 600); v('uEte', 0); v('uSat', tex1(0)); v('uSatR', new THREE.Vector4(0, 0, 1, 1)); v('uSatOk', 0); v('uSatG', tex1(0)); v('uSatGOk', 0); v('uVue', tex1(0)); v('uVueC', tex1(0)); v('uVueOn', 0);
  v('uFoc', new THREE.Vector2()); v('uOr', new THREE.Vector2(OX, OY)); v('uDec', new THREE.Vector2()); v('uFd', tex1(0)); v('uFdR', new THREE.Vector4(0, 0, 1, 1)); v('uFdOn', 0); v('uPf', tex1(0)); v('uPfR', new THREE.Vector4(0, 0, 1, 1)); v('uPfOn', 0); v('uPost', 0); v('uNuit', 0); v('uZen', new THREE.Vector3(.1, .26, .55)); v('uHaut', 1); v('uDip', 0); v('uNu', 1); v('uAlt', tex1(0)); v('uBr', bruit());
  v('uScan', new THREE.Vector4(0, 0, 0, 0)); v('uZone', tex1(255)); v('uZoneR', new THREE.Vector4(0, 0, 1, 1)); v('uZoneOn', 0); v('uPis', tex1(0)); v('uPisR', new THREE.Vector4(0, 0, 1, 1)); v('uPisOn', 0); v('uTn', 0); v('uSous', 0); v('uGp', new THREE.Vector4()); v('uGd', new THREE.Vector4(1, 0, 1, 0)); v('uGt', 0); v('uTs', Array.from({ length: 10 }, () => new THREE.Vector4())); v('uTl', new THREE.Vector2());
}
const COURBE = 'float courbe(vec2 p){ vec2 d=p-uFoc; float r=min(dot(d,d),3.6e7); return r/(6371.+sqrt(40589641.-r)); }'; // rotondité de la Terre autour du point regardé
const COMMUN = `
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler3D;
uniform vec3 uSun,uSunC,uSkyC,uHor; uniform float uFog,uEx,uCamD,uPost,uNuit;
vec3 finir(vec3 c){ c*=.58; c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14); c=pow(clamp(c,0.,1.),vec3(1./2.2)); // courbe de film, puis étalonnage : ombres bleues, lumières chaudes
  float l=dot(c,vec3(.25,.6,.15)); c=mix(vec3(l),c,1.20); { vec3 q=c*c*(3.-2.*c); c=mix(c,q,mix(.50,.12,smoothstep(.35,.85,l))); } c+=vec3(-.012,-.002,.022)*(1.-smoothstep(0.,.55,l))+vec3(.012,.004,-.016)*smoothstep(.55,1.,l); return clamp(c,0.,1.); }
vec3 antiton(vec3 y){ y=pow(clamp(y,0.,.985),vec3(2.2)); vec3 b=.03-.59*y,a=2.51-2.43*y; return (-b+sqrt(b*b+4.*a*.14*y))/(2.*a)/.58; } // couleur d'écran voulue -> lumière à écrire
vec4 sortie(vec3 c,float a){ return uPost>.5?vec4(c,a):vec4(finir(c),a); }
vec3 brume(vec3 c,vec3 d,float dist,float alt){
  float x=max(0.,dist-uCamD*.78)/uFog; float f=1.-exp(-pow(x,1.2)); f*=mix(1.,.66,clamp(alt/4000.,0.,1.));
  float g=pow(max(dot(d,uSun),0.),6.); vec3 h=mix(uHor,uSunC*.50+uHor*.45,g*.5*(1.-uNuit)); vec3 bl=mix(h,uSkyC*1.15,.45*(1.-g)); // le lointain bleuit avant de se fondre dans l'horizon
  return mix(mix(c,bl,clamp(f*1.15,0.,.62)),h,clamp(f*f,0.,1.)); }`;

// ───────────────────────── relief
const G = MOBILE ? 48 : 64; let geo, matT;
function grille() {
  const n = G + 1, P = [], I = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) P.push(i / G, j / G, 0);
  const id = (i, j) => j * n + i;
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) { const a = id(i, j), b = id(i + 1, j), c = id(i, j + 1), d = id(i + 1, j + 1); (i + j) & 1 ? I.push(a, c, b, b, c, d) : I.push(a, c, d, a, d, b); }
  const jupe = (f, g) => { const b = P.length / 3; for (let k = 0; k < n; k++) { const [i, j] = f(k); P.push(i / G, j / G, 1); } for (let k = 0; k < G; k++) { const [i, j] = f(k), [u, v] = f(k + 1), a = id(i, j), c = id(u, v); g ? I.push(a, b + k, c, c, b + k, b + k + 1) : I.push(a, c, b + k, c, b + k + 1, b + k); } };
  jupe(k => [k, 0], 0); jupe(k => [k, G], 1); jupe(k => [0, k], 1); jupe(k => [G, k], 0);
  geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setIndex(I);
  matT = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, side: THREE.DoubleSide,
    uniforms: { ...U, uH: { value: null }, uN: { value: null }, uO: { value: new THREE.Vector4() }, uQ: { value: new THREE.Vector4() }, uSk: { value: 0 }, uLv: { value: 9 } },
    vertexShader: `precision highp float; precision highp sampler2D; uniform sampler2D uH; uniform vec4 uO,uQ; uniform float uEx,uSk; uniform vec2 uFoc,uOr;
      out vec2 vT,vP,vL; out vec3 vW; out float vA; ${COURBE}
      float H(vec2 t){ vec2 p=clamp(t*256.,0.,255.999); ivec2 i=ivec2(p); vec2 f=p-vec2(i);
        return mix(mix(texelFetch(uH,i,0).r,texelFetch(uH,i+ivec2(1,0),0).r,f.x),mix(texelFetch(uH,i+ivec2(0,1),0).r,texelFetch(uH,i+ivec2(1,1),0).r,f.x),f.y); }
      void main(){ vT=uQ.xy+position.xy*uQ.z; float h=H(vT); vA=h; vP=uO.xy+position.xy*uO.z; float bd=min(min(vP.x-60.,${PXW}.-460.-vP.x),min(${PXH}.-1500.-vP.y,vP.y));
        vL=(uO.xy-uOr)+position.xy*uO.z; vW=vec3(vL.x*${S},0.,vL.y*${S}); vW.y=h*uEx*smoothstep(0.,900.,bd)-position.z*uSk-courbe(vW.xz); gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`,
    fragmentShader: COMMUN + FRAG
  });
}
const FRAG = `
uniform sampler2D uN,uShad,uAO,uFor,uGla,uMask; uniform sampler3D uSnow; uniform sampler2D uSat,uSatG,uVue,uVueC; uniform float uVueOn; uniform vec4 uSatR; uniform float uEte,uSatOk,uSatGOk,uMode,uNeige,uParc,uLv,uZoneOn,uPisOn; uniform sampler2D uZone,uPis; uniform vec4 uZoneR,uPisR,uScan;
uniform float uTn; uniform vec2 uTl; uniform vec4 uTs[10]; in vec2 vT,vP,vL; in vec3 vW; in float vA; out vec4 o; uniform sampler2D uFd,uPf,uBr; uniform vec4 uFdR,uPfR; uniform float uFdOn,uPfOn; uniform vec2 uDec;
float hs(vec2 p){ p=fract(p*vec2(.1031,.1030)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x); }
float ns(vec2 p){ vec2 i=floor(p),f=p-i; f=f*f*(3.-2.*f); return textureLod(uBr,(i+f+.5)/256.,0.).g; } // valeurs au hasard lues dans une image : bien moins de calcul
float fb(vec2 p){ return ns(p)*.5+ns(p*2.03+7.1)*.3+ns(p*4.1+3.7)*.2; }
float foretN(float f){ return smoothstep(.3,.7,f); }
vec3 rampe(float d){ // hauteur de neige en cm
  vec3 c=vec3(.66,.60,.47);
  c=mix(c,vec3(.93,.90,.72),smoothstep(1.,6.,d)); c=mix(c,vec3(.66,.86,.86),smoothstep(12.,28.,d)); c=mix(c,vec3(.33,.68,.86),smoothstep(35.,65.,d));
  c=mix(c,vec3(.16,.42,.78),smoothstep(75.,115.,d)); c=mix(c,vec3(.24,.20,.60),smoothstep(130.,185.,d)); c=mix(c,vec3(.56,.16,.55),smoothstep(200.,270.,d)); return c; }
void main(){
  vec2 g=vP/vec2(${PXW}.,${PXH}.); float bord=min(min(vP.x-60.,${PXW}.-460.-vP.x),${PXH}.-1500.-vP.y); if(bord<0.) discard;
  if(uTn>.5){ float m=1e9,q=0.,b=0.; int k=int(uTn)-1; for(int i=0;i<k;i++){ vec4 a=uTs[i],c=uTs[i+1]; vec2 ab=c.xy-a.xy; float t=dot(vP-a.xy,ab)/max(dot(ab,ab),1e-9); if((i==0&&t<0.)||(i==k-1&&t>1.)) continue; t=clamp(t,0.,1.); float d=distance(vP,a.xy+ab*t)*26.549; if(d<m){ m=d; q=mix(a.z,c.z,t); b=mix(a.w,c.w,t); b=b<uTl.x||b>uTl.y?1.:0.; } }
    if(m<4.25){ float y=(vA-q)/mix(1.,.001/uEx,.45); if(b>.5?y>.02:(y>-.6&&y<1.5+3.9*sqrt(max(0.,1.-m*m/18.1)))) discard; } } // le relief s'ouvre au passage d'un tunnel
  vec4 N=texture(uN,(vT*256.+.5)/257.); vec2 e=(N.xy-.50196)*2.; vec2 sl=sign(e)*e*e*4.;
  float dist=distance(cameraPosition,vW), ex=uEx*1000.; float cell=26.549*exp2(12.-uLv);
  // aux petites échelles la pente moyenne est sous-estimée : compensation pour garder les parois rocheuses
  float gain=1.+.17*max(0.,12.-uLv); float tanP=length(sl)*gain; float eau=N.a;
  float fin=1.-smoothstep(4.,26.,dist); 
  vec2 q=vP*.0266; float n1=fb(q*.55), n2=fb(q*3.1+11.); float n3=fin>0.?fb(q*38.):.5;
  float rel=ex*(1.+.16*max(0.,12.-uLv)); vec3 n=normalize(vec3(-sl.x*rel,1.,-sl.y*rel));
  float strate=ns(vec2(vA*.021+n1*3.,n2*2.)); float dur=tanP+(n2-.5)*.5+(n3-.5)*.4*fin+(strate-.5)*.22-(N.b-.5)*.7; float fT=texture(uFor,g).r, hA=-1.; if(uFdOn>.01){ vec2 fq=(vP-uFdR.xy)/uFdR.zw, fb2=min(fq,1.-fq); float m2=min(fb2.x,fb2.y); if(m2>0.){ hA=texture(uFd,fq).r*28.3; fT=mix(fT,smoothstep(.5,5.5,hA),smoothstep(0.,.03,m2)*uFdOn); } }
  float couv=smoothstep(.12,.42,fT)*(1.-smoothstep(1.25,1.8,tanP)); float herbe=.30*(1.-smoothstep(1850.,2550.,vA)); float roche=smoothstep(.66,1.08,dur-herbe)*(1.-.92*couv);
  vec2 ps=vec2(0.); float route=0.; if(uPisOn>.5){ vec2 pq=(vP-uPisR.xy)/uPisR.zw; if(all(greaterThan(pq,vec2(0.)))&&all(lessThan(pq,vec2(1.)))) { vec3 t=texture(uPis,pq).rgb; ps=smoothstep(.25,.75,t.rg); route=smoothstep(.22,.7,t.b); } } vec3 pf=vec3(0.); if(uPfOn>.5){ vec2 pq=(vP-uPfR.xy)/uPfR.zw, b2=min(pq,1.-pq); if(min(b2.x,b2.y)>.01){ vec4 t=texture(uPf,pq); pf=vec3(smoothstep(.30,.70,t.r),t.gb*2.-1.); ps.r=pf.x; } } roche*=1.-ps.r*.75; // pistes damées et couloirs des remontées
  if(fin>0.){ float k=fin*(.10+.55*roche)*(1.-ps.r*.85); vec2 dq=vec2(fb(q*38.+vec2(.35,0.)),fb(q*38.+vec2(0.,.35)))-n3; n=normalize(n+vec3(-dq.x,0.,-dq.y)*k*2.2); }
  float ras=1.-smoothstep(.12,.55,dist); if(ras>0.&&eau<.5){ // au ras du sol : ondulations du vent hors piste, cannelures de la dameuse sur la piste
    vec2 a=vL*.625, b=vL*3.125, h=vec2(.004,0.); float t0=texture(uBr,a).r, u0=texture(uBr,b).a; vec2 g1=vec2(texture(uBr,a+h).r-t0,texture(uBr,a+h.yx).r-t0)*13., g2=vec2(texture(uBr,b+h).a-u0,texture(uBr,b+h.yx).a-u0)*(1.-smoothstep(.02,.16,dist))*6.;
    float da=pf.x; vec2 cr=vec2(0.); if(da>.05&&dot(pf.yz,pf.yz)>.2){ float an=.5*atan(pf.z,pf.y); vec2 pe=vec2(-sin(an),cos(an)); float u=dot(vL*26.549,pe), fp=fwidth(u), bd=fract(u/5.2); cr=pe*(cos(u*20.)*.12*(1.-smoothstep(.05,.13,fp))+cos(u*6.3)*.05*(1.-smoothstep(.15,.4,fp))+(smoothstep(.0,.03,bd)-smoothstep(.03,.07,bd))*.24*(1.-smoothstep(.3,.9,fp))); }
    vec2 dn=mix((g1+g2)*(1.+roche),g1*.10+cr,da); n=normalize(n+vec3(-dn.x,0.,-dn.y)*ras*(1.-foretN(fT)*.4)); }
  float foret=fT; float glace=texture(uGla,g).r;
  foret*=1.-roche*.8; foret=hA>=0.?smoothstep(.22,.62,foret+(n2-.5)*.16+(n3-.5)*.16*fin):smoothstep(mix(.20,.16,smoothstep(80.,400.,dist)),mix(.60,.80,smoothstep(80.,400.,dist)),foret+(n2-.5)*.30+(n3-.5)*.30*fin);
  foret*=1.-max(ps.r,ps.g*.8); float pres=1.-smoothstep(5.,17.,dist), arb=.5; if(pres>0.&&foret>.02){ arb=ns(vP*2.3)*.55+ns(vP*5.7+4.)*.45; foret*=mix(1.,smoothstep(.13,.42,arb+foret*.14),pres); vec2 da=vec2(ns(vP*2.3+vec2(.3,0.)),ns(vP*2.3+vec2(0.,.3)))-ns(vP*2.3); n=normalize(n+vec3(-da.x,0.,-da.y)*pres*foret*1.6*smoothstep(1.5,6.,dist)); }
  // ── neige : profil altitude × position, corrigé par l'exposition, la pente et les creux
  vec2 sn=texture(uSnow,vec3(g,vA/4800.)).rg; float D=sn.r*sn.r*450.;
  float sud=.5+.5*clamp(n.z*1.5,-1.,1.)*smoothstep(.12,.7,tanP);
  D*=mix(2./(1.+sn.g),2.*sn.g/(1.+sn.g),sud);
  D*=1.-.965*smoothstep(.70,1.22,dur-herbe)*(1.-.85*couv); D*=1.+(N.b-.5)*1.1; D*=.72+.56*n1;
  float Dm=D; D*=uNeige; D=max(D,glace*smoothstep(1.2,.6,tanP)*smoothstep(2350.,2900.,vA)*(1.-uNeige)*90.);
  float seuil=mix(2.,7.,n2*.5+n3*.5*fin+.25*(1.-fin));
  float c=smoothstep(seuil,seuil+20.,D);
  // ── étendue vue par satellite : elle dit où il y a de la neige, le modèle garde la hauteur ; les parois restent en rocher
  float vu=uVueOn>.01&&uNeige>.5?uVueOn*texture(uVueC,g).r:0.;
  if(vu>.01){ float so=clamp((texture(uVue,g).r-.06)*1.15,0.,1.), pa=.80+.42*smoothstep(.70,.98,so), loin=smoothstep(60.,300.,dist), t=clamp(.5+(n2-.5)*1.1+(n3-.5)*.7*fin+(dur-herbe-.8)*.35,.14,.86);
    so=mix(smoothstep(t-.13,t+.13,so),so,loin); float co=so*(1.-.95*smoothstep(pa,pa+.34,dur-herbe)*(1.-.85*couv));
    c=mix(c,co,vu); D=mix(D,max(D,12.)*so,vu); Dm=mix(Dm,max(Dm,8.)*so,vu); }
  // ── sols
  vec3 pre=mix(vec3(.140,.150,.085),vec3(.195,.172,.110),smoothstep(.3,.7,n1)); pre=mix(pre,vec3(.105,.130,.066),(1.-smoothstep(300.,900.,vA))*.7*n2+.1);
  pre=mix(pre,vec3(.30,.245,.13),smoothstep(1500.,2200.,vA)); pre=mix(pre,vec3(.20,.18,.155),smoothstep(2350.,2800.,vA+(n2-.5)*400.));
  pre=mix(pre,mix(vec3(.095,.140,.045),vec3(.165,.185,.085),n1),uEte*(1.-smoothstep(1900.,2500.,vA+(n2-.5)*400.))*.8);
  vec3 roc=mix(vec3(.105,.10,.097),vec3(.205,.19,.175),n2*.55+n3*.45); roc=mix(roc,vec3(.23,.18,.14),.35*smoothstep(.55,.8,n1)); roc*=.82+.36*strate;
  vec3 al=mix(pre,roc,max(roche,smoothstep(2900.,3300.,vA)*.7)); al=mix(al,mix(vec3(.022,.042,.024),vec3(.050,.068,.034),mix(n2,arb,pres))*mix(.42,1.,smoothstep(1.,7.,dist)),foret*.95);
  vec3 ng=mix(vec3(.66,.73,.83),vec3(.79,.83,.89),n1); ng=mix(ng,vec3(.86,.88,.92),ps.r*.6); ng*=clamp(1.-(N.b-.5)*.75,.74,1.12); // creux un peu plus sombres, crêtes plus claires ng=mix(ng,ng*vec3(.86,.95,1.02),glace*.35*smoothstep(.12,.45,tanP));
  if(uEte*uSatGOk>.01){ vec3 sg=pow(texture(uSatG,g).rgb,vec3(2.2))*.62; al=mix(al,sg*(.84+.32*n3),uEte); }
  if(uEte*uSatOk>.01){ vec2 q2=(vP-uSatR.xy)/uSatR.zw; vec2 b2=min(q2,1.-q2); float m2=smoothstep(.012,.06,min(b2.x,b2.y)); if(m2>0.){ vec3 sat=pow(texture(uSat,q2).rgb,vec3(2.2))*.55; al=mix(al,sat*(.86+.28*n3),m2*uEte); } }
  float cn=c*(1.-foret*mix(.90,.74,smoothstep(40.,130.,D))); al=mix(al,ng,cn); al=mix(al,vec3(.085,.09,.10),route*.72*(1.-ps.r));
  // ── eau
  float w=smoothstep(.45,.62,eau); vec3 V=normalize(cameraPosition-vW);
  float sh=texture(uShad,g).r, ao=texture(uAO,g).r; sh=smoothstep(.12,.88,sh);
  if(w>0.){ float fr=pow(1.-max(V.y,0.),4.); vec3 mer=mix(vec3(.018,.075,.115),vec3(.03,.13,.17),n1); float gl=vA>2150.?.85*uNeige:0.; al=mix(al,mix(mer,ng*.93,gl),w); n=normalize(mix(n,vec3(0.,1.,0.),w)); al+=w*(1.-gl)*fr*uHor*.45; }
  // ── éclairage
  float nl=max(dot(n,uSun),0.); float cav=clamp(1.+(N.b-.5)*-.55,.75,1.12);
  float am=(.30+.70*n.y*n.y)*mix(.42,1.,ao)*cav; vec3 L=uSunC*nl*sh+uSkyC*am+uSunC*.10*ao*cn;
  vec3 col=al*L; if(cn>.3){ vec3 hv=normalize(V+uSun); col+=uSunC*sh*nl*cn*.10*pow(max(dot(n,hv),0.),24.); col*=1.-.16*smoothstep(.04,.30,pf.x)*(1.-smoothstep(.55,.98,pf.x))*ras; // bourrelet au bord de la piste
    float ec=1.-smoothstep(3.,14.,dist); if(ec>0.&&uNuit<.5){ float px=exp2(floor(log2(max(dist,.05)*.055))); vec2 gc=floor(vP/px); float ga=hs(gc+floor(dot(V,vec3(31.,47.,29.)))); col+=uSunC*sh*cn*ec*smoothstep(.05,.25,nl)*smoothstep(.993,1.,ga)*(.35+2.6*pow(max(dot(n,hv),0.),6.)); } } // cristaux qui accrochent la lumière
  if(uMode>.5){ float gr=.35+.62*clamp(nl*.9*mix(.45,1.,sh)+am*.62,0.,1.35);
    if(uMode<1.5){ vec3 r=rampe(Dm); r=mix(r,vec3(.10,.24,.34),w); col=pow(r,vec3(2.2))*gr*1.12; }
    else { float a=degrees(atan(length(sl))); vec3 r=mix(vec3(.80,.82,.83),vec3(.62,.64,.65),foret*.8);
      r=mix(r,vec3(.98,.86,.30),smoothstep(29.3,30.3,a)); r=mix(r,vec3(.95,.55,.15),smoothstep(34.3,35.3,a)); r=mix(r,vec3(.86,.18,.20),smoothstep(39.3,40.3,a)); r=mix(r,vec3(.48,.18,.55),smoothstep(44.3,45.3,a)); r=mix(r,vec3(.10,.24,.34),w); col=pow(r,vec3(2.2))*gr*1.12; } }
  // ── parcs et domaines
  vec4 mk=texture(uMask,g); float lum=dot(col,vec3(.3,.5,.2)), pk=uParc*(1.-smoothstep(90.,240.,uCamD));
  col=mix(col,vec3(.05,.40,.20)*(.25+1.5*lum),mk.r*.13*pk); col=mix(col,vec3(.24,.42,.12)*(.25+1.5*lum),mk.g*.07*pk);
  if(uZoneOn>.01){ vec2 zq=(vP-uZoneR.xy)/uZoneR.zw; float zt=all(greaterThan(zq,vec2(0.)))&&all(lessThan(zq,vec2(1.)))?texture(uZone,zq).r:0.; // domaine choisi : le reste s'efface, un liseré lumineux suit son contour
    float zi=smoothstep(.30,.62,zt), k=uZoneOn*(uMode>.5?.45:1.); col=mix(mix(vec3(lum),col,.45)*vec3(.40,.47,.62),col,1.-(1.-zi)*k*.55);
    float fz=max(fwidth(zt),.004), li=1.-smoothstep(.5,1.5,abs(zt-.46)/fz); col=mix(col,vec3(1.5,1.05,.05),li*.85*uZoneOn); col+=vec3(1.,.72,.06)*uZoneOn*.10*exp(-abs(zt-.46)*13.); }
  if(uScan.w>.003){ float d0=uScan.z-distance(vW.xz+uDec,uScan.xy), la=max(.5,uScan.z*.42), k=step(0.,d0)*exp(-d0/la); // balayage : les courbes de niveau s'allument au passage de l'onde
    float iv=uCamD<9.?25.:uCamD<34.?50.:100., v=vA/iv, fw=max(fwidth(v),1e-4), iso=(1.-smoothstep(.5,1.5,abs(fract(v-.5)-.5)/fw))*(1.-smoothstep(.3,.75,fw)); col+=vec3(1.,.74,.10)*uScan.w*(iso*k*1.7+k*.05+.7*exp(-pow(d0/(la*.055),2.))); }
  col=brume(col,-V,dist,vA); o=sortie(col,1.); }`;

// ───────────────────────── tuiles : chargement
const tuiles = new Map(), fichiers = new Map(), attente = []; let workers = [], enCours = 0;
const cle = (z, x, y) => z * 1e6 + y * 1000 + x;
M.relief0 = function (idx, prog) {
  const n = MOBILE ? 2 : Math.min(4, Math.max(2, (navigator.hardwareConcurrency || 4) - 1));
  const mk = u => { const w = new Worker(u); w.libre = true; w.onmessage = recu; w.onerror = () => { w.mort = true; }; return w; };
  M.prog = prog;
  M.reliefPlus(idx);
  for (let i = 0; i < n; i++) workers.push(mk('js/relief-worker.js'));
  return new Promise((ok, ko) => { M.pret = ok; M.echec = ko; demander(fichiers.get('base'), 1e9); pompe(); });
};
M.reliefPlus = function (idx) { for (const [f, L] of idx) { const F = { f, L, etat: 0 }; fichiers.set(f, F); for (const t of L) tuiles.set(cle(t[0], t[1], t[2]), { z: t[0], x: t[1], y: t[2], F, etat: 0, vu: 0 }); } M.dirty = true; };
M.relancer = function () { for (const F of fichiers.values()) if (F.etat === 3 && F.essais > 3) { F.etat = 0; F.essais = 0; } M.force = 1; M.dirty = true; }; // réseau revenu : dalles manquantes redemandées
// Octets rangés dans un PNG (blocs non compressés, une ligne = 1 octet de filtre + 4096 octets)
M.dePng = function (buf) {
  const u = new Uint8Array(buf); if (u[0] !== 137) return buf; const dv = new DataView(buf), W = dv.getUint32(16), H = dv.getUint32(20), raw = new Uint8Array(H * (W + 1)); let p = 43, o = 0, fin = 0;
  while (!fin) { fin = u[p] & 1; const n = u[p + 1] | u[p + 2] << 8; raw.set(u.subarray(p + 5, p + 5 + n), o); o += n; p += 5 + n; }
  const r = new Uint8Array(W * H); for (let j = 0; j < H; j++) r.set(raw.subarray(j * (W + 1) + 1, (j + 1) * (W + 1)), j * W); return r.buffer;
};
const parId = [];
function demander(F, prio) { if (F.etat === 0) { F.etat = 1; F.prio = prio; attente.push(F); } else if (F.etat === 1) F.prio = Math.max(F.prio, prio); }
function pompe() {
  while (attente.length) {
    const w = workers.find(w => w.libre); if (!w) return;
    let b = 0; for (let i = 1; i < attente.length; i++) if (attente[i].prio > attente[b].prio) b = i;
    const F = attente.splice(b, 1)[0]; F.etat = 2; w.libre = false; w.F = F; const id = parId.length; parId.push(F); enCours++;
    telecharger('relief/' + F.f + '.png', F.f === 'base').then(b => w.postMessage({ id, buf: b, tiles: F.L }, [b]), e => recu({ target: w, data: { id, done: true, error: String(e) } }));
  }
}
async function telecharger(url, suivi) {
  const r = await fetch(url); if (!r.ok) throw new Error('HTTP ' + r.status); if (!suivi || !r.body) return r.arrayBuffer();
  const rd = r.body.getReader(), P = []; let n = 0; for (;;) { const { done, value } = await rd.read(); if (done) break; P.push(value); n += value.length; M.prog && M.prog(n); }
  const u = new Uint8Array(n); let o = 0; for (const p of P) { u.set(p, o); o += p.length; } return u.buffer;
}
function recu({ target: w, data: d }) {
  if (d.tile) {
    const t = tuiles.get(cle(d.tile.z, d.tile.x, d.tile.y)); Object.assign(t, { h: d.tile.h, n: d.tile.n, lo: d.tile.lo, hi: d.tile.hi, etat: 1 }); if (t.z === 8 || t.z === 9) versGlobal(t); M.verSol = (M.verSol || 0) + 1; M.dirty = true; return;
  }
  const F = parId[d.id]; w.libre = true; enCours--;
  if (d.error) { F.essais = (F.essais || 0) + 1; F.etat = F.essais < 4 ? 0 : 3; if (F.f === 'base') { if (F.essais < 4) demander(F, 1e9); else M.echec(new Error(d.error)); } }
  else { F.etat = 3; F.essais = 0; if (F.f === 'base') { fini8(); M.pret(); } if (F.f.startsWith('z9')) z9n++; if (z9n === z9t && z9t) fini9(); }
  pompe(); M.force = 1; M.dirty = true;
}
function gpu(t) {
  if (t.th) return;
  t.th = new THREE.DataTexture(t.h, 257, 257, THREE.RedFormat, THREE.FloatType); t.th.internalFormat = 'R32F'; t.th.minFilter = t.th.magFilter = THREE.NearestFilter; t.th.needsUpdate = true;
  t.tn = new THREE.DataTexture(t.n, 257, 257, THREE.RGBAFormat, THREE.UnsignedByteType); t.tn.minFilter = THREE.LinearMipmapLinearFilter; t.tn.magFilter = THREE.LinearFilter; t.tn.generateMipmaps = true; t.tn.anisotropy = MOBILE ? 2 : 8; t.tn.needsUpdate = true;
  nbGpu++;
}
let nbGpu = 0;
function menage() {
  const max = MOBILE ? 110 : 340; if (nbGpu < max) return;
  const L = []; for (const t of tuiles.values()) if (t.th && t.z > 8 && t.vu < M.frame - 60) L.push(t);
  L.sort((a, b) => a.vu - b.vu); for (const t of L.slice(0, nbGpu - max + 24)) { t.th.dispose(); t.tn.dispose(); t.th = t.tn = null; nbGpu--; if (t.z > 9 && nbGpu > max * .8) { t.h = t.n = null; t.etat = 0; const F = t.F; if (F.L.every(q => !tuiles.get(cle(q[0], q[1], q[2])).etat)) F.etat = 0; } }
}

// ───────────────────────── altitude globale (ombres, visibilité, sol approché)
const g8 = new Int16Array(2049 * 1281); let g9 = null, z9n = 0, z9t = 0, gT = null, gN = 8;
function versGlobal(t) {
  const A = t.z === 8 ? g8 : g9; if (!A) return; const W = t.z === 8 ? 2049 : 4097, Hh = t.z === 8 ? 1281 : 2561;
  for (let j = 0; j < 257; j++) { const Y = t.y * 256 + j; if (Y >= Hh) break; for (let i = 0, o = Y * W + t.x * 256, p = j * 257; i < 257; i++) A[o + i] = t.h[p + i] * 4; }
}
const texG = (A, W, H) => { const t = new THREE.DataTexture(A, W, H, THREE.RedIntegerFormat, THREE.ShortType); t.internalFormat = 'R16I'; t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t; };
function fini8() { gT = texG(g8, 2049, 1281); gN = 8; M.altitudes(); M.passes(true); }
M.fondZ9 = function () { if (MOBILE) return; g9 = new Int16Array(4097 * 2561); for (const t of tuiles.values()) if (t.z === 9 && t.etat) versGlobal(t); for (const F of fichiers.values()) if (F.f.startsWith('z9')) { z9t++; if (F.etat === 3) z9n++; else demander(F, -1); } pompe(); if (z9n === z9t) fini9(); };
function fini9() { if (gN === 9) return; gT.dispose(); gT = texG(g9, 4097, 2561); gN = 9; M.passes(true); }
M.solG = function (px, py) { // altitude approchée (m)
  const A = gN === 9 ? g9 : g8, W = gN === 9 ? 4097 : 2049, H = gN === 9 ? 2561 : 1281, k = gN === 9 ? 8 : 16;
  const x = clamp(px / k, 0, W - 1.01), y = clamp(py / k, 0, H - 1.01), i = x | 0, j = y | 0, a = x - i, b = y - j, o = j * W + i;
  return ((A[o] * (1 - a) + A[o + 1] * a) * (1 - b) + (A[o + W] * (1 - a) + A[o + W + 1] * a) * b) / 4;
};
M.sol = function (px, py) { // meilleure altitude chargée
  if (px < 0 || py < 0 || px >= PXW || py >= PXH) return 0;
  for (let z = 14; z >= 7; z--) {
    const s = 256 * 2 ** (12 - z), x = px / s | 0, y = py / s | 0, t = tuiles.get(cle(z, x, y));
    if (t && t.h) { const u = clamp((px / s - x) * 256, 0, 255.99), v = clamp((py / s - y) * 256, 0, 255.99), i = u | 0, j = v | 0, a = u - i, b = v - j, o = j * 257 + i, h = t.h; return (h[o] * (1 - a) + h[o + 1] * a) * (1 - b) + (h[o + 257] * (1 - a) + h[o + 258] * a) * b; }
  }
  return M.solG(px, py);
};

// altitude de la surface réellement dessinée : même dalle, même grille et mêmes triangles que le maillage affiché. Le skieur s'y pose.
let derV = null; M.solVu = function (px, py) {
  const ici = q => q && px >= q.X && py >= q.Y && px < q.X + q.s && py < q.Y + q.s; let v = derV && derV[0] === M.frame && ici(derV[1]) ? derV[1] : null; if (!v) { for (const q of vis) if (ici(q)) { v = q; break; } derV = [M.frame, v]; } if (!v || !v.t.h) return M.sol(px, py);
  const t = v.t, h = t.h, k = 2 ** (v.z - t.z), a = (px - v.X) / v.s * G, b = (py - v.Y) / v.s * G, i = Math.min(G - 1, a | 0), j = Math.min(G - 1, b | 0), x = a - i, y = b - j;
  const H = (i, j) => { const u = clamp((v.x / k - t.x + i / G / k) * 256, 0, 255.999), w = clamp((v.y / k - t.y + j / G / k) * 256, 0, 255.999), p = u | 0, q = w | 0, e = u - p, f = w - q, o = q * 257 + p; return (h[o] * (1 - e) + h[o + 1] * e) * (1 - f) + (h[o + 257] * (1 - e) + h[o + 258] * e) * f; };
  const A = H(i, j), B = H(i + 1, j), C = H(i, j + 1), D = H(i + 1, j + 1); return (i + j) & 1 ? x + y < 1 ? A + (B - A) * x + (C - A) * y : D + (C - D) * (1 - x) + (B - D) * (1 - y) : y > x ? A + (C - A) * y + (D - C) * x : A + (B - A) * x + (D - B) * y;
};

// ───────────────────────── passes ombre + ciel visible
let rtS, rtA, matS, matA, quad, camO, sceQ;
const VQ = `void main(){ gl_Position=vec4(position.xy,0.,1.); }`, HG = `precision highp float; precision highp int; precision highp isampler2D; uniform isampler2D uG; uniform vec2 uGs,uRs; uniform float uCell; uniform vec3 uSun; out vec4 o;
  float H(vec2 p){ p=clamp(p,vec2(0.),uGs-1.01); ivec2 i=ivec2(p); vec2 f=p-vec2(i); return .25*mix(mix(float(texelFetch(uG,i,0).r),float(texelFetch(uG,i+ivec2(1,0),0).r),f.x),mix(float(texelFetch(uG,i+ivec2(0,1),0).r),float(texelFetch(uG,i+ivec2(1,1),0).r),f.x),f.y); }`;
M.passes = function (ao) {
  if (!gT) return;
  if (!quad) {
    quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false; sceQ = new THREE.Scene(); sceQ.add(quad); camO = new THREE.Camera();
    const u = () => ({ uG: { value: null }, uGs: { value: new THREE.Vector2() }, uRs: { value: new THREE.Vector2() }, uCell: { value: 1 }, uSun: U.uSun });
    matS = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms: u(), vertexShader: VQ, fragmentShader: HG + `
      void main(){ vec2 p=gl_FragCoord.xy/uRs*(uGs-1.); vec2 d=uSun.xz/max(length(uSun.xz),1e-4); float tE=uSun.y/max(length(uSun.xz),1e-4); float h0=H(p)+9.,t=1.1,oc=0.;
        for(int i=0;i<84;i++){ float r=h0+t*uCell*tE; if(r>4850.) break; oc=max(oc,(H(p+d*t)-r)/(t*uCell*.045+10.)); t=t*1.045+.42; } o=vec4(1.-clamp(oc,0.,1.)); }` });
    matA = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms: u(), vertexShader: VQ, fragmentShader: HG + `
      void main(){ vec2 p=gl_FragCoord.xy/uRs*(uGs-1.); float h0=H(p),s=0.; for(int k=0;k<12;k++){ float a=float(k)*.5236; vec2 d=vec2(cos(a),sin(a)); float m=0.,t=1.; for(int i=0;i<9;i++){ m=max(m,(H(p+d*t)-h0)/(t*uCell)); t=t*1.5+.4; } s+=m/sqrt(1.+m*m); } o=vec4(1.-clamp(s/12.*1.5,0.,1.)); }` });
    const rt = (w, h) => { const r = new THREE.WebGLRenderTarget(w, h, { format: THREE.RedFormat, type: THREE.UnsignedByteType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); return r; };
    rtS = rt(2048, 1280); rtA = rt(2048, 1280);
  }
  const go = (m, r) => { m.uniforms.uG.value = gT; m.uniforms.uGs.value.set(gN === 9 ? 4097 : 2049, gN === 9 ? 2561 : 1281); m.uniforms.uCell.value = gN === 9 ? 212.4 : 424.8; m.uniforms.uRs.value.set(r.width, r.height); quad.material = m; M.R.setRenderTarget(r); M.R.render(sceQ, camO); M.R.setRenderTarget(null); };
  if (gN === 9 && rtS.width < 4096 && !M.glisse) { rtS.setSize(4096, 2560); rtA.setSize(4096, 2560); ao = true; }
  if (ao) { go(matA, rtA); U.uAO.value = rtA.texture; }
  go(matS, rtS); U.uShad.value = rtS.texture; M.dirty = true;
};

// ───────────────────────── soleil à la date affichée
M.jourAn = 357;
// teintes selon la hauteur du soleil en degrés : [hauteur, force, soleil, ciel, horizon, zénith]
const TEINTES = [
  [-14, 0, [1, .4, .2], [.050, .085, .19], [.026, .050, .125], [.004, .009, .030]],
  [-6, 0, [1, .4, .2], [.105, .15, .33], [.20, .19, .35], [.016, .034, .125]],
  [-1.5, .55, [1, .40, .20], [.17, .21, .42], [.74, .39, .34], [.040, .080, .25]],
  [3, 2.1, [1, .55, .30], [.22, .30, .56], [.86, .56, .44], [.070, .15, .40]],
  [9, 2.85, [1, .75, .51], [.25, .38, .70], [.52, .59, .78], [.070, .195, .52]],
  [18, 2.75, [1, .90, .77], [.29, .43, .72], [.42, .59, .85], [.075, .225, .58]],
  [65, 2.7, [1, .96, .88], [.32, .45, .70], [.47, .63, .84], [.09, .25, .58]]];
function soleil() {
  const la = 46.2 * Math.PI / 180, de = -23.44 * Math.PI / 180 * Math.cos(2 * Math.PI * ((M.ete ? 213 : M.jourAn) + 10) / 365.25), H = (M.heure - 12.42) * 15 * Math.PI / 180;
  const se = Math.sin(la) * Math.sin(de) + Math.cos(la) * Math.cos(de) * Math.cos(H), e = Math.asin(se), d = e * 57.3;
  let a = Math.acos(clamp((Math.sin(de) - se * Math.sin(la)) / (Math.cos(e) * Math.cos(la)), -1, 1)); if (H > 0) a = 2 * Math.PI - a;
  let i = 0; while (i < TEINTES.length - 2 && d > TEINTES[i + 1][0]) i++; const A = TEINTES[i], B = TEINTES[i + 1], t = smooth(A[0], B[0], d), v = (k, u, f = 1) => u.value.set(mix(A[k][0], B[k][0], t) * f, mix(A[k][1], B[k][1], t) * f, mix(A[k][2], B[k][2], t) * f);
  M.solEl = d; U.uNuit.value = 1 - smooth(-9, -2, d); v(2, U.uSunC, mix(A[1], B[1], t)); v(3, U.uSkyC); v(4, U.uHor); v(5, U.uZen);
  if (d < -4) { U.uSunC.value.set(.40, .54, .92).multiplyScalar(.52 * smooth(-4, -10, d)); U.uSun.value.set(.38, .62, .69).normalize(); } // la nuit : lune haute au sud-est
  else { const E = Math.max(e, .02); U.uSun.value.set(Math.sin(a) * Math.cos(E), Math.sin(E), -Math.cos(a) * Math.cos(E)); }
}
let tSol = 0;
M.soleilMaj = () => { soleil(); M.passes(false); };
M.setHeure = function (h, fin) { M.heure = h; soleil(); M.glisse = !fin; const t = performance.now(); if (fin || t - tSol > 40) { tSol = t; M.passes(false); } M.dirty = true; };

// ───────────────────────── sélection des tuiles
const vis = [], vis14 = [], pool = []; const fr = new THREE.Frustum(), mPV = new THREE.Matrix4(), bx = new THREE.Box3();
function selection() {
  const c = M.cam.position, K = (MOBILE ? 1.7 : 2.35) * (M.h / 900 * .5 + .5) * (M.qual || 1); vis.length = 0;
  mPV.multiplyMatrices(M.cam.projectionMatrix, M.cam.matrixWorldInverse); fr.setFromProjectionMatrix(mPV);
  let pres = 0; const veut = [], zm = M.desc || M.cur.d < 3.2 ? 16 : 14; vis14.length = 0;
  const rec = (z, x, y, anc) => { // anc : ancêtre (ou soi) porteur de données
    const s = 256 * 2 ** (12 - z), X = x * s, Y = y * s; if (X >= PXW || Y >= PXH - 1480) return;
    const t = tuiles.get(cle(z, x, y)); if (t && t.etat) { t.vu = M.frame; anc = t; }
    if (!anc) return;
    const cb = M.courbe(wx(X + s / 2), wz(Y + s / 2)); bx.min.set(wx(X), anc.lo * U.uEx.value - .02 - cb * 1.25 - s * s * 5e-8, wz(Y)); bx.max.set(wx(X + s), anc.hi * U.uEx.value - cb * .75 + s * s * 5e-8, wz(Y + s)); if (!fr.intersectsBox(bx)) return;
    const d = bx.distanceToPoint(c), w = s * S; if (z === 14) vis14.push({ z, x, y, s, X, Y, t: anc, d });
    if (z < 14 ? d < w * K : z < zm && d < w * .55) {
      let une = false;
      for (let k = 0; k < 4; k++) { const e = tuiles.get(cle(z + 1, 2 * x + (k & 1), 2 * y + (k >> 1))); if (e) { une = true; if (!e.etat) { if (e.F.etat === 3 && !(e.F.essais > 3)) e.F.etat = 0; veut.push([e.F, w / (d + .05 * w)]); if (d < 1.2) pres++; } } }
      if (une || z > 11 || d < w * K * .55) { for (let k = 0; k < 4; k++) rec(z + 1, 2 * x + (k & 1), 2 * y + (k >> 1), anc); return; } // une dalle pas encore arrivée garde les données de son ancêtre, sans retenir les autres
    }
    vis.push({ z, x, y, s, X, Y, t: anc, d });
  };
  for (let y = 0; y < 3; y++) for (let x = 0; x < 4; x++) rec(7, x, y, null);
  for (const F of attente) F.prio = -1; for (const [F, p] of veut) demander(F, p); if (veut.length) pompe(); M.manque = veut.length; M.manqueP = pres;
  vis.sort((a, b) => a.d - b.d);
  while (pool.length < vis.length) {
    const m = new THREE.Mesh(geo, matT); m.frustumCulled = false; m.matrixAutoUpdate = false;
    m.onBeforeRender = () => { const v = m.v, u = matT.uniforms, t = v.t, k = 2 ** (v.z - t.z); u.uH.value = t.th; u.uN.value = t.tn; u.uO.value.set(v.X, v.Y, v.s, 0); u.uQ.value.set(v.x / k - t.x, v.y / k - t.y, 1 / k, 0); u.uSk.value = v.s * S * .035 + .02; u.uLv.value = t.z; matT.uniformsNeedUpdate = true; };
    pool.push(m); M.scene.add(m);
  }
  for (let i = 0; i < pool.length; i++) { const m = pool[i], v = vis[i]; m.visible = !!v; if (v) { gpu(v.t); m.v = v; m.renderOrder = i * .001; } }
  menage();
}

// ───────────────────────── tracés (pistes, remontées, limites, eau)
const VL = `
precision highp float; precision highp int;
in vec2 position; in vec4 iA,iB; uniform float uEx,uCamD,uSel,uT; uniform vec2 uRes,uFoc,uDec; ${COURBE} uniform vec4 uCh; uniform float uDif[6]; uniform float uL,uCarto,uCas;
out vec2 vU; flat out float vLg; out float vBo; out float vS,vD; flat out int vC; flat out float vHl,vWp,vChoix; out vec3 vW;
void main(){
  int cd=int(iB.w+.5); int cl=cd/1024, dm=cd-cl*1024; vC=cl; float on=1.;
  if(uCarto<.5) on=cl<10?uDif[min(cl,5)]:uL; else on=cl==5?0.:uCh[min(cl==0?0:cl==1?1:2,3)]*(cl==1?1.:1.-smoothstep(150.,300.,uCamD));
  if(cl==9) on=0.; vec3 a=vec3((uCarto<.5?iA.xy/8.:iA.xy/2.),iA.z),b=vec3((uCarto<.5?iB.xy/8.:iB.xy/2.),iB.z);
  vec4 A=modelMatrix*vec4(a.x,0.,a.y,1.),B=modelMatrix*vec4(b.x,0.,b.y,1.); A.y=(a.z+3.)*uEx-courbe(A.xz); B.y=(b.z+3.)*uEx-courbe(B.xz);
  float len=distance(A.xyz,B.xyz); vS=iA.w*.001+len*position.y/1.; mat4 PV=projectionMatrix*viewMatrix; vec4 p=PV*A,q=PV*B;
  float nr=.02; if(p.w<nr&&q.w<nr||on<.5||(uCarto>.5&&cl==5&&abs(float(dm)-uSel)>.5)){ gl_Position=vec4(2.,2.,2.,1.); return; }
  if(p.w<nr) p=mix(p,q,(nr-p.w)/(q.w-p.w)); if(q.w<nr) q=mix(q,p,(nr-q.w)/(p.w-q.w));
  vec2 sp=p.xy/p.w*uRes*.5,sq=q.xy/q.w*uRes*.5,d=sq-sp; float l=length(d); d=l>1e-3?d/l:vec2(1.,0.); vec2 n=vec2(-d.y,d.x);
  vec4 c=position.y<.5?p:q; vec3 W=mix(A.xyz,B.xyz,position.y); vW=W; vec2 pb=(W.xz+uDec)/${S}+vec2(${OX}.,${OY}.); vBo=min(min(pb.x-60.,${PXW}.-460.-pb.x),${PXH}.-1500.-pb.y); float ds=c.w; vD=ds; float dpr=max(1.,uRes.y/1000.);
  float kp=uRes.y*.5*projectionMatrix[1][1]/ds; float lg,mn,mx;
  bool sel=uSel>=0.&&abs(float(dm)-uSel)<.5; vHl=(uSel<0.||sel)?1.:0.; vChoix=sel?1.:0.;
  if(uCarto<.5){ if(cl<10){ lg=.0085*kp; mn=(sel?1.35:.95); mx=4.; } else { lg=.0045*kp; mn=1.15; mx=2.4; } mn*=mix(1.,.62,smoothstep(40.,160.,ds)); }
  else { if(cl==0){ lg=.03*kp; mn=.8; mx=1.5; } else if(cl==1){ float r=float(dm); lg=(.004+r*.00030)*kp; mn=(.28+r*.0052)*mix(1.,.75,smoothstep(150.,600.,uCamD)); mx=5.; } else if(cl==5){ lg=.02*kp; mn=1.2; mx=2.; } else { lg=.03*kp; mn=cl==2?1.15:.75; mx=cl==2?2.:1.3; } }
  if(uCarto>.5&&cl!=1) mn*=mix(1.,.68,smoothstep(150.,600.,uCamD)); float hw=clamp(lg,mn*dpr,mx*dpr); if(uCarto<.5&&cl<10) hw*=smoothstep(.45,1.3,uCamD); if(uCas>.5){ if(hw<2.1*dpr||cl>=10){ gl_Position=vec4(2.,2.,2.,1.); return; } hw+=1.25*dpr; } vWp=hw; float wd=hw+1.2; vLg=l; vU=vec2(position.x*wd,position.y<.5?-wd:l+wd);
  vec2 off=n*position.x*wd+d*(position.y<.5?-1.:1.)*wd; c.xy+=off/(uRes*.5)*c.w;
  float bias=uCarto<.5?.0035*ds+.012:.006*ds+.03; float cw=c.w; vec4 c2=projectionMatrix*vec4(0.,0.,-(max(cw-bias,.01)),1.); c.z=c2.z/c2.w*c.w; gl_Position=c; }`;
const FL = COMMUN + `
in vec2 vU; in float vBo; flat in float vLg; uniform float uCas,uTu; in float vS,vD; flat in int vC; flat in float vHl,vWp,vChoix; in vec3 vW; uniform float uCarto,uT,uSel; out vec4 o;
void main(){
  float bo=max(max(-vU.y,vU.y-vLg),0.); float ra=length(vec2(vU.x,bo)); float a=clamp(vWp-ra+.6,0.,1.), lu=0.; vec3 c;
  if(uCarto<.5){
    if(vC<10){ c=vC==0?vec3(.04,.68,.30):vC==1?vec3(.05,.42,.98):vC==2?vec3(.95,.09,.15):vC==3?vec3(.055,.06,.085):vC==4?vec3(.98,.55,.05):vec3(.50,.54,.60);
      if(uCas>.5) c=vec3(.97);
      if(vC==4&&uTu<.5&&fract(vS*8.)>.55) a=0.;
      if(uCas<.5&&vChoix>.5){ float pas=max(.5,uCamD*.075), f=fract(vS/pas-uT*.30); lu=pow(f,22.)*(1.-smoothstep(30.,60.,uCamD))*smoothstep(1.,7.,uCamD); } }
    else { float pas=exp2(ceil(log2(max(uCamD*.008,.03)))),f=abs(fract(vS/pas-uT*.3)-.5),bl=.6/max(vWp,.1); c=mix(vec3(.27,.32,.41),vec3(.90,.92,.95),smoothstep(.30,.24,f)*(1.-smoothstep(.62-bl*.5,.62+bl*.5,abs(vU.x)/max(vWp,.1)))); }
    if(uTu>.5){ float pas=max(.010,uCamD*.013), f=fract(vS/pas); a*=smoothstep(.0,.08,f)*(1.-smoothstep(.52,.60,f))*.92; if(vC>=10) c=vec3(.80,.86,.94); } // partie enterrée
    a*=(vC<10?smoothstep(.45,.60,uCamD):smoothstep(.5,3.5,uCamD))*mix(.24,1.,vHl)*mix(1.,.55,smoothstep(60.,240.,vD))*(1.-smoothstep(330.,520.,uCamD));
  } else {
    if(vC==0){ c=vec3(.93,.95,1.); if(fract(vS/max(vD*.014,.1))>.5) a=0.; a*=.42; }
    else if(vC==1){ c=vec3(.13,.36,.54); a*=.85*(1.-.45*smoothstep(300.,900.,uCamD)); }
    else if(vC==5){ c=vec3(.98,.36,.14); a*=.95; }
    else { c=vC==2?vec3(.10,.62,.34):vec3(.30,.60,.28); if(vC>2&&fract(vS/max(vD*.012,.1))>.55) a=0.; a*=(vC==2?.55:.38)*(1.-smoothstep(uCamD*2.5+8.,uCamD*5.+18.,vD)); }
    c*=.72+.28*clamp(uSun.y*4.,0.,1.); }
  a*=smoothstep(100.,1700.,vBo); if(a<.02) discard; vec3 d=normalize(vW-cameraPosition); float fg=1.-exp(-pow(max(0.,vD-uCamD*.78)*.92/uFog,1.2)); if(uPost>.5){ c=mix(min(antiton(c),vec3(1.5+.9*vChoix)),uHor,fg); c+=(c*2.2+vec3(.55))*lu; o=vec4(c,a); } else o=vec4(mix(c,finir(uHor),fg),a); }`;
let qg; const matL = {}; M.mobiles = []; // objets à recaler quand l'origine bouge
function matiere(carto, cas = 0) {
  const q = carto + cas * 10; if (matL[q]) return matL[q]; const tu = cas === 2;
  qg = qg || new Float32Array([-1, 0, 1, 0, -1, 1, 1, 1]);
  return matL[q] = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, transparent: true, depthWrite: false, depthTest: !tu, side: THREE.DoubleSide, uniforms: { ...U, uDif: { value: M.dif }, uL: { value: 1 }, uCarto: { value: carto }, uCas: { value: tu ? 0 : cas }, uTu: { value: tu ? 1 : 0 }, uCh: { value: new THREE.Vector4(1, 1, 1, 1) } }, vertexShader: 'uniform mat4 projectionMatrix,viewMatrix,modelMatrix;\n' + VL, fragmentShader: 'precision highp float;\nuniform vec3 cameraPosition;\n' + FL });
}
function maillage(D, n, carto, px0, py0) {
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 1, 0, -1, 1, 1, 1]), 2)); g.setIndex([0, 1, 2, 2, 1, 3]);
  const b = new THREE.InstancedInterleavedBuffer(D, 8); g.setAttribute('iA', new THREE.InterleavedBufferAttribute(b, 4, 0)); g.setAttribute('iB', new THREE.InterleavedBufferAttribute(b, 4, 4)); g.instanceCount = n; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
  const m = new THREE.Mesh(g, matiere(carto)); m.frustumCulled = false; m.position.set(wx(px0), 0, wz(py0)); m.scale.set(S, 1, S); m.updateMatrixWorld(); m.matrixAutoUpdate = false; m.org = [wx(px0), wz(py0)]; M.mobiles.push(m); M.scene.add(m); return m;
}
const lecteur = (u, p) => ({ p, v() { let r = 0, s = 0, b; do { b = u[this.p++]; r |= (b & 127) << s; s += 7; } while (b & 128); return r; }, z() { const v = this.v(); return v & 1 ? -((v + 1) >> 1) : v >> 1; } });
M.morceaux = [];
M.pistes = function (buf, noms) {
  buf = M.dePng(buf);
  const dv = new DataView(buf), u = new Uint8Array(buf), nc = dv.getUint32(0, true); let o = 4, ni = 0;
  for (let c = 0; c < nc; c++) {
    const cx = dv.getUint16(o, true), cy = dv.getUint16(o + 2, true), n = dv.getUint32(o + 4, true), L = dv.getUint32(o + 8, true); o += 12;
    const r = lecteur(u, o), seg = [], F = []; let mn = 9e9, mx = -9e9;
    for (let i = 0; i < n; i++) {
      const t = u[r.p++], d = r.v(), k = r.v(); let x = 0, y = 0, h = 0, s = 0; const P = new Uint16Array(k * 3); const cd = t * 1024 + Math.min(d, 1023);
      for (let j = 0; j < k; j++) {
        x += r.z(); y += r.z(); h += r.z(); P[j * 3] = clamp(x, 0, 65535); P[j * 3 + 1] = clamp(y, 0, 65535); P[j * 3 + 2] = h; if (h < mn) mn = h; if (h > mx) mx = h;
      }
      const inv = t < 10 && P[2] < P[k * 3 - 1]; for (let j = 1; j < k; j++) { const A = (inv ? k - j : j - 1) * 3, B = (inv ? k - 1 - j : j) * 3; seg.push(P[A], P[A + 1], P[A + 2], Math.min(s * 1000, 65535), P[B], P[B + 1], P[B + 2], cd); s += Math.hypot((P[B] - P[A]) / 8 * S, (P[B + 1] - P[A + 1]) / 8 * S, (P[B + 2] - P[A + 2]) / 1000); } // toujours du haut vers le bas
      F.push({ t, d: d === 65535 ? -1 : d, P, L: s, n: noms[ni++] });
    }
    o += L; const m = maillage(new Uint16Array(seg), seg.length / 8, 0, cx * 2048, cy * 2048); m.renderOrder = 5; const m2 = new THREE.Mesh(m.geometry, matiere(0, 1)); m2.frustumCulled = false; m2.matrixAutoUpdate = false; m2.matrixWorld.copy(m.matrixWorld); m2.matrixWorldAutoUpdate = false; m2.org = m.org; M.mobiles.push(m2); m2.renderOrder = 4; M.scene.add(m2); M.morceaux.push({ m, m2, cx, cy, F, mn, mx });
  }
  M.dirty = true;
};
M.lignes = function (buf, limites) { // limites : tracés de parcs recalculés, { indice: [x, y, altitude, ...] }
  buf = M.dePng(buf);
  const dv = new DataView(buf), u = new Uint8Array(buf), n = dv.getUint32(0, true), r = lecteur(u, 4), S8 = new Map();
  for (let i = 0; i < n; i++) {
    const t = u[r.p++], a = r.v(), k = r.v(); let x = 0, y = 0, h = 0, s = 0, px, py, ph; const cd = t * 1024 + Math.min(a, 1023), saut = t === 2 && limites && limites[a];
    for (let j = 0; j < k; j++) { x += r.z(); y += r.z(); h += r.z(); const hh = Math.max(h, 0); if (j && !saut) { const q = t === 5 ? 9 : 0; if (!S8.has(q)) S8.set(q, []); S8.get(q).push(clamp(px, 0, 65535), clamp(py, 0, 65535), ph, Math.min(s * 1000, 65535), clamp(x, 0, 65535), clamp(y, 0, 65535), hh, cd); s += Math.hypot((x - px) / 2 * S, (y - py) / 2 * S); if (s > 60) s = 0; } px = x; py = y; ph = hh; }
  }
  for (const a in limites || {}) { const Q = limites[a], D = S8.get(0); let s = 0; for (let i = 3; i < Q.length; i += 3) { if (Q[i] < 0) { i += 3; s = 0; continue; } D.push(clamp(Q[i - 3] * 2, 0, 65535), clamp(Q[i - 2] * 2, 0, 65535), Q[i - 1], Math.min(s * 1000, 65535), clamp(Q[i] * 2, 0, 65535), clamp(Q[i + 1] * 2, 0, 65535), Q[i + 2], 2 * 1024 + +a); s += Math.hypot((Q[i] - Q[i - 3]) * S, (Q[i + 1] - Q[i - 2]) * S); if (s > 60) s = 0; } }
  for (const [q, D] of S8) { const m = maillage(new Uint16Array(D), D.length / 8, 1, 0, 0); m.renderOrder = q ? 7 : 3; }
  M.dirty = true;
};
function lignesVis() {
  matL[0] && (matL[0].uniforms.uL.value = M.lifts); matL[20] && (matL[20].uniforms.uL.value = M.lifts); matL[1] && matL[1].uniforms.uCh.value.set(M.desc ? 0 : M.front, M.desc ? 0 : M.eau, M.desc ? 0 : M.parcs, 1);
  const c = M.cam.position; let proche = false; if (M.cur.d > 520 && !M.desc) { for (const k of M.morceaux) k.m.visible = k.m2.visible = false; return false; } // effacés à cette distance
  for (const k of M.morceaux) { const cb = M.courbe(wx(k.cx * 2048 + 1024), wz(k.cy * 2048 + 1024)); bx.min.set(wx(k.cx * 2048), -cb * 1.2 - .5, wz(k.cy * 2048)); bx.max.set(wx(k.cx * 2048 + 2048), k.mx * U.uEx.value - cb * .8 + .5, wz(k.cy * 2048 + 2048)); const d = bx.distanceToPoint(c); k.m.visible = d < 420 && fr.intersectsBox(bx); k.m2.visible = k.m.visible && d < 16; if (d < 18 && k.m.visible) proche = true; }
  return proche;
}

// ───────────────────────── neige : interpolation des relevés
const NX = 128, NY = 80, NZ = 24; let wN = null, nN = 0; const attN = new Map();
M.neigeCalcul = async function (obs, bra) { // obs : {x, y, z, h, w, s} ; bra : {x, y, niv: [[altitude, nord, sud]]}
  if (!wN) { wN = new Worker('js/neige-worker.js'); wN.onmessage = ({ data }) => { attN.get(data.id)(data); attN.delete(data.id); }; }
  return new Promise(ok => { const id = ++nN; attN.set(id, ok); wN.postMessage({ id, obs, bra }); });
};
M.neigePoser = function (r) {
  M.snowD = r.D; M.snowT = r.T; const n = NX * NY * NZ, B = new Uint8Array(n * 2); B.set(r.T);
  const t = new THREE.Data3DTexture(B, NX, NY, NZ); t.format = THREE.RGFormat; t.type = THREE.UnsignedByteType; t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; if (U.uSnow.value) U.uSnow.value.dispose(); U.uSnow.value = t; M.dirty = true;
};
M.rapportSud = function (px, py, z) { if (!M.snowT) return .6; const i = clamp(px / PXW * NX | 0, 0, NX - 1), j = clamp(py / PXH * NY | 0, 0, NY - 1), k = clamp(z / 4800 * NZ | 0, 0, NZ - 1); return M.snowT[((k * NY + j) * NX + i) * 2 + 1] / 255; };
M.neigeA = function (px, py, z) { // cm, hors effet pente/exposition
  if (!M.snowD) return 0; const x = clamp(px / PXW * NX - .5, 0, NX - 1.001), y = clamp(py / PXH * NY - .5, 0, NY - 1.001), k = clamp(z / 4800 * NZ - .5, 0, NZ - 1.001), i = x | 0, j = y | 0, q = k | 0, a = x - i, b = y - j, c = k - q, D = M.snowD, f = (i, j, q) => D[(q * NY + j) * NX + i];
  const g = q => mix(mix(f(i, j, q), f(i + 1, j, q), a), mix(f(i, j + 1, q), f(i + 1, j + 1, q), a), b); return mix(g(q), g(q + 1), c);
};

// ───────────────────────── textures d'habillage
M.image = async function (url, u, max) {
  const b = await (await fetch(url)).blob(); let im = await createImageBitmap(b); if (im.width > max) im = await createImageBitmap(im, { resizeWidth: max, resizeHeight: Math.round(im.height * max / im.width), resizeQuality: 'medium' });
  const t = new THREE.Texture(im); t.format = THREE.RedFormat; t.flipY = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.colorSpace = THREE.NoColorSpace; t.needsUpdate = true; U[u].value = t; M.dirty = true;
};
M.satellite = async function (url, R) { // R : emprise ; absente = toute la carte
  const ok = R ? U.uSatOk : U.uSatGOk; if (ok.value || ok.enCours) return; ok.enCours = 1; const im = await createImageBitmap(await (await fetch(url)).blob(), MOBILE ? { resizeWidth: 2048, resizeQuality: 'medium' } : R ? {} : { resizeWidth: Math.min(8192, M.R.capabilities.maxTextureSize), resizeQuality: 'high' }), t = new THREE.Texture(im); t.flipY = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = MOBILE ? 2 : 8; t.colorSpace = THREE.NoColorSpace; t.needsUpdate = true;
  if (R) { U.uSat.value = t; U.uSatR.value.set(R[0], R[1], R[2], R[3]); } else U.uSatG.value = t; ok.value = 1; M.dirty = true;
};
M.neigeVue = async function (url, urlC) { // étendue de la neige vue par satellite, et confiance (canal R) avec le rang du jour (canal G)
  const [a, b] = await Promise.all([url, urlC].map(async u => { const r = await fetch(u, { cache: 'no-cache' }); if (!r.ok) throw new Error(u + ' : ' + r.status); return createImageBitmap(await r.blob()); }));
  const w = 2048, h = 1280, c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true }), lire = im => { x.drawImage(im, 0, 0, w, h); return x.getImageData(0, 0, w, h).data; };
  const A = lire(a), F = new Uint8Array(w * h), C = new Uint8Array(w * h), Q = new Uint8Array(w * h); for (let i = 0; i < F.length; i++) F[i] = A[i * 4]; const B = lire(b); for (let i = 0; i < F.length; i++) { C[i] = B[i * 4]; Q[i] = B[i * 4 + 1]; } M.vueD = { w, h, F, C, Q };
  for (const [im, u] of [[a, 'uVue'], [b, 'uVueC']]) { const t = new THREE.Texture(im); t.format = THREE.RedFormat; t.flipY = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = MOBILE ? 2 : 4; t.colorSpace = THREE.NoColorSpace; t.needsUpdate = true; t.onUpdate = () => { im.close(); t.onUpdate = null; }; U[u].value = t; } M.dirty = true;
};
M.vueA = function (px, py) { // ce que le satellite a vu à cet endroit : part de neige (0 à 1), confiance (0 à 1), rang du jour (0 = le plus récent)
  const V = M.vueD; if (!V || px < 0 || py < 0 || px >= PXW || py >= PXH) return null; const i = (py / PXH * V.h | 0) * V.w + (px / PXW * V.w | 0); return V.Q[i] ? { f: V.F[i] / 255, c: V.C[i] / 255, j: V.Q[i] - 1 } : null;
};
M.masque = function (parcs, dom) {
  const w = M.maxLvl, h = w * PXH / PXW, k = w / PXW, c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, w, h); x.globalCompositeOperation = 'lighter';
  const f = (R, col) => { x.fillStyle = col; x.beginPath(); for (const r of R) r.forEach((p, i) => i ? x.lineTo(p[0] * k, p[1] * k) : x.moveTo(p[0] * k, p[1] * k)); x.fill(); };
  for (const p of parcs) f(p.r, p.t === 'coeur' ? '#f00' : p.t === 'regional' ? '#0f0' : '#0a0'); for (const d of dom) f(d.r, d.g ? '#00f' : '#00a');
  const t = new THREE.CanvasTexture(c); t.flipY = false; t.anisotropy = 4; t.colorSpace = THREE.NoColorSpace; U.uMask.value = t; M.dirty = true;
};

// ───────────────────────── caméra
const DMIN = .7, DMAX = 1500, dir = new THREE.Vector3();
function borne(g) { g.d = clamp(g.d, DMIN, DMAX); g.p = clamp(g.p, 6, 89.5); g.x = clamp(g.x, wx(300), wx(PXW - 700)); g.z = clamp(g.z, wz(100), wz(PXH - 1700)); }
// inclinaison naturelle : de haut en vue d'ensemble, au ras des sommets de près
const PENCHE = [[.7, 14], [3, 19], [12, 26], [40, 33], [140, 38], [420, 31], [1500, 36]];
const pAuto = d => { let i = 0; while (i < PENCHE.length - 2 && d > PENCHE[i + 1][0]) i++; const [a, u] = PENCHE[i], [b, v] = PENCHE[i + 1]; return mix(u, v, clamp(Math.log(d / a) / Math.log(b / a), 0, 1)); }; M.pAuto = pAuto;
let bal = 0;
function placer(c) {
  M.foc.x = c.x; M.foc.z = c.z; bal += ((M.accueil && !CALME ? 1 : 0) - bal) * .03; const tb = performance.now() / 1000; // à l'accueil, la caméra dérive lentement
  const a = (c.az + bal * Math.sin(tb / 11) * 3.2) * Math.PI / 180, p = (c.p + bal * Math.sin(tb / 17) * 1.1) * Math.PI / 180, h = M.sol(pxx(c.x), pxy(c.z)) * U.uEx.value; M.yT = M.yT === undefined ? h : M.yT + (h - M.yT) * (M.fly ? .25 : .18); if (Math.abs(h - M.yT) > .002) M.dirty = true;
  const C = M.cam; C.position.set(c.x - Math.sin(a) * Math.cos(p) * c.d, M.yT + Math.sin(p) * c.d, c.z + Math.cos(a) * Math.cos(p) * c.d);
  const s = M.sol(clamp(pxx(C.position.x), 0, PXW - 1), clamp(pxy(C.position.z), 0, PXH - 1)) * U.uEx.value + .045 + c.d * .012; if (C.position.y < s) C.position.y = s;
  C.up.set(p > 1.55 ? Math.sin(a) : 0, p > 1.55 ? 0 : 1, p > 1.55 ? -Math.cos(a) : 0); C.lookAt(c.x, M.yT, c.z);
  const alt = Math.max(.05, C.position.y - s + .05); C.near = clamp(Math.min(c.d, alt * 3 + c.d * .1) * .04, .008, 12); C.far = Math.max(420, c.d * 4.4 + 700);
  const px = M.padX || 0, py = M.padY || 0; M.px = M.px === undefined ? px : M.px + (px - M.px) * .12; M.py = M.py === undefined ? py : M.py + (py - M.py) * .12; if (Math.abs(px - M.px) + Math.abs(py - M.py) > .5) M.dirty = true; C.setViewOffset(M.w, M.h, -M.px, M.py, M.w, M.h); C.updateMatrixWorld();
  U.uCamD.value = c.d; U.uFog.value = Math.max(90, c.d * 2.6 + 80); const alt2 = Math.max(.01, C.position.y - .8); U.uHaut.value = alt2; U.uDip.value = Math.acos(6371 / (6371 + alt2)); U.uNu.value = M.mode === 1 || M.mode === 2 || !M.nua ? -1 : smooth(26, 105, c.d);
}
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
M.viser = function (sx, sy) { // point du relief sous l'écran
  ndc.set(sx / M.w * 2 - 1, 1 - sy / M.h * 2); ray.setFromCamera(ndc, M.cam); const o = ray.ray.origin, d = ray.ray.direction, ex = U.uEx.value; if (d.y > .15) return null;
  let t = Math.max(0, (o.y - 4.85 * ex * 1000) / -d.y), pas = 0, av = t; if (!isFinite(t)) t = 0;
  for (let i = 0; i < 260; i++) {
    const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t, X = pxx(x), Y = pxy(z), h = M.sol(X, Y) * ex - M.courbe(x, z), e = y - h;
    if (e < 0) { let a = av, b = t; for (let k = 0; k < 12; k++) { const m = (a + b) / 2; if (o.y + d.y * m < M.sol(pxx(o.x + d.x * m), pxy(o.z + d.z * m)) * ex - M.courbe(o.x + d.x * m, o.z + d.z * m)) b = m; else a = m; } const px = pxx(o.x + d.x * b), py = pxy(o.z + d.z * b); if (px < 60 || py < 0 || px > PXW - 460 || py > PXH - 1500) return null; return { px, py, x: wx(px), z: wz(py), h: M.sol(px, py), d: b }; }
    av = t; pas = Math.max(.02, e * .45, t * .002); t += pas; if (t > 3000) break;
  }
  return null;
};
function plan(sx, sy, y) { ndc.set(sx / M.w * 2 - 1, 1 - sy / M.h * 2); ray.setFromCamera(ndc, M.cam); const o = ray.ray.origin, d = ray.ray.direction; const dy = Math.min(d.y, -.06); const t = (y - o.y) / dy; return { x: o.x + d.x * t, z: o.z + d.z * t }; }
M.aller = function (g, ms) {
  if (M.desc) M.finDescente();
  M.apres = null; if (g.d !== undefined) M.pLibre = false; const a = { ...M.cur }, b = { ...M.goal, ...g }; borne(b); b.az = a.az + ((b.az - a.az + 540) % 360 - 180);
  if (CALME) { Object.assign(M.cur, b); Object.assign(M.goal, b); M.fly = null; M.dirty = true; setTimeout(() => { const f = M.apres; M.apres = null; f && f(); }); return; }
  const L = Math.hypot(b.x - a.x, b.z - a.z), rho = 1.25, w0 = a.d, w1 = b.d; let Sx, f;
  if (L < 1e-3) { const k = Math.log(w1 / w0); Sx = Math.abs(k) / rho; f = s => ({ u: s, d: w0 * Math.exp(k * s) }); }
  else { const r2 = rho * rho, b0 = (w1 * w1 - w0 * w0 + r2 * r2 * L * L) / (2 * w0 * r2 * L), b1 = (w1 * w1 - w0 * w0 - r2 * r2 * L * L) / (2 * w1 * r2 * L), r0 = Math.log(-b0 + Math.sqrt(b0 * b0 + 1)), r1 = Math.log(-b1 + Math.sqrt(b1 * b1 + 1)); Sx = (r1 - r0) / rho; f = s => { const q = rho * s * Sx + r0; return { u: clamp(w0 / (r2 * L) * (Math.cosh(r0) * Math.tanh(q) - Math.sinh(r0)), 0, 1), d: w0 * Math.cosh(r0) / Math.cosh(q) }; }; }
  M.fly = { a, b, f, t0: performance.now(), T: ms || clamp(Math.abs(Sx) * 1250, 1000, 4600), pose: g.pose }; M.survol = false; M.dirty = true;
};
const geste = () => { M.geste = performance.now(); M.accueil = false; }; const stop = () => { geste(); if (M.desc) return; M.apres = null; if (M.fly) { Object.assign(M.goal, M.cur); M.fly = null; } if (M.survol) { M.survol = false; M.surSurvol && M.surSurvol(); } };
function controls(el, cv) {
  const P = new Map(); let mode = 0, last = null, cible = null, v = { x: 0, z: 0, az: 0, p: 0 }, pris = null, t0 = 0, bouge = 0, pince = null, clic = 0; M.inertie = v;
  el.style.touchAction = 'none'; el.addEventListener('dragstart', e => e.preventDefault()); el.addEventListener('contextmenu', e => e.preventDefault());
  const xy = e => { const r = el.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  el.addEventListener('pointerdown', e => {
    if (M.desc) return;
    el.setPointerCapture(e.pointerId); const p = xy(e); P.set(e.pointerId, p); stop(); v.x = v.z = v.az = v.p = 0; v.lent = 0; bouge = 0; t0 = performance.now(); M.appui = true; if (P.size === 1) cible = e.target.closest('.et'); cv.focus({ preventScroll: true });
    if (P.size === 1) { mode = e.button === 2 || e.button === 1 || e.ctrlKey || e.shiftKey ? 2 : 1; pris = M.viser(p.x, p.y); const y = pris ? pris.h * U.uEx.value : M.yT; pris = { ...plan(p.x, p.y, y), y }; Object.assign(M.goal, M.cur); last = p; }
    else if (P.size === 2) { const [a, b] = [...P.values()]; pince = { d: Math.hypot(a.x - b.x, a.y - b.y), an: Math.atan2(b.y - a.y, b.x - a.x), d0: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, y0: [a.y, b.y], mode: 0 }; mode = 3; }
  });
  el.addEventListener('pointermove', e => {
    if (M.desc) return; M.geste = performance.now(); const p = xy(e); M.souris = p; M.surMouv && M.surMouv(p, P.size); if (!P.has(e.pointerId)) return; const o = P.get(e.pointerId); P.set(e.pointerId, p); const dx = p.x - o.x, dy = p.y - o.y; bouge += Math.abs(dx) + Math.abs(dy); const g = M.goal;
    if (mode === 1 && P.size === 1) { const a = plan(o.x, o.y, pris.y), b = plan(p.x, p.y, pris.y); let X = a.x - b.x, Z = a.z - b.z; const l = Math.hypot(X, Z), mx = g.d * .5; if (l > mx) { X *= mx / l; Z *= mx / l; } g.x += X; g.z += Z; M.cur.x += X; M.cur.z += Z; v.x = mix(v.x, X, .5); v.z = mix(v.z, Z, .5); v.t = performance.now(); borne(g); borne(M.cur); }
    else if (mode === 2) { M.pLibre = true; g.az -= dx * .28; g.p += dy * .22; v.az = mix(v.az, -dx * .28, .5); v.p = 0; v.t = performance.now(); borne(g); }
    else if (mode === 3 && P.size === 2) {
      const [a, b] = [...P.values()], d = Math.hypot(a.x - b.x, a.y - b.y), an = Math.atan2(b.y - a.y, b.x - a.x), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      if (!pince.mode) { const da = Math.abs(a.y - pince.y0[0]), db = Math.abs(b.y - pince.y0[1]), mm = Math.sign(a.y - pince.y0[0]) === Math.sign(b.y - pince.y0[1]); if (Math.abs(d - pince.d0) > 14 || Math.abs(an - pince.an) > .12) pince.mode = 1; else if (mm && da > 9 && db > 9) pince.mode = 2; }
      if (pince.mode === 2) { M.pLibre = true; g.p -= (my - pince.my) * .3; borne(g); }
      else if (pince.mode === 1) { zoomer(pince.d / d, mx, my, true); let r = an - pince.an; if (r > Math.PI) r -= 2 * Math.PI; if (r < -Math.PI) r += 2 * Math.PI; g.az -= r * 57.3; M.cur.az -= r * 57.3; const A = plan(pince.mx, pince.my, M.yT), B = plan(mx, my, M.yT); g.x += A.x - B.x; g.z += A.z - B.z; M.cur.x += A.x - B.x; M.cur.z += A.z - B.z; borne(g); pince.an = an; }
      pince.d = d; pince.mx = mx; pince.my = my;
    }
    geste(); M.dirty = true;
  });
  const fin = e => { if (!P.has(e.pointerId)) return; const p = P.get(e.pointerId); P.delete(e.pointerId); if (P.size === 1) { mode = 1; const q = [...P.values()][0]; pris = { ...plan(q.x, q.y, M.yT), y: M.yT }; } if (P.size) return; const t = performance.now(); if (bouge < 7 && t - t0 < 450 && mode !== 3) { if (t - clic < 320) { zoomer(.42, p.x, p.y); clic = 0; } else if (cible) { cible.click(); clic = 0; } else { clic = t; M.surClic && M.surClic(p, e); } v.x = v.z = v.az = 0; } if (!(v.t && t - v.t < 60) || CALME) v.x = v.z = v.az = 0; mode = 0; M.appui = false; M.dirty = true; };
  el.addEventListener('pointerup', fin); el.addEventListener('pointercancel', fin); el.addEventListener('pointerleave', () => { M.souris = null; });
  el.addEventListener('wheel', e => { e.preventDefault(); if (M.desc) return; stop(); const p = xy(e); if (e.ctrlKey && !e.deltaMode && Math.abs(e.deltaY) < 40) zoomer(Math.exp(e.deltaY * .012), p.x, p.y); else zoomer(Math.exp(clamp(e.deltaY * (e.deltaMode ? 24 : 1), -240, 240) * .0019), p.x, p.y); }, { passive: false });
  const T = new Set(); M.touches = T; cv.tabIndex = 0;
  cv.addEventListener('keydown', e => { const k = e.key.toLowerCase(); if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'z', 'q', 's', 'd', 'a', 'e', 'r', 'f', '+', '-', '='].includes(k)) { T.add(k); stop(); M.dirty = true; e.preventDefault(); } });
  addEventListener('keyup', e => T.delete(e.key.toLowerCase())); addEventListener('blur', () => T.clear());
}
function zoomer(k, sx, sy, sec) { const g = M.goal, d = clamp(g.d * k, DMIN, DMAX), r = d / g.d; if (sx !== undefined) { const p = M.viser(sx, sy) || plan(sx, sy, M.yT); if (Math.hypot(p.x - M.cur.x, p.z - M.cur.z) < M.cur.d * 3) { g.x += (p.x - g.x) * (1 - r); g.z += (p.z - g.z) * (1 - r); } } g.d = d; if (!M.pLibre) g.p += (pAuto(d) - g.p) * Math.min(1, Math.abs(Math.log(r)) * 1.5); if (sec) { M.cur.p = g.p; M.cur.d = d; M.cur.x = g.x; M.cur.z = g.z; } borne(g); M.dirty = true; }
M.zoomer = k => { if (M.desc) return; stop(); zoomer(k); };
function cinematique(dt) {
  const c = M.cur, g = M.goal, T = M.touches; let actif = false;
  if (M.fly) { const F = M.fly, t = clamp((performance.now() - F.t0) / F.T, 0, 1), u = t ** 2.4, w = (1 - t) ** 2.9, e = u / (u + w), q = F.f(e); c.x = mix(F.a.x, F.b.x, q.u); c.z = mix(F.a.z, F.b.z, q.u); c.d = t === 1 ? F.b.d : q.d; c.az = mix(F.a.az, F.b.az, e); c.p = mix(F.a.p, F.b.p, e); if (t === 1) { c.az = (c.az % 360 + 360) % 360; F.b.az = c.az; Object.assign(g, F.b); M.fly = null; const f = M.apres; M.apres = null; if (M.inertie && F.pose) { M.inertie.az = .14; M.inertie.lent = 1; } f && f(); } return true; }
  if (T && T.size) { const h = t => T.has(t) ? 1 : 0, a = g.az * Math.PI / 180, v = g.d * .75 * dt, f = h('arrowup') + h('z') - h('arrowdown') - h('s'), r = h('arrowright') + h('d') - h('arrowleft') - h('q'); g.x += (Math.sin(a) * f + Math.cos(a) * r) * v; g.z += (-Math.cos(a) * f + Math.sin(a) * r) * v; g.az += (h('e') - h('a')) * 55 * dt; if (h('r') || h('f')) M.pLibre = true; g.p += (h('r') - h('f')) * 38 * dt; { const z = (h('-') - h('+') - h('=')) * 1.3 * dt; g.d *= Math.exp(z); if (z && !M.pLibre) g.p += (pAuto(g.d) - g.p) * Math.min(1, Math.abs(z) * 1.5); } M.geste = performance.now(); borne(g); actif = true; }
  const v = M.inertie; if (v && !M.appui) { const k = Math.exp(-dt * (v.lent ? .75 : 3.6)); if (Math.abs(v.x) + Math.abs(v.z) > g.d * 1e-5 || Math.abs(v.az) > .01) { { g.x += v.x * dt * 60; g.z += v.z * dt * 60; g.az += v.az * dt * 60; borne(g); v.x *= k; v.z *= k; v.az *= k; } actif = true; } }
  if (M.survol) { g.az += dt * 5.5; c.az += dt * 5.5; actif = true; }
  const k = 1 - Math.exp(-dt * (CALME ? 60 : 8.5)); for (const q of ['x', 'z', 'az', 'p']) c[q] += (g[q] - c[q]) * k; c.d *= Math.pow(g.d / c.d, k);
  if (Math.hypot(g.x - c.x, g.z - c.z) > g.d * 2e-5 || Math.abs(g.az - c.az) + Math.abs(g.p - c.p) > .004 || Math.abs(Math.log(g.d / c.d)) > 1e-4) actif = true; return actif;
}

// ───────────────────────── boucle
M.frame = 0; let tP = 0, moy = 16, tAj = 0, tDes = 0, lentes = 0; M.palier = 0;
M.dessiner = function (dt) { // en descente : si le relief s'affine à cette image, la caméra est replacée au-dessus
  M.frame++; U.uEx.value = M.relief / 1000; M.desc ? embarquer(dt) : placer(M.cur); selection(); derV = null; if (M.desc) { const p = M.cam.position; if (p.y < M.solVu(pxx(p.x), pxy(p.z)) * U.uEx.value + .0012) { embarquer(0); selection(); derV = null; } skieurMaj(M.desc); } const pr = lignesVis(); M.tunnel(); M.damage(); M.damageFin(); M.vieDecor = M.decor(dt); M.arbres(); M.rendre(); M.surImage && M.surImage(); return pr;
};
M.boucle = function (t) {
  if (!M.arret) requestAnimationFrame(M.boucle); const dt = Math.min(.1, (t - tP) / 1000 || .016); tP = t; const z = M.avancer();
  const a = (M.desc ? !M.desc.pause || (M.desc.der !== M.desc.s && (M.desc.der = M.desc.s, true)) : cinematique(dt)) || z; if (M.sonde && a) M.sonde.push(dt * 1000); if (!a && M.avant) { M.force = 1; M.dirty = true; } M.avant = a;
  const vit = !CALME && t - (M.geste || 0) < 45000, anim = vit && (M.accueil || M.vieDecor || M.proche && M.lifts || U.uNu.value > 0); if (anim || a) U.uT.value += dt; // nuages et remontées bougent, puis s'arrêtent si personne ne touche à la carte
  if (!(a || M.dirty || anim && t - tDes > 30)) return; M.dirty = false; tDes = t; M.proche = M.dessiner(dt);
  if (!a || M.manque || t < 6000) { tAj = t; return; } moy = moy * .94 + dt * 1000 * .06; if (t - tAj < 1100) return; tAj = t; const o = M.dpr, fin = M.dpr > 1.05; // on ne juge que des images en mouvement, dalles chargées
  if (moy > (fin ? 21 : 27) && M.dpr > .7) { M.dpr = Math.max(fin ? 1 : .7, M.dpr * .88); M.haut = Math.min(M.haut, M.dpr * 1.04); M.haussier = t + 45000; } else if (moy > 27 && ++lentes > 2 && M.palier < 2) { lentes = 0; if (++M.palier === 2) { U.uPost.value = 0; M.dpr = Math.min(1, M.dprMax); } } // appareil lent : moins de points, puis moins d'arbres, puis plus de halo
  else if (moy < 17.6 && t > (M.haussier || 0) && M.dpr < M.haut) M.dpr = Math.min(M.haut, M.dpr * 1.08);
  if (Math.abs(o - M.dpr) > .02) { M.R.setPixelRatio(M.dpr); M.R.setSize(M.w, M.h, false); U.uRes.value.set(M.w * M.dpr, M.h * M.dpr); M.taillePost(); moy = 17; M.force = 1; M.dirty = true; }
};
const pv = new THREE.Vector3();
M.ecran = function (px, py, h, o) { pv.set(wx(px), h * U.uEx.value, wz(py)); pv.y -= M.courbe(pv.x, pv.z); const d = pv.distanceTo(M.cam.position); pv.project(M.cam); o.x = (pv.x + 1) * M.w / 2; o.y = (1 - pv.y) * M.h / 2; o.d = d; o.ok = pv.z < 1 && Math.abs(pv.x) < 1.05 && Math.abs(pv.y) < 1.05; return o; };
M.cache = function (px, py, h) { const c = M.cam.position, X = pxx(c.x), Y = pxy(c.z), ex = U.uEx.value, y0 = c.y / ex, h1 = h + 25; if (M.desc) { const l = Math.hypot(px - X, py - Y) * 26.549; for (const m of [12, 25, 45, 80, 140, 240, 400, 700]) { const t = m / l; if (t < .9 && M.sol(X + (px - X) * t, Y + (py - Y) * t) > y0 + (h1 - y0) * t - 1) return true; } } for (let i = 1; i < 30; i++) { const t = 1 - Math.pow(i / 30, 1.7), x = X + (px - X) * t, y = Y + (py - Y) * t; if (t > .985 || x < 0 || y < 0 || x > PXW || y > PXH) continue; if (M.solG(x, y) > y0 + (h1 - y0) * t + 12) return true; } return false; };
window.M = M; window.MU = U;
