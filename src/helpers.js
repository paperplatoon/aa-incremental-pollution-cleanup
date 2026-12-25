// The hedgehog sweepers: small animals that live in burrows, fetch litter within their range and nose it to the collector.
// Pure behaviour on the simulation's own arrays; no DOM, no WebGL, no randomness. sim.js owns the one instance and steps it.
export const MAXH = 6;                     // MAXB in save.js
export const HELPER = { NAP: 0, WALK: 1, PUSH: 2, ASIDE: 3, HOME: 4 };      // view.helpers.state
export const HELP = {
  radius: 11, nose: 15, mound: 30, door: 44,         // cm: its body; how far ahead its nose pushes; the solid part of the burrow; the doorstep, from the burrow's middle towards the collector
  push: 45, walk: 74, hurry: 150,          // cm/s: with litter before its nose, without, out of the player's way (all but the last × quicker paws)
  turn: 5, turnHurry: 11,                  // rad/s
  pieces: 3, range: 450,                   // before upgrades: pieces it noses along at once; how far from the burrow it fetches them
  shift: 20, overtime: 25, nap: 6, bored: 2,         // s: at work, longest it finishes a push after that, asleep, asleep again when there is nothing to do
  shy: 80, calm: 100, keep: 45,            // cm to the player: steps aside, goes back to work, never nearer
  giveUp: 2, skip: 12, longest: 30,        // s without progress before it tries another piece; how long it leaves that one alone; longest walk to one piece
  deep: 0.3,                               // puddle field it does not walk into
  release: 0.75,                           // share of the collector's reach at which the suction takes over
};
const { NAP, WALK, PUSH, ASIDE, HOME } = HELPER, CELL = 25, BLOCKED = 16, HOLE = 15, BODY = HELP.radius, MAXE = 64, TAU = Math.PI * 2;

// s: { W, H, DT, X, Y, VX, VY, R, max, count(), CS, COLS, ROWS, cellStart, cellItems, col, machine, puddleField, player: { x, y }, plants(visit(x, y, r)) }
export function createHelpers(s) {
  const { W, H, DT, X, Y, VX, VY, R, col, machine } = s, GW = Math.ceil(W / CELL), GH = Math.ceil(H / CELL), CELLS = GW * GH;
  const f = () => new Float32Array(MAXH), hx = f(), hy = f(), yaw = f(), phase = f(), bx = f(), by = f(), byaw = f(), state = new Uint8Array(MAXH);
  const timer = f(), shift = f(), since = f(), oldX = f(), oldY = f(), oldLeft = f(), dodge = f(), dodgeWay = f().fill(1), aimX = f(), aimY = f(), look = f(), goalX = f(), goalY = f();
  const target = new Int32Array(MAXH).fill(-1), hand = new Int32Array(MAXH * MAXE), held = new Int32Array(MAXH), detour = new Uint8Array(MAXH);
  const shun = new Float64Array(s.max), nosed = new Uint8Array(s.max);       // per piece: left alone until; has been pushed by one of us
  const stats = { pieces: HELP.pieces, speed: 1, range: HELP.range };
  let n = 0, clock = 0, banked = 0, px = s.player.x, py = s.player.y, pvx = 0, pvy = 0, lastX = 0, lastY = 0;

  // ───────────── Finding the way: a coarse cost map, and floods over it that hold the distance to a goal ─────────────
  const cost = new Uint8Array(CELLS), wet = new Uint8Array(CELLS), queue = new Int32Array(CELLS), queued = new Uint8Array(CELLS);
  const toCollector = new Float32Array(CELLS), route = Array.from({ length: MAXH }, () => new Float32Array(CELLS)), out = { x: 0, y: 0 };
  const notch = { x: (col.x + machine.x) / 2, y: col.y };                  // between the hole and the machine: a dead end
  let mapped = false;
  for (let c = 0; c < CELLS; c++) wet[c] = s.puddleField((c % GW + 0.5) * CELL, ((c / GW | 0) + 0.5) * CELL) > HELP.deep ? 1 : 0;
  const cellAt = (x, y) => Math.min(GH - 1, Math.max(0, (y / CELL) | 0)) * GW + Math.min(GW - 1, Math.max(0, (x / CELL) | 0));
  function block(x, y, r, as = BLOCKED) {
    for (let gy = Math.max(0, ((y - r) / CELL) | 0), y1 = Math.min(GH - 1, ((y + r) / CELL) | 0); gy <= y1; gy++) for (let gx = Math.max(0, ((x - r) / CELL) | 0), x1 = Math.min(GW - 1, ((x + r) / CELL) | 0); gx <= x1; gx++) {
      const dx = (gx + 0.5) * CELL - x, dy = (gy + 0.5) * CELL - y; if (dx * dx + dy * dy < r * r) cost[gy * GW + gx] = as;
    }
  }
  function flood(field, x, y) {
    field.fill(1e9); let a = 0, b = 0, waiting = 1; const c0 = cellAt(x, y); field[c0] = 0; queue[b++] = c0; queued[c0] = 1;
    while (waiting) {
      const c = queue[a]; a = (a + 1) % CELLS; waiting--; queued[c] = 0; const cx = c % GW, cy = (c / GW) | 0, d = field[c];
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const nx = cx + i, ny = cy + j; if (!(i || j) || nx < 0 || ny < 0 || nx >= GW || ny >= GH) continue;
        const e = ny * GW + nx, w = d + CELL * (i && j ? 1.4142 : 1) * (cost[c] + cost[e]) * 0.5;
        if (w < field[e] - 0.01) { field[e] = w; if (!queued[e]) { queued[e] = 1; queue[b] = e; b = (b + 1) % CELLS; waiting++; } }
      }
    }
  }
  function map() {
    mapped = true;
    for (let c = 0; c < CELLS; c++) cost[c] = wet[c] ? BLOCKED : 1;
    s.plants((x, y, r) => block(x, y, r + BODY + 8)); block(col.x, col.y, col.intakeR + BODY + 6, HOLE); block(machine.x, machine.y, machine.r + BODY + 6); block(notch.x, notch.y, 38);
    for (let i = 0; i < n; i++) block(bx[i], by[i], HELP.mound + BODY + 2);
    flood(toCollector, col.x, col.y); for (let i = 0; i < n; i++) detour[i] = 0;
  }
  function clear(x0, y0, x1, y1, litter = false) {         // nothing in the way on the straight line? The hole is where litter has to go, but not a hedgehog
    const d = Math.hypot(x1 - x0, y1 - y0), k = Math.ceil(d / 12);
    for (let i = 0; i < k; i++) { const c = cost[cellAt(x0 + (x1 - x0) * i / k, y0 + (y1 - y0) * i / k)]; if (c !== 1 && !(litter && c === HOLE)) return false; }
    return true;
  }
  function towards(field, x, y, gx, gy) {  // → out: the farthest point ahead on the way to (gx, gy) that can be walked to in a straight line
    out.x = gx; out.y = gy; const litter = field === toCollector; if (Math.hypot(gx - x, gy - y) < 30 || clear(x, y, gx, gy, litter)) return;
    let c = cellAt(x, y);
    for (let k = 0; k < 30; k++) {
      let best = c; const cx = c % GW, cy = (c / GW) | 0;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const nx = cx + i, ny = cy + j; if (nx >= 0 && ny >= 0 && nx < GW && ny < GH && field[ny * GW + nx] < field[best]) best = ny * GW + nx; }
      if (best === c) return; c = best;
      const ax = (c % GW + 0.5) * CELL, ay = ((c / GW | 0) + 0.5) * CELL;
      if (k > 1 && !clear(x, y, ax, ay, litter)) return;
      out.x = ax; out.y = ay;
    }
  }

  // ───────────── Which piece next ─────────────
  function behind(p) {                     // where it has to stand to nose piece p towards the collector → out
    towards(toCollector, X[p], Y[p], col.x, col.y);
    const dx = out.x - X[p], dy = out.y - Y[p], d = Math.hypot(dx, dy) || 1, k = HELP.nose + R[p] + 3;
    out.x = X[p] - dx / d * k; out.y = Y[p] - dy / d * k; return out;
  }
  const taken = (h, p) => { for (let k = 0; k < n; k++) { if (k === h) continue; if (target[k] >= 0 && Math.hypot(X[target[k]] - X[p], Y[target[k]] - Y[p]) < 30) return true; for (let e = 0; e < held[k]; e++) if (hand[k * MAXE + e] === p) return true; } return false; };
  function choose(h) {                     // the nearest piece in range that it can get behind; -1: none
    const near = col.suctionR * HELP.release + 8, r2 = stats.range * stats.range;
    for (let tries = 0; tries < 12; tries++) {
      let best = -1, bd = 1e9;
      for (let i = 0, N = s.count(); i < N; i++) {
        const dx = X[i] - hx[h], dy = Y[i] - hy[h], d = dx * dx + dy * dy; if (d >= bd) continue;
        const ax = X[i] - bx[h], ay = Y[i] - by[h]; if (ax * ax + ay * ay > r2 || shun[i] > clock) continue;
        const cx = X[i] - col.x, cy = Y[i] - col.y; if (cx * cx + cy * cy < near * near) continue;
        const qx = X[i] - px, qy = Y[i] - py; if (qx * qx + qy * qy < 130 * 130 || VX[i] * VX[i] + VY[i] * VY[i] > 1600) continue;
        bd = d; best = i;
      }
      if (best < 0) return -1;
      behind(best);
      if (out.x > BODY + 2 && out.x < W - BODY - 2 && out.y > BODY + 2 && out.y < H - BODY - 2 && cost[cellAt(out.x, out.y)] === 1 && cost[cellAt(X[best], Y[best])] === 1 && !taken(h, best)) return best;
      shun[best] = clock + 4;              // against the fence, in deep water, somebody else's: leave it to the broom
    }
    return -1;
  }

  // ───────────── Changing its mind ─────────────
  const enter = (h, st) => { state[h] = st; timer[h] = 0; since[h] = 0; oldX[h] = hx[h]; oldY[h] = hy[h]; oldLeft[h] = 1e9; look[h] = 0; };
  function seek(h) {
    held[h] = 0; target[h] = -1;
    if (shift[h] >= HELP.shift) return goHome(h);
    const p = choose(h); if (p < 0) return state[h] === NAP ? rest(h, HELP.bored) : goHome(h);
    target[h] = p; behind(p); goalX[h] = X[p]; goalY[h] = Y[p]; detour[h] = 0; enter(h, WALK);
  }
  function goHome(h) { held[h] = 0; target[h] = -1; detour[h] = 0; enter(h, HOME); }
  function rest(h, seconds) { held[h] = 0; target[h] = -1; enter(h, NAP); timer[h] = seconds; shift[h] = 0; hx[h] = doorX(h); hy[h] = doorY(h); }
  const doorX = h => bx[h] + Math.cos(byaw[h]) * HELP.door, doorY = h => by[h] + Math.sin(byaw[h]) * HELP.door;
  function stuck(h) {                      // no headway: leave this one alone, step sideways, think again
    if (target[h] >= 0) shun[target[h]] = clock + HELP.skip; for (let e = 0; e < held[h]; e++) shun[hand[h * MAXE + e]] = clock + HELP.skip;
    dodge[h] = 0.7; dodgeWay[h] = -dodgeWay[h];
    if (state[h] === HOME) { detour[h] = 0; enter(h, HOME); } else { state[h] = WALK; seek(h); }
  }

  // ───────────── Moving ─────────────
  function go(h, dx, dy, speed, turn) {    // heads that way; a sharp turn slows it down
    const d = Math.hypot(dx, dy); if (d < 1e-4) return;
    let a = Math.atan2(dy, dx) - yaw[h]; a -= Math.round(a / TAU) * TAU;
    if (dodge[h] > 0) { dodge[h] -= DT; a += dodgeWay[h] * 1.5; }
    const most = turn * DT; yaw[h] += Math.max(-most, Math.min(most, a));
    const v = speed * Math.max(0, Math.cos(a)) ** 2; hx[h] += Math.cos(yaw[h]) * v * DT; hy[h] += Math.sin(yaw[h]) * v * DT;
  }
  function out_of(h, x, y, m) { const dx = hx[h] - x, dy = hy[h] - y, d2 = dx * dx + dy * dy; if (d2 < m * m) { const d = Math.sqrt(d2) || 1; hx[h] = x + (d2 ? dx / d : 1) * m; hy[h] = y + dy / d * m; } }
  let me = 0; const trunk = (x, y, r) => out_of(me, x, y, r + BODY - 2);
  function solid(h) {
    me = h; s.plants(trunk); out_of(h, machine.x, machine.y, machine.r + BODY); out_of(h, col.x, col.y, col.intakeR + BODY); out_of(h, notch.x, notch.y, 36 + BODY);
    for (let k = 0; k < n; k++) {
      out_of(h, bx[k], by[k], HELP.mound + BODY - 1);
      if (k !== h) out_of(h, hx[k], hy[k], state[k] === NAP ? 24 : 27);
    }
    if (state[h] !== NAP) out_of(h, px, py, HELP.keep);
    hx[h] = Math.min(W - BODY - 1, Math.max(BODY + 1, hx[h])); hy[h] = Math.min(H - BODY - 1, Math.max(BODY + 1, hy[h]));
  }
  // Its body against the litter around it: what it has in hand is pushed ahead, the rest it shoulders aside.
  function touch(h, vx, vy, fx, fy) {
    const { CS, COLS, ROWS, cellStart, cellItems } = s, N = s.count(), reach = 30, base = h * MAXE; let crowd = 0;
    for (let e = held[h] - 1; e >= 0; e--) {                               // what slipped away, and what the suction has
      const p = hand[base + e], dx = X[p] - hx[h], dy = Y[p] - hy[h], ahead = dx * fx + dy * fy, d = Math.hypot(dx, dy);
      const taken = Math.hypot(X[p] - col.x, Y[p] - col.y) < col.suctionR * HELP.release && clear(X[p], Y[p], col.x, col.y, true);
      if (taken || d > 50 || ahead < 0) hand[base + e] = hand[base + --held[h]];
    }
    const x0 = Math.max(0, ((hx[h] - reach) / CS) | 0), x1 = Math.min(COLS - 1, ((hx[h] + reach) / CS) | 0), y0 = Math.max(0, ((hy[h] - reach) / CS) | 0), y1 = Math.min(ROWS - 1, ((hy[h] + reach) / CS) | 0);
    for (let cy = y0; cy <= y1; cy++) for (let c = cy * COLS + x0, ce = cy * COLS + x1; c <= ce; c++) for (let k = cellStart[c]; k < cellStart[c + 1]; k++) {
      const p = cellItems[k]; if (p >= N) continue;                        // the grid may be one collect() old
      const dx = X[p] - hx[h], dy = Y[p] - hy[h], ahead = dx * fx + dy * fy, lat = dy * fx - dx * fy, d2 = dx * dx + dy * dy; let rr = BODY + R[p]; if (d2 > reach * reach) continue;
      let mine = false; for (let e = 0; e < held[h]; e++) if (hand[base + e] === p) { mine = true; break; }
      if (!mine && state[h] === PUSH && held[h] < Math.min(MAXE, stats.pieces) && d2 < (rr + 9) * (rr + 9) && ahead > 0.6 * Math.sqrt(d2) && shun[p] <= clock) { hand[base + held[h]++] = p; mine = true; }
      if (mine) {
        rr = HELP.nose + R[p];
        nosed[p] = 1; const pull = Math.max(-22, Math.min(22, -lat * 4)) - (VY[p] * fx - VX[p] * fy); VX[p] -= fy * pull * 0.2; VY[p] += fx * pull * 0.2;      // paws keep it before the nose
        if (d2 < rr * rr) { const d = Math.sqrt(d2) || 1, nx = dx / d, ny = dy / d; X[p] = hx[h] + nx * rr; Y[p] = hy[h] + ny * rr; const vn = (VX[p] - vx) * nx + (VY[p] - vy) * ny; if (vn < 0) { VX[p] -= vn * nx; VY[p] -= vn * ny; } }
      } else if (p !== target[h] || state[h] !== WALK) {
        if (ahead > 0 && VX[p] * fx + VY[p] * fy > 12) crowd++;
        if (d2 < rr * rr) { const side = lat < 0 ? -1 : 1, need = Math.min(1.2, Math.sqrt(Math.max(0, rr * rr - ahead * ahead)) - Math.abs(lat)); X[p] -= fy * side * need; Y[p] += fx * side * need; }
      }
    }
    return crowd;                          // others that the ones in hand are shoving along
  }

  function live(h) {
    const fromX = hx[h], fromY = hy[h], away = Math.hypot(hx[h] - px, hy[h] - py), speed = stats.speed;
    if (state[h] === NAP) { if ((timer[h] -= DT) <= 0) { seek(h); if (state[h] !== NAP) yaw[h] = byaw[h]; } return; }
    shift[h] += DT; since[h] += DT; timer[h] += DT;
    if (state[h] !== ASIDE && away < HELP.shy) { held[h] = 0; target[h] = -1; enter(h, ASIDE); }
    if (state[h] === ASIDE) {
      if (away > HELP.calm) seek(h);
      else {
        let dx = (hx[h] - px) / (away || 1), dy = (hy[h] - py) / (away || 1); const v = Math.hypot(pvx, pvy);
        if (v > 30) { const side = pvx * dy - pvy * dx < 0 ? -1 : 1; dx = dx * 0.5 - pvy / v * side; dy = dy * 0.5 + pvx / v * side; }                            // out of the way, not ahead of it
        if (hx[h] < 40 && dx < 0 || hx[h] > W - 40 && dx > 0) dx *= -0.4; if (hy[h] < 40 && dy < 0 || hy[h] > H - 40 && dy > 0) dy *= -0.4;                        // the fence is there
        const v0 = HELP.hurry * DT / (Math.hypot(dx, dy) || 1); hx[h] += dx * v0; hy[h] += dy * v0;
        let a = Math.atan2(dy, dx) - yaw[h]; a -= Math.round(a / TAU) * TAU; yaw[h] += Math.max(-HELP.turnHurry * DT, Math.min(HELP.turnHurry * DT, a));
      }
    } else if (state[h] === HOME) {
      const x = doorX(h), y = doorY(h), d = Math.hypot(x - hx[h], y - hy[h]);
      if (d < 7) return rest(h, HELP.nap);
      if ((look[h] -= DT) <= 0) { look[h] = 0.2; if (!detour[h] && d > 30 && !clear(hx[h], hy[h], x, y)) { flood(route[h], x, y); detour[h] = 1; } detour[h] ? towards(route[h], hx[h], hy[h], x, y) : (out.x = x, out.y = y); aimX[h] = out.x; aimY[h] = out.y; }
      go(h, aimX[h] - hx[h], aimY[h] - hy[h], HELP.walk * speed, HELP.turn);
    } else if (state[h] === WALK) {
      const p = target[h];
      if (p < 0 || p >= s.count() || Math.hypot(X[p] - goalX[h], Y[p] - goalY[h]) > 25) { seek(h); return; }
      if ((look[h] -= DT) <= 0) {
        look[h] = 0.1; behind(p); let gx = out.x, gy = out.y; const d = Math.hypot(gx - hx[h], gy - hy[h]);
        if (d < 6) {                       // in place: turn to face it, then push
          let a = Math.atan2(Y[p] - hy[h], X[p] - hx[h]) - yaw[h]; a -= Math.round(a / TAU) * TAU; look[h] = 0;
          if (Math.abs(a) < 0.25) { enter(h, PUSH); held[h] = 1; hand[h * MAXE] = p; } else yaw[h] += Math.sign(a) * HELP.turn * DT; return;
        }
        if (d > 45 && !detour[h] && !clear(hx[h], hy[h], gx, gy)) { flood(route[h], gx, gy); detour[h] = 1; }
        if (d > 45 && detour[h]) { towards(route[h], hx[h], hy[h], gx, gy); gx = out.x; gy = out.y; }
        else {                             // coming from the wrong side: round the piece, not over it
          const ux = X[p] - gx, uy = Y[p] - gy, ul = Math.hypot(ux, uy) || 1, rx = hx[h] - X[p], ry = hy[h] - Y[p], on = (rx * ux + ry * uy) / ul, side = (ry * ux - rx * uy) / ul;
          if (on > -8 && Math.abs(side) < 26) { const k = side < 0 ? -30 : 30; gx = X[p] - uy / ul * k - ux / ul * 14; gy = Y[p] + ux / ul * k - uy / ul * 14; }
        }
        aimX[h] = gx; aimY[h] = gy;
      }
      go(h, aimX[h] - hx[h], aimY[h] - hy[h], HELP.walk * speed * Math.min(1, 0.35 + Math.hypot(aimX[h] - hx[h], aimY[h] - hy[h]) / 60), HELP.turn);
      if (timer[h] > HELP.longest) return stuck(h);
    }
    let left = 0, crowd = 0;
    if (state[h] === PUSH) {
      let cx = 0, cy = 0; const m = held[h]; for (let e = 0; e < m; e++) { cx += X[hand[h * MAXE + e]] / m; cy += Y[hand[h * MAXE + e]] / m; }
      if (!m) { target[h] = -1; seek(h); return; }
      if ((look[h] -= DT) <= 0) { look[h] = 0.15; towards(toCollector, cx, cy, col.x, col.y); aimX[h] = out.x; aimY[h] = out.y; }
      let ux = aimX[h] - cx, uy = aimY[h] - cy, vx = cx - hx[h], vy = cy - hy[h]; const ul = Math.hypot(ux, uy) || 1, vl = Math.hypot(vx, vy) || 1; ux /= ul; uy /= ul; vx /= vl; vy /= vl;
      if (vx * ux + vy * uy < 0.35) { seek(h); return; }                   // it is no longer behind it
      crowd = Math.max(0, busy[h] - Math.max(0, stats.pieces - held[h]));
      go(h, ux * 0.75 + vx * 0.25, uy * 0.75 + vy * 0.25, HELP.push * speed * stats.pieces / (stats.pieces + crowd), HELP.turn);
      left = toCollector[cellAt(cx, cy)] + Math.hypot(aimX[h] - cx, aimY[h] - cy) * 0.001;
      if (shift[h] > HELP.shift + HELP.overtime) return goHome(h);
    }
    if (since[h] > HELP.giveUp && state[h] !== ASIDE) {
      const moved = Math.hypot(hx[h] - oldX[h], hy[h] - oldY[h]), ok = state[h] === PUSH ? moved > 12 : moved > 16;
      since[h] = 0; oldX[h] = hx[h]; oldY[h] = hy[h]; const gained = oldLeft[h] - left; oldLeft[h] = left;
      if (!ok || state[h] === PUSH && gained < -5) return stuck(h);
    }
    solid(h);
    const mx = hx[h] - fromX, my = hy[h] - fromY, went = Math.hypot(mx, my); phase[h] += went;
    busy[h] = touch(h, mx / DT, my / DT, Math.cos(yaw[h]), Math.sin(yaw[h]));
  }
  const busy = new Int32Array(MAXH);

  return {
    stats, get n() { return n; }, get banked() { return banked; }, get clock() { return clock; },
    view: Object.freeze({ get n() { return n; }, X: hx, Y: hy, yaw, state, phase, burrowX: bx, burrowY: by, burrowYaw: byaw, held }),
    add(x, y, asleep = 1.5) {              // a new burrow, its door towards the collector
      if (n >= MAXH) return false;
      const h = n++; bx[h] = x; by[h] = y; byaw[h] = yaw[h] = Math.atan2(col.y - y, col.x - x); phase[h] = 0; dodge[h] = 0; busy[h] = 0; mapped = false; rest(h, asleep); return true;
    },
    clearAll() { n = 0; banked = 0; clock = 0; shun.fill(0); nosed.fill(0); target.fill(-1); held.fill(0); mapped = false; },
    forget() { shun.fill(0); nosed.fill(0); for (let h = 0; h < n; h++) { target[h] = -1; held[h] = 0; } },        // the litter is another litter now
    groundChanged() { mapped = false; },                                   // something was planted
    // piece i is gone and piece `last` has taken its number
    replaced(i, last, bin) {
      if (bin && nosed[i]) banked++;
      shun[i] = shun[last]; nosed[i] = nosed[last]; shun[last] = 0; nosed[last] = 0;
      for (let h = 0; h < n; h++) {
        if (target[h] === i) target[h] = -1; else if (target[h] === last) target[h] = i;
        for (let e = held[h] - 1; e >= 0; e--) { const q = h * MAXE + e; if (hand[q] === i) hand[q] = hand[h * MAXE + --held[h]]; else if (hand[q] === last) hand[q] = i; }
      }
    },
    step() {
      if (!n) return;
      if (!mapped) map();
      clock += DT; px = s.player.x; py = s.player.y; pvx += ((px - lastX) / DT - pvx) * 0.2; pvy += ((py - lastY) / DT - pvy) * 0.2; lastX = px; lastY = py;
      for (let h = 0; h < n; h++) live(h);
    },
    bumpMounds(bump) { for (let h = 0; h < n; h++) bump(bx[h], by[h], HELP.mound); },
  };
}
