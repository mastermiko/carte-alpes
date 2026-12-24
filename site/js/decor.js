'use strict';
// Décor réel d'un domaine : forêts, bâtiments, remontées en mouvement, jalons et skieurs.
// Les fichiers site/decor/<id>.bin et .webp viennent d'OpenStreetMap et de la carte mondiale des hauteurs d'arbres.
const DEC = M.dec = { id: -1, liste: [], voulu: -1, objets: [], ver: 0, vu: -1, aires: null, voies: [], remontees: [], t: 0 };
const KM = 26.549, HAUT = `float HT(float h){ return h*mix(uEx,.001,.45); }`; // hauteur des objets : relief exagéré, mais moins que les montagnes
M.decorListe = G => { DEC.liste = G.map(d => ({ id: d.id, fr: d.p.includes('FR'), x0: Math.max(0, Math.trunc(d.bb[0]) - 60), y0: Math.max(0, Math.trunc(d.bb[1]) - 60), x1: Math.min(PXW, Math.trunc(d.bb[2]) + 60), y1: Math.min(PXH, Math.trunc(d.bb[3]) + 60), d })); };

// ───────────────────────── formes simples assemblées
function pieces(L) { // L : [cx, cy, cz, lx, ly, lz, teinte]
  const P = [], C = [], I = []; for (const [x, y, z, a, b, c, t = 0] of L) { const o = P.length / 3; for (const [i, j, k] of [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]]) { P.push(x + i * a / 2, y + j * b / 2, z + k * c / 2); C.push(t); } for (const q of [[0, 2, 1, 0, 3, 2], [4, 5, 6, 4, 6, 7], [0, 1, 5, 0, 5, 4], [3, 7, 6, 3, 6, 2], [1, 2, 6, 1, 6, 5], [0, 4, 7, 0, 7, 3]]) I.push(...q.map(v => v + o)); }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aT', new THREE.Float32BufferAttribute(C, 1)); g.setIndex(I); return g;
}
const inst = (g, n, a, k, d) => { const b = new THREE.InstancedBufferAttribute(a, k); if (d) b.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, b); return b; };
const ECLAIR = `uniform sampler2D uShad; uniform vec2 uDec; vec3 plat(vec3 w){ vec3 n=normalize(cross(dFdx(w),dFdy(w))); return dot(n,cameraPosition-w)<0.?-n:n; }
  float ombre(vec3 w){ vec2 g=((w.xz+uDec)/${S}+vec2(${OX}.,${OY}.))/vec2(${PXW}.,${PXH}.); return smoothstep(.12,.88,texture(uShad,g).r); }
  vec3 lum(vec3 al,vec3 n,float sh){ return al*(uSunC*max(dot(n,uSun),0.)*sh+uSkyC*(.42+.5*max(n.y,0.))); }`;
// ombre portée : l'objet est couché sur la pente du sol, dans la direction du soleil. Elle s'écrit dans la couche alpha de l'image
// (minimum : deux ombres superposées n'assombrissent pas deux fois), et l'image finale assombrit le sol en conséquence
const COUCHER = `vec3 coucher(vec3 v,vec2 pe){ float d=uSun.y-dot(pe,uSun.xz); if(d<.05) return vec3(0.,-9.,0.); return v-uSun*clamp((v.y-dot(pe,v.xz))/d,0.,.085)+vec3(0.,.0001,0.); }
  vec4 poser(vec3 w){ vec4 v=viewMatrix*vec4(w,1.), c=projectionMatrix*v; float d=max(-v.z,.0015); vec4 q=projectionMatrix*vec4(0.,0.,-(d-min(d*.5,.0005+.010*d)),1.); c.z=q.z/q.w*c.w; return c; }`;
const MINI = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.ZeroFactor, blendDst: THREE.OneFactor, blendEquationAlpha: THREE.MinEquation, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor, defines: { OMBRE: 1 } };
const FOMBRE = lim => `in vec3 vW; out vec4 o; void main(){ float d=distance(vW,cameraPosition), a=smoothstep(.35,.75,ombre(vW))*(1.-uNuit)*(1.-smoothstep(${lim[0]},${lim[1]},d)); if(a<.03) discard; o=vec4(0.,0.,0.,1.-a); }`;
const NEIGE_SOL = `uniform sampler3D uSnow; uniform sampler2D uVue,uVueC; uniform float uVueOn,uNeige; float neigeSol(vec2 xz,float h){ vec2 g=((xz+uDec)/${S}+vec2(${OX}.,${OY}.))/vec2(${PXW}.,${PXH}.); float s=texture(uSnow,vec3(g,h/4800.)).r, D=s*s*450.; if(uVueOn>.01) D=mix(D,max(D,14.)*texture(uVue,g).r,uVueOn*texture(uVueC,g).r); return smoothstep(4.,16.,D)*uNeige; }`;
const mat = (vs, fs, o = {}) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, side: THREE.DoubleSide, uniforms: U, vertexShader: `precision highp float; precision highp sampler3D; uniform float uEx; uniform vec3 uSun; uniform vec2 uFoc,uDec; ${COURBE} ${HAUT} ${COUCHER} ${vs}`, fragmentShader: COMMUN + ECLAIR + fs, ...o });
function poser(g, m, o, ordre = 1) { const x = new THREE.Mesh(g, m); x.frustumCulled = false; x.matrixAutoUpdate = false; x.org = o; x.renderOrder = ordre; M.mobiles.push(x); M.scene.add(x); DEC.objets.push(x); return x; }
const ombrer = (g, m, o) => { const x = poser(g, m, o, 2.4); x.ombre = true; return x; };
function vider() { for (const x of DEC.objets) { M.scene.remove(x); x.geometry.dispose(); const i = M.mobiles.indexOf(x); if (i >= 0) M.mobiles.splice(i, 1); } Object.assign(DEC, { objets: [], bati: null, cables: null, tours: null, porteurs: null, jalons: null, aires: null, voies: [], remontees: [], id: -1 }); }

// volumes effilés à six pans entre deux points : [x0, y0, z0, r0, x1, y1, z1, r1, teinte, aplatissement]
function volumes(L) {
  const P = [], C = [], I = []; for (const [x0, y0, z0, r0, x1, y1, z1, r1, t = 0, e = 1] of L) {
    const o = P.length / 3, d = new THREE.Vector3(x1 - x0, y1 - y0, z1 - z0).normalize(), a = new THREE.Vector3(0, 0, 1); if (Math.abs(d.z) > .9) a.set(0, 1, 0); const b = new THREE.Vector3().crossVectors(d, a).normalize(); a.crossVectors(b, d).normalize();
    for (const [x, y, z, r] of [[x0, y0, z0, r0], [x1, y1, z1, r1]]) for (let k = 0; k < 6; k++) { const c = Math.cos(k * 1.0472) * r * e, s = Math.sin(k * 1.0472) * r; P.push(x + a.x * c + b.x * s, y + a.y * c + b.y * s, z + a.z * c + b.z * s); C.push(t); }
    for (let k = 0; k < 6; k++) { const q = (k + 1) % 6; I.push(o + k, o + 6 + k, o + q, o + q, o + 6 + k, o + 6 + q); if (k > 1) I.push(o, o + k, o + k - 1, o + 6, o + 5 + k, o + 6 + k); } }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aT', new THREE.Float32BufferAttribute(C, 1)); g.setIndex(I); return g;
}
const SKIEUR = [[0, .06, 0, .15, .02, .02, 0, .02, 9]]; SKIEUR.length = 0; for (const z of [-1, 1]) SKIEUR.push([-.78, .035, z * .13, .045, .72, .035, z * .13, .045, 4, 1], [.72, .035, z * .13, .045, .95, .14, z * .13, .022, 4, 1], // skis
  [.04, .05, z * .13, .085, -.02, .33, z * .13, .075, 1], [-.02, .33, z * .13, .07, .20, .56, z * .14, .085, 1], [.20, .56, z * .14, .09, -.13, .88, z * .10, .12, 1], // jambes fléchies
  [.10, 1.30, z * .20, .075, .20, 1.06, z * .36, .062, 0], [.20, 1.06, z * .36, .06, .46, 1.02, z * .31, .045, 0], [.46, 1.02, z * .31, .055, .52, 1.02, z * .30, .04, 1], [.50, 1.02, z * .31, .013, -.42, .42, z * .46, .010, 1]); // bras, gants, bâtons
SKIEUR.push([-.14, .84, 0, .155, .02, 1.16, 0, .185, 0, 1.25], [.02, 1.16, 0, .19, .14, 1.40, 0, .12, 0, 1.35], [.16, 1.40, 0, .06, .19, 1.48, 0, .06, 3], [.17, 1.46, 0, .10, .23, 1.60, 0, .135, 5], [.23, 1.60, 0, .135, .25, 1.70, 0, .07, 5], [.27, 1.52, 0, .10, .335, 1.55, 0, .085, 2]); // buste, tête, casque, masque

// ───────────────────────── matières
let mats = null; function matieres() {
  if (mats) return mats; mats = {};
  const vsB = `${NEIGE_SOL} in vec3 iP; in vec4 iD; in vec2 iS,iG; out vec3 vW,vL; out vec4 vD; out float vSn,vS,vT;
    void main(){ vec3 b=vec3(iP.x,0.,iP.y); vec4 w0=modelMatrix*vec4(b,1.); float di=distance(w0.xyz+vec3(0.,iP.z*uEx,0.),cameraPosition), gr=1.+.7*smoothstep(1.5,9.,di); float c=cos(iD.z), s=sin(iD.z); vec2 q=position.xz*iD.xy; vL=vec3(position.x*iD.x,position.y>.99?iD.w+(position.y-1.)*min(iD.y*.32,6.):position.y*iD.w-(position.y<.01?9.:0.),position.z*iD.y); q=vec2(q.x*c-q.y*s,q.x*s+q.y*c)*.001*gr;
      vec3 b0=w0.xyz+vec3(0.,iP.z*uEx,0.); vW=b0+vec3(q.x,HT(vL.y)*gr,q.y);
#ifdef OMBRE
      vW=b0+coucher(vec3(q.x,HT(max(vL.y,0.))*gr,q.y),iG*uEx*1000.); vW.y-=courbe(vW.xz); gl_Position=poser(vW); return;
#endif
      vW.y-=courbe(vW.xz); vD=iD; vS=iS.x; vT=iS.y; vSn=neigeSol(w0.xz,iP.z); gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`; mats.batiO = mat(vsB, FOMBRE(['5.', '8.']), MINI); mats.bati = mat(vsB,
  `in vec3 vW,vL; in vec4 vD; in float vSn,vS,vT; out vec4 o; float h1(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
    void main(){ vec3 n=plat(vW); float sh=ombre(vW), di=distance(vW,cameraPosition); vec3 V=normalize(vW-cameraPosition), c; float toit=smoothstep(.45,.6,n.y);
      vec3 bois=mix(vec3(.085,.048,.026),vec3(.17,.10,.055),vS), mur=vT>.5?mix(vec3(.30,.27,.23),mix(vec3(.16,.10,.065),vec3(.36,.35,.33),step(.62,vS)),step(.35,vS)):mix(bois,vec3(.42,.39,.34),smoothstep(2.6,3.0,3.2-vL.y)*step(vL.y,3.2));
      float u=abs(n.x*cos(vD.z)+n.z*sin(vD.z))>.7?vL.z:vL.x; vec2 cel=vec2(u/3.1+vS*7.,vL.y/2.8), f=fract(cel), k=floor(cel); float net=1.-smoothstep(.25,1.1,max(fwidth(cel.x),fwidth(cel.y))); float fe=smoothstep(.20,.27,f.x)*(1.-smoothstep(.73,.80,f.x))*smoothstep(.24,.30,f.y)*(1.-smoothstep(.76,.82,f.y))*step(0.,vL.y)*step(vL.y,vD.w-.4)*(1.-toit); fe=mix(.30*step(0.,vL.y)*(1.-toit),fe,net);
      if(vT>.5){ float bal=smoothstep(.0,.05,f.y)*(1.-smoothstep(.10,.16,f.y)); mur=mix(mur,mur*.55,bal*net*(1.-toit)); }
      vec3 al=mix(mur,vec3(.035,.045,.06),fe*.85); al=mix(al,mix(vec3(.075,.06,.05),vec3(.80,.85,.91),vSn),toit); al*=mix(.62,1.,smoothstep(-1.,4.,vL.y)); c=lum(al,n,sh);
      float al2=step(h1(k+floor(vS*91.)),.46); c+=fe*al2*uNuit*mix(vec3(2.6,1.35,.45),vec3(2.4,1.9,1.2),h1(k.yx))*mix(.55,1.,net); c=brume(c,V,di,1500.); o=sortie(c,1.); }`);
  mats.tours = mat(`in vec4 iP; in vec2 iA; out vec3 vW; void main(){ vec4 w=modelMatrix*vec4(iP.x,0.,iP.y,1.); float di=distance(w.xyz+vec3(0.,iP.z*uEx,0.),cameraPosition), g=di>5.5?0.:1.+.6*smoothstep(.6,3.5,di); float c=cos(iA.x), s=sin(iA.x); vec3 p=position; vec2 q=p.y>.93?vec2(p.x,p.z*iA.y):p.xz; q=vec2(q.x*c-q.y*s,q.x*s+q.y*c)*.001*g; vW=w.xyz+vec3(q.x,iP.z*uEx+HT(p.y*iP.w-(p.y<.01?5.:0.)),q.y); vW.y-=courbe(vW.xz); gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`,
    `in vec3 vW; out vec4 o; void main(){ vec3 n=plat(vW), V=normalize(vW-cameraPosition); o=sortie(brume(lum(vec3(.17,.19,.20),n,ombre(vW)),V,distance(vW,cameraPosition),1800.),1.); }`);
  mats.cables = mat(`in vec4 aQ; out vec3 vW; out float vD; void main(){ vec4 w=modelMatrix*vec4(position.x,0.,position.y,1.); vW=w.xyz+vec3(0.,aQ.x*uEx+HT(aQ.y),0.); vW.y-=courbe(vW.xz); vD=distance(vW,cameraPosition); gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`,
    `in vec3 vW; in float vD; out vec4 o; void main(){ float a=.92*(1.-smoothstep(2.,7.,vD)); if(a<.03) discard; vec3 c=brume(vec3(.035,.04,.05)*(uSkyC+uSunC*.3),normalize(vW-cameraPosition),vD,1800.); o=sortie(c,a); }`, { transparent: true, depthWrite: false });
  const vsP = `in vec4 iP; in vec4 iA; in vec2 iG; in float aT; out vec3 vW; out float vT,vY,vK; flat out vec3 vC,vC2; void main(){ gl_Position=vec4(2.,2.,2.,1.); if(iA.w<.5) return;
#ifdef OMBRE
      if(iA.w<1.5) return;
#endif
      vec4 w=modelMatrix*vec4(iP.x,0.,iP.y,1.); float di=distance(w.xyz+vec3(0.,iP.z*uEx,0.),cameraPosition), g=clamp(di*1.5,1.,2.8)*(1.-smoothstep(4.2,5.,di)); if(g<.05) return; float c=cos(iA.x), s=sin(iA.x); vec3 p=position; if(iA.w>1.5){ float a=iA.y*smoothstep(.0,.5,p.y+.35), u=cos(a), v=sin(a); p.yz=vec2(p.y*u-p.z*v,p.y*v+p.z*u); } else p.z*=iA.y; vec2 q=vec2(p.x*c-p.z*s,p.x*s+p.z*c)*.001*g; vW=w.xyz+vec3(q.x,iP.z*uEx+HT(iP.w)+p.y*(iA.w>1.5?mix(uEx,.001,.45):.001)*g,q.y);
#ifdef OMBRE
      { vec3 b=w.xyz+vec3(0.,iP.z*uEx,0.); vW=b+coucher(vW-b,iG*uEx*1000.); vW.y-=courbe(vW.xz); gl_Position=poser(vW); return; }
#endif
      vW.y-=courbe(vW.xz); vT=aT; vY=position.y; vK=iA.w;
      float h=iA.z; vC=h<.2?vec3(.75,.05,.06):h<.4?vec3(.04,.22,.62):h<.6?vec3(.85,.48,.03):h<.8?vec3(.05,.42,.30):h<1.5?vec3(.60,.62,.66):vec3(1.,.62,.0); float k=fract(h*7.3); vC2=k<.4?vec3(.70,.72,.75):k<.7?vec3(.04,.045,.055):vC.zxy; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`; mats.porteurs = mat(vsP,
    `uniform float uSous; in vec3 vW; in float vT,vY,vK; flat in vec3 vC,vC2; out vec4 o; void main(){ vec3 n=plat(vW), V=normalize(vW-cameraPosition), al=vT<.5?vC:vT<1.5?(vK>1.5?vec3(.028,.034,.055):vec3(.05,.055,.065)):vT<2.5?vec3(.03,.045,.06):vT<3.5?vec3(.55,.42,.32):vC2; vec3 c=lum(al,n,ombre(vW)); if(vK>2.5) c=mix(c,al*(vec3(1.,.8,.55)*(.12+.55*max(n.y,0.))),uSous); if(vT>1.5&&vT<2.5) c+=uHor*(vK>1.5?.30*max(0.,-dot(n,V)):.18)+(vK<1.5?uNuit*vec3(1.2,.8,.4):vec3(0.)); o=sortie(brume(c,V,distance(vW,cameraPosition),1800.),1.); }`);
  mats.porteursO = mat(vsP, FOMBRE(['.5', '.9']), MINI);
  mats.jalons = mat(`in vec4 iP; in vec2 iA; in float aT; out vec3 vW; out float vY,vT; flat out float vK,vO; void main(){ vec4 w=modelMatrix*vec4(iP.x,0.,iP.y,1.); float di=distance(w.xyz+vec3(0.,iP.z*uEx,0.),cameraPosition), g=1.+2.2*smoothstep(.05,.5,di); vT=aT; gl_Position=vec4(2.,2.,2.,1.); if(aT>.5&&iA.y<1.5||di>1.4) return; vec3 p=position; float a=atan(cameraPosition.x-w.x,cameraPosition.z-w.z); if(aT>.5) p=vec3(p.x*cos(a),p.y,-p.x*sin(a)); vW=w.xyz+vec3(p.x*.001*g,iP.z*uEx+p.y*.0014*g,p.z*.001*g); vW.y-=courbe(vW.xz); vY=position.y; vK=iA.x; vO=iA.y; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`,
    `in vec3 vW; in float vY,vT; flat in float vK,vO; out vec4 o; void main(){ vec3 al=vK<.5?vec3(.02,.42,.10):vK<1.5?vec3(.02,.13,.72):vK<2.5?vec3(.72,.015,.025):vec3(.02,.02,.025); if(vT<.5&&vO>.5&&vO<1.5&&vY>1.45) al=vec3(1.,.30,.01); vec3 V=normalize(vW-cameraPosition); vec3 c=al*(uSunC*.42*ombre(vW)+uSkyC*.9)+al*uNuit*.25; o=sortie(brume(c,V,distance(vW,cameraPosition),1800.),1.); }`);
  return mats;
}

// ───────────────────────── lecture
M.decorCharger = async function (L) {
  DEC.voulu = L.id; let b, im; try { const [r, f] = await Promise.all([fetch(`decor/${L.id}.bin`), fetch(`decor/${L.id}.webp`)]); if (!r.ok || !f.ok) throw new Error('décor absent'); b = await r.arrayBuffer(); const bl = await f.blob(); im = await createImageBitmap(bl); if (im.width > 4096 || MOBILE && im.width > 2048) im = await createImageBitmap(im, { resizeWidth: MOBILE ? 2048 : 4096, resizeHeight: Math.round(im.height * (MOBILE ? 2048 : 4096) / im.width), resizeQuality: 'medium' }); } catch (e) { DEC.sans = (DEC.sans || new Set()).add(L.id); console.info('Décor indisponible', L.id, e.message); return; }
  if (DEC.voulu !== L.id) return; vider();
  const t = new THREE.Texture(im); t.format = THREE.RedFormat; t.flipY = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.colorSpace = THREE.NoColorSpace; t.needsUpdate = true; if (DEC.tex) DEC.tex.dispose(); DEC.tex = t;
  const d = new DataView(b); if (d.getUint32(0) !== 0x44454331) return; const u16 = o => d.getUint16(o, true), x0 = u16(4), y0 = u16(6), x1 = u16(8), y1 = u16(10), n = [12, 14, 16, 18].map(u16); let o = 20; const org = [wx(x0), wz(y0)], q = v => v / 32; // décalages en pixels de carte depuis le coin
  U.uFd.value = t; U.uFdR.value.set(x0, y0, x1 - x0, y1 - y0); U.uFdOn.value = 1; Object.assign(DEC, { id: L.id, fr: L.fr, x0, y0, x1, y1, org });
  const B = []; for (let i = 0; i < n[0]; i++, o += 8) { const f = d.getUint8(o + 7); B.push([q(u16(o)), q(u16(o + 2)), d.getUint8(o + 4), d.getUint8(o + 5), d.getUint8(o + 6) / 255 * Math.PI, (f & 127) / 1.5, f >> 7]); }
  const suite = k => { const P = []; for (let i = 0; i < k; i++, o += 4) P.push([q(u16(o)), q(u16(o + 2))]); return P; }, R = [], A = [], V = [];
  for (let i = 0; i < n[1]; i++) { const k = d.getUint8(o), occ = d.getUint8(o + 1), m = u16(o + 2); o += 4; const P = suite(m), f = new Uint8Array(b, o, m); o += m; if (m > 1) R.push({ k, occ, P, f }); }
  for (let i = 0; i < n[2]; i++) { const m = u16(o); o += 2; A.push(suite(m).map(p => [p[0] + x0, p[1] + y0])); } for (let i = 0; i < n[3]; i++) { const k = d.getUint8(o), m = u16(o + 1); o += 3; V.push({ k, P: suite(m).map(p => [p[0] + x0, p[1] + y0]) }); }
  DEC.aires = A; DEC.voies = V; if (window.Path2D && A.length) { DEC.chemin = new Path2D(); for (const r of A) { r.forEach((p, i) => i ? DEC.chemin.lineTo(p[0], p[1]) : DEC.chemin.moveTo(p[0], p[1])); DEC.chemin.closePath(); } } else DEC.chemin = null;
  batir(B); equiper(R); DEC.vu = -1; M.damageOublie(); M.force = 1; M.dirty = true;
};
function batir(B) {
  if (!B.length) return; const m = matieres().bati; DEC.bati = [];
  for (const g of [0, 1]) { const L = B.filter(b => b[6] === g); if (!L.length) continue; const P = [], I = []; // murs, puis toit : à deux pans pour les chalets, plat pour les immeubles
    for (const [x, z] of [[-.5, -.5], [.5, -.5], [.5, .5], [-.5, .5]]) P.push(x, 0, z, x, .995, z); for (let k = 0; k < 4; k++) { const a = k * 2, c = (k + 1) % 4 * 2; I.push(a, a + 1, c, c, a + 1, c + 1); }
    const e = P.length / 3; if (g) { P.push(-.51, 1.0, -.52, .51, 1.0, -.52, .51, 1.0, .52, -.51, 1.0, .52); I.push(e, e + 2, e + 1, e, e + 3, e + 2); } else { P.push(-.56, .93, -.62, .56, .93, -.62, .56, .93, .62, -.56, .93, .62, -.56, 2, 0, .56, 2, 0); I.push(e, e + 4, e + 5, e, e + 5, e + 1, e + 3, e + 5, e + 4, e + 3, e + 2, e + 5); P.push(-.5, .99, -.5, -.5, .99, .5, -.5, 1.86, 0, .5, .99, -.5, .5, .99, .5, .5, 1.86, 0); I.push(e + 6, e + 7, e + 8, e + 9, e + 11, e + 10); }
    const G = new THREE.InstancedBufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); G.setIndex(I); const p = new Float32Array(L.length * 3), D = new Float32Array(L.length * 4), Q = new Float32Array(L.length * 2);
    L.forEach((b, i) => { p.set([b[0] * S, b[1] * S, 0], i * 3); D.set([Math.max(b[2], b[3]), Math.min(b[2], b[3]), b[4] + (b[3] > b[2] ? Math.PI / 2 : 0), b[5]], i * 4); Q.set([(i * 7919 % 997) / 997, g], i * 2); }); const a = inst(G, 'iP', p, 3, 1), pt = new Float32Array(L.length * 2), E = inst(G, 'iG', pt, 2, 1); inst(G, 'iD', D, 4); inst(G, 'iS', Q, 2); G.instanceCount = L.length; poser(G, m, DEC.org); ombrer(G, matieres().batiO, DEC.org); DEC.bati.push({ a, p, L, e: pt, E });
  }
}
// [hauteur des pylônes, écart des câbles, pas des pylônes si inconnus, pas des véhicules] en mètres : télécabine, téléphérique, télésiège, téléski
const LIFTS = [[14, 4.6, 130, 72], [26, 9, 900, 0], [10.5, 4.4, 95, 30], [6.5, 2.2, 75, 26]];
function equiper(R) {
  const T = []; DEC.remontees = [];
  for (const r of R) { const [H, e, pas] = LIFTS[r.k], P = r.P.map(p => [p[0] * S, p[1] * S]), l = [0]; for (let i = 1; i < P.length; i++) l.push(l[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]) * 1000); const N = l.at(-1); if (N < 60) continue;
    const en = s => { let i = 1; while (i < l.length - 1 && l[i] < s) i++; const t = (s - l[i - 1]) / (l[i] - l[i - 1] || 1); return [mix(P[i - 1][0], P[i][0], t), mix(P[i - 1][1], P[i][1], t)]; };
    let s = r.f.some((v, i) => v && i && i < P.length - 1) ? l.filter((_, i) => i && i < P.length - 1 && r.f[i]) : []; if (!s.length) { const n = Math.max(1, Math.round(N / pas)); s = Array.from({ length: n - 1 }, (_, i) => (i + 1) / n * N); }
    const Q = [0, ...s, N].map((v, i, a) => { const [x, z] = en(v), b = i === 0 || i === a.length - 1; return { s: v, x, z, g: 0, h: b ? r.k === 3 ? 3 : 5.5 : H, bout: b }; }), an = Math.atan2(P.at(-1)[1] - P[0][1], P.at(-1)[0] - P[0][0]); const L = { k: r.k, occ: r.occ, Q, N, e, ux: -Math.sin(an), uz: Math.cos(an), an, x: P[P.length >> 1][0], z: P[P.length >> 1][1], v: [6, 9, r.occ >= 6 ? 5 : 3, 3][r.k] }; DEC.remontees.push(L); for (const q of Q) T.push({ L, q }); }
  if (!T.length) return; const m = matieres();
  { const g = pieces([]), P = [], I = []; for (let k = 0; k < 6; k++) { const a = k * 1.0472; P.push(Math.cos(a) * .55, 0, Math.sin(a) * .55, Math.cos(a) * .34, .92, Math.sin(a) * .34); const b = k * 2, c = (k + 1) % 6 * 2; I.push(b, b + 1, c, c, b + 1, c + 1); } const e = P.length / 3; for (const [x, y, z] of [[-.3, .94, -.5], [.3, .94, -.5], [.3, 1, -.5], [-.3, 1, -.5], [-.3, .94, .5], [.3, .94, .5], [.3, 1, .5], [-.3, 1, .5]]) P.push(x, y, z); I.push(...[0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6, 0, 4, 5, 0, 5, 1, 3, 2, 6, 3, 6, 7, 1, 5, 6, 1, 6, 2, 0, 3, 7, 0, 7, 4].map(v => v + e)); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.deleteAttribute('aT'); g.setIndex(I);
    const p = new Float32Array(T.length * 4), a = new Float32Array(T.length * 2); T.forEach((t, i) => { p.set([t.q.x, t.q.z, 0, t.q.h + .3], i * 4); a.set([t.L.an, t.L.e + 1.2], i * 2); }); const A = inst(g, 'iP', p, 4, 1); inst(g, 'iA', a, 2); g.instanceCount = T.length; poser(g, m.tours, DEC.org); DEC.tours = { A, p, T }; }
  { let n = 0; for (const L of DEC.remontees) n += (L.Q.length - 1) * 5 * 2; const g = new THREE.BufferGeometry(), P = new Float32Array(n * 2 * 3), Q = new Float32Array(n * 2 * 4); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); const aq = new THREE.BufferAttribute(Q, 4); g.setAttribute('aQ', aq); let i = 0;
    for (const L of DEC.remontees) for (const c of [-1, 1]) for (let j = 1; j < L.Q.length; j++) for (let k = 0; k < 5; k++) for (const t of [k / 5, (k + 1) / 5]) { const a = L.Q[j - 1], b = L.Q[j], f = c * L.e / 2000; P[i * 3] = mix(a.x, b.x, t) + L.ux * f; P[i * 3 + 1] = mix(a.z, b.z, t) + L.uz * f; i++; }
    const x = new THREE.LineSegments(g, m.cables); x.frustumCulled = false; x.matrixAutoUpdate = false; x.org = DEC.org; x.renderOrder = 4.5; M.mobiles.push(x); M.scene.add(x); DEC.objets.push(x); DEC.cables = { aq, Q }; }
  { const siege = [[0, -1.15, 0, .08, 2.3, .08, 1], [0, -2.35, 0, .55, .12, 1, 0], [-.26, -2.0, 0, .08, .62, 1, 1], [.02, -2.15, 0, .30, .5, .72, 3]], cabine = [[0, -.7, 0, .12, 1.4, .12, 1], [0, -2.55, 0, 2.1, 2.3, 2.1, 0], [0, -2.25, 0, 2.16, 1.05, 2.16, 2], [0, -1.36, 0, 2.2, .12, 2.2, 1]];
    DEC.porteurs = [siege, cabine, SKIEUR].map((L, i) => { const g = i === 2 ? volumes(L) : pieces(L), n = [MOBILE ? 500 : 1800, MOBILE ? 160 : 600, MOBILE ? 90 : 320][i], p = new Float32Array(n * 4), a = new Float32Array(n * 4), P = inst(g, 'iP', p, 4, 1), A = inst(g, 'iA', a, 4, 1), e = new Float32Array(n * 2), E = inst(g, 'iG', e, 2, 1); g.instanceCount = 0; const x = poser(g, m.porteurs, DEC.org); return { g, n, p, a, e, P, A, E, x, o: i === 2 ? ombrer(g, m.porteursO, DEC.org) : null }; }); }
}
// altitudes du sol sous chaque objet, relues quand un relief plus fin arrive
function caler() {
  const h = (x, z) => M.sol(DEC.x0 + x / S, DEC.y0 + z / S);
  if (DEC.bati) for (const b of DEC.bati) { for (let i = 0; i < b.L.length; i++) { const x = b.p[i * 3], z = b.p[i * 3 + 1], q = pente(DEC.x0 + x / S, DEC.y0 + z / S, .7); b.p[i * 3 + 2] = h(x, z); b.e[i * 2] = q[0]; b.e[i * 2 + 1] = q[1]; } b.a.needsUpdate = b.E.needsUpdate = true; }
  if (DEC.tours) { const { A, p, T } = DEC.tours; T.forEach((t, i) => { p[i * 4 + 2] = t.q.g = h(t.q.x, t.q.z); }); A.needsUpdate = true; const { aq, Q } = DEC.cables; let i = 0; for (const L of DEC.remontees) for (let c = 0; c < 2; c++) for (let j = 1; j < L.Q.length; j++) { const a = L.Q[j - 1], b = L.Q[j], f = Math.min(9, (b.s - a.s) * .028); for (let k = 0; k < 5; k++) for (const t of [k / 5, (k + 1) / 5]) { Q[i * 4] = mix(a.g, b.g, t); Q[i * 4 + 1] = mix(a.h, b.h, t) - f * 4 * t * (1 - t); i++; } } aq.needsUpdate = true; }
  if (DEC.jalons) { const { A, p, n } = DEC.jalons; for (let i = 0; i < n; i++) p[i * 4 + 2] = h(p[i * 4], p[i * 4 + 1]); A.needsUpdate = true; }
}
// cabines, sièges et skieurs : seulement autour de la caméra, arrêtés la nuit
const pente = (x, y, r = .2) => { const k = 1 / (2 * r * KM); return [(M.sol(x + r, y) - M.sol(x - r, y)) * k, (M.sol(x, y + r) - M.sol(x, y - r)) * k]; }; // m par m, vers l'est et le sud
function circuler() {
  if (!DEC.porteurs) return; const c = M.cam.position, cx = c.x - DEC.org[0], cz = c.z - DEC.org[1], K = [0, 0, 0], jour = M.heure > 8.6 && M.heure < 17, T = DEC.t, lim = 4.6;
  const met = (i, x, z, g, h, an, l, t, w = 1) => { const q = DEC.porteurs[i]; if (K[i] >= q.n) return; const o = K[i]++ * 4; q.p[o] = x; q.p[o + 1] = z; q.p[o + 2] = g; q.p[o + 3] = h; q.a[o] = an; q.a[o + 1] = l; q.a[o + 2] = t; q.a[o + 3] = w; if (w === 2) { const e = pente(DEC.x0 + x / S, DEC.y0 + z / S); q.e[o / 2] = e[0]; q.e[o / 2 + 1] = e[1]; } };
  if (c.y < 14 && M.lifts) for (const L of DEC.remontees) { if (Math.hypot(L.x - cx, L.z - cz) > lim + L.N / 2000 || L.k === 3) continue; const pas = LIFTS[L.k][3], Q = L.Q;
    for (const s of [1, -1]) { const off = s * L.e / 2000, n = pas ? Math.floor(L.N / pas) : 1; let j = 1; for (let i = 0; i < n; i++) { let v = pas ? ((i + (T * L.v / pas) % 1) * pas) : (.5 - .5 * Math.cos(T * L.v / L.N * Math.PI) * s) * L.N; if (pas && s < 0) v = L.N - v; if (s < 0 && pas) { if (i === 0) j = Q.length - 1; while (j > 1 && Q[j - 1].s > v) j--; } else { if (!pas) j = 1; while (j < Q.length - 1 && Q[j].s < v) j++; } const a = Q[j - 1], b = Q[j], t = (v - a.s) / (b.s - a.s || 1), x = mix(a.x, b.x, t) + L.ux * off, z = mix(a.z, b.z, t) + L.uz * off; if (Math.abs(x - cx) > lim || Math.abs(z - cz) > lim) continue; const f = Math.min(9, (b.s - a.s) * .028) * 4 * t * (1 - t); met(L.k === 2 ? 0 : 1, x, z, mix(a.g, b.g, t), mix(a.h, b.h, t) - f, L.an + (s < 0 ? Math.PI : 0), L.k === 2 ? clamp((L.occ || 4) * .52, 1.1, 4) : L.k === 1 ? 2.2 : 1, (L.N * 13.7 % 1)); } } }
  if (jour && c.y < 9 && DEC.skieurs) for (const k of DEC.skieurs) { const s = (k.o + T * k.v) % k.T, p = surPiste(k, s / 1000), q = surPiste(k, Math.min(k.T, s + 12) / 1000), w = Math.sin(s / k.r) * k.l; const x = (p[0] - DEC.x0) * S, z = (p[1] - DEC.y0) * S; if (Math.abs(x - cx) > 2.2 || Math.abs(z - cz) > 2.2) continue; const an = Math.atan2(q[1] - p[1], q[0] - p[0]), X = x - Math.sin(an) * w / 1000, Z = z + Math.cos(an) * w / 1000; met(2, X, Z, M.sol(DEC.x0 + X / S, DEC.y0 + Z / S), 0, an + Math.atan(k.l / k.r * Math.cos(s / k.r)), -Math.min(.55, k.l / k.r ** 2 * k.v * k.v / 9.8) * Math.sin(s / k.r), k.c, 2); }
  DEC.porteurs.forEach((q, i) => { q.g.instanceCount = K[i]; q.x.visible = K[i] > 0; if (q.o) q.o.visible = q.x.visible && U.uPost.value > .5; if (K[i]) q.P.needsUpdate = q.A.needsUpdate = q.E.needsUpdate = true; }); return K[0] + K[1] + K[2] > 0;
}

// ───────────────────────── à chaque image
let tDec = 0; M.decor = function (dt) {
  if (M.anim !== false) DEC.t += dt; const c = M.cur, t = performance.now(), n = M.mode === 1 || M.mode === 2;
  if (t - tDec > 350) { tDec = t; const X = pxx(M.foc.x), Y = pxy(M.foc.z);
    if (c.d < 38 && !(M.fly && M.fly.b.d > 60)) { const L = DEC.liste.filter(l => X > l.x0 && X < l.x1 && Y > l.y0 && Y < l.y1 && !(DEC.sans && DEC.sans.has(l.id))); let b = L.find(l => l.id === U.uSel.value) || L.find(l => l.id === DEC.id); if (!b) { let m = 1e9; for (const l of L) { const q = Math.hypot(l.d.x - X, l.d.y - Y); if (q < m) { m = q; b = l; } } } if (b && b.id !== DEC.id && DEC.voulu !== b.id) M.decorCharger(b); }
    if (DEC.id >= 0 && DEC.vu !== M.verSol && c.d < 45) { DEC.vu = M.verSol; caler(); M.dirty = true; } }
  if (DEC.id < 0) return false; const pres = c.d < 45 && !n; for (const x of DEC.objets) x.visible = pres && (!x.ombre || c.d < 6 && U.uPost.value > .5); const v = pres && circuler(); if (DEC.jalons && DEC.jalons.x) DEC.jalons.x.visible = pres && (c.d < 2.6 || !!M.desc); return v;
};

// ───────────────────────── autour de soi : piste à sa vraie largeur, sens de damage, jalons, skieurs
const LARG = [30, 38, 36, 32, 16, 26]; let cvF = null, txF = null, zF = null; const TF = MOBILE ? 512 : 1024;
M.damageOublie = () => { zF = null; M.damageRefaire = true; };
M.damageFin = function () {
  const pr = M.desc || M.cur.d < 2.6; if (!pr || !M.morceaux.length) { U.uPfOn.value = 0; if (DEC.jalons) DEC.jalons.x.visible = false; return; }
  const l = 72, X = pxx(M.foc.x), Y = pxy(M.foc.z); if (zF && Math.hypot(X - zF.x, Y - zF.y) < l * .2 && zF.n === M.morceaux.length) { U.uPfOn.value = 1; return; }
  if (!cvF) { cvF = document.createElement('canvas'); cvF.width = cvF.height = TF; txF = new THREE.CanvasTexture(cvF); txF.flipY = false; txF.colorSpace = THREE.NoColorSpace; txF.generateMipmaps = true; txF.minFilter = THREE.LinearMipmapLinearFilter; txF.anisotropy = 4; U.uPf.value = txF; }
  const x0 = X - l / 2, y0 = Y - l / 2, k = TF / l, x = cvF.getContext('2d'), L = []; zF = { x: X, y: Y, n: M.morceaux.length };
  for (const m of M.morceaux) { const ox = m.cx * 2048, oy = m.cy * 2048; if (ox > x0 + l + 900 || ox + 2948 < x0 || oy > y0 + l + 900 || oy + 2948 < y0) continue; for (const f of m.F) { if (f.t > 5) continue; const P = []; let dd = 0; for (let i = 0; i < f.P.length; i += 3) { const p = [ox + f.P[i] / 8, oy + f.P[i + 1] / 8, f.P[i + 2]]; P.push(p); if (p[0] > x0 - 3 && p[0] < x0 + l + 3 && p[1] > y0 - 3 && p[1] < y0 + l + 3) dd++; } if (!dd && P.length > 1) { let q = false; for (let i = 1; i < P.length; i++) if (Math.max(P[i][0], P[i - 1][0]) > x0 && Math.min(P[i][0], P[i - 1][0]) < x0 + l && Math.max(P[i][1], P[i - 1][1]) > y0 && Math.min(P[i][1], P[i - 1][1]) < y0 + l) q = true; if (!q) continue; } const inv = P[0][2] < P.at(-1)[2], pousser = Q => { if (Q.length < 2) return; if (inv) Q.reverse(); L.push({ t: f.t, P: Q, d: f.d, L: f.L }); }; if (!f.ts) pousser(P); else { let Q = [P[0]]; for (let i = 1; i < P.length; i++) { if (f.ts[i - 1]) { pousser(Q); Q = [P[i]]; } else Q.push(P[i]); } pousser(Q); } } }
  x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = 'rgb(0,128,128)'; x.fillRect(0, 0, TF, TF); x.setTransform(k, 0, 0, k, -x0 * k, -y0 * k); x.lineCap = 'round'; x.lineJoin = 'round'; const ch = DEC.chemin, dans2 = p => ch && x.isPointInPath(ch, (p[0] - x0) * k, (p[1] - y0) * k);
  const trait = (o, w) => { for (let i = 1; i < o.P.length; i++) { const a = o.P[i - 1], b = o.P[i], an = Math.atan2(b[1] - a[1], b[0] - a[0]) * 2; x.strokeStyle = `rgb(255,${Math.round(127.5 + 127.5 * Math.cos(an))},${Math.round(127.5 + 127.5 * Math.sin(an))})`; x.lineWidth = w / KM; x.beginPath(); x.moveTo(a[0], a[1]); x.lineTo(b[0], b[1]); x.stroke(); } };
  for (const o of L) { let n = 0; for (const p of o.P) if (dans2(p)) n++; o.w = n > o.P.length * .55 ? 9 : LARG[o.t]; o.surf = o.w === 9; }
  if (ch) { x.save(); x.clip(ch); x.fillStyle = 'rgb(255,128,128)'; x.fill(ch); for (const o of L) if (o.surf) trait(o, 170); x.restore(); } for (const o of [...L].sort((a, b) => (b.t === 4) - (a.t === 4))) trait(o, o.w);
  txF.needsUpdate = true; U.uPfR.value.set(x0, y0, l, l); U.uPfOn.value = 1; if (DEC.id >= 0) baliser(L, x0, y0, l, x, k, dans2);
};
function baliser(L, x0, y0, l, x, k, dans2) { // jalons de part et d'autre, disque de couleur tous les 200 m environ ; en France, sommet orange du côté droit
  const D = x.getImageData(0, 0, TF, TF).data, sur = (a, b) => { const i = Math.round((a - x0) * k), j = Math.round((b - y0) * k); return i < 0 || j < 0 || i >= TF || j >= TF ? 255 : D[(j * TF + i) * 4]; }, P = [], A = [];
  for (const o of L) { if (o.t > 3) continue; let r = 22, nd = 0; for (let i = 1; i < o.P.length; i++) { const a = o.P[i - 1], b = o.P[i], n = Math.hypot(b[0] - a[0], b[1] - a[1]) * KM, ux = (b[0] - a[0]) / (n / KM || 1), uy = (b[1] - a[1]) / (n / KM || 1); while (r < n) { const px_ = a[0] + ux * r / KM, py_ = a[1] + uy * r / KM; for (const c of [1, -1]) { let w = 4, X, Y; for (; w < 85; w += 1.6) { X = px_ - uy * c * w / KM; Y = py_ + ux * c * w / KM; if (sur(X, Y) < 90) break; } if (w >= 85 || X < x0 || Y < y0 || X > x0 + l || Y > y0 + l) continue; P.push((X - DEC.x0) * S, (Y - DEC.y0) * S, 0, 0); A.push(o.t, c < 0 && nd % 6 === 0 ? 2 : c > 0 && DEC.fr ? 1 : 0); } nd++; r += 34; } r -= n; } } // c = 1 : côté droit en descendant
  if (!DEC.jalons) { const g = pieces([[0, .9, 0, .07, 1.9, .07, 0]]), p = [...g.attributes.position.array], t = [...g.attributes.aT.array], I = [...g.index.array], e = p.length / 3; p.push(0, 1.75, 0); t.push(1); for (let i = 0; i < 14; i++) { const a = i / 14 * 6.2832; p.push(Math.cos(a) * .42, 1.75 + Math.sin(a) * .42, 0); t.push(1); I.push(e, e + 1 + i, e + 1 + (i + 1) % 14); } g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('aT', new THREE.Float32BufferAttribute(t, 1)); g.setIndex(I); const N = 2400, q = new Float32Array(N * 4), z = new Float32Array(N * 2); DEC.jalons = { p: q, z, N, A: inst(g, 'iP', q, 4, 1), Z: inst(g, 'iA', z, 2, 1), g, x: poser(g, matieres().jalons, DEC.org), n: 0 }; }
  const J = DEC.jalons; J.n = Math.min(J.N, P.length / 4); J.p.set(P.slice(0, J.n * 4)); J.z.set(A.slice(0, J.n * 2)); J.A.needsUpdate = J.Z.needsUpdate = true; J.g.instanceCount = J.n; DEC.vu = -1;
  let g = 3; const al = () => (g = g * 16807 % 2147483647) / 2147483647; DEC.skieurs = []; for (const o of L) { if (o.t > 3 || o.L < .25) continue; const Pp = o.P.map(p => ({ px: p[0], py: p[1] })), Ls = [0]; for (let i = 1; i < Pp.length; i++) Ls.push(Ls[i - 1] + Math.hypot(Pp[i].px - Pp[i - 1].px, Pp[i].py - Pp[i - 1].py) * S); const T = Ls.at(-1) * 1000; for (let i = 0; i < Math.min(14, T / 170); i++) DEC.skieurs.push({ P: Pp, L: Ls, T, o: al() * T, v: 7 + al() * 8, r: 9 + al() * 8, l: (o.surf ? 14 : o.w * .32) * (.5 + al() * .5), c: al() }); }
}
