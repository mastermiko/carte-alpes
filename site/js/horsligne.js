'use strict';
// Domaines enregistrés pour une utilisation sans réseau. Les fichiers restent dans le navigateur (Cache Storage) ; sw.js les sert.
{
const CLE = 'alpes-hors-ligne', SOCLE = 'alpes-socle', S = .026549, MARGE = { 9: 40, 10: 18, 11: 8, 12: 3, 13: .6, 14: .6 }; // km autour du domaine, par niveau de relief
const FIXES = ['./', 'style.css', 'favicon.svg', 'manifest.webmanifest', 'icones/192.png', 'js/moteur.js', 'js/rendu.js', 'js/decor.js', 'js/tunnels.js', 'js/descente.js', 'js/reseau.js', 'js/reperes.js', 'js/itineraire.js', 'data/tunnels.json', 'js/jour.js', 'js/horsligne.js', 'js/position.js', 'js/interface.js', 'js/relief-worker.js', 'js/neige-worker.js', 'lib/three.min.js',
  ...[400, 500, 600].map(p => `lib/barlow-latin-${p}-normal.woff2`), ...[700, 800].map(p => `lib/big-shoulders-latin-${p}-normal.woff2`),
  ...['relief', 'relief-fin', 'neige', 'domaines', 'lieux', 'lieux-dits', 'jours', 'options', 'contours', 'parcs', 'sommets', 'regions', 'parcs-lignes', 'pistes_noms', 'decor'].map(n => `data/${n}.json`), 'data/glaciers.png', 'data/foret.jpg', 'data/lignes.png', 'data/pistes.png', 'relief/base.png'];
const lire = () => { try { const L = JSON.parse(localStorage.getItem(CLE)); return Array.isArray(L) ? L.filter(x => x && Number.isInteger(x.id) && typeof x.n === 'string') : []; } catch { return []; } };
const ecrire = () => { try { localStorage.setItem(CLE, JSON.stringify(HL.liste)); } catch { /* stockage indisponible */ } };
const HL = window.HL = { liste: lire(), cours: null, possible: 'serviceWorker' in navigator && 'caches' in window && isSecureContext, index: {}, surChange: null, jours: [], plus: [], plusO: 0 }; // plus : fichiers communs présents seulement certains jours (neige vue par satellite)
const nomDom = id => 'alpes-dom-' + id, change = () => { ecrire(); HL.surChange && HL.surChange(); };
const empreinte = o => { let h = 5381; const t = JSON.stringify(o); for (let i = 0; i < t.length; i++) h = (h * 33 ^ t.charCodeAt(i)) >>> 0; return h.toString(36) + t.length.toString(36); };
HL.trouve = d => HL.liste.find(x => x.id === d.id);
HL.iphone = 'standalone' in navigator && !navigator.standalone; // Safari sur iPhone et iPad, carte non installée

// Index du relief : s'il a changé depuis l'enregistrement, les dalles gardées ne correspondent plus et sont retirées
HL.relief = async function (nom, idx) {
  HL.index[nom] = idx; if (!HL.liste.length) return; const e = empreinte(idx), k = 'v_' + nom; let retire = false;
  for (const x of HL.liste) if (x[k] && x[k] !== e) { await caches.delete(nomDom(x.id)); x.perime = 1; retire = true; }
  if (retire) { await (await caches.open(SOCLE)).delete('relief/base.png'); change(); }
};
HL.paquets = function (d) { // dalles de relief qui touchent le domaine, avec une marge plus large pour les niveaux lointains
  const b = d.bb, R = []; for (const [f, L] of [...(HL.index.relief || []), ...(HL.index.fin || [])]) {
    if (f === 'base') continue; let o = 0, ok = false; for (const [z, x, y, , n] of L) { const m = (MARGE[z] || 0) / S, c = 256 * 2 ** (12 - z); o += n; ok = ok || x * c < b[2] + m && (x + 1) * c > b[0] - m && y * c < b[3] + m && (y + 1) * c > b[1] - m; }
    if (ok) R.push({ u: `relief/${f}.png`, o });
  } const o = (HL.index.decor || {})[d.id]; if (o) for (const [e, k] of [['bin', .1], ['webp', .9]]) R.push({ u: `decor/${d.id}.${e}`, o: o * k }); return R; // bâtiments, remontées et forêt du domaine
};
HL.poids = d => { const p = HL.paquets(d); return p.reduce((a, x) => a + x.o, 0) + (HL.liste.length ? 0 : 11.2e6 + HL.plusO); };
const socle = () => [...FIXES, ...HL.plus, ...new Set(HL.jours.map(j => `data/jours/${j}.json`))];

async function telecharger(L, nom, mode, suivi) { // range dans une réserve d'essai, renommée seulement si tout est arrivé
  const c = await caches.open(nom), F = [...L]; let octets = 0;
  const un = async () => { for (let u; (u = F.shift());) { const r = await fetch(u, { cache: mode }); if (!r.ok) throw new Error(u + ' : ' + r.status); const b = await r.blob(); octets += b.size; await c.put(u, new Response(b, { headers: { 'Content-Type': r.headers.get('Content-Type') || '' } })); suivi && suivi(b.size); } };
  await Promise.all([un(), un(), un(), un()]); return octets;
}
async function basculer(de, vers) {
  const a = await caches.open(de), b = await caches.open(vers), K = await a.keys(), neuf = new Set(K.map(k => k.url)); for (const k of K) await b.put(k, await a.match(k)); for (const k of await b.keys()) if (!neuf.has(k.url)) await b.delete(k); await caches.delete(de);
}
HL.enregistrer = async function (d, suivi) {
  if (!HL.possible) throw new Error('Ce navigateur ne permet pas le mode hors ligne.'); if (HL.cours) throw new Error('Un enregistrement est déjà en cours.'); if (!HL.index.fin) throw new Error('Le relief finit de se charger. Réessaie dans un instant.');
  HL.cours = d.id; const eS = SOCLE + '-essai', eD = nomDom(d.id) + '-essai';
  try {
    const P = HL.paquets(d), prevu = P.reduce((a, x) => a + x.o, 0) + 11.2e6 + HL.plusO, q = navigator.storage && navigator.storage.estimate ? await navigator.storage.estimate().catch(() => null) : null;
    if (q && q.quota && q.quota - q.usage < prevu * 1.3) throw new Error(`Place insuffisante : il faut ${Math.ceil(prevu * 1.3 / 1e6)} Mo libres.`);
    navigator.storage && navigator.storage.persist && navigator.storage.persist().catch(() => {});
    try { await navigator.serviceWorker.register('sw.js', { scope: './' }); await Promise.race([navigator.serviceWorker.ready, new Promise((_, ko) => setTimeout(ko, 15000))]); } catch { throw new Error('Ce navigateur bloque le mode hors ligne. Ouvre la carte dans Chrome, Safari ou Firefox.'); }
    await caches.delete(eS); await caches.delete(eD); let n = 0; const s = o => { n += o; suivi && suivi(Math.min(1, n / prevu)); };
    let a, b; try { a = await telecharger(socle(), eS, 'no-cache', s); b = await telecharger(P.map(x => x.u), eD, 'no-cache', s); } catch { throw new Error("Enregistrement interrompu : le réseau a manqué. Rien n'est gardé, réessaie."); }
    await basculer(eD, nomDom(d.id)); await basculer(eS, SOCLE);
    HL.liste = [{ id: d.id, n: d.n, o: b, s: a, le: new Date().toISOString(), jour: HL.jours.at(-1) || '', v_relief: empreinte(HL.index.relief), v_fin: empreinte(HL.index.fin) }, ...HL.liste.filter(x => x.id !== d.id)]; change();
  } finally { HL.cours = null; caches.delete(eS); caches.delete(eD); HL.surChange && HL.surChange(); }
};
HL.supprimer = async function (id) {
  await caches.delete(nomDom(id)); HL.liste = HL.liste.filter(x => x.id !== id); change();
  if (!HL.liste.length) { await caches.delete(SOCLE); for (const r of await navigator.serviceWorker.getRegistrations()) if (r.scope === new URL('./', location.href).href) await r.unregister(); }
};
// Avec du réseau, la partie commune (neige du jour, tracés, code) est remise à jour depuis ce que la page vient de charger
HL.rafraichir = async function () {
  if (!HL.possible || !HL.liste.length || HL.cours || !navigator.onLine) return; HL.cours = -1; const e = SOCLE + '-essai';
  try { await caches.delete(e); const o = await telecharger(socle(), e, 'force-cache'); await basculer(e, SOCLE); for (const x of HL.liste) { x.s = o; x.jour = HL.jours.at(-1) || x.jour; } change(); } catch { /* réseau perdu : l'enregistrement précédent reste en place */ } finally { HL.cours = null; caches.delete(e); }
};
}
