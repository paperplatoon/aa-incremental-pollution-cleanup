// Dimensions and placement, as plain data plus small pure functions. No WebGL, no DOM.
// Units: 1 = 1 cm. x,y is the ground plane, z is up.
// Lines marked GAMEPLAY are also read by sim.js: changing them changes the rules, not just the picture.

export const world = {
  W: 1500, H: 1000,                      // GAMEPLAY  the clearing (multiples of groundCell)
  groundCell: 25,                        // GAMEPLAY  regrowth map resolution
  far: 16000,                            // how far the ground plane extends past the clearing
};

export const player = {
  eye: 160,                              // camera height
  radius: 22,                            // GAMEPLAY
  start: { x: 200, y: 500, yaw: 0, pitch: -0.42 },   // GAMEPLAY
};

export const TOOL = { BROOM: 0, BLOWER: 1 };         // values of view.tool

export const broom = {
  radius: 5,                             // GAMEPLAY  half the head's thickness, front to back
  reach: 105,                            // GAMEPLAY  head distance ahead of the player
  liftHeight: 38, liftPullback: 22,      // carried: this much higher, this much closer
  bristles: { height: 10, z: 5 },        // z = centre height when the head is down
  block: { height: 5, z: 12.5, extraDepth: 4, extraWidth: 2, back: 1 },
  handle: { thick: 3.4, z: 14, back: 1, grip: { fwd: 18, right: 26, z: 108 } },
};

export const blower = {
  range: 460, halfAngle: 24 * Math.PI / 180, nozzle: 95,   // GAMEPLAY
  tilt: -0.16,
  body: { fwd: 42, right: 27, z: 100, size: [52, 17, 20] },
  tube: { fwd: 80, right: 27, z: 93, size: [46, 9, 9] },
  streaks: { count: 22, length: 46, thick: 1.3, spread: 0.9, start: 10, endMargin: 60, zMin: 6, zRange: 30, zFall: 0.6 },
};

export const collector = {
  x: world.W - 320, y: world.H / 2,      // GAMEPLAY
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
  seed: 12345, count: 64,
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
export const shadowBounds = { margin: 200, receiverTop: 280, casterTop: 700, bottom: -100 };

// Puddles: shallow, purely visual (the physics floor is flat). Shared by the ground (water), the flora (nothing
// grows in them, reeds at the rim) and anything else that needs to know. Each is a wobbly ellipse.
export const puddles = [
  { x: 520,  y: 300, rx: 120, ry: 70, rot: 0.4,  seed: 1.3 },
  { x: 820,  y: 720, rx: 150, ry: 85, rot: -0.3, seed: 4.1 },
  { x: 330,  y: 760, rx: 80,  ry: 55, rot: 1.0,  seed: 2.2 },
  { x: 1010, y: 220, rx: 95,  ry: 60, rot: 0.2,  seed: 5.7 },
  { x: 1330, y: 800, rx: 110, ry: 65, rot: -0.8, seed: 0.6 },
  { x: 640,  y: 520, rx: 60,  ry: 40, rot: 0.6,  seed: 3.4 },
  { x: 1380, y: 260, rx: 70,  ry: 45, rot: 1.2,  seed: 6.5 },
];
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
