// Named, frozen moments of the game, for screenshots. Each one stages the sim through its public API and may return a camera
// { x, y, z, yaw, pitch, fov? } (radians; fov in vertical degrees) to use instead of the player's eyes.
import * as sim from './sim.js';
import { world, collector, player } from './layout.js';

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
    sim.herd(68, collector.x - 78, H / 2, 45);
    sim.set({ x: collector.x - 250, y: H / 2, yaw: 0, pitch: -0.5 });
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
  wide() { return { x: -240, y: 700, z: 600, yaw: 0, pitch: rad(-34) }; },
};

// Put the game into a named pose. Same name + seed → same state, every time.
export function strike(name, { seed = 1, prog } = {}) {
  if (!Object.hasOwn(POSES, name)) throw new Error(`unknown pose "${name}" (have: ${Object.keys(POSES).join(', ')})`);
  sim.seedRandom(seed); sim.restart(); sim.set({ x: S.x, y: S.y, yaw: S.yaw, pitch: S.pitch, acting: false, keys: [] });
  const camera = POSES[name]();
  if (prog !== undefined) sim.forceRestoration(prog);
  sim.snapVisuals();
  return camera;
}
