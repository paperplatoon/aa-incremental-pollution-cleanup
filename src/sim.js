// The whole simulation and economy. No DOM, no WebGL: imports cleanly in Node.
// Renderers read the `view` object at the bottom and nothing else. Input goes through the setters.
import { world, player, broom, blower, collector, gate, TOOL, rng, puddleField } from './layout.js';
import { level } from './levels.js';
import { createHelpers, HELPER, HELP, MAXH } from './helpers.js';

// ───────────── World (1 unit = 1 cm; x,y is the ground, z is up) ─────────────
const { W, H } = world;
const DENSITY = 500 / (2000 * 1200) * level.density;      // pieces per cm² on the first mess
export const MAXN = 10000, MAXF = 4096;
export const DT = 1 / 120;
const ITER = 3;
const PIT_DEPTH = collector.pitDepth;
const MAX_SPEED = 1500;

// Litter. Everything is a circle to the physics; the look is painted on.
export const TYPES = [
  { name: 'paper wad',     share: 0.30, rMin: 3.8, rMax: 6.5, mass: 0.40, drag: 6.5, coin: 1, organic: true },
  { name: 'crushed can',   share: 0.20, rMin: 4.6, rMax: 5.4, mass: 1.30, drag: 4.0, coin: 2 },
  { name: 'plastic bag',   share: 0.20, rMin: 5.5, rMax: 8.0, mass: 0.22, drag: 7.5, coin: 1 },
  { name: 'rotten apple',  share: 0.15, rMin: 4.0, rMax: 4.8, mass: 1.60, drag: 3.0, coin: 2, organic: true },
  { name: 'foam chunk',    share: 0.15, rMin: 4.0, rMax: 7.0, mass: 0.30, drag: 7.0, coin: 1 },
];
const SHARE = level.mix || TYPES.map(t => t.share);
const DRAG_MUL = TYPES.map(t => Math.exp(-t.drag * DT));
const FRICTION = 60;
const REST = 0.15;
const WALL_REST = 0.3;

// ───────────── Tuning: player and tools ─────────────
const EYE = player.eye, PLAYER_R = player.radius, START = player.start;
const BROOM_R = broom.radius;
const BROOM_REACH = broom.reach;
const STROKE_OUT = 0.14, STROKE_BACK = 0.24;
// The leaf blower: a cone of air from the nozzle. It throws light things and leaves heavy ones lying, and it spreads what it moves.
const BLOW_COS = Math.cos(blower.halfAngle);
const BLOW_FORCE = 7600;                 // before upgrades
const BLOW_CAP = 90;                     // pieces it can move at full strength
const BLOW_SPREAD = 0.55, BLOW_SWIRL = 0.45;   // share of the push that points away from the nozzle, not ahead; random sideways push
const NOZZLE = blower.nozzle;
const { BROOM, BLOWER } = TOOL;
// The vacuum pack: a cone of suction before the nozzle, a pack on the player's back that holds a few pieces, and a cannon that empties it.
export const VAC = 'vac';                // the value of view.tool, next to layout's TOOL
const VACUUM = {
  reach: 170, halfAngle: 28 * Math.PI / 180,       // of the cone, from the nozzle, before upgrades
  nozzle: 112,                           // cm ahead of the player: the spot on the ground everything is pulled to
  mouth: { fwd: 96, right: 9, z: 56 },   // the nozzle in the player's hands, where pieces go in and come out
  force: 950, near: 34,                 // pull before upgrades; within this many cm of the nozzle the cone does not matter
  heavy: 1.5,                            // how much harder heavy pieces are to pull: the power of the inverse mass
  share: 14,                             // pieces it pulls at full strength; more of them share it
  gulp: 12, rate: 1.5,                   // cm: a piece touching this circle is swallowed; at most so many a second
  capacity: 12, slow: 0.25,              // pieces; share of the walking speed a full pack costs
  shots: 8, speed: 450, up: 140, spread: 0.055,    // pieces per second; cm/s ahead and upwards; radians either way
  drag: 0.5, fall: 980, land: 0.75,      // of a piece in the air; share of its speed it keeps when it comes down
  rise: 0.13,                            // seconds a swallowed piece is seen on its way up into the nozzle
};
const VAC_COS = Math.cos(VACUUM.halfAngle);
// The jetpack: hold the thrust key to climb; near the ceiling the climb fades out and the flight goes on level. Heights are of the
// feet above the ground, cm. Tools only work with the feet on the ground; the jets blow light litter away from under them.
const JET = {
  ceiling: 650, soft: 170,               // as high as it goes; the last stretch below that, over which the climb fades to nothing
  climb: 300, accel: 1500,               // cm/s upwards at full thrust; how fast it gets there, cm/s²
  gravity: 900, fall: 640,               // without thrust: cm/s² down, and the fastest it falls
  fuel: 4, refill: 2.2,                  // seconds of thrust in the tank before upgrades; seconds of fuel that come back per second on the ground
  speed: 1.5,                            // × walking speed while off the ground
  tools: 12,                             // below this the tools work
  low: 40, bush: 150,                    // above these the pit and the burrows, and the bushes, are flown over; machine and trees never
  hard: 220,                             // coming down faster than this is a landing one hears
  wash: { height: 320, radius: 95, spread: 0.45, force: 900 },      // the jets' downdraught: up to this high; reach on the ground at 0 cm, more of it per cm of height; push
};

// The only source of randomness; poses and tests seed it.
let rnd = Math.random;
export const seedRandom = seed => { rnd = seed === undefined ? Math.random : rng(seed); };

// The collector: every number here is a future upgrade.
const col = {
  x: collector.x, y: collector.y,
  intakeR: collector.intakeR,          // size of the hole
  suctionR: 110,                       // reach (upgrade)
  strength: 2600,                      // pull
  capacity: 60,                        // pieces it can pull at full strength
  throughput: 6,                       // pieces swallowed per second (upgrade)
};

// ───────────── Upgrades: every stat the player can buy ─────────────
export const UPGRADES = [
  { id: 'width', name: 'Wider head',       what: 'broom width',          base: 8,  mul: 1.55 },
  { id: 'cap',   name: 'Stiffer bristles', what: 'push more at once',    base: 10, mul: 1.6 },
  { id: 'flick', name: 'Snappier flick',   what: 'flick litter further', base: 10, mul: 1.6 },
  { id: 'walk',  name: 'Lighter boots',    what: 'walk faster',          base: 12, mul: 1.7 },
  { id: 'reach', name: 'Stronger suction', what: 'collector reach',      base: 15, mul: 1.7 },
  { id: 'rate',  name: 'Faster intake',    what: 'collector speed',      base: 15, mul: 1.6 },
];
// The blower is sold from the second level on: first the tool itself, then its upgrades. `max`: how often it can be bought.
export const BLOWER_ITEMS = [
  { id: 'blower',    name: 'Leaf blower',  what: 'blows light litter away', base: 150, mul: 1, max: 1 },
  { id: 'blowPower', name: 'Blower power', what: 'blow harder',             base: 60,  mul: 1.6 },
  { id: 'blowReach', name: 'Blower reach', what: 'blow further',            base: 50,  mul: 1.6 },
];
// The vacuum pack is sold from the third level on, the same way.
// The jetpack is sold from the third level on, too.
export const JET_ITEMS = [
  { id: 'jet',       name: 'Jetpack',     what: 'hold Shift to fly',     base: 1000, mul: 1, max: 1 },
  { id: 'jetFuel',   name: 'Bigger tank', what: '1.5 s more flight',     base: 180, mul: 1.6 },
  { id: 'jetThrust', name: 'Hotter jets', what: 'climb and fly faster',  base: 160, mul: 1.6 },
];
export const VAC_ITEMS = [
  { id: 'vac',      name: 'Vacuum pack',    what: 'sucks litter up, fires it out', base: 1600, mul: 1, max: 1 },
  { id: 'vacCap',   name: 'Bigger pack',    what: 'holds 6 more pieces',  base: 160, mul: 1.6 },
  { id: 'vacPull',  name: 'Stronger motor', what: 'sucks harder',         base: 140, mul: 1.6 },
  { id: 'vacReach', name: 'Longer hose',    what: 'sucks from further',   base: 130, mul: 1.6 },
];
// The hedgehog sweepers (helpers.js) come with their burrows, for organic matter, from the second level on; then what they can learn.
export const HELPER_ITEMS = [
  { id: 'nosing', name: 'More nosing',   what: 'one more piece at once', base: 45, mul: 1.6 },
  { id: 'paws',   name: 'Quicker paws',  what: 'hedgehogs 15% faster',   base: 35, mul: 1.6 },
  { id: 'roam',   name: 'Wider roaming', what: 'fetch from further off', base: 30, mul: 1.6 },
];
export const lvl = { width: 0, cap: 0, flick: 0, walk: 0, reach: 0, rate: 0, blower: 0, blowPower: 0, blowReach: 0, vac: 0, vacCap: 0, vacPull: 0, vacReach: 0, jet: 0, jetFuel: 0, jetThrust: 0, nosing: 0, paws: 0, roam: 0 };
const stat = { walk: 0, loadK: 0, flickLen: 0, flickKick: 1, blowForce: 0, blowRange: 0, vacCap: 0, vacForce: 0, vacRange: 0, jetFuel: 0, jetMul: 1 };
let changes = 0;                         // goes up with everything worth saving
export const changeCount = () => changes;
let scrap = 0, organic = 0, round = 1, cleared = false;   // scrap (cans, bags, foam) buys tools; organic matter (paper, apples) buys plants

// ───────────── Planting: living things that restore the clearing on their own, for good ─────────────
// rate: restoration points per second when mature. grow: seconds to maturity. radius: trunk the litter bumps into
// (0 = none). greenR: how far its roots keep the ground green, whatever lies on it.
export const PLANTS = [
  { id: 'flower', name: 'Wildflower patch', what: 'slow, steady restoration', base: 6,  mul: 1.18, rate: 0.15, grow: 25,  radius: 0,  greenR: 70,  space: 40 },
  { id: 'bush',   name: 'Berry bush',       what: 'restores faster',          base: 20, mul: 1.22, rate: 0.5,  grow: 50,  radius: 20, greenR: 120, space: 70 },
  { id: 'tree',   name: 'Young tree',       what: 'restores the most',        base: 55, mul: 1.28, rate: 1.6,  grow: 100, radius: 12, greenR: 220, space: 130 },
];
export const GOAL = level.goal;           // restoration points for a fully restored clearing; each piece binned is 1
export const MAXP = 200;
const PX = new Float32Array(MAXP), PY = new Float32Array(MAXP), PG = new Float32Array(MAXP), PS = new Float32Array(MAXP);
const PK = new Uint8Array(MAXP), planted = [0, 0, 0];
let NP = 0, restoration = 0, plantRate = 0, plantMsg = '', plantMsgT = 0, won = false, wonFor = 0;
const PLANT_REACH = 115;                  // planted this far ahead of the player
export const plantCost = k => Math.round(PLANTS[k].base * Math.pow(PLANTS[k].mul, planted[k]));
export function plantSpot() { return { x: px + Math.cos(yawSim) * PLANT_REACH, y: py + Math.sin(yawSim) * PLANT_REACH }; }
// A burrow goes into the ground the way a plant does; its number follows theirs.
export const BURROW = 3, BURROW_ITEM = { id: 'burrow', name: 'Hedgehog burrow', what: 'its hedgehog noses litter in', base: 40, mul: 1.35, max: MAXH, greenR: 45, space: 110 };
let helpersSold = false;
export function sellHelpers(on) { helpersSold = on; }
export const burrowShop = () => helpersSold || helpers.n > 0;
export const burrowCost = () => Math.round(BURROW_ITEM.base * Math.pow(BURROW_ITEM.mul, helpers.n));
export function canPlant(k, x, y) {       // '' when fine, else why not
  const P = k === BURROW ? BURROW_ITEM : PLANTS[k]; if (!P) return 'nothing to plant';
  if (k === BURROW && helpers.n >= MAXH) return `${MAXH} burrows are all this place has room for`;
  if (k !== BURROW && NP >= MAXP) return 'the clearing is full';
  if (x < 35 || x > W - 35 || y < 35 || y > H - 35) return 'too close to the fence';
  if (Math.hypot(x - col.x, y - col.y) < col.intakeR + 90) return 'too close to the collector';
  if (k === BURROW) {                      // the mound stands clear of the machine, and the hedgehog can get to its doorstep
    const d = Math.hypot(x - col.x, y - col.y), m = Math.hypot(x - MACHINE.x, y - MACHINE.y), dx = x + (col.x - x) / d * HELP.door - MACHINE.x, dy = y + (col.y - y) / d * HELP.door - MACHINE.y;
    if (m < MACHINE.r + HELP.mound + 6 || Math.hypot(dx, dy) < MACHINE.r + HELP.radius + 6) return 'too close to the collector';
  }
  if (puddleField(x, y) > -0.08) return "can't plant in a puddle";
  for (let i = 0; i < NP; i++) if (Math.hypot(x - PX[i], y - PY[i]) < (P.space + PLANTS[PK[i]].space) / 2) return 'too close to another plant';
  for (let i = 0; i < helpers.n; i++) if (Math.hypot(x - helpers.view.burrowX[i], y - helpers.view.burrowY[i]) < (P.space + BURROW_ITEM.space) / 2) return 'too close to a burrow';
  return '';
}
export function plant(k, x, y, free = false) {
  if (x === undefined) ({ x, y } = plantSpot());
  let why = canPlant(k, x, y);
  if (!why && !free && organic < plantCost(k)) why = 'not enough organic matter';
  if (why) { plantMsg = why; plantMsgT = 2.5; return false; }
  if (!free) organic -= plantCost(k);
  PX[NP] = x; PY[NP] = y; PK[NP] = k; PG[NP] = 0; PS[NP] = rnd(); NP++; planted[k]++; changes++; helpers.groundChanged();
  plantMsg = ''; return true;
}
export function dig(x, y, free = false) {                                      // a new burrow
  if (!free && !burrowShop()) return false;
  if (x === undefined) ({ x, y } = plantSpot());
  let why = canPlant(BURROW, x, y); const c = burrowCost();
  if (!why && !free && organic < c) why = 'not enough organic matter';
  if (why) { plantMsg = why; plantMsgT = 2.5; return false; }
  if (!free) organic -= c;
  helpers.add(x, y); changes++; plantMsg = ''; return true;
}
// While a plant key is held: where it would go, and whether it may. Refreshed once per frame; planted when the key is let go.
const ghost = { x: 0, y: 0, kind: 0, ok: false, greenR: 0, why: '' };
let ghostKind = -1;
export function setGhost(k) { ghostKind = PLANTS[k] || k === BURROW && burrowShop() ? k : -1; refreshGhost(); }
export function dropGhost(k) { if (ghostKind !== k) return false; ghostKind = -1; return k === BURROW ? dig() : plant(k); }     // the key was let go
function refreshGhost() {
  if (ghostKind < 0) return;
  const { x, y } = plantSpot();
  ghost.x = x; ghost.y = y; ghost.kind = ghostKind; ghost.greenR = (PLANTS[ghostKind] || BURROW_ITEM).greenR;
  ghost.why = canPlant(ghostKind, x, y) || (organic < (ghostKind === BURROW ? burrowCost() : plantCost(ghostKind)) ? 'not enough organic matter' : ''); ghost.ok = !ghost.why;
}
export function updatePlants(dt) {
  let rate = 0;
  for (let i = 0; i < NP; i++) {
    const P = PLANTS[PK[i]];
    if (PG[i] < 1) PG[i] = Math.min(1, PG[i] + dt / P.grow);
    rate += P.rate * (0.25 + 0.75 * PG[i]);
  }
  plantRate = rate; restoration = Math.min(GOAL, restoration + rate * dt);
  if (plantMsgT > 0) plantMsgT -= dt;
  if (won) wonFor += dt; else if (restoration >= GOAL) { won = true; changes++; }
  refreshGhost();
}
export function applyStats() {
  broomHalf = 24 + 7 * lvl.width;                    // 48 cm wide broom to start
  stat.loadK = 20 * Math.pow(1.4, lvl.cap);          // moving pieces at the broom that halve walking speed
  stat.flickLen = 38 + 12 * lvl.flick;               // how far the head jabs forward on release
  stat.flickKick = 1 + 0.05 * lvl.flick;
  stat.walk = 220 * (1 + 0.12 * lvl.walk);
  col.suctionR = 110 + 32 * lvl.reach;
  col.throughput = 6 * Math.pow(1.45, lvl.rate);
  stat.blowForce = BLOW_FORCE * (1 + 0.25 * lvl.blowPower);
  stat.blowRange = blower.range + 45 * lvl.blowReach;
  stat.vacCap = VACUUM.capacity + 6 * lvl.vacCap;
  stat.vacForce = VACUUM.force * (1 + 0.25 * lvl.vacPull);
  stat.vacRange = VACUUM.reach + 30 * lvl.vacReach;
  stat.jetFuel = JET.fuel + 1.5 * lvl.jetFuel; stat.jetMul = 1 + 0.15 * lvl.jetThrust;
  helpers.stats.pieces = HELP.pieces + lvl.nosing; helpers.stats.speed = 1 + 0.15 * lvl.paws; helpers.stats.range = HELP.range + 150 * lvl.roam;
}
export const cost = u => Math.round(u.base * Math.pow(u.mul, lvl[u.id]));

// Ground regrowth
const GC = world.groundCell, GW = W / GC, GH = H / GC;
const GROW = 0.30, WILT = 0.15;        // per second

let broomHalf = 24;

// ───────────── State ─────────────
const X = new Float32Array(MAXN), Y = new Float32Array(MAXN);
const VX = new Float32Array(MAXN), VY = new Float32Array(MAXN);
const R = new Float32Array(MAXN), IM = new Float32Array(MAXN);
const SH = new Float32Array(MAXN);     // type + per-piece seed in the fraction
const TY = new Uint8Array(MAXN);
let N = 0, total = 1, binned = 0, tokens = 0, prog = 0, lamp = 0, suckCount = 0, suckVis = 0;

const FX = new Float32Array(MAXF), FY = new Float32Array(MAXF), FZ = new Float32Array(MAXF);
const FVX = new Float32Array(MAXF), FVY = new Float32Array(MAXF), FVZ = new Float32Array(MAXF);
const FR = new Float32Array(MAXF), FSH = new Float32Array(MAXF);
let NF = 0;

// The vacuum's pack: the types of the pieces in it, last in, first out. And what is in the air between nozzle and ground:
// swallowed pieces on their way up (only for the eye: they are in the pack already), and shots, which land as litter again.
const pack = [], GULP = 1, SHOT = 2, MAXA = 64;
const AX = new Float32Array(MAXA), AY = new Float32Array(MAXA), AZ = new Float32Array(MAXA), AVX = new Float32Array(MAXA), AVY = new Float32Array(MAXA), AVZ = new Float32Array(MAXA);
const AR = new Float32Array(MAXA), ASH = new Float32Array(MAXA), AAGE = new Float32Array(MAXA), AK = new Uint8Array(MAXA);
let NA = 0, inVac = 0, gulpWait = 0, shotWait = 0, firing = false, gulps = 0, shots = 0, vacVis = 0, fireVis = 0;
const packFull = () => pack.length >= stat.vacCap;

const green = new Float32Array(GW * GH), dirty = new Uint8Array(GW * GH), dtmp = new Uint8Array(GW * GH);
const greenPix = new Uint8Array(GW * GH), rooted = new Uint8Array(GW * GH);

const CS = 16;
const COLS = Math.ceil(W / CS), ROWS = Math.ceil(H / CS);
const cellStart = new Int32Array(COLS * ROWS + 1);
const cellFill = new Int32Array(COLS * ROWS);
const cellItems = new Int32Array(MAXN);
const ballCell = new Int32Array(MAXN);

let tool = BROOM, acting = false, trigger = false, liftHeld = false;      // trigger: the key is held; acting: and the tool answers (feet on the ground)
let pz = 0, pvz = 0, fuel = JET.fuel, thrusting = false, jetVis = 0, landings = 0;     // the jetpack: height and climb of the feet, seconds of fuel left
let px = START.x, py = START.y, ppx = px, ppy = py;
let yaw = START.yaw, pitch = START.pitch, yawSim = START.yaw;
let fx = 1, fy = 0;
let strokeT = -1, thrust = 0, broomDown = false, wasHeld = false;
let pax = 0, pay = 0, pbx = 0, pby = 0, broomPrevValid = false;
let load = 0, time = 0, blowCount = 0, liftVis = 0, blowVis = 0;
const keys = Object.create(null);

// ───────────── Spawn ─────────────
export function spawn(count) {
  if (!count) count = Math.round(W * H * DENSITY * (1 + 0.5 * (round - 1)));
  cleared = false;
  N = Math.min(count, MAXN); total = N; binned = 0; load = 0; NF = 0; tokens = 0;
  const clumps = [];
  for (let c = 0; c < level.clumps; c++) clumps.push([150 + rnd() * (W - 300), 120 + rnd() * (H - 240), 60 + rnd() * 130]);
  const keep = col.suctionR + 25;
  for (let i = 0; i < N; i++) {
    let u = rnd(), t = 0;
    while (t < TYPES.length - 1 && u > SHARE[t]) { u -= SHARE[t]; t++; }
    const T = TYPES[t];
    R[i] = T.rMin + rnd() * (T.rMax - T.rMin);
    IM[i] = 1 / (T.mass * (R[i] * R[i]) / 25);
    TY[i] = t; SH[i] = t + rnd() * 0.98;
    let x, y, tries = 0;
    do {
      if (rnd() < 0.45) {
        const c = clumps[(rnd() * clumps.length) | 0];
        const a = rnd() * 6.283, d = Math.sqrt(-2 * Math.log(1 - rnd())) * c[2] * 0.6;
        x = c[0] + Math.cos(a) * d; y = c[1] + Math.sin(a) * d;
      } else { x = rnd() * W; y = rnd() * H; }
      x = Math.min(W - 9, Math.max(9, x)); y = Math.min(H - 9, Math.max(9, y));
    } while (++tries < 30 && ((x - col.x) ** 2 + (y - col.y) ** 2 < keep * keep || (x - MACHINE.x) ** 2 + (y - MACHINE.y) ** 2 < (MACHINE.r + 10) ** 2));   // nothing starts inside the collector's reach
    X[i] = x; Y[i] = y; VX[i] = 0; VY[i] = 0;
  }
  for (let k = 0; k < 12; k++) { buildGrid(); solve(1); walls(); }
  broomPrevValid = false; helpers.forget();
}

// ───────────── Broad phase + solver (2D, on the ground) ─────────────
function buildGrid() {
  cellStart.fill(0);
  for (let i = 0; i < N; i++) {
    let cx = (X[i] / CS) | 0, cy = (Y[i] / CS) | 0;
    if (cx < 0) cx = 0; else if (cx >= COLS) cx = COLS - 1;
    if (cy < 0) cy = 0; else if (cy >= ROWS) cy = ROWS - 1;
    const c = cy * COLS + cx; ballCell[i] = c; cellStart[c + 1]++;
  }
  for (let c = 0, n = COLS * ROWS; c < n; c++) { cellStart[c + 1] += cellStart[c]; cellFill[c] = cellStart[c]; }
  for (let i = 0; i < N; i++) cellItems[cellFill[ballCell[i]]++] = i;
}

function pair(i, j) {
  const dx = X[j] - X[i], dy = Y[j] - Y[i];
  const rr = R[i] + R[j], d2 = dx * dx + dy * dy;
  if (d2 >= rr * rr) return;
  let d = Math.sqrt(d2), nx, ny;
  if (d > 1e-4) { nx = dx / d; ny = dy / d; } else { nx = 1; ny = 0; d = 0; }
  const imi = IM[i], imj = IM[j], ims = imi + imj;
  const pen = (rr - d) / ims;
  X[i] -= nx * pen * imi; Y[i] -= ny * pen * imi;
  X[j] += nx * pen * imj; Y[j] += ny * pen * imj;
  const vn = (VX[j] - VX[i]) * nx + (VY[j] - VY[i]) * ny;
  if (vn < 0) {
    const jimp = -(1 + REST) * vn / ims;
    VX[i] -= jimp * imi * nx; VY[i] -= jimp * imi * ny;
    VX[j] += jimp * imj * nx; VY[j] += jimp * imj * ny;
  }
}

function cellVsCell(a0, a1, c) {
  const b0 = cellStart[c], b1 = cellStart[c + 1];
  if (b0 === b1) return;
  for (let a = a0; a < a1; a++) { const i = cellItems[a]; for (let b = b0; b < b1; b++) pair(i, cellItems[b]); }
}

function solve(iters) {
  for (let it = 0; it < iters; it++) {
    for (let cy = 0; cy < ROWS; cy++) {
      for (let cx = 0; cx < COLS; cx++) {
        const c = cy * COLS + cx, a0 = cellStart[c], a1 = cellStart[c + 1];
        if (a0 === a1) continue;
        for (let a = a0; a < a1; a++) { const i = cellItems[a]; for (let b = a + 1; b < a1; b++) pair(i, cellItems[b]); }
        if (cx + 1 < COLS) cellVsCell(a0, a1, c + 1);
        if (cy + 1 < ROWS) {
          if (cx > 0) cellVsCell(a0, a1, c + COLS - 1);
          cellVsCell(a0, a1, c + COLS);
          if (cx + 1 < COLS) cellVsCell(a0, a1, c + COLS + 1);
        }
      }
    }
  }
}

function walls() {
  for (let i = 0; i < N; i++) {
    const r = R[i];
    if (X[i] < r) { X[i] = r; if (VX[i] < 0) VX[i] *= -WALL_REST; }
    else if (X[i] > W - r) { X[i] = W - r; if (VX[i] > 0) VX[i] *= -WALL_REST; }
    if (Y[i] < r) { Y[i] = r; if (VY[i] < 0) VY[i] *= -WALL_REST; }
    else if (Y[i] > H - r) { Y[i] = H - r; if (VY[i] > 0) VY[i] *= -WALL_REST; }
  }
}

// The collector's machine housing stands just beyond the hole: solid to litter and to the player.
const MACHINE = { x: collector.x + collector.intakeR + 46, y: collector.y, r: 36 };
function bump(cx, cy, pr) {                 // looks only at the cells around it; the margin covers what solve() moved since buildGrid()
  const reach = pr + 9 + 14;
  const x0 = Math.max(0, ((cx - reach) / CS) | 0), x1 = Math.min(COLS - 1, ((cx + reach) / CS) | 0), y0 = Math.max(0, ((cy - reach) / CS) | 0), y1 = Math.min(ROWS - 1, ((cy + reach) / CS) | 0);
  for (let gy = y0; gy <= y1; gy++) for (let k = cellStart[gy * COLS + x0], e = cellStart[gy * COLS + x1 + 1]; k < e; k++) {
    const i = cellItems[k], dx = X[i] - cx, dy = Y[i] - cy;
    const rr = pr + R[i], d2 = dx * dx + dy * dy; if (d2 >= rr * rr) continue;
    const d = Math.sqrt(d2) || 1, nx = dx / d, ny = dy / d;
    X[i] = cx + nx * rr; Y[i] = cy + ny * rr;
    const vn = VX[i] * nx + VY[i] * ny; if (vn < 0) { VX[i] -= (1 + WALL_REST) * vn * nx; VY[i] -= (1 + WALL_REST) * vn * ny; }
  }
}
// Litter bumps into bushes and tree trunks.
function trunks() {
  bump(MACHINE.x, MACHINE.y, MACHINE.r); helpers.bumpMounds(bump);
  for (let j = 0; j < NP; j++) { const r = PLANTS[PK[j]].radius; if (r) bump(PX[j], PY[j], r * (0.4 + 0.6 * PG[j])); }
}

// Swept kinematic capsule: the broom head (a segment) and the player's feet (a point).
function sweep(ax0, ay0, bx0, by0, ax1, ay1, bx1, by1, rad, kick) {
  const ma = Math.hypot(ax1 - ax0, ay1 - ay0), mb = Math.hypot(bx1 - bx0, by1 - by0);
  const k = Math.min(24, Math.max(1, Math.ceil(Math.max(ma, mb) / 3)));
  const vax = (ax1 - ax0) / DT, vay = (ay1 - ay0) / DT, vbx = (bx1 - bx0) / DT, vby = (by1 - by0) / DT;
  const pad = rad + 10;
  const minX = Math.min(ax0, ax1, bx0, bx1) - pad, maxX = Math.max(ax0, ax1, bx0, bx1) + pad;
  const minY = Math.min(ay0, ay1, by0, by1) - pad, maxY = Math.max(ay0, ay1, by0, by1) + pad;
  for (let s = 1; s <= k; s++) {
    const t = s / k;
    const ax = ax0 + (ax1 - ax0) * t, ay = ay0 + (ay1 - ay0) * t;
    const ex = bx0 + (bx1 - bx0) * t - ax, ey = by0 + (by1 - by0) * t - ay;
    const el2 = ex * ex + ey * ey || 1;
    for (let i = 0; i < N; i++) {
      const x = X[i], y = Y[i];
      if (x < minX || x > maxX || y < minY || y > maxY) continue;
      let u = ((x - ax) * ex + (y - ay) * ey) / el2;
      if (u < 0) u = 0; else if (u > 1) u = 1;
      const qx = ax + ex * u, qy = ay + ey * u;
      const dx = x - qx, dy = y - qy, rr = R[i] + rad, d2 = dx * dx + dy * dy;
      if (d2 >= rr * rr) continue;
      const d = Math.sqrt(d2);
      let nx, ny;
      if (d > 1e-4) { nx = dx / d; ny = dy / d; } else { nx = fx; ny = fy; }
      X[i] = qx + nx * rr; Y[i] = qy + ny * rr;
      const vn = (VX[i] - (vax + (vbx - vax) * u)) * nx + (VY[i] - (vay + (vby - vay) * u)) * ny;
      if (vn < 0) { VX[i] -= kick * vn * nx; VY[i] -= kick * vn * ny; }
    }
  }
}

// ───────────── The hedgehog sweepers ─────────────
const me = Object.freeze({ get x() { return px; }, get y() { return py; } });
const helpers = createHelpers({ W, H, DT, X, Y, VX, VY, R, max: MAXN, count: () => N, CS, COLS, ROWS, cellStart, cellItems, col, machine: MACHINE, puddleField, player: me,
  plants(visit) { for (let j = 0; j < NP; j++) { const pr = PLANTS[PK[j]].radius; if (pr) visit(PX[j], PY[j], pr * (0.4 + 0.6 * PG[j])); } } });
export const helperCount = () => helpers.n, helperBanked = () => helpers.banked;     // burrows here; pieces a hedgehog had its nose to and the collector has

// ───────────── One fixed step ─────────────
export function step(stepsLeft) {
  yawSim += (yaw - yawSim) / stepsLeft;
  fx = Math.cos(yawSim); fy = Math.sin(yawSim);

  // The jetpack: up while the key is held and there is fuel, fading out below the ceiling; down again without it.
  const jetKey = !!(keys.ShiftLeft || keys.ShiftRight || jetHeld);
  if (!jetKey) jetDry = false; else if (fuel <= 0) jetDry = true;     // an empty tank wants the key let go before it lights again
  thrusting = !!lvl.jet && jetKey && !jetDry && fuel > 0;
  if (thrusting) {
    fuel = Math.max(0, fuel - DT);
    const want = JET.climb * stat.jetMul * Math.min(1, Math.max(0, (JET.ceiling - pz) / JET.soft));
    pvz += Math.max(-JET.accel * DT, Math.min(JET.accel * DT, want - pvz));
  } else if (pz > 0) pvz = Math.max(-JET.fall, pvz - JET.gravity * DT);
  else if (lvl.jet && fuel < stat.jetFuel) fuel = Math.min(stat.jetFuel, fuel + JET.refill * DT);
  if (pz > 0 || pvz > 0) {
    pz += pvz * DT;
    if (pz <= 0) { if (pvz < -JET.hard) landings++; pz = 0; pvz = 0; } else if (pz > JET.ceiling) { pz = JET.ceiling; pvz = 0; }
  }
  const aloft = pz > JET.tools;
  if (aloft) { acting = false; wasHeld = false; firing = false; ghostKind = -1; } else acting = trigger;

  let mf = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0), ms = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
  if (mf || ms) {
    const l = Math.hypot(mf, ms), sp = (pz > 0 ? stat.walk * JET.speed * stat.jetMul : stat.walk / (1 + load / stat.loadK)) * (1 - VACUUM.slow * Math.min(1, pack.length / stat.vacCap)) * DT / l;
    px += (fx * mf + fy * ms) * sp; py += (fy * mf - fx * ms) * sp;
  }
  px = Math.min(W - PLAYER_R, Math.max(PLAYER_R, px)); py = Math.min(H - PLAYER_R, Math.max(PLAYER_R, py));
  if (pz < JET.low) {                                       // don't walk into the collector's hole
    const dx = px - col.x, dy = py - col.y, d = Math.hypot(dx, dy), m = col.intakeR + PLAYER_R;
    if (d < m) { if (d > 1e-3) { px = col.x + dx / d * m; py = col.y + dy / d * m; } else px = col.x - m; }
  }
  {                                                         // …or through its machine
    const m = MACHINE.r + PLAYER_R * 0.6, dx = px - MACHINE.x, dy = py - MACHINE.y, d2 = dx * dx + dy * dy;
    if (d2 < m * m && d2 > 1e-6) { const d = Math.sqrt(d2); px = MACHINE.x + dx / d * m; py = MACHINE.y + dy / d * m; }
  }
  for (let j = 0; j < NP; j++) {                            // …or through a trunk
    const pr = PLANTS[PK[j]].radius; if (!pr || PK[j] === 1 && pz > JET.bush) continue;      // a bush can be flown over, a tree cannot
    const m = pr * (0.4 + 0.6 * PG[j]) + PLAYER_R * 0.6, dx = px - PX[j], dy = py - PY[j], d2 = dx * dx + dy * dy;
    if (d2 < m * m && d2 > 1e-6) { const d = Math.sqrt(d2); px = PX[j] + dx / d * m; py = PY[j] + dy / d * m; }
  }
  if (pz < JET.low) for (let j = 0; j < helpers.n; j++) {   // …or over a burrow
    const m = HELP.mound + PLAYER_R * 0.6, dx = px - helpers.view.burrowX[j], dy = py - helpers.view.burrowY[j], d2 = dx * dx + dy * dy;
    if (d2 < m * m && d2 > 1e-6) { const d = Math.sqrt(d2); px += dx / d * (m - d); py += dy / d * (m - d); }
  }

  // Broom: carried in the air; hold to put it down and push; let go to flick it forward, then it lifts again.
  let kick = 1;
  if (tool === BROOM) {
    if (strokeT < 0) {
      thrust = 0;
      if (acting) { broomDown = true; wasHeld = true; }
      else if (wasHeld) { wasHeld = false; strokeT = 0; }
      else broomDown = false;
    }
    if (strokeT >= 0) {
      strokeT += DT; kick = stat.flickKick;
      if (strokeT < STROKE_OUT) { const u = strokeT / STROKE_OUT; thrust = stat.flickLen * u * (2 - u); broomDown = true; }
      else if (strokeT < STROKE_OUT + STROKE_BACK) { const u = (strokeT - STROKE_OUT) / STROKE_BACK; thrust = stat.flickLen * (1 - u * u * (3 - 2 * u)); broomDown = false; }
      else { strokeT = -1; thrust = 0; broomDown = false; }
    }
  } else { strokeT = -1; thrust = 0; broomDown = false; wasHeld = false; }
  const hx = px + fx * (BROOM_REACH + thrust), hy = py + fy * (BROOM_REACH + thrust);

  const blow = tool === BLOWER && acting;
  const nx0 = px + fx * NOZZLE, ny0 = py + fy * NOZZLE;
  const blowMul = blow ? Math.min(1, BLOW_CAP / Math.max(1, blowCount)) * stat.blowForce * DT : 0;
  if (tool !== VAC) firing = false; else if (firing) fire();
  const vac = tool === VAC && acting && !firing && !packFull();
  const vx0 = Math.min(W - 8, Math.max(8, px + fx * VACUUM.nozzle)), vy0 = Math.min(H - 8, Math.max(8, py + fy * VACUUM.nozzle));
  const vacR = stat.vacRange, vacR2 = vacR * vacR, vacNear2 = VACUUM.near * VACUUM.near;
  const vacMul = vac ? Math.min(1, VACUUM.share / Math.max(1, inVac)) * stat.vacForce * DT / Math.pow(3, VACUUM.heavy - 1) : 0;
  const blowR = stat.blowRange, R2 = blowR * blowR;
  const wash = thrusting && pz < JET.wash.height, washR = JET.wash.radius + pz * JET.wash.spread, washR2 = washR * washR, washMul = wash ? JET.wash.force * (1 - pz / JET.wash.height) * DT : 0;
  const cX = col.x, cY = col.y, sR = col.suctionR, sR2 = sR * sR, iR = col.intakeR;
  const suckMul = Math.min(1, col.capacity / Math.max(1, suckCount)) * col.strength * DT;
  const maxS2 = MAX_SPEED * MAX_SPEED;
  let moving = 0, inCone = 0, inSuck = 0, inPull = 0;
  const loadR2 = (broomHalf + 70) * (broomHalf + 70);

  for (let i = 0; i < N; i++) {
    let vx = VX[i], vy = VY[i], sucked = false;
    const im = IM[i] < 3 ? IM[i] : 3;                       // very light pieces don't get silly accelerations
    if (blow) {
      const bx = X[i] - nx0, by = Y[i] - ny0, d2 = bx * bx + by * by;
      if (d2 < R2 && d2 > 4) {
        const d = Math.sqrt(d2), c = (bx * fx + by * fy) / d;
        if (c > BLOW_COS) {
          const a = (c - BLOW_COS) / (1 - BLOW_COS), fall = 1 - d / blowR;
          const f = blowMul * fall * a * (2 - a) * im * im * im / 9 * (0.75 + 0.5 * rnd());     // im cubed: heavy pieces catch little wind
          const side = (rnd() * 2 - 1) * BLOW_SWIRL, ahead = 1 - BLOW_SPREAD;
          vx += (fx * ahead + bx / d * BLOW_SPREAD - fy * side) * f; vy += (fy * ahead + by / d * BLOW_SPREAD + fx * side) * f;
          inCone++;
        }
      }
    }
    if (wash) {                                             // the jets: away from under the feet
      const bx = X[i] - px, by = Y[i] - py, d2 = bx * bx + by * by;
      if (d2 < washR2 && d2 > 1) { const d = Math.sqrt(d2), f = washMul * (1 - d / washR) * im / d; vx += bx * f; vy += by * f; }
    }
    if (vac) {                                              // everything in the cone towards the nozzle, heavy pieces slowly
      const bx = vx0 - X[i], by = vy0 - Y[i], d2 = bx * bx + by * by;
      if (d2 < vacR2 && d2 > 1) {
        const d = Math.sqrt(d2);
        if (d2 < vacNear2 || -(bx * fx + by * fy) > VAC_COS * d) { const f = vacMul * (1 - d / vacR) * Math.pow(im, VACUUM.heavy) / d; vx += bx * f; vy += by * f; inPull++; }
      }
    }
    {                                                       // collector suction, with a little swirl
      const sx = cX - X[i], sy = cY - Y[i], d2 = sx * sx + sy * sy;
      if (d2 < sR2 && d2 > 1) {
        const d = Math.sqrt(d2), fall = 1 - d / sR;
        const f = suckMul * fall * fall * im * (d < iR ? d / iR : 1) / d;
        vx += (sx - sy * 0.3) * f; vy += (sy + sx * 0.3) * f;
        inSuck++; sucked = true;
      }
    }
    const s2 = vx * vx + vy * vy;
    if (s2 > 0) {
      let s = Math.sqrt(s2);
      if (s2 > maxS2) { vx *= MAX_SPEED / s; vy *= MAX_SPEED / s; s = MAX_SPEED; }
      const ns = s * DRAG_MUL[TY[i]] - FRICTION * DT;
      if (ns <= 0) { vx = 0; vy = 0; }
      else { const m = ns / s; vx *= m; vy *= m; X[i] += vx * DT; Y[i] += vy * DT; }
      // the collector's pull doesn't count as broom load
      if (s2 > 900 && !sucked) { const bx = X[i] - hx, by = Y[i] - hy; if (bx * bx + by * by < loadR2) moving++; }
    }
    VX[i] = vx; VY[i] = vy;
  }
  blowCount = inCone; suckCount = inSuck; inVac = inPull;
  load += ((broomDown ? moving : 0) - load) * 0.08;

  buildGrid();
  solve(ITER);
  trunks();
  walls();

  // feet step over litter: only the broom moves it
  ppx = px; ppy = py;

  if (broomDown) {
    const qx = -fy * broomHalf, qy = fx * broomHalf;
    const ax1 = hx + qx, ay1 = hy + qy, bx1 = hx - qx, by1 = hy - qy;
    if (!broomPrevValid) { pax = ax1; pay = ay1; pbx = bx1; pby = by1; broomPrevValid = true; }
    sweep(pax, pay, pbx, pby, ax1, ay1, bx1, by1, BROOM_R, kick);
    pax = ax1; pay = ay1; pbx = bx1; pby = by1;
  } else broomPrevValid = false;
  helpers.step();
  walls();
  if (vac) swallow(vx0, vy0);
}

// ───────────── The vacuum pack: in at the nozzle, out of the nozzle ─────────────
const mouthX = () => px + fx * VACUUM.mouth.fwd + fy * VACUUM.mouth.right, mouthY = () => py + fy * VACUUM.mouth.fwd - fx * VACUUM.mouth.right;
function take(i) {                         // piece i leaves the ground, and is not binned
  const l = --N;
  X[i] = X[l]; Y[i] = Y[l]; VX[i] = VX[l]; VY[i] = VY[l]; R[i] = R[l]; IM[i] = IM[l]; SH[i] = SH[l]; TY[i] = TY[l]; helpers.replaced(i, l, false);
}
function aloft(kind, x, y, z, vx, vy, vz, r, sh) {
  if (NA >= MAXA) return false;
  AX[NA] = x; AY[NA] = y; AZ[NA] = z; AVX[NA] = vx; AVY[NA] = vy; AVZ[NA] = vz; AR[NA] = r; ASH[NA] = sh; AK[NA] = kind; AAGE[NA] = 0; NA++; return true;
}
function swallow(x, y) {
  if ((gulpWait -= DT) > 0) return;
  gulpWait = 0; let best = -1, near = 1e9;
  for (let i = 0; i < N; i++) { const dx = X[i] - x, dy = Y[i] - y, d = Math.sqrt(dx * dx + dy * dy) - R[i]; if (d < VACUUM.gulp && d < near) { near = d; best = i; } }
  if (best < 0) return;
  pack.push(TY[best]); aloft(GULP, X[best], Y[best], R[best], X[best], Y[best], R[best], R[best], SH[best]); take(best);
  gulpWait = 1 / VACUUM.rate; gulps++; changes++;
}
function fire() {
  if ((shotWait -= DT) > 0) return;
  shotWait = 0; if (!pack.length) { firing = false; return; }
  const t = pack[pack.length - 1], T = TYPES[t], r = T.rMin + rnd() * (T.rMax - T.rMin), a = yawSim + (rnd() + rnd() - 1) * 2 * VACUUM.spread, v = VACUUM.speed * (0.95 + 0.1 * rnd());
  if (!aloft(SHOT, mouthX(), mouthY(), VACUUM.mouth.z, Math.cos(a) * v, Math.sin(a) * v, VACUUM.up * (0.9 + 0.2 * rnd()), r, t + rnd() * 0.98)) return;
  pack.pop(); shotWait = 1 / VACUUM.shots; shots++; changes++;
}
function rebound(k, x, y, r) {             // a shot against something that stands there
  const dx = AX[k] - x, dy = AY[k] - y, m = r + AR[k], d2 = dx * dx + dy * dy; if (d2 >= m * m) return;
  const d = Math.sqrt(d2) || 1, nx = dx / d, ny = dy / d, vn = AVX[k] * nx + AVY[k] * ny; AX[k] = x + nx * m; AY[k] = y + ny * m;
  if (vn < 0) { AVX[k] -= (1 + WALL_REST) * vn * nx; AVY[k] -= (1 + WALL_REST) * vn * ny; }
}
function updateAloft(dt) {
  for (let k = NA - 1; k >= 0; k--) {
    AAGE[k] += dt; let done = false;
    if (AK[k] === GULP) {                  // from where it lay (kept in AV) to the nozzle, wherever that is now
      const u = Math.min(1, AAGE[k] / VACUUM.rise), e = u * u; done = u >= 1;
      AX[k] = AVX[k] + (mouthX() - AVX[k]) * e; AY[k] = AVY[k] + (mouthY() - AVY[k]) * e; AZ[k] = AVZ[k] + (VACUUM.mouth.z - AVZ[k]) * e;
    } else {
      const keep = Math.exp(-VACUUM.drag * dt), r = AR[k]; AVX[k] *= keep; AVY[k] *= keep; AVZ[k] -= VACUUM.fall * dt;
      AX[k] += AVX[k] * dt; AY[k] += AVY[k] * dt; AZ[k] = Math.max(r, AZ[k] + AVZ[k] * dt);
      if (AX[k] < r || AX[k] > W - r) { AX[k] = Math.min(W - r, Math.max(r, AX[k])); AVX[k] *= -WALL_REST; }
      if (AY[k] < r || AY[k] > H - r) { AY[k] = Math.min(H - r, Math.max(r, AY[k])); AVY[k] *= -WALL_REST; }
      rebound(k, MACHINE.x, MACHINE.y, MACHINE.r);
      for (let j = 0; j < NP; j++) { const pr = PLANTS[PK[j]].radius; if (pr) rebound(k, PX[j], PY[j], pr * (0.4 + 0.6 * PG[j])); }
      if (AZ[k] < 26) for (let j = 0; j < helpers.n; j++) rebound(k, helpers.view.burrowX[j], helpers.view.burrowY[j], HELP.mound);
      if (AZ[k] <= r && N < MAXN) {        // down: litter like any other
        const t = ASH[k] | 0, T = TYPES[t]; X[N] = AX[k]; Y[N] = AY[k]; VX[N] = AVX[k] * VACUUM.land; VY[N] = AVY[k] * VACUUM.land; R[N] = r; IM[N] = 1 / (T.mass * r * r / 25); TY[N] = t; SH[N] = ASH[k]; N++; done = true;
      }
    }
    if (done) { const l = --NA; for (const a of [AX, AY, AZ, AVX, AVY, AVZ, AR, ASH, AK, AAGE]) a[k] = a[l]; }
  }
}
const aloftShots = () => { let n = 0; for (let k = 0; k < NA; k++) if (AK[k] === SHOT) n++; return n; };
function packed() {                        // by type, with what is in the air on its way out
  const n = TYPES.map(() => 0); for (const t of pack) n[t]++; for (let k = 0; k < NA; k++) if (AK[k] === SHOT) n[ASH[k] | 0]++; return n;
}
function emptyPack() { pack.length = 0; NA = 0; firing = false; inVac = 0; gulpWait = shotWait = 0; }
export function setFiring(on) { firing = !!on && tool === VAC && pack.length > 0; return firing; }     // empties the pack, piece by piece, until it is told to stop
export const toggleFiring = () => setFiring(!firing);

function bank(t) { const T = TYPES[t]; if (T.organic) organic += T.coin; else scrap += T.coin; restoration = Math.min(GOAL, restoration + 1); changes++; }

// The collector swallows what reaches its hole, up to its throughput; the rest queues at the rim.
export function collect(dt) {
  tokens = Math.min(Math.max(1, col.throughput * 0.2), tokens + col.throughput * dt);
  const iR = col.intakeR, iR2 = iR * iR;
  for (let i = N - 1; i >= 0; i--) {
    const dx = X[i] - col.x, dy = Y[i] - col.y, d2 = dx * dx + dy * dy;
    if (d2 >= iR2) continue;
    const d = Math.sqrt(d2) || 1;
    if (tokens < 1) {                                       // jammed: hold it at the rim
      X[i] = col.x + dx / d * iR; Y[i] = col.y + dy / d * iR;
      const vn = (VX[i] * dx + VY[i] * dy) / d;
      if (vn < 0) { VX[i] -= vn * dx / d; VY[i] -= vn * dy / d; }
      VX[i] *= 0.6; VY[i] *= 0.6;                           // settle the queue
      continue;
    }
    tokens--; bank(TY[i]);
    if (NF < MAXF) {
      FX[NF] = X[i]; FY[NF] = Y[i]; FZ[NF] = R[i];
      FVX[NF] = VX[i] * 0.3 - dx / d * 110; FVY[NF] = VY[i] * 0.3 - dy / d * 110; FVZ[NF] = 0;
      FR[NF] = R[i]; FSH[NF] = SH[i]; NF++;
    }
    const l = --N;
    X[i] = X[l]; Y[i] = Y[l]; VX[i] = VX[l]; VY[i] = VY[l];
    R[i] = R[l]; IM[i] = IM[l]; SH[i] = SH[l]; TY[i] = TY[l]; helpers.replaced(i, l, true);
    binned++; lamp = 1;
  }
}

export function updateFalling(dt) {
  updateAloft(dt);
  for (let i = NF - 1; i >= 0; i--) {
    FVZ[i] -= 980 * dt;
    FX[i] += FVX[i] * dt; FY[i] += FVY[i] * dt; FZ[i] += FVZ[i] * dt;
    const dx = FX[i] - col.x, dy = FY[i] - col.y, d = Math.hypot(dx, dy), m = Math.max(0, col.intakeR - FR[i]);
    if (d > m) { FX[i] = col.x + dx / d * m; FY[i] = col.y + dy / d * m; }
    if (FZ[i] < -PIT_DEPTH + 12) {
      const l = --NF;
      FX[i] = FX[l]; FY[i] = FY[l]; FZ[i] = FZ[l]; FVX[i] = FVX[l]; FVY[i] = FVY[l]; FVZ[i] = FVZ[l]; FR[i] = FR[l]; FSH[i] = FSH[l];
    }
  }
}

// Ground regrows wherever there has been no litter nearby for a while.
export function updateGround(dt) {
  rooted.fill(0);                                           // ground held green by the roots of what was planted
  for (let j = 0; j < NP; j++) {
    const rr = PLANTS[PK[j]].greenR * (0.3 + 0.7 * PG[j]), x0 = Math.max(0, ((PX[j] - rr) / GC) | 0), x1 = Math.min(GW - 1, ((PX[j] + rr) / GC) | 0);
    for (let y = Math.max(0, ((PY[j] - rr) / GC) | 0), y1 = Math.min(GH - 1, ((PY[j] + rr) / GC) | 0); y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const dx = (x + 0.5) * GC - PX[j], dy = (y + 0.5) * GC - PY[j]; if (dx * dx + dy * dy < rr * rr) rooted[y * GW + x] = 1;
    }
  }
  dirty.fill(0);
  for (let i = 0; i < N; i++) {
    let gx = (X[i] / GC) | 0, gy = (Y[i] / GC) | 0;
    if (gx >= GW) gx = GW - 1; if (gy >= GH) gy = GH - 1;
    dirty[gy * GW + gx] = 1;
  }
  for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {     // spread "dirty" two cells sideways…
    let v = 0;
    for (let k = Math.max(0, x - 2), e = Math.min(GW - 1, x + 2); k <= e; k++) v |= dirty[y * GW + k];
    dtmp[y * GW + x] = v;
  }
  const up = GROW * dt, down = WILT * dt;
  for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {     // …and two cells up and down
    let v = 0;
    for (let k = Math.max(0, y - 2), e = Math.min(GH - 1, y + 2); k <= e; k++) v |= dtmp[k * GW + x];
    const c = y * GW + x;
    const g = rooted[c] ? Math.min(1, green[c] + 2 * up) : v ? Math.max(0, green[c] - down) : Math.min(1, green[c] + up);
    green[c] = g; greenPix[c] = g * 255;
  }
  prog += (restoration / GOAL - prog) * Math.min(1, dt * 2);
}

// ───────────── Shopping and rounds ─────────────
function purchase(u, forOrganic = false) {
  const c = cost(u); if ((forOrganic ? organic : scrap) < c) return false;
  if (forOrganic) organic -= c; else scrap -= c; lvl[u.id]++; changes++; applyStats(); return true;
}
export function buy(i) { const u = UPGRADES[i]; return u ? purchase(u) : false; }
// What the shop has of the blower: nothing before the second level, then the tool, then its upgrades.
let blowerSold = false;
export function sellBlower(on) { blowerSold = on; }
export const blowerShop = () => (lvl.blower ? BLOWER_ITEMS.slice(1) : blowerSold ? BLOWER_ITEMS.slice(0, 1) : []);
export function buyBlower(id) { const u = blowerShop().find(b => b.id === id); return u ? purchase(u) : false; }
// What hedgehogs can learn, once there is one.
export const helperShop = () => (helpers.n ? HELPER_ITEMS : []);
export function buyHelper(id) { const u = helperShop().find(b => b.id === id); return u ? purchase(u, true) : false; }
// The vacuum pack: nothing before the third level, then the tool, then its upgrades.
let vacSold = false;
export function sellVac(on) { vacSold = on; }
export const vacShop = () => (lvl.vac ? VAC_ITEMS.slice(1) : vacSold ? VAC_ITEMS.slice(0, 1) : []);
export function buyVac(id) { const u = vacShop().find(b => b.id === id); return u ? purchase(u) : false; }
// The jetpack, the same way.
let jetSold = false, jetHeld = false, jetDry = false;
export function sellJet(on) { jetSold = on; }
export const jetShop = () => (lvl.jet ? JET_ITEMS.slice(1) : jetSold ? JET_ITEMS.slice(0, 1) : []);
export function buyJet(id) { const u = jetShop().find(b => b.id === id); if (!u || !purchase(u)) return false; if (id !== 'jetThrust') fuel = stat.jetFuel; return true; }
export function setThrust(on) { jetHeld = on; }           // for anything but the Shift keys, which step() reads itself
export const ownedTools = () => [BROOM, ...(lvl.blower ? [BLOWER] : []), ...(lvl.vac ? [VAC] : [])];
export function swapTool(by = 1) {       // broom → blower → vacuum → broom, of those that are owned
  const own = ownedTools(); if (own.length < 2) return false;
  acting = trigger = false; wasHeld = false; firing = false; tool = own[(Math.max(0, own.indexOf(tool)) + by + own.length) % own.length]; return true;
}
// Is the player at the gate, and may they go? → { to, open }, or null when they are not there. `back`: another level the same gate
// leads to, always open (in the middle of the chain).
export function atGate() {
  const dx = px - gate.x, dy = Math.max(0, Math.abs(py - gate.y) - gate.half);
  return dx * dx + dy * dy <= gate.near * gate.near ? { to: gate.to, open: !gate.needsWon || won || restoration >= GOAL, ...(gate.back ? { back: gate.back } : {}) } : null;
}
// What a save holds of the game, and putting it back. Litter comes back as a new scatter of as many pieces as were left.
export function snapshot() {
  const plants = []; for (let i = 0; i < NP; i++) plants.push([+PX[i].toFixed(1), +PY[i].toFixed(1), PK[i], +PG[i].toFixed(3), PS[i]]);
  const burrows = []; for (let i = 0; i < helpers.n; i++) burrows.push([+helpers.view.burrowX[i].toFixed(1), +helpers.view.burrowY[i].toFixed(1)]);
  return { scrap, organic, pack: packed(), lvl: { ...lvl }, place: { restoration, round, won: won || restoration >= GOAL, left: N, plants, burrows } };
}
export function restore({ scrap: s = 0, organic: o = 0, pack: held = [], lvl: levels = {}, place = null }) {
  restart(); scrap = s; organic = o;
  for (const k in lvl) lvl[k] = levels[k] || 0;
  if (lvl.blower) lvl.blower = 1; if (lvl.jet) lvl.jet = 1;
  if (lvl.vac) { lvl.vac = 1; TYPES.forEach((T, t) => { for (let k = held[t] || 0; k > 0; k--) pack.push(t); }); }
  applyStats(); fuel = stat.jetFuel;
  if (!place) { spawn(); return; }       // again: the collector's reach has changed
  round = place.round; restoration = Math.min(GOAL, place.restoration); won = place.won; wonFor = won ? Infinity : 0;
  for (const [x, y, k, g, seed] of place.plants) {
    if (NP >= MAXP || x < 0 || x > W || y < 0 || y > H) continue;
    PX[NP] = x; PY[NP] = y; PK[NP] = k; PG[NP] = g; PS[NP] = seed; NP++; planted[k]++;
  }
  for (const [i, [x, y]] of (place.burrows || []).entries()) if (x >= 0 && x <= W && y >= 0 && y <= H) helpers.add(x, y, 1 + i * 0.9);      // they come out one after the other
  spawn(place.left === null ? 0 : Math.max(1, place.left)); if (place.left === 0) { N = 0; cleared = !pack.length; }
  settleGround(); prog = restoration / GOAL; updatePlants(0);
}
export function restart() { helpers.clearAll(); emptyPack(); vacVis = fireVis = blowVis = jetVis = 0; pz = pvz = 0; thrusting = jetHeld = jetDry = trigger = acting = false; landings = 0; scrap = 0; organic = 0; restoration = 0; prog = 0; NP = 0; planted.fill(0); plantMsg = ''; green.fill(0); greenPix.fill(0); round = 1; won = false; wonFor = 0; ghostKind = -1; tool = BROOM; for (const k in lvl) lvl[k] = 0; applyStats(); fuel = stat.jetFuel; spawn(); px = ppx = START.x; py = ppy = START.y; yaw = yawSim = 0; }
export function nextMess() { if (!cleared) return; round++; spawn(); changes++; }
export function checkCleared() { if (!cleared && N === 0 && NF === 0 && total > 0 && !pack.length && !aloftShots()) cleared = true; return cleared; }

// ───────────── Input ─────────────
export { keys };                                            // KeyboardEvent.code → held?
export function setTool(t) { tool = t; }
export function setActing(on) { trigger = on; if (pz <= JET.tools) acting = on; }
export function setLift(on) { liftHeld = on; }
export function letGo() { acting = trigger = false; jetHeld = false; firing = false; wasHeld = false; liftHeld = false; ghostKind = -1; }      // drop the tool without a flick, plant nothing
export function turn(dYaw, dPitch) { yaw += dYaw; pitch = Math.max(-1.45, Math.min(1.2, pitch + dPitch)); }

// ───────────── Eased values that only the picture uses; once per rendered frame ─────────────
export function easeVisuals() {
  lamp *= 0.92;
  blowVis += ((tool === BLOWER && acting ? 1 : 0) - blowVis) * 0.2;
  jetVis += ((thrusting ? 1 : 0) - jetVis) * 0.25;
  vacVis += ((sucking() ? 1 : 0) - vacVis) * 0.2; fireVis += ((firing ? 1 : 0) - fireVis) * 0.25;
  liftVis += ((broomDown ? 0 : 1) - liftVis) * 0.3;
  suckVis += ((suckCount > 0 ? 1 : 0.25) - suckVis) * 0.08;
}
const sucking = () => tool === VAC && acting && !firing && !packFull();
export function snapVisuals() { jetVis = thrusting ? 1 : 0; vacVis = sucking() ? 1 : 0; fireVis = firing ? 1 : 0; blowVis = tool === BLOWER && acting ? 1 : 0; liftVis = broomDown ? 0 : 1; suckVis = suckCount > 0 ? 1 : 0.25; }
export function setTime(seconds) { time = seconds; }

// ───────────── Staging: poses and tests ─────────────
export function advance(seconds) {                          // play the game at a steady 60 fps
  for (let f = Math.round(seconds * 60); f > 0; f--) { step(2); step(1); collect(1 / 60); updatePlants(1 / 60); updateGround(1 / 60); updateFalling(1 / 60); easeVisuals(); }
}
export function herd(count, x, y, radius) {                 // move the nearest `count` pieces into a heap
  const near = Array.from({ length: N }, (_, i) => i).sort((a, b) => Math.hypot(X[a] - x, Y[a] - y) - Math.hypot(X[b] - x, Y[b] - y));
  for (const i of near.slice(0, count)) { const a = rnd() * 6.283, d = Math.sqrt(rnd()) * radius; X[i] = x + Math.cos(a) * d; Y[i] = y + Math.sin(a) * d; VX[i] = VY[i] = 0; }
  for (let k = 0; k < 40; k++) { buildGrid(); solve(1); walls(); }
}
export function collectWhere(test) {                        // bin every piece for which test(x, y) holds
  for (let i = N - 1; i >= 0; i--) {
    if (!test(X[i], Y[i])) continue;
    const l = --N; bank(TY[i]); binned++;
    X[i] = X[l]; Y[i] = Y[l]; VX[i] = VX[l]; VY[i] = VY[l]; R[i] = R[l]; IM[i] = IM[l]; SH[i] = SH[l]; TY[i] = TY[l]; helpers.replaced(i, l, false);
  }
}
export function settleGround() { for (let k = 0; k < 80; k++) updateGround(0.25); }
export function forceRestoration(p) { setProg(p); green.fill(p); greenPix.fill(Math.round(p * 255)); }
export function setProg(p) { prog = p; restoration = p * GOAL; }

// Test hooks (window.__set / window.__bench). bench times raw physics steps while walking the broom around;
// packed = true puts everything in one dense heap and ploughs through it (the worst case).
export function set(o) {
  if ('x' in o) px = ppx = o.x; if ('y' in o) py = ppy = o.y;
  if ('yaw' in o) yaw = yawSim = o.yaw; if ('pitch' in o) pitch = o.pitch;
  if ('tool' in o) setTool(o.tool); if ('acting' in o) acting = trigger = o.acting;
  if ('z' in o) { pz = o.z; pvz = 0; } if ('fuel' in o) fuel = o.fuel; if ('thrust' in o) { jetHeld = o.thrust; thrusting = !!lvl.jet && o.thrust && fuel > 0; }
  if ('keys' in o) { for (const k in keys) keys[k] = false; for (const k of o.keys) keys[k] = true; }
  if ('pack' in o) { emptyPack(); pack.push(...o.pack); }                    // types
  if ('firing' in o) setFiring(o.firing);
  if ('clear' in o) { binned += N; N = 0; helpers.forget(); }                 // pretend everything was collected
  if ('coins' in o) scrap = o.coins;
  if ('organic' in o) organic = o.organic;
  if ('plants' in o) for (const q of o.plants) { if (plant(q[2], q[0], q[1], true)) PG[NP - 1] = q[3] ?? 1; }
  if ('burrows' in o) for (const [x, y] of o.burrows) dig(x, y, true);
  if ('plant' in o) plant(o.plant);
  if ('restoration' in o) restoration = o.restoration;
  if ('lvl' in o) { Object.assign(lvl, o.lvl); applyStats(); }
  if ('buy' in o) buy(o.buy);
  if ('next' in o) { cleared = true; nextMess(); }
  if ('pieces' in o) { N = o.pieces.length; total = N; binned = 0; o.pieces.forEach((q, i) => { X[i] = q[0]; Y[i] = q[1]; VX[i] = VY[i] = 0; const T = TYPES[q[2] || 0]; R[i] = (T.rMin + T.rMax) / 2; IM[i] = 1 / (T.mass * R[i] * R[i] / 25); TY[i] = q[2] || 0; SH[i] = TY[i] + 0.5; }); helpers.forget(); }
  if ('dump' in o) return { X: Array.from(X.subarray(0, N)), Y: Array.from(Y.subarray(0, N)) };
  if ('x' in o || 'y' in o || 'yaw' in o || 'pieces' in o) broomPrevValid = false;
  let gsum = 0; for (let i = 0; i < green.length; i++) gsum += green[i];
  return { x: Math.round(px), y: Math.round(py), live: N, binned, prog: +prog.toFixed(2), green: +(gsum / green.length).toFixed(2), inReach: suckCount,
    coins: scrap, round, cleared, load: +load.toFixed(1), broomDown, thrust: +thrust.toFixed(1), walk: stat.walk, broomHalf, lvl: { ...lvl },
    organic, plants: NP, restoration: +restoration.toFixed(1), rate: +plantRate.toFixed(2), msg: plantMsgT > 0 ? plantMsg : '' };
}
export function bench(count = 3000, steps = 360, packed = false) {
  spawn(count); setTool(BROOM); acting = trigger = true; liftHeld = false;
  const cx = packed ? 600 : W / 2, rx = packed ? 330 : 600, ry = packed ? 280 : 380;
  if (packed) {
    const rad = Math.sqrt(count) * 8;
    for (let i = 0; i < N; i++) { const a = rnd() * 6.283, d = Math.sqrt(rnd()) * rad; X[i] = cx + Math.cos(a) * d; Y[i] = H / 2 + Math.sin(a) * d; }
    for (let k = 0; k < 60; k++) { buildGrid(); solve(1); walls(); }
  }
  const pos = i => [cx + Math.sin(i / 60) * rx, H / 2 + Math.cos(i / 43) * ry];
  [px, py] = pos(0); ppx = px; ppy = py; broomPrevValid = false;
  const t0 = performance.now();
  for (let i = 1; i <= steps; i++) {
    const [nx, ny] = pos(i);
    yaw = yawSim = Math.atan2(ny - py, nx - px); px = nx; py = ny;
    step(1); collect(DT);
  }
  const ms = (performance.now() - t0) / steps;
  return { count, packed, msPerStep: +ms.toFixed(3), msPerFrameAt60: +(ms * 2).toFixed(3) };
}

// ───────────── The seam between game and renderer: live, read-only ─────────────
export const view = Object.freeze({
  W, H, GW, GH, greenPix, col,                              // greenPix: GW*GH bytes, 0 bare … 255 regrown
  X, Y, R, SH, get N() { return N; },                       // litter; SH = type index + per-piece seed in the fraction
  FX, FY, FZ, FR, FSH, get NF() { return NF; },             // pieces falling into the pit
  player: Object.freeze({
    get x() { return px; }, get y() { return py; }, get yaw() { return yaw; }, get yawSim() { return yawSim; },
    get pitch() { return pitch; }, eye: EYE, get z() { return pz; },      // z: the feet above the ground, cm (the jetpack)
  }),
  broom: Object.freeze({
    get down() { return broomDown; }, get thrust() { return thrust; }, get halfWidth() { return broomHalf; },
    get lift() { return liftVis; },                         // 0 on the ground … 1 carried
    get load() { return Math.min(1, load / (stat.loadK * 2)); },   // 0 … 1
  }),
  get prog() { return prog; }, get tool() { return tool; }, get acting() { return acting; },
  get blowing() { return blowVis; },                        // 0 … 1, eased: the blower's trigger
  blower: Object.freeze({ get range() { return stat.blowRange; }, halfAngle: blower.halfAngle, nozzle: NOZZLE, get power() { return stat.blowForce / BLOW_FORCE; } }),   // cm from the nozzle, radians, cm ahead of the player
  // The vacuum pack: cm from the nozzle, radians, pieces in it, how many fit, no room left; trigger and cannon 0 … 1, eased; how many
  // pieces went in and out so far; where on the ground it pulls to and where the nozzle is held (cm from the player); and what is
  // in the air: n, X, Y, Z, R, SH as above, kind (1 on its way in, 2 a shot), VX, VY of a shot.
  vac: Object.freeze({
    get reach() { return stat.vacRange; }, halfAngle: VACUUM.halfAngle, get load() { return pack.length; }, get capacity() { return stat.vacCap; }, get full() { return packFull(); },
    get sucking() { return vacVis; }, get firing() { return fireVis; }, get gulps() { return gulps; }, get shots() { return shots; }, get power() { return stat.vacForce / VACUUM.force; },
    nozzle: VACUUM.nozzle, mouth: Object.freeze({ ...VACUUM.mouth }),
    air: Object.freeze({ get n() { return NA; }, X: AX, Y: AY, Z: AZ, R: AR, SH: ASH, kind: AK, VX: AVX, VY: AVY }),
  }),
  // The jetpack: has one; jets 0 … 1, eased; fuel left 0 … 1; feet above the ground and as high as it goes, cm; climb, cm/s; hard landings so far.
  jet: Object.freeze({
    get owned() { return !!lvl.jet; }, get thrust() { return jetVis; }, get on() { return thrusting; }, get fuel() { return fuel / stat.jetFuel; }, get seconds() { return stat.jetFuel; },
    get height() { return pz; }, ceiling: JET.ceiling, get climb() { return pvz; }, get landings() { return landings; }, washHeight: JET.wash.height,
  }),
  get ghost() { return ghostKind < 0 ? null : ghost; },     // while a plant key is held: { x, y, kind, ok, greenR, why }
  get lamp() { return lamp; }, get suckCount() { return suckCount; }, get suckVis() { return suckVis; },
  get time() { return time; },                              // seconds
  // what the player planted. K: 0 flower patch, 1 bush, 2 tree. G: growth 0 … 1. S: per-plant seed 0..1
  plants: Object.freeze({ get n() { return NP; }, X: PX, Y: PY, K: PK, G: PG, S: PS }),
  // hedgehogs, one per burrow: n, X, Y, yaw, state (HELPER in helpers.js: 0 asleep on its doorstep, 1 walking to a piece, 2 pushing,
  // 3 making way for the player, 4 walking home), phase (cm walked), burrowX, burrowY, burrowYaw (where the door faces), held (pieces before its nose)
  helpers: helpers.view,
});
// What the HUD shows.
export const economy = Object.freeze({
  get scrap() { return scrap; }, get organic() { return organic; }, get coins() { return scrap; },
  get restoration() { return restoration; }, get rate() { return plantRate; }, get won() { return won || restoration >= GOAL; }, get wonFor() { return wonFor; },   // seconds since; Infinity if it was won before this visit
  get message() { return plantMsgT > 0 ? plantMsg : ''; }, planted,
  get round() { return round; }, get cleared() { return cleared; },
  get binned() { return binned; }, get total() { return total; }, get live() { return N; },
});

applyStats();
