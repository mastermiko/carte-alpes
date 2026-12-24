'use strict';
// Descente d'une piste : un skieur trace devant, la caméra le suit de quelques mètres.
M.descendre = function (P) { // P : points {px, py} du haut vers le bas
  M.fly = null; M.survol = false; const L = [0]; for (let i = 1; i < P.length; i++) L.push(L[i - 1] + Math.hypot(P[i].px - P[i - 1].px, P[i].py - P[i - 1].py) * S);
  M.selAv = U.uSel.value; U.uSel.value = -1; M.desc = { P, L, T: L[L.length - 1], s: 0, v: 14, pause: false, h: null, az: null, avant: { ...M.cur }, relief: M.relief }; M.relief = 1.1; U.uEx.value = .0011; M.passages(M.desc); TUN.vite = true; skieurPret(P[0]); M.dirty = true;
};
M.finDescente = function () { const D = M.desc; if (!D) return; M.desc = null; M.resize(); U.uSel.value = M.selAv; U.uSous.value = 0; M.relief = D.relief; Object.assign(M.cur, D.avant); Object.assign(M.goal, D.avant); M.yT = undefined; TUN.vite = true; for (const x of MOI.objets) x.visible = false; M.force = 1; M.dirty = true; };
function surPiste(D, s) { s = clamp(s, 0, D.T); let a = 0, b = D.L.length - 1; while (b - a > 1) { const m = a + b >> 1; D.L[m] <= s ? a = m : b = m; } const t = (s - D.L[a]) / (D.L[b] - D.L[a] || 1), p = D.P[a], q = D.P[b]; return [mix(p.px, q.px, t), mix(p.py, q.py, t)]; }
function lisseP(D, s, r) { let x = 0, y = 0; for (let i = -3; i <= 3; i++) { const p = surPiste(D, s + i * r / 3); x += p[0] / 7; y += p[1] / 7; } return [x, y]; }

// ───────────────────────── trajectoire du skieur : virages coupés, plus serrés quand on va vite
const AMP = 6.2, RAY = 15; // écart latéral et rayon des virages, en mètres
function trace(D, s) { // position à l'abscisse s (km) : [px, py, cap, inclinaison]
  const a = lisseP(D, s, .018), b = lisseP(D, s + .008, .018), n = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6, ux = (b[0] - a[0]) / n, uy = (b[1] - a[1]) / n, so = M.sousTerre(D, s), A = CALME ? 0 : AMP * smooth(0, .05, s) * smooth(0, .04, D.T - s) * (1 - so * .9), f = s * 1000 / RAY, l = Math.sin(f) * A;
  return { x: a[0] - uy * l / KM, y: a[1] + ux * l / KM, cap: Math.atan2(uy, ux) + Math.atan(Math.cos(f) * A / RAY), pen: -clamp(A / (RAY * RAY) * D.v * D.v / 9.8, .12 * (A > 1), .62) * Math.sin(f), l, ux, uy, so };
}

// ───────────────────────── le skieur, ses traces et la neige qu'il soulève
const MOI = { objets: [], n: 90 };
function skieurPret(p) {
  const m = matieres(), org = [wx(p.px), wz(p.py)]; if (!MOI.objets.length) {
    const g = volumes(SKIEUR); MOI.p = new Float32Array(4); MOI.a = new Float32Array([0, 0, 2, 3]); MOI.P = inst(g, 'iP', MOI.p, 4, 1); MOI.A = inst(g, 'iA', MOI.a, 4, 1); MOI.e = new Float32Array(2); MOI.E = inst(g, 'iG', MOI.e, 2, 1); g.instanceCount = 1; const corps = new THREE.Mesh(g, m.porteurs);
    const n = MOI.n, r = new THREE.BufferGeometry(), I = []; MOI.t = new Float32Array(n * 6); MOI.q = new Float32Array(n * 6); r.setAttribute('position', MOI.T = new THREE.BufferAttribute(MOI.t, 3)); r.setAttribute('aQ', MOI.Q = new THREE.BufferAttribute(MOI.q, 3)); for (let i = 0; i < n - 1; i++) I.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3); r.setIndex(I);
    const traces = new THREE.Mesh(r, mat(`in vec3 aQ; out vec3 vW; out vec2 vQ; void main(){ vec4 w=modelMatrix*vec4(position.x,0.,position.y,1.); vW=w.xyz+vec3(0.,position.z*uEx+.00003,0.); vW.y-=courbe(vW.xz); vQ=aQ.xy; gl_Position=poser(vW); }`,
      `uniform float uSous; in vec3 vW; in vec2 vQ; out vec4 o; void main(){ float x=abs(vQ.x), k=smoothstep(.05,.09,x)*(1.-smoothstep(.17,.23,x)), b=smoothstep(.20,.26,x)*(1.-smoothstep(.30,.42,x)); float a=max(k*.55,b*.35)*vQ.y; if(a<.01) discard; float sh=ombre(vW); vec3 c=(uSunC*max(uSun.y,0.)*sh*.55+uSkyC*.75)*(k>b?vec3(.36,.46,.66):vec3(1.05,1.05,1.05)); o=sortie(c*mix(1.,.2,uSous),a); }`, { transparent: true, depthWrite: false }));
    const N = 70, e = new THREE.InstancedBufferGeometry(), al = Array.from({ length: N * 4 }, (_, i) => (Math.sin(i * 127.1 + 3) * 43758.5453 % 1 + 1) % 1); e.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); e.setIndex([0, 1, 2, 0, 2, 3]); e.setAttribute('iR', new THREE.InstancedBufferAttribute(new Float32Array(al), 4)); e.instanceCount = N;
    const gerbe = new THREE.Mesh(e, mat(`in vec4 iR; uniform vec4 uGp,uGd; uniform float uGt; out vec2 vQ; out float vA; out vec3 vW; void main(){ float t=fract(uGt*1.5+iR.x); vec4 w=modelMatrix*vec4(uGp.x,0.,uGp.y,1.); vec3 b=w.xyz+vec3(0.,uGp.z*uEx,0.); vec2 d=uGd.xy, l=vec2(-d.y,d.x)*uGd.z; float e=.6+iR.y*1.7; vec2 q=-d*(t*3.4+iR.z*.9-.35)+l*t*e*1.5+(iR.zw-.5)*.35; b.xz+=q*.001; b.y+=(t*e*1.7-t*t*2.3+.05)*.001; b.y-=courbe(b.xz); vW=b; vA=uGp.w*(1.-t)*smoothstep(0.,.08,t); vQ=position.xy; vec4 v=viewMatrix*vec4(b,1.); v.xy+=position.xy*(.05+.22*t*iR.w)*.001*1.6; gl_Position=projectionMatrix*v; }`,
      `in vec2 vQ; in float vA; in vec3 vW; out vec4 o; void main(){ float a=vA*(1.-smoothstep(.1,1.,length(vQ))); if(a<.01) discard; o=sortie(uSunC*.42*ombre(vW)+uSkyC*.8,a*.75); }`, { transparent: true, depthWrite: false }));
    [corps, traces, gerbe, new THREE.Mesh(g, m.porteursO)].forEach((x, i) => { x.frustumCulled = false; x.matrixAutoUpdate = false; x.renderOrder = [1, 2, 6, 2.4][i]; M.mobiles.push(x); M.scene.add(x); MOI.objets.push(x); }); }
  for (const x of MOI.objets) { x.org = org; x.visible = true; } MOI.org = org; MOI.vu = null;
}
function skieurMaj(D, q) {
  const X = x => (x - pxx(MOI.org[0])) * S, Y = y => (y - pxy(MOI.org[1])) * S, g = M.solD(D, D.s, [q.x, q.y]); MOI.p.set([X(q.x), Y(q.y), g, 0]); MOI.a[0] = q.cap; MOI.a[1] = q.pen; const pe = q.so > .5 ? [0, 0] : pente(q.x, q.y); MOI.e.set(pe); MOI.P.needsUpdate = MOI.A.needsUpdate = MOI.E.needsUpdate = true; MOI.objets[3].visible = q.so < .5 && U.uPost.value > .5;
  const n = MOI.n, pas = .0009; for (let i = 0; i < n; i++) { const s = D.s - i * pas + .0004, k = trace(D, Math.max(0, s)), c = Math.cos(k.cap), d = Math.sin(k.cap), h = M.solD(D, s, [k.x, k.y]), f = s < 0 ? 0 : (1 - smooth(n * .55, n - 1, i)); for (const e of [0, 1]) { const w = (e ? 1 : -1) * .45, o = i * 6 + e * 3; const x = k.x - d * w / KM, y = k.y + c * w / KM; MOI.t[o] = X(x); MOI.t[o + 1] = Y(y); MOI.t[o + 2] = k.so > .5 ? h : M.sol(x, y); MOI.q[o] = w; MOI.q[o + 1] = f; } } MOI.T.needsUpdate = MOI.Q.needsUpdate = true;
  U.uGp.value.set(X(q.x), Y(q.y), g, D.pause || CALME ? 0 : smooth(6, 22, D.v) * smooth(.10, .40, Math.abs(q.pen)) * (1 - q.so)); U.uGd.value.set(Math.cos(q.cap), Math.sin(q.cap), q.pen > 0 ? 1 : -1, 0); if (!D.pause) U.uGt.value += D.dt || 0; U.uSous.value = q.so;
}
function embarquer(dt) {
  const D = M.desc, C = M.cam, ex = U.uEx.value; D.dt = dt; if (!D.pause) { D.s = Math.min(D.T, D.s + D.v / 1000 * dt); if (D.s >= D.T) { D.pause = true; M.surDescente && M.surDescente(true); } }
  const q = trace(D, D.s), so = q.so, k = D.h === null ? 1 : 1 - Math.exp(-dt * 5), ar = mix(.0105, .0085, so), av = .075; // recul de la caméra, point visé (km)
  const e = lisseP(D, D.s, .03), v = lisseP(D, D.s + av, .05), b = lisseP(D, D.s - ar, .03); let ax = v[0] - e[0], ay = v[1] - e[1]; const l = Math.hypot(ax, ay); if (l > .2) { ax /= l; ay /= l; if (!D.az) D.az = [ax, ay]; else { D.az[0] += (ax - D.az[0]) * k * .6; D.az[1] += (ay - D.az[1]) * k * .6; } } if (!D.az) D.az = [q.ux, q.uy];
  const n = Math.hypot(D.az[0], D.az[1]) || 1, ux = D.az[0] / n, uy = D.az[1] / n, fy = ex * .55 + .00045; // hauteurs : comme les objets, moins exagérées que le relief
  D.lat = D.lat === undefined || D.h === null ? q.l * .5 : D.lat + (q.l * .5 - D.lat) * k * .5; const cx = D.s < ar ? e[0] - ux * ar / S - uy * D.lat / KM : b[0] - uy * D.lat / KM, cy = D.s < ar ? e[1] - uy * ar / S + ux * D.lat / KM : b[1] + ux * D.lat / KM;
  const hc = mix(3.7, 2.7, so), gc = M.solD(D, D.s - ar, [cx, cy]), ge = M.solD(D, D.s, e), h = Math.max(gc * ex + hc * fy, ge * ex + (hc - 1.2) * fy), hv = M.solD(D, D.s + av, v) * ex + 1.6 * fy; D.h = D.h === null ? h : D.h + (h - D.h) * k; D.hv = D.hv === undefined ? hv : D.hv + (hv - D.hv) * k;
  const vi = ux * (v[1] - e[1]) - uy * (v[0] - e[0]), ro = CALME ? 0 : clamp(vi * .012, -.09, .09) - q.pen * .11; D.ro = D.ro === undefined ? ro : D.ro + (ro - D.ro) * k; C.up.set(-uy * D.ro, 1, ux * D.ro);
  const ys = M.solD(D, D.s, [q.x, q.y]) * ex + fy, xs = wx(q.x), zs = wz(q.y); let yc = Math.max(D.h, gc * ex + (hc - 1.5) * fy); for (const t of [.3, .55]) { const X = mix(cx, q.x, t), Y = mix(cy, q.y, t), g = M.solD(D, D.s - ar * (1 - t), [X, Y]) * ex + .9 * fy; yc = Math.max(yc, (g - t * ys) / (1 - t)); } // le skieur reste visible derrière une bosse
  const fov = (M.w < M.h ? 70 : 56) + (CALME ? 0 : smooth(8, 40, D.v) * 10), X = wx(cx), Z = wz(cy), tx = wx(e[0]) + ux * av - uy * D.lat * .0004, tz = wz(e[1]) + uy * av + ux * D.lat * .0004, l1 = Math.hypot(tx - X, tz - Z), l2 = Math.hypot(xs - X, zs - Z), a2 = Math.atan2(zs - Z, xs - X), demi = Math.atan(Math.tan(fov / 114.6) * M.w / M.h);
  let cap = Math.atan2(tz - Z, tx - X), da = a2 - cap; da = Math.atan2(Math.sin(da), Math.cos(da)); cap += da - clamp(da, -demi * .45, demi * .45); const as = Math.atan2(ys - yc, l2), pi = clamp(Math.atan2(D.hv - yc, l1), as + fov / 57.3 * .10, as + fov / 57.3 * .29);
  C.position.set(X, yc, Z); C.lookAt(X + Math.cos(cap) * Math.cos(pi), yc + Math.sin(pi), Z + Math.sin(cap) * Math.cos(pi)); if (C.fov !== fov) C.fov = fov;
  M.foc.x = wx(e[0]); M.foc.z = wz(e[1]); U.uHaut.value = ge / 1000; U.uDip.value = 0; U.uNu.value = M.nua ? 0 : -1; C.near = .0011; C.far = 420; C.clearViewOffset(); C.updateProjectionMatrix(); C.updateMatrixWorld(); U.uCamD.value = .3; U.uFog.value = 90;
  Object.assign(M.cur, { x: wx(e[0]), z: wz(e[1]), d: DMIN, az: Math.atan2(ux, -uy) * 57.3, p: 12 }); D.alt = ge; D.so = so; { const a = lisseP(D, D.s + .02, .02), z = lisseP(D, D.s - .02, .02), f = Math.hypot(a[0] - z[0], a[1] - z[1]) * KM || 1; D.pente = (M.solD(D, Math.max(0, D.s - .02), z) - M.solD(D, Math.min(D.T, D.s + .02), a)) / f * 100; } skieurMaj(D, q); M.surDescente && M.surDescente(false);
}
