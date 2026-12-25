#!/usr/bin/env node
// How long is each level? A scripted player goes through the game on the bare simulation (no rendering) and reports minutes to the
// goal and what it bought when. Usage:
//   node tools/balance.mjs [--levels 1,2,3,4] [--seed 1] [--cap 240] [--state in.json] [--save out.json] [--quiet]
//   node tools/balance.mjs --compare [--seed 1,2,3]     pieces per minute of broom, blower and vacuum, each on its own, on four kinds of mess
// --state: start the first of the levels with a save written by --save (its key is the level just finished), instead of from nothing.
// The player: walks to the nearest cluster, gets behind it, pushes it towards the collector, flicks, pauses; buys the cheapest thing it
// can afford with scrap, tools included, except that it saves up for the vacuum pack as soon as that is sold. A pile of light litter with a clear way to the collector it blows there, a few pieces lying
// about or along the fence it fetches with the vacuum pack, everything else it sweeps. With organic matter it goes turn and turn about:
// a burrow for every two plants, something learnt for every burrow, else the plant that gives most restoration for its cost, saving up for it.
// (Minutes depend on that order: buying all burrows and skills before the plants doubles the time on the second level.)
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const child = job => {
  const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), 'play'], { input: JSON.stringify(job), encoding: 'utf8', maxBuffer: 1 << 26 });
  if (r.status !== 0) { console.error(r.stderr); process.exit(1); }
  return JSON.parse(r.stdout);
};
if (process.argv[2] === 'play') await play(JSON.parse(readFileSync(0, 'utf8')));
else if (process.argv.includes('--compare')) {
  const at = process.argv.indexOf('--seed'), seeds = (at < 0 ? '1,2,3' : process.argv[at + 1]).split(',').map(Number), sum = {};
  for (const seed of seeds) for (const mess of ['scattered', 'fence', 'pools', 'piles']) for (const tool of ['broom', 'lanes', 'blower', 'vac']) (sum[mess] ??= {})[tool] = (sum[mess][tool] || 0) + child({ level: 3, seed, trial: { mess, tool } }).perMinute / seeds.length;
  console.log(`pieces per minute over 4 minutes on the third level, tools as bought by the middle of it, seeds ${seeds}`);
  for (const [mess, t] of Object.entries(sum)) console.log(`  ${mess.padEnd(10)}` + Object.entries(t).map(([tool, n]) => `${tool} ${n.toFixed(1).padStart(6)}`).join('   '));
} else {
  const { values: a } = parseArgs({ options: { levels: { type: 'string', default: '1,2,3,4' }, seed: { type: 'string', default: '1' }, cap: { type: 'string', default: '240' }, state: { type: 'string' }, save: { type: 'string' }, quiet: { type: 'boolean' } } });
  let state = a.state ? JSON.parse(readFileSync(a.state, 'utf8')) : null; const ends = {};
  for (const level of a.levels.split(',').map(Number)) {
    if (state && state.ends) state = state.ends[level - 1];
    const o = child({ level, seed: +a.seed, cap: +a.cap, state }); state = ends[level] = o.state;
    console.log(`level ${level} "${o.name}", goal ${o.goal}: ${o.won ? '' : 'NOT WON, stopped at '}${o.minutes} min | binned ${o.binned} (${o.nosed} by hedgehogs), plants gave ${o.grown} | ${o.round} messes | plants ${o.planted} burrows ${o.burrows} | first buy ${o.first} min`);
    if (!a.quiet) { console.log('  first mess 50, 80, 90, 100% gone at', o.cleared.join(', '), 'min; half way at', o.half, 'min; minutes with', JSON.stringify(o.hands), 'end with', JSON.stringify(o.state.lvl), `scrap ${o.state.scrap} organic ${o.state.organic}`); for (const t of o.log) console.log('  ' + t); }
  }
  if (a.save) writeFileSync(a.save, JSON.stringify({ ends }));
}

async function play({ level, seed, cap = 240, state, trial }) {
  globalThis.location = { search: `?level=${level}` };
  const sim = await import('../src/sim.js'), layout = await import('../src/layout.js'), { LEVELS } = await import('../src/levels.js');
  const { view, economy, lvl } = sim, { W, H } = view, col = layout.collector, me = view.player, rnd = layout.rng(seed * 977 + 5), TAU = Math.PI * 2;
  sim.seedRandom(seed);
  if (state) sim.restore({ ...state, place: null }); else sim.restart();
  sim.sellBlower(level > 1); sim.sellHelpers(level > 1); sim.sellVac(level > 2);
  const learntBefore = lvl.nosing + lvl.paws + lvl.roam;
  const FPS = 60, bought = [], tally = {}; let frame = 0, half = 0, first = null, total = 0;
  let busy = false; const hands = { broom: 0, blower: 0, vac: 0 };
  const cleared = []; let mark = 0;        // minutes at which 50, 80, 90, 100% of the first mess was gone
  const minutes = () => (frame / FPS / 60).toFixed(1);
  const note = name => { tally[name] = (tally[name] || 0) + 1; bought.push([+minutes(), name]); if (first === null) first = (frame / FPS / 60).toFixed(2); };

  // ── hands and feet
  function tick(keys, acting) {
    for (const k of ['KeyW', 'KeyS', 'KeyA', 'KeyD']) sim.keys[k] = keys.includes(k); sim.setActing(acting);
    const had = economy.binned;
    sim.step(2); sim.step(1); sim.collect(1 / FPS); sim.updatePlants(1 / FPS); sim.updateFalling(1 / FPS); frame++; hands[view.tool]++;
    total += economy.binned - had;
    if (mark < 4 && economy.round === 1 && economy.binned >= economy.total * [0.5, 0.8, 0.9, 1][mark]) { cleared.push(+minutes()); mark++; }
    if (!half && economy.restoration >= sim.GOAL / 2) half = +minutes();
    if (frame % 30 === 0 && !trial) shop();
    if (sim.checkCleared() && !trial) sim.nextMess();
  }
  const over = () => trial && frame / FPS >= trial.seconds || economy.won || frame / FPS / 60 > cap;
  function face(x, y, rate = 5) { let a = Math.atan2(y - me.y, x - me.x) - me.yaw; a -= Math.round(a / TAU) * TAU; const m = rate / FPS; sim.turn(Math.max(-m, Math.min(m, a)), 0); return Math.abs(a); }
  const wait = s => { for (let k = s * FPS; k > 0 && !over(); k--) tick([], false); };
  function walk(x, y, seconds) {           // round the collector if that is in the way
    for (let k = seconds * FPS; k > 0 && !over(); k--) {
      let gx = x, gy = y; const dx = x - me.x, dy = y - me.y, d = Math.hypot(dx, dy); if (d < 22) return true;
      const cx = col.x + 30 - me.x, cy = col.y - me.y, along = (cx * dx + cy * dy) / d, side = (cx * dy - cy * dx) / d;
      if (along > 0 && along < Math.min(d, 260) && Math.abs(side) < 125) { const s = side < 0 ? -1 : 1; gx = col.x + 30 - dy / d * s * 150; gy = col.y + dx / d * s * 150; }
      const off = face(gx, gy); tick(off < 0.9 ? ['KeyW'] : [], false);
    }
    return false;
  }

  // ── what to sweep: the nearest 80 cm square with a handful in it (or whatever there is)
  const CELL = 80, GW = Math.ceil(W / CELL), GH = Math.ceil(H / CELL), count = new Int32Array(GW * GH), sx = new Float32Array(GW * GH), sy = new Float32Array(GW * GH), shun = new Map();
  function cluster() {
    count.fill(0); sx.fill(0); sy.fill(0); let live = 0; const reach = view.col.suctionR * 0.8;
    for (let i = 0; i < view.N; i++) { const x = view.X[i], y = view.Y[i]; if (Math.hypot(x - col.x, y - col.y) < reach) continue; const c = ((y / CELL) | 0) * GW + ((x / CELL) | 0); count[c]++; sx[c] += x; sy[c] += y; live++; }
    if (!live) return null; let best = null, bs = 1e18; const want = Math.max(1, Math.min(6, live / 60));
    for (let c = 0; c < count.length; c++) {
      const n = count[c]; if (!n || shun.get(c) > frame) continue; const x = sx[c] / n, y = sy[c] / n;
      const s = Math.hypot(x - me.x, y - me.y) + 0.25 * Math.hypot(x - col.x, y - col.y) + 500 * Math.max(0, 1 - n / want); if (s < bs) { bs = s; best = { x, y, c }; }
    }
    return best;
  }
  function sweep(q) {
    sim.setTool('broom');
    // From the lee of the machine litter has to be led round it, by a point beside the hole
    const lee = q.x > col.x + 60 && Math.abs(q.y - col.y) < (q.x - col.x) * 0.9, vx = lee ? col.x + 10 : col.x, vy = lee ? col.y + (q.y < col.y ? -115 : 115) : col.y; let round = lee; shun.set(q.c, frame + 8 * FPS);
    const d = Math.hypot(vx - q.x, vy - q.y) || 1, ux = (vx - q.x) / d, uy = (vy - q.y) / d, keep = (v, m) => Math.min(m - 25, Math.max(25, v));
    let bx = 0, by = 0;                    // straight behind it, or, with the fence at its back, more and more from the side
    for (const t of [0, 0.5, -0.5, 1, -1, 1.5, -1.5, 2]) { const c = Math.cos(t), n = Math.sin(t); bx = keep(q.x - (ux * c - uy * n) * 150, W); by = keep(q.y - (uy * c + ux * n) * 150, H); if (Math.hypot(bx - q.x, by - q.y) > 140) break; }
    const edge = Math.min(q.x, W - q.x, q.y, H - q.y); let rate = 1.2;
    if (edge < 45) {                       // along the fence: walk beside it and lean in slowly, so that the litter stays before the broom
      rate = 0.3; const alongX = Math.min(q.y, H - q.y) < Math.min(q.x, W - q.x), s = Math.sign(alongX ? col.x - q.x : col.y - q.y) || 1;
      const at = (v, size) => (v - s * 160 < 30 || v - s * 160 > size - 30 ? v + s * 160 : v - s * 160);      // no room on that side: from the other
      if (alongX) { bx = at(q.x, W); by = q.y < H / 2 ? 26 : H - 26; } else { by = at(q.y, H); bx = q.x < W / 2 ? 26 : W - 26; }
    }
    if (!walk(bx, by, 25)) { shun.set(q.c, frame + 40 * FPS); return; }
    for (let k = 0; k < 90 && face(q.x, q.y) > 0.12; k++) tick([], false);
    let stuck = 0, last = Math.hypot(me.x - col.x, me.y - col.y), passed = false;
    for (let k = 0; k < 15 * FPS && !over(); k++) {                        // through the pile first, then to the collector
      const D = Math.hypot(me.x - col.x, me.y - col.y), hx = me.x + Math.cos(me.yaw) * 105, hy = me.y + Math.sin(me.yaw) * 105; if (round && passed && Math.hypot(hx - vx, hy - vy) < 40) round = false; if (!round && D < 105 + view.col.suctionR * 0.55) break;
      if (!passed && Math.hypot(me.x + Math.cos(me.yaw) * 105 - q.x, me.y + Math.sin(me.yaw) * 105 - q.y) < 30 || k > 90) passed = true;
      if (passed) rate = Math.min(1.8, rate + 0.8 / FPS);
      passed ? (round ? face(vx, vy, rate) : face(col.x, col.y, rate)) : face(q.x, q.y, 1.6); tick(['KeyW'], true);
      if (k % 90 === 89) { if (Math.abs(last - D) < 15) { if (++stuck > 1) { shun.set(q.c, frame + 40 * FPS); break; } } last = D; }
    }
    tick([], false); wait(0.7);            // let go: the flick
  }

  // The other way to sweep: from the fence straight to the collector, down the lane with the most litter in it
  function lane() {
    sim.setTool('broom'); const half = sim.set({}).broomHalf; let best = null, bs = 0;
    for (let a = 0.7; a < TAU - 0.7; a += 0.08) {
      const ux = Math.cos(a), uy = Math.sin(a); let far = 0, n = 0; while (col.x + ux * far > 30 && col.x + ux * far < W - 30 && col.y + uy * far > 30 && col.y + uy * far < H - 30) far += 10;
      let last = 0; for (let i = 0; i < view.N; i++) { const dx = view.X[i] - col.x, dy = view.Y[i] - col.y, t = dx * ux + dy * uy; if (t > view.col.suctionR * 0.8 && Math.abs(dy * ux - dx * uy) < half * 0.85) { n++; last = Math.max(last, t); } }
      const D = Math.min(far, last + 140), x = col.x + ux * D, y = col.y + uy * D, s = n / (Math.hypot(x - me.x, y - me.y) + D + 300); if (s > bs) { bs = s; best = { x, y }; }
    }
    if (!best) return; walk(best.x, best.y, 30); for (let k = 0; k < 90 && face(col.x, col.y) > 0.08; k++) tick([], false);
    for (let k = 0; k < 20 * FPS && !over() && Math.hypot(me.x - col.x, me.y - col.y) > 105 + view.col.suctionR * 0.55; k++) { face(col.x, col.y, 1.2); tick(['KeyW'], true); }
    tick([], false); wait(0.4);
  }
  // ── the vacuum: from piece to piece until the pack is full or a while has gone by, then to within range of the collector, and fire
  const V = view.vac, range = () => 320 + view.col.suctionR * 0.45;
  function next() {                        // nearest piece to the nozzle; heavy ones count as further off
    const nx = me.x + Math.cos(me.yaw) * V.nozzle, ny = me.y + Math.sin(me.yaw) * V.nozzle, keep = view.col.suctionR * 0.8; let best = -1, bs = 1e9;
    for (let i = 0; i < view.N; i++) {
      const x = view.X[i], y = view.Y[i]; if (Math.hypot(x - col.x, y - col.y) < keep || leave.get(view.SH[i]) > frame) continue;
      const d = Math.hypot(x - nx, y - ny) + ([1, 3].includes(view.SH[i] | 0) ? 60 : 0); if (d < bs) { bs = d; best = i; }
    }
    return best;
  }
  const leave = new Map();
  function fetch(seconds = 25) {
    sim.setTool('vac'); let sh = -1, since = 0;
    for (let k = 0; k < seconds * FPS && !V.full && !over(); k++) {
      const i = next(); if (i < 0) break; const x = view.X[i], y = view.Y[i], d = Math.hypot(x - me.x, y - me.y), off = face(x, y);
      if (view.SH[i] !== sh) { sh = view.SH[i]; since = k; } else if (k - since > 6 * FPS) leave.set(sh, frame + 60 * FPS);
      const go = off > 0.9 ? [] : d > V.nozzle + 25 ? ['KeyW'] : d < V.nozzle - 25 ? ['KeyS'] : []; tick(go, d < V.nozzle + V.reach * 1.1);
    }
    if (!V.load) return;
    // Back to where the shots come down in the collector's reach, not behind its machine
    let a = Math.atan2(me.y - col.y, me.x - col.x); if (Math.abs(a) < 1) a = a < 0 ? -1 : 1; const D = range(), d = Math.hypot(me.x - col.x, me.y - col.y);
    const keep = (v, m) => Math.min(m - 30, Math.max(30, v)); if (d > D || Math.abs(Math.atan2(me.y - col.y, me.x - col.x)) < 0.9) walk(keep(col.x + Math.cos(a) * D * 0.96, W), keep(col.y + Math.sin(a) * D * 0.96, H), 40);
    for (let k = 0; k < 90 && face(col.x, col.y) > 0.02; k++) tick([], false);
    for (let k = 0; k < 20 && V.load && !over(); k++) { sim.setFiring(true); for (let j = 0; j < FPS && V.load; j++) { face(col.x, col.y); tick([], false); } }
  }
  // ── the blower: from behind the pile, walking after it
  function blow(q) {
    sim.setTool('blower'); shun.set(q.c, frame + 8 * FPS); const d = Math.hypot(col.x - q.x, col.y - q.y) || 1, ux = (col.x - q.x) / d, uy = (col.y - q.y) / d, keep = (v, m) => Math.min(m - 25, Math.max(25, v));
    if (!walk(keep(q.x - ux * 190, W), keep(q.y - uy * 190, H), 25)) { shun.set(q.c, frame + 40 * FPS); return; }
    for (let k = 0; k < 90 && face(col.x, col.y) > 0.08; k++) tick([], false);
    for (let k = 0; k < 14 * FPS && !over() && Math.hypot(me.x - col.x, me.y - col.y) > 95 + view.blower.range * 0.55; k++) { face(col.x, col.y, 1.8); tick(k % 60 < 34 ? ['KeyW'] : [], true); }
    wait(0.2);
  }
  // Which tool for this one?
  function around(q, r) { let n = 0, light = 0; for (let i = 0; i < view.N; i++) if (Math.hypot(view.X[i] - q.x, view.Y[i] - q.y) < r) { n++; if (![1, 3].includes(view.SH[i] | 0)) light++; } return { n, light: light / Math.max(1, n) }; }
  function work(q) {
    if (lvl.vac || lvl.blower) {
      const edge = Math.min(q.x, W - q.x, q.y, H - q.y), m = around(q, 90), d = Math.hypot(q.x - col.x, q.y - col.y);
      if (lvl.vac && (V.load || m.n < 5 || edge < 60 && m.n < V.capacity)) return fetch();
      if (lvl.blower && m.n >= 8 && m.light > 0.75 && d < 800 && !(q.x > col.x && Math.abs(q.y - col.y) < q.x - col.x)) return blow(q);
    }
    sweep(q);
  }

  // ── what to buy
  function shop() {
    const all = [...sim.UPGRADES.map((u, i) => [u, () => sim.buy(i)]), ...sim.blowerShop().map(u => [u, () => sim.buyBlower(u.id)]), ...sim.vacShop().map(u => [u, () => sim.buyVac(u.id)])].sort((a, b) => sim.cost(a[0]) - sim.cost(b[0]));
    const vac = all.find(([u]) => u.id === 'vac'); if (vac) all.unshift(vac);         // saves up for the vacuum pack as soon as it is sold
    if (sim.cost(all[0][0]) <= economy.scrap && all[0][1]()) note(all[0][0].id);
    const kinds = sim.PLANTS.map((p, k) => ({ id: p.id, cost: sim.plantCost(k), worth: p.rate / sim.plantCost(k), k })).sort((a, b) => b.worth - a.worth), best = kinds[0];
    // Turn and turn about: a burrow for every two plants, something learnt for every burrow; saves up for whatever is next
    const plants = economy.planted[0] + economy.planted[1] + economy.planted[2], learnt = lvl.nosing + lvl.paws + lvl.roam - learntBefore;
    if (sim.burrowShop() && sim.helperCount() < 6 && sim.helperCount() <= plants / 2) { if (economy.organic >= sim.burrowCost()) place(3, 'burrow'); return; }
    const skill = sim.helperShop().slice().sort((a, b) => sim.cost(a) - sim.cost(b))[0];
    if (skill && learnt < sim.helperCount() - 1 && learnt < plants / 2 - 1) { if (sim.buyHelper(skill.id)) note(skill.id); return; }
    if (economy.organic >= best.cost) place(best.k, best.id);
  }
  function place(k, name) {                // somewhere out of the way: plants towards the fence, burrows a good push from the collector
    if (busy) return; busy = true;
    for (let t = 0; t < 60; t++) {
      let x = rnd() * W, y = rnd() * H; if (k === 3) { const a = rnd() * TAU, d = 230 + rnd() * 300; x = col.x + Math.cos(a) * d; y = col.y + Math.sin(a) * d; }
      else if (t < 40 && Math.min(x, W - x, y, H - y) > 220) continue;
      if (sim.canPlant(k, x, y)) continue;
      if (k === 3 ? sim.dig(x, y) : sim.plant(k, x, y)) { note(name); wait(2.5); }
      break;
    }
    busy = false;
  }

  if (trial) {                             // one tool, one kind of mess, no shopping, no helpers
    sim.set({ lvl: { width: 7, cap: 6, flick: 6, walk: 5, reach: 4, rate: 6, blower: 1, blowPower: 2, blowReach: 2, vac: 1, vacCap: 2, vacPull: 1, vacReach: 1 } }); trial.seconds = 240;
    const mix = LEVELS[level].mix, type = () => { let u = rnd(), t = 0; while (t < 4 && u > mix[t]) u -= mix[t++]; return t; }, P = [], edge = () => { const s = rnd() * 4 | 0, d = 8 + rnd() * 25; return s === 0 ? [rnd() * W, d] : s === 1 ? [rnd() * W, H - d] : s === 2 ? [d, rnd() * H] : [W - d, rnd() * H]; };
    const heaps = Array.from({ length: 12 }, () => [200 + rnd() * (W - 400), 200 + rnd() * (H - 400)]).filter(([x, y]) => Math.hypot(x - col.x, y - col.y) > 420);
    const pool = () => { const p = layout.puddles[rnd() * layout.puddles.length | 0], a = rnd() * TAU, k = Math.sqrt(rnd()); return [p.x + Math.cos(a) * k * p.rx, p.y + Math.sin(a) * k * p.ry]; };
    const spot = { scattered: () => [rnd() * (W - 60) + 30, rnd() * (H - 60) + 30], fence: edge, pools: pool, piles: () => { const h = heaps[rnd() * heaps.length | 0], a = rnd() * TAU, k = Math.sqrt(rnd()) * 90; return [h[0] + Math.cos(a) * k, h[1] + Math.sin(a) * k]; } }[trial.mess];
    while (P.length < { scattered: 500, fence: 200, pools: 160, piles: 900 }[trial.mess]) { const [x, y] = spot(); if (Math.hypot(x - col.x, y - col.y) > view.col.suctionR + 30) P.push([x, y, type()]); }
    sim.set({ pieces: P }); const act = { broom: sweep, lanes: lane, blower: blow, vac: () => fetch() }[trial.tool];
    while (!over() && view.N + V.load) { const had = total, then = frame, q = cluster(); if (q && trial.tool !== 'vac' || trial.tool === 'vac') act(q); if (frame === then) tick([], false); if (q && total === had) shun.set(q.c, frame + 75 * FPS); }
    console.log(JSON.stringify({ perMinute: total / (frame / FPS / 60) })); return;
  }

  while (!over()) {
    const q = cluster(), had = total, then = frame; if (q) work(q); else if (V.load) fetch(); if (frame === then) { tick([], false); if (q) sweep(q); }
    if (q && total === had) { const c = q.c; for (const e of [c, c - 1, c + 1, c - GW, c + GW]) shun.set(e, frame + 75 * FPS); }      // nothing came of it: elsewhere first
  }
  const s = sim.snapshot(), log = [], span = Math.max(1, Math.ceil(+minutes() / 12));
  for (let m = 0; m < +minutes(); m += span) { const c = {}; for (const [t, n] of bought) if (t >= m && t < m + span) c[n] = (c[n] || 0) + 1; const l = Object.entries(c).map(([n, k]) => (k > 1 ? `${n}×${k}` : n)).join(' '); if (l) log.push(`${String(m).padStart(3)}–${m + span} min: ${l}`); }
  console.log(JSON.stringify({ name: LEVELS[level].name, goal: sim.GOAL, won: economy.won, minutes: +minutes(), half, first, cleared, binned: total, nosed: sim.helperBanked(), grown: Math.round(economy.restoration - total), round: economy.round, hands: Object.fromEntries(Object.entries(hands).map(([t, n]) => [t, +(n / FPS / 60).toFixed(1)])), planted: economy.planted.join('/'), burrows: sim.helperCount(), log, state: { scrap: s.scrap, organic: s.organic, lvl: s.lvl } }));
}
