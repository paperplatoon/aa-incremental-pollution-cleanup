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

test('every cue the director can give has a limit on its voices', () => { for (const name of ['tool-swap', 'gate-prompt', 'leaving', 'arrived', 'ghost', 'milestone', 'wiping', 'dug', 'helper-banked', 'paw', 'sniff', 'snore', 'motif', 'pad', 'jet-ignite', 'landing', 'touch-down', 'jet-dry', 'jet-full', 'room-clean', 'potted', 'tick', 'breath', 'banked-rare', 'pulse', 'pulse-ready', 'pulse-bought', 'gust-start', 'gust-dry', 'gust-refused', 'gust-full', 'gust-bought', 'hole', 'hole-shut', 'hole-ready', 'hole-bought', 'hole-refused', 'locker-open', 'locker-wrong', 'wheel-tick', 'ivy-planted', 'note-clear', 'ivy-rustle']) assert.ok(SOUND.voices[name] > 0, name); });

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
function inOffice(fn, level = 5) {
  const at = f => JSON.stringify(new URL(`../src/${f}.js`, import.meta.url).href);
  const code = `globalThis.location = { search: '?level=${level}' }; const sim = await import(${at('sim')}), { createDirector } = await import(${at('audio/director')}), { view, economy } = sim; let tick = 0;
    const frame = (d, dt = 1 / 60) => { sim.step(2); sim.step(1); sim.collect(dt); sim.updatePlants(dt); sim.updateGround(dt); sim.updateFalling(dt); sim.easeVisuals(); if (++tick % 12 === 0) sim.checkCleared(); return d.update(view, economy, dt); };
    const h = { sim, view, economy, frame, director: () => createDirector(), run(d, n) { const seen = []; for (let k = 0; k < n; k++) for (const e of frame(d).events) seen.push(e.type); return seen; }, stand(r) { const R = view.building.rooms[r]; sim.set({ x: (R.x0 + R.x1) / 2, y: (R.y0 + R.y1) / 2 }); } };
    sim.seedRandom(7); sim.restart(); sim.set({ keys: [], acting: false }); if (view.building.rooms[1]) h.stand(1); console.log(JSON.stringify(await (${fn})(h)));`;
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

// The pyramid: the pulse and uranium
const inPyramid = (fn, floor = 6) => inOffice(fn, floor);

test('pyramid: the pulse is heard once when it goes off, by how much it threw, and once more when it is ready again', () => {
  const r = inPyramid(({ sim, view, director, run, frame }) => {
    const d = director(), cues = n => { const seen = []; for (let k = 0; k < n; k++) for (const e of frame(d).events) if (/^pulse/.test(e.type)) seen.push([e.type, e.strength, k]); return seen; }, out = {};
    run(d, 5); sim.set({ lvl: { pulse: 1 } }); out.staged = cues(30); sim.set({ x: 200, y: 200 }); run(d, 2);
    sim.set({ pulse: 1 }); out.hit = view.pulse.hit; out.fired = cues(60); out.waiting = cues(60 * 18); out.ready = cues(60 * 3); out.after = cues(120);
    sim.set({ pieces: [[600, 600, 0]] }); run(d, 2); sim.set({ pulse: 1 }); out.none = [view.pulse.hit, cues(1)]; return out; });
  assert.deepEqual(r.staged, []); assert.deepEqual(r.fired, [['pulse', Math.min(1, r.hit / 120), 0]]); assert.ok(r.hit > 20); assert.deepEqual(r.waiting, []);
  assert.equal(r.ready.length, 1); assert.equal(r.ready[0][0], 'pulse-ready'); assert.ok(Math.abs(60 + 1080 + r.ready[0][2] - 1200) <= 2, `frame ${r.ready[0][2]}`); assert.deepEqual(r.after, []); assert.deepEqual(r.none, [0, [['pulse', 0, 0]]]);
});

test('pyramid: a load or a restart while the pulse recharges is silent, and so is the first frame', () => {
  const r = inPyramid(({ sim, director, run }) => {
    let d = director(); const out = {}, pulses = seen => seen.filter(n => /^pulse/.test(n)), fire = () => { sim.restart(); run(d, 2); sim.set({ lvl: { pulse: 1 } }); run(d, 2); sim.set({ pulse: 1 }); return pulses(run(d, 30)); };
    out.fired = fire(); const kept = JSON.parse(JSON.stringify(sim.snapshot())); sim.restore(kept); out.restored = pulses(run(d, 60)); out.again = fire(); sim.restart(); out.restarted = pulses(run(d, 60));
    fire(); d = director(); out.first = pulses(run(d, 60)); return out; });
  assert.deepEqual(r, { fired: ['pulse'], restored: [], again: ['pulse'], restarted: [], first: [] });
});

test('pyramid: building the pulse has a cue of its own, its upgrades the usual one', () => {
  const r = inPyramid(({ sim, director, run }) => { const d = director(); sim.set({ uranium: 100 }); run(d, 5); const out = [sim.stationBuy(0, 'pulse'), run(d, 60)]; return [...out, sim.stationBuy(0, 'pulseRange'), run(d, 60)]; }, 7);
  assert.deepEqual(r, [true, ['pulse-bought'], true, ['bought']]);
});

// The black hole. Thrown from (330, 200) facing west it lands on open floor; what it swallows is heard as any other banked piece
test('pyramid: the black hole is heard when it is thrown, when it begins to close and when it is ready again, once each; a press that throws nothing is heard as refused; its hum follows the hole', () => {
  const r = inPyramid(({ sim, view, director, run, frame }) => {
    const d = director(), out = { seen: [], hum: {} }; let k = 0;
    const go = n => { for (; n > 0; n--, k++) { const f = frame(d); for (const e of f.events) if (/^hole/.test(e.type)) out.seen.push([e.type, k, ...(e.type === 'hole' ? [e.strength, e.fly] : e.type === 'hole-shut' ? [e.strength, e.shut] : [])]); out.hum[k] = [f.hole, f.holeSize, +f.holeLeft.toFixed(3)]; } };
    run(d, 5); sim.set({ lvl: { hole: 1 } }); out.staged = run(d, 30).filter(n => /^hole/.test(n)); sim.set({ x: 330, y: 200, yaw: Math.PI }); run(d, 2);
    out.rest = (f => [f.hole, f.holeSize, f.holeLeft])(frame(d)); out.thrown = sim.set({ hole: 1 }); go(60); out.again = sim.set({ hole: 1 }); go(60 * 34); out.swallowed = view.hole.total;
    out.hum = [10, 120, 300, 315, 340].map(k => out.hum[k]); return out; });
  assert.deepEqual(r.staged, []); assert.deepEqual(r.rest, [0, 0, 1]); assert.equal(r.thrown, true); assert.equal(r.again, false); assert.ok(r.swallowed > 3, `swallowed ${r.swallowed}`);
  assert.deepEqual(r.seen.map(e => e[0]), ['hole', 'hole-refused', 'hole-shut', 'hole-ready']);
  const [thrown, refused, shut, ready] = r.seen; assert.deepEqual(thrown, ['hole', 0, 26 / 62, 0.45]); assert.equal(refused[1], 60);
  assert.ok(Math.abs(shut[1] - 305) <= 1, `closing at frame ${shut[1]}`); assert.deepEqual(shut.slice(2), [26 / 62, 0.35]); assert.ok(Math.abs(ready[1] - 1799) <= 2, `ready at frame ${ready[1]}`);
  // in flight; open; still open with little time left; closing; gone
  assert.deepEqual(r.hum[0], [0, 0, 1]); assert.deepEqual(r.hum[1], [1, 26 / 62, 0.687]); assert.deepEqual(r.hum[2], [1, 26 / 62, 0.087]);
  assert.ok(r.hum[3][0] > 0.2 && r.hum[3][0] < 0.8, `closing: ${r.hum[3][0]}`); assert.deepEqual(r.hum[4], [0, 0, 1]);
});

test('pyramid: what the black hole swallows is heard piece by piece, like what goes down a vent', () => {
  const r = inPyramid(({ sim, view, director, frame }) => {
    const d = director(), out = { banked: 0, most: 0 }; for (let k = 0; k < 5; k++) frame(d); sim.set({ lvl: { hole: 1 }, x: 330, y: 200, yaw: Math.PI }); frame(d); frame(d); sim.set({ hole: 1 });
    for (let k = 0; k < 60 * 7; k++) { const n = frame(d).events.filter(e => e.type === 'banked').length; out.banked += n; out.most = Math.max(out.most, n); } out.swallowed = view.hole.total; return out; });
  assert.ok(r.swallowed >= 15, JSON.stringify(r)); assert.equal(r.banked, r.swallowed); assert.ok(r.most <= 4, `${r.most} in one frame`);
});

test('pyramid: a load or a restart while the black hole is out is silent (it does not even close), and so is the first frame', () => {
  const r = inPyramid(({ sim, director, run }) => {
    let d = director(); const out = {}, holes = seen => seen.filter(n => /^hole/.test(n)), fire = () => { sim.restart(); run(d, 2); sim.set({ lvl: { hole: 1 }, x: 330, y: 200, yaw: Math.PI }); run(d, 2); sim.set({ hole: 1 }); return holes(run(d, 30)); };
    out.fired = fire(); const kept = JSON.parse(JSON.stringify(sim.snapshot())); sim.restore(kept); out.restored = holes(run(d, 60)); out.again = fire(); sim.restart(); out.restarted = holes(run(d, 60));
    fire(); d = director(); out.first = holes(run(d, 60)); return out; });
  assert.deepEqual(r, { fired: ['hole'], restored: [], again: ['hole'], restarted: [], first: [] });
});

test('pyramid: building the black hole has a cue of its own, its upgrades the usual one', () => {
  const r = inPyramid(({ sim, director, run }) => { const d = director(); sim.set({ uranium: 100 }); run(d, 5); const out = [sim.stationBuy(0, 'hole'), run(d, 60)]; return [...out, sim.stationBuy(0, 'holeSize'), run(d, 60), sim.stationBuy(0, 'holeCharge'), run(d, 60)]; }, 7);
  assert.deepEqual(r, [true, ['hole-bought'], true, ['bought'], true, ['bought']]);
});

// The gust. cues(d, n): [type, frame] of the gust's own events in n frames
const GUST_KIT = `const gusty = seen => seen.filter(n => /^gust/.test(n)), cues = (d, n) => { const seen = []; for (let k = 0; k < n; k++) for (const e of frame(d).events) if (/^gust/.test(e.type)) seen.push([e.type, k]); return seen; },
  ready = () => { sim.restart(); sim.set({ gust: false, lvl: { gust: 1 }, x: 200, y: 200 }); const d = director(); run(d, 5); return d; }, hold = on => sim.set({ gust: on });`;
const inGust = (fn, floor) => inPyramid(`h => { const { sim, view, economy, director, run, frame } = h; ${GUST_KIT} return (${fn})(); }`, floor);

test('pyramid: the gust is heard once per start and its stream follows the key; it runs dry once, is refused once per empty press', () => {
  const r = inGust(`() => { const d = ready(), out = { idle: frame(d).gust };
    hold(true); let f = frame(d); out.begun = [f.gust, f.gustEnd, f.events.map(e => e.type)]; out.held = cues(d, 60); out.on = frame(d).gust; hold(false); out.off = [frame(d).gust, cues(d, 30)];
    hold(true); out.again = cues(d, 30); f = frame(d); out.hit = [f.gustHit === view.gust.hit, f.gustPower]; const ends = []; out.dry = []; for (let k = 0; k < 240; k++) { f = frame(d); if (f.gust) ends.push(f.gustEnd); for (const e of f.events) if (/^gust/.test(e.type)) out.dry.push(e.type); }
    out.ends = [ends.filter(v => v > 0).length, ends.at(-1), ends.every((v, k) => !k || v >= ends[k - 1])]; out.silent = [frame(d).gust, cues(d, 240)]; hold(false); run(d, 2);
    sim.set({ gustLeft: 0.2 }); run(d, 1); out.refused = []; for (let k = 0; k < 2; k++) { hold(true); out.refused.push(cues(d, 10), frame(d).gust); hold(false); run(d, 2); } return out; }`);
  assert.equal(r.idle, 0); assert.deepEqual(r.begun, [1, 0, ['gust-start']]); assert.deepEqual(r.held, []); assert.equal(r.on, 1); assert.deepEqual(r.off, [0, []]);
  assert.deepEqual(r.again, [['gust-start', 0]]); assert.deepEqual(r.hit, [true, 1]); assert.deepEqual(r.dry, ['gust-dry']); assert.ok(Math.abs(r.ends[0] - 30) <= 2 && r.ends[1] > 0.9 && r.ends[2], `the last half second: ${r.ends}`);
  assert.deepEqual(r.silent, [0, []], 'the key is still down'); assert.deepEqual(r.refused, [[['gust-refused', 0]], 0, [['gust-refused', 0]], 0]);
});

test('pyramid: the gust is heard full again once after a deep use, also with the key still down, and never after a short puff', () => {
  const r = inGust(`() => { const d = ready(), out = {}, full = () => { let n = 0; const seen = []; while (view.gust.charge < 1 && n++ < 1000) seen.push(...cues(d, 1).map(e => e[0])); return [n > 60, seen]; };
    hold(true); run(d, 60); hold(false); out.puff = [full(), cues(d, 60)]; hold(true); run(d, 150); hold(false); out.deep = [full(), cues(d, 300)];
    hold(true); run(d, 150); hold(false); run(d, 30); hold(true); run(d, 6); hold(false); out.twice = [full(), cues(d, 60)]; hold(true); run(d, 260); out.held = [full(), cues(d, 60)]; hold(false); return out; }`);
  assert.deepEqual(r, { puff: [[true, []], []], deep: [[true, ['gust-full']], []], twice: [[true, ['gust-full']], []], held: [[true, ['gust-full']], []] });
});

test('pyramid: a load or a restart while the gust blows or recharges is silent, and so is the first frame', () => {
  const r = inGust(`() => { const out = {}, copy = () => JSON.parse(JSON.stringify(sim.snapshot()));
    for (const [name, on, blow] of [['blowing', true, 60], ['blowing deep', true, 180], ['recharging', false, 180], ['nearly full', false, 180]]) {
      const begin = () => { const d = ready(); hold(true); run(d, blow); hold(on); if (name === 'nearly full') while ((1 - view.gust.charge) * view.gust.refill > 0.1) frame(d); else run(d, 5); return d; };
      let d = begin(); out[name + ' was'] = view.gust.on; const kept = copy(); hold(false); sim.restore(kept); out[name + ' restored'] = gusty(run(d, 900)); out[name + ' off'] = frame(d).gust;
      d = begin(); sim.restart(); out[name + ' restarted'] = gusty(run(d, 900)); begin(); d = director(); out[name + ' first'] = gusty(run(d, 1)); hold(false); }
    return out; }`);
  assert.deepEqual([r['blowing was'], r['blowing deep was'], r['recharging was']], [true, true, false]); for (const [name, seen] of Object.entries(r)) if (/restored|restarted|first/.test(name)) assert.deepEqual(seen, [], name); else if (/off/.test(name)) assert.equal(seen, 0, name);
});

test('pyramid: building the gust has a cue of its own, its upgrades the usual one, also when they fill a charge that was used deeply', () => {
  const r = inGust(`() => { const d = director(); sim.set({ uranium: 100, organic: 0 }); run(d, 5); const out = [sim.stationBuy(0, 'gust'), run(d, 60)]; for (const id of ['gustTime', 'gustPower', 'gustReach', 'gustCharge']) out.push(sim.stationBuy(0, id), run(d, 60));
    for (const wait of [1, 0]) { hold(true); run(d, 210); hold(false); run(d, 2); if (wait) while ((1 - view.gust.charge) * view.gust.refill > 0.1) frame(d); out.push(sim.stationBuy(0, 'gustPower'), run(d, 60)); } return out; }`, 7);
  assert.deepEqual(r, [true, ['gust-bought'], true, ['bought'], true, ['bought'], true, ['bought'], true, ['bought'], true, ['bought'], true, ['bought']]);
});

test('a view without a gust, from an older save or test, is tolerated', () => {
  const d = fresh(), old = Object.defineProperties({}, { ...Object.getOwnPropertyDescriptors(view), gust: { value: undefined } });
  for (let k = 0; k < 5; k++) { const f = d.update(old, economy, 1 / 60); assert.deepEqual([f.gust, f.gustPower, f.gustHit, f.gustEnd, f.events.length], [0, 1, 0, 0, 0]); }
});

test('pyramid: a swallowed uranium piece is told from the others', () => {
  const r = inPyramid(({ sim, view, economy, director, frame }) => {
    const S = view.building.slits, k = Array.from(S.open).indexOf(1), at = (off, out, t) => [S.X[k] + S.NX[k] * out - S.NY[k] * off, S.Y[k] + S.NY[k] * out + S.NX[k] * off, t]; const d = director(); sim.set({ x: 500, y: 500, pieces: [1, 2, 3, 4, 5].map(i => [100 * i, 100, 0]) }); frame(d);      // so few left: restored at once, a jump
    sim.set({ pieces: [at(-20, 12, 4), at(0, 12, 1), at(20, 12, 0), at(-8, 26, 4), [100, 100, 0]] });
    const seen = [], was = [economy.uranium, economy.binned]; for (let n = 0; n < 400; n++) for (const e of frame(d).events) if (e.type === 'banked') seen.push([e.litter, e.rare, e.organic]); return { k, seen, uranium: economy.uranium - was[0], binned: economy.binned - was[1] }; });
  assert.ok(r.k >= 0); assert.equal(r.seen.length, r.binned); assert.equal(r.uranium, 2, JSON.stringify(r)); assert.deepEqual(r.seen.filter(e => e[1]), [[4, true, false], [4, true, false]]); assert.ok(r.seen.length >= 3 && r.seen.every(e => e[1] === (e[0] === 4)));
});

test('outdoors the last litter type is no rarity', () => {
  const d = fresh(); sim.set({ pieces: [[view.col.x + 5, view.col.y, 4], [1400, 100, 0]] }); run(d, 1); const seen = run(d, 120).filter(e => e.type === 'banked'); assert.deepEqual(seen.map(e => [e.litter, e.rare]), [[4, false]]);
});

// The pyramid: lockers and notice boards. own, coded: STALLS numbers, as the page's menu passes them; at(o): stand before it
const FOUND_KIT = `const B = view.building, first = B.stations.length + B.shelves.length, board = first + B.lockers.length, clean = () => sim.set({ poll: B.rooms.map(() => 0) }), found = seen => seen.filter(n => /^(locker|ivy|note)/.test(n)),
  at = (o, off = 80) => { const d = (o.depth || 0) + off; sim.set({ x: o.x + o.nx * d, y: o.y + o.ny * d, yaw: Math.atan2(-o.ny, -o.nx) }); }, cues = (d, n) => { const seen = []; for (let k = 0; k < n; k++) for (const e of frame(d).events) if (/^(locker|ivy|note)/.test(e.type)) seen.push([e.type, e.kind, e.strength, e.pan]); return seen; };`;
const inFound = (fn, floor) => inPyramid(`h => { const { sim, view, economy, director, run, frame } = h; ${FOUND_KIT} return (${fn})(); }`, floor);

test('pyramid: a locker is heard once when it opens, the player’s own as such; a wrong code is not the director’s to tell', () => {
  const r = inFound(`() => { const d = director(), out = {}; at(B.lockers[1], 145); out.edge = sim.stationAt() === first + 1; run(d, 5); out.wrong = [sim.tryLocker(first + 1, '000'), cues(d, 30)]; out.right = [sim.tryLocker(first + 1, B.boards[0].code), cues(d, 120)]; out.again = [sim.tryLocker(first + 1, B.boards[0].code), cues(d, 30)];
    at(B.lockers[0]); run(d, 5); out.own = [sim.tryLocker(first), cues(d, 60)]; return out; }`, 6);
  assert.equal(r.edge, true, 'about as far off as a menu opens'); assert.deepEqual(r.wrong, [false, []]); assert.equal(r.right[0], true); assert.deepEqual(r.right[1].map(e => e.slice(0, 2)), [['locker-open', 1]]); assert.ok(r.right[1][0][2] > 0.7 && Math.abs(r.right[1][0][3]) < 0.1, `${r.right[1]}`);
  assert.deepEqual(r.again, [false, []]); assert.equal(r.own[0], true); assert.deepEqual(r.own[1].map(e => e.slice(0, 2)), [['locker-open', 0]]);
});

test('pyramid: soot ivy is heard once when planted, rustles only while it grows, and its note once when it is clear', () => {
  const r = inFound(`() => { const d = director(), b = B.boards[0], out = {}; sim.set({ organic: 100 }); at(b, 120); run(d, 5); out.bare = frame(d).ivyNear; out.planted = [sim.stationAt() === board && sim.stationBuy(board, 'ivy'), cues(d, 60)]; at(b); run(d, 2); out.dormant = [b.ivy, frame(d).ivyNear];
    clean(); out.growing = cues(d, 600); out.near = frame(d).ivyNear; const { x, y } = view.player, away = [x + b.nx * 500, y + b.ny * 500]; sim.set({ x: away[0], y: away[1], yaw: Math.atan2(-b.ny, -b.nx) + Math.PI / 2 }); run(d, 2); out.far = frame(d).ivyNear;
    let n = 0; out.clear = []; while (!b.readable && n++ < 900) out.clear.push(...cues(d, 1)); out.frames = n; out.after = [cues(d, 120), frame(d).ivyNear]; return out; }`, 7);
  assert.equal(r.bare, 0); assert.equal(r.planted[0], true); assert.deepEqual(r.planted[1].map(e => e[0]), ['ivy-planted']); assert.deepEqual(r.dormant, [0, 0]); assert.deepEqual(r.growing, []); assert.ok(r.near > 0.4, `${r.near}`); assert.equal(r.far, 0);
  assert.ok(r.frames > 500 && r.frames < 700, `${r.frames}`); assert.deepEqual(r.clear.map(e => e[0]), ['note-clear']); const [, , strength, pan] = r.clear[0]; assert.ok(strength > 0.35 && strength < 0.8, `${strength}`); assert.ok(pan > 0.5, `the player looks left of it: ${pan}`); assert.deepEqual(r.after, [[], 0]);
});

test('pyramid: lockers and ivy of a loaded game are silent: on the first frame, on a load where the player stands before a locker, and on a restart', () => {
  const r = inFound(`() => { const out = {}, kept = (lockers, ivy) => { const s = JSON.parse(JSON.stringify(sim.snapshot())); return { ...s, place: { ...s.place, lockers, ivy } }; }; sim.restart(); const blank = kept([0, 0], [-1]);
    for (const [name, lockers, ivy] of [['own', [1, 0], [-1]], ['both', [1, 1], [1]], ['planted', [0, 0], [0]], ['grown', [0, 0], [1]]]) {
      sim.restore(kept(lockers, ivy)); let d = director(); out[name + ' first'] = found(run(d, 30)); sim.restore(blank); d = director(); run(d, 1); const p = view.player; const was = [p.x, p.y, economy.restoration, economy.binned];
      sim.restore(kept(lockers, ivy)); out[name + ' unseen'] = [p.x, p.y, economy.restoration, economy.binned].join() === was.join(); out[name + ' later'] = found(run(d, 30)); sim.restart(); out[name + ' restart'] = found(run(d, 30)); }
    out.spawn = Math.hypot(view.player.x - B.lockers[0].x, view.player.y - B.lockers[0].y); const d = director(); run(d, 2); out.rearmed = [sim.tryLocker(first), found(run(d, 30))]; return out; }`, 6);
  assert.ok(r.spawn < 320, 'the start is within reach of the own locker, so nothing but the scatter tells a load'); for (const [name, seen] of Object.entries(r)) if (/first|later|restart/.test(name)) assert.deepEqual(seen, [], name); else if (/unseen/.test(name)) assert.equal(seen, true, `${name}: the usual signs of a load are missing`);
  assert.deepEqual(r.rearmed, [true, ['locker-open']]);
});

test('every floor of the pyramid is indoors and has music and a sting to play', () => {
  for (const n of [6, 7, 8, 9, 10]) { assert.equal(SOUND.places[n].indoor, true); assert.ok((SOUND.music.levels[n] || SOUND.music.levels[1]).sting.length); }
});
