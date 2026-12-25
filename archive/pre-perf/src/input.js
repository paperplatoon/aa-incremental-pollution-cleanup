// Pointer lock, mouse and keyboard → the simulation's input state.
import * as sim from './sim.js';
import { TOOL } from './layout.js';

export function initInput(canvas, startEl, audio) {
  for (const type of ['click', 'keydown']) window.addEventListener(type, audio.resume, true);
  const DEV = /[?&]dev\b/.test(location.search);
  let locked = false;
  function requestLock() { const p = canvas.requestPointerLock && canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); }
  startEl.addEventListener('click', () => { startEl.classList.add('hidden'); requestLock(); });
  document.addEventListener('pointerlockchange', () => {
    locked = document.pointerLockElement === canvas;
    if (!locked) sim.letGo();
    startEl.classList.toggle('hidden', locked);
  });
  canvas.addEventListener('mousedown', e => {
    if (!locked) { requestLock(); return; }
    if (e.button === 0) sim.setActing(true); else if (e.button === 2) sim.setLift(true);
  });
  window.addEventListener('mouseup', e => { if (e.button === 0) sim.setActing(false); else if (e.button === 2) sim.setLift(false); });
  window.addEventListener('mousemove', e => { if (locked) sim.turn(-e.movementX * 0.0022, -e.movementY * 0.0022); });
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  window.addEventListener('keydown', e => {
    sim.keys[e.code] = true;
    if (e.code === 'Space') { sim.setActing(true); e.preventDefault(); }
    else if (/^Digit[1-6]$/.test(e.code)) sim.buy(+e.code[5] - 1);
    else if (/^Digit[7-9]$/.test(e.code)) sim.plant(+e.code[5] - 7);
    else if (e.code === 'Enter') sim.nextMess();
    else if (e.code === 'KeyB' && DEV) sim.setTool(sim.view.tool === TOOL.BROOM ? TOOL.BLOWER : TOOL.BROOM);
    else if (e.code === 'KeyR') sim.restart();
    else if (e.code === 'KeyM' && !e.repeat) audio.setMuted(!audio.muted);
    else if (e.code.startsWith('Arrow')) e.preventDefault();
  });
  window.addEventListener('keyup', e => { sim.keys[e.code] = false; if (e.code === 'Space') sim.setActing(false); });
  window.addEventListener('blur', () => { for (const k in sim.keys) sim.keys[k] = false; sim.letGo(); });
}
export function arrowLook(dt) {          // arrow keys turn the head
  const k = sim.keys;
  sim.turn(((k.ArrowLeft ? 1 : 0) - (k.ArrowRight ? 1 : 0)) * 2.2 * dt, ((k.ArrowUp ? 1 : 0) - (k.ArrowDown ? 1 : 0)) * 1.4 * dt);
}
