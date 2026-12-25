// The whole simulation and economy. No DOM, no WebGL: imports cleanly in Node.
// Renderers read the `view` object at the bottom and nothing else. Input goes through the setters.
import { world, player, broom, blower, collector, TOOL, rng, puddleField } from './layout.js';

// ───────────── World (1 unit = 1 cm; x,y is the ground, z is up) ─────────────
const { W, H } = world;
const DENSITY = 500 / (2000 * 1200);      // pieces per cm² on the first mess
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
const DRAG_MUL = TYPES.map(t => Math.exp(-t.drag * DT));
const FRICTION = 60;
const REST = 0.15;
const WALL_REST = 0.3;

// ───────────── Tuning: player and tools ─────────────
const EYE = player.eye, PLAYER_R = player.radius, START = player.start;
const BROOM_R = broom.radius;
const BROOM_REACH = broom.reach;
const STROKE_OUT = 0.14, STROKE_BACK = 0.24;
const BLOW_RANGE = blower.range;
const BLOW_COS = Math.cos(blower.halfAngle);
const BLOW_FORCE = 5200;
const BLOW_CAP = 220;
const NOZZLE = blower.nozzle;
const { BROOM, BLOWER } = TOOL;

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
export const lvl = { width: 0, cap: 0, flick: 0, walk: 0, reach: 0, rate: 0 };
const stat = { walk: 0, loadK: 0, flickLen: 0, flickKick: 1 };
let scrap = 0, organic = 0, round = 1, cleared = false;   // scrap (cans, bags, foam) buys tools; organic matter (paper, apples) buys plants

// ───────────── Planting: living things that restore the clearing on their own, for good ─────────────
// rate: restoration points per second when mature. grow: seconds to maturity. radius: trunk the litter bumps into
// (0 = none). greenR: how far its roots keep the ground green, whatever lies on it.
export const PLANTS = [
  { id: 'flower', name: 'Wildflower patch', what: 'slow, steady restoration', base: 6,  mul: 1.18, rate: 0.15, grow: 25,  radius: 0,  greenR: 70,  space: 40 },
  { id: 'bush',   name: 'Berry bush',       what: 'restores faster',          base: 20, mul: 1.22, rate: 0.5,  grow: 50,  radius: 20, greenR: 120, space: 70 },
  { id: 'tree',   name: 'Young tree',       what: 'restores the most',        base: 55, mul: 1.28, rate: 1.6,  grow: 100, radius: 12, greenR: 220, space: 130 },
];
export const GOAL = 2500;                 // restoration points for a fully restored clearing; each piece binned is 1
export const MAXP = 200;
const PX = new Float32Array(MAXP), PY = new Float32Array(MAXP), PG = new Float32Array(MAXP), PS = new Float32Array(MAXP);
const PK = new Uint8Array(MAXP), planted = [0, 0, 0];
let NP = 0, restoration = 0, plantRate = 0, plantMsg = '', plantMsgT = 0;
const PLANT_REACH = 115;                  // planted this far ahead of the player
export const plantCost = k => Math.round(PLANTS[k].base * Math.pow(PLANTS[k].mul, planted[k]));
export function plantSpot() { return { x: px + Math.cos(yawSim) * PLANT_REACH, y: py + Math.sin(yawSim) * PLANT_REACH }; }
export function canPlant(k, x, y) {       // '' when fine, else why not
  const P = PLANTS[k]; if (!P) return 'nothing to plant';
  if (NP >= MAXP) return 'the clearing is full';
  if (x < 35 || x > W - 35 || y < 35 || y > H - 35) return 'too close to the fence';
  if (Math.hypot(x - col.x, y - col.y) < col.intakeR + 90) return 'too close to the collector';
  if (puddleField(x, y) > -0.08) return "can't plant in a puddle";
  for (let i = 0; i < NP; i++) if (Math.hypot(x - PX[i], y - PY[i]) < (P.space + PLANTS[PK[i]].space) / 2) return 'too close to another plant';
  return '';
}
export function plant(k, x, y, free = false) {
  if (x === undefined) ({ x, y } = plantSpot());
  let why = canPlant(k, x, y);
  if (!why && !free && organic < plantCost(k)) why = 'not enough organic matter';
  if (why) { plantMsg = why; plantMsgT = 2.5; return false; }
  if (!free) organic -= plantCost(k);
  PX[NP] = x; PY[NP] = y; PK[NP] = k; PG[NP] = 0; PS[NP] = rnd(); NP++; planted[k]++;
  plantMsg = ''; return true;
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
}
export function applyStats() {
  broomHalf = 24 + 7 * lvl.width;                    // 48 cm wide broom to start
  stat.loadK = 20 * Math.pow(1.4, lvl.cap);          // moving pieces at the broom that halve walking speed
  stat.flickLen = 38 + 12 * lvl.flick;               // how far the head jabs forward on release
  stat.flickKick = 1 + 0.05 * lvl.flick;
  stat.walk = 220 * (1 + 0.12 * lvl.walk);
  col.suctionR = 110 + 32 * lvl.reach;
  col.throughput = 6 * Math.pow(1.45, lvl.rate);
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

const green = new Float32Array(GW * GH), dirty = new Uint8Array(GW * GH), dtmp = new Uint8Array(GW * GH);
const greenPix = new Uint8Array(GW * GH), rooted = new Uint8Array(GW * GH);

const CS = 16;
const COLS = Math.ceil(W / CS), ROWS = Math.ceil(H / CS);
const cellStart = new Int32Array(COLS * ROWS + 1);
const cellFill = new Int32Array(COLS * ROWS);
const cellItems = new Int32Array(MAXN);
const ballCell = new Int32Array(MAXN);

let tool = BROOM, acting = false, liftHeld = false;
let px = START.x, py = START.y, ppx = px, ppy = py;
let yaw = START.yaw, pitch = START.pitch, yawSim = START.yaw;
let fx = 1, fy = 0;
let strokeT = -1, thrust = 0, broomDown = false, wasHeld = false;
let pax = 0, pay = 0, pbx = 0, pby = 0, broomPrevValid = false;
let load = 0, time = 0, blowCount = 0, liftVis = 0;
const keys = Object.create(null);

// ───────────── Spawn ─────────────
export function spawn(count) {
  if (!count) count = Math.round(W * H * DENSITY * (1 + 0.5 * (round - 1)));
  cleared = false;
  N = Math.min(count, MAXN); total = N; binned = 0; load = 0; NF = 0; tokens = 0;
  const clumps = [];
  for (let c = 0; c < 7; c++) clumps.push([150 + rnd() * (W - 300), 120 + rnd() * (H - 240), 60 + rnd() * 130]);
  const keep = col.suctionR + 25;
  for (let i = 0; i < N; i++) {
    let u = rnd(), t = 0;
    while (t < TYPES.length - 1 && u > TYPES[t].share) { u -= TYPES[t].share; t++; }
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
  broomPrevValid = false;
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
function bump(cx, cy, pr) {
  const reach = pr + 9;
  for (let i = 0; i < N; i++) {
    const dx = X[i] - cx; if (dx > reach || dx < -reach) continue;
    const dy = Y[i] - cy; if (dy > reach || dy < -reach) continue;
    const rr = pr + R[i], d2 = dx * dx + dy * dy; if (d2 >= rr * rr) continue;
    const d = Math.sqrt(d2) || 1, nx = dx / d, ny = dy / d;
    X[i] = cx + nx * rr; Y[i] = cy + ny * rr;
    const vn = VX[i] * nx + VY[i] * ny; if (vn < 0) { VX[i] -= (1 + WALL_REST) * vn * nx; VY[i] -= (1 + WALL_REST) * vn * ny; }
  }
}
// Litter bumps into bushes and tree trunks.
function trunks() {
  bump(MACHINE.x, MACHINE.y, MACHINE.r);
  for (let j = 0; j < NP; j++) {
    const pr0 = PLANTS[PK[j]].radius; if (!pr0) continue;
    const pr = pr0 * (0.4 + 0.6 * PG[j]), cx = PX[j], cy = PY[j], reach = pr + 9;
    for (let i = 0; i < N; i++) {
      const dx = X[i] - cx; if (dx > reach || dx < -reach) continue;
      const dy = Y[i] - cy; if (dy > reach || dy < -reach) continue;
      const rr = pr + R[i], d2 = dx * dx + dy * dy; if (d2 >= rr * rr) continue;
      const d = Math.sqrt(d2) || 1, nx = dx / d, ny = dy / d;
      X[i] = cx + nx * rr; Y[i] = cy + ny * rr;
      const vn = VX[i] * nx + VY[i] * ny; if (vn < 0) { VX[i] -= (1 + WALL_REST) * vn * nx; VY[i] -= (1 + WALL_REST) * vn * ny; }
    }
  }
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

// ───────────── One fixed step ─────────────
export function step(stepsLeft) {
  yawSim += (yaw - yawSim) / stepsLeft;
  fx = Math.cos(yawSim); fy = Math.sin(yawSim);

  let mf = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0), ms = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
  if (mf || ms) {
    const l = Math.hypot(mf, ms), sp = stat.walk / (1 + load / stat.loadK) * DT / l;
    px += (fx * mf + fy * ms) * sp; py += (fy * mf - fx * ms) * sp;
  }
  px = Math.min(W - PLAYER_R, Math.max(PLAYER_R, px)); py = Math.min(H - PLAYER_R, Math.max(PLAYER_R, py));
  {                                                         // don't walk into the collector's hole
    const dx = px - col.x, dy = py - col.y, d = Math.hypot(dx, dy), m = col.intakeR + PLAYER_R;
    if (d < m) { if (d > 1e-3) { px = col.x + dx / d * m; py = col.y + dy / d * m; } else px = col.x - m; }
  }
  {                                                         // …or through its machine
    const m = MACHINE.r + PLAYER_R * 0.6, dx = px - MACHINE.x, dy = py - MACHINE.y, d2 = dx * dx + dy * dy;
    if (d2 < m * m && d2 > 1e-6) { const d = Math.sqrt(d2); px = MACHINE.x + dx / d * m; py = MACHINE.y + dy / d * m; }
  }
  for (let j = 0; j < NP; j++) {                            // …or through a trunk
    const pr = PLANTS[PK[j]].radius; if (!pr) continue;
    const m = pr * (0.4 + 0.6 * PG[j]) + PLAYER_R * 0.6, dx = px - PX[j], dy = py - PY[j], d2 = dx * dx + dy * dy;
    if (d2 < m * m && d2 > 1e-6) { const d = Math.sqrt(d2); px = PX[j] + dx / d * m; py = PY[j] + dy / d * m; }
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
  const blowMul = blow ? Math.min(1, BLOW_CAP / Math.max(1, blowCount)) * BLOW_FORCE * DT : 0;
  const R2 = BLOW_RANGE * BLOW_RANGE;
  const cX = col.x, cY = col.y, sR = col.suctionR, sR2 = sR * sR, iR = col.intakeR;
  const suckMul = Math.min(1, col.capacity / Math.max(1, suckCount)) * col.strength * DT;
  const maxS2 = MAX_SPEED * MAX_SPEED;
  let moving = 0, inCone = 0, inSuck = 0;
  const loadR2 = (broomHalf + 70) * (broomHalf + 70);

  for (let i = 0; i < N; i++) {
    let vx = VX[i], vy = VY[i], sucked = false;
    const im = IM[i] < 3 ? IM[i] : 3;                       // very light pieces don't get silly accelerations
    if (blow) {
      const bx = X[i] - nx0, by = Y[i] - ny0, d2 = bx * bx + by * by;
      if (d2 < R2 && d2 > 4) {
        const d = Math.sqrt(d2), c = (bx * fx + by * fy) / d;
        if (c > BLOW_COS) {
          const a = (c - BLOW_COS) / (1 - BLOW_COS), fall = 1 - d / BLOW_RANGE;
          const f = blowMul * fall * a * (2 - a) * im * (0.75 + 0.5 * rnd());
          vx += (fx * 0.7 + bx / d * 0.3) * f; vy += (fy * 0.7 + by / d * 0.3) * f;
          inCone++;
        }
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
  blowCount = inCone; suckCount = inSuck;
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
  walls();
}

function bank(t) { const T = TYPES[t]; if (T.organic) organic += T.coin; else scrap += T.coin; restoration = Math.min(GOAL, restoration + 1); }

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
    R[i] = R[l]; IM[i] = IM[l]; SH[i] = SH[l]; TY[i] = TY[l];
    binned++; lamp = 1;
  }
}

export function updateFalling(dt) {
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
export function buy(i) {
  const u = UPGRADES[i]; if (!u) return false;
  const c = cost(u); if (scrap < c) return false;
  scrap -= c; lvl[u.id]++; applyStats(); return true;
}
export function restart() { scrap = 0; organic = 0; restoration = 0; prog = 0; NP = 0; planted.fill(0); plantMsg = ''; green.fill(0); greenPix.fill(0); round = 1; for (const k in lvl) lvl[k] = 0; applyStats(); spawn(); px = ppx = 200; py = ppy = H / 2; yaw = yawSim = 0; }
export function nextMess() { if (!cleared) return; round++; spawn(); }
export function checkCleared() { if (!cleared && N === 0 && NF === 0 && total > 0) cleared = true; return cleared; }

// ───────────── Input ─────────────
export { keys };                                            // KeyboardEvent.code → held?
export function setTool(t) { tool = t; }
export function setActing(on) { acting = on; }
export function setLift(on) { liftHeld = on; }
export function letGo() { acting = false; wasHeld = false; liftHeld = false; }      // drop the tool without a flick
export function turn(dYaw, dPitch) { yaw += dYaw; pitch = Math.max(-1.45, Math.min(1.2, pitch + dPitch)); }

// ───────────── Eased values that only the picture uses; once per rendered frame ─────────────
export function easeVisuals() {
  lamp *= 0.92;
  if (tool === BROOM) liftVis += ((broomDown ? 0 : 1) - liftVis) * 0.3;
  suckVis += ((suckCount > 0 ? 1 : 0.25) - suckVis) * 0.08;
}
export function snapVisuals() { liftVis = broomDown ? 0 : 1; suckVis = suckCount > 0 ? 1 : 0.25; }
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
    X[i] = X[l]; Y[i] = Y[l]; VX[i] = VX[l]; VY[i] = VY[l]; R[i] = R[l]; IM[i] = IM[l]; SH[i] = SH[l]; TY[i] = TY[l];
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
  if ('tool' in o) setTool(o.tool); if ('acting' in o) acting = o.acting;
  if ('keys' in o) { for (const k in keys) keys[k] = false; for (const k of o.keys) keys[k] = true; }
  if ('clear' in o) { binned += N; N = 0; }                 // pretend everything was collected
  if ('coins' in o) scrap = o.coins;
  if ('organic' in o) organic = o.organic;
  if ('plants' in o) for (const q of o.plants) { if (plant(q[2], q[0], q[1], true)) PG[NP - 1] = q[3] ?? 1; }
  if ('plant' in o) plant(o.plant);
  if ('restoration' in o) restoration = o.restoration;
  if ('lvl' in o) { Object.assign(lvl, o.lvl); applyStats(); }
  if ('buy' in o) buy(o.buy);
  if ('next' in o) { cleared = true; nextMess(); }
  if ('pieces' in o) { N = o.pieces.length; total = N; binned = 0; o.pieces.forEach((q, i) => { X[i] = q[0]; Y[i] = q[1]; VX[i] = VY[i] = 0; const T = TYPES[q[2] || 0]; R[i] = (T.rMin + T.rMax) / 2; IM[i] = 1 / (T.mass * R[i] * R[i] / 25); TY[i] = q[2] || 0; SH[i] = TY[i] + 0.5; }); }
  if ('dump' in o) return { X: Array.from(X.subarray(0, N)), Y: Array.from(Y.subarray(0, N)) };
  if ('x' in o || 'y' in o || 'yaw' in o || 'pieces' in o) broomPrevValid = false;
  let gsum = 0; for (let i = 0; i < green.length; i++) gsum += green[i];
  return { x: Math.round(px), y: Math.round(py), live: N, binned, prog: +prog.toFixed(2), green: +(gsum / green.length).toFixed(2), inReach: suckCount,
    coins: scrap, round, cleared, load: +load.toFixed(1), broomDown, thrust: +thrust.toFixed(1), walk: stat.walk, broomHalf, lvl: { ...lvl },
    organic, plants: NP, restoration: +restoration.toFixed(1), rate: +plantRate.toFixed(2), msg: plantMsgT > 0 ? plantMsg : '' };
}
export function bench(count = 3000, steps = 360, packed = false) {
  spawn(count); setTool(BROOM); acting = true; liftHeld = false;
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
    get pitch() { return pitch; }, eye: EYE,
  }),
  broom: Object.freeze({
    get down() { return broomDown; }, get thrust() { return thrust; }, get halfWidth() { return broomHalf; },
    get lift() { return liftVis; },                         // 0 on the ground … 1 carried
    get load() { return Math.min(1, load / (stat.loadK * 2)); },   // 0 … 1
  }),
  get prog() { return prog; }, get tool() { return tool; }, get acting() { return acting; },
  get lamp() { return lamp; }, get suckCount() { return suckCount; }, get suckVis() { return suckVis; },
  get time() { return time; },                              // seconds
  // what the player planted. K: 0 flower patch, 1 bush, 2 tree. G: growth 0 … 1. S: per-plant seed 0..1
  plants: Object.freeze({ get n() { return NP; }, X: PX, Y: PY, K: PK, G: PG, S: PS }),
});
// What the HUD shows.
export const economy = Object.freeze({
  get scrap() { return scrap; }, get organic() { return organic; }, get coins() { return scrap; },
  get restoration() { return restoration; }, get rate() { return plantRate; }, get won() { return restoration >= GOAL; },
  get message() { return plantMsgT > 0 ? plantMsg : ''; }, planted,
  get round() { return round; }, get cleared() { return cleared; },
  get binned() { return binned; }, get total() { return total; }, get live() { return N; },
});

applyStats();
