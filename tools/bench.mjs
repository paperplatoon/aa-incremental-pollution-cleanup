#!/usr/bin/env node
// Frame-time benchmark in headless Chrome with the real GPU. No packages. Usage:
//   node tools/bench.mjs [--base http://localhost:8123] [--sizes 1512x982@2,1600x900@1] [--poses start,sweep,garden,wide] [--progs 0,1]
//                        [--frames 120] [--extra "q=low"] [--load 1] [--json out.json]
// Each frame is drawn through the page's own __draw() in a tight loop (requestAnimationFrame would only show vsync) and closed by a
// one-pixel readPixels, which waits for the GPU: "ms" is therefore CPU + GPU for one frame, one at a time, the worst case. "gpu" is
// EXT_disjoint_timer_query_webgl2 over the same frames where the browser offers it. "cpu" is the time stage.render takes to return.
// --load times the real page (no pose): navigation to first finished frame, the longest main-thread block, and what each block was.
// Run it on an idle machine: it prints the load average, and refuses a software renderer.
import { writeFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { parseArgs } from 'node:util';
import { openPage } from './chrome.mjs';

const median = v => v.slice().sort((x, y) => x - y)[v.length >> 1], f = (x, d = 1) => (x === null || x === undefined ? '–' : x.toFixed(d));

// Runs in the page. Times n frames as the page would draw them.
export const MEASURE = `async (n, warm) => {
  const st = window.__stage, gl = st.gl, px = new Uint8Array(4), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  gl.getError = () => 0;                                             // pose mode checks after every call, and each check stalls the GPU
  const parts = st.parts || [], cpu = {};
  for (const p of parts) if (p.api && p.api.update && !p.timed) { const f = p.api.update; p.timed = true; p.api.update = function (...x) { const t = performance.now(); f.apply(p.api, x); p.ms = (p.ms || 0) + performance.now() - t; }; }
  const sync = () => { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
  for (let i = 0; i < warm; i++) { window.__draw(); sync(); }
  for (const p of parts) p.ms = 0;
  const total = [], call = [], queries = [];
  for (let i = 0; i < n; i++) {
    const q = ext && gl.createQuery(); if (q) gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
    const t0 = performance.now(); window.__draw(); call.push(performance.now() - t0);
    if (q) { gl.endQuery(ext.TIME_ELAPSED_EXT); queries.push(q); }
    sync(); total.push(performance.now() - t0);
    if (i % 20 === 19) await new Promise(r => setTimeout(r, 0));
  }
  let gpu = null;
  if (ext) { gpu = []; for (const q of queries) { for (let k = 0; k < 100 && !gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE); k++) await new Promise(r => setTimeout(r, 5)); gpu.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(q); } }
  for (const p of parts) if (p.ms) cpu[p.name] = p.ms / n;
  const d = gl.getExtension('WEBGL_debug_renderer_info');
  return { total, call, gpu, cpu, size: gl.canvas.width + 'x' + gl.canvas.height, renderer: gl.getParameter(d ? d.UNMASKED_RENDERER_WEBGL : gl.RENDERER) };
}`;
export async function openPose(base, pose, { w, h, s }, extra = '', before = '') {
  const page = await openPage(`${base}/?pose=${pose}&hud=0&seed=1&t=2${extra ? '&' + extra : ''}`, { width: w, height: h, scale: s, before });
  for (let i = 0, title = ''; !/^ready/.test(title); i++) {
    title = await page.evaluate('document.title');
    if (/^error/.test(title) || i > 600) { const e = page.errors[0]; await page.close(); throw new Error(title + ' ' + (e || 'timed out')); }
    await page.sleep(50);
  }
  return page;
}
export const parseSize = t => { const [, w, h, s] = /^(\d+)x(\d+)(?:@([\d.]+))?$/.exec(t); return { w: +w, h: +h, s: +(s || 1) }; };

// Installed before the page's own scripts: watches the stage being built and its first frames.
const WATCH = `(() => { const L = window.__load = { blocks: [], frames: [] }; let stage;
  new PerformanceObserver(l => { for (const e of l.getEntries()) L.blocks.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ type: 'longtask', buffered: true });
  let last = 0; requestAnimationFrame(function f(t) { if (last) L.frames.push([Math.round(last), Math.round(t - last)]); last = t; if (t < 9000) requestAnimationFrame(f); });
  Object.defineProperty(window, '__stage', { get: () => stage, set(s) { stage = s; const r = s.render; s.render = function (...x) { r.apply(s, x); if (L.first) return;
    const c = performance.now(); s.gl.readPixels(0, 0, 1, 1, s.gl.RGBA, s.gl.UNSIGNED_BYTE, new Uint8Array(4)); L.submitted = c; L.first = performance.now(); s.render = r; }; } }); })()`;

async function main() {
  const { values: a } = parseArgs({ options: {
    base: { type: 'string', default: 'http://localhost:8123' }, sizes: { type: 'string', default: '1512x982@2,1600x900@1' }, poses: { type: 'string', default: 'start,sweep,garden,wide' },
    progs: { type: 'string', default: '0,1' }, frames: { type: 'string', default: '120' }, extra: { type: 'string', default: '' }, load: { type: 'string', default: '1' }, json: { type: 'string' } } });
  const base = a.base.replace(/\/$/, '');
  const out = { base, extra: a.extra, load: loadavg(), rows: [], start: null };
  console.log(`${base} ${a.extra}  load average ${loadavg().map(x => x.toFixed(1)).join(' ')}`);
  let shown = false;
  for (const size of a.sizes.split(',').filter(Boolean)) for (const pose of a.poses.split(',').filter(Boolean)) for (const prog of a.progs.split(',')) {
    const page = await openPose(base, pose, parseSize(size), `prog=${prog}${a.extra ? '&' + a.extra : ''}`);
    try {
      const r = await page.evaluate(`(${MEASURE})(${+a.frames}, 30)`, 300000);
      if (/swiftshader|software|llvmpipe/i.test(r.renderer)) throw new Error('software renderer: ' + r.renderer);
      if (!shown) { shown = true; console.log(`${r.renderer}; timer query ${r.gpu ? 'available' : 'NOT available, readPixels-bounded only'}\nsize       pose    prog      ms   (p10–p90)     gpu   cpu   update by part`); }
      const s = r.total.slice().sort((x, y) => x - y), row = { size: r.size, pose, prog, ms: median(r.total), lo: s[s.length * 0.1 | 0], hi: s[s.length * 0.9 | 0], gpu: r.gpu && median(r.gpu), cpu: r.call.reduce((x, y) => x + y, 0) / r.call.length, parts: r.cpu };
      out.rows.push(row);
      console.log(`${row.size.padEnd(10)} ${pose.padEnd(8)}${prog.padEnd(5)}${f(row.ms).padStart(7)}  (${f(row.lo)}–${f(row.hi)})`.padEnd(48) + `${f(row.gpu).padStart(5)} ${f(row.cpu).padStart(5)}   ` + Object.entries(r.cpu).filter(e => e[1] >= 0.02).map(e => `${e[0]} ${f(e[1], 2)}`).join('  '));
    } finally { await page.close(); }
  }
  for (let i = 0; i < +a.load; i++) {
    const page = await openPage(`${base}/?run${a.extra ? '&' + a.extra : ''}`, { width: 1512, height: 982, scale: 2, before: WATCH });
    try {
      await page.sleep(6000);
      const L = await page.evaluate('window.__load'), blocks = L.blocks.filter(b => b[1] > 50);
      (out.start ||= []).push(L);
      console.log(`load: first frame submitted ${f(L.submitted, 0)} ms, finished ${f(L.first, 0)} ms; longest block ${Math.max(0, ...blocks.map(b => b[1]))} ms; longest frame gap ${Math.max(...L.frames.map(x => x[1]))} ms; blocks over 50 ms [at, length]: ${JSON.stringify(blocks)}${page.errors.length ? ' ERRORS ' + page.errors[0] : ''}`);
    } finally { await page.close(); }
  }
  if (a.json) writeFileSync(a.json, JSON.stringify(out, null, 1));
}
if (process.argv[1].endsWith('bench.mjs')) main().catch(e => { console.error(e); process.exit(1); });
