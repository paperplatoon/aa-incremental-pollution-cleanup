// The view and the player never jump: the mouse guard throws away movements a browser made up, and the simulation moves the player
// a step at a time, except through place() (a blackout, starting over, a save, a test).
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createLookGuard, GUARD } from '../src/lookguard.js';

// Feeds [dx, dy, ms] events to a fresh guard (the mouse caught at 0 ms) and adds up what it lets through.
function run(events) {
  const g = createLookGuard(); let x = 0, y = 0, most = 0;
  g.move(0, 0, 0);
  for (const [dx, dy, ms] of events) { const d = g.move(dx, dy, ms); if (d) { x += d[0]; y += d[1]; most = Math.max(most, Math.hypot(d[0], d[1])); } }
  return { x, y, most, stats: g.stats };
}
const steady = (n, dx, from = 100, every = 8) => Array.from({ length: n }, (_, i) => [dx, 0, from + i * every]);

test('mouse guard: ordinary movement passes untouched', () => {
  const r = run(steady(200, 6)); assert.equal(r.x, 1200); assert.equal(r.stats.dropped, 1);      // only the event of the catch itself
  const slow = run([[3, -2, 100], [0, 0, 400], [140, 20, 2000], [-140, -20, 4000]]); assert.equal(slow.x, 3); assert.equal(slow.y, -2);
});

test('mouse guard: one made-up jump while walking is thrown away', () => {
  for (const spike of [[1100, 0], [-2400, 30], [0, 900], [500, -500], [1e6, 0], [NaN, 0], [Infinity, 4]]) {
    const ev = steady(50, 5); ev.splice(25, 0, [...spike, ev[25][2] - 1]);
    const r = run(ev); assert.equal(r.x, 250, String(spike)); assert.equal(r.y, 0); assert.ok(r.most <= 5);
  }
});

test('mouse guard: a jump there and back, and a run of jumps, are all thrown away', () => {
  const pair = steady(40, 4); pair.splice(20, 0, [1100, 0, 259], [-1100, 0, 260]);
  assert.equal(run(pair).x, 160);
  const many = steady(40, 4); for (let k = 0; k < 6; k++) many.splice(5 + k * 5, 0, [k % 2 ? -1900 : 1700, 0, many[5 + k * 5][2] - 1]);
  const r = run(many); assert.equal(r.x, 160); assert.equal(r.stats.dropped, 7);
});

test('mouse guard: nothing counts just after the mouse is caught, and a jump after a pause is thrown away', () => {
  assert.equal(run([[800, 0, 5], [300, 0, GUARD.settle - 1]]).x, 0);
  assert.equal(run([[4, 0, 100], [1300, 0, 5000], [4, 0, 5008]]).x, 8);
});

test('mouse guard: a real fast swing still turns the view, losing nothing', () => {
  const ramp = [5, 30, 90, 220, 400, 520, 480, 300, 120, 30].map((d, i) => [d, 0, 100 + i * 16]);
  assert.equal(run(ramp).x, 2195);
  const sudden = [[600, 0, 500], [650, 0, 516], [500, 0, 532]];              // from rest straight to full speed: held one event, then given whole
  assert.equal(run(sudden).x, 1750);
  for (let n = 0; n < 200; n++) {                                           // whatever comes in, no single turn is beyond the hard limit twice over
    let s = n + 1; const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
    const ev = Array.from({ length: 300 }, (_, i) => [(rnd() - 0.5) * (rnd() < 0.05 ? 6000 : 40), (rnd() - 0.5) * 20, 100 + i * 8]);
    assert.ok(run(ev).most <= GUARD.hard * 2);
  }
});

// A minute of walking, turning and sweeping at random in each kind of place, in a fresh process (the level is fixed when the modules load).
function walk(search) {
  const at = JSON.stringify(new URL('../src/sim.js', import.meta.url).href);
  const code = `globalThis.location = { search: ${JSON.stringify(search)} }; const sim = await import(${at}), p = sim.view.player;
    let seed = 7; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
    sim.seedRandom(3); sim.spawn(); let most = 0, turned = 0, bad = 0, placed = sim.set({}).placed;
    for (let i = 0; i < 120 * 150; i++) {
      if (i % 40 === 0) { for (const k of ['KeyW', 'KeyA', 'KeyS', 'KeyD']) sim.keys[k] = rnd() < 0.45; sim.setActing(rnd() < 0.5); }
      if (rnd() < 0.5) sim.turn((rnd() - 0.5) * 0.2, (rnd() - 0.5) * 0.05);
      if (i % 997 === 0) sim.turn(NaN, 1); 
      const x = p.x, y = p.y, yaw = p.yaw;
      sim.step(1); sim.collect(sim.DT); sim.updatePlants(sim.DT); sim.updateGround(sim.DT);
      const now = sim.set({}).placed; if (now !== placed) { placed = now; continue; }
      if (!Number.isFinite(p.x + p.y + p.yaw + p.pitch)) bad++;
      most = Math.max(most, Math.hypot(p.x - x, p.y - y)); if (p.yaw !== yaw) turned++;
    }
    console.log(JSON.stringify({ most, turned, bad, step: sim.set({}).walk * sim.DT, blackouts: sim.set({}).blackouts || 0 }));`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr); return JSON.parse(r.stdout);
}
for (const search of ['?tower', '?tower&level=7', '?level=1', '?level=5']) {
  test(`walking never jumps the player or turns the view by itself (${search})`, () => {
    const r = walk(search);
    assert.equal(r.bad, 0); assert.equal(r.turned, 0);
    assert.ok(r.most <= r.step * 1.5, `moved ${r.most} cm in one step`);      // a wall can push a little further than a stride
  });
}
