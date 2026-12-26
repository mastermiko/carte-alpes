'use strict';
// Réseau d'un domaine : où une piste en croise une autre, où part une remontée, et comment passer de l'une à l'autre sans arrêter la descente.
// Tout vient des tracés de la carte : aucune liaison n'est propre à une station.
const RES = { cle: '', F: [], R: [], C: new Map() }, CASE = 1.4, PASR = .012; // case de recherche : 37 m ; un repère tous les 12 m
const cleC = (x, y) => Math.floor(x / CASE) * 65536 + Math.floor(y / CASE), dist = (a, b, c, d) => Math.hypot(a - c, b - d) * KM;
const longueurs = P => { const l = [0]; for (let i = 1; i < P.length; i++) l.push(l[i - 1] + Math.hypot(P[i].px - P[i - 1].px, P[i].py - P[i - 1].py) * S); return l; };
function pointA(o, u) { let i = 1; while (i < o.l.length - 1 && o.l[i] < u) i++; const a = o.P[i - 1], b = o.P[i], t = clamp((u - o.l[i - 1]) / (o.l[i] - o.l[i - 1] || 1), 0, 1); return { px: mix(a.px, b.px, t), py: mix(a.py, b.py, t), h: mix(a.h, b.h, t) }; }
const depuis = (o, u) => [pointA(o, u), ...o.P.filter((_, i) => o.l[i] > u + .003)], jusque = (o, u) => [...o.P.filter((_, i) => o.l[i] < u - .003), pointA(o, u)];

function reseauDe(d, p) { // pistes orientées vers le bas, remontées vers le haut ; relu quand de nouveaux tracés arrivent
  const cle = [d, M.morceaux.length, d < 0 ? Math.round(p.px / 300) + ':' + Math.round(p.py / 300) : ''].join(); if (RES.cle === cle) return RES; Object.assign(RES, { cle, F: [], R: [], C: new Map() }); let src = 0;
  for (const m of M.morceaux) for (const f of m.F) {
    if (f.d !== d) continue; const P = []; for (let i = 0; i < f.P.length; i += 3) P.push({ px: m.cx * 2048 + f.P[i] / 8, py: m.cy * 2048 + f.P[i + 1] / 8, h: f.P[i + 2] }); if (P.length < 2 || d < 0 && Math.hypot(P[0].px - p.px, P[0].py - p.py) > 400) continue; src++;
    if (f.t < 10) { if (P[0].h < P.at(-1).h) P.reverse(); const pose = (P, inv) => { const l = longueurs(P); if (l.at(-1) > .02) RES.F.push({ n: f.n, t: Math.min(f.t, 5), P, l, T: l.at(-1), src, inv }); }; pose(P, false); if (P[0].h - P.at(-1).h < .03 * f.L * 1000) pose([...P].reverse(), true); } // presque plate : se prend dans les deux sens
    else { if (P[0].h > P.at(-1).h) P.reverse(); const sous = f.ts ? f.ts.reduce((a, b) => a + b, 0) / f.ts.length : 0, pose = (P, desc) => { const l = longueurs(P); if (l.at(-1) > .06) RES.R.push({ n: f.n, t: f.t, P, l, T: l.at(-1), src, desc, sous }); }; pose(P, false); if (f.t === 10 || f.t === 13) pose([...P].reverse(), true); }
  }
  RES.F.forEach((f, i) => { const n = Math.ceil(f.T / PASR); for (let k = 0; k <= n; k++) { const u = k / n * f.T, q = pointA(f, u), c = cleC(q.px, q.py); let L = RES.C.get(c); if (!L) RES.C.set(c, L = []); L.push([i, u, q.px, q.py]); } }); return RES;
}
function autour(x, y, r, f) { const n = Math.ceil(r / KM / CASE); for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) { const L = RES.C.get(cleC(x + a * CASE, y + b * CASE)); if (L) for (const [i, u, X, Y] of L) { const d = dist(X, Y, x, y); if (d <= r) f(i, u, d); } } }
const proches = (x, y, r) => { const V = new Map(); autour(x, y, r, (i, u, d) => { const v = V.get(i); if (!v || d < v.d) V.set(i, { i, u, d }); }); return [...V.values()]; };

function suite(i, u) { // la piste choisie jusqu'en bas : morceaux du même nom mis bout à bout ; une liaison sans nom continue si elle ne mène qu'à une piste
  let c = RES.F[i], n = c.n, vers = ''; const P = depuis(c, u), vus = new Set([c.src]); for (let k = 0; k < 14; k++) {
    const e = P.at(-1), V = proches(e.px, e.py, 45).map(v => ({ ...v, f: RES.F[v.i] })).filter(v => !vus.has(v.f.src) && v.f.T - v.u > .06); let L = c.n ? V.filter(v => v.f.n === c.n) : V; if (!c.n) { const N = new Set(L.map(v => v.f.n || v.f.src)); if (N.size !== 1) break; } if (!L.length) break;
    const v = L.sort((a, b) => b.f.T - b.u - a.f.T + a.u)[0]; P.push(...depuis(v.f, v.u)); vus.add(v.f.src); c = v.f; if (!n && c.n && !vers) vers = c.n; }
  return { P, n: n || (vers ? 'Liaison vers ' + vers : 'Piste sans nom') };
}

// ───────────────────────── possibilités le long d'un parcours
function habiller(D, o) { // nom, longueur, dénivelé et tracé d'une possibilité
  if (o.r) { o.P = [o.r.P[0]]; o.dz = Math.round(o.r.P.at(-1).h - o.r.P[0].h); o.n = o.r.n || ''; return o; } if (!o.q) { o.q = suite(o.i, o.u); o.lg = longueurs(o.q.P).at(-1); } o.T = o.lg; const q = o.q;
  if (q.n === D.nom && !D.mode) q.n = q.n.startsWith('Liaison') ? 'Autre l' + q.n.slice(1) : q.n === 'Piste sans nom' ? q.n : q.n + ', variante'; o.P = q.P; o.n = q.n; o.dz = Math.round(q.P.at(-1).h - q.P[0].h); return o;
}
const angle = (D, s, x, y) => { const a = surPiste(D, Math.max(0, s - .03)), b = surPiste(D, s), ux = b[0] - a[0], uy = b[1] - a[1], vx = x - b[0], vy = y - b[1]; return Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy); }; // positif : à droite
function croisements(D, de, bout) { // de : début de la recherche (km) ; bout : seulement l'arrivée. Rend des groupes { a, b, fin, L: [possibilités] }
  reseauDe(D.d, D.P[0]); const X = [], n = Math.max(1, Math.ceil((D.T - de) / .01)); for (let i = 0; i <= n; i++) { const s = Math.min(D.T, de + i * .01), p = surPiste(D, s); X.push([s, p[0], p[1]]); }
  const ecart = q => { let m = 1e9; for (const x of X) m = Math.min(m, dist(x[1], x[2], q.px, q.py)); return m; }, L = [], E = [], fin = X.at(-1);
  const piste = (O, i, u, s, d, mini) => { const f = RES.F[i]; if (f.T - u < .1 || !bout && ecart(pointA(f, Math.min(f.T, u + .09))) < mini) return; const q = pointA(f, Math.min(f.T, u + .06)), an = angle(D, s, q.px, q.py); if (O === L && Math.abs(an) > 2.5) return; O.push({ s, an, d, i, u, t: f.t, n: f.n, T: f.T - u }); };
  if (!bout) { const V = new Map(); for (const [s, x, y] of X) for (const v of proches(x, y, 28)) { let W = V.get(v.i); if (!W) V.set(v.i, W = []); W.push({ s, u: v.u, d: v.d }); }
    for (const [i, W] of V) { let I = []; const clore = () => { if (!I.length) return; const m = Math.max(10, Math.min(...I.map(w => w.d)) + 5), w = I.filter(w => w.d <= m).at(-1); I = []; if (w.s > de + .06 && w.s < D.T - .05) piste(L, i, w.u, w.s, w.d, 32); }; for (const w of W) { const z = I.at(-1); if (z && (w.s - z.s > .04 || Math.abs(w.u - z.u) > .07)) clore(); I.push(w); } clore(); } } // on quitte la piste là où les deux tracés se séparent
  for (const v of proches(fin[1], fin[2], 75)) piste(E, v.i, v.u, D.T, v.d, 25);
  const gare = (O, r, s, d) => { const q = r.P[0]; O.push({ s, an: angle(D, s, q.px, q.py), d, r, t: r.t, n: r.n || '', T: r.T }); }, loin = [], pied = []; for (const r of RES.R) { if (D.vient && r.src === D.vient.src || r.T < .12) continue; const q = r.P[0], d1 = dist(fin[1], fin[2], q.px, q.py); if (d1 < 90) { gare(E, r, D.T, d1); continue; } if (d1 < 170) loin.push([d1, r]); else if (d1 < 4000 && !r.desc) pied.push([d1, r]); if (bout) continue; let b = null, m = 70; for (const x of X) { const d = dist(x[1], x[2], q.px, q.py); if (d < m) { m = d; b = x; } } if (b && b[0] > de + .06) gare(L, r, b[0], m); }
  if (!E.length || !E.some(o => o.r) && !E.some(o => o.T > .3)) for (const [d, r] of loin.sort((a, b) => a[0] - b[0]).slice(0, 2)) gare(E, r, D.T, d); if (!E.length) for (const [d, r] of pied.sort((a, b) => a[0] - b[0]).slice(0, 2)) gare(E, r, D.T, d); // bout isolé : les remontées les plus proches, à pied ou en navette
  if (!E.length && D.vient) for (const r of RES.R) if (r.src === D.vient.src && dist(fin[1], fin[2], r.P[0].px, r.P[0].py) < 170) gare(E, r, D.T, 0); // rien d'autre ici : reprendre la même en sens inverse
  const bas = o => { if (!o.q) { o.q = suite(o.i, o.u); o.lg = longueurs(o.q.P).at(-1); } return o.lg; }, trier = (O, max) => { const N = new Map(); for (const o of O) { const c = (o.r ? 'r' : 'p') + (o.n || (o.r ? o.r.src : RES.F[o.i].src)) + (o.r && o.r.desc ? 'd' : ''), v = N.get(c); if (!v || (o.r ? o.d < v.d : bas(o) > bas(v) + .05)) N.set(c, o); } let P = [...N.values()].filter(o => !o.r).sort((a, b) => !!b.n - !!a.n || b.T - a.T), R = [...N.values()].filter(o => o.r).sort((a, b) => a.d - b.d); const r = Math.min(R.length, Math.max(2, max - P.length)); R = R.slice(0, r); P = P.slice(0, max - R.length); return [...P, ...R].sort((a, b) => a.an - b.an); };
  const G = []; for (const o of L.sort((a, b) => a.s - b.s)) { const g = G.at(-1); g && o.s - g.a < .07 ? g.L.push(o) : G.push({ a: o.s, L: [o] }); }
  for (const g of G) g.L = trier(g.L, 4); G.push({ a: D.T, fin: true, L: trier(E, 6) });
  for (const g of G) { g.b = Math.max(g.a, ...g.L.map(o => o.s)); g.id = Math.round(g.a * 1000) + ':' + g.L.length; for (const o of g.L) habiller(D, o); }
  return G;
}

// ───────────────────────── choisir, puis passer d'un tronçon au suivant
const poserParcours = (D, P, de = 0) => { D.P = P; D.L = longueurs(P); D.T = D.L.at(-1); M.passages(D, de); };
M.choisir = function (o) { // o : possibilité affichée ; null : rester sur la piste
  const D = M.desc; if (!D || D.fondu || o && o.s < D.s + .004 && !D.arret) return false; const B = D.base; if (B) { Object.assign(D, { P: B.P, L: B.L, T: B.T, tu: B.tu, nuls: B.nuls, base: null, s: Math.min(D.s, B.T) }); } D.choix = o; D.kc = null; M.dirty = true; if (!o) return true;
  if (D.arret) D.pause = false; if (D.mode) { if (D.arret) arriver(D); return true; } // en remontée : le choix attend l'arrivée
  if (o.r && o.d > 170) { if (D.arret) sauter(D, o); return true; }
  D.base = { P: D.P, L: D.L, T: D.T, tu: D.tu, nuls: D.nuls }; D.nuls = D.T - D.s < .05 ? [...D.nuls.filter(z => D.s - z < .2), D.T] : D.nuls.filter(z => D.s - z < .2); poserParcours(D, [...jusque({ P: D.P, l: D.L }, o.s), ...o.P], Math.max(0, o.s - .02)); D.arret = false; return true;
};
const troncon = (D, o) => { D.n++; Object.assign(D, { haut: false, nom: o.n, t: o.t, choix: null, base: null, kc: null }); if (M.surTroncon) M.surTroncon(D); if (D.gps) guideSuivant(D); };
function valider(D) { // le croisement est passé : la nouvelle piste devient le tronçon en cours
  const o = D.choix; D.bilan.km += o.s - D.a; D.bilan.dz += Math.max(0, pointA({ P: D.P, l: D.L }, D.a).h - pointA({ P: D.P, l: D.L }, o.s).h); D.a = o.s; if (o.r) { D.vers = o.r; D.cr = []; } else { D.vers = null; D.vient = null; D.nom = o.n; D.cr = croisements(D, D.a); } troncon(D, o);
}
const attendre = D => { D.tr = D.cp = null; D.debut = performance.now(); D.f0 = M.frame; D.voile = true; }, fondu = (D, f) => { D.vr = D.mode ? D.vr : 0; D.fondu = { t: 0, f }; M.dirty = true; }; // l'image s'efface, la suite se met en place, puis l'image revient quand le relief est là
const sauter = (D, o) => fondu(D, () => { if (!D.mode && !D.haut) { D.bilan.km += D.T - D.a; D.bilan.dz += Math.max(0, pointA({ P: D.P, l: D.L }, D.a).h - D.P.at(-1).h); } D.n++; monter(D, o.r); attendre(D); }); // trop loin pour y aller à ski
function arriver(D) { // bout du tronçon : remontée, piste choisie d'avance, ou arrêt
  if (D.choix && D.choix.r && D.choix.d > 170) { sauter(D, D.choix); return; }
  if (D.choix && D.base) { valider(D); if (D.s < D.T) return; } // gare à quelques mètres du bout de la piste
  if (D.vers) { const r = D.vers; D.bilan.km += D.T - D.a; D.a = D.T; r.t === 12 ? monter(D, r) : fondu(D, () => monter(D, r)); return; }
  if (D.mode) { D.mode === 1 ? deposer(D) : fondu(D, () => deposer(D)); return; }
  D.arret = true; D.vr = 0; D.kc = null; M.surDescente && M.surDescente(true);
}
function deposer(D) { // en haut : le skieur est sur la neige, au départ de la piste choisie ou de la plus proche, face à la pente
  const L = D.cr.at(-1).L, o = D.choix, ref = o && !o.r ? o : L.filter(q => !q.r).sort((a, b) => a.d - b.d)[0], fin = D.P.at(-1), av = pointA({ P: D.P, l: D.L }, Math.max(0, D.T - .03)), v = D.vient, sol = D.mode === 1, l = ref ? longueurs(ref.P) : null, q0 = ref ? ref.P[0] : fin, q1 = ref ? pointA({ P: ref.P, l }, Math.min(l.at(-1), .06)) : { px: 2 * fin.px - av.px, py: 2 * fin.py - av.py }, n = Math.hypot(q1.px - q0.px, q1.py - q0.py) || 1, k = .03 / S / n, P = [{ px: q0.px - (q1.px - q0.px) * k, py: q0.py - (q1.py - q0.py) * k, h: q0.h }, { ...q0 }];
  passer(D); if (!sol) D.tr = D.cp = null; Object.assign(D, { mode: 0, cable: null, vient: v, haut: true }); poserParcours(D, o ? [...P, ...(o.r ? o.P : o.P.slice(1))] : P); D.s = D.a = Math.min(.03, D.T); D.nuls = [D.s];
  if (o) { D.haut = false; D.vers = o.r || null; if (!o.r) D.vient = null; D.nom = o.n; D.cr = o.r ? [] : croisements(D, D.a); troncon(D, o); return; }
  D.cr = [{ a: D.T, b: D.T, fin: true, id: 'haut' + D.n, L: L.map(q => { q.s = D.T; const w = q.r ? q.P[0] : pointA({ P: q.P, l: longueurs(q.P) }, .06); q.an = angle(D, D.T, w.px, w.py); return q; }).sort((a, b) => a.an - b.an) }]; D.arret = true; D.kc = null; M.surDescente && M.surDescente(true);
}
const passer = D => { M.regardZero(D); D.tr = D.cp ? { t: 0, p: D.cp.clone(), q: D.cq.clone() } : null; Object.assign(D, { s: 0, a: 0, vr: 0, tu: [], nuls: [0], arret: false, h: null, az: null, hv: undefined, lat: undefined, ro: undefined, base: null, choix: null, vers: null, haut: false }); }; // la caméra glisse d'une vue à l'autre

// ───────────────────────── remontées : le skieur prend le siège ou la cabine que l'on voit déjà tourner
function cableDe(r) { // la remontée du décor dont les deux gares correspondent
  let b = null, m = 130; const A = r.P[0], B = r.P.at(-1); for (const L of DEC.remontees) { const p = q => [DEC.x0 + q.x / S, DEC.y0 + q.z / S], a = p(L.Q[0]), z = p(L.Q.at(-1)); for (const sens of [1, -1]) { const [u, v] = sens > 0 ? [a, z] : [z, a], d = Math.max(dist(u[0], u[1], A.px, A.py), dist(v[0], v[1], B.px, B.py)); if (d < m) { m = d; b = { L, sens, x0: DEC.x0, y0: DEC.y0 }; } } } return b;
}
function auCable(c, m) { // point du câble à m mètres du départ : [px, py, hauteur dans la scène, altitude du sol]
  const { L, sens } = c, ex = U.uEx.value, v = clamp(sens > 0 ? m : L.N - m, 0, L.N), Q = L.Q; let j = 1; while (j < Q.length - 1 && Q[j].s < v) j++; const a = Q[j - 1], b = Q[j], t = (v - a.s) / (b.s - a.s || 1), o = sens * L.e / 2000, f = Math.min(9, (b.s - a.s) * .028) * 4 * t * (1 - t), g = mix(a.g, b.g, t); return [c.x0 + (mix(a.x, b.x, t) + L.ux * o) / S, c.y0 + (mix(a.z, b.z, t) + L.uz * o) / S, g * ex + (mix(a.h, b.h, t) - f) * (ex * .55 + .00045), g];
}
M.genre = r => { const c = r.t === 10 && cableDe(r); return r.t !== 10 ? null : c ? ['Télécabine', 'Téléphérique'][c.L.k] : null; }; // cabines en ligne ou grande cabine en va-et-vient, d'après le décor
const REELLE = { 10: 6, 11: 4, 12: 3, 13: 8 }; // vitesse réelle approchée, en m/s
function monter(D, r) {
  passer(D); const c = r.t !== 13 ? cableDe(r) : null; let P = r.P; if (c) { const o = r.t === 12 ? c.sens * c.L.e / 2000 : 0; P = c.L.Q.map(q => ({ px: c.x0 + (q.x + c.L.ux * o) / S, py: c.y0 + (q.z + c.L.uz * o) / S, h: q.g })); if (c.sens < 0) P.reverse(); }
  Object.assign(D, { mode: r.t === 12 ? 1 : c ? 2 : 3, cable: c, vient: r, vm: c ? c.L.v : REELLE[r.t] }); poserParcours(D, P); D.nom = r.n || ''; D.t = r.t; D.vr = D.vm * D.vit;
  if (D.mode === 2) { const N = c.L.N, libre = m => { const p = auCable(c, m), q = auCable(c, Math.max(0, m - 9)); return !dansBati(p[0], p[1]) && !dansBati(q[0], q[1]); }; let a = 12, b = 8; while (a < Math.min(80, N * .3) && !libre(a)) a += 4; while (b < Math.min(80, N * .3) && !libre(N - b)) b += 4; poserParcours(D, jusque({ P: D.P, l: D.L }, (N - b) / 1000)); D.s = a / 1000; } // la vue commence hors du bâtiment de la gare, et s'arrête avant celui du haut
  D.tu = []; if (D.mode > 1) D.tr = D.cp = null;
  D.cr = croisements(D, 0, true); D.kc = null; if (M.surTroncon) M.surTroncon(D); if (D.gps) guideSuivant(D); if (r.sous > .3) M.passerMontee();
}
M.passerMontee = function () { const D = M.desc; if (!D || !D.mode) return; fondu(D, () => { deposer(D); attendre(D); }); };
const dansBati = (px, py) => { if (!DEC.bati) return false; const x = (px - DEC.x0) * KM, z = (py - DEC.y0) * KM; for (const B of DEC.bati) for (const b of B.L) { const dx = x - b[0] * KM, dz = z - b[1] * KM; if (Math.abs(dx) > 60 || Math.abs(dz) > 60) continue; const a = b[4] + (b[3] > b[2] ? Math.PI / 2 : 0), c = Math.cos(a), s = Math.sin(a); if (Math.abs(dx * c + dz * s) < Math.max(b[2], b[3]) / 2 + 1.5 && Math.abs(dz * c - dx * s) < Math.min(b[2], b[3]) / 2 + 1.5) return b[5] + 5; } return 0; }; // hauteur du bâtiment qui contient ce point, toit compris ; zéro à l'air libre
M.reprendre = function () { const D = M.desc; if (D.haut) { const r = D.vient; fondu(D, () => monter(D, r)); } else Object.assign(D, { arret: false, s: D.a, vr: 0, h: null, kc: null }); D.pause = false; }; // recommencer le tronçon
// phase des véhicules d'une remontée : libre, ou calée sur le skieur quand il est dessus. Une unité : un intervalle entre deux sièges, ou une traversée de téléphérique
M.phase = function (L, dt) { const D = M.desc, pas = LIFTS[L.k][3]; if (D && D.cable && D.mode && D.cable.L === L) { const m = D.s * 1000 + (D.mode === 1 ? 2.45 : 0); if (pas) L.w = Math.floor(m / pas); L.f = pas ? (m / pas % 1 + 1) % 1 : Math.acos(clamp(1 - 2 * m / L.N, -1, 1)) / Math.PI; } else L.f = pas ? (f => { if (f >= 1) L.w = (L.w || 0) + 1; return f % 1; })((L.f || 0) + dt * L.v / pas) : ((L.f || 0) + dt * L.v / L.N) % 2; return L.f; };
function vueCable(D, dt) { // caméra derrière le siège ou la cabine
  const c = D.cable, m = Math.max(0, D.s * 1000), cab = c.L.k < 2, pt = M.w < M.h, r = (cab ? 12 : 7.5) + (pt ? 2 : 0), p = auCable(c, m), a = auCable(c, m + 70), b = auCable(c, m - 25), n = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, pte = Math.atan2(a[2] - b[2], n * S), ux = (a[0] - b[0]) / n, uy = (a[1] - b[1]) / n, k = D.h === null ? 1 : 1 - Math.exp(-dt * 6), cote = cab ? 3 : 2; // l'écart mène la caméra à l'extérieur de la ligne
  const X = p[0] + (-ux * r - uy * cote) / KM, Y = p[1] + (-uy * r + ux * cote) / KM, h = Math.max(p[2] - (cab ? .0013 : .0011), M.solVu(X, Y) * U.uEx.value + .0018), pi = .02 + pte * .18; D.h = D.h === null ? h : D.h + (h - D.h) * k; D.hv = D.hv === undefined ? pi : D.hv + (pi - D.hv) * k * .5;
  const cap = Math.atan2(uy, ux) - Math.atan2(cote, r + (pt ? 3 : 26)); return { X: wx(X), Z: wz(Y), piv: [wx(p[0]), p[2] - .0022, wz(p[1])], y: Math.max(D.h, M.solVu(X, Y) * U.uEx.value + .0014), cap, pi: D.hv, e: [p[0], p[1]], g: p[3], ux, uy, fov: M.w < M.h ? 72 : 60, pente: (D.P.at(-1).h - D.P[0].h) / (D.T * 1000) * -100 };
}

// ───────────────────────── panneaux au bord de la piste
const PAN = { x: null, g: null }, PLANCHES = ['#0b7a3b', '#1257c4', '#c41420', '#15171d', '#a85400', '#566072'];
function panneau() {
  if (PAN.x) return PAN; const N = 7, P = [], Q = [], uv = [], I = []; for (let i = 0; i < N; i++) { const y = 3.5 - i * .92; for (const [x, z] of [[-1.9, y - .4], [1.9, y - .4], [1.9, y + .4], [-1.9, y + .4]]) { P.push(x, z, .06); Q.push(i); } uv.push(0, 1 - (i + 1) / 8, 1, 1 - (i + 1) / 8, 1, 1 - i / 8, 0, 1 - i / 8); const o = i * 4; I.push(o, o + 1, o + 2, o, o + 2, o + 3); }
  for (const x of [-1.1, 1.1]) { const o = P.length / 3; for (const [a, y] of [[x - .06, -1.5], [x + .06, -1.5], [x + .06, 4.05], [x - .06, 4.05]]) { P.push(a, y, 0); Q.push(-1); uv.push(0, 0); } I.push(o, o + 1, o + 2, o, o + 2, o + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aI', new THREE.Float32BufferAttribute(Q, 1)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(I); const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 1728; const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.NoColorSpace; t.anisotropy = 8; U.uPan = { value: t }; U.uPanP = { value: new THREE.Vector4() }; // sol, cap, nombre
  const m = mat(`uniform vec4 uPanP; in float aI; out vec2 vQ; out vec3 vW; out float vI; void main(){ gl_Position=vec4(2.,2.,2.,1.); if(aI>uPanP.w-.5) return; float c=cos(uPanP.y), s=sin(uPanP.y); vec4 w=modelMatrix*vec4(0.,0.,0.,1.); vW=w.xyz+vec3((-s*position.x-c*position.z)*.001,uPanP.x*uEx+HT(position.y+uPanP.z),(c*position.x-s*position.z)*.001); vW.y-=courbe(vW.xz); vQ=uv; vI=aI; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`,
    `uniform sampler2D uPan; in vec2 vQ; in vec3 vW; in float vI; out vec4 o; void main(){ vec4 t=vI<-.5?vec4(.42,.44,.47,1.):texture(uPan,vQ); if(t.a<.5) discard; vec3 al=pow(t.rgb,vec3(2.2)), V=normalize(vW-cameraPosition); vec3 c=al*(uSunC*.40*mix(.35,1.,ombre(vW))+uSkyC*1.05)+al*uNuit*.5; o=sortie(brume(c,V,distance(vW,cameraPosition),1800.),1.); }`);
  const x = new THREE.Mesh(g, m); x.frustumCulled = false; x.matrixAutoUpdate = false; x.renderOrder = 1.5; x.visible = false; x.org = [0, 0]; M.mobiles.push(x); M.scene.add(x); return Object.assign(PAN, { x, g, cv, t });
}
function peindre(L, D) { // une planche par direction : couleur de la piste, flèche, nom
  const { cv, t } = PAN, c = cv.getContext('2d'), H = cv.height / 8, W = cv.width, po = getComputedStyle(document.documentElement).getPropertyValue('--titre') || 'sans-serif'; c.clearRect(0, 0, W, cv.height);
  L.forEach((o, i) => { const y = i * H, r = o.r, f = r ? '#f4f6f9' : PLANCHES[o.t], e = r ? '#12223c' : '#fff', dir = Math.abs(o.an) < .32 ? 0 : o.an < 0 ? -1 : 1; c.fillStyle = f; c.beginPath(); c.roundRect(4, y + 6, W - 8, H - 12, 22); c.fill(); if (D.gps && o === D.gps.o) { c.fillStyle = '#ff2d8e'; c.beginPath(); c.roundRect(4, y + 6, W - 8, H - 12, 22); c.fill(); c.fillStyle = f; c.beginPath(); c.roundRect(30, y + 32, W - 60, H - 64, 8); c.fill(); } c.strokeStyle = e; c.lineWidth = 7; c.beginPath(); c.roundRect(17, y + 19, W - 34, H - 38, 13); c.stroke(); c.fillStyle = e; const x = dir < 0 ? 98 : W - 98, m = y + H / 2; c.beginPath(); if (dir) { c.moveTo(x + dir * 44, m); c.lineTo(x - dir * 30, m - 50); c.lineTo(x - dir * 30, m + 50); } else { c.moveTo(x, m - 46); c.lineTo(x + 50, m + 32); c.lineTo(x - 50, m + 32); } c.fill();
    if (r) { const q = dir < 0 ? W - 98 : 98; c.lineWidth = 9; c.beginPath(); c.moveTo(q - 46, m - 30); c.lineTo(q + 46, m - 54); c.moveTo(q, m - 42); c.lineTo(q, m + 12); c.stroke(); c.beginPath(); c.roundRect(q - 36, m + 8, 72, 40, 8); c.fill(); } // pictogramme de remontée
    const g = dir < 0 ? 172 : r ? 172 : 52, d = dir < 0 && !r ? W - 52 : W - 172; let k = 118; c.textBaseline = 'middle'; c.textAlign = dir < 0 ? 'left' : 'left'; do { c.font = `800 ${k}px ${po}`; k -= 6; } while (k > 44 && c.measureText(o.n || LIBRE(o)).width > d - g); c.fillText(o.n || LIBRE(o), g, m + 5, d - g); }); t.needsUpdate = true;
}
const LIBRE = o => ({ 10: 'Télécabine', 11: 'Télésiège', 12: 'Téléski', 13: 'Funiculaire' })[o.t] || 'Piste sans nom';
M.panneaux = function (D) { // prochain croisement à moins de 350 m
  const g = !D || D.mode > 1 ? null : D.cr.find(g => g.a + .013 > D.s && g.L.length), on = !!g && g.a - D.s < .35; if (!on) { if (PAN.x) PAN.x.visible = false; return; } const p = panneau(), c = [D.n, g.id, D.gps ? g.L.indexOf(D.gps.o) : -2].join();
  if (p.c !== c) { p.c = c; const L = [...g.L]; if (!g.fin) L.push({ n: D.nom, t: D.t, an: 0 }); L.sort((a, b) => a.an - b.an); p.L = L.slice(0, 7); peindre(p.L, D); const B = D.base || D, s = Math.max(D.a, g.a - .004), q = surPiste(B, s), a = surPiste(B, Math.max(0, s - .03)), l = Math.hypot(q[0] - a[0], q[1] - a[1]) || 1, ux = (q[0] - a[0]) / l, uy = (q[1] - a[1]) / l, k = (g.L.filter(o => o.an > 0).length * 2 >= g.L.length ? 1 : -1) * 10.5 / KM; const av = g.fin ? (M.w < M.h ? 21 : 11) / KM : 0; p.q = [q[0] - uy * k * (g.fin ? .62 : 1) + ux * av, q[1] + ux * k * (g.fin ? .62 : 1) + uy * av]; p.cap = Math.atan2(uy, ux); }
  p.x.org = [wx(p.q[0]), wz(p.q[1])]; U.uPanP.value.set(M.solVu(p.q[0], p.q[1]), p.cap, (p.L.length - 4) * .92 + .6, p.L.length); p.x.visible = true;
};
