// The sound director against the real simulation, stepped the way main.js steps it. No browser, no audio.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import * as sim from '../src/sim.js';
import { createDirector } from '../src/audio/director.js';
import { createComposer, chordAt, ladder, BEATS } from '../src/audio/music.js';
import { SOUND } from '../src/audio/engine.js';
import { rng } from '../src/layout.js';

const { view, economy } = sim;
let tick = 0;
function frame(d, dt = 1 / 60, steps = 2) {                  // one pass of main.js's loop
  for (let s = 0; s < steps; s++) sim.step(steps - s);
  sim.collect(dt); sim.updatePlants(dt); sim.updateGround(dt); sim.updateFalling(dt); sim.easeVisuals();
  if (++tick % 12 === 0) sim.checkCleared();
  return d.update(view, economy, dt);
}
const run = (d, frames, seen = [], dt, steps) => { for (let k = 0; k < frames; k++) for (const e of frame(d, dt, steps).events) seen.push({ ...e, at: k }); return seen; };
const names = seen => seen.map(e => e.type);
function fresh() {                                           // the sim is one shared world: finish any stroke the last test left
  sim.setTool(0); sim.set({ keys: [] }); sim.letGo(); sim.advance(0.5);
  sim.seedRandom(7); sim.restart(); return createDirector();
}

test('nothing on the first frame, whatever state the game is in', () => {
  const d = fresh();
  sim.set({ acting: true, plants: [[300, 300, 0, 1]], restoration: sim.GOAL }); sim.advance(0.2);
  assert.deepEqual(names(run(d, 1)), []);
  assert.deepEqual(names(run(d, 30)), []);
});

test('broom: down once, flick once with a sane strength, then one lift', () => {
  const d = fresh(); sim.set({ pieces: [[1400, 100]] }); run(d, 2);
  sim.setActing(true); assert.deepEqual(names(run(d, 30)), ['sweep-down']);
  sim.setActing(false);
  const seen = run(d, 60);
  assert.deepEqual(names(seen), ['flick', 'sweep-lift']);
  assert.ok(seen[0].strength > 0.2 && seen[0].strength < 0.8, `strength ${seen[0].strength}`);
  assert.equal(seen[1].afterFlick, true);
  sim.set({ lvl: { flick: 5, width: 4 } }); run(d, 1);
  sim.setActing(true); run(d, 10); sim.setActing(false);
  assert.ok(run(d, 60)[0].strength > seen[0].strength + 0.15, 'upgrades make it stronger');
  sim.setActing(true); run(d, 10); sim.letGo();
  assert.deepEqual(run(d, 60).map(e => [e.type, e.afterFlick]), [['sweep-lift', false]]);
});

for (const [dt, steps] of [[1 / 60, 2], [1 / 30, 4]]) test(`one banked per piece, of the right type, at ${Math.round(1 / dt)} fps`, () => {
  const d = fresh(); sim.set({ lvl: { rate: 4, reach: 3 } }); sim.herd(120, view.col.x - 90, view.col.y, 60);
  run(d, 1); const s0 = economy.scrap, o0 = economy.organic, b0 = economy.binned;
  const seen = run(d, 600, [], dt, steps).filter(e => e.type === 'banked');
  assert.ok(seen.length > 60, `${seen.length} banked`);
  assert.equal(seen.length, economy.binned - b0);
  const coins = o => seen.filter(e => e.organic === o).reduce((a, e) => a + sim.TYPES[e.litter].coin, 0);
  assert.equal(coins(true), economy.organic - o0); assert.equal(coins(false), economy.scrap - s0);
});

test('identical seeds in the pit still count one each', () => {
  const d = fresh(); const { x, y } = view.col;
  sim.set({ pieces: Array.from({ length: 20 }, (_, i) => [x - 30 + (i % 5) * 12, y - 20 + (i >> 2) * 9, 1]) }); run(d, 1);
  const b0 = economy.binned, seen = run(d, 400).filter(e => e.type === 'banked');
  assert.equal(seen.length, economy.binned - b0); assert.ok(seen.length >= 15); assert.ok(seen.every(e => e.litter === 1 && !e.organic));
});

test('bought, planted and refused fire once each', () => {
  const d = fresh(); sim.set({ x: 200, y: 500, yaw: 0 }); run(d, 2);
  assert.equal(sim.buy(0), false); assert.deepEqual(names(run(d, 3)), []);
  sim.set({ coins: 8 }); run(d, 1); assert.equal(sim.buy(0), true); assert.deepEqual(names(run(d, 30)), ['bought']);
  assert.equal(sim.plant(0), false); assert.deepEqual(names(run(d, 200)), ['refused']);
  assert.equal(sim.plant(0), false); assert.deepEqual(names(run(d, 200)), ['refused'], 'again once the first message has gone');
  sim.set({ organic: 100 }); run(d, 1);
  assert.equal(sim.plant(2), true); assert.deepEqual(run(d, 30).map(e => [e.type, e.kind]), [['planted', 2]]);
});

test('cleared, mess-arrived, won', () => {
  const d = fresh(); sim.set({ pieces: [[view.col.x + 5, view.col.y, 3]] }); run(d, 1);
  assert.deepEqual(names(run(d, 120)), ['banked', 'cleared']);
  sim.nextMess(); assert.deepEqual(names(run(d, 60)), ['mess-arrived']);
  sim.set({ restoration: sim.GOAL - 3, plants: [[300, 300, 2, 1]] }); assert.deepEqual(names(run(d, 1)), []);
  assert.deepEqual(names(run(d, 400)), ['won']);
});

test('restart and staged jumps are silent', () => {
  const d = fresh(); sim.set({ coins: 50, organic: 100 }); run(d, 5); sim.buy(0); sim.plant(0); run(d, 5);
  sim.restart(); assert.deepEqual(names(run(d, 30)), []);
  sim.set({ restoration: sim.GOAL }); assert.deepEqual(names(run(d, 5)), []);
  sim.restart(); run(d, 3); sim.collectWhere(() => true); assert.ok(!names(run(d, 1)).includes('banked'));
});

test('continuous values: speeds are steady, also when frames hold 0 or 1 steps', () => {
  const d = fresh(); sim.set({ pieces: [[1400, 100]], x: 200, y: 850, yaw: 0, acting: true, keys: ['KeyW'] });
  for (const pattern of [[2], [1, 0], [1, 1, 2]]) {
    sim.set({ x: 200, y: 850 }); run(d, 1);
    const mean = pattern.reduce((a, b) => a + b, 0) / pattern.length, dt = mean / 120, push = [], walk = [];
    for (let k = 0; k < 1 / dt; k++) { const f = frame(d, dt, pattern[k % pattern.length]); if (k * dt > 0.5) { push.push(f.pushSpeed); walk.push(f.walkSpeed); } }
    for (const v of [...push, ...walk]) assert.ok(Math.abs(v - 220) < 30, `${pattern}: ${v} cm/s`);
  }
  sim.set({ acting: false, keys: [] }); let f; for (let k = 0; k < 90; k++) f = frame(d);
  assert.equal(f.pushSpeed, 0); assert.equal(f.walkSpeed, 0); assert.equal(f.movingPieces, 0);
});

test('moving pieces: none at rest, some while a heap is pushed, none of them invented', () => {
  const d = fresh(); sim.herd(40, 420, 500, 40); sim.set({ x: 250, y: 500, yaw: 0 }); run(d, 60);
  assert.equal(frame(d).movingPieces, 0);
  sim.set({ acting: true, keys: ['KeyW'] }); let max = 0;
  for (let k = 0; k < 90; k++) max = Math.max(max, frame(d).movingPieces);
  assert.ok(max > 5 && max < 150, `${max} moving`); sim.set({ acting: false, keys: [] });
});

test('the collector is on the side the player would turn to', () => {
  const d = fresh(), { x, y } = view.col;
  sim.set({ x: x - 200, y, yaw: 0 }); assert.ok(Math.abs(d.update(view, economy, 0.016).suctionPan) < 1e-6);
  sim.set({ yaw: Math.PI / 2 }); assert.ok(d.update(view, economy, 0.016).suctionPan > 0.99, 'yaw increases to the left');
  sim.set({ yaw: -Math.PI / 2 }); assert.ok(d.update(view, economy, 0.016).suctionPan < -0.99);
});

test('tool swap, planting preview, burrows, lessons, quarters and the gate: one cue each', () => {
  const d = fresh(); sim.set({ pieces: [[1400, 100]], x: 300, y: 500, yaw: 0, organic: 500, coins: 500, lvl: { blower: 1 } }); run(d, 2);
  sim.swapTool(); assert.deepEqual(run(d, 5).map(e => [e.type, e.kind]), [['tool-swap', 1]]); sim.swapTool(); assert.deepEqual(run(d, 5).map(e => [e.type, e.kind]), [['tool-swap', 0]]);
  sim.setGhost(0); assert.deepEqual(run(d, 5).map(e => [e.type, e.kind]), [['ghost', 1]]);
  sim.set({ x: 1100, y: 500 }); assert.deepEqual(run(d, 5).filter(e => e.type === 'ghost').map(e => e.kind), []); assert.equal(view.ghost.ok, false);        // a jump: shown as found
  sim.set({ x: 1030, y: 500 }); run(d, 2); sim.set({ organic: 0 }); run(d, 2); sim.letGo(); run(d, 2); sim.set({ x: 300, y: 850, organic: 500 }); run(d, 2);
  assert.equal(sim.dig(460, 880, true), true); assert.deepEqual(names(run(d, 2)), ['dug']);
  sim.buyHelper('paws'); assert.deepEqual(names(run(d, 3)), ['bought']);
  sim.set({ restoration: sim.GOAL / 4 - 1 }); run(d, 2); sim.set({ restoration: sim.GOAL / 4 + 1 }); assert.deepEqual(run(d, 5).map(e => [e.type, e.kind]), [['milestone', 1]]);
  sim.set({ restoration: sim.GOAL * 0.8 }); assert.deepEqual(names(run(d, 5)), [], 'a loaded game is silent');
  sim.set({ x: 160, y: 500, yaw: Math.PI, keys: ['KeyW'] }); run(d, 1); const seen = run(d, 90); sim.set({ keys: [] }); assert.deepEqual(seen.map(e => [e.type, e.strength]), [['gate-prompt', 0.5]]);
});

test('a hedgehog is heard walking, asleep and when it banks a piece', () => {
  const d = fresh(), { x, y } = view.col; sim.set({ pieces: [[x - 260, y, 1]], burrows: [[x - 420, y]], x: x - 420, y: y - 120, yaw: Math.PI / 2 }); run(d, 1);
  let f = frame(d); assert.ok(f.napNear > 0.3); assert.equal(f.pawNear, 0);
  let walked = 0; const seen = []; for (let k = 0; k < 1500 && !seen.length; k++) { f = frame(d); if (f.pawNear) walked += f.pawWalked; for (const e of f.events) if (e.type === 'helper-banked') seen.push(e); }
  assert.equal(seen.length, 1); assert.ok(walked > 100, `${walked} cm`); assert.ok(seen[0].strength >= 0.3 && Math.abs(seen[0].pan) <= 1);
});

test('the blower: its trigger, and a fair guess at what is in the cone', () => {
  const d = fresh(); sim.set({ lvl: { blower: 1 }, tool: 'blower', x: 200, y: 850, yaw: 0, pieces: [...Array(30)].map((_, i) => [420 + 10 * (i % 6), 830 + 10 * (i / 6 | 0), 1]) }); run(d, 2);
  assert.equal(frame(d).blownPieces, 0); sim.setActing(true); run(d, 20); const f = frame(d); assert.ok(f.blowing > 0.9); assert.ok(f.blownPieces > 15 && f.blownPieces <= 30, `${f.blownPieces}`); sim.setActing(false);
});

for (const [n, L] of Object.entries(SOUND.music.levels)) test(`music of level ${n}, ${L.name}: in its scale, in its chords, never the same phrase twice running`, () => {
  const M = SOUND.music.layers, song = createComposer(L, M, rng(+n)), inScale = m => L.scale.includes(m % 12), last = {}, count = { 0: 0, 0.3: 0, 0.6: 0, 1: 0 };
  for (const c of L.chords) { assert.ok([c.bass, ...c.pad, ...c.pops].every(inScale), c.name); assert.ok(c.pad.every(m => c.pops.includes(m % 12)), `${c.name}: swallowed pieces climb on its notes`); assert.ok(ladder(SOUND.banked.range, c.pops).length >= 9); }
  assert.ok(L.sting.every(([, m]) => inScale(m)));
  for (let k = 0; k < 400; k++) {
    const notes = song.next();
    for (const e of notes) {
      assert.ok(inScale(e.midi) && e.beat >= 0 && e.beat < BEATS && e.vel > 0 && Math.abs(e.detune) < 50, JSON.stringify(e));
      if (e.voice === 'bass' || e.voice === 'lonely' || e.voice === 'flute') assert.ok(chordAt(L, e.beat).pad.some(m => (m - e.midi) % 12 === 0) || e.voice === 'bass', JSON.stringify(e));
    }
    for (const p of [0, 0.1, 0.2, 0.3, 0.45, 0.6, 0.8, 1]) {
      const heard = notes.filter(e => (e.voice === 'lonely' ? p < e.to : p >= e.from) && e.voice !== 'pad' && e.voice !== 'bass'), key = heard.map(e => `${e.voice}${e.beat}:${e.midi}`).join(); assert.notEqual(key, last[p] ?? 'x', `at ${p}`); last[p] = key; if (p in count) count[p] += heard.length / 400;
    }
  }
  assert.ok(count[0] <= 3.5 && count[0.3] < count[0.6] && count[0.6] < count[1] && count[1] < 26, JSON.stringify(count));      // notes in 8 bars: grows, never busy
});

test('every cue the director can give has a limit on its voices', () => { for (const name of ['tool-swap', 'gate-prompt', 'leaving', 'arrived', 'ghost', 'milestone', 'wiping', 'dug', 'helper-banked', 'paw', 'sniff', 'snore', 'motif', 'pad', 'jet-ignite', 'landing', 'touch-down', 'jet-dry', 'jet-full', 'room-clean', 'potted', 'tick', 'breath']) assert.ok(SOUND.voices[name] > 0, name); });

// The jetpack. The sim refuels on the ground only; heights in cm, fuel in seconds of thrust.
const jets = seen => names(seen).filter(n => /^jet|^landing|^touch/.test(n));
function pilot(o = {}) { const d = fresh(); sim.set({ lvl: { jet: 1 }, x: 200, y: 850, yaw: 0, pieces: [[1400, 100]], ...o }); run(d, 3); return d; }

for (const [dt, steps] of [[1 / 60, 2], [1 / 30, 4]]) test(`a flight until the tank is dry, at ${Math.round(1 / dt)} fps: catch, sputter, landing, full again, once each`, () => {
  const d = pilot(), n = s => Math.round(s / dt); sim.setThrust(true);
  assert.deepEqual(jets(run(d, n(3), [], dt, steps)), ['jet-ignite']);
  const f = frame(d, dt, steps); assert.ok(f.jet > 0.95 && f.height > 600 && f.aloft > 0.9 && f.wash === 0, JSON.stringify([f.jet, f.height]));
  assert.deepEqual(jets(run(d, n(1.2), [], dt, steps)), ['jet-dry']); sim.setThrust(false);
  const seen = run(d, n(5), [], dt, steps); assert.deepEqual(jets(seen), ['landing', 'jet-full']); assert.ok(seen.find(e => e.type === 'landing').strength > 0.9);
  assert.deepEqual(jets(run(d, n(2), [], dt, steps)), []); assert.equal(frame(d, dt, steps).jet < 0.01, true);
});

for (const [dt, steps] of [[1 / 60, 2], [1 / 30, 4]]) test(`thrust held on through a dry tank and the landing, at ${Math.round(1 / dt)} fps: one landing, no relighting, and the tank fills with the key still down`, () => {
  const d = pilot(), n = s => Math.round(s / dt); sim.setThrust(true); assert.deepEqual(jets(run(d, n(4.2), [], dt, steps)), ['jet-ignite', 'jet-dry']);
  assert.deepEqual(jets(run(d, n(6), [], dt, steps)), ['landing', 'jet-full']); sim.setThrust(false); assert.deepEqual(jets(run(d, n(3), [], dt, steps)), []);
});

test('a low hop ends in one light touch-down, and no chime for a tank that was never low', () => {
  const d = pilot({ z: 25 }); assert.deepEqual(jets(run(d, 120)), ['touch-down']);
});

test('thrust held on an empty tank does not machine-gun the ignition', () => {
  const d = pilot({ fuel: 0 }); run(d, 1); sim.setThrust(true); const seen = run(d, 600).filter(e => e.type === 'jet-ignite'); sim.setThrust(false);
  assert.ok(seen.length <= 1, `${seen.length} in 10 s`);
});

test('jetpack: nothing on the first frame, on a restart in mid-air, on staged jumps or on a new tank', () => {
  let d = pilot(); sim.set({ z: 400, fuel: 0 }); d = createDirector(); assert.deepEqual(names(run(d, 1)), []);
  d = pilot(); sim.setThrust(true); run(d, 60); assert.ok(view.jet.height > 100); sim.restart(); assert.deepEqual(names(run(d, 60)), []);
  d = pilot(); sim.set({ z: 400 }); assert.deepEqual(names(run(d, 1)), []); sim.set({ fuel: 0 }); assert.deepEqual(names(run(d, 1)), []); sim.set({ z: 0 }); assert.deepEqual(names(run(d, 2)), []);
  d = pilot({ coins: 5000 }); sim.set({ fuel: 0.1 }); run(d, 1); assert.equal(sim.buyJet('jetFuel'), true); assert.deepEqual(names(run(d, 60)), ['bought']);
});

test('in the air the broom, the blower and the boots are silent; the wind is not', () => {
  const d = pilot({ keys: ['KeyW'] }); sim.setActing(true); run(d, 20); assert.ok(frame(d).pushSpeed > 100); sim.setThrust(true);
  const seen = []; let air = 0;
  for (let k = 0; k < 120; k++) { const f = frame(d); if (f.height > 12) { air++; assert.equal(f.walkSpeed, 0); assert.equal(f.pushSpeed, 0); assert.equal(f.blowing, 0); seen.push(...names(f.events)); } }
  assert.ok(air > 90); assert.deepEqual(seen, []);
  sim.setActing(false); sim.set({ keys: [] }); sim.setThrust(false); run(d, 200);
  const b = pilot({ lvl: { jet: 1, blower: 1 }, tool: 'blower' }); sim.setActing(true); run(b, 20); assert.ok(frame(b).blowing > 0.9); sim.setThrust(true); run(b, 20); assert.equal(frame(b).blowing, 0); sim.setThrust(false); sim.setActing(false);
});

test('a view without a jetpack, from an older save or test, is tolerated', () => {
  const d = pilot(), old = Object.defineProperties({}, { ...Object.getOwnPropertyDescriptors(view), jet: { value: undefined } });
  for (let k = 0; k < 5; k++) { const f = d.update(old, economy, 1 / 60); assert.deepEqual([f.jet, f.height, f.climb, f.aloft, f.wash, f.events.length], [0, 0, 0, 0, 0, 0]); }
});

// The office. The sim is one level's for as long as it lives, so these run in a process of their own (as in levels.test.mjs).
// fn gets h: { sim, view, economy, director(), run(d, frames) → [names of the events], frame(d) → the director's frame, stand(room) }
function inOffice(fn) {
  const at = f => JSON.stringify(new URL(`../src/${f}.js`, import.meta.url).href);
  const code = `globalThis.location = { search: '?level=5' }; const sim = await import(${at('sim')}), { createDirector } = await import(${at('audio/director')}), { view, economy } = sim; let tick = 0;
    const frame = (d, dt = 1 / 60) => { sim.step(2); sim.step(1); sim.collect(dt); sim.updatePlants(dt); sim.updateGround(dt); sim.updateFalling(dt); sim.easeVisuals(); if (++tick % 12 === 0) sim.checkCleared(); return d.update(view, economy, dt); };
    const h = { sim, view, economy, frame, director: () => createDirector(), run(d, n) { const seen = []; for (let k = 0; k < n; k++) for (const e of frame(d).events) seen.push(e.type); return seen; }, stand(r) { const R = view.building.rooms[r]; sim.set({ x: (R.x0 + R.x1) / 2, y: (R.y0 + R.y1) / 2 }); } };
    sim.seedRandom(7); sim.restart(); sim.set({ keys: [], acting: false }); h.stand(1); console.log(JSON.stringify(await (${fn})(h)));`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr); return JSON.parse(r.stdout);
}

test('office: a room swept clean is heard once, also when the last piece rolls out of the door', () => {
  const r = inOffice(({ sim, view, director, run }) => {
    const d = director(), out = { first: run(d, 30) }; sim.set({ sweptRooms: [1] }); out.swept = run(d, 120); sim.set({ sweptRooms: [1] }); out.again = run(d, 60); sim.set({ sweptRooms: [2, 3] }); out.two = run(d, 60);
    sim.restart(); run(d, 2); const R = view.building.rooms[1]; sim.set({ pieces: [[240, R.y1 - 6, 0], [240, view.building.rooms[4].y1 - 200, 0], [900, 200, 0], [1400, 200, 0], [900, 1000, 0], [1400, 1000, 0], [800, 575, 0]], x: 240, y: R.y1 - 200, yaw: Math.PI / 2 }); run(d, 1);
    sim.set({ acting: true, keys: ['KeyW'] }); out.rolled = run(d, 90).filter(n => n === 'room-clean').length; out.done = view.building.rooms[1].clean; return out;
  });
  assert.deepEqual(r.first, []); assert.deepEqual(r.swept, ['room-clean']); assert.deepEqual(r.again, []); assert.deepEqual(r.two, ['room-clean'], 'two in one frame: one cue');
  assert.equal(r.done, true); assert.equal(r.rolled, 1);
});

test('office: a plant potted is heard once, as potted and not as planted', () => {
  const r = inOffice(({ sim, view, economy, director, run }) => {
    const d = director(); sim.set({ sweptRooms: [1], organic: 100 }); run(d, 5); sim.set({ pots: [[2, 0]] }); const out = { staged: run(d, 60) };
    sim.set({ x: view.building.pots.X[3] - 40, y: view.building.pots.Y[3] + 30, organic: 100 }); run(d, 2); out.ok = sim.plant(0); out.real = run(d, 60); out.pots = economy.pots; return out;
  });
  assert.deepEqual(r.staged, ['potted']); assert.equal(r.ok, true); assert.deepEqual(r.real, ['potted']); assert.equal(r.pots, 2);
});

test('office: silent on the first frame of a loaded game, on a load in mid-game and on a restart', () => {
  const r = inOffice(({ sim, director, run }) => {
    sim.set({ sweptRooms: [1, 2], pots: [[2, 1], [3, 0.5]] }); sim.advance(1); const kept = sim.snapshot(), out = {}; sim.restart(); sim.restore(kept);
    let d = director(); out.loaded = run(d, 30); sim.restart(); out.restarted = run(d, 30); sim.restore(kept); out.midgame = run(d, 30); return out;
  });
  assert.deepEqual(r, { loaded: [], restarted: [], midgame: [] });
});

test('office: the foul air follows the room the player stands in, and clears with it', () => {
  const r = inOffice(({ sim, view, director, run, frame, stand }) => {
    const d = director(), out = {}, now = () => { const f = frame(d); return [f.room, +f.foul.toFixed(2)]; }; out.first = now(); sim.set({ sweptRooms: [1], pots: [[2, 1], [3, 1]] }); let last = 1, rose = 0, step = 0;
    for (let k = 0; k < 900; k++) { const f = frame(d).foul; rose = Math.max(rose, f - last); step = Math.max(step, last - f); last = f; } out.cleared = now(); out.rose = rose; out.step = step;
    const D = view.building.rooms[1].door; sim.set({ x: D.x, y: D.y0 - 30, yaw: Math.PI / 2, keys: ['KeyW'] }); run(d, 2); const walk = []; for (let k = 0; k < 120; k++) { const f = frame(d); walk.push([f.room, f.foul]); } sim.set({ keys: [] });
    out.jump = Math.max(...walk.map((w, k) => (k ? Math.abs(w[1] - walk[k - 1][1]) : 0))); out.end = walk.at(-1); out.air = view.building.rooms[0].air; sim.set({ x: D.x, y: D.y }); out.doorway = frame(d).room; stand(6); frame(d); out.sixth = now(); out.ground = [frame(d).headGreen, frame(d).footGreen]; return out;
  });
  assert.deepEqual(r.first, [1, 1]); assert.equal(r.cleared[0], 1); assert.ok(r.cleared[1] < 0.02, `${r.cleared}`); assert.ok(r.rose <= 0 && r.step < 0.05, `${r.rose} ${r.step}`);
  assert.equal(r.end[0], 0); assert.ok(Math.abs(r.end[1] - (1 - r.air)) < 0.1 && r.end[1] > 0.5, `${r.end} ${r.air}`); assert.ok(r.jump < 0.05, `${r.jump}`); assert.equal(r.doorway, 0); assert.deepEqual(r.sixth, [6, 1]); assert.deepEqual(r.ground, [0, 0]);
});

test('office: vacuuming and firing never make the meter fall, which would look like a load and hide a cue', () => {
  const r = inOffice(({ sim, view, economy, director, run, frame }) => {
    const d = director(); sim.set({ lvl: { vac: 1 }, tool: 'vac' }); sim.herd(40, 300, 200, 40); sim.set({ x: 200, y: 200, yaw: 0 }); run(d, 2); let dips = 0, most = 0, last = economy.restoration; const seen = [], go = n => { for (let k = 0; k < n; k++) { for (const e of frame(d).events) seen.push(e.type); if (economy.restoration < last - 0.01) dips++; last = economy.restoration; most = Math.max(most, view.vac.load); } };
    sim.set({ acting: true }); go(60); sim.set({ pots: [[0, 0]] }); go(60); sim.set({ acting: false, firing: true }); go(30); sim.set({ pots: [[1, 0]] }); go(90); return { dips, most, left: view.vac.load, potted: seen.filter(n => n === 'potted').length };
  });
  assert.ok(r.most >= 3 && r.left < r.most, JSON.stringify(r)); assert.equal(r.dips, 0); assert.equal(r.potted, 2);
});

test('outdoors nothing of the office is heard', () => {
  const d = fresh(); assert.equal(view.building, null); const f = frame(d); assert.deepEqual([f.indoor, f.room, f.foul], [false, 0, 0]);
  sim.set({ x: 200, y: 500, organic: 100 }); run(d, 2); assert.equal(sim.plant(0), true); assert.deepEqual(names(run(d, 30)), ['planted']);
});
