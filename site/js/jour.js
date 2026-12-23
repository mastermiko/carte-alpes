'use strict';
// Données d'un jour : stations de mesure, bulletins des stations de ski, risque d'avalanche, versants nord et sud.
// Une fiche par date : data/jours/AAAA-MM-JJ.json ; data/jours.json liste les dates disponibles.
{
const J = window.J = { jours: new Map(), actuel: null, base: null }, S = .026549, K = 256 * 4096;
const px = (lo, la) => [(lo + 180) / 360 * K - 263 * 2048, (1 - Math.asinh(Math.tan(la * Math.PI / 180)) / Math.PI) / 2 * K - 178 * 2048];
// centres des 23 massifs alpins du bulletin Météo-France
const MASSIFS = { 1: [46.20, 6.70], 2: [45.93, 6.45], 3: [45.90, 6.85], 4: [45.65, 6.18], 5: [45.70, 6.62], 6: [45.52, 6.93], 7: [45.36, 5.80], 8: [45.20, 6.02], 9: [45.42, 6.40], 10: [45.40, 6.70], 11: [45.28, 7.00], 12: [45.18, 6.18], 13: [45.08, 6.60], 14: [44.95, 5.50], 15: [44.97, 6.10], 16: [44.85, 6.42], 17: [44.72, 6.87], 18: [44.68, 5.90], 19: [44.72, 6.25], 20: [44.53, 6.60], 21: [44.42, 6.78], 22: [44.20, 6.70], 23: [44.12, 7.25] };
const nb = v => v === '' || v == null || !isFinite(+v) ? null : +v, jr = d => Math.round(Date.parse(d + 'T12:00Z') / 864e5);

J.lire = function (o) { // fiche brute -> jour exploitable
  const j = { d: String(o.d), maj: String(o.maj || ''), st: [], res: [], ris: new Map(), bra: new Map() };
  for (const l of String(o.st || '').split('\n')) { const [n, la, lo, z, h, r] = l.split(';'), v = nb(h); if (!r || v === null || nb(la) === null || nb(z) === null) continue; const [x, y] = px(+lo, +la); j.st.push({ n, x, y, z: +z, h: v, r }); }
  for (const l of String(o.res || '').split('\n')) { const p = l.split(';'), la = nb(p[1]), lo = nb(p[2]); if (p.length < 10 || la === null) continue; const [x, y] = px(lo, la); j.res.push({ n: p[0], x, y, po: nb(p[3]), pt: nb(p[4]), ro: nb(p[5]), rt: nb(p[6]), b: nb(p[7]), h: nb(p[8]), t: p[9] }); }
  for (const p of String(o.ris || '').split(' ')) { const i = p.lastIndexOf(':'); const v = +p.slice(i + 1); if (i > 0 && v >= 1 && v <= 5) j.ris.set(p.slice(0, i), Math.round(v)); }
  for (const l of String(o.bra || '').split('\n')) { const [id, t, lim, r, niv] = l.split('|'); if (!MASSIFS[id] || !niv) continue; const N = niv.split(',').map(q => { const m = /^(\d+):(\d+)\/(\d+)$/.exec(q.trim()); return m && [+m[1], +m[2], +m[3]]; }).filter(Boolean); if (N.length) { const [x, y] = px(MASSIFS[id][1], MASSIFS[id][0]); j.bra.set(+id, { t, lim, r: nb(r), niv: N, x, y }); } }
  return j;
};
J.preparer = function (dom, bulletins) { J.D = dom; J.G = dom.filter(d => d.g); J.bul = bulletins; for (const d of dom) { d.h0 = d.h; d.b0 = d.b; } };
const valide = s => !(s.h === 0 && s.z > 1800); // zéro en altitude : capteur hors service
const profil = j => { const O = []; for (const s of j.st) if (valide(s)) O.push([s.z, s.h]); let mx = 0; const G = []; for (let k = 0; k <= 20; k++) { let a = 0, w = 1e-9; for (const [z, h] of O) { const e = (z - k * 250) / 280, p = Math.exp(-e * e); a += p * h; w += p; } mx = Math.max(mx, a / w); G.push(mx); } return z => { const t = Math.min(19.99, Math.max(0, z / 250)), i = t | 0; return G[i] + (G[i + 1] - G[i]) * (t - i); }; };
J.rattacher = function (j) { // station de ski -> domaine de la carte
  j.dom = new Map(); for (const r of j.res) {
    let best = null, ba = 1e18; for (const L of [J.G, J.D]) { for (const d of L) { const b = d.bb, m = 115; if (r.x < b[0] - m || r.x > b[2] + m || r.y < b[1] - m || r.y > b[3] + m) continue; const e = Math.max(b[0] - r.x, r.x - b[2], 0) + Math.max(b[1] - r.y, r.y - b[3], 0), a = e * 60 + Math.sqrt((b[2] - b[0]) * (b[3] - b[1])); if (a < ba) { ba = a; best = d; } } if (best) break; }
    if (best) { r.d = best; if (!j.dom.has(best.id)) j.dom.set(best.id, []); j.dom.get(best.id).push(r); }
  }
};
const REF = '2026-12-23'; // date des bulletins repris dans data/neige.json
J.releves = function (j) { // -> relevés pondérés pour le modèle
  const O = [], age = jr(j.d) - jr(REF), g = profil(j), g0 = J.base ? profil(J.base) : g, frais = new Set();
  for (const s of j.st) if (valide(s)) O.push({ x: s.x, y: s.y, z: s.z, h: s.h, w: 1, s: 1 });
  for (const [id, L] of j.dom) { const d = L[0].d, u = new Set(); for (const r of L) { const c = r.b + '/' + r.h; if (u.has(c)) continue; u.add(c); if (r.h !== null) { O.push({ x: (r.x + d.x) / 2, y: (r.y + d.y) / 2, z: d.alt[1], h: r.h * .92, w: .35 }); frais.add(d); } if (r.b !== null) O.push({ x: (r.x + d.x) / 2, y: (r.y + d.y) / 2, z: d.alt[0], h: r.b * .8, w: .35 }); } }
  // bulletins repris le 23 décembre : gardés tels quels, puis suivis selon l'évolution des stations de mesure
  const suivi = (h, z) => age === 0 ? h : Math.max(0, (h + 10) * (g(z) + 10) / (g0(z) + 10) - 10), w = .3 * (Math.abs(age) <= 3 ? 1 : .5);
  for (const [, , x, y, zb, b, zt, t] of J.bul) { let vu = false; for (const d of frais) if (Math.hypot(d.x - x, d.y - y) < 260) { vu = true; break; } if (vu) continue; if (t != null) O.push({ x, y, z: zt, h: suivi(t * .92, zt), w }); if (b != null) O.push({ x, y, z: zb, h: suivi(b * .8, zb), w }); }
  const bra = [...j.bra.values()]; for (const m of bra) for (const [z, n, s] of m.niv) O.push({ x: m.x, y: m.y, z, h: (n + s) / 2, w: .8 });
  return { obs: O, bra };
};
J.niveau = function (j, codes) { // risque d'avalanche : le plus élevé des régions du domaine
  let m = null; for (const c of codes || []) { let v = j.ris.get(c); if (v === undefined) for (const [k, n] of j.ris) if (k.startsWith(c + '-')) v = Math.max(v || 0, n); if (v === undefined && c.split('-').length > 3) v = j.ris.get(c.replace(/-[^-]+$/, '')); if (v && (!m || v > m.v)) m = { v, c }; } return m;
};
J.poser = function (j) { // met à jour les domaines pour ce jour
  const age = Math.abs(jr(j.d) - jr(REF)); let nB = 0, nS = 0;
  for (const d of J.D) {
    const L = j.dom.get(d.id) || []; d.ouv = null; d.src2 = null; d.sta = null; d.mas = null; for (const c of d.reg || []) if (c.startsWith('FR-') && j.bra.has(+c.slice(3))) { d.mas = { c, ...j.bra.get(+c.slice(3)) }; break; } d.ris = d.g ? J.niveau(j, d.reg) : null;
    const u = new Map(); for (const r of L) if (r.po !== null || r.ro !== null) { const c = r.pt + '/' + r.rt; if (!u.has(c)) u.set(c, r); }
    if (u.size) { const o = { po: 0, pt: 0, ro: 0, rt: 0, t: '', n: 0 }; for (const r of u.values()) { o.po += r.po || 0; o.pt += r.pt || 0; o.ro += r.ro || 0; o.rt += r.rt || 0; if (r.t > o.t) o.t = r.t; o.n++; } d.ouv = o; }
    const H = L.filter(r => r.h !== null); let best = null; for (const s of j.st) { if (!valide(s) || s.z < d.alt[0] - 150 || s.z > d.alt[1] + 250) continue; const e = Math.hypot(Math.max(d.bb[0] - s.x, s.x - d.bb[2], 0), Math.max(d.bb[1] - s.y, s.y - d.bb[3], 0)) * S; if (e < 8 && (!best || e - s.z / 900 < best.q)) best = { s, h: s.h, e, q: e - s.z / 900 }; } d.sta = best;
    if (H.length) { d.h = Math.max(...H.map(r => r.h)); const B = H.map(r => r.b).filter(v => v !== null); d.b = B.length ? Math.min(...B) : null; d.src2 = { t: 'bulletin', n: 'skiradar.fr', u: 'https://skiradar.fr/stations/' + encodeURIComponent(H[0].n), d: H.reduce((a, r) => r.t > a ? r.t : a, '') }; }
    else if (d.h0 != null && age <= 3) { d.h = d.h0; d.b = d.b0; d.src2 = { t: 'bulletin', v1: d.src }; }
    else { d.h = d.b = null; if (best) d.src2 = { t: 'station' }; else if (d.mas) d.src2 = { t: 'massif' }; }
    if (d.g) { if (d.src2 && d.src2.t === 'bulletin') nB++; else if (d.src2) nS++; }
  }
  j.nB = nB; j.nS = nS;
};
J.montrer = async function (j) { // calcule (une fois) et affiche un jour
  J.voulu = j; if (!j.dom) J.rattacher(j); J.poser(j); if (!j.mod) { const { obs, bra } = J.releves(j); j.nObs = obs.length; j.mod = await M.neigeCalcul(obs, bra); } if (J.voulu !== j) return; J.poser(j); J.actuel = j; M.jourAn = Math.round((Date.parse(j.d) - Date.parse(j.d.slice(0, 4) + '-01-01')) / 864e5) + 1; M.neigePoser(j.mod); for (const d of J.D) { d.eh = Math.round(M.neigeA(d.x, d.y, d.alt[1]) / 5) * 5; d.eb = Math.round(M.neigeA(d.x, d.y, d.alt[0]) / 5) * 5; } J.surJour && J.surJour(j);
};
J.ajouter = function (o) { const j = J.lire(o), a = J.jours.get(j.d); if (!DATE.test(j.d) || !j.st.length) return null; if (a && a.maj >= j.maj) return a; J.jours.set(j.d, j); return j; };
const DATE = /^\d{4}-\d\d-\d\d$/, lire = async u => { const r = await fetch(u, { cache: 'no-cache' }); if (!r.ok) throw new Error(u + ' : ' + r.status); return r.json(); };
J.dates = []; J.index = async function () { J.dates = (await lire('data/jours.json')).filter(d => DATE.test(d)).sort(); return J.dates; };
J.charger = async function (d) { if (!DATE.test(d)) return null; const a = J.jours.get(d); return a || J.ajouter(await lire('data/jours/' + d + '.json')); };
J.age = j => jr(new Date().toISOString().slice(0, 10)) - jr(j.d);
}
