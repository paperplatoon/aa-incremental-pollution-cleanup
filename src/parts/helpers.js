// The hedgehog sweepers and their burrows: a round toy of a hedgehog with a teal neckerchief, one to a mound of earth with a dark door.
// Where they are and what they are doing is view.helpers (behaviour: src/helpers.js); this file only draws it.
// Everything stands on the origin looking along +x (+y left, +z up, cm). The animal is seven rigid pieces, posed anew every frame.
import { srgb } from '../look.js';

const ART = {
  size: 1.10, back: 8,                     // of the animal, against the model below (about 35 cm nose to tail); drawn this far behind its place, so that the nose is where the litter is pushed
  facet: 0.35,                             // 0 smooth … 1 every triangle flat
  coat: { spine: srgb(0.42, 0.27, 0.17), spineTip: srgb(0.25, 0.135, 0.075), back: srgb(0.30, 0.19, 0.12), cream: srgb(0.95, 0.87, 0.71), cheek: srgb(0.94, 0.66, 0.52),
    paw: srgb(0.66, 0.46, 0.31), nose: srgb(0.09, 0.06, 0.06), eye: srgb(0.05, 0.035, 0.03), ear: srgb(0.80, 0.55, 0.42), scarf: srgb(0.10, 0.56, 0.54), scarfDark: srgb(0.06, 0.40, 0.39) },
  scarf: 1.6,                              // of the neckerchief: length of the triangle; the band, the width and the knot grow a little less
  flag: { at: [-13, 0], foot: 20, top: 74, pole: 0.9, size: [24, 14], wave: 2.6, brass: srgb(0.74, 0.54, 0.27) },      // over each burrow: where on the mound, from … to height, cm
  spines: { count: 165, length: [4.2, 6.0], radius: 1.35 },
  // waddle: cm walked per full stride; roll, nod and wag of the body in radians, bounce in cm, swing of the legs
  gait: { stride: 17, roll: 0.13, nod: 0.05, wag: 0.09, bounce: 1.1, swing: 0.62 },
  push: { head: 0.42, body: 0.13, ahead: 1.6, roll: 0.6 },                 // nose down: tilt of head and body, how far it leans in; share of the waddle's roll that is left
  nap: { tuck: 0.62, shrink: 0.94, breath: 0.022, rate: 1.9 },             // curled up: head under, narrower; breathing: how deep, rad/s
  ease: 7,                                 // 1/s: from one pose to the next
  rim: 0.22, gloss: 0.9,                   // soft light at the edge of the coat; shine of eyes and nose
  mound: { radius: 36, height: 28, front: 23, rough: 2.8, soil: [srgb(0.33, 0.25, 0.18), srgb(0.48, 0.38, 0.28)], spill: srgb(0.42, 0.33, 0.24), moss: srgb(0.33, 0.52, 0.17) },     // front: how far from the middle the door stands
  door: { radius: 10, z: 9, lean: 0.24, rim: 2.7, dark: srgb(0.045, 0.03, 0.022), stone: [srgb(0.40, 0.36, 0.31), srgb(0.60, 0.55, 0.47)] },
  tuft: { blades: 46, length: [9, 17], width: 1.5, dead: [srgb(0.46, 0.39, 0.22), srgb(0.62, 0.53, 0.31)], live: [srgb(0.20, 0.42, 0.12), srgb(0.44, 0.66, 0.22)], sway: 1.3 },
  contact: { dark: 0.45, animal: 21, mound: 50, z: 0.45 },                 // soft shadow on the ground: strength, radii
};
const TAU = Math.PI * 2, BONES = 7, MOST = 6, SPIN = 2.399963, lerp = (a, b, t) => a + (b - a) * t, clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); }, tint = (a, b, t) => a.map((x, i) => lerp(x, b[i], t));
const FUR = 0, WET = 1, GRASS = 2, HOLE = 3, EARTH = 4, CLOTH = 5;                               // materials
const noise = i => { const s = Math.sin(i * 127.1 + 3.7) * 43758.5453; return s - Math.floor(s); };

// ───────────── Model builder: triangles with position, normal, colour, bone, material, one extra number ─────────────
const FLOATS = 12;
function builder() {
  const out = [], pen = { bone: 0, mat: FUR };
  const vert = (p, n, c, x = 0) => out.push(p[0], p[1], p[2], n[0], n[1], n[2], c[0], c[1], c[2], pen.bone, pen.mat, x);
  function skin(rows, paint, facet = ART.facet) {                          // rows of closed rings; whichever way they are wound, the faces look away from the middle
    const m = rows.length, n = rows[0].length, N = rows.map(r => r.map(() => [0, 0, 0])), faces = [], mid = rows.flat().reduce((s, p) => s.map((x, e) => x + p[e] / (m * n)), [0, 0, 0]); let side = 0;
    const face = (a, b, c) => { const [A, B, C] = [a, b, c].map(([i, j]) => rows[i][j]), f = cross(sub(B, A), sub(C, A)); if (Math.hypot(...f) < 1e-6) return; side += f.reduce((s, x, e) => s + x * (A[e] - mid[e]), 0); faces.push([[a, b, c], norm(f)]); for (const [i, j] of [a, b, c]) for (let e = 0; e < 3; e++) N[i][j][e] += f[e]; };
    for (let i = 0; i + 1 < m; i++) for (let j = 0; j < n; j++) { const k = (j + 1) % n; face([i, j], [i, k], [i + 1, k]); face([i, j], [i + 1, k], [i + 1, j]); }
    for (const i of [0, m - 1]) if (Math.hypot(...sub(rows[i][0], rows[i][1])) < 1e-6) { const s = N[i].reduce((a, b) => a.map((x, e) => x + b[e]), [0, 0, 0]); N[i] = N[i].map(() => s); }
    const way = side < 0 ? -1 : 1;
    for (const [ids, f] of faces) for (const [i, j] of ids) { const p = rows[i][j], w = norm(norm(N[i][j]).map((x, e) => way * lerp(x, f[e], facet))); vert(p, w, typeof paint === 'function' ? paint(p, w) : paint); }
  }
  const api = {
    on(bone, mat = FUR) { pen.bone = bone; pen.mat = mat; return api; }, vert, skin,
    // ellipsoid, rings from −x to +x; taper narrows it towards +x; pitch lifts its nose
    egg(c, r, paint, { nu = 14, nv = 9, taper = 0, pitch = 0, yaw = 0 } = {}) {
      const cp = Math.cos(pitch), sp = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw);
      skin(Array.from({ length: nv + 1 }, (_, i) => { const e = (i / nv - 0.5) * Math.PI, X = Math.sin(e) * r[0], w = Math.max(0, Math.cos(e)) * (1 - taper * Math.sin(e)); return Array.from({ length: nu }, (_, j) => {
        const a = (j + 0.5) / nu * TAU, y = Math.cos(a) * w * r[1], z = Math.sin(a) * w * r[2], x1 = X * cp - z * sp, z1 = X * sp + z * cp; return [c[0] + x1 * cy - y * sy, c[1] + x1 * sy + y * cy, c[2] + z1]; }); }), paint);
      return api;
    },
    // a tube round a closed ring of points
    hoop(pts, r, paint, nu = 7) {
      const n = pts.length, mid = pts.reduce((a, p) => a.map((x, e) => x + p[e] / n), [0, 0, 0]);
      const rows = Array.from({ length: n + 1 }, (_, i) => { const p = pts[i % n], t = norm(sub(pts[(i + 1) % n], pts[(i + n - 1) % n])), o = norm(sub(p, mid)), u = cross(t, o), R = typeof r === 'function' ? r(i % n) : r;
        return Array.from({ length: nu }, (_, j) => { const a = j / nu * TAU; return [0, 1, 2].map(e => p[e] + (o[e] * Math.cos(a) + u[e] * Math.sin(a)) * R); }); });
      skin(rows, paint); return api;
    },
    spike(base, dir, length, r, low, high, sides = 4) {
      const s = norm(cross(Math.abs(dir[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1], dir)), u = cross(dir, s), at = (a, t, k) => [0, 1, 2].map(e => base[e] + dir[e] * length * t + (s[e] * Math.cos(a) + u[e] * Math.sin(a)) * r * k);
      for (let j = 0; j < sides; j++) { const a = j / sides * TAU, b = (j + 1) / sides * TAU, tip = at(0, 1, 0), nA = norm(sub(at(a, 0, 1), base)), nB = norm(sub(at(b, 0, 1), base)), lean = n => norm(n.map((x, e) => x + dir[e] * 0.35)), A = lean(nA), B = lean(nB);
        const p0 = at(a, 0, 1), p1 = at(b, 0, 1), q0 = at(a, 0.55, 0.72), q1 = at(b, 0.55, 0.72);
        vert(p0, A, low); vert(p1, B, low); vert(q1, B, low); vert(p0, A, low); vert(q1, B, low); vert(q0, A, low); vert(q0, A, high); vert(q1, B, high); vert(tip, dir, high); }
      return api;
    },
    count: () => out.length / FLOATS, done: () => new Float32Array(out),
  };
  return api;
}

function animalModel() {                   // 0 body  1 head  2–5 legs: front left, front right, back left, back right  6 eyes
  const S = builder(), C = ART.coat, c = [-2.5, 0, 9.8], r = [11.2, 9.4, 8.9];
  S.on(0).egg(c, r, (p, n) => (n[2] < -0.12 || p[0] > 4.5 && n[2] < 0.35 ? C.cream : C.back), { nu: 18, nv: 12 });
  const Q = ART.spines, big = ART.scarf;
  for (let i = 0; i < Q.count; i++) {      // they lie back, and leave room for the neckerchief
    const z = 1 - 1.30 * (i + 0.5) / Q.count, w = Math.sqrt(1 - z * z), a = i * SPIN, d = [w * Math.cos(a), w * Math.sin(a), z]; if (d[0] > 0.42 || Math.abs(d[1]) < (d[0] + 0.90) * 1.0 && d[2] > 0.2) continue;
    const b = d.map((x, e) => c[e] + x * r[e] * 0.92), n = norm([d[0] / r[0] - 0.062, d[1] / r[1], d[2] / r[2] + 0.012]), k = noise(i);
    S.spike(b, n, lerp(...Q.length, k), Q.radius, tint(C.spine, C.back, k * 0.6), tint(C.spineTip, C.spine, noise(i + 400) * 0.35));
  }
  // the neckerchief: a rolled band, the triangle down the back, a knot under the chin
  const ring = Array.from({ length: 20 }, (_, j) => { const a = j / 20 * TAU; return [6.0 - Math.sin(a) * 2.2, Math.cos(a) * 8.0, 9.6 + Math.sin(a) * 7.9]; });
  S.hoop(ring, 1.55 * big ** 0.5, (p, n) => (n[0] < -0.4 ? C.scarfDark : C.scarf), 7);
  const back = [], K = 7;                  // draped over the spines, so it rides a little above them
  for (let i = 0; i <= K; i++) { const t = i / K, half = Math.min(1.45, (1 - t) * 1.12 * big ** 0.6), x = 4.4 - t * 11 * big; back.push([-1, -0.6, -0.2, 0.2, 0.6, 1].map(q => { const a = Math.PI / 2 + q * half, e = Math.sqrt(Math.max(0.02, 1 - ((x - c[0]) / r[0]) ** 2)), lift = 2.0 + 1.2 * t + 0.35 * Math.sin(t * 9 + q * 4) * t; return [x, Math.cos(a) * (r[1] * e + lift), c[2] + Math.sin(a) * (r[2] * e + lift)]; })); }
  for (let i = 0; i < K; i++) for (let j = 0; j < 5; j++) { const q = [back[i][j], back[i][j + 1], back[i + 1][j + 1], back[i + 1][j]], n = norm(cross(sub(q[2], q[0]), sub(q[1], q[3]))), m = n[2] < 0 ? n.map(x => -x) : n, col = i > K - 3 || j === 0 || j === 4 ? C.scarfDark : C.scarf; for (const e of [0, 1, 2, 0, 2, 3]) S.vert(q[e], m, col); }
  S.egg([9.0, 0, 3.4], [2.2, 2.8, 2.2], C.scarf, { nu: 9, nv: 6 }); for (const q of [1, -1]) S.egg([9.8, q * 3.8, 3.0], [1.3, 3.4, 1.7], C.scarfDark, { nu: 8, nv: 5, yaw: q * 0.5 });
  // head: a round face that runs out into a snout
  S.on(1).egg([9.6, 0, 11.2], [6.6, 7.0, 6.4], (p, n) => (n[2] > 0.55 && p[0] < 11 ? C.back : Math.abs(p[1]) > 4.2 && p[2] < 11.5 && p[0] > 11 ? tint(C.cream, C.cheek, 0.55) : C.cream), { nu: 16, nv: 10, taper: 0.14 });
  S.egg([15.6, 0, 9.6], [4.6, 3.4, 3.1], C.cream, { nu: 12, nv: 8, taper: 0.30, pitch: 0.12 });
  for (const q of [1, -1]) S.egg([7.6, q * 5.6, 16.0], [1.3, 2.5, 2.7], (p, n) => (n[0] > 0.25 ? C.ear : C.back), { nu: 9, nv: 6, yaw: q * 0.35 });
  for (let i = 0; i < 9; i++) { const a = (i - 4) * 0.27, b = [6.4, Math.sin(a) * 6.0, 10.8 + Math.cos(a) * 6.0]; S.spike(b, norm([-0.75, Math.sin(a) * 0.8, 0.9]), 4.2, 1.25, C.spine, C.spineTip); }                     // a fringe
  S.on(1, WET).egg([20.2, 0, 10.4], [1.9, 2.0, 1.7], C.nose, { nu: 9, nv: 6 }).on(6, WET); for (const q of [1, -1]) S.egg([13.7, q * 4.15, 12.9], [1.25, 1.0, 1.55], C.eye, { nu: 9, nv: 6, yaw: q * 0.7 });
  [[6, 5], [6, -5], [-7.5, 5.4], [-7.5, -5.4]].forEach(([x, y], i) => S.on(2 + i).egg([x, y, 3.0], [2.6, 2.4, 3.2], C.cream, { nu: 9, nv: 6 }).egg([x + 1.7, y, 1.35], [3.3, 2.3, 1.35], C.paw, { nu: 9, nv: 6 }));
  return S.done();
}
function burrowModel() {                   // the door looks along +x; `extra`: for blades, how far up the blade, which the wind and the season read
  const S = builder(), M = ART.mound, D = ART.door, rough = (a, t) => (Math.sin(a * 3 + 1) + Math.sin(a * 7 + 2.6 + t * 3) * 0.6 + Math.sin(a * 13 + t * 8) * 0.35) * M.rough * t * (1.3 - t);
  const ground = (a, t) => {               // the heap: angle, share of the way out → a point; cut off flat where the door stands
    const R = (M.radius + rough(a, t) * 1.6) * t, z = M.height * Math.cos(Math.min(1, t) * Math.PI / 2) ** 0.55 + rough(a + 2, t) * 0.7 - 0.6 * t; let x = Math.cos(a) * R, y = Math.sin(a) * R;
    const w = 1 - clamp((Math.abs(y) - D.radius) / 9), wall = M.front - Math.sin(D.lean) * (z - D.z); if (x > wall) x = lerp(x, wall, w); return [x, y, Math.max(-1, z)];
  };
  S.on(0, EARTH).skin(Array.from({ length: 11 }, (_, i) => Array.from({ length: 40 }, (_, j) => ground(j / 40 * TAU, i / 10))), (p, n) => tint(M.soil[0], M.soil[1], clamp(0.25 + 0.5 * p[2] / M.height + 0.5 * noise(Math.round(p[0] * 3) + Math.round(p[1] * 5) * 31) - 0.2)), 0.5);
  const up = [-Math.sin(D.lean), 0, Math.cos(D.lean)], out = [Math.cos(D.lean), 0, Math.sin(D.lean)], at = (a, r, k) => [M.front + up[0] * Math.sin(a) * r + out[0] * k, Math.cos(a) * r, D.z + up[2] * Math.sin(a) * r + out[2] * k];
  S.on(0, HOLE); for (let j = 0; j < 24; j++) { const a = j / 24 * TAU, b = (j + 1) / 24 * TAU; S.vert(at(0, 0, 0.9), out, D.dark, 0); S.vert(at(a, D.radius, 0.9), out, D.dark, 1); S.vert(at(b, D.radius, 0.9), out, D.dark, 1); }
  S.on(0); for (let i = 0; i < 12; i++) {  // a collar of stones, open where it walks in
    const a = lerp(-0.42, Math.PI + 0.42, i / 11) + (noise(i) - 0.5) * 0.14, p = at(a, D.radius + 1.2 + noise(i + 3) * 1.4, -0.6), k = 0.72 + noise(i + 9) * 0.75;
    S.egg([p[0], p[1], Math.max(1.6, p[2])], [D.rim * k * 0.85, D.rim * k * 1.2, D.rim * k * 0.95], tint(...D.stone, noise(i + 30)), { nu: 7, nv: 4, yaw: noise(i + 70) * 3, pitch: noise(i + 80) * 2 });
  }
  const spill = Array.from({ length: 5 }, (_, i) => Array.from({ length: 22 }, (_, j) => { const a = j / 22 * TAU, r = i / 4, R = (1 + 0.10 * Math.sin(a * 3 + 1) + 0.07 * Math.sin(a * 5)) * r; return [M.front + 11 + Math.cos(a) * 21 * R, Math.sin(a) * 17 * R, lerp(0.8, -0.3, r * r)]; }));     // earth it has dug out, trodden flat
  S.on(0, EARTH).skin(spill, p => tint(M.spill, M.soil[0], noise(Math.round(p[0] * 2) + Math.round(p[1] * 3) * 17) * 0.5), 0.3);
  const F = ART.flag, [fx, fy] = F.at;     // the flag: a brass-tipped stalk and a teal pennant that points away from the door
  const ring3 = (z, k) => Array.from({ length: 7 }, (_, j) => [fx + Math.cos(j / 7 * TAU) * k, fy + Math.sin(j / 7 * TAU) * k, z]);
  S.on(0).skin([ring3(F.foot, F.pole * 1.15), ring3(F.top, F.pole)], tint(M.soil[0], M.soil[1], 0.9), 0.1); S.on(0, WET).egg([fx, fy, F.top + 0.9], [1.7, 1.7, 1.7], F.brass, { nu: 8, nv: 6 });
  S.on(0, CLOTH); const n = 8, cloth = (t, q) => [fx - 0.6 - t * F.size[0], fy, F.top - 1.5 - F.size[1] * (0.5 + 0.5 * q * (1 - t * 0.92))];
  for (let i = 0; i < n; i++) { const a = i / n, b = (i + 1) / n, col = i === 1 ? ART.coat.cream : ART.coat.scarf; for (const [t, q] of [[a, -1], [b, -1], [b, 1], [a, -1], [b, 1], [a, 1]]) S.vert(cloth(t, q), [0, 1, 0], col, t); }
  const solid = S.count(); S.on(0, GRASS); const T = ART.tuft;
  for (let i = 0; i < T.blades; i++) {     // most of them on top, some on the shoulders behind the door
    const top = i < T.blades * 0.62, a = i * SPIN, d = top ? 0.30 * Math.sqrt(noise(i + 5)) : 0.55 + 0.35 * noise(i + 5), dir = top ? a : Math.PI + (noise(i + 11) - 0.5) * 4.2, b = ground(dir, d); if (top) b[0] -= 4;
    const L = lerp(...T.length, noise(i + 21)) * (top ? 1 : 0.6), lean = top ? 0.25 + d : 0.45, h = [Math.cos(dir) * lean, Math.sin(dir) * lean, 1], side = [-Math.sin(a * 1.7), Math.cos(a * 1.7), 0], n = norm([h[0] * 0.5, h[1] * 0.5, 1]), dark = noise(i + 40);
    const pt = (t, s) => [0, 1, 2].map(e => b[e] - (e === 2 ? 1 : 0) + h[e] * L * t + (e < 2 ? h[e] * L * 0.5 * t * t : -L * 0.12 * t * t) + side[e] * s * T.width * (1 - t * t) * 0.5), col = [dark, 0, 0];
    for (const [t0, t1] of [[0, 0.5], [0.5, 1]]) for (const [t, s] of [[t0, -1], [t0, 1], [t1, 1], [t0, -1], [t1, 1], [t1, -1]]) S.vert(pt(t, s), n, col, t);
  }
  return { data: S.done(), solid };          // the blades come last: any number of them can be left out
}

export function createHelpers({ gl, kit }) {
  const g = kit.glsl, bones = new Float32Array(MOST * BONES * 12), eased = new Float32Array(MOST * 2), place = new Float32Array(MOST * 4), decal = new Float32Array(MOST * 2 * 4);
  let n = 0, was = 0;
  const attributes = data => { const buffer = kit.buffer(data), a = (loc, size, offset) => ({ loc, size, buffer, stride: FLOATS, offset }); return { buffer, count: data.length / FLOATS, list: [a(0, 3, 0), a(1, 3, 3), a(2, 3, 6), a(3, 3, 9)] }; };
  const animal = attributes(animalModel()), mound = burrowModel(), heap = attributes(mound.data), BLADE = (heap.count - mound.solid) / ART.tuft.blades, placeBuf = kit.buffer(place, gl.DYNAMIC_DRAW), decalBuf = kit.buffer(decal, gl.DYNAMIC_DRAW);
  const animalMesh = kit.mesh({ attributes: animal.list, count: animal.count }), heapMesh = kit.mesh({ attributes: [...heap.list, { loc: 4, size: 4, buffer: placeBuf, divisor: 1 }], count: heap.count });
  const decals = kit.mesh({ attributes: [{ loc: 0, size: 2, data: kit.QUAD }, { loc: 1, size: 4, buffer: decalBuf, divisor: 1 }], mode: gl.TRIANGLE_STRIP, count: 4 });

  const IN = 'layout(location=0) in vec3 aPos; layout(location=1) in vec3 aN; layout(location=2) in vec3 aColor; layout(location=3) in vec3 aTag;       // aTag: bone, material, extra\n';
  const ANIMAL = `${IN}uniform vec4 uBone[${MOST * BONES * 3}];
vec3 put(out vec3 n){ int b = (gl_InstanceID*${BONES} + int(aTag.x + 0.5))*3; vec4 x = uBone[b], y = uBone[b + 1], z = uBone[b + 2], p = vec4(aPos, 1.0); n = normalize(vec3(dot(x.xyz, aN), dot(y.xyz, aN), dot(z.xyz, aN))); return vec3(dot(x, p), dot(y, p), dot(z, p)); }
`;
  const T = ART.tuft, HEAP = `${IN}layout(location=4) in vec4 aAt;          // x, y, cos and sin of where the door faces
vec3 put(out vec3 n){ vec3 p = aPos; n = vec3(aN.x*aAt.z - aN.y*aAt.w, aN.x*aAt.w + aN.y*aAt.z, aN.z); p = vec3(aAt.x + p.x*aAt.z - p.y*aAt.w, aAt.y + p.x*aAt.w + p.y*aAt.z, p.z);
  if (aTag.y > 4.5) { float w = uTime*4.2 + aAt.x*0.1, a = aTag.z*7.0 - w; vec2 s = vec2(-aAt.w, aAt.z); p.xy += s*(sin(a)*aTag.z*${g(ART.flag.wave)}); p.z += sin(a*0.7 + 1.0)*aTag.z*0.9 - aTag.z*aTag.z*2.0; n = normalize(vec3(s, 0.0) + vec3(aAt.z, aAt.w, 0.0)*(cos(a)*0.55*aTag.z)); }
  if (aTag.y > 1.5 && aTag.y < 2.5) p.xy += sin(uTime*vec2(1.7, 1.3) + p.xy*0.05)*(aTag.z*aTag.z*${g(T.sway)}); return p; }
`;
  const COLOR = `out vec3 vW; out vec3 vN; out vec3 vC; flat out float vMat; out float vX;
void main(){ vW = put(vN); vC = aColor; vMat = aTag.y; vX = aTag.z; gl_Position = uVP*vec4(vW, 1.0); }`, DEPTH = 'void main(){ vec3 n; gl_Position = uSunVP*vec4(put(n), 1.0); }';
  const FRAG = `in vec3 vW; in vec3 vN; in vec3 vC; flat in float vMat; in float vX; out vec4 o;
void main(){
  vec3 n = normalize(vN), v = normalize(uEye - vW), c = vC; float nv = max(dot(n, v), 0.0);
  if (vMat > 4.5) { if (dot(n, v) < 0.0) n = -n; nv = max(dot(n, v), 0.0); }                          // the flag: both sides
  else if (vMat > 3.5) {                   // clods, and with the years a green cap
    float clod = vnoise(vW.xy*0.32 + vW.z*0.21)*0.6 + vnoise(vW.xy*0.9 - vW.z*0.7)*0.4; c *= 0.62 + 0.76*clod;
    n = normalize(n + 0.9*vec3(vnoise(vW.xz*0.8 + 3.0) - 0.5, vnoise(vW.yz*0.8 + 9.0) - 0.5, clod - 0.5)); nv = max(dot(n, v), 0.0);
    c = mix(c, ${g(ART.mound.moss)}*(0.6 + 0.7*clod), smoothstep(0.35, 0.95, uProg)*smoothstep(0.35, 0.65, vN.z*0.75 + (clod - 0.5)*0.6)*step(2.0, vW.z));
  }
  else if (vMat > 2.5) { o = vec4(applyFog(c*(uSkyAmbient*(0.25 + 0.9*vX*vX*vX)), vW), 1.0); return; }                    // the door: no sun gets in
  else if (vMat > 1.5) { float k = clamp(uProg*1.5 - 0.1 + (vC.x - 0.5)*0.4, 0.0, 1.0); c = mix(mix(${g(T.dead[0])}, ${g(T.dead[1])}, vC.x), mix(${g(T.live[0])}, ${g(T.live[1])}, vC.x), k)*(0.55 + 0.6*vX); }
  float low = mix(0.55, 1.0, smoothstep(0.0, 7.0, vW.z)), sh = dot(n, uSunDir) > 0.0 ? sunShadow(vW, n) : 0.0;
  vec3 col = c*(uSunColor*(max(dot(n, uSunDir), 0.0)*sh) + hemisphere(n)*low);
  if (vMat < 0.5) col += c*pow(1.0 - nv, 2.6)*${g(ART.rim)}*(uSkyAmbient*1.5 + uSunColor*max(dot(-v, uSunDir), 0.0))*low;
  else if (vMat < 1.5) { vec3 h = normalize(uSunDir + v); col += uSunColor*(sh*pow(max(dot(n, h), 0.0), 55.0)*${g(ART.gloss)}) + uSkyAmbient*(0.05 + 0.5*pow(1.0 - nv, 4.0)); }
  if (vMat > 4.5) col += c*uSunColor*(0.35*max(dot(-n, uSunDir), 0.0));                               // light through the cloth
  o = vec4(applyFog(col, vW), 1.0);
}`;
  const animalColor = kit.program('helpers', ANIMAL + COLOR, FRAG), animalDepth = kit.program('helpers shadow', ANIMAL + DEPTH, 'void main(){}');
  const heapColor = kit.program('burrows', HEAP + COLOR, FRAG), heapDepth = kit.program('burrows shadow', HEAP + DEPTH, 'void main(){}');
  const soft = kit.program('helpers contact', `layout(location=0) in vec2 aQ; layout(location=1) in vec4 aAt; out vec2 vQ; out vec3 vW; flat out float vA;      // x, y, radius, strength
void main(){ vQ = aQ; vA = aAt.w; vW = vec3(aAt.xy + aQ*aAt.z, ${g(ART.contact.z)}); gl_Position = uVP*vec4(vW, 1.0); }`, `in vec2 vQ; in vec3 vW; flat in float vA; out vec4 o;
void main(){ float r = length(vQ); if (r >= 1.0) discard; float a = 1.0 - r; o = vec4(uFogColor*fogAmount(vW), a*a*(3.0 - 2.0*a)*vA); }`);

  // ───────────── Posing ─────────────
  // Bone b of animal h, a child of matrix `par`: turned and scaled about the pivot, then shifted. Rows of a 3 × 4 matrix.
  const root = new Float32Array(12), BODY = new Float32Array(12), HEAD = new Float32Array(12);
  function joint(to, o, par, px, py, pz, yaw, pitch, roll, sx, sy, sz, tx, ty, tz) {      // pitch lifts the nose
    const cy = Math.cos(yaw), sY = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
    const a = [cy * cp * sx, sY * cp * sx, sp * sx], b = [(-sY * cr - cy * sp * sr) * sy, (cy * cr - sY * sp * sr) * sy, cp * sr * sy], c = [(-cy * sp * cr + sY * sr) * sz, (-sY * sp * cr - cy * sr) * sz, cp * cr * sz];
    const d = [px + tx, py + ty, pz + tz].map((x, e) => x - (a[e] * px + b[e] * py + c[e] * pz));
    for (let r = 0; r < 3; r++) { const col = [a, b, c, d]; for (let k = 0; k < 4; k++) to[o + r * 4 + k] = par ? par[r * 4] * col[k][0] + par[r * 4 + 1] * col[k][1] + par[r * 4 + 2] * col[k][2] + (k === 3 ? par[r * 4 + 3] : 0) : col[k][r]; }
  }
  function pose(h, V, time, curl, push) {
    const G = ART.gait, P = ART.push, N = ART.nap, awake = 1 - curl, w = V.phase[h] / G.stride * TAU, o = h * BONES * 12, sn = Math.sin(w), roll = G.roll * sn * awake * lerp(1, P.roll, push), breath = 1 + N.breath * Math.sin(time * N.rate + h * 1.7) * curl, k = ART.size;
    joint(root, 0, null, 0, 0, 0, V.yaw[h] + G.wag * Math.cos(w) * awake, 0, 0, k, k, k, V.X[h] - Math.cos(V.yaw[h]) * ART.back, V.Y[h] - Math.sin(V.yaw[h]) * ART.back, 0);
    const lean = P.body * push, sh = lerp(1, N.shrink, curl);
    joint(BODY, 0, root, -7, 0, 3, 0, -lean + G.nod * Math.sin(w * 2) * awake - 0.10 * curl, roll, sh * breath, lerp(1, 1.06, curl) * breath, breath * lerp(1, 0.97, curl), P.ahead * push, 0, G.bounce * Math.abs(sn) * awake - 1.1 * curl); bones.set(BODY, o);
    const low = push * P.head + curl * N.tuck, q = lerp(1, 0.95, curl); joint(bones, o + 12, BODY, 5.5, 0, 11, 0.10 * Math.sin(w + 0.8) * awake * (1 - push), -low + 0.05 * Math.sin(w * 2 + 1) * awake, 0, q, q, q, -1.6 * curl, 0, -2.0 * curl + 0.6 * push);
    HEAD.set(bones.subarray(o + 12, o + 24)); const lid = lerp(1, 0.16, curl); joint(bones, o + 72, HEAD, 13.7, 0, 12.7, 0, 0, 0, 1, 1, lid, 0, 0, -0.5 * curl);        // eyes shut
    for (let i = 0; i < 4; i++) { const s = w + (i === 0 || i === 3 ? 0 : Math.PI), front = i < 2, l = 1 - 0.55 * curl; joint(bones, o + (2 + i) * 12, root, front ? 6 : -7.5, i % 2 ? -5 : 5, 5.5, 0, Math.sin(s) * G.swing * awake, 0, l, l, l, front ? -5 * curl : 4 * curl, (i % 2 ? 1.6 : -1.6) * curl, Math.max(0, Math.cos(s)) * 1.6 * awake - 2.4 * curl); }
  }
  const draw = (prog, mesh) => { gl.useProgram(prog.p); if (prog.u.uBone) gl.uniform4fv(prog.u.uBone, bones, 0, n * BONES * 12); if (mesh === heapMesh) { gl.bindVertexArray(mesh.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, mound.solid + BLADE * Math.round(ART.tuft.blades * Math.min(1, kit.quality.floraDensity ?? 1)), n); } else mesh.draw(n); };
  return {
    update(view, dt) {
      const V = view.helpers; n = V ? Math.min(V.n, MOST) : 0; if (!n) { was = 0; return; }
      const step = dt > 0 ? 1 - Math.exp(-ART.ease * dt) : 1; let marks = 0;
      const mark = (x, y, r, a) => { decal[marks++] = x; decal[marks++] = y; decal[marks++] = r; decal[marks++] = a; };
      for (let h = 0; h < n; h++) {
        const st = V.state[h], curl = st === 0 ? 1 : 0, push = st === 2 ? 1 : 0, k = h < was ? step : 1, yaw = V.burrowYaw[h];
        eased[h * 2] += (curl - eased[h * 2]) * k; eased[h * 2 + 1] += (push - eased[h * 2 + 1]) * k; pose(h, V, view.time, eased[h * 2], eased[h * 2 + 1]);
        place[h * 4] = V.burrowX[h]; place[h * 4 + 1] = V.burrowY[h]; place[h * 4 + 2] = Math.cos(yaw); place[h * 4 + 3] = Math.sin(yaw);
        mark(V.X[h] - Math.cos(V.yaw[h]) * ART.back, V.Y[h] - Math.sin(V.yaw[h]) * ART.back, ART.contact.animal, ART.contact.dark); mark(V.burrowX[h], V.burrowY[h], ART.contact.mound, ART.contact.dark * 0.8);
      }
      was = n;
      gl.bindBuffer(gl.ARRAY_BUFFER, placeBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, place, 0, n * 4); gl.bindBuffer(gl.ARRAY_BUFFER, decalBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, decal, 0, marks);
    },
    drawShadow() { if (n) { draw(heapDepth, heapMesh); draw(animalDepth, animalMesh); } },
    drawOpaque() { if (n) { draw(heapColor, heapMesh); draw(animalColor, animalMesh); } },
    drawTransparent() { if (!n) return; gl.useProgram(soft.p); decals.draw(n * 2); },
    dispose() { for (const m of [animalMesh, heapMesh, decals]) m.dispose(); for (const b of [animal.buffer, heap.buffer, placeBuf, decalBuf]) gl.deleteBuffer(b); for (const p of [animalColor, animalDepth, heapColor, heapDepth, soft]) gl.deleteProgram(p.p); },
    triangles: { animal: animal.count / 3, burrow: heap.count / 3 },
  };
}
