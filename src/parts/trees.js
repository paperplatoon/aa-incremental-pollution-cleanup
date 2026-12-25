// The forest around the clearing: trees (layout.treeList), bushes, ferns, saplings, boulders, logs and stumps.
// Everything is generated once. Life (dead → leafy) is worked out in the shaders from uProg, so nothing is uploaded per frame.
// One baked mesh for wood and stone, one of ferns, and two instanced leaf clumps (fine near the fence, coarse beyond); only what is in view is drawn.
import { srgb } from '../look.js';
import { boxVisible, createRuns } from '../gfx/cull.js';
import { propFootprints } from './props.js';
import { TAU, lerp, add, sub, mul, unit, len, mixv, smooth, sphereDir, createGeo, attributes, ico, lumps, clump, curve, tube, selfShade, vegGLSL } from './_veg.js';

const ART = {
  seed: 9041,
  // ── trees
  crownScale: 1.30,                      // crown width relative to layout's s
  crownHeight: 0.34,                     // crown half-height, fraction of the tree's height
  forkAt: [0.33, 0.09],                  // where the trunk forks, fraction of height: [min, random extra]
  bend: 0.045,                           // sideways bend of the trunk, fraction of height
  flare: 0.62,                           // extra trunk radius at the ground
  roots: [4, 2], rootReach: 2.5,         // root toes [min, extra]; reach in trunk radii
  clumps: [9, 5], clumpSize: 0.48,       // leaf clumps per tree [min, extra]; radius relative to the crown's
  twigs: { near: 5, far: 3 },            // bare twigs per branch tip
  snapped: [1, 2],                       // broken limb stubs per tree [min, extra]
  near: 480,                             // cm from the clearing's edge: closer than this gets the finely leaved clump
  leaves: { near: 210, far: 54 }, leafLength: { near: [0.26, 0.17], far: [0.42, 0.20] },   // per clump; fractions of its radius
  // ── leaf colours: [shaded / deep, sunlit / fresh]
  leaf: {
    lime:   [srgb('#41701f'), srgb('#93b83a')],
    oak:    [srgb('#23521f'), srgb('#5f9434')],
    copper: [srgb('#7a3517'), srgb('#d98a35')],
    bush:   [srgb('#2b5a24'), srgb('#7ba83c')],
    bud:    srgb('#c3cf86'),             // first pale leaves
  },
  limeBelow: 0.42, copperAbove: 0.84,    // species by the tree's v: lime-green below, copper above, oak between
  colorJitter: 0.16,                     // brightness difference between clumps of one tree
  budSize: 0.30,                         // leaf size at the bud stage, fraction of full
  inner: 0.62, sunFloor: 0.35,           // ambient left deep in a crown; least direct sun left by self-shading
  sway: 3.2,                             // cm, crowns
  // ── wood and stone. Trunk base colours come from look.trees.trunk.
  birchBark: srgb('#b9ad97'),            // restored bark of the lime-green species
  soot: srgb('#2a2724'), sootAmount: 0.55,           // polluted: dark streaks on wood and stone
  splinter: { polluted: srgb('#8b8072'), restored: srgb('#c79a62') },   // broken or sawn wood
  moss: srgb('#55752a'), mossHeight: 150, mossAmount: 0.85,             // cm up the shaded side of trunks
  stone: { polluted: srgb('#5b554c'), restored: srgb('#6d6c64') },
  lichen: srgb('#b9bd8e'), lichenAmount: 0.35,
  // ── understorey: counts and sizes in cm
  fenceGap: 78,                          // nearest edge of anything here to the clearing's edge (the fence stands at 14)
  propGap: 20,                           // clear ground kept around every prop (props.js, propFootprints)
  depth: 560,                            // how far out the understorey reaches
  bushes: 40, bushSize: [60, 60], bushSticks: 14,    // width [min, extra]
  ferns: 16, fernSize: [34, 24], saplings: 9, saplingHeight: [90, 70],
  fernColor: { dead: srgb('#6b5230'), live: [srgb('#3d6b22'), srgb('#8fb845')] },
  boulders: 20, boulderSize: [30, 60],
  logs: 7, logLength: [110, 110], logRadius: [11, 8], stumps: 5, stumpHeight: [22, 22],
};
const UP = [0, 0, 1];
const KIND = { bark: 0, splinter: 1, stone: 2 };

export function createTrees({ gl, look, layout, kit }) {
  const rnd = layout.rng(ART.seed), sun = unit(look.sun.dir), { W, H } = layout.world, M = layout.shadowBounds.margin;
  const range = ([a, b]) => a + b * rnd(), count = ([a, b]) => a + Math.floor(rnd() * (b + 1));
  // Vertex: position 3, normal 3, [u, v, radius, ao] 4, [th, kind, birch, height in the tree 0..1] 4
  const wood = createGeo(14), ferns = createGeo(12);
  const near = [], far = [];
  let clumps = near;                     // where leaves() writes; switched between the near and the far list
  // Things whose shadow can reach the map are generated first, so the shadow pass can stop early.
  const casts = (x, y, h, r) => { for (let i = 0; i <= 10; i++) { const k = h / sun[2] * i / 10, X = x - sun[0] * k, Y = y - sun[1] * k; if (X > -M - r && X < W + M + r && Y > -M - r && Y < H + M + r) return true; } return false; };
  const putter = (th, birch, h, kind = KIND.bark, aoTop = 1) => ({ p, n, u, v, r }) => {
    const k = Math.min(1, Math.max(0, p[2] / h));
    return wood.vert(p, n, [u, v, r, lerp(1, aoTop, smooth(0.45, 0.75, k)) * lerp(0.55, 1, smooth(-2, 14, p[2]))], [th, kind, birch, k]);
  };
  const twig = (from, dir, length, r, put) => {
    const mid = add(add(from, dir, length * 0.5), sphereDir(rnd), length * 0.13);
    tube(wood, [from, mid, add(add(from, dir, length), sphereDir(rnd), length * 0.12)], [r, r * 0.7, r * 0.3], 3, put, { point: true });
  };

  function tree(t) {
    const h = t.h, r0 = t.w * 0.5, base = [t.x, t.y, 0], birch = t.v < ART.limeBelow ? 1 : 0;
    const colors = birch ? ART.leaf.lime : t.v > ART.copperAbove ? ART.leaf.copper : ART.leaf.oak;
    const put = putter(t.th, birch, h, KIND.bark, ART.inner), raw = putter(t.th, birch, h, KIND.splinter);
    const R = t.s * 0.5 * ART.crownScale, fork = h * range(ART.forkAt), a0 = t.rot * 4.2, bend = [Math.cos(a0), Math.sin(a0), 0];
    const trunkAt = z => add([t.x, t.y, z], bend, h * ART.bend * (Math.sin(z / fork * 2.6) - 0.12 * Math.sin(z / fork * 5)));
    const zs = [-8, 0, 7, 18, fork * 0.35, fork * 0.6, fork * 0.8, fork], girth = z => r0 * lerp(1, 0.66, Math.max(0, z) / fork) * (1 + ART.flare * Math.exp(-Math.max(0, z) / 9));
    const nRoot = count(ART.roots), ra = rnd() * TAU;
    tube(wood, zs.map(trunkAt), zs.map(girth), 8, put, { lobes: (i, th) => 1 + 0.13 * Math.exp(-Math.max(0, zs[i]) / 14) * Math.cos(th * nRoot + ra) });
    for (let i = 0; i < nRoot; i++) {
      const a = ra + (i + 0.3 * (rnd() - 0.5)) / nRoot * TAU, d = [Math.cos(a), Math.sin(a), 0], reach = r0 * ART.rootReach * (0.8 + 0.5 * rnd());
      const p0 = add([t.x, t.y, r0 * 0.75], d, r0 * 0.55), p2 = add([t.x, t.y, -5], d, reach);
      tube(wood, curve(p0, add([t.x, t.y, r0 * 0.12], d, reach * 0.55), p2, 3, rnd, 0.5), [r0 * 0.5, r0 * 0.38, r0 * 0.25, r0 * 0.1], 4, put);
    }
    // where the leaf clumps will hang: spread over the crown's shell, none on its underside
    const top = trunkAt(fork), centre = [top[0], top[1], h * 0.99 - h * ART.crownHeight], n = count(ART.clumps), balls = [];
    for (let i = 0; i < n; i++) {
      const z = 1 - 1.55 * (i + 0.5) / n, a = i * 2.39996 + a0, q = Math.sqrt(Math.max(0, 1 - z * z)), r = R * ART.clumpSize * (0.86 + 0.32 * rnd());
      const dir = unit(add([q * Math.cos(a), q * Math.sin(a), z], sphereDir(rnd), 0.2));
      balls.push({ c: add(centre, [dir[0] * R * 0.66, dir[1] * R * 0.66, dir[2] * h * ART.crownHeight * 0.62]), r, a: Math.atan2(dir[1], dir[0]), z: dir[2] });
    }
    // main limbs, each serving the clumps on its side; the leader serves the top
    const nLimb = 3 + Math.floor(rnd() * 2), limbs = Array.from({ length: nLimb + 1 }, () => []);
    for (const b of balls) limbs[b.z > 0.72 ? nLimb : Math.floor((((b.a - a0) / TAU + 3) % 1) * nLimb)].push(b);
    limbs.forEach((mine, i) => {
      if (!mine.length) return;
      const from = trunkAt(i === nLimb ? fork * 0.97 : fork * lerp(0.80, 0.97, rnd())), mean = mul(mine.reduce((s, b) => add(s, b.c), [0, 0, 0]), 1 / mine.length);
      const end = add(mixv(from, mean, 0.52), [0, 0, 1], -h * 0.012), rl = r0 * (i === nLimb ? 0.58 : 0.46);
      const ctl = add(mixv(from, end, 0.55), [0, 0, 1], i === nLimb ? 0 : -h * 0.02);
      tube(wood, curve(from, ctl, end, 3, rnd, h * 0.007), [rl, rl * 0.85, rl * 0.72, rl * 0.6], 6, put);
      for (const b of mine) {
        const tip = add(b.c, [0, 0, 1], -b.r * 0.2), out = unit(sub(tip, end)), mid = add(add(mixv(end, tip, 0.5), unit(sub(end, from)), len(sub(tip, end)) * 0.13), [0, 0, 1], -h * 0.008);
        const path = curve(end, mid, tip, 3, rnd, h * 0.009), rs = rl * 0.55;
        tube(wood, path, [rs, rs * 0.72, rs * 0.5, rs * 0.28], 4, put);
        for (let k = 0; k < (clumps === near ? ART.twigs.near : ART.twigs.far); k++) {
          const dir = unit(add(add(mul(out, 0.7), sphereDir(rnd), 0.85), [0, 0, 1], 0.25));
          twig(k < 2 ? path[2] : path[3], dir, b.r * (0.55 + 0.45 * rnd()), Math.max(0.9, rs * 0.26), put);
        }
        b.tip = tip;
      }
    });
    for (let i = count(ART.snapped); i > 0; i--) {        // broken stubs lower down
      const z = fork * lerp(0.45, 0.85, rnd()), a = rnd() * TAU, d = unit([Math.cos(a), Math.sin(a), 0.35 + 0.4 * rnd()]), L = r0 * (1.6 + 2.6 * rnd()), from = trunkAt(z), r = r0 * 0.3;
      tube(wood, [from, add(from, d, L * 0.6), add(from, d, L + r0 * 0.5)], [r, r * 0.85, r * 0.75], 5, put, { broken: r * 2.2, cap: raw, rnd });
    }
    leaves(balls, centre, R, h * ART.crownHeight, t.th, colors, ART.sway);
  }
  // one clump instance: centre 3 + radius, tip 3 + th, fresh colour 3 + baked sun, deep colour 3 + ao, [turn, squash, sway, height in crown]
  function leaves(balls, centre, R, hh, th, [deep, fresh], sway) {
    const lit = selfShade(balls, sun, ART.sunFloor);
    balls.forEach((b, i) => {
      const k = 1 + ART.colorJitter * (rnd() * 2 - 1), d = sub(b.c, centre), up = Math.max(-1, Math.min(1, d[2] / hh));
      const ao = lerp(ART.inner, 1, smooth(-0.8, 0.5, up * 0.75 + Math.hypot(d[0], d[1]) / R * 0.4));
      clumps.push(...b.c, b.r, ...(b.tip || b.c), th, ...mul(fresh, k), lit[i], ...mul(deep, k), ao, rnd() * TAU, 0.80 + 0.16 * rnd(), sway, up);
    });
  }

  // ── understorey placement
  const list = layout.treeList(), taken = list.map(t => ({ x: t.x, y: t.y, r: t.w * 1.5 }));
  const props = propFootprints();
  function place(r, near = 0) {          // near: 0 spread evenly … higher keeps closer to the fence
    for (let k = 0; k < 400; k++) {
      const out = ART.fenceGap + r + (ART.depth - r) * Math.pow(rnd(), 1 + near), side = (rnd() * (W + H) * 2) % (2 * (W + H)), j = (rnd() * 2 - 1) * out;
      let x, y;
      if (side < W) [x, y] = [side + j, -out]; else if (side < W + H) [x, y] = [W + out, side - W + j]; else if (side < 2 * W + H) [x, y] = [side - W - H + j, H + out]; else [x, y] = [-out, side - 2 * W - H + j];
      if (taken.some(o => Math.hypot(o.x - x, o.y - y) < o.r + r * 0.8) || props.some(o => Math.hypot(o.x - x, o.y - y) < o.r + r * 1.25 + ART.propGap)) continue;
      taken.push({ x, y, r }); return [x, y];
    }
    return null;
  }
  const things = list.map(t => ({ x: t.x, y: t.y, h: t.h, r: t.s * 0.5 * ART.crownScale, make: () => tree(t) }));
  const want = (n, size, near, h, make) => { n = Math.round(n * layout.moreAround); for (let i = 0; i < n; i++) { const s = range(size), at = place(s, near); if (at) things.push({ x: at[0], y: at[1], h: h(s), r: s, make: () => make(at[0], at[1], s) }); } };

  want(ART.boulders, ART.boulderSize.map(v => v / 2), 0.8, s => s, (x, y, s) => {
    const ball = ico(2), seed = rnd() * 20, sx = 0.85 + 0.35 * rnd(), a = rnd() * TAU, c = Math.cos(a), k = Math.sin(a), o = wood.count, th = rnd() * 0.7;
    const cuts = Array.from({ length: 9 }, () => [sphereDir(rnd), 0.58 + 0.24 * rnd()]);   // flat faces, worn round
    const P = ball.pos.map(p => { let f = 1.02 + 0.12 * lumps(p, seed, 1.7); for (const [m, d] of cuts) { const k = p[0] * m[0] + p[1] * m[1] + p[2] * m[2]; if (k * f > d) f = lerp(f, d / k, 0.88); } f += 0.025 * lumps(p, seed + 4, 5.5); const q = [p[0] * f * s * sx, p[1] * f * s, (Math.max(p[2], -0.5) * f * 0.72 + 0.22) * s]; return [x + q[0] * c - q[1] * k, y + q[0] * k + q[1] * c, q[2]]; });
    const N = P.map(() => [0, 0, 0]);
    for (const [i, j, l] of ball.tri) { const e = sub(P[j], P[i]), f = sub(P[l], P[i]), nn = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]]; for (const m of [i, j, l]) N[m] = add(N[m], nn); }
    P.forEach((p, i) => wood.vert(p, unit(N[i]), [0, 0, s, lerp(0.5, 1, smooth(-1, s * 0.35, p[2]))], [th, KIND.stone, 0, 0.5]));
    for (const [i, j, l] of ball.tri) wood.tri(o + i, o + j, o + l);
  });
  want(ART.logs, ART.logLength.map(v => v / 2), 0.5, () => 40, (x, y, half) => {
    const a = rnd() * TAU, d = [Math.cos(a), Math.sin(a), 0], r = range(ART.logRadius), th = 0.2 + 0.5 * rnd(), put = putter(th, 0, 1e4), raw = putter(th, 0, 1e4, KIND.splinter);
    const at = k => add(add([x, y, r * 0.78], d, half * k), [-d[1], d[0], 0], half * 0.07 * Math.cos(k * 2)), ends = [at(-1), at(-0.45), at(0.1), at(0.6), at(1)];
    const half2 = ends.slice(2), back = ends.slice(0, 3).reverse();
    tube(wood, half2, [r, r * 0.95, r * 0.9], 9, put, { cap: raw, broken: rnd() < 0.5 ? r * 0.9 : 0, rnd }); tube(wood, back, [r, r * 1.04, r * 1.08], 9, put, { cap: raw, broken: 0, rnd });
    const s = at(0.3), up = unit([-d[1] * 0.6, d[0] * 0.6, 0.8]); tube(wood, [s, add(s, up, r * 2.1)], [r * 0.32, r * 0.25], 5, put, { cap: raw, broken: r * 0.5, rnd });
  });
  want(ART.stumps, [18, 6], 0.5, () => 40, (x, y, r0) => {
    const h = range(ART.stumpHeight), th = 0.2 + 0.5 * rnd(), put = putter(th, 0, 1e4), raw = putter(th, 0, 1e4, KIND.splinter), lean = [rnd() - 0.5, rnd() - 0.5, 0], n = 5, ra = rnd() * TAU;
    tube(wood, [[x, y, -6], [x, y, 0], [x, y, h * 0.4], add([x, y, h], lean, 3)], [r0 * 1.35, r0 * 1.3, r0, r0 * 0.93], 10, put, { cap: raw, broken: 2.5, rnd, lobes: (i, t) => 1 + (i < 2 ? 0.1 : 0.03) * Math.cos(t * n + ra) });
    for (let i = 0; i < n; i++) { const a = ra + i / n * TAU, d = [Math.cos(a), Math.sin(a), 0]; tube(wood, curve(add([x, y, r0 * 0.6], d, r0 * 0.6), add([x, y, 1], d, r0 * 1.3), add([x, y, -5], d, r0 * 2.2), 3, rnd), [r0 * 0.42, r0 * 0.32, r0 * 0.2, r0 * 0.08], 5, put); }
  });
  want(ART.bushes, ART.bushSize.map(v => v / 2), 0.9, s => s * 1.5, (x, y, s) => {
    const th = 0.08 + rnd() * 0.72, n = 3 + Math.floor(rnd() * 3), a0 = rnd() * TAU, balls = [], put = putter(th, 0, s * 1.6, KIND.bark, ART.inner);
    for (let i = 0; i < n; i++) {
      const a = a0 + i / (n - 1) * TAU, off = i ? s * 0.5 : 0, r = s * (i ? 0.46 + 0.12 * rnd() : 0.60);
      balls.push({ c: [x + Math.cos(a) * off, y + Math.sin(a) * off, i ? r * 0.72 : s * 0.78], r, tip: [x + Math.cos(a) * off * 0.6, y + Math.sin(a) * off * 0.6, i ? r * 0.7 : s * 0.6] });
    }
    for (let i = 0; i < ART.bushSticks; i++) {
      const a = i * 2.4 + rnd(), d = unit([Math.cos(a), Math.sin(a), 0.35 + 1.3 * rnd()]), from = [x + d[0] * 4, y + d[1] * 4, -3], L = s * (0.85 + 0.45 * rnd());
      const mid = add(from, unit(add(d, [0, 0, 0.5])), L * 0.55); twig(from, unit(sub(mid, from)), L * 0.6, 1.3, put); twig(mid, unit(add(d, sphereDir(rnd), 0.5)), L * 0.55, 0.8, put);
    }
    leaves(balls, [x, y, s * 0.6], s, s * 0.6, th, ART.leaf.bush, 1);
  });
  want(ART.saplings, ART.saplingHeight.map(v => v * 0.25), 0.8, s => s * 4, (x, y, q) => {
    const h = q * 4, th = 0.1 + 0.7 * rnd(), birch = rnd() < 0.6 ? 1 : 0, put = putter(th, birch, h), top = [x + (rnd() - 0.5) * h * 0.2, y + (rnd() - 0.5) * h * 0.2, h], path = curve([x, y, -4], [x, y, h * 0.6], top, 4, rnd, 1.5), balls = [];
    tube(wood, path, [2.4, 1.9, 1.4, 1, 0.6], 4, put, { point: true });
    for (let i = 0; i < 9; i++) {
      const k = i / 8, a = i * 2.4, z = lerp(0.42, 0.97, k), from = z < 0.6 ? path[2] : z < 0.85 ? path[3] : path[4], d = unit([Math.cos(a), Math.sin(a), 0.5]), off = h * lerp(0.13, 0, k);
      if (i < 7) twig(add(from, UP, -h * 0.12), d, h * 0.2, 0.8, put);
      balls.push({ c: add([lerp(x, top[0], z), lerp(y, top[1], z), h * z], [d[0], d[1], 0], off), r: h * lerp(0.17, 0.085, k) * (0.9 + 0.2 * rnd()) });
    }
    leaves(balls, [x, y, h * 0.75], h * 0.3, h * 0.3, th, birch ? ART.leaf.lime : ART.leaf.oak, 2);
  });
  want(ART.ferns, ART.fernSize, 1.2, s => s, (x, y, s) => {   // fern vertex: offset 3, normal 3, [foot x, foot y, th] 3, [along, shade, dead-curl] 3
    const n = 9, th = 0.05 + 0.6 * rnd(), a0 = rnd() * TAU;
    for (let i = 0; i < n; i++) {
      const a = a0 + i / n * TAU + rnd() * 0.3, d = [Math.cos(a), Math.sin(a), 0], side = [-d[1], d[0], 0], L = s * (0.85 + 0.4 * rnd()), lift = 0.75 + 0.35 * rnd(), sh = 0.8 + 0.35 * rnd(), seg = 9;
      const at = t => add(mul(d, L * t), [0, 0, 1], L * lift * (1.15 * t - 1.05 * t * t) + 1), v = (p, nn, t, k) => ferns.vert(p, nn, [x, y, th], [t, sh * k, L]);
      for (let j = 0; j < seg; j++) {
        const t0 = (j + 0.6) / seg, w = L * 0.30 * Math.sin(Math.PI * Math.pow(t0, 0.75)) + L * 0.025, p = at(t0), q = at(t0 + 0.105), nn = unit([-d[0] * (1.15 - 2.1 * t0) * lift, -d[1] * (1.15 - 2.1 * t0) * lift, 1]);
        for (const e of [-1, 1]) { const tip = add(add(at(Math.min(1, t0 + 0.09)), side, w * e), [0, 0, 1], -w * 0.25), m = add(mixv(q, tip, 0.45), nn, w * 0.05); const A = v(p, nn, t0, 0.8), B = v(q, nn, t0, 0.8), C = v(tip, unit(add(nn, side, e * 0.35)), t0, 1.1), D = v(m, nn, t0, 1); ferns.tri(A, C, D); ferns.tri(A, D, B); }
        const p1 = at((j + 1) / seg), p0 = at(j / seg), g = 0.012 * L; ferns.quad(v(add(p0, side, g), nn, t0, 0.7), v(add(p0, side, -g), nn, t0, 0.7), v(add(p1, side, -g * 0.7), nn, t0, 0.7), v(add(p1, side, g * 0.7), nn, t0, 0.7));
      }
    }
  });
  let castWood = 0, castFern = 0, castNear = 0, castFar = 0;
  const outside = t => Math.hypot(Math.max(-t.x, 0, t.x - W), Math.max(-t.y, 0, t.y - H)), make = t => { clumps = outside(t) < ART.near ? near : far; t.make(); };
  for (const t of things) t.casts = casts(t.x, t.y, t.h, t.r);
  for (const t of things) if (t.casts) make(t);
  castWood = wood.idx.length; castFern = ferns.idx.length; castNear = near.length / 20; castFar = far.length / 20;
  for (const t of things) if (!t.casts) make(t);

  // ── GPU
  const G = vegGLSL(kit), g = kit.glsl, LO = look.trees.leafOut, T = look.trees.trunk;
  const LIFE = `float lifeAt(float th){ return clamp((uProg*${g(LO.rate)} - th)/${g(LO.span)}, 0.0, 1.0); }\n`;
  const buffers = [], buf = (d, target) => { const b = kit.buffer(d, gl.STATIC_DRAW, target); buffers.push(b); return b; };
  function vao(geo, layoutA, inst, layoutI) {                // inst: a buffer of instances
    const { data, index } = geo.data(), A = attributes(buf(data), layoutA).concat(inst ? attributes(inst, layoutI, 1) : []), v = gl.createVertexArray(), ib = buf(index, gl.ELEMENT_ARRAY_BUFFER);
    gl.bindVertexArray(v); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    for (const a of A) { gl.bindBuffer(gl.ARRAY_BUFFER, a.buffer); gl.enableVertexAttribArray(a.loc); gl.vertexAttribPointer(a.loc, a.size, gl.FLOAT, false, a.stride * 4, a.offset * 4); gl.vertexAttribDivisor(a.loc, a.divisor); }
    gl.bindVertexArray(null);
    return { v, n: index.length, data, index };
  }
  // which stretches of a baked mesh are in view; reach: how far the wind moves it
  const runsOf = (m, touch) => { const { data, index } = m, r = createRuns(index.length / 3, (t, add) => { for (let c = t * 3; c < t * 3 + 3; c++) touch(data, index[c], add); }); m.data = m.index = null; return r; };
  const mWood = vao(wood, [[0, 3], [1, 3], [2, 4], [3, 4]]), mFern = vao(ferns, [[0, 3], [1, 3], [2, 3], [3, 3]]);
  const wind = 6, woodRuns = runsOf(mWood, (d, i, add) => add(d[i * 14], d[i * 14 + 1], d[i * 14 + 2], wind));
  const fernRuns = runsOf(mFern, (d, i, add) => { const o = i * 12; add(d[o + 6], d[o + 7], 0, wind); add(d[o + 6] + d[o], d[o + 7] + d[o + 1], d[o + 2], wind); });   // dead fronds draw in towards the foot
  const leafMesh = (list, which) => {
    const tpl = clump(rnd, ART.leaves[which], ART.leafLength[which]), ball = createGeo(11);
    for (const v of tpl.verts) ball.vert(v.q, v.d, v.n, [v.leaf, v.shade]); const half = [], odd = [], leaf = t => tpl.verts[t[0]].leaf ? t[0] >> 2 : 0;   // every other leaf goes last, and is left out of the shadow pass
    for (const t of tpl.tris) (leaf(t) % 2 ? odd : half).push(t); for (const t of half.concat(odd)) ball.tri(...t);
    
    const inst = new Float32Array(list), all = list.length / 20, seen = kit.buffer(inst, gl.DYNAMIC_DRAW), geo = inst => vao(ball, [[0, 3], [1, 3], [2, 3], [3, 2]], inst, [[4, 4], [5, 4], [6, 4], [7, 4], [8, 4]]); buffers.push(seen);
    let size = 0; for (const v of tpl.verts) size = Math.max(size, len(v.q) + len(v.d));      // reach of a leaf tip, in clump radii
    const every = geo(buf(inst));
    return { half: half.length * 3, v: every.v, n: every.n, tris: ball.tris, all, inst, seen, size, vSeen: geo(seen).v, shown: new Int32Array(all).fill(-1), packed: new Float32Array(list.length), count: 0 };
  };
  // Packs the clumps in view to the front of a second instance buffer, in their old order. Uploads only when the set changes.
  function packVisible(m, f) {
    const { inst, shown } = m; let n = 0, same = true;
    for (let i = 0; i < m.all; i++) {
      const o = i * 20, r = inst[o + 3] * m.size + wind;       // a clump grows from its twig (tip) to its full place (centre)
      if (!boxVisible(f, Math.min(inst[o], inst[o + 4]) - r, Math.min(inst[o + 1], inst[o + 5]) - r, Math.min(inst[o + 2], inst[o + 6]) - r, Math.max(inst[o], inst[o + 4]) + r, Math.max(inst[o + 1], inst[o + 5]) + r, Math.max(inst[o + 2], inst[o + 6]) + r)) continue;
      if (shown[n] !== i) { shown[n] = i; same = false; } n++;
    }
    if (same && n === m.count) return;
    for (let k = 0; k < n; k++) { const o = shown[k] * 20; for (let j = 0; j < 20; j++) m.packed[k * 20 + j] = inst[o + j]; }
    m.count = n; gl.bindBuffer(gl.ARRAY_BUFFER, m.seen); if (n) gl.bufferSubData(gl.ARRAY_BUFFER, 0, m.packed, 0, n * 20);
  }
  const mNear = leafMesh(near, 'near'), mFar = leafMesh(far, 'far');

  const WOOD_VS = `${G.WIND}${LIFE}
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aN; layout(location=2) in vec4 aBark; layout(location=3) in vec4 aInfo;
vec3 place(){ return aPos + (aInfo.y > 1.5 ? vec3(0.0) : wind(aPos.xy, ${g(ART.sway * 0.6)})*aInfo.w*aInfo.w); }
`;
  const woodP = kit.program('forest wood', WOOD_VS + `
out vec3 vW; out vec3 vN; out vec4 vBark; flat out vec3 vInfo; out float vUp;
void main(){ vW = place(); vN = aN; vBark = aBark; vInfo = vec3(lifeAt(aInfo.x), aInfo.y, aInfo.z); vUp = aInfo.w; gl_Position = uVP*vec4(vW, 1.0); }`, `${G.BARK}
in vec3 vW; in vec3 vN; in vec4 vBark; flat in vec3 vInfo; in float vUp; out vec4 o;
void main(){
  vec3 n = normalize(vN), c; float life = vInfo.x, h, mossy;
  vec2 q = vW.xy*0.045 + vW.z*vec2(0.031, -0.027);
  float blot = vnoise(q) *0.6 + vnoise(q*2.7 + 3.0)*0.4;
  if (vInfo.y > 1.5) {                                   // stone
    float f = vnoise(vW.xy*0.35 + vW.z*vec2(0.27, 0.31)); h = blot*2.0 + f*0.5;
    n = bump(n, vW, h*1.6); c = mix(${g(ART.stone.polluted)}, ${g(ART.stone.restored)}, life)*(0.72 + 0.4*blot + 0.16*f);
    c = mix(c, ${g(ART.lichen)}, ${g(ART.lichenAmount)}*life*smoothstep(0.60, 0.68, vnoise(vW.xy*0.13 + vW.z*0.11 + 9.0)));
    mossy = smoothstep(0.35, 0.95, n.z + (blot - 0.5)*1.1);
  } else if (vInfo.y > 0.5) {                            // broken or sawn wood: vBark.y runs 0 at the heart … 1 at the bark
    float ring = 0.5 + 0.5*sin(vBark.y*vBark.z*2.4 + blot*3.0);
    c = mix(${g(ART.splinter.polluted)}, ${g(ART.splinter.restored)}, life)*(0.62 + 0.38*ring)*mix(1.0, 0.6, smoothstep(0.85, 1.0, vBark.y));
    mossy = 0.0;
  } else {
    h = ridges(vBark.x, vBark.y, vBark.z, vW); n = barkNormal(n, vW, h);
    vec3 live = mix(${g(T.restored)}, ${g(ART.birchBark)}*mix(0.35, 1.0, smoothstep(0.25, 0.5, blot)), vInfo.z*smoothstep(0.06, 0.3, vUp));
    c = mix(${g(T.polluted)}, live, life)*barkShade(h);
    vec2 away = -normalize(uSunDir.xy);
    mossy = smoothstep(0.15, 0.9, dot(n.xy, away) + max(n.z, 0.0)*1.3 + (blot - 0.5)*1.4)*(1.0 - smoothstep(0.15, 1.0, vW.z/${g(ART.mossHeight)} + (blot - 0.5)*0.5));
  }
  c = mix(c, ${g(ART.soot)}, ${g(ART.sootAmount)}*(1.0 - life)*smoothstep(0.35, 0.75, blot));
  float fluff = vnoise(vW.xy*0.9 + vW.z*vec2(0.8, 0.7));
  c = mix(c, ${g(ART.moss)}*(0.65 + 0.7*fluff), ${g(ART.mossAmount)}*life*mossy);
  float ao = mix(1.0, vBark.w, max(life, 1.0 - smoothstep(0.0, 14.0, vW.z)));
  o = vec4(applyFog(shade(c*ao, n, sunShadow(vW, normalize(vN))), vW), 1.0);
}`);
  const LEAF_VS = `${G.WIND}${LIFE}
layout(location=0) in vec3 aQ; layout(location=1) in vec3 aD; layout(location=2) in vec3 aN; layout(location=3) in vec2 aLeaf;
layout(location=4) in vec4 iC; layout(location=5) in vec4 iTip; layout(location=6) in vec4 iFresh; layout(location=7) in vec4 iDeep; layout(location=8) in vec4 iVar;
vec3 turn(vec3 p){ float c = cos(iVar.x), s = sin(iVar.x); return vec3(p.x*c - p.y*s, p.x*s + p.y*c, p.z); }
float gLife, gFull;
vec3 place(){                            // buds: small leaves spread along the twigs; later they and the ball inside swell to full size
  gLife = lifeAt(iTip.w); gFull = smoothstep(0.15, 1.0, gLife);
  float bud = smoothstep(0.0, 0.22, gLife);
  float leaf = bud*mix(${g(ART.budSize)}, 1.0, gFull)*step(0.001, gLife), core = mix(0.04, 1.0, smoothstep(0.40, 1.0, gFull))*bud, spread = mix(0.62, 1.0, gFull);
  vec3 p = aQ*(aLeaf.x > 0.5 ? spread : core) + aD*leaf;
  if (gLife <= 0.0) p = vec3(0.0);
  p = turn(p); p.z *= iVar.y;
  vec3 c = mix(iTip.xyz, iC.xyz, gFull);
  return c + p*iC.w + wind(iC.xy + iC.z*0.7, iVar.z);
}
`;
  const leafP = kit.program('forest leaves', LEAF_VS + `
out vec3 vW; out vec3 vN; out vec3 vCol; out vec3 vInfo;
void main(){
  vW = place(); vN = turn(aN); float up = vN.z;
  vCol = mix(iDeep.rgb, iFresh.rgb, smoothstep(-0.7, 0.9, up*0.7 + iVar.w*0.5))*aLeaf.y;
  vCol = mix(${g(ART.leaf.bud)}*aLeaf.y, vCol, smoothstep(0.1, 0.65, gLife));
  vInfo = vec3(up, mix(1.0, iDeep.w, gFull), mix(1.0, iFresh.w, gFull));
  gl_Position = uVP*vec4(vW, 1.0);
}`, `${G.LEAF}
in vec3 vW; in vec3 vN; in vec3 vCol; in vec3 vInfo; out vec4 o;
void main(){ o = vec4(applyFog(foliage(vCol, normalize(vN), vInfo.x, vInfo.y, vInfo.z, vW), vW), 1.0); }`);
  const FERN_VS = `${G.WIND}${LIFE}
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aN; layout(location=2) in vec3 aFoot; layout(location=3) in vec3 aInfo;
vec3 place(){ float l = smoothstep(0.0, 1.0, lifeAt(aFoot.z)); vec3 p = aPos;
  p.xy *= mix(0.62, 1.0, l); p.z = max(0.6, p.z*mix(0.30, 1.0, l));                       // dead fronds lie low
  return vec3(aFoot.xy, 0.0) + p + wind(aFoot.xy + aPos.xy*3.0, 1.3)*aInfo.x*l; }
`;
  const fernP = kit.program('forest ferns', FERN_VS + `
out vec3 vW; out vec3 vN; out vec3 vCol; out float vAo;
void main(){ vW = place(); vN = aN; float l = smoothstep(0.1, 0.9, lifeAt(aFoot.z)); vAo = mix(0.45, 1.0, smoothstep(0.0, 0.5, aInfo.x));
  vCol = mix(${g(ART.fernColor.dead)}, mix(${g(ART.fernColor.live[0])}, ${g(ART.fernColor.live[1])}, aInfo.x), l)*aInfo.y; gl_Position = uVP*vec4(vW, 1.0); }`, `${G.LEAF}
in vec3 vW; in vec3 vN; in vec3 vCol; in float vAo; out vec4 o;
void main(){ o = vec4(applyFog(foliage(vCol, normalize(vN), 0.6, vAo, 1.0, vW), vW), 1.0); }`);
  const depth = (name, vs) => kit.program(name, vs + 'void main(){ gl_Position = uSunVP*vec4(place(), 1.0); }', 'void main(){}');
  const woodD = depth('forest wood shadow', WOOD_VS), leafD = depth('forest leaves shadow', LEAF_VS), fernD = depth('forest ferns shadow', FERN_VS);

  function drawBaked(pw, pf, f, nw, nf) {
    const part = (first, n) => gl.drawElements(gl.TRIANGLES, n * 3, gl.UNSIGNED_INT, first * 12);
    gl.useProgram(pw.p); gl.bindVertexArray(mWood.v); woodRuns(f, part, nw / 3);
    if (nf) { gl.useProgram(pf.p); gl.bindVertexArray(mFern.v); fernRuns(f, part, nf / 3); }
  }
  function drawLeaves(v, indices, n) { if (n) { gl.bindVertexArray(v); gl.drawElementsInstanced(gl.TRIANGLES, indices, gl.UNSIGNED_INT, 0, n); } }
  return {
    stats: { wood: wood.tris, ferns: ferns.tris, near: mNear.all, nearTris: mNear.tris, far: mFar.all, farTris: mFar.tris,
      total: wood.tris + ferns.tris + mNear.all * mNear.tris + mFar.all * mFar.tris, shadow: (castWood + castFern) / 3 + (castNear * mNear.half + castFar * mFar.half) / 3 },
    drawShadow({ prog, frustum }) {
      drawBaked(woodD, fernD, frustum, castWood, castFern); if (!(prog > 0)) return;
      gl.useProgram(leafD.p); drawLeaves(mNear.v, mNear.half, castNear); drawLeaves(mFar.v, mFar.half, castFar);
    },
    drawOpaque({ prog, frustum }) {
      drawBaked(woodP, fernP, frustum, mWood.n, mFern.n); if (!(prog > 0)) return;
      packVisible(mNear, frustum); packVisible(mFar, frustum);
      gl.useProgram(leafP.p); drawLeaves(mNear.vSeen, mNear.n, mNear.count); drawLeaves(mFar.vSeen, kit.quality.farLeaves < 1 ? mFar.half : mFar.n, mFar.count);
    },
    dispose() { for (const m of [mWood, mFern, mNear, mFar]) { gl.deleteVertexArray(m.v); if (m.vSeen) gl.deleteVertexArray(m.vSeen); } for (const b of buffers) gl.deleteBuffer(b); for (const p of [woodP, leafP, fernP, woodD, leafD, fernD]) gl.deleteProgram(p.p); },
  };
}
