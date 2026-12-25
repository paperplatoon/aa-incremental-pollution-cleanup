// Named, frozen moments of the game, for screenshots. Each one stages the sim through its public API and may return a camera
// { x, y, z, yaw, pitch, fov? } (radians; fov in vertical degrees) to use instead of the player's eyes.
import * as sim from './sim.js';
import { world, collector, player, gate, TOOL } from './layout.js';
import { LEVEL } from './levels.js';

const { W, H } = world, rad = d => d * Math.PI / 180, S = player.start;
const release = () => sim.set({ acting: false, keys: [] });

export const POSES = {
  start() {},
  sweep() {                              // broom down, a heap being pushed across the middle
    sim.herd(22, 625, H / 2, 24);
    sim.set({ x: 480, y: H / 2, yaw: 0, pitch: -0.62, acting: true, keys: ['KeyW'] });
    sim.advance(0.7);
  },
  flick() {                              // the same heap, 0.08 s after letting go
    POSES.sweep(); release();
    for (let k = Math.round(0.08 / sim.DT); k > 0; k--) sim.step(1);
  },
  collector() {                          // 250 cm away, litter queueing at the intake
    sim.herd(68, collector.x - 78, collector.y, 45);
    sim.set({ x: collector.x - 250, y: collector.y, yaw: 0, pitch: -0.5 });
    sim.advance(1.1);
  },
  half() {                               // the left half of the clearing done and regrown, the right half untouched
    const ys = Array.from(sim.view.Y.subarray(0, sim.view.N)).sort((a, b) => a - b), middle = ys[ys.length >> 1];
    sim.collectWhere((x, y) => y > middle); sim.settleGround(); sim.setProg(0.5);
  },
  garden() {                             // mid-game: some of everything planted, part cleaned
    sim.collectWhere((x, y) => x < 700); 
    sim.set({ plants: [[420, 560, 0, 1], [470, 640, 0, 0.6], [330, 380, 0, 1], [600, 380, 1, 1], [900, 640, 1, 0.5], [520, 820, 1, 0.1], [760, 300, 2, 1], [1040, 700, 2, 0.5], [560, 700, 2, 0.15], [300, 220, 2, 0.02]] });
    sim.settleGround(); sim.setProg(0.45);
    sim.set({ x: 480, y: 520, yaw: 0.15, pitch: -0.3 });
  },
  restored() { sim.collectWhere(() => true); sim.settleGround(); sim.forceRestoration(1); },
  // Slightly off-centre: the straight-back view is blocked by tree crowns.
  wide() { return LEVEL === 1 ? { x: -240, y: 700, z: 600, yaw: 0, pitch: rad(-34) } : LEVEL === 4 ? { x: -640, y: H / 2 + 120, z: 1100, yaw: 0, pitch: rad(-33) } : { x: -480, y: H / 2 + 120, z: 900, yaw: 0, pitch: rad(-34) }; },
  gate() { sim.set({ x: 175, y: gate.y, yaw: Math.PI, pitch: -0.2 }); },                 // turned round, facing the way out
  creek() { return { x: W * 0.02, y: H * 0.02, z: 330, yaw: rad(38), pitch: rad(-22) }; },  // along the diagonal, from the corner
  far() { sim.set({ x: W - 260, y: H - 240, yaw: rad(-142), pitch: -0.3 }); },           // the whole field from its far corner, looking back
  helpers() {                            // the hedgehogs at work, burrows round the collector
    const { x, y } = collector;
    sim.set({ x: x - 620, y: y - 60, burrows: [[x - 330, y + 170], [x - 270, y - 230], [x + 40, y + 330]] });
    sim.advance(9); sim.set({ yaw: 0.04, pitch: -0.24 });
  },
  burrow: () => hedgehog(0, 0.2, 38, 110, 58),                                            // one of them close up: asleep on its doorstep,
  walking: () => hedgehog(1, 1.2, 60, 72, 42),                                           // on its way to a piece,
  pushing: () => hedgehog(2, 1.5, 72, 78, 44),                                           // nosing three along,
  blow() {                               // the leaf blower on a heap, half a second in
    sim.set({ lvl: { blower: 1 }, tool: TOOL.BLOWER, x: 480, y: H / 2, yaw: 0, pitch: -0.45 });
    sim.herd(40, 700, H / 2, 40); sim.set({ acting: true }); sim.advance(0.5);
  },
  fly() {                                // the jetpack: three seconds of thrust from the start, heading for the collector
    sim.set({ lvl: { jet: 1, jetFuel: 3 }, fuel: 8, keys: ['KeyW'], thrust: true, pitch: -0.5 }); sim.advance(3);
  },
  hover() { sim.set({ lvl: { jet: 1 }, x: W / 2, y: H / 2, z: 120, fuel: 4, thrust: true, pitch: -1.1 }); sim.herd(40, W / 2, H / 2, 50); sim.advance(0.5); },      // low over a heap: the jets blow it apart
  vac() { vacuum([0, 2, 4]); },                                                          // the vacuum pack in hand: quiet, a few pieces in it,
  suck() { vacuum([0, 2, 4, 1]); sim.herd(26, 640, H / 2, 60); sim.set({ acting: true }); sim.advance(0.75); },      // sucking at a heap,
  full() { vacuum([0, 2, 4, 1, 3, 0, 2, 4, 1, 2, 4, 0]); sim.herd(20, 640, H / 2, 60); sim.set({ acting: true }); sim.advance(0.4); },     // trigger held, no room left,
  shoot() {                              // and firing at the collector
    vacuum([0, 2, 4, 1, 3, 0, 2, 4, 1, 2, 4, 0]); sim.set({ x: collector.x - 400, y: collector.y }); sim.set({ firing: true }); sim.advance(0.78);
  },
};

function vacuum(pack) { sim.set({ lvl: { vac: 1 }, tool: sim.VAC, pack, x: 480, y: H / 2, yaw: 0, pitch: -0.45 }); }

// Play until the only hedgehog has been in `state` for that long; a camera `away` cm from it, that many degrees off its nose.
function hedgehog(state, seconds, degrees, away, up) {
  const x = collector.x - 420, y = collector.y - 60, V = sim.view.helpers; sim.collectWhere((a, b) => Math.hypot(a - x, b - y) < 260); sim.herd(3, x - 60, y + 130, 14);
  sim.set({ x: 60, y: 60, burrows: [[x, y]] });
  for (let k = 0, held = 0; k < 3600 && held < seconds; k++) { sim.advance(1 / 60); held = V.state[0] === state ? held + 1 / 60 : 0; }
  const a = V.yaw[0] + rad(degrees), cx = V.X[0] + Math.cos(a) * away, cy = V.Y[0] + Math.sin(a) * away;
  return { x: cx, y: cy, z: up, yaw: a + Math.PI, pitch: -Math.atan2(up - 9, away), fov: 42 };
}

// Put the game into a named pose. Same name + seed → same state, every time.
export function strike(name, { seed = 1, prog } = {}) {
  if (!Object.hasOwn(POSES, name)) throw new Error(`unknown pose "${name}" (have: ${Object.keys(POSES).join(', ')})`);
  sim.seedRandom(seed); sim.restart(); sim.set({ x: S.x, y: S.y, yaw: S.yaw, pitch: S.pitch, acting: false, keys: [] });
  const camera = POSES[name]();
  if (prog !== undefined) sim.forceRestoration(prog);
  sim.snapVisuals();
  return camera;
}
