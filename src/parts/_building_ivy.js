// The soot on the pyramid's notice boards and the soot ivy that eats it. Used by _building_lockers.js only. Draws: opaque 1 (ivy, once planted).
//
// Everything about one board is worked out once, from its seed: where the vines run (from the planter, up both sides, round the frame, never
// across the note), when each piece of them comes up, and from that, for every spot on the board, WHEN its soot goes: the time the vine
// nearest to it comes by, plus the way from there. The shader only compares that time with the growth. The times are stretched so that
// two things always hold, whatever the seed: at ART.reveal.hold the last digit is still covered, all of it, and at 1 no soot is left anywhere.
// The board's own directions: u to the right for someone facing it, d out of the wall, z up from the floor.
const ART = {
  map: { u: 56, z: [54, 188], cell: 0.5, coarse: 4 },          // cm: half the width and the height of the wall that can be sooty; per texel; texels per step of the distance
  reveal: { first: 0.03, hold: 0.92, last: 0.984, soft: 0.015, pace: 70, rough: [9, 5], fine: 0.012,      // times of the first soot to go, of the last digit's first spot, of its last, when all the rest is gone too; how long a spot takes; cm of soot eaten per unit of growth; unevenness of the edge, cm, coarse and small; the finest crumbs, in time
    knot: { cm: 20, r: 4.5 } },                                   // the soot over the last digit goes later, as if so much further from the vines; within r
  halo: { reach: 5, drips: 17, long: [7, 40], wide: [0.5, 1.7] },      // soot on the wall round the board: cm; what ran down from it: how many, length, half width
  vine: { step: 2.2, r: [0.42, 0.17], sides: 5, wander: 0.9, shoots: 26, shoot: [5, 13], taper: 0.10, keep: 5.5 },       // cm; r: at the foot, at the tip; taper: growth over which a stem fills out; keep: cm between a vine and the note
  leaf: { every: 2.0, size: [3.0, 5.8], stalk: 0.35, open: 0.10, last: 0.87, fold: 0.22, droop: 0.9, sway: [0.07, 1.1] },      // cm; size: length; stalk: share of the length; open: growth it takes to unfold; last: when the last one starts; droop: how far it hangs in foul air; sway: how far, radians/s
  flower: { at: [[-27, 60.5], [36.5, 44]], r: 1.5, petals: 5, birth: 0.93, open: 0.065 },       // from the bottom middle of the board, cm
  lift: { frame: 3.3, cork: 2.4, wall: 1.0 },                  // how far off the wall a vine runs over each
};
export const SOOT_SOFT = ART.reveal.soft;
const TAU = Math.PI * 2, STRIDE = 17;

const h2 = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b), m = (p, q, t) => p + (q - p) * t; return m(m(h2(i, j), h2(i + 1, j), u), m(h2(i, j + 1), h2(i + 1, j + 1), u), v); };

// Where the vines of one board run: [{ p: [[u, d, z, time]…], r0, r1 }]. note: { u, z, half } in the board's directions
function vines(B, P, note, rnd) {
  const V = ART.vine, U = ART.lift, zb = B.z - B.h / 2, zt = B.z + B.h / 2, w = B.w / 2, soil = P.z + P.h / 2 - 2.5, out = [], j = k => (rnd() - 0.5) * 2 * k;
  const far = (u, z) => Math.max(Math.abs(u - note.u), Math.abs(z - note.z)) - note.half;      // cm outside the note
  const over = (u, z) => { const e = Math.max(Math.abs(u) - w, Math.abs(z - B.z) - B.h / 2); return e > 1.4 ? U.wall : e > -3.4 ? U.frame : U.cork; };
  function run(ctrl, t0, t1, r0, r1, wander = V.wander) {      // a smooth line through the points, cut into steps, timed by its length
    const q = [], at = i => ctrl[Math.min(ctrl.length - 1, Math.max(0, i))], seed = rnd() * 99;
    for (let i = 0; i + 1 < ctrl.length; i++) {
      const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)], n = Math.max(1, Math.round(Math.hypot(...b.map((e, k) => c[k] - e)) / V.step));
      for (let k = 0; k < n + (i + 2 === ctrl.length ? 1 : 0); k++) { const t = k / n; q.push(b.map((e, m) => 0.5 * (2 * e + (c[m] - a[m]) * t + (2 * a[m] - 5 * e + 4 * c[m] - d[m]) * t * t + (3 * e - a[m] - 3 * c[m] + d[m]) * t * t * t))); }
    }
    q.forEach((p, i) => { const k = Math.min(1, i / 3) * wander; p[0] += (noise(i * 0.45, seed) - 0.5) * 2 * k; p[2] += (noise(i * 0.45, seed + 40) - 0.5) * 2 * k; });
    let l = 0; const s = q.map((p, i) => (l += i ? Math.hypot(...p.map((e, k) => e - q[i - 1][k])) : 0)); q.forEach((p, i) => p.push(t0 + (t1 - t0) * s[i] / l));
    const v = { p: q, r0, r1 }; out.push(v); return v;
  }
  const F = U.frame, [thick, thin] = V.r;
  for (const s of [-1, 1]) {               // up either side and along the top, till they meet
    const u = k => s * (w - 1.3 + j(0.8)) + (k || 0), end = s < 0 ? 5 : 9;
    run([[s * 14, 9, soil - 1], [s * 20, 7.4, soil + 6], [s * 28, 3.4, soil + 13], [s * 34.5, 2.4, zb - 3.5], [u(), F, zb + 2], [u(), F, zb + 17], [u(), F, B.z + 3], [u(), F, zt - 13], [u(), F, zt - 2.5], [s * (w - 8), F + 0.2, zt - 0.8], [s * 19, F, zt - 1.6 + j(0.6)], [end, F, zt - 1 + j(0.6)]], s < 0 ? 0.0 : 0.05, s < 0 ? 0.80 : 0.86, thick, thin);
  }
  run([[3, 9, soil - 1], [1, 7, soil + 7], [-2, 3.4, soil + 14.5], [-5, F, zb + 0.8], [-15, F, zb + 1.8], [-29, F, zb + 1.2]], 0.02, 0.44, thick * 0.85, thin); run([[-1, 4, soil + 13], [3, F, zb + 0.6], [14, F, zb + 1.9], [30, F, zb + 1.2]], 0.16, 0.50, thick * 0.7, thin);
  for (const [u, k] of [[-22, 1], [9, -1], [26, 1]]) { const f = P.depth, x = u + j(3); run([[x - k * 4, f - 6, soil], [x, f - 1, soil + 4.2], [x + k * 1.5, f + 1.8, soil + 1.5], [x + k * 2.5, f + 1.7, soil - 5], [x + k * 2, f + 1.4, soil - 9 - rnd() * 5]], 0.10 + rnd() * 0.1, 0.45, thick * 0.6, thin, 0.4); }      // over the planter's front
  const main = out.slice(0, 4);
  for (let n = 0, tries = 0; n < V.shoots && tries < 400; tries++) {      // short shoots from them, both ways
    const v = main[Math.floor(rnd() * main.length)], i = 6 + Math.floor(rnd() * (v.p.length - 8)), a = v.p[i]; if (!a || a[2] < zb - 6) continue;
    const b = v.p[i + 1] || v.p[i - 1], long = V.shoot[0] + rnd() * (V.shoot[1] - V.shoot[0]), dir = Math.atan2(b[2] - a[2], b[0] - a[0]) + (rnd() < 0.5 ? -1 : 1) * (0.6 + 0.7 * rnd()), bend = j(0.9), q = [[a[0], a[1], a[2]]]; let [x, , z] = a, ok = true;
    for (let k = 1; k <= 4; k++) { const e = dir + bend * k / 4; x += Math.cos(e) * long / 4; z += Math.sin(e) * long / 4; let d = 0; for (const [p, r] of [[0, 0], [1.6, 0], [-1.6, 0], [0, 1.6], [0, -1.6]]) d = Math.max(d, over(x + p, z + r)); q.push([x, d, z]); if (far(x, z) < V.keep || Math.abs(x) > w + 9 || z > zt + 8 || z < zb - 8) ok = false; }
    if (ok) { run(q, a[3] + 0.02, Math.min(0.90, a[3] + 0.02 + long * 0.011), thin * 1.2, thin * 0.7, 0.3); n++; }
  }
  return out;
}

// ───────────── The map of one board: when its soot goes, how dark the leaves make it, how much soot there is, how thick
// digits: the places of the note's digits, [[u, z, half width, half height]…]; the last one is uncovered last. knots of time as in ART.reveal
function sootMap(B, P, runs, digits, rnd, seed) {
  const M = ART.map, R = ART.reveal, W = Math.round(2 * M.u / M.cell), H = Math.round((M.z[1] - M.z[0]) / M.cell), data = new Float32Array(W * H * 4), pts = runs.flatMap(v => v.p), w = B.w / 2, h = B.h / 2;
  const nc = W / M.coarse + 1, nr = Math.ceil(H / M.coarse) + 1, raw = new Float32Array(nc * nr), near = new Float32Array(nc * nr);      // on a coarse grid
  for (let j = 0; j < nr; j++) for (let i = 0; i < nc; i++) { const u = -M.u + i * M.coarse * M.cell, z = M.z[0] + j * M.coarse * M.cell; let t = 1e9, d1 = 1e9; for (const p of pts) { const d = Math.hypot(p[0] - u, p[2] - z); if (p[3] * R.pace + d < t) t = p[3] * R.pace + d; if (d < d1) d1 = d; } raw[j * nc + i] = t; near[j * nc + i] = d1; }
  const from = (a, i, j) => { const x = i / M.coarse, y = j / M.coarse, p = Math.min(nc - 2, x | 0), q = Math.min(nr - 2, y | 0), s = x - p, t = y - q, o = q * nc + p; return (a[o] * (1 - s) + a[o + 1] * s) * (1 - t) + (a[o + nc] * (1 - s) + a[o + nc + 1] * s) * t; };
  const { long, wide } = ART.halo, drips = Array.from({ length: ART.halo.drips }, () => { const l = long[0] + (long[1] - long[0]) * rnd() ** 2.2; return [(rnd() - 0.5) * 2 * (w - 1), l, wide[0] + (wide[1] - wide[0]) * rnd(), 0.6 + 0.4 * rnd()]; });
  const T = new Float32Array(W * H), last = digits[digits.length - 1], holds = (u, z, [a, b, p, q]) => Math.abs(u - a) <= p + 2 * M.cell && Math.abs(z - b) <= q + 2 * M.cell; let lo = 1e9, mid = 1e9, hi = -1e9;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const o = j * W + i, u = -M.u + (i + 0.5) * M.cell, z = M.z[0] + (j + 0.5) * M.cell, dx = Math.abs(u) - w, dz = Math.abs(z - B.z) - h, e = Math.hypot(Math.max(dx, 0), Math.max(dz, 0)) + Math.min(Math.max(dx, dz), 0);
    const n1 = noise(u / 7 + seed, z / 7), n2 = noise(u / 2.3 + 7, z / 2.3 + seed), k = R.knot;
    let t = from(raw, i, j) + (n1 - 0.5) * R.rough[0] + (n2 - 0.5) * R.rough[1] + k.cm * Math.exp(-((u - last[0]) ** 2 + (z - last[1]) ** 2) / 2 / k.r / k.r); t -= 0.8 * Math.max(0, B.z - h - z);      // what ran down goes before the soot it hangs from
    T[o] = t; const on = e < 1; if (on) { lo = Math.min(lo, t); if (holds(u, z, last)) { mid = Math.min(mid, t); hi = Math.max(hi, t); } }
    // how much soot: all of it on the board; on the wall a ragged edge, and what ran down
    let a = e <= 0.8 ? 1 : 0; if (!a) { const r = ART.halo.reach * (0.35 + 1.3 * n1); a = Math.max(0, 1 - (e - 0.8) / r); a = a * (0.55 + 0.45 * n2);
      if (z < B.z - h) for (const [x, l, b, s] of drips) { const y = (B.z - h - z) / l; if (y > 1) continue; const c = b * (1 - 0.55 * y) * (y > 0.9 ? Math.sqrt((1 - y) * 10) : 1), q = Math.abs(u - x - (noise(z / 6, x) - 0.5) * 1.6) / Math.max(c, 0.01); if (q < 1.4) a = Math.max(a, s * (1 - 0.5 * y) * Math.min(1, (1.4 - q) / 0.7)); } }
    data[o * 4 + 1] = Math.exp(-((from(near, i, j) / 3.6) ** 2)); data[o * 4 + 2] = a; data[o * 4 + 3] = 0.55 * noise(u / 4.1 + 30, z / 3.4 + seed) + 0.45 * n2;
  }
  for (let o = 0; o < W * H; o++) { const t = T[o]; data[o * 4] = Math.min(R.last, Math.max(R.first, t < mid ? R.first + (R.hold - R.first) * (t - lo) / (mid - lo) : R.hold + (R.last - R.hold) * (t - mid) / (hi - mid))); }
  return { W, H, data };
}

// boards: view.building.boards; planter: view.building.fit.notice.planter; notes: per board { u, z, half, digits }, in the board's directions.
// → { soot: GLSL + texture for whoever paints soot, draw(state), … }
export function createIvy({ gl, look, layout, kit }, boards, planter, notes) {
  const g = kit.glsl, A = ART, C = look.office.notice, L = A.leaf, n = boards.length, v = [], ix = [], { norm3, cross } = kit, maps = [];
  boards.forEach((B, b) => {
    const rnd = layout.rng(911 + b * 77 + Math.round(B.x * 3 + B.y)), note = notes[b], runs = vines(B, planter, note, rnd);
    const world = (u, d, z) => [B.x - B.ny * u + B.nx * d, B.y + B.nx * u + B.ny * d, z], dir = (u, d, z) => [-B.ny * u + B.nx * d, B.nx * u + B.ny * d, z];
    maps.push(sootMap(B, planter, runs, note.digits, rnd, b * 13.7 + 3));
    // Vertex: root 3, place on the leaf 3 (along, across, out; a stem: its radius), the way the leaf points 3, its face 3 | board, birth, seed, kind (0 stem, 1 leaf, 2 petal, 3 heart of a flower) | the leaf's length, cm
    const put = (root, q, a, f, birth, seed, kind, size = 1) => { v.push(...root, ...q, ...a, ...f, b, birth, seed, kind, size); return v.length / STRIDE - 1; };
    for (const { p, r0, r1 } of runs) {
      let was = null, side = [0, 0, 1]; const W = p.map(q => world(q[0], q[1], q[2]));
      W.forEach((at, i) => {
        const t = norm3([0, 1, 2].map(k => W[Math.min(W.length - 1, i + 1)][k] - W[Math.max(0, i - 1)][k])), y = norm3(cross(t, Math.abs(t[2]) > 0.95 ? [B.nx, B.ny, 0] : side)), x = cross(y, t), r = r0 + (r1 - r0) * i / W.length;
        const now = Array.from({ length: A.vine.sides + 1 }, (_, k) => { const c = Math.cos(k / A.vine.sides * TAU), s = Math.sin(k / A.vine.sides * TAU); return put(at, [r, i * 0.8, 0], t, [0, 1, 2].map(e => x[e] * c + y[e] * s), p[i][3], 0, 0); });
        if (was) for (let k = 0; k < A.vine.sides; k++) ix.push(was[k], was[k + 1], now[k + 1], was[k], now[k + 1], now[k]); was = now;
      });
    }
    // an ivy leaf: two lobes at the foot, two at the sides, a point; [along, half width, where the midrib is]. Its stalk in front of it
    const lobes = [[-0.10, 0.30, 0.02], [0.10, 0.50, 0.10], [0.27, 0.31, 0.27], [0.49, 0.42, 0.45], [0.66, 0.20, 0.66], [1, 0.0, 1]], petal = [[0, 0.05, 0], [0.35, 0.26, 0.35], [0.75, 0.32, 0.75], [1, 0.12, 1]];
    function leaf(root, a, f, size, birth, kind = 1) {
      a = norm3(a); f = norm3([0, 1, 2].map(k => f[k] - a[k] * (a[0] * f[0] + a[1] * f[1] + a[2] * f[2]))); const seed = rnd(), S = kind === 1 ? L.stalk : 0, rows = kind === 1 ? lobes : petal;
      const at = (x, y, h) => put(root, [x * size, y * size, h * size], a, f, birth, seed, kind, size), drop = x => -0.22 * x * x;
      if (S) { const s = [at(0, -0.025, 0), at(0, 0.025, 0), at(S, 0.022, 0.02), at(S, -0.022, 0.02)]; for (const k of s) v[k * STRIDE + 15] = 0.5; ix.push(s[0], s[1], s[2], s[0], s[2], s[3]); }
      const R = rows.map(([x, y, m]) => [at(S + x, -y, drop(x) - 0.02 + L.fold * y), at(S + m, 0, drop(m)), at(S + x, y, drop(x) - 0.02 + L.fold * y)]);
      for (let i = 0; i + 1 < R.length; i++) for (let k = 0; k < 2; k++) ix.push(R[i][k], R[i][k + 1], R[i + 1][k + 1], R[i][k], R[i + 1][k + 1], R[i + 1][k]);
    }
    const soil = planter.z + planter.h / 2 - 2.5, clear = (u, z) => Math.max(Math.abs(u - note.u), Math.abs(z - note.z)) - note.half;
    for (const { p } of runs) {
      let walked = 0, hand = rnd() < 0.5 ? 1 : -1;
      for (let i = 1; i < p.length; i++) {
        walked += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1], p[i][2] - p[i - 1][2]); if (walked < L.every && i < p.length - 1 || p[i][2] < soil + 2 && p[i][1] < planter.depth) continue; walked = 0; hand = -hand;
        const [u, d, z, t] = p[i], tu = p[i][0] - p[i - 1][0], tz = p[i][2] - p[i - 1][2], l = Math.hypot(tu, tz) || 1, tip = i === p.length - 1, size = (L.size[0] + (L.size[1] - L.size[0]) * rnd()) * (tip ? 0.75 : 1);
        const side = tip ? 0.2 : 0.9 * hand, along = tip ? 1 : 0.35, a = [(-tz * side + tu * along) / l + (rnd() - 0.5) * 0.5, 0.22 + 0.2 * rnd(), (tu * side + tz * along) / l - 0.38 + (rnd() - 0.5) * 0.4];
        if (clear(u + a[0] * size, z + a[2] * size) < 1.5) continue;
        leaf(world(u, d + 0.2, z), dir(...a), dir((rnd() - 0.5) * 0.7, 1, 0.45 + (rnd() - 0.5) * 0.5), size, Math.min(L.last, t + 0.02));
      }
    }
    // the seedling, there from the start
    for (const [u, k] of [[-14, 1], [3, 0.8], [14, 0.9]]) for (let i = 0; i < 5; i++) { const a = i * 2.4 + u, z = soil - 0.6 + i * 1.1 * k, x = u + i * 0.35 * Math.sign(u - 1); leaf(world(x, 9 - i * 0.2, z), dir(Math.cos(a), Math.sin(a), 0.7), dir(-Math.cos(a) * 0.5, -Math.sin(a) * 0.5 + 0.2, 1), (2.4 + rnd()) * k, -1); }
    for (const [u, up] of A.flower.at) {   // tiny pale flowers, when it is done
      const at = world(u, A.lift.frame + 1.9, B.z - B.h / 2 + up); for (let i = 0; i < A.flower.petals; i++) { const a = i / A.flower.petals * TAU + u; leaf(at, dir(Math.cos(a), 0.35, Math.sin(a)), dir(-Math.cos(a) * 0.3, 1, -Math.sin(a) * 0.3), A.flower.r, A.flower.birth, 2); }
      const o = put(at, [0.45, 0, 0.3], dir(1, 0, 0), dir(0, 1, 0), A.flower.birth, 0, 3), m = [[-0.22, 0.4], [-0.22, -0.4], [0.45, 0]].map(([x, y]) => put(at, [x, y, 0.3], dir(1, 0, 0), dir(0, 1, 0), A.flower.birth, 0, 3)); ix.push(o, m[0], m[1], m[0], m[1], m[2]);
    }
  });
  const buf = kit.buffer(new Float32Array(v)), at = (loc, size, offset) => ({ loc, size, buffer: buf, stride: STRIDE, offset });
  const mesh = kit.mesh({ attributes: [at(0, 3, 0), at(1, 3, 3), at(2, 3, 6), at(3, 3, 9), at(4, 4, 12), at(5, 1, 16)], index: new Uint32Array(ix) });

  // ───────────── The maps of all boards side by side in one texture
  const { W, H } = maps[0], all = new Float32Array(W * n * H * 4), tex = gl.createTexture(); maps.forEach((m, b) => { for (let j = 0; j < H; j++) all.set(m.data.subarray(j * W * 4, (j + 1) * W * 4), (j * W * n + b * W) * 4); });
  gl.bindTexture(gl.TEXTURE_2D, tex); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, W * n, H, 0, gl.RGBA, gl.FLOAT, all);
  for (const [k, q] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, q);
  const M = A.map, R = A.reveal;
  // sootAt(p, b): the map at p (u, z) of board b: time it goes, darkness of the leaves, how much of it, how thick. sootLeft: 1 covered … 0 gone, at growth G (below 0: not planted)
  const soot = `uniform highp sampler2D uSoot;
vec4 sootAt(vec2 p, float b){ vec2 q = clamp(vec2(p.x + ${g(M.u)}, p.y - ${g(M.z[0])})/${g(M.cell)}, vec2(0.5), ${g([W - 0.5, H - 0.5])}); return textureLod(uSoot, vec2(q.x + b*${g(W)}, q.y)/${g([W * n, H])}, 0.0); }
float sootLeft(float t, vec2 p, float G){ t -= ${g(R.fine)}*vnoise(p*2.6); return 1.0 - smoothstep(t, t + ${g(R.soft)}, G); }
vec3 sootColor(vec2 p, float thick){ return mix(${g(C.soot[0])}, ${g(C.soot[1])}, clamp(0.75*thick + 0.5*(vnoise(p*3.7) - 0.4), 0.0, 1.0)); }
`;

  const prog = kit.program('soot ivy', `layout(location=0) in vec3 aRoot; layout(location=1) in vec3 aQ; layout(location=2) in vec3 aDir; layout(location=3) in vec3 aFace; layout(location=4) in vec4 aM; layout(location=5) in float aLong;
uniform vec3 uIvy[${n}]; out vec3 vW; out vec3 vN; out vec2 vL; flat out vec4 vM; out float vS;      // uIvy: growth, how clear the air is, how much it is looked at
void main(){
  vec3 I = uIvy[int(aM.x + 0.5)]; float G = I.x, dull = 1.0 - I.y, k = aM.w, size = 0.0; vec3 p; vN = aFace; vS = aM.z;
  if (G >= 0.0) {
    if (k < 0.25) { size = aM.y >= 0.0 ? smoothstep(0.0, ${g(A.vine.taper)}, G - aM.y) : 1.0; p = aRoot + aFace*aQ.x*size; }
    else {
      size = aM.y < 0.0 ? 1.0 : smoothstep(aM.y, aM.y + (k > 1.5 ? ${g(A.flower.open)} : ${g(L.open)}), G);
      vec3 a = aDir, f = aFace; float w = sin(uTime*${g(L.sway[1])}*(0.8 + 0.5*aM.z) + aM.z*40.0 + aRoot.z*0.05)*${g(L.sway[0])}*(k > 1.5 ? 0.3 : 1.0)*(1.0 - 0.6*dull);
      if (k < 1.5) a.z -= ${g(L.droop)}*dull*(0.6 + 0.6*aM.z); a = normalize(a + f*w); f = normalize(f - a*dot(a, f)); vec3 s = cross(f, a); s = normalize(s + f*w*0.6);
      float curl = k < 1.5 ? 1.0 - 0.28*dull : 1.0;             // dry leaves close a little along the midrib
      p = aRoot + (a*aQ.x + s*aQ.y*curl + f*(aQ.z + (1.0 - curl)*abs(aQ.y)*1.6))*size; vN = normalize(f - s*sign(aQ.y)*0.30);
    }
  }
  vL = k > 0.75 && k < 1.25 ? aQ.xy/aLong - vec2(${g(L.stalk)}, 0.0) : aQ.xy;      // on a leaf: shares of its length, from the foot of the blade
  vM = vec4(aM.xy, I.z, k); vW = p; gl_Position = size <= 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : uVP*vec4(p, 1.0);
}`, `uniform vec3 uIvy[${n}]; in vec3 vW; in vec3 vN; in vec2 vL; flat in vec4 vM; in float vS; out vec4 o;
void main(){
  vec3 I = uIvy[int(vM.x + 0.5)], n = normalize(vN), v = normalize(uEye - vW), c; float dull = 1.0 - I.y, k = vM.w, thin = 0.0, gloss = 0.0; if (k > 0.25 && dot(n, v) < 0.0) n = -n;
  if (k < 0.75) { c = ${g(C.stem)}*(0.75 + 0.5*vnoise(vec2(vL.y*1.7, vS*9.0))); c = mix(c, c*0.7, dull); }
  else if (k < 1.5) {
    c = mix(${g(C.leaf[0])}, ${g(C.leaf[1])}, fract(vS*7.3)*0.8 + 0.2*vnoise(vL*1.5 + vS*20.0));
    // veins: the midrib and one to each lobe, from the foot of the blade
    vec2 q = vec2(vL.x, abs(vL.y)); float fw = max(fwidth(vL.x), fwidth(vL.y)) + 1e-3, d = min(q.y, min(abs(q.x*0.98 - q.y*0.196), abs((q.x - 0.1)*0.733 - q.y*0.68))), vein = (1.0 - smoothstep(0.012, 0.030 + fw, d))*min(1.0, 0.04/fw);
    c = mix(c, ${g(C.vein)}, 0.45*vein); c = mix(c, mix(vec3(dot(c, vec3(0.3, 0.6, 0.1))), ${g(C.dormant)}, 0.55), 0.6*dull)*(1.0 - 0.18*dull); thin = 0.35; gloss = mix(0.45, 0.08, dull);
  } else c = k < 2.5 ? ${g(C.petal)} : ${g(C.heart)};
  float ndl = dot(n, uSunDir), sh = ndl > 0.0 ? sunShadow(vW, n) : 0.0; vec3 r = reflect(-v, n), col = shade(c, n, sh) + thin*c*vec3(1.0, 1.2, 0.45)*uSunColor*0.22;
  vec2 out2 = normalize(n.xy + 1e-4); col += gloss*(0.05*uZenith*smoothstep(0.0, 0.9, r.z) + uSunColor*0.16*pow(max(dot(r, normalize(uSunDir + vec3(out2*0.9, 0.0))), 0.0), 22.0));
  o = vec4(applyFog(col*(1.0 + ${g(C.aimed)}*vM.z), vW), 1.0);
}`);
  return {
    soot, maps, notes, tex,
    draw(state) { gl.useProgram(prog.p); gl.uniform3fv(prog.u.uIvy, state); mesh.draw(); },      // state: per board growth, how clear the air is, how much it is looked at
    dispose() { mesh.dispose(); gl.deleteBuffer(buf); gl.deleteTexture(tex); gl.deleteProgram(prog.p); },
  };
}
