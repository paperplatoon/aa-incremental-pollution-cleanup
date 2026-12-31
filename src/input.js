// Pointer lock, mouse and keyboard → the simulation's input state.
import * as sim from './sim.js';
import { TOOL } from './layout.js';
import { createLookGuard } from './lookguard.js';

const WIPE_HOLD = 1500, WHEEL_REST = 250;  // ms: how long R is held to start over; pause between two tool swaps on the wheel
const BLOWER_KEYS = { Digit0: 'blower', Minus: 'blowPower', Equal: 'blowReach' };
const VAC_KEYS = { Semicolon: 'vac', Comma: 'vacCap', Period: 'vacPull', Slash: 'vacReach' };
const JET_KEYS = { KeyJ: 'jet', KeyK: 'jetFuel', KeyL: 'jetThrust' };       // Shift flies: sim.step reads the key itself
const HELPER_KEYS = { BracketRight: 'nosing', Backslash: 'paws', Quote: 'roam' };     // BracketLeft: a burrow, held like the plant keys

// on: { menu(show, station), pick(i), type(code) (true: the open menu took that key), used(), travel(back), wiping(true | false), wipe() }
export function initInput(canvas, startEl, audio, on) {
  for (const type of ['click', 'keydown']) window.addEventListener(type, audio.resume, true);
  const DEV = /[?&]dev\b/.test(location.search);
  let locked = false, wipeTimer = 0, wheelAt = 0, menu = false, station = -1;
  const T = sim.economy.tower;             // the pyramid: no menu and no buying by key; things are bought where they stand
  // Looking around. Every movement goes through the guard (lookguard.js), which throws away the jumps a browser can make up.
  // Off the Mac the mouse is asked for raw, without the system's pointer speed-up: that is the path those jumps come from on Windows.
  const guard = createLookGuard(), SENS_KEY = 'sweep.sens', RAW = !/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  let sens = 1, raw = RAW;
  { const el = document.getElementById('sensSlide'), numEl = document.getElementById('sensNum');
    const put = (v, keep) => { sens = v; el.value = v; numEl.textContent = v.toFixed(1) + '×'; if (keep) try { if (v === 1) localStorage.removeItem(SENS_KEY); else localStorage.setItem(SENS_KEY, v); } catch { /* nowhere to keep it */ } };
    let was = 1; try { const v = +localStorage.getItem(SENS_KEY); if (v >= 0.2 && v <= 3) was = v; } catch { /* storage switched off */ }
    put(was, false); el.addEventListener('input', () => put(+el.value, true)); document.getElementById('sensReset').addEventListener('click', () => put(1, true)); }
  function requestLock() {
    if (!canvas.requestPointerLock) return;
    const plain = () => { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); };
    if (!raw) return plain();
    let p; try { p = canvas.requestPointerLock({ unadjustedMovement: true }); } catch { raw = false; return plain(); }
    if (p && p.catch) p.catch(e => { if (e && e.name === 'NotSupportedError') { raw = false; plain(); } });      // this browser has no raw mouse: the usual one, still guarded
  }
  const LOG = /[?&]mouselog\b/.test(location.search); let logEl = null;       // &mouselog in the address: a small count of what the guard threw away
  if (LOG) { logEl = document.createElement('div'); logEl.style.cssText = 'position:fixed;left:8px;top:8px;z-index:9;font:12px monospace;color:#fff;background:#000a;padding:4px 8px;border-radius:6px;pointer-events:none'; document.body.appendChild(logEl); }
  guard.stats.raw = raw; window.__look = guard.stats;
  function stopWiping() { if (!wipeTimer) return; clearTimeout(wipeTimer); wipeTimer = 0; on.wiping(false); }
  startEl.addEventListener('click', e => { if (e.target.closest('.own')) return;       // the controls and settings on the pause screen are not "click to go on"
    startEl.classList.add('hidden'); requestLock(); });
  // The upgrades menu: the mouse is free while it is open, and the game goes on behind it.
  // In the pyramid the menu is an upgrade station's: opened by a click on the station or E beside it.
  function setMenu(show, at = -1) {
    if (show === menu) return; menu = show; station = show ? at : -1; on.menu(show, at);
    for (const k in sim.keys) sim.keys[k] = false; sim.letGo();
    if (show) { startEl.classList.add('hidden'); if (document.pointerLockElement) document.exitPointerLock(); }
    else { startEl.classList.remove('hidden'); requestLock(); }       // the start screen goes away again as soon as the mouse is caught
  }
  document.addEventListener('pointerlockchange', () => {
    locked = document.pointerLockElement === canvas; guard.reset(); guard.stats.raw = raw;
    if (!locked) { for (const k in sim.keys) sim.keys[k] = false; sim.letGo(); }       // a key let go while the mouse is free is never heard of
    startEl.classList.toggle('hidden', locked || menu); if (locked) { startEl.classList.add('paused'); document.getElementById('go').textContent = 'Click to go on'; }      // from now on it is the pause screen
  });
  canvas.addEventListener('mousedown', e => {
    if (!locked) { requestLock(); return; }
    if (e.button === 0) { sim.setActing(true, true); const s = sim.takeStation(); if (s >= 0) setMenu(true, s); } else if (e.button === 2 && T) sim.firePulse(); else if (e.button === 2) { sim.setLift(true); sim.toggleFiring(); }      // the right button empties the vacuum, like F
  });
  window.addEventListener('mouseup', e => { if (e.button === 0) sim.setActing(false); else if (e.button === 2) sim.setLift(false); });
  window.addEventListener('mousemove', e => {
    if (!locked) return;
    const d = guard.move(e.movementX, e.movementY, e.timeStamp);
    if (d) sim.turn(-d[0] * 0.0022 * sens, -d[1] * 0.0022 * sens);
    if (logEl) { const s = guard.stats; logEl.textContent = `mouse ${s.raw ? 'raw' : 'usual'} · ${s.seen} seen · ${s.dropped} thrown away · biggest ${s.biggest}px`; }
  });
  window.addEventListener('wheel', e => {
    if (!locked || !e.deltaY) return;
    if (e.timeStamp - wheelAt > WHEEL_REST) sim.swapTool(e.deltaY > 0 ? 1 : -1);
    wheelAt = e.timeStamp;                 // one swap per spin, however long it runs on
  }, { passive: true });
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  window.addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey) return;    // the browser's own shortcuts
    if (e.code === 'Tab') { e.preventDefault(); if (!e.repeat) { if (!T) setMenu(!menu); else if (menu) on.type(e.code); } return; }      // in the pyramid: the open menu's other tab
    if (menu) {                            // only the menu's own keys
      if (T && !(e.repeat && e.code !== 'Backspace') && on.type(e.code)) { e.preventDefault(); return; }      // a locker's keypad, or the arrows between two tabs (Enter must not press the button in focus as well)
      if (e.code === 'Escape' || T && e.code === 'KeyE' && !e.repeat) setMenu(false); else if (T ? /^Digit[1-9]$/.test(e.code) : /^Digit[1-6]$/.test(e.code)) { if (T) on.pick(+e.code[5] - 1); else sim.buy(+e.code[5] - 1); }      // the pyramid's biggest menu has nine cards
      return;
    }
    sim.keys[e.code] = true;
    if (e.code === 'Space') { sim.setActing(true); e.preventDefault(); }
    else if (/^Digit[1-6]$/.test(e.code)) { if (!T) sim.buy(+e.code[5] - 1); }
    else if (/^Digit[7-9]$/.test(e.code)) { if (!e.repeat) sim.setGhost(+e.code[5] - 7); }      // planted when the key is let go
    else if (BLOWER_KEYS[e.code]) { if (!e.repeat) sim.buyBlower(BLOWER_KEYS[e.code]); }
    else if (VAC_KEYS[e.code]) { e.preventDefault(); if (!e.repeat) sim.buyVac(VAC_KEYS[e.code]); }               // / is a search key too
    else if (JET_KEYS[e.code]) { if (!e.repeat) sim.buyJet(JET_KEYS[e.code]); }
    else if (e.code === 'KeyF') { if (!e.repeat) { if (T) sim.firePulse(); else sim.toggleFiring(); } }
    else if (e.code === 'KeyC') { if (!e.repeat && T) sim.throwHole(); }
    else if (e.code === 'BracketLeft') { if (!e.repeat) sim.setGhost(sim.BURROW); }
    else if (HELPER_KEYS[e.code]) { e.preventDefault(); if (!e.repeat) sim.buyHelper(HELPER_KEYS[e.code]); }      // ' is a search key in some browsers
    else if (e.code === 'KeyQ') { if (!e.repeat) sim.swapTool(); }
    else if (e.code === 'KeyG') { if (!e.repeat) on.travel(false); }
    else if (e.code === 'KeyE') { if (!e.repeat) { const s = sim.stationAt(); if (s >= 0) setMenu(true, s); else on.used(sim.useCollector()); } }
    else if (e.code === 'KeyB' && sim.atGate()) { if (!e.repeat) on.travel(true); }
    else if (e.code === 'Enter') sim.nextMess();
    else if (e.code === 'KeyB' && DEV) sim.setTool(sim.view.tool === TOOL.BROOM ? TOOL.BLOWER : TOOL.BROOM);
    else if (e.code === 'KeyR') { if (!e.repeat && !wipeTimer) { on.wiping(true); wipeTimer = setTimeout(() => { wipeTimer = 0; on.wipe(); }, WIPE_HOLD); } }
    else if (e.code === 'KeyM' && !e.repeat) audio.setMuted(!audio.muted);
    else if (e.code === 'KeyN' && !e.repeat) audio.setMusic(!audio.music);
    else if (e.code.startsWith('Arrow')) e.preventDefault();
  });
  window.addEventListener('keyup', e => {
    sim.keys[e.code] = false;
    if (e.code === 'Space') sim.setActing(false);
    else if (/^Digit[7-9]$/.test(e.code)) sim.dropGhost(+e.code[5] - 7);
    else if (e.code === 'BracketLeft') sim.dropGhost(sim.BURROW);
    else if (e.code === 'KeyR') stopWiping();
  });
  window.addEventListener('blur', () => { guard.reset(); for (const k in sim.keys) sim.keys[k] = false; sim.letGo(); stopWiping(); });
  return { setMenu };
}
export function arrowLook(dt) {          // arrow keys turn the head
  const k = sim.keys;
  sim.turn(((k.ArrowLeft ? 1 : 0) - (k.ArrowRight ? 1 : 0)) * 2.2 * dt, ((k.ArrowUp ? 1 : 0) - (k.ArrowDown ? 1 : 0)) * 1.4 * dt);
}
