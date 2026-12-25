// Saves, levels, the gate, the leaf blower and the planting preview.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import * as sim from '../src/sim.js';
import * as layout from '../src/layout.js';
import { LEVEL, LEVELS, resolveLevel } from '../src/levels.js';
import { KEY, clean, clearSave, mergeSave, openStore, readSave, writeSave } from '../src/save.js';

const { view, economy } = sim, { W, H: Hh } = view, plain = v => JSON.parse(JSON.stringify(v));
const memory = (start = {}) => { const m = new Map(Object.entries(start)); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
// Runs fn(sim, layout) in a fresh process whose page address asks for another level: the level is fixed when the modules load.
const inLevel2 = fn => inLevel(2, fn), inLevel3 = fn => inLevel(3, fn);
function inLevel(level, fn) {
  const at = f => JSON.stringify(new URL(`../src/${f}.js`, import.meta.url).href);
  const code = `globalThis.location = { search: '?level=${level}' }; const sim = await import(${at('sim')}), layout = await import(${at('layout')}), layoutUrl = ${at('layout')}; console.log(JSON.stringify(await (${fn})(sim, layout)));`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr); return JSON.parse(r.stdout);
}

test('save round trip: tools, purses, plants, restoration and what was left of the mess', () => {
  sim.seedRandom(2); sim.restart();
  sim.set({ lvl: { width: 2, blower: 1, blowPower: 1 }, coins: 41, organic: 100, x: 300, y: 500, yaw: 0, restoration: 321.5 });
  assert.equal(sim.plant(1), true); sim.advance(4); sim.collectWhere(x => x > 900);
  const before = sim.snapshot(), store = memory();
  assert.equal(writeSave(store, mergeSave(null, 1, before)), true);
  const read = readSave(store); assert.equal(read.level, 1); assert.equal(read.reached, 1);
  sim.restart(); assert.equal(view.plants.n, 0); assert.equal(sim.lvl.blower, 0);
  sim.restore({ ...read, place: read.levels[1] });
  assert.deepEqual(plain(sim.snapshot()), plain(before));
  assert.equal(view.N, before.place.left); assert.ok(Math.abs(view.prog - before.place.restoration / sim.GOAL) < 0.01); assert.equal(sim.set({}).broomHalf, 38);
  clearSave(store); assert.equal(readSave(store), null);
  sim.restore({ place: { restoration: 5, round: 3, won: false, left: 0, plants: [] } }); assert.equal(view.N, 0); assert.equal(sim.checkCleared(), true);
  sim.nextMess(); assert.equal(economy.round, 4); sim.restart();
});

test('a level keeps its own progress when another is saved', () => {
  const place = restoration => ({ restoration, round: 1, won: false, left: 5, plants: [[1, 2, 0, 1, 0.5]] });
  const one = mergeSave(null, 1, { scrap: 1, organic: 2, lvl: { cap: 1 }, place: place(10) }), two = mergeSave(one, 2, { scrap: 7, organic: 8, lvl: { cap: 2 }, place: place(20) });
  assert.equal(two.levels[1].restoration, 10); assert.equal(two.levels[2].restoration, 20); assert.equal(two.scrap, 7); assert.equal(two.lvl.cap, 2); assert.equal(two.reached, 2);
  assert.equal(mergeSave(two, 1, { scrap: 0, organic: 0, lvl: {}, place: place(11) }).reached, 2);
});

test('damaged saves never throw', () => {
  for (const s of ['', 'null', '[]', '{', '7', '{"v":99,"level":2}', '"x"']) assert.equal(readSave(memory({ [KEY]: s })), null, s);
  const c = readSave(memory({ [KEY]: '{"v":1,"level":"two","scrap":-4,"organic":"NaN","lvl":{"width":1e99,"cap":null,"__proto__":{"x":1}},"levels":{"1":{"restoration":null,"round":0,"plants":[null,[1],["a",2,0],[1,2,9],[100,200,1,7]]},"x":{},"2":5}}' }));
  assert.equal(c.level, 1); assert.equal(c.scrap, 0); assert.equal(c.organic, 0); assert.equal(c.lvl.width, 100); assert.equal(c.lvl.cap, 0);
  assert.deepEqual(c.levels, { 1: { restoration: 0, round: 1, won: false, left: null, plants: [[100, 200, 1, 1, 0.5]], burrows: [] } });
  sim.restore({ ...c, place: { ...c.levels[1], plants: [[-50, 20, 0, 1, 0.5], [100, 200, 1, 1, 0.5]] } }); assert.equal(view.plants.n, 1); assert.equal(view.N, 313); sim.restart();
  const angry = { getItem() { throw new Error('no'); }, setItem() { throw new Error('full'); }, removeItem() { throw new Error('no'); } };
  assert.equal(readSave(angry), null); assert.equal(writeSave(angry, {}), false); clearSave(angry); assert.equal(clean(undefined), null);
});

test('which storage a page may touch', () => {
  const local = memory({ [KEY]: 'mine' }), session = memory({ [KEY]: 'throwaway' }), S = { local, session };
  assert.equal(openStore('', S), local); assert.equal(openStore('?pose=start', S), null); assert.equal(openStore('?level=2&pose=wide', S), null);
  assert.equal(openStore('?fresh=2', S), session); assert.equal(session.getItem(KEY), 'throwaway');
  assert.equal(openStore('?fresh=1', S), session); assert.equal(session.getItem(KEY), null); assert.equal(local.getItem(KEY), 'mine');
  assert.equal(openStore('', {}), null, 'nothing outside a browser');
});

test('level resolution: address, then save, then the first', () => {
  assert.equal(LEVEL, 1);
  assert.equal(resolveLevel('', null), 1); assert.equal(resolveLevel('', { level: 2 }), 2); assert.equal(resolveLevel('?level=1', { level: 2 }), 1);
  assert.equal(resolveLevel('?level=2', null), 2); assert.equal(resolveLevel('?level=9', { level: 2 }), 2); assert.equal(resolveLevel('?level=toString', { level: 44 }), 1);
  for (const L of Object.values(LEVELS)) { assert.equal(L.world.H / 200 % 2, 1); if (L.mix) assert.ok(Math.abs(L.mix.reduce((a, b) => a + b) - 1) < 1e-9); }
});

test('the second level: its world, its mess, its creek', () => {
  const r = inLevel2(async (sim, layout) => {
    sim.seedRandom(1); sim.restart(); const v = sim.view, kinds = [0, 0, 0, 0, 0], n = v.N;
    for (let i = 0; i < n; i++) kinds[v.SH[i] | 0]++;
    sim.set({ x: 1200, y: 700, yaw: 0.4, acting: true, keys: ['KeyW'] }); sim.advance(5);
    let out = 0; for (let i = 0; i < v.N; i++) if (!(v.X[i] >= v.R[i] - 0.01 && v.X[i] <= 2200 - v.R[i] + 0.01 && v.Y[i] >= v.R[i] - 0.01 && v.Y[i] <= 1400 - v.R[i] + 0.01)) out++;
    const g = layout.fencePosts().filter(p => p.x === -layout.fence.offset && Math.abs(p.y - layout.gate.y) <= 100).length;
    const { x, y } = layout.collector, near = layout.treeList().filter(t => t.x > -110 && t.x < 2310 && t.y > -110 && t.y < 1510).length;
    return { n, kinds, out, W: v.W, H: v.H, GW: v.GW, GH: v.GH, goal: sim.GOAL, g, near, puddles: layout.puddles.length, widest: Math.max(...layout.puddles.map(p => p.rx)), dry: layout.puddleField(x, y), start: layout.puddleField(layout.player.start.x, layout.player.start.y), px: v.player.x > 1200 };
  });
  assert.equal(r.n, Math.round(2200 * 1400 * 500 / 2400000 * 1.6)); assert.equal(r.n, 1027); assert.equal(r.out, 0); assert.ok(r.px);
  assert.deepEqual([r.W, r.H, r.GW, r.GH, r.goal], [2200, 1400, 88, 56, 9000]);
  assert.ok(r.kinds[1] / r.n > 0.33 && (r.kinds[0] + r.kinds[3]) / r.n < 0.4, 'cans lead, organics a third');
  assert.equal(r.g, 2, 'a gate bay in the middle'); assert.equal(r.near, 0); assert.equal(r.puddles, 11); assert.equal(r.widest, 190); assert.ok(r.dry < -0.5 && r.start < -0.5);
});

test('the gate opens when the clearing is restored, and only at the gate', () => {
  sim.seedRandom(1); sim.restart();
  assert.equal(sim.atGate(), null, 'not from the starting place');
  sim.set({ x: 60, y: 500 }); assert.deepEqual(sim.atGate(), { to: 2, open: false });
  sim.set({ restoration: sim.GOAL - 1 }); assert.equal(sim.atGate().open, false);
  sim.set({ restoration: sim.GOAL }); assert.equal(sim.atGate().open, true); sim.updatePlants(0.1); assert.equal(sim.snapshot().place.won, true);
  sim.set({ x: 60, y: 760 }); assert.equal(sim.atGate(), null); sim.set({ x: 106, y: 500 }); assert.ok(sim.atGate()); sim.set({ x: 107, y: 500 }); assert.equal(sim.atGate(), null);
  sim.restart(); sim.set({ x: 60, y: 500 }); assert.equal(sim.atGate().open, false);
  assert.deepEqual(inLevel2(sim => { sim.restart(); sim.set({ x: 60, y: 700 }); return sim.atGate(); }), { to: 3, open: false, back: 1 }, 'the way back is always open');
});

test('the blower: when it is sold, and swapping', () => {
  sim.restart(); sim.sellBlower(false); sim.set({ coins: 1000 });
  assert.equal(sim.buyBlower('blower'), false); assert.equal(sim.swapTool(), false); assert.equal(view.tool, 'broom');
  sim.sellBlower(true); assert.deepEqual(sim.blowerShop().map(u => u.id), ['blower']); assert.equal(sim.buyBlower('blowPower'), false);
  assert.equal(sim.buyBlower('blower'), true); assert.equal(economy.scrap, 850); assert.equal(sim.buyBlower('blower'), false);
  assert.deepEqual(sim.blowerShop().map(sim.cost), [60, 50]); const r0 = view.blower.range; assert.equal(sim.buyBlower('blowReach'), true); assert.ok(view.blower.range > r0);
  assert.equal(sim.swapTool(), true); assert.equal(view.tool, 'blower'); assert.equal(view.blowing, 0);
  sim.set({ acting: true }); sim.advance(0.5); assert.ok(view.blowing > 0.9 && !view.broom.down); sim.set({ acting: false }); sim.advance(1); assert.ok(view.blowing < 0.01);
  sim.sellBlower(false); sim.restart(); assert.equal(view.tool, 'broom');
});

test('the blower throws light pieces far, spreads them, and barely moves heavy ones', () => {
  const push = type => {
    sim.seedRandom(4); sim.restart(); const at = [];
    for (let i = 0; i < 25; i++) at.push([330 + 12 * (i % 5), 826 + 12 * (i / 5 | 0), type]);
    sim.set({ lvl: { blower: 1 }, tool: 'blower', x: 150, y: 850, yaw: 0, pieces: at, acting: true, keys: [] }); sim.advance(1); sim.set({ acting: false }); sim.advance(2);
    let dx = 0, sd = 0; for (let i = 0; i < 25; i++) { dx += (view.X[i] - at[i][0]) / 25; sd += (view.Y[i] - 850) ** 2 / 25; }
    return { dx, sd: Math.sqrt(sd) };
  };
  const [paper, can, bag, apple, foam] = [0, 1, 2, 3, 4].map(push);
  for (const light of [paper, bag, foam]) { assert.ok(light.dx > 130 && light.dx < 300, `light went ${light.dx}`); assert.ok(light.sd > 25, 'scattered'); for (const heavy of [can, apple]) assert.ok(light.dx > 3 * heavy.dx, `${light.dx} against ${heavy.dx}`); }
  sim.restart();
});

test('planting preview: legal or not, and planted when the key is let go', () => {
  sim.seedRandom(3); sim.restart(); sim.set({ x: 300, y: 500, yaw: 0, organic: 5 });
  assert.equal(view.ghost, null); sim.setGhost(0);
  assert.equal(view.ghost.ok, false); assert.equal(view.ghost.why, 'not enough organic matter'); assert.equal(economy.message, '', 'nothing was refused yet');
  sim.set({ organic: 100 }); sim.updatePlants(0);
  assert.deepEqual({ ...view.ghost, x: Math.round(view.ghost.x) }, { x: 415, y: 500, kind: 0, ok: true, greenR: 70, why: '' });
  sim.set({ x: layout.puddles[0].x - 115, y: layout.puddles[0].y }); sim.updatePlants(0); assert.equal(view.ghost.why, "can't plant in a puddle");
  sim.set({ x: 1400, y: 500 }); sim.updatePlants(0); assert.equal(view.ghost.why, 'too close to the fence');
  sim.setGhost(2); assert.equal(view.ghost.greenR, 220); assert.equal(sim.dropGhost(0), false, 'another key'); assert.equal(view.ghost.kind, 2);
  sim.letGo(); assert.equal(view.ghost, null); assert.equal(sim.dropGhost(2), false); assert.equal(view.plants.n, 0, 'losing the mouse plants nothing');
  sim.set({ x: 300, y: 500 }); sim.setGhost(0); assert.equal(sim.dropGhost(0), true); assert.equal(view.ghost, null); assert.equal(view.plants.n, 1);
  sim.setGhost(0); assert.equal(view.ghost.why, 'too close to another plant'); assert.equal(sim.dropGhost(0), false); assert.equal(economy.message, 'too close to another plant');
  sim.restart();
});

// ───────────── The third level, and the hedgehogs ─────────────
test('the third level: resolution, its world, its mess, and the chain of gates', () => {
  assert.equal(resolveLevel('?level=3', null), 3); assert.equal(resolveLevel('', { level: 3 }), 3); assert.equal(resolveLevel('?level=5', { level: 3 }), 3);
  const r = inLevel3(async (sim, layout) => {
    sim.seedRandom(1); sim.restart(); const v = sim.view, kinds = [0, 0, 0, 0, 0], n = v.N; for (let i = 0; i < n; i++) kinds[v.SH[i] | 0]++;
    let out = 0; for (let i = 0; i < n; i++) if (!(v.X[i] >= v.R[i] - 0.01 && v.X[i] <= 2600 - v.R[i] + 0.01 && v.Y[i] >= v.R[i] - 0.01 && v.Y[i] <= 1800 - v.R[i] + 0.01)) out++;
    const { x, y } = layout.collector, S = layout.player.start, posts = layout.fencePosts().filter(p => p.x === -layout.fence.offset && Math.abs(p.y - layout.gate.y) <= 100).length;
    const c = (await import(new URL('./poses.js', layoutUrl))).strike('wide'), k = 1 / Math.tan(75 * Math.PI / 360); let unseen = 0;
    for (const [px, py] of [[0, 0], [2600, 0], [0, 1800], [2600, 1800]]) { const a = px - c.x, side = c.y - py, depth = a * Math.cos(c.pitch) - c.z * Math.sin(c.pitch), up = -c.z * Math.cos(c.pitch) - a * Math.sin(c.pitch); if (Math.abs(side / depth * k * 9 / 16) >= 1 || Math.abs(up / depth * k) >= 1) unseen++; }
    sim.restart(); sim.set({ x: 60, y: 900 }); const gate = sim.atGate();
    return { n, kinds, out, posts, unseen, gate, goal: sim.GOAL, grid: [v.GW, v.GH], pools: layout.puddles.length, far: Math.min(...layout.puddles.map(p => p.x - p.rx)), dry: [layout.puddleField(x, y), layout.puddleField(S.x, S.y), layout.puddleField(30, 900)] };
  });
  assert.equal(r.n, Math.round(2600 * 1800 * 500 / 2400000 * 2)); assert.equal(r.n, 1950); assert.equal(r.out, 0); assert.deepEqual([r.goal, ...r.grid, r.pools], [22000, 104, 72, 6]);
  assert.ok((r.kinds[1] + r.kinds[4]) / r.n > 0.55, 'mostly cans and foam'); assert.ok(r.far > 1500, 'the pools are all at the far end'); for (const d of r.dry) assert.ok(d < -0.5);
  assert.equal(r.posts, 2); assert.equal(r.unseen, 0, 'the wide view shows all of it'); assert.deepEqual(r.gate, { to: 4, open: false, back: 2 });
  assert.deepEqual(inLevel2(sim => { sim.restart(); sim.set({ x: 60, y: 700, restoration: sim.GOAL }); return sim.atGate(); }), { to: 3, open: true, back: 1 });
});

const C = layout.collector, H = view.helpers, away = (h, x, y) => Math.hypot(H.X[h] - x, H.Y[h] - y), left = i => Math.hypot(view.X[i] - C.x, view.Y[i] - C.y);
test('a hedgehog noses a piece to the collector, whatever it weighs, and the collector has it', () => {
  for (const type of [0, 1, 2, 3, 4]) {
    sim.restart(); sim.set({ x: 60, y: 60, pieces: [[C.x - 620, C.y + 130, type]], burrows: [[C.x - 330, C.y - 60]] });
    const scrap = economy.scrap + economy.organic, restored = economy.restoration, start = left(0); let fastest = 0, x = view.X[0], y = view.Y[0];
    for (let k = 0; k < 240; k++) { sim.advance(0.25); if (!view.N) break; if (left(0) > 110) fastest = Math.max(fastest, Math.hypot(view.X[0] - x, view.Y[0] - y) * 4); x = view.X[0]; y = view.Y[0]; }
    assert.ok(start > 600); assert.equal(view.N, 0, `type ${type} still lies ${view.N && left(0)} cm away`); assert.equal(sim.helperBanked(), 1);
    assert.ok(economy.scrap + economy.organic > scrap && economy.restoration >= restored + 1); assert.ok(fastest > 30 && fastest < 55, `${fastest} cm/s`);
  }
  sim.restart();
});

test('a hedgehog has at most three pieces before its nose, four once it has learnt to', () => {
  for (const nosing of [0, 1]) {
    sim.seedRandom(2); sim.restart(); sim.set({ x: 60, y: 60, lvl: { nosing }, burrows: [[C.x - 330, C.y - 60]] }); sim.herd(60, C.x - 480, C.y + 60, 60); let most = 0;
    for (let k = 0; k < 90 * 60; k++) { sim.step(2); sim.step(1); sim.collect(1 / 60); most = Math.max(most, H.held[0]); }
    assert.ok(most >= 2 && most <= 3 + nosing, `${most}`); assert.ok(sim.helperBanked() >= 5, `${sim.helperBanked()} banked in 90 s`);
  }
  sim.restart();
});

test('hedgehogs work in shifts, keep off fence, hole, machine, trunks and each other, and never stay stuck', () => {
  sim.seedRandom(5); sim.restart(); const rnd = layout.rng(9);
  for (let i = 0; i < 40; i++) sim.set({ plants: [[rnd() * W, rnd() * Hh, 1 + (rnd() * 2 | 0), 1]] });
  for (let g = 0; g < 500 && H.n < 6; g++) sim.dig(C.x + (rnd() - 0.5) * 900, C.y + (rnd() - 0.5) * 700, true); assert.equal(H.n, 6);
  assert.equal(sim.dig(700, 500, true), false, 'six are the most'); assert.match(economy.message, /^6 burrows/);
  const still = Array(6).fill(0), seen = new Set();
  for (let k = 0; k < 300 * 60; k++) {
    if (k % 180 === 0) { sim.set({ keys: rnd() < 0.7 ? ['KeyW'] : [] }); sim.turn((rnd() - 0.5) * 3, 0); }
    const x = Array.from(H.X), y = Array.from(H.Y); sim.step(2); sim.step(1); sim.collect(1 / 60);
    for (let h = 0; h < 6; h++) {
      seen.add(H.state[h]); assert.ok(H.X[h] >= 11 && H.X[h] <= W - 11 && H.Y[h] >= 11 && H.Y[h] <= Hh - 11, 'inside the fence');
      assert.ok(away(h, C.x, C.y) > C.intakeR, 'not in the hole'); still[h] = H.state[h] && away(h, x[h], y[h]) < 0.02 ? still[h] + 1 : 0; assert.ok(still[h] < 5 * 60, `hedgehog ${h} has not moved for 5 s at ${x[h]}, ${y[h]}`);
      if (H.state[h]) for (let j = 0; j < h; j++) if (H.state[j]) assert.ok(away(h, H.X[j], H.Y[j]) > 14, 'through each other');
    }
  }
  assert.deepEqual([...seen].sort(), [0, 1, 2, 3, 4]); assert.ok(sim.helperBanked() > 60, `${sim.helperBanked()}`); sim.restart(); assert.equal(H.n, 0);
});

test('a hedgehog steps aside for the player and goes back to work', () => {
  sim.seedRandom(3); sim.restart(); sim.set({ x: 60, y: 60, burrows: [[C.x - 330, C.y - 60]] }); for (let k = 0; k < 600 && H.state[0] !== 2; k++) sim.advance(0.05); assert.equal(H.state[0], 2);
  sim.set({ x: H.X[0] - 200, y: H.Y[0], yaw: 0, keys: ['KeyW'] }); let nearest = 1e9, aside = false;
  for (let k = 0; k < 90; k++) { sim.advance(1 / 60); nearest = Math.min(nearest, away(0, view.player.x, view.player.y)); aside ||= H.state[0] === 3; }
  assert.ok(aside); assert.ok(nearest > 40, `${nearest} cm`); sim.set({ keys: [] }); for (let k = 0; k < 40 && H.state[0] === 3; k++) sim.advance(0.1); assert.ok([1, 2, 4].includes(H.state[0])); assert.ok(away(0, view.player.x, view.player.y) > 79);
  sim.restart();
});

test('a burrow that may be dug close to the collector is one its hedgehog can come home to', () => {
  let dug = 0;
  for (const r of [128, 150, 175]) for (let a = 0; a < 360; a += 30) {
    sim.seedRandom(2); sim.restart(); sim.set({ x: 60, y: 60 }); if (!sim.dig(C.x + Math.cos(a / 57.2958) * r, C.y + Math.sin(a / 57.2958) * r, true)) continue; dug++;
    let naps = 0, before = 0; for (let k = 0; k < 90 * 60; k++) { sim.step(2); sim.step(1); sim.collect(1 / 60); if (H.state[0] === 0 && before !== 0) naps++; before = H.state[0]; }
    assert.ok(naps >= 1 && sim.helperBanked() >= 1, `${r} cm at ${a} degrees: ${naps} naps, ${sim.helperBanked()} banked`);
  }
  assert.ok(dug > 24); assert.equal(sim.canPlant(sim.BURROW, C.x + 140, C.y), 'too close to the collector'); sim.restart();
});

test('burrows: when they are sold, what they cost, where they go, and through a save', () => {
  sim.restart(); sim.sellHelpers(false); sim.set({ x: 300, y: 500, yaw: 0, organic: 1000 }); assert.equal(sim.burrowShop(), false); sim.setGhost(sim.BURROW); assert.equal(view.ghost, null); assert.equal(sim.dig(), false); assert.deepEqual(sim.helperShop(), []);
  sim.sellHelpers(true); assert.equal(sim.burrowCost(), 40); sim.setGhost(sim.BURROW); assert.ok(view.ghost.ok); assert.equal(view.ghost.kind, 3); assert.equal(sim.dropGhost(sim.BURROW), true);
  assert.equal(H.n, 1); assert.equal(economy.organic, 960); assert.equal(sim.burrowCost(), 54); assert.equal(sim.dig(), false); assert.equal(economy.message, 'too close to a burrow'); assert.equal(sim.canPlant(2, 430, 500), 'too close to a burrow');
  assert.deepEqual(sim.helperShop().map(u => u.id), ['nosing', 'paws', 'roam']); assert.equal(sim.buyHelper('paws'), true); assert.equal(economy.organic, 925); assert.equal(sim.buyHelper('width'), false);
  sim.set({ burrows: [[700, 200]] }); sim.advance(8);
  const store = memory(); writeSave(store, mergeSave(null, 1, sim.snapshot())); const read = readSave(store); assert.deepEqual(read.levels[1].burrows, [[415, 500], [700, 200]]);
  sim.restart(); assert.equal(H.n, 0); sim.restore({ ...read, place: read.levels[1] }); assert.equal(H.n, 2); assert.equal(sim.lvl.paws, 1); assert.deepEqual(sim.snapshot().place.burrows, [[415, 500], [700, 200]]); assert.equal(H.state[0], 0, 'asleep at home');
  sim.advance(3); assert.notEqual(H.state[0], 0, 'and out again');
  const many = clean({ v: 1, levels: { 1: { burrows: [...Array(9).fill([500, 500]), 'x', [NaN, 1]] } } }); assert.equal(many.levels[1].burrows.length, 6); assert.deepEqual(clean({ v: 1, levels: { 1: {} } }).levels[1].burrows, [], 'a save from before there were any');
  sim.sellHelpers(false); sim.restart();
});

test('six busy hedgehogs among 2200 pieces and dozens of trunks: a step stays under 1.5 ms', () => {
  const r = inLevel3(async (sim, layout) => {
    sim.seedRandom(1); sim.restart(); sim.spawn(2200); const rnd = layout.rng(4), c = layout.collector; for (let i = 0; i < 60; i++) sim.set({ plants: [[rnd() * 2600, rnd() * 1800, 1 + (rnd() * 2 | 0), 1]] });
    for (let g = 0; g < 500 && sim.view.helpers.n < 6; g++) sim.dig(c.x + (rnd() - 0.5) * 1000, c.y + (rnd() - 0.5) * 800, true);
    let best = 1e9, awake = 0; for (let k = 0; k < 6; k++) { const t = performance.now(); for (let i = 0; i < 300; i++) { sim.step(1); for (let h = 0; h < 6; h++) awake += sim.view.helpers.state[h] ? 1 / 10800 : 0; } best = Math.min(best, (performance.now() - t) / 300); }
    return { best, awake, n: sim.view.helpers.n, live: sim.view.N };
  });
  assert.equal(r.n, 6); assert.equal(r.live, 2200); assert.ok(r.awake > 0.5); assert.ok(r.best < 1.5, `${r.best} ms`);
});

// ───────────── The vacuum pack, and the fourth level ─────────────
const vacuum = (o = {}) => { sim.restart(); sim.set({ lvl: { vac: 1, ...o.lvl }, tool: 'vac', x: 300, y: 500, yaw: 0, keys: [], pieces: o.pieces || [], pack: o.pack || [] }); };
test('the vacuum: when it is sold, and the order of the tools', () => {
  sim.restart(); sim.sellVac(false); sim.set({ coins: 1700 }); assert.deepEqual(sim.vacShop(), []); assert.equal(sim.buyVac('vac'), false); assert.equal(sim.swapTool(), false);
  sim.sellVac(true); assert.equal(sim.buyVac('vacCap'), false); assert.equal(sim.buyVac('vac'), true); assert.equal(economy.scrap, 100); assert.equal(sim.buyVac('vac'), false); assert.deepEqual(sim.vacShop().map(u => u.id), ['vacCap', 'vacPull', 'vacReach']);
  assert.equal(sim.swapTool(), true); assert.equal(view.tool, 'vac'); sim.swapTool(); assert.equal(view.tool, 'broom', 'without a blower');
  sim.set({ lvl: { blower: 1 } }); const seen = [1, 1, 1, -1].map(by => { sim.swapTool(by); return view.tool; }); assert.deepEqual(seen, ['blower', 'vac', 'broom', 'vac']);
  const reach = view.vac.reach; sim.set({ lvl: { vacCap: 1, vacReach: 1 } }); assert.equal(view.vac.capacity, 18); assert.equal(view.vac.reach, reach + 30); assert.equal(view.vac.halfAngle, 28 * Math.PI / 180); sim.sellVac(false); sim.restart(); assert.equal(view.tool, 'broom');
});

test('the vacuum pulls light pieces faster than heavy ones, only inside its cone, and swallows them at the nozzle', () => {
  const time = type => { vacuum({ pieces: [[300 + view.vac.nozzle + 90, 500, type]] }); sim.set({ acting: true }); let t = 0; while (view.N && t < 20) { sim.advance(1 / 60); t += 1 / 60; } assert.equal(view.vac.load, 1); return t; };
  const [paper, can, bag, apple, foam] = [0, 1, 2, 3, 4].map(time); for (const light of [paper, bag, foam]) for (const heavy of [can, apple]) assert.ok(heavy > 2 * light, `${light} s against ${heavy} s`);
  const purse = economy.scrap + economy.organic; assert.equal(purse, 0, 'nothing is banked yet'); assert.equal(economy.binned, 0);
  const n = view.vac.nozzle; vacuum({ pieces: [[300 + n + 60, 580, 2], [300 + n + 210, 500, 2], [200, 500, 2]] }); sim.set({ acting: true }); sim.advance(1); assert.equal(view.N, 3); for (const [i, x] of [[0, 300 + n + 60], [1, 300 + n + 210], [2, 200]]) assert.ok(Math.abs(view.X[i] - x) < 0.01, 'beside, beyond, behind'); sim.restart();
});

test('a full pack takes nothing more, slows the player down, and does not count as cleared', () => {
  vacuum({ pieces: Array.from({ length: 30 }, (_, i) => [420 + 14 * (i % 6), 465 + 14 * (i / 6 | 0), 2]) }); sim.set({ acting: true }); sim.advance(12);
  assert.equal(view.vac.load, 12); assert.equal(view.vac.full, true); assert.equal(view.N, 18); assert.ok(view.vac.sucking < 0.01); const at = Array.from(view.X.subarray(0, 18)); sim.advance(1); assert.deepEqual(Array.from(view.X.subarray(0, 18)), at, 'no more suction');
  const walked = pack => { vacuum({ pack }); const x = view.player.x; sim.set({ keys: ['KeyW'] }); sim.advance(1); return view.player.x - x; }; const light = walked([]), full = walked(Array(12).fill(2)); assert.ok(Math.abs(full / light - 0.75) < 0.01, `${full / light}`);
  vacuum({ pack: [1] }); assert.equal(sim.checkCleared(), false); sim.setFiring(true); sim.advance(0.1); assert.equal(view.vac.load, 0); assert.equal(sim.checkCleared(), false, 'still in the air'); sim.restart();
});

test('the vacuum fires real pieces, and the collector banks them', () => {
  sim.seedRandom(4); vacuum({ pack: [0, 1, 2, 3, 4, 0, 1, 2, 3, 4, 2, 4] }); sim.set({ x: C.x - 400, y: C.y }); assert.equal(sim.setFiring(true), true);
  sim.advance(0.5); assert.ok(view.vac.firing > 0.5); const out = 12 - view.vac.load; assert.ok(out >= 4 && out <= 5, `${out} shots in half a second`); assert.equal(view.vac.air.n + view.N + view.NF + economy.binned, out);
  sim.advance(1.2); assert.equal(view.vac.load, 0); assert.ok(view.N + economy.binned > 0); sim.advance(12); assert.ok(economy.binned >= 10, `${economy.binned} of 12`); assert.equal(economy.binned + view.N, 12); assert.ok(economy.scrap > 0 && economy.organic > 0); assert.ok(economy.restoration >= 10); assert.ok(view.vac.firing < 0.01);
  vacuum({ pack: [2, 2, 2] }); sim.set({ firing: true }); sim.swapTool(); sim.advance(1); assert.equal(view.vac.load, 3, 'put away'); assert.equal(sim.setFiring(true), false);
  vacuum({ pack: [1, 1] }); sim.set({ x: W - 60, firing: true }); sim.advance(3); assert.equal(view.N, 2); for (let i = 0; i < 2; i++) assert.ok(view.X[i] < W && view.X[i] > 0, 'inside the fence'); sim.restart();
});

test('what is in the pack survives a save and a change of level; saves from before there was one still load', () => {
  sim.seedRandom(2); vacuum({ pack: [0, 2, 2, 4, 1] }); sim.set({ firing: true }); sim.advance(0.05); assert.equal(view.vac.air.n, 1); const before = sim.snapshot(); assert.deepEqual(before.pack, [1, 1, 2, 0, 1], 'with the piece in the air');
  const store = memory(); writeSave(store, mergeSave(null, 3, before)); const read = readSave(store); sim.restart(); assert.equal(view.vac.load, 0);
  sim.restore({ ...read, place: read.levels[4] }); assert.equal(view.vac.load, 5, 'on another level'); assert.deepEqual(plain(sim.snapshot().pack), [1, 1, 2, 0, 1]);
  const old = clean({ v: 1, level: 3, scrap: 5, lvl: { blower: 1 }, levels: {} }); assert.deepEqual(old.pack, [0, 0, 0, 0, 0]); sim.restore({ ...old, place: undefined }); assert.equal(view.vac.load, 0); assert.equal(sim.lvl.vac, 0); assert.equal(sim.lvl.blower, 1);
  assert.deepEqual(clean({ v: 1, pack: [2, 'x', -3, NaN] }).pack, [2, 0, 0, 0, 0]); sim.restart();
});

test('the fourth level: resolution, its world, its mess, its pools, and the chain of gates', () => {
  assert.equal(resolveLevel('?level=4', null), 4); assert.equal(resolveLevel('', { level: 4 }), 4);
  const r = inLevel(4, async (sim, layout) => {
    sim.seedRandom(1); sim.restart(); const v = sim.view, kinds = [0, 0, 0, 0, 0], n = v.N; for (let i = 0; i < n; i++) kinds[v.SH[i] | 0]++;
    let out = 0; for (let i = 0; i < n; i++) if (!(v.X[i] >= v.R[i] - 0.01 && v.X[i] <= 3200 - v.R[i] + 0.01 && v.Y[i] >= v.R[i] - 0.01 && v.Y[i] <= 2200 - v.R[i] + 0.01)) out++;
    const { x, y } = layout.collector, S = layout.player.start, posts = layout.fencePosts().filter(p => p.x === -layout.fence.offset && Math.abs(p.y - layout.gate.y) <= 100).length;
    const c = (await import(new URL('./poses.js', layoutUrl))).strike('wide'), k = 1 / Math.tan(75 * Math.PI / 360); let unseen = 0;
    for (const [px, py] of [[0, 0], [3200, 0], [0, 2200], [3200, 2200]]) { const a = px - c.x, side = c.y - py, depth = a * Math.cos(c.pitch) - c.z * Math.sin(c.pitch), up = -c.z * Math.cos(c.pitch) - a * Math.sin(c.pitch); if (Math.abs(side / depth * k * 9 / 16) >= 1 || Math.abs(up / depth * k) >= 1) unseen++; }
    sim.restart(); sim.set({ x: 60, y: 1100 }); let best = 1e9; const gate = sim.atGate(); for (let i = 0; i < 4; i++) { sim.seedRandom(1); sim.restart(); best = Math.min(best, sim.bench(3373, 240).msPerStep); }
    return { n, kinds, out, posts, unseen, gate, best, goal: sim.GOAL, grid: [v.GW, v.GH], rx: layout.puddles.map(p => p.rx), dry: [layout.puddleField(x, y), layout.puddleField(S.x, S.y), layout.puddleField(30, 1100)] };
  });
  assert.equal(r.n, Math.round(3200 * 2200 * 500 / 2400000 * LEVELS[4].density)); assert.equal(r.n, 3373); assert.equal(r.out, 0); assert.deepEqual([r.goal, ...r.grid], [LEVELS[4].goal, 128, 88]);
  assert.ok((r.kinds[0] + r.kinds[2] + r.kinds[4]) / r.n > 0.7, 'mostly light'); assert.equal(r.rx.length, 14); assert.equal(r.rx.filter(x => x <= 90).length, 11); for (const d of r.dry) assert.ok(d < -0.5);
  assert.equal(r.posts, 2, 'a gate bay in the middle'); assert.equal(r.unseen, 0); assert.deepEqual(r.gate, { to: 3, open: true }); assert.ok(r.best < 1.5, `${r.best} ms a step`);
  assert.deepEqual(inLevel3(sim => { sim.restart(); sim.set({ x: 60, y: 900, restoration: sim.GOAL }); return sim.atGate(); }), { to: 4, open: true, back: 2 });
});

// ───────────── The jetpack ─────────────
const jet = (o = {}) => { sim.restart(); sim.set({ lvl: { jet: 1, ...o.lvl }, x: 300, y: 500, yaw: 0, keys: [], pieces: o.pieces || [] }); sim.set({ fuel: view.jet.seconds }); };
test('the jetpack: when it is sold, and what it costs', () => {
  sim.restart(); sim.sellJet(false); sim.set({ coins: 1400 }); assert.deepEqual(sim.jetShop(), []); assert.equal(sim.buyJet('jet'), false);
  sim.set({ thrust: true }); sim.advance(1); assert.equal(view.player.z, 0, 'no jetpack, no flight'); assert.equal(view.jet.owned, false);
  sim.sellJet(true); assert.equal(sim.buyJet('jetFuel'), false); assert.equal(sim.buyJet('jet'), true); assert.equal(economy.scrap, 400); assert.equal(sim.buyJet('jet'), false);
  assert.deepEqual(sim.jetShop().map(u => u.id), ['jetFuel', 'jetThrust']); const s = view.jet.seconds; assert.equal(sim.buyJet('jetFuel'), true); assert.equal(view.jet.seconds, s + 1.5); assert.equal(view.jet.fuel, 1);
  sim.sellJet(false); sim.restart(); assert.equal(view.jet.owned, false);
});
test('the jetpack climbs to its ceiling and no further, flies level there, and comes down when the tank is dry', () => {
  jet({ lvl: { jetFuel: 4 } }); sim.set({ y: 200, thrust: true, keys: ['KeyW'] }); let top = 0, x = view.player.x, far = 0;
  for (let k = 0; k < 60 * 6; k++) { sim.advance(1 / 60); top = Math.max(top, view.player.z); if (k === 119) far = view.player.x - x; assert.ok(view.player.z >= 0 && view.player.z <= view.jet.ceiling); }
  assert.ok(top > view.jet.ceiling - 12, `${top}`); assert.ok(Math.abs(view.jet.climb) < 8, 'level at the top'); assert.ok(far > 2 * 220 * 1.3, `faster than on foot: ${far}`); assert.ok(view.player.x > W - 30, 'and on it goes, to the fence');
  sim.advance(8); assert.equal(view.player.z, 0, 'down again'); assert.equal(view.jet.landings, 1);
  sim.advance(2); assert.equal(view.player.z, 0, 'key still held: no hopping'); assert.ok(view.jet.fuel > 0.3, 'and the tank fills'); assert.equal(view.jet.on, false);
  sim.set({ keys: [], thrust: false }); sim.advance(8); assert.equal(view.jet.fuel, 1); assert.equal(view.jet.landings, 1); sim.restart();
});
test('the jetpack never leaves the field, never passes the machine or a tree, and never goes below the ground', () => {
  jet({ lvl: { jetFuel: 20 } }); sim.set({ x: W - 300, y: 300, thrust: true, keys: ['KeyW', 'KeyA'] });
  for (let k = 0; k < 600; k++) { sim.advance(1 / 60); const p = view.player; assert.ok(p.x >= 0 && p.x <= W && p.y >= 0 && p.y <= Hh && p.z >= 0); }
  assert.ok(view.player.x > W - 30 && view.player.y > Hh - 30, 'in the corner, inside the fence');
  jet({ lvl: { jetFuel: 20 } }); sim.set({ x: C.x - 300, y: C.y, thrust: true, keys: ['KeyW'] }); sim.advance(5);
  assert.ok(view.player.x > C.x, 'over the pit'); assert.ok(view.player.x < C.x + 100, `the machine is in the way: ${view.player.x}`);
  jet({ lvl: { jetFuel: 20 } }); sim.set({ plants: [[700, 500, 2, 1], [500, 500, 1, 1]], thrust: true }); sim.advance(1.5); sim.set({ keys: ['KeyW'] }); sim.advance(4);
  assert.ok(view.player.x > 520 && view.player.x < 700, `over the bush, not through the tree: ${view.player.x}`); sim.restart();
});
test('tools rest in the air, and the jets push light litter away from under the feet', () => {
  jet({ pieces: [[430, 500, 0]] }); sim.set({ acting: true }); sim.advance(0.3); assert.equal(view.broom.down, true);
  sim.set({ thrust: true }); sim.advance(0.6); assert.ok(view.player.z > 20); assert.equal(view.broom.down, false); assert.equal(view.acting, false);
  sim.set({ thrust: false }); sim.advance(3); assert.equal(view.player.z, 0); assert.equal(view.broom.down, true, 'still held: down again on landing');
  jet({ pieces: [[330, 500, 2], [300, 540, 1]] }); sim.set({ thrust: true }); sim.advance(0.8);
  assert.ok(view.X[0] > 345, `the bag went: ${view.X[0]}`); assert.ok(view.Y[1] - 540 < view.X[0] - 330, 'the can less'); sim.restart();
});
test('the jetpack is saved with the other tools', () => {
  jet({ lvl: { jetFuel: 2, jetThrust: 1 } }); const store = memory(); writeSave(store, mergeSave(null, 3, sim.snapshot())); const read = readSave(store);
  sim.restart(); assert.equal(view.jet.owned, false); sim.restore({ ...read, place: read.levels[3] }); assert.equal(view.jet.owned, true); assert.equal(view.jet.seconds, 7); assert.equal(view.jet.fuel, 1); assert.equal(sim.lvl.jetThrust, 1); sim.restart();
});
