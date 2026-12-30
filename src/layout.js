// Dimensions and placement, as plain data plus small pure functions. No WebGL, no DOM.
// Units: 1 = 1 cm. x,y is the ground plane, z is up.
// What differs from level to level comes from levels.js; everything here is that of the level being played.
// Lines marked GAMEPLAY are also read by sim.js: changing them changes the rules, not just the picture.

import { LEVELS, level } from './levels.js';

export const world = {
  ...level.world,                              // GAMEPLAY  the clearing (multiples of groundCell)
  groundCell: 25,                        // GAMEPLAY  regrowth map resolution
  far: 16000,                            // how far the ground plane extends past the clearing
};

export const player = {
  eye: level.tower ? 90 : 160,           // camera height. The pyramid's is low: the broom and the floor ahead are in view without looking down
  radius: 22,                            // GAMEPLAY
  start: { yaw: 0, pitch: level.tower ? -0.25 : -0.42, ...level.start },   // GAMEPLAY
};

export const TOOL = { BROOM: 'broom', BLOWER: 'blower' };         // values of view.tool

export const broom = {
  radius: 5,                             // GAMEPLAY  half the head's thickness, front to back
  reach: level.tower ? 30 : 105,         // GAMEPLAY  head distance ahead of the player. The pyramid's robot pushes it right at its feet
  liftHeight: level.tower ? 20 : 38, liftPullback: 22,      // carried: this much higher, this much closer
  bristles: { height: 10, z: 5 },        // z = centre height when the head is down
  block: { height: 5, z: 12.5, extraDepth: 4, extraWidth: 2, back: 1 },
  handle: { thick: 3.4, z: 14, back: 1, grip: { fwd: 18, right: 26, z: 108 } },      // z: for eyes at 160; the broom part lowers it with them
};

export const blower = {
  range: 260, halfAngle: 22 * Math.PI / 180, nozzle: 95,   // GAMEPLAY  cm from the nozzle, before upgrades; nozzle: cm ahead of the player
  tilt: -0.16,
  body: { fwd: 42, right: 27, z: 100, size: [52, 17, 20] },
  tube: { fwd: 80, right: 27, z: 93, size: [46, 9, 9] },
  streaks: { count: 22, length: 46, thick: 1.3, spread: 0.9, start: 10, endMargin: 60, zMin: 6, zRange: 30, zFall: 0.6 },
};

export const collector = {
  ...level.collector,                    // GAMEPLAY
  intakeR: 36,                           // GAMEPLAY  the hole
  pitDepth: 90,                          // GAMEPLAY
  pitWall: 12, pitFloor: 10, pitTop: -0.5,
  rimWidth: 9, hazardOuter: 20, hazardStripes: 14,
  ringWidth: 2, ringDash: 60,
  mast: { gap: 30, base: { size: [26, 26, 20], z: 10 }, pole: { size: [8, 8, 230], z: 135 }, lamp: { size: [26, 26, 24], z: 262 } },
  streaks: { count: 18, length: 34, thick: 1.2, zMin: 4, zRange: 22 },
};
export const mastPos = () => ({ x: collector.x + collector.intakeR + collector.mast.gap, y: collector.y });

export const fence = {
  offset: 14,                            // distance outside the clearing's edge
  spacing: 200, postSize: 11, postHeight: 96,
  rails: [42, 78],                       // centre heights
  railThick: 4, railHeight: 10,
};
export function fencePosts() {
  const { W, H } = world, { offset: o, spacing } = fence, out = [];
  for (let x = 0; x <= W; x += spacing) out.push({ x, y: -o }, { x, y: H + o });
  for (let y = spacing; y < H; y += spacing) out.push({ x: -o, y }, { x: W + o, y });
  return out;
}
export function fenceRails() {           // centre + full size of every rail
  const { W, H } = world, { offset: o, rails, railThick: t, railHeight: h } = fence, out = [];
  for (const z of rails) out.push(
    { x: W / 2, y: -o, z, sx: W + 2 * o, sy: t, sz: h }, { x: W / 2, y: H + o, z, sx: W + 2 * o, sy: t, sz: h },
    { x: -o, y: H / 2, z, sx: t, sy: H + 2 * o, sz: h }, { x: W + o, y: H / 2, z, sx: t, sy: H + 2 * o, sz: h });
  return out;
}

export const trees = {
  seed: 12345, count: level.trees,
  spread: 1300,                          // how far outside the clearing they stand
  clear: 110,                            // nothing closer to the clearing than this
  height: [280, 240], trunk: [20, 16], crown: [130, 100],   // [min, random extra]
  tiers: 3, tierShrink: 0.27, tierTwist: 0.7, tierStart: 0.52, tierStep: 0.2, tierHeight: 0.24,
  bareCrown: 0.22, bareTier: 0.25,       // crown size left on a dead tree
};
// One generator for everything seeded: spawning in pose mode, tree placement.
export function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
export function treeList() {             // { x, y, h, w trunk, s crown, rot, th when it leafs out (prog), v tint 0..1 }
  const { W, H } = world, T = trees, rnd = rng(T.seed), out = [];
  while (out.length < T.count) {
    const x = -T.spread + rnd() * (W + 2 * T.spread), y = -T.spread + rnd() * (H + 2 * T.spread);
    if (x > -T.clear && x < W + T.clear && y > -T.clear && y < H + T.clear) continue;
    out.push({ x, y, h: T.height[0] + rnd() * T.height[1], w: T.trunk[0] + rnd() * T.trunk[1],
      s: T.crown[0] + rnd() * T.crown[1], rot: rnd() * 1.5, th: rnd() * 0.9, v: rnd() });
  }
  return out;
}

// What the sun's shadow map has to cover. Casters outside the margin still count if their shadow lands inside it.
export const ceiling = level.building ? level.building.height : 0;      // cm; 0: under the open sky
export const shadowBounds = ceiling ? { margin: 20, receiverTop: ceiling, casterTop: ceiling, bottom: -100 } : { margin: 200, receiverTop: 280, casterTop: 700, bottom: -100 };

// Puddles: shallow, purely visual (the physics floor is flat). Shared by the ground (water), the flora (nothing
// grows in them, reeds at the rim) and anything else that needs to know. Each is a wobbly ellipse.
export const puddles = level.puddles;
// > 0 inside a puddle (≈1 at its centre), 0 at the waterline, negative outside (≈ -1 one radius away).
// The GLSL copy in the ground shader must use exactly this formula.
export function puddleField(x, y) {
  let best = -1e9;
  for (const p of puddles) {
    const c = Math.cos(p.rot), s = Math.sin(p.rot), dx = x - p.x, dy = y - p.y;
    const u = (dx * c + dy * s) / p.rx, v = (-dx * s + dy * c) / p.ry;
    const th = Math.atan2(v, u);
    const f = 1 - Math.hypot(u, v) * (1 + 0.14 * Math.sin(3 * th + p.seed) + 0.08 * Math.sin(5 * th + 2.3 * p.seed));
    if (f > best) best = f;
  }
  return best;
}

// The way out: the middle of the open bay in the fence, behind the player's starting place.
export const gate = { x: -fence.offset, y: world.H / 2, half: fence.spacing / 2 - 10, near: 120, ...level.gate };   // GAMEPLAY  near: cm at which it can be used
export const signText = level.sign;

// Things placed by hand were placed around the first level. On another one they keep their distance from the fence, and their
// share of the way along it (or across the field, inside).
const FIRST = LEVELS[1].world, along = (v, size, first) => (v < 0 ? v : v > first ? size + v - first : v * (size / first));
export const site = ([x, y]) => [along(x, world.W, FIRST.W), along(y, world.H, FIRST.H)];
export const moreAround = (world.W + world.H) / (FIRST.W + FIRST.H), moreInside = world.W * world.H / (FIRST.W * FIRST.H);   // how many more things it takes to look as full
