'use strict';
{
const $ = i => document.getElementById(i), E = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nf = (v, d = 0) => v.toLocaleString('fr-FR', { maximumFractionDigits: d, minimumFractionDigits: 0 }), norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const js = u => fetch(u).then(r => { if (!r.ok) throw new Error(u + ' : ' + r.status); return r.json(); }), bin = u => fetch(u).then(r => r.arrayBuffer());
const PAYS = { FR: 'France', CH: 'Suisse', IT: 'Italie', AT: 'Autriche', DE: 'Allemagne', SI: 'Slovénie', LI: 'Liechtenstein' }, pays = p => p.split('/').map(c => PAYS[c] || c).join(' – ');
const COL = ['var(--v)', 'var(--b)', 'var(--r)', 'var(--n)', 'var(--j)', 'var(--x)'], DIF = ['Vertes', 'Bleues', 'Rouges', 'Noires', 'Hors-piste', 'Non classées'], DIF1 = ['verte', 'bleue', 'rouge', 'noire', 'itinéraire hors-piste', 'non classée'];
const LIFT = { 10: 'Télécabine ou téléphérique', 11: 'Télésiège', 12: 'Téléski', 13: 'Funiculaire ou train' };
const SRC = { SP: ['skipass.com', 'https://www.skipass.com/neige/'], HN: ['hauteurdeneige.com', 'https://www.hauteurdeneige.com/'], SH: ['schneehoehen.de', 'https://www.schneehoehen.de/schneehoehen'], SK: ['schneekarte.ch', 'https://www.schneekarte.ch/'], SI: ['skiinfo.fr', 'https://www.skiinfo.fr/'] };
const ICAM = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7a2 2 0 012-2h9a2 2 0 012 2v2.6l5-2.8v10.4l-5-2.8V17a2 2 0 01-2 2H5a2 2 0 01-2-2z"/></svg>', IX = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M4 4l12 12M16 4L4 16"/></svg>';
const MEM = (() => { try { return JSON.parse(localStorage.getItem('alpes-reglages') || '{}'); } catch { return {}; } })(), garder = o => { Object.assign(MEM, o); try { localStorage.setItem('alpes-reglages', JSON.stringify(MEM)); } catch { /* stockage indisponible */ } };
const cal = { dom: 1, cam: 1, som: 1, vil: 1, mas: 1, par: 1, ris: 0, sta: 0, vue: 1, ...(MEM.cal || {}) }, fav = new Set(MEM.fav || []);
const RIS = [, ['#ccff66', 'faible'], ['#ffff00', 'limité'], ['#ff9900', 'marqué'], ['#ff0000', 'fort'], ['#8b0000', 'très fort']], dateF = (d, o = { day: 'numeric', month: 'long' }) => new Date(d + 'T12:00').toLocaleDateString('fr-FR', o), heureF = t => { const d = new Date(/Z$/.test(t) ? t : t + 'Z'); return isNaN(d) ? '' : d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }) + ' à ' + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }).replace(':', ' h '); };
const cmA = v => v < 2 ? '0' : '≈ ' + nf(Math.round(v / 5) * 5);
let D = [], G = [], P = [], lieux = [], som = [], rech = [], filtre = '', sel = null;

const fail = e => { $('etat').textContent = /WebGL/.test(e) ? "Cette carte nécessite WebGL 2. Active l'accélération matérielle ou ouvre-la dans un autre navigateur." : 'Le relief ne se charge pas (' + e.message + '). Recharge la page.'; console.error(e); };
let REGN = {}, OPT = {}, WEB = null, prem = 0; (async () => {
  M.init($('gl')); new ResizeObserver(() => { M.resize(); marges(); }).observe($('scene'));
  const [idx, neige, dom, lx] = await Promise.all(['relief', 'neige', 'domaines', 'lieux'].map(n => js('data/' + n + '.json'))), dates = await J.index();
  D = dom; lieux = lx; for (const d of D) { d.kmT = d.km.reduce((a, b) => a + b, 0); d.dz = d.alt[1] - d.alt[0]; } G = D.filter(d => d.g);
  OPT = await js('data/options.json').catch(() => ({})); J.preparer(D, neige); const jBase = dates.includes('2026-12-23') ? '2026-12-23' : dates.at(-1); J.base = await J.charger(jBase).catch(() => null); let jour = null; for (let i = dates.length; i-- && !jour;) jour = await J.charger(dates[i]).catch(() => null); if (!jour) throw new Error('neige du jour absente'); // le plus récent des jours lisibles
  HL.jours = [jBase, jour.d]; await HL.relief('relief', idx); const calc = J.montrer(jour);
  const tot = idx.find(f => f[0] === 'base')[1].reduce((a, t) => a + t[4], 0) * 1.0003;
  await M.relief0(idx, n => { $('jauge').style.width = Math.min(100, n / tot * 100) + '%'; $('etat').textContent = 'Chargement du relief : ' + nf(n / 1e6, 1) + ' Mo sur ' + nf(tot / 1e6, 1); }); await calc;
  etiquettes(); reglages(); liste(); index(); marges(); const RO = new ResizeObserver(() => { zT = -1e9; M.force = 1; M.dirty = true; }); PANS.forEach(i => RO.observe($(i))); const v = lireHash(), local = !v && !navigator.onLine && HL.liste.map(x => D.find(d => d.id === x.id && d.n === x.n)).find(Boolean);
  Object.assign(M.cur, v && v.x !== undefined ? v : { x: 20, z: 40, d: 900, az: -14, p: 62 }); Object.assign(M.goal, M.cur);
  requestAnimationFrame(t => { M.boucle(t); prem = performance.now(); }); $('charge').classList.add('fini'); if (local) M.aller({ ...vueDom(local), az: 0 }, 2000); else if (!v) M.aller(TOUT(), 2600); setTimeout(() => $('charge').remove(), 900);
  js('data/relief-fin.json').then(async f => { await HL.relief('fin', f); M.reliefPlus(f); if (sel && !fiche.hidden) ouvrirDom(sel, 2); }).catch(() => {}); reseau(); chargerVue(); setTimeout(HL.rafraichir, 12000); const poly = Promise.all([js('data/contours.json'), js('data/parcs.json'), js('data/sommets.json'), js('data/regions.json')]).then(([c, pc, sm, rg]) => { const Q = new Map(c); for (const d of D) d.r = Q.get(d.id) || []; P = pc; som = sm; REGN = rg; M.masque(P, D); etiquettes2(); index(); if (v && v.dom) ouvrirDom(v.dom, v.x === undefined ? 1 : 2); pret = true; });
  M.image('data/glaciers.png', 'uGla', 2048); M.image('data/foret.jpg', 'uFor', M.maxLvl);
  Promise.all([bin('data/lignes.png'), OPT.parcs ? js('data/parcs-lignes.json').catch(() => null) : null]).then(([b, l]) => M.lignes(b, l)); if (OPT.webcams) js('data/webcams.json').then(w => { WEB = w; if (sel) ouvrirDom(sel, 2); }).catch(() => {}); Promise.all([bin('data/pistes.png'), js('data/pistes_noms.json')]).then(([b, n]) => M.pistes(b, n)); M.fondZ9(); await poly;
})().catch(fail); let pret = false;
J.surJour = j => { // textes et étiquettes à la date affichée
  $('date').innerHTML = `Neige du <b>${dateF(j.d, { day: 'numeric', month: 'long', year: 'numeric' })}</b>${J.age(j) > 1 && j.d === J.dates.at(-1) ? ' (pas de mise à jour depuis)' : ''}`;
  $('prec').textContent = `${nf(j.st.length)} stations de mesure${j.nB ? ` et ${nf(j.nB)} domaines français avec bulletin` : ''}. ${!j.nB && !j.bra.size ? 'Pas de bulletin français enregistré ce jour-là : la France est estimée. ' : ''}${j.mod.ecart ? `Écart moyen du modèle : ${nf(j.mod.ecart)} cm sur les stations de mesure.` : ''}${vueOn() > .3 ? ` Étendue vue par satellite sur ${Math.round(VUE.vu * 100)} % de la montagne, image de ${nf(VUE.age)} jours en moyenne.` : ''}`;
  for (const l of Lb) if (l.el && (l.t === 'dom' || l.t === 'sta')) { l.el.remove(); l.el = null; l.v = 0; } for (let i = Lb.length; i--;) if (Lb[i].t === 'sta') Lb.splice(i, 1); for (const s of j.st) Lb.push({ t: 'sta', n: s.n, x: s.x, y: s.y, h: s.z, st: s, v: 0, el: null, s: {}, pr: 2600, max: 62 }); M.force = 1; rendre(); if (sel && !fiche.hidden) ouvrirDom(sel, 2); histo(); legende();
};
const lienVue = () => { const e = v => Math.max(0, Math.round(v)).toString(36), c = M.goal; return 'v-' + [pxx(c.x), pxy(c.z), c.d * 100, (c.az % 360 + 360) % 360, c.p, M.mode, sel ? sel.id + 1 : 0].map(e).join('-'); }, slug = n => norm(n).replace(/ /g, '-');
function lireHash() { const h = decodeURIComponent(location.hash.slice(1)); if (!h) return null; const m = /^v((?:-[0-9a-z]+){7})$/.exec(h); if (m) { const v = m[1].slice(1).split('-').map(q => parseInt(q, 36)); if (v.some(q => !isFinite(q))) return null; if (v[5] > 0 && v[5] < 4) setTimeout(() => modeA(v[5])); return { x: wx(v[0]), z: wz(v[1]), d: v[2] / 100, az: v[3], p: v[4], dom: v[6] ? D.find(d => d.id === v[6] - 1) : null }; } const d = D.find(d => slug(d.n) === h); return d ? { dom: d } : null; }
// ───── étendue de la neige vue par satellite : chargée après le premier affichage, absente certains jours
let VUE = null; const jv = i => VUE.jours[i], jc = d => dateF(d, { day: 'numeric', month: 'short' });
const vueOn = () => { // seulement pour le dernier jour : une image récente ne dit rien d'un jour passé. Le poids baisse si l'image n'est plus renouvelée.
  const j = J.actuel; let k = 0; if (VUE && j && cal.vue && j.d >= VUE.d) { const a = (Date.now() - Date.parse(VUE.d + 'T12:00Z')) / 864e5; k = Math.min(1, Math.max(0, (12 - a) / 9)); } if (MU.uVueOn.value !== k) { MU.uVueOn.value = k; M.dirty = true; } return k; };
async function chargerVue() {
  if (!OPT.vue) return; try { const v = await js('data/neige-vue.json'); if (!v || v.v !== 1 || !DJ.test(v.d) || !Array.isArray(v.jours) || !v.jours.every(d => DJ.test(d))) return; const f = MOBILE ? 'data/neige-vue-m.jpg' : 'data/neige-vue.jpg'; await M.neigeVue(f, 'data/neige-vue-age.png'); VUE = v; HL.plus = ['data/neige-vue.json', f, 'data/neige-vue-age.png']; HL.plusO = MOBILE ? 1.5e6 : 4e6; J.surJour(J.actuel); } catch (e) { console.info('Neige vue par satellite indisponible', e.message); }
}
const DJ = /^\d{4}-\d\d-\d\d$/, obsA = (x, y) => { const v = vueOn() > .3 && M.vueA(x, y); return v && v.c > .4 ? { ...v, d: jv(v.j) } : null; };
function vueDans(d) { // part enneigée d'un domaine et dates des images
  if (vueOn() <= .3 || !d.r || !d.r.length) return null; let n = 0, k = 0, s = 0; const T = new Map(), b = d.bb, p = Math.max(8, Math.sqrt((b[2] - b[0]) * (b[3] - b[1])) / 70);
  for (let y = b[1] + p / 2; y < b[3]; y += p) for (let x = b[0] + p / 2; x < b[2]; x += p) { if (!dans(d.r, x, y)) continue; n++; const v = M.vueA(x, y); if (!v || v.c <= .4) continue; k++; s += v.f; T.set(jv(v.j), (T.get(jv(v.j)) || 0) + 1); }
  if (k < 4 || k < n * .15) return null; const D = [...T].filter(q => q[1] > k * .08).map(q => q[0]).sort(); return { f: s / k, vu: k / n, a: D[0], b: D.at(-1) };
}
const txtVue = d => { const v = vueDans(d); return v ? `<p class="note"><b>Observé par satellite.</b> ${Math.round(v.f * 100) >= 99 ? 'Tout le domaine est enneigé' : Math.round(v.f * 100) + ' % du domaine est enneigé'}, ${v.a === v.b ? 'image du ' + dateF(v.b) : `images du ${v.a.slice(0, 7) === v.b.slice(0, 7) ? +v.a.slice(8) : dateF(v.a)} au ${dateF(v.b)}`}${v.vu < .7 ? ` ; ${Math.round((1 - v.vu) * 100)} % était sous les nuages` : ''}.</p>` : vueOn() > .3 && d.g ? `<p class="note">Satellite : domaine sous les nuages depuis ${VUE.jours.length > 1 ? Math.round((Date.parse(VUE.d) - Date.parse(VUE.jours.at(-1))) / 864e5) : 1} jours, étendue estimée.</p>` : ''; };
let hEcrit = ''; const ecrireHash = () => { const h = lienVue(); if (h === hEcrit || M.desc || !pret || POS.actif) return; hEcrit = h; try { location.replace('#' + h); } catch { /* adresse figée */ } };
addEventListener('hashchange', () => { if (location.hash.slice(1) === hEcrit) return; const v = lireHash(); if (!v) return; if (v.dom) ouvrirDom(v.dom, v.x === undefined ? 1 : 2); if (v.x !== undefined) { const { dom, ...c } = v; M.aller(c); } });
// zones de l'écran prises par les panneaux et les boutons, relues au plus quatre fois par seconde
let zT = -1e9, zL = []; const PANS = ['gauche', 'fiche', 'bas', 'leg', 'outils', 'calques', 'plateau', 'posi', 'info', 'tableau'];
const zones = () => { const t = performance.now(); if (t - zT > 250) { zT = t; zL = PANS.map(i => $(i).getBoundingClientRect()).filter(r => r.width > 0 && r.height > 0).map(r => [r.left - 6, r.top - 6, r.right + 6, r.bottom + 6]); } return zL; };
// vue d'ensemble : la plus proche qui montre tous les grands domaines dans la partie libre de l'écran
function cadrer(az, p, R) {
  const K = M.cam.clone(), V = new THREE.Vector3(), a = az * Math.PI / 180, q = p * Math.PI / 180, ex = M.relief / 1000, c = { x: -14, z: -52, d: 900, az, p }; K.clearViewOffset(); K.near = 1; K.far = 9000; K.updateProjectionMatrix();
  for (let i = 0; i < 16; i++) {
    K.position.set(c.x - Math.sin(a) * Math.cos(q) * c.d, Math.sin(q) * c.d, c.z + Math.cos(a) * Math.cos(q) * c.d); K.up.set(0, 1, 0); K.lookAt(c.x, 0, c.z); K.updateMatrixWorld(); let x0 = 9e9, x1 = -9e9, y0 = 9e9, y1 = -9e9;
    for (const d of G) { V.set(wx(d.x), d.alt[1] * ex, wz(d.y)).project(K); const x = (V.x + 1) * M.w / 2 + (M.padX || 0), y = (1 - V.y) * M.h / 2; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const u = 2 * c.d * Math.tan(K.fov * Math.PI / 360) / M.h, ex1 = ((x0 + x1) / 2 - (R[0] + R[2]) / 2) * u, ey = ((y0 + y1) / 2 - (R[1] + R[3]) / 2) * u / Math.sin(q);
    c.x += Math.cos(a) * ex1 - Math.sin(a) * ey; c.z += Math.sin(a) * ex1 + Math.cos(a) * ey; c.d *= Math.pow(Math.max((x1 - x0) / (R[2] - R[0]), (y1 - y0) / (R[3] - R[1])), .9);
  }
  return c;
}
const TOUT = () => {
  const g = $('gauche').getBoundingClientRect(), b = $('bas').getBoundingClientRect(), o = $('outils').getBoundingClientRect(), etroit = M.w < 900, R = [(etroit ? 0 : g.right) + 40, (etroit ? g.top + Math.min(g.height, M.h * .3) : 0) + 48, (etroit ? M.w : o.left) - 40, b.top - 22];
  let c = cadrer(0, 64, R); if ((R[3] - R[1]) / (R[2] - R[0]) > 1.15) for (let a = 15; a <= 60; a += 5) { const e = cadrer(a, 64, R); if (e.d < c.d * .97) c = e; } return c;
};
const marges = () => { const g = M.w >= 900 && !$('gauche').classList.contains('plie') ? 356 : 0, f = !$('fiche').hidden && M.w >= 720 ? $('fiche').offsetWidth + 10 : 0; M.padX = (g - f) / 2; M.padY = !$('fiche').hidden && M.w < 720 ? M.h * .24 : 0; if (M.w >= 720) { for (const i of ['bas', 'leg', 'plateau', 'posi']) $(i).style.left = `calc(50% + ${M.padX - 28}px)`; $('bas').style.maxWidth = M.w - g - f - 90 + 'px'; for (const i of ['leg', 'plateau', 'posi']) $(i).style.maxWidth = Math.min(560, M.w - g - f - 140) + 'px'; $('bas').classList.toggle('etroit', M.w - g - f < 930); $('info').style.left = g + 12 + 'px'; $('outils').style.right = (f || 2) + (f ? 12 : 10) + 'px'; $('calques').style.right = (f || 2) + (f ? 64 : 62) + 'px'; } else { for (const i of ['bas', 'leg', 'info', 'plateau', 'posi']) $(i).style.left = $(i).style.maxWidth = ''; $('outils').style.right = $('calques').style.right = ''; } M.dirty = true; };
const vueDom = d => { const w = (d.bb[2] - d.bb[0]) * S, h = (d.bb[3] - d.bb[1]) * S, r = Math.max(w * 1.05 / Math.max(.6, Math.min(1.5, M.w / M.h)), h * 1.15, 4); const X = (d.bb[0] + d.bb[2]) / 2, Y = (d.bb[1] + d.bb[3]) / 2; return { x: wx(X), z: wz(Y), d: r * 1.65 + 2, p: 40, az: M.cur.az % 360 }; };

// ───── étiquettes
const Lb = []; let boite;
function etiquettes() {
  boite = $('noms'); const add = (t, n, x, y, o) => Lb.push({ t, n, x, y, h: null, v: 0, el: null, s: {}, ...o });
  G.forEach(d => add('dom', d.n, d.x, d.y, { d, pr: 1e5 + d.kmT * 10 })); D.filter(d => !d.g).forEach(d => add('sec', d.n, d.x, d.y, { d, pr: 2000 + d.kmT * 5, max: 26 + d.kmT * 1.6 }));
  for (const d of G) for (const c of d.cams) add('cam', c[0], c[2], c[3], { c, d, pr: 5000, max: 48 });
  for (const l of lieux) l[4] === 2 ? add('mas', l[0], l[2], l[3], { pr: 9000, max: 420, min: 26 }) : l[4] === 1 ? add('vil', l[0], l[2], l[3], { pr: 4500, max: 78, cls: ' s' }) : add('vil', l[0], l[2], l[3], { pr: 1000 + Math.min(l[1], 9e5) / 40, max: l[1] > 4e5 ? 1200 : l[1] > 1e5 ? 520 : l[1] > 4e4 ? 300 : l[1] > 15000 ? 170 : l[1] > 6000 ? 95 : l[1] > 2500 ? 58 : 34, cls: l[1] > 1e5 ? ' g' : '' });
}
function etiquettes2() {
  const add = (t, n, x, y, o) => Lb.push({ t, n, x, y, h: null, v: 0, el: null, s: {}, ...o });
  som.forEach((s, i) => add('som', s[0], s[2], s[3], { h: s[1], s0: s, pr: 3000 + s[4] * 60 + s[1] * .2 - i * .1, max: Math.min(360, 14 + s[4] * 5.2 * Math.pow(s[1] / 2600, 1.6)) }));
  P.filter(p => p.t !== 'adhesion').forEach(p => add('par', p.n, p.c[0], p.c[1], { p, pr: p.t === 'coeur' ? 12000 : 3500, max: p.t === 'coeur' ? 520 : 150, min: 6 }));
}
function creer(l) {
  const e = l.el = document.createElement(l.t === 'cam' ? 'a' : ['mas'].includes(l.t) ? 'div' : 'button'); e.className = 'et ' + l.t + (l.cls || ''); if (e.tagName === 'BUTTON') e.tabIndex = -1;
  if (l.t === 'dom') { const [n1, ...n2] = l.n.split(' – '); e.innerHTML = '<span></span><b></b>'; e.firstChild.textContent = n1; if (n2.length) { const q = document.createElement('q'); q.textContent = ' – ' + n2.join(' – '); e.firstChild.append(q); } if (cal.ris && l.d.ris) { e.lastChild.textContent = l.d.ris.v; e.lastChild.className = 'r'; e.lastChild.style.background = RIS[l.d.ris.v][0]; e.lastChild.style.color = l.d.ris.v > 3 ? '#fff' : '#0b1b2a'; e.lastChild.title = 'Risque d\'avalanche ' + RIS[l.d.ris.v][1]; } else e.lastChild.textContent = cal.ris ? '' : l.d.h != null ? l.d.h + ' cm' : l.d.eh != null ? '≈ ' + l.d.eh + ' cm' : ''; e.onclick = () => ouvrirDom(l.d); }
  else if (l.t === 'sta') { e.innerHTML = '<b></b><i></i>'; e.firstChild.textContent = nf(l.st.h) + ' cm'; e.lastChild.textContent = l.n + ', ' + nf(l.st.z) + ' m'; e.onclick = () => ouvrirPoint(l.n, l.x, l.y, l.st.z, 'Station de mesure', l.st); }
  else if (l.t === 'sec') { e.textContent = l.n; e.onclick = () => ouvrirDom(l.d); }
  else if (l.t === 'cam') { e.href = l.c[1]; e.target = '_blank'; e.rel = 'noopener'; e.innerHTML = ICAM; e.setAttribute('aria-label', 'Webcams ' + l.n); e.title = 'Webcams ' + l.n; }
  else if (l.t === 'som') { e.textContent = l.n; const i = document.createElement('i'); i.textContent = nf(l.h); e.append(i); e.onclick = () => ouvrirPoint(l.n, l.x, l.y, l.h, 'Sommet'); }
  else { e.textContent = l.n; if (l.t === 'par') e.onclick = () => ouvrirParc(l.p); if (l.t === 'vil') e.onclick = () => ouvrirPoint(l.n, l.x, l.y, null, l.cls === ' s' ? 'Station' : 'Ville'); }
  boite.append(e); const r = e.getBoundingClientRect(); l.w = r.width || 60; l.hh = r.height || 16;
}
let tL = 0, loin = null; const AN = { dom: [.5, 1, 20], sec: [.5, 1, 4], cam: [.5, .5, 0], som: [.5, 1, -4], vil: [0, .5, 0], sta: [.5, .5, 0], mas: [.5, .5, 0], par: [.5, .5, 0] };
function placerNoms() {
  const cd = M.cur.d, lo = cd > 170; if (lo !== loin) { loin = lo; boite.classList.toggle('loin', lo); for (const l of Lb) if (l.el && l.t === 'dom') { l.w = l.el.offsetWidth; l.hh = l.el.offsetHeight; } M.force = 1; }
  if (M.frame - tL > 6 || tL === 0 || M.force) {
    tL = M.frame; M.force = 0; const C = [], occ = zones().map(r => r.slice()), ok = (x0, y0, x1, y1) => { for (const o of occ) if (x0 < o[2] && x1 > o[0] && y0 < o[3] && y1 > o[1]) return false; return true; };
    const lim = M.w < 720 ? 26 : 74;
    for (const l of Lb) {
      l.on = 0; const cat = l.t === 'sec' ? 'dom' : l.t; if (!cal[cat]) continue; const choisi = sel && l.d === sel && l.t !== 'cam'; if (!choisi && ((l.max && cd > l.max * 1.12) || (l.min && cd < l.min))) continue;
      const h = l.h ?? M.sol(l.x, l.y); M.ecran(l.x, l.y, h, l.s); if (!l.s.ok) continue; if (l.max && l.s.d > l.max * 2.3 && !choisi) continue;
      if (l.s.d > cd * 3.2 + 30 && !choisi) continue; l.hz = h; C.push(l); l.q = l.pr + (l.v ? 700 : 0) - l.s.d / cd * 900 + (choisi ? 1e7 : 0) + (l.t === 'dom' && cd < 60 ? (l.d === sel ? 0 : -9e4) : 0);
    }
    C.sort((a, b) => b.q - a.q); let n = 0;
    for (const l of C) {
      if (n >= lim) break; if (!l.el) { if (C.length > 400 && l.t === 'som' && n > lim * .8) continue; creer(l); } const a = AN[l.t], x = l.s.x - l.w * a[0], y = l.s.y - l.hh * a[1] - a[2], m = l.t === 'mas' ? 14 : 5;
      if (x < 3 || y < 3 || x + l.w > M.w - 3 || y + l.hh > M.h - 3 || !ok(x - m, y - m, x + l.w + m, y + l.hh + m)) continue; if (cd < 330 && l.s.d > 1 && M.cache(l.x, l.y, l.hz)) continue; occ.push([x, y, x + l.w, y + l.hh]); l.on = 1; n++;
    }
    for (const l of Lb) if (l.el && l.v !== l.on) { l.v = l.on; l.el.classList.toggle('vu', !!l.on); l.el.style.pointerEvents = l.on ? '' : 'none'; if (l.on && l.el.tagName !== 'DIV') l.el.style.visibility = ''; }
  }
  for (const l of Lb) if (l.v) { M.ecran(l.x, l.y, l.hz, l.s); const a = AN[l.t]; l.el.style.transform = `translate3d(${(l.s.x - l.w * a[0]).toFixed(1)}px,${(l.s.y - l.hh * a[1] - a[2]).toFixed(1)}px,0)`; if (l.d && l.t === 'dom') l.el.classList.toggle('sel', l.d === sel); }
  POS.dessiner();
  $('aig').style.transform = `rotate(${-M.cur.az}deg)`; if (!M.fly && !M.manque && tNet && M.cur.d < 90) { netT = performance.now() - tNet; tNet = 0; }
}
let vuA = ''; setInterval(() => { if (!pret || M.fly || M.survol) return; const h = lienVue(); if (h === vuA) ecrireHash(); vuA = h; }, 900);
let tNet = 0, netT = null;
M.surImage = placerNoms;

// ───── liste et recherche
let ptri = 'km';
function liste() {
  const b = $('pays'); b.innerHTML = ['FR', 'CH', 'IT', 'AT', 'DE', 'SI'].map(p => `<button data-p="${p}" aria-pressed="false" title="${PAYS[p]}">${p}</button>`).join('') + '<button data-p="fav" aria-pressed="false" title="Favoris" aria-label="Favoris">★</button>';
  b.onclick = e => { const p = e.target.dataset.p; if (!p) return; filtre = filtre === p ? '' : p; garder({ filtre }); marque(); rendre(); }; const marque = () => { for (const x of b.children) x.setAttribute('aria-pressed', x.dataset.p === filtre); }; filtre = MEM.filtre || ''; marque(); if (MEM.tri) $('tri').value = ptri = MEM.tri;
  $('tri').onchange = e => { ptri = e.target.value; garder({ tri: ptri }); rendre(); }; $('q').oninput = rendre; $('q').onfocus = () => $('gauche').classList.remove('plie');
  $('q').onkeydown = e => { if (e.key === 'Enter') $('liste').querySelector('button')?.click(); if (e.key === 'Escape') { $('q').value = ''; rendre(); $('gl').focus(); } };
  $('plier').onclick = () => { $('gauche').classList.toggle('plie'); marges(); }; if (M.w < 900) $('gauche').classList.add('plie');
  $('liste').onclick = e => { const b = e.target.closest('button'); if (!b) return; const r = rech[+b.dataset.i]; r && r.f(); if (M.w < 900) $('gauche').classList.add('plie'); }; rendre();
}
function index() {
  T = []; const a = (n, k, sub, f, w, extra = '') => T.push({ n, k, sub, f, w, s: norm(n + ' ' + extra) });
  for (const d of D) a(d.n, d.g ? 'Domaine' : 'Petit domaine', (d.m && d.m !== d.n ? d.m + ' · ' : '') + pays(d.p), () => ouvrirDom(d, 1), d.g ? 5 + d.kmT / 200 : 2, d.s + ' ' + d.net);
  for (const p of P) if (p.t !== 'adhesion') a(p.n, 'Parc', pays(p.p), () => ouvrirParc(p, 1), 4);
  for (const l of lieux) if (l[4] === 2) a(l[0], 'Massif', 'Massif', () => M.aller({ x: wx(l[2]), z: wz(l[3]), d: 55, p: 42 }), 3); else a(l[0], l[4] ? 'Station' : 'Ville', l[4] ? 'Station' : nf(l[1]) + ' habitants', () => ouvrirPoint(l[0], l[2], l[3], null, l[4] ? 'Station' : 'Ville', 1), l[4] ? 3.5 : 2 + Math.log10(l[1] + 1) / 4);
  for (const s of som) a(s[0], 'Sommet', nf(s[1]) + ' m', () => ouvrirPoint(s[0], s[2], s[3], s[1], 'Sommet', 1), 2 + s[1] / 4000);
}
let T = [];
function rendre() {
  const q = norm($('q').value); rech = [];
  if (q) {
    const m = q.split(' '), R = []; for (const t of T) { if (!m.every(x => t.s.includes(x))) continue; const n = norm(t.n); R.push([t, t.w + (t.k === 'Domaine' && n.startsWith(q) ? 20 : n === q ? 15 : n.startsWith(q) ? 9 : (' ' + n).includes(' ' + q) ? 5 : 0)]); }
    R.sort((a, b) => b[1] - a[1]); rech = R.slice(0, 40).map(r => r[0]);
    $('liste').innerHTML = rech.length ? rech.map((t, i) => `<button data-i="${i}"><b>${E(t.n)}</b><small>${E(t.k)}</small><small style="text-align:left">${E(t.sub)}</small></button>`).join('') : '<p class="rien">Aucun résultat pour cette recherche.</p>'; return;
  }
  const v = { km: d => d.kmT, h: d => d.h ?? d.eh ?? -1, b: d => d.b ?? d.eb ?? -1, dz: d => d.dz, alt: d => d.alt[1], ar: d => d.ar, ou: d => d.ouv ? d.ouv.po : -1, ri: d => d.ris ? d.ris.v : -1 }[ptri], u = { km: ' km', h: ' cm', b: ' cm', dz: ' m', alt: ' m', ar: ' km²', ou: ' pistes', ri: '' }[ptri];
  const L = G.filter(d => !filtre || (filtre === 'fav' ? fav.has(d.n) : d.p.includes(filtre))).sort((a, b) => v(b) - v(a)); rech = L.map(d => ({ f: () => ouvrirDom(d, 1), d }));
  $('liste').innerHTML = !L.length ? `<p class="rien">${filtre === 'fav' ? "Aucun favori. L'étoile d'une fiche ajoute un domaine ici." : 'Aucun domaine.'}</p>` : L.map((d, i) => { const x = v(d); return `<button data-i="${i}" class="${d === sel ? 'on' : ''}"><b>${E(d.n)}</b><span class="nb">${x < 0 ? '–' : ptri === 'ri' ? `<em class="ris" style="background:${RIS[x][0]};color:${x > 3 ? '#fff' : '#0b1b2a'}">${x}</em>` : ((ptri === 'h' && d.h == null) || (ptri === 'b' && d.b == null) ? '≈ ' : '') + nf(x) + u}</span><small>${E(d.m)} · ${E(d.p)}</small><small>${nf(d.alt[0])}–${nf(d.alt[1])} m</small></button>`; }).join('');
}

// ───── fiches
const fiche = $('fiche'), tete = (n, p, f) => `<header><h2>${E(n)}</h2><p>${p}</p>${f ? `<button class="etoile" aria-pressed="${fav.has(n)}" aria-label="Favori">★</button>` : ''}<button class="x" aria-label="Fermer la fiche">${IX}</button></header>`;
function montrer(h) { $('bulle').hidden = true; if (M.w < 1200) $('gauche').classList.add('plie'); /* pas la place pour deux panneaux */ fiche.innerHTML = h; fiche.hidden = false; fiche.scrollTop = 0; fiche.querySelector('.x').onclick = fermer; $('calques').hidden = true; $('calq').setAttribute('aria-expanded', false); marges(); }
function fermer() { $('bulle').hidden = true; fiche.hidden = true; marges(); sel = null; MU.uSel.value = -1; M.survol = false; M.force = 1; M.dirty = true; rendre(); }
const webDom = d => (WEB && WEB[d.id] || []).filter(c => /^https:\/\/webcams\.windy\.com\/[\w\/.?=&-]+$/.test(c[1]));
function blocNeige(d) {
  const j = J.actuel, z1 = d.alt[1], z0 = Math.max(d.alt[0], 300), s = d.src2, a = s && s.t === 'bulletin' && (s.v1 ? SRC[s.v1] : [s.n, s.u]), st = d.sta;
  const t1 = a ? `Bulletin ${s.v1 ? 'des 22 et 23 décembre' : 'du ' + heureF(s.d)} : ${nf(d.h)} cm en haut${d.b != null ? `, ${nf(d.b)} cm en bas` : ''}. Source : <a class="lien" href="${E(a[1])}" target="_blank" rel="noopener">${E(a[0])}</a>.` : `<b>Estimé.</b> Pas de bulletin de la station : ${cmA(M.neigeA(d.x, d.y, z1))} cm en haut et ${cmA(M.neigeA(d.x, d.y, z0))} cm en bas.`;
  const t2 = st ? ` Mesure la plus proche : ${E(st.s.n)}, ${nf(st.s.z)} m, <b>${nf(st.h)} cm</b>.` : '', mq = d.mas && d.mas.niv.reduce((a, q) => Math.abs(q[0] - (z0 + z1) / 2) < Math.abs(a[0] - (z0 + z1) / 2) ? q : a);
  return `<section><h3>Neige selon l'altitude et le versant</h3><svg id="profil" role="img" aria-label="Hauteur de neige du bas au sommet, versants nord et sud"></svg><p class="note">${t1}${t2} ${mq ? `Météo-France, massif ${E(REGN[d.mas.c] || '')} à ${nf(mq[0])} m : <b>${nf(mq[1])} cm au nord, ${nf(mq[2])} cm au sud</b>.` : 'Écart entre versants calculé, sans mesure locale.'}</p>${txtVue(d)}</section>`;
}
function blocJour(d) {
  const o = d.ouv, r = d.ris, lien = r && (r.c.startsWith('FR') ? ['Météo-France', 'https://meteofrance.com/meteo-montagne'] : r.c.startsWith('CH') ? ['SLF', 'https://www.slf.ch'] : /^(AT-07|IT-32)/.test(r.c) ? ['avalanche.report', 'https://avalanche.report'] : ['avalanches.org', 'https://www.avalanches.org']);
  return `<section class="etatj"><div>${o ? `<b>${nf(o.po)}${o.pt ? '<small>/' + nf(o.pt) + '</small>' : ''}</b><span>pistes ouvertes</span>` : `<b class="na">–</b><span>pistes ouvertes</span>`}</div><div>${o ? `<b>${nf(o.ro)}${o.rt ? '<small>/' + nf(o.rt) + '</small>' : ''}</b><span>remontées ouvertes</span>` : '<b class="na">–</b><span>remontées ouvertes</span>'}</div><div>${r ? `<b><em class="ris" style="background:${RIS[r.v][0]};color:${r.v > 3 ? '#fff' : '#0b1b2a'}">${r.v}</em></b><span>avalanche : ${RIS[r.v][1]}</span>` : '<b class="na">–</b><span>risque d\'avalanche</span>'}</div>
    <p class="note">${o ? `Ouverture : relevé du ${heureF(o.t)}${o.n > 1 ? `, ${o.n} stations additionnées` : ''}, skiradar.fr.` : `Ouverture : aucune donnée ouverte reçue pour ce domaine${/^https?:/.test(d.w) ? `, voir le <a class="lien" href="${E(d.w)}" target="_blank" rel="noopener">site officiel</a>` : ''}.`}${r ? ` Risque du massif ${E(REGN[r.c] || r.c)} le ${dateF(J.actuel.d)}. Lire le <a class="lien" href="${lien[1]}" target="_blank" rel="noopener">bulletin officiel (${lien[0]})</a> avant toute sortie hors-piste.` : ''}</p></section>`;
}
function ouvrirDom(d, garde) {
  sel = d; MU.uSel.value = d.g ? d.id : -1; $('bulle').hidden = true; rendre(); if (garde !== 2) { M.aller(vueDom(d)); tNet = performance.now(); } const haut = garde === 2 && !fiche.hidden ? fiche.scrollTop : 0;
  const k = d.kmT || 1, rem = d.lf[0] + d.lf[1] + d.lf[2] + d.lf[3], ec = d.off ? Math.round(d.kmT / d.off * 100) : 0;
  const lf = [[d.lf[0], 'télécabine et téléphérique', 'télécabines et téléphériques'], [d.lf[1], 'télésiège', 'télésièges'], [d.lf[2], 'téléski', 'téléskis'], [d.lf[3], 'funiculaire ou train', 'funiculaires et trains'], [d.lf[4], 'tapis', 'tapis']].filter(a => a[0]);
  montrer(tete(d.n, E([d.m, pays(d.p), d.net].filter(Boolean).join(' · ')), 1) + `
  <section><div class="chif">
    <div><b>${nf(d.dz)} m</b><span>de dénivelé, de ${nf(d.alt[0])} à ${nf(d.alt[1])} m</span></div>
    <div><b>${nf(d.kmT)} km</b><span>de pistes tracées${d.off ? `, ${nf(d.off)} annoncés` : ''}</span></div>
    <div><b>${nf(d.ar)} km²</b><span>d'étendue, ${nf(rem)} remontée${rem > 1 ? 's' : ''}</span></div></div>${ec && Math.abs(ec - 100) > 8 ? `<details><summary>Pourquoi ${ec} % du kilométrage annoncé ?</summary><p class="note">Les km affichés sont mesurés sur l'axe de chaque piste dessinée dans OpenStreetMap, une seule fois. Le chiffre annoncé vient de la station. ${ec < 100 ? 'Il peut compter la largeur des pistes, les variantes, les liaisons ou un domaine relié plus grand, et certaines pistes manquent peut-être dans OpenStreetMap.' : 'Il peut exclure des itinéraires, des variantes ou des pistes fermées qui sont dessinés dans OpenStreetMap.'}</p></details>` : ''}</section>
  ${d.g || d.ouv ? blocJour(d) : ''}${blocNeige(d)}
  <section><h3>Pistes par difficulté</h3><div class="barre">${d.km.map((v, i) => v > .05 ? `<i style="width:${v / k * 100}%;background:${COL[i]}"></i>` : '').join('')}</div>
    <ul class="dif">${d.km.map((v, i) => v > .05 ? `<li><i style="background:${COL[i]}"></i>${DIF[i]}<b>${nf(v, v < 10 ? 1 : 0)} km</b></li>` : '').join('')}</ul>
    ${d.lg ? `<p class="note">Plus long tracé : ${E(d.lg[0])}, ${DIF1[d.lg[3]]}, ${nf(d.lg[1] / 1000, 1)} km pour ${nf(d.lg[2])} m de dénivelé.</p><div class="puces"><button id="plus-longue">Descendre ${E(d.lg[0])}</button></div>` : ''}</section>
  ${d.pk && d.pk.length ? `<section><h3>Sommets du domaine</h3><div class="puces">${d.pk.map((p, i) => `<button data-pk="${i}">${E(p[0])} <small>${nf(p[1])} m</small></button>`).join('')}</div></section>` : ''}
  ${lf.length ? `<section><h3>Remontées</h3><div class="puces">${lf.map(a => `<span>${a[0]} ${a[0] > 1 ? a[2] : a[1]}</span>`).join('')}</div></section>` : ''}
  ${d.s ? `<section><h3>Stations</h3><p>${E(d.s)}</p></section>` : ''}
  ${d.cams.length || webDom(d).length ? `<section><h3>Webcams</h3>${webDom(d).length ? `<div id="cadre"></div><div class="puces">${webDom(d).map((c, i) => `<button data-web="${i}">${ICAM}${E(c[0])}</button>`).join('')}</div><p class="note">Image chargée depuis windy.com après un clic.</p>` : ''}<div class="puces">${d.cams.map(c => `<a href="${E(c[1])}" target="_blank" rel="noopener">${ICAM}${E(c[0])}</a>`).join('')}</div></section>` : ''}
  <section class="agir"><button class="p" id="surv">Survoler</button><button id="cmp">${comp.includes(d) ? 'Retirer du comparatif' : 'Comparer'}</button><button id="lien">Copier le lien</button>${/^https?:/.test(d.w) ? `<a href="${E(d.w)}" target="_blank" rel="noopener">Site officiel</a>` : ''}${HL.possible ? '<button id="hl"></button>' : ''}</section>${HL.possible ? '<p class="note" id="hln"></p>' : ''}`);
  fiche.scrollTop = haut; profil(d); $('surv').onclick = e => { const go = () => { M.survol = true; M.dirty = true; e.target.textContent = 'Arrêter le survol'; }; if (M.survol) { M.survol = false; e.target.textContent = 'Survoler'; } else { M.aller({ ...vueDom(d), d: vueDom(d).d * .72, p: 27 }); M.apres = go; } }; M.surSurvol = () => { const b = $('surv'); if (b) b.textContent = 'Survoler'; };
  boutonHL(d);
  $('cmp').onclick = () => { const i = comp.indexOf(d); if (i >= 0) comp.splice(i, 1); else if (comp.length < 4) comp.push(d); else { $('cmp').textContent = '4 domaines au maximum'; return; } $('cmp').textContent = comp.includes(d) ? 'Retirer du comparatif' : 'Comparer'; plateau(); };
  $('lien').onclick = e => copierVue(LIEN + '#' + (d.g ? slug(d.n) : lienVue()), e.target, d.g); fiche.querySelector('.etoile').onclick = e => { fav.has(d.n) ? fav.delete(d.n) : fav.add(d.n); garder({ fav: [...fav] }); e.target.setAttribute('aria-pressed', fav.has(d.n)); rendre(); };
  if ($('plus-longue')) $('plus-longue').onclick = e => { let f = null; for (const m of M.morceaux) for (const q of m.F) if (q.n === d.lg[0] && q.t < 10 && (!f || q.L > f.f.L) && Math.abs(q.L * 1000 - d.lg[1]) < d.lg[1] * .25 + 60) f = { f: q, k: m }; f ? descente(f) : e.target.textContent = 'Pistes en cours de chargement'; };
  fiche.querySelectorAll('[data-web]').forEach(b => b.onclick = () => { const f = document.createElement('iframe'); f.src = webDom(d)[+b.dataset.web][1]; f.title = b.textContent; f.referrerPolicy = 'no-referrer'; f.setAttribute('sandbox', 'allow-scripts allow-same-origin'); $('cadre').replaceChildren(f); });
  fiche.querySelectorAll('[data-pk]').forEach(b => b.onclick = () => { const p = d.pk[+b.dataset.pk], s = trouve(p, d); if (s) M.aller({ x: wx(s[2]), z: wz(s[3]), d: 6.5, p: 26 }); });
}
const LIEN = location.href.split('#')[0];
const copier = (t, b) => { const x = b.textContent, fin = m => { b.textContent = m; setTimeout(() => { if (b.isConnected) b.textContent = x; }, 2200); }; const p = navigator.clipboard && navigator.clipboard.writeText(t); (p || Promise.reject()).then(() => fin('Lien copié'), () => { const i = document.createElement('textarea'); i.value = t; document.body.append(i); i.select(); let ok = false; try { ok = document.execCommand('copy'); } catch { /* refusé */ } i.remove(); fin(ok ? 'Lien copié' : 'Copie refusée par le navigateur'); }); };

// ───── comparatif
const comp = []; function plateau() { const p = $('plateau'); p.hidden = !comp.length || !$('tableau').hidden; p.innerHTML = `<span>${comp.map(d => E(d.n)).join(', ')}</span><button class="p" ${comp.length < 2 ? 'disabled' : ''}>${comp.length < 2 ? 'Ajoute un 2e domaine' : 'Comparer ' + comp.length + ' domaines'}</button><button class="x" aria-label="Vider le comparatif">${IX}</button>`; p.querySelector('.p').onclick = tableau; p.querySelector('.x').onclick = () => { comp.length = 0; plateau(); if ($('cmp')) $('cmp').textContent = 'Comparer'; }; if (!$('tableau').hidden) tableau(); }
function tableau() {
  if (comp.length < 2) { $('tableau').hidden = true; plateau(); return; } const T = $('tableau'), mx = (f, m = 1) => { const v = comp.map(f), b = Math.max(...v.map(x => (x ?? -1e9) * m)); return v.map(x => x != null && x * m === b && v.filter(q => q === x).length < v.length); };
  const L = [['Neige en haut', d => d.h ?? Math.round(M.neigeA(d.x, d.y, d.alt[1]) / 5) * 5, (v, d) => (d.h == null ? '≈ ' : '') + nf(v) + ' cm'], ['Neige en bas', d => d.b ?? Math.round(M.neigeA(d.x, d.y, d.alt[0]) / 5) * 5, (v, d) => (d.b == null ? '≈ ' : '') + nf(v) + ' cm'], ['Pistes ouvertes', d => d.ouv ? d.ouv.po : null, (v, d) => nf(v) + (d.ouv.pt ? ' / ' + nf(d.ouv.pt) : '')], ['Remontées ouvertes', d => d.ouv ? d.ouv.ro : null, (v, d) => nf(v) + (d.ouv.rt ? ' / ' + nf(d.ouv.rt) : '')], ['Risque d\'avalanche', d => d.ris ? d.ris.v : null, v => v + ', ' + RIS[v][1], 0], ['Km de pistes tracées', d => Math.round(d.kmT), v => nf(v) + ' km'], ['Dénivelé', d => d.dz, v => nf(v) + ' m'], ['Altitude maximale', d => d.alt[1], v => nf(v) + ' m'], ['Altitude minimale', d => d.alt[0], v => nf(v) + ' m', 0], ['Étendue', d => d.ar, v => nf(v) + ' km²'], ['Remontées', d => d.lf[0] + d.lf[1] + d.lf[2] + d.lf[3], v => nf(v)], ['Part de rouges et noires', d => Math.round((d.km[2] + d.km[3]) / (d.kmT || 1) * 100), v => v + ' %', 0]];
  T.innerHTML = `<header><h2>Comparatif</h2><button class="x" aria-label="Fermer le comparatif">${IX}</button></header><div class="defile"><table><thead><tr><th></th>${comp.map((d, i) => `<th><button data-i="${i}">${E(d.n)}</button><small>${E(d.p)}</small></th>`).join('')}</tr></thead><tbody>${L.map(([n, f, t, b]) => { const m = b === 0 ? [] : mx(f); return `<tr><th>${n}</th>${comp.map((d, i) => { const v = f(d); return `<td class="${m[i] ? 'max' : ''}">${v == null ? '–' : t(v, d)}</td>`; }).join('')}</tr>`; }).join('')}</tbody></table></div><p class="note">En gras : la valeur la plus élevée. ≈ : estimation sans bulletin récent. Neige du ${dateF(J.actuel.d)}.</p>`;
  T.hidden = false; $('plateau').hidden = true; T.querySelector('.x').onclick = () => { T.hidden = true; plateau(); }; T.querySelectorAll('[data-i]').forEach(b => b.onclick = () => { const d = comp[+b.dataset.i]; T.hidden = true; plateau(); ouvrirDom(d, 1); });
}

// ───── descente en caméra embarquée
function descente({ f, k }) {
  let P = []; for (let i = 0; i < f.P.length; i += 3) P.push({ px: k.cx * 2048 + f.P[i] / 8, py: k.cy * 2048 + f.P[i + 1] / 8, h: f.P[i + 2] }); if (P.length < 3) return; if (P[0].h < P[P.length - 1].h) P.reverse();
  $('bulle').hidden = true; $('fiche').hidden = true; marges(); document.body.classList.add('descend'); const B = $('descente'); B.hidden = false; M.descendre(P); const D0 = M.desc; D0.v = +($('dv') ? $('dv').value : 50) / 3.6;
  B.innerHTML = `<b>${E(f.n || 'Piste sans nom')}</b><span id="dalt"></span><div class="prog"><i></i></div><button id="dp" class="p">Pause</button><label class="gl">Vitesse <input id="dv" type="range" min="15" max="160" step="5" value="${Math.round(D0.v * 3.6 / 5) * 5}"><output id="dvo"></output></label><button id="dq">Quitter</button>`;
  const vit = () => { D0.v = +$('dv').value / 3.6; $('dvo').textContent = $('dv').value + ' km/h'; }; vit(); $('dv').oninput = vit; $('dp').onclick = () => { if (D0.s >= D0.T) D0.s = 0; D0.pause = !D0.pause; $('dp').textContent = D0.pause ? 'Reprendre' : 'Pause'; M.dirty = true; }; $('dq').onclick = finD; $('dp').focus();
  M.surDescente = fin => { B.querySelector('.prog i').style.width = D0.s / D0.T * 100 + '%'; $('dalt').textContent = nf(D0.alt || P[0].h) + ' m'; if (fin) $('dp').textContent = 'Recommencer'; };
}
const finD = () => { M.finDescente(); $('descente').hidden = true; document.body.classList.remove('descend'); if (sel) ouvrirDom(sel, 2); };
addEventListener('keydown', e => { if (!M.desc) return; if (e.key === 'Escape') finD(); if (e.key === ' ' && e.target.tagName !== 'BUTTON') { e.preventDefault(); $('dp').click(); } });

// ───── historique
let hOuvert = false; function histo() { const L = J.dates, h = $('histo'), i = L.indexOf(J.actuel.d); h.hidden = !hOuvert; $('hbtn').setAttribute('aria-expanded', hOuvert); if (!hOuvert) return; $('hr').max = L.length - 1; $('hr').value = i; $('hr').disabled = L.length < 2; $('hj').textContent = L.length < 2 ? "Un seul jour enregistré. L'historique se remplit à chaque mise à jour quotidienne." : `${dateF(L[0])} – ${dateF(L[L.length - 1])}, ${L.length} jours`; }

const trouve = (p, d) => som.find(s => s[0] === p[0] && s[1] === p[1]) || (p[2] ? [p[0], p[1], p[2], p[3]] : [p[0], p[1], d.x, d.y]);
function profil(d) {
  const s = $('profil'), W = s.clientWidth || 340, H = 156, g = 52, dr = 62, a0 = d.alt[0], a1 = d.alt[1], y = z => H - 18 - (z - a0) / (a1 - a0 || 1) * (H - 36), V = []; let mx = 30;
  // courbe : modèle interpolé, recalé sur le bulletin, puis réparti entre versants
  const m1 = M.neigeA(d.x, d.y, a1), r1 = d.h != null ? d.h - m1 : 0, m0 = M.neigeA(d.x, d.y, a0), r0 = d.b != null && Math.abs(d.b - m0) < 45 ? d.b - m0 : 0;
  for (let i = 0; i <= 24; i++) { const t = i / 24, z = a0 + (a1 - a0) * t, v = Math.max(0, M.neigeA(d.x, d.y, z) + r1 * t * t + r0 * (1 - t) * (1 - t)), q = M.rapportSud(d.x, d.y, z), n = 2 * v / (1 + q); V.push([z, n, n * q]); mx = Math.max(mx, n); }
  const x = v => g + v / mx * (W - g - dr), L = k => V.map(v => x(v[k]).toFixed(1) + ',' + y(v[0]).toFixed(1)).join(' '); s.setAttribute('viewBox', `0 0 ${W} ${H}`);
  s.innerHTML = `<polygon points="${g},${y(a0)} ${L(1)} ${g},${y(a1)}" fill="light-dark(#cfe6f6,#1f4a70)"/><polygon points="${g},${y(a0)} ${L(2)} ${g},${y(a1)}" fill="light-dark(#ffdcae,#6b4a1c)"/><polyline points="${L(1)}" fill="none" stroke="var(--bleu)" stroke-width="2.5"/><polyline points="${L(2)}" fill="none" stroke="light-dark(#b45f00,#ffb454)" stroke-width="2.5"/><line x1="${g}" x2="${g}" y1="${y(a1)}" y2="${y(a0)}" stroke="var(--sec)" stroke-width="1.5"/>
    <text x="${g - 7}" y="${y(a1) + 5}" text-anchor="end">${nf(a1)} m</text><text x="${g - 7}" y="${y(a0) + 4}" text-anchor="end">${nf(a0)} m</text>
    ${[V[24], V[12], V[0]].map((v, i) => { const xs = x(v[2]), xn = x(v[1]), serre = xn - xs < 58; return `<circle cx="${xn}" cy="${y(v[0])}" r="4" fill="var(--bleu)"/><text class="f" x="${xn + 9}" y="${y(v[0]) + 5}">${nf(Math.round(v[1]))} cm</text>${serre || i === 2 ? '' : `<circle cx="${xs}" cy="${y(v[0])}" r="4" fill="light-dark(#b45f00,#ffb454)"/><text class="s" x="${xs + 8}" y="${y(v[0]) + 5}">${nf(Math.round(v[2]))}</text>`}`; }).join('')}
    <text x="${g + 6}" y="${H - 1}" class="s">Versant sud</text><text x="${g + 92}" y="${H - 1}" class="nn">Versant nord</text>`;
}
function ouvrirParc(p) {
  sel = null; MU.uSel.value = -1; let a = 1e9, b = 1e9, c = -1e9, e = -1e9; for (const r of p.r) for (const q of r) { a = Math.min(a, q[0]); b = Math.min(b, q[1]); c = Math.max(c, q[0]); e = Math.max(e, q[1]); }
  M.aller(vueDom({ bb: [a, b, c, e] })); const pres = G.filter(d => d.x > a - 500 && d.x < c + 500 && d.y > b - 500 && d.y < e + 500).sort((u, v) => v.kmT - u.kmT).slice(0, 8), S0 = som.filter(s => s[2] > a && s[2] < c && s[3] > b && s[3] < e && dans(p.r, s[2], s[3])).sort((u, v) => v[1] - u[1]).slice(0, 6);
  montrer(tete(p.n, E(pays(p.p))) + (p.an || p.ar ? `<section><div class="chif">${p.an ? `<div><b>${p.an}</b><span>année de création</span></div>` : ''}${p.ar ? `<div><b>${nf(p.ar)} km²</b><span>de superficie${p.p === 'FR' ? ' (cœur)' : ''}</span></div>` : ''}</div></section>` : '') +
    (S0.length ? `<section><h3>Sommets du parc</h3><div class="puces">${S0.map((s, i) => `<button data-s="${i}">${E(s[0])} <small>${nf(s[1])} m</small></button>`).join('')}</div></section>` : '') + (pres.length ? `<section><h3>Domaines skiables proches</h3><div class="puces">${pres.map((d, i) => `<button data-d="${i}">${E(d.n)}</button>`).join('')}</div></section>` : '') +
    `<section>${p.ok ? `<p class="note" style="margin:0">Limites officielles (${p.p === 'SI' ? 'registre slovène des zones protégées, CDDA' : p.p === 'FR' && p.t === 'coeur' ? 'INPN' : 'OpenStreetMap'}).</p>` : `<p class="note" style="margin:0">Contour approché, calé sur les crêtes et les vallées. Ne pas l'utiliser pour connaître la réglementation d'un lieu.</p>`}</section>${p.u ? `<section class="agir"><a href="${E(p.u)}" target="_blank" rel="noopener">Site du parc</a></section>` : ''}`);
  fiche.querySelectorAll('[data-d]').forEach(b => b.onclick = () => ouvrirDom(pres[+b.dataset.d])); fiche.querySelectorAll('[data-s]').forEach(b => b.onclick = () => { const s = S0[+b.dataset.s]; ouvrirPoint(s[0], s[2], s[3], s[1], 'Sommet'); });
}
const dans = (R, x, y) => { let c = false; for (const r of R) for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > y) !== (r[j][1] > y) && x < (r[j][0] - r[i][0]) * (y - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };
function ouvrirPoint(n, x, y, h, t, sm) {
  sel = null; MU.uSel.value = -1; M.aller({ x: wx(x), z: wz(y), d: t === 'Ville' ? 24 : t === 'Station' || t === 'Station de mesure' ? 9 : 7.5, p: t === 'Sommet' ? 27 : 36 }); const alt = h ?? Math.round(M.sol(x, y)), v = M.neigeA(x, y, alt), pres = G.map(d => [d, Math.hypot(d.x - x, d.y - y) * S]).filter(a => a[1] < 40).sort((a, b) => a[1] - b[1]).slice(0, 6);
  montrer(tete(n, t) + `<section><div class="chif"><div><b>${nf(alt)} m</b><span>d'altitude</span></div><div>${sm && sm.r ? `<b>${nf(sm.h)} cm</b><span>de neige mesurée le ${dateF(J.actuel.d)}, ${E(sm.r)}</span>` : `<b>${cmA(v)} cm</b><span>de neige, estimation du ${dateF(J.actuel.d)}</span>`}</div></div></section>` + (pres.length ? `<section><h3>Domaines skiables à moins de 40 km</h3><div class="puces">${pres.map((a, i) => `<button data-d="${i}">${E(a[0].n)} <small>${nf(a[1])} km</small></button>`).join('')}</div></section>` : ''));
  fiche.querySelectorAll('[data-d]').forEach(b => b.onclick = () => ouvrirDom(pres[+b.dataset.d][0]));
}

// ───── clic et survol du terrain
function piste(p, sx, sy, tol) { // tracé le plus proche à l'écran
  if (M.cur.d > 95) return null; let best = null, bd = tol * tol; const X = p.px, Y = p.py, R = Math.max(12, p.d / S * .03), o = {};
  for (const k of M.morceaux) { const ox = k.cx * 2048, oy = k.cy * 2048; if (X < ox - 400 || X > ox + 2448 || Y < oy - 400 || Y > oy + 2448) continue;
    for (const f of k.F) { if (f.t < 10 ? !M.dif[Math.min(f.t, 5)] : !M.lifts) continue; const Q = f.P; for (let i = 0; i < Q.length - 3; i += 3) { const x = ox + Q[i] / 8, y = oy + Q[i + 1] / 8; if (Math.abs(x - X) > R || Math.abs(y - Y) > R) continue; M.ecran(x, y, Q[i + 2], o); const ax = o.x, ay = o.y; M.ecran(ox + Q[i + 3] / 8, oy + Q[i + 4] / 8, Q[i + 5], o); const dx = o.x - ax, dy = o.y - ay, t = clamp(((sx - ax) * dx + (sy - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1), d = (ax + dx * t - sx) ** 2 + (ay + dy * t - sy) ** 2; if (d < bd) { bd = d; best = { f, k }; } } } }
  return best;
}
const txtPiste = f => { let a = 1e9, b = 0; for (let i = 2; i < f.P.length; i += 3) { a = Math.min(a, f.P[i]); b = Math.max(b, f.P[i]); } return `<b>${E(f.n || (f.t < 10 ? 'Piste sans nom' : LIFT[f.t]))}</b>${f.t < 10 ? (f.t === 4 ? 'Itinéraire hors-piste' : 'Piste ' + DIF1[f.t]) : f.n ? LIFT[f.t] : 'Remontée'} · ${nf(f.L, 1)} km · ${nf(b - a)} m de dénivelé<br>${nf(a)} → ${nf(b)} m`; };
let fixe = false; const bul = (h, p, fx = false) => { fixe = fx; const b = $('bulle'); b.classList.toggle('fixe', fx); b.innerHTML = h; b.hidden = false; b.style.transform = `translate(${clamp(p.x + 14, 8, M.w - 284)}px,${clamp(p.y + 14, 8, M.h - 110)}px)`; };
M.surClic = p => { const q = M.viser(p.x, p.y); if (!q) return; const f = piste(q, p.x, p.y, 13); if (f) { bul(txtPiste(f.f) + (f.f.t < 10 && f.f.L > .25 ? '<button class="p" id="desc">Descendre cette piste</button>' : ''), p, true); if ($('desc')) $('desc').onclick = () => descente(f); return; } fixe = false; $('bulle').hidden = true; const d = G.find(d => d.r && q.px > d.bb[0] && q.px < d.bb[2] && q.py > d.bb[1] && q.py < d.bb[3] && dans(d.r, q.px, q.py)); if (d && d !== sel) ouvrirDom(d); };
let tS = 0; M.surMouv = (p, n) => { const t = performance.now(); if (n || t - tS < 70) { if (n && !fixe) $('bulle').hidden = true; return; } tS = t; if (M.fly) return; const q = M.viser(p.x, p.y); if (!q) { $('info').textContent = ''; if (!fixe) $('bulle').hidden = true; return; } const v = M.neigeA(q.px, q.py, q.h); const o = obsA(q.px, q.py); $('info').textContent = `${nf(q.h)} m · ${o && o.f < .12 ? 'sans neige' : `neige ${cmA(o ? Math.max(v, 5) : v)} cm${o && o.f < .6 ? ' par plaques' : ''}`}${o ? ` · satellite du ${jc(o.d)}` : ''}`; if (!MOBILE && !fixe) { const f = piste(q, p.x, p.y, 8); f ? bul(txtPiste(f.f), p) : $('bulle').hidden = true; } };

// ───── hors ligne et position
const mo = o => nf(o / 1e6, 0) + ' Mo';
function boutonHL(d) {
  const b = $('hl'), n = $('hln'); if (!b) return; const x = HL.trouve(d), dit = t => { n.textContent = t; };
  b.textContent = HL.cours === d.id ? 'Enregistrement…' : x ? x.perime ? "Refaire l'enregistrement" : 'Enregistré hors ligne ✓' : 'Enregistrer hors ligne'; b.disabled = HL.cours !== null && HL.cours !== -1;
  dit(x && !x.perime ? `Disponible sans réseau : relief, pistes et neige du ${dateF(x.jour)}. Mis à jour à chaque ouverture avec du réseau.` : x ? 'Le relief a changé depuis cet enregistrement.' : `${mo(HL.poids(d))} à garder sur cet appareil : relief, pistes et neige du jour.${HL.iphone ? " Sur iPhone, installe d'abord la carte (Partager, puis Sur l'écran d'accueil) et enregistre depuis son icône : sinon Safari peut tout effacer après 7 jours sans visite." : ''}`);
  b.onclick = async () => {
    if (x && !x.perime) { if (b.dataset.sur) { await HL.supprimer(d.id); return; } b.dataset.sur = 1; b.textContent = 'Appuie encore pour retirer'; setTimeout(() => { if (b.isConnected && b.dataset.sur) { delete b.dataset.sur; b.textContent = 'Enregistré hors ligne ✓'; } }, 4000); return; }
    b.disabled = true; b.textContent = 'Enregistrement…'; const maj = p => { const q = $('hl'); if (q && sel === d) q.textContent = `Enregistrement : ${Math.round(p * 100)} %`; };
    try { await HL.enregistrer(d, maj); } catch (e) { if (sel === d && $('hln')) { boutonHL(d); $('hln').textContent = e.message; } }
  };
}
let invite = null; addEventListener('beforeinstallprompt', e => { e.preventDefault(); invite = e; reserve(); }); addEventListener('appinstalled', () => { invite = null; reserve(); });
function reserve() { // liste des domaines enregistrés, dans les calques
  const z = $('hls'); if (!HL.possible) { z.innerHTML = '<p class="src">Ce navigateur ne permet pas le mode hors ligne.</p>'; return; } const t = HL.liste.reduce((a, x) => a + x.o, 0) + (HL.liste[0] ? HL.liste[0].s : 0);
  z.innerHTML = (HL.liste.length ? HL.liste.map((x, i) => `<p class="hl"><button data-va="${i}">${E(x.n)}</button><span>${x.perime ? 'à refaire' : mo(x.o)}</span><button data-ot="${i}" aria-label="Retirer ${E(x.n)}">Retirer</button></p>`).join('') + `<p class="src">${mo(t)} en tout, partie commune comprise. Neige du ${dateF(HL.liste[0].jour)}.</p>` : `<p class="src">Ouvre la fiche d'un domaine, puis « Enregistrer hors ligne ».</p>`) + (invite ? '<div class="agir"><button id="inst">Installer la carte</button></div>' : '');
  z.querySelectorAll('[data-ot]').forEach(b => b.onclick = () => HL.supprimer(HL.liste[+b.dataset.ot].id)); z.querySelectorAll('[data-va]').forEach(b => b.onclick = () => { const x = HL.liste[+b.dataset.va], d = D.find(q => q.id === x.id); d && ouvrirDom(d); }); if ($('inst')) $('inst').onclick = () => { invite.prompt(); invite = null; reserve(); };
}
HL.surChange = () => { reserve(); reseau(); if (sel && !fiche.hidden) boutonHL(sel); };
function reseau() { const h = $('hors'), off = !navigator.onLine, L = HL.liste.filter(x => !x.perime); h.hidden = !off; if (off) h.textContent = L.length ? 'Hors ligne : ' + L.map(x => x.n).join(', ') : 'Hors ligne : aucun domaine enregistré'; }
addEventListener('offline', reseau); addEventListener('online', () => { reseau(); M.relancer(); setTimeout(HL.rafraichir, 4000); });
const copierVue = (t, b, sansVue) => { if (POS.actif && !sansVue) { const a = b.textContent; b.textContent = 'Éteins ta position avant de partager'; setTimeout(() => { b.textContent = a; }, 2600); return; } copier(t, b); }; // le lien d'une vue contient l'endroit affiché
POS.surTexte = (t, erreur) => {
  const z = $('posi'); if (t === null) { z.hidden = true; return; } z.hidden = false; z.classList.toggle('err', !!erreur);
  if (typeof t === 'string') { z.textContent = t; if (erreur) setTimeout(() => { if (z.textContent === t) z.hidden = true; }, 9000); return; }
  z.innerHTML = `<b>${t.f ? 'Près de ' + E(t.f.n || (t.f.t < 10 ? 'une piste sans nom' : LIFT[t.f.t].toLowerCase())) : `Aucune piste à moins de ${t.lim} m`}</b>${t.f && t.f.t < 10 ? `<i style="background:${COL[t.f.t]}"></i>${DIF1[t.f.t]}` : ''}<span>${nf(t.alt)} m, à ${nf(t.pre)} m près</span>`;
};
POS.surEtat = () => { const b = $('ici'); b.setAttribute('aria-pressed', POS.suivi); b.classList.toggle('actif', POS.actif); b.setAttribute('aria-label', !POS.actif ? 'Ma position' : POS.suivi ? 'Éteindre ma position' : 'Revenir à ma position'); };
$('ici').onclick = POS.bouton;

// ───── commandes
const modeA = m => { M.mode = m; MU.uMode.value = m === 3 ? 0 : m; MU.uEte.value = m === 3 ? 1 : 0; if (!!M.ete !== (m === 3)) { M.ete = m === 3; M.soleilMaj(); } neigeOn(); if (m === 3) { if (OPT.ete) M.satellite('data/ete.jpg'); M.satellite('data/satellite.jpg', [5459.4, 8871, 3178.8, 2238.2]); } document.querySelectorAll('[data-mode]').forEach(x => x.setAttribute('aria-pressed', +x.dataset.mode === m)); legende(); M.dirty = true; garder({ mode: m }); }, neigeOn = () => { MU.uNeige.value = M.mode === 3 ? 0 : $('k-neige').checked ? 1 : 0; };
document.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => modeA(+b.dataset.mode));
const legende = () => { const L = M.mode === 1 ? [['#a8997a', '0'], ['#ede5b8', '10'], ['#a8dbdb', '30'], ['#54aedb', '65'], ['#296bc7', '115'], ['#3d3399', '185'], ['#8f298c', '270 cm']] : M.mode === 2 ? [['#ccd1d4', '< 30°'], ['#fadb4d', '30–35'], ['#f28c26', '35–40'], ['#db2e33', '40–45'], ['#7a2e8c', '> 45°']] : null; if (M.mode === 3) { $('leg').hidden = false; $('leg').innerHTML = '<p>' + (OPT.ete ? "Images Sentinel-2 d'été, sans nuages." : "Image Sentinel-2 de l'été 2025 de Tignes à Cervinia. Ailleurs : rendu d'été calculé.") + '</p>'; return; } $('leg').hidden = !L; if (L) $('leg').innerHTML = '<div>' + L.map(l => `<span style="--c:${l[0]}">${l[1]}</span>`).join('') + '</div><p>' + (M.mode === 1 ? (vueOn() > .3 ? 'Étendue vue par satellite, hauteur estimée' : 'Estimation') + ' entre les relevés, sans le vent ni la neige de culture' : 'Pentes lissées à 26 m : ne remplace ni une carte ni le bulletin d\'avalanche') + '</p>'; };
const hh = h => Math.floor(h) + ' h ' + String(Math.round(h % 1 * 60) % 60).padStart(2, '0'); $('heure').oninput = e => { M.setHeure(+e.target.value, false); $('hv').textContent = hh(+e.target.value); sync(e.target); }; $('heure').onchange = e => M.setHeure(+e.target.value, true);
$('exag').oninput = e => { M.relief = +e.target.value; $('ev').textContent = '× ' + nf(M.relief, 1); M.dirty = true; M.force = 1; sync(e.target); garder({ relief: M.relief }); };
const sync = s => { const o = $(s.id.endsWith('2') ? s.id.slice(0, -1) : s.id + '2'); if (o) o.value = s.value; };
$('plus').onclick = () => M.zoomer(.55); $('moins').onclick = () => M.zoomer(1 / .55); $('tout').onclick = () => { fermer(); M.aller(TOUT()); }; $('nord').onclick = () => M.aller({ ...M.goal, az: 0 }, 700); $('incl').onclick = () => M.aller({ ...M.goal, p: M.goal.p > 70 ? 40 : 88 }, 900);
$('pleinecran').onclick = () => { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.().catch(() => {}); }; if (!document.fullscreenEnabled) $('pleinecran').style.display = 'none';
const C = $('calques'), ck = (id, n, on, col) => `<label><input type="checkbox" id="k-${id}" ${on ? 'checked' : ''}>${col === 'rm' ? '<i class="rm"></i>' : col ? `<i style="background:${col}"></i>` : ''}${n}</label>`;
C.innerHTML = '<h3>Pistes et remontées</h3>' + DIF.map((n, i) => ck('d' + i, n, 1, COL[i])).join('') + ck('lift', 'Remontées', 1, 'rm') + '<h3>Repères</h3>' + ck('dom', 'Domaines skiables', 1) + ck('ris', "Risque d'avalanche", 0) + ck('sta', 'Stations de mesure', 0) + ck('cam', 'Webcams', 1) + ck('som', 'Sommets', 1) + ck('mas', 'Massifs', 1) + ck('vil', 'Villes et stations', 1) + ck('par', 'Parcs nationaux et régionaux', 1) + ck('front', 'Frontières', 1) + ck('eau', "Cours d'eau", 1) + '<h3>Paysage</h3>' + ck('neige', 'Neige réelle', 1) + ck('vue', 'Étendue vue par satellite', 1) + `<label class="gl">Soleil <input id="heure2" type="range" min="7.9" max="16.9" step="0.05" value="10.6"></label><label class="gl">Relief <input id="exag2" type="range" min="1" max="3" step="0.1" value="1.5"></label><h3>Hors ligne</h3><div id="hls"></div><h3>Partage et mesure</h3><div class="agir"><button id="lv">Copier le lien de la vue</button><button id="mes">Mesurer la fluidité</button></div><p class="src" id="mesr"></p><h3>Sources</h3><p class="src">Relief : Sonny, modèle LiDAR à 1″ (CC BY 4.0) et NASA SRTM ; à 8 m autour de Davos, Arosa, Laax et Flumserberg, swissALTI3D © swisstopo ; à 7 m sur les dix domaines les plus fréquentés, Mapterhorn (IGN, BEV, Land Salzburg, provinces de Bolzano et de Trente, swisstopo). Pistes, remontées, sommets : © contributeurs OpenStreetMap (ODbL), via OpenSkiMap et OpenSkiStats. Forêts et rivières : calculées à partir du relief. Parcs : INPN, CDDA (CC BY 4.0) et OpenStreetMap ; la fiche d'un parc signale un contour approché. Villes : GeoNames. Glaciers : Natural Earth. Étendue de la neige : informations du service Copernicus Land Monitoring de l'Union européenne (Fractional Snow Cover, 20 m), assemblées sur 14 jours. Images d'été : données Copernicus Sentinel-2 modifiées, via Mapterhorn. Stations de mesure : SLF (CC BY 4.0), GeoSphere Austria (CC BY 4.0) et services d'avalanche des Alpes orientales, via avalanche.report ; le réseau est indiqué sur chaque station. Ouverture et bulletins français : <a class="lien" href="https://skiradar.fr" target="_blank" rel="noopener">skiradar.fr</a>. Risque : services d'avalanche européens (EAWS) ; versants : Météo-France.</p><h3>Confidentialité</h3><p class="src">Aucun compte, aucun cookie, aucune mesure d'audience. Les réglages, les favoris et les domaines enregistrés hors ligne restent dans ce navigateur. Ta position, si tu l'actives, reste dans la page : elle n'est ni envoyée, ni enregistrée. L'hébergeur voit seulement quels morceaux de relief sont téléchargés autour de l'endroit affiché. Site personnel non commercial, hébergé par GitHub, Inc., 88 Colin P. Kelly Jr. Street, San Francisco, CA 94107, États-Unis.</p>`;
reserve(); $('heure2').oninput = e => { $('heure').value = e.target.value; $('heure').oninput({ target: $('heure') }); }; $('heure2').onchange = e => M.setHeure(+e.target.value, true); $('hbtn').onclick = () => { hOuvert = !hOuvert; histo(); }; $('hr').oninput = e => { const d = J.dates[+e.target.value]; $('hj').textContent = dateF(d, { day: 'numeric', month: 'long', year: 'numeric' }); clearTimeout(tJ); tJ = setTimeout(() => J.charger(d).then(j => j && J.montrer(j)).catch(() => { $('hj').textContent = 'Ce jour ne se charge pas.'; }), 90); }; let tJ = 0;
$('lv').onclick = e => copierVue(LIEN + '#' + lienVue(), e.target); $('mes').onclick = mesurer;
$('exag2').oninput = e => { $('exag').value = e.target.value; $('exag').oninput({ target: $('exag') }); };
C.onchange = e => { const k = e.target.id.slice(2), on = e.target.checked ? 1 : 0; if (e.target.type !== 'checkbox') return; if (/^d\d$/.test(k)) M.dif[+k[1]] = on; else if (k === 'lift') M.lifts = on; else if (k === 'front') M.front = on; else if (k === 'eau') M.eau = on; else if (k === 'neige') neigeOn(); else { cal[k] = on; if (k === 'par') { M.parcs = on; MU.uParc.value = on; } if (k === 'dom') MU.uDomA.value = on; if (k === 'vue' && J.actuel) J.surJour(J.actuel); if (k === 'ris') for (const l of Lb) if (l.el && l.t === 'dom') { l.el.remove(); l.el = null; l.v = 0; } } garder({ cal, dif: M.dif, li: [M.lifts, M.front, M.eau, $('k-neige').checked ? 1 : 0] }); M.force = 1; M.dirty = true; };
function reglages() { // remet les réglages de la dernière visite
  if (MEM.dif) MEM.dif.forEach((v, i) => { M.dif[i] = v; $('k-d' + i).checked = !!v; }); if (MEM.li) { [M.lifts, M.front, M.eau] = MEM.li; $('k-lift').checked = !!M.lifts; $('k-front').checked = !!M.front; $('k-eau').checked = !!M.eau; $('k-neige').checked = !!MEM.li[3]; }
  for (const k in cal) if ($('k-' + k)) $('k-' + k).checked = !!cal[k]; M.parcs = cal.par; MU.uParc.value = cal.par; MU.uDomA.value = cal.dom; if (MEM.relief) { $('exag').value = MEM.relief; $('exag').oninput({ target: $('exag') }); } modeA(MEM.mode || 0);
}
async function mesurer() { // deux trajets identiques d'un appareil à l'autre
  const b = $('mes'), o = $('mesr'); b.disabled = true; o.textContent = 'Mesure en cours, 12 secondes…'; $('calques').hidden = true; fermer(); const va = (g, ms) => new Promise(ok => { M.aller(g, ms); M.apres = ok; }), v = n => vueDom(G.find(d => d.n === n));
  await va({ ...v('Les 3 Vallées'), az: 0 }, 1500); M.sonde = []; await va({ ...v("Tignes – Val d'Isère"), d: 14, p: 24, az: 70 }, 5000); await va({ ...v('Chamonix – Brévent-Flégère'), d: 18, p: 22, az: 140 }, 5500); const t = M.sonde.slice(5).sort((x, y) => x - y); M.sonde = null; const moy = 1000 / (t.reduce((x, y) => x + y, 0) / t.length), bas = 1000 / t[Math.floor(t.length * .99)];
  const g = M.R.getContext(), e = g.getExtension('WEBGL_debug_renderer_info'); o.innerHTML = `<b>${nf(moy)} images/s en moyenne, ${nf(bas)} au pire 1 %.</b> Premier affichage : ${nf(prem / 1000, 1)} s. Relief net à l'ouverture d'une fiche : ${netT ? nf(netT / 1000, 1) + ' s, vol compris' : 'ouvre une fiche pour le mesurer'}. Cibles : 50 images/s sur PC, 30 sur téléphone, 3 s et 2 s. ${M.w} × ${M.h}, ${E(e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'carte graphique non indiquée')}.`; b.disabled = false; $('calques').hidden = false; $('calq').setAttribute('aria-expanded', true); o.scrollIntoView({ block: 'center' });
}
$('calq').onclick = () => { C.hidden = !C.hidden; $('calq').setAttribute('aria-expanded', !C.hidden); }; $('vue').addEventListener('pointerdown', () => { if (!C.hidden) { C.hidden = true; $('calq').setAttribute('aria-expanded', false); } if (M.w < 720) $('gauche').classList.add('plie'); });
$('gl').addEventListener('webglcontextlost', e => { e.preventDefault(); const c = document.createElement('div'); c.id = 'charge'; c.innerHTML = '<p>Affichage 3D interrompu</p><p>Recharge la page pour le relancer.</p>'; document.body.append(c); });
}
