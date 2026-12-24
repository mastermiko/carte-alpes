'use strict';
// Position du visiteur, après son accord. Elle reste dans la page : jamais envoyée, ni enregistrée, ni écrite dans l'adresse.
{
const S = .026549, K = 256 * 4096, px = (lo, la) => [(lo + 180) / 360 * K - 263 * 2048, (1 - Math.asinh(Math.tan(la * Math.PI / 180)) / Math.PI) / 2 * K - 178 * 2048];
const ZONE = [500, 300, 32768 - 900, 20480 - 1900]; // limites de la carte, en pixels
const POS = window.POS = { actif: false, suivi: false, p: null, surTexte: null, surEtat: null, vol: null, possible: 'geolocation' in navigator && isSecureContext };
let hTexte = 0, veille = null, svg, cercle, point, fleche, centre = null, arret = null; const o = {};
const dire = (h, erreur) => POS.surTexte && POS.surTexte(h, erreur), etat = () => { POS.surEtat && POS.surEtat(); M.dirty = true; };
const ERR = { 1: 'Position refusée. Autorise-la pour ce site dans les réglages du navigateur, puis réessaie.', 2: 'Position introuvable. Vérifie que la localisation du téléphone est activée.', 3: 'Position longue à obtenir. Place-toi à ciel ouvert.' };

function creer() {
  if (svg) return; const N = 'http://www.w3.org/2000/svg'; svg = document.createElementNS(N, 'svg'); svg.id = 'moi'; svg.setAttribute('aria-hidden', 'true');
  cercle = document.createElementNS(N, 'polygon'); point = document.createElementNS(N, 'g'); fleche = document.createElementNS(N, 'path'); fleche.setAttribute('d', 'M0-23L8-9H-8z'); const c = document.createElementNS(N, 'circle'); c.setAttribute('r', 9); point.append(fleche, c); svg.append(cercle, point); document.getElementById('vue').append(svg);
}
function recue(r) {
  const c = r.coords, [x, y] = px(c.longitude, c.latitude); if (!isFinite(x + y)) return;
  if (x < ZONE[0] || y < ZONE[1] || x > ZONE[2] || y > ZONE[3]) { POS.arreter(); dire('Tu es en dehors de la carte : elle couvre seulement les Alpes.', true); return; }
  const premier = !POS.p; POS.p = { x, y, pre: Math.max(3, c.accuracy || 50), cap: c.speed > .8 && c.heading != null && isFinite(c.heading) ? c.heading : null };
  if (premier) POS.recentrer(); else if (POS.suivi && !M.fly) { M.goal.x = wxy(x, 0); M.goal.z = wxy(y, 1); centre = [M.goal.x, M.goal.z]; }
  texte(); etat();
}
const wxy = (v, axe) => (v - (axe ? 10240 : 16384)) * S;
function texte() {
  const p = POS.p; if (!p) return; const h = M.sol(p.x, p.y), f = proche(p.x, p.y), lim = Math.max(35, Math.min(80, p.pre)); hTexte = h; dire({ alt: Math.round(h), pre: Math.round(p.pre), f: f && f.d <= lim ? f.f : null, lim: Math.round(lim) });
}
// piste ou remontée la plus proche : { f, d en mètres }
function proche(X, Y) {
  let b = null, bd = 1e9; const m = 400 / (S * 1000); for (const k of M.morceaux) { const ox = k.cx * 2048, oy = k.cy * 2048; if (X < ox - 400 || X > ox + 2448 || Y < oy - 400 || Y > oy + 2448) continue;
    for (const f of k.F) { const Q = f.P; for (let i = 0; i < Q.length - 3; i += 3) { const ax = ox + Q[i] / 8 - X, ay = oy + Q[i + 1] / 8 - Y; if (Math.abs(ax) > m || Math.abs(ay) > m) continue; const dx = ox + Q[i + 3] / 8 - X - ax, dy = oy + Q[i + 4] / 8 - Y - ay, n = dx * dx + dy * dy, t = n ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / n)) : 0, d = Math.hypot(ax + dx * t, ay + dy * t) + (f.t >= 10 ? .15 : 0); if (d < bd) { bd = d; b = f; } } } }
  return b && { f: b, d: bd * S * 1000 };
}
POS.proche = proche;
const echec = e => { if (e.code === 1) { dire(ERR[1], true); POS.arreter(true); return; } if (POS.p) { if (e.code === 2) dire('Signal perdu : dernière position connue affichée.'); return; } dire(ERR[e.code] || ERR[2]); }; // coupures passagères : la veille continue
const veiller = () => { if (veille === null) veille = navigator.geolocation.watchPosition(recue, echec, { enableHighAccuracy: true, maximumAge: 2000, timeout: 25000 }); }, taire = () => { if (veille !== null) navigator.geolocation.clearWatch(veille); veille = null; };
POS.demarrer = function () { if (!POS.possible) { dire('Ce navigateur ne donne pas la position.', true); return; } creer(); POS.actif = true; POS.suivi = true; dire('Recherche de ta position…'); veiller(); etat(); };
POS.arreter = function (garde) { taire(); POS.actif = POS.suivi = false; POS.p = null; centre = null; if (svg) svg.style.display = 'none'; if (!garde) dire(null); etat(); };
POS.recentrer = function () { const p = POS.p; if (!p) return; POS.suivi = true; const g = { x: wxy(p.x, 0), z: wxy(p.y, 1), d: Math.min(M.goal.d, 3), p: Math.min(M.goal.p, 55) }; centre = [g.x, g.z]; M.aller(g); etat(); };
POS.bouton = () => !POS.actif ? POS.demarrer() : POS.suivi || !POS.p ? POS.arreter() : POS.recentrer(); // éteint -> suivi ; carte déplacée -> recentrer ; suivi -> éteint
document.addEventListener('visibilitychange', () => { if (!POS.actif) return; clearTimeout(arret); if (document.hidden) arret = setTimeout(taire, 60000); else veiller(); }); // économise la batterie
POS.dessiner = function () { // à chaque image : cercle de précision posé sur le relief, point et cap
  const p = POS.p; if (!svg) return; if (!p || M.desc) { svg.style.display = 'none'; return; } svg.style.display = '';
  if (POS.suivi && !M.fly && centre && Math.hypot(M.goal.x - centre[0], M.goal.z - centre[1]) > M.goal.d * .04) { POS.suivi = false; etat(); }
  const h = M.sol(p.x, p.y); if (Math.abs(h - hTexte) > 4 && !M.fly) texte(); M.ecran(p.x, p.y, h, o); const vu = o.ok, x = o.x, y = o.y; point.style.display = vu ? '' : 'none'; if (vu) { point.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`); point.style.opacity = M.cache(p.x, p.y, h) ? .45 : 1; fleche.style.display = p.cap === null ? 'none' : ''; if (p.cap !== null) fleche.setAttribute('transform', `rotate(${(p.cap - M.cur.az).toFixed(0)})`); }
  const r = p.pre / 1000 / S; let t = '', ok = vu; for (let i = 0; i < 36 && ok; i++) { const a = i * Math.PI / 18, X = p.x + Math.cos(a) * r, Y = p.y + Math.sin(a) * r; M.ecran(X, Y, M.sol(X, Y), o); ok = o.d > .02; t += o.x.toFixed(1) + ',' + o.y.toFixed(1) + ' '; } cercle.style.display = ok ? '' : 'none'; if (ok) cercle.setAttribute('points', t);
};
}
