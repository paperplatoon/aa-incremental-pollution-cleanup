// What happened since the last frame, as sound cues. Pure: no Web Audio, no DOM; imports cleanly in Node.
// Reads the game's `view` and `economy`, never writes them. The returned frame and its events are reused every
// call: use them at once, don't keep them.
import { lvl as gameLevels, TYPES, PLANTS, MAXF, DT } from '../sim.js';
import { broom as BROOM } from '../layout.js';

const SAMPLE = 200;                        // pieces watched for movement
const MOVING = 30, IMPOSSIBLE = 2000;      // cm/s: slower counts as still; faster means the slot was handed to another piece
const SMOOTH = { push: 0.05, walk: 0.08, moving: 0.10 };   // seconds; a frame holds 0–4 physics steps, so raw speeds flicker
const JUMP = { player: 100, pieces: 30, restoration: 5, plants: 3 };   // more than this in one frame is a load or a reset, not play
const STROKE_OUT = 0.14, SHORTEST_FLICK = 38;   // the flick: its duration and its reach before any upgrade (see sim.js)
const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);

export function createDirector({ levels = gameLevels } = {}) {
  const lastX = new Float32Array(SAMPLE), lastY = new Float32Array(SAMPLE);
  const lastFSH = new Float32Array(MAXF), matched = new Uint8Array(MAXF);
  const lastPlanted = [0, 0, 0], levelIds = Object.keys(levels);
  const pool = [];
  const frame = {
    events: [],                            // { type, strength, litter, organic, kind, afterFlick }
    pushSpeed: 0, walkSpeed: 0,            // cm/s
    load: 0, suction: 0, prog: 0,          // 0..1
    movingPieces: 0,                       // estimate for the whole clearing
    movingMix: new Float32Array(TYPES.length),   // …and how many of each litter type
    suctionDist: 0, suctionPan: 0,         // cm to the collector; -1 left … 1 right of where the player looks
    headGreen: 0, footGreen: 0,            // 0 mud … 1 grass, under the broom and underfoot
  };
  let fresh = true, sampled = 0, lastNF = 0, lastN = 0;
  let binned = 0, scrap = 0, organic = 0, levelSum = 0, round = 0, restoration = 0, cleared = false, won = false, message = '';
  let px = 0, py = 0, hx = 0, hy = 0, down = false, thrust = 0;

  function emit(type) {
    const n = frame.events.length, e = pool[n] || (pool[n] = {});
    e.type = type; e.strength = 1; e.litter = -1; e.organic = false; e.kind = -1; e.afterFlick = false;
    frame.events.push(e); return e;
  }
  const sumLevels = () => { let s = 0; for (const id of levelIds) s += levels[id]; return s; };
  function greenAt(view, x, y) {
    const { GW, GH } = view, gx = Math.min(GW - 1, Math.max(0, (x / view.W * GW) | 0)), gy = Math.min(GH - 1, Math.max(0, (y / view.H * GH) | 0));
    return view.greenPix[gy * GW + gx] / 255;
  }

  function jumped(view, economy, dt) {
    let plants = 0; for (let k = 0; k < 3; k++) { const d = economy.planted[k] - lastPlanted[k]; if (d < 0) return true; plants += d; }
    const swallowed = economy.binned - binned, newRound = economy.round - round;
    if (newRound < 0 || newRound > 1 || plants > JUMP.plants || economy.restoration < restoration - 0.01) return true;
    if (Math.hypot(view.player.x - px, view.player.y - py) > JUMP.player || sumLevels() < levelSum) return true;
    if (newRound) return false;
    return swallowed < 0 || swallowed > JUMP.pieces || view.N > lastN
      || economy.restoration - restoration > swallowed + economy.rate * dt * 2 + JUMP.restoration;
  }

  // One event per swallowed piece. The count comes from `binned`; the types from the falling pieces that were not
  // falling last frame (the list is reordered as pieces land, so its tail is not a safe place to look).
  function bankedEvents(view, economy) {
    let left = economy.binned - binned, gain = 0;
    if (left <= 0) return 0;
    matched.fill(0, 0, lastNF);
    for (let i = view.NF - 1; i >= 0 && left > 0; i--) {
      const s = view.FSH[i]; let old = false;
      for (let j = 0; j < lastNF; j++) if (!matched[j] && lastFSH[j] === s) { matched[j] = 1; old = true; break; }
      if (old) continue;
      const e = emit('banked'); e.litter = Math.min(TYPES.length - 1, s | 0); e.organic = !!TYPES[e.litter].organic; left--;
      if (!e.organic) gain += TYPES[e.litter].coin;
    }
    while (left-- > 0) {                   // not identifiable: go by which purse filled
      const e = emit('banked'); e.organic = economy.organic > organic; e.litter = e.organic ? 0 : 1;
      if (!e.organic) gain += 1;
    }
    return gain;
  }

  function remember(view, economy, headX, headY) {
    const p = view.player, n = Math.min(SAMPLE, view.N);
    for (let i = 0; i < n; i++) { lastX[i] = view.X[i]; lastY[i] = view.Y[i]; }
    sampled = n; lastN = view.N;
    lastNF = view.NF; for (let i = 0; i < lastNF; i++) lastFSH[i] = view.FSH[i];
    for (let k = 0; k < 3; k++) lastPlanted[k] = economy.planted[k];
    binned = economy.binned; scrap = economy.scrap; organic = economy.organic; levelSum = sumLevels(); round = economy.round;
    restoration = economy.restoration; cleared = economy.cleared; won = economy.won; message = economy.message;
    px = p.x; py = p.y; hx = headX; hy = headY; down = view.broom.down; thrust = view.broom.thrust;
  }

  function update(view, economy, dt) {
    const p = view.player, b = view.broom, yaw = p.yawSim, fx = Math.cos(yaw), fy = Math.sin(yaw);
    const headX = p.x + fx * (BROOM.reach + b.thrust), headY = p.y + fy * (BROOM.reach + b.thrust);
    frame.events.length = 0;
    frame.load = clamp01(b.load); frame.suction = clamp01(view.suckVis); frame.prog = clamp01(view.prog);
    frame.headGreen = greenAt(view, headX, headY); frame.footGreen = greenAt(view, p.x, p.y);
    const cx = view.col.x - p.x, cy = view.col.y - p.y, cd = Math.hypot(cx, cy);
    frame.suctionDist = cd;
    frame.suctionPan = cd > 1 ? (cx * Math.sin(p.yaw) - cy * Math.cos(p.yaw)) / cd : 0;   // the player's right is (sin yaw, -cos yaw)

    if (fresh || jumped(view, economy, dt)) {                // shown as found
      fresh = false; frame.pushSpeed = frame.walkSpeed = frame.movingPieces = 0; frame.movingMix.fill(0);
      remember(view, economy, headX, headY); return frame;
    }

    if (economy.round > round) emit('mess-arrived');
    else {
      const gain = bankedEvents(view, economy);
      if (sumLevels() > levelSum && economy.scrap < scrap + gain) emit('bought');
    }
    for (let k = 0; k < PLANTS.length; k++) if (economy.planted[k] > lastPlanted[k]) emit('planted').kind = k;
    if (economy.message && economy.message !== message) emit('refused');

    if (b.thrust > 0 && thrust === 0) {                      // let go: from the first bit of travel, how fast the jab is
      const u = Math.min(4, Math.max(1, Math.round(dt / DT))) * DT / STROKE_OUT;
      const speed = 2 * Math.max(SHORTEST_FLICK, b.thrust / (u * (2 - u))) / STROKE_OUT;
      if (!down) emit('sweep-down');
      emit('flick').strength = clamp01(0.65 * speed / 1100 + 0.35 * b.halfWidth / 70);
    } else if (b.down && !down) emit('sweep-down');
    else if (!b.down && down) emit('sweep-lift').afterFlick = b.thrust > 0 || thrust > 0;

    if (economy.cleared && !cleared) emit('cleared');
    if (economy.won && !won) emit('won');

    if (dt > 0) {
      const push = b.down && down ? Math.hypot(headX - hx, headY - hy) / dt : 0;
      frame.pushSpeed = b.down ? frame.pushSpeed + (push - frame.pushSpeed) * (1 - Math.exp(-dt / SMOOTH.push)) : 0;
      if (frame.pushSpeed < 0.5) frame.pushSpeed = 0;
      frame.walkSpeed += (Math.hypot(p.x - px, p.y - py) / dt - frame.walkSpeed) * (1 - Math.exp(-dt / SMOOTH.walk));
      if (frame.walkSpeed < 0.5) frame.walkSpeed = 0;
      const n = economy.round > round ? 0 : Math.min(sampled, view.N), ease = 1 - Math.exp(-dt / SMOOTH.moving), mix = frame.movingMix;
      const lo = (MOVING * dt) ** 2, hi = (IMPOSSIBLE * dt) ** 2, each = n ? view.N / n * ease : 0;
      let total = 0;
      for (let t = 0; t < mix.length; t++) mix[t] *= 1 - ease;
      for (let i = 0; i < n; i++) {
        const dx = view.X[i] - lastX[i], dy = view.Y[i] - lastY[i], d2 = dx * dx + dy * dy;
        if (d2 > lo && d2 < hi) mix[view.SH[i] | 0] += each;
      }
      for (let t = 0; t < mix.length; t++) { if (mix[t] < 0.01) mix[t] = 0; total += mix[t]; }
      frame.movingPieces = total;
    }
    remember(view, economy, headX, headY);
    return frame;
  }
  return { update, reset() { fresh = true; } };
}
