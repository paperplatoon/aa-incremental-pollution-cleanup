#!/usr/bin/env node
// Plays the game once from a fresh save to the fourth level and back through a reload, in headless Chrome. Usage:
//   node tools/session.mjs [--base http://localhost:8123] [--out dir] [--size 1000x700]
// Exits 1 if a step fails or the page logged an error.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { openPage } from './chrome.mjs';

const { values: a } = parseArgs({ options: { base: { type: 'string', default: 'http://localhost:8123' }, out: { type: 'string', default: 'shots/session' }, size: { type: 'string', default: '1000x700' } } });
const [width, height] = a.size.split('x').map(Number), out = resolve(a.out); mkdirSync(out, { recursive: true });
const page = await openPage(`${a.base}/?run`, { width, height }), { evaluate: ev, sleep, send } = page;
const shot = async name => { writeFileSync(join(out, `${name}.png`), await page.screenshot()); };
const until = async (test, what, ms = 40000) => { for (const t0 = Date.now(); ;) { let ok = false; try { ok = await ev(test); } catch { /* between two pages */ } if (ok) return; if (Date.now() - t0 > ms) throw new Error('waited in vain for ' + what); await sleep(50); } };
const VK = { Space: 32, Minus: 189, Equal: 187, BracketLeft: 219, BracketRight: 221, Backslash: 220, Quote: 222, Semicolon: 186, Comma: 188, Period: 190, Slash: 191 }, key = (type, code) => send('Input.dispatchKeyEvent', { type, code, key: code.replace(/^(Key|Digit)/, '').toLowerCase(), windowsVirtualKeyCode: VK[code] || code.slice(-1).charCodeAt(0) });
const hold = async (code, ms) => { await key('keyDown', code); await sleep(ms); await key('keyUp', code); }, press = code => hold(code, 60);
const state = () => ev('window.__state()'), set = o => ev(`(window.__set(${JSON.stringify(o)}), 1)`);
const saved = () => ev(`JSON.parse(localStorage.getItem('sweep.save.v1'))`), text = id => ev(`document.getElementById('${id}').textContent`), shown = id => ev(`!document.getElementById('${id}').classList.contains('hidden')`);
const running = async what => { await until('!!window.__stage && document.readyState === "complete"', what); await ev(`document.getElementById('start').classList.add('hidden')`); await sleep(500); };
// Everything the player reads, on one line each: a text box taller than one line has wrapped.
const wrapped = () => ev(`[...document.querySelectorAll('#title small, #meter span, .shop h3 span, .row .n, .row small, #gate small, #title b, #tool span, #toast')].filter(e => e.offsetParent && e.getClientRects().length && (() => { const r = document.createRange(); r.selectNodeContents(e); const t = new Set([...r.getClientRects()].filter(q => q.width > 1).map(q => Math.round(q.bottom / 9))); return t.size > (e.matches('.n') ? 3 : 1); })()).map(e => e.textContent)`);
try {
  await until('!!window.__stage', 'the first level'); await sleep(500); await shot('0-overlay'); assert.equal(await text('go'), 'Click to start');
  await running('the first level'); let s = await state(); assert.equal(s.level, 1); assert.equal(s.live, 313); assert.equal(await shown('tool'), false);

  await set({ coins: 500, organic: 60 }); await press('Digit1'); await press('Digit4'); await set({ x: 330, y: 520, yaw: 0.2, pitch: -0.5 });
  await key('keyDown', 'Digit7'); await sleep(400); s = await state(); assert.ok(s.ghost && s.ghost.ok, 'preview'); assert.equal(s.plants, 0); await shot('1-preview');
  await key('keyUp', 'Digit7'); await sleep(200); s = await state(); assert.equal(s.plants, 1); assert.equal(s.ghost, null);
  await key('keyDown', 'Digit9'); await sleep(400); assert.match(await text('toast'), /^Too close/); await shot('2-refused'); await key('keyUp', 'Digit9');
  await sleep(2200); assert.equal((await saved()).levels[1].plants.length, 1, 'saved while playing');

  await set({ x: 200, y: 500, yaw: Math.PI, pitch: -0.15 }); await hold('KeyW', 700); await until(`!document.getElementById('gate').classList.contains('hidden')`, 'the gate prompt'); assert.match(await text('gate'), /opens once/);
  await press('KeyG'); await sleep(300); assert.equal((await state()).level, 1, 'the gate is shut');
  await set({ restoration: 1999.99 }); await until('window.__state().won', 'the level to be won'); await sleep(400);
  assert.match(await text('banner'), /gate is open/); assert.match(await text('gate'), /G — walk on to Creek Bend/); await shot('3-gate');
  const before = await state(); assert.equal(before.lvl.width, 1);
  await press('KeyG'); await until(`window.__state && window.__state().level === 2`, 'the second level'); await until('!!window.__stage', 'its picture'); await sleep(400); await shot('4-continue'); assert.equal(await text('go'), 'Click to continue');
  await running('the second level'); s = await state();
  assert.deepEqual([s.coins, s.organic, s.lvl.width, s.lvl.walk], [before.coins, before.organic, 1, 1]); assert.equal(s.live, 1027); assert.equal(s.restoration, 0); assert.equal(await text('levelName'), 'Creek Bend'); assert.equal(await text('levelNo'), '2/4');

  await press('Digit0'); s = await state(); assert.equal(s.lvl.blower, 1); assert.equal(s.coins, before.coins - 150);
  await press('Equal'); assert.equal((await state()).lvl.blowReach, 1);
  await press('KeyQ'); await sleep(300); assert.equal((await state()).tool, 'blower'); assert.equal(await shown('tool'), true);
  await set({ x: 300, y: 1050, yaw: 0, pitch: -0.45 });
  const ahead = () => ev(`(() => { const v = window.__set({ dump: 1 }); let n = 0; for (let i = 0; i < v.X.length; i++) if (v.X[i] > 395 && v.X[i] < 520 && Math.abs(v.Y[i] - 1050) < 40) n++; return n; })()`);
  await ev(`window.__set({ pieces: Array.from({ length: 40 }, (_, i) => [460 + 11 * (i % 5), 1010 + 11 * (i / 5 | 0), i % 5]) }), 1`); const n0 = await ahead();
  await key('keyDown', 'Space'); await sleep(700); assert.ok((await state()).blowing > 0.8); await shot('5-blowing'); await sleep(700); await key('keyUp', 'Space'); await sleep(600);
  const n1 = await ahead(); assert.ok(n1 < n0 * 0.7, `${n0} → ${n1} pieces left in front`); await shot('6-blown');
  await set({ x: 900, y: 300, yaw: 0.5 }); await hold('Digit7', 200); await sleep(200); s = await state(); assert.equal(s.plants, 1); assert.deepEqual(await wrapped(), []);

  // A burrow, what hedgehogs can learn, and one of them at work
  await set({ x: 1215, y: 460, yaw: 0, organic: 300 }); await key('keyDown', 'BracketLeft'); await sleep(400); s = await state(); assert.equal(s.ghost.kind, 3); assert.ok(s.ghost.ok, s.ghost.why); await shot('7-burrow-preview'); await key('keyUp', 'BracketLeft'); await sleep(200);
  s = await state(); assert.equal(s.burrows, 1); assert.equal(s.organic, 260); await press('BracketRight'); await press('Backslash'); await press('Quote'); s = await state(); assert.deepEqual([s.lvl.nosing, s.lvl.paws, s.lvl.roam, s.organic], [1, 1, 1, 150]); assert.deepEqual(await wrapped(), []);
  await ev(`window.__set({ pieces: [[1440, 560, 1], [1452, 566, 0], [1200, 1000, 3]] }), 1`); await set({ x: 1100, y: 420, yaw: 0.12, pitch: -0.3 }); await until('window.__state().helpers[0].state === 2', 'a hedgehog to push', 20000); await sleep(500); await shot('8-hedgehog');
  await until('window.__state().nosed >= 1', 'a hedgehog to bank a piece', 30000); await sleep(2300); assert.equal((await saved()).levels[2].burrows.length, 1); s = await state();

  await send('Page.reload'); await sleep(500); await until(`!!window.__stage && window.__state().level === 2`, 'the reload'); await running('the reload'); const r = await state(); assert.equal(r.burrows, 1);
  assert.deepEqual([r.level, r.coins, r.organic, r.plants, r.lvl, r.live], [2, s.coins, s.organic, 1, s.lvl, s.live]); assert.ok(r.restoration >= s.restoration - 0.1);
  await set({ x: 60, y: 700, yaw: Math.PI }); await sleep(400); assert.match(await text('gate'), /Old Quarry opens once.*B — walk back to The First Clearing/); await press('KeyG'); await sleep(300); assert.equal((await state()).level, 2, 'the way on is shut');
  await set({ restoration: 8999.99 }); await until('window.__state().won', 'the second level to be won'); await sleep(400); assert.match(await text('gate'), /G — walk on to Old Quarry.*B — walk back/); assert.deepEqual(await wrapped(), []); await shot('9-gate-both-ways');
  await press('KeyG'); await until('window.__state && window.__state().level === 3 && !!window.__stage', 'the third level'); await running('the third level'); s = await state(); assert.deepEqual([s.live, s.burrows, s.lvl.nosing, s.restoration], [1950, 0, 1, 0]); assert.equal(await text('levelNo'), '3/4'); await shot('10-quarry');
  // The vacuum pack: bought, a few pieces in, out again into the collector; what is left of them comes along to the fourth level and back
  await set({ coins: 2200 }); assert.match(await text('shop'), /Vacuum pack/); await press('Semicolon'); s = await state(); assert.deepEqual([s.coins, s.lvl.vac], [600, 1]); await sleep(300); await press('Comma'); await press('Period'); await press('Slash'); s = await state(); assert.deepEqual([s.lvl.vacCap, s.lvl.vacPull, s.lvl.vacReach, s.vac.capacity], [1, 1, 1, 18]);
  await press('KeyQ'); await press('KeyQ'); await sleep(500); s = await state(); assert.equal(s.tool, 'vac'); assert.match(await text('tool'), /Vacuum 0\/18Fempty it/); assert.deepEqual(await wrapped(), []);
  await set({ x: 500, y: 900, yaw: 0, pitch: -0.45 }); await ev(`window.__set({ pieces: Array.from({ length: 12 }, (_, i) => [640 + 14 * (i % 4), 884 + 14 * (i / 4 | 0), i % 5]) }), 1`);
  await key('keyDown', 'Space'); await sleep(900); assert.ok((await state()).vac.sucking > 0.8); await shot('11-sucking'); await until('window.__state().vac.load >= 7', 'seven pieces in the pack', 20000); await key('keyUp', 'Space'); s = await state(); const load = s.vac.load; assert.equal(s.live, 12 - load); assert.equal(s.binned, 0); await sleep(250); assert.match(await text('tool'), new RegExp(load + '/18'));
  await set({ x: 1260 - 340, y: 900, yaw: 0, pitch: -0.4 }); await key('keyDown', 'KeyF'); await key('keyUp', 'KeyF'); await sleep(420); assert.ok((await state()).vac.firing > 0.5); await shot('12-firing'); await until('window.__state().vac.load === 0 && window.__state().binned >= 5', 'the collector to have them', 20000); s = await state(); assert.ok(s.coins + s.organic > 0);
  await set({ pack: [0, 2, 4] }); await set({ x: 60, y: 900, yaw: Math.PI, restoration: 22000 }); await until('window.__state().won', 'the third level to be won'); await sleep(400); assert.match(await text('gate'), /G — walk on to Tidewater Flats.*B — walk back to Creek Bend/); assert.deepEqual(await wrapped(), []);
  await press('KeyG'); await until('window.__state && window.__state().level === 4 && !!window.__stage', 'the fourth level'); await running('the fourth level'); s = await state(); assert.deepEqual([s.live, s.vac.load, s.lvl.vac, s.restoration], [3373, 3, 1, 0]); assert.equal(await text('levelNo'), '4/4'); assert.equal(await text('levelName'), 'Tidewater Flats'); assert.deepEqual(await wrapped(), []); await shot('13-tidewater');
  await sleep(2300); await send('Page.reload'); await sleep(500); await until(`!!window.__stage && window.__state().level === 4`, 'the second reload'); await running('the second reload'); assert.deepEqual((await saved()).pack, [1, 0, 1, 0, 1]); assert.equal((await state()).vac.load, 3);
  await set({ x: 60, y: 1100, yaw: Math.PI }); await sleep(400); assert.match(await text('gate'), /G — walk back to Old Quarry/); await press('KeyG'); await until('window.__state && window.__state().level === 3 && !!window.__stage', 'Old Quarry again'); await running('Old Quarry again'); assert.equal((await state()).vac.load, 3);
  await set({ x: 60, y: 900, yaw: Math.PI }); await sleep(400); assert.match(await text('gate'), /B — walk back to Creek Bend/); await press('KeyB'); await until('window.__state && window.__state().level === 2 && !!window.__stage', 'Creek Bend again'); await running('Creek Bend again'); s = await state(); assert.deepEqual([s.burrows, s.won], [1, true]);
  await set({ x: 60, y: 700, yaw: Math.PI }); await sleep(400); await press('KeyB'); await until('window.__state && window.__state().level === 1 && !!window.__stage', 'the way back'); await running('the way back');
  s = await state(); assert.deepEqual([s.plants, s.won, s.restoration, s.lvl.blower], [1, true, 2000, 1]); assert.equal(await shown('banner'), false); await shot('14-back');

  await hold('KeyR', 300); await sleep(100); assert.equal((await state()).lvl.blower, 1, 'a tap wipes nothing');
  await key('keyDown', 'KeyR'); await sleep(700); assert.match(await text('toast'), /Keep holding R/); await sleep(1000); await key('keyUp', 'KeyR'); await sleep(300);
  s = await state(); assert.deepEqual([s.plants, s.coins, s.restoration, s.lvl.blower, s.live], [0, 0, 0, 0, 313]); assert.match(await text('toast'), /Save wiped/);
  assert.deepEqual(page.errors, []);
  console.log(`ok: ${n0} → ${n1} pieces in front of the blower; pictures in ${out}`); if (page.logs.length) console.log(page.logs.slice(0, 5).join('\n'));
} catch (e) { console.error('FAILED', e.message, page.errors); process.exitCode = 1; try { await shot('failed'); console.error(JSON.stringify(await state())); } catch { /* gone */ } }
await page.close();
