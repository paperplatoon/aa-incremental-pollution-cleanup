// Camera feel, without a browser: still at rest, bounded in motion, absent under reduced motion.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createCamFeel, flickEnvelope, FEEL } from '../src/camfeel.js';

const DT = 1 / 60, RAD = Math.PI / 180;
const world = () => ({ player: { x: 200, y: 500, yaw: 0.7, pitch: -0.4, eye: 160 }, broom: { down: false, thrust: 0, load: 0 } });
const eyes = v => ({ x: v.player.x, y: v.player.y, z: v.player.eye, yaw: v.player.yaw, pitch: v.player.pitch });
const walk = (v, f, s) => { const p = v.player, c = Math.cos(p.yaw), n = Math.sin(p.yaw); p.x += (c * f + n * s) * DT; p.y += (n * f - c * s) * DT; };
const zero = o => Object.values(o).every(q => Math.abs(q) < 1e-9);

test('standing still moves nothing', () => {
  const v = world(), feel = createCamFeel({ reduced: () => false });
  for (let i = 0; i < 120; i++) assert.ok(zero(feel.offsets(v, DT)));
  const cam = feel(eyes(v), v, null, DT), e = eyes(v);
  for (const k in e) assert.equal(cam[k], e[k], k);
});
test('every offset stays within its limit while walking, pushing and flicking', () => {
  const v = world(), feel = createCamFeel({ reduced: () => false }), top = { side: 0, up: 0, pitch: 0, roll: 0, fov: 0 };
  for (let i = 0; i < 1800; i++) {
    v.broom.down = i % 300 < 200; v.broom.load = v.broom.down ? 1 : 0; v.broom.thrust = i % 300 >= 200 && i % 300 < 222 ? 60 : 0;
    walk(v, 330, i % 240 < 120 ? 330 : -330);
    const o = feel.offsets(v, DT); for (const k in top) top[k] = Math.max(top[k], Math.abs(o[k]));
  }
  const F = FEEL, near = (a, max) => assert.ok(a > max * 0.4 && a <= max + 1e-9, `${a} of ${max}`);
  near(top.up, F.bob.up); near(top.side, F.bob.side); near(top.roll, F.lean.max * RAD); near(top.fov, F.flick.fov); near(top.pitch, (F.push.dip + F.flick.pitch) * RAD);
});
test('the bob follows the distance walked and settles after stopping', () => {
  const v = world(), feel = createCamFeel({ reduced: () => false }); let rises = 0, last = 0, from = 0;
  for (let i = 0; i < 660; i++) { if (i === 60) { rises = 0; from = v.player.x; } walk(v, 220, 0); const u = feel.offsets(v, DT).up; if (last <= 0 && u > 0) rises++; last = u; }
  const steps = (v.player.x - from) / Math.cos(v.player.yaw) / FEEL.bob.step; assert.ok(Math.abs(rises - steps) <= 1, `${rises} rises in ${steps.toFixed(1)} steps`);
  for (let i = 0; i < 120; i++) feel.offsets(v, DT);
  assert.ok(Math.abs(feel.offsets(v, DT).up) < 0.01);
});
test('being moved by the game is not walking', () => {
  const v = world(), feel = createCamFeel({ reduced: () => false });
  feel.offsets(v, DT); v.player.x += 600; assert.ok(zero(feel.offsets(v, DT))); assert.ok(zero(feel.offsets(v, DT)));
});
test('flick: at the peak by 120 ms, gone 250 ms later', () => {
  assert.equal(flickEnvelope(0), 0); assert.equal(flickEnvelope(0.12), 1); assert.ok(flickEnvelope(0.25) > 0.2); assert.equal(flickEnvelope(0.371), 0); assert.equal(flickEnvelope(Infinity), 0);
});
test('the gust: the view widens and trembles a little while it blows, by how hard, and is still again after', () => {
  const v = world(), feel = createCamFeel({ reduced: () => false }), G = FEEL.gust; v.gust = { vis: 1, power: 2 }; v.time = 0; let fov = 0, shake = 0;
  for (let i = 0; i < 120; i++) { v.time += DT; const o = feel.offsets(v, DT); fov = Math.max(fov, o.fov); shake = Math.max(shake, Math.abs(o.pitch)); assert.ok(Math.abs(o.roll) <= G.shake * RAD * 2 * 0.6 + 1e-9); }
  assert.equal(fov, G.fov); assert.ok(shake > G.shake * RAD && shake <= G.shake * RAD * 2 + 1e-9, `${shake}`);
  v.gust.vis = 0; v.time += DT; assert.ok(zero(feel.offsets(v, DT)));
});
test('off under reduced motion and at amount 0: the camera comes back untouched', () => {
  for (const o of [{ reduced: () => true }, { reduced: () => false, feel: { ...FEEL, amount: 0 } }]) {
    const v = world(), feel = createCamFeel(o);
    for (let i = 0; i < 60; i++) { walk(v, 300, 200); v.broom.thrust = i > 30 ? 30 : 0; assert.deepEqual(feel(eyes(v), v, null, DT), eyes(v)); }
  }
});
