'use strict';
// Rendu : planète courbe, ciel, mer de nuages, halo lumineux, arbres, lumières de nuit, zone choisie.
// Se charge après moteur.js, dont il partage les réglages (U), la scène et les tuiles.
const RAYON = 6371;
M.courbe = function (x, z) { const a = x - M.foc.x, b = z - M.foc.z, r = Math.min(a * a + b * b, 3.6e7); return r / (RAYON + Math.sqrt(RAYON * RAYON - r)); };

// ───────────────────────── bruit répétable, une seule texture pour les nuages, la neige et les voiles
function bruit(N = 256) {
  const D = new Uint8Array(N * N * 4); let g = 7; const alea = () => (g = (g * 16807) % 2147483647) / 2147483647;
  for (let c = 0; c < 4; c++) {
    const O = []; for (let p = 4; p <= 64; p *= 2) { const T = new Float32Array(p * p); for (let i = 0; i < T.length; i++) T[i] = alea(); O.push([p, T]); }
    const V = new Float32Array(N * N); let mn = 9, mx = -9;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      let s = 0, a = .5; for (const [p, T] of O) { const u = x / N * p, v = y / N * p, i = u | 0, j = v | 0; let f = u - i, h = v - j; f = f * f * (3 - 2 * f); h = h * h * (3 - 2 * h); const A = T[j * p + i], B = T[j * p + (i + 1) % p], C = T[((j + 1) % p) * p + i], E = T[((j + 1) % p) * p + (i + 1) % p]; let n = (A + (B - A) * f) * (1 - h) + (C + (E - C) * f) * h; if (c === 1) n = 1 - Math.abs(n * 2 - 1); s += n * a; a *= .52; }
      V[y * N + x] = s; if (s < mn) mn = s; if (s > mx) mx = s;
    }
    for (let i = 0; i < V.length; i++) D[i * 4 + c] = (V[i] - mn) / (mx - mn) * 255;
  }
  const t = new THREE.DataTexture(D, N, N, THREE.RGBAFormat, THREE.UnsignedByteType); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = MOBILE ? 2 : 4; t.needsUpdate = true; return t;
}
function hasard(N = 256) { const D = new Uint8Array(N * N); let g = 91; for (let i = 0; i < D.length; i++) D[i] = (g = g * 16807 % 2147483647) / 2147483647 * 255.99; const t = new THREE.DataTexture(D, N, N, THREE.RedFormat, THREE.UnsignedByteType); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; }
// altitude grossière de toute la zone (R8, pas de 16 m), pour savoir où les nuages touchent le relief
M.altitudes = function () {
  const A = new Uint8Array(2048 * 1280); for (let j = 0; j < 1280; j++) for (let i = 0; i < 2048; i++) A[j * 2048 + i] = clamp(g8[j * 2049 + i] / 64, 0, 255);
  const t = new THREE.DataTexture(A, 2048, 1280, THREE.RedFormat, THREE.UnsignedByteType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; U.uAlt.value = t; M.dirty = true;
};

// ───────────────────────── ciel : dégradé posé sur l'horizon courbe, soleil, étoiles, cirrus
M.ciel = function () {
  const m = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, depthWrite: false, depthTest: false, side: THREE.BackSide, uniforms: U,
    vertexShader: `out vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position*100.,1.); gl_Position=p.xyww; }`,
    fragmentShader: COMMUN + `uniform sampler2D uBr; uniform float uT,uHaut,uDip; uniform vec3 uZen; in vec3 vD; out vec4 o;
      float h1(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
      void main(){ vec3 d=normalize(vD); float a=asin(clamp(d.y,-1.,1.))+uDip, haut=smoothstep(4.,320.,uHaut);
        float ep=mix(.46,.085,haut); vec3 z=uZen*mix(1.,.16,haut); vec3 c=mix(uHor,z,1.-exp(-max(a,0.)/ep)); c+=vec3(.22,.50,1.)*(.10+.55*(1.-uNuit))*haut*exp(-pow((a-.010)/.030,2.));
        float g=max(dot(d,uSun),0.), s=1.-uNuit; c+=uSunC*s*(.18*pow(g,48.)+.10*pow(g,7.))*mix(1.,.6,haut); c+=uSunC*s*24.*smoothstep(.99985,.99994,g); c+=vec3(.75,.85,1.)*uNuit*(5.*smoothstep(.99992,.99996,g)+.05*pow(g,60.));
        float ci=texture(uBr,d.xz/(d.y+.22)*.16+uT*.0004).r*.65+texture(uBr,d.xz/(d.y+.22)*vec2(.52,.2)).b*.35; ci=smoothstep(.52,.86,ci)*smoothstep(.02,.22,d.y)*(1.-haut); c=mix(c,uSunC*.30+uSkyC*.45+uHor*.2,ci*.55);
        float et=max(uNuit,haut*.85)*smoothstep(.0,.25,a); if(et>.01){ vec3 p=d*210.,i=floor(p); float h=h1(i); if(h>.988){ vec3 q=vec3(h1(i+3.),h1(i+5.),h1(i+9.))*.6+.2; c+=vec3(.9,.95,1.1)*et*smoothstep(.16,.0,length(fract(p)-q))*(.25+5.*pow(h1(i+1.),5.)); } }
        o=sortie(c,1.); }`
  });
  const s = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), m); s.frustumCulled = false; s.renderOrder = -10; M.scene.add(s);
};

// ───────────────────────── mer de nuages : stratus d'hiver sur les plaines, et au-delà des bords de la carte
M.nuages = function () {
  const nr = 72, ns = 144, P = [0, 0, 0], I = []; for (let i = 1; i <= nr; i++) { const r = 2700 * Math.pow(i / nr, 2.2); for (let k = 0; k < ns; k++) { const a = k / ns * 2 * Math.PI; P.push(Math.cos(a) * r, 0, Math.sin(a) * r); } }
  for (let k = 0; k < ns; k++) I.push(0, 1 + (k + 1) % ns, 1 + k); for (let i = 0; i < nr - 1; i++) for (let k = 0; k < ns; k++) { const a = 1 + i * ns + k, b = 1 + i * ns + (k + 1) % ns; I.push(a, b, a + ns, b, b + ns, a + ns); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I);
  const m = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: U,
    vertexShader: `precision highp float; uniform vec2 uFoc; uniform float uEx; out vec3 vW; ${COURBE} void main(){ vec2 p=uFoc+position.xz; vW=vec3(p.x,1300.*uEx-courbe(p),p.y); gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`,
    fragmentShader: COMMUN + `uniform sampler2D uBr,uAlt,uShad; uniform vec2 uDec; uniform float uT,uNu; in vec3 vW; out vec4 o;
      float hc(vec2 x,float loin){ vec2 w=texture(uBr,x/980.+uT*.00012).ba-.5; float n=texture(uBr,x/520.+w*.42+uT*.0003).r*.60+texture(uBr,x/170.+w*.7-uT*.0006).a*.26+texture(uBr,x/52.+w*1.4+uT*.0012).r*.09; n+=mix(texture(uBr,x/14.+w*3.).b*.05,.025,loin); return n; }
      void main(){ vec2 x=vW.xz+uDec, vP=x/${S}+vec2(${OX}.,${OY}.), g=vP/vec2(${PXW}.,${PXH}.); float bd=min(min(vP.x-60.,${PXW}.-460.-vP.x),min(${PXH}.-1500.-vP.y,vP.y)); float ded=smoothstep(0.,2600.,bd);
        float dist=distance(cameraPosition,vW), loin=smoothstep(200.,700.,dist); float n=hc(x,loin);
        float alt=texture(uAlt,clamp(g,.001,.999)).r*4.08*smoothstep(0.,900.,bd); float top=.42+n*1.05;
        float couv=smoothstep(.20,.52,texture(uBr,x/1105.+vec2(.31,.12)+uT*.0002).r*.6+n*.5); couv=mix(1.,couv*(uNu<0.?0.:max(uNu,smoothstep(34.,95.,dist))),ded);
        float a=couv*(1.-exp(-max(top-alt,0.)*5.)); if(a<.004) discard;
        float e=mix(1.5,14.,loin); float nx=hc(x+vec2(e,0.),loin)-n, nz=hc(x+vec2(0.,e),loin)-n; vec3 N=normalize(vec3(-nx*mix(9.,7.,loin),.62,-nz*mix(9.,7.,loin)));
        float sh=mix(1.,smoothstep(.1,.9,texture(uShad,g).r),ded*.85); float nl=clamp((dot(N,uSun)+.12)/1.12,0.,1.); float creux=smoothstep(.22,.78,n);
        // nappe basse : surtout éclairée par le ciel, crêtes allumées par le soleil ; les sommets enneigés restent les plus clairs
        vec3 c=uSunC*(.10+.62*nl*creux)*mix(.18,1.,sh)*.62+uSkyC*mix(vec3(.52,.50,.62),vec3(.92,.94,1.),creux)*.80; vec3 V=normalize(vW-cameraPosition); c+=uSunC*.10*pow(max(dot(V,uSun),0.),8.);
        c=brume(c,V,dist,900.); o=sortie(c,a); }`
  });
  const s = M.mer = new THREE.Mesh(g, m); s.frustumCulled = false; s.renderOrder = 3.5; M.scene.add(s);
};

// ───────────────────────── image finale : rendu en lumière réelle, halo, étalonnage
let rtI = null, matF, matD, matM, chaine = [], sceP, quaP, camP;
const VP = `out vec2 vU; void main(){ vU=uv; gl_Position=vec4(position.xy,0.,1.); }`;
M.post = function () {
  const R = M.R, gl = R.getContext(); M.riche = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float'); if (!M.riche) return;
  const mk = (f, u) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms: u, vertexShader: VP, fragmentShader: f });
  quaP = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quaP.frustumCulled = false; sceP = new THREE.Scene(); sceP.add(quaP); camP = new THREE.Camera();
  matD = mk(`precision highp float; uniform sampler2D uA; uniform vec2 uPx; uniform float uPre; in vec2 vU; out vec4 o;
    vec3 t(vec2 d){ vec3 c=min(texture(uA,vU+d*uPx).rgb,vec3(40.)); if(uPre>.5){ float l=max(c.r,max(c.g,c.b)); c*=smoothstep(1.7,4.2,l); c/=1.+l*.05; } return c; }
    void main(){ o=vec4(t(vec2(0.))*.25+(t(vec2(-1.,-1.))+t(vec2(1.,-1.))+t(vec2(-1.,1.))+t(vec2(1.,1.)))*.125+(t(vec2(-2.,0.))+t(vec2(2.,0.))+t(vec2(0.,-2.))+t(vec2(0.,2.)))*.0625,1.); }`, { uA: { value: null }, uPx: { value: new THREE.Vector2() }, uPre: { value: 0 } });
  matM = mk(`precision highp float; uniform sampler2D uA,uB; uniform vec2 uPx; in vec2 vU; out vec4 o; vec3 t(vec2 d){ return texture(uA,vU+d*uPx).rgb; }
    void main(){ o=vec4(texture(uB,vU).rgb+(t(vec2(0.))*4.+(t(vec2(-1.,0.))+t(vec2(1.,0.))+t(vec2(0.,-1.))+t(vec2(0.,1.)))*2.+t(vec2(-1.,-1.))+t(vec2(1.,-1.))+t(vec2(-1.,1.))+t(vec2(1.,1.)))/16.,1.); }`, { uA: { value: null }, uB: { value: null }, uPx: { value: new THREE.Vector2() } });
  matF = mk(COMMUN + `uniform sampler2D uA,uB; uniform float uHalo,uVig,uLis; uniform vec2 uPx; in vec2 vU; out vec4 o; vec3 am; float hs(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
    vec3 pt(vec2 u){ vec4 t=texture(uA,u); vec3 c=min(t.rgb*mix(am,vec3(1.),clamp(t.a,0.,1.)),vec3(60.)); return c/(1.+.5*max(c.r,max(c.g,c.b))); } // lumière comprimée, ombres portées comprises
    float cl(vec3 c){ return sqrt(dot(c,vec3(.25,.6,.15))); }
    vec3 lisser(vec2 u){ vec3 m=pt(u); if(uLis<.5) return m; float a=cl(pt(u+vec2(-.5,-.5)*uPx)),b=cl(pt(u+vec2(.5,-.5)*uPx)),c=cl(pt(u+vec2(-.5,.5)*uPx)),d=cl(pt(u+vec2(.5,.5)*uPx)),e=cl(m), mn=min(e,min(min(a,b),min(c,d))),mx=max(e,max(max(a,b),max(c,d)));
      if(mx-mn<max(.02,mx*.07)) return m; vec2 v=vec2(c+d-a-b,a+c-b-d); float r=1./(min(abs(v.x),abs(v.y))+max((a+b+c+d)*.03,.008)); v=clamp(v*r,-8.,8.)*uPx;
      vec3 A=.5*(pt(u-v/6.)+pt(u+v/6.)),B=A*.5+.25*(pt(u-v*.5)+pt(u+v*.5)); float lb=cl(B); return lb<mn||lb>mx?A:B; } // crantage adouci le long des bords
    void main(){ am=uSkyC*.86; am/=am+uSunC*(.12+.88*max(uSun.y,0.)); vec3 c=lisser(vU); c/=max(1.-.5*max(c.r,max(c.g,c.b)),.02); c+=texture(uB,vU).rgb*uHalo; vec2 q=vU-.5; c*=1.-uVig*smoothstep(.22,1.,dot(q,q)*2.2); o=vec4(finir(c)+(hs(gl_FragCoord.xy)-.5)/255.,1.); }`, { ...U, uA: { value: null }, uB: { value: null }, uHalo: { value: .26 }, uLis: { value: M.lisse ? 1 : 0 }, uPx: { value: new THREE.Vector2() }, uVig: { value: .42 } });
  U.uPost.value = 1; M.taillePost();
};
M.taillePost = function () {
  if (!M.riche) return; const w = Math.max(2, Math.round(M.w * M.dpr)), h = Math.max(2, Math.round(M.h * M.dpr)); if (rtI && rtI.width === w && rtI.height === h) return;
  const o = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
  if (!rtI) rtI = new THREE.WebGLRenderTarget(w, h, { ...o, depthBuffer: true, samples: M.lisse ? 0 : MOBILE ? 2 : 4 }); else rtI.setSize(w, h);
  const n = MOBILE ? 4 : 5; for (let i = 0; i < n; i++) { const a = Math.max(2, w >> i + 1), b = Math.max(2, h >> i + 1); if (!chaine[i]) chaine[i] = { d: new THREE.WebGLRenderTarget(a, b, o), m: i < n - 1 ? new THREE.WebGLRenderTarget(a, b, o) : null }; else { chaine[i].d.setSize(a, b); chaine[i].m && chaine[i].m.setSize(a, b); } }
};
const camR = new THREE.PerspectiveCamera();
function recaler() { // l'origine du rendu suit le point regardé, par pas de 64 pixels de carte
  const X = Math.round(pxx(M.foc.x) / 64) * 64, Y = Math.round(pxy(M.foc.z) / 64) * 64, dx = wx(X), dz = wz(Y); U.uOr.value.set(X, Y); U.uDec.value.set(dx, dz); U.uFoc.value.set(M.foc.x - dx, M.foc.z - dz);
  for (const m of M.mobiles) { const e = (m.matrixWorldAutoUpdate ? m.matrix : m.matrixWorld).elements; e[12] = m.org[0] - dx; e[14] = m.org[1] - dz; }
  camR.copy(M.cam, false); camR.position.x -= dx; camR.position.z -= dz; camR.projectionMatrix.copy(M.cam.projectionMatrix); camR.projectionMatrixInverse.copy(M.cam.projectionMatrixInverse); camR.updateMatrixWorld();
}
M.rendre = function () {
  const R = M.R; recaler(); if (!M.riche || !U.uPost.value) { R.setRenderTarget(null); R.render(M.scene, camR); return; }
  R.setRenderTarget(rtI); R.render(M.scene, camR); const go = (m, rt) => { quaP.material = m; R.setRenderTarget(rt); R.render(sceP, camP); };
  let s = rtI; const D = matD.uniforms, H = matM.uniforms; chaine.forEach((c, i) => { D.uA.value = s.texture; D.uPx.value.set(1 / s.width, 1 / s.height); D.uPre.value = i ? 0 : 1; go(matD, c.d); s = c.d; });
  for (let i = chaine.length - 2; i >= 0; i--) { H.uA.value = s.texture; H.uB.value = chaine[i].d.texture; H.uPx.value.set(1 / s.width, 1 / s.height); go(matM, chaine[i].m); s = chaine[i].m; }
  matF.uniforms.uA.value = rtI.texture; matF.uniforms.uB.value = s.texture; matF.uniforms.uPx.value.set(1 / rtI.width, 1 / rtI.height); go(matF, null);
};

// ───────────────────────── arbres : plantés par la carte graphique, là où le satellite a vu des arbres, avec leur hauteur
const NA = MOBILE ? 48 : 88, NB = MOBILE ? 16 : 24, PB = 8, poolA = [], poolB = []; const poolO = []; let geoA = null, geoB = null, matA3 = null, matAO = null;
function sapin(etages, nc, tronc) {
  const P = [], I = [], F = []; etages.forEach(([y0, y1, r], e) => { const b = P.length / 3; P.push(0, y1, 0); F.push(1); for (let k = 0; k < nc; k++) { const a = (k + e * .37) / nc * 6.2832, lg = k % 2, q = r * (tronc ? (lg ? 1.08 : .70) + .14 * ((k * 7 + e * 3) % 5) / 4 : 1); P.push(Math.cos(a) * q, y0 + (tronc ? (lg ? -.030 : .022) * (1.2 - e * .1) : 0), Math.sin(a) * q); F.push(tronc && !lg ? .18 : 0); I.push(b, b + 1 + (k + 1) % nc, b + 1 + k); } });
  if (tronc) { const b = P.length / 3; for (let k = 0; k < 4; k++) { const a = k * 1.5708; P.push(Math.cos(a) * .07, 0, Math.sin(a) * .07, Math.cos(a) * .05, .2, Math.sin(a) * .05); F.push(-1, -1); const c = (k + 1) % 4; I.push(b + k * 2, b + k * 2 + 1, b + c * 2, b + c * 2, b + k * 2 + 1, b + c * 2 + 1); } }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aF', new THREE.Float32BufferAttribute(F, 1)); g.setIndex(I); return g;
}
function cases(g, n) { const C = []; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) C.push([i, j]); let h = 11; for (let i = C.length - 1; i > 0; i--) { h = h * 16807 % 2147483647; const j = h % (i + 1); [C[i], C[j]] = [C[j], C[i]]; } g.setAttribute('iC', new THREE.InstancedBufferAttribute(new Float32Array(C.flat()), 2)); return g; }
function semer() {
  geoA = cases(sapin(MOBILE ? [[.05, .66, 1], [.38, 1, .64]] : [[.05, .5, 1], [.28, .77, .74], [.54, 1, .48]], MOBILE ? 5 : 6, false), NA);
  geoB = cases(sapin(MOBILE ? [[.09, .36, 1], [.24, .54, .84], [.42, .70, .64], [.58, .85, .46], [.74, 1, .27]] : [[.09, .31, 1], [.20, .45, .92], [.32, .58, .80], [.45, .70, .66], [.57, .81, .52], [.69, .91, .37], [.80, 1, .22]], MOBILE ? 8 : 10, true), NB);
  const def = { glslVersion: THREE.GLSL3, side: THREE.DoubleSide, uniforms: { ...U, uH: { value: null }, uN: { value: null }, uO: { value: new THREE.Vector4() }, uQ: { value: new THREE.Vector4() }, uLv: { value: 12 }, uGr: { value: 1 }, uLim: { value: new THREE.Vector4() }, uNa: { value: NA } },
    vertexShader: `precision highp float; precision highp sampler2D; precision highp sampler3D; uniform vec3 uSun; in vec2 iC; in float aF; uniform sampler2D uH,uN,uFor,uFd,uPis,uPf,uVue,uVueC,uShad; uniform sampler3D uSnow; uniform vec4 uO,uQ,uPisR,uFdR,uPfR,uLim; uniform float uEx,uLv,uGr,uPisOn,uPfOn,uFdOn,uVueOn,uNeige,uNa; uniform vec2 uFoc,uOr; ${COURBE} ${COUCHER}
      out vec3 vW,vN; out float vY,vSn,vA,vR,vF; out vec2 vG;
      float hs(vec2 p){ p=fract(p*vec2(.1031,.1030)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x); }
      float ns(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+vec2(1,1)),f.x),f.y); }
      float H(vec2 t){ vec2 p=clamp(t*256.,0.,255.999); ivec2 i=ivec2(p); vec2 f=p-vec2(i); return mix(mix(texelFetch(uH,i,0).r,texelFetch(uH,i+ivec2(1,0),0).r,f.x),mix(texelFetch(uH,i+ivec2(0,1),0).r,texelFetch(uH,i+ivec2(1,1),0).r,f.x),f.y); }
      void main(){ gl_Position=vec4(2.,2.,2.,1.); vec2 ca=floor(uO.xy/uO.z*uNa+.5)+iC, j=vec2(hs(ca),hs(ca+17.3)), uv=(iC+j)/uNa; vec2 vP=uO.xy+uv*uO.z, vT=uQ.xy+uv*uQ.z; vG=vP/vec2(${PXW}.,${PXH}.);
        vec2 fq=(vP-uFdR.xy)/uFdR.zw; bool vrai=uFdOn>.5&&all(greaterThan(fq,vec2(.004)))&&all(lessThan(fq,vec2(.996))); float hA=vrai?texture(uFd,fq).r*28.3:0., f;
        vec4 N=texture(uN,(vT*256.+.5)/257.); if(N.a>.3) return; vec2 e=(N.xy-.50196)*2., sl=sign(e)*e*e*4.; float tp=length(sl)*(1.+.17*max(0.,12.-uLv));
        if(vrai) f=smoothstep(.35,4.2,hA); else { float fT=texture(uFor,vG).r; if(fT<.05) return; vec2 q=vP*.0266*3.1+11.; f=smoothstep(.12,.55,fT*(1.-.7*smoothstep(.85,1.35,tp))+((ns(q)*.5+ns(q*2.03+7.1)*.3+ns(q*4.1+3.7)*.2)-.5)*.35); }
        if(f<hs(ca+5.1)) return;
        vec2 pq=(vP-uPfR.xy)/uPfR.zw; if(uPfOn>.5&&all(greaterThan(pq,vec2(.01)))&&all(lessThan(pq,vec2(.99)))){ if(texture(uPf,pq).r>.22) return; } else if(uPisOn>.5){ pq=(vP-uPisR.xy)/uPisR.zw; if(all(greaterThan(pq,vec2(0.)))&&all(lessThan(pq,vec2(1.)))){ vec2 ps=texture(uPis,pq).rg; if(ps.r>.30||ps.g>.55) return; } }
        float h=H(vT); vA=h; vec3 b=vec3(((uO.x-uOr.x)+uv.x*uO.z)*${S},h*uEx,((uO.y-uOr.y)+uv.y*uO.z)*${S}); b.y-=courbe(b.xz); float di=distance(b,cameraPosition), g=smoothstep(uLim.x,uLim.y,di)*(1.-smoothstep(uLim.z,uLim.w,di))*uGr; if(g<.02) return;
        float ta=vrai?clamp(5.+hA*1.05,5.5,32.)*mix(.72,1.22,hs(ca+9.7)):mix(16.,30.,hs(ca+9.7))*mix(1.,.62,smoothstep(1500.,2100.,h)), an=hs(ca+2.2)*6.28, la=mix(.17,.25,hs(ca+7.9)); mat2 R=mat2(cos(an),sin(an),-sin(an),cos(an)); vec2 xz=R*position.xz*max(ta,9.)*la*.001*g; vR=hs(ca+4.4);
        vW=b+vec3(xz.x,(position.y*ta-1.2)*mix(uEx,.001,.45)*g,xz.y);
#ifdef OMBRE
        if(texture(uShad,vG).r<.3) return; vW=b+coucher(vec3(xz.x,max(position.y*ta-.4,0.)*mix(uEx,.001,.45)*g,xz.y),sl*uEx*1000.); gl_Position=poser(vW); return;
#endif
        vN=normalize(vec3(R*position.xz*1.3,.55)).xzy; vY=position.y; vF=aF; vec2 s=texture(uSnow,vec3(vG,h/4800.)).rg; float D=s.r*s.r*450.; if(uVueOn>.01) D=mix(D,max(D,14.)*texture(uVue,vG).r,uVueOn*texture(uVueC,vG).r); vSn=smoothstep(6.,45.,D)*uNeige; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`,
    fragmentShader: COMMUN + `uniform sampler2D uShad; in vec3 vW,vN; in float vY,vSn,vA,vR,vF; in vec2 vG; out vec4 o;
      void main(){ vec3 n=normalize(vN); float sh=smoothstep(.12,.88,texture(uShad,vG).r); vec3 al=mix(vec3(.016,.046,.032),vec3(.044,.080,.036),vR); al=mix(al,vec3(.085,.062,.034),step(.90,vR)*smoothstep(1500.,1900.,vA)); al*=.62+.55*vY; al*=mix(1.12,.42,smoothstep(.25,.95,vF)*(1.-smoothstep(.72,.98,vY))); al=mix(al,vec3(.62,.69,.78),vSn*clamp(smoothstep(.55,.05,vF)*(.45+.55*vR)+smoothstep(.80,1.,vY)*.35,0.,1.)*.72); if(vF<-.02) al=vec3(.045,.032,.024);
        vec3 c=al*(uSunC*max(dot(n,uSun)*.8+.2,0.)*sh+uSkyC*(.35+.6*n.y)); vec3 V=normalize(vW-cameraPosition); c=brume(c,V,distance(vW,cameraPosition),vA); o=sortie(c,1.); }`
  };
  matA3 = new THREE.ShaderMaterial(def); matAO = new THREE.ShaderMaterial({ ...def, uniforms: { ...def.uniforms }, fragmentShader: COMMUN + ECLAIR + FOMBRE(['.34', '.50']), ...MINI });
}
function plant(pool, k, g0, na, X, Y, s, v, gr, lim, n, mt = matA3) {
  let m = pool[k]; if (!m) { const g = new THREE.InstancedBufferGeometry(); g.index = g0.index; g.attributes = g0.attributes; m = new THREE.Mesh(g, mt); m.frustumCulled = false; m.matrixAutoUpdate = false; m.renderOrder = mt === matA3 ? 1 : 2.4; m.q = {};
    m.onBeforeRender = () => { const { X, Y, s, v, gr, lim, na } = m.q, u = mt.uniforms, t = v.t, T = 256 * 2 ** (12 - t.z); u.uH.value = t.th; u.uN.value = t.tn; u.uO.value.set(X, Y, s, 0); u.uQ.value.set(X / T - t.x, Y / T - t.y, s / T, 0); u.uLv.value = t.z; u.uGr.value = gr; u.uLim.value.set(...lim); u.uNa.value = na; mt.uniformsNeedUpdate = true; }; pool.push(m); M.scene.add(m); }
  Object.assign(m.q, { X, Y, s, v, gr, lim, na }); m.geometry.instanceCount = n; m.visible = true;
}
M.boise = 1; M.arbres = function () {
  if (!geoA) semer(); let k = 0, b = 0, z = 0; const omb = !MOBILE && !M.palier && U.uPost.value > .5 && U.uSun.value.y > .06 && U.uNuit.value < .5; const lim = (MOBILE ? 4.6 : 8) * (M.palier > 0 ? .6 : 1), pr = MOBILE ? .42 : .72, c = M.cam.position, cx = pxx(c.x), cy = pxy(c.z), ex = U.uEx.value;
  if (M.boise && c.y < 16 && M.mode !== 1 && M.mode !== 2) for (const v of vis14) {
    if (v.d > lim) continue; const f = 1 / (1 + Math.pow(Math.max(0, v.d - (MOBILE ? .2 : .7)) / (MOBILE ? .9 : 1.7), 1.35)); plant(poolA, k++, geoA, NA, v.X, v.Y, v.s, v, 1.45 / Math.pow(f, .30), [pr * .80, pr * .98, lim * .74, lim], Math.round(NA * NA * f));
    if (v.d < pr) for (let j = 0; j < v.s; j += PB) for (let i = 0; i < v.s; i += PB) { const X = v.X + i, Y = v.Y + j, d = Math.hypot(Math.max(X - cx, 0, cx - X - PB), Math.max(Y - cy, 0, cy - Y - PB)) * S; if (d > pr) continue; const h = M.solG(X + PB / 2, Y + PB / 2) * ex; bx.min.set(wx(X), h - .4, wz(Y)); bx.max.set(wx(X + PB), h + .4, wz(Y + PB)); if (!fr.intersectsBox(bx)) continue; plant(poolB, b++, geoB, NB, X, Y, PB, v, 1, [-2, -1, pr * .80, pr * .98], NB * NB); if (omb && d < .5) plant(poolO, z++, geoB, NB, X, Y, PB, v, 1, [-2, -1, pr * .80, pr * .98], NB * NB, matAO); }
  }
  for (; k < poolA.length; k++) poolA[k].visible = false; for (; b < poolB.length; b++) poolB[b].visible = false; for (; z < poolO.length; z++) poolO[z].visible = false;
};

// ───────────────────────── pistes damées et couloirs de remontées, dessinés autour du point regardé : ni arbre ni rocher dessus
let cvP = null, txP = null, damA = null; const DAM = MOBILE ? 1024 : 1536;
M.damage = function () {
  const c = M.cur; if (c.d > 42 || !M.morceaux.length || M.fly && c.d > 20) { if (c.d > 60) U.uPisOn.value = 0; return; }
  const l = Math.min(26, Math.max(9, c.d * 1.7)) / S, X = pxx(c.x), Y = pxy(c.z); if (damA && !M.damageRefaire && M.morceaux.length === damA.n && Math.hypot(X - damA.x, Y - damA.y) < damA.l * .16 && l < damA.l * 1.5 && l > damA.l * .45) { U.uPisOn.value = 1; return; }
  if (!cvP) { cvP = document.createElement('canvas'); cvP.width = cvP.height = DAM; txP = new THREE.CanvasTexture(cvP); txP.flipY = false; txP.colorSpace = THREE.NoColorSpace; txP.generateMipmaps = true; txP.minFilter = THREE.LinearMipmapLinearFilter; U.uPis.value = txP; }
  M.damageRefaire = false; damA = { x: X, y: Y, l, n: M.morceaux.length }; const x = cvP.getContext('2d'), k = DAM / l, x0 = X - l / 2, y0 = Y - l / 2; x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'source-over'; x.fillStyle = '#000'; x.fillRect(0, 0, DAM, DAM); x.globalCompositeOperation = 'lighter'; x.lineCap = x.lineJoin = 'round';
  for (const [f, col, lg] of [[t => t < 4 || t === 5, '#f00', .042], [t => t >= 10, '#0f0', .022]]) { x.strokeStyle = col; x.lineWidth = Math.max(1.6, lg / S * k); x.beginPath();
    for (const m of M.morceaux) { const ox = m.cx * 2048, oy = m.cy * 2048; if (ox > x0 + l + 900 || ox + 2948 < x0 || oy > y0 + l + 900 || oy + 2948 < y0) continue; for (const q of m.F) { if (!f(q.t)) continue; const P = q.P; for (let i = 0; i < P.length; i += 3) { const a = (ox + P[i] / 8 - x0) * k, b = (oy + P[i + 1] / 8 - y0) * k; i && !(q.ts && q.ts[i / 3 - 1]) ? x.lineTo(a, b) : x.moveTo(a, b); } } } x.stroke(); }
  if (DEC.id >= 0) { x.setTransform(k, 0, 0, k, -x0 * k, -y0 * k); if (DEC.chemin) { x.fillStyle = '#f00'; x.fill(DEC.chemin); } x.strokeStyle = '#00f'; for (const g of [0, 1]) { x.lineWidth = Math.max([15, 9][g] / KM, 1.5 / k); x.beginPath(); for (const v of DEC.voies) if (v.k === g) v.P.forEach((p, i) => i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1])); x.stroke(); } }
  txP.needsUpdate = true; U.uPisR.value.set(x0, y0, l, l); U.uPisOn.value = 1;
};

// ───────────────────────── domaine choisi : masque adouci de son contour, et balayage des courbes de niveau
let cvZ = null, txZ = null; M.anims = new Set();
const animer = (ms, f, fin) => { const a = { t0: performance.now(), ms, f, fin }; M.anims.add(a); M.dirty = true; return a; };
M.avancer = function () { if (!M.anims.size) return false; const t = performance.now(); for (const a of [...M.anims]) { const k = Math.min(1, (t - a.t0) / a.ms); a.f(k); if (k >= 1) { M.anims.delete(a); a.fin && a.fin(); } } return true; };
let aZ = null; M.zone = function (r, bb) { // r : contours en pixels de carte ; absent = plus de zone
  if (aZ) M.anims.delete(aZ); const v0 = U.uZoneOn.value; if (!r || !r.length) { aZ = animer(350, k => { U.uZoneOn.value = v0 * (1 - k); }); return; }
  const n = 768; if (!cvZ) { cvZ = document.createElement('canvas'); cvZ.width = cvZ.height = n; txZ = new THREE.CanvasTexture(cvZ); txZ.flipY = false; txZ.colorSpace = THREE.NoColorSpace; txZ.generateMipmaps = false; txZ.minFilter = THREE.LinearFilter; U.uZone.value = txZ; }
  const m = Math.max(bb[2] - bb[0], bb[3] - bb[1]) * .16 + 30, x0 = bb[0] - m, y0 = bb[1] - m, w = bb[2] - bb[0] + 2 * m, h = bb[3] - bb[1] + 2 * m, x = cvZ.getContext('2d'), kx = n / w, ky = n / h; x.filter = 'none'; x.fillStyle = '#000'; x.fillRect(0, 0, n, n); x.filter = 'blur(9px)'; x.fillStyle = x.strokeStyle = '#fff'; x.lineWidth = 9; x.lineJoin = 'round'; x.beginPath(); for (const q of r) q.forEach((p, i) => i ? x.lineTo((p[0] - x0) * kx, (p[1] - y0) * ky) : x.moveTo((p[0] - x0) * kx, (p[1] - y0) * ky)); x.fill(); x.stroke(); x.filter = 'none';
  txZ.needsUpdate = true; U.uZoneR.value.set(x0, y0, w, h); aZ = animer(CALME ? 1 : 900, k => { U.uZoneOn.value = mix(0, 1, smooth(.25, 1, k)); });
};
let aS = null; M.balayer = function (px, py, R) { if (CALME) return; if (aS) M.anims.delete(aS); const V = U.uScan.value; aS = animer(2600, k => { const e = 1 - Math.pow(1 - k, 2.2); V.set(wx(px), wz(py), R * 1.5 * e + .05, (1 - smooth(.55, 1, k)) * smooth(0, .06, k)); }, () => { V.w = 0; }); };

// ───────────────────────── points lumineux : domaines vus de loin, villes et stations la nuit
const teinteNeige = h => h == null ? [.62, .68, .76] : h < 25 ? [.93, .88, .70] : h < 60 ? [.56, .84, .90] : h < 110 ? [.25, .62, .96] : h < 180 ? [.26, .38, .95] : [.62, .30, .92]; M.teinteNeige = teinteNeige;
let ptsD = null; M.balises = function (G) {
  if (ptsD) { M.scene.remove(ptsD); ptsD.geometry.dispose(); } const P = [], C = [], T = []; for (const d of G) { P.push(d.x, d.y, M.solG(d.x, d.y) + 40); C.push(...teinteNeige(d.h ?? d.eh)); T.push(5.2 + Math.min(4.6, Math.sqrt(d.kmT) * .24), d.id); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aC', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('aT', new THREE.Float32BufferAttribute(T, 2));
  const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, transparent: true, depthWrite: false, uniforms: U, vertexShader: `precision highp float; in vec3 aC; in vec2 aT; uniform float uEx,uCamD,uSel,uDomA; uniform vec2 uFoc,uRes,uOr; out vec3 vC; out float vF,vS; ${COURBE} void main(){ vec3 p=vec3((position.x-uOr.x)*${S},position.z*uEx,(position.y-uOr.y)*${S}); p.y-=courbe(p.xz); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); gl_Position.z-=.0016*gl_Position.w; vC=aC; vS=abs(aT.y-uSel)<.5?1.:0.; vF=uDomA*smoothstep(38.,70.,uCamD); gl_PointSize=(aT.x+vS*3.)*2.*max(1.,uRes.y/1000.); }`,
    fragmentShader: COMMUN + `in vec3 vC; in float vF,vS; out vec4 o; void main(){ float r=length(gl_PointCoord-.5)*2.; if(vF<.02||r>1.) discard; float b=1.-smoothstep(.62,.72,r), c=1.-smoothstep(.40,.50,r); vec3 k=mix(vec3(.02,.05,.11),vec3(.97),b); k=mix(k,vC,c); if(vS>.5) k=mix(vec3(.02,.05,.11),vec3(1.,.82,.10),b); vec3 l=(uPost>.5?antiton(k):k)*mix(1.,.45,uNuit); o=vec4(l,vF*(1.-smoothstep(.86,1.,r))*mix(.55,1.,b)); }` });
  ptsD = new THREE.Points(g, m); ptsD.frustumCulled = false; ptsD.renderOrder = 8; M.scene.add(ptsD); M.dirty = true;
};
M.lumieres = function (L) { // L : [x, y, importance, station]
  const P = [], T = []; let g = 5; const al = () => (g = g * 16807 % 2147483647) / 2147483647, nor = () => Math.sqrt(-2 * Math.log(al() + 1e-9)) * Math.cos(6.2832 * al());
  for (const [x, y, w, st] of L) { const n = Math.round(clamp(Math.pow(w, .52) * .17, 7, MOBILE ? 70 : 220)), r = clamp(Math.pow(w, .46) * .16, 7, 150); for (let i = 0; i < n; i++) { const X = x + nor() * r * .55, Y = y + nor() * r * .55; if (X < 100 || Y < 100 || X > PXW - 500 || Y > PXH - 1600) continue; const h = M.sol(X, Y); if (h < 2) continue; P.push(X, Y, h + 12); T.push(.5 + al() * (i < n * .2 ? 1.5 : .8), al(), st ? 1 : 0); } }
  const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); q.setAttribute('aT', new THREE.Float32BufferAttribute(T, 3));
  const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: U, vertexShader: `precision highp float; in vec3 aT; uniform float uEx,uNuit; uniform vec2 uFoc,uRes,uOr; out vec3 vC; out float vF; ${COURBE} void main(){ gl_Position=vec4(2.,2.,2.,1.); if(uNuit<.02) return; vec3 p=vec3((position.x-uOr.x)*${S},position.z*uEx,(position.y-uOr.y)*${S}); p.y-=courbe(p.xz); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); gl_Position.z-=.0012*gl_Position.w; float k=uRes.y*.5*projectionMatrix[1][1]/gl_Position.w; float s=.034*k*aT.x; vF=uNuit*clamp(s/1.6,.42,1.); vC=mix(vec3(1.,.55,.20),vec3(1.,.80,.52),aT.y); gl_PointSize=clamp(s,1.6,9.)*max(1.,uRes.y/1000.); }`,
    fragmentShader: COMMUN + `in vec3 vC; in float vF; out vec4 o; void main(){ float r=length(gl_PointCoord-.5)*2.; float a=exp(-r*r*3.5)-.03; if(a<=0.) discard; o=vec4(uPost>.5?vC*3.2:vC,a*vF); }` });
  const p = new THREE.Points(q, m); p.frustumCulled = false; p.renderOrder = 3.4; M.scene.add(p); M.dirty = true;
};
