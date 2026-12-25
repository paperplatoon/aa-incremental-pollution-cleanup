// Level 2, Creek Bend: the watermill, the footbridge, the pollard willows, the creek beyond the fence and the pipe outfall.
import { createBuilder, section, MAT } from './fence.js';
import { trace, place } from './_landmarks_kit.js';
import { TAU, lerp, add, sub, mul, unit, smooth } from './_veg.js';

// The bed of a stream: a low mound with two banks, since the ground is a flat plane that nothing can be dug into.
export function stream({ facets, water, plant, rnd }, S, step = 24) {
  const spread = (k = 1) => (rnd() * 2 - 1) * k, path = trace(S.path.map(p => [...p, 0]), step), last = path[path.length - 1].s, section = [[-1, -1, 0], [-1, -0.45, 1], [-1, 0, 0.55], [-0.45, 0, -1], [0.45, 0, -1], [1, 0, 0.55], [1, 0.45, 1], [1, 1, 0]];
  const ramp = s => lerp(S.low, 1, smooth(0, 90, Math.min(s, last - s)));      // it lies lower where it begins and ends
  let prev = null; facets.set({ pal: 1, strata: 0, green: 0.8, ao: 1 });
  for (const q of path) {
    const e = [q.t[1], -q.t[0], 0], k = ramp(q.s);
    const row = section.map(([a, b, h]) => { const p = add(q.p, e, a * S.half + b * S.bank * (0.85 + rnd() * 0.3)); return [p[0], p[1], h < 0 ? S.bed * k : Math.max(0, h * S.crest * k * (0.8 + rnd() * 0.4)) - (h ? 0 : 1)]; });
    if (prev) for (let i = 0; i + 1 < row.length; i++) facets.quad(prev[i], prev[i + 1], row[i + 1], row[i], [1, 1, 1, 1].map(() => (i > 1 && i < 5 ? 0.75 : 1)), spread(0.35)); prev = row;
  }
  water.ribbon(path.map(q => ({ ...q, p: [q.p[0], q.p[1], S.level * ramp(q.s)] })), S.half + S.bank * 0.12, 0, { ends: S.fade || [0, 40] });
  for (const q of path) for (const s of [-1, 1]) { const e = [q.t[1], -q.t[0], 0];
    if (rnd() < S.stones) facets.set({ pal: 0, tone: spread(0.5), green: 0.6 }).boulder(add(q.p, e, s * (S.half + S.bank * (0.1 + rnd() * 0.4))), 12 + rnd() * 13, { flat: 0.5 + S.crest * ramp(q.s) / 60 });
    if (rnd() < S.tufts) plant.tuft(add(add(q.p, e, s * (S.half + S.bank * (0.5 + rnd() * 0.5))), [0, 0, S.crest * 0.4]), 20 + rnd() * 26, 7); }
  facets.set({ pal: 0, tone: 0, green: 1 });
}

export function buildCreek(T, A) {
  const { kit, facets, water, hanging, plant, detail, solids: b, drops, pieces, rnd } = T, M = A.mill, C = A.growth, rect = section.rect, round = section.round;
  const spread = (k = 1) => (rnd() * 2 - 1) * k, wood = (tint = spread(), to = b) => to.set({ mat: MAT.wood, tint, wear: 0.5 }), iron = (to = b) => to.set({ mat: MAT.iron, tint: 0 }), paint = (t, to = b) => to.set({ mat: MAT.paint, tint: t });
  stream(T, A.creek);

  // ───────────── the mill: x is across the ridge's length, the wheel hangs on its −x wall ─────────────
  const { w, d, stone, eave, ridge } = M, cy = Math.cos(M.yaw), sy = Math.sin(M.yaw), W = p => [M.at[0] + p[0] * cy - p[1] * sy, M.at[1] + p[0] * sy + p[1] * cy, p[2]];
  const inside = p => (Math.abs(p[0]) < w - 0.4 && Math.abs(p[1]) < d - 0.4 && p[2] < ridge ? 0.16 : 1);
  // stone storey: courses of dressed blocks round a dark core
  const wall = (o, dir, L, skip) => {                  // o: the wall's start; dir: along it; inwards is to its left
    const inn = [-dir[1], dir[0], 0], at = (s, q, z) => W([o[0] + dir[0] * s + inn[0] * q, o[1] + dir[1] * s + inn[1] * q, z]), rows = Math.round(stone / M.course), h = stone / rows;
    for (let r = 0; r < rows; r++) for (let s = 0; s < L - 1;) { let l = M.block[0] + rnd() * M.block[1]; if (L - s - l < M.block[0]) l = L - s; const z0 = r * h - (r ? 0 : 6), z1 = (r + 1) * h;
      if (!skip || !skip(s, s + l, z0, z1)) facets.set({ pal: 2, tone: spread(0.55), strata: 0, green: 0.7 }).block(at, s + 0.6, s + l - 0.6, z0 + 0.5, z1 - 0.5, 0, 14, { chamfer: 4.5, bulge: 2.6, jitter: 0.12, edge: 0.35, foot: r ? 0.9 : 0.55, facet: 0.12 }); s += l; }
  };
  const door = M.door, inDoor = (s0, s1, z0, z1) => s1 > w + door.x - door.w / 2 - 8 && s0 < w + door.x + door.w / 2 + 8 && z0 < door.h + 6;
  b.at([M.at[0], M.at[1], 0], { yaw: M.yaw }, () => {
    b.set({ mat: MAT.dark }).box([0, 0, stone / 2 - 3], [2 * w - 14, 2 * d - 14, stone - 6], { bevel: 1 });
    // door in the −y wall
    for (let k = 0; k < 6; k++) { const q = door.w / 6; wood(-0.3 + spread(0.4)).bar([door.x - door.w / 2 + q * (k + 0.5), -d + 4, 2], [door.x - door.w / 2 + q * (k + 0.5), -d + 4, door.h - 3], rect(3, q - 0.6, 0.6), { up: [1, 0, 0], cap: 0.6 }); }
    for (const z of [40, 130]) wood(-0.6).box([door.x, -d + 1.5, z], [door.w - 6, 3, 11], { bevel: 0.8 });
    for (const s of [-1, 1]) wood(0.2).bar([door.x + s * (door.w / 2 + 5), -d + 1, -2], [door.x + s * (door.w / 2 + 5), -d + 1, door.h], rect(10, 10, 1.4), { up: [1, 0, 0], segs: 2 });
    wood(0.3).box([door.x, -d + 1, door.h + 6], [door.w + 36, 13, 13], { bevel: 1.8, rough: 0.04 }); facets.set({ pal: 2, tone: 0.2 }).block((s, q, z) => W([s, q, z]), door.x - door.w / 2 - 8, door.x + door.w / 2 + 8, 0, 12, -d - 26, 30, { chamfer: 4, bulge: 1 });
    // timber storey: corner posts, sill, plate and studs, then upright boards; those in `gone` have fallen off and come back later
    const z0 = stone, o = M.jetty, X = w + o, Y = d + o; wood(-0.5).box([0, 0, z0 + 3], [2 * X, 2 * Y, 8], { bevel: 1 }); for (const y of [-Y, Y]) wood(-0.2).box([0, y, z0 + 6], [2 * X + 8, 13, 14], { bevel: 1.6, rough: 0.03 }); for (const x of [-X, X]) wood(-0.2).bar([x, -Y, z0 + 6], [x, Y, z0 + 6], rect(13, 14, 1.6), { rough: 0.03 });
    for (const x of [-X, X]) for (const y of [-Y, Y]) wood(-0.1).bar([x, y, z0], [x, y, eave + 4], rect(14, 14, 1.8), { up: [1, 0, 0], segs: 2 });
    for (let x = -X + 20; x < X; x += 200 / 5) for (const y of [-Y + 7, Y - 7]) b.set({ ao: () => 0.35 }), wood(-0.8).bar([x, y, z0], [x, y, eave], rect(6, 6, 0.8), { up: [1, 0, 0] }); b.set({ ao: null });
    const q = M.board, board = (to, face, k, zz0, zz1, tint = spread(0.8)) => { const c = face[0] === 'y' ? [-X + q * (k + 0.5), face[1]] : [face[1], -Y + q * (k + 0.5)]; wood(M.tint.wall + tint, to).bar([c[0], c[1], zz0], [c[0] + spread(0.3), c[1] + spread(0.3), zz1], face[0] === 'y' ? rect(2.6, q - 0.6, 0.55) : rect(q - 0.6, 2.6, 0.55), { up: [1, 0, 0], flat: true }); };
    const nx = Math.round(2 * X / q), ny = Math.round(2 * Y / q), gable = k => eave + (ridge - eave) * (1 - (Math.abs(-Y + q * (k + 0.5)) + q * 0.5) / Y) - 2, win = M.window;
    const mend = (centre, th, make) => { const m = createBuilder(Math.floor(rnd() * 1e6)); m.at([M.at[0], M.at[1], 0], { yaw: M.yaw }, () => make(m)); pieces.push({ solid: m, centre: W(centre), th, r: 70, kind: 'mend' }); };
    b.set({ ao: inside });
    for (let k = 0; k < nx; k++) { const x = -X + q * (k + 0.5), hole = Math.abs(x - win.x) < win.w / 2 + 1, miss = M.gone.front.indexOf(k);
      if (hole) { board(b, ['y', -Y], k, z0 + 4, win.z - win.h / 2); board(b, ['y', -Y], k, win.z + win.h / 2, eave + 2); }
      else if (miss >= 0) { const top = lerp(z0 + 30, eave - 40, rnd()); if (miss % 2) board(b, ['y', -Y], k, top, eave + 2); mend([x, -Y, (z0 + eave) / 2], M.gone.from + miss * M.gone.step, m => board(m, ['y', -Y], k, z0 + 4, miss % 2 ? top : eave + 2, 0.7)); }
      else board(b, ['y', -Y], k, z0 + spread(3), eave + 2);
      board(b, ['y', Y], k, z0, eave + 2); }
    for (let k = 0; k < ny; k++) { const y = -Y + q * (k + 0.5), g = M.gableWindow, miss = M.gone.gable.indexOf(k);
      if (Math.abs(y) < g.w / 2 + 1) { board(b, ['x', -X], k, z0, g.z - g.h / 2); board(b, ['x', -X], k, g.z + g.h / 2, gable(k)); }
      else if (miss >= 0) { board(b, ['x', -X], k, z0 + 80 + rnd() * 40, gable(k)); mend([-X, y, z0 + 50], M.gone.from + 0.1 + miss * M.gone.step, m => board(m, ['x', -X], k, z0, z0 + 125, 0.7)); }
      else board(b, ['x', -X], k, z0 + spread(3), gable(k));
      board(b, ['x', X], k, z0, gable(k)); }
    b.set({ ao: null });
    // windows: glass, frame, cross bar
    const window = (c, right, n, ww, wh) => {
      const P = (i, j, k = 0) => add(add(add(c, right, i), [0, 0, 1], j), n, k), bar = (i0, j0, i1, j1, a, t) => wood(0.35).bar(P(i0, j0, 1.6), P(i1, j1, 1.6), rect(a, t, 0.8), { up: n, cap: 0.6 });
      b.set({ mat: MAT.glass, tint: 0 }).quad([P(-ww / 2, -wh / 2, 0.2), P(ww / 2, -wh / 2, 0.2), P(ww / 2, wh / 2, 0.2), P(-ww / 2, wh / 2, 0.2)], n, [[0, 0, 0], [ww, 0, 0], [ww, 0, wh], [0, 0, wh]]);
      for (const s of [-1, 1]) { bar(s * ww / 2, -wh / 2 - 4, s * ww / 2, wh / 2 + 4, 7, 4); bar(-ww / 2 - 5, s * wh / 2, ww / 2 + 5, s * wh / 2, 7, s < 0 ? 9 : 5); } bar(0, -wh / 2, 0, wh / 2, 3, 2); bar(-ww / 2, 0, ww / 2, 0, 3, 2);
    };
    window([win.x, -Y, win.z], [1, 0, 0], [0, -1, 0], win.w, win.h); window([-X, 0, M.gableWindow.z], [0, -1, 0], [-1, 0, 0], M.gableWindow.w, M.gableWindow.h);
    // hoist beam out of the gable, with its rope
    wood(-0.2).bar([-X + 30, 0, ridge - 34], [-X - M.hoist, 0, ridge - 34], rect(12, 14, 1.6), { rough: 0.04 }); wood(0).bar([-X, 0, ridge - 72], [-X - M.hoist * 0.6, 0, ridge - 42], rect(7, 7, 1), {}); b.set({ mat: MAT.rope, tint: 0 }).tube([[-X - M.hoist + 8, 0, ridge - 40], [-X - M.hoist + 8, 0, ridge - 82]], 1.6, 5); iron().tube(Array.from({ length: 8 }, (_, i) => { const a = -1.6 + i / 7 * 4; return [-X - M.hoist + 8, Math.sin(a) * 5, ridge - 87 - Math.cos(a) * 5]; }), 1.2, 5);
    // roof: rafters and boards, then shingles from the eaves up; a hole in the −y side
    const run = Y + M.over, pitch = Math.atan2(ridge - eave, Y), slope = run / Math.cos(pitch), rows = Math.round(slope / 21), step = slope / rows, len = X + M.over, bw = 19, cols = Math.ceil(2 * len / bw), hole = { ...M.hole, pieces: [] }, inHole = (x, k) => ((x - hole.x) / hole.rx) ** 2 + ((k - hole.k * slope) / hole.rk) ** 2;
    for (const s of [-1, 1]) {
      const dn = [0, s * Math.cos(pitch), -Math.sin(pitch)], out = [0, s * Math.sin(pitch), Math.cos(pitch)], from = k => add([0, 0, ridge + 3], dn, k);
      b.set({ ao: inside }); for (let x = -X + 8; x <= X; x += 41) wood(-0.7).bar(add(from(2), [x, 0, 0]), add(from(slope - 4), [x, 0, 0]), rect(7, 9, 1), { up: out }); b.set({ ao: null });
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const x = -len + bw * (c + 0.5) + (r % 2 ? 5 : -5), k1 = slope - r * step + spread(1.6), near = s < 0 ? inHole(x, k1 - step * 0.5) : 9, lay = (to, lift = 0) => { const a = add(from(k1 - step * 1.5), out, 1 + lift), e = add(from(k1), out, 4 + rnd()); a[0] = e[0] = x; e[0] += spread(0.6); wood(M.tint.roof + spread(0.55), to).bar(a, e, rect(bw - 0.9 - rnd(), 2.2, 0.5), { up: out, flat: true }); };
        if (near > 1) { if (rnd() > (near < 2 ? 0.25 : 0.03)) lay(b); } else hole.pieces.push({ x, k: k1, lay });
      }
      for (const x of [-1, 1]) wood(-0.2).bar(add(from(0), [x * len, 0, 0]), add(from(slope + 2), [x * len, 0, 0]), rect(3, 15, 0.9), { up: out });
      wood(-0.3).bar([-len, s * 5, ridge + 7], [len, s * 5, ridge + 7], rect(14, 2.6, 0.7), { up: out });
    }
    const dn = [0, -Math.cos(pitch), -Math.sin(pitch)], groups = hole.groups, list = hole.pieces.splice(0).sort((p, r) => r.k - p.k);
    for (let g = 0; g < groups; g++) { const part = list.slice(Math.floor(g * list.length / groups), Math.floor((g + 1) * list.length / groups)); if (!part.length) continue; const c = part.reduce((s, p) => [s[0] + p.x / part.length, s[1] + p.k / part.length], [0, 0]); mend([c[0], dn[1] * c[1], ridge + 3 + dn[2] * c[1]], hole.from + g * hole.step, m => part.forEach(p => p.lay(m))); }
    // the wheel's outer bearing, and a sluice board beside it
    const wx = -w - M.wheel.out, wz = M.wheel.z; for (const s of [-1, 1]) wood(-0.3).bar([wx - 48, s * 62, -8], [wx - 48, s * 9, wz + 6], rect(11, 11, 1.4), { segs: 2, up: [1, 0, 0], rough: 0.04 }); wood(-0.1).box([wx - 48, 0, wz - 10], [12, 44, 12], { bevel: 1.4 }); wood(-0.4).bar([wx - 48, -36, 62], [wx - 48, 36, 62], rect(8, 10, 1.2), {}); iron().box([wx - 48, 0, wz], [13, 16, 14], { bevel: 2 });
    facets.set({ pal: 2, tone: 0 });
  });
  wall([-w, -d, 0], [1, 0, 0], 2 * w, inDoor); wall([w, -d, 0], [0, 1, 0], 2 * d); wall([w, d, 0], [-1, 0, 0], 2 * w); wall([-w, d, 0], [0, -1, 0], 2 * d);

  // ───────────── the wheel: its own mesh, about its axle (local x) ─────────────
  const H = M.wheel, centre = W([-w - H.out, 0, H.z]), wheel = createBuilder(A.seed + 5), R = H.r, half = H.width / 2, P = (x, r, a) => [x, Math.cos(a) * r, Math.sin(a) * r], fresh = H.missing.map(() => createBuilder(Math.floor(rnd() * 1e6)));
  const part = (k, make) => { const m = H.missing.findIndex(g => g.includes(k)); make(m < 0 ? wheel : fresh[m]); };
  iron(wheel).bar([-half - 34, 0, 0], [half + 60, 0, 0], round(5.5, 10), {}); wood(-0.4, wheel).bar([-half - 6, 0, 0], [half + 6, 0, 0], round(17, 10), { cap: 2 });
  for (let k = 0; k < H.paddles; k++) { const a = k / H.paddles * TAU, a1 = (k + 1) / H.paddles * TAU, am = (a + a1) / 2; part(k, m => {
    for (const x of [-half, half]) { wood(spread(0.6), m).bar(P(x, R * 0.86, a - 0.015), P(x, R * 0.86, a1 + 0.015), rect(6, 21, 1), { up: [0, Math.cos(am), Math.sin(am)] }); }
    wood(0.2 + spread(0.6), m).bar(P(-half - 4, R - 13, a), P(half + 4, R - 13, a), rect(4, 34, 0.8), { up: [0, Math.cos(a + 0.12), Math.sin(a + 0.12)], rough: 0.04 }); });
    if (k % 2 === 0) for (const x of [-half, half]) wood(-0.2 + spread(0.4), wheel).bar(P(x, 12, a), P(x, R * 0.82, a), rect(7, 8, 1), { up: [1, 0, 0] }); }
  for (const x of [-half, half]) iron(wheel).tube(Array.from({ length: 24 }, (_, i) => P(x + Math.sign(x) * 3.6, 20, i / 24 * TAU)), 1.6, 5, { closed: true });
  const turn = { angle: H.rest }, broken = prog => 1 - smooth(H.sound[0], H.sound[1], prog), wheelAt = (out, f, k = 1) => { const q = broken(f.prog); return place(out, [centre[0], centre[1], centre[2] - H.sag * q], M.yaw + H.tilt * 0.4 * q, H.tilt * q, turn.angle, k); };
  pieces.push({ solid: wheel, centre, r: R + 70, matrix: wheelAt }); fresh.forEach((m, i) => pieces.push({ solid: m, centre, r: R + 70, th: H.from + i * 0.06, matrix: (out, f, k) => wheelAt(out, f, 0.6 + 0.4 * k) }));
  T.updates.push((view, dt) => { turn.angle = (turn.angle + dt * H.rpm / 60 * TAU * smooth(H.runs[0], H.runs[1], view.prog)) % TAU; });
  for (let i = 0; i < H.drips; i++) { const a = 0.15 + i / H.drips * 1.5, r = R * (0.8 + 0.2 * rnd()), q = W([-w - H.out + spread(half), Math.cos(a) * r, H.z + Math.sin(a) * r * 0.75]); drops.push(...q, q[2] - A.creek.level, 0, rnd(), 0.9 + rnd() * 0.9, 1.5 + rnd() * 1.3); }
  for (let i = 0; i < 5; i++) { const q = W([-w - H.out + spread(half), 40 + rnd() * 40, A.creek.level + 8]); drops.push(...q, 26, 1, rnd(), 26 + rnd() * 14, 2.4 + rnd()); }

  // ivy up the mill, grass round its foot
  for (const v of M.ivy) { const n = v.side === 'x' ? [-cy, -sy, 0] : [sy, -cy, 0]; for (let s = 0; s < v.stems; s++) { const N = Math.round(v.h / 8), u0 = v.u + (s - v.stems / 2) * v.gap, ph = rnd() * 6; let u = u0; const path = Array.from({ length: N }, (_, i) => { u += Math.sin(i * 0.4 + ph) * 2.4 + spread(1) + (s - v.stems / 2) * 0.6; const z = i / (N - 1) * v.h * (0.75 + 0.25 * Math.cos(s * 2)), o = z > stone ? M.jetty + 9 : 4; return W(v.side === 'x' ? [-w - o, u, z] : [u, -d - o, z]); }); plant.ivy(path, n, { dense: 4, size: v.size, spreadBy: 7, th: C.ivy + 0.05 * s }); } }
  for (let i = 0; i < 40; i++) { const t = i / 40 * 2 * (w + d) * 2, q = t < 2 * w ? [t - w, -d - 8] : t < 2 * w + 2 * d ? [w + 8, t - 2 * w - d] : t < 4 * w + 2 * d ? [t - 3 * w - 2 * d, d + 8] : [-w - 9, t - 4 * w - 3 * d]; if (q[1] < -d && Math.abs(q[0] - door.x) < door.w / 2 + 6) continue; plant.tuft(W([...q, 0]), 24 + rnd() * 16, 7); }
  for (const x of [door.x - 75, door.x + 72]) for (let i = 0; i < 9; i++) detail.flower(W([x + spread(16), -d - 14 - rnd() * 14, 0]), 26 + rnd() * 20);
  for (const p of M.fallen) wood(-0.3).at([...W([p[0], p[1], 0]).slice(0, 2), p[3] || 3], { yaw: p[2], roll: spread(0.05) }, () => b.bar([-42, 0, 0], [40, 0, 1.5], rect(12, 2.4, 0.6), { rough: 0.05 }));

  // ───────────── footbridge ─────────────
  { const B = A.bridge, a = B.from, e = sub(B.to, a), L = Math.hypot(e[0], e[1]), t = [e[0] / L, e[1] / L, 0], n = [t[1], -t[0], 0], at = (s, q, z) => add(add([a[0], a[1], z], t, s), n, q), hump = s => B.rise * 4 * (s / L) * (1 - s / L) + B.z;
    for (const q of [-1, 1]) { const N = 6; for (let i = 0; i < N; i++) wood(-0.2).bar(at(L * i / N, q * B.width * 0.36, hump(L * i / N) - 7), at(L * (i + 1) / N, q * B.width * 0.36, hump(L * (i + 1) / N) - 7), rect(9, 12, 1.4), { cap: 0.2 });
      for (const s of [0.05, 0.5, 0.95]) wood(-0.1).bar(at(L * s, q * B.width * 0.5, s === 0.5 ? hump(L * s) - 14 : -8), at(L * s, q * B.width * 0.5, hump(L * s) + B.rail), rect(8, 8, 1.2), { up: t, slant: [0.2, 0] });
      for (const [i, s0, s1] of [[0, 0.05, 0.5], [1, 0.5, 0.95]]) { const broke = q > 0 && i === 0, make = m => wood(0.2, m).bar(at(L * s0 - 6, q * B.width * 0.5, hump(L * s0) + B.rail - 6), at(L * s1 + 6, q * B.width * 0.5, hump(L * s1) + B.rail - 6), rect(5, 8, 1.1), { segs: 3, bow: [0, -1] });
        if (broke) { const m = createBuilder(Math.floor(rnd() * 1e6)); make(m); pieces.push({ solid: m, centre: at(L * 0.27, q * B.width * 0.5, 70), th: B.mend, r: 80, kind: 'mend' }); } else make(b); } }
    const N = Math.round(L / 13); for (let i = 0; i < N; i++) { const s = (i + 0.5) / N * L, z = hump(s), put = (m, z2 = z) => wood(spread(0.8), m).bar(at(s, -B.width / 2 - 2 + spread(2), z2 + spread(0.6)), at(s, B.width / 2 + 2 + spread(2), z2 + spread(0.6)), rect(11.6, 3.6, 0.9), { rough: 0.04 }); if (B.gone.includes(i)) { const m = createBuilder(Math.floor(rnd() * 1e6)); put(m); pieces.push({ solid: m, centre: at(s, 0, z), th: B.mend + 0.05 * B.gone.indexOf(i), r: 50, kind: 'mend' }); } else put(b); }
    for (const s of [6, L - 6]) for (const q of [-1, 1]) plant.tuft(at(s, q * (B.width / 2 + 10), 0), 30, 8);
  }

  // ───────────── pollard willows ─────────────
  for (const [x, y, k, lean] of A.willow.at) { const Q = A.willow, h = Q.height * k, top = [x + lean * h * 0.5, y + lean * h * 0.2, h];
    b.set({ mat: MAT.bark, tint: 0, wear: 0.05 }).tube([[x, y, -10], [x, y, 4], [x + lean * h * 0.1, y, h * 0.3], [lerp(x, top[0], 0.6), lerp(y, top[1], 0.6), h * 0.65], [top[0], top[1], h * 0.9], [top[0], top[1], h * 1.02]], Q.girth * k, 9, { taper: 0.12 });
    b.at([top[0], top[1], h], { yaw: rnd() * 6 }, () => b.grid(12, 7, (u, v) => { const a = u * TAU, e = (v - 0.5) * Math.PI, r = Q.head * k * Math.cos(e) * (1 + 0.16 * Math.sin(3 * a + x) + 0.1 * Math.sin(7 * a + v * 5)); return [Math.cos(a) * r, Math.sin(a) * r, Math.sin(e) * Q.head * k * 0.72]; }));       // the knuckle years of cutting leave
    for (let i = 0; i < 5; i++) { const a = i / 5 * TAU + x, r = Q.girth * k; b.bar([x + Math.cos(a) * r * 0.6, y + Math.sin(a) * r * 0.6, 12], [x + Math.cos(a) * r * 2.1, y + Math.sin(a) * r * 2.1, -5], round(r * 0.34, 6), { scale: t => 1 - 0.6 * t }); }
    for (let i = 0; i < Q.whips; i++) { const a = i * 2.39996, up = 0.15 + 0.85 * ((i * 0.618) % 1), out = [Math.cos(a), Math.sin(a), 0], root = add(add(top, out, Q.head * k * 0.75), [0, 0, 1], Q.head * k * (0.1 + 0.5 * up)), r = (Q.reach[0] + Q.reach[1] * rnd()) * k * (1.15 - 0.45 * up), rise = (Q.rise[0] + Q.rise[1] * up * (0.7 + 0.5 * rnd())) * k, fall = root[2] + rise - Math.max(Q.clear, (0.18 + 0.4 * rnd()) * h);
      hanging.strand([root, add(add(root, out, r * 0.45), [0, 0, 1], rise * 0.85), add(add(root, out, r * 0.85), [0, 0, 1], rise * 0.8), add(add(root, out, r * 1.08), [0, 0, 1], rise - fall * 0.45), add(add(root, out, r * 1.14), [0, 0, 1], rise - fall)], { width: Q.width, leaf: Q.leaf, gap: Q.gap, th: Q.from + rnd() * 0.12, span: Q.span, stem: Q.stem, colors: Q.colors, bare: Q.bare, wide: 0.17 }); }
    for (let i = 0; i < 7; i++) { const a = i / 7 * TAU; plant.tuft([x + Math.cos(a) * Q.girth * 1.7, y + Math.sin(a) * Q.girth * 1.7, 0], 26); }
  }

  // ───────────── the outfall ─────────────
  { const O = A.outfall, [x, y] = O.at, at = (s, q, z) => [x - O.wall / 2 + s, y - q, z], r = O.r;       // the head wall faces +y, towards the clearing
    const rows = Math.round(O.height / 22), h = O.height / rows; for (let k = 0; k < rows; k++) { const L = O.wall - (k === rows - 1 ? 34 : 0), o = (O.wall - L) / 2; for (let s = 0; s < L - 1;) { let l = 24 + rnd() * 20; if (L - s - l < 20) l = L - s; facets.set({ pal: 2, tone: spread(0.5), green: 1 }).block(at, s + o + 0.5, s + o + l - 0.5, k * h - (k ? 0 : 6) + 0.4, (k + 1) * h - 0.4, 0, O.thick, { chamfer: 4, bulge: 2.4, edge: 0.4, foot: k ? 0.9 : 0.55, facet: 0.12 }); s += l; } }
    b.set({ mat: MAT.dark }).box([x, y - O.thick / 2, O.height / 2 - 14], [O.wall - 44, O.thick - 14, O.height - 30], { bevel: 1 });
    const tube = (P, r0) => { paint(0).tube(P, r0, 16); }, ring = (c, dir, r0, l) => { const u = [1, 0, 0], v = [0, dir[2], -dir[1]]; paint(0).tube(Array.from({ length: 20 }, (_, i) => { const a = i / 20 * TAU; return add(add(c, u, Math.cos(a) * (r0 - l * 0.4)), v, Math.sin(a) * (r0 - l * 0.4)); }), l * 0.7, 6, { closed: true }); };
    tube([[x, y - O.thick, O.z], [x, y + O.out, O.z]], r); b.set({ mat: MAT.dark, ao: () => 0.3 }).tube([[x, y + O.out - 0.2, O.z], [x, y - 20, O.z]], r - 4, 16).grid(18, 1, (u, v) => { const a = u * TAU, k = (r - 3) * (1 - v); return [x + Math.cos(a) * k, y + 9, O.z + Math.sin(a) * k]; }); b.set({ ao: null });       // … and dark at the back, in front of the stones paint(0).grid(18, 1, (u, v) => { const a = u * TAU, k = r - 4 * v; return [x + Math.cos(a) * k, y + O.out, O.z + Math.sin(a) * k]; });
    ring([x, y + O.out - 6, O.z], [0, 1, 0], r + 6, 7); ring([x, y + 4, O.z], [0, 1, 0], r + 9, 6); for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; iron().nail([x + Math.cos(a) * (r + 5.5), y + 7, O.z + Math.sin(a) * (r + 5.5)], [0, 1, 0], 2.4); }
    // the pipe behind it, on two cradles, going to ground
    const back = O.back.map(([u, v, z]) => [u, v, z]); tube([[x, y - O.thick + 6, O.z], ...back], r); for (const c of back.slice(0, -2)) ring(c, unit(sub(back[1], back[0])), r + 7, 8);
    for (const c of back.slice(0, 2)) facets.set({ pal: 2, tone: -0.2 }).block((s, q, z) => [c[0] + s, c[1] - q, z], -r - 8, r + 8, -4, c[2] - r * 0.55, -12, 24, { chamfer: 4, bulge: 1 });
    // sludge: a thick ribbon off the lip, a pool under it
    const drop = trace([[x, y + O.out - 16, O.z - r + 5], [x, y + O.out - 2, O.z - r + 4.5], [x, y + O.out + 5, O.z - r - 6], [x + 1, y + O.out + 8, O.z * 0.4], [x, y + O.out + 9, 3]], 12); water.ribbon(drop, s => lerp(11, 6, Math.sin(s * 2.6)), 2, { side: [1, 0, 0], ends: [0, 0] });
    facets.set({ pal: 1, green: 1, tone: -0.3 }); water.disc([x, y + O.out + 12, 2.2], O.pool, 2); for (let i = 0; i < 6; i++) drops.push(x + spread(9), y + O.out + 4 + spread(3), O.z - r + 1, O.z - r, 2, rnd(), 1.5 + rnd() * 1.4, 1.6 + rnd() * 2);
    for (let k = 0; k < 4; k++) { const s0 = (k < 2 ? -1 : 1) * (O.wall * 0.46 - (k % 2) * 16), N = 22, ph = rnd() * 5; plant.ivy(Array.from({ length: N }, (_, i) => { const t = i / (N - 1); return [x + s0 * (1 - 0.35 * t * (k % 2)) + Math.sin(i * 0.5 + ph) * 4, y + 3.5, 2 + t * O.height * (0.95 - 0.2 * (k % 2))]; }), [0, 1, 0], { size: 6.5, spreadBy: 5, dense: 4, th: C.ivy + 0.04 * k }); }
    for (let i = 0; i < 9; i++) plant.tuft([x - O.wall / 2 + 12 + i / 8 * (O.wall - 24) * 0.62 + (O.wall - 24) * 0.19, y - 14, O.height - 2], 13, 6); for (let i = 0; i < 9; i++) plant.tuft([x + spread(O.wall / 2), y + 8 + rnd() * O.out, 0], 28, 8); for (let i = 0; i < 6; i++) detail.flower([x + spread(O.wall / 2), y + 10 + rnd() * 30, 0], 24 + rnd() * 16);
    for (const [u, l] of [[-24, 46], [-15, 22], [20, 34]]) hanging.strand([[x + u * 0.7, y + O.out - 8, O.z + r * 0.8], [x + u, y + O.out + 5, O.z + r * 0.5], [x + u * 1.1, y + O.out + 8, O.z + r * 0.4 - l]], { width: 0.7, leaf: 9, gap: 5, th: C.ivy + 0.1, span: 0.25, stem: C.stem, colors: C.ivyColor, bare: 0, wide: 0.34 });
    plant.bird([x + 6, y + O.out - 12, O.z + r - 0.3], 1.1, A.birds[0]); plant.bird([x - O.wall * 0.3, y - 12, O.height + 0.5], 2.1, A.birds[1]);
  }
}
