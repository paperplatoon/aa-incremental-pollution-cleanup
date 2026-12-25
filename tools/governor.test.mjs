// The governor's decisions, fed with invented frame times. Run: node --test tools/
import test from 'node:test';
import assert from 'node:assert/strict';
import { createGovernor, TUNING as T } from '../src/gfx/governor.js';

const COST = [1, 0.8, 0.65, 0.55, 0.45, 0.35, 0.3, 0.2, 0.1];
// Plays `ms` of frames; time(rung) is the interval at that rung. Returns every rung change as [at, rung].
function play(gov, ms, time, gpu = () => null) {
  const moves = []; let rung = gov.rung;
  for (let t = 0; t < ms;) { const dt = time(gov.rung, t); t += dt; const r = gov.frame(dt, gpu(gov.rung, t)); if (r !== rung) moves.push([t, rung = r]); }
  return moves;
}
const vsync = work => (work <= 16.7 ? 16.7 : work);

test('on time from the start: never moves', () => {
  assert.deepEqual(play(createGovernor(COST), 60000, () => 16.7), []);
});
test('steps down one rung at a time until frames are on time, about a second apart', () => {
  const g = createGovernor(COST), moves = play(g, 20000, r => vsync(24 * COST[r]));     // 24, 19.2, 15.6
  assert.deepEqual(moves.map(m => m[1]), [1, 2]);
  assert.ok(moves[0][0] > T.warmup + T.window && moves[0][0] < 2600, `first step at ${moves[0][0]}`);
});
test('a very slow machine goes two rungs at a time, and stops at the last', () => {
  const g = createGovernor(COST), moves = play(g, 60000, r => 400 * COST[r], r => 380 * COST[r]);      // 400 ms frames are not mistaken for gaps
  assert.equal(moves[0][1], 2); assert.equal(g.rung, COST.length - 1);
});
test('measured headroom: steps back up soon, and only as far as fits', () => {
  const g = createGovernor(COST, 4), work = r => 15 * COST[r] / 0.8;                        // rung 1 takes 15 ms, rung 0 would take 18.75
  const moves = play(g, 28000, r => vsync(work(r)), work);
  assert.deepEqual(moves.map(m => m[1]), [3, 2]); assert.ok(moves[0][0] < 8000);             // then only by slow probing
});
test('no measurement: probes, and backs off instead of oscillating', () => {
  const g = createGovernor(COST), moves = play(g, 30 * 60000, r => vsync(22 * COST[r]));     // rung 1 (17.6) runs late against vsync but under `slow`, rung 0 does not fit
  const ups = moves.filter((m, i) => i && m[1] < moves[i - 1][1]);
  assert.ok(ups.length >= 0 && ups.length <= 5, `${ups.length} tries in half an hour`);
});
test('failed trials get rarer', () => {
  const g = createGovernor(COST), moves = play(g, 40 * 60000, r => (r === 0 ? 25 : 16.7));
  const ups = moves.filter(m => m[1] === 0).map(m => m[0]);
  assert.ok(ups.length >= 3 && ups.length <= 7, `${ups.length} trials`);
  for (let i = 2; i < ups.length; i++) assert.ok(ups[i] - ups[i - 1] >= (ups[i - 1] - ups[i - 2]) * 0.99);
  const away = moves.reduce((s, m, i) => s + (m[1] === 0 ? (moves[i + 1] || [40 * 60000])[0] - m[0] : 0), 0);
  assert.ok(away < 25000, `${away} ms spent on a rung that does not fit`);
});
test('comes back up when the load goes away', () => {
  const g = createGovernor(COST);
  play(g, 15000, r => vsync(40 * COST[r])); assert.ok(g.rung >= 3);
  play(g, 60000, () => 16.7, r => 9 * COST[r]); assert.equal(g.rung, 0);
});
test('ignores the first second, hidden tabs and single hitches', () => {
  const g = createGovernor(COST);
  assert.deepEqual(play(g, 990, () => 45), []);
  assert.deepEqual(play(g, 120000, (r, t) => (Math.floor(t / 5000) !== Math.floor((t - 17) / 5000) && t > 100 ? 4000 : 16.7)), []);
  assert.deepEqual(play(g, 60000, (r, t) => (t % 3000 < 17 ? 60 : 16.7)), []);
  assert.deepEqual(play(g, 60000, (r, t) => (t % 3000 < 17 ? 183 : 16.7)), []);
});
test('frame rate capped by something else: gives the quality back and holds', () => {
  const g = createGovernor(COST); play(g, 20000, () => 33.4); assert.equal(g.rung, 0);         // no measurement: tries, sees no gain, returns
  const h = createGovernor(COST); assert.deepEqual(play(h, 20000, () => 33.4, () => 5), []);   // measured: never moves
});
test('a 120 Hz screen is judged by the same milliseconds', () => {
  assert.deepEqual(play(createGovernor(COST), 30000, (r, t) => (t % 50 < 9 ? 16.7 : 8.3)), []);
});
