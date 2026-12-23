// Modèle de neige : relevés ponctuels -> hauteur (cm) sur une grille est × sud × altitude, avec rapport versant sud / versant nord.
// Chaque relevé est rapporté au profil moyen des Alpes à la même altitude ; c'est ce rapport qui est interpolé.
const S = .026549, PXW = 32768, PXH = 20480, NX = 128, NY = 80, NZ = 24, ZMAX = 4800, C0 = 10, L2 = 64, HZ = 600;
const lisse = (a, b, v) => { v = Math.min(1, Math.max(0, (v - a) / (b - a))); return v * v * (3 - 2 * v); };
const sud0 = z => (1 - .5 * (1 - .55 * lisse(2300, 3100, z))) / 1.22; // rapport sud / nord sans mesure
function profil(O) {
  const G = []; let mx = 0;
  for (let k = 0; k <= 20; k++) { let a = 0, w = 1e-9; for (const o of O) { const e = (o.z - k * 250) / 280, p = o.w * Math.exp(-e * e); a += p * o.h; w += p; } mx = Math.max(mx, a / w); G.push(mx); }
  return z => { const t = Math.min(19.999, Math.max(0, z / 250)), i = t | 0; return G[i] + (G[i + 1] - G[i]) * (t - i); };
}
onmessage = ({ data: { id, obs, bra } }) => {
  const ref = obs.filter(o => o.s), g = profil(ref.length >= 40 ? ref : obs), n = obs.length;
  const X = new Float64Array(n), Y = new Float64Array(n), Z = new Float64Array(n), R = new Float64Array(n), P = new Float64Array(n);
  obs.forEach((o, i) => { X[i] = o.x * S; Y[i] = o.y * S; Z[i] = o.z; P[i] = o.w; R[i] = Math.min(4, Math.max(.05, (o.h + C0) / (g(o.z) + C0))); });
  const D = new Float32Array(NX * NY * NZ), T = new Uint8Array(NX * NY * NZ * 2), W = new Float64Array(n), K = [], gz = [], fz = [];
  for (let k = 0; k < NZ; k++) { const z = (k + .5) / NZ * ZMAX, q = new Float64Array(n); for (let i = 0; i < n; i++) { const e = (Z[i] - z) / HZ; q[i] = .02 + Math.exp(-e * e); } K.push(q); gz.push(g(z) + C0); fz.push(lisse(330, 900, z)); }
  const B = bra.map(m => ({ x: m.x * S, y: m.y * S, r: Array.from({ length: NZ }, (_, k) => { const z = (k + .5) / NZ * ZMAX; let a = 0, w = 0; for (const [h, N, Q] of m.niv) if (N > 4) { const e = (h - z) / 500, p = Math.exp(-e * e); a += p * Math.min(1, Q / N); w += p; } return [a, w]; }) }));
  for (let j = 0, o = 0; j < NY; j++) for (let i = 0; i < NX; i++, o++) {
    const x = (i + .5) / NX * PXW * S, y = (j + .5) / NY * PXH * S;
    for (let q = 0; q < n; q++) { const u = X[q] - x, v = Y[q] - y, d = u * u + v * v + L2; W[q] = P[q] / (d * Math.sqrt(d)); }
    const bw = B.map(m => Math.exp(-((m.x - x) ** 2 + (m.y - y) ** 2) / 500));
    for (let k = 0; k < NZ; k++) {
      const q = K[k]; let a = 0, w = 0; for (let e = 0; e < n; e++) { const p = W[e] * q[e]; a += p * R[e]; w += p; }
      const h = Math.max(0, a / w * gz[k] - C0) * fz[k], c = (k * NY + j) * NX + i; D[c] = h;
      let r = .12 * sud0((k + .5) / NZ * ZMAX), s = .12; for (let e = 0; e < B.length; e++) { r += bw[e] * B[e].r[k][0]; s += bw[e] * B[e].r[k][1]; }
      T[c * 2] = Math.min(255, Math.sqrt(h / 450) * 255 + .5); T[c * 2 + 1] = Math.min(255, r / s * 255);
    }
  }
  // précision : chaque station officielle est estimée sans elle-même
  let er = 0, bi = 0, ns = 0;
  for (let i = 0; i < n; i++) {
    if (!obs[i].s) continue; let a = 0, w = 0;
    for (let e = 0; e < n; e++) { const d = (X[e] - X[i]) ** 2 + (Y[e] - Y[i]) ** 2; if (d < .05) continue; const v = (Z[e] - Z[i]) / HZ, p = P[e] / ((d + L2) * Math.sqrt(d + L2)) * Math.exp(-v * v); a += p * R[e]; w += p; }
    if (w > 0) { const v = Math.max(0, a / w * (g(Z[i]) + C0) - C0) - obs[i].h; er += Math.abs(v); bi += v; ns++; }
  }
  postMessage({ id, D, T, ecart: ns ? er / ns : null, biais: ns ? bi / ns : null, ns }, [D.buffer, T.buffer]);
};
