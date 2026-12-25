// What the player plants: flower patches, bushes and trees, growing continuously with view.plants.G (0 just planted … 1 mature).
//
// Ten baked meshes (4 flower themes, 3 bushes, 3 trees), each drawn instanced, one draw call per mesh in use. Every vertex is split
// in three, so growth is only arithmetic in the vertex shader:   anchor*stem + limb*open(G)*stem + local*open(G)*own scale
//   anchor: where the piece is attached; limb: from there along its branch or stalk; local: the thickness, leaf, petal or fruit itself.
// `?demoPlants=1` shows a fixed set, whatever the game says; `=2` shows every variety (rows along x) at growth 0, 0.25, 0.5, 0.75, 1.
import { srgb } from '../look.js';
import { TAU, lerp, add, sub, mul, unit, mixv, cross, smooth, sphereDir, frameOf, createGeo, attributes, ico, lumps, clump, curve, tube, vegGLSL } from './_veg.js';

const ART = {
  seed: 511,
  sizeJitter: 0.08,                      // plants of a kind differ this much in size
  soil: srgb('#3a2a1c'), soilLight: srgb('#5d4630'),         // turned earth: damp, dry crumbs
  stake: srgb('#a9834f'), tie: srgb('#8f7a4a'),              // stake wood, string
  view: { reach: [40, 60, 240], middle: [15, 35, 170] },     // per kind, for skipping plants off screen: radius and centre height in cm
  inner: 0.70,                           // ambient left at the bottom of a crown
  petalThrough: 0.30, petalGlow: 0.45,   // sunlight passing through petals and blades: turned away from the sun / seen against it
  fruitGloss: 0.5, fruitGlossPower: 40, fruitSheen: 0.35,    // sun highlight strength and tightness; sky reflection at the edges
  // ── flower patch (cm)
  flower: {
    spread: 19, stems: [11, 12, 14, 11], height: [[13, 9], [10, 9], [15, 10], [13, 10]],   // per theme; [min, random extra]
    startSpread: 0.42, startHeight: 0.40,      // footprint and height at G 0, fraction of mature
    mound: [18, 3.0],                          // radius, height
    lean: 0.45,                                // how far heads tip outwards
    sway: [1.4, 22],                           // most movement, reached at this height
    stem: srgb('#4f7a2c'), leaf: [srgb('#3a6524'), srgb('#7fa845')],       // stalks; leaves from base to tip
    leaves: 40, leafLength: [8, 7], leafWidth: 1.15,                       // leaves at the base: count, length [min, extra], half-width
  },
  // Litter lying in a flower patch: the stems round it bend outwards and lie down, so that it stays in sight.
  press: { full: 1.3, fade: 6, left: 0.14, part: 0.55, soil: 0.75, most: 512, reach: 34 },   // flat out to this many radii; cm over which they rise again; height left; how far they lean out (share of height); share of the soil heap that gives way; pieces handled at once; how near a patch's middle they must be, cm
  // petals: count; radius: of the flower, cm; cup: 0 flat … 1 deep; width: of a petal, fraction of radius; color: [at the heart, at the edge]
  poppy:  { petals: 6, radius: 3.7, cup: 0.55, width: 1.25, color: [srgb('#8e1410'), srgb('#e8392a')], heart: srgb('#1d1518') },
  daisy:  { petals: 10, radius: 3.4, cup: 0.12, width: 0.62, color: [srgb('#e79a12'), srgb('#ffd22e')], heart: srgb('#6b3a14') },
  // whorls: rings of buds up a stalk; buds: per ring; size: cm; color: [bottom, top]
  lavender: { whorls: 8, buds: 5, size: 1.9, color: [srgb('#5b3f9c'), srgb('#a58ae0')] },
  cosmos: { petals: 8, radius: 3.8, cup: 0.22, width: 0.85, color: [srgb('#e06aa0'), srgb('#f7b6d2')], white: [srgb('#efd9e4'), srgb('#fdf6f8')], heart: srgb('#e8b62c') },
  // ── bush
  bush: {
    startHeight: 0.30, startLeaf: 0.17, startWood: 0.35,     // at G 0, fraction of mature
    ring: 5, reach: 17, clump: 17, top: 37,                 // side clumps; their distance out; clump radius; height of the top clump
    leaves: 120, leafLength: [0.32, 0.18], dots: 42,         // per clump, length in clump radii; berries or blossoms per bush
    sway: [1.0, 60], mound: [17, 3.4],                       // most movement, reached at this height; soil radius, height
    stake: [5, 20, 0.7, 9], stakeGone: [0.45, 0.25],         // distance, height, radius, height of the tie; growth by which it has gone, and at which it starts to sink
    // leaves [shaded, sunlit] per variety
    colors: [[srgb('#2f5f28'), srgb('#7cac42')], [srgb('#38672c'), srgb('#93b850')], [srgb('#2a5638'), srgb('#6f9f58')]],
    // red berries / white blossom [petal, heart] / blue berries; sizes in cm
    berry: [srgb('#d3231c'), null, srgb('#3c56b8')], berrySize: 1.5, blossom: [srgb('#fdf7ec'), srgb('#f2c93c')], blossomSize: 3.0,
  },
  // ── tree
  tree: {
    height: 330, height0: 40, height05: 170,                 // cm at G 0 and G 0.5
    fork: 165, trunk: 7.2, flare: 0.28,                      // where the limbs start; trunk radius; extra at the ground (≈ 18 cm wide there)
    startWood: 0.085,                                        // whip thickness at G 0, fraction of mature
    // crown: `ring` outer clumps at `reach`, height `ringZ`, radius `clump`; then the same for the upper ones, plus one on top
    ring: 6, reach: 80, ringZ: 246, clump: 45, upper: 3, upperReach: 38, upperZ: 279, upperClump: 42,
    squash: 0.86, leaves: 185, leafLength: [0.29, 0.15],     // clump height / width; leaves per clump, length in clump radii
    sway: [3, 300], mound: [25, 3],                          // most movement, reached at this height; soil radius, height
    stake: [6.5, 48, 1.25, 25], stakeGone: [0.62, 0.40],     // as for the bush
    whipLeaf: srgb('#4d7a2c'), whipGone: [0.42, 0.16],       // the cherry's first leaves (others use their crown colours); growth by which they have gone, and start to go
    // leaves [shaded, sunlit]
    colors: [[srgb('#2e6023'), srgb('#7cab3c')], [srgb('#ee9fbb'), srgb('#ffecf1')], [srgb('#3f7423'), srgb('#a3c545')]],   // apple, cherry, maple
    // bark, same order
    bark: [srgb('#6b5038'), srgb('#5d483f'), srgb('#7a6650')],
    coreShade: [0.40, 0.72, 0.40],                           // brightness of the crown between its leaves, per colour
    greenInBlossom: 0.14, greenLeaf: srgb('#8fb04a'),        // share of green leaves in the cherry
    // apple: count, radius, colours; cherry: single open flowers: count, radius, [petal, heart]
    fruit: 20, fruitSize: 4.6, fruitColor: [srgb('#c81f17'), srgb('#a8481f')],   // apple: sun side, shade side
    blossoms: 60, blossomSize: 5.5, blossomColor: [srgb('#fff6f8'), srgb('#e2678f')],
    // on the ground under a mature tree: count, how far out, size, colour per variety
    fallen: 22, fallenReach: 105, fallenSize: 1.7, fallenColor: [srgb('#86a03e'), srgb('#e2a3b7'), srgb('#b08f35')],  // petals or leaves on the ground when mature
  },
};
const MAT = { soil: 0, bark: 1, leaf: 2, petal: 3, fruit: 4, wood: 5 };
const FIXED = 0, WOOD = 10, FOLIAGE = 20, STALK = 30;        // which scales a vertex follows (added to MAT)
const ALWAYS = [-2, -1], UP = [0, 0, 1];
const DEMO = [[420, 560, 0, 1, 0.10], [470, 610, 0, 1, 0.35], [600, 380, 1, 1, 0.12], [900, 640, 1, 1, 0.45], [760, 300, 2, 1, 0.15], [1040, 700, 2, 0.5, 0.5], [560, 700, 2, 0.15, 0.8]]   // x, y, kind, growth, seed;

export function createPlants({ gl, look, layout, kit }) {
  const rnd = layout.rng(ART.seed), range = ([a, b]) => a + b * rnd();
  const LAYOUT = [[0, 3], [1, 3], [2, 3], [3, 3], [4, 3], [5, 4], [6, 4]], STRIDE = 23;
  let geo, fine;                                             // fine: triangles left out of the shadow pass
  // anchor, limb, local, normal, colour, [limb opens from, to], [local opens from, to], material + scale class, three free values
  const V = (A, O, R, n, col, o, r, kind, a = 1, b = 0, c = 0) => geo.vert(A, O, R, n, col, o, r, [kind, a, b, c]);

  // ── shared pieces
  function mound([radius, height], ring = 0) {               // low heap of turned earth, its rim just under the ground
    const seg = 20, rows = [[0, 1 - ring * 0.6], [0.35, 0.95 - ring * 0.2], [0.68, 0.72 + ring * 0.3], [0.9, 0.25], [1.02, -0.35]], P = [], s = rnd() * 9;
    for (const [q, h] of rows) for (let i = 0; i < seg; i++) { const a = i / seg * TAU + q, w = 1 + 0.12 * Math.sin(a * 3 + s) * q; P.push([Math.cos(a) * radius * q * w, Math.sin(a) * radius * q * w, height * (h + (h > 0 ? 0.28 * (rnd() - 0.5) : 0))]); }
    const at = P.map(p => V([0, 0, 0], [0, 0, 0], p, unit([p[0] / radius * 0.5, p[1] / radius * 0.5, 1]), mixv(ART.soil, ART.soilLight, rnd() * 0.5), ALWAYS, ALWAYS, MAT.soil + FIXED));
    for (let r = 0; r < rows.length - 1; r++) for (let i = 0; i < seg; i++) { const j = (i + 1) % seg; geo.quad(at[r * seg + i], at[r * seg + j], at[(r + 1) * seg + j], at[(r + 1) * seg + i]); }
  }
  function stake([x, height, r, tieZ], o) {                    // o: window over which it sinks away as the plant can stand by itself
    const A = [x, 0, -5], put = ({ p, c, n, v }) => V(A, sub(c, A), sub(p, c), n, ART.stake, o, ALWAYS, MAT.wood + FIXED, 1, v);
    const cap = q => put({ ...q, v: 0 }); tube(geo, [A, [x, 0, height * 0.5], [x + 0.6, 0, height]], [r, r, r * 0.9], 6, put, { cap });
    if (tieZ) { const pts = []; for (let i = 0; i <= 10; i++) { const a = i / 10 * TAU; pts.push([x / 2 + Math.cos(a) * (x / 2 + r + 0.9), Math.sin(a) * (r + 0.7), tieZ + 0.5 * Math.sin(a * 2)]); }
      const B = [x, 0, tieZ * 0.3]; tube(geo, pts, pts.map(() => 0.42), 4, ({ p, c, n, v }) => V(B, sub(c, B), sub(p, c), n, ART.tie, o, o, MAT.wood + FIXED, 1, v)); }
  }
  // Nothing about the sun is baked: every plant is turned by its own seed, and the shadow map covers the whole clearing.
  // crown = [{ c, r, A }]: leaf clumps on branches that leave the stem at A
  function crown(balls, tplLeaves, leafLength, [deep, fresh], squash, o, odd, coreShade) {
    const top = Math.max(...balls.map(b => b.c[2] + b.r)), low = Math.min(...balls.map(b => b.c[2] - b.r));
    balls.forEach(b => {
      const t = clump(rnd, tplLeaves, leafLength, 1, coreShade), O = sub(b.c, b.A), k0 = 0.92 + 0.16 * rnd(), core = t.verts.findIndex(v => v.leaf), facets = t.tris.findIndex(q => t.verts[q[0]].leaf), leafOdd = {};
      const at = t.verts.map((v, j) => {
        const p = add(v.q, v.d), up = v.n[2], hi = (b.c[2] + p[2] * b.r - low) / (top - low), leaf = v.leaf ? (j - core) >> 2 : -1;
        let col = mixv(deep, fresh, smooth(-0.7, 0.9, up * 0.7 + (hi * 2 - 1) * 0.5));
        if (odd && leaf >= 0) { if (!(leaf in leafOdd)) leafOdd[leaf] = rnd() < ART.tree.greenInBlossom; if (leafOdd[leaf]) col = odd; }
        return V(b.A, O, [p[0] * b.r, p[1] * b.r, p[2] * b.r * squash], v.n, mul(col, v.shade * k0), b.o || o, ALWAYS, MAT.leaf + FOLIAGE, 1, up, lerp(ART.inner, 1, smooth(0, 0.6, hi)));
      });
      t.tris.forEach((q, j) => { const l = j - facets; if (l >= 0 && (l >> 1) % 3 === 0) fine.push(at[q[0]], at[q[1]], at[q[2]]); else geo.tri(at[q[0]], at[q[1]], at[q[2]]); });
    });
  }
  function dots(balls, n, squash, o, r, each) {              // n things on the outside of the crown; each(place, dir)
    for (let i = 0; i < n; i++) {
      const b = balls[i % balls.length]; let d;
      for (let k = 0; k < 30; k++) { d = sphereDir(rnd); const p = add(b.c, [d[0], d[1], d[2] * squash], b.r); if (d[2] > -0.75 && !balls.some(q => q !== b && Math.hypot(...sub(p, q.c)) < q.r * 0.95)) break; }
      each({ A: b.A, O: sub(b.c, b.A), at: [d[0] * b.r, d[1] * b.r, d[2] * b.r * squash], d, o: b.o || o, r });
    }
  }
  function berry({ A, O, at, d, o, r }, size, colors, detail) {
    const s = ico(detail), c = add(at, d, size * 0.45), i0 = s.pos.map(p => V(A, O, add(c, [p[0], p[1], p[2] * 0.94 + 0.12 * (p[0] * p[0] + p[1] * p[1]) - 0.06], size), p, mixv(colors[1], colors[0], smooth(-0.6, 0.5, p[2] * 0.6 + d[2] * 0.4)), o, r, MAT.fruit + FOLIAGE));
    for (const t of s.tri) geo.tri(...t.map(k => i0[k]));
  }
  // an open flower facing `axis`, its heart at `at` (local space)
  function head(A, O, at, axis, o, r, { petals, radius, cup, width }, [inner, outer], heart, kind = FOLIAGE, heartSize = 0.27) {
    const [x, y] = frameOf(axis), turn = rnd() * TAU;
    for (let i = 0; i < petals; i++) {
      const a = turn + i / petals * TAU, d = add(mul(x, Math.cos(a)), y, Math.sin(a)), s = cross(axis, d), L = radius * (0.93 + 0.14 * rnd()), w = radius * width * 0.5, lift = cup * (0.85 + 0.3 * rnd()) + (i % 2) * 0.05, k = 0.92 + 0.16 * rnd();
      const row = (t, ww, rise) => add(add(at, d, L * t), axis, L * lift * rise), n = t => unit(add(axis, d, -lift * 1.4 * t));
      const put = (p, t, c) => V(A, O, p, n(t), mul(c, k), o, r, MAT.petal + kind);
      const b = put(row(0.08, 0, 0), 0.1, inner), m = row(0.55, 0, 0.42), e = row(0.9, 0, 0.92), c1 = mixv(inner, outer, 0.7);
      const m0 = put(add(m, s, -w), 0.5, c1), mm = put(add(m, axis, -L * 0.05), 0.5, mixv(inner, outer, 0.45)), m1 = put(add(m, s, w), 0.5, c1), e0 = put(add(e, s, -w * 0.62), 0.9, outer), e1 = put(add(e, s, w * 0.62), 0.9, outer), tip = put(row(1, 0, 1), 1, outer);
      geo.tri(b, m0, mm); geo.tri(b, mm, m1); geo.quad(m0, e0, tip, mm); geo.quad(mm, tip, e1, m1);
    }
    const s = ico(0), hr = radius * heartSize, i0 = s.pos.map(p => V(A, O, add(add(add(add(at, x, p[0] * hr), y, p[1] * hr), axis, p[2] * hr * 0.6), axis, hr * 0.25), unit(add(add(mul(x, p[0]), y, p[1]), axis, p[2])), mul(heart, 0.75 + 0.35 * (p[2] + 1) / 2), o, r, MAT.petal + kind));
    for (const t of s.tri) geo.tri(...t.map(k => i0[k]));
  }
  function blade(A, dir, L, w, droop, [c0, c1], r, kind = STALK, O = [0, 0, 0], o = ALWAYS) {   // a strap or pointed leaf that arches over
    const side = unit(cross(dir, UP)), rows = 4; let prev = null;
    for (let i = 0; i <= rows; i++) {
      const t = i / rows, p = add(mul(dir, L * t), UP, -L * droop * t * t), ww = w * Math.sin(Math.PI * Math.min(0.97, 0.12 + 0.86 * t)), n = unit(add(cross(side, unit(add(dir, UP, -2 * droop * t))), UP, 0.3)), c = mixv(c0, c1, t);
      if (i === rows) { geo.tri(prev[0], prev[1], V(A, O, p, n, c, o, r, MAT.petal + kind)); break; }
      const now = [V(A, O, add(p, side, ww), n, c, o, r, MAT.petal + kind), V(A, O, add(p, side, -ww), n, mul(c, 0.86), o, r, MAT.petal + kind)];
      if (prev) geo.quad(prev[0], prev[1], now[1], now[0]); prev = now;
    }
  }

  // ── the three kinds
  function flowers(theme) {
    const F = ART.flower, n = F.stems[theme]; mound(F.mound);
    for (let i = 0; i < n; i++) {
      const a = i * 2.39996, d = F.spread * Math.sqrt((i + 0.35) / n) * 0.92, A = [Math.cos(a) * d, Math.sin(a) * d, 0], h = range(F.height[theme]) * lerp(1.1, 0.85, d / F.spread);
      const t0 = i < 3 ? -0.55 : 0.02 + 0.4 * i / n, o = [t0, t0 + 0.55], bloom = [0.30 + 0.35 * i / n, 0.62 + 0.35 * i / n], out = [A[0] / F.spread, A[1] / F.spread, 0];
      const tip = add(add(mul(UP, h), out, h * 0.28), [rnd() - 0.5, rnd() - 0.5, 0], 2), path = curve([0, 0, -1], add(mul(UP, h * 0.55), out, h * 0.02), tip, 4, rnd, 0.15);
      tube(geo, path, path.map(() => 0.34), 3, ({ p, c, n: m }) => V(A, c, sub(p, c), m, F.stem, o, o, MAT.petal + STALK));
      for (let k = 0; k < 2; k++) blade(A, unit([Math.cos(a + 2 + k * 2.6), Math.sin(a + 2 + k * 2.6), 0.7]), h * 0.24, 0.55, 0.35, F.leaf, o, STALK, path[1 + k], o);
      const axis = unit(add(UP, out, F.lean)), calyx = ico(0), c0 = calyx.pos.map(p => V(A, tip, [p[0] * 0.62, p[1] * 0.62, p[2] * 0.9 - 0.3], p, F.stem, o, o, MAT.petal + STALK));
      if (theme !== 2) for (const t of calyx.tri) geo.tri(...t.map(k => c0[k]));
      if (theme === 0) head(A, tip, mul(axis, 0.4), axis, o, bloom, ART.poppy, ART.poppy.color, ART.poppy.heart);
      if (theme === 1) head(A, tip, mul(axis, 0.4), axis, o, bloom, ART.daisy, ART.daisy.color, ART.daisy.heart, FOLIAGE, 0.36);
      if (theme === 3) head(A, tip, mul(axis, 0.4), axis, o, bloom, ART.cosmos, i % 2 ? ART.cosmos.color : ART.cosmos.white, ART.cosmos.heart, FOLIAGE, 0.22);
      if (theme === 2) {
        const L = ART.lavender;
        for (let j = 0; j < L.whorls; j++) {
          const t = j / (L.whorls - 1), O = add(mixv(path[2], tip, 0.12 + 0.88 * t), UP, t * 1.2), s = L.size * lerp(1.1, 0.6, t);
          for (let k = 0; k < L.buds; k++) {
            const b = (k + (j % 2) * 0.5) / L.buds * TAU, d1 = unit([Math.cos(b), Math.sin(b), 0.85]), side = [-Math.sin(b), Math.cos(b), 0], c = mixv(L.color[0], L.color[1], 0.25 + 0.5 * t + 0.35 * rnd() - 0.1);
            const p = [[0, 0, 0], add(mul(d1, s * 0.55), side, s * 0.4), mul(d1, s), add(mul(d1, s * 0.55), side, -s * 0.4)].map((q, m) => V(A, O, q, unit([d1[0], d1[1], 0.35]), mul(c, m === 2 ? 1.15 : 0.85), o, bloom, MAT.petal + FOLIAGE)); geo.quad(...p);
          }
        }
      }
    }
    for (let i = 0; i < F.leaves; i++) { const a = i * 2.4 + 1, d = F.spread * 0.75 * Math.sqrt(rnd()), t0 = i < 4 ? -0.6 : i / F.leaves * 0.4; blade([Math.cos(a) * d, Math.sin(a) * d, 0.5], unit([Math.cos(a), Math.sin(a), 0.9 + 0.8 * rnd()]), range(F.leafLength), theme === 2 ? 0.45 : F.leafWidth, 0.5, F.leaf, [t0, t0 + 0.6]); }
  }
  function bush(kind) {
    const B = ART.bush, balls = [{ c: [0, 0, B.top], r: B.clump * 1.02, A: [0, 0, 0], o: ALWAYS }], open = [-0.3, 0.55]; mound(B.mound);
    for (let i = 0; i < B.ring; i++) { const a = i / B.ring * TAU + rnd() * 0.4; balls.push({ c: [Math.cos(a) * B.reach, Math.sin(a) * B.reach, 23 + 4 * rnd()], r: B.clump * (0.92 + 0.14 * rnd()), A: [Math.cos(a) * 1.5, Math.sin(a) * 1.5, 0] }); }
    for (const b of balls) tube(geo, curve([0, 0, -3], add(mul(b.c, 0.4), UP, 4), add(b.c, UP, -2), 4, rnd, 0.7), [1.7, 1.5, 1.2, 0.9, 0.6], 5, ({ p, c, n, u, v }) => V(b.A, sub(c, b.A), sub(p, c), n, ART.tree.bark[0], b.o || open, ALWAYS, MAT.bark + WOOD, 1.8, u, v));
    crown(balls, B.leaves, B.leafLength, B.colors[kind], 0.95, open);
    dots(balls, B.dots, 0.95, open, [0.5, 0.92], q => { if (B.berry[kind]) berry(q, B.berrySize * (0.85 + 0.3 * rnd()), [B.berry[kind], mul(B.berry[kind], 0.55)], 0);
      else head(q.A, q.O, add(q.at, q.d, 1.6), unit(add(q.d, UP, 0.3)), q.o, q.r, { petals: 5, radius: B.blossomSize, cup: 0.2, width: 1.0 }, [mul(B.blossom[0], 0.85), B.blossom[0]], B.blossom[1]); });
    stake(B.stake, B.stakeGone);
  }
  function tree(kind) {
    const T = ART.tree, H = T.height, bend = [Math.cos(kind * 2 + 1), Math.sin(kind * 2 + 1), 0], axis = z => add([0, 0, z], bend, 8 * Math.sin(z / T.fork * 2.4) * Math.pow(Math.min(1, Math.max(0, z) / T.fork), 1.5)), open = [-0.25, 0.55]; mound(T.mound, 1);
    const wood = ({ p, c, n, u, v, r }) => V(c, [0, 0, 0], sub(p, c), n, T.bark[kind], ALWAYS, ALWAYS, MAT.bark + WOOD, r, u, v);
    const zs = [-8, 0, 8, 24, 70, 118, T.fork, 205, 250, 282], g = [1.5, 1 + T.flare, 1.12, 1, 0.86, 0.76, 0.68, 0.46, 0.26, 0.12];
    const ra = rnd() * TAU; tube(geo, zs.map(axis), g.map(k => k * T.trunk), 12, wood, { lobes: (i, a) => 1 + (i < 3 ? 0.10 : 0.03) * Math.cos(a * 5 + ra) });
    const balls = [];
    for (let i = 0; i < T.ring; i++) { const a = (i + 0.3 * (rnd() - 0.5)) / T.ring * TAU; balls.push({ c: [Math.cos(a) * T.reach, Math.sin(a) * T.reach, T.ringZ + 6 * rnd()], r: T.clump * (0.92 + 0.12 * rnd()), A: axis(lerp(T.fork * 0.93, T.fork * 1.1, rnd())) }); }
    for (let i = 0; i < T.upper; i++) { const a = (i + 0.5) / T.upper * TAU; balls.push({ c: [Math.cos(a) * T.upperReach, Math.sin(a) * T.upperReach, T.upperZ + 5 * rnd()], r: T.upperClump, A: axis(205) }); }
    balls.push({ c: axis(288), r: T.upperClump * 0.92, A: axis(270) });
    for (const b of balls) {
      const thick = b.A[2] > 200 ? 2.2 : 3.6, put = ({ p, c, n, u, v, r }) => V(b.A, sub(c, b.A), sub(p, c), n, T.bark[kind], open, open, MAT.bark + WOOD, r, u, v), out = sub(b.c, b.A), e = add(b.c, UP, -b.r * 0.15);
      tube(geo, curve(b.A, add(add(b.A, out, 0.5), [out[0], out[1], 0], 0.16), e, 5, rnd, 1.6), [1, 0.85, 0.7, 0.55, 0.42, 0.25].map(k => k * thick), 6, put);
      for (let k = 0; k < 3; k++) { const s = add(b.A, out, 0.62 + 0.12 * k), d = unit(add(unit(out), sphereDir(rnd), 0.9)); tube(geo, [s, add(s, d, b.r * 0.4), add(add(s, d, b.r * 0.75), UP, 3)], [thick * 0.3, thick * 0.2, thick * 0.1], 4, put, { point: true }); }
    }
    crown(balls, T.leaves, T.leafLength, T.colors[kind], T.squash, open, kind === 1 ? T.greenLeaf : null, T.coreShade[kind]);
    if (kind === 0) dots(balls, T.fruit, T.squash, open, [0.6, 0.97], q => berry({ ...q, at: mul(q.at, 0.88) }, T.fruitSize * (0.88 + 0.24 * rnd()), T.fruitColor, 1));
    if (kind === 1) dots(balls, T.blossoms, T.squash, open, [0.35, 0.85], q => head(q.A, q.O, add(q.at, q.d, 3.5), unit(add(q.d, sphereDir(rnd), 0.3)), q.o, q.r, { petals: 5, radius: T.blossomSize, cup: 0.25, width: 1.05 }, [T.blossomColor[1], T.blossomColor[0]], T.blossomColor[1], FOLIAGE, 0.16));
    // the whip's own four leaves; they give way to the crown
    for (let i = 0; i < 5; i++) { const a = i * 2.4, z = [150, 195, 236, 268, 282][i]; blade(axis(z), i === 4 ? unit([0.3, 0.2, 1]) : unit([Math.cos(a), Math.sin(a), 0.7]), 8.5, 1.9, 0.35, kind === 1 ? [T.whipLeaf, T.greenLeaf] : T.colors[kind], T.whipGone); }
    stake(T.stake, T.stakeGone);
    for (let i = 0; i < T.fallen; i++) { const a = i * 2.4 + rnd(), d = lerp(28, T.fallenReach, rnd()), A = [Math.cos(a) * d, Math.sin(a) * d, 0.9], t = rnd() * TAU, x = [Math.cos(t), Math.sin(t), 0.12], y = [-Math.sin(t) * 0.6, Math.cos(t) * 0.6, 0], s = T.fallenSize * (0.8 + 0.4 * rnd()), c = mul(T.fallenColor[kind], 0.8 + 0.4 * rnd()), t0 = 0.72 + 0.2 * rnd();
      geo.quad(...[mul(x, -s), mul(y, s), mul(x, s), mul(y, -s)].map(p => V(A, [0, 0, 0], p, UP, c, ALWAYS, [t0, t0 + 0.08], MAT.petal + FIXED))); }
  }

  // ── bake
  const buffers = [], buf = (d, target) => { const b = kit.buffer(d, gl.STATIC_DRAW, target); buffers.push(b); return b; }, instB = gl.createBuffer(); buffers.push(instB);
  const bake = (kind, make, i) => {
    geo = createGeo(STRIDE); fine = []; make(i); const coarse = geo.idx.length; for (const k of fine) geo.idx.push(k);
    const { data, index } = geo.data(), vao = gl.createVertexArray(), A = attributes(buf(data), LAYOUT), ib = buf(index, gl.ELEMENT_ARRAY_BUFFER);
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    for (const a of A) { gl.bindBuffer(gl.ARRAY_BUFFER, a.buffer); gl.enableVertexAttribArray(a.loc); gl.vertexAttribPointer(a.loc, a.size, gl.FLOAT, false, a.stride * 4, a.offset * 4); }
    for (const l of [7, 8]) { gl.enableVertexAttribArray(l); gl.vertexAttribDivisor(l, 1); }
    gl.bindVertexArray(null);
    return { kind, vao, all: index.length, coarse, first: 0, seen: 0, n: 0 };
  };
  const meshes = [...[0, 1, 2, 3].map(i => bake(0, flowers, i)), ...[0, 1, 2].map(i => bake(1, bush, i)), ...[0, 1, 2].map(i => bake(2, tree, i))];
  const firstOf = [0, 4, 7], variants = [4, 3, 3], sway = [ART.flower.sway, ART.bush.sway, ART.tree.sway], { reach, middle } = ART.view;

  // ── GPU
  const G = vegGLSL(kit), g = kit.glsl;
  const VS = `${G.WIND}
layout(location=0) in vec3 aA; layout(location=1) in vec3 aO; layout(location=2) in vec3 aR; layout(location=3) in vec3 aN; layout(location=4) in vec3 aCol;
layout(location=5) in vec4 aOpen; layout(location=6) in vec4 aMat; layout(location=7) in vec4 iAt; layout(location=8) in vec4 iScale;   // x, y, growth, seed; scales: anchor, limb, wood, foliage
uniform vec2 uSway; uniform sampler2D uLitter; uniform float uPatch;    // the litter lying in flower patches: x, y, radius. uPatch 1: flower patches, whose iScale.z is first piece*64 + pieces
vec3 part(vec3 p, vec2 foot){            // stems (or soil) standing at foot make room for litter
  int code = int(iScale.z + 0.5), n = code & 63, at = code >> 6; float press = 0.0; vec2 away = vec2(0.0);
  for (int i = 0; i < n; i++) {
    vec3 q = texelFetch(uLitter, ivec2(at + i, 0), 0).xyz; vec2 v = foot - q.xy; float d = length(v), full = q.z*${g(ART.press.full)};
    float k = 1.0 - smoothstep(full, full + ${g(ART.press.fade)}, d); if (k > press) { press = k; away = v/max(d, 0.1); }
  }
  if (aMat.x < 10.0) { p.z *= 1.0 - ${g(ART.press.soil)}*press; return p; }
  p.xy += away*(max(p.z, 0.0)*press*${g(ART.press.part)}); p.z *= mix(1.0, ${g(ART.press.left)}, press); return p;
}
float opened(vec2 w){ float k = clamp((iAt.z - w.x)/(w.y - w.x), 0.0, 1.0); return k*k*(3.0 - 2.0*k); }
vec3 turn(vec3 p){ float a = iAt.w*47.0, c = cos(a), s = sin(a); return vec3(p.x*c - p.y*s, p.x*s + p.y*c, p.z); }
vec3 place(){
  float cls = floor(aMat.x*0.1 + 0.01);
  vec3 s = cls < 0.5 ? vec3(1.0) : vec3(iScale.xy, cls < 1.5 ? iScale.z : cls < 2.5 ? iScale.w : 1.0);
  vec3 p = turn(aA*s.x + aO*(opened(aOpen.xy)*s.y) + aR*(opened(aOpen.zw)*s.z)) + vec3(iAt.xy, 0.0);
  if (uPatch > 0.5 && iScale.z > 0.5) p = part(p, cls < 0.5 ? p.xy : turn(aA*s.x).xy + iAt.xy);
  float h = clamp(p.z/uSway.y, 0.0, 1.0);
  return cls < 0.5 ? p : p + wind(iAt.xy + aA.xy*4.0 + aO.xy*1.5, uSway.x)*h*sqrt(h);
}
`;
  const color = kit.program('plants', VS + `
out vec3 vW; out vec3 vN; out vec3 vCol; flat out float vMat; flat out float vThick; out vec3 vInfo;
void main(){ vW = place(); vN = turn(aN); vCol = aCol; vMat = mod(aMat.x, 10.0); vThick = iScale.z; vInfo = aMat.yzw; gl_Position = uVP*vec4(vW, 1.0); }`, `${G.LEAF}${G.BARK}
in vec3 vW; in vec3 vN; in vec3 vCol; flat in float vMat; flat in float vThick; in vec3 vInfo; out vec4 o;
void main(){
  vec3 n = normalize(vN), c, ray = normalize(vW - uEye);
  if (vMat < 0.5) {                                      // turned soil: crumbs
    float f = vnoise(vW.xy*0.42)*0.65 + vnoise(vW.xy*1.1 + 5.0)*0.35; n = bump(n, vW, f*0.9*clamp(1.4 - length(fwidth(vW)), 0.0, 1.0));
    c = lit(vCol*(0.45 + 0.9*f), n, vW);
  } else if (vMat < 1.5) {                               // bark: vInfo = radius, around, along
    float h = ridges(vInfo.y, vInfo.z, vInfo.x, vW); vec3 m = barkNormal(n, vW, h*0.8*vThick);
    c = shade(vCol*mix(1.0, barkShade(h), smoothstep(0.1, 0.5, vThick))*(0.8 + 0.4*vnoise(vW.xy*0.1 + vW.z*0.06)), m, sunShadow(vW, n));
  } else if (vMat < 2.5) {
    c = foliage(vCol, n, vInfo.y, vInfo.z, vInfo.x, vW);
  } else if (vMat < 3.5) {                               // petals and blades: thin, lit from both sides
    if (dot(n, ray) > 0.0 && n.z < 0.6) n = -n;
    float sh = sunShadow(vW + uSunDir*1.2, n), d = dot(n, uSunDir);
    c = shade(vCol, n, sh) + vCol*uSunColor*sh*(${g(ART.petalThrough)}*max(-d, 0.0) + ${g(ART.petalGlow)}*pow(max(dot(ray, uSunDir), 0.0), 3.0));
  } else if (vMat < 4.5) {                               // fruit: waxy
    float sh = sunShadow(vW + uSunDir*3.0, n); vec3 r = reflect(ray, n);
    c = shade(vCol, n, sh) + uSunColor*sh*${g(ART.fruitGloss)}*pow(max(dot(r, uSunDir), 0.0), ${g(ART.fruitGlossPower)}) + hemisphere(r)*(0.04 + ${g(ART.fruitSheen)}*pow(1.0 - max(-dot(ray, n), 0.0), 4.0));
  } else c = lit(vCol*(0.75 + 0.35*vnoise(vec2(vW.x*1.7 + vW.y*1.3, vW.z*0.12))), n, vW);
  o = vec4(applyFog(c, vW), 1.0);
}`);
  const depth = kit.program('plants shadow', VS + 'void main(){ gl_Position = uSunVP*vec4(place(), 1.0); }', 'void main(){}');

  // litter lying in flower patches, one texel a piece
  const Pr = ART.press, near = new Float32Array(Pr.most * 4), litterTex = gl.createTexture(); let litter = null, listed0 = 0;
  gl.bindTexture(gl.TEXTURE_2D, litterTex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, Pr.most, 1);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  function gather(x, y) {                // the pieces in the patch at x, y, as first*64 + how many
    if (!litter) return 0;
    const { X, Y, R, N } = litter, from = listed0, r = Pr.reach;
    for (let i = 0; i < N && listed0 < Pr.most && listed0 - from < 63; i++) {
      const a = X[i] - x, b = Y[i] - y; if (a > r || a < -r || b > r || b < -r || a * a + b * b > r * r) continue;
      const o = listed0++ * 4; near[o] = X[i]; near[o + 1] = Y[i]; near[o + 2] = R[i];
    }
    return listed0 > from ? from * 64 + listed0 - from : 0;
  }
  let source = null, data = new Float32Array(0), total = 0;
  const which = new URLSearchParams(globalThis.location ? location.search : '').get('demoPlants'), all = [];
  if (which === '2') for (let s = 0; s < 10; s++) for (let q = 0; q < 5; q++) { const k = s < 4 ? 0 : s < 7 ? 1 : 2; all.push([[300, 330, 330][k] + q * [55, 90, 270][k], [500 + s * 60, 450 - (s - 4) * 90, 100 + (s - 7) * 400][k], k, q / 4, [(s + 0.5) / 4, (s - 3.5) / 3, (s - 6.5) / 3][k]]); }
  const listed = l => ({ n: l.length, X: l.map(d => d[0]), Y: l.map(d => d[1]), K: l.map(d => d[2]), G: l.map(d => d[3]), S: l.map(d => d[4]) });
  const demo = which === '2' ? listed(all) : which === '1' && listed(DEMO);
  const T = ART.tree, h0 = T.height0 / T.height, h1 = T.height05 / T.height, qb = 4 * h1 - 3 * h0 - 1, qa = 1 - h0 - qb;   // height through G 0, 0.5, 1
  function scales(k, G, at) {
    if (k === 0) { const F = ART.flower; data[at] = lerp(F.startSpread, 1, G); data[at + 1] = lerp(F.startHeight, 1, G); data[at + 2] = 0; data[at + 3] = lerp(0.6, 1, G); }
    else if (k === 1) { const B = ART.bush; data[at] = data[at + 1] = lerp(B.startHeight, 1, G); data[at + 2] = lerp(B.startWood, 1, G); data[at + 3] = lerp(B.startLeaf, 1, G); }
    else { data[at] = data[at + 1] = h0 + qb * G + qa * G * G; data[at + 2] = lerp(T.startWood, 1, Math.pow(G, 1.15)); data[at + 3] = Math.pow(Math.max(0, (G - 0.03) / 0.97), 0.85); }
  }
  function sort(frame) {                 // group by mesh, those in view first (the shadow pass draws them all), and upload
    const P = source, tanV = Math.tan(frame.fov / 2), side = Math.hypot(1, tanV * frame.aspect), { eye, camFwd: f, camRight: r } = frame;
    if (data.length < P.n * 8) data = new Float32Array(Math.max(200, P.n) * 8);
    let at = 0; listed0 = 0;
    for (let m = 0; m < meshes.length; m++) {
      const M = meshes[m]; M.first = at;
      for (let pass = 0; pass < 2; pass++) {
        for (let i = 0; i < P.n; i++) {
          const k = P.K[i], S = P.S[i]; if (firstOf[k] + Math.min(variants[k] - 1, Math.floor(S * variants[k])) !== m) continue;
          const dx = P.X[i] - eye[0], dy = P.Y[i] - eye[1], dz = middle[k] - eye[2], z = dx * f[0] + dy * f[1] + dz * f[2], x = Math.abs(dx * r[0] + dy * r[1]);
          if ((z > -reach[k] && x - Math.max(0, z) * tanV * frame.aspect < reach[k] * side) === (pass === 1)) continue;
          const o = at++ * 8, G = Math.min(1, Math.max(0, P.G[i])), j = 1 + ART.sizeJitter * (((S * 91.7) % 1) * 2 - 1);
          data[o] = P.X[i]; data[o + 1] = P.Y[i]; data[o + 2] = G; data[o + 3] = S; scales(k, G, o + 4); for (let q = 4; q < 8; q++) data[o + q] *= j; if (k === 0) data[o + 6] = gather(P.X[i], P.Y[i]);
        }
        if (pass === 0) M.seen = at - M.first;
      }
      M.n = at - M.first;
    }
    total = at;
    gl.bindBuffer(gl.ARRAY_BUFFER, instB); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW, 0, total * 8);
    if (listed0) { gl.bindTexture(gl.TEXTURE_2D, litterTex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, listed0, 1, gl.RGBA, gl.FLOAT, near); }
  }
  function draw(prog, shadow) {
    gl.useProgram(prog.p); gl.bindTexture(gl.TEXTURE_2D, litterTex); gl.uniform1i(prog.u.uLitter, 0);
    for (const M of meshes) {
      const n = shadow ? M.n : M.seen; if (!n) continue;
      gl.uniform1f(prog.u.uPatch, M.kind === 0 ? 1 : 0); gl.uniform2f(prog.u.uSway, sway[M.kind][0], sway[M.kind][1]);
      gl.bindVertexArray(M.vao); gl.bindBuffer(gl.ARRAY_BUFFER, instB);
      gl.vertexAttribPointer(7, 4, gl.FLOAT, false, 32, M.first * 32); gl.vertexAttribPointer(8, 4, gl.FLOAT, false, 32, M.first * 32 + 16);
      gl.drawElementsInstanced(gl.TRIANGLES, shadow ? M.coarse : M.all, gl.UNSIGNED_INT, 0, n);
    }
  }
  return {
    stats: { meshes: meshes.map(M => `kind ${M.kind}: ${M.all / 3} tris, ${M.coarse / 3} in the shadow pass`) },
    update(view) { litter = view; source = demo || view.plants || null; total = 0; },
    drawShadow(frame) { if (!source || !source.n) return; sort(frame); draw(depth, true); },   // the shadow pass always comes first
    drawOpaque() { if (total) draw(color, false); },
    dispose() { gl.deleteTexture(litterTex); for (const M of meshes) gl.deleteVertexArray(M.vao); for (const b of buffers) gl.deleteBuffer(b); gl.deleteProgram(color.p); gl.deleteProgram(depth.p); },
  };
}
