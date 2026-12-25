// Fence: hand-built post-and-rail around the clearing, with a gate and its painted sign. All geometry is built once.
// This file also exports the small workshop that props.js uses: a mesh builder, the solid-material shader and the growth shader.
import { srgb } from '../look.js';
import { createRuns } from '../gfx/cull.js';
import { rng, signText } from '../layout.js';

const ART = {
  seed: 71,                                            // every random choice in the fence
  // ── wood (shared with the props)
  wood: {
    polluted: [srgb(0.25, 0.25, 0.25), srgb(0.48, 0.475, 0.455)],   // dark grain … light grain
    restored: [srgb(0.40, 0.255, 0.13), srgb(0.74, 0.53, 0.31)],
    tint: 0.22,                                        // brightness spread between members
    ringScale: 2.6,                                    // growth rings, radians per cm
    crack: srgb(0.07, 0.055, 0.045), crackAmount: { polluted: 0.85, restored: 0.45 },
    knot: srgb(0.17, 0.10, 0.06),
    soot: srgb(0.075, 0.07, 0.065), sootAmount: 0.85,   // black grime streaks, polluted only
    lowDark: 0.55, lowHeight: 34,                      // brightness at the ground, and how far up (cm) it reaches
    relief: 0.16,                                      // grain bump height, cm
  },
  moss: {
    color: [srgb(0.16, 0.245, 0.08), srgb(0.36, 0.45, 0.16)],         // dark … light
    from: 0.30, full: 1.0,                             // prog range over which it spreads
    amount: 0.43,                                      // coverage at full
    height: 0.5,                                       // cushion bump, cm
  },
  iron: srgb(0.15, 0.13, 0.12), ironRust: srgb(0.29, 0.175, 0.11),    // nails, hinges, hoops
  rope: srgb(0.52, 0.42, 0.27),                        // lashings
  contact: { dark: 0.45, height: 22 },                 // ambient occlusion near the ground
  leafGlow: 0.55,                                      // sunlight passing through leaves
  // ── posts
  post: { radius: [5.6, 6.9], heightJitter: 6, lean: 4, leanIn: 1.5, slant: 0.42, sink: 9 },     // degrees; leanIn = towards the clearing
  gatePost: { radius: 9.2, height: 148 },
  // ── rails
  rail: { sag: 2.6, bend: 1.3, twist: 0.16, overlap: 13, stagger: 5.2, ends: 0.78 },             // cm, cm, radians, cm past the post, cm, section scale at tips
  kick: { z: 6, height: 19, thick: 3 },                // board from below ground to ~15 cm
  lashedEvery: 5,                                      // one joint in this many is roped, the rest nailed
  broken: { 3: 'snapped', 9: 'missing', 15: 'snapped', 20: 'snapped' },                          // bay number → what happened to its top rail
  cornerTuck: 6.5,                                     // cm behind the post's axis, at the two corners by the gate
  bracedPost: 5,                                       // index in the walk around the fence
  // ── gate
  gate: { open: 13, length: 184, bottom: 13, bars: [18, 36, 55, 76, 101], barHeight: 8.5, thick: 3.4 },  // degrees outward; cm
  sign: {
    size: [152, 57], z: 66,
    board: { polluted: srgb(0.30, 0.31, 0.27), restored: srgb(0.105, 0.27, 0.19) },              // background paint
    letters: { polluted: srgb(0.55, 0.52, 0.43), restored: srgb(0.95, 0.89, 0.70) },
    leaf: { polluted: srgb(0.36, 0.38, 0.26), restored: srgb(0.52, 0.74, 0.22) },
    broom: { polluted: srgb(0.45, 0.39, 0.27), restored: srgb(0.93, 0.66, 0.20) },
    warning: { plate: { polluted: srgb(0.74, 0.70, 0.59), restored: srgb(0.86, 0.82, 0.68) }, ink: { polluted: srgb(0.33, 0.07, 0.05), restored: srgb(0.44, 0.22, 0.18) }, wear: 0.6 },   // the NO DUMPING plate in props.js; wear multiplies the wear below
    wear: { polluted: 0.40, restored: 0.06 },          // how much paint has flaked off
  },
  // ── vines
  vine: {
    posts: [1, 4, 7, 10, 13, 17, 21], railLength: 105, start: 0.6, span: 0.3,                    // start/span in prog
    stem: srgb(0.24, 0.20, 0.09), leaf: [srgb(0.13, 0.33, 0.08), srgb(0.38, 0.60, 0.15)], leafSize: [3.6, 6.2],
  },
  sway: 0.5,                                           // cm, leaves in the breeze
};

// ═════════════ Workshop: builder ═════════════
const TAU = Math.PI * 2;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const nrm = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const lerp = (a, b, t) => a + (b - a) * t, rad = d => d * Math.PI / 180;
export const MAT = { wood: 0, sign: 1, iron: 2, rope: 3, paint: 4, rubber: 5, stone: 6, bag: 7, glass: 8, bark: 9, straw: 10, soil: 11, dark: 12 };

// Cross-sections: points { x, y, nx, ny } in cm, counter-clockwise.
export const section = {
  rect(w, h, c = Math.min(w, h) * 0.18) {
    const a = w / 2, b = h / 2, P = [];
    for (const [sx, sy, first] of [[1, -1, 0], [1, 1, 1], [-1, 1, 0], [-1, -1, 1]]) {
      const onX = { x: sx * a, y: sy * (b - c), nx: sx, ny: 0 }, onY = { x: sx * (a - c), y: sy * b, nx: 0, ny: sy };
      P.push(...(first ? [onX, onY] : [onY, onX]));
    }
    return P;
  },
  round(r, n = 8) { return Array.from({ length: n }, (_, i) => { const a = i / n * TAU, c = Math.cos(a), s = Math.sin(a); return { x: c * r, y: s * r, nx: c, ny: s }; }); },
  split(r, rnd, sides = 7) {                           // hand-split: irregular faces with softened corners
    const c = Array.from({ length: sides }, (_, i) => { const a = (i + (rnd() - 0.5) * 0.55) / sides * TAU, k = r * (0.87 + rnd() * 0.26); return [Math.cos(a) * k, Math.sin(a) * k]; }), P = [];
    for (let i = 0; i < sides; i++) {
      const p = c[i], q = c[(i + 1) % sides], f = nrm([q[1] - p[1], p[0] - q[0], 0]);
      for (const t of [0.17, 0.83]) {
        const x = lerp(p[0], q[0], t), y = lerp(p[1], q[1], t), m = nrm([f[0] * 0.8 + x / r * 0.2, f[1] * 0.8 + y / r * 0.2, 0]);
        P.push({ x, y, nx: m[0], ny: m[1] });
      }
    }
    return P;
  },
};

export function createBuilder(seed) {
  const V = [], I = [], rnd = rng(seed), stack = [];
  let M = { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
  let mat = MAT.wood, tint = 0, wear = 0.5, ao = null, memberSeed = 0;
  const pt = p => add(add(add(M.o, M.x, p[0]), M.y, p[1]), M.z, p[2]);
  const dir = n => nrm([M.x[0] * n[0] + M.y[0] * n[1] + M.z[0] * n[2], M.x[1] * n[0] + M.y[1] * n[1] + M.z[1] * n[2], M.x[2] * n[0] + M.y[2] * n[1] + M.z[2] * n[2]]);
  function vert(p, n, l) {
    const w = pt(p), m = dir(n);
    V.push(w[0], w[1], w[2], m[0], m[1], m[2], l[0], l[1], l[2], memberSeed, mat, tint, wear, ao ? ao(p, n) : 1);
    return V.length / 14 - 1;
  }
  const api = {
    rnd,
    set(o) { if (o.mat !== undefined) mat = o.mat; if (o.tint !== undefined) tint = o.tint; if (o.wear !== undefined) wear = o.wear; if (o.ao !== undefined) ao = o.ao; return api; },
    member() { memberSeed = Math.floor(rnd() * 97) + rnd() * 0.5; return api; },
    // Local frame: origin, then yaw (about z), pitch (nose up about y), roll (about x), scale.
    at(o, { yaw = 0, pitch = 0, roll = 0, scale = 1 } = {}, fn) {
      const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
      const x = [cy * cp, sy * cp, sp], y0 = [-sy, cy, 0], z0 = crs(x, y0);
      const y = add([y0[0] * cr, y0[1] * cr, y0[2] * cr], z0, sr), z = add([z0[0] * cr, z0[1] * cr, z0[2] * cr], y0, -sr);
      const v = a => [0, 1, 2].map(i => (M.x[i] * a[0] + M.y[i] * a[1] + M.z[i] * a[2]) * scale);
      stack.push(M); M = { o: pt(o), x: v(x), y: v(y), z: v(z) }; fn(api); M = stack.pop(); return api;
    },
    world: pt,
    // A bar from a to b with a cross-section. `up` steers the section's y axis.
    bar(a, b, prof, { up = [0, 0, 1], segs = 1, bow = [0, 0], twist = 0, scale = () => 1, slant = [0, 0], slantA = [0, 0], cap = 0.7, rough = 0, flat = false } = {}) {
      api.member();
      const d = sub(b, a), L = Math.hypot(...d), ex = nrm(d);
      let ey = crs(up, ex); if (Math.hypot(...ey) < 1e-3) ey = crs([1, 0, 0], ex); ey = nrm(ey); const ez = crs(ex, ey);
      const n = prof.length, rings = [];
      const ring = (s, k, inset, axial) => {
        const t = s / L, tw = twist * (t - 0.5), c = Math.cos(tw), q = Math.sin(tw), u = 4 * t * (1 - t);
        const wob = rough ? 1 + (rnd() - 0.5) * rough : 1, near = t < 0.5 ? slantA : slant, edge = Math.max(0, 1 - Math.min(s, L - s) / 6), row = [];
        for (const p of prof) {
          const f = scale(t) * wob * k, x0 = p.x * f, y0 = p.y * f, r = Math.hypot(x0, y0) || 1, x = x0 - x0 / r * inset, y = y0 - y0 / r * inset;
          const yy = x * c - y * q, zz = x * q + y * c, ss = s + (near[0] * yy + near[1] * zz) * edge;
          const pos = [0, 1, 2].map(i => a[i] + ex[i] * ss + ey[i] * (yy + bow[0] * u) + ez[i] * (zz + bow[1] * u));
          const m = axial ? ex.map(v => v * axial) : (() => { const ny = p.nx * c - p.ny * q, nz = p.nx * q + p.ny * c; return [0, 1, 2].map(i => ey[i] * ny + ez[i] * nz); })();
          row.push(vert(pos, m, [ss, x, y]));
        }
        rings.push(row); return row;
      };
      const c = flat ? 0 : Math.min(cap, L * 0.2);
      const close = (row, s, ax) => {                  // fan the end face
        const k = V.length / 14, t = s / L, u = 4 * t * (1 - t);
        let m = [0, 0, 0]; for (const i of row) for (let j = 0; j < 3; j++) m[j] += V[i * 14 + j] / n;
        const l = [s, 0, 0], e = dir(ex.map(v => v * ax)); V.push(...m, ...e, ...l, memberSeed, mat, tint, wear, V[row[0] * 14 + 13]);
        for (let i = 0; i < n; i++) I.push(k, row[i], row[(i + 1) % n]);
      };
      close(ring(0, 1, c, -1), 0, -1);
      for (let i = 0; i <= segs; i++) ring(c + (L - 2 * c) * i / segs, 1, 0, 0);
      close(ring(L, 1, c, 1), L, 1);
      api.stitch(flat ? rings.slice(1, -1) : rings, true);      // flat: sawn square, no bevel at the ends
      return api;
    },
    nail(c, d, r = 0.95) {                             // a five-sided dome
      api.member(); d = nrm(d); const u = nrm(crs(d, Math.abs(d[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), v = crs(d, u);
      const row = (k, h, up) => Array.from({ length: 5 }, (_, i) => { const a = i / 5 * TAU, m = add(u.map(q => q * Math.cos(a)), v, Math.sin(a)); return vert(add(add(c, m, r * k), d, h), nrm(add(m, d, up)), [0, 0, 0]); });
      const A = row(1, -0.5, 0), B = row(0.72, 0.5, 1.4), t = vert(add(c, d, 0.6), d, [0, 0, 0]); api.stitch([A, B], true); for (let i = 0; i < 5; i++) I.push(t, B[i], B[(i + 1) % 5]);
      return api;
    },
    stitch(rings, closed) {
      for (let j = 0; j + 1 < rings.length; j++) { const A = rings[j], B = rings[j + 1], n = A.length;
        for (let i = 0; i < (closed ? n : n - 1); i++) { const k = (i + 1) % n; I.push(A[i], A[k], B[k], A[i], B[k], B[i]); } }
      return api;
    },
    box(c, size, opt = {}) {                           // bevelled box, longest use: along x
      const h = size[0] / 2; return api.bar([c[0] - h, c[1], c[2]], [c[0] + h, c[1], c[2]], section.rect(size[1], size[2], opt.bevel ?? Math.min(size[1], size[2]) * 0.18), { cap: opt.bevel ?? Math.min(...size) * 0.18, ...opt });
    },
    tube(P, r, sides = 6, { taper = 0, closed = false } = {}) {       // round tube along a polyline
      api.member(); const rings = [], n = P.length; let s = 0, side = null;
      for (let i = 0; i < n; i++) {
        const a = P[closed ? (i + n - 1) % n : Math.max(0, i - 1)], b = P[closed ? (i + 1) % n : Math.min(n - 1, i + 1)], t = nrm(sub(b, a));
        side = side ? nrm(sub(side, t.map(v => v * (side[0] * t[0] + side[1] * t[1] + side[2] * t[2])))) : nrm(crs(t, Math.abs(t[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
        const up = crs(t, side), k = r * (1 - taper * i / (n - 1)); if (i) s += Math.hypot(...sub(P[i], P[i - 1]));
        rings.push(Array.from({ length: sides }, (_, j) => { const q = j / sides * TAU, c = Math.cos(q), d = Math.sin(q), m = add(side.map(v => v * c), up, d);
          return vert(add(P[i], m, k), m, [s, c * k, d * k]); }));
      }
      if (closed) rings.push(rings[0]);
      return api.stitch(rings, true);
    },
    // Surface from a function (u, v) → point. u wraps when closed. Normals by differences; u anticlockwise and v upward face out.
    grid(nu, nv, fn, { closed = true, local = null } = {}) {
      api.member(); const e = 1e-3, rings = [];
      for (let j = 0; j <= nv; j++) { const row = [];
        for (let i = 0; i < nu + (closed ? 0 : 1); i++) {
          const u = i / nu, v = j / nv, p = fn(u, v), w = Math.min(1 - 2e-2, Math.max(2e-2, v));
          let m = crs(sub(fn(u + e, w), fn(u - e, w)), sub(fn(u, Math.min(1, w + e)), fn(u, Math.max(0, w - e))));
          row.push(vert(p, nrm(m), local ? local(u, v, p) : p));
        } rings.push(row); }
      return api.stitch(rings, closed);
    },
    lathe(profile, seg = 20, { local = null, squash = null } = {}) {   // [[r, z] …] bottom to top on the outside; repeat a point for a crease
      api.member(); const rings = [];
      const T = profile.map((p, i) => { const a = profile[Math.max(0, i - 1)], b = profile[Math.min(profile.length - 1, i + 1)];
        const same = q => q && q[0] === p[0] && q[1] === p[1], A = same(a) ? p : a, B = same(b) ? p : b, dr = B[0] - A[0], dz = B[1] - A[1], l = Math.hypot(dr, dz) || 1; return [dz / l, -dr / l]; });
      profile.forEach((p, j) => rings.push(Array.from({ length: seg }, (_, i) => {
        const a = i / seg * TAU, c = Math.cos(a), s = Math.sin(a), q = [c * p[0], s * p[0], p[1]];
        return vert(squash ? squash(q, a) : q, [c * T[j][0], s * T[j][0], T[j][1]], local ? local(a, p) : [p[1], c * p[0], s * p[0]]); })));
      return api.stitch(rings, true);
    },
    quad(p, n, uv) { api.member(); const k = p.map((q, i) => vert(q, n, uv[i])); I.push(k[0], k[1], k[2], k[0], k[2], k[3]); return api; },
    get triangles() { return I.length / 3; },
    mesh(kit) {
      const data = new Float32Array(V), at = (loc, size, offset) => ({ loc, size, offset, stride: 14, buffer });
      const buffer = kit.buffer(data), m = kit.mesh({ attributes: [at(0, 3, 0), at(1, 3, 3), at(2, 4, 6), at(3, 4, 10)], index: new Uint32Array(I) });
      const runs = createRuns(I.length / 3, (t, add) => { for (let c = t * 3; c < t * 3 + 3; c++) add(data[I[c] * 14], data[I[c] * 14 + 1], data[I[c] * 14 + 2], 0.01); });
      return { draw: f => runs(f, (first, n) => m.range(first * 3, n * 3)), triangles: I.length / 3, dispose() { m.dispose(); kit.gl.deleteBuffer(buffer); } };
    },
  };
  return api;
}

// ═════════════ Workshop: things that grow ═════════════
// Every vertex knows the point it grows from, the prog at which it starts, and its kind (0 plant, 1 songbird, 2 crow).
export function createGrowth() {
  const V = [];
  let anchor = [0, 0, 0], th = 0.5, span = 0.2, kind = 0, phase = 0, color = [1, 1, 1];
  const api = {
    set(o) { if (o.anchor) anchor = o.anchor; if (o.th !== undefined) th = o.th; if (o.span !== undefined) span = o.span; if (o.kind !== undefined) kind = o.kind; if (o.phase !== undefined) phase = o.phase; if (o.color) color = o.color; return api; },
    tri(a, b, c, na, nb = na, nc = na, k = [1, 1, 1]) {
      [[a, na], [b, nb], [c, nc]].forEach(([p, n], i) => V.push(...p, ...n, ...anchor, color[0] * k[i], color[1] * k[i], color[2] * k[i], th, span, kind, phase)); return api;
    },
    leaf(p, d, n, len, wid) {                          // folded along its midrib
      const e = nrm(d), s = nrm(crs(n, e)), m = nrm(crs(e, s)), mid = add(p, e, len * 0.45), tip = add(add(p, e, len), m, -len * 0.18);
      const l = add(add(mid, s, wid / 2), m, len * 0.09), r = add(add(mid, s, -wid / 2), m, len * 0.09), nl = nrm(add(m, s, -0.35)), nr = nrm(add(m, s, 0.35));
      return api.tri(p, l, mid, nl, nl, nl, [0.7, 1.1, 0.85]).tri(l, tip, mid, nl, nl, nl, [1.1, 1.2, 0.85]).tri(p, mid, r, nr, nr, nr, [0.7, 0.85, 1.1]).tri(mid, tip, r, nr, nr, nr, [0.85, 1.2, 1.1]);
    },
    stem(P, r, sides = 4, step = null) {               // tube; step(i) may move the anchor and threshold as it goes
      const ring = i => { const t = nrm(sub(P[Math.min(P.length - 1, i + 1)], P[Math.max(0, i - 1)])), a = nrm(crs(t, Math.abs(t[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), b = crs(t, a);
        return Array.from({ length: sides }, (_, j) => { const q = j / sides * TAU, m = add(a.map(v => v * Math.cos(q)), b, Math.sin(q)); return [add(P[i], m, r * (1 - 0.6 * i / P.length)), m]; }); };
      for (let i = 0; i + 1 < P.length; i++) { if (step) step(i); const A = ring(i), B = ring(i + 1);
        for (let j = 0; j < sides; j++) { const k = (j + 1) % sides; api.tri(A[j][0], A[k][0], B[k][0], A[j][1], A[k][1], B[k][1]).tri(A[j][0], B[k][0], B[j][0], A[j][1], B[k][1], B[j][1]); } }
      return api;
    },
    surface(nu, nv, fn, shade = null) {                // closed in u, like the builder's grid
      const e = 1e-3, at = (i, j) => { const u = i / nu, v = j / nv, w = Math.min(0.98, Math.max(0.02, v)), n = nrm(crs(sub(fn(u + e, w), fn(u - e, w)), sub(fn(u, w + e), fn(u, w - e)))); return [fn(u, v), n]; };
      const base = color;
      for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
        const a = at(i, j), b = at(i + 1, j), c = at(i + 1, j + 1), d = at(i, j + 1);
        if (shade) color = shade((i + 0.5) / nu, (j + 0.5) / nv) || base;
        api.tri(a[0], b[0], c[0], a[1], b[1], c[1]).tri(a[0], c[0], d[0], a[1], c[1], d[1]);
      }
      color = base; return api;
    },
    get triangles() { return V.length / 48; },
    mesh(kit) {
      const data = new Float32Array(V), buffer = kit.buffer(data), at = (loc, size, offset) => ({ loc, size, offset, stride: 16, buffer });
      const m = kit.mesh({ count: data.length / 16, attributes: [at(0, 3, 0), at(1, 3, 3), at(2, 3, 6), at(3, 3, 9), at(4, 4, 12)] });
      const runs = createRuns(data.length / 48, (t, add) => {      // plants reach from their anchor to their full size; birds turn about theirs
        for (let o = t * 48; o < t * 48 + 48; o += 16) {
          const d = data, far = Math.hypot(d[o] - d[o + 6], d[o + 1] - d[o + 7], d[o + 2] - d[o + 8]), bird = d[o + 14] > 0.5;
          add(d[o + 6], d[o + 7], d[o + 8], bird ? far + 16 : ART.sway * 1.5); if (!bird) add(d[o], d[o + 1], d[o + 2], ART.sway * 1.5);
        }
      });
      return { draw: f => runs(f, (first, n) => m.range(first * 3, n * 3)), triangles: data.length / 48, dispose() { m.dispose(); kit.gl.deleteBuffer(buffer); } };
    },
  };
  return api;
}
const GROW_VS = matrix => `
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aN; layout(location=2) in vec3 aAnchor; layout(location=3) in vec3 aCol; layout(location=4) in vec4 aGrow;
out vec3 vW; out vec3 vN; out vec3 vC; flat out float vKind;
void main(){
  float g = smoothstep(aGrow.x, aGrow.x + aGrow.y, uProg), kind = aGrow.z;
  vec3 d = aPos - aAnchor, n = aN;
  if (kind > 1.5) g = 1.0 - g;                                             // crows leave
  if (kind > 0.5) {                                                        // birds: a quick dip now and then, and a turn of the body
    float t = uTime*1.3 + aGrow.w*6.283, dip = pow(max(0.0, sin(t)), 24.0)*0.55, turn = 0.35*smoothstep(-0.3, 0.3, sin(t*0.37 + 2.0));
    float c = cos(turn), s = sin(turn); d.xy = mat2(c, s, -s, c)*d.xy; n.xy = mat2(c, s, -s, c)*n.xy;
    float f = cos(aGrow.w*40.0), h = sin(aGrow.w*40.0); vec3 fwd = vec3(f, h, 0.0);     // builder faces each bird along this heading
    fwd.xy = mat2(c, s, -s, c)*fwd.xy;
    float a = dot(d, fwd), z = d.z; d += fwd*(a*(cos(dip) - 1.0) + z*sin(dip)) + vec3(0.0, 0.0, z*(cos(dip) - 1.0) - a*sin(dip));
    if (kind > 1.5) d.z += (1.0 - g)*60.0*g;
  } else d += vec3(sin(uTime*1.1 + aPos.x*0.05), cos(uTime*0.9 + aPos.y*0.05), 0.0)*min(1.0, length(d)*0.12)*${(+ART.sway).toFixed(2)};
  vW = aAnchor + d*g; vN = n; vC = aCol; vKind = kind;
  gl_Position = ${matrix}*vec4(vW, 1.0);
}`;
export function growthPrograms(kit, name) {
  return {
    color: kit.program(name, GROW_VS('uVP'), `
in vec3 vW; in vec3 vN; in vec3 vC; flat in float vKind; out vec4 o;
void main(){
  vec3 n = normalize(vN); if (dot(n, uEye - vW) < 0.0) n = -n;
  float sh = sunShadow(vW, n);
  vec3 c = shade(vC, n, sh);
  if (vKind < 0.5) c += vC*uSunColor*max(dot(-n, uSunDir), 0.0)*sh*${kit.glsl(ART.leafGlow)};
  o = vec4(applyFog(c, vW), 1.0);
}`),
    depth: kit.program(name + ' shadow', GROW_VS('uSunVP'), 'void main(){}'),
  };
}

// ═════════════ Workshop: solid materials ═════════════
const SOLID_VS = `
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aN; layout(location=2) in vec4 aL; layout(location=3) in vec4 aM;
out vec3 vW; out vec3 vN; out vec3 vL; out float vAo; flat out float vSeed; flat out vec3 vMat;
void main(){ vW = aPos; vN = aN; vL = aL.xyz; vSeed = aL.w; vMat = aM.xyz; vAo = aM.w; gl_Position = uVP*vec4(aPos, 1.0); }`;
// `extra` is GLSL defining: void extra(int id, inout Surf s, vec3 n) for materials 4 and up, and void finish(inout Surf s), applied last
export function solidPrograms(kit, name, extra = 'void extra(int id, inout Surf s, vec3 n){} void finish(inout Surf s){}') {
  const G = kit.glsl, W = ART.wood, S = ART.sign, two = p => `mix(${G(p.polluted)}, ${G(p.restored)}, uProg)`;
  return {
    color: kit.program(name, SOLID_VS, `
in vec3 vW; in vec3 vN; in vec3 vL; in float vAo; flat in float vSeed; flat in vec3 vMat; out vec4 o;
uniform sampler2D uSign;
struct Surf { vec3 c; float h; float gloss; float power; float moss; vec3 glow; vec3 grad; };     // h: bump height, by screen differences; grad: a ready-made world-space slope
float hash31(vec3 p){ p = fract(p*vec3(0.1031, 0.1130, 0.0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y)*p.z); }
float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.0 - 2.0*f);
  return mix(mix(mix(hash31(i), hash31(i+vec3(1,0,0)), f.x), mix(hash31(i+vec3(0,1,0)), hash31(i+vec3(1,1,0)), f.x), f.y),
             mix(mix(hash31(i+vec3(0,0,1)), hash31(i+vec3(1,0,1)), f.x), mix(hash31(i+vec3(0,1,1)), hash31(i+vec3(1,1,1)), f.x), f.y), f.z); }
float gDet;                                                                // 1 close up … 0 where fine detail would shimmer
float fine(float scale){ return 1.0 - smoothstep(0.25, 1.0, gDet*scale); }  // scale = features per cm
vec3 mossColor(vec3 p){ return mix(${G(ART.moss.color[0])}, ${G(ART.moss.color[1])}, mix(0.45, n3(p*0.9), fine(0.9))*0.65 + n3(p*0.13)*0.35); }
void wood(inout Surf s, vec3 L, vec3 n){
  float sd = vSeed;
  vec3 q = vec3(L.x*0.035 + sd*7.3, L.yz*0.16);
  vec2 pith = (vec2(hash21(vec2(sd, 1.0)), hash21(vec2(sd, 2.0))) - 0.5)*9.0 + (vec2(n3(q), n3(q + 31.0)) - 0.5)*3.4;
  float r = length(L.yz - pith);
  // one knot about every 50 cm, in its own spot
  float cell = floor(L.x/50.0 + sd), kx = (cell - sd + 0.25 + 0.5*hash21(vec2(cell, sd)))*50.0, ka = hash21(vec2(cell, sd + 5.0))*6.283;
  vec2 kd = vec2((L.x - kx)*0.42, length(L.yz - vec2(cos(ka), sin(ka))*min(length(L.yz), 9.0))); float kn = dot(kd, kd);
  r += 2.4*exp(-kn*0.13);
  float ring = 0.5 + 0.5*sin(r*${G(W.ringScale)}*2.0 + n3(q*2.0)*3.0);
  float fib = n3(vec3(L.x*0.09 + sd*3.0, L.yz*3.4)), broad = n3(vec3(L.x*0.02 + sd, L.yz*0.5));
  float f1 = fine(1.2), f2 = fine(3.0);
  float g = 0.30*mix(0.5, ring, f1) + 0.34*mix(0.5, fib, f2) + 0.36*broad;
  float ck = n3(vec3(L.x*0.022 + sd*5.0, L.yz*0.95)); float crack = (1.0 - smoothstep(0.0, 0.035, abs(ck - 0.5)))*smoothstep(0.45, 0.75, n3(vec3(L.x*0.03, L.yz*0.2) + sd))*fine(0.8);
  vec3 pol = mix(${G(W.polluted[0])}, ${G(W.polluted[1])}, smoothstep(0.2, 0.8, g)), res = mix(${G(W.restored[0])}, ${G(W.restored[1])}, smoothstep(0.2, 0.8, g));
  vec3 c = mix(pol, res, uProg)*(1.0 + vMat.y*${G(W.tint)});
  c = mix(c, ${G(W.knot)}, exp(-kn*0.55)*0.8*f1);
  c = mix(c, ${G(W.crack)}, crack*mix(${G(W.crackAmount.polluted)}, ${G(W.crackAmount.restored)}, uProg));
  float soot = smoothstep(0.40, 1.0, n3(vec3(vW.xy*0.05, vW.z*0.02) + sd)*0.62 + n3(vec3(vW.xy*0.45, vW.z*0.05))*0.36*mix(0.6, 1.0, fine(0.6)) + 0.14*n3(vW*0.9));
  c = mix(c, ${G(W.soot)}, soot*${G(W.sootAmount)}*(1.0 - uProg)*(1.0 - uProg*0.5));
  c *= mix(${G(W.lowDark)}, 1.0, smoothstep(0.0, ${G(W.lowHeight)}, vW.z + 9.0*(broad - 0.5)));
  s.c = c; s.h = ((0.6*ring + 0.6*broad - 0.6))*${G(W.relief)}*fine(4.5); s.gloss = 0.03; s.power = 14.0; s.moss = 1.0;
}
void signboard(inout Surf s, vec3 n){
  vec2 uv = vL.xy; float place = vMat.y;                                   // tint carries which sign: 0 the gate's, 1 a red warning
  wood(s, vec3(uv.x*152.0, uv.y*152.0, 2.0), n);
  vec3 m = texture(uSign, uv).rgb;
  float w = mix(${G(S.wear.polluted)}*(place > 0.5 ? ${G(S.warning.wear)} : 1.0), ${G(S.wear.restored)}, uProg);
  float flake = n3(vec3(uv*vec2(26.0, 150.0), 3.0))*0.6 + n3(vec3(uv*vec2(14.0, 20.0), 9.0))*0.4;
  float on = smoothstep(w - 0.05, w + 0.05, flake + 0.10), top = smoothstep(w*0.75 - 0.05, w*0.75 + 0.05, flake + 0.10);
  vec3 bg = ${two(S.board)}, ink = ${two(S.letters)};
  if (place > 0.5) { bg = ${two(S.warning.plate)}; ink = ${two(S.warning.ink)}; }
  s.c = mix(s.c, bg*(0.8 + 0.4*flake), on);
  vec3 p = ink*m.r; float a = m.r; p = mix(p, ${two(S.leaf)}, m.g); p = mix(p, ${two(S.broom)}, m.b); a = max(a, max(m.g, m.b));
  s.c = mix(s.c, m.r > max(m.g, m.b) ? ink : p, smoothstep(0.35, 0.6, a)*top);
  float grime = smoothstep(0.45, 0.8, n3(vec3(uv.x*46.0, uv.y*5.0, 1.0)))*0.55*(1.0 - uProg);
  s.c *= 1.0 - grime; s.h *= 0.2; s.moss = 0.25; s.gloss = 0.06; s.power = 20.0;
}
${extra}
vec3 bump(vec3 n, float h){
  vec3 dx = dFdx(vW), dy = dFdy(vW), a = cross(dy, n), b = cross(n, dx); float det = dot(dx, a);
  return normalize(abs(det)*n - sign(det)*(clamp(dFdx(h), -0.35*length(dx), 0.35*length(dx))*a + clamp(dFdy(h), -0.35*length(dy), 0.35*length(dy))*b) + n*1e-9);
}
void main(){
  gDet = max(length(dFdx(vW)), length(dFdy(vW))); if (gDet > 1e6) gDet = 1e6;
  int id = int(vMat.x + 0.5); vec3 n = normalize(vN);
  Surf s = Surf(vec3(0.5), 0.0, 0.0, 20.0, 0.0, vec3(0.0), vec3(0.0));
  if (id == ${MAT.wood}) wood(s, vL, n);
  else if (id == ${MAT.sign}) signboard(s, n);
  else if (id == ${MAT.iron}) { float r = n3(vW*0.8); s.c = mix(${G(ART.iron)}, ${G(ART.ironRust)}, smoothstep(0.35, 0.75, r)*(0.9 - 0.4*uProg)); s.gloss = 0.25; s.power = 24.0; s.moss = 0.2; }
  else if (id == ${MAT.rope}) { float t = 0.5 + 0.5*sin(vL.x*4.0 + atan(vL.z, vL.y)); s.c = ${G(ART.rope)}*mix(0.55, 1.0, uProg)*mix(0.8, 0.55 + 0.5*t, fine(1.0)); s.h = t*0.12*fine(1.0); s.moss = 0.4; }
  else extra(id, s, n);
  // moss: tops, the side away from the sun, and low down
  float spread = smoothstep(${G(ART.moss.from)}, ${G(ART.moss.full)}, uProg);
  if (s.moss > 0.0 && spread > 0.0) {
    float where = 0.46*max(n.z, 0.0) + 0.24*max(-dot(n.xy, normalize(uSunDir.xy)), 0.0) + 0.10*(1.0 - smoothstep(0.0, 45.0, vW.z));
    float nm = 0.5 + ((n3(vW*0.075)*0.6 + n3(vW*0.33)*0.4) - 0.5)*1.25;
    float m = smoothstep(0.0, 0.14, where*0.8 + nm - 1.0 + ${G(ART.moss.amount)}*spread*s.moss)*min(1.0, spread*3.0);
    s.c = mix(s.c, mossColor(vW), m); s.gloss *= 1.0 - m; s.grad *= 1.0 - m; s.h = mix(s.h, n3(vW*1.1)*${G(ART.moss.height)}*fine(1.1), m);
  }
  finish(s);
  vec3 b = bump(n, s.h); b = normalize(b - (s.grad - n*dot(s.grad, n)));
  float sh = sunShadow(vW, n);
  float ao = vAo*mix(${G(ART.contact.dark)}, 1.0, smoothstep(0.0, ${G(ART.contact.height)}, vW.z));
  vec3 c = shade(s.c, b, sh*mix(0.3, 1.0, vAo)) - s.c*hemisphere(b)*(1.0 - ao);
  vec3 v = normalize(uEye - vW), hv = normalize(v + uSunDir);
  c += uSunColor*sh*vAo*s.gloss*pow(max(dot(b, hv), 0.0), s.power)*step(0.0, dot(n, uSunDir));
  c += hemisphere(reflect(-v, b))*s.gloss*ao*pow(1.0 - max(dot(b, v), 0.0), 4.0)*0.5;
  o = vec4(applyFog(c + s.glow, vW), 1.0);
}`),
    depth: kit.program(name + ' shadow', 'layout(location=0) in vec3 aPos; void main(){ gl_Position = uSunVP*vec4(aPos, 1.0); }', 'void main(){}'),
  };
}

// ═════════════ Workshop: hand-painted signs ═════════════
// Letters are brush strokes on a unit box (y up). Atlas: red = lettering, green = leaf, blue = broom.
const arc = (cx, cy, rx, ry, a0, a1, n = 14) => Array.from({ length: n + 1 }, (_, i) => { const a = rad(lerp(a0, a1, i / n)); return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)]; });
const GLYPH = {
  T: [0.8, [[0, 1], [1, 1]], [[0.5, 1], [0.5, 0]]], H: [0.85, [[0, 1], [0, 0]], [[1, 1], [1, 0]], [[0, 0.52], [1, 0.52]]],
  E: [0.68, [[1, 1], [0, 1], [0, 0], [1, 0]], [[0, 0.53], [0.8, 0.53]]], F: [0.66, [[1, 1], [0, 1], [0, 0]], [[0, 0.53], [0.8, 0.53]]],
  I: [0.12, [[0.5, 1], [0.5, 0]]], R: [0.76, [[0, 0], [0, 1], [0.5, 1], ...arc(0.5, 0.76, 0.42, 0.24, 90, -90), [0, 0.52]], [[0.45, 0.52], [1, 0]]],
  S: [0.72, [...arc(0.5, 0.75, 0.45, 0.25, 30, 270), ...arc(0.5, 0.25, 0.48, 0.25, 90, -150)]], C: [0.85, arc(0.55, 0.5, 0.52, 0.5, 48, 312, 20)],
  L: [0.66, [[0, 1], [0, 0], [1, 0]]], A: [0.92, [[0, 0], [0.5, 1], [1, 0]], [[0.2, 0.36], [0.8, 0.36]]], N: [0.85, [[0, 0], [0, 1], [1, 0], [1, 1]]],
  G: [0.9, [...arc(0.55, 0.5, 0.52, 0.5, 48, 335, 20), [1.02, 0.45], [0.62, 0.45]]], O: [0.95, arc(0.5, 0.5, 0.5, 0.5, 90, 450, 24)],
  D: [0.85, [[0, 0], [0, 1], [0.4, 1], ...arc(0.4, 0.5, 0.58, 0.5, 90, -90), [0, 0]]], U: [0.85, [[0, 1], [0, 0.35], ...arc(0.5, 0.35, 0.5, 0.35, 180, 360), [1, 1]]],
  B: [0.78, [[0, 0], [0, 1], [0.45, 1], ...arc(0.45, 0.76, 0.4, 0.24, 90, -90), [0, 0.52]], [[0.45, 0.52], ...arc(0.45, 0.26, 0.5, 0.26, 90, -90), [0, 0]]],
  K: [0.8, [[0, 1], [0, 0]], [[0.95, 1], [0, 0.4]], [[0.3, 0.6], [1, 0]]],
  W: [1.1, [[0, 1], [0.24, 0], [0.5, 0.78], [0.76, 0], [1, 1]]],
  M: [1.05, [[0, 0], [0.06, 1], [0.5, 0.25], [0.94, 1], [1, 0]]], P: [0.75, [[0, 0], [0, 1], [0.5, 1], ...arc(0.5, 0.74, 0.44, 0.26, 90, -90), [0, 0.48]]],
};
export const SIGN = { gate: [0, 0, 1, 384 / 1024], warning: [0, 0.4, 0.625, 0.75] };   // u0 v0 u1 v1
export function signTexture(gl) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 1024;
  const g = cv.getContext('2d'), rnd = rng(9); g.fillStyle = '#000'; g.fillRect(0, 0, 1024, 1024); g.lineCap = g.lineJoin = 'round';
  const path = P => { g.beginPath(); P.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); };
  function text(str, x, y, h, width, weight) {         // x,y = left, baseline; fitted to width
    const gap = 0.36, sp = 0.5, W = [...str].reduce((n, c) => n + (c === ' ' ? sp : GLYPH[c][0] * 0.8 + gap), -gap), k = width / W;
    g.strokeStyle = '#f00';
    for (const c of str) {
      if (c === ' ') { x += sp * k; continue; }
      const [w, ...strokes] = GLYPH[c], lift = (rnd() - 0.5) * h * 0.05, lean = (rnd() - 0.5) * 0.07, hh = h * (0.97 + rnd() * 0.06);
      for (const s of strokes) for (const o of [0, 1]) {
        g.lineWidth = weight * (0.86 + rnd() * 0.16);
        path(s.map(([a, b]) => [x + a * w * 0.8 * k + lean * b * hh + (rnd() - 0.5) * 2.2 + o * 1.5, y - lift - b * hh + (rnd() - 0.5) * 2.2])); g.stroke();
      }
      x += (w * 0.8 + gap) * k;
    }
  }
  const frame = (x, y, w, h, lw) => { g.strokeStyle = '#f00'; g.lineWidth = lw; g.beginPath(); g.roundRect(x, y, w, h, 16); g.stroke(); };
  frame(15, 15, 994, 354, 6);
  for (const line of signText) text(...line);
  // emblem: a besom crossed by a leaf
  g.strokeStyle = '#00f'; g.lineWidth = 15; path([[272, 62], [150, 236]]); g.stroke();
  g.lineWidth = 9; for (let i = -5; i <= 5; i++) { path([[156 + i * 2, 228 + i * 1.4], [104 + i * 9, 322 + i * 6 - Math.abs(i) * 2]]); g.stroke(); }
  g.strokeStyle = '#000'; g.lineWidth = 5; path([[116, 250], [168, 286]]); g.stroke();
  g.fillStyle = '#0f0'; g.beginPath(); g.moveTo(226, 330); g.bezierCurveTo(140, 250, 120, 150, 84, 74); g.bezierCurveTo(190, 86, 292, 180, 226, 330); g.fill();
  g.strokeStyle = '#000'; g.lineWidth = 6; path([[108, 98], [180, 200], [222, 318]]); g.stroke();
  for (const [a, b] of [[[150, 152], [152, 120]], [[180, 200], [186, 146]], [[204, 256], [226, 200]], [[166, 180], [138, 176]], [[196, 236], [166, 236]]]) { path([a, b]); g.stroke(); }
  g.strokeStyle = '#0f0'; g.lineWidth = 9; path([[224, 322], [244, 352]]); g.stroke();
  frame(14, 424, 612, 330, 9); text('NO', 215, 560, 104, 205, 25); text('DUMPING', 62, 716, 108, 512, 24);
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, cv); gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const ext = gl.getExtension('EXT_texture_filter_anisotropic'); if (ext) gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, 8);
  return t;
}
// The four corners of a painted face, as seen by its reader: c centre, right and up unit vectors, n towards the reader.
export function paintedFace(b, c, right, up, n, w, h, [u0, v0, u1, v1], which) {
  const p = (i, j) => add(add(c, right, i * w / 2), up, j * h / 2);
  b.set({ mat: MAT.sign, tint: which }).quad([p(-1, -1), p(1, -1), p(1, 1), p(-1, 1)], n, [[u0, v1, 0], [u1, v1, 0], [u1, v0, 0], [u0, v0, 0]]).set({ mat: MAT.wood, tint: 0 });
}
export function solidPart({ gl, kit }, solid, growth, programs, growPrograms, sign) {
  return {
    drawShadow({ frustum }) { gl.useProgram(programs.depth.p); solid.draw(frustum); gl.useProgram(growPrograms.depth.p); growth.draw(frustum); },
    drawOpaque({ frustum }) {
      gl.useProgram(programs.color.p); gl.bindTexture(gl.TEXTURE_2D, sign); gl.uniform1i(programs.color.u.uSign, 0); solid.draw(frustum);
      gl.useProgram(growPrograms.color.p); growth.draw(frustum);
    },
    dispose() { solid.dispose(); growth.dispose(); gl.deleteTexture(sign); for (const q of [programs, growPrograms]) { gl.deleteProgram(q.color.p); gl.deleteProgram(q.depth.p); } },
  };
}

// ═════════════ The fence itself ═════════════
// The walk around the clearing: every post with its own lean, height and radius. props.js perches birds on it.
export function fencePlan(layout) {
  const { W, H } = layout.world, F = layout.fence, o = F.offset, P = ART.post, rnd = rng(ART.seed), S = F.spacing;
  const known = layout.fencePosts(), side = f => known.filter(f), walk = [];
  walk.push(...side(p => p.y === -o).sort((a, b) => a.x - b.x), { x: W + o, y: -o, corner: true });
  walk.push(...side(p => p.x === W + o).sort((a, b) => a.y - b.y), { x: W + o, y: H + o, corner: true });
  walk.push(...side(p => p.y === H + o).sort((a, b) => b.x - a.x), ...side(p => p.x === -o).sort((a, b) => b.y - a.y));
  const posts = walk.map((p, i) => {
    const gate = p.x === -o && Math.abs(p.y - H / 2) <= S / 2, inward = nrm([p.x <= -o ? 1 : p.x >= W + o ? -1 : 0, p.y <= -o ? 1 : p.y >= H + o ? -1 : 0, 0]);
    let dir = [rnd() - 0.5, rnd() - 0.5, 0], a = rnd() * TAU, k = Math.tan(rad((gate ? 0.25 : 1) * P.lean * Math.sqrt(rnd())));
    dir = [Math.cos(a) * k, Math.sin(a) * k, 0]; const into = dir[0] * inward[0] + dir[1] * inward[1], most = Math.tan(rad(P.leanIn));
    if (into > most) dir = add(dir, inward, most - into);
    const h = gate ? ART.gatePost.height : F.postHeight + (rnd() - 0.5) * 2 * P.heightJitter, r = gate ? ART.gatePost.radius : lerp(P.radius[0], P.radius[1], rnd());
    return { x: p.x, y: p.y, i, gate, inward, h, r, lean: dir, at: z => [p.x + dir[0] * z, p.y + dir[1] * z, z] };
  });
  return posts;
}

export function createFence(ctx) {
  const { gl, kit, layout } = ctx, F = layout.fence, b = createBuilder(ART.seed + 1), rnd = b.rnd, posts = fencePlan(layout), n = posts.length;
  const spread = () => (rnd() - 0.5) * 2, grow = createGrowth(), R = ART.rail;

  // posts
  b.set({ mat: MAT.wood });
  for (const p of posts) {
    b.set({ tint: spread() });
    const bot = p.at(-ART.post.sink), top = p.at(p.h);
    b.bar(bot, top, section.split(p.r, rnd, p.gate ? 8 : 7), { segs: 4, twist: spread() * 0.12, cap: 1.1, rough: 0.07, scale: t => 1.07 - 0.13 * t,
      slant: p.gate ? [0.1, 0.1] : [spread() * ART.post.slant, spread() * ART.post.slant], bow: [spread() * 0.8, spread() * 0.8] });
    if (p.gate) for (const z of [0.9, 0.955]) { b.set({ mat: MAT.rope, tint: 0 }); const c = p.at(p.h * z); b.tube(Array.from({ length: 14 }, (_, i) => { const a = i / 14 * TAU; return [c[0] + Math.cos(a) * (p.r + 0.6), c[1] + Math.sin(a) * (p.r + 0.6), c[2]]; }), 1.1, 5, { closed: true }); b.set({ mat: MAT.wood }); }
  }

  const nail = (c, d) => b.set({ mat: MAT.iron, tint: 0 }).nail(c, d).set({ mat: MAT.wood });
  function lash(p, z, out) {                           // three turns of rope around post and rail
    b.set({ mat: MAT.rope, tint: 0 }); const c = p.at(z), t = [-out[1], out[0], 0];
    for (let k = 0; k < 3; k++) b.tube(Array.from({ length: 16 }, (_, i) => { const a = i / 16 * TAU, x = Math.cos(a), y = Math.sin(a);
      const far = x > 0 ? p.r + 4.0 : p.r + 0.7; return add(add([c[0], c[1], c[2] + (k - 1) * 2.0 + y * 3.4 * (k % 2 ? 1 : -1)], out, Math.sign(x) * far * Math.pow(Math.abs(x), 0.5)), t, Math.sign(y) * (p.r + 0.8) * Math.pow(Math.abs(y), 0.6)); }), 0.85, 4, { closed: true });
    b.set({ mat: MAT.wood });
  }
  // layout puts the corner posts of the gate side at x = 0, not −14: rails there are let into the post so they stay outside.
  const tucked = (s, inward) => s.x === 0 && Math.abs(inward[0]) > 0.7;
  // One rail between two posts, nailed to their inner faces. Neighbouring bays sit a little higher or lower so the ends overlap.
  function rail(p, q, z, lift, inward, broken) {
    const h = F.railHeight * (0.88 + rnd() * 0.2), t = F.railThick, seat = (s, zz) => add(s.at(zz), inward, tucked(s, inward) ? -ART.cornerTuck : s.r + t * 0.35);
    const a = seat(p, z + lift + spread()), c = seat(q, z + lift + spread()), d = nrm(sub(c, a)), prof = () => section.rect(t * (0.9 + rnd() * 0.25), h, 1.1);
    const lean = spread() * 0.12, opt = { segs: 5, bow: [spread() * R.bend - 0.3, -R.sag * (0.4 + rnd() * 0.6)], twist: spread() * R.twist, cap: 0.9, rough: 0.07, scale: u => 1 - (1 - R.ends) * Math.pow(Math.abs(2 * u - 1), 3) + lean * (u - 0.5), slant: [spread() * 0.3, spread() * 0.3] };
    b.set({ tint: spread() });
    if (!broken) b.bar(add(a, d, -R.overlap), add(c, d, R.overlap), prof(), opt);
    else {                                             // stubs: one still level, one hanging off its nail, splintered ends
      const L = Math.hypot(...sub(c, a)), stub = (from, dirn, len, droop) => {
        const e = nrm(add(dirn, [0, 0, -1], droop)), s0 = add(from, e, -R.overlap), tip = add(from, e, len);
        b.bar(s0, tip, section.rect(t, h, 1.1), { segs: 3, cap: 0.6, rough: 0.08, scale: u => 1 - 0.35 * Math.pow(u, 5), slant: [0.6, 1.1] });
        for (let k = 0; k < 4; k++) { const o = add(tip, [0, 0, 1], (k - 1.5) * h * 0.2); b.bar(add(o, e, -7), add(o, add(e, [0, 0, 1], spread() * 0.12), 4 + rnd() * 9), section.rect(1.5, 1.9, 0.4), { cap: 0.2, scale: u => 1 - 0.85 * u }); }
      };
      if (broken === 'snapped') { stub(a, d, L * 0.36, 0.03); stub(c, d.map(v => -v), L * 0.30, 0.55); } else stub(a, d, 17, 0.12);
    }
    return { a, c, d };
  }
  const rails = [];
  let joint = 0;
  for (let i = 0; i < n; i++) {
    const p = posts[i], q = posts[(i + 1) % n];
    if (p.gate && q.gate) continue;
    const e = nrm(sub(p.at(0), q.at(0))); let inward = [-e[1], e[0], 0]; if (inward[0] * p.inward[0] + inward[1] * p.inward[1] < 0) inward = inward.map(v => -v);
    const lift = (i % 2 ? 1 : -1) * R.stagger, bay = {};
    F.rails.forEach((z, k) => {
      const r = rail(p, q, z, lift, inward, k ? ART.broken[i] : null); bay[k] = r;
      for (const [s, c] of [[p, r.a], [q, r.c]]) {
        if (k && ART.broken[i] === 'missing' && s === q) continue;
        if (tucked(s, inward)) continue;
        if (++joint % ART.lashedEvery === 0) lash(s, c[2], inward);
        else for (const u of [-1, 1]) nail(add(add(add(c, inward, F.railThick * 0.5), r.d, u * 2.3), [0, 0, 1], u * 1.6), inward);
      }
    });
    rails[i] = { ...bay, inward };
    // kick board: from below the soil to about 15 cm, closing the gap
    const K = ART.kick, seat = s => add(s.at(K.z + spread() * 0.7), inward, tucked(s, inward) ? -ART.cornerTuck : s.r + K.thick * 0.4), a = seat(p), c = seat(q), d = nrm(sub(c, a)), corner = 5;
    b.set({ tint: spread() }).bar(add(a, d, -corner), add(c, d, corner), section.rect(K.thick, K.height, 0.9), { segs: 4, bow: [spread() * 0.8, spread() * 0.5], cap: 0.8, rough: 0.05, twist: spread() * 0.04 });
    for (const s of [a, c]) if (!tucked(s === a ? p : q, inward)) for (const u of [2, 6]) nail(add(add(s, inward, K.thick * 0.5), [0, 0, 1], u), inward);
  }
  { // the propped post
    const p = posts[ART.bracedPost], out = p.inward.map(v => -v), top = add(p.at(68), out, p.r * 0.7), foot = add([p.x, p.y, -8], out, 62);
    b.set({ tint: 0.6 }).bar(foot, top, section.split(4.2, rnd, 6), { segs: 3, bow: [0.6, 1], cap: 0.8, rough: 0.08, slant: [0.4, 0] }); nail(add(top, [0, 0, 1], 3), out);
    b.set({ tint: -0.4 }).bar(add(foot, [0, 0, -6]), add(foot, [0, 0, 26]), section.split(3.2, rnd, 6), { cap: 0.6 });       // stake holding its foot
  }

  // ── the gate: hung on the post at the smaller y, standing slightly open, away from the clearing
  {
    const g = posts.filter(p => p.gate).sort((a, c) => a.y - c.y), hinge = g[0], latch = g[1], G = ART.gate, phi = rad(G.open);
    const along = [-Math.sin(phi), Math.cos(phi), 0], face = [Math.cos(phi), Math.sin(phi), 0], origin = [hinge.x, hinge.y + hinge.r + 3, 0], top = G.bars[G.bars.length - 1] + 6;
    const P = (s, z, f = 0) => add([origin[0] + along[0] * s, origin[1] + along[1] * s, z - s * 0.012], face, f);       // sags a little towards the latch
    const L = Math.min(G.length, latch.y - hinge.y - hinge.r - latch.r - 5);
    for (const [s, w, up] of [[4, 9, 14], [L - 4, 8, 4], [L * 0.5, 6.5, -2]]) b.set({ tint: spread() }).bar(P(s, G.bottom - 2), P(s, top + up), section.rect(G.thick + 1.6, w, 1.1), { up: along, segs: 2, cap: 1, rough: 0.04, twist: 0.03 });
    G.bars.forEach(z => b.set({ tint: spread() }).bar(P(1, z), P(L - 1, z), section.rect(G.thick, G.barHeight * (0.92 + rnd() * 0.16), 0.9), { segs: 4, cap: 0.7, rough: 0.05, bow: [0, spread() * 0.6] }));
    b.set({ tint: 0.3 }).bar(P(8, 20, -3.4), P(L * 0.93, 98, -3.4), section.rect(2.6, 7.5, 0.8), { segs: 2, cap: 0.6 });
    for (const z of [30, 95]) {                        // strap hinges and their pins
      b.set({ mat: MAT.iron, tint: 0 }).bar(P(-6, z, 2.4), P(52, z, 2.9), section.rect(0.9, 4.4, 0.3), { segs: 2, cap: 0.3, scale: u => 1 - 0.45 * u });
      b.bar(P(-3.5, z - 5, 1.4), P(-3.5, z + 6, 1.4), section.round(1.6, 8), { cap: 0.4 }).set({ mat: MAT.wood });
      for (const s of [12, 27, 42]) nail(P(s, z, 3.3), face);
    }
    b.set({ mat: MAT.iron }).tube(Array.from({ length: 14 }, (_, i) => { const a = i / 14 * TAU; return P(L + 1, 92 + Math.sin(a) * 6.5, Math.cos(a) * 6.5); }), 0.7, 6, { closed: true }).set({ mat: MAT.wood });   // latch ring
    // threshold: a half-buried timber that keeps the ground closed under the gate
    b.set({ tint: -0.5 }).bar([hinge.x + 1, hinge.y, 3], [latch.x + 1, latch.y, 4], section.rect(12, 16, 2.2), { segs: 4, cap: 1, rough: 0.06, bow: [0.6, 0.5] });
    // the sign: three planks on two battens, one painted face
    const S = ART.sign, [w, h] = S.size, mid = L * 0.5, f0 = G.thick / 2 + 3.2, right = nrm(sub(P(1, 0), P(0, 0))), upv = nrm(crs(face, right));
    const C = add(P(mid, S.z, f0 + 1.7), upv, 0);
    for (let k = 0; k < 3; k++) { const c = add(P(mid, S.z, f0), upv, (k - 1) * h / 3); b.set({ tint: spread() }).bar(add(c, right, -w / 2 + spread()), add(c, right, w / 2 + spread()), section.rect(2.6, h / 3 - 0.3, 0.5), { up: upv, segs: 1, cap: 0.6 }); }
    paintedFace(b, C, right, upv, face, w - 2, h - 1.2, SIGN.gate, 0);
    for (const s of [-1, 1]) for (const z of [-1, 0, 1]) nail(add(add(C, right, s * (w / 2 - 5)), upv, z * h / 3), face);
  }

  // ── vines: up a post in a spiral, then out along the top rail
  const V = ART.vine;
  V.posts.forEach((pi, k) => {
    const p = posts[pi % n]; if (p.gate) return;
    const path = [], turns = 2.2 + rnd(), a0 = rnd() * TAU, steps = 34, r0 = rails[pi % n], usable = r0 && !ART.broken[pi % n];
    for (let i = 0; i <= steps; i++) { const t = i / steps, c = p.at(t * (p.h - 9)), a = a0 + t * turns * TAU, r = p.r + 1.0 + Math.sin(i * 1.7) * 0.4; path.push([c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r, c[2]]); }
    if (usable) { const { a, d } = r0[1], m = 40; for (let i = 1; i <= m; i++) path.push(add(add(add(a, d, 3 + i / m * V.railLength), r0.inward, Math.sin(i * 0.42) * 2.6), [0, 0, 1], 3 + Math.cos(i * 0.42) * 4.5)); }
    const N = path.length, when = i => V.start + V.span * 0.75 * i / N + 0.01 * k;
    grow.set({ kind: 0, span: 0.1, color: V.stem, phase: 0 }).stem(path, 0.85, 3, i => grow.set({ anchor: path[i], th: when(i) }));
    for (let i = 1; i < N; i++) for (let j = 0; j < 1 + (i % 3 > 0 ? 1 : 0); j++) {
      const q = path[i], c = p.at(q[2]), onRail = i > steps, out = onRail ? nrm(add(add(r0.inward, [0, 0, 1], rnd() * 1.1), [spread(), spread(), 0], 0.4)) : nrm([q[0] - c[0] + spread() * 3, q[1] - c[1] + spread() * 3, rnd() * 3]);
      const v = rnd(), size = lerp(V.leafSize[0], V.leafSize[1], rnd()) * (i > N - 5 ? 0.6 : 1);
      const at = add(q, [spread(), spread(), spread()], 1.5);
      grow.set({ anchor: at, th: Math.min(0.88, when(i) + 0.03 + rnd() * 0.05), color: kit.mix3(V.leaf[0], V.leaf[1], v) }).leaf(at, nrm(add(add(out, [0, 0, -1], 0.35 + rnd() * 0.4), [spread(), spread(), 0], 0.7)), out, size, size * 0.92);
    }
  });

  const solid = b.mesh(kit), growth = grow.mesh(kit), sign = signTexture(gl);
  return { ...solidPart(ctx, solid, growth, solidPrograms(kit, 'fence'), growthPrograms(kit, 'fence growth'), sign), triangles: [solid.triangles, growth.triangles] };
}
