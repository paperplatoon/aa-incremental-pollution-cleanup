// Level 3, Old Quarry: stepped rock faces with a waterfall, the derrick, the rail spur with its two tipper carts, boulder piles.
import { createBuilder, section, MAT } from './fence.js';
import { trace, place } from './_landmarks_kit.js';
import { stream } from './_landmarks_creek.js';
import { TAU, lerp, add, sub, mul, unit, smooth } from './_veg.js';

// Where each terrace starts, column by column. A tree of the forest is either left standing clear in front (the face steps back behind
// it) or lies wholly inside rock that is taller than it is; it never sticks through a face or a ledge.
function columns(run, R, trees, rnd) {
  const out = [], L = run.length, K = R.heights.length; let s = 0, drift = [0, 0, 0], group = 0, lift = 0;
  while (s < L) {
    const c0 = run.cleft && run.cleft - R.cleft.width / 2, c1 = run.cleft && c0 + R.cleft.width; let w = R.column[0] + rnd() * R.column[1]; if (run.cleft && s < c0 && s + w > c0 - 60) w = c0 - s; const cleft = run.cleft && Math.abs(s - c0) < 1; if (cleft) w = c1 - c0; if (L - s - w < 60) w = L - s;
    if (group-- <= 0) { group = 1 + Math.floor(rnd() * 2); lift = (rnd() - 0.5) * 2 * R.uneven; drift = drift.map(() => (rnd() - 0.5) * 2 * R.wander); }
    const m = s + w / 2, e = smooth(0, run.taper[0], m) * smooth(0, run.taper[1], L - m), z = R.heights.map((h, k) => { const need = k / K; return Math.max(0, h * lerp(0.55, 1, e) + lift * (k + 1) / K - (cleft ? R.cleft.lower : 0)) * (e >= need * 0.9 ? 1 : 0); });
    const out0 = !cleft && rnd() < R.buttress.share ? R.buttress.out : 0, f = R.steps.map((d, k) => d + drift[k] * (k ? 1 : 0.6) - out0 * (0.5 + 0.5 * rnd()) + (cleft ? R.cleft.deep - k * R.cleft.sheer : 0)); for (let k = 1; k < K; k++) f[k] = Math.max(f[k], f[k - 1] + 20);
    for (const t of trees) {
      const ts = (t.x - run.at[0]) * run.along[0] + (t.y - run.at[1]) * run.along[1], td = (t.x - run.at[0]) * run.into[0] + (t.y - run.at[1]) * run.into[1], r = t.s * R.tree.crown + R.tree.gap; if (Math.abs(ts - m) > r + w / 2 || td + r < f[0] || td - r > f[K - 1] + R.back) continue;
      const top = t.h * R.tree.height, k = z.findIndex(h => h >= top), pull = td - r;
      if (k >= 0 && pull > R.tree.least && f[k] - pull < R.tree.most) { f[k] = Math.min(f[k], pull); for (let j = k - 1; j >= 0; j--) f[j] = Math.min(f[j], f[j + 1] - 12); }
      else { const push = Math.max(0, td + r - f[0]); for (let j = 0; j < K; j++) f[j] += push; }
    }
    out.push({ s0: s, s1: s + w, m, f, z, cleft }); s += w;
  }
  return out;
}

export function buildQuarry(T, A) {
  const { facets, water, hanging, plant, detail, solids: b, drops, pieces, layout, rnd } = T, R = A.cliff, C = A.growth, rect = section.rect, round = section.round, { W, H } = layout.world;
  const spread = (k = 1) => (rnd() * 2 - 1) * k, wood = (tint = spread(), to = b) => to.set({ mat: MAT.wood, tint, wear: 0.5 }), iron = (to = b) => to.set({ mat: MAT.iron, tint: 0 }), paint = (t, to = b) => to.set({ mat: MAT.paint, tint: t });
  const trees = layout.treeList(), report = T.report = { fall: null, runs: [] };

  // ───────────── rock faces ─────────────
  for (const run of R.runs(W, H)) {
    const at = (s, d, z) => [run.at[0] + run.along[0] * s + run.into[0] * d, run.at[1] + run.along[1] * s + run.into[1] * d, z], cols = columns(run, R, trees, rnd), K = R.heights.length, face = mul(run.into, -1), rear = Math.max(...cols.map(c => Math.max(...c.f.filter((_, k) => c.z[k])))) + R.back; report.runs.push(cols); for (const c of cols) c.rear = rear;       // one back to the whole hill, leaning in, so that its end reads as a cut hill
    cols.forEach((c, i) => {
      const tone = spread(0.25);
      for (let k = 0; k < K && c.z[k]; k++) {
        const z0 = k ? c.z[k - 1] - 40 : -12, z1 = c.z[k], n = Math.max(1, Math.round((z1 - z0) / (R.course[0] + R.course[1] * rnd())));
        let z = z0; for (let r = 0; r < n; r++) {
          const t = r === n - 1 ? z1 : z0 + (z1 - z0) * (r + 1 + spread(0.3)) / n, wide = c.s1 - c.s0, cut = wide > R.split && rnd() < 0.6 ? c.s0 + wide * (0.35 + 0.3 * rnd()) : c.s1, off = c.f[k] + (c.cleft ? spread(6) : spread(R.rough) - (n - r - 1) * R.batter), back = Math.max(60, rear - t * R.backSlope - off);
          const bare = !(cols[i - 1] && cols[i + 1] && cols[i - 1].z[k] && cols[i + 1].z[k]); for (const [a, e] of cut < c.s1 ? [[c.s0, cut], [cut, c.s1]] : [[c.s0, c.s1]]) facets.set({ pal: 0, tone: tone + spread(0.25), strata: 1, green: 1, ao: 1 }).block(at, a - 1, e + 1, z, t + (r === n - 1 ? spread(7) : 0), off + spread(c.cleft ? 3 : 12), back, { chamfer: R.chamfer * (0.6 + 0.8 * rnd()), bulge: c.cleft ? 10 : R.bulge * (0.5 + rnd()), jitter: 0.3, edge: bare ? 0.8 : 0.45, open: bare, skew: c.cleft ? 0 : spread(R.skew), lean: rnd() * R.lean, facet: 0.3, foot: r || k ? 0.8 : 0.6 });
          z = t;
        }
        // the ledge: grass, flowers and creepers over its edge
        const w = c.s1 - c.s0; if (!c.cleft && rnd() < R.perched) for (let j = 0; j < 2; j++) facets.set({ pal: 0, tone: spread(0.4), strata: 0.6, green: 1 }).boulder(at(c.s0 + rnd() * w, c.f[k] + 45 + rnd() * 50, z1 - 4), 22 + rnd() * 34, { sunk: 0.4 }); const q = s => at(s, c.f[k] + 24 + rnd() * 50, z1 - 2); if (c.cleft) continue;
        for (let j = 0; j < w / R.tuftEvery; j++) (j % 2 ? T.detailPlant : plant).tuft(q(c.s0 + rnd() * w), R.tuft[0] + rnd() * R.tuft[1], 7);
        for (let j = 0; j < w / 60; j++) detail.flower(q(c.s0 + rnd() * w), 30 + rnd() * 26, undefined, 6 + rnd() * 3);
        if (rnd() < R.creepers.share) for (let j = 0; j < w / R.creepers.every; j++) { const s = c.s0 + rnd() * w, p = at(s, c.f[k] + 16, z1 + 3), L = Math.min(z1 - z0 - 40, R.creepers.length[0] + rnd() * R.creepers.length[1]), o = R.creepers.out + rnd() * 10, P = [p, add(add(p, face, o * 0.9), [0, 0, 1], 5), add(add(p, face, o + 9), [0, 0, 1], -L * 0.4), add(add(add(p, face, o + 11), run.along, spread(16)), [0, 0, 1], -L)];
          hanging.strand(P, { width: 1.1, leaf: R.creepers.leaf, gap: R.creepers.gap, th: R.creepers.from + rnd() * 0.25, span: 0.28, stem: C.stem, colors: C.ivyColor, bare: 0, wide: 0.42 }); }
      }
      if (!c.cleft) for (let j = 0; j < R.scree; j++) if (rnd() < 0.75) facets.set({ pal: 0, tone: spread(0.5), strata: 0, green: 0.8 }).boulder(at(c.s0 + rnd() * (c.s1 - c.s0), c.f[0] - 16 - (n => n * n)(rnd()) * 46, 0), 12 + rnd() * rnd() * 46);
      for (let j = 0; j < 3; j++) plant.tuft(at(c.s0 + rnd() * (c.s1 - c.s0), c.f[0] - 26 - rnd() * 40, 0), 34 + rnd() * 20, 8);
    });
    for (const [s, c] of [[0, cols[0]], [run.length, cols[cols.length - 1]]]) for (let j = 0; j < R.ends; j++) facets.set({ pal: 0, tone: spread(0.4), strata: 0.7, green: 1 }).boulder(at(s + (s ? 1 : -1) * (10 + rnd() * 120), c.f[0] + 20 + rnd() * 420, 0), 50 + rnd() * 75);     // a slope of fallen rock closes each end
    const c = cols.find(q => q.cleft); if (!c) continue;
    // ───────────── the waterfall ─────────────
    const F = A.fall, off = R.bulge + 18, P = [[c.f[2] + 150, c.z[2] + 6], [c.f[2] + 40, c.z[2] + 2], [c.f[2] - off + 12, c.z[2] - 16], [c.f[2] - off - 2, c.z[2] - 44], [c.f[2] - off - 6, c.z[1] + 40], [c.f[1] - off - 8, c.z[1] - 6], [c.f[1] - off - 10, c.z[0] + 40], [c.f[0] - off - 12, c.z[0] - 6], [c.f[0] - off - 14, 60], [c.f[0] - off - 18, 4]].map(([d, z]) => at(c.m, d, z));
    water.ribbon(trace(P, 26), t => lerp(F.width[0], F.width[1], t), 1, { side: run.along, ends: [60, 0], across: [-1, -0.6, -0.2, 0.2, 0.6, 1] });
    const foot = at(c.m, c.f[0] - off - 26, 0); report.fall = foot; water.disc([foot[0], foot[1], 6], F.pool, 0);
    for (let i = 0; i < 15; i++) { const a = i / 15 * TAU + spread(0.1), p = add(foot, [Math.cos(a), Math.sin(a), 0], F.pool * 1.12); if (Math.hypot(p[0] - F.stream.path[0][0], p[1] - F.stream.path[0][1]) > 38) facets.set({ pal: 0, tone: spread(0.5), strata: 0, green: 0.7 }).boulder(p, 13 + rnd() * 17); }
    for (let i = 0; i < F.mist; i++) drops.push(foot[0] + spread(F.pool * 0.7), foot[1] + spread(F.pool * 0.7), 12 + rnd() * 22, 60 + rnd() * 110, 1, rnd(), F.mistSize[0] + rnd() * F.mistSize[1], 3.2 + rnd() * 3);
    for (let i = 0; i < 14; i++) { const p = at(c.m + spread(F.width[0]), c.f[0] - off - 14 - rnd() * 14, c.z[i % 3] - 20); drops.push(...p, p[2] - 6, 0, rnd(), 1.6 + rnd() * 1.4, 1.9 + rnd()); }
    stream(T, { ...F.stream, path: [[foot[0], foot[1]], ...F.stream.path] });
  }

  // ───────────── the derrick: a mast on two stiff legs, a boom, a winch ─────────────
  { const D = A.derrick, o = [...D.at, 0], top = [D.at[0], D.at[1], D.mast], dir = [Math.cos(D.boom.yaw), Math.sin(D.boom.yaw), 0], side = [-dir[1], dir[0], 0], tip = add(add(o, dir, D.boom.reach), [0, 0, 1], D.boom.height), heel = add(add(o, dir, 34), [0, 0, 1], 62);
    const lattice = (p, q, w0, w1, bays, t) => { const e = unit(sub(q, p)), u = unit([e[1] || 1e-3, -e[0], 0]), v = [u[1] * e[2] - u[2] * e[1], u[2] * e[0] - u[0] * e[2], u[0] * e[1] - u[1] * e[0]], at = (k, i) => { const w = lerp(w0, w1, 1 - Math.abs(2 * k - 1)) / 2; return add(add(add(p, sub(q, p), k), u, w * (i === 0 || i === 3 ? -1 : 1)), v, w * (i < 2 ? -1 : 1)); };
      for (let i = 0; i < 4; i++) for (let k = 0; k < bays; k++) { paint(D.paint).bar(at(k / bays, i), at((k + 1) / bays, i), rect(t, t, t * 0.2), { flat: true }); const j = (i + 1) % 4; if (!(k === D.lost && i === 1)) paint(D.paint).bar(at((k + (k % 2)) / bays, i), at((k + 1 - (k % 2)) / bays, j), rect(t * 0.6, t * 0.6, 0.5), { flat: true }); if (k) paint(D.paint).bar(at(k / bays, i), at(k / bays, j), rect(t * 0.55, t * 0.55, 0.5), { flat: true }); } };
    lattice(add(o, [0, 0, 24]), top, 34, 58, 12, 6.5); lattice(heel, tip, 16, 52, 13, 6);
    for (const [x, y] of D.legs) { const foot = [o[0] + x, o[1] + y, 6]; paint(D.paint).bar(foot, add(top, [0, 0, -14]), rect(17, 17, 2), { segs: 3 }); facets.set({ pal: 2, tone: 0 }).block((s, d, z) => [foot[0] + s, foot[1] + d, z], -40, 40, -6, 34, -40, 80, { chamfer: 6, bulge: 1 }); for (let i = 0; i < 6; i++) plant.tuft([foot[0] + spread(55), foot[1] + (i % 2 ? 48 : -48), 0], 40, 8); }
    facets.set({ pal: 2, tone: 0.1 }).block((s, d, z) => [o[0] + s, o[1] + d, z], -75, 75, -6, 26, -75, 150, { chamfer: 7, bulge: 2 }); iron().bar(add(top, [0, 0, -4]), add(top, [0, 0, 26]), round(9, 10), { cap: 2 }); paint(D.paint).box(add(top, [0, 0, 2]), [74, 74, 7], { bevel: 1.5 });
    const cable = (p, q, sag = 0) => iron().tube(Array.from({ length: 7 }, (_, i) => add(add(p, sub(q, p), i / 6), [0, 0, -1], sag * 4 * (i / 6) * (1 - i / 6))), D.cable, 4); cable(add(add(top, [0, 0, 12]), side, 7), add(tip, side, 7), 22); cable(add(add(top, [0, 0, 12]), side, -7), add(tip, side, -7), 26); cable(add(top, [0, 0, 8]), add(add(o, dir, -58), [0, 0, 1], 66));
    const wheel = (c, r, ax, to = b) => { const u = unit([ax[1], -ax[0], 0]); paint(3, to).tube(Array.from({ length: 16 }, (_, i) => { const a = i / 16 * TAU; return add(add(c, u, Math.cos(a) * r), [0, 0, 1], Math.sin(a) * r); }), r * 0.17, 6, { closed: true }); for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI, d = add(mul(u, Math.cos(a)), [0, 0, 1], Math.sin(a)); paint(3, to).bar(add(c, d, -r), add(c, d, r), rect(r * 0.16, r * 0.16, 0.4), { flat: true }); } };
    wheel(tip, 20, side); // sheave
    { const c = add(add(o, dir, -58), [0, 0, 1], 66); for (const s of [-1, 1]) { paint(D.paint).box(add(add(c, side, s * 34), [0, 0, 1], -20), [62, 7, 50], { bevel: 1.4 }); wheel(add(c, side, s * 43), 33, side); } paint(3).bar(add(c, side, -31), add(c, side, 31), round(15, 14), { cap: 1.5 }); for (let i = 0; i < 9; i++) iron().tube(Array.from({ length: 12 }, (_, j) => { const a = j / 12 * TAU; return add(add(add(c, side, -26 + i * 6.4), dir, Math.cos(a) * 17), [0, 0, 1], Math.sin(a) * 17); }), 1.8, 4, { closed: true }); }
    // block and hook, swinging from the boom's tip
    const hook = createBuilder(A.seed + 9), L = D.hook; for (const x of [-6, 6]) iron(hook).tube([[x, 0, 0], [x * 0.7, 0, -L]], D.cable, 4); paint(1, hook).box([0, 0, -L - 16], [26, 13, 36], { bevel: 3 }); wheel([0, 7.5, -L - 14], 10, [0, 1, 0], hook);
    iron(hook).tube([[0, 0, -L - 32], [0, 0, -L - 46], ...Array.from({ length: 12 }, (_, i) => { const a = 1.57 - i / 11 * 4.3; return [Math.cos(a) * 15 - 0, 0, -L - 64 + Math.sin(a) * 17]; })], 4, 7, { taper: 0.45 });
    pieces.push({ solid: hook, centre: add(tip, [0, 0, -L / 2 - 40]), r: L / 2 + 90, matrix: (out, f) => place(out, tip, D.boom.yaw, Math.sin(f.time * D.sway.speed) * D.sway.angle, Math.sin(f.time * D.sway.speed * 0.77 + 1) * D.sway.angle * 0.6) });
    for (let k = 0; k < 6; k++) { const N = 44, ph = k * 1.05; plant.ivy(Array.from({ length: N }, (_, i) => { const t = i / (N - 1) * D.ivy * (0.6 + 0.4 * ((k * 0.37) % 1)), a = ph + t * 0.006, r = lerp(20, 30, t / D.ivy); return [o[0] + Math.cos(a) * r, o[1] + Math.sin(a) * r, 26 + t]; }), i => [Math.cos(ph), Math.sin(ph), 0.2], { size: 13, spreadBy: 9, dense: 4, th: C.ivy + 0.02 * k }); }
    for (let i = 0; i < 9; i++) { const a = add(heel, sub(tip, heel), 0.06 + i * 0.085), l = 40 + rnd() * 80; hanging.strand([add(a, side, spread(16)), add(a, [0, 0, -l * 0.4]), add(add(a, side, spread(9)), [0, 0, -l])], { width: 1, leaf: 15, gap: 7, th: 0.5 + rnd() * 0.2, span: 0.25, stem: C.stem, colors: C.ivyColor, bare: 0, wide: 0.42 }); }
    for (let i = 0; i < 22; i++) { const a = rnd() * TAU, r = 88 + rnd() * 40; plant.tuft([o[0] + Math.cos(a) * r, o[1] + Math.sin(a) * r, 0], 36, 8); } plant.bird(add(add(o, dir, D.boom.reach * 0.62), [0, 0, 1], lerp(62, D.boom.height, 0.6) + 34), 1.2, { ...A.birds[0], size: 16 });
  }

  // ───────────── rail spur and tipper carts ─────────────
  { const S = A.spur, [x0, x1] = S.x, y = S.y, g = S.gauge / 2, h0 = S.ballast, B = Array.from({ length: 15 }, (_, i) => { const x = lerp(x0 - 30, x1 + 40, i / 14), k = i === 0 || i === 14 ? 0 : 1; return [[-1.12, 0], [-0.98, 0.95], [-0.4, 1], [0.4, 1], [0.98, 0.95], [1.12, 0]].map(([a, h]) => [x + spread(6), y + a * S.tie / 2 + spread(2), k * h * (h0 + spread(1.5)) - (h && k ? 0 : 2)]); });
    facets.set({ pal: 0, strata: 0, green: 0.7, ao: 1 }); for (let i = 0; i < 14; i++) for (let j = 0; j < 5; j++) facets.quad(B[i][j], B[i + 1][j], B[i + 1][j + 1], B[i][j + 1], [1, 1, 1, 1], spread(0.35));      // a bank of ballast lifts the track out of the grass
    for (let i = 0; i < 90; i++) { const s = rnd() < 0.5 ? -1 : 1, q = rnd(); facets.set({ tone: spread(0.6) }).boulder([lerp(x0 - 20, x1 + 30, rnd()), y + s * S.tie / 2 * lerp(0.75, 1.08, q), q > 0.7 ? h0 * 0.4 : h0 - 2], 3.5 + rnd() * 5); }
    for (let x = x0 + 10; x < x1; x += S.sleeper + spread(4)) wood(-0.5 + spread(0.4)).bar([x, y - S.tie / 2 + spread(3), h0 + 2], [x + spread(4), y + S.tie / 2 + spread(3), h0 + 2], rect(15, 11, 2), { rough: 0.06, slant: [0.2, 0] });
    for (const s of [-1, 1]) { const P = Array.from({ length: 9 }, (_, i) => [lerp(x0, x1 + (s > 0 ? 24 : 0), i / 8), y + s * g + (i === 8 ? s * 5 : 0), h0 + 12 + (i === 8 ? 6 : 0)]); for (let i = 0; i < 8; i++) { paint(3).bar(P[i], P[i + 1], rect(5.4, 3, 0.6), { flat: true }); b.bar(add(P[i], [0, 0, -4]), add(P[i + 1], [0, 0, -4]), rect(1.8, 7, 0.3), { flat: true }); } }
    wood(-0.2).box([x0 - 6, y, h0 + 24], [16, S.tie, 20], { bevel: 2 }); for (const s of [-1, 1]) wood(-0.4).bar([x0 - 6, y + s * 24, -8], [x0 - 6, y + s * 24, h0 + 42], rect(14, 14, 2), { up: [1, 0, 0] });     // buffer stop
    const cart = tint => {                              // origin between the rails, on top of them; long side along x
      const l = 50, w = S.tub / 2, z0 = 34, z1 = 92, v = [[-w, z1], [-12, z0], [12, z0], [w, z1]];
      for (const s of [-1, 1]) for (const x of [-26, 26]) { paint(3).bar([x, s * g - 2.5, 13], [x, s * g + 2.5, 13], round(13, 14), { cap: 1 }).bar([x, s * (g - 4), 13], [x, s * (g - 2.5), 13], round(15.5, 14), { cap: 0.5 }); } for (const x of [-26, 26]) iron().bar([x, -g - 6, 13], [x, g + 6, 13], round(3, 7), {});
      for (const s of [-1, 1]) paint(tint).box([0, s * 14, 20], [112, 7, 11], { bevel: 1.4 }); for (const x of [-52, 52]) { paint(tint).bar([x, -16, 20], [x, 16, 20], rect(7, 11, 1.4), {}); for (const s of [-1, 1]) b.bar([x, s * 15, 22], [x, 0, 52], rect(6, 6, 1), {}); } iron().bar([-66, 0, 20], [66, 0, 20], round(4, 8), { cap: 1.5 });
      const p = (x, i, k = 0) => { const n = [[-0.86, -0.5], [0, -1], [0, -1], [0.86, -0.5]][i]; return [x, v[i][0] + n[0] * k, v[i][1] + n[1] * k]; };
      for (const [i, j] of [[0, 1], [1, 2], [2, 3]]) { const a = p(0, i), c = p(0, j), m = mul(add(a, c), 0.5), up = unit([0, -(c[2] - a[2]), c[1] - a[1]]); paint(tint).box([0, 0, 0], [0.1, 0.1, 0.1]); const L = Math.hypot(c[1] - a[1], c[2] - a[2]); b.bar(add(m, [-l, 0, 0]), add(m, [l, 0, 0]), rect(L + 2, 2.6, 0.5), { up, segs: 3 }); }
      for (const s of [-1, 1]) { const x = s * l; for (let k = 0; k < 5; k++) { const z = lerp(z0, z1, (k + 0.5) / 5), hw = lerp(12, w, (k + 0.5) / 5); paint(tint).bar([x, -hw - 1, z], [x, hw + 1, z], rect(2.6, (z1 - z0) / 5 + 0.6, 0.3), { flat: true }); } b.bar([x, 0, z0], [x, 0, z1], rect(5, 5, 1), {}); }
      for (const s of [-1, 1]) b.bar([-l - 3, s * w, z1], [l + 3, s * w, z1], rect(6, 6, 1.6), {}); for (const s of [-1, 1]) b.bar([s * l, -w, z1], [s * l, w, z1], rect(6, 6, 1.6), {});
    };
    const [a, c] = S.carts; b.at([a, y, h0 + 15], { yaw: 0.012 }, () => cart(1));
    b.set({ mat: MAT.soil, tint: 0, wear: 0 }).at([a, y, h0 + 97], {}, () => b.grid(16, 4, (u, v) => { const q = u * TAU, k = 1 - v, e = (t, n) => Math.sign(t) * Math.pow(Math.abs(t), n); return [e(Math.cos(q), 0.35) * 47 * k, e(Math.sin(q), 0.35) * (S.tub / 2 - 5) * k, 9 * v + 1.5 * Math.sin(q * 3) * k]; }));
    for (let i = 0; i < S.flowers; i++) { const p = [a + spread(42), y + spread(S.tub / 2 - 9), h0 + 99]; (i % 3 ? detail : plant).flower(p, 16 + rnd() * 22, undefined, 4 + rnd() * 2); if (i % 2) plant.tuft(p, 18, 7, C.flowers - 0.1 + rnd() * 0.1); }
    for (let i = 0; i < 5; i++) { const q = a - 40 + i * 20, s = i % 2 ? 1 : -1, l = 24 + rnd() * 34; hanging.strand([[q, y + s * (S.tub / 2 - 3), h0 + 106], [q + 3, y + s * (S.tub / 2 + 6), h0 + 108], [q + 5, y + s * (S.tub / 2 + 8), h0 + 105 - l * 0.5], [q + 5 + spread(5), y + s * (S.tub / 2 + 7), h0 + 105 - l]], { width: 0.7, leaf: 9, gap: 4.5, th: 0.5 + rnd() * 0.2, span: 0.25, stem: C.stem, colors: C.ivyColor, bare: 0, wide: 0.42 }); }
    b.at([c, y - S.tub * 0.34, h0 + 38], { yaw: S.tipped[0], roll: S.tipped[1] }, () => cart(0));
    for (let i = 0; i < S.spill; i++) { const t = rnd(), r = (5 + 13 * rnd() * rnd()) * 1.1; facets.set({ pal: 0, tone: spread(0.6), strata: 0, green: 0.55 }).boulder([c + spread(52), y - 4 + t * S.reach, h0 - 2], r * (1.2 - 0.5 * t), { sunk: 0.15 }); }
    for (let i = 0; i < 26; i++) plant.tuft([lerp(x0, x1, rnd()), y + (rnd() < 0.5 ? -1 : 1) * (S.tie / 2 - 4) * (0.9 + 0.3 * rnd()), h0 * 0.5], 24, 7); for (let i = 0; i < 10; i++) plant.tuft([lerp(x0, x1, rnd()), y + spread(g - 6), h0], 18, 6);
  }

  // ───────────── boulder piles along the fence ─────────────
  for (const [x, y, r] of A.piles) {
    facets.set({ pal: 0, strata: 0.35, green: 0.9, tone: spread(0.3) }).boulder([x - r * 0.12, y, 0], r * 0.62, { sunk: 0.35 });
    for (let i = 0; i < 5; i++) { const a = i / 5 * TAU + x, k = r * (0.24 + 0.13 * rnd()); facets.set({ tone: spread(0.5) }).boulder([x + Math.cos(a) * (r - k), y + Math.sin(a) * (r - k), 0], k); }
    for (let i = 0; i < 8; i++) { const a = rnd() * TAU; plant.tuft([x + Math.cos(a) * r * 0.95, y + Math.sin(a) * r * 0.95, 0], 28, 7); }
  }
}
