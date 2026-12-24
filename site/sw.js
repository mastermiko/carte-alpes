'use strict';
// Sert les fichiers enregistrés quand le réseau manque ou traîne. N'enregistre rien lui-même : tout est rangé par js/horsligne.js,
// à la demande du visiteur. Avec du réseau, les fichiers à jour passent en premier.
const BASE = new URL(self.registration.scope), locaux = new Set();
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== BASE.origin || !u.pathname.startsWith(BASE.pathname) || r.headers.has('range')) return;
  e.respondWith(servir(e, r, u));
});
async function chercher(cle) { // seulement dans les réserves de cette carte
  for (const n of await caches.keys()) if (n.startsWith('alpes-') && !n.endsWith('-essai')) { const g = await (await caches.open(n)).match(cle, { ignoreSearch: true, ignoreVary: true }); if (g) return g; }
  return null;
}
async function servir(e, r, u) {
  const page = r.mode === 'navigate', garde = await chercher(page ? BASE.href : u.origin + u.pathname);
  if (!garde) return fetch(r);
  if (u.pathname.includes('/relief/') || locaux.has(e.clientId)) return garde; // relief stable ; page ouverte hors ligne : fichiers du même enregistrement
  let sonne; const delai = new Promise(ok => { sonne = setTimeout(ok, page ? 3500 : 12000); });
  const reseau = fetch(r).then(x => x.ok ? x : null, () => null), rep = await Promise.race([reseau, delai]); clearTimeout(sonne);
  if (rep) return rep;
  if (page && e.resultingClientId) locaux.add(e.resultingClientId);
  return garde;
}
