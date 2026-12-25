// Landmarks: what makes the later levels places of their own. Level 2: a watermill, footbridge, willows and an outfall. Level 3: rock faces with
// a waterfall, a derrick, a rail spur and boulders. All of it stands outside the fence. Level 1 has none, and builds nothing.
// Helpers: _landmarks_kit.js (geometry, shaders), _landmarks_creek.js, _landmarks_quarry.js (what stands where).
import { srgb } from '../look.js';
import { LEVEL } from '../levels.js';
import { createBuilder, createGrowth } from './fence.js';
import { createFacets, createWater, createHanging, createPlanter, createPrograms, noiseBlock, place, seen, ALL } from './_landmarks_kit.js';
import { buildCreek } from './_landmarks_creek.js';
import { buildQuarry } from './_landmarks_quarry.js';

const D = Math.PI / 180;
const ART = {
  seed: 2207,
  detailFrom: 0.7,                       // kit.quality.floraDensity below which flowers and every other ledge tuft are left out
  // ───────────── surfaces ─────────────
  rock: {                                // [dark … light], polluted → restored
    dark:  { polluted: srgb(0.25, 0.165, 0.13), restored: srgb(0.43, 0.38, 0.31) },
    light: { polluted: srgb(0.50, 0.345, 0.265), restored: srgb(0.80, 0.735, 0.60) },
    band:  { polluted: srgb(0.32, 0.17, 0.115), restored: srgb(0.60, 0.42, 0.28) }, bandAmount: 0.75, bedShade: 0.30,       // beds of darker stone; the shadow line of others
    dip: [0.035, -0.02], wander: 34, bands: [0.021, 0.043],            // tilt of the beds (cm per cm); how far they wave (cm); beds per cm, two sizes
    dust: srgb(0.60, 0.42, 0.32), dustAmount: 0.55,                     // on ledges, polluted
    fine: [500, 1800], sunInCracks: 0.35,                               // cm over which the fine grain fades out; sun left in the darkest joints
    grass: { from: 0.34, full: 0.86, color: [srgb(0.17, 0.32, 0.09), srgb(0.44, 0.60, 0.19)] },    // prog
  },
  creekRock: {                           // what differs in Creek Bend: grey river stone
    dark: { polluted: srgb(0.17, 0.175, 0.16), restored: srgb(0.36, 0.35, 0.32) }, light: { polluted: srgb(0.36, 0.37, 0.33), restored: srgb(0.66, 0.64, 0.57) }, band: { polluted: srgb(0.22, 0.22, 0.20), restored: srgb(0.45, 0.42, 0.37) }, dust: srgb(0.36, 0.36, 0.30),
  },
  wood: {                                // as in fence.js
    polluted: [srgb(0.25, 0.25, 0.25), srgb(0.48, 0.475, 0.455)], restored: [srgb(0.40, 0.255, 0.13), srgb(0.74, 0.53, 0.31)], tint: 0.22, ringScale: 5.2,
    knot: srgb(0.17, 0.10, 0.06), crack: srgb(0.07, 0.055, 0.045), soot: srgb(0.075, 0.07, 0.065), sootAmount: 0.85,
  },
  moss: { color: [srgb(0.16, 0.245, 0.08), srgb(0.36, 0.45, 0.16)], from: 0.30, full: 1.0, amount: 0.43 },
  iron: [srgb(0.15, 0.13, 0.12), srgb(0.29, 0.175, 0.11)], rope: srgb(0.52, 0.42, 0.27),
  mud: { polluted: srgb(0.24, 0.20, 0.15), restored: srgb(0.36, 0.29, 0.19) },
  masonry: { dark: { polluted: srgb(0.21, 0.21, 0.19), restored: srgb(0.41, 0.38, 0.34) }, light: { polluted: srgb(0.41, 0.41, 0.37), restored: srgb(0.73, 0.68, 0.59) } },
  paint: [srgb(0.17, 0.33, 0.33), srgb(0.66, 0.42, 0.13), srgb(0.55, 0.20, 0.13), srgb(0.36, 0.35, 0.34)],                  // outfall and lying cart; standing cart and hook block; derrick; bare iron
  rust: [srgb(0.17, 0.085, 0.055), srgb(0.46, 0.235, 0.11)], rustAmount: { polluted: 0.66, restored: 0.50 },
  bark: { polluted: [srgb(0.16, 0.14, 0.12), srgb(0.35, 0.31, 0.26)], restored: [srgb(0.24, 0.18, 0.12), srgb(0.53, 0.43, 0.30)] },
  soil: srgb(0.13, 0.09, 0.06),
  window: { color: srgb(1.0, 0.66, 0.28), power: 2.6, from: 0.68, full: 0.90 },      // lamplight; prog
  water: {
    from: 0.26, full: 0.70, fallFrom: 0.36, fallFull: 0.85,             // prog: streams fill; the waterfall comes
    murky: srgb(0.22, 0.19, 0.12), clear: srgb(0.10, 0.27, 0.30), alpha: 0.80, ripple: 0.10, glint: 3.0, foam: 0.35,
    fall: [srgb(0.50, 0.68, 0.78), srgb(0.95, 0.98, 1.0)], fallSun: 0.30, mist: 0.17,
    sludge: srgb(0.10, 0.085, 0.03), sludgeGone: [0.18, 0.55], drips: [0.48, 0.72],
  },
  hanging: { speed: 0.9, sway: 11, glow: 0.45, dead: srgb(0.27, 0.24, 0.19) },       // willow whips and creepers: rad/s; cm at the tip; light through the leaves; bare twigs
  growth: {
    grass: [0.30, 0.45], ivy: 0.38, ivySpan: 0.34, flowers: 0.66, birds: 0.80,                                                  // prog at which each begins
    grassColor: [srgb(0.17, 0.33, 0.08), srgb(0.46, 0.63, 0.18)], ivyColor: [srgb(0.12, 0.31, 0.09), srgb(0.38, 0.58, 0.17)], stem: srgb(0.22, 0.20, 0.08),
    petals: [srgb(0.93, 0.36, 0.52), srgb(0.98, 0.80, 0.22), srgb(0.95, 0.93, 0.88), srgb(0.55, 0.42, 0.86)], heart: srgb(0.85, 0.55, 0.10),
  },
  birds: [
    { size: 12, body: srgb(0.35, 0.26, 0.18), breast: srgb(0.85, 0.34, 0.12), head: srgb(0.36, 0.27, 0.19), beak: srgb(0.16, 0.13, 0.10) },
    { size: 12, body: srgb(0.18, 0.40, 0.62), breast: srgb(0.95, 0.80, 0.25), head: srgb(0.16, 0.34, 0.60), beak: srgb(0.16, 0.13, 0.10) },
  ],
  mendSpan: 0.10,                        // prog a missing board, shingle or paddle takes to come back

  // ───────────── Level 2. World 2200 × 1400; the creek leaves the field at its far left corner ─────────────
  creek: { path: [[2219, 1336], [2268, 1345], [2340, 1375], [2408, 1435], [2452, 1510], [2474, 1580], [2472, 1640], [2464, 1710], [2452, 1790], [2425, 1890], [2372, 2000], [2345, 2130], [2370, 2290], [2430, 2450]],
    half: 38, bank: 34, bed: 17, level: 26, crest: 34, low: 0.3, stones: 0.34, tufts: 0.7 },       // cm: half width of the water, width of a bank, heights above the ground (it runs in a raised leat, clear of the meadow grass), share of them left at its ends; shares per 24 cm and side
  mill: {
    at: [2650, 1640], yaw: 0.05, w: 128, d: 118,                        // half sizes; the wheel hangs on the −x wall
    stone: 195, eave: 375, ridge: 530, course: 27, block: [30, 26], jetty: 7, over: 24, board: 15.4,
    door: { x: -58, w: 82, h: 172 }, window: { x: 47, z: 290, w: 62, h: 66 }, gableWindow: { z: 424, w: 46, h: 46 }, hoist: 78,
    tint: { wall: 0.1, roof: -0.55 },
    gone: { front: [2, 6, 7, 15], gable: [3, 12], from: 0.34, step: 0.07 },            // boards that have fallen off, by number; when they come back
    hole: { x: 24, k: 0.42, rx: 62, rk: 50, groups: 4, from: 0.36, step: 0.07 },       // in the roof: centre along the ridge, down the slope (share), half sizes
    fallen: [[-20, -152, 0.5], [84, -148, -0.35]],                                     // boards on the ground: x, y, yaw
    ivy: [{ side: 'y', u: 108, stems: 5, gap: 13, h: 330, size: 9 }, { side: 'y', u: -118, stems: 3, gap: 10, h: 180, size: 8 }, { side: 'x', u: 92, stems: 4, gap: 12, h: 370, size: 9 }],
    wheel: { r: 160, width: 58, out: 48, z: 178, paddles: 16, missing: [[1, 2, 3], [7], [11, 12]], from: 0.32, rest: 0.13,        // missing sections and when the first comes back; angle at rest
      sag: 6, tilt: -0.075, sound: [0.30, 0.50], runs: [0.5, 0.95], rpm: 5, drips: 26 },   // cm and radians it hangs askew when broken; prog: straightens, turns
  },
  bridge: { from: [2262, 1268], to: [2262, 1424], width: 62, z: 26, rise: 26, rail: 88, gone: [3, 7, 8], mend: 0.38 },           // cm; missing planks by number
  willow: {
    at: [[2482, 1306, 0.82, 0.08], [2352, 1836, 1.0, 0.10], [2543, 1893, 1.12, -0.06], [2478, 2030, 0.92, 0.12], [2292, 2052, 1.05, -0.12], [2452, 2170, 1.0, 0.05], [2268, 2240, 0.95, 0.08]],     // x, y, size, lean
    height: 190, girth: 16, head: 26, whips: 60, reach: [62, 50], rise: [46, 74], clear: 34, width: 1.1, leaf: 23, gap: 13.5, from: 0.34, span: 0.42, bare: 0.24,       // cm; prog; length of the bare twigs
    stem: srgb(0.42, 0.42, 0.14), colors: [srgb(0.33, 0.50, 0.16), srgb(0.66, 0.76, 0.32)],
  },
  outfall: { at: [62, -92], r: 31, z: 104, out: 44, wall: 150, height: 158, thick: 34, pool: 25, back: [[60, -190, 98], [55, -262, 84], [51, -302, 44], [50, -318, -34]] },

  // ───────────── Level 3. World 2600 × 1800; rock behind the far end and the far left side ─────────────
  cliff: {
    runs: (W, H) => [                                                  // at: start of the foot line; into: away from the clearing; taper: cm over which it rises from its ends
      { at: [1420, H + 735], along: [1, 0, 0], into: [0, 1, 0], length: 2620, taper: [900, 1] },
      { at: [W + 650, H + 1240], along: [0, -1, 0], into: [1, 0, 0], length: 3280, taper: [1, 1000], cleft: 1740 },
    ],
    heights: [285, 590, 900], uneven: 95, steps: [0, 180, 390], wander: 70, back: 200, backSlope: 0.3, buttress: { share: 0.3, out: 95 },                                             // of the terraces; how much they vary; where each begins, cm inwards
    column: [130, 190], split: 210, course: [105, 130], rough: 24, batter: 12, chamfer: 26, bulge: 22, skew: 62, lean: 22, perched: 0.35, ends: 9,
    cleft: { width: 150, deep: 74, sheer: 128, lower: 55 },
    tree: { crown: 0.68, gap: 55, height: 1.13, least: -70, most: 420 },
    tuftEvery: 13, tuft: [30, 26], scree: 3,
    creepers: { share: 0.62, every: 26, length: [70, 170], out: 14, leaf: 21, gap: 8, from: 0.42 },
  },
  fall: { width: [30, 46], pool: 74, mist: 16, mistSize: [58, 52],
    stream: { path: [[3150, 1222], [3076, 1226], [2960, 1232], [2860, 1238], [2740, 1236], [2626, 1222]], half: 27, bank: 24, bed: 15, level: 22, crest: 28, low: 0.35, stones: 0.4, tufts: 0.6, fade: [40, 14] } },
  derrick: { at: [1720, -700], mast: 860, paint: 2, legs: [[170, -380], [-220, -350]], boom: { yaw: 164 * D, reach: 520, height: 640 }, lost: 5, cable: 1.7, hook: 260, sway: { speed: 0.8, angle: 0.055 }, ivy: 430 },
  spur: { x: [640, 1112], y: -69, ballast: 30, gauge: 46, tie: 82, sleeper: 38, tub: 74, carts: [748, 1010], tipped: [0.10, -1.95], spill: 34, reach: 34, flowers: 30 },
  piles: [[2332, 1886, 58], [2925, 1776, 48], [2910, 951, 78], [2899, 1356, 65], [2895, 216, 60], [2431, -246, 53], [1426, -101, 52], [927, -296, 53], [500, -295, 62], [131, -209, 52], [-95, 703, 48], [-269, 1048, 56], [-233, 1606, 73], [28, 2021, 55]],      // x, y, radius: clear ground among the forest's undergrowth
};

export async function createLandmarks(ctx) {
  const { gl, kit, layout } = ctx, build = { 2: buildCreek, 3: buildQuarry }[LEVEL];
  if (!build) return {};
  const solids = createBuilder(ART.seed), rnd = solids.rnd, facets = createFacets(rnd), water = createWater(), hanging = createHanging(rnd), growth = createGrowth(), extras = createGrowth(), drops = [], pieces = [], updates = [];
  const plant = createPlanter(growth, rnd, ART.growth, kit.mix3), detail = createPlanter(extras, rnd, ART.growth, kit.mix3), T = { kit, layout, solids, facets, water, hanging, plant, detail, detailPlant: detail, drops, pieces, updates, rnd };
  build(T, ART); await kit.breathe();
  const P = createPrograms(kit, LEVEL === 2 ? { ...ART, rock: { ...ART.rock, ...ART.creekRock } } : ART); await kit.breathe();
  const still = solids.mesh(kit), stone = facets.mesh(kit), river = water.mesh(kit), green = hanging.mesh(kit, ART.hanging.sway), core = growth.mesh(kit), fine = extras.mesh(kit), id = place(new Float32Array(16), [0, 0, 0]);
  const noise = noiseBlock(gl, layout.rng(ART.seed)); for (const q of [P.solid.color, P.facet.color, P.water]) { gl.useProgram(q.p); gl.uniform1i(q.u.uNoise, 0); } gl.useProgram(null);
  for (const p of pieces) { p.mesh = p.solid.mesh(kit); p.m = new Float32Array(id); p.on = true; }
  const nDrops = drops.length / 8, dropBuffer = kit.buffer(new Float32Array(drops)), sprites = kit.mesh({ mode: gl.TRIANGLE_STRIP, count: 4, attributes: [{ loc: 0, size: 2, data: kit.QUAD }, { loc: 1, size: 4, buffer: dropBuffer, stride: 8, offset: 0, divisor: 1 }, { loc: 2, size: 4, buffer: dropBuffer, stride: 8, offset: 4, divisor: 1 }] });
  const ease = kit.clamp01, detailed = () => kit.quality.floraDensity >= ART.detailFrom;
  function pose(f) {                                   // where every moving or mending piece is now
    for (const p of pieces) {
      const t = p.th === undefined ? 1 : ease((f.prog - p.th) / ART.mendSpan), k = t * t * (3 - 2 * t); p.on = k > 0; if (!p.on) continue;
      if (p.matrix) p.matrix(p.m, f, k); else { const c = p.centre; place(p.m, [c[0] * (1 - k), c[1] * (1 - k), c[2] * (1 - k)], 0, 0, 0, k); }
    }
  }
  function drawSolids(prog, f) {
    gl.useProgram(prog.p); for (const p of pieces) if (p.on && seen(f, p.centre, p.r)) { gl.uniformMatrix4fv(prog.u.uModel, false, p.m); p.mesh.draw(ALL); }      // the wheel first: it hides much of the mill
    gl.uniformMatrix4fv(prog.u.uModel, false, id); still.draw(f);
  }
  const plants = (prog, f, all) => { gl.useProgram(prog.p); core.draw(f); if (all) fine.draw(f); };
  return {
    update(view, dt) { for (const u of updates) u(view, dt); },
    drawShadow(frame) {
      const f = frame.frustum; pose(frame); drawSolids(P.solid.depth, f); gl.useProgram(P.facet.depth.p); stone.draw(f); gl.useProgram(P.hang.depth.p); green.draw(f);      // grass and ivy lie on what already casts
    },
    drawOpaque(frame) {
      const f = frame.frustum; gl.bindTexture(gl.TEXTURE_3D, noise); drawSolids(P.solid.color, f); gl.useProgram(P.facet.color.p); stone.draw(f); gl.useProgram(P.hang.color.p); green.draw(f); if (frame.prog > 0) plants(P.growth.color, f, detailed());
    },
    drawTransparent({ frustum }) { gl.bindTexture(gl.TEXTURE_3D, noise); gl.useProgram(P.water.p); river.draw(frustum); if (nDrops) { gl.useProgram(P.sprite.p); sprites.draw(nDrops); } },
    triangles: { solids: still.triangles, pieces: pieces.reduce((n, p) => n + p.mesh.triangles, 0), stone: stone.triangles, hanging: green.triangles, growth: core.triangles, detail: fine.triangles, water: river.triangles, sprites: nDrops }, report: T.report,
    dispose() {
      for (const m of [still, stone, river, green, core, fine, sprites, ...pieces.map(p => p.mesh)]) m.dispose(); gl.deleteBuffer(dropBuffer); gl.deleteTexture(noise);
      for (const q of [P.solid.color, P.solid.depth, P.facet.color, P.facet.depth, P.hang.color, P.hang.depth, P.growth.color, P.growth.depth, P.water, P.sprite]) gl.deleteProgram(q.p);
    },
  };
}
