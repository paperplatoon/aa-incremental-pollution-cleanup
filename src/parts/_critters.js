// The animals of wildlife.js: their low-poly models and how each one is posed. No WebGL and no behaviour in here.
// A model is a rest pose standing on the origin (+x ahead, +y left, +z up, cm). Every triangle hangs rigidly on one bone; a bone at
// rest is the identity. A pose function turns a handful of numbers on the animal (`c.sit`, `c.headYaw`, …) into bone matrices.
import { srgb } from '../look.js';

const TAU = Math.PI * 2, D = Math.PI / 180, lerp = (a, b, t) => a + (b - a) * t;
const norm = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const RAW = 4;                           // colour slots 0–3 are looked up in the animal's own coat, RAW is a fixed colour
export const FUR = 0, WET = 1, THIN = 2, WING = 3;       // materials: matt with a soft rim; glossy; lets the sun through; glassy
export const FLOATS = 12;                // per vertex: position, normal, colour, bone, slot, material

export const SKIN = {                    // fixed colours, coats by species: four colours each, one coat per animal in turn
  facet: 0.45,                           // 0 smooth … 1 every triangle flat
  eye: srgb(0.05, 0.035, 0.03), nose: srgb(0.10, 0.07, 0.07), pink: srgb(0.80, 0.52, 0.47), claw: srgb(0.30, 0.22, 0.17),
  beak: srgb(0.30, 0.22, 0.14), leg: srgb(0.42, 0.27, 0.19), frogEye: srgb(0.86, 0.66, 0.14), spineTip: srgb(0.83, 0.72, 0.53),
  wing: srgb(0.80, 0.90, 0.96), wingVein: srgb(0.24, 0.27, 0.30),
  // back, belly and tail, inside of the ears, feet
  rabbit: [
    [srgb(0.58, 0.42, 0.28), srgb(0.95, 0.90, 0.81), srgb(0.88, 0.60, 0.52), srgb(0.74, 0.58, 0.41)],
    [srgb(0.50, 0.44, 0.38), srgb(0.94, 0.92, 0.87), srgb(0.84, 0.58, 0.52), srgb(0.66, 0.59, 0.51)],
    [srgb(0.70, 0.49, 0.27), srgb(0.97, 0.92, 0.80), srgb(0.90, 0.62, 0.50), srgb(0.84, 0.66, 0.43)],
    [srgb(0.40, 0.31, 0.24), srgb(0.90, 0.85, 0.76), srgb(0.80, 0.54, 0.48), srgb(0.55, 0.44, 0.34)]],
  // back, breast, cap, wings and tail
  bird: [
    [srgb(0.52, 0.36, 0.22), srgb(0.86, 0.79, 0.66), srgb(0.50, 0.24, 0.12), srgb(0.34, 0.23, 0.15)],          // sparrow
    [srgb(0.50, 0.42, 0.20), srgb(0.96, 0.82, 0.24), srgb(0.96, 0.80, 0.18), srgb(0.31, 0.24, 0.14)],          // yellowhammer
    [srgb(0.44, 0.47, 0.52), srgb(0.88, 0.40, 0.33), srgb(0.10, 0.10, 0.13), srgb(0.14, 0.14, 0.18)]],         // bullfinch
  // back, belly and throat, spots, legs
  frog: [
    [srgb(0.36, 0.60, 0.16), srgb(0.90, 0.88, 0.60), srgb(0.17, 0.35, 0.10), srgb(0.32, 0.54, 0.15)],
    [srgb(0.55, 0.52, 0.20), srgb(0.92, 0.85, 0.62), srgb(0.30, 0.25, 0.10), srgb(0.48, 0.44, 0.17)]],
  // thorax, bands, eyes, –
  dragonfly: [
    [srgb(0.10, 0.45, 0.85), srgb(0.05, 0.10, 0.17), srgb(0.20, 0.62, 0.85), srgb(0.5, 0.5, 0.5)],
    [srgb(0.16, 0.66, 0.36), srgb(0.05, 0.14, 0.12), srgb(0.55, 0.70, 0.20), srgb(0.5, 0.5, 0.5)],
    [srgb(0.86, 0.20, 0.10), srgb(0.24, 0.05, 0.05), srgb(0.60, 0.16, 0.12), srgb(0.5, 0.5, 0.5)]],
  // spines at the root, face and belly, legs, –
  hedgehog: [[srgb(0.25, 0.17, 0.12), srgb(0.76, 0.60, 0.42), srgb(0.42, 0.29, 0.20), srgb(0.5, 0.5, 0.5)]],
  // back, belly, ears and tail, feet
  rat: [
    [srgb(0.40, 0.34, 0.29), srgb(0.60, 0.53, 0.45), srgb(0.64, 0.46, 0.42), srgb(0.60, 0.45, 0.40)],
    [srgb(0.29, 0.26, 0.24), srgb(0.50, 0.45, 0.40), srgb(0.58, 0.42, 0.38), srgb(0.53, 0.39, 0.35)]],
};

// ───────────── Model builder ─────────────
// `paint` is a slot, a fixed colour, or a function (centre of the triangle, its normal) → either of them, or [slot, brightness].
function sculpt() {
  const out = [], pen = { bone: 0, mat: FUR };
  function tri(a, b, c, na, nb, nc, paint) {
    const f = norm(cross(sub(b, a), sub(c, a))), mid = [0, 1, 2].map(i => (a[i] + b[i] + c[i]) / 3);
    let p = typeof paint === 'function' ? paint(mid, f) : paint, slot = RAW, col = p;
    if (typeof p === 'number') { slot = p; col = [1, 1, 1]; } else if (p.length === 2) { slot = p[0]; col = [p[1], p[1], p[1]]; }
    for (const [v, n] of [[a, na], [b, nb], [c, nc]]) { const k = norm([0, 1, 2].map(i => lerp(n[i], f[i], SKIN.facet))); out.push(...v, ...k, ...col, pen.bone, slot, pen.mat); }
  }
  // rows of points, each row a closed ring; the first and last ring may be a single point
  function skin(rows, paint) {
    const n = rows[0].length, m = rows.length, N = rows.map(r => r.map(() => [0, 0, 0])), mid = rows.flat().reduce((s, p) => [s[0] + p[0], s[1] + p[1], s[2] + p[2]], [0, 0, 0]).map(x => x / (n * m));
    const faces = []; let side = 0;
    const face = (i, j, k, l, p, q) => {
      const a = rows[i][j], b = rows[k][l], c = rows[p][q], f = cross(sub(b, a), sub(c, a)); if (Math.hypot(...f) < 1e-7) return;
      side += f[0] * (a[0] - mid[0]) + f[1] * (a[1] - mid[1]) + f[2] * (a[2] - mid[2]); faces.push([i, j, k, l, p, q]);
      for (const [r, s] of [[i, j], [k, l], [p, q]]) for (let e = 0; e < 3; e++) N[r][s][e] += f[e];
    };
    for (let i = 0; i + 1 < m; i++) for (let j = 0; j < n; j++) { const k = (j + 1) % n; face(i, j, i + 1, j, i + 1, k); face(i, j, i + 1, k, i, k); }
    for (const i of [0, m - 1]) if (Math.hypot(...sub(rows[i][0], rows[i][1])) < 1e-6) { const s = N[i].reduce((x, y) => [x[0] + y[0], x[1] + y[1], x[2] + y[2]], [0, 0, 0]); N[i] = N[i].map(() => s); }
    const g = side < 0 ? -1 : 1, nn = (i, j) => norm(N[i][j].map(x => x * g));
    for (const [i, j, k, l, p, q] of faces) g > 0 ? tri(rows[i][j], rows[k][l], rows[p][q], nn(i, j), nn(k, l), nn(p, q), paint) : tri(rows[i][j], rows[p][q], rows[k][l], nn(i, j), nn(p, q), nn(k, l), paint);
  }
  const api = {
    on(bone, mat = FUR) { pen.bone = bone; pen.mat = mat; return api; },
    // ellipsoid: centre, radii along its own axes; taper narrows it towards +x
    egg(c, r, paint, { yaw = 0, pitch = 0, roll = 0, taper = 0, nu = 10, nv = 6, straight = false } = {}) {        // straight: rings line up, for a clean edge between two colours
      const ax = axes(yaw, pitch, roll);
      skin(Array.from({ length: nv + 1 }, (_, i) => { const e = (i / nv - 0.5) * Math.PI, X = Math.sin(e) * r[0], w = Math.cos(e) * (1 - taper * Math.sin(e)); return Array.from({ length: nu }, (_, j) => {
        const a = (j + (straight ? 0 : i & 1) * 0.5) / nu * TAU, y = Math.cos(a) * w * r[1], z = Math.sin(a) * w * r[2]; return [0, 1, 2].map(k => c[k] + ax[0][k] * X + ax[1][k] * y + ax[2][k] * z); }); }), paint);
      return api;
    },
    // a limb or trunk through points [x, y, z, half-width, half-height]; closed, with rounded ends
    limb(pts, paint, { nu = 8, up = [0, 0, 1] } = {}) {
      const dir = i => norm(sub(pts[Math.min(pts.length - 1, i + 1)], pts[Math.max(0, i - 1)])), rows = [];
      const ring = (p, t, k, push) => { const s = norm(cross(up, t)), u = cross(t, s); rows.push(Array.from({ length: nu }, (_, j) => { const a = j / nu * TAU, y = Math.cos(a) * p[3] * k, z = Math.sin(a) * (p[4] ?? p[3]) * k; return [0, 1, 2].map(e => p[e] + s[e] * y + u[e] * z + t[e] * push); })); };
      pts.forEach((p, i) => { const t = dir(i), r = Math.min(p[3], p[4] ?? p[3]);
        if (i === 0) { ring(p, t, 0, -r * 0.8); ring(p, t, 0.7, -r * 0.55); } ring(p, t, 1, 0); if (i === pts.length - 1) { ring(p, t, 0.7, r * 0.55); ring(p, t, 0, r * 0.8); } });
      skin(rows, paint); return api;
    },
    spike(base, tip, r, paint, sides = 3) {
      const t = norm(sub(tip, base)), s = norm(cross(Math.abs(t[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1], t)), u = cross(t, s), P = Array.from({ length: sides }, (_, j) => { const a = j / sides * TAU; return [0, 1, 2].map(e => base[e] + (s[e] * Math.cos(a) + u[e] * Math.sin(a)) * r); });
      const mid = [0, 1, 2].map(e => lerp(base[e], tip[e], 0.55)), M = P.map(p => [0, 1, 2].map(e => lerp(p[e], tip[e], 0.55))), n = (p, q) => norm(sub(p, q));
      for (let j = 0; j < sides; j++) { const k = (j + 1) % sides, a = n(P[j], base), b = n(P[k], base);
        tri(P[j], P[k], M[k], a, b, b, paint[0]); tri(P[j], M[k], M[j], a, b, a, paint[0]); tri(M[j], M[k], tip, n(M[j], mid), n(M[k], mid), t, paint[1]); }
      return api;
    },
    both(f) { f(1); f(-1); return api; },
    done: () => new Float32Array(out),
  };
  return api;
}
function axes(yaw, pitch, roll) {        // pitch lifts the nose, roll drops the right side
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll), Y = [-sy, cy, 0], Z = [-cy * sp, -sy * sp, cp];
  return [[cy * cp, sy * cp, sp], [0, 1, 2].map(i => Y[i] * cr + Z[i] * sr), [0, 1, 2].map(i => Z[i] * cr - Y[i] * sr)];
}

// ───────────── Models ─────────────
function rabbitModel() {                 // 0 hips  1 trunk  2 head  3,4 ears  5,6 forelegs  7,8 hind feet  9 tail
  const S = sculpt(), coat = (p, n) => (n[2] < -0.45 ? 1 : [0, n[2] > 0.5 ? 0.92 : 1.04]), C = SKIN;
  S.on(0).egg([-8.5, 0, 9.2], [7.6, 7.2, 8.0], coat, { nu: 12, nv: 7 });
  S.both(q => S.egg([-5.5, q * 5.6, 7.0], [7.2, 3.3, 6.2], [0, 1.08], { pitch: 14 * D }));
  S.on(1).limb([[-9.5, 0, 9.8, 6.0, 7.0], [-6, 0, 11.4, 6.9, 7.7], [-1.5, 0, 11.7, 6.7, 7.3], [3, 0, 11.4, 5.7, 6.3], [6.5, 0, 12.2, 4.5, 5.0]], (p, n) => (n[2] < -0.35 || p[0] > 5 && n[0] > 0.35 && n[2] < 0.35 ? 1 : coat(p, n)), { nu: 13 });
  S.on(2).egg([13.0, 0, 17.4], [6.2, 5.0, 5.3], (p, n) => (n[2] < -0.6 ? 1 : [0, 1.05]), { nu: 13, nv: 8, taper: 0.16, pitch: -12 * D, straight: true });
  S.egg([17.3, 0, 15.8], [3.3, 3.2, 2.8], (p, n) => (n[2] < 0.15 ? 1 : 3), { pitch: -10 * D, straight: true });
  S.both(q => S.egg([16.2, q * 1.7, 14.7], [2.2, 1.8, 1.7], 1, { nu: 7, nv: 5 }));
  S.on(2, WET).egg([20.3, 0, 16.4], [0.7, 1.0, 0.7], C.pink, { nu: 6, nv: 4 }).both(q => S.egg([14.6, q * 4.45, 18.8], [1.45, 0.75, 1.55], C.eye, { nu: 8, nv: 5, yaw: q * 14 * D }));
  for (const q of [1, -1]) S.on(q > 0 ? 3 : 4, THIN).limb([[10.9, q * 1.9, 20.2, 1.4, 0.9], [10.3, q * 2.7, 24, 2.5, 0.85], [9.9, q * 3.4, 28, 2.9, 0.75], [9.6, q * 4.0, 31.5, 2.3, 0.6], [9.5, q * 4.3, 34, 1.0, 0.45]], (p, n) => (n[0] > 0.55 && p[2] > 21 && p[2] < 33 ? 2 : [0, p[2] > 31.5 ? 0.6 : 0.95]), { nu: 8, up: [-1, 0, 0] });
  for (const q of [1, -1]) S.on(q > 0 ? 5 : 6).limb([[4.4, q * 3.3, 9.5, 2.3, 2.5], [5.4, q * 3.4, 5, 1.7, 1.9], [5.6, q * 3.4, 1.8, 1.4, 1.5]], 0, { nu: 7, up: [1, 0, 0] }).egg([6.8, q * 3.4, 1.2], [2.6, 1.6, 1.25], 3, { nu: 7, nv: 5 });
  for (const q of [1, -1]) S.on(q > 0 ? 7 : 8).egg([-2.6, q * 6.2, 1.5], [6.3, 2.1, 1.6], 3, { nu: 8, nv: 6 });
  S.on(9).egg([-16.6, 0, 12.0], [3.6, 3.4, 3.8], (p, n) => (n[2] > 0.8 ? 3 : 1), { nu: 8, nv: 6 });
  return S.done();
}
function birdModel() {                   // 0 body  1 head  2,3 open wings  4 legs  5 folded wings  6 tail
  const S = sculpt(), tilt = 24 * D, C = SKIN;
  S.on(0).egg([0, 0, 5.7], [5.7, 3.3, 3.5], (p, n) => (n[2] < 0.12 && p[0] > -3.6 || p[0] > 3.4 && n[0] > 0.5 ? 1 : 0), { nu: 12, nv: 8, pitch: tilt, taper: -0.12, straight: true });
  S.on(1).egg([4.1, 0, 9.7], [2.75, 2.5, 2.6], (p, n) => (n[2] > 0.12 || p[0] < 3 ? 2 : 1), { nu: 12, nv: 7, straight: true }).spike([6.1, 0, 9.6], [8.9, 0, 9.2], 0.85, [C.beak, C.beak], 5);
  S.on(1, WET).both(q => S.egg([5.2, q * 2.05, 10.3], [0.62, 0.45, 0.66], C.eye, { nu: 7, nv: 4 }));
  for (const q of [1, -1]) S.on(q > 0 ? 2 : 3).limb([[0.8, q * 2.2, 7.2, 2.7, 0.7], [0.4, q * 5.5, 7.5, 3.3, 0.45], [-0.8, q * 9.5, 7.6, 2.9, 0.32], [-2.8, q * 13.4, 7.4, 1.3, 0.2]], (p, n) => (p[0] < -0.6 ? [3, 0.8] : n[2] < 0 ? 1 : 3), { nu: 8 });
  for (const q of [1, -1]) S.on(4).limb([[0.3, q * 1.2, 3.4, 0.34], [0.5, q * 1.25, 0.5, 0.26]], C.leg, { nu: 4, up: [1, 0, 0] }).limb([[-0.9, q * 1.25, 0.35, 0.2], [2.2, q * 1.35, 0.3, 0.2]], C.leg, { nu: 4 }).limb([[0.6, q * 1.3, 0.35, 0.18], [1.8, q * 2.3, 0.3, 0.16]], C.leg, { nu: 4 });
  S.on(5).both(q => S.egg([-1.3, q * 2.95, 5.9], [5.0, 0.85, 2.3], (p, n) => (p[0] < -3.2 ? [3, 0.8] : 3), { pitch: tilt + 4 * D, yaw: q * -7 * D, nu: 8, nv: 7, taper: 0.1 }));
  S.on(6).limb([[-3.6, 0, 4.2, 1.2, 0.55], [-7.2, 0, 2.9, 1.5, 0.35], [-10.2, 0, 1.9, 1.7, 0.22]], (p, n) => [3, n[2] > 0 ? 1 : 0.7], { nu: 6 });
  return S.done();
}
function frogModel() {                   // 0 body  1 throat  2,3,4 left thigh, shin, foot  5,6,7 right  8 arms
  const S = sculpt(), C = SKIN;
  const back = (p, n) => (n[2] < -0.1 ? 1 : Math.sin(p[0] * 2.3 + 1) + Math.sin(p[1] * 2.9 + p[0]) > 1.0 ? 2 : 0);
  S.on(0, WET).limb([[-4.6, 0, 2.6, 2.0, 1.5], [-2, 0, 3.1, 3.4, 2.4], [1.4, 0, 3.2, 3.5, 2.4], [4.4, 0, 3.0, 2.9, 1.8], [6.2, 0, 2.7, 1.6, 1.0]], back, { nu: 12 });
  S.both(q => { S.egg([3.2, q * 2.0, 5.1], [1.35, 1.2, 1.3], 0, { nu: 8, nv: 5 }).egg([3.6, q * 2.6, 5.3], [0.98, 0.75, 0.95], C.frogEye, { nu: 8, nv: 5 }).egg([3.75, q * 3.05, 5.35], [0.62, 0.42, 0.42], C.eye, { nu: 7, nv: 4 }); });
  S.on(1, WET).egg([3.6, 0, 2.0], [2.2, 2.3, 1.3], 1, { nu: 9, nv: 5 });
  for (const q of [1, -1]) { const b = q > 0 ? 2 : 5;
    S.on(b, WET).limb([[-3.6, q * 2.0, 2.6, 1.5, 1.4], [-0.6, q * 4.0, 3.0, 1.5, 1.4], [1.8, q * 5.0, 3.0, 0.9, 0.9]], 3, { nu: 7 });
    S.on(b + 1, WET).limb([[1.8, q * 5.2, 2.8, 0.9, 0.9], [-1.4, q * 5.6, 1.9, 1.05, 0.95], [-4.4, q * 5.4, 1.0, 0.6, 0.6]], (p, n) => (Math.sin(p[0] * 2.6) > 0.5 ? 2 : 3), { nu: 6 });
    S.on(b + 2, WET).limb([[-4.4, q * 5.4, 0.7, 0.6, 0.45], [-0.8, q * 6.4, 0.45, 1.1, 0.35], [1.4, q * 7.0, 0.35, 1.7, 0.25]], 3, { nu: 6 });
    S.on(8, WET).limb([[3.0, q * 2.5, 2.8, 0.95], [3.6, q * 3.7, 1.8, 0.75], [4.0, q * 3.6, 0.5, 0.55]], 3, { nu: 6, up: [1, 0, 0] }).egg([4.9, q * 3.8, 0.35], [1.5, 1.2, 0.35], 3, { nu: 6, nv: 4 });
  }
  return S.done();
}
function dragonflyModel() {              // 0 body; origin at the thorax
  const S = sculpt();
  S.on(0, WET).egg([0, 0, 0], [1.75, 1.05, 1.15], 0, { nu: 8, nv: 6 }).both(q => S.egg([2.3, q * 0.62, 0.1], [0.85, 0.8, 0.85], 2, { nu: 7, nv: 5 }));
  const tail = [[-1.4, 0, 0.1, 0.55], [-2.3, 0, 0.1, 0.48], [-3.2, 0, 0.1, 0.42], [-4.2, 0, 0.05, 0.42], [-5.2, 0, 0, 0.42], [-6.3, 0, -0.08, 0.45], [-7.4, 0, -0.15, 0.48], [-8.3, 0, -0.25, 0.42], [-9.2, 0, -0.35, 0.34]];
  S.limb(tail, p => tail.filter(q => q[0] > p[0]).length % 2, { nu: 6 });
  return S.done();
}
function dragonflyWings() {              // 1,2 front left, right  3,4 back. Flat, drawn in the transparent pass
  const S = sculpt();
  for (const q of [1, -1]) for (const [b, x, sweep, L] of [[q > 0 ? 1 : 2, 0.7, 0.10, 8.2], [q > 0 ? 3 : 4, -0.6, -0.16, 7.4]])
    S.on(b, WING).limb([[x, q * 0.8, 0.8, 0.35, 0.03], [x + sweep * L * 0.4, q * L * 0.4, 1.0, 0.85, 0.03], [x + sweep * L * 0.8, q * L * 0.8, 1.15, 1.0, 0.03], [x + sweep * L * 0.95, q * L, 1.2, 0.5, 0.03]], p => (Math.abs(p[1]) > L * 0.86 ? SKIN.wingVein : SKIN.wing), { nu: 8 });
  return S.done();
}
function hedgehogModel() {               // 0 spiny back  1 head  2–5 legs (front left, front right, back left, back right)
  const S = sculpt(), C = SKIN, c = [-1.5, 0, 6.4], r = [10.2, 7.4, 7.2];
  S.on(0).egg(c, r, (p, n) => (n[2] < -0.35 ? 1 : 0), { nu: 13, nv: 9 });
  const N = 300, G = 2.399963;
  for (let i = 0; i < N; i++) {
    const z = 1 - 2 * (i + 0.5) / N, w = Math.sqrt(1 - z * z), a = i * G, d = [w * Math.cos(a), w * Math.sin(a), z]; if (z < -0.32 || d[0] > 0.80 || d[0] > 0.55 && z < 0.12) continue;
    const j = Math.sin(i * 12.9898) * 43758.5453, k = j - Math.floor(j), b = [0, 1, 2].map(e => c[e] + d[e] * r[e] * 0.93), n = norm([d[0] / r[0] - 0.085, d[1] / r[1] + (k - 0.5) * 0.03, d[2] / r[2] + 0.02]), L = 3.7 + k * 1.2;
    S.spike(b, [0, 1, 2].map(e => b[e] + n[e] * L), 0.72, [0, k > 0.25 ? C.spineTip : [0, 1.6]]);
  }
  S.on(1).limb([[5.2, 0, 6.0, 4.6, 4.6], [8.6, 0, 5.5, 3.9, 3.9], [11.6, 0, 4.7, 2.3, 2.3], [14.2, 0, 4.5, 1.1, 1.1]], (p, n) => (p[0] < 7.4 && n[2] > 0.2 ? [1, 0.72] : 1), { nu: 11 });
  S.both(q => S.egg([7.8, q * 3.5, 8.3], [0.9, 1.5, 1.6], [1, 0.62], { nu: 7, nv: 5 }));
  S.on(1, WET).egg([15.4, 0, 4.8], [0.95, 0.95, 0.9], C.nose, { nu: 7, nv: 5 }).both(q => S.egg([10.7, q * 2.35, 6.4], [0.75, 0.55, 0.8], C.eye, { nu: 7, nv: 5 }));
  [[5.2, 3.9], [5.2, -3.9], [-6.2, 4.2], [-6.2, -4.2]].forEach(([x, y], i) => S.on(2 + i).limb([[x, y, 3.4, 1.5], [x + 0.2, y, 1.2, 1.15]], 2, { nu: 6, up: [1, 0, 0] }).egg([x + 1.0, y, 0.75], [1.9, 1.25, 0.75], 2, { nu: 6, nv: 4 }));
  return S.done();
}
function ratModel() {                    // 0 body  1 head  2–5 legs  6,7,8 tail
  const S = sculpt(), C = SKIN;
  S.on(0).limb([[-8.5, 0, 4.3, 2.3, 2.6], [-5, 0, 5.4, 3.9, 4.2], [0, 0, 5.3, 3.6, 3.9], [4.5, 0, 4.9, 2.8, 3.0], [7.2, 0, 5.0, 2.1, 2.3]], (p, n) => (n[2] < -0.4 ? 1 : 0), { nu: 10 });
  S.on(1).limb([[6.6, 0, 5.2, 2.3, 2.4], [9.6, 0, 5.2, 2.3, 2.3], [12.4, 0, 4.4, 1.3, 1.25], [14.4, 0, 3.9, 0.6, 0.6]], (p, n) => (n[2] < -0.4 ? 1 : 0), { nu: 9 });
  S.both(q => S.on(1, THIN).egg([8.6, q * 2.3, 7.7], [0.5, 1.6, 1.8], 2, { nu: 8, nv: 5, yaw: q * -25 * D }));
  S.on(1, WET).egg([15.0, 0, 4.0], [0.5, 0.55, 0.5], C.pink, { nu: 6, nv: 4 }).both(q => S.egg([11.0, q * 1.75, 5.9], [0.6, 0.4, 0.62], C.eye, { nu: 7, nv: 4 }));
  [[4.6, 2.3], [4.6, -2.3], [-4.8, 3.1], [-4.8, -3.1]].forEach(([x, y], i) => S.on(2 + i).limb([[x, y, 3.2, 1.1], [x + 0.3, y, 0.9, 0.6]], i > 1 ? 0 : 3, { nu: 6, up: [1, 0, 0] }).egg([x + 1.0, y, 0.4], [i > 1 ? 2.1 : 1.4, 0.7, 0.4], 3, { nu: 6, nv: 4 }));
  const T = [[-9.8, 3.8, 0.85], [-14.8, 2.4, 0.66], [-20, 1.5, 0.5], [-26, 1.2, 0.24]];
  for (let i = 0; i < 3; i++) S.on(6 + i).limb([0, 0.5, 1].map(t => [lerp(T[i][0], T[i + 1][0], t), 0, lerp(T[i][1], T[i + 1][1], t), lerp(T[i][2], T[i + 1][2], t)]), 2, { nu: 6 });
  return S.done();
}

// ───────────── Bones ─────────────
// Matrices are three rows of four in one flat array, no allocation. joint(): bone `i` turns, stretches and shifts about the pivot p
// (model space), as a child of bone `par` (−1: of the world). Angles in radians.
let M = null, base = 0;
function joint(i, par, px, py, pz, yaw, pitch, roll, sx, sy, sz, tx, ty, tz) {
  const cy = Math.cos(yaw), sY = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
  const ax = cy * cp * sx, ay = sY * cp * sx, az = sp * sx;
  const bx = (-sY * cr - cy * sp * sr) * sy, by = (cy * cr - sY * sp * sr) * sy, bz = cp * sr * sy;
  const cx = (-cy * sp * cr + sY * sr) * sz, cyy = (-sY * sp * cr - cy * sr) * sz, cz = cp * cr * sz;
  const dx = px + tx - (ax * px + bx * py + cx * pz), dy = py + ty - (ay * px + by * py + cyy * pz), dz = pz + tz - (az * px + bz * py + cz * pz);
  const o = base + i * 12;
  if (par < 0) { M[o] = ax; M[o + 1] = bx; M[o + 2] = cx; M[o + 3] = dx; M[o + 4] = ay; M[o + 5] = by; M[o + 6] = cyy; M[o + 7] = dy; M[o + 8] = az; M[o + 9] = bz; M[o + 10] = cz; M[o + 11] = dz; return; }
  const q = par === ROOT ? 0 : base + par * 12, P = par === ROOT ? root : M;
  for (let r = 0; r < 3; r++) {
    const a = P[q + r * 4], b = P[q + r * 4 + 1], c = P[q + r * 4 + 2], e = o + r * 4;
    M[e] = a * ax + b * ay + c * az; M[e + 1] = a * bx + b * by + c * bz; M[e + 2] = a * cx + b * cyy + c * cz; M[e + 3] = a * dx + b * dy + c * dz + P[q + r * 4 + 3];
  }
}
const ROOT = 99, root = new Float32Array(12);
function stand(c, size, pitch, roll, sx, sz, py = 0) {        // the animal as a whole; py: height it tilts about
  const m = M, b = base; M = root; base = 0;
  joint(0, -1, 0, 0, py, c.h, pitch, roll, size * sx, size * sx, size * sz, c.x, c.y, c.z - py + py * size);
  M = m; base = b;
}
const wave = (x, sharp = 1) => Math.pow(Math.max(0, Math.sin(x)), sharp);

// Each reads only `c`. air: 0 on the ground, else progress 0..1 through the hop; crouch 0..1; the rest is named after what it moves.
function poseRabbit(c) {
  const a = c.air, up = a > 0 ? Math.sin(a * Math.PI) : 0, early = a > 0 ? Math.max(0, 1 - a * 2) : 0, late = a > 0 ? Math.max(0, a * 2 - 1) : 0, breathe = Math.sin(c.clock * 9 + c.phase) * 0.008;
  const sit = c.sit * (1 - up), k = c.crouch;
  stand(c, c.size, (early * 0.28 + (a > 0 && a < 0.5 ? 0.06 : 0) - late * 0.24) * c.vigour, c.lean, 1 + 0.07 * k + 0.07 * up * c.vigour, (1 - 0.20 * k + breathe) * (1 - 0.16 * c.low), 5);
  joint(0, ROOT, -8, 0, 4, 0, sit * 0.20, 0, 1, 1, 1, 0, 0, 0);
  joint(1, ROOT, -8, 0, 6, 0, sit * 0.92 - c.graze * 0.20 + up * 0.08, 0, 1 + 0.10 * up * c.vigour - 0.05 * sit, 1, 1, sit * 1.0, 0, 0);
  const wash = c.groom * (0.25 + 0.2 * Math.sin(c.clock * 13));
  joint(2, 1, 6.5, 0, 13.0, c.headYaw * (1 - 0.3 * c.graze), -sit * 0.80 + c.headPitch - c.graze * (0.72 + 0.05 * Math.sin(c.clock * 17 + c.phase)) - wash, c.headYaw * 0.10, 1, 1, 1, c.graze * 0.6, 0, -c.graze * 1.2);
  const back = c.earBack;
  joint(3, 2, 10.8, 1.9, 20.4, 0.12 + c.earL * 0.9, 0.12 + back * 1.12, -0.05 - c.graze * 0.25 - Math.abs(c.earL) * 0.2, 1, 1, 1, 0, 0, 0);
  joint(4, 2, 10.8, -1.9, 20.4, -0.12 - c.earR * 0.9, 0.12 + back * 1.18, 0.05 + c.graze * 0.25 + Math.abs(c.earR) * 0.2, 1, 1, 1, 0, 0, 0);
  const reach = up * 0.9 * c.vigour - early * 1.3 * c.vigour + late * 0.35, paw = sit * 0.9, w = c.groom * 0.9;
  joint(5, 1, 4.4, 3.3, 9.0, 0, reach - paw * 0.55 + c.graze * 0.2 + w * (1.3 + 0.35 * Math.sin(c.clock * 13)), 0, 1, 1, 1 - paw * 0.18 - c.graze * 0.20, 0, 0, 0);
  joint(6, 1, 4.4, -3.3, 9.0, 0, reach - paw * 0.55 + c.graze * 0.2 + w * (1.3 - 0.35 * Math.sin(c.clock * 13)), 0, 1, 1, 1 - paw * 0.18 - c.graze * 0.20, 0, 0, 0);
  const push = a > 0 ? Math.cos(a * Math.PI) : 0;      // hind feet trail after take-off, swing through and land ahead
  for (let i = 0; i < 2; i++) joint(7 + i, ROOT, -8, i ? -6.2 : 6.2, 2.2, 0, a > 0 ? -Math.max(0, push) * 1.0 * c.vigour + Math.max(0, -push) * 0.35 : 0, 0, 1, 1, 1, a > 0 ? -push * 6 * c.vigour : 0, 0, a > 0 ? up * 1.5 : 0);
  joint(9, 0, -14, 0, 10, 0, up * 0.5 + sit * -0.2 + 0.12 * wave(c.clock * 1.3 + c.phase, 12) * Math.sin(c.clock * 40), 0, 1, 1, 1, 0, 0, 0);
}
function poseBird(c) {
  const f = c.fly, a = c.air, up = a > 0 ? Math.sin(a * Math.PI) : 0, p = c.peck;
  stand(c, c.size, c.pitch - p * 0.85, c.roll, 1 + 0.04 * c.crouch, 1 - 0.10 * c.crouch, lerp(1.5, 5.7, f));
  const br = 1 + 0.012 * Math.sin(c.clock * 11 + c.phase);
  joint(0, ROOT, 0, 0, 5.7, 0, -f * 0.36 + up * 0.12, 0, 1, br, br, 0, 0, -c.crouch * 0.3);
  joint(1, 0, 3, 0, 8.4, c.headYaw * (1 - f), f * 0.30 + p * 0.10 + c.headPitch, c.headTilt * (1 - f), 1, 1, 1, f * 0.7 + p * 0.6, 0, -f * 1.6 - p * 0.3);
  const s = Math.max(0.001, c.wings), flap = c.flap;
  joint(2, 0, 1.2, 2.2, 7, c.sweep, 0.1, flap, s, s, s, 0, 0, -0.6);
  joint(3, 0, 1.2, -2.2, 7, -c.sweep, 0.1, -flap, s, s, s, 0, 0, -0.6);
  const leg = Math.max(0.001, 1 - c.tuck); joint(4, ROOT, 0, 0, 3.6, 0, up * -0.5 + p * 0.85, 0, leg, leg, leg * (1 - 0.10 * c.crouch), 0, 0, 0);
  const w = Math.max(0.001, 1 - c.wings * 1.6); joint(5, 0, 0.5, 0, 6.6, 0, 0, 0, w, w, w, 0, 0, 0);
  joint(6, 0, -3.8, 0, 4.6, 0, -0.10 * wave(c.clock * 2.1 + c.phase, 6) + f * 0.05 + c.fan * -0.4, 0, 1, 1 + c.fan * 1.4, 1, 0, 0, 0);
}
function poseFrog(c) {
  const e = c.kick, s = 1 - e;           // kick 0 folded … 1 legs stretched out behind
  stand(c, c.size, c.pitch, 0, 1 + 0.06 * c.crouch, 1 - 0.16 * c.crouch, 2.5);
  joint(0, ROOT, -4, 0, 1.8, 0, c.sitUp * (0.40 - 0.16 * c.crouch), 0, 1, 1, 1, 0, 0, 0);
  const t = 1 + 0.34 * c.throat; joint(1, 0, 3.4, 0, 2.6, 0, 0, 0, 1 + 0.10 * c.throat, 1 + 0.12 * c.throat, t, 0, 0, 0);
  for (let i = 0; i < 2; i++) { const q = i ? -1 : 1, b = 2 + i * 3;
    joint(b, ROOT, -3.4, q * 2, 2.6, q * 2.30 * e, 0, 0, 1, 1, 1, 0, 0, 0);
    joint(b + 1, b, 1.8, q * 5.1, 2.8, q * -2.05 * e, 0, 0, 1, 1, 1, 0, 0, 0);
    joint(b + 2, b + 1, -4.4, q * 5.4, 0.8, q * 2.55 * e, -0.25 * e, 0, 1, 1, 1, 0, 0, 0); }
  joint(8, ROOT, 3, 0, 2.8, 0, e * -1.25 * c.reach + 0.0 * s, 0, 1, 1, 1, 0, 0, c.sitUp * (1 - c.crouch) * 0.4);
}
function poseDragonfly(c) {
  stand(c, c.size, c.pitch, c.roll, 1, 1);
  joint(0, ROOT, 0, 0, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0);
  const f = c.clock * TAU * c.beat + c.phase, a = 0.14 + 0.62 * Math.sin(f), b = 0.14 + 0.62 * Math.sin(f + 2.2);
  joint(1, 0, 0.7, 0.8, 0.8, 0, 0, a, 1, 1, 1, 0, 0, 0); joint(2, 0, 0.7, -0.8, 0.8, 0, 0, -a, 1, 1, 1, 0, 0, 0);
  joint(3, 0, -0.6, 0.8, 0.8, 0, 0, b, 1, 1, 1, 0, 0, 0); joint(4, 0, -0.6, -0.8, 0.8, 0, 0, -b, 1, 1, 1, 0, 0, 0);
}
function poseHedgehog(c) {
  const k = c.curl, w = c.gait * TAU, go = c.going * (1 - k), pant = k * 0.015 * Math.sin(c.clock * 5);
  stand(c, c.size, c.pitch, 0.05 * Math.sin(w) * go, 1, 1);
  joint(0, ROOT, -1.5, 0, 6.4, 0.04 * Math.sin(w) * go, -0.95 * k + 0.03 * Math.sin(w * 2) * go, 0, lerp(1, 0.86, k) + pant, lerp(1, 1.10, k) + pant, lerp(1, 1.08, k) + pant, k * 1.0, 0, 0.35 * Math.abs(Math.sin(w)) * go + k * 0.9);
  const h = Math.max(0.05, 1 - 0.75 * k), sn = c.sniff;
  joint(1, ROOT, 5, 0, 5.8, c.headYaw * (1 - k), sn * 0.45 - (1 - sn) * 0.10 + 0.05 * Math.sin(c.clock * 14 + c.phase) * (1 - k) - 0.9 * k, 0, h, h, h, -7.0 * k + 0.35 * Math.sin(c.clock * 7), 0, -0.6 * k);
  for (let i = 0; i < 4; i++) { const s = w + (i === 0 || i === 3 ? 0 : Math.PI), l = 1 - 0.85 * k; joint(2 + i, ROOT, i < 2 ? 5.2 : -6.2, i % 2 ? -3.9 : 3.9, 3.8, 0, Math.sin(s) * 0.55 * go, 0, l, l, l, -k * (i < 2 ? 3 : -3), 0, Math.max(0, Math.cos(s)) * 0.8 * go); }
}
function poseRat(c) {
  const w = c.gait * TAU, go = c.going, sit = c.sit * (1 - go), b = Math.sin(w) * go;
  stand(c, c.size, b * 0.05 + c.pitch, 0, 1 + 0.05 * go, 1 - 0.07 * go, 3);
  joint(0, ROOT, -5, 0, 4, 0, sit * 0.55 + b * 0.05, 0, 1 + 0.05 * Math.sin(w) * go, 1, 1, 0, 0, 0.5 * Math.abs(Math.sin(w)) * go);
  joint(1, 0, 6.5, 0, 5, c.headYaw, -sit * 0.35 + 0.10 * Math.sin(c.clock * 19 + c.phase) * (1 - go) + 0.05, 0, 1, 1, 1, 0, 0, 0);
  for (let i = 0; i < 4; i++) { const s = w + (i < 2 ? 0 : 2.4) + (i % 2 ? 0.7 : 0); joint(2 + i, i < 2 ? 0 : ROOT, i < 2 ? 4.6 : -4.8, i % 2 ? -2.6 : 2.6, 3.4, 0, Math.sin(s) * 0.95 * go - (i < 2 ? sit * 0.7 : 0), 0, 1, 1, 1, 0, 0, 0); }
  const y = 0.16 * Math.sin(c.clock * 1.7 + c.phase) * (1 - go) + 0.26 * Math.sin(w * 0.5) * go + c.bend;
  joint(6, 0, -9, 0, 4, y * 0.7, -sit * 0.5, 0, 1, 1, 1, 0, 0, 0); joint(7, 6, -14.8, 0, 2.4, y * 1.3, -0.05, 0, 1, 1, 1, 0, 0, 0); joint(8, 7, -20, 0, 1.5, y * 1.6 + 0.2 * Math.sin(c.clock * 2.3 + c.phase) * (1 - go), 0.05, 0, 1, 1, 1, 0, 0, 0);
}

// bones: how many; model: opaque triangles; glass: transparent ones; pose(c, matrices, offset)
const kind = (bones, model, pose, coats, glass) => ({ bones, model, glass, coats, pose(c, m, o) { M = m; base = o; pose(c); } });
export const KINDS = {
  rabbit: kind(10, rabbitModel, poseRabbit, SKIN.rabbit),
  bird: kind(7, birdModel, poseBird, SKIN.bird),
  frog: kind(9, frogModel, poseFrog, SKIN.frog),
  dragonfly: kind(5, dragonflyModel, poseDragonfly, SKIN.dragonfly, dragonflyWings),
  hedgehog: kind(6, hedgehogModel, poseHedgehog, SKIN.hedgehog),
  rat: kind(9, ratModel, poseRat, SKIN.rat),
};
