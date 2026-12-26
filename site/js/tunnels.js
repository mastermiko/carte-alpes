'use strict';
// Pistes et funiculaires sous la montagne : le tracé s'arrête aux entrées, la partie enterrée se lit en pointillés,
// et la descente passe dans un vrai tube percé dans le relief.
const TUN = M.tun = { L: [], vu: -1, act: null, prets: 0 }, LT = 4.2, HTU = 5.4; // demi-largeur, hauteur sous voûte (m)
M.tunnels = function (J) { // J : [[0 piste | 1 funiculaire, nom, [[x, y], ...]], ...] en pixels de carte
  TUN.L = []; for (const [k, n, P] of J) { const l = [0]; for (let i = 1; i < P.length; i++) l.push(l[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]) * KM); if (l.at(-1) < 14) continue; const X = P.map(p => p[0]), Y = P.map(p => p[1]); TUN.L.push({ k, n, P, l, T: l.at(-1), bb: [Math.min(...X) - 1, Math.min(...Y) - 1, Math.max(...X) + 1, Math.max(...Y) + 1], h: [0, 0], c: k ? 11 : 1, d: 1023, on: false }); }
  TUN.prets = 0; TUN.vu = -1; let n = 0; for (const t of TUN.L) { t.o = n; n += t.P.length - 1; } if (!n) return; const D = new Float32Array(n * 8);
  for (const t of TUN.L) for (let i = 1; i < t.P.length; i++) { const o = (t.o + i - 1) * 8; D.set([t.P[i - 1][0] * 8, t.P[i - 1][1] * 8, 0, t.l[i - 1], t.P[i][0] * 8, t.P[i][1] * 8, 0, 9216], o); }
  const m = maillage(D, n, 0, 0, 0); m.material = matiere(0, 2); m.renderOrder = 6; TUN.m = m; couper(); M.dirty = true;
};
// distance d'un point au tunnel, en mètres, et abscisse correspondante
function surTunnel(t, x, y) { let m = 1e9, s = 0; for (let i = 1; i < t.P.length; i++) { const a = t.P[i - 1], b = t.P[i], ux = b[0] - a[0], uy = b[1] - a[1], q = clamp(((x - a[0]) * ux + (y - a[1]) * uy) / (ux * ux + uy * uy || 1), 0, 1), d = Math.hypot(x - a[0] - ux * q, y - a[1] - uy * q) * KM; if (d < m) { m = d; s = mix(t.l[i - 1], t.l[i], q); } } return [m, s]; }
function enTunnel(t, s) { let i = 1; while (i < t.l.length - 1 && t.l[i] < s) i++; const q = (s - t.l[i - 1]) / (t.l[i] - t.l[i - 1] || 1); return [mix(t.P[i - 1][0], t.P[i][0], q), mix(t.P[i - 1][1], t.P[i][1], q)]; }
function couper() { // repère les segments enterrés dans les tracés posés sur le relief, et les efface
  for (; TUN.prets < M.morceaux.length; TUN.prets++) {
    const m = M.morceaux[TUN.prets], ox = m.cx * 2048, oy = m.cy * 2048, A = m.m.geometry.attributes.iA.data; let n = 0, base = 0;
    for (const f of m.F) { const k = f.P.length / 3, inv = f.t < 10 && f.P[2] < f.P[k * 3 - 1], X = i => ox + f.P[i * 3] / 8, Y = i => oy + f.P[i * 3 + 1] / 8;
      for (const t of TUN.L) { if (t.k !== (f.t >= 10 ? 1 : 0)) continue; let q = false; for (let i = 0; i < k && !q; i++) q = X(i) > t.bb[0] && X(i) < t.bb[2] && Y(i) > t.bb[1] && Y(i) < t.bb[3]; if (!q) continue;
        for (let i = 0; i < k - 1; i++) { const a = surTunnel(t, X(i), Y(i)), b = surTunnel(t, X(i + 1), Y(i + 1)), l = Math.hypot(X(i + 1) - X(i), Y(i + 1) - Y(i)) * KM; if (a[0] > 13 || b[0] > 13 || Math.abs(a[1] - b[1]) < l * .8) continue; (f.ts = f.ts || new Uint8Array(k - 1))[i] = 1; A.array[(base + (inv ? k - 2 - i : i)) * 8 + 7] = 9216; t.c = f.t; t.d = f.d < 0 ? 1023 : f.d; n++; } }
      base += k - 1; }
    if (n) { A.needsUpdate = true; M.damageRefaire = true; M.damageOublie && M.damageOublie(); }
  }
}
// ───────────────────────── tube et portails du tunnel le plus proche
function etendue(t) { // portion vraiment recouverte par la montagne, avec le relief chargé ; rien si elle n'existe pas
  const couvert = s => { const p = enTunnel(t, s); return M.sol(p[0], p[1]) - mix(t.h[0], t.h[1], s / t.T); }; let s0 = 0, s1 = t.T; while (s0 < t.T * .45 && couvert(s0) < 4.2) s0 += 1; while (s1 > t.T * .55 && couvert(s1) < 4.2) s1 -= 1; return s0 >= t.T * .45 || s1 <= t.T * .55 ? null : [s0, s1];
}
let matTu = null; function tube(t) {
  if (TUN.x) { M.scene.remove(TUN.x); TUN.x.geometry.dispose(); M.mobiles.splice(M.mobiles.indexOf(TUN.x), 1); TUN.x = null; } U.uTn.value = 0; TUN.act = t; if (!t) return;
  const hs = s => mix(t.h[0], t.h[1], s / t.T), et = etendue(t); if (!et) { TUN.act = t; return; } const [s0, s1] = et; // relief trop peu détaillé ici : pas de tube
  t.s0 = s0; t.s1 = s1; // le tube commence là où la montagne le recouvre ; avant, une tranchée à ciel ouvert
  const org = [wx(t.P[0][0]), wz(t.P[0][1])], n = Math.max(6, Math.min(160, Math.round((s1 - s0) / 4))), P = [], Q = [], N = [], I = [], C = []; // coupes : [x, y, altitude, normale à l'axe]
  const coupe = s => { const p = enTunnel(t, s), a = enTunnel(t, Math.max(0, s - 6)), b = enTunnel(t, Math.min(t.T, s + 6)), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return { s, x: p[0], y: p[1], h: hs(s), ux: (b[0] - a[0]) / l, uy: (b[1] - a[1]) / l }; }; for (let i = 0; i <= n; i++) C.push(coupe(mix(s0, s1, i / n)));
  const pt = (c, u, v, s, g, nu = 0, nv = 0) => { P.push((c.x - c.uy * u / KM) * S - (t.P[0][0] * S), (c.y + c.ux * u / KM) * S - (t.P[0][1] * S), s); Q.push(c.h, v, u, g); N.push(-c.uy * nu, nv, c.ux * nu); return P.length / 3 - 1; };
  const voute = [[LT, 0], [LT, .9], ...Array.from({ length: 13 }, (_, i) => { const a = i / 12 * Math.PI; return [Math.cos(a) * LT, 1.5 + Math.sin(a) * (HTU - 1.5)]; }), [-LT, .9], [-LT, 0]];
  const bande = (R, prec) => { if (prec) for (let k = 0; k < R.length - 1; k++) I.push(prec[k], R[k], prec[k + 1], prec[k + 1], R[k], R[k + 1]); return R; };
  let av = null; for (const c of C) av = bande(voute.map(([u, v]) => { const l = Math.hypot(u, v - 1.5) || 1; return pt(c, u, v, c.s, 0, -u / l, (1.5 - v) / l); }), av); // voûte
  av = null; for (const c of C) av = bande([-LT, 0, LT].map(u => pt(c, u, .05, c.s, 1, 0, 1)), av); // sol damé
  for (const [c, sg] of [[C[0], -1], [C[n], 1]]) { // portails : arc de béton, et tranchée jusqu'au terrain
    const d = k => ({ ...c, x: c.x + c.ux * sg * k / KM, y: c.y + c.uy * sg * k / KM }), e = 1.0, arc = voute.map(([u, v]) => [u * (1 + e / LT), v * (1 + e / HTU)]); const f = voute.map(([u, v]) => pt(d(1.6), u, v, -9, 2, 0, 0)), g = arc.map(([u, v]) => pt(d(1.6), u, v, -9, 2, 0, 0)), h = arc.map(([u, v]) => pt(d(-6), u, v, -9, 2, u / LT, v / HTU)), j = arc.map(([u, v]) => pt(d(1.6), u, v, -9, 2, u / LT, v / HTU)), i0 = voute.map(([u, v]) => pt(d(0), u, v, -9, 2, -u / LT, -v / HTU)); for (const q of [f, g]) for (const k of q) { N[k * 3] = c.ux * sg; N[k * 3 + 2] = c.uy * sg; } bande(g, f); bande(h, j); bande(f, i0);
    let p = null; const fin = sg < 0 ? 0 : t.T, m = Math.max(1, Math.round(Math.abs(c.s - fin) / 3)); if (Math.abs(c.s - fin) > .5) for (let k = 0; k <= m; k++) { const q = coupe(mix(c.s, fin, k / m)), z = u => Math.max(.04, (M.sol(q.x - q.uy * u / KM, q.y + q.ux * u / KM) - q.h) / U_HT() + .04), G = z(-LT - .3), D = z(LT + .3); p = bande([pt(q, -LT, G, -99, 3, .75, .45), pt(q, -LT, .03, -99, 3, .75, .55), pt(q, 0, .03, -99, 3, 0, 1), pt(q, LT, .03, -99, 3, -.75, .55), pt(q, LT, D, -99, 3, -.75, .45)], p); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aQ', new THREE.Float32BufferAttribute(Q, 4)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setIndex(I);
  matTu = matTu || mat(`in vec4 aQ; out vec3 vW,vN,vQ; out float vG; void main(){ vec4 w=modelMatrix*vec4(position.x,0.,position.y,1.); vW=w.xyz+vec3(0.,aQ.x*uEx+HT(aQ.y),0.); vW.y-=courbe(vW.xz); vN=normal; vQ=vec3(position.z,aQ.y,aQ.z); vG=aQ.w; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`,
    `uniform vec2 uTl; uniform sampler2D uBr; in vec3 vW,vN,vQ; in float vG; out vec4 o; void main(){ vec3 n=normalize(vN), V=normalize(vW-cameraPosition), c; float di=distance(vW,cameraPosition);
      if(vG<1.5){ float s=vQ.x, k=(fract(s/16.)-.5)*16., cr=smoothstep(3.6,5.1,vQ.y); // lampes au plafond tous les 16 m
        float net=1.-smoothstep(.3,1.2,fwidth(s)/.5), rib=.5+.5*sin(s*9.)*net; vec3 al=vG>.5?vec3(.62,.67,.74)*(.93+.07*sin(vQ.z*22.)*(1.-smoothstep(.3,1.2,fwidth(vQ.z)*7.))):mix(vec3(.15,.155,.16),vec3(.27,.27,.265),rib)*mix(.75,1.,smoothstep(0.,1.6,vQ.y));
        float d2=k*k+(5.1-vQ.y)*(5.1-vQ.y)+vQ.z*vQ.z; vec3 l=vec3(1.,.80,.55)*7.*(1./(3.+d2))+vec3(1.,.80,.55)*.05; float bout=min(s-uTl.x,uTl.y-s); l+=(uSkyC*1.1+uSunC*.12)*exp(-max(bout,0.)/9.); c=al*l; c+=vec3(3.4,2.7,1.9)*step(abs(k),.75)*step(5.22,vQ.y)*(1.-step(.5,vG)); c+=vec3(.9,.65,.05)*step(.5,vG)*0.; }
      else { float sh=ombre(vW); vec3 al=vG<2.5?mix(vec3(.30,.295,.28),vec3(.80,.85,.91),smoothstep(.72,.9,n.y)*step(4.,vQ.y)):vec3(.76,.81,.88); if(dot(n,V)>0.) n=-n; if(vG>2.5){ vec2 q=(vW.xz+uDec)*vec2(9.)+vQ.y*.13; float a=texture(uBr,q).r, b=texture(uBr,q+vec2(.02,0.)).r, d=texture(uBr,q+vec2(0.,.02)).r; n=normalize(n+vec3(a-b,0.,a-d)*3.); al*=.74+.28*a; } c=lum(al,n,sh); c=brume(c,V,di,2000.); }
      o=sortie(c,1.); }`);
  U.uTl.value.set(s0, s1); const x = new THREE.Mesh(g, matTu); x.frustumCulled = false; x.matrixAutoUpdate = false; x.org = org; x.renderOrder = .5; M.mobiles.push(x); M.scene.add(x); TUN.x = x; // le relief est percé le long de l'axe
  const V = t.P.length < 11 ? t.l : Array.from({ length: 10 }, (_, i) => i / 9 * t.T), pas = V.length - 1; V.forEach((v, i) => U.uTs.value[i].set(...enTunnel(t, v), hs(v), v)); U.uTn.value = pas + 1;
}
const U_HT = () => mix(1, .001 / U.uEx.value, .45); // mètres d'altitude pour un mètre d'objet
// ───────────────────────── à chaque image
const masque = (p, h) => { const c = M.cam.position, X = pxx(c.x), Y = pxy(c.z), y0 = c.y / U.uEx.value; for (let i = 1; i < 60; i++) { const t = i / 60; if (M.sol(mix(X, p[0], t), mix(Y, p[1], t)) > mix(y0, h, t) + 5) return true; } return false; }; // un autre relief cache-t-il cette entrée ?
let tTu = 0; M.tunnel = function () {
  if (!TUN.m) return; if (TUN.prets < M.morceaux.length) couper(); const T = performance.now(); if (T - tTu < 260 && !TUN.vite) return; tTu = T; TUN.vite = false;
  const X = pxx(M.foc.x), Y = pxy(M.foc.z), c = M.cur, pres = M.desc || c.d < 26, D = TUN.m.geometry.attributes.iA.data; let maj = false, b = null, m = M.desc ? 1500 : 2600; const sol = TUN.vu !== M.verSol; TUN.vu = M.verSol; TUN.m.visible = !!pres && !M.desc;
  for (const t of TUN.L) { const p = t.P[0], q = t.P.at(-1), d = Math.min(Math.hypot(p[0] - X, p[1] - Y), Math.hypot(q[0] - X, q[1] - Y)) * KM; let on = pres && d < 14000; if (on && (sol || !t.on)) { const h = [M.sol(p[0], p[1]), M.sol(q[0], q[1])]; if (Math.abs(h[0] - t.h[0]) + Math.abs(h[1] - t.h[1]) > .3) { t.h = h; maj = true; if (TUN.act === t) TUN.act = null; } }
    if (on && !M.desc) on = (t.k ? M.lifts : M.dif[Math.min(t.c, 5)]) && !(masque(p, t.h[0]) && masque(q, t.h[1])); // caché derrière un autre relief : pas de pointillés
    if (on !== t.on || maj && on) { t.on = on; for (let i = 1; i < t.P.length; i++) { const o = (t.o + i - 1) * 8; D.array[o + 2] = mix(t.h[0], t.h[1], t.l[i - 1] / t.T); D.array[o + 6] = mix(t.h[0], t.h[1], t.l[i] / t.T); D.array[o + 7] = on ? t.c * 1024 + t.d : 9216; } D.needsUpdate = true; M.dirty = true; }
    if (!t.k && d < m && (M.desc ? M.desc.tu.some(u => u.t === t) : c.d < 9)) { m = d; b = t; } }
  if (b !== TUN.act || b && (TUN.ex !== U.uEx.value || TUN.vt !== M.verSol)) { TUN.vt = M.verSol; TUN.ex = U.uEx.value; tube(b); M.dirty = true; }
};
// parcours de descente : portions souterraines, avec l'altitude du tunnel et non celle de la montagne
M.passages = function (D, de = 0) { D.tu = (D.tu || []).filter(u => u.b < de); for (const t of TUN.L) { if (t.k) continue; let a = null, b = null, s0 = 0, s1 = 0; for (let s = de; s <= D.T; s += .004) { const p = surPiste(D, s); if (p[0] < t.bb[0] || p[0] > t.bb[2] || p[1] < t.bb[1] || p[1] > t.bb[3]) continue; const [d, q] = surTunnel(t, p[0], p[1]); if (d > 13) continue; if (a === null) { a = s; s0 = q; } b = s; s1 = q; } if (a !== null && Math.abs(s1 - s0) > t.T * .6) { t.h = [M.sol(...t.P[0]), M.sol(...t.P.at(-1))]; D.tu.push({ a, b, t, s0, s1 }); } } };
const dessous = t => { if (t.vu !== M.verSol) { t.vu = M.verSol; t.h = [M.sol(...t.P[0]), M.sol(...t.P.at(-1))]; t.sous = !!etendue(t); } return t.sous; }; // la montagne passe-t-elle vraiment au-dessus, avec le relief chargé ?
M.sousTerre = function (D, s) { let k = 0; for (const u of D.tu || []) if (dessous(u.t)) k = Math.max(k, smooth(u.a - .03, u.a, s) * smooth(u.b + .02, u.b, s)); return k; };
M.solD = function (D, s, p, sol = M.sol) { for (const u of D.tu || []) if (s >= u.a && s <= u.b && dessous(u.t)) return mix(u.t.h[0], u.t.h[1], clamp(mix(u.s0, u.s1, (s - u.a) / (u.b - u.a || 1)) / u.t.T, 0, 1)); return sol(p[0], p[1]); };
