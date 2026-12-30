// Pure checks: no browser. Expected numbers are hard-coded from the single-file game this was split from.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as sim from '../src/sim.js';
import * as layout from '../src/layout.js';
import { POSES, strike } from '../src/poses.js';

const { view } = sim, { W, H } = layout.world;
const inside = () => { for (let i = 0; i < view.N; i++) assert.ok(view.X[i] >= view.R[i] - 0.01 && view.X[i] <= W - view.R[i] + 0.01 && view.Y[i] >= view.R[i] - 0.01 && view.Y[i] <= H - view.R[i] + 0.01, `piece ${i} at ${view.X[i]},${view.Y[i]}`); };

function push(seed) {
  sim.seedRandom(seed); sim.restart(); sim.herd(40, 420, 500, 40); sim.set({ x: 250, y: 500, yaw: 0, acting: true, keys: ['KeyW'] });
  const before = Array.from(view.X.subarray(0, view.N));
  for (let k = 0; k < 600; k++) { if (k % 100 === 50) sim.turn(0.5, 0); sim.step(1); if (k % 60 === 0) inside(); }
  inside(); sim.set({ acting: false, keys: [] });
  return { before, x: Array.from(view.X.subarray(0, view.N)), y: Array.from(view.Y.subarray(0, view.N)) };
}

test('seeded spawn + 600 steps of pushing is deterministic and stays inside the fence', () => {
  const a = push(5), b = push(5), c = push(6);
  assert.equal(a.x.length, 313);
  assert.deepEqual(a, b); assert.notDeepEqual(a.x, c.x);
  assert.ok(a.x.filter((x, i) => x - a.before[i] > 20).length >= 5, 'the broom moved litter');
});

test('upgrade costs and stats', () => {
  sim.restart();
  const costs = { width: [8, 12, 19, 30], cap: [10, 16, 26, 41], flick: [10, 16, 26, 41], walk: [12, 20, 35, 59], reach: [15, 26, 43, 74], rate: [15, 24, 38, 61] };
  assert.deepEqual(sim.UPGRADES.map(u => u.id), Object.keys(costs));
  sim.UPGRADES.forEach((u, i) => {
    for (const c of costs[u.id]) {
      assert.equal(sim.cost(u), c, u.id);
      sim.set({ coins: c - 1 }); assert.equal(sim.buy(i), false);
      sim.set({ coins: c }); assert.equal(sim.buy(i), true); assert.equal(sim.economy.scrap, 0);
    }
  });
  const s = sim.set({}); assert.equal(s.broomHalf, 52); assert.ok(Math.abs(s.walk - 325.6) < 1e-9);
  assert.equal(view.col.suctionR, 238); assert.ok(Math.abs(view.col.throughput - 26.5230375) < 1e-6);
  assert.equal(sim.buy(9), false);
  sim.restart();
  const z = sim.set({}); assert.equal(z.broomHalf, 24); assert.equal(z.walk, 220); assert.equal(view.col.suctionR, 110); assert.equal(view.col.throughput, 6);
});

test('__set keeps its fields', () => {
  assert.deepEqual(Object.keys(sim.set({})), ['x', 'y', 'live', 'binned', 'prog', 'green', 'inReach', 'coins', 'round', 'cleared', 'load', 'broomDown', 'thrust', 'walk', 'broomHalf', 'lvl', 'organic', 'plants', 'restoration', 'rate', 'msg', 'placed']);
});

test('layout', () => {
  assert.equal(W % layout.world.groundCell, 0); assert.equal(H % layout.world.groundCell, 0);
  const t = layout.treeList(); assert.equal(t.length, 64); assert.deepEqual(t, layout.treeList());
  for (const { x, y } of t) assert.ok(x <= -110 || x >= W + 110 || y <= -110 || y >= H + 110, 'tree inside the clearing');
  assert.equal(layout.fencePosts().length, 24); assert.equal(layout.fenceRails().length, 8);
  const m = layout.mastPos(), c = layout.collector;
  assert.ok(m.x < W && Math.hypot(m.x - c.x, m.y - c.y) > c.intakeR);
});

test('poses reach the state they promise', () => {
  const at = n => { strike(n); return { ...sim.set({}), view }; };
  assert.equal(at('start').x, 200);
  assert.ok(at('sweep').broomDown && view.broom.lift === 0 && view.broom.load > 0);
  const f = at('flick'); assert.ok(f.broomDown && f.thrust > 20 && f.thrust < 38);
  assert.ok(at('collector').inReach >= 40);
  const h = at('half'); assert.ok(Math.abs(h.prog - 0.5) < 0.02 && h.green > 0.25 && h.green < 0.6);
  const r = at('restored'); assert.ok(r.live === 0 && r.prog === 1 && view.greenPix.every(g => g === 255));
  const c = strike('wide'), k = 1 / Math.tan(75 * Math.PI / 360);      // every corner of the clearing is in a 16:9 frame
  assert.equal(c.z, 600); assert.ok(c.x < -layout.fence.offset);
  for (const [x, y] of [[0, 0], [W, 0], [0, H], [W, H]]) {
    const dx = x - c.x, dy = y - c.y, ahead = dx * Math.cos(c.yaw) + dy * Math.sin(c.yaw), side = dx * Math.sin(c.yaw) - dy * Math.cos(c.yaw);
    const depth = ahead * Math.cos(c.pitch) - c.z * Math.sin(c.pitch), up = -c.z * Math.cos(c.pitch) - ahead * Math.sin(c.pitch);
    assert.ok(Math.abs(side / depth * k * 9 / 16) < 1 && Math.abs(up / depth * k) < 1, `corner ${x},${y} is out of frame`);
  }
  strike('start', { prog: 0.5 }); assert.equal(view.prog, 0.5); assert.equal(view.greenPix[0], 128);
  assert.throws(() => strike('nope'), /unknown pose/); assert.ok(Object.keys(POSES).length >= 7);
  assert.throws(() => strike('toString'), /unknown pose/);
});

test('planting: organic matter buys plants that restore the clearing by themselves', () => {
  sim.seedRandom(3); sim.restart();
  sim.set({ x: 300, y: 500, yaw: 0, organic: 5 });
  assert.equal(sim.plant(0), false); assert.equal(sim.economy.message, 'not enough organic matter');
  sim.set({ organic: 100 });
  assert.equal(sim.plantCost(0), 6); assert.equal(sim.plant(0), true); assert.equal(sim.economy.organic, 94);
  assert.equal(sim.plantCost(0), 7); assert.equal(sim.plant(0), false, 'same spot twice');
  assert.equal(view.plants.n, 1); assert.ok(Math.abs(view.plants.X[0] - 415) < 1e-3);
  assert.equal(sim.canPlant(2, layout.collector.x - 60, layout.collector.y), 'too close to the collector');
  assert.equal(sim.canPlant(2, layout.puddles[0].x, layout.puddles[0].y), "can't plant in a puddle");
  assert.equal(sim.canPlant(2, 10, 500), 'too close to the fence');
  sim.set({ x: 500, y: 150, yaw: 0 }); assert.equal(sim.plant(2), true);
  const r0 = sim.economy.restoration; sim.advance(10);
  assert.ok(sim.economy.restoration > r0 + 4 && view.plants.G[1] > 0.09 && view.plants.G[0] > 0.3);
  assert.ok(sim.economy.rate > 0.4);
  const i = Math.floor(150 / 25) * view.GW + Math.floor(640 / 25); assert.ok(view.greenPix[i] > 200, 'roots keep the ground green');
});
