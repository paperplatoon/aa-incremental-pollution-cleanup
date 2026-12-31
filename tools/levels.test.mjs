// Saves, levels, the gate, the leaf blower and the planting preview.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import * as sim from '../src/sim.js';
import * as layout from '../src/layout.js';
import { LEVEL, LEVELS, resolveLevel } from '../src/levels.js';
import { FIT, plan } from '../src/building.js';
import { SURROUND } from '../src/parts/_building_slits.js';
import { LORE, loreOn } from '../src/lore.js';
import { KEY, TOWER_SLOT, clean, clearSave, mergeSave, openStore, readSave, writeSave } from '../src/save.js';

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
  assert.equal(resolveLevel('?level=2', null), 2); assert.equal(resolveLevel('?level=99', { level: 2 }), 2); assert.equal(resolveLevel('?level=toString', { level: 44 }), 1);
  for (const L of Object.values(LEVELS)) { if (!L.building) assert.equal(L.world.H / 200 % 2, 1); if (L.mix) assert.ok(Math.abs(L.mix.reduce((a, b) => a + b) - 1) < 1e-9); }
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
  assert.equal(resolveLevel('?level=3', null), 3); assert.equal(resolveLevel('', { level: 3 }), 3); assert.equal(resolveLevel('?level=99', { level: 3 }), 3);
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


// ───────────── The office: an indoor level off the chain ─────────────
const inOffice = fn => inLevel(5, fn);
test('the office: its floor plan, its mess, and nothing starts inside a wall', () => {
  const r = inOffice(async sim => {
    sim.seedRandom(1); sim.restart(); const v = sim.view, B = v.building;
    let inWall = 0; for (let i = 0; i < v.N; i++) for (const w of B.walls) if (v.X[i] > w.x0 - v.R[i] + 0.5 && v.X[i] < w.x1 + v.R[i] - 0.5 && v.Y[i] > w.y0 - v.R[i] + 0.5 && v.Y[i] < w.y1 + v.R[i] - 0.5) inWall++;
    return { n: v.N, rooms: B.rooms.map(q => q.left), names: B.rooms.map(q => q.name), walls: B.walls.length, pots: B.pots.n, inWall, of: B.of, done: B.done, jet: sim.jetShop().length, burrows: sim.burrowShop() };
  });
  assert.equal(r.n, 760); assert.deepEqual(r.rooms, [40, 90, 170, 110, 140, 90, 120]); assert.equal(r.names[0], 'Corridor'); assert.equal(r.walls, 12); assert.equal(r.pots, 15);
  assert.equal(r.inWall, 0); assert.equal(r.of, 6); assert.equal(r.done, 0); assert.equal(r.jet, 0); assert.equal(r.burrows, false);
  assert.equal(LEVELS[5].side, true); assert.equal(resolveLevel('?level=5', null), 5);
});

test('the office: walls stop the player, the broom and the litter; doors let them through', () => {
  const r = inOffice(async sim => {
    sim.seedRandom(3); sim.restart(); sim.sellJet(true); sim.set({ lvl: { jet: 1, width: 6, flick: 5 }, coins: 0 }); const v = sim.view, B = v.building, at = () => sim.set({});
    const before = B.rooms.map(q => q.left);
    const crossed = () => { sim.advance(1 / 60); return B.rooms.map(q => q.left); };
    // into the wall between Reception and the open office, broom down, then along it, then into a corner
    sim.set({ x: 380, y: 220, yaw: 0, acting: true, keys: ['KeyW'] }); sim.advance(3); const east = at();
    sim.set({ yaw: Math.PI / 2 }); sim.advance(3); sim.set({ yaw: -0.7 }); sim.advance(3); sim.set({ yaw: -Math.PI / 2 - 0.5 }); sim.advance(3);
    for (let k = 0; k < 40; k++) { sim.set({ yaw: k * 1.7, acting: k % 3 > 0 }); sim.advance(0.4); }      // thrash about in the room, flicking
    sim.set({ acting: false, keys: [] }); sim.advance(1);
    const after = crossed(); let inWall = 0;
    for (let i = 0; i < v.N; i++) for (const w of B.walls) if (v.X[i] > w.x0 && v.X[i] < w.x1 && v.Y[i] > w.y0 && v.Y[i] < w.y1) inWall++;
    // Shift does nothing in here; out through the door (x 240) into the corridor, and against the corridor's far wall
    sim.set({ x: 240, y: 300, yaw: Math.PI / 2, keys: ['KeyW', 'ShiftLeft'] }); sim.advance(4); const north = at();
    return { east: [east.x, east.y], north: [north.x, north.y], height: v.player.z, before, after, inWall, live: at().live, binned: at().binned };
  });
  assert.ok(r.east[0] <= 480 - 22 + 0.5 && r.east[0] > 440, `stopped at the wall: ${r.east}`);
  assert.ok(r.north[1] <= 675 - 22 + 0.5 && r.north[1] > 640, `through the door, up to the far wall: ${r.north}`); assert.equal(r.height, 0);
  assert.equal(r.inWall, 0);
  // litter left Reception only through its door: the rooms that do not touch the player's path hold what they held
  for (const z of [2, 3, 4, 5, 6]) assert.equal(r.after[z], r.before[z], `room ${z}`);
  assert.equal(r.after[0] + r.after[1] + r.binned, r.before[0] + r.before[1]);
});

test('the office: a swept room comes clean once, its pots open, and plants finish the job', () => {
  const r = inOffice(async sim => {
    sim.seedRandom(1); sim.restart(); const v = sim.view, B = v.building, e = sim.economy, out = {};
    sim.set({ organic: 0, x: 60, y: 60 }); sim.setGhost(0); out.dirty = v.ghost.why; sim.dropGhost(0); out.none = e.pots;
    sim.set({ sweptRooms: [1] }); sim.advance(0.1); out.clean = B.rooms.map(q => +q.clean); out.events = B.events; out.name = B.lastRoom; out.scrap = sim.set({}).coins;
    sim.set({ organic: 0 }); sim.setGhost(0); out.poor = v.ghost.why; sim.dropGhost(0);
    sim.set({ organic: 10 }); sim.setGhost(0); out.ghost = [v.ghost.x, v.ghost.y, v.ghost.ok]; out.planted = sim.dropGhost(0); out.left = sim.set({}).organic; out.cost = sim.potCost();
    sim.advance(1); out.early = B.rooms[1].air; sim.advance(45); out.grown = B.pots.G[2]; out.air = B.rooms[1].air; out.foul = B.rooms[2].air; out.hall = B.rooms[0].air;
    out.meter = e.restoration; sim.advance(2); out.events2 = B.events;
    sim.set({ x: 560, y: 560, organic: 99 }); sim.setGhost(0); out.hallPot = v.ghost.ok; sim.dropGhost(0);       // the corridor's pots need no sweeping
    sim.set({ sweptRooms: [0, 2, 3, 4, 5, 6], pots: Array.from({ length: 15 }, (_, i) => [i, 1]) }); sim.advance(0.2);
    out.won = e.won; out.end = e.restoration; out.done = B.done; out.next = (sim.nextMess(), sim.set({}).live);
    return out;
  });
  assert.match(r.dirty, /sweep the reception clean first/); assert.equal(r.none, 0);
  assert.deepEqual(r.clean, [0, 1, 0, 0, 0, 0, 0]); assert.equal(r.events, 1); assert.equal(r.events2, 1); assert.equal(r.name, 'Reception');
  assert.equal(r.poor, 'not enough organic matter'); assert.deepEqual(r.ghost, [20, 20, true]); assert.equal(r.planted, true); assert.equal(r.left, 0); assert.equal(r.cost, 11);
  assert.ok(r.early < 0.5 && r.early > 0, `fumes ease out: ${r.early}`); assert.equal(r.grown, 1); assert.ok(r.air > 0.83 && r.air < 0.87, `one pot of two: ${r.air}`); assert.equal(r.foul, 0); assert.ok(r.hall > 0.1 && r.hall < 0.2);
  assert.ok(Math.abs(r.meter - 1000 * (0.6 * 90 / 760 + 0.4 / 15)) < 0.01, `meter ${r.meter}`);
  assert.equal(r.hallPot, true); assert.equal(r.won, true); assert.equal(r.end, 1000); assert.equal(r.done, 6); assert.equal(r.next, 0);
});

test('the office: the save keeps rooms and pots, and being there does not move the player along the chain', () => {
  const r = inOffice(async sim => {
    const save = await import(new URL('./save.js', layoutUrl));
    sim.seedRandom(1); sim.restart(); sim.set({ sweptRooms: [4], pots: [[9, 0.5], [0, 1]], organic: 7 }); sim.advance(0.1);
    const snap = sim.snapshot(), old = save.mergeSave(null, 3, { ...snap, place: null }), merged = save.mergeSave(old, 5, snap, true);
    sim.restore({ ...merged, place: merged.levels[5] }); const v = sim.view, B = v.building;
    return { level: merged.level, reached: merged.reached, place: merged.levels[5], live: v.N, rooms: B.rooms.map(q => q.left), clean: B.rooms.map(q => +q.clean), pots: sim.economy.pots, g: [B.pots.G[9], B.pots.G[0], B.pots.G[1]], events: B.events, scrap: sim.economy.scrap, was: snap.scrap };
  });
  assert.equal(r.level, 3); assert.equal(r.reached, 3);
  assert.deepEqual(r.place.rooms, [40, 90, 170, 110, 0, 90, 120]); assert.deepEqual(r.place.clean, [0, 0, 0, 0, 1, 0, 0]);
  assert.equal(r.live, 620); assert.deepEqual(r.rooms, r.place.rooms); assert.deepEqual(r.clean, r.place.clean); assert.equal(r.pots, 2);
  assert.ok(Math.abs(r.g[0] - 0.5) < 0.01); assert.equal(r.g[1], 1); assert.equal(r.g[2], -1); assert.equal(r.events, 0); assert.equal(r.scrap, r.was);     // no cue and no bonus a second time
});

// ───────────── The pyramid: floors 6 (one room), 7 (2 × 2) and 8 to 10 (rooms of different sizes), the lift, the collector that can be carried ─────────────
test('the pyramid: floor plans, the mess, and what is for sale', () => {
  const plan = sim => { sim.seedRandom(1); sim.restart(); const v = sim.view, B = v.building; let bad = 0;
    for (let i = 0; i < v.N; i++) { for (const w of B.walls) if (v.X[i] > w.x0 && v.X[i] < w.x1 && v.Y[i] > w.y0 && v.Y[i] < w.y1) bad++; if (Math.hypot(v.X[i] - B.core.x, v.Y[i] - B.core.y) < B.core.r + v.R[i] - 0.5) bad++; }
    const org = Array.from({ length: v.N }, (_, i) => sim.TYPES[v.SH[i] | 0].organic ? 1 : 0).reduce((a, b) => a + b, 0), c0 = sim.cost(sim.UPGRADES[0]); sim.set({ coins: 500 });
    return { org, c0, n: v.N, rooms: B.rooms.map(q => q.left), kind: B.kind, walls: B.walls.length, doors: B.doors.length, core: B.core, of: B.of, bad, pots: B.pots.n,
      shop: sim.catalogue().map(g => [g.id, g.items.map(i => i.id)]), boots: sim.buy(3), tank: sim.buyItem('tank'), holds: v.air.capacity, reach: sim.buyItem('reach'), width: sim.buyItem('width'), c1: sim.cost(sim.UPGRADES[0]), tankCost: sim.cost(sim.TANK_ITEMS[0]), lvl: sim.lvl.width, tower: sim.economy.tower }; };
  const a = inLevel(6, plan), b = inLevel(7, plan);
  assert.equal(a.n, 450); assert.equal(a.org, 210); assert.deepEqual([a.c0, a.c1, a.tankCost], [100, 150, 150]); assert.equal(a.pots, 3); assert.deepEqual(a.rooms, [450]); assert.equal(a.kind, 'grid'); assert.equal(a.walls, 3, 'the closet has three'); assert.equal(a.doors, 0); assert.deepEqual(a.core, { x: 325, y: 325, r: 70 }); assert.equal(a.of, 1); assert.equal(a.bad, 0);
  assert.deepEqual(a.shop, [['broom', ['width', 'cap', 'flick']], ['tank', ['tank', 'saver', 'pump']]]); assert.equal(a.boots, false); assert.equal(a.tank, true); assert.equal(a.holds, 70);
  assert.deepEqual(b.shop.map(g => g[0]), ['broom', 'tank', 'walk']); assert.equal(b.boots, true); assert.equal(a.reach, false); assert.equal(a.width, true); assert.equal(a.lvl, 1); assert.equal(a.tower, 1);
  assert.equal(b.n, 1835); assert.equal(b.org, 845); assert.ok(b.rooms.every((q, z) => Math.abs(q - [395, 470, 480, 490][z]) <= 2), 'one or two may settle into a doorway'); assert.equal(b.walls, 9); assert.equal(b.doors, 4); assert.equal(b.of, 4); assert.equal(b.bad, 0); assert.equal(b.pots, 12); assert.equal(b.tower, 2);
  assert.equal(resolveLevel('', null, true), 6); assert.equal(resolveLevel('', { level: 7 }, true), 7); assert.equal(resolveLevel('', { level: 7 }), 1); assert.equal(resolveLevel('', { level: 2 }, true), 6);
});

test('nothing rests hard against a wall, and the broom can pull it away', () => {
  // out of doors: the fence
  sim.seedRandom(1); sim.restart(); sim.set({ pieces: [[4, 500, 1], [6, 6, 3], [W - 3, 300, 0]], x: 700, y: 500 }); sim.advance(2);
  let d = sim.set({ dump: 1 }); for (let i = 0; i < 3; i++) { const gap = Math.min(d.X[i], W - d.X[i], d.Y[i], Hh - d.Y[i]) - view.R[i]; assert.ok(gap > 3.5 && gap < 16, `piece ${i} rests ${gap.toFixed(1)} cm off the fence`); }
  sim.set({ x: 112, y: 500, yaw: Math.PI, acting: true }); sim.advance(0.3); sim.set({ keys: ['KeyS'] }); sim.advance(1); sim.set({ acting: false, keys: [] }); sim.advance(1.5);
  assert.ok(sim.set({ dump: 1 }).X[0] > 80, 'pulled away from the fence'); sim.restart();
  // indoors: an inner wall and the round core
  const r = inLevel(7, async sim => {
    sim.seedRandom(1); sim.restart(); const v = sim.view, c = v.building.core;
    sim.set({ pieces: [[596, 100, 1], [629, 120, 0], [c.x - 52, c.y - 52, 4]], x: 300, y: 450 }); sim.advance(2); const at = sim.set({ dump: 1 });
    const gaps = [600 - at.X[0] - v.R[0], at.X[1] - 625 - v.R[1], Math.hypot(at.X[2] - c.x, at.Y[2] - c.y) - c.r - v.R[2]];
    sim.set({ x: 563, y: 100, yaw: 0, acting: true }); sim.advance(0.3); sim.set({ keys: ['KeyS'] }); sim.advance(1); sim.set({ acting: false, keys: [] }); sim.advance(1.5);
    return { gaps, pulled: sim.set({ dump: 1 }).X[0] };
  });
  for (const g of r.gaps) assert.ok(g > 3.5 && g < 16, `rests ${g.toFixed(1)} cm off`); assert.ok(r.pulled < 520, `pulled to x ${r.pulled}`);
});

test('the pyramid: there is no collector: nothing of it is in the way, one chute stands open, and the lift opens when the floor is clean', () => {
  const r = inLevel(6, async sim => {
    sim.seedRandom(1); sim.restart(); const v = sim.view, C = v.collector, S = v.building.slits, e = sim.economy, out = {};
    out.gone = [C.absent, C.carried, C.movable, C.near, C.place]; out.open = Array.from(S.open); out.types = v.types.map(t => [t.name, t.organic]);
    sim.set({ x: 230, y: 250 }); out.shut = sim.atGate(); out.use = sim.useCollector();
    sim.set({ pieces: [[C.x - 30, C.y, 1], [C.x, C.y + 40, 3]], x: 100, y: 100 }); sim.advance(2); out.left = v.N;       // where the hole was: nothing is pulled in or swallowed
    sim.set({ x: C.x - 40, y: C.y, yaw: 0, keys: ['KeyW'] }); sim.advance(1.5); out.walked = v.player.x > C.x + 20; sim.set({ keys: [] });      // …and the player walks straight across it
    sim.set({ sweptRooms: [0] }); sim.advance(0.2); out.won = e.won; out.lift = sim.atGate(); sim.set({ x: 230, y: 250 }); out.lift = sim.atGate();
    return out;
  });
  assert.deepEqual(r.gone, [true, true, false, false, null]); assert.deepEqual(r.open, [0, 0, 1, 0]);
  assert.deepEqual(r.types, [['paper wad', false], ['crushed can', false], ['rotten orange', true], ['rotten apple', true], ['uranium', false]]);
  assert.deepEqual(r.shut, { to: 7, open: false }); assert.equal(r.use, false); assert.equal(r.left, 2); assert.equal(r.walked, true);
  assert.equal(r.won, true); assert.deepEqual(r.lift, { to: 7, open: true });
});

test('the pyramid: on the second floor the first chute is free, the next is not, and the save is its own', () => {
  const r = inLevel(7, async sim => {
    sim.seedRandom(1); sim.restart(); const v = sim.view, B = v.building, S = B.slits, out = {};
    out.start = [Math.round(v.player.x), Math.round(v.player.y)]; out.open = Array.from(S.open).reduce((a, b) => a + b, 0); out.cost0 = S.cost;
    sim.set({ x: B.core.x - 90, y: B.core.y - 90 }); out.lift = sim.atGate();
    sim.set({ coins: 0, x: S.X[0] + S.NX[0] * 60, y: S.Y[0] + S.NY[0] * 60 }); out.first = sim.openSlit(); out.cost1 = S.cost;
    sim.set({ x: S.X[1] + S.NX[1] * 60, y: S.Y[1] + S.NY[1] * 60 }); out.second = sim.openSlit(); sim.set({ coins: 15 }); out.paid = sim.openSlit(); out.coins = sim.set({}).coins;
    sim.set({ sweptRooms: [0, 1, 2, 3] }); sim.advance(0.2); sim.set({ x: B.core.x - 90, y: B.core.y - 90 }); out.down = sim.atGate(); out.won = sim.economy.won;
    return out;
  });
  assert.deepEqual(r.start, [545, 455]); assert.equal(r.open, 0); assert.equal(r.cost0, 0); assert.deepEqual(r.lift, { to: 8, open: false, back: 6 });
  assert.deepEqual([r.first, r.cost1, r.second, r.paid, r.coins], [true, 15, false, true, 0]); assert.deepEqual(r.down, { to: 8, open: true, back: 6 }); assert.equal(r.won, true);
  // its own save, beside the clearings' one
  const local = memory(), tower = openStore('?tower', { local, suffix: TOWER_SLOT }), main = openStore('', { local });
  writeSave(tower, mergeSave(null, 6, { scrap: 5, organic: 0, lvl: { width: 2 }, place: null })); writeSave(main, mergeSave(null, 2, { scrap: 9, organic: 0, lvl: {}, place: null }));
  assert.equal(readSave(tower).level, 6); assert.equal(readSave(tower).scrap, 5); assert.equal(readSave(main).level, 2); assert.equal(readSave(main).scrap, 9);
  clearSave(tower); assert.equal(readSave(tower), null); assert.equal(readSave(main).level, 2);
  assert.equal(LEVELS[6].tower, 1); assert.equal(LEVELS[7].tower, 2);
});

test('the pyramid reads only saves of its own generation: one of the first public pyramid stays where it is, unread', () => {
  // What the first public pyramid left in a browser: its second floor reached, upgrades past any last level, a top floor of 200 pieces.
  const first = JSON.stringify({ v: 1, level: 7, reached: 7, scrap: 5393, organic: 932, oxygen: 40, pack: [0, 0, 0, 0, 0], lvl: { width: 12, cap: 14, tank: 9 },
    levels: { 6: { restoration: 200, round: 1, won: true, left: 0, plants: [], burrows: [], rooms: [0], clean: [1], pots: [], col: [441, 325, 0], poll: [91], tpots: [[204.5, 13, 1, 0.927]], org: [0], slits: [1, 1, 1, 1] } } });
  assert.equal(clean(JSON.parse(first)).level, 7, 'a save this code could read, were it asked to');
  const OLD = KEY + '.tower', local = memory({ [OLD]: first }), tower = openStore('?tower', { local, suffix: TOWER_SLOT });
  assert.equal(readSave(tower), null, 'not this pyramid\'s');
  writeSave(tower, mergeSave(null, 6, { scrap: 3, organic: 0, lvl: {}, place: null })); assert.equal(readSave(tower).scrap, 3); assert.equal(local.getItem(OLD), first, 'saving leaves it alone');
  clearSave(tower); assert.equal(readSave(tower), null); assert.equal(local.getItem(OLD), first, 'and so does starting over');
  // The page itself: with only that save in the browser the pyramid begins at the top as new; with a save of its own it carries on.
  const page = held => {
    const at = JSON.stringify(new URL('../src/levels.js', import.meta.url).href);
    const code = `const m = new Map(Object.entries(${JSON.stringify(held)})); globalThis.window = {}; globalThis.location = { search: '?tower' };
      Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) } });
      const { LEVEL, saved, TOWER } = await import(${at}); console.log(JSON.stringify({ tower: TOWER, level: LEVEL, saved: saved ? saved.scrap : null, kept: [...m.keys()].sort() }));`;
    const r = spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return JSON.parse(r.stdout);
  };
  assert.deepEqual(page({ [OLD]: first }), { tower: true, level: 6, saved: null, kept: [OLD] });
  const own = JSON.stringify(mergeSave(mergeSave(null, 6, { scrap: 0, organic: 0, lvl: {}, place: null }), 7, { scrap: 77, organic: 0, lvl: { width: 1 }, place: null }));
  assert.deepEqual(page({ [OLD]: first, [KEY + TOWER_SLOT]: own }), { tower: true, level: 7, saved: 77, kept: [OLD, KEY + TOWER_SLOT].sort() });
});

test('the pyramid: a chute in the wall is shut until paid for, then pulls litter in and swallows it', () => {
  const r = inLevel(6, sim => { sim.seedRandom(1); sim.restart(); const v = sim.view, S = v.building.slits, E = sim.economy, out = { n: S.n, half: S.half[0] };
    const k = Array.from({ length: S.n }, (_, i) => i).find(i => S.NX[i] === 1);                       // the one in the west wall
    sim.set({ pieces: [[60, S.Y[k], 1], [60, S.Y[k] + 200, 1]], x: 300, y: 500, coins: 5 }); sim.advance(2); out.shut = v.N; out.far = S.near;
    sim.set({ x: 90, y: S.Y[k], yaw: Math.PI }); out.near = S.near === k; out.poor = sim.useCollector(); out.why = E.message;
    sim.set({ coins: 19 }); out.opened = sim.useCollector(); out.paid = E.scrap; out.open = S.open[k]; out.again = S.near;
    sim.set({ x: 300, y: 500 }); sim.advance(3); out.left = v.N; out.scrap = E.scrap; out.swallowed = S.swallowed;      // the one in front of it went in; the one 2 m along the wall did not
    const snap = JSON.parse(JSON.stringify(sim.snapshot())); sim.restart(); out.reset = S.open[k]; sim.restore(snap); out.back = S.open[k];
    sim.set({ x: 325, y: 90, yaw: -Math.PI / 2, coins: 15 }); sim.setActing(true); out.clicked = Array.from(S.open).reduce((a, b) => a + b, 0); out.sweeping = sim.set({}).broomDown; sim.setActing(false);
    return out; });
  assert.equal(r.n, 4); assert.equal(r.half, 32.5); assert.equal(r.shut, 2); assert.equal(r.far, -1); assert.equal(r.near, true); assert.equal(r.poor, false); assert.match(r.why, /15 scrap/);
  assert.equal(r.opened, true); assert.equal(r.paid, 4); assert.equal(r.open, 1); assert.equal(r.again, -1); assert.equal(r.left, 1); assert.equal(r.scrap, 5); assert.equal(r.swallowed, 1);
  assert.equal(r.reset, 0); assert.equal(r.back, 1); assert.equal(r.clicked, 2, 'a click facing a shut chute opens it');      // the west one, and the south one that stands open from the start
  assert.equal(inLevel(7, sim => sim.view.building.slits.n), 8);
});

test('the pyramid: the workbench betters the vents: wider slots and a pull from further away, eight levels of each for scrap', () => {
  const r = inLevel(6, sim => { sim.seedRandom(1); sim.restart(); const v = sim.view, B = v.building, S = B.slits, E = sim.economy, out = {};
    const k = Array.from({ length: S.n }, (_, i) => i).find(i => S.NX[i] === 1), y = S.Y[k];                   // the one in the west wall
    const cards = () => sim.stationMenu(0).items.filter(i => i.tab === 'vents').map(i => [i.id, i.name, i.level, i.max, i.cost, i.can, i.maxed].join()).join(' ');
    out.tabs = sim.stationMenu(0).tabs.map(t => t.name).join(); out.cards = cards(); out.first = [S.half[k], S.flat[k], S.reach];
    sim.set({ coins: 99 }); out.poor = sim.stationBuy(0, 'ventWidth'); sim.set({ coins: 350 });
    out.buy = [sim.stationBuy(0, 'ventWidth'), sim.stationBuy(0, 'ventReach'), sim.stationBuy(0, 'ventReach'), E.scrap, sim.stationBuy(0, 'ventReach'), sim.stationBuy(1, 'ventWidth')];      // 100 + 100 + 150; nothing left; not sold at the other station
    out.then = [S.half[k], S.flat[k], S.reach, cards()];
    // the pull: a piece that lies still 140 cm from a vent that pulls from 120 goes in once it pulls from 180
    const lone = (lv, at) => { sim.restart(); sim.set({ lvl: lv, slits: [k], pieces: [[...at, 1]], x: 500, y: 150 }); sim.advance(6); return v.N; };
    out.pull = [lone({}, [128, y]), lone({ ventReach: 4 }, [128, y])];
    // and a widened one pulls along a front as much wider as its opening: 131 cm from the middle of the first opening, 102 from the widest
    out.front = [lone({}, [40, y + 120]), lone({ ventWidth: 8 }, [40, y + 120])];
    // the width: a piece at the wall 42 cm from the middle of the slot is beside a slot 65 cm wide and in one of 130: that one takes it at once
    const edge = lv => { sim.restart(); sim.set({ lvl: lv, slits: [k], pieces: [[13, y + 42, 1]], x: 500, y: 150 }); sim.advance(1 / 60); return v.N; };
    out.wide = [edge({}), edge({ ventWidth: 8 }), S.half[k]];
    // eight levels and no more; a save keeps them
    sim.restart(); sim.set({ lvl: { ventWidth: 8, ventReach: 8 }, coins: 9999 }); out.most = [S.half[k], S.reach, sim.stationBuy(0, 'ventWidth'), sim.stationBuy(0, 'ventReach'), cards()];
    const snap = JSON.parse(JSON.stringify(sim.snapshot())); sim.restart(); out.reset = [S.half[k], S.flat[k], S.reach]; sim.restore(snap); out.back = [S.half[k], S.reach, sim.lvl.ventWidth, sim.lvl.ventReach];
    // every vent open and pulling from as far as it can: no place on the floor is still, yet what a save brings back lies on free floor
    sim.set({ slits: [0, 1, 2, 3] }); const full = JSON.parse(JSON.stringify(sim.snapshot())); sim.restore(full); const K = B.closet, C = B.core; let closet = 0, shaft = 0, off = 0;
    for (let i = 0; i < v.N; i++) { const x = v.X[i], y = v.Y[i]; if (x > K.x0 - 25 && y > K.y0 - 25) closet++; if (Math.hypot(x - C.x, y - C.y) < C.r) shaft++; if (!(x > 0 && x < v.W && y > 0 && y < v.H)) off++; }
    out.scatter = [v.N, closet, shaft, off];
    // a floor that starts with a vent open keeps clear of it, however far and however wide it pulls
    const still = lv => { sim.restore({ lvl: lv, place: null }); let n = 0; for (let i = 0; i < v.N; i++) { const u = Math.max(0, Math.abs(v.X[i] - S.X[2]) - S.flat[2]); if (Math.hypot(u, v.Y[i] - S.Y[2]) < S.reach) n++; } return [S.open[2], S.reach, S.flat[2], n]; };
    out.still = [still({}), still({ ventReach: 6, ventWidth: 8 })];
    return out; });
  assert.equal(r.tabs, 'Broom,Abilities,Vents'); assert.equal(r.cards, 'ventWidth,Wider vents,0,8,100,false,false ventReach,Stronger suction,0,8,100,false,false'); assert.deepEqual(r.first, [32.5, 0, 120]);
  assert.equal(r.poor, false); assert.deepEqual(r.buy, [true, true, true, 0, false, false]);
  assert.deepEqual(r.then, [32.5 * 1.125, 32.5 * 0.125, 150, 'ventWidth,Wider vents,1,8,150,false,false ventReach,Stronger suction,2,8,200,false,false']);
  assert.deepEqual(r.pull, [1, 0], 'out of reach, then within it'); assert.deepEqual(r.front, [1, 0], 'beside its pull, then in front of it'); assert.deepEqual(r.wide, [1, 0, 65], 'beside the slot, then in it');
  assert.deepEqual(r.most, [65, 240, false, false, 'ventWidth,Wider vents,8,8,500,false,true ventReach,Stronger suction,8,8,500,false,true']);
  assert.deepEqual(r.reset, [32.5, 0, 120]); assert.deepEqual(r.back, [65, 240, 8, 8]); assert.deepEqual(r.scatter, [450, 0, 0, 0]);
  assert.deepEqual(r.still, [[1, 120, 0, 0], [1, 210, 32.5, 0]]);
  // on a floor further down the workbench sells them too, and they better every vent of the floor
  const two = inLevel(7, sim => { sim.seedRandom(1); sim.restart(); const S = sim.view.building.slits; sim.set({ coins: 100 }); return [sim.stationBuy(0, 'ventWidth'), Array.from(S.half).every(h => h === 30 * 1.125), S.n]; });
  assert.deepEqual(two, [true, true, 8]);
});

test('the pyramid: a vent gets twice as wide as far as its wall lets it, and at no level touches what else is on that wall', () => {
  assert.equal(1 + sim.MAX_LEVEL * sim.VENT.wider, 2); assert.equal(SURROUND, FIT.chute.frame, 'the plan leaves room for the surround that is drawn');
  let full = 0, all = 0;
  for (const n of [6, 7, 8, 9, 10]) { const L = LEVELS[n], P = plan(L), { W, H } = L.world, K = P.closet; assert.ok(P.slits.length >= 4);
    // the game's own vents at every level of width: [x, y, half the opening] of each
    const at = inLevel(n, sim => { const S = sim.view.building.slits, out = []; sim.seedRandom(1); sim.restart(); for (let l = 0; l <= sim.MAX_LEVEL; l++) { sim.set({ lvl: { ventWidth: l } }); out.push(Array.from({ length: S.n }, (_, k) => [S.X[k], S.Y[k], S.half[k], S.flat[k]])); } return out; });
    P.slits.forEach((s, k) => { const vert = s.nx !== 0, Z = P.zones[s.zone], near = [];                       // what else is on its wall, worked out apart from the plan's own sum: [from, to] along the wall
      const on = (o, u, half, name) => { if (o === s || o.nx !== s.nx || o.ny !== s.ny || Math.abs((vert ? o.x : o.y) - (vert ? s.x : s.y)) > 45) return; const c = vert ? o.y + o.nx * u : o.x - o.ny * u; near.push([c - half, c + half, name]); };
      for (const o of P.shelves) on(o, 0, o.width / 2, 'a shelf'); for (const o of P.stations) on(o, o.kind === 'air' ? FIT.unit.u : 0, (o.kind === 'air' ? FIT.unit.width : o.width) / 2, 'a station');
      for (const o of [...P.lockers, ...P.boards]) on(o, 0, o.w / 2, 'a locker or a board'); for (const o of P.windows) on(o, 0, o.half, 'a window'); for (const o of P.slits) on(o, 0, o.half * 2 + SURROUND, 'the next vent');
      near.push([-1e9, vert ? Z.y0 : Z.x0, 'the corner'], [vert ? Z.y1 : Z.x1, 1e9, 'the corner']);
      if (K && (vert ? (s.nx > 0 ? K.x0 <= 0 : K.x1 >= W) : (s.ny > 0 ? K.y0 <= 0 : K.y1 >= H))) near.push([vert ? K.ey0 : K.ex0, vert ? K.ey1 : K.ex1, 'the closet']);
      let was = 0;
      at.forEach((level, l) => { const [x, y, half, flat] = level[k], m = vert ? y : x, lo = m - half - SURROUND, hi = m + half + SURROUND;
        assert.equal(vert ? x : y, vert ? s.x : s.y, 'still on its wall'); assert.ok(half >= was - 1e-4, 'never narrower for a level more'); was = half; assert.ok(Math.abs(flat - (half - s.half)) < 1e-4);
        if (!l) assert.deepEqual([x, y, half], [s.x, s.y, s.half], 'before any upgrade: where the plan has it, and as wide');
        for (const [a, b, name] of near) assert.ok(b <= lo - FIT.chute.clear + 1e-3 || a >= hi + FIT.chute.clear - 1e-3, `floor ${n - 5}, width ${l}: the vent at ${s.x}, ${s.y} (now ${lo.toFixed(1)} … ${hi.toFixed(1)}) is within ${FIT.chute.clear} cm of ${name} (${a.toFixed(1)} … ${b.toFixed(1)})`); });
      const most = at[sim.MAX_LEVEL][k][2] / s.half; assert.ok(most >= 1.8 && most <= 2 + 1e-6, `floor ${n - 5}: the vent at ${s.x}, ${s.y} gets ${most.toFixed(2)} times as wide`); all++; if (most > 2 - 1e-6) full++; }); }
  assert.equal(all, 38); assert.equal(full, 33, 'all but the three beside a supply closet and the two beside a shelf get all of it');
});

test('the pyramid: the tank drains in foul air, fills at the unit, and an empty one costs health and then a blackout', () => {
  const r = inLevel(6, sim => { sim.seedRandom(1); sim.restart(); const v = sim.view, A = v.air, C = A.charger, out = { cap: A.capacity, start: A.tank };
    sim.set({ x: 110, y: 325 }); sim.advance(10); out.after10 = A.tank; out.foul = A.foul; out.health10 = A.health;
    sim.set({ x: C.x + C.nx * 60, y: C.y + C.ny * 60, tank: 20 }); sim.advance(1); out.filled1 = A.tank; out.filling = A.filling; out.inFoul = A.foul; sim.advance(4); out.full = A.tank; out.stillFilling = A.filling;
    sim.set({ x: 110, y: 325, tank: 0.5, coins: 50 }); sim.advance(5); out.empty = A.tank; out.hurt = A.health;           // 0.5 s of air, then 4.5 s without
    sim.advance(25); const s = sim.set({}); out.blackouts = A.blackouts; out.woke = [s.x, s.y]; out.coins = s.coins; out.tankAfter = A.tank > 55; out.healthAfter = A.health;
    sim.set({ poll: [0], x: 110, y: 325, tank: 30 }); sim.advance(5); out.cleanAir = A.tank; out.cleanFoul = A.foul;
    sim.restart(); sim.set({ coins: 500 }); sim.buyItem('saver'); sim.buyItem('pump'); sim.set({ x: 110, y: 325 }); sim.advance(10); out.saver = A.tank;
    return out; });
  assert.equal(r.cap, 60); assert.equal(r.start, 60); assert.ok(Math.abs(r.after10 - 50) < 0.05, `${r.after10}`); assert.equal(r.foul, true); assert.equal(r.health10, 100);
  assert.ok(Math.abs(r.filled1 - 30) < 0.4, `${r.filled1}`); assert.equal(r.filling, true); assert.equal(r.inFoul, false, 'the closet has clean air'); assert.equal(r.full, 60); assert.equal(r.stillFilling, false);
  assert.equal(r.empty, 0); assert.ok(Math.abs(r.hurt - 82) < 0.5, `${r.hurt}`);
  assert.equal(r.blackouts, 1); assert.deepEqual(r.woke, [588, 550]); assert.equal(r.coins, 40); assert.equal(r.tankAfter, true); assert.equal(r.healthAfter, 100);
  assert.equal(r.cleanAir, 30); assert.equal(r.cleanFoul, false); assert.ok(Math.abs(r.saver - 50.7) < 0.05, `${r.saver}`);
});

test('the pyramid: potted plants cost scrap and organic matter, always the same, go on the walls, eat the pollution of their room, then the next, then fill the bank', () => {
  const one = inLevel(6, sim => { sim.seedRandom(1); sim.restart(); const v = sim.view, B = v.building, E = sim.economy, out = {};
    const face = x => ({ x, y: 560, yaw: -Math.PI / 2, pitch: -0.14 });      // in the closet, before the shelf on its south wall, looking at the pot at x
    sim.set({ clear: 1, ...face(540), coins: 3, organic: 250 }); out.aim = { ...v.aim }; out.poor = [sim.set({ click: 1 }), sim.takeStation(), sim.stationBuy(2, 'pot'), E.pots];
    sim.set({ coins: 35 }); out.cost = sim.potCost(); out.placed = [sim.stationBuy(2, 'pot'), E.pots, sim.stationMenu(2).items[0].level]; out.paid = [E.scrap, E.organic]; out.next = sim.potCost(); out.title = sim.stationMenu(2).title;
    sim.set({ x: 540, y: 640 }); out.far = v.aim.kind; sim.set({ x: 380, y: 550, yaw: 0.9, pitch: 0.14 }); out.through = v.aim.kind; sim.set(face(540));
    const i = Array.from(B.pots.G).findIndex(g => g >= 0); out.at = [Math.round(B.pots.X[i]), Math.round(B.pots.Y[i])];
    sim.advance(30); out.poll30 = B.rooms[0].pollution; out.air30 = +B.rooms[0].air.toFixed(1); out.bank30 = v.air.bank;
    sim.set({ poll: [1] }); sim.advance(3); out.pollEnd = B.rooms[0].pollution; out.bank = v.air.bank; out.clear = v.air.clear; out.events = v.air.events;
    const snap = JSON.parse(JSON.stringify(sim.snapshot())); sim.restart(); out.reset = [B.rooms[0].pollution, v.air.bank, E.pots]; sim.restore(snap); out.back = [B.rooms[0].pollution, +v.air.bank.toFixed(1), E.pots, snap.place.tpots.length];
    sim.set({ coins: 1000, organic: 1000 }); out.more = 0; for (let k = 0; k < 3; k++) if (sim.stationBuy(2, 'pot')) out.more++; out.maxed = sim.stationMenu(2).items[0].maxed; out.full = [E.pots, B.rooms[0].rate];
    return out; });
  assert.deepEqual(one.aim, { kind: 'station', i: 2 }); assert.deepEqual(one.poor, [true, 2, false, 0], 'the click opens the pollution station; a plant could not be paid for'); assert.equal(one.cost, 125); assert.deepEqual(one.placed, [true, 1, 1]); assert.equal(one.title, 'Pollution station'); assert.equal(one.maxed, true); assert.equal(one.far, ''); assert.equal(one.through, '', 'nothing is clicked through a wall'); assert.deepEqual(one.paid, [10, 125]); assert.equal(one.next, 125);
  assert.deepEqual(one.at, [540, 463]); assert.equal(one.more, 2); assert.deepEqual(one.full, [3, 3]);      // the first pot of the shelf; three pots in all
  assert.ok(Math.abs(one.poll30 - 70) < 0.1, `${one.poll30}`); assert.equal(one.air30, 0.3); assert.equal(one.bank30, 0);
  assert.equal(one.pollEnd, 0); assert.ok(Math.abs(one.bank - 2) < 0.05, `${one.bank}`); assert.equal(one.clear, true); assert.equal(one.events, 1);
  assert.deepEqual(one.reset, [100, 0, 0]); assert.deepEqual(one.back, [0, 2, 1, 1]);
  const four = inLevel(7, sim => { sim.seedRandom(1); sim.restart(); const B = sim.view.building;
    sim.set({ clear: 1, pot: [200, 200] }); sim.set({ poll: [2, 150, 150, 150] }); sim.advance(10);
    return B.rooms.map(q => +q.pollution.toFixed(1)); });
  assert.deepEqual(four, [0, 142, 150, 150]);      // two for its own room, the other eight through the doorway to the next
});

test('the pyramid: upgrades are bought at their stations, the lift asks for nine tenths of the litter, and the last room swept is told', () => {
  const r = inLevel(6, sim => { sim.seedRandom(1); sim.restart(); const v = sim.view, B = v.building, E = sim.economy, out = {};
    out.stations = B.stations.map(S => [S.kind, S.buttons.map(b => b.id).join()]); out.buttons = B.buttons.length; out.shelves = B.shelves.length; out.signs = B.signs.length;
    sim.set({ x: 540, y: 550, yaw: Math.PI / 2, pitch: 0.139, coins: 60 }); out.aim = { ...v.aim }; out.poor = [sim.set({ click: 1 }), sim.lvl.cap];      // the bench on the closet's north wall: its middle button
    sim.set({ coins: 110 }); out.asked = [sim.set({ click: 1 }), sim.lvl.cap, sim.takeStation(), sim.takeStation(), v.building.station, sim.stationMenu(0).items.map(i => [i.id, i.cost, i.can].join()).join(' ')]; out.buy = [sim.buyItem('cap'), sim.lvl.cap, E.scrap, B.buttons[1].cost, B.buttons[1].level];
    sim.set({ x: 560, y: 610, yaw: 0, pitch: 0.35, coins: 100 }); out.air = { ...v.aim }; out.tank = [sim.set({ click: 1 }) && sim.takeStation() === 1 && sim.buyItem('tank'), v.air.capacity];
    sim.set({ coins: 99999 }); out.cap = 0; while (sim.buyItem('pump')) out.cap++; out.maxed = sim.stationMenu(1).items[2].maxed;              // the console beside the oxygen unit: its top button
    sim.set({ x: 300, y: 300, yaw: 1 }); out.none = [v.aim.kind, sim.set({ click: 1 })];
    out.lift = [B.lift.need, B.lift.total];
    sim.set({ pieces: Array.from({ length: 46 }, (_, i) => [40 + (i % 12) * 30, 480 + (i / 12 | 0) * 30, 1]) }); sim.advance(0.1); out.short = [B.lift.swept, B.lift.open, E.won];
    sim.set({ pieces: Array.from({ length: 45 }, (_, i) => [40 + (i % 12) * 30, 480 + (i / 12 | 0) * 30, 1]) }); sim.advance(0.1); out.enough = [B.lift.swept, B.lift.open, E.won];
    return out; });
  assert.deepEqual(r.stations, [['broom', 'width,cap,flick'], ['air', 'tank,saver,pump']]); assert.equal(r.buttons, 6); assert.equal(r.shelves, 1); assert.equal(r.signs, 0);
  assert.deepEqual(r.aim, { kind: 'station', i: 0 }); assert.deepEqual(r.poor, [true, 0]); assert.deepEqual(r.asked, [true, 0, 0, -1, 0, 'width,100,true cap,100,true flick,100,true pulse,0,false gust,0,false hole,0,false ventWidth,100,true ventReach,100,true'], 'a click on a station asks for its menu, and buys nothing'); assert.deepEqual(r.buy, [true, 1, 10, 150, 1]);
  assert.equal(r.cap, 8, 'eight of each, and no more'); assert.equal(r.maxed, true);
  assert.deepEqual(r.air, { kind: 'station', i: 1 }); assert.deepEqual(r.tank, [true, 70]); assert.deepEqual(r.none, ['', false]);
  assert.deepEqual(r.lift, [405, 450]); assert.deepEqual(r.short, [404, false, false]); assert.deepEqual(r.enough, [405, true, true]);
  const two = inLevel(7, sim => { sim.seedRandom(1); sim.restart(); const B = sim.view.building;
    return { signs: B.signs.map(s => s.zone).sort().join(''), shelves: B.shelves.map(s => s.zone).join(''), walk: B.buttons.some(b => b.id === 'walk'), need: B.lift.need }; });
  assert.deepEqual(two, { signs: '00112233', shelves: '0123', walk: true, need: 1652 });
});

test('the pyramid: uranium is rare and a purse of its own; 25 of it unlocks the pulse, which throws what it can see and then recharges for 20 s', () => {
  const r = inLevel(6, sim => { sim.seedRandom(1); sim.restart(); const v = sim.view, E = sim.economy, P = v.pulse, out = {};
    out.rare = Array.from({ length: v.N }, (_, i) => (sim.TYPES[v.SH[i] | 0].rare ? 1 : 0)).reduce((a, b) => a + b, 0);
    sim.set({ x: 200, y: 200 }); out.locked = [P.owned, sim.set({ pulse: 1 })];
    sim.set({ uranium: 24 }); out.poor = sim.stationBuy(0, 'pulse'); sim.set({ uranium: 30 }); out.buy = [sim.stationBuy(0, 'pulse'), E.uranium, P.owned, sim.stationBuy(0, 'pulse'), sim.stationMenu(0).items.map(i => i.id).join()];
    const near = r => { let n = 0; for (let i = 0; i < v.N; i++) if (Math.hypot(v.X[i] - 200, v.Y[i] - 200) < r) n++; return n; };      // pieces within r of the player
    const lay = new Map(); for (let i = 0; i < v.N; i++) lay.set(v.SH[i], [v.X[i], v.Y[i]]);      // where each piece lies, by the number that only it has
    out.radius = P.radius; out.before = [near(60), near(110)]; out.fired = [sim.set({ pulse: 1 }), P.count, P.hit > 20, P.hit <= out.before[1], P.ready]; sim.advance(1.5); out.after = [near(60), near(110)]; out.again = sim.set({ pulse: 1 });
    out.far = 0; for (let i = 0; i < v.N; i++) { const p = lay.get(v.SH[i]); out.far = Math.max(out.far, Math.hypot(v.X[i] - p[0], v.Y[i] - p[1])); }
    sim.advance(17.5); out.at19 = [sim.set({ pulse: 1 }), +P.wait.toFixed(1)]; sim.advance(1.2); out.at20 = [P.ready, sim.set({ pulse: 1 })];
    const inCloset = () => { let n = 0; for (let i = 0; i < v.N; i++) if (v.X[i] > 430 && v.Y[i] > 450) n++; return n; }; out.closet = inCloset();
    out.had = E.uranium; const snap = JSON.parse(JSON.stringify(sim.snapshot())); sim.restart(); out.reset = [E.uranium, P.owned]; sim.restore(snap); out.back = [E.uranium === out.had, P.owned, snap.place.rare.length];
    return out; });
  assert.equal(r.rare, 30); assert.deepEqual(r.locked, [false, false]); assert.equal(r.poor, false); assert.deepEqual(r.buy, [true, 5, true, false, 'width,cap,flick,pulse,gust,hole,ventWidth,ventReach'], 'one unlock; its upgrades come on the second floor');
  assert.equal(r.radius, 110); assert.deepEqual(r.fired, [true, 1, true, true, 0], 'it throws what is inside its ring, and nothing else');
  assert.ok(r.after[0] < r.before[0] * 0.5 && r.after[1] < r.before[1] * 0.8, `it clears the floor round the player: ${r.before} → ${r.after}`);
  assert.ok(r.far > 40 && r.far < 160, `but before any upgrade it throws nothing far: ${r.far.toFixed(0)} cm at most`); assert.equal(r.again, false);
  assert.deepEqual(r.at19, [false, 1]); assert.deepEqual(r.at20, [1, true]); assert.equal(r.closet, 0, 'nothing is thrown into the closet'); assert.deepEqual(r.reset, [0, false]); assert.ok(r.had >= 5); assert.deepEqual(r.back, [true, true, 1]);
  const two = inLevel(7, sim => { sim.seedRandom(1); sim.restart(); sim.set({ uranium: 100 }); sim.stationBuy(0, 'pulse'); const v = sim.view, r0 = v.pulse.radius;
    return [sim.stationMenu(0).items.map(i => i.id).join(), sim.stationBuy(0, 'pulseRange'), v.pulse.radius - r0, sim.stationBuy(0, 'pulseCharge'), sim.economy.uranium]; });
  assert.deepEqual(two, ['width,cap,flick,walk,pulse,pulseRange,pulsePower,pulseCharge,gust,hole,ventWidth,ventReach', true, 30, true, 55]);
});

test('the pyramid: the gust is the second ability: 25 uranium; a held key blows a fan of air over the floor for 4 s, and 12 s fill it again', () => {
  const r = inLevel(6, sim => { sim.seedRandom(1); sim.restart(); const v = sim.view, E = sim.economy, G = v.gust, out = {}, north = Math.PI / 2;
    sim.set({ x: 90, y: 230, yaw: north, gust: true }); sim.advance(0.2); out.locked = [G.owned, G.on, G.count]; sim.set({ gust: false });
    sim.set({ uranium: 24 }); out.poor = sim.stationBuy(0, 'gust'); sim.set({ uranium: 30 });
    out.buy = [sim.stationBuy(0, 'gust'), E.uranium, G.owned, sim.stationBuy(0, 'gust'), sim.stationMenu(0).items.filter(i => i.tab === 'abilities').map(i => `${i.id}:${i.of}`).join(), sim.stationMenu(0).tabs.map(t => t.id).join(), sim.stationMenu(1).tabs === undefined];
    out.fan = [G.charge, G.seconds, G.refill, G.reach, G.speed, G.ready];
    const lane = () => { let n = 0; for (let i = 0; i < v.N; i++) if (Math.abs(v.X[i] - 90) < 30 && v.Y[i] > 275 && v.Y[i] < 430) n++; return n; }, rest = () => { let n = 0; for (let i = 0; i < v.N; i++) if (Math.abs(v.X[i] - 90) < 70 && v.Y[i] > 60 && v.Y[i] < 215) n++; return n; };      // pieces in the lane ahead; pieces behind the player
    out.before = [lane(), rest()]; sim.set({ gust: true }); sim.advance(0.5); out.blowing = [G.on, G.count, G.hit > 5, +G.left.toFixed(1), G.vis > 0.9];
    sim.advance(3.4); out.late = [G.on, +G.left.toFixed(1)]; sim.advance(0.2); out.spent = [G.on, G.dry, +G.left.toFixed(2), G.ready, G.hit]; out.after = [lane(), rest()];
    sim.advance(3); out.held = [G.on, G.count, G.ready];                // the key is still down: it does not start again by itself
    sim.set({ gust: false }); sim.advance(0.1); sim.set({ gust: true }); sim.advance(0.1); out.again = [G.on, G.count];
    sim.set({ gust: false, gustLeft: 0.2 }); sim.advance(0.05); sim.set({ gust: true }); sim.advance(0.1); out.little = [G.on, G.refused]; sim.advance(2); out.waits = [G.on, G.ready, G.refused];
    sim.set({ gust: false, gustLeft: 0 }); sim.advance(11.5); const nearly = G.charge < 1; sim.advance(0.6); out.fill = [nearly, G.charge];
    // walls: a piece in the closet, behind its wall, stays where it is, and the fan is cut short
    sim.set({ x: 540, y: 330, yaw: north, pieces: [[540, 480, 1]] }); sim.set({ gust: true }); sim.advance(1); out.wall = [G.length < G.reach, Math.round(v.X[0]), Math.round(v.Y[0]), G.hit];
    sim.set({ gust: false }); const snap = JSON.parse(JSON.stringify(sim.snapshot())); sim.restart(); out.reset = [G.owned, G.charge]; sim.restore(snap); out.back = [G.owned, G.charge, G.on];
    return out; });
  assert.deepEqual(r.locked, [false, false, 0]); assert.equal(r.poor, false);
  assert.deepEqual(r.buy, [true, 5, true, false, 'pulse:pulse,gust:gust,hole:hole', 'broom,abilities,vents', true], 'one unlock; its upgrades come on the second floor; only the workbench has tabs');
  assert.deepEqual(r.fan, [1, 4, 12, 260, 850, true]); assert.deepEqual(r.blowing, [true, 1, true, 3.5, true]); assert.deepEqual(r.late, [true, 0.1]); assert.deepEqual(r.spent, [false, 1, 0.03, false, 0]);
  assert.ok(r.before[0] >= 4 && r.after[0] <= r.before[0] / 4, `the lane ahead: ${r.before[0]} → ${r.after[0]}`); assert.ok(r.after[1] >= r.before[1] * 0.8, `what lies behind the player is not blown away (a few pieces roll into the gap): ${r.before[1]} → ${r.after[1]}`);
  assert.deepEqual(r.held, [false, 1, true]); assert.deepEqual(r.again, [true, 2]); assert.deepEqual(r.little, [false, 1]); assert.deepEqual(r.waits, [false, true, 1]); assert.deepEqual(r.fill, [true, 1]);
  assert.deepEqual(r.wall, [true, 540, 480, 0]); assert.deepEqual(r.reset, [false, 1]); assert.deepEqual(r.back, [true, 1, false]);
  const two = inLevel(7, sim => { sim.seedRandom(1); sim.restart(); sim.set({ uranium: 200 }); const G = sim.view.gust, menu = () => sim.stationMenu(0).items.filter(i => i.of === 'gust').map(i => i.id).join(), out = { first: menu() };
    sim.stationBuy(0, 'gust'); out.built = menu(); const was = [G.seconds, G.speed, G.reach, G.refill]; sim.set({ gustLeft: 1 });
    out.bought = ['gustTime', 'gustPower', 'gustReach', 'gustCharge'].map(id => sim.stationBuy(0, id)); out.now = [G.seconds - was[0], +(G.speed / was[1]).toFixed(2), G.reach - was[2], +(G.refill / was[3]).toFixed(2), +G.power.toFixed(2)];
    out.paid = [sim.economy.uranium, G.charge]; sim.stationBuy(0, 'gustTime'); out.second = sim.economy.uranium;
    const snap = JSON.parse(JSON.stringify(sim.snapshot())); sim.restart(); out.reset = [G.owned, sim.lvl.gustTime]; sim.restore(snap); out.back = [G.owned, sim.lvl.gustTime, G.seconds, G.charge];
    return out; });
  assert.deepEqual(two, { first: 'gust', built: 'gust,gustTime,gustPower,gustReach,gustCharge', bought: [true, true, true, true], now: [0.75, 1.12, 35, 0.9, 1.12], paid: [135, 1], second: 120, reset: [false, 0], back: [true, 2, 5.5, 1] });
});

test('the pyramid: the black hole is the third ability: 25 uranium; thrown 190 cm ahead it opens for 5 s, swallows the litter round it, and recharges for 30 s', () => {
  const r = inLevel(6, sim => { sim.seedRandom(1); sim.restart(); const v = sim.view, E = sim.economy, K = v.hole, out = {}, west = Math.PI, north = Math.PI / 2;
    sim.set({ x: 330, y: 200, yaw: west }); out.locked = [K.owned, sim.set({ hole: 1 }), K.count];
    sim.set({ uranium: 24 }); out.poor = sim.stationBuy(0, 'hole'); sim.set({ uranium: 30 });
    out.buy = [sim.stationBuy(0, 'hole'), E.uranium, K.owned, sim.stationBuy(0, 'hole'), sim.stationMenu(0).items.filter(i => i.of === 'hole').map(i => i.id).join()];
    out.rest = [K.ready, K.on, K.flying, K.open, K.radius, K.reach, sim.HOLE.life, sim.HOLE.fly];
    const near = r => { let n = 0; for (let i = 0; i < v.N; i++) if (Math.hypot(v.X[i] - 140, v.Y[i] - 200) < r) n++; return n; };      // pieces within r of where it will lie
    sim.advance(1); out.before = [near(26), near(78)]; const had = { live: v.N, binned: E.binned, purses: E.scrap + E.organic + E.uranium };
    out.thrown = [sim.set({ hole: 1 }), K.count, Math.round(K.x), Math.round(K.y), K.fromX, K.fromY, K.ready, K.flying, K.on, sim.set({ hole: 1 })];
    sim.advance(0.4); out.flying = [K.flying, K.on, K.open, K.swallowed, near(78) === out.before[1]];      // on its way: nothing moves yet
    sim.advance(0.5); out.open = [K.flying, K.on, K.open, K.swallowed > 0, near(26)];      // it has opened under what lay there
    let most = 0; for (let k = 0; k < 43; k++) { sim.advance(0.1); most = Math.max(most, v.NF); } out.falling = most > 0 && most < 12;      // a few at a time are on their way down
    out.closing = [K.on, K.open > 0 && K.open < 1]; sim.advance(0.4); out.gone = [K.on, K.open, v.NF];
    out.haul = [K.swallowed, E.binned - had.binned - K.swallowed, had.live - v.N === E.binned - had.binned, E.scrap + E.organic + E.uranium - had.purses === E.binned - had.binned, K.total]; out.after = near(78);
    out.wait = [sim.set({ hole: 1 }), +K.wait.toFixed(1)]; sim.advance(23.5); out.at29 = [sim.set({ hole: 1 }), +K.wait.toFixed(1)]; sim.advance(1.2); out.at30 = K.ready;
    // walls: it lands in front of one; a piece behind that wall, in the closet, stays where it is, and one in the open is swallowed
    sim.set({ x: 570, y: 330, yaw: north, pieces: [[570, 470, 1], [600, 385, 1]] }); out.wall = [sim.set({ hole: 1 }), Math.round(K.x), +K.y.toFixed(1), Math.hypot(570 - K.x, 470 - K.y) < K.reach];
    sim.advance(3); out.behind = [v.N, Math.round(v.X[0]), Math.round(v.Y[0]), K.swallowed];
    // the supply closet: it never opens in there. Its doorway is a wall to it; from inside it goes out through the doorway, or not at all
    const fresh = (x, y, yaw) => { sim.restart(); sim.set({ lvl: { hole: 1 } }); sim.set({ x, y, yaw }); return [sim.set({ hole: 1 }), +K.x.toFixed(1), +K.y.toFixed(1), K.count > 0 && K.flying, K.refused]; };
    out.atDoor = fresh(300, 550, 0); out.fromInside = fresh(590, 550, west); out.atItsWall = fresh(590, 550, 0); out.sideways = fresh(590, 550, north);
    out.stillReady = [K.ready, K.wait]; sim.set({ x: 300, y: 200, yaw: west }); out.busy = [sim.set({ hole: 1 }), sim.set({ hole: 1 }), K.refused - out.sideways[4]];
    const snap = JSON.parse(JSON.stringify(sim.snapshot())); sim.restart(); out.reset = [K.owned, K.ready, K.on]; sim.restore(snap); out.back = [K.owned, K.ready, K.on];
    return out; });
  assert.deepEqual(r.locked, [false, false, 0]); assert.equal(r.poor, false); assert.deepEqual(r.buy, [true, 5, true, false, 'hole'], 'one unlock; its upgrades come on the second floor');
  assert.deepEqual(r.rest, [1, false, false, 0, 26, 78, 5, 0.45]); assert.deepEqual(r.thrown, [true, 1, 140, 200, 330, 200, 0, true, false, false], 'it lands 190 cm ahead, and there is no second one');
  assert.deepEqual(r.flying, [true, false, 0, 0, true]); assert.deepEqual(r.open.slice(0, 4), [false, true, 1, true]); assert.equal(r.open[4], 0, 'what lay on the spot has gone in'); assert.equal(r.falling, true);
  assert.deepEqual(r.closing, [true, true]); assert.deepEqual(r.gone, [false, 0, 0]);
  assert.ok(r.haul[0] >= 15 && r.haul[0] <= 45, `it takes about what lay within its reach: ${r.haul[0]} of ${r.before[1]}`); assert.ok(r.haul[1] >= 0 && r.haul[1] <= 6, `the open vent took ${r.haul[1]} meanwhile`);
  assert.deepEqual(r.haul.slice(2), [true, true, r.haul[0]], 'every piece it swallows is banked, each in its purse'); assert.ok(r.after < r.before[1] * 0.6, `the floor round it: ${r.before[1]} → ${r.after}`);
  assert.deepEqual(r.wait, [false, 24.4]); assert.deepEqual(r.at29, [false, 0.9]); assert.equal(r.at30, 1);
  assert.deepEqual(r.wall, [true, 570, 397.7, true], 'the whole of it lies on the floor in front of the wall'); assert.deepEqual(r.behind, [1, 570, 470, 1]);
  assert.deepEqual(r.atDoor.slice(0, 4), [true, 377.7, 550, true], 'in front of the doorway'); assert.deepEqual(r.fromInside.slice(0, 4), [true, 376.7, 550, true], 'out through the doorway, a little further than it is thrown elsewhere');
  assert.deepEqual([r.atItsWall[0], r.sideways[0], r.sideways[4] - r.atDoor[4]], [false, false, 2], 'at a wall of the closet it is not thrown at all'); assert.deepEqual(r.stillReady, [1, 0]); assert.deepEqual(r.busy, [true, false, 1]); assert.deepEqual(r.reset, [false, 1, false]); assert.deepEqual(r.back, [true, 1, false]);
  const two = inLevel(7, sim => { sim.seedRandom(1); sim.restart(); sim.set({ uranium: 200 }); const K = sim.view.hole, menu = () => sim.stationMenu(0).items.filter(i => i.of === 'hole').map(i => i.id).join(), out = { first: menu() };
    sim.stationBuy(0, 'hole'); out.built = menu(); const was = [K.radius, K.reach];
    out.bought = ['holeSize', 'holeCharge'].map(id => sim.stationBuy(0, id)); out.now = [K.radius - was[0], K.reach - was[1]]; out.paid = sim.economy.uranium;
    sim.set({ x: 300, y: 420, yaw: 0 }); sim.set({ hole: 1 }); sim.advance(1); out.wait = Math.round(K.wait); out.second = [sim.stationBuy(0, 'holeSize'), sim.economy.uranium, K.radius]; sim.advance(5); out.next = K.radius;      // one that is out keeps its size
    const snap = JSON.parse(JSON.stringify(sim.snapshot())); sim.restart(); out.reset = [K.owned, sim.lvl.holeSize]; sim.restore(snap); out.back = [K.owned, sim.lvl.holeSize, K.radius];
    return out; });
  assert.deepEqual(two, { first: 'hole', built: 'hole,holeSize,holeCharge', bought: [true, true], now: [4.5, 13.5], paid: 155, wait: 26, second: [true, 140, 30.5], next: 35, reset: [false, 0], back: [true, 2, 35] });
});

test('the pyramid: where the black hole does not fit it lands nearer, as near as it must, and never behind a wall', () => {
  // corner: how many radii the hole's middle is from the closet's outer corner (405, 425); core: cm from the lift's round wall
  const r = inLevel(6, sim => { const v = sim.view, north = -Math.PI / 2, south = Math.PI / 2;
    const go = (size, x, y, yaw) => { sim.restart(); sim.set({ lvl: { hole: 1, holeSize: size }, x, y, yaw }); const n = v.hole.refused, ok = sim.set({ hole: 1 }), h = v.hole;
      return ok ? { x: +h.x.toFixed(1), y: +h.y.toFixed(1), corner: +(Math.hypot(Math.max(405 - h.x, 0), Math.max(425 - h.y, 0)) / h.radius).toFixed(2), core: +(Math.hypot(h.x - 325, h.y - 325) - 70).toFixed(1) } : { refused: v.hole.refused - n, ready: v.hole.ready }; };
    // every throw from a ring of places round the lift and along the closet, in sixteen directions, with the smallest and the largest hole
    let thrown = 0, refused = 0, tight = 9, through = 0; const lockers = v.building.lockers.map(L => L.nx ? [Math.min(L.x, L.x + L.nx * L.depth), L.y - L.w / 2, Math.max(L.x, L.x + L.nx * L.depth), L.y + L.w / 2] : [L.x - L.w / 2, Math.min(L.y, L.y + L.ny * L.depth), L.x + L.w / 2, Math.max(L.y, L.y + L.ny * L.depth)]);
    const boxes = v.building.walls.map(w => [w.x0, w.y0, w.x1, w.y1]).concat(lockers), gap = (x, y) => { let g = Math.min(x, y, v.W - x, v.H - y, Math.hypot(x - 325, y - 325) - 70); for (const [x0, y0, x1, y1] of boxes) g = Math.min(g, Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(y0 - y, 0, y - y1))); return g; };
    const crosses = (ax, ay, bx, by) => { const n = Math.ceil(Math.hypot(bx - ax, by - ay) / 2); for (let i = 1; i < n; i++) if (gap(ax + (bx - ax) * i / n, ay + (by - ay) * i / n) < -0.05) return true; return false; };
    for (const size of [0, 8]) for (const [x, y] of [[430, 380], [455, 355], [380, 405], [380, 480], [230, 330], [330, 430], [205, 405], [230, 455], [30, 30], [620, 30], [30, 620], [300, 620], [600, 380]]) for (let k = 0; k < 16; k++) {
      sim.restart(); sim.set({ lvl: { hole: 1, holeSize: size }, x, y, yaw: k * Math.PI / 8 }); thrown++;
      if (!sim.set({ hole: 1 })) { refused++; continue; }
      const h = v.hole; tight = Math.min(tight, gap(h.x, h.y) / h.radius); if (crosses(x, y, h.x, h.y)) through++;
    }
    return { past: go(0, 205, 405, 0), gap: [0, 4, 8].map(size => go(size, 380, 480, north)), pocket: [go(8, 430, 380, south), go(8, 430, 380, north), go(0, 430, 380, south)], sight: go(8, 205, 405, 0), thrown, refused, through, tight: +tight.toFixed(2) }; });
  assert.deepEqual(r.past, { x: 392.8, y: 400.6, corner: 1.05, core: 31.5 }, 'thrown past the corner of the closet it is moved off it, not refused');
  assert.deepEqual(r.gap, [{ x: 384.8, y: 401.8, corner: 1.18, core: 27.3 }, { x: 358.8, y: 436.2, corner: 1.05, core: 46.2 }, { x: 339.9, y: 459.3, corner: 1.05, core: 65.1 }], 'into the gap between the closet and the lift: the larger, the nearer it lands');
  assert.deepEqual(r.pocket, [{ x: 459.9, y: 331.5, corner: 1.51, core: 65.1 }, { x: 430, y: 190, corner: 3.79, core: 101 }, { x: 430, y: 397.7, corner: 1.05, core: 57.7 }], 'in the pocket between the closet, the lift and a locker the largest opens round the player, where it fits');
  assert.deepEqual(r.sight, { x: 339.9, y: 459.3, corner: 1.05, core: 65.1 }, 'thrown past the lift, the largest lands on this side of it: beyond it there is room, but only through the lift');
  assert.deepEqual([r.thrown, r.refused, r.through, r.tight], [416, 0, 0, 1.05], 'from open floor no throw is refused, none flies through a wall, a locker or the lift, and none lands nearer one than 1.05 of its radius');
  // The second floor has a nook between its outer wall, a wall and a locker where moving the spot off them one at a time does not settle.
  const nook = inLevel(7, sim => { const v = sim.view, out = { refused: 0, far: 0, tight: 9, west: null };
    for (const size of [4, 8]) for (const [x, y] of [[30, 660], [660, 30]]) for (let k = 0; k < 16; k++) {
      sim.restart(); sim.set({ lvl: { hole: 1, holeSize: size }, x, y, yaw: k * Math.PI / 8 }); if (!sim.set({ hole: 1 })) { out.refused++; continue; }
      const h = v.hole, wall = y > 300 ? Math.min(h.x, h.y - 625) : Math.min(h.y, h.x - 625); out.tight = Math.min(out.tight, wall / h.radius);
      if (k >= 6) out.far = Math.max(out.far, Math.hypot(h.x - x, h.y - y) / h.radius); if (size === 4 && k === 8 && y > 300) out.west = [+h.x.toFixed(1), +h.y.toFixed(1)];
    }
    out.far = +out.far.toFixed(2); out.tight = +out.tight.toFixed(2); return out; });
  assert.deepEqual(nook, { refused: 0, far: 1.21, tight: 1.05, west: [49, 690.5] }, 'there it opens at the nearest spot that has room: beside the player (its middle at most 1.21 radii from them), clear of the walls');
});

// ───────────── The pyramid's floor plans in general, and floors 3 to 5 ─────────────
const UNEVEN = { tower: 3, world: { W: 1700, H: 1175 }, building: { height: 300, wall: 25, door: 130, core: 70, coreAt: [2, 1], cols: [400, 700, 550], rows: [500, 650], names: [], scrap: [], organic: [], charger: { x: 0, y: 1000, nx: 1, ny: 0 }, bench: { x: 625, y: 1175, nx: 0, ny: -1 } } };
const FLOORS = [6, 7, 8, 9, 10], within = (v, a, b) => v > a && v < b;
// Every room can be walked to from every other through the doorways alone.
function joined(P) { const seen = new Set([0]), to = [0]; for (const z of to) for (const d of P.doors) { const t = d.thick, a = d.along === 'y' ? P.zoneAt(d.x - t, d.y) : P.zoneAt(d.x, d.y - t), b = d.along === 'y' ? P.zoneAt(d.x + t, d.y) : P.zoneAt(d.x, d.y + t); for (const [p, q] of [[a, b], [b, a]]) if (p === z && !seen.has(q)) { seen.add(q); to.push(q); } } return seen.size; }

test('the pyramid: nothing is pressed through a wall, neither by a crush of pieces nor by the strongest gust', () => {
  const r = inLevel(6, sim => { const v = sim.view, inCloset = () => { let n = 0; for (let i = 0; i < v.N; i++) if (v.X[i] > 430 && v.Y[i] > 450) n++; return n; }, out = {};
    sim.seedRandom(1); sim.restart(); sim.set({ x: 100, y: 100, pieces: Array.from({ length: 12 }, (_, k) => [540 + k * 0.5, 410, 1]) }); sim.advance(1); out.crush = [inCloset(), v.N];      // twelve on one spot against the closet's south wall
    sim.seedRandom(1); sim.restart(); sim.set({ lvl: { gust: 1, gustTime: 8, gustPower: 8, gustReach: 8 } }); const n0 = v.N;
    for (const [x, y, yaw] of [[150, 550, 0], [540, 150, Math.PI / 2]]) { sim.set({ x, y, yaw, gustLeft: 99, gust: true }); sim.advance(6); sim.set({ gust: false }); sim.advance(0.5); }      // at its doorway from the west, at its wall from the south
    out.blown = [inCloset(), n0 - v.N < 60, Array.from(v.X.subarray(0, v.N)).every(Number.isFinite)]; return out; });
  assert.deepEqual(r, { crush: [0, 12], blown: [0, true, true] });
});

test('a floor plan of uneven columns and rows: rooms, walls, doorways, shaft, chutes, shelves', () => {
  const P = plan(UNEVEN), Z = P.zones;
  assert.deepEqual(Z.map(q => [q.x0, q.y0, q.x1, q.y1]), [[0, 0, 400, 500], [425, 0, 1125, 500], [1150, 0, 1700, 500], [0, 525, 400, 1175], [425, 525, 1125, 1175], [1150, 525, 1700, 1175]]);
  Z.forEach((q, z) => assert.equal(P.zoneAt((q.x0 + q.x1) / 2, (q.y0 + q.y1) / 2), z)); assert.equal(P.zoneAt(412, 510), 0, 'a wall belongs to the room west and south of it');
  assert.equal(P.walls.length, 10); assert.equal(P.doors.length, 7); assert.equal(joined(P), 6); assert.deepEqual(P.core, { x: 1137.5, y: 512.5, r: 70 });
  assert.deepEqual(P.doors.map(d => [d.x, d.y, d.along]).sort(), [[412.5, 250, 'y'], [200, 512.5, 'x'], [412.5, 850, 'y'], [775, 512.5, 'x'], [1425, 512.5, 'x'], [1137.5, 250, 'y'], [1137.5, 850, 'y']].sort());
  const solid = (x, y) => P.walls.some(w => within(x, w.x0, w.x1) && within(y, w.y0, w.y1));
  for (const d of P.doors) { const at = u => (d.along === 'x' ? solid(d.x + u, d.y) : solid(d.x, d.y + u)); assert.deepEqual([at(-d.half - 2), at(-d.half + 2), at(0), at(d.half - 2), at(d.half + 2)], [true, false, false, false, true]); }
  for (const q of Z) for (const w of P.walls) assert.ok(w.x1 <= q.x0 || w.x0 >= q.x1 || w.y1 <= q.y0 || w.y0 >= q.y1, 'no wall reaches into a room');
  assert.equal(P.slits.length, 10); for (const s of P.slits) { const q = Z[s.zone]; assert.equal(s.half, 30); assert.equal(s.nx ? s.y : s.x, s.nx ? (q.y0 + q.y1) / 2 : (q.x0 + q.x1) / 2); assert.equal(s.nx ? s.x : s.y, s.nx > 0 ? 0 : s.nx ? 1700 : s.ny > 0 ? 0 : 1175); }
  assert.deepEqual(P.shelves.map(s => [s.zone, s.x, s.y]), [[0, 100, 0], [1, 950, 0], [2, 1562.5, 0], [3, 100, 1175], [4, 950, 1175], [5, 1562.5, 1175]]);
  for (const s of P.signs) assert.equal(s.zone, P.zoneAt(s.x + s.nx * 5, s.y + s.ny * 5)); assert.equal(P.signs.length, 14);
  // the shorthand is the same plan; a shaft in a doorway is refused; it need not be where the first walls cross
  const L = LEVELS[7], { grid, room, ...rest } = L.building; assert.equal(JSON.stringify(plan({ ...L, building: { ...rest, cols: [600, 600], rows: [600, 600], coreAt: [1, 1] } })), JSON.stringify(plan(L)));
  assert.throws(() => plan({ ...UNEVEN, world: { W: 425, H: 425 }, building: { ...UNEVEN.building, cols: [200, 200], rows: [200, 200], coreAt: [1, 1] } }), /blocks the doorway/);
});

test('windows: in the outside walls, clear of corners, chutes, shelves, stations, lockers, boards and the closet, and of each other', () => {
  const W0 = FIT.window; assert.deepEqual([W0.half * 2, W0.least * 2, W0.z0, W0.z1], [190, 100, 50, 262]);
  const count = [];
  for (const L of [...FLOORS.map(n => LEVELS[n]), UNEVEN]) {
    const P = plan(L), { W, H } = L.world, K = P.closet; count.push(P.zones.map((_, z) => P.windows.filter(w => w.zone === z).length).join(''));
    P.windows.forEach((w, k) => {
      const v = w.nx !== 0, Z = P.zones[w.zone], m = v ? w.y : w.x, face = v ? w.x : w.y, on = o => o.nx === w.nx && o.ny === w.ny && (v ? o.x : o.y) === face, clear = (o, u, half) => Math.abs((v ? o.y + o.nx * u : o.x - o.ny * u) - m) - half - w.half + 1e-6;
      assert.equal(face, w.nx + w.ny > 0 ? 0 : v ? W : H, 'on an outside wall'); assert.ok(m - w.half >= (v ? Z.y0 : Z.x0) + 40 - 1e-6 && m + w.half <= (v ? Z.y1 : Z.x1) - 40 + 1e-6, 'off the corners'); assert.ok(w.half >= 50 && w.half <= 95);
      for (const s of [...P.lockers, ...P.boards]) if (on(s)) assert.ok(clear(s, 0, s.w / 2) >= 30);
      for (const s of P.slits) if (on(s)) assert.ok(clear(s, 0, s.half) >= 50); for (const s of P.shelves) if (on(s)) assert.ok(clear(s, 0, s.width / 2) >= 30);
      for (const s of P.stations) if (on(s)) assert.ok(s.kind === 'air' ? clear(s, FIT.unit.u, FIT.unit.width / 2) >= 30 : clear(s, 0, s.width / 2) >= 30);
      P.windows.forEach((q, i) => { if (i !== k && on(q)) assert.ok(clear(q, 0, q.half) >= 60); });
      if (K) for (const u of [-w.half, 0, w.half]) { const x = v ? w.x : w.x + u, y = v ? w.y + u : w.y; assert.ok(!(x > K.ex0 - 40 + 1e-6 && x < K.ex1 + 40 - 1e-6 && y > K.ey0 - 40 + 1e-6 && y < K.ey1 + 40 - 1e-6), 'not in the closet, nor within 40 cm of its walls'); }
    });
  }
  assert.deepEqual(count.slice(0, 5), ['6', '2333', '3233', '223323', '4343'], 'how many in each room, floor by floor: none without');
  assert.ok(+count[5] > 0);
  assert.equal(inLevel(8, sim => { const w = sim.view.building.windows; return Object.isFrozen(w) && Object.isFrozen(w[0]) && w.length; }), 11); assert.equal(inLevel(5, sim => sim.view.building.windows.length), 0);
});

test('the pyramid: five floors in a chain, each a plan that fits its world', () => {
  FLOORS.forEach((n, k) => {
    const L = LEVELS[n], B = L.building, P = plan(L), last = P.zones.at(-1), sum = P.zones.reduce((a, z) => a + z.litter, 0);
    assert.equal(L.tower, k + 1); assert.equal(L.gate.to, FLOORS[k + 1] || 0); assert.equal(L.gate.back, FLOORS[k - 1]); assert.equal(!!L.gate.sealed, n === 10); assert.equal(L.goal, sum);
    assert.deepEqual([last.x1, last.y1], [L.world.W, L.world.H]); assert.deepEqual([L.gate.x, L.gate.y], [P.core.x, P.core.y]); assert.equal(L.world.W % 25 + L.world.H % 25, 0);
    for (const list of [B.scrap, B.organic, B.rare, B.pollution, B.names]) assert.equal(list.length, P.zones.length); assert.equal(joined(P), P.zones.length); assert.equal(resolveLevel('', { level: n }, true), n);
    if (n > 7) for (const z of P.zones) assert.ok(Math.abs(z.rare / z.litter - 0.04) < 0.002 && Math.abs(z.pollution / ((z.x1 - z.x0) * (z.y1 - z.y0)) - 150 / 360000) < 1e-5);
  });
  const rooms = FLOORS.map(n => { const Z = plan(LEVELS[n]).zones; return Z.reduce((a, z) => a + (z.x1 - z.x0) * (z.y1 - z.y0), 0) / Z.length / 1e4; }); assert.ok(rooms[2] > rooms[1] && rooms[4] > rooms[2]);      // on average they grow, all but the fourth floor's six
});

for (const n of [8, 9, 10]) test(`the pyramid: floor ${n - 5} can be walked, breathed in and finished`, () => {
  const r = inLevel(n, sim => { sim.seedRandom(1); sim.restart(); const v = sim.view, B = v.building, K = B.closet, C = B.core, S = B.slits, t = B.wallThick, E = sim.economy, out = { n: v.N, left: B.rooms.map(q => q.left), total: B.rooms.map(q => q.total), bad: 0, open: S.open.reduce((a, b) => a + b, 0) };
    for (let i = 0; i < v.N; i++) { const x = v.X[i], y = v.Y[i], q = v.R[i] - 0.5; if (B.walls.some(w => x > w.x0 - q && x < w.x1 + q && y > w.y0 - q && y < w.y1 + q && Math.hypot(Math.max(w.x0 - x, 0, x - w.x1), Math.max(w.y0 - y, 0, y - w.y1)) < q) || Math.hypot(x - C.x, y - C.y) < C.r + q || x > K.x0 - t && x < K.x1 + t && y > K.y0 - t && y < K.y1 + t) out.bad++; }
    out.kinds = Array.from({ length: v.N }, (_, i) => sim.TYPES[v.SH[i] | 0]).reduce((a, T) => { a[T.rare ? 2 : T.organic ? 1 : 0]++; return a; }, [0, 0, 0]);
    // on foot, as wide as the player is: from the start to every room, the closet and the front of every chute
    const G = 10, nx = Math.ceil(v.W / G), ny = Math.ceil(v.H / G), seen = new Uint8Array(nx * ny), free = (i, j) => { const x = (i + 0.5) * G, y = (j + 0.5) * G; return x > 22 && y > 22 && x < v.W - 22 && y < v.H - 22 && Math.hypot(x - C.x, y - C.y) > C.r + 22 && !B.walls.some(w => Math.hypot(Math.max(w.x0 - x, 0, x - w.x1), Math.max(w.y0 - y, 0, y - w.y1)) < 22); };
    const cell = (x, y) => (y / G | 0) * nx + (x / G | 0), todo = [cell(v.player.x, v.player.y)]; seen[todo[0]] = 1; while (todo.length) { const c = todo.pop(), i = c % nx, j = (c - i) / nx; for (const [a, b] of [[i - 1, j], [i + 1, j], [i, j - 1], [i, j + 1]]) if (a >= 0 && b >= 0 && a < nx && b < ny && !seen[b * nx + a] && free(a, b)) { seen[b * nx + a] = 1; todo.push(b * nx + a); } }
    out.rooms = B.rooms.map(q => seen[cell((q.x0 + q.x1) / 2, (q.y0 + q.y1) / 2)]); out.closet = seen[cell((K.x0 + K.x1) / 2, (K.y0 + K.y1) / 2)]; out.chutes = Array.from(S.X, (x, k) => seen[cell(x + S.NX[k] * 60, S.Y[k] + S.NY[k] * 60)]);
    // the closet: walked into through its door, and the tank fills there
    const D = K.door; sim.set({ x: D.x - D.nx * 80, y: D.y - D.ny * 80, yaw: Math.atan2(D.ny, D.nx), tank: 10, keys: ['KeyW'] }); out.start = sim.atGate(); sim.advance(1); sim.set({ keys: [] }); sim.advance(1); out.filled = v.air.tank > 15 && v.air.near; out.foulIn = v.air.foul;
    sim.restart(); out.lift0 = [E.won, sim.atGate()]; const by = () => sim.set({ x: v.player.x + (C.x - v.player.x) * 0.3, y: v.player.y + (C.y - v.player.y) * 0.3 }); by(); out.shut = sim.atGate();
    // nine tenths of the litter: through the chutes, all open, and binned
    sim.set({ slits: Array.from({ length: S.n }, (_, k) => k) }); sim.advance(2); out.swallowed = S.swallowed; let k = 0; const take = B.lift.need - B.lift.swept - 1; sim.collectWhere(() => k++ < take); sim.set({ slits: [] }); out.short = [B.lift.need - B.lift.swept]; k = 0; sim.collectWhere(() => k++ < 1); sim.advance(0.2); out.won = [E.won, B.lift.open]; out.gate = sim.atGate();
    sim.set({ pieces: Array.from(S.X, (x, i) => [x + S.NX[i] * 60, S.Y[i] + S.NY[i] * 60, 1]) }); sim.advance(4); out.eaten = v.N;      // every one of them works
    const snap = JSON.parse(JSON.stringify(sim.snapshot())); snap.lvl.width = 3; snap.uranium = 7; snap.place = null; sim.restore(snap); out.fresh = [v.N, sim.lvl.width, E.uranium, E.won];
    return out; });
  const L = LEVELS[n], { to, back } = L.gate;
  assert.ok(r.n <= 3000); assert.equal(r.n, L.goal); assert.ok(r.left.every((q, z) => Math.abs(q - r.total[z]) <= 2), 'one or two may settle into a doorway'); assert.equal(r.bad, 0); assert.equal(r.open, 0);
  assert.deepEqual(r.kinds, [L.building.scrap, L.building.organic, L.building.rare].map(a => a.reduce((p, q) => p + q)));
  assert.ok(r.rooms.every(Boolean) && r.closet && r.chutes.every(Boolean), JSON.stringify([r.rooms, r.closet, r.chutes])); assert.equal(r.filled, true); assert.equal(r.foulIn, false);
  assert.deepEqual(r.lift0, [false, null], 'the start is a step away from the lift'); assert.deepEqual(r.shut, { to, open: false, back }); assert.ok(r.swallowed > 0); assert.deepEqual(r.short, [1]); assert.deepEqual(r.won, [true, true]);
  assert.deepEqual(r.gate, { to, open: n < 10, back }); assert.equal(r.eaten, 0); assert.deepEqual(r.fresh, [L.goal, 3, 7, false], 'upgrades and purses come along, the mess is new');
});

// ───────────── Lockers, notice boards, soot ivy and the papers ─────────────
test('lockers and boards: as many as the story has, on walls, out of the way of everything, each code on a board in another room', () => {
  const ids = [];
  FLOORS.forEach((n, k) => {
    const L = LEVELS[n], P = plan(L), { W, H } = L.world, C = P.core, K = P.closet, story = loreOn(k + 1), locked = P.lockers.filter(q => q.code);
    assert.deepEqual(P.lockers.map(q => q.lore), story.map(e => e.id), 'in the story’s order'); ids.push(...P.lockers.map(q => q.lore));
    assert.deepEqual(P.lockers.map(q => !q.code), story.map(e => !!e.open)); assert.deepEqual(P.boards.map(b => b.locker), P.lockers.map((q, i) => i).filter(i => P.lockers[i].code), 'one board for every lock');
    for (const q of locked) assert.match(q.code, /^(?!(\d)\1\1)\d{3}$/); assert.equal(new Set(locked.map(q => q.code)).size, locked.length);
    for (const b of P.boards) { assert.equal(b.number, P.lockers[b.locker].number); if (P.zones.length > 1) assert.notEqual(b.zone, P.lockers[b.locker].zone, 'in another room'); }
    // everything on the walls: [its middle on the face, the way out, half its width along the wall, how far it stands out]
    const own = P.lockers.filter(q => !q.code), all = [...P.lockers, ...P.boards], item = (o, u, half, deep, name) => ({ o, x: o.x - o.ny * u, y: o.y + o.nx * u, half, deep, name });
    const others = [...P.slits.map(s => item(s, 0, s.half, 0, 'chute')), ...P.shelves.map(s => item(s, 0, s.width / 2, s.depth, 'shelf')), ...P.stations.map(s => (s.kind === 'air' ? item(s, FIT.unit.u, FIT.unit.width / 2, 0, 'unit') : item(s, 0, s.width / 2, 0, 'bench'))),
      ...[...P.doors, K.door].flatMap(d => [-1, 1].map(s => item({ x: d.along === 'y' ? d.x + s * d.thick / 2 : d.x, y: d.along === 'y' ? d.y : d.y + s * d.thick / 2, nx: d.along === 'y' ? s : 0, ny: d.along === 'y' ? 0 : s }, 0, d.half, 0, 'doorway'))), ...all.map(o => item(o, 0, o.w / 2, o.depth || 0, 'fellow'))];
    const box = q => { const f = [q.o.nx, q.o.ny]; return f[0] ? [Math.min(q.x, q.x + f[0] * q.deep), q.y - q.half, Math.max(q.x, q.x + f[0] * q.deep), q.y + q.half] : [q.x - q.half, Math.min(q.y, q.y + f[1] * q.deep), q.x + q.half, Math.max(q.y, q.y + f[1] * q.deep)]; };
    const gap = (a, b) => Math.hypot(Math.max(0, a[0] - b[2], b[0] - a[2]), Math.max(0, a[1] - b[3], b[1] - a[3]));
    const solid = (x, y) => x < 0 || y < 0 || x > W || y > H || P.walls.some(w => within(x, w.x0, w.x1) && within(y, w.y0, w.y1));
    for (const o of all) {
      const me = item(o, 0, o.w / 2, o.depth || 0), b = box(me);
      for (const u of [-o.w / 2 + 0.5, 0, o.w / 2 - 0.5]) { const x = o.x - o.ny * u, y = o.y + o.nx * u; assert.ok(solid(x - o.nx * 5, y - o.ny * 5) && !solid(x + o.nx * 5, y + o.ny * 5) && !solid(x + o.nx * 60, y + o.ny * 60), `floor ${k + 1}: on a wall's face, with room before it: ${o.x}, ${o.y}`); }
      // the player's own locker stands in the corner between the shelf and the oxygen unit: 30 cm along its own wall, and clear of the unit round the corner
      for (const q of others) if (q.o !== o && !(q.o.nx === -o.nx && q.o.ny === -o.ny && (q.x - o.x) * o.nx + (q.y - o.y) * o.ny < 0)) {      // not what hangs on the back of the same wall
        const same = q.o.nx === o.nx && q.o.ny === o.ny, need = own.includes(o) && !same || own.includes(q.o) && !same ? 5 : 30; assert.ok(gap(b, box(q)) >= need, `floor ${k + 1}: ${o.x}, ${o.y} is ${gap(b, box(q)).toFixed(1)} from a ${q.name}`); }
      assert.ok(Math.hypot(Math.max(b[0] - C.x, 0, C.x - b[2]), Math.max(b[1] - C.y, 0, C.y - b[3])) - C.r >= 60, 'clear of the lift and its doors');
      const inK = o.x >= K.x0 && o.x <= K.x1 && o.y >= K.y0 && o.y <= K.y1; assert.equal(inK, own.includes(o));
    }
  });
  assert.deepEqual(ids, LORE.map(e => e.id));
});

test('lockers are solid to the player, the broom and the litter, on every floor, and no way is blocked', () => {
  for (const n of FLOORS) {
    const r = inLevel(n, sim => { sim.seedRandom(2); sim.restart(); const v = sim.view, B = v.building, C = B.core, out = { bad: 0, walls: B.walls.length, stops: [], pushed: 0 };
      const box = L => (L.nx ? [Math.min(L.x, L.x + L.nx * L.depth), L.y - L.w / 2, Math.max(L.x, L.x + L.nx * L.depth), L.y + L.w / 2] : [L.x - L.w / 2, Math.min(L.y, L.y + L.ny * L.depth), L.x + L.w / 2, Math.max(L.y, L.y + L.ny * L.depth)]), off = (x, y, b) => Math.hypot(Math.max(b[0] - x, 0, x - b[2]), Math.max(b[1] - y, 0, y - b[3]));
      const boxes = B.lockers.map(box); for (let i = 0; i < v.N; i++) for (const b of boxes) if (off(v.X[i], v.Y[i], b) < v.R[i] - 0.5) out.bad++;
      for (const L of B.lockers) {        // straight at its door, a piece in between
        const fx = L.x + L.nx * L.depth, fy = L.y + L.ny * L.depth; sim.set({ pieces: [[fx + L.nx * 40, fy + L.ny * 40, 1]], x: fx + L.nx * 100, y: fy + L.ny * 100, yaw: Math.atan2(-L.ny, -L.nx), acting: true, keys: ['KeyW'] }); sim.advance(2);
        out.stops.push(+off(v.player.x, v.player.y, box(L)).toFixed(1)); if (v.N && off(v.X[0], v.Y[0], box(L)) < v.R[0] - 0.6) out.pushed++; sim.set({ acting: false, keys: [] });
        sim.set({ x: L.x + L.nx * 15 - L.ny * 60, y: L.y + L.ny * 15 + L.nx * 60, yaw: Math.atan2(-L.nx, L.ny), keys: ['KeyW'] }); sim.advance(0.5); out.stops.push(+off(v.player.x, v.player.y, box(L)).toFixed(1)); sim.set({ keys: [] });      // and from the side, along the wall
      }
      const G = 10, nx = Math.ceil(v.W / G), ny = Math.ceil(v.H / G), seen = new Uint8Array(nx * ny), free = (i, j) => { const x = (i + 0.5) * G, y = (j + 0.5) * G; return x > 22 && y > 22 && x < v.W - 22 && y < v.H - 22 && Math.hypot(x - C.x, y - C.y) > C.r + 22 && !B.walls.some(w => off(x, y, [w.x0, w.y0, w.x1, w.y1]) < 22) && !boxes.some(b => off(x, y, b) < 22); };
      sim.restart(); const cell = (x, y) => (y / G | 0) * nx + (x / G | 0), todo = [cell(v.player.x, v.player.y)]; seen[todo[0]] = 1; while (todo.length) { const c = todo.pop(), i = c % nx, j = (c - i) / nx; for (const [a, b] of [[i - 1, j], [i + 1, j], [i, j - 1], [i, j + 1]]) if (a >= 0 && b >= 0 && a < nx && b < ny && !seen[b * nx + a] && free(a, b)) { seen[b * nx + a] = 1; todo.push(b * nx + a); } }
      out.there = [...B.lockers.map(L => [L.x + L.nx * 90, L.y + L.ny * 90]), ...B.boards.map(L => [L.x + L.nx * 60, L.y + L.ny * 60]), ...B.stations.map(S => [S.x + S.nx * 60, S.y + S.ny * 60]), ...Array.from(B.slits.X, (x, k) => [x + B.slits.NX[k] * 60, B.slits.Y[k] + B.slits.NY[k] * 60]), ...B.rooms.map(q => [(q.x0 + q.x1) / 2, (q.y0 + q.y1) / 2 + (B.rooms.length > 1 ? 0 : 120)])].map(([x, y]) => seen[cell(x, y)]);
      // every one of them is what E opens for a player who stands before it, and what the eye is on at a glance
      const N0 = B.stations.length + B.shelves.length; out.aims = [...B.lockers, ...B.boards].map((o, k) => { const d = (o.depth || 0) + 70; sim.set({ x: o.x + o.nx * d, y: o.y + o.ny * d, yaw: Math.atan2(-o.ny, -o.nx), pitch: 0.1 }); const a = v.aim.i, kind = v.aim.kind; sim.set({ pitch: -1.2 }); return kind === 'station' && a === N0 + k && v.building.station === N0 + k; });
      return out; });
    assert.equal(r.bad, 0, 'nothing starts in a locker'); assert.equal(r.walls, plan(LEVELS[n]).walls.length, 'the walls to be drawn are only walls'); assert.equal(r.pushed, 0); assert.ok(r.stops.every(d => d >= 21.5), `floor ${n - 5}: ${r.stops}`); assert.ok(r.there.every(Boolean), `floor ${n - 5}: ${r.there}`); assert.ok(r.aims.every(Boolean), `floor ${n - 5}: ${r.aims}`);
  }
});

test('a locker opens only with its code, gives what is in it once, and its document is kept; the player’s own needs none', () => {
  const r = inLevel(6, sim => { sim.seedRandom(1); sim.restart(); const v = sim.view, B = v.building, E = sim.economy, out = {}, own = 3, k = 4, board = 5;
    out.fields = [Object.keys(B.lockers[0]).join(), Object.keys(B.boards[0]).join(), Object.isFrozen(B.lockers) && Object.isFrozen(B.lockers[0]) && Object.isFrozen(B.boards[0])]; out.fit = [B.fit.locker, B.fit.notice];
    out.shut = sim.stationMenu(k); out.mine = sim.stationMenu(own); out.lock = B.lockers.map(L => L.lock);
    out.first = [sim.tryLocker(own), sim.tryLocker(own), B.lockers[0].open, sim.stationMenu(own).doc.title, E.papers]; const before = [E.scrap, E.organic, E.uranium], n = sim.changeCount();
    out.wrong = [sim.tryLocker(k), sim.tryLocker(k, '000'), sim.tryLocker(k, '38'), sim.tryLocker(board, '386'), sim.tryLocker(0, '386'), sim.tryLocker(99, '386'), sim.stationBuy(k, 'ivy'), E.uranium, B.lockers[1].open, sim.changeCount() - n];
    out.right = [B.boards[0].code, B.boards[0].readable, sim.tryLocker(k, B.boards[0].code), B.lockers[1].open, E.uranium - before[2], E.scrap - before[0], sim.changeCount() > n]; out.again = [sim.tryLocker(k, '386'), E.uranium]; out.open = sim.stationMenu(k); out.papers = E.papers;
    sim.set({ x: 520, y: 330, yaw: Math.PI / 2, pitch: 0 }); out.click = [sim.set({ click: 1 }), sim.takeStation()];
    return out; });
  assert.deepEqual(r.fields, ['x,y,nx,ny,w,h,depth,number,lock,zone,open', 'x,y,nx,ny,z,w,h,zone,number,code,ivy,readable', true]); assert.deepEqual(r.fit, [{ w: 46, h: 185, depth: 40 }, { z: 140, w: 80, h: 60, planter: { z: 82, w: 70, h: 20, depth: 20 } }]);
  assert.deepEqual(r.shut, { kind: 'locker', title: 'Locker 2', number: 2, open: false, locked: true, doc: null }); assert.deepEqual(r.mine, { kind: 'locker', title: 'Locker 1', number: 1, open: false, locked: false, doc: null }); assert.deepEqual(r.lock, [false, true]);
  assert.deepEqual(r.first, [true, false, true, 'Work order 000001', ['order']]); assert.deepEqual(r.wrong, [false, false, false, false, false, false, false, 0, false, 0]);
  assert.deepEqual(r.right, ['386', false, true, true, 5, 0, true], 'the note need not be readable'); assert.deepEqual(r.again, [false, 5]); assert.deepEqual(r.papers, ['order', 'gymbag']); assert.deepEqual(r.click, [true, 4]);
  const { owner, title, text, reward } = LORE[1]; assert.deepEqual(r.open, { kind: 'locker', title: 'Locker 2', number: 2, open: true, locked: false, doc: { owner, title, text, reward } });
});

test('soot ivy: a fixed price, grows only in clean air, and after 20 s of it the note can be read', () => {
  const r = inLevel(7, sim => { sim.seedRandom(1); sim.restart(); const v = sim.view, B = v.building, E = sim.economy, k = B.stations.length + B.shelves.length + B.lockers.length, b = B.boards[0], out = {}, menu = () => { const m = sim.stationMenu(k); return [m.state, +m.growth.toFixed(2), m.items[0].level, m.items[0].can, m.items[0].maxed]; };
    out.bare = [b.ivy, b.readable, sim.stationMenu(k)]; sim.set({ clear: 1, organic: 39 }); out.poor = [sim.stationBuy(k, 'ivy'), E.organic]; sim.set({ organic: 100 }); out.can = menu(); const n = sim.changeCount();
    out.buy = [sim.stationBuy(k, 'pot'), sim.stationBuy(k, 'ivy'), E.organic, sim.stationBuy(k, 'ivy'), E.organic, sim.changeCount() > n]; sim.advance(3); out.dormant = [b.ivy, ...menu()];
    const air = B.rooms.map((_, z) => (z === b.zone ? 0 : 50)); sim.set({ poll: air.map(p => 50 - p) }); sim.advance(1); out.elsewhere = b.ivy;       // clean everywhere but here
    sim.set({ poll: air }); sim.advance(10); out.half = menu(); sim.set({ poll: air.map((p, z) => (z === b.zone ? 1 : p)) }); sim.advance(2); out.paused = menu(); sim.set({ poll: air }); sim.advance(9.9); out.nearly = b.readable; const m = sim.changeCount(); sim.advance(0.15); out.done = [b.readable, b.ivy, ...menu(), sim.changeCount() > m]; out.other = B.boards[1].ivy;
    return out; });
  assert.deepEqual(r.bare, [-1, false, { kind: 'board', title: 'Notice board', organic: 0, items: [{ id: 'ivy', name: 'Soot ivy', level: 0, max: 1, cost: 0, organic: 40, can: false, maxed: false }], state: 'bare', growth: 0 }]);
  assert.deepEqual(r.poor, [false, 39]); assert.deepEqual(r.can, ['bare', 0, 0, true, false]); assert.deepEqual(r.buy, [false, true, 60, false, 60, true]); assert.deepEqual(r.dormant, [0, 'dormant', 0, 1, false, true]); assert.equal(r.elsewhere, 0);
  assert.deepEqual(r.half, ['growing', 0.5, 1, false, true]); assert.deepEqual(r.paused, ['dormant', 0.5, 1, false, true]); assert.equal(r.nearly, false); assert.deepEqual(r.done, [true, 1, 'clear', 1, 1, false, true, true]); assert.equal(r.other, -1);
});

test('lockers, ivy and papers through a save, and what starting over and a blackout do to them', () => {
  const r = inLevel(7, async sim => { const save = await import(new URL('./save.js', layoutUrl)); sim.seedRandom(1); sim.restart(); const v = sim.view, B = v.building, E = sim.economy, out = {}, state = () => [B.lockers.map(L => +L.open), B.boards.map(b => +b.ivy.toFixed(2)), E.papers];
    sim.set({ lockers: [1], ivy: [[0, 0.4]], poll: [0, 0, 0, 0] }); const u = E.uranium; const saved = save.clean(JSON.parse(JSON.stringify(save.mergeSave({ v: 1, level: 7, reached: 7, papers: ['gymbag'] }, 7, { ...sim.snapshot(), papers: ['gymbag', ...E.papers] })))); out.kept = [saved.papers, saved.levels[7].lockers, saved.levels[7].ivy];
    sim.set({ x: 700, y: 700, tank: 0, health: 0.01, poll: [9, 9, 9, 9] }); sim.advance(0.1); out.blackout = [v.air.blackouts, ...state()];
    sim.restart(); out.over = state(); sim.restore({ ...saved, place: saved.levels[7] }); out.back = [...state(), E.uranium === u, sim.tryLocker(5 + 1, '915')];
    sim.restore({ ...saved, place: null }); out.fresh = state();                             // the next floor's visit: nothing opened, the papers come along
    const old = JSON.parse(JSON.stringify(saved)); delete old.papers; delete old.levels[7].lockers; delete old.levels[7].ivy; const o = save.clean(old); sim.restore({ ...o, place: o.levels[7] }); out.old = [state(), 'papers' in o];
    return out; });
  assert.deepEqual(r.kept, [['gymbag', 'ducts'], [0, 1], [0.4, -1]]); assert.deepEqual(r.blackout, [1, [0, 1], [0.4, -1], ['ducts']]);
  assert.deepEqual(r.over, [[0, 0], [-1, -1], []]); assert.deepEqual(r.back, [[0, 1], [0.4, -1], ['gymbag', 'ducts'], true, false]); assert.deepEqual(r.fresh, [[0, 0], [-1, -1], ['gymbag', 'ducts']]); assert.deepEqual(r.old, [[[0, 0], [-1, -1], []], false]);
  // rubbish in the save
  const c = clean({ v: 1, papers: ['order', 'order', 7, '<b>', null], levels: { 7: { lockers: [5, 'x', -2], ivy: [9, 'x', null] } } }); assert.deepEqual([c.papers, c.levels[7].lockers, c.levels[7].ivy], [['order'], [1, 0, 0], [1, -1, -1]]); assert.equal('papers' in clean({ v: 1, papers: 'order' }), false);
});
