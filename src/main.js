// Entry point: the loop, the wiring, the test hooks, and pose mode (?pose=…, see parts/README.md).
import * as sim from './sim.js';
import * as layout from './layout.js';
import { LEVEL, level, store, saved, TOWER, TOWER_TOP } from './levels.js';
import { writeSave, clearSave, mergeSave } from './save.js';
import { look } from './look.js';
import { initInput, arrowLook } from './input.js';
import { initHud } from './hud.js';
import { createStage } from './gfx/stage.js';
import { strike } from './poses.js';
import { createAudio } from './audio/engine.js';
import { LADDER, fromUrl } from './gfx/quality.js';
import { createGovernor } from './gfx/governor.js';
import { camFeel } from './camfeel.js';

const q = new URLSearchParams(location.search), poseName = q.get('pose');
const num = key => (q.has(key) && q.get(key) !== '' && Number.isFinite(+q.get(key)) ? +q.get(key) : undefined);
const canvas = document.getElementById('c'), startEl = document.getElementById('start');
const { view } = sim;
const eyes = () => { const p = view.player; return { x: p.x, y: p.y, z: p.eye + p.z, yaw: p.yaw, pitch: p.pitch }; };
const nextFrame = () => new Promise(requestAnimationFrame);

// The eye-height slider in the menu: a setting, not part of the save (the Reset button leaves it alone). Each game keeps its own.
{
  const KEY = 'sweep.eye' + (TOWER ? '.tower' : ''), usual = layout.player.eye, slide = document.getElementById('eyeSlide'), numEl = document.getElementById('eyeNum');
  const get = () => { try { const v = +localStorage.getItem(KEY); return v >= 40 && v <= 180 ? v : usual; } catch { return usual; } };
  const put = (v, keep) => { layout.player.eye = v; slide.value = v; numEl.textContent = v + ' cm'; if (keep) try { if (v === usual) localStorage.removeItem(KEY); else localStorage.setItem(KEY, v); } catch { /* nowhere to keep it */ } };
  put(poseName ? usual : get(), false);
  slide.addEventListener('input', () => put(+slide.value, true));
  document.getElementById('eyeReset').addEventListener('click', () => put(usual, true));
}

window.__set = sim.set;
window.__bench = sim.bench;
window.__state = () => ({ ...sim.set({}), level: LEVEL, tool: view.tool, blowing: +view.blowing.toFixed(2), vac: { load: view.vac.load, capacity: view.vac.capacity, full: view.vac.full, sucking: +view.vac.sucking.toFixed(2), firing: +view.vac.firing.toFixed(2), shots: view.vac.shots, air: view.vac.air.n }, jet: { owned: view.jet.owned, on: view.jet.on, fuel: +view.jet.fuel.toFixed(2), height: Math.round(view.jet.height) }, won: sim.economy.won, gate: sim.atGate(), ghost: view.ghost && { ...view.ghost },
  burrows: view.helpers.n, nosed: sim.helperBanked(), helpers: Array.from({ length: view.helpers.n }, (_, h) => ({ x: Math.round(view.helpers.X[h]), y: Math.round(view.helpers.Y[h]), state: view.helpers.state[h], held: view.helpers.held[h] })) });

const hud = initHud({ continuing: !!saved });
if (q.get('hud') === '0') hud.hideAll();
if (num('seed') !== undefined) sim.seedRandom(num('seed'));
// For pictures and tests (the pyramid): &station=K opens that station's menu as soon as the page is up, on the tab &tab=… names.
const openAsked = open => { if (!TOWER || num('station') === undefined) return; if (q.get('tab')) hud.stationTab(q.get('tab')); open(true, num('station')); };

poseName === null ? play() : pose();

async function play() {
  document.title = `Sweep — ${level.name}`;
  if (saved) sim.restore({ ...saved, place: saved.levels[LEVEL] }); else sim.spawn();
  const reached = TOWER ? 1 : Math.max(level.side ? 1 : LEVEL, saved ? saved.reached : 1), further = reached >= 2; sim.sellBlower(further); sim.sellHelpers(further); sim.sellVac(reached >= 3); sim.sellJet(reached >= 3);      // the shops grow with the second level, and the third
  const audio = createAudio(), keep = saving();
  const input = initInput(canvas, startEl, audio, {
    menu(show, station) { if (TOWER) hud.station(show, station); else hud.menu(show); }, pick(i) { hud.stationPick(i); }, type(code) { return hud.stationType(code); },
    used() {},
    travel(back) { const g = sim.atGate(); if (!g) return; if (back) { if (g.back || g.to < LEVEL) audio.leave(() => keep.leaveFor(g.back || g.to)); } else if (g.open) audio.leave(() => keep.leaveFor(g.to)); },
    wiping(on) { audio.hold(on); hud.note(on ? 'keep holding R to wipe the save and start over' : '', on ? 5 : 0); },
    wipe() { if (keep.wipe()) hud.note('save wiped: starting over', 4); },
  });
  {                                        // the reset button, top right: held for two seconds it wipes the save, as holding R does
    const el = document.getElementById('reset'), HOLD = 2000; let timer = 0;
    const stop = () => { if (!timer) return; clearTimeout(timer); timer = 0; el.classList.remove('held'); audio.hold(false); };
    el.addEventListener('pointerdown', e => { if (e.button || timer) return; e.preventDefault(); el.classList.add('held'); audio.hold(true); timer = setTimeout(() => { stop(); if (keep.wipe()) hud.note('everything reset: starting over', 4); }, HOLD); });
    for (const type of ['pointerup', 'pointerleave', 'pointercancel']) el.addEventListener(type, stop);
    el.addEventListener('click', e => e.stopPropagation()); el.addEventListener('keydown', e => e.preventDefault());
  }
  openAsked(input.setMenu); hud.onMenuClose = () => input.setMenu(false); hud.onMenuOpen = () => input.setMenu(true);
  // Picture quality: fixed by the URL, or chosen by the governor, starting from the rung this tab last settled on.
  const fixed = fromUrl(location.search), RUNG = 'sweep.rung';
  const remembered = () => { try { return +sessionStorage.getItem(RUNG) || 0; } catch { return 0; } };
  const governor = window.__governor = fixed ? null : createGovernor(LADDER.map(r => r.cost), remembered());
  let quality = fixed || LADDER[governor.rung];
  const stage = window.__stage = await createStage(canvas, { look, layout, quality, timing: !fixed });
  function govern(interval) {
    const rung = governor.frame(interval, stage.gpuMs);
    if (LADDER[rung] === quality) return;
    quality = LADDER[rung]; stage.setQuality(quality); stage.clearTiming();
    try { sessionStorage.setItem(RUNG, rung); } catch { /* storage switched off */ }
  }
  window.addEventListener('resize', () => { stage.resize(); if (governor) governor.pause(); });
  document.addEventListener('visibilitychange', () => { if (governor) governor.pause(); });
  const describe = () => `${governor ? `rung ${governor.rung} ` : ''}${quality.name}${stage.gpuMs === null ? '' : `, GPU ${stage.gpuMs.toFixed(1)} ms`}`;
  let last = performance.now(), acc = 0, fpsAvg = 60, physAvg = 0, tick = 0;
  // While the start or pause screen is up nothing moves (&run in the address keeps it going, for tests that drive the page without the mouse).
  const RUN = /[?&]run\b/.test(location.search), frozen = () => !RUN && !startEl.classList.contains('hidden');
  requestAnimationFrame(function frame(t) {
    requestAnimationFrame(frame);
    if (governor) govern(t - last);
    const ft = frozen() ? 0 : Math.max(0, Math.min(0.05, (t - last) / 1000)); last = t; acc += ft;
    arrowLook(ft);
    let n = Math.floor(acc / sim.DT);
    if (n > 4) { n = 4; acc = 0; } else acc -= n * sim.DT;
    const t0 = performance.now();
    for (let s = 0; s < n; s++) sim.step(n - s);
    if (ft > 0) { sim.collect(ft); sim.updatePlants(ft); sim.updateGround(ft); }
    physAvg += (performance.now() - t0 - physAvg) * 0.05;
    if (ft > 0) fpsAvg += (1 / ft - fpsAvg) * 0.05;
    if (ft > 0) { sim.updateFalling(ft); sim.easeVisuals(); sim.setTime(t / 1000); }
    audio.update(view, sim.economy, ft);
    stage.render(view, camFeel(eyes(), view, sim.economy, ft), ft);
    keep.tick(t); if (view.ghost) hud.drawToast(); hud.drawFuel(); hud.drawUse(); hud.drawAir();
    if (++tick % 12 === 0) { sim.checkCleared(); hud.update({ fps: fpsAvg.toFixed(0), phys: physAvg.toFixed(2), quality: describe() }); }
  });
}

// Keeps the save up to date: at most every SAVE_EVERY ms while playing, and once more when the page goes away.
function saving() {
  const SAVE_EVERY = 2000;
  let old = saved, seen = sim.changeCount(), last = -SAVE_EVERY, over = false;
  const write = goTo => { if (over) return; old = mergeSave(old, LEVEL, sim.snapshot(), !!level.side); if (goTo && !level.side) { old.level = goTo; old.reached = Math.max(old.reached, goTo); } writeSave(store, old); };
  const load = change => { over = true; const u = new URL(location.href); u.searchParams.delete('level'); if (TOWER) u.searchParams.set('tower', ''); change(u.searchParams); location.replace(u); };
  window.addEventListener('pagehide', () => write());
  return {
    tick(t) { const n = sim.changeCount(); if (n !== seen && t - last >= SAVE_EVERY) { seen = n; last = t; write(); } },
    leaveFor(to) { write(to); load(p => { if (p.has('fresh')) p.set('fresh', '2'); }); },
    wipe() {                               // true: started over right here; false: the first level has to be loaded
      clearSave(store); old = null;
      if (LEVEL !== (TOWER ? TOWER_TOP : 1)) { load(p => { if (p.has('fresh')) p.set('fresh', '1'); }); return false; }
      sim.restart(); sim.sellBlower(false); sim.sellHelpers(false); sim.sellVac(false); sim.sellJet(false); seen = sim.changeCount(); return true;
    },
  };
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
    if (TOWER) {                             // also in a pose, which has no save to spoil: &own=pulse,gust,gustTime:3 (levels), &uranium=N, &coins=N, &gust=S (s of air left), &blow (its key is down)
      const o = q.get('own') ? { lvl: Object.fromEntries(q.get('own').split(',').map(s => s.split(':')).map(([k, n]) => [k, +(n ?? 1)])) } : {};
      for (const [k, to] of [['uranium', 'uranium'], ['coins', 'coins'], ['gust', 'gustLeft']]) if (num(k) !== undefined) o[to] = num(k);
      if (Object.keys(o).length) sim.set(o); if (q.has('blow')) { sim.set({ gust: true }); sim.step(1); sim.snapVisuals(); }
    }
    openAsked(hud.station); hud.update({ fps: '–', phys: '–', quality: '–' });
    const stage = window.__stage = await createStage(canvas, { look, layout, quality: fromUrl(location.search) || LADDER[0], strict: true });
    const draw = () => { stage.resize(); stage.render(view, camera || eyes(), 0); };
    window.__draw = draw; window.addEventListener('resize', draw);
    await nextFrame(); draw(); await nextFrame(); draw(); await nextFrame();
    const e = stage.gl.getError(); if (e) console.error(`GL error ${e} after the frame`);
  } catch (e) { console.error(e); }
  document.title = first === null ? 'ready' : `error: ${first}`;
}
