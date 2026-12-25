// The animals that come back: songbirds, rabbits, dragonflies, frogs, a hedgehog; and the rats that live here before they do.
// Models and poses are in _critters.js; this file is their behaviour and the drawing. Everything they do is stepped by update().
// In pose mode (dt always 0) the clearing starts with every animal already at home and is then stepped to view.time, so that a
// moment looks the same every time. In play the same step runs on the real clock, and newcomers walk or fly in from the forest.
import { srgb } from '../look.js';
import { KINDS, FLOATS } from './_critters.js';
import { fencePlan } from './fence.js';
import { propFootprints } from './props.js';

// Lengths in cm, times in s, speeds in cm/s, angles in radians. [a, b] is a range to draw from.
const ART = {
  seed: 2718,
  // prog: [where the first one comes, where all of them are here]; size: scale of the model; near: size of the contact shadow
  rabbit: { most: 4, prog: [0.45, 0.90], size: [0.98, 1.16], near: 15,     // about 36 cm nose to tail
    look: 400, bolt: 200, safe: 430, wary: [4, 7], alert: [2.0, 3.0],      // distances to the player at which it sits up, runs, stops running; how long it keeps watching; and after a run
    stay: [18, 40], graze: [3, 7], sitUp: [1.6, 3.2], groom: [2, 3.2],     // at one place; and the things it does there
    band: [46, 160], plant: [38, 75],                                      // grazes this far inside the fence, or this far from a planted thing
    // hops: length, height, time crouching, in the air and landing
    hop: { small: [17, 4.5, 0.20, 0.20, 0.16], travel: [38, 9, 0.12, 0.27, 0.10], bolt: [74, 13, 0.035, 0.27, 0.05], through: [84, 18.5, 0.10, 0.30, 0.10], turn: [0, 2.5, 0.08, 0.14, 0.08] },
    zigzag: 0.42, startle: 0.10 },
  bird: { most: 6, prog: [0.30, 0.75], size: [1.0, 1.14], near: 6,
    flush: 270, flick: 360, calm: 430,                                     // the player, or a flick of the broom, this near sends them up; they only land this far away
    group: 3, spread: [18, 60], ground: [22, 45], perch: [6, 14], away: [6, 16],     // birds per group; how far apart they land; how long they stay on the grass, on a post, out of sight
    stagger: [0.0, 0.35], speed: 400, lift: [70, 130], flap: 11.5,         // between birds of a group; flight; height of the curve; wing beats per second
    hop: [10, 3.2, 0.03, 0.14, 0.05] },
  frog: { most: 5, prog: [0.60, 0.92], size: [1.15, 1.35], near: 6,
    jump: 150, back: 270, smallest: 38,                                    // the player this near sends it into the water, this far lets it out; narrowest puddle that has one
    rim: 9, leap: [46, 17, 0.13, 0.40], under: [2.6, 5], peek: [3, 7], sit: [14, 30], swim: 16 },      // sits this far from the waterline; length, height, crouch, flight; under water, eyes out, on the bank; swimming speed
  dragonfly: { most: 8, prog: [0.50, 0.90], size: [1.15, 1.4], near: 0,
    z: [22, 58], dart: [0.20, 0.42], hover: [0.5, 1.9], shy: 130, field: 0.10, beat: 23, reach: 110 },      // height; time of a dart, between darts; keeps clear of the player; how far inside the waterline; longest dart
  hedgehog: { most: 2, prog: [0.80, 0.95], size: [1.02, 1.12], near: 13,
    curl: 190, open: 260, wait: 2.4, speed: 8.5, hurry: 20, pause: [1.2, 3.5], along: 330, off: [40, 72] },  // rolls up, unrolls after `wait`; along: how far from its corner; off: distance from the fence line
  rat: { most: 2, prog: [0.20, 0.35], size: [1.20, 1.35], near: 8,         // prog: they leave at the first, and are gone whatever happens at the second
    flee: 300, speed: 150, pause: [0.5, 2.8], band: [24, 80], inside: 0.5 },   // band: how far outside the fence they show themselves, in between the dumped things; inside: share of their other errands that lead into the clearing
  clear: { player: 60, collector: 135, puddle: -0.10, litter: 3 },         // nobody stands nearer than this to the player, the collector's middle, the water (puddle-field units); litter: cm added to an animal's own radius
  water: { local: 0.55, clear: [0.22, 0.85], enough: 0.40 },                // how clear a puddle is (as ground.js works it out), and how clear it has to be
  forest: { out: [330, 560], fade: [230, 330] },                           // where newcomers appear, beyond the fence; how far out one that leaves starts to fade
  fadeTime: 1.1,
  fence: { plane: -7, near: 42, over: 16.5, reach: 17 },                   // the boards stand this far inside the fence line. Its lowest one closes the ground, so animals slip between
                                                                           // that and the rail above, where the rail is nailed high: from `near` cm before the boards; walkers climb `over` it within `reach`
  grid: 20, refresh: 0.25,                                                 // litter map: cell size, how often it is redrawn
  step: 1 / 40, longest: 90,                                               // pose mode: step and the most it goes through
  // ── light on them
  fur: { rim: 0.30, power: 2.6, grain: 0.13 },                             // soft light at the edge of the coat, how thin the edge is, mottling
  wet: { gloss: 0.85, power: 60, sky: 0.28 }, through: 0.75,               // eyes and frogs; sun through the ears
  wings: { alpha: 0.24, edge: 0.55, glint: 3.2, glintPower: 26, sheen: [srgb(0.45, 0.85, 0.95), srgb(0.95, 0.70, 0.90)] },
  contact: { dark: 0.42, height: 26, under: 0.55, reach: 6 },              // soft shadow under a body; the height at which it is gone; darkening of the lowest parts
  ripple: { time: 2.4, radius: 48, rings: 3, width: 2.6, bright: 1.7, small: 0.4 },         // small: of a frog that only comes up to look
};

const TAU = Math.PI * 2, MAXRINGS = 14, DECAL = 7;
const lerp = (a, b, t) => a + (b - a) * t, clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), smooth = t => { t = clamp(t); return t * t * (3 - 2 * t); };
const turn = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };

// ───────────── What there is to bump into ─────────────
function createTerrain(layout) {
  const { W, H } = layout.world, o = layout.fence.offset, solid = [], posts = fencePlan(layout), C = ART.clear, col = layout.collector, mast = layout.mastPos();
  for (const p of posts) solid.push(p.x, p.y, 9);
  for (let y = H / 2 - 110; y <= H / 2 + 110; y += 22) solid.push(-o, y, 14);                      // the gate reaches the ground
  let relics = []; try { relics = propFootprints(layout); } catch { /* none known */ }
  for (const p of relics) solid.push(p.x, p.y, p.r);
  for (const t of layout.treeList()) solid.push(t.x, t.y, t.w * 1.3);
  const plane = ART.fence.plane, gaps = [];
  // Between the lowest board and the rail above it. Every other bay has its rails higher up (`lift` in fence.js): only those are wide enough.
  posts.forEach((p, i) => { const q = posts[(i + 1) % posts.length]; if (!(i & 1) || p.gate || q.gate) return; const n = Math.abs(p.x - q.x) > Math.abs(p.y - q.y) ? [0, p.y < H / 2 ? -1 : 1] : [p.x < W / 2 ? -1 : 1, 0], k = ART.fence.near;
    for (const t of [0.3, 0.5, 0.7]) { const x = lerp(p.x, q.x, t) * Math.abs(n[1]) + (n[0] < 0 ? -o : n[0] > 0 ? W + o : 0), y = lerp(p.y, q.y, t) * Math.abs(n[0]) + (n[1] < 0 ? -o : n[1] > 0 ? H + o : 0), g = { in: [x + n[0] * (plane - k), y + n[1] * (plane - k)], out: [x + n[0] * (plane + k), y + n[1] * (plane + k)] }; gaps.push(g); } });
  const G = ART.grid, gw = Math.ceil(W / G), gh = Math.ceil(H / G), grid = new Uint8Array(gw * gh), pud = layout.puddles.map(p => ({ ...p, clear: 0, r: Math.min(p.rx, p.ry) }));
  let plants = null;
  const T = {
    W, H, posts, relics, gaps, puddles: pud, near: [], player: { x: 0, y: 0 },
    refresh(view) {
      grid.fill(0); plants = view.plants;
      for (let i = 0, n = view.N; i < n; i++) { const x = view.X[i] / G | 0, y = view.Y[i] / G | 0; if (x >= 0 && y >= 0 && x < gw && y < gh) grid[y * gw + x] = 1; }
      for (const p of pud) {
        const c = Math.cos(p.rot), s = Math.sin(p.rot), cell = layout.world.groundCell; let sum = 0;
        for (let i = 0; i < 16; i++) { const a = i / 16 * TAU, u = Math.cos(a) * p.rx * 1.35, v = Math.sin(a) * p.ry * 1.35, x = clamp((p.x + u * c - v * s) / cell | 0, 0, view.GW - 1), y = clamp((p.y + u * s + v * c) / cell | 0, 0, view.GH - 1); sum += view.greenPix[y * view.GW + x]; }
        p.clear = smooth((lerp(view.prog, sum / 4080, ART.water.local) - ART.water.clear[0]) / (ART.water.clear[1] - ART.water.clear[0]));
      }
    },
    littered(x, y, r) {
      if (x < -r || y < -r || x > W + r || y > H + r) return false;
      const x0 = Math.max(0, (x - r) / G | 0), x1 = Math.min(gw - 1, (x + r) / G | 0), y0 = Math.max(0, (y - r) / G | 0), y1 = Math.min(gh - 1, (y + r) / G | 0);
      for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) if (grid[j * gw + i]) return true;
      return false;
    },
    outside: (x, y) => Math.max(-x, -y, x - W, y - H) - o,       // beyond the fence line, negative inside
    blocked(x, y, r) {                   // solid things only
      for (let i = 0; i < solid.length; i += 3) { const dx = x - solid[i], dy = y - solid[i + 1], d = r * 0.7 + solid[i + 2]; if (dx * dx + dy * dy < d * d) return true; }
      if (Math.hypot(x - col.x, y - col.y) < C.collector || Math.hypot(x - mast.x, y - mast.y) < 34 + r) return true;
      if (plants) for (let i = 0; i < plants.n; i++) { const g = plants.G[i], d = r * 0.8 + [16 + 8 * g, 14 + 26 * g, 15 + 10 * g][plants.K[i]]; if (Math.hypot(x - plants.X[i], y - plants.Y[i]) < d) return true; }
      return false;
    },
    // may `self` stand here?
    free(x, y, r, self, away = C.player) {
      if (Math.abs(T.outside(x, y) - plane) < r * 1.1 + 8 || Math.hypot(x - T.player.x, y - T.player.y) < away) return false;
      if (T.littered(x, y, r + C.litter) || T.blocked(x, y, r)) return false;
      if (x > -60 && y > -60 && x < W + 60 && y < H + 60 && layout.puddleField(x, y) > C.puddle) return false;
      for (const c of T.near) if (c !== self && c.floor && Math.hypot(x - c.gx, y - c.gy) < (r + c.r) * 1.35) return false;
      return true;
    },
    way(x0, y0, x1, y1, r) {             // is the line clear of solid things?
      const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 22); for (let i = 1; i < n; i++) if (T.blocked(lerp(x0, x1, i / n), lerp(y0, y1, i / n), r)) return false; return true;
    },
    beyond: (x, y) => T.outside(x, y) > plane,
    // where to go next on the way to (x, y): the place itself, or the near side of the best gap in the fence
    route(c, x, y) {
      const out = T.beyond(c.x, c.y); if (out === T.beyond(x, y)) return null; let best = null, score = 1e9;
      for (const g of gaps) { const a = out ? g.out : g.in, b = out ? g.in : g.out, s = Math.hypot(a[0] - c.x, a[1] - c.y) + Math.hypot(b[0] - x, b[1] - y); if (s < score && T.free(a[0], a[1], c.r * 0.6, c) && T.free(b[0], b[1], c.r * 0.6, c)) { score = s; best = g; best.a = a; best.b = b; } }
      return best;
    },
    field: layout.puddleField,
    edge(s, d) {                         // the point at fraction s of the way round, d outside the fence line (negative: inside); and the direction out
      const L = 2 * (W + H); s = ((s % 1) + 1) % 1 * L; const q = o + d;
      return s < W ? [s, -q, 0, -1] : s < W + H ? [W + q, s - W, 1, 0] : s < 2 * W + H ? [2 * W + H - s, H + q, 0, 1] : [-q, L - s, -1, 0];
    },
  };
  return T;
}

export function createWildlife({ gl, layout, kit }) {
  let T = createTerrain(layout);
  const player = { x: 0, y: 0, yaw: 0, flick: 0 }, animals = [], groups = [], rings = [], all = [];
  let clock = 0, prog = 0, mood = 1, taken = new Set();             // taken: fence posts with a bird on them

  // ───────────── Small things they share ─────────────
  const make = (kind, i) => {
    const rnd = layout.rng(ART.seed + kind.length * 7919 + kind.charCodeAt(0) * 104729 + i * 15485863); for (let k = 0; k < 5; k++) rnd();
    const A = ART[kind], between = r => lerp(r[0], r[1], rnd());
    const c = { kind, i, A, rnd, between, here: false, floor: false, leaving: false, x: 0, y: 0, z: 0, h: 0, gx: 0, gy: 0, r: A.near, size: between(A.size), phase: rnd() * TAU, clock: 0, fade: 0, st: '', t: 0,
      air: 0, crouch: 0, low: 0, vigour: 1, lean: 0, sit: 0, graze: 0, groom: 0, headYaw: 0, headPitch: 0, headTilt: 0, earBack: 0.2, earL: 0, earR: 0, twitch: 0, look: 0, glance: 0, hop: null, goal: null, stuck: 0, stay: 0, seen: 0,
      fly: 0, pitch: 0, roll: 0, peck: 0, wings: 0, sweep: 0, flap: 0, tuck: 0, fan: 0, path: null, kick: 0, reach: 1, sitUp: 1, throat: 0, beat: A.beat || 0, curl: 0, going: 0, gait: 0, sniff: 0, bend: 0 };
    return c;
  };
  const far = c => Math.hypot(c.x - player.x, c.y - player.y), toPlayer = c => Math.atan2(player.y - c.y, player.x - c.x);
  const ease = (c, key, to, rate, dt) => { c[key] += (to - c[key]) * (1 - Math.exp(-rate * dt)); };
  const place = (c, x, y) => { c.x = c.gx = x; c.y = c.gy = y; };
  const gone = c => { c.here = false; c.floor = false; c.leaving = false; c.hop = null; c.path = null; c.goal = null; c.fade = 0; c.st = ''; if (c.post !== undefined) { taken.delete(c.post); c.post = undefined; } };
  const inView = (x, y) => Math.abs(turn(player.yaw, Math.atan2(y - player.y, x - player.x))) < 0.95;

  // a place at the forest edge, out of sight if there is one
  function forest(c, x, y) {
    let best = null, score = -1e9;
    for (let k = 0; k < 18; k++) {
      const p = T.edge(c.rnd(), c.between(ART.forest.out)); if (T.blocked(p[0], p[1], c.r)) continue;
      const s = c.rnd() * 200 - Math.hypot(p[0] - x, p[1] - y) * 0.6 - (inView(p[0], p[1]) ? 500 : 0); if (s > score) { score = s; best = p; }
    }
    return best || T.edge(c.rnd(), ART.forest.out[1]);
  }
  function startHop(c, spec, x, y, h, low = false) {
    c.hop = { t: 0, x0: c.x, y0: c.y, x1: x, y1: y, h0: c.h, dh: turn(c.h, h), up: spec[1] * (low ? 1 : lerp(0.85, 1.15, c.rnd())), crouch: spec[2], air: spec[3] * lerp(0.93, 1.07, c.rnd()), land: spec[4], low };
    c.gx = x; c.gy = y; c.vigour = clamp(spec[0] / 60, 0.25, 1);
  }
  // true when it has just finished (or there was none)
  function runHop(c, dt) {
    const p = c.hop; if (!p) return true;
    p.t += dt; const a = clamp((p.t - p.crouch) / p.air), t = p.t - p.crouch - p.air;
    c.h = p.h0 + p.dh * smooth(p.t / (p.crouch + p.air * 0.6));
    c.x = lerp(p.x0, p.x1, a); c.y = lerp(p.y0, p.y1, a); c.z = 4 * a * (1 - a) * p.up; c.air = a > 0 && a < 1 ? a : 0;
    c.lean = clamp(-p.dh * 0.25, -0.2, 0.2) * Math.sin(a * Math.PI);
    c.crouch = p.t < p.crouch ? smooth(p.t / p.crouch) : a < 1 ? Math.max(0, 1 - a * 6) : Math.max(0, 1 - Math.abs(t / p.land * 2 - 0.7) / 1.3) * 0.9;
    if (t < p.land) return false;
    c.hop = null; c.air = 0; c.crouch = 0; c.z = 0; c.lean = 0; return true;
  }
  // the best landing about `len` away in direction `want`: straight on if it can, else round whatever is in the way
  function hopTowards(c, spec, want, len, wide = 2.3) {
    const first = (c.i + (c.stuck >> 2)) & 1 ? 1 : -1;
    for (const L of [len, len * 0.62]) for (let k = 0; k < 11; k++) {
      const dev = Math.ceil(k / 2) * 0.42 * (k & 1 ? first : -first); if (Math.abs(dev) > wide) break;
      const a = want + dev, x = c.x + Math.cos(a) * L, y = c.y + Math.sin(a) * L;
      if (T.beyond(x, y) === T.beyond(c.x, c.y) && T.free(x, y, c.r * 0.8, c) && (L < 40 || !T.blocked((x + c.x) / 2, (y + c.y) / 2, c.r * 0.6))) { startHop(c, spec, x, y, a); return true; }
    }
    c.stuck++; return false;
  }
  // samples places with propose(k) → [x, y, bonus] and keeps the best free one
  function choose(c, tries, propose, away) {
    let best = null, score = -1e9;
    for (let k = 0; k < tries; k++) { const p = propose(k); if (!p) continue; const s = p[2] + c.rnd() * 0.6; if (s > score && T.free(p[0], p[1], c.r, c, away)) { score = s; best = p; } }
    return best;
  }
  // one hop of a journey, by way of a gap if the fence is between. through: leaps along as `spec` says, but never through a board
  function hopOn(c, spec, x, y, len) {
    const g = T.route(c, x, y); if (!g) return T.beyond(c.x, c.y) !== T.beyond(x, y) ? (c.stuck++, false) : hopTowards(c, spec, Math.atan2(y - c.y, x - c.x) + (c.rnd() - 0.5) * 0.25, len);
    const dx = g.a[0] - c.x, dy = g.a[1] - c.y, L = Math.hypot(dx, dy);
    if (L < 9) { startHop(c, c.A.hop.through, g.b[0], g.b[1], Math.atan2(g.b[1] - c.y, g.b[0] - c.x), true); return true; }
    if (L < len * 1.2) { startHop(c, spec, g.a[0], g.a[1], Math.atan2(dy, dx)); return true; }
    return hopTowards(c, spec, Math.atan2(dy, dx) + (c.rnd() - 0.5) * 0.25, len);
  }
  function headTo(c, dir, limit, rate, dt) { ease(c, 'headYaw', clamp(turn(c.h, dir), -limit, limit), rate, dt); }
  function ears(c, dt) {                 // now and then one of them flicks
    c.twitch -= dt; if (c.twitch < 0) { c.twitch = 0.8 + c.rnd() * 4; c[c.rnd() < 0.5 ? 'earL' : 'earR'] = 0.5 + c.rnd() * 0.5; }
    ease(c, 'earL', 0, 7, dt); ease(c, 'earR', 0, 7, dt);
  }

  // ───────────── Rabbits ─────────────
  const rabbitGoal = c => choose(c, 60, k => {
    const n = view.plants.n;
    if (n && k % 3 === 0) { const j = Math.floor(c.rnd() * n), a = c.rnd() * TAU, d = c.between(c.A.plant), x = view.plants.X[j] + Math.cos(a) * d, y = view.plants.Y[j] + Math.sin(a) * d; return T.outside(x, y) < -25 ? [x, y, 0.75 - Math.hypot(x - c.x, y - c.y) / 2500] : null; }
    const out = k % 4 === 1, p = T.edge(c.rnd(), out ? 25 + c.rnd() * 50 : -c.between(c.A.band)); return [p[0], p[1], (out ? 0 : 0.6) - Math.hypot(p[0] - c.x, p[1] - c.y) / 2500];
  }, c.A.look + 60);
  const rabbit = {
    settle(c) { const p = rabbitGoal(c); if (!p) return false; place(c, p[0], p[1]); c.h = c.rnd() * TAU; c.st = 'idle'; c.stay = c.between(c.A.stay); c.act = 'graze'; c.graze = 1; c.t = c.between(c.A.graze) * c.rnd(); return true; },
    arrive(c) { const p = rabbitGoal(c); if (!p) return false; const f = forest(c, p[0], p[1]); place(c, f[0], f[1]); c.h = Math.atan2(p[1] - c.y, p[0] - c.x); c.goal = p; c.st = 'travel'; c.stuck = 0; return true; },
    step(c, dt) {
      const A = c.A, d = far(c), hopping = c.hop, landed = runHop(c, dt);
      let sit = 0, graze = 0, groom = 0, back = 0.12, look = 0, pitch = 0;
      if (c.st === 'bolt' || c.st === 'travel' || hopping) back = c.st === 'bolt' ? 1 : hopping && hopping.low ? 1 : 0.45;
      if (d < A.bolt && c.st !== 'bolt' && !(hopping && c.air)) { c.st = 'bolt'; c.n = 0; c.stuck = 0; c.t = A.startle * lerp(0.6, 1.5, c.rnd()); c.hop = null; c.crouch = 0; c.z = 0; c.zig = c.rnd() < 0.5 ? 1 : -1; }
      if (c.st === 'bolt') {
        c.t -= dt; if (!c.hop) c.crouch = c.t > 0 ? 1 : 0;
        if (!c.hop && c.t <= 0) {
          if (d > A.safe && c.n > 2 || c.n > 14 && d > A.bolt) { c.st = 'alert'; c.t = c.between(A.alert); c.seen = 0; c.goal = null; }
          else { c.n++; c.zig = -c.zig; let want = toPlayer(c) + Math.PI + c.zig * A.zigzag * c.rnd(); if (T.outside(c.x, c.y) > 260) { const q = T.outside(c.x, c.y); want += (c.i & 1 ? 1 : -1) * clamp((q - 260) / 120) * 1.4; }
            const g = !T.beyond(c.x, c.y) && T.gaps.find(q => Math.hypot(q.in[0] - c.x, q.in[1] - c.y) < 105 && Math.hypot(q.in[0] - player.x, q.in[1] - player.y) > d - 10 && T.free(q.in[0], q.in[1], 9, c) && T.free(q.out[0], q.out[1], 9, c));
            if (g) { const L = Math.hypot(g.in[0] - c.x, g.in[1] - c.y); L < 9 ? startHop(c, A.hop.through, g.out[0], g.out[1], Math.atan2(g.out[1] - c.y, g.out[0] - c.x), true) : startHop(c, A.hop.bolt, g.in[0], g.in[1], Math.atan2(g.in[1] - c.y, g.in[0] - c.x)); }
            else if (!hopTowards(c, A.hop.bolt, want, A.hop.bolt[0]) && !hopTowards(c, A.hop.bolt, want, 40, 3)) c.t = 0.1; }
        }
      } else if (c.st === 'alert') {     // up on the hind legs, watching
        c.t -= dt; sit = 1; look = 1; back = 0;
        if (landed && Math.abs(turn(c.h, toPlayer(c))) > 1.25) { sit = 0; if (c.sit < 0.25) startHop(c, A.hop.turn, c.x, c.y, c.h + clamp(turn(c.h, toPlayer(c)), -1.1, 1.1)); }
        if (c.t < 0 && landed) { c.st = 'idle'; c.seen = d; c.t = 0; if (c.stay <= 0) c.stay = 1; }
      } else if (c.st === 'travel') {
        if (landed && c.goal) {
          const dx = c.goal[0] - c.x, dy = c.goal[1] - c.y, L = Math.hypot(dx, dy); c.t -= dt;
          if (L < 24 || c.stuck > 6 && !c.leaving) { c.stuck = 0; c.goal = null; c.st = 'idle'; c.stay = c.between(A.stay); c.t = 0.3; }
          else if (c.t <= 0) { if (c.sit < 0.2 && c.graze < 0.3) { const ok = hopOn(c, A.hop.travel, c.goal[0], c.goal[1], Math.min(L, A.hop.travel[0] * lerp(0.85, 1.12, c.rnd()))); c.t = !ok ? 0.3 : c.rnd() < 0.16 ? 0.4 + c.rnd() * 0.9 : c.rnd() * 0.10; } }
        }
      } else {                           // idle: graze, nibble a hop further, sit up, wash
        c.t -= dt; c.stay -= dt;
        if (c.act === 'graze' && landed) graze = 1; else if (c.act === 'sitUp') { sit = 0.92; } else if (c.act === 'groom') { sit = 0.75; groom = 1; }
        if (d < A.look && d < (c.seen || 1e9) - 55) { c.st = 'alert'; c.seen = d; c.t = c.between(A.wary); }
        else if (landed && c.t <= 0) {
          const q = c.rnd(); c.glance = (c.rnd() - 0.5) * 1.6; if (d > A.look + 60) c.seen = 0;
          if (c.stay < 0 || T.littered(c.x, c.y, 6)) { c.goal = rabbitGoal(c); c.st = c.goal ? 'travel' : 'idle'; c.stuck = 0; c.t = 0.4; c.stay = 4; }
          else if (q < 0.36) { c.act = 'graze'; c.t = 0.1; if (c.sit < 0.3) hopTowards(c, A.hop.small, c.h + (c.rnd() - 0.5) * 1.6, A.hop.small[0], 1.3); }
          else if (q < 0.76) { c.act = 'graze'; c.t = c.between(A.graze); } else if (q < 0.92) { c.act = 'sitUp'; c.t = c.between(A.sitUp); } else { c.act = 'groom'; c.t = c.between(A.groom); }
        }
        if (d < A.look * 1.15) look = 0.6;
      }
      if (c.hop) { sit = 0; graze = 0; groom = 0; }
      ease(c, 'sit', sit, sit > c.sit ? 7 : 10, dt); ease(c, 'graze', graze, 6, dt); ease(c, 'groom', groom, 6, dt); ease(c, 'earBack', back, 9, dt); ease(c, 'low', c.hop && c.hop.low ? 1 : 0, 14, dt);
      const eyes = look && !c.hop && c.st !== 'bolt';
      headTo(c, eyes ? toPlayer(c) : c.h + (c.hop ? 0 : c.glance * (graze ? 0.35 : 1)), 1.25, eyes ? 9 : 3.5, dt);
      if (eyes && c.st === 'alert') pitch = clamp(120 / Math.max(d, 60), 0, 0.5) * 0.7; ease(c, 'headPitch', pitch, 5, dt); ears(c, dt);
    },
  };

  // ───────────── Songbirds ─────────────
  function flight(c, x, y, z, then) {
    const L = Math.hypot(x - c.x, y - c.y), up = c.between(c.A.lift) * clamp(L / 500, 0.35, 1.2), side = (c.rnd() - 0.5) * L * 0.35, a = Math.atan2(y - c.y, x - c.x), sx = -Math.sin(a) * side, sy = Math.cos(a) * side, top = Math.max(c.z, z) + up;
    c.path = { p: [c.x, c.y, c.z, lerp(c.x, x, 0.28) + sx, lerp(c.y, y, 0.28) + sy, top, lerp(c.x, x, 0.80) + sx, lerp(c.y, y, 0.80) + sy, lerp(z, top, 0.55), x, y, z], t: 0, time: 0.45 + (L + up * 1.3) / c.A.speed * lerp(0.92, 1.1, c.rnd()), then, beat: c.rnd() * TAU };
    c.st = 'fly'; c.floor = then === 'ground'; c.gx = x; c.gy = y; c.hop = null; c.air = 0; c.crouch = 0; c.t = 0;
    if (c.post !== undefined && then !== 'perch') { taken.delete(c.post); c.post = undefined; }
  }
  function perchFor(c) {                 // a free fence post, not beside the player; props.js has birds on four of them
    let best = -1, score = -1e9;
    for (let k = 0; k < 14; k++) { const i = Math.floor(c.rnd() * T.posts.length), p = T.posts[i]; if (taken.has(i) || [5, 12, 18, 26].includes(i) || p.gate) continue; const d = Math.hypot(p.x - player.x, p.y - player.y); if (d < c.A.calm) continue; const s = c.rnd() * 250 - Math.hypot(p.x - c.x, p.y - c.y); if (s > score) { score = s; best = i; } }
    return best;
  }
  function flyOff(c, home) {             // to a fence post, or into the trees
    const i = home ? -1 : perchFor(c);
    if (i >= 0 && c.rnd() < 0.62) { if (c.post !== undefined) taken.delete(c.post); c.post = i; taken.add(i); const p = T.posts[i], q = p.at(p.h - 0.4); flight(c, q[0], q[1], q[2], 'perch'); return; }
    let best = null, score = -1e9; for (let k = 0; k < 10; k++) { const t = trees[Math.floor(c.rnd() * trees.length)], d = Math.hypot(t.x - c.x, t.y - c.y), s = -d + c.rnd() * 500 - (Math.hypot(t.x - player.x, t.y - player.y) < 500 ? 900 : 0); if (s > score) { score = s; best = t; } }
    flight(c, best.x, best.y, best.h * 0.74, 'away');
  }
  const trees = layout.treeList();
  const landingFor = (c, site) => choose(c, 24, () => { const a = c.rnd() * TAU, d = c.between(c.A.spread); return [site[0] + Math.cos(a) * d, site[1] + Math.sin(a) * d, 0]; }, c.A.calm - 60);
  const siteFor = c => choose(c, 40, () => [60 + c.rnd() * (T.W - 120), 60 + c.rnd() * (T.H - 120), 0], c.A.calm + 40);
  const groupOf = c => groups[Math.floor(c.i / ART.bird.group)];
  const bird = {
    settle(c) {
      const g = groupOf(c); if (!g.site) g.site = siteFor(c); g.t = g.t || c.between(c.A.ground);
      const p = g.site && landingFor(c, g.site); if (p) { place(c, p[0], p[1]); c.h = c.rnd() * TAU; c.st = 'ground'; c.floor = true; c.t = c.rnd(); return true; }
      const i = perchFor(c); if (i < 0) return false; c.post = i; taken.add(i); const q = T.posts[i], a = q.at(q.h - 0.4); place(c, a[0], a[1]); c.z = a[2]; c.h = Math.atan2(q.inward[1], q.inward[0]) + (c.rnd() - 0.5) * 2; c.st = 'perch'; c.stay = c.between(c.A.perch); return true;
    },
    arrive(c) { const t = trees[Math.floor(c.rnd() * trees.length)]; place(c, t.x, t.y); c.z = t.h * 0.74; c.st = 'away'; c.t = c.rnd() * 3; return true; },
    step(c, dt) {
      const A = c.A, g = groupOf(c), d = far(c); c.t -= dt; c.stay -= dt;
      const landed = runHop(c, dt); let tuck = 0, wings = 0, fly = 0, fan = 0, pitch = 0, roll = 0;
      if (c.st === 'ground') {
        if (d < A.flush || player.flick > 0 && Math.hypot(c.x - player.fx, c.y - player.fy) < A.flick) { g.alarm = g.alarm || 0.001; }
        if (g.alarm && !c.wait) c.wait = d < A.flush * 0.8 ? 0.02 + c.rnd() * 0.05 : c.between(A.stagger) + 0.02;
        if (c.leaving && !c.wait) c.wait = 0.5;
        if (c.wait) { c.wait -= dt; c.crouch = landed ? 1 : c.crouch; c.peckT = 0; if (c.wait <= 0 && landed) { c.wait = 0; flyOff(c, c.leaving); } }
        else if (landed && c.t <= 0 && !(c.peckT > 0)) {
          const q = c.rnd();
          if (T.littered(c.x, c.y, 3)) g.alarm = 0.001;
          else if (q < 0.42) { c.peckN = 1 + Math.floor(c.rnd() * 3); c.peckT = c.peckN * 0.34; c.t = c.peckT + 0.15 + c.rnd() * 0.5; }
          else if (q < 0.74) { const n = c.rnd(); hopTowards(c, A.hop, c.h + (c.rnd() - 0.5) * 2.2, A.hop[0] * lerp(0.7, 1.4, n), 1.5); c.t = c.rnd() < 0.6 ? 0.24 : 0.5; }
          else c.t = 0.4 + c.rnd() * 1.4;
        }
      } else if (c.st === 'perch') {
        if (d < A.flush * 0.85) { c.stay = Math.min(c.stay, 0); flyOff(c, c.leaving); }
        else if (c.leaving || c.stay < 0) { flyOff(c, true); }
      } else if (c.st === 'away') {      // out of sight in a tree
        c.fade = 0;
        if (c.leaving) { gone(c); return; }
        if (c.t <= 0) { const p = g.site && g.ready && landingFor(c, g.site); if (p) flight(c, p[0], p[1], 0, 'ground'); else c.t = 0.5 + c.rnd(); }
      }
      if (c.st === 'fly') {
        const q = c.path, P = q.p; q.t += dt; const u = clamp(q.t / q.time), e = u < 0.12 ? u * u / 0.24 * 1.0 : (u - 0.06) / 0.94, s = 1 - Math.pow(1 - clamp(e), 1.35), r = 1 - s, w0 = r * r * r, w1 = 3 * r * r * s, w2 = 3 * r * s * s, w3 = s * s * s;
        const x = c.x, y = c.y, z = c.z; c.x = w0 * P[0] + w1 * P[3] + w2 * P[6] + w3 * P[9]; c.y = w0 * P[1] + w1 * P[4] + w2 * P[7] + w3 * P[10]; c.z = w0 * P[2] + w1 * P[5] + w2 * P[8] + w3 * P[11];
        const L = Math.hypot(c.x - x, c.y - y), flare = smooth((u - 0.80) / 0.14) * (1 - smooth((u - 0.95) / 0.05)); fly = 1 - smooth((u - 0.93) / 0.07); tuck = smooth(u * 9) * (1 - smooth((u - 0.86) / 0.1)); wings = smooth(u * 14) * (1 - smooth((u - 0.94) / 0.06)); fan = flare;
        if (L > 0.01) { const want = Math.atan2(c.y - y, c.x - x), dh = turn(c.h, want); c.h += dh * (1 - Math.exp(-12 * dt)); roll = clamp(-dh * 1.4, -0.7, 0.7); pitch = clamp(Math.atan2(c.z - z, L), -0.5, 0.8) * (1 - flare) + flare * 0.85; }
        const glide = u > 0.2 && u < 0.78 && Math.sin(c.clock * 5.2 + q.beat) > 0.45 ? 1 : 0; ease(c, 'sweep', glide * 0.9, 16, dt); ease(c, 'reach', glide ? 0.2 : 1, 18, dt);
        c.flap = Math.sin(c.clock * TAU * A.flap * (1 + flare * 0.35) + q.beat) * 1.0 * c.reach + 0.12;
        if (q.then === 'away' && u > 0.72) c.fade = Math.min(c.fade, clamp((1 - u) / 0.26)); else if (u < 0.25 && c.fade < 1) c.fade = clamp(u / 0.2);
        if (u >= 1) { c.path = null; c.st = q.then; c.t = 0.3 + c.rnd() * 0.5; c.z = P[11]; c.crouch = 0; if (c.st === 'perch') c.stay = c.between(A.perch); if (c.st === 'away') { c.floor = false; c.t = c.between(A.away); } }
      } else { ease(c, 'flap', 0, 10, dt); c.sweep = 0; }
      if (c.peckT > 0) { c.peckT -= dt; c.peck = Math.pow(Math.max(0, Math.sin((1 - (c.peckT / 0.34 % 1)) * Math.PI)), 1.5); } else ease(c, 'peck', 0, 16, dt);
      ease(c, 'fly', fly, 14, dt); ease(c, 'wings', wings, 40, dt); ease(c, 'tuck', tuck, 20, dt); ease(c, 'fan', fan, 12, dt); ease(c, 'pitch', pitch, 12, dt); ease(c, 'roll', roll, 9, dt); if (c.st !== 'fly') { c.fly *= 0.8; c.pitch *= 0.85; }
      // the head moves in quick turns and rests between them
      c.look -= dt; if (c.look < 0) { c.look = 0.25 + c.rnd() * 1.3; c.glance = d < A.calm * 1.3 && c.rnd() < 0.7 ? clamp(turn(c.h, toPlayer(c)), -1.5, 1.5) : (c.rnd() - 0.5) * 2.2; c.cock = (c.rnd() - 0.5) * 0.7; }
      ease(c, 'headYaw', c.peck > 0.05 ? 0 : c.glance, 24, dt); ease(c, 'headTilt', c.cock || 0, 20, dt);
    },
  };
  function stepGroups(dt) {
    for (const g of groups) {
      const mine = animals.filter(c => c.kind === 'bird' && c.here && groupOf(c) === g); if (!mine.length) { g.site = null; g.ready = false; g.alarm = 0; g.t = 0; continue; }
      const down = mine.filter(c => c.st === 'ground' || c.st === 'fly' && c.path.then === 'ground').length;
      if (g.alarm) { g.alarm += dt; g.ready = false; if (!down || g.alarm > 1.5) { g.alarm = 0; g.site = null; g.t = lerp(ART.bird.away[0], ART.bird.away[1], mine[0].rnd()); } continue; }
      g.t -= dt;
      if (down || g.ready && g.site && g.t > 0) { if (g.t < 0) g.alarm = 0.001; } else if (g.t < 0) { g.site = siteFor(mine[0]); g.ready = !!g.site; g.t = g.site ? mine[0].between(ART.bird.ground) : 2; for (const c of mine) if (g.site && c.st === 'perch') { const p = landingFor(c, g.site); if (p) flight(c, p[0], p[1], 0, 'ground'); } }
    }
  }

  // ───────────── Frogs ─────────────
  function ripple(x, y, k) {             // rings, as far as the water goes
    let r = 0; const most = ART.ripple.radius * k; while (r < most) { r += 5; let dry = false; for (let i = 0; i < 12 && !dry; i++) dry = T.field(x + Math.cos(i / 12 * TAU) * r, y + Math.sin(i / 12 * TAU) * r) < 0.02; if (dry) { r -= 4; break; } }
    if (rings.length >= MAXRINGS) rings.shift(); rings.push({ x, y, r: Math.max(8, r), t: 0, k, seed: x + y });
  }
  const bank = (c, p) => choose(c, 40, () => {       // [bank x, y, bonus, water x, y, heading to the water]
    const a = c.rnd() * TAU, ux = Math.cos(a), uy = Math.sin(a); let d = 5; while (d < 400 && T.field(p.x + ux * d, p.y + uy * d) > 0) d += 3;
    const w = Math.max(0, d - c.A.leap[0] + c.A.rim), x = p.x + ux * (d + c.A.rim), y = p.y + uy * (d + c.A.rim); if (T.outside(x, y) > -24 || w < 4 || T.field(p.x + ux * w, p.y + uy * w) < 0.12) return null;
    return [x, y, 0, p.x + ux * w, p.y + uy * w, a + Math.PI];
  }, 0);
  const pool = i => T.puddles.filter(p => p.r >= ART.frog.smallest).sort((a, b) => b.rx * b.ry - a.rx * a.ry)[i];
  const wetEnough = p => p && p.clear >= ART.water.enough;
  const frog = {
    settle(c) { c.pool = pool(c.i); if (!wetEnough(c.pool)) return false; const b = bank(c, c.pool); if (!b) return false; c.spot = b; place(c, b[0], b[1]); c.h = b[5] + (c.rnd() - 0.5) * 1.4; c.st = 'sit'; c.floor = true; c.stay = c.between(c.A.sit); c.t = c.rnd() * 3; return true; },
    arrive(c) { c.pool = pool(c.i); if (!wetEnough(c.pool)) return false; const b = bank(c, c.pool); if (!b) return false; c.spot = b; place(c, b[3], b[4]); c.z = -14; c.h = c.rnd() * TAU; c.st = 'under'; c.floor = false; c.t = c.between(c.A.under); return true; },
    dive(c) { const a = Math.atan2(c.spot[4] - c.y, c.spot[3] - c.x); c.st = 'crouch'; c.t = 0; c.jump = { h0: c.h, dh: turn(c.h, a) }; },
    step(c, dt) {
      const A = c.A, [, high, dip, time] = A.leap, d = far(c); c.t += dt; let sitUp = 1, kick = 0, crouch = 0, pitch = 0; const sip = c.phase;
      if (c.st === 'sit') {
        c.stay -= dt; if (d < A.jump || c.leaving || c.stay < 0 || T.littered(c.x, c.y, 5)) { frog.dive(c); }
        c.throat = Math.pow(0.5 + 0.5 * Math.sin(c.clock * 7.5 + sip), 2) * (Math.sin(c.clock * 0.9 + sip) > -0.5 ? 1 : 0.15);
        if (d < 420) c.turnTo = clamp(turn(c.h, toPlayer(c)), -0.02, 0.02); else c.turnTo = 0; c.h += c.turnTo * dt * 12;
      } else if (c.st === 'crouch') { crouch = 1; c.h = c.jump.h0 + c.jump.dh * smooth(c.t / dip); if (c.t > dip) { c.st = 'leap'; c.t = 0; c.jump.x0 = c.x; c.jump.y0 = c.y; c.floor = false; } }
      else if (c.st === 'leap') {
        const u = Math.min(1.12, c.t / time); c.x = lerp(c.jump.x0, c.spot[3], u); c.y = lerp(c.jump.y0, c.spot[4], u); c.z = 4 * u * (1 - u) * high - Math.max(0, u - 0.86) * 24; pitch = lerp(0.75, -0.75, u); kick = clamp(u * 5) * (1 - 0.25 * u); sitUp = 0;
        if (u >= 1 && !c.jump.wet) { c.jump.wet = true; ripple(c.x, c.y, 1); } if (u >= 1.12) { c.st = 'under'; c.t = 0; c.stay = c.between(A.under); if (c.leaving) { gone(c); return; } }
      } else if (c.st === 'under') { c.z = Math.max(-16, c.z - 60 * dt); sitUp = 0; kick = 0.3;
        if (c.leaving) { gone(c); return; }
        if (c.t > c.stay && d > A.jump * 0.8) { const b = bank(c, c.pool), a = c.rnd() * TAU; if (b) { c.spot = b; const k = 0.25 + 0.3 * c.rnd(); let x = lerp(c.pool.x, b[3], k + 0.3) + Math.cos(a) * 12, y = lerp(c.pool.y, b[4], k + 0.3) + Math.sin(a) * 12; if (T.field(x, y) < 0.15 || T.littered(x, y, 4)) { x = b[3]; y = b[4]; } place(c, x, y); c.z = -14; c.h = Math.atan2(b[1] - y, b[0] - x) + (c.rnd() - 0.5); c.st = 'rise'; c.t = 0; } else c.stay += 2; } }
      else if (c.st === 'rise' || c.st === 'peek') {               // only the eyes and the back of the head
        sitUp = 0.55; kick = 0.35 + 0.1 * Math.sin(c.clock * 1.3); const eyes = -4.3 * c.size + 0.25 * Math.sin(c.clock * 2 + sip); c.z += (eyes - c.z) * (1 - Math.exp(-5 * dt)); if (c.st === 'rise' && c.t > 0.35) { ripple(c.x, c.y, ART.ripple.small); c.st = 'peek'; c.t = 0; c.stay = c.between(A.peek); }
        if (c.st === 'peek') { if (d < A.jump * 0.75 || c.leaving) { ripple(c.x, c.y, ART.ripple.small); c.st = 'under'; c.t = 0; c.stay = c.between(A.under); }
          else if (c.t > c.stay && d > A.back) { if (T.free(c.spot[0], c.spot[1], c.r, c, 0)) { c.st = 'swim'; c.t = 0; } else { const b = bank(c, c.pool); if (b) c.spot = b; c.t = 0; } } }
      } else if (c.st === 'swim') {
        sitUp = 0.4; const dx = c.spot[3] - c.x, dy = c.spot[4] - c.y, L = Math.hypot(dx, dy), stroke = 0.5 + 0.5 * Math.sin(c.t * 5.5); kick = 0.2 + 0.8 * stroke; c.z = -3.2 * c.size; const v = A.swim * (0.35 + 1.1 * (1 - stroke)) * dt;
        if (L > 2) { c.x += dx / L * v; c.y += dy / L * v; c.h += turn(c.h, Math.atan2(dy, dx)) * (1 - Math.exp(-5 * dt)); }
        else { const a = Math.atan2(c.spot[1] - c.y, c.spot[0] - c.x); c.h += turn(c.h, a) * (1 - Math.exp(-8 * dt)); if (Math.abs(turn(c.h, a)) < 0.1) { c.st = 'climb'; c.t = 0; c.jump = { x0: c.x, y0: c.y, z0: c.z }; ripple(c.x, c.y, ART.ripple.small); } }
        if (d < A.jump) { c.st = 'under'; c.t = 0; c.stay = c.between(A.under); ripple(c.x, c.y, ART.ripple.small); }
      } else if (c.st === 'climb') { const u = clamp(c.t / (time * 0.95)); c.x = lerp(c.jump.x0, c.spot[0], u); c.y = lerp(c.jump.y0, c.spot[1], u); c.z = lerp(c.jump.z0, 0, u) + 4 * u * (1 - u) * high * 0.7; pitch = lerp(0.6, -0.4, u); kick = clamp(u * 5) * (1 - smooth((u - 0.6) / 0.4)); sitUp = u; if (u >= 1) { c.st = 'sit'; c.floor = true; c.stay = c.between(A.sit); c.z = 0; place(c, c.x, c.y); } }
      ease(c, 'kick', kick, 22, dt); ease(c, 'crouch', crouch, 25, dt); ease(c, 'pitch', c.st === 'leap' || c.st === 'climb' ? pitch : 0, 25, dt); ease(c, 'sitUp', sitUp, 12, dt);
    },
  };

  // ───────────── Dragonflies ─────────────
  const over = (c, x, y) => { let best = null, score = -1e9; for (let k = 0; k < 14; k++) { const p = c.pool, a = c.rnd() * TAU, d = Math.sqrt(c.rnd()), px = p.x + Math.cos(a) * p.rx * d, py = p.y + Math.sin(a) * p.rx * d; if (T.field(px, py) < c.A.field || Math.hypot(px - player.x, py - player.y) < c.A.shy) continue; const L = Math.hypot(px - x, py - y), s = c.rnd() * 60 - Math.abs(L - c.A.reach * 0.55); if (s > score) { score = s; best = [px, py, c.between(c.A.z)]; } } return best; };
  const water = c => { const ok = T.puddles.filter(wetEnough).sort((a, b) => b.rx * b.ry - a.rx * a.ry); return ok.length ? ok[c.i % Math.min(ok.length, 5)] : null; };
  const dragonfly = {
    settle(c) { c.pool = water(c); const p = c.pool && over(c, c.pool.x, c.pool.y); if (!p) return false; place(c, p[0], p[1]); c.z = p[2]; c.h = c.rnd() * TAU; c.st = 'hover'; c.t = c.rnd(); c.to = p; return true; },
    arrive(c) { c.pool = water(c); const p = c.pool && over(c, c.pool.x, c.pool.y); if (!p) return false; const f = forest(c, p[0], p[1]); place(c, f[0], f[1]); c.z = 150 + c.rnd() * 80; c.h = Math.atan2(p[1] - c.y, p[0] - c.x); dragonfly.dart(c, p, 2.4); return true; },
    dart(c, p, time) { c.st = 'dart'; c.t = 0; c.time = time; c.from = [c.x, c.y, c.z]; c.to = p; },
    step(c, dt) {
      const A = c.A; let pitch = 0, roll = 0;
      if (c.st === 'dart') {
        c.t += dt; const u = clamp(c.t / c.time), s = smooth(u), x = c.x, y = c.y; c.x = lerp(c.from[0], c.to[0], s); c.y = lerp(c.from[1], c.to[1], s); c.z = lerp(c.from[2], c.to[2], s);
        const want = Math.atan2(c.to[1] - c.from[1], c.to[0] - c.from[0]), dh = turn(c.h, want); c.h += dh * (1 - Math.exp(-22 * dt)); roll = clamp(-dh, -0.6, 0.6); pitch = u < 0.5 ? -0.30 : 0.22;
        if (u >= 1) { if (c.out) { gone(c); c.out = false; return; } c.st = 'hover'; c.t = c.between(A.hover); }
      } else {
        c.t -= dt; const shy = Math.hypot(c.x - player.x, c.y - player.y) < A.shy;
        const j = c.clock * 1.0 + c.phase; c.x = c.to[0] + 1.3 * Math.sin(j * 2.7) + 0.5 * Math.sin(j * 7.1); c.y = c.to[1] + 1.3 * Math.sin(j * 2.3 + 1) + 0.5 * Math.sin(j * 6.3); c.z = c.to[2] + 1.6 * Math.sin(j * 1.9 + 2); c.h += Math.sin(j * 1.1) * 0.3 * dt; pitch = 0.05 + 0.05 * Math.sin(j * 3);
        if (c.leaving) { const f = forest(c, c.x, c.y); dragonfly.dart(c, [f[0], f[1], 190], 2.2); c.out = true; }
        else if (c.t < 0 || shy) { if (!wetEnough(c.pool)) c.pool = water(c) || c.pool; const p = over(c, c.x, c.y); if (p) { const L = Math.hypot(p[0] - c.x, p[1] - c.y); dragonfly.dart(c, p, lerp(A.dart[0], A.dart[1], clamp(L / A.reach)) * (1 + Math.max(0, L / A.reach - 1))); } else c.t = 0.4; }
      }
      ease(c, 'pitch', pitch, 14, dt); ease(c, 'roll', roll, 14, dt);
    },
  };

  // ───────────── Hedgehogs and rats: they walk ─────────────
  // Steps towards c.goal, steering round what is in the way. False when it cannot get on.
  function walk(c, speed, rate, dt, feel) {
    let dir = null; const o = T.outside(c.x, c.y) - ART.fence.plane, near = Math.abs(o) < ART.fence.near + 4;
    c.sense = (c.sense || 0) - dt; if (c.sense <= 0 && !c.via) { const g = T.route(c, c.goal[0], c.goal[1]); c.via = null; c.aim = g ? g.a : c.goal; if (!g && T.beyond(c.x, c.y) !== T.beyond(c.goal[0], c.goal[1])) return false; if (g && Math.hypot(g.a[0] - c.x, g.a[1] - c.y) < 9) { c.via = g.b; } }
    if (c.via && Math.hypot(c.via[0] - c.x, c.via[1] - c.y) < 9) { c.via = null; c.aim = c.goal; }
    const to = c.via || c.aim || c.goal, want = Math.atan2(to[1] - c.y, to[0] - c.x), hump = c.via ? smooth(1 - (Math.abs(o) - 7) / ART.fence.reach) : 0;
    c.z = hump * ART.fence.over; c.pitch = c.via && near ? clamp((T.beyond(c.x, c.y) === T.beyond(c.via[0], c.via[1]) ? -1 : 1) * hump * (1 - hump) * 4, -1, 1) * 0.55 : 0; if (c.via) { c.dir = want; speed *= 1 - 0.45 * hump; }
    if (c.sense <= 0) c.sense = 0.12; if (c.sense === 0.12 && !c.via) {  const q = c.i & 1 ? 1 : -1; for (let k = 0; k < 11 && dir === null; k++) { const a = want + Math.ceil(k / 2) * 0.36 * (k & 1 ? q : -q), x = c.x + Math.cos(a) * feel, y = c.y + Math.sin(a) * feel; if (T.beyond(x, y) === T.beyond(c.x, c.y) && (Math.abs(T.outside(x, y) - ART.fence.plane) > Math.min(c.r * 1.1 + 6, Math.abs(o) + 5) || Math.hypot(to[0] - x, to[1] - y) < 20) && (c.squeeze || !T.blocked(x, y, c.r)) && !T.littered(x, y, c.r * 0.7) && T.field(x, y) < ART.clear.puddle && Math.hypot(x - player.x, y - player.y) > 40) dir = a; } if (dir === null) return false; c.dir = dir; }
    const dh = turn(c.h, c.dir ?? want); c.h += clamp(dh, -rate * dt, rate * dt); c.bend = clamp(-dh * 0.4, -0.5, 0.5);
    let v = speed * clamp(1.15 - Math.abs(dh) * 1.1, 0.12, 1); if (!c.via) { const x = c.x + Math.cos(c.h) * 5, y = c.y + Math.sin(c.h) * 5; if (T.beyond(x, y) !== T.beyond(c.x, c.y) || !c.squeeze && T.blocked(x, y, c.r * 0.5) && !T.blocked(c.x, c.y, c.r * 0.5) || T.field(x, y) > -0.05) v = 0; }
    c.x += Math.cos(c.h) * v * dt; c.y += Math.sin(c.h) * v * dt; c.gx = c.x; c.gy = c.y; c.gait += v * dt / (c.kind === 'rat' ? 17 : 9.5);
    return true;
  }
  const corner = c => { const q = [[0, T.H], [T.W, 0], [T.W, T.H], [0, 0]][c.i % 4]; return q; };
  const hogGoal = c => { const [cx, cy] = corner(c); return choose(c, 40, () => { const d = c.rnd() * c.A.along, off = c.between(c.A.off), side = c.rnd() < 0.5, out = c.rnd() < 0.25 ? -1 : 1, x = side ? Math.abs(cx - d) : cx ? cx + 14 - off * out : off * out - 14, y = side ? (cy ? cy + 14 - off * out : off * out - 14) : Math.abs(cy - d); return [x, y, (out > 0 ? 0.4 : 0) + Math.min(0.4, Math.hypot(x - c.x, y - c.y) / 500)]; }, c.A.open + 40); };
  const hedgehog = {
    settle(c) { const p = hogGoal(c); if (!p) return false; place(c, p[0], p[1]); c.goal = hogGoal(c); c.h = c.goal ? Math.atan2(c.goal[1] - c.y, c.goal[0] - c.x) : 0; c.st = 'walk'; return true; },
    arrive(c) { const p = hogGoal(c); if (!p) return false; const f = forest(c, p[0], p[1]); place(c, f[0], f[1]); c.goal = p; c.h = Math.atan2(p[1] - c.y, p[0] - c.x); c.st = 'walk'; return true; },
    step(c, dt) {
      const A = c.A, d = far(c); let curl = 0, going = 0, sniff = 0.15; c.t -= dt;
      if (d < A.curl && !c.via) { c.st = 'ball'; c.t = A.wait * lerp(0.8, 1.4, c.rnd()); }
      if (c.st === 'ball') { curl = d < A.curl || c.t > 0.8 || d < A.open && c.t > 0 ? 1 : 0.35; if (d < A.open) c.t = Math.max(c.t, 0.8); if (c.t < 0) { c.st = 'pause'; c.t = 1.2; } }
      else if (c.st === 'pause') { sniff = 1; c.look -= dt; if (c.look < 0) { c.look = 0.5 + c.rnd(); c.glance = (c.rnd() - 0.5) * 1.3; } if (c.t < 0) { if (!c.goal) c.goal = hogGoal(c); if (c.goal) c.st = 'walk'; else c.t = 2; } }
      else if (c.goal) {
        const L = Math.hypot(c.goal[0] - c.x, c.goal[1] - c.y), out = T.outside(c.x, c.y) > 90; going = c.curl < 0.15 ? 1 : 0; c.glance = 0.45 * Math.sin(c.clock * 1.9 + c.phase);
        if (going && !walk(c, out ? A.hurry : A.speed, 1.6, dt, 16)) { c.goal = null; c.st = 'pause'; c.t = 1; c.squeeze = true; } else if (L < 12) { c.squeeze = false; if (c.leaving) c.fade = 0; c.goal = null; c.st = 'pause'; c.t = c.between(A.pause); } else if (!c.via && c.rnd() < dt * 0.14) { c.st = 'pause'; c.t = c.between(A.pause); }
      } else c.st = 'pause';
      ease(c, 'curl', curl, curl > c.curl ? 7 : 2.2, dt); ease(c, 'going', going, 9, dt); ease(c, 'sniff', sniff, 4, dt); ease(c, 'headYaw', d < 420 && c.st === 'pause' ? clamp(turn(c.h, toPlayer(c)), -0.7, 0.7) : c.glance, 4, dt);
    },
  };
  const ratGoal = c => choose(c, 50, k => {        // beside a dumped thing, on the side that faces the clearing
    const R = T.relics; if (!R.length || k % 5 === 4) { const p = T.edge(c.rnd(), c.between(c.A.band) * (c.rnd() < c.A.inside ? -1 : 1)); return [p[0], p[1], (T.way(c.x, c.y, p[0], p[1], c.r) ? 0.6 : -0.6) - Math.hypot(p[0] - c.x, p[1] - c.y) / 350]; }
    const q = R[Math.floor(c.rnd() * R.length)], a = Math.atan2(clamp(q.y, 0, T.H) - q.y, clamp(q.x, 0, T.W) - q.x) + (c.rnd() - 0.5) * 2.6, r = q.r + 9 + c.rnd() * 18, x = q.x + Math.cos(a) * r, y = q.y + Math.sin(a) * r, o = T.outside(x, y);
    return o < c.A.band[0] || o > c.A.band[1] * 1.4 ? null : [x, y, (T.way(c.x, c.y, x, y, c.r) ? 0.8 : -0.6) - Math.abs(Math.hypot(x - c.x, y - c.y) - 170) / 600];
  }, c.A.flee + 40);
  const rat = {
    settle(c) { c.x = T.W / 2; c.y = c.i ? T.H : 0; const p = ratGoal(c); if (!p) return false; place(c, p[0], p[1]); c.h = c.rnd() * TAU; c.st = 'pause'; c.t = c.rnd() * 1.5; return true; },
    arrive(c) { const p = ratGoal(c); if (!p) return false; const f = forest(c, p[0], p[1]); place(c, f[0], f[1]); c.goal = p; c.h = Math.atan2(p[1] - c.y, p[0] - c.x); c.st = 'run'; return true; },
    step(c, dt) {
      const A = c.A, d = far(c); let going = 0, sit = 0; c.t -= dt;
      if (c.st === 'pause') { sit = c.up ? 1 : 0; c.look -= dt; if (c.look < 0) { c.look = 0.2 + c.rnd() * 0.8; c.glance = d < 500 && c.rnd() < 0.5 ? clamp(turn(c.h, toPlayer(c)), -1, 1) : (c.rnd() - 0.5) * 1.4; } if (c.t < 0 || d < A.flee) { c.goal = ratGoal(c); if (c.goal) { c.st = 'run'; c.stuck = 0; } else c.t = 0.5; } }
      else if (c.goal) {
        const L = Math.hypot(c.goal[0] - c.x, c.goal[1] - c.y); going = 1; c.glance = 0;
        if (!walk(c, A.speed * clamp(L / 40, 0.35, 1) * (0.75 + 0.35 * Math.sin(c.clock * 3.1 + c.phase)), 9, dt, 15) && ++c.stuck > 3 || L < 7) { c.goal = null; c.st = 'pause'; c.squeeze = L >= 7; c.t = c.squeeze ? 0.2 : c.between(A.pause); c.up = c.rnd() < 0.45; }
      } else c.st = 'pause';
      if (prog >= A.prog[1]) c.fade = Math.min(c.fade, 0.999 - dt);
      ease(c, 'going', going, 16, dt); ease(c, 'sit', sit, 7, dt); ease(c, 'headYaw', c.glance, 12, dt); if (!going) ease(c, 'bend', 0, 3, dt);
    },
  };

  // ───────────── Who is here ─────────────
  const LIFE = { rabbit, bird, frog, dragonfly, hedgehog, rat };
  for (const kind in LIFE) for (let i = 0; i < ART[kind].most; i++) animals.push(make(kind, i));
  for (let i = 0; i < Math.ceil(ART.bird.most / ART.bird.group); i++) groups.push({ site: null, t: 0, alarm: 0, ready: true });
  const wanted = kind => {
    const { most, prog: [a, b] } = ART[kind]; if (kind === 'rat') return prog < a ? Math.max(1, Math.round(most * mood)) : 0;
    return prog < a ? 0 : Math.max(1, Math.round((1 + Math.floor((most - 1) * clamp((prog - a) / (b - a)) + 1e-6)) * mood));
  };
  function census(settle) {              // newcomers one at a time; those that are too many go
    for (const kind in LIFE) {
      const n = wanted(kind); let one = settle;
      for (const c of animals) if (c.kind === kind) {
        if (c.i < n) { if (!c.here) { if ((one || c.rnd() < 0.35) && (settle ? LIFE[kind].settle(c) : LIFE[kind].arrive(c))) { c.here = true; c.leaving = false; c.floor = c.floor || kind !== 'bird' && kind !== 'dragonfly' && kind !== 'frog'; c.fade = settle && c.st !== 'away' ? 1 : 0; one = settle; if (!settle) break; } } else if (c.leaving && kind !== 'dragonfly') { c.leaving = false; c.goal = null; if (c.st === 'travel' || c.st === 'run') c.st = kind === 'rat' ? 'pause' : 'idle'; } }
        else if (c.here && !c.leaving) { c.leaving = true; c.via = null; if (kind === 'rabbit' || kind === 'hedgehog' || kind === 'rat') { const f = forest(c, c.x, c.y); c.goal = [f[0], f[1], 0]; c.st = kind === 'rabbit' ? 'travel' : kind === 'rat' ? 'run' : 'walk'; c.stuck = 0; } }
      }
    }
  }
  let sinceMap = 1e9, sinceCensus = 0, lastThrust = 0, view = null;
  function step(dt) {
    clock += dt; sinceMap += dt; sinceCensus += dt; prog = view.prog; mood = kit.quality.motes ?? 1;
    if (sinceMap >= ART.refresh) { sinceMap = 0; T.refresh(view); }
    const P = view.player, push = view.broom.thrust; player.x = T.player.x = P.x; player.y = T.player.y = P.y; player.yaw = P.yaw;
    player.flick = Math.max(0, player.flick - dt); if (push > 8 && lastThrust <= 8) { player.flick = 0.25; const r = layout.broom.reach + push, a = P.yawSim ?? P.yaw; player.fx = P.x + Math.cos(a) * r; player.fy = P.y + Math.sin(a) * r; } lastThrust = push;
    if (sinceCensus > 0.7) { sinceCensus = 0; census(false); }
    T.near = animals; stepGroups(dt);
    for (const c of animals) if (c.here) {
      c.clock += dt; if (c.kind !== 'bird' || c.st !== 'fly' && c.st !== 'away') c.fade = Math.min(1, c.fade + dt / ART.fadeTime);
      LIFE[c.kind].step(c, dt);
      if (c.leaving && c.here && (c.kind === 'rabbit' || c.kind === 'hedgehog' || c.kind === 'rat')) {      // out through the meadow and away between the trees
        const o = T.outside(c.x, c.y); if (!c.goal && c.st !== 'bolt' && c.st !== 'ball') { const f = forest(c, c.x, c.y); c.goal = [f[0], f[1], 0]; c.st = c.kind === 'rabbit' ? 'travel' : c.kind === 'rat' ? 'run' : 'walk'; }
        c.out = o > ART.forest.fade[0] || c.kind === 'rat' && prog >= ART.rat.prog[1]; if (c.out) { c.gone = (c.gone || 0) + dt / ART.fadeTime; c.fade = Math.min(c.fade, 1 - c.gone); if (c.gone >= 1) { gone(c); c.gone = 0; } }
      } else if (c.kind !== 'dragonfly') c.gone = 0;
      else if (c.out) c.fade = Math.min(c.fade, clamp((c.time - c.t) / 1.0));
    }
    for (let i = rings.length - 1; i >= 0; i--) if ((rings[i].t += dt) > ART.ripple.time) rings.splice(i, 1);
  }
  function restart() {                   // everybody at home, by the numbers
    T = createTerrain(layout); taken = new Set(); rings.length = 0; clock = 0; lastThrust = 0; sinceMap = 0; sinceCensus = 0; prog = view.prog; mood = kit.quality.motes ?? 1; T.refresh(view);
    const P = view.player; player.x = T.player.x = P.x; player.y = T.player.y = P.y; player.yaw = P.yaw; player.flick = 0;
    for (let i = 0; i < animals.length; i++) animals[i] = make(animals[i].kind, animals[i].i); for (const g of groups) { g.site = null; g.t = 0; g.alarm = 0; g.ready = true; }
    T.near = animals; census(true);
  }

  // ───────────── Drawing ─────────────
  const g = kit.glsl, F = ART.fur, E = ART.wet, N = ART.wings, K = ART.contact, R = ART.ripple;
  const species = {};
  for (const kind in LIFE) {
    const K = KINDS[kind], data = K.model(), most = ART[kind].most, buf = kit.buffer(data), attr = b => [[0, 3, 0], [1, 3, 3], [2, 3, 6], [3, 3, 9]].map(([loc, size, offset]) => ({ loc, size, buffer: b, stride: FLOATS, offset }));
    const s = species[kind] = { K, n: 0, most, bones: new Float32Array(most * K.bones * 12), look: new Float32Array(most * 4), coat: new Float32Array(most * 12), buf, mesh: kit.mesh({ attributes: attr(buf), count: data.length / FLOATS }), triangles: data.length / FLOATS / 3 };
    if (K.glass) { const w = K.glass(); s.glassBuf = kit.buffer(w); s.glass = kit.mesh({ attributes: attr(s.glassBuf), count: w.length / FLOATS }); }
  }
  const MOST = 12, BONES = Math.max(...Object.values(species).map(s => s.most * s.K.bones)) * 3;
  const SKIN = `
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aN; layout(location=2) in vec3 aColor; layout(location=3) in vec3 aTag;       // aTag: bone, coat slot, material
uniform vec4 uBone[${BONES}]; uniform vec4 uLook[${MOST}]; uniform int uBones;       // uLook: fade, random, –, –
vec3 row0, row1, row2;
vec3 place(){
  int b = (gl_InstanceID*uBones + int(aTag.x + 0.5))*3; vec4 a = uBone[b], c = uBone[b + 1], d = uBone[b + 2], p = vec4(aPos, 1.0);
  row0 = a.xyz; row1 = c.xyz; row2 = d.xyz; return vec3(dot(a, p), dot(c, p), dot(d, p));
}
vec3 face(){                                                                       // cofactors, so that squashing keeps normals right
  vec3 x = vec3(row0.x, row1.x, row2.x), y = vec3(row0.y, row1.y, row2.y), z = vec3(row0.z, row1.z, row2.z);
  return normalize(aN.x*cross(y, z) + aN.y*cross(z, x) + aN.z*cross(x, y));
}`;
  const COLOR = `${SKIN}
uniform vec3 uCoat[${MOST * 4}];
out vec3 vN; out vec3 vW; out vec3 vL; flat out vec3 vC; flat out float vMat; flat out vec2 vLook;
void main(){
  vW = place(); vN = face(); vL = aPos; int s = int(aTag.y + 0.5); vC = aColor*(s < 4 ? uCoat[gl_InstanceID*4 + s] : vec3(1.0));
  vMat = aTag.z; vLook = uLook[gl_InstanceID].xy; gl_Position = uVP*vec4(vW, 1.0);
}`;
  const body = kit.program('wildlife', COLOR, `
in vec3 vN; in vec3 vW; in vec3 vL; flat in vec3 vC; flat in float vMat; flat in vec2 vLook; out vec4 o;
void main(){
  if (vLook.x < 0.999 && fract(52.9829189*fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)))) >= vLook.x) discard;
  vec3 n = normalize(vN), v = normalize(uEye - vW), c = vC; float nv = max(dot(n, v), 0.0), rim = pow(1.0 - nv, ${g(F.power)});
  if (vMat < 0.5) c *= 1.0 + ${g(F.grain)}*(vnoise(vL.xz*1.7 + vLook.y*40.0) + vnoise(vL.xy*2.9 + vLook.y*17.0) - 1.0)*2.0;
  float low = mix(${g(K.under)}, 1.0, smoothstep(0.0, ${g(K.reach)}, vW.z));
  float d = dot(n, uSunDir), s = d > 0.0 ? sunShadow(vW, n) : 0.0; vec3 col = c*(uSunColor*(max(d, 0.0)*s) + hemisphere(n)*low);
  if (vMat < 0.5) col += c*rim*${g(F.rim)}*(uSkyAmbient*1.5 + uSunColor*max(dot(-v, uSunDir), 0.0))*low;
  else if (vMat < 1.5) { vec3 h = normalize(uSunDir + v); col += uSunColor*(s*pow(max(dot(n, h), 0.0), ${g(E.power)})*${g(E.gloss)}) + mix(uFogColor, uZenith, clamp(reflect(-v, n).z, 0.0, 1.0))*(0.04 + 0.6*pow(1.0 - nv, 4.0))*${g(E.sky)}*low; }
  else { float t = max(-d, 0.0); if (t > 0.0) col += c*uSunColor*vec3(1.0, 0.55, 0.42)*(t*${g(ART.through)}*sunShadow(vW + uSunDir*2.0, uSunDir)); }
  o = vec4(applyFog(col, vW), 1.0);
}`);
  const depth = kit.program('wildlife shadow', `${SKIN}
flat out float vFade; void main(){ vFade = uLook[gl_InstanceID].x; gl_Position = uSunVP*vec4(place(), 1.0); }`, `
flat in float vFade; void main(){ if (vFade < 0.999 && fract(52.9829189*fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)))) >= vFade) discard; }`);
  const glass = kit.program('wildlife wings', COLOR, `
in vec3 vN; in vec3 vW; in vec3 vL; flat in vec3 vC; flat in float vMat; flat in vec2 vLook; out vec4 o;
void main(){                                                                       // premultiplied: a thin film, a bright edge, a flash of sun
  vec3 n = normalize(vN), v = normalize(uEye - vW); if (dot(n, v) < 0.0) n = -n; float e = 1.0 - max(dot(n, v), 0.0), s = sunShadow(vW, uSunDir);
  float a = ${g(N.alpha)} + ${g(N.edge)}*e*e*e; vec3 film = mix(${g(N.sheen[0])}, ${g(N.sheen[1])}, 0.5 + 0.5*sin(e*7.0 + vL.y*0.5 + vLook.y*6.0));
  float f = pow(max(dot(n, normalize(uSunDir + v)), 0.0), ${g(N.glintPower)});
  vec3 col = vC*mix(vec3(1.0), film, 0.5)*(uSkyAmbient + uSunColor*(0.35*s*abs(dot(n, uSunDir)) + 0.1*s))*a + uSunColor*film*(f*s*${g(N.glint * 0.3)});
  o = vec4(applyFog(col/a, vW)*a, a)*vLook.x;
}`);
  const flat = kit.program('wildlife decals', `
layout(location=0) in vec2 aQ; layout(location=1) in vec4 aAt; layout(location=2) in vec3 aHow;      // x, y, height, radius; kind (0 shadow, 1 ripple), strength or age, seed
out vec2 vQ; flat out vec4 vA; flat out vec3 vH; out vec3 vW;
void main(){ vQ = aQ; vA = aAt; vH = aHow; vW = vec3(aAt.xy + aQ*aAt.w, aAt.z); gl_Position = uVP*vec4(vW, 1.0); }`, `
in vec2 vQ; flat in vec4 vA; flat in vec3 vH; in vec3 vW; out vec4 o;
void main(){
  float r = length(vQ); if (r >= 1.0) discard;
  if (vH.x < 0.5) { float a = 1.0 - r; o = vec4(uFogColor*fogAmount(vW), 1.0)*(a*a*(3.0 - 2.0*a)*vH.y); return; }
  float cm = r*vA.w, slope = 0.0, w = ${g(R.width)};
  for (int i = 0; i < ${R.rings}; i++) { float age = vH.y - float(i)*0.13; if (age <= 0.0) continue; float at = age/(1.0 - 0.13*float(i)); at = 1.0 - (1.0 - at)*(1.0 - at);
    float x = (cm - at*vA.w*0.94)/(w*(0.7 + at)); slope += x*exp(-x*x)*(1.0 - at)*(1.0 - 0.28*float(i)); }
  slope *= smoothstep(1.0, 0.82, r); vec2 dir = vQ/max(r, 1e-3); vec3 n = normalize(vec3(dir*slope*0.9, 1.0)), v = normalize(uEye - vW);
  float f = 0.03 + 0.6*pow(1.0 - max(dot(n, v), 0.0), 4.0), g0 = pow(max(dot(n, normalize(uSunDir + v)), 0.0), 90.0);
  vec3 c = (mix(uFogColor, uZenith, clamp(reflect(-v, n).z, 0.0, 1.0))*(f + 0.25)*max(slope, 0.0)*1.6 + uSunColor*g0*abs(slope)*1.2)*${g(R.bright)}*vH.z;
  o = vec4(c*(1.0 - fogAmount(vW)), max(-slope, 0.0)*0.30*vH.z);
}`);
  const decal = new Float32Array(DECAL * (animals.length + MAXRINGS)), decalBuf = kit.buffer(decal, gl.DYNAMIC_DRAW), dab = (loc, size, offset) => ({ loc, size, buffer: decalBuf, stride: DECAL, offset, divisor: 1 });
  const decals = kit.mesh({ attributes: [{ loc: 0, size: 2, data: kit.QUAD }, dab(1, 4, 0), dab(2, 3, 4)], mode: gl.TRIANGLE_STRIP, count: 4 });
  let marks = 0, any = false;

  function gather() {                    // animals → matrices, fades, coats and marks on the ground
    marks = 0; any = false;
    const mark = (x, y, z, r, kind, a, s) => { const o = marks++ * DECAL; decal[o] = x; decal[o + 1] = y; decal[o + 2] = z; decal[o + 3] = r; decal[o + 4] = kind; decal[o + 5] = a; decal[o + 6] = s; };
    for (const kind in species) species[kind].n = 0;
    for (const c of animals) if (c.here && c.fade > 0.01) {
      const s = species[c.kind], i = s.n++, coats = s.K.coats; any = true;
      s.K.pose(c, s.bones, i * s.K.bones * 12); s.look[i * 4] = c.fade; s.look[i * 4 + 1] = c.phase / TAU;
      const coat = coats[c.i % coats.length]; for (let k = 0; k < 4; k++) s.coat.set(coat[k], i * 12 + k * 3);
      const low = clamp(1 - c.z / K.height); if (c.A.near && c.z >= 0 && low > 0 && c.st !== 'perch') mark(c.x, c.y, 0.5, c.A.near * c.size * lerp(1.5, 1.0, low), 0, K.dark * low * low * c.fade, 0);
    }
    for (const q of rings) mark(q.x, q.y, 0.35, q.r, 1, q.t / R.time, lerp(0.7, 1, q.k));
    if (marks) { gl.bindBuffer(gl.ARRAY_BUFFER, decalBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, decal, 0, marks * DECAL); }
  }
  function drawAll(prog, which) {
    if (!any) return; const u = prog.u; gl.useProgram(prog.p);
    for (const kind in species) { const s = species[kind], m = which === 'glass' ? s.glass : s.mesh; if (!s.n || !m) continue;
      gl.uniform4fv(u.uBone, s.bones, 0, s.n * s.K.bones * 12); gl.uniform4fv(u.uLook, s.look, 0, s.n * 4); gl.uniform1i(u.uBones, s.K.bones); if (u.uCoat) gl.uniform3fv(u.uCoat, s.coat, 0, s.n * 12); m.draw(s.n); }
  }

  let live = false, key = '';
  return {
    update(v, dt) {
      view = v;
      if (dt > 0) { if (!live && !key) restart(); live = true; step(Math.min(dt, 0.05)); gather(); return; }
      if (live) return;                  // the same moment again
      const P = v.player, now = `${v.time} ${v.prog} ${P.x} ${P.y} ${P.yaw} ${v.N} ${v.plants.n} ${kit.quality.motes}`; if (now === key) return; key = now;
      restart(); for (let left = Math.min(v.time, ART.longest); left > 1e-6; left -= ART.step) step(Math.min(left, ART.step)); gather();
    },
    drawShadow() { drawAll(depth); },
    drawOpaque() { drawAll(body); },
    drawTransparent() {
      if (!any && !marks) return; gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      if (marks) { gl.useProgram(flat.p); decals.draw(marks); } if (species.dragonfly.n) drawAll(glass, 'glass');
    },
    dispose() { decals.dispose(); gl.deleteBuffer(decalBuf); for (const s of Object.values(species)) { s.mesh.dispose(); gl.deleteBuffer(s.buf); if (s.glass) { s.glass.dispose(); gl.deleteBuffer(s.glassBuf); } } for (const p of [body, depth, glass, flat]) gl.deleteProgram(p.p); },
    inspect: () => animals.filter(c => c.here).map(c => ({ kind: c.kind, i: c.i, st: c.st, act: c.act, x: c.x, y: c.y, z: c.z, h: c.h, peck: c.peck, fade: c.fade, leaving: c.leaving, field: T.field(c.x, c.y), out: T.outside(c.x, c.y), littered: T.littered(c.x, c.y, 2), blocked: T.blocked(c.x, c.y, 2) })),
    triangles: Object.fromEntries(Object.entries(species).map(([k, s]) => [k, s.triangles])),
  };
}
