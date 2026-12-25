// Entry point: the loop, the wiring, the test hooks, and pose mode (?pose=…, see parts/README.md).
import * as sim from './sim.js';
import * as layout from './layout.js';
import { look } from './look.js';
import { initInput, arrowLook } from './input.js';
import { initHud } from './hud.js';
import { createStage } from './gfx/stage.js';
import { strike } from './poses.js';
import { createAudio } from './audio/engine.js';

const q = new URLSearchParams(location.search), poseName = q.get('pose');
const num = key => (q.has(key) && q.get(key) !== '' && Number.isFinite(+q.get(key)) ? +q.get(key) : undefined);
const canvas = document.getElementById('c'), startEl = document.getElementById('start');
const { view } = sim;
const eyes = () => { const p = view.player; return { x: p.x, y: p.y, z: p.eye, yaw: p.yaw, pitch: p.pitch }; };
const nextFrame = () => new Promise(requestAnimationFrame);

window.__set = sim.set;
window.__bench = sim.bench;

const hud = initHud();
if (q.get('hud') === '0') hud.hideAll();
if (num('seed') !== undefined) sim.seedRandom(num('seed'));

poseName === null ? play() : pose();

async function play() {
  sim.spawn();
  const audio = createAudio();
  initInput(canvas, startEl, audio);
  const stage = window.__stage = await createStage(canvas, { look, layout, quality: q.get('q') === 'low' ? 'low' : 'high' });
  window.addEventListener('resize', stage.resize);
  let last = performance.now(), acc = 0, fpsAvg = 60, physAvg = 0, tick = 0;
  requestAnimationFrame(function frame(t) {
    requestAnimationFrame(frame);
    const ft = Math.max(0, Math.min(0.05, (t - last) / 1000)); last = t; acc += ft;
    arrowLook(ft);
    let n = Math.floor(acc / sim.DT);
    if (n > 4) { n = 4; acc = 0; } else acc -= n * sim.DT;
    const t0 = performance.now();
    for (let s = 0; s < n; s++) sim.step(n - s);
    sim.collect(ft);
    sim.updatePlants(ft);
    sim.updateGround(ft);
    physAvg += (performance.now() - t0 - physAvg) * 0.05;
    if (ft > 0) fpsAvg += (1 / ft - fpsAvg) * 0.05;
    sim.updateFalling(ft);
    sim.easeVisuals(); sim.setTime(t / 1000);
    audio.update(view, sim.economy, ft);
    stage.render(view, eyes(), ft);
    if (++tick % 12 === 0) { sim.checkCleared(); hud.update({ fps: fpsAvg.toFixed(0), phys: physAvg.toFixed(2) }); }
  });
}

// Freeze a named moment, draw it, then report through the title: "ready" or "error: …".
async function pose() {
  let first = null;
  const note = m => { if (first === null) first = String(m).split('\n')[0]; };
  const log = console.error; console.error = (...a) => { note(a.map(x => (x && x.message) || x).join(' ')); log(...a); };
  window.addEventListener('error', e => note(e.message)); window.addEventListener('unhandledrejection', e => note(e.reason && e.reason.message || e.reason));
  document.title = 'posing';
  try {
    hud.hideStart();
    let camera = strike(poseName, { seed: num('seed') ?? 1, prog: num('prog') });
    sim.setTime(num('t') ?? 2);
    if (q.has('cam')) {
      const base = camera || eyes(), v = q.get('cam').split(',').map(s => (s.trim() === '' ? NaN : +s)), or = (i, d, k = 1) => (Number.isFinite(v[i]) ? v[i] * k : d), D = Math.PI / 180;
      camera = { x: or(0, base.x), y: or(1, base.y), z: or(2, base.z), yaw: or(3, base.yaw, D), pitch: or(4, base.pitch, D), fov: or(5, base.fov) };
    }
    hud.update({ fps: '–', phys: '–' });
    const stage = window.__stage = await createStage(canvas, { look, layout, quality: q.get('q') === 'low' ? 'low' : 'high', strict: true });
    const draw = () => { stage.resize(); stage.render(view, camera || eyes(), 0); };
    window.__draw = draw; window.addEventListener('resize', draw);
    await nextFrame(); draw(); await nextFrame(); draw(); await nextFrame();
    const e = stage.gl.getError(); if (e) console.error(`GL error ${e} after the frame`);
  } catch (e) { console.error(e); }
  document.title = first === null ? 'ready' : `error: ${first}`;
}
