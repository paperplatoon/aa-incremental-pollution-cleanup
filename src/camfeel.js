// Camera feel: small offsets laid over the player's eyes. It only moves the picture; the simulation never sees any of it.
//   createCamFeel(options) → feel(camera, view, economy, dt) → camera. Call it once per rendered frame, after the simulation.
// Nothing here touches the DOM at import, so it loads in Node. Pose mode never calls it.
import { look } from './look.js';

export const FEEL = {
  amount: 1,                               // master: scales every offset; 0 switches all of it off
  bob: {
    up: 1.2, side: 0.6,                    // cm either way
    step: 116,                             // cm per footstep: one rise and fall per step, one sway per two (1.9 steps/s in the first boots)
    fullAt: 160,                           // cm/s at which the bob is at full height
    smooth: 9, settle: 5,                  // how fast the measured speed is followed; how fast the height grows and dies away (per second)
    loadUp: 0.55, loadStep: 0.7,           // × height and × step length with the broom down and fully loaded
  },
  lean: { max: 0.6, fullAt: 200 },         // degrees towards the side one is stepping to; sideways cm/s for all of it
  push: { dip: 1.5, loadAt: 0.4, smooth: 5 },   // degrees the view sinks with the broom down; view.broom.load for all of it; per second
  flick: {
    fov: 2.5, pitch: 0.45,                 // degrees wider; degrees the view nods down
    rise: 0.045, hold: 0.12, back: 0.25,   // seconds: to the peak, until it lets go (from the start), easing back
  },
  gust: { fov: 1.2, shake: 0.07, hz: 17 }, // the pyramid's gust, while it blows: degrees wider; degrees of tremble either way, × its power; tremble per second
  jump: 100,                               // cm in one frame that count as being moved, not as walking
};

// What the player owns and spends, for parts/fx.js: parts are handed only `view`, and a purchase does not show there.
export const seen = { economy: null };

const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const damp = (rate, dt) => 1 - Math.exp(-rate * dt);
const RAD = Math.PI / 180;
export function flickEnvelope(t, F = FEEL.flick) {         // 0 … 1 … 0 over the flick, t in seconds since it began
  if (!(t >= 0) || t >= F.hold + F.back) return 0;
  return t < F.hold ? sstep(0, F.rise, t) : 1 - sstep(F.hold, F.hold + F.back, t);
}
const prefersLess = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export function createCamFeel({ feel = FEEL, reduced = prefersLess } = {}) {
  let x = 0, y = 0, known = false, vf = 0, vs = 0, height = 0, phase = 0, dip = 0, thrust = 0, flickT = Infinity;
  const out = { side: 0, up: 0, pitch: 0, roll: 0, fov: 0 };       // cm, cm, radians, radians, degrees

  // The offsets for this frame, from what the player did since the last one.
  function offsets(view, dt) {
    const p = view.player, b = view.broom, B = feel.bob, k = feel.amount;
    const dx = p.x - x, dy = p.y - y, moved = Math.hypot(dx, dy), c = Math.cos(p.yaw), s = Math.sin(p.yaw);
    x = p.x; y = p.y;
    if (!known || moved > feel.jump) { known = true; vf = vs = height = dip = 0; flickT = Infinity; thrust = b.thrust; }
    else if (dt > 0) {
      vf += ((dx * c + dy * s) / dt - vf) * damp(B.smooth, dt); vs += ((dx * s - dy * c) / dt - vs) * damp(B.smooth, dt);
      const speed = p.z > 0 ? 0 : Math.hypot(vf, vs), load = b.down ? Math.min(1, Math.max(0, b.load) / feel.push.loadAt) : 0;
      dip += (load - dip) * damp(feel.push.smooth, dt);
      height += (Math.min(1, speed / B.fullAt) * (1 + (B.loadUp - 1) * dip) - height) * damp(B.settle, dt);
      phase = (phase + speed * dt / (B.step * (1 + (B.loadStep - 1) * dip))) % 2;
      flickT += dt; if (b.thrust > 0 && thrust === 0) flickT = 0;
      thrust = b.thrust;
    }
    const jab = flickEnvelope(flickT, feel.flick), g = view.gust, G = feel.gust, blow = g && G ? g.vis : 0;      // view.gust.vis is eased by the game: no clock of its own here
    const tremble = blow ? k * RAD * G.shake * blow * g.power : 0, at = blow ? (view.time || 0) * G.hz * 2 * Math.PI : 0;
    out.up = k * B.up * height * Math.sin(phase * 2 * Math.PI); out.side = k * B.side * height * Math.sin(phase * Math.PI);
    out.pitch = -k * RAD * (feel.push.dip * dip + feel.flick.pitch * jab) + tremble * Math.sin(at);
    out.roll = k * RAD * feel.lean.max * Math.max(-1, Math.min(1, vs / feel.lean.fullAt)) + tremble * 0.6 * Math.sin(at * 1.37 + 1);     // clockwise is positive
    out.fov = k * (feel.flick.fov * jab + (blow ? G.fov * blow : 0));
    return out;
  }
  function feelCamera(camera, view, economy, dt) {
    seen.economy = economy;
    if (!(feel.amount > 0) || reduced()) { known = false; return camera; }
    const o = offsets(view, dt), s = Math.sin(camera.yaw), c = Math.cos(camera.yaw);
    camera.x += s * o.side; camera.y -= c * o.side; camera.z += o.up;      // the player's right is (sin yaw, -cos yaw)
    camera.pitch += o.pitch; camera.roll = o.roll; camera.fov = (camera.fov || look.camera.fov) + o.fov;
    return camera;
  }
  feelCamera.offsets = offsets;
  return feelCamera;
}
export const camFeel = createCamFeel();
