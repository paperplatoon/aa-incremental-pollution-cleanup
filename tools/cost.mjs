#!/usr/bin/env node
// Where a frame's time goes: one view, timed again and again in the same page with one thing left out each time. No packages. Usage:
//   node tools/cost.mjs [--base http://localhost:8123] [--pose summit] [--extra "level=10&cam=60,1365,120,-39,-12"] [--prog 1]
//                       [--size 1512x982@2] [--frames 40] [--methods] [--only litter,building]
// Frames are drawn and timed as in tools/bench.mjs (start the local server first: python3 tools/serve.py). One line per scene part
// with all its drawing switched off, with --methods one line per drawing method of each part as well, and at the end nothing but the
// passes every frame pays for (clearing and resolving the scene target, bloom, the final pass).
//
// What a part saves when it is left out is not what it costs. Without the walls a floor of the pyramid takes longer, because the litter
// behind them is then shaded; without the litter the floor under it has to be. Read each line as "the frame without this".
import { parseArgs } from 'node:util';
import { MEASURE, openPose, parseSize } from './bench.mjs';

const { values: a } = parseArgs({ options: {
  base: { type: 'string', default: 'http://localhost:8123' }, pose: { type: 'string', default: 'summit' }, extra: { type: 'string', default: '' }, prog: { type: 'string', default: '1' },
  size: { type: 'string', default: '1512x982@2' }, frames: { type: 'string', default: '40' }, methods: { type: 'boolean', default: false }, only: { type: 'string', default: '' } } });
const DRAWS = ['drawShadow', 'drawOpaque', 'drawFloor', 'drawOnFloor', 'drawTransparent'];

// Runs in the page: switches drawing methods of parts off, and all of them on again.
const SETUP = `(() => { const st = window.__stage, saved = [];
  window.__cost = {
    parts: st.parts.filter(p => p.api && !p.dead).map(p => ({ name: p.name, methods: ${JSON.stringify(DRAWS)}.filter(m => p.api[m]) })),
    off(name, methods) { const p = st.parts.find(p => p.name === name); for (const m of methods) if (p.api[m]) { saved.push([p.api, m, p.api[m]]); p.api[m] = () => {}; } },
    on() { while (saved.length) { const [api, m, f] = saved.pop(); api[m] = f; } },
  }; })()`;

const page = await openPose(a.base, a.pose, parseSize(a.size), `prog=${a.prog}${a.extra ? '&' + a.extra : ''}`);
try {
  await page.evaluate(SETUP);
  const parts = (await page.evaluate('__cost.parts')).filter(p => p.methods.length && (!a.only || a.only.split(',').includes(p.name)));
  const cases = [['everything', []]];
  for (const p of parts) {
    cases.push([`without ${p.name}`, [[p.name, p.methods]]]);
    if (a.methods && p.methods.length > 1) for (const m of p.methods) cases.push([`  without its ${m}`, [[p.name, [m]]]]);
  }
  if (!a.only) cases.push(['nothing but the passes every frame has', parts.map(p => [p.name, p.methods])]);
  const median = v => v.slice().sort((x, y) => x - y)[v.length >> 1]; let all = null;
  for (const [name, off] of cases) {
    for (const [part, methods] of off) await page.evaluate(`__cost.off(${JSON.stringify(part)}, ${JSON.stringify(methods)})`);
    const r = await page.evaluate(`(${MEASURE})(${+a.frames}, 8)`, 300000);
    await page.evaluate('__cost.on()');
    const ms = median(r.total), gpu = r.gpu ? median(r.gpu) : null, t = gpu ?? ms;
    if (!all) { all = t; console.log(`${a.pose}${a.extra ? ' ' + a.extra : ''}, ${r.size}, ${r.renderer}\n${''.padEnd(40)}  frame ms   GPU ms    less than everything`); }
    console.log(`${name.padEnd(40)} ${ms.toFixed(1).padStart(8)} ${(gpu === null ? '–' : gpu.toFixed(1)).padStart(8)}    ${(all - t).toFixed(1).padStart(5)} ms ${((all - t) / all * 100).toFixed(0).padStart(4)} %`);
  }
  if (page.errors.length) { console.error('the page logged errors:', page.errors.slice(0, 3)); process.exitCode = 1; }
} finally { await page.close(); }
