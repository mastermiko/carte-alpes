// Décodage des dalles de relief (Golomb-Rice adaptatif), dé-quantification et calcul des normales.
// Une dalle = 259×259 altitudes (257 utiles + 1 bord) ; canal eau en longueurs de plages.
const T = 259;
const ctx = g => g < 1 ? 0 : g < 3 ? 1 : g < 5 ? 2 : g < 8 ? 3 : g < 12 ? 4 : g < 18 ? 5 : g < 28 ? 6 : g < 44 ? 7 : 8;

function decode(buf, z) {
  const q = buf[0] / 10, hasWater = buf[1];
  let bp = 16;
  const pad = new Uint8Array(buf.length + 8); pad.set(buf);
  const peek = () => {
    const i = bp >> 3, s = bp & 7;
    let w = ((pad[i] << 24) | (pad[i + 1] << 16) | (pad[i + 2] << 8) | pad[i + 3]) >>> 0;
    return s ? ((w << s) | (pad[i + 4] >> (8 - s))) >>> 0 : w;
  };
  const V = new Int32Array(T * T), A = new Int32Array(9).fill(4), N = new Int32Array(9).fill(1);
  for (let j = 0, p = 0; j < T; j++) for (let i = 0; i < T; i++, p++) {
    const a = i ? V[p - 1] : j ? V[p - T] : 0, b = j ? V[p - T] : a;
    const c = i && j ? V[p - T - 1] : b, d = j && i < T - 1 ? V[p - T + 1] : b;
    const mx = a > b ? a : b, mn = a < b ? a : b;
    let e = c >= mx ? mn : c <= mn ? mx : a + b - c;
    e = (e + ((3 * (a + b) - 2 * c + 2) >> 2)) >> 1;
    const cx = ctx(Math.abs(d - b) + Math.abs(b - c) + Math.abs(c - a));
    let k = 0; while ((N[cx] << k) < A[cx]) k++;
    const w = peek(), zr = Math.clz32(w);
    let u;
    if (zr < 20) {
      bp += zr + 1; u = zr << k;
      if (k) { u |= peek() >>> (32 - k); bp += k; }
    } else { bp += 20; u = peek() >>> 16; bp += 16; }
    A[cx] += u >> 1; if (++N[cx] >= 64) { A[cx] >>= 1; N[cx] >>= 1; }
    V[p] = e + (u & 1 ? -((u + 1) >> 1) : u >> 1);
  }
  const water = new Uint8Array(257 * 257);
  if (hasWater) {
    let p = 0, cur = 0;
    while (p < water.length) {
      const zr = Math.clz32(peek()); bp += zr;
      const v = peek() >>> (31 - zr); bp += zr + 1;
      const n = v - 1; if (cur) water.fill(255, p, p + n);
      p += n; cur ^= 1;
      if (zr > 24) break;
    }
  }
  // Lissage borné à la demi-marche de quantification : supprime les terrasses sans toucher au relief
  let H = new Float32Array(T * T); for (let p = 0; p < H.length; p++) H[p] = V[p] * q;
  const half = q * .5;
  for (let it = 0; it < 3; it++) {
    const O = H.slice();
    for (let j = 1; j < T - 1; j++) for (let i = 1, p = j * T + 1; i < T - 1; i++, p++) {
      const m = (H[p - 1] + H[p + 1] + H[p - T] + H[p + T]) * .2 + H[p] * .2, r = V[p] * q;
      O[p] = m < r - half ? r - half : m > r + half ? r + half : m;
    }
    H = O;
  }
  const cell = 26.549 * 2 ** (12 - z);
  const h = new Float32Array(257 * 257), n = new Uint8Array(257 * 257 * 4);
  let lo = 1e9, hi = -1e9;
  const enc = s => { const a = Math.min(1, Math.sqrt(Math.abs(s) / 4)); return 127.5 + (s < 0 ? -a : a) * 127.5; };
  for (let j = 0, o = 0; j < 257; j++) for (let i = 0, p = (j + 1) * T + 1; i < 257; i++, o++, p++) {
    const v = H[p]; h[o] = v; if (v < lo) lo = v; if (v > hi) hi = v;
    const gx = (H[p + 1] - H[p - 1]) * .5 + (H[p + 1 - T] - H[p - 1 - T] + H[p + 1 + T] - H[p - 1 + T]) * .25;
    const gy = (H[p + T] - H[p - T]) * .5 + (H[p + T - 1] - H[p - T - 1] + H[p + T + 1] - H[p - T + 1]) * .25;
    const lap = (H[p - 1] + H[p + 1] + H[p - T] + H[p + T] - 4 * v) / cell;
    n[o * 4] = enc(gx / (2 * cell)); n[o * 4 + 1] = enc(gy / (2 * cell));
    n[o * 4 + 2] = Math.max(0, Math.min(255, 127.5 + lap * 90)); n[o * 4 + 3] = water[o];
  }
  return { h, n, lo, hi };
}

// Les octets voyagent dans un PNG (blocs non compressés, une ligne = 1 octet de filtre + W octets)
function dePng(buf) {
  const u = new Uint8Array(buf); if (u[0] !== 137) return u; const dv = new DataView(buf), W = dv.getUint32(16), H = dv.getUint32(20), raw = new Uint8Array(H * (W + 1)); let p = 43, o = 0, fin = 0;
  while (!fin) { fin = u[p] & 1; const n = u[p + 1] | u[p + 2] << 8; raw.set(u.subarray(p + 5, p + 5 + n), o); o += n; p += 5 + n; }
  const r = new Uint8Array(W * H); for (let j = 0; j < H; j++) r.set(raw.subarray(j * (W + 1) + 1, (j + 1) * (W + 1)), j * W); return r;
}

onmessage = ({ data: { id, buf, tiles } }) => {
  try {
    const bytes = dePng(buf);
    for (const [z, x, y, off, len] of tiles) {
      const t = decode(bytes.subarray(off, off + len), z);
      postMessage({ id, tile: { z, x, y, h: t.h, n: t.n, lo: t.lo, hi: t.hi } }, [t.h.buffer, t.n.buffer]);
    }
    postMessage({ id, done: true });
  } catch (e) { postMessage({ id, done: true, error: String(e) }); }
};
