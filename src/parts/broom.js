// The tool in the player's hands: a push-broom with bending bristles, the gloves that hold it, and the dust it raises.
// (Or the cordless leaf blower and its jet of air; and a body, drawn in the shadow pass only, so that the arms' shadow belongs to
// somebody.) `?demoTool=blower&demoBlow=1` puts the blower in hand, running, whatever the game says;
// `?demoTool=vac` the vacuum pack's nozzle, with `&demoSuck=1` or `&demoFire=1` and `&demoLoad=0.5`. Everything is posed from view.player and view.broom each frame; geometry is built once.
import { srgb } from '../look.js';
import { player } from '../layout.js';
import { level } from '../levels.js';
const eyeLow = () => player.eye / 160;     // (it can change while playing: the height slider) where the eyes are lower than a standing adult's, the elbows and shoulders come down with them

const ART = {
  // ───────────── Head block (cm). Replaces layout.broom.block / bristles, which described the old grey boxes ─────────────
  block: {
    depth: 7, height: 6, dome: 0.55,           // front-to-back, tall, how much the top bulges
    round: 1.1, overhang: 0.5,                 // edge radius; how far the wood runs past the bristles at each end
    bandDrop: 2.3, bandTop: 1.35, bandEnd: 1.5, // teal enamel: how far it comes down the sides / in over the top / in from the ends
    screwAt: 8, screwR: 0.95,                  // the two brass screws, either side of the socket
    bossR: 3.1,                                // turned dome the handle plugs into
  },
  // ───────────── Bristles ─────────────
  bristle: {
    length: 9, spacing: 2.15, rows: 3, maxTufts: 330, // cm; cm between tufts along the head; hard cap (keeps the widest head under 30k triangles)
    rootRow: 2.15, tipRow: 3.7,                // row offset from the middle at the block / at the ground (the splay)
    radius: [0.92, 1.32],                      // tuft radius at root / tip
    endSplay: 1.3,                             // how far the outermost tufts lean outward, cm
    worn: 0.13, wornShare: 0.16,               // worst shortening of a worn tuft (fraction), share of tufts that are worn
    shadowSkip: 5,                             // cm towards the sun before the shadow test, so tufts do not black each other out
    jitter: 0.16,                              // per-tuft variation of the bend, radians
  },
  // ───────────── Bend of the bristles, radians at the tip. + trails back towards the player ─────────────
  bend: {
    rest: 0.10, load: 0.62, speed: 0.38, speedRef: 220, // standing on the ground; at full load; at speedRef cm/s
    max: 1.15, flick: -0.75,                   // limit; during the jab they snap forward to this
    spring: 420, damp: 13,                     // stiffness and damping (1/s²,1/s): low damping = more wobble
    side: 0.010, squash: 0.35,                 // sideways drag (cm per cm/s); extra bend when the head lands hard
  },
  // ───────────── Handle (cm) ─────────────
  handle: { length: 160, radius: 1.55, collar: 8.5, back: 0.6, seat: 14.2 }, // seat: height of the joint in the head
  // ───────────── Where the hands and arms are. fwd / right of the player's feet, z up (cm) ─────────────
  hold: {
    carry: [4, 1, 0],                          // added to layout's grip while the broom is carried
    follow: [0.50, 0, -0.13],                  // grip travel per cm of flick
    gapDown: 44, gapCarry: 40,                 // between the two hands: pushing / carrying
    topPast: 6,                                // the top hand sits this far beyond layout's grip point
    endGap: 9,                                 // the top hand never gets closer than this to the handle's end
    lower: { elbow: [4, -10, 92], shoulder: [-38, -20, 140], side: -1 },   // left arm
    upper: { elbow: [-14, 38, 96], shoulder: [-40, 24, 140], side: 1 },    // right arm
    elbowFollow: 0.6,                          // share of the grip's travel the elbows make
  },
  sleeve: { radius: 4.5, roll: 5.3, start: 12.6, upper: 6.2 }, // arm, rolled hem, where it starts from the pole, at the shoulder
  wornAt: [78, 124],                           // dark hand-worn patches, cm up the handle
  weave: 2.6,                                  // canvas threads per cm on the gloves
  gloveCell: 0.72,                             // cm; size of the grid the gloves are modelled on (smaller = more triangles)
  // ───────────── Motion ─────────────
  pose: {
    carryTilt: 0.98, carryYaw: 0.07, carryRoll: 0.12, // carried: bristles tip forward by this (rad); slight turn; one end hangs lower
    carryUp: 16,                               // carried this much higher than layout.broom.liftHeight, cm
    downTime: 0.09, upTime: 0.24, overshoot: 0.9, // seconds of the down-stroke and of the lift; how far the lift swings past its end (back-ease strength)
    flickTilt: 0.16, loadTilt: -0.07,          // same, during the jab / pushing hard
    bob: 2.0, bobHz: 1.9, bobRoll: 0.045, walkRef: 120, // walking: cm, steps per second, radians, full bob at this cm/s
    swayWalk: 2.2, swayYaw: 0.030,             // walking: the carried head swings side to side, cm and radians
    breathe: 0.45, breatheHz: 0.23,            // standing still
    shimmy: 0.75, shimmyYaw: 0.016, shimmyHz: 3.4,     // pushing: side to side, at full load
    squash: 1.1, squashSpring: 520, squashDamp: 17, squashKick: 34, landAt: 0.3, // landing: max dip cm, spring, kick cm/s, at this lift
    stillSpeed: 110,                           // cm/s the head is assumed to move at in a frozen frame when it is down
  },
  // ───────────── The player's body: a shadow, never drawn. x forward, y left of the eye, z up (cm) ─────────────
  body: {
    // outline from the hips to the crown: [z, x, half-depth, half-width]
    trunk: [[74, -21, 0.1, 0.1], [76, -21, 9, 14], [86, -21, 11.5, 16.5], [100, -22, 10.5, 15], [116, -24, 11.5, 18], [130, -26, 12, 21], [139, -26, 10, 20], [145, -24, 7, 12], [149, -20, 5.8, 6.4],
      [153, -17, 7.5, 7], [160, -15, 9.8, 8.4], [167, -15, 9.2, 7.9], [172, -16, 6, 5.2], [174, -16, 0.1, 0.1]],
    leg: [[-1, 0, 0.1, 0.1], [0, 4, 11, 4.6], [5, 3, 10, 4.6], [9, 0, 5.6, 4.8], [28, -1, 6.4, 6], [48, 0, 6.6, 6.6], [66, 0, 8.4, 8], [84, 0, 8.8, 8.4], [88, 0, 0.1, 0.1]],   // the same, sole to hip; x from the hip joint
    hip: [-21, 8.5, 84],                       // where the legs hang from: x, half the distance between them, z
    stride: 17, step: 5, sway: 1.6,            // walking: the feet swing this far, rise this much, the shoulders move sideways this much (cm)
    lean: 5,                                   // cm the shoulders come forward when pushing a full load
  },
  // ───────────── Leaf blower (cm). x along the nozzle from the middle of the housing, y left, z up ─────────────
  blower: {
    at: [44, 20, 96], pitch: -0.34, yaw: 0.10, // housing: forward and right of the player's feet, height; aim: down, towards the middle (radians)
    // [x, half-width, half-height] along each piece
    shell: [[-15, 0.1, 0.1], [-15, 5.2, 5.4], [-14.2, 6.6, 6.8], [-11, 7.8, 8.2], [-3, 8.6, 9.0], [5, 8.3, 8.6], [11, 6.7, 6.9], [14.5, 5.7, 5.7]],
    tube: [[15.2, 5.0, 5.0], [15.6, 5.3, 5.3], [22, 5.0, 5.0], [40, 4.1, 4.1], [50, 4.6, 3.3], [58, 5.6, 2.7], [58.4, 6.0, 3.1], [60, 6.0, 3.1], [60.3, 5.5, 2.6], [57, 5.0, 2.2], [57, 0.1, 0.1]],
    band: [4.2, 9.2], ring: [14.0, 15.6, 6.1], // teal band from … to; brass collar from … to, radius
    vents: [-11.5, -3.5, 1.6],                 // slots in the sides: from, to, spacing
    grip: { z: 17.5, from: -11, to: 9, radius: 1.6, foot: 7 },       // bar over the housing that the right hand holds; where its two ends enter the housing
    side: { x: 19.5, from: 4, to: 19, rise: 0.22, radius: 1.6 },     // the left hand's bar: how far out it starts and ends, upward slant
    battery: { at: [-19.5, 0, 2.5], size: [10, 11, 14.5], round: 1.8 },
    trigger: [5.2, 14.9, 1.1],                 // x, z, half-length
    right: -1.5, left: 13,                     // where the hands sit along the two bars
    arms: { lower: { elbow: [10, -27, 88], shoulder: [-38, -20, 140], side: -1 }, upper: { elbow: [16, 50, 108], shoulder: [-40, 24, 140], side: 1 } },
    bob: 0.8, sway: 1.0,                       // walking: share of the broom's bob; cm side to side
    kick: 2.0, shake: [0.28, 0.010], shakeHz: 31, // running: pushed back by cm; tremble in cm and radians; how fast
    spin: 9,                                   // how quickly the jet rises and dies, per second
  },
  jet: {
    reach: 260, half: 22 * Math.PI / 180,      // cm and radians, unless view.blower (range, halfAngle) says otherwise
    count: 34, speed: 2.1, length: 78,         // streaks; trips per second; cm
    width: [0.7, 5.5], opacity: 0.36,          // half-width at the nozzle … at the end, cm
    height: [3, 17], land: 0.42,               // height above the ground once it has come down, cm; share of the reach by which it has
    puffs: 58, puffAt: [0.25, 0.95], puffSpeed: [80, 230], // kicked dust: per second; where along the reach; cm/s
  },
  // ───────────── Vacuum pack (cm): the nozzle in the hands, x along it from the middle of its body, y left, z up; and the hose behind it ─────────────
  vac: {
    at: [58, 12, 84], pitch: -0.60, yaw: 0.06, roll: 0.38, // like the blower's, and leaning to the right, so that the hand clears the gauge; the mouth then is where view.vac.mouth says shots leave
    // [x, half-width, half-height]: the body, flaring to the mouth; and the inside of the mouth
    shell: [[-17, 0.1, 0.1], [-17, 4.0, 4.0], [-16, 4.9, 4.9], [-12, 6.4, 6.4], [-3, 7.5, 7.4], [7, 7.3, 7.1], [14, 6.2, 6.0], [22, 5.4, 5.2], [30, 5.8, 5.2], [37, 7.6, 6.0], [43, 10.2, 7.2], [47, 11.6, 7.8]],
    throat: [[47.4, 11.3, 7.5], [45.5, 10.2, 6.7], [40, 7.6, 5.2], [33, 4.6, 4.0], [30, 3.6, 3.4], [30, 0.1, 0.1]],
    rim: [45.6, 47.8, 0.75], collar: [-19.5, -15.6, 4.7],            // brass: round the mouth (from, to, how far it stands out); where the hose goes in (from, to, radius)
    bands: [[9.5, 13.5], [-11.5, -9.5]],       // teal enamel: from, to
    gauge: { from: 14, to: 29, y: 4.2, z: [3.6, 9.6], half: 3.5, inset: 0.9, tilt: 0.62 }, // the load gauge, left of the top: brass case, its height, half-width, frame round the glass, front end raised by (radians)
    grip: { z: 17.0, from: -11, to: 8, radius: 1.6, foot: 6.2 }, side: { x: 19, from: 4, to: 19, rise: 0.22, radius: 1.6 }, // the two bars, as on the blower
    trigger: [4.6, 14.6, 1.1], right: -1.5, left: 13,
    arms: { lower: { elbow: [20, -27, 84], shoulder: [-38, -20, 140], side: -1 }, upper: { elbow: [20, 48, 106], shoulder: [-40, 24, 140], side: 1 } },
    bob: 0.8, sway: 1.0, shake: [0.16, 0.006], shakeHz: 27, spin: 9, // walking and running: as for the blower
    dip: 1.6,                                  // sucking: pulled forward and down by cm
    recoil: { back: 5.5, up: 0.075, fade: 13 },// per shot: cm, radians, how fast it is over (1/s)
    hose: { radius: 3.1, rib: 0.42, ribs: 58, segments: 14, out: [22, -58, 82], end: [-22, -30, 112], leave: 26 },     // the bend at the player's right, where it joins the pack, cm it runs straight on behind the nozzle
    pulse: { waves: 3.2, speed: 13, swell: 0.34 },                    // lumps travelling along it: how many at once, rad/s, how thick
    pack: [[88, 0.1, 0.1], [88, 8, 14], [91, 10, 16], [118, 10.5, 16.5], [138, 9, 14], [143, 5, 9], [143, 0.1, 0.1]], packX: -40, // on the back, in the shadow only: [z, half-depth, half-width]; its middle
  },
  draught: {                                 // air going into the nozzle
    count: 40, speed: 1.7, length: 0.20, width: [2.6, 0.5], opacity: 0.42, // streaks; trips per second; share of the trip one covers; half-width far off … at the mouth, cm
    height: [2, 14], lift: 0.42,             // above the ground where it starts, cm; share of the way after which it rises
  },
  muzzle: { puffs: 7, speed: [60, 260], fan: 0.35, life: [0.22, 0.42], size: 0.62 },  // per shot; cm/s; radians; seconds; against the dust's size
  aloft: { lump: 0.22, spin: 9 },            // pieces in the air: how uneven, rad/s
  swap: { time: 0.25, drop: [46, 58] },        // changing tools: seconds; how far back and down each one goes, cm
  // How quickly each measured value is followed, per second (higher = snappier)
  smooth: { speed: 16, walk: 8, load: 10, thrust: 22, side: 14 },
  ground: {
    jabAt: 25,                                 // cm of flick after which the jab tilt is complete
    dip: 0.9, sink: 0.25,                      // share of the bend's shortening the block drops by; extra press into the ground, cm
    lead: 0.55, contactLag: 0.4,               // share of the bristles' trail the block leads by / the contact patch lags by
    clampBelow: 0.3, contactBelow: 0.35,       // lift under which tips are kept above ground / the contact patch appears
  },
  // ───────────── Dust ─────────────
  dust: {
    minSpeed: 12, spawnDepth: 7, spawnZ: [0.8, 3.0], // cm/s before any rises; where puffs are born: front-to-back spread, height (cm)
    pool: 160,
    rate: 26, rateLoad: 46, speedRef: 180,     // puffs per second for a 48 cm head: moving, extra at full load; full rate at this cm/s
    burst: 34, fan: 1.0, burstSpeed: [50, 190],// flick: puffs, half-angle (rad), cm/s
    life: [0.5, 0.9], size: [3.5, 17],         // seconds; radius at birth / death
    rise: [8, 26], drag: 3.2, carry: 0.35,     // cm/s upward; slow-down per second; share of the head's speed they inherit
    alpha: 0.68, alphaClean: 0.32,             // peak opacity on bare dirt / with everything restored
    soft: 4,                                   // fades out over this height above the ground, cm
    shore: [-0.12, 0.04],                      // no dust off wet ground: fades out over this range of layout.puddleField
    clipSize: 0.75, clipShare: 0.45, clipRise: [50, 120], gravity: 330, // grass clippings on green ground
  },
  color: {
    wood: [srgb(0.36, 0.22, 0.12), srgb(0.58, 0.39, 0.23)],    // block: dark ring … light wood
    ash: [srgb(0.50, 0.38, 0.24), srgb(0.73, 0.60, 0.42)],     // handle: grain … body
    handWorn: srgb(0.40, 0.29, 0.19),                          // where hands have darkened the handle
    teal: srgb(0.05, 0.37, 0.38), tealEdge: srgb(0.55, 0.50, 0.40), // enamel; primer showing at the chips
    brass: srgb(0.74, 0.54, 0.27),
    straw: [srgb(0.36, 0.24, 0.11), srgb(0.74, 0.59, 0.33), srgb(0.92, 0.83, 0.62)], // root, middle, frayed tip
    glove: srgb(0.74, 0.62, 0.45), cuff: srgb(0.07, 0.38, 0.39), stitch: srgb(0.88, 0.82, 0.68),
    sleeve: srgb(0.82, 0.77, 0.66), leather: srgb(0.30, 0.21, 0.14),
    dust: { polluted: srgb(0.78, 0.71, 0.60), restored: srgb(0.80, 0.72, 0.58) },
    clipping: srgb(0.36, 0.58, 0.18),
    hose: srgb(0.10, 0.105, 0.11), gauge: [srgb(0.05, 0.07, 0.07), srgb(0.20, 0.85, 0.72), srgb(1.0, 0.25, 0.08)],   // the hose; the gauge: empty, filling, full
    shell: srgb(0.85, 0.80, 0.68), band: srgb(0.06, 0.38, 0.39), tube: srgb(0.17, 0.18, 0.19), pack: srgb(0.24, 0.25, 0.26), // blower: housing, band and trigger, nozzle and bars, battery
  },
  chips: 0.40,                                 // how battered the enamel is: 0 = perfect, 1 = mostly gone
  gloss: { enamel: 0.55, wood: 0.10, brass: 1.6, handle: 0.14, plastic: 0.30 }, // highlight strength
  contact: { alpha: 0.5, spread: 5 },          // soft darkening of the ground under the bristles: opacity, how far it reaches (cm)
  strawGlow: 0.35,                             // sunlight passing through the bristles
};

// ───────────── Geometry: one static mesh. Vertex = position 3, normal 3, (part, material, side, occlusion) 4 ─────────────
// Parts: 0 head (x forward, y left, z up, origin on the ground), 1 handle (z along the pole), 2/3 lower/upper glove (z along
// the pole, x to the wrist, y to the back of the hand), 4/5 lower/upper sleeve (x,y round the arm, z = cm along it).
const M = { WOOD: 0, ASH: 1, COLLAR: 2, BRASS: 3, GLOVE: 4, SLEEVE: 5, LEATHER: 6, SHELL: 7, PLASTIC: 8, VSHELL: 9, GAUGE: 10, HOSE: 11, THROAT: 12 }, STRIDE = 10, TAU = Math.PI * 2;

function builder() {
  const v = [], ix = [];
  const api = {
    v, ix, get n() { return v.length / STRIDE; },
    vert(x, y, z, nx, ny, nz, part, mat, side = 0, ao = 1) { v.push(x, y, z, nx, ny, nz, part, mat, side, ao); return v.length / STRIDE - 1; },
    grid(rows, cols, start) {            // stitch a rows × cols lattice of vertices
      for (let r = 0; r + 1 < rows; r++) for (let c = 0; c + 1 < cols; c++) {
        const a = start + r * cols + c, b = a + cols; ix.push(a, a + 1, b, b, a + 1, b + 1);
      }
    },
    // Surface of revolution about an axis through o; pts = [radius, height] with smooth normals (repeat a point for a hard edge).
    lathe(pts, seg, part, mat, { o = [0, 0, 0], side = 0, ao = 1 } = {}) {
      const start = api.n, N = pts.length;
      for (let i = 0; i < N; i++) {
        const same = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6;
        let p = i > 0 && !same(pts[i - 1], pts[i]) ? pts[i - 1] : pts[i], q = i + 1 < N && !same(pts[i + 1], pts[i]) ? pts[i + 1] : pts[i];
        const dr = q[0] - p[0], dz = q[1] - p[1], l = Math.hypot(dr, dz) || 1, nr = dz / l, nz = -dr / l;
        for (let j = 0; j <= seg; j++) {
          const a = j / seg * TAU, c = Math.cos(a), s = Math.sin(a);
          api.vert(o[0] + c * pts[i][0], o[1] + s * pts[i][0], o[2] + pts[i][1], c * nr, s * nr, nz, part, mat, side, ao);
        }
      }
      api.grid(N, seg + 1, start);
    },
    // A closed skin over rings: at(v) = { c: centre, a, b: the ring's two half-axes }; soft: 2 = ellipse, more = squarer.
    skin(rows, seg, at, part, mat, { ao = 1, side = 0, soft = 2 } = {}) {
      const start = api.n, P = [], C = [], e = 2 / soft, sq = x => Math.sign(x) * Math.pow(Math.abs(x), e);
      for (let r = 0; r < rows; r++) { const { c, a, b } = at(r); C.push(c); P.push(Array.from({ length: seg }, (_, j) => { const t = j / seg * TAU, p = sq(Math.cos(t)), q = sq(Math.sin(t)); return [0, 1, 2].map(i => c[i] + a[i] * p + b[i] * q); })); }
      for (let r = 0; r < rows; r++) for (let j = 0; j <= seg; j++) {
        const p = P[r][j % seg], u0 = P[r][(j + seg - 1) % seg], u1 = P[r][(j + 1) % seg], v0 = P[Math.max(0, r - 1)][j % seg], v1 = P[Math.min(rows - 1, r + 1)][j % seg];
        const u = u1.map((x, i) => x - u0[i]), v = v1.map((x, i) => x - v0[i]); let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        const l = Math.hypot(...n); if (l < 1e-6) { n = C[Math.min(rows - 1, r + 1)].map((x, i) => (r ? 1 : -1) * (x - C[Math.max(0, r - 1)][i])); }
        const k = 1 / (Math.hypot(...n) || 1); api.vert(p[0], p[1], p[2], n[0] * k, n[1] * k, n[2] * k, part, mat, side, ao);
      }
      api.grid(rows, seg + 1, start);
    },
  };
  return api;
}

function buildBlock(g) {
  const B = ART.block, zb = ART.bristle.length, hx = B.depth / 2, r = B.round, prof = [];
  // Outline in x,z: four rounded corners, the top edge bulging upward.
  const corner = (cx, cz, a0) => { for (let k = 0; k <= 4; k++) { const a = a0 + k / 4 * Math.PI / 2; prof.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r, Math.cos(a), Math.sin(a)]); } };
  const zt = zb + B.height - B.dome, top = 6;
  corner(hx - r, zt - r, 0);
  for (let k = 1; k < top; k++) { const u = 1 - 2 * k / top, x = (hx - r) * u, s = 2 * B.dome * u / (hx - r), l = Math.hypot(s, 1); prof.push([x, zt + B.dome * (1 - u * u), s / l, 1 / l]); }
  corner(-hx + r, zt - r, Math.PI / 2); corner(-hx + r, zb + r, Math.PI); corner(hx - r, zb + r, Math.PI * 1.5);
  prof.push(prof[0]);
  const mid = zb + B.height / 2, start = g.n, cols = prof.length, rings = [];
  for (const s of [-1, 1]) for (let k = 0; k <= 4; k++) { const a = (s < 0 ? k : 4 - k) / 4 * Math.PI / 2; rings.push([s, r * (1 - Math.sin(a)), Math.sin(a), r * (1 - Math.sin(a))]); }
  // each ring: inset from the outline and from the end follow the same quarter circle
  for (const [s, , sn] of rings) {
    const cs = Math.sqrt(Math.max(0, 1 - sn * sn)), inset = r * (1 - sn), back = r * (1 - cs);
    for (const [x, z, nx, nz] of prof)
      g.vert(x - nx * inset, s * (B.overhang - back), z - nz * inset, nx * sn, s * cs, nz * sn, 0, M.WOOD, s, z < zb + 1.2 ? 0.6 : 1);
  }
  g.grid(rings.length, cols, start);
  for (const s of [-1, 1]) {             // end caps
    const c = g.vert(0, s * B.overhang, mid, 0, s, 0, 0, M.WOOD, s), first = g.n;
    for (const [x, z, nx, nz] of prof) g.vert(x - nx * r, s * B.overhang, z - nz * r, 0, s, 0, 0, M.WOOD, s);
    for (let k = 0; k + 1 < cols; k++) g.ix.push(c, first + k, first + k + 1);
  }
  const zc = zb + B.height, R = B.screwR;
  for (const s of [-1, 1]) g.lathe([[R + 0.35, -0.1], [R + 0.35, 0.05], [R + 0.35, 0.05], [R + 0.1, 0.16], [R, 0.2], [R * 0.7, 0.36], [R * 0.35, 0.44], [0.001, 0.46]], 16, 0, M.BRASS, { o: [0, s * B.screwAt, zc - 0.1] });
  const b = B.bossR, dome = [[b + 1.0, -0.35], [b + 0.95, 0.15], [b + 0.55, 0.45], [b + 0.1, 0.5]];
  for (let k = 0; k <= 5; k++) { const a = k / 5 * Math.PI / 2; dome.push([Math.max(0.001, b * Math.cos(a)), 0.6 + b * 0.62 * Math.sin(a)]); }
  g.lathe(dome, 24, 0, M.COLLAR, { o: [-ART.handle.back, 0, zc - 0.15] });
}

function buildHandle(g) {
  const H = ART.handle, r = H.radius, c = H.collar;
  g.lathe([[2.3, 0], [2.35, 2.2], [2.75, 2.7], [2.95, 3.2], [2.75, 3.7], [2.35, 4.1], [2.15, 4.8], [2.1, c - 2.2]], 20, 1, M.COLLAR);
  g.lathe([[2.1, c - 2.2], [2.28, c - 2.1], [2.28, c - 1.9], [2.2, c - 1.6], [2.2, c - 0.5], [2.28, c - 0.25], [2.25, c - 0.05], [2.0, c], [r - 0.05, c]], 20, 1, M.BRASS);
  const p = [[r * 0.98, c - 0.3]], n = 10;
  for (let k = 1; k <= n; k++) p.push([r * (1 + 0.05 * Math.sin(k / n * Math.PI)), c + (H.length - c - r) * k / n]);
  for (let k = 1; k <= 4; k++) { const a = k / 4 * Math.PI / 2; p.push([Math.max(0.001, r * Math.cos(a)), H.length - r + r * Math.sin(a)]); }
  g.lathe(p, 16, 1, M.ASH);
  // leather hang-loop through the top end
  const start = g.n, S = 16, zc = H.length - 3;
  for (let i = 0; i <= S; i++) {
    const a = i / S * TAU, x = Math.sin(a) * 1.9, z = zc + (1 - Math.cos(a)) * 3.0, nx = Math.sin(a), nz = -Math.cos(a);
    for (const [w, h, ny] of [[-0.55, 0.14, 0], [0.55, 0.14, 0], [0.55, -0.14, 0], [-0.55, -0.14, 0], [-0.55, 0.14, 0]])
      g.vert(x + nx * h, w, z + nz * h, nx * Math.sign(h), ny, nz * Math.sign(h), 1, M.LEATHER);
  }
  g.grid(S + 1, 5, start);
}

function buildSleeve(g, part) {
  const S = ART.sleeve, a = S.radius, r = S.roll;
  // [radius, cm along the arm, share of the remaining length]: two folds of the rolled hem, then the sleeve up to the shoulder
  const pts = [[a - 1.6, 0.6, 0], [a - 0.6, 0, 0], [r - 0.3, 0.1, 0], [r, 0.7, 0], [r, 1.6, 0], [r - 0.35, 2.1, 0], [r - 0.05, 2.5, 0], [r + 0.05, 3.3, 0], [r - 0.2, 4.1, 0], [a, 4.5, 0], [a, 5, 0]];
  for (let k = 1; k <= 14; k++) pts.push([a + (S.upper - a) * k / 14, 5, k / 14]);
  const start = g.n, seg = 18;
  pts.forEach((p, i) => {
    const q0 = pts[Math.max(0, i - 1)], q1 = pts[Math.min(pts.length - 1, i + 1)], dr = q1[0] - q0[0], dz = q1[1] - q0[1] + (q1[2] - q0[2]) * 50, l = Math.hypot(dr, dz) || 1;
    for (let j = 0; j <= seg; j++) { const t = j / seg * TAU, c = Math.cos(t), s = Math.sin(t); g.vert(c * p[0], s * p[0], p[1], c * dz / l, s * dz / l, -dr / l, part, M.SLEEVE, p[2], i < 2 ? 0.35 : 1); }
  });
  g.grid(pts.length, seg + 1, start);
}

// The glove: a fist round the pole, modelled as smoothly merged capsules and meshed with surface nets.
function gloveField() {
  const caps = [], cap = (a, b, ra, rb, k) => caps.push([...a, b[0] - a[0], b[1] - a[1], b[2] - a[2], ra, rb, k]);
  const at = (deg, z, r = 3.0) => [Math.cos(deg * Math.PI / 180) * r, Math.sin(deg * Math.PI / 180) * r, z];
  for (let f = 0; f < 4; f++) {          // four chunky fingers curled round the far side, index at +z
    const z = 3.75 - f * 2.5, r = [1.32, 1.4, 1.36, 1.2][f], reach = [262, 270, 264, 250][f];
    cap([6.0, 1.6, z * 0.62], at(88, z, 3.35), 1.9, r + 0.22, 1.1);      // back of the hand
    cap(at(88, z, 3.35), at(150, z, 3.15), r + 0.16, r + 0.05, 0.6);
    cap(at(150, z, 3.15), at(208, z), r + 0.05, r, 0.6);
    cap(at(208, z), at(reach, z), r, r * 0.92, 0.6);
  }
  cap([5.6, 0.2, 2.4], [2.9, -2.9, 4.3], 1.95, 1.6, 0.9);                // thumb, laid across the index finger
  cap([2.9, -2.9, 4.3], [0.1, -4.3, 3.7], 1.6, 1.32, 0.5);
  cap([4.4, 0.4, 0], [7.4, 1.0, 0], 2.7, 2.75, 1.2);                     // heel of the hand and wrist
  const cone = (x, y, z) => {            // the flared cuff, along +x
    const t = Math.min(1, Math.max(0, (x - 7.6) / 5.4)), r = 3.05 + 1.15 * t, d = Math.hypot(y - 1.0, z) - r;
    const e = Math.abs(x - 10.3) - 2.7, a = Math.max(d, e); return (a > 0 ? Math.hypot(Math.max(d + 0.35, 0), Math.max(e + 0.35, 0)) - 0.35 : a);
  };
  const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
  return (x, y, z) => {
    let d = 1e9;
    for (const c of caps) {
      const px = x - c[0], py = y - c[1], pz = z - c[2], t = Math.min(1, Math.max(0, (px * c[3] + py * c[4] + pz * c[5]) / (c[3] * c[3] + c[4] * c[4] + c[5] * c[5])));
      d = smin(d, Math.hypot(px - c[3] * t, py - c[4] * t, pz - c[5] * t) - (c[6] + (c[7] - c[6]) * t), c[8]);
    }
    return smin(d, cone(x, y, z), 0.45);
  };
}
function buildGloves(g) {
  const f = gloveField(), h = ART.gloveCell, lo = [-6.2, -7.2, -7.2], n = [13.6 + 6.2, 14.8, 14.4].map(s => Math.ceil(s / h) + 1), [nx, ny, nz] = n;
  const val = new Float32Array(nx * ny * nz), id = new Int32Array(nx * ny * nz).fill(-1), at = (i, j, k) => (k * ny + j) * nx + i, verts = [];
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) val[at(i, j, k)] = f(lo[0] + i * h, lo[1] + j * h, lo[2] + k * h);
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]], quads = [];
  for (let k = 0; k + 1 < nz; k++) for (let j = 0; j + 1 < ny; j++) for (let i = 0; i + 1 < nx; i++) {
    let c = 0, x = 0, y = 0, z = 0;
    for (const [a, b] of E) {
      const va = val[at(i + (a & 1), j + (a >> 1 & 1), k + (a >> 2))], vb = val[at(i + (b & 1), j + (b >> 1 & 1), k + (b >> 2))];
      if (va < 0 === vb < 0) continue;
      const t = va / (va - vb); c++;
      x += (a & 1) + ((b & 1) - (a & 1)) * t; y += (a >> 1 & 1) + ((b >> 1 & 1) - (a >> 1 & 1)) * t; z += (a >> 2) + ((b >> 2) - (a >> 2)) * t;
    }
    if (c) { id[at(i, j, k)] = verts.length; verts.push([lo[0] + (i + x / c) * h, lo[1] + (j + y / c) * h, lo[2] + (k + z / c) * h]); }
  }
  for (let k = 1; k + 1 < nz; k++) for (let j = 1; j + 1 < ny; j++) for (let i = 1; i + 1 < nx; i++) {
    const s = val[at(i, j, k)] < 0;
    if (s !== val[at(i + 1, j, k)] < 0) quads.push([id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)]]);
    if (s !== val[at(i, j + 1, k)] < 0) quads.push([id[at(i - 1, j, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i - 1, j, k)]]);
    if (s !== val[at(i, j, k + 1)] < 0) quads.push([id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)]]);
  }
  const e = 0.12, made = verts.map(([x, y, z]) => {
    let gx = f(x + e, y, z) - f(x - e, y, z), gy = f(x, y + e, z) - f(x, y - e, z), gz = f(x, y, z + e) - f(x, y, z - e);
    const l = Math.hypot(gx, gy, gz) || 1; gx /= l; gy /= l; gz /= l;
    const d = f(x, y, z); x -= gx * d; y -= gy * d; z -= gz * d;        // snap onto the surface
    let ao = 1;                          // creases between the fingers and round the pole
    for (const s of [0.6, 1.4, 2.6]) { const q = [x + gx * s, y + gy * s, z + gz * s]; ao -= 0.42 * Math.max(0, s - Math.min(f(...q), Math.hypot(q[0], q[1]) - ART.handle.radius)) / s; }
    return [x, y, z, gx, gy, gz, Math.max(0.25, ao)];
  });
  for (const part of [2, 3]) {
    const base = g.n;
    for (const m of made) g.vert(m[0], m[1], m[2], m[3], m[4], m[5], part, M.GLOVE, 0, m[6]);
    for (const [a, b, c, d] of quads) g.ix.push(base + a, base + b, base + c, base + a, base + c, base + d);
  }
}
function buildSlab(g) {                  // stands in for the bristles in the shadow map
  const start = g.n, x = 1.8, top = ART.bristle.length + 0.5;
  for (const s of [-1, 1]) for (const [px, pz] of [[-x, 0], [x, 0], [x, top], [-x, top], [-x, 0]]) g.vert(px, 0, pz, 0, 0, 1, 0, M.WOOD, s);
  g.grid(2, 5, start);
  for (const o of [start, start + 5]) g.ix.push(o, o + 1, o + 2, o, o + 2, o + 3);
}

// The bar on top and the one at the left that the hands hold, with its knob, and the trigger: the same on both machines.
function buildGrips(g, B, SKIN) {
  const G = B.grip, S = B.side;
  // a round bar through a list of points
  const bar = (pts, radius) => g.skin(pts.length + 2, 12, r => {
    const i = Math.min(pts.length - 1, Math.max(0, r - 1)), p = pts[i], q0 = pts[Math.max(0, i - 1)], q1 = pts[Math.min(pts.length - 1, i + 1)], d = q1.map((x, k) => x - q0[k]), l = Math.hypot(...d), t = d.map(x => x / l), w = r === 0 || r === pts.length + 1 ? 0.01 : radius;
    let a = [-t[1], t[0], 0]; const la = Math.hypot(...a); a = la > 0.1 ? a.map(x => x / la) : [0, 1, 0]; const b = [t[1] * a[2] - t[2] * a[1], t[2] * a[0] - t[0] * a[2], t[0] * a[1] - t[1] * a[0]];
    return { c: p, a: a.map(x => x * w), b: b.map(x => x * w) };
  }, 0, M.PLASTIC);
  const bend = []; for (const [cx, s] of [[G.from, -1], [G.to, 1]]) { const k = [[cx, 0, G.foot], [cx, 0, G.z - 4], [cx - s * 0.5, 0, G.z - 2], [cx - s * 1.8, 0, G.z - 0.5], [cx - s * 3.6, 0, G.z]]; bend.push(...(s < 0 ? k : k.reverse())); }
  bar(bend, G.radius);
  bar([[S.x, S.from, S.from * S.rise], [S.x, (S.from + S.to) / 2, (S.from + S.to) / 2 * S.rise], [S.x, S.to, S.to * S.rise]], S.radius);
  const knob = [S.x, S.to, S.to * S.rise]; g.skin(7, 14, r => { const a = r / 6 * Math.PI, w = Math.max(0.01, Math.sin(a) * (S.radius + 0.9)), y = -Math.cos(a) * 1.6; return { c: [knob[0], knob[1] + y, knob[2] + y * S.rise], a: [w, 0, 0], b: [0, 0, w] }; }, 0, SKIN);
  const [tx, tz, tl] = B.trigger; g.skin(6, 12, r => { const a = r / 5 * Math.PI, w = Math.max(0.01, Math.sin(a)); return { c: [tx, 0, tz - Math.cos(a) * 1.9], a: [w * tl, 0, 0], b: [0, w * 0.8, 0] }; }, 0, SKIN);
}
// The blower: housing, nozzle, two bars, battery and trigger; part 0, x along the nozzle.
function buildBlower(g) {
  const B = ART.blower;
  const along = (pts, seg, mat, o) => g.skin(pts.length, seg, r => ({ c: [pts[r][0], 0, 0], a: [0, pts[r][1], 0], b: [0, 0, pts[r][2]] }), 0, mat, o);
  along(B.shell, 28, M.SHELL, { soft: 2.5 });
  along(B.tube.slice(0, 9), 24, M.PLASTIC); along(B.tube.slice(8), 24, M.PLASTIC, { ao: 0.25 });
  const [r0, r1, rr] = B.ring; along([[r0, rr - 0.7, rr - 0.7], [r0 + 0.2, rr, rr], [r1 - 0.2, rr, rr], [r1, rr - 0.7, rr - 0.7]], 24, M.BRASS);
  buildGrips(g, B, M.SHELL);
  const { at: c, size: [bx, by, bz], round: q } = B.battery, xs = [[0, 0.01], [0, 1 - q * 2 / by], [q * 0.3, 1 - q * 0.6 / by], [q, 1], [bx - q, 1], [bx - q * 0.3, 1 - q * 0.6 / by], [bx, 1 - q * 2 / by], [bx, 0.01]];
  g.skin(xs.length, 28, r => ({ c: [c[0] - bx / 2 + xs[r][0], c[1], c[2]], a: [0, by / 2 * xs[r][1], 0], b: [0, 0, bz / 2 * xs[r][1]] }), 0, M.PLASTIC, { soft: 6 });
}
// The vacuum's nozzle (part 0) with its gauge, and the hose (part 6: x, y round it, z 0 at the nozzle … 1 at the pack).
function buildVac(g) {
  const B = ART.vac, along = (pts, seg, mat, o) => g.skin(pts.length, seg, r => ({ c: [pts[r][0], 0, 0], a: [0, pts[r][1], 0], b: [0, 0, pts[r][2]] }), 0, mat, o);
  along(B.shell, 32, M.VSHELL, { soft: 2.2 }); along(B.throat, 32, M.THROAT, { soft: 2.2 });
  const [, w, h] = B.shell[B.shell.length - 1], [r0, r1, k] = B.rim; along([[r0, w - 1.2, h - 0.8], [r0, w + k - 0.3, h + k - 0.3], [r0 + 0.4, w + k, h + k], [r1 - 0.4, w + k, h + k], [r1, w + k - 0.4, h + k - 0.4], [r1, w - 0.5, h - 0.5], [r1 - 0.8, w - 0.7, h - 0.7]], 32, M.BRASS, { soft: 2.2 });
  const [c0, c1, cr] = B.collar; along([[c0, 0.1, 0.1], [c0, cr - 0.6, cr - 0.6], [c0 + 0.5, cr, cr], [c1 - 0.5, cr, cr], [c1, cr - 0.6, cr - 0.6]], 24, M.BRASS);
  buildGrips(g, B, M.VSHELL);
  const G = B.gauge, zc = (G.z[0] + G.z[1]) / 2, hz = (G.z[1] - G.z[0]) / 2, xs = [[0, 0.01], [0, 0.82], [0.35, 0.94], [0.9, 1], [G.to - G.from - 0.9, 1], [G.to - G.from - 0.35, 0.94], [G.to - G.from, 0.82], [G.to - G.from, 0.01]];
  const xm = (G.from + G.to) / 2, ct = Math.cos(G.tilt), st = Math.sin(G.tilt), up = ([x, y, z]) => [xm + (x - xm) * ct - (z - zc) * st, y, zc + (x - xm) * st + (z - zc) * ct];
  g.skin(xs.length, 28, r => ({ c: up([G.from + xs[r][0], G.y, zc]), a: [0, G.half * xs[r][1], 0], b: [-st * hz * xs[r][1], 0, ct * hz * xs[r][1]] }), 0, M.BRASS, { soft: 7 });
  const z = G.z[1] + 0.06, x0 = G.from + G.inset, x1 = G.to - G.inset, y = G.half - G.inset, a = g.n; for (const [u, v] of [[0, -1], [1, -1], [1, 1], [0, 1]]) g.vert(...up([x0 + (x1 - x0) * u, G.y + v * y, z]), -st, 0, ct, 0, M.GAUGE, u);
  g.ix.push(a, a + 1, a + 2, a, a + 2, a + 3);
  const H = B.hose, start = g.n, rings = H.ribs * 2;
  for (let i = 0; i <= rings; i++) for (let j = 0; j <= H.segments; j++) { const t = j / H.segments * TAU, R = H.radius + (i % 2 ? H.rib : -H.rib); g.vert(Math.cos(t) * R, Math.sin(t) * R, i / rings, Math.cos(t), Math.sin(t), 0, 6, M.HOSE, 0, i % 2 ? 1 : 0.45); }
  g.grid(rings + 1, H.segments + 1, start);
}
// A piece of litter in the air: an uneven ball.
function buildLump() {
  const g = builder(), k = ART.aloft.lump; g.skin(9, 12, r => { const a = r / 8 * Math.PI, w = Math.max(0.01, Math.sin(a)); return { c: [0, 0, -Math.cos(a)], a: [w * (1 + k * Math.sin(r * 2.1)), 0, 0], b: [0, w * (1 - k * Math.cos(r * 1.7)), 0] }; }, 0, 0);
  return { v: new Float32Array(g.v), ix: new Uint16Array(g.ix) };
}
// The body that casts the player's shadow. side: 0 trunk and head, -1 / 1 the left / right leg.
function buildBody(g) {
  const B = ART.body, loft = (pts, seg, side, ox, oy) => g.skin(pts.length, seg, r => ({ c: [pts[r][1] + ox, oy, pts[r][0]], a: [pts[r][2], 0, 0], b: [0, pts[r][3], 0] }), 0, 0, { side });
  loft(B.trunk, 18, 0, 0, 0); for (const s of [-1, 1]) loft(B.leg, 12, s, B.hip[0], -s * B.hip[1]);
  const own = g.ix.length; loft(ART.vac.pack.map(([z, d, w]) => [z, 0, d, w]), 16, 0, ART.vac.packX, 0); return own;      // the vacuum pack comes last
}

// One tuft: a five-sided core with a ragged end, plus flat strands splayed round it. (u: across, h: 0 root … 1 tip, angle, spread)
function buildTuft() {
  const v = [], ix = [], SIDES = 5, SEG = 3, STR = 5;
  for (let k = 0; k <= SEG; k++) for (let j = 0; j <= SIDES; j++) v.push(j % SIDES / SIDES * TAU, k / SEG * (k === SEG ? (j % SIDES % 2 ? 1 : 0.9) : 1), 0.8, 0);
  for (let k = 0; k < SEG; k++) for (let j = 0; j < SIDES; j++) { const a = k * (SIDES + 1) + j, b = a + SIDES + 1; ix.push(a, a + 1, b, b, a + 1, b + 1); }
  for (let s = 0; s < STR; s++) {
    const b = v.length / 4, a = (s + 0.5) / STR * TAU;
    for (let k = 0; k < 3; k++) for (const w of [-1, 1]) v.push(a, k / 3, 1.0, w * (1 - k * 0.18));
    v.push(a, 1, 1.12, 0);
    ix.push(b, b + 1, b + 2, b + 2, b + 1, b + 3, b + 2, b + 3, b + 4, b + 4, b + 3, b + 5, b + 4, b + 5, b + 6);
  }
  return { v: new Float32Array(v), ix: new Uint16Array(ix) };
}

export function createBroom({ gl, look, layout, kit }) {
  const L = layout.broom, W = ART.blower, J = ART.jet, U = ART.vac, UD = ART.draught, UM = ART.muzzle, C = ART.color, G = kit.glsl, { clamp01, mix } = kit, D = ART.dust, BR = ART.bristle, P = ART.pose, Q = ART.smooth, E = ART.ground;
  const F2 = (a, i) => G(a[i]);

  // ───────────── Solid parts ─────────────
  const g = builder();
  buildBlock(g); buildHandle(g); const handsAt = g.ix.length; buildGloves(g); const sleevesAt = g.ix.length; buildSleeve(g, 4); const sleeve2At = g.ix.length; buildSleeve(g, 5);
  const solidCount = g.ix.length; buildSlab(g); const blowerAt = g.ix.length; buildBlower(g); buildBlower(g); const blowerCount = g.ix.length - blowerAt, vacAt = g.ix.length; buildVac(g); const vacCount = g.ix.length - vacAt;
  const vb = kit.buffer(new Float32Array(g.v)), at = (loc, size, offset) => ({ loc, size, buffer: vb, stride: STRIDE, offset });
  const solid = kit.mesh({ attributes: [at(0, 3, 0), at(1, 3, 3), at(2, 4, 6)], index: g.n > 65535 ? new Uint32Array(g.ix) : new Uint16Array(g.ix) });
  const indexType = g.n > 65535 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;
  const PLACE = `
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aN; layout(location=2) in vec4 aExt;
uniform mat4 uPart[4];                   // head, handle, lower glove, upper glove
uniform vec3 uArm[8];                    // per arm: wrist, elbow, shoulder, normal of the plane it bends in
uniform vec3 uSize;                      // half the head's width, lengths of the two arms
uniform vec3 uHose[4]; uniform vec2 uPulse;                                                     // the hose's curve; the lumps in it: phase, size
vec3 place(out vec3 n, out vec3 local){
  int part = int(aExt.x + 0.5);
  local = aPos;
  if (part < 4) {
    if (part == 0) local.y += aExt.z*uSize.x;
    n = mat3(uPart[part])*aN;
    return (uPart[part]*vec4(local, 1.0)).xyz;
  }
  if (part == 6) {                       // the hose: a tube along a cubic curve
    float t = aPos.z, s = 1.0 - t; local = aPos;
    vec3 c = uHose[0]*(s*s*s) + uHose[1]*(3.0*s*s*t) + uHose[2]*(3.0*s*t*t) + uHose[3]*(t*t*t);
    vec3 T = normalize((uHose[1] - uHose[0])*(s*s) + (uHose[2] - uHose[1])*(2.0*s*t) + (uHose[3] - uHose[2])*(t*t)), N = normalize(cross(T, vec3(0.21, 0.13, 0.97))), S = cross(T, N);
    float lump = pow(0.5 + 0.5*sin(t*${G(U.pulse.waves * TAU)} - uPulse.x), 5.0)*uPulse.y*smoothstep(0.0, 0.08, t);
    n = N*aN.x + S*aN.y; return c + (N*aPos.x + S*aPos.y)*(1.0 + lump);
  }
  int o = (part - 4)*4; float len = part == 4 ? uSize.y : uSize.z;
  float along = aPos.z + aExt.z*max(len - 5.0, 1.0), t = along/len;
  vec3 a = uArm[o], b = uArm[o+1], c = uArm[o+2], N = uArm[o+3];
  vec3 T = normalize(mix(b - a, c - b, t)), S = normalize(cross(T, N));
  local.z = along;
  float ang = atan(aPos.y, aPos.x);
  float puff = 1.0 + 0.035*sin(along*0.9 + 2.0*sin(ang)) + 0.03*sin(along*0.43 + ang*2.0);      // soft folds
  n = N*aN.x + S*aN.y + T*aN.z;
  return mix(mix(a, b, t), mix(b, c, t), t) + (N*aPos.x + S*aPos.y)*puff;
}`;
  const solidProg = kit.program('broom solids', PLACE + `
out vec3 vW; out vec3 vN; out vec3 vL; out vec3 vLN; flat out int vMat; out float vAo; flat out vec2 vHead;
void main(){ vec3 n, l; vW = place(n, l); vN = n; vL = l; vLN = aN; vMat = int(aExt.y + 0.5); vAo = aExt.w; vHead = vec2(uSize.x, aExt.x); gl_Position = uVP*vec4(vW, 1.0); }`, `
in vec3 vW; in vec3 vN; in vec3 vL; in vec3 vLN; flat in int vMat; in float vAo; flat in vec2 vHead; out vec4 o;
uniform vec2 uGauge;                     // how full the pack is, 1 when nothing more fits
uniform vec2 uHands;                     // where the hands usually sit on the handle, cm from the head
// Solid wood: growth rings about a pith line that runs along the piece, so the ends show real end grain.
float rings(vec2 q, float along, float freq){
  q += (vec2(vnoise(vec2(along*0.05, 3.1)), vnoise(vec2(along*0.05, 9.7))) - 0.5)*2.2;
  float r = (length(q) + 0.25*vnoise(q*0.8 + along*0.03))*freq, w = fwidth(r), f = fract(r);
  float band = smoothstep(0.0, 0.7, f)*(1.0 - smoothstep(0.82, 1.0, f));
  return mix(band, 0.42, smoothstep(0.25, 0.8, w));
}
float fibre(vec2 q, float along){ float a = q.x*6.0 + q.y*4.7; float n = vnoise(vec2(along*0.22, a)); return mix(n, 0.5, smoothstep(0.35, 1.0, fwidth(a))); }
void main(){
  vec3 n = normalize(vN), V = normalize(uEye - vW), alb; float spec = 0.0, power = 24.0; vec3 specTint = vec3(1.0); float metal = 0.0;
  vec3 glow = vec3(0.0);
  if (dot(n, V) < 0.0 && (vMat == ${M.LEATHER} || vMat == ${M.THROAT})) n = -n;
  float ao = vAo;
  if (vMat == ${M.WOOD}) {
    float rg = rings(vL.xz - vec2(-0.9, 7.4), vL.y, 1.5), fb = fibre(vL.xz, vL.y);
    alb = mix(${G(C.wood[0])}, ${G(C.wood[1])}, clamp(rg*0.75 + fb*0.35, 0.0, 1.0));
    spec = ${G(ART.gloss.wood)};
    // teal enamel round the upper edge, worn through to primer and wood
    float zt = ${G(BR.length + ART.block.height)}, end = vHead.x + ${G(ART.block.overhang)} - abs(vL.y);
    float inBand = min(vL.z - (zt - ${G(ART.block.bandDrop)}), max(abs(vL.x) - ${G(ART.block.depth / 2 - ART.block.bandTop)}, max(${G(ART.block.bandEnd)} - end, (zt - ${G(ART.block.dome + 0.35)} - vL.z)*2.0)));
    float edge = 1.0 - abs(max(abs(vLN.x), max(abs(vLN.z), abs(vLN.y))) - 0.72)*3.6;           // rounded edges wear first
    float wear = vnoise(vL.yz*vec2(0.55, 1.1) + vL.x*0.7)*0.62 + vnoise(vL.yx*2.3 + vL.z)*0.38 + 0.16*clamp(edge, 0.0, 1.0);
    float keep = (${G(1.02 - 0.55 * ART.chips)} - wear)*3.0, paint = min(inBand*1.6 + 0.1, keep), aw = max(fwidth(paint), 0.03);
    alb = mix(alb, ${G(C.tealEdge)}, smoothstep(-aw, aw, min(paint + 0.22, inBand*1.6 + 0.1))*0.75);
    float on = smoothstep(-aw, aw, paint);
    alb = mix(alb, ${G(C.teal)}*(0.88 + 0.24*vnoise(vL.yx*0.6)), on);
    spec = mix(spec, ${G(ART.gloss.enamel)}, on); power = mix(24.0, 70.0, on);
  } else if (vMat == ${M.ASH}) {
    float rg = rings(vL.xy - vec2(3.4, 1.2), vL.z*0.35, 1.1), fb = fibre(vL.xy, vL.z*0.5);
    alb = mix(${G(C.ash[0])}, ${G(C.ash[1])}, clamp(0.42 + rg*0.34 + fb*0.3, 0.0, 1.0));
    float worn = max(exp(-pow((vL.z - uHands.x)/11.0, 2.0)), exp(-pow((vL.z - uHands.y)/11.0, 2.0)));
    alb = mix(alb, ${G(C.handWorn)}*(0.8 + 0.4*fb), worn*0.6);
    spec = ${G(ART.gloss.handle)}*(1.0 + 1.5*worn); power = 30.0;
    ao *= smoothstep(${G(ART.handle.collar - 1.5)}, ${G(ART.handle.collar + 1.5)}, vL.z)*0.4 + 0.6;
  } else if (vMat == ${M.COLLAR}) {
    float rg = vHead.y < 0.5 ? rings(vL.xy - vec2(2.4, 5.0), vL.z, 0.9) : rings(vL.xy - vec2(2.6, 1.4), vL.z*0.5, 1.2);
    alb = mix(${G(C.wood[0])}, ${G(C.wood[1])}, 0.36 + rg*0.24)*0.95; spec = ${G(ART.gloss.wood * 1.8)}; power = 34.0;
    if (vHead.y > 0.5) ao *= 0.55 + 0.45*smoothstep(1.0, 3.2, vL.z); else ao *= 0.6 + 0.4*smoothstep(${G(BR.length + ART.block.height)}, ${G(BR.length + ART.block.height + 0.7)}, vL.z);
  } else if (vMat == ${M.BRASS}) {
    alb = ${G(C.brass)}*(0.85 + 0.25*vnoise(vL.yz*1.7)); metal = 1.0; spec = ${G(ART.gloss.brass)}; power = 60.0; specTint = ${G(C.brass)};
    if (vHead.y < 0.5) { float s = abs((abs(vL.y) - ${G(ART.block.screwAt)})*0.8 + vL.x*0.6*sign(vL.y)), r = length(vec2(vL.x, abs(vL.y) - ${G(ART.block.screwAt)}));
      ao *= 1.0 - 0.85*(1.0 - smoothstep(0.10, 0.20, s))*(1.0 - smoothstep(0.72, 0.8, r));                // slot
      ao *= 1.0 - 0.55*smoothstep(0.86, 0.94, r)*(1.0 - smoothstep(1.02, 1.12, r)); }
  } else if (vMat == ${M.GLOVE}) {
    float cuff = smoothstep(-0.05, 0.05, vL.x - 7.7);
    vec2 w = abs(vLN.z) > 0.6 ? vL.xy : (abs(vLN.y) > abs(vLN.x) ? vL.xz : vL.yz);
    vec2 th = w*${G(ART.weave)}; float fade = 1.0 - smoothstep(0.3, 0.9, max(fwidth(th.x), fwidth(th.y)));
    float weave = (sin(th.x*6.2832)*sin(th.y*6.2832))*fade;
    alb = mix(${G(C.glove)}, ${G(C.cuff)}, cuff)*(1.0 + 0.10*weave)*(0.84 + 0.30*vnoise(vL.xy*0.45 + vL.z*0.6));
    float ang = atan(vL.z, vL.y - 1.0), dash = smoothstep(0.35, 0.5, abs(fract(ang*4.4) - 0.5)*2.0);
    // three raised seams down the back of the hand, between the fingers
    float seamZ = vL.z/mix(1.0, 0.62, clamp((vL.x + 0.5)/6.0, 0.0, 1.0)), sd = min(abs(seamZ - 2.5), min(abs(seamZ), abs(seamZ + 2.5)));
    float back = smoothstep(0.35, 0.65, vLN.y)*(1.0 - smoothstep(4.0, 5.0, vL.x))*smoothstep(-2.4, -1.8, vL.x);
    alb = mix(alb, ${G(C.cuff)}, (1.0 - smoothstep(0.13, 0.26, sd))*back*0.8);
    float line = min(abs(vL.x - 8.35), abs(vL.x - 12.2));
    alb = mix(alb, ${G(C.stitch)}, (1.0 - smoothstep(0.09, 0.2, line))*dash*0.85);
    ao *= 1.0 - 0.4*(1.0 - smoothstep(0.0, 0.35, abs(vL.x - 7.7)));                                       // seam
    n = normalize(n + 0.10*(vec3(vnoise(vL.xy*1.3 + vL.z), vnoise(vL.yz*1.3 + 7.0), vnoise(vL.zx*1.3 + 13.0)) - 0.5)*2.0);
  } else if (vMat == ${M.SLEEVE}) {
    float ang = atan(vL.y, vL.x); vec2 th = vec2(ang*9.0, vL.z*1.6); float fade = 1.0 - smoothstep(0.3, 0.9, max(fwidth(th.y), 0.0));
    float fold = vnoise(vec2(ang*1.6 + 4.0, vL.z*0.30)) - 0.5;
    alb = ${G(C.sleeve)}*(1.0 + 0.05*sin(th.y*6.2832)*fade)*(0.93 + 0.24*fold);
    ao *= 1.0 - 0.45*(1.0 - smoothstep(0.0, 0.5, abs(vL.z - 2.1))) - 0.4*(1.0 - smoothstep(0.0, 0.7, abs(vL.z - 4.6)));
    n = normalize(n + vec3(fold*0.35, 0.0, (vnoise(vec2(ang*1.6 + 9.0, vL.z*0.30)) - 0.5)*0.35));
  } else if (vMat == ${M.SHELL}) {                                                                      // blower: cream enamel, teal band, slots in the sides
    float aw = max(fwidth(vL.x), 0.02), in0 = min(vL.x - ${G(W.band[0])}, ${G(W.band[1])} - vL.x), on = smoothstep(-aw, aw, in0);
    if (vL.z > 13.0) on = 1.0;                                                                           // the trigger
    alb = mix(${G(C.shell)}*(0.94 + 0.10*vnoise(vL.xz*0.35 + vL.y*0.2)), ${G(C.band)}*(0.9 + 0.2*vnoise(vL.xy*0.6)), on);
    float chip = vnoise(vL.xz*1.5 + vL.y*0.9)*0.6 + vnoise(vL.xy*3.1 + vL.z)*0.4; alb = mix(alb, ${G(C.tealEdge)}, on*smoothstep(0.70, 0.74, chip + 0.12*(1.0 - smoothstep(0.0, 0.5, in0)))*0.8);
    alb *= 1.0 - 0.35*(1.0 - smoothstep(0.0, 0.18 + aw, abs(in0)))*step(vL.z, 13.0);
    float slotX = min(vL.x - ${G(W.vents[0])}, ${G(W.vents[1])} - vL.x), sv = smoothstep(0.0, 0.2, slotX)*(1.0 - smoothstep(3.4, 3.7, abs(vL.z)))*step(5.0, abs(vL.y));
    float sf = abs(fract((vL.x - ${G(W.vents[0])})/${G(W.vents[2])}) - 0.5)*${G(W.vents[2])}; ao *= 1.0 - 0.85*sv*(1.0 - smoothstep(0.32, 0.42 + aw, sf));
    spec = ${G(ART.gloss.enamel)}; power = 70.0;
  } else if (vMat == ${M.PLASTIC}) {                                                                    // blower: nozzle, bars, battery
    float pack = step(vL.x, -14.6);
    alb = mix(${G(C.tube)}, ${G(C.pack)}, pack)*(0.88 + 0.24*vnoise(vL.xy*0.8 + vL.z*0.7));
    alb = mix(alb, ${G(C.band)}, pack*smoothstep(0.0, 0.1, 0.9 - abs(vL.z - ${G(W.battery.at[2] + 3)})));
    if (vL.x > 48.0) alb *= 1.25;
    spec = ${G(ART.gloss.plastic)}; power = 26.0;
  } else if (vMat == ${M.VSHELL}) {                                                                     // vacuum: cream enamel, two teal bands
    float aw = max(fwidth(vL.x), 0.02), in0 = max(${U.bands.map(b => `min(vL.x - ${G(b[0])}, ${G(b[1])} - vL.x)`).join(', ')}), on = smoothstep(-aw, aw, in0);
    if (vL.z > 11.5) on = 1.0;                                                                           // the trigger
    alb = mix(${G(C.shell)}*(0.94 + 0.10*vnoise(vL.xz*0.35 + vL.y*0.2)), ${G(C.band)}*(0.9 + 0.2*vnoise(vL.xy*0.6)), on);
    float chip = vnoise(vL.xz*1.5 + vL.y*0.9)*0.6 + vnoise(vL.xy*3.1 + vL.z)*0.4; alb = mix(alb, ${G(C.tealEdge)}, on*smoothstep(0.70, 0.74, chip + 0.12*(1.0 - smoothstep(0.0, 0.5, in0)))*0.8);
    alb *= 1.0 - 0.35*(1.0 - smoothstep(0.0, 0.18 + aw, abs(in0)))*step(vL.z, 11.5);
    vec2 g = abs(vL.xy - vec2(${G((U.gauge.from + U.gauge.to) / 2)}, ${G(U.gauge.y)})) - vec2(${G((U.gauge.to - U.gauge.from) / 2)}, ${G(U.gauge.half)}); ao *= vL.z > 0.0 ? 0.55 + 0.45*smoothstep(-0.3, 1.6, max(g.x, g.y)) : 1.0;      // the gauge's foot
    spec = ${G(ART.gloss.enamel)}; power = 70.0;
  } else if (vMat == ${M.THROAT}) { alb = ${G(C.hose)}*0.8; ao = 0.12 + 0.88*smoothstep(38.0, 47.0, vL.x); spec = 0.1;
  } else if (vMat == ${M.HOSE}) { alb = ${G(C.hose)}*(0.85 + 0.3*vnoise(vL.xy*0.7 + vL.z*40.0)); ao = mix(0.25, 1.0, smoothstep(0.45, 1.0, vAo)); spec = ${G(ART.gloss.plastic)}; power = 22.0;
  } else if (vMat == ${M.GAUGE}) {                                                                      // glass over a column that rises
    float u = 0.5 + (vL.x - ${G((U.gauge.from + U.gauge.to) / 2 - Math.sin(U.gauge.tilt) * ((U.gauge.z[1] - U.gauge.z[0]) / 2 + 0.06))})/${G((U.gauge.to - U.gauge.from - 2 * U.gauge.inset) * Math.cos(U.gauge.tilt))}, aw = max(fwidth(u), 0.004), lit = 1.0 - smoothstep(-aw, aw, u - uGauge.x);
    vec3 colr = mix(${G(C.gauge[1])}, ${G(C.gauge[2])}, uGauge.y); float tick = 1.0 - smoothstep(0.04, 0.04 + aw*4.0, abs(fract(u*4.0 + 0.5) - 0.5)), edge = smoothstep(${G(U.gauge.half - U.gauge.inset - 0.35)}, ${G(U.gauge.half - U.gauge.inset)}, abs(vL.y - ${G(U.gauge.y)}));
    alb = mix(${G(C.gauge[0])}, colr*0.7, lit); glow = colr*lit*0.30*(1.0 - 0.6*edge); alb = mix(alb, ${G(C.shell)}, tick*0.55*step(0.35, abs(vL.y - ${G(U.gauge.y)})/${G(U.gauge.half - U.gauge.inset)})); ao *= 1.0 - 0.5*edge; spec = 0.12; power = 90.0;
  } else { alb = ${G(C.leather)}*(0.8 + 0.4*vnoise(vL.xz*2.0)); spec = 0.15; }
  float sh = sunShadow(vW, n);
  vec3 H = normalize(V + uSunDir), R = reflect(-V, n); float fres = 0.04 + 0.5*pow(1.0 - max(dot(n, V), 0.0), 5.0);
  vec3 c = shade(alb, n, sh)*mix(1.0, 0.25, metal);
  c += specTint*spec*(uSunColor*sh*pow(max(dot(n, H), 0.0), power)*step(0.0, dot(n, uSunDir)) + hemisphere(normalize(vec3(R.xy, R.z*mix(1.0, 5.0, metal))))*mix(fres, 0.9, metal));
  o = vec4(applyFog(c*ao + glow, vW), 1.0);
}`);
  const solidDepth = kit.program('broom solids shadow', PLACE + 'void main(){ vec3 n, l; gl_Position = uSunVP*vec4(place(n, l), 1.0); }', 'void main(){}');

  // ───────────── The body, for the shadow map only: no other pass ever draws it ─────────────
  const bg = builder(), bodyOwn = buildBody(bg);
  const bodyVb = kit.buffer(new Float32Array(bg.v)), bodyMesh = kit.mesh({ attributes: [{ loc: 0, size: 3, buffer: bodyVb, stride: STRIDE, offset: 0 }, { loc: 1, size: 1, buffer: bodyVb, stride: STRIDE, offset: 8 }], index: new Uint16Array(bg.ix) });
  const bodyProg = kit.program('player shadow', `
layout(location=0) in vec3 aPos; layout(location=1) in float aSide;
uniform vec4 uAt; uniform vec4 uGait; uniform float uUp;    // x, y, cos, sin; cm off the ground | swing -1..1, how fast it swings -1..1, sideways cm, forward cm
void main(){
  vec3 p = aPos; float low = 1.0 - clamp(p.z/${G(ART.body.hip[2])}, 0.0, 1.0), high = clamp((p.z - 80.0)/60.0, 0.0, 1.0);
  if (aSide != 0.0) { p.x += aSide*uGait.x*${G(ART.body.stride)}*low; p.z += max(aSide*uGait.y, 0.0)*${G(ART.body.step)}*low; }
  p.x += uGait.w*high; p.y += uGait.z*high;
  gl_Position = uSunVP*vec4(uAt.xy + vec2(p.x*uAt.z - p.y*uAt.w, p.x*uAt.w + p.y*uAt.z), p.z + uUp, 1.0);
}`, 'void main(){}');
  const bodyAt = new Float32Array(4), gait = new Float32Array(4);

  // ───────────── The blower's air: streaks that leave the nozzle, come down and skim the ground, fanning out ─────────────
  const SEG = 14, strip = new Float32Array((SEG + 1) * 4);
  for (let i = 0; i <= SEG; i++) strip.set([i / SEG, -1, i / SEG, 1], i * 4);
  const jetMesh = kit.mesh({ mode: gl.TRIANGLE_STRIP, attributes: [{ loc: 0, size: 2, data: strip }] });
  const jetProg = kit.program('blower air', `
layout(location=0) in vec2 aPos; uniform vec4 uTip; uniform vec4 uJet;   // nozzle's mouth, yaw | reach, half angle, strength
out float vA; out float vE; out vec3 vW;
vec3 path(float d, float k, float h1, float h2, float h3){
  float q = d/uJet.x, a = uTip.w + (h2*2.0 - 1.0)*uJet.y + 0.05*sin(d*0.022 + k*2.0 - uTime*6.0)*q;
  vec3 p = vec3(uTip.xy + vec2(cos(a), sin(a))*d, 0.0); p.z = mix(uTip.z + (h1 - 0.5)*3.0, mix(${F2(J.height, 0)}, ${F2(J.height, 1)}, h3*h3), smoothstep(0.0, ${G(J.land)}, q)); return p;
}
void main(){
  float k = float(gl_InstanceID), h1 = hash21(vec2(k, 3.3)), h2 = hash21(vec2(k, 7.7)), h3 = hash21(vec2(k, 12.1));
  float f = fract(uTime*${G(J.speed)}*(0.75 + 0.5*h3) + h1), d = clamp(f*(uJet.x + ${G(J.length)}) - ${G(J.length)}*(1.0 - aPos.x), 0.0, uJet.x), q = d/uJet.x;
  vec3 p = path(d, k, h1, h2, h3), dir = path(d + 1.0, k, h1, h2, h3) - p;
  float w = mix(${F2(J.width, 0)}, ${F2(J.width, 1)}, q)*(0.5 + 0.5*h1)*(0.2 + 0.8*sin(aPos.x*3.14159)), px = length(p - uEye)*2.0/(uP[1][1]*uResolution.y), thin = min(1.0, w/px);
  p += normalize(cross(dir, uEye - p))*(aPos.y*max(w, px));
  vA = thin*smoothstep(0.0, 0.5, aPos.x)*(1.0 - smoothstep(0.85, 1.0, aPos.x))*smoothstep(0.0, 0.04, q)*(1.0 - smoothstep(0.5, 1.0, q))*uJet.z*${G(J.opacity)};
  vE = aPos.y; vW = p; gl_Position = uVP*vec4(p, 1.0);
}`, `
in float vA; in float vE; in vec3 vW; out vec4 o;
void main(){ float e = 1.0 - vE*vE; o = vec4(applyFog(${G(look.air.blower.color)}*min(uSunColor*0.20 + uSkyAmbient*0.75, vec3(1.05)), vW), vA*e*e); }`);
  const tip = new Float32Array(4), jetU = new Float32Array(4);

  // ───────────── The vacuum's air: streaks that skim the ground, gather and rise into the nozzle ─────────────
  const draughtProg = kit.program('vacuum air', `
layout(location=0) in vec2 aPos; uniform vec4 uMouth; uniform vec4 uCone; uniform vec2 uAt;     // mouth, yaw | reach, half angle, strength, cm from the player to where it pulls | player
out float vA; out float vE; out vec3 vW;
vec3 path(float u, float h1, float h2, float h3){
  float a = uMouth.w + (h2*2.0 - 1.0)*uCone.y*1.05; vec2 at = uAt + vec2(cos(uMouth.w), sin(uMouth.w))*uCone.w, from = at + vec2(cos(a), sin(a))*uCone.x*(0.45 + 0.5*h3);
  float e = u*u*(1.6 - 0.6*u); vec2 q = mix(from, uMouth.xy, e); q += vec2(-sin(a), cos(a))*sin(u*7.0 + h1*6.0)*5.0*(1.0 - e);
  return vec3(q, mix(mix(${F2(UD.height, 0)}, ${F2(UD.height, 1)}, h1), uMouth.z, smoothstep(${G(UD.lift)}, 1.0, e)));
}
void main(){
  float k = float(gl_InstanceID), h1 = hash21(vec2(k, 2.9)), h2 = hash21(vec2(k, 8.3)), h3 = hash21(vec2(k, 14.7));
  float f = fract(uTime*${G(UD.speed)}*(0.75 + 0.5*h3) + h1)*${G(1 + UD.length)}, u = clamp(f - ${G(UD.length)}*(1.0 - aPos.x), 0.0, 1.0);
  vec3 p = path(u, h1, h2, h3), dir = path(u + 0.01, h1, h2, h3) - p;
  float w = mix(${F2(UD.width, 0)}, ${F2(UD.width, 1)}, u)*(0.6 + 0.6*h1)*(0.2 + 0.8*sin(aPos.x*3.14159)), px = length(p - uEye)*2.0/(uP[1][1]*uResolution.y), thin = min(1.0, w/px);
  p += normalize(cross(dir, uEye - p) + vec3(0.0, 0.0, 1e-5))*(aPos.y*max(w, px));
  vA = thin*smoothstep(0.0, 0.6, aPos.x)*(1.0 - smoothstep(0.88, 1.0, aPos.x))*smoothstep(0.0, 0.25, u)*(1.0 - smoothstep(0.93, 1.0, u))*uCone.z*${G(UD.opacity)};
  vE = aPos.y; vW = p; gl_Position = uVP*vec4(p, 1.0);
}`, `
in float vA; in float vE; in vec3 vW; out vec4 o;
void main(){ float e = 1.0 - vE*vE; o = vec4(applyFog(${G(look.air.suction.color)}*min(uSunColor*0.20 + uSkyAmbient*0.75, vec3(1.05)), vW), vA*e*e); }`);
  const coneU = new Float32Array(4), standAt = new Float32Array(2);

  // ───────────── Pieces in the air between nozzle and ground. view.litter's own part draws only what lies there ─────────────
  const MOST = 64, lump = buildLump(), airData = new Float32Array(MOST * 5), airBuf = kit.buffer(airData, gl.DYNAMIC_DRAW), lumpVb = kit.buffer(lump.v), LT = look.litter;
  const airMesh = kit.mesh({ attributes: [{ loc: 0, size: 3, buffer: lumpVb, stride: STRIDE, offset: 0 }, { loc: 1, size: 3, buffer: lumpVb, stride: STRIDE, offset: 3 }, { loc: 2, size: 4, buffer: airBuf, stride: 5, offset: 0, divisor: 1 }, { loc: 3, size: 1, buffer: airBuf, stride: 5, offset: 4, divisor: 1 }], index: lump.ix });
  const AIR = `
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aN; layout(location=2) in vec4 aAt; layout(location=3) in float aSh;
vec3 put(out vec3 n){ float s = fract(aSh), a = uTime*${G(ART.aloft.spin)} + s*50.0, c = cos(a), d = sin(a); mat3 m = mat3(c, 0.0, -d, 0.0, 1.0, 0.0, d, 0.0, c)*mat3(cos(s*40.0), sin(s*40.0), 0.0, -sin(s*40.0), cos(s*40.0), 0.0, 0.0, 0.0, 1.0);
  n = m*aN; return aAt.xyz + m*(aPos*(int(aSh) == 1 ? vec3(0.8, 0.8, 1.15) : vec3(1.0)))*aAt.w; }
`;
  const airProg = kit.program('pieces in the air', AIR + `out vec3 vW; out vec3 vN; flat out float vSh; out float vZ;
void main(){ vW = put(vN); vSh = aSh; vZ = aPos.z; gl_Position = uVP*vec4(vW, 1.0); }`, `in vec3 vW; in vec3 vN; flat in float vSh; in float vZ; out vec4 o;
void main(){ int t = int(vSh); float s = fract(vSh); vec3 c = ${G(LT.paper.color)};
  if (t == 1) c = abs(vZ) > 0.8 ? ${G(LT.can.metal)} : s < 0.33 ? ${G(LT.can.paint[0])} : s < 0.66 ? ${G(LT.can.paint[1])} : ${G(LT.can.paint[2])};
  else if (t == 2) c = s < 0.33 ? ${G(LT.bag.colors[0])} : s < 0.66 ? ${G(LT.bag.colors[1])} : ${G(LT.bag.colors[2])};
  else if (t == 3) c = ${G(LT.apple.skin)}; else if (t == 4) c = ${G(LT.foam.color)};
  o = vec4(applyFog(lit(c, normalize(vN), vW), vW), 1.0); }`);
  const airDepth = kit.program('pieces in the air shadow', AIR + 'void main(){ vec3 n; gl_Position = uSunVP*vec4(put(n), 1.0); }', 'void main(){}');

  // ───────────── Bristles: one tuft, instanced. gl_InstanceID → row and column, so widening the head only adds instances ─────────────
  const tuft = buildTuft();
  const tuftMesh = kit.mesh({ attributes: [{ loc: 0, size: 4, data: tuft.v }], index: tuft.ix });
  const tuftProg = kit.program('broom bristles', `
layout(location=0) in vec4 aT;           // angle, height 0 root … 1 tip, spread, across (strands)
uniform mat4 uHead; uniform vec3 uRow;   // tufts per row, spacing, half width
uniform vec4 uBend;                      // bend (rad), sideways drag (cm), splay 0..1, 1 on the ground
out vec3 vW; out vec3 vN; out vec4 vT; flat out vec2 vSeed;
void main(){
  int row = gl_InstanceID % ${BR.rows}, col = gl_InstanceID / ${BR.rows};
  vec2 id = vec2(float(col) - floor(uRow.x*0.5), float(row)); float s1 = hash21(id + 3.7), s2 = hash21(id*1.7 + 11.3), s3 = hash21(id*2.3 + 5.1);
  float r = float(row) - ${G((BR.rows - 1) / 2)}, h = aT.y;
  float y = (float(col) - (uRow.x - 1.0)*0.5)*uRow.y + (s1 - 0.5)*0.25;
  float len = ${G(BR.length)}*(1.0 - ${G(BR.worn)}*step(1.0 - ${G(BR.wornShare)}, s2)*(0.4 + 0.6*s3) - 0.02*s1);
  float th = uBend.x + (s2 - 0.5)*${G(BR.jitter)}*(1.0 + abs(uBend.x)) + 0.05*r*uBend.x; th = abs(th) < 1e-3 ? 1e-3 : th;
  // a rod of constant curvature: straight down at the root, turned by th at the tip
  float a = th*h, bx = -len/th*(1.0 - cos(a)), bz = -len/th*sin(a);
  vec3 dir = vec3(-sin(a), 0.0, -cos(a)), fx = vec3(cos(a), 0.0, -sin(a));
  float ang = aT.x + s1*6.2832, rad = mix(${F2(BR.radius, 0)}, ${F2(BR.radius, 1)}*(1.0 + 0.35*uBend.z), h*h)*aT.z*(0.92 + 0.16*s3);
  vec2 cs = vec2(cos(ang), sin(ang));
  float hw = y/max(uRow.z, 1.0), end = sign(hw)*pow(abs(hw), 10.0);
  vec3 p = vec3(r*mix(${G(BR.rootRow)}, ${G(BR.tipRow)}*(1.0 + 0.2*uBend.z), h) + bx, y + (end*${G(BR.endSplay)} + uBend.y)*h*h, ${G(BR.length + 0.3)} + bz);
  p += (fx*cs.x + vec3(0.0, 1.0, 0.0)*cs.y)*rad + (fx*-cs.y + vec3(0.0, 1.0, 0.0)*cs.x)*aT.w*0.34;
  vec3 w = (uHead*vec4(p, 1.0)).xyz;
  if (uBend.w > 0.5) w.z = max(w.z, 0.12 + 0.25*s3*h);                                       // tips lie on the ground, never in it
  vW = w; vN = mat3(uHead)*normalize(fx*cs.x + vec3(0.0, 1.0, 0.0)*cs.y);
  vT = vec4(aT.x*1.6 + aT.w*0.6, h, aT.w, r); vSeed = vec2(s1, s2);
  gl_Position = uVP*vec4(w, 1.0);
}`, `
in vec3 vW; in vec3 vN; in vec4 vT; flat in vec2 vSeed; out vec4 o;
void main(){
  float h = vT.y, s = vT.x*4.5 + vSeed.x*40.0, near = 1.0 - smoothstep(0.35, 1.1, fwidth(s));
  float straw = mix(0.5, vnoise(vec2(s, h*1.3 + vSeed.y*20.0)), near), fine = mix(0.5, vnoise(vec2(s*2.7, h*2.0 + vSeed.x*9.0)), near);
  vec3 alb = mix(${G(C.straw[0])}, ${G(C.straw[1])}, smoothstep(0.02, 0.42, h));
  alb = mix(alb, ${G(C.straw[2])}, smoothstep(0.62, 1.0, h + (straw - 0.5)*0.35));
  alb *= (0.62 + 0.55*straw + 0.25*fine)*(0.86 + 0.28*vSeed.y);
  vec3 n = normalize(vN), V = uEye - vW; if (dot(n, V) < 0.0) n = -n;
  float sh = sunShadow(vW + uSunDir*${G(ART.bristle.shadowSkip)}, n), ao = mix(0.35, 1.0, smoothstep(0.0, 0.5, h))*(0.78 + 0.22*abs(vT.w));
  vec3 c = shade(alb, n, sh)*ao + alb*uSunColor*(${G(ART.strawGlow)}*sh*max(0.0, 0.6 - 0.4*dot(n, uSunDir))*ao);
  o = vec4(applyFog(c, vW), 1.0);
}`);

  // ───────────── Dust: a fixed pool of soft camera-facing puffs, and grass clippings ─────────────
  const N = D.pool, FL = 8, inst = new Float32Array(N * FL), dustBuf = kit.buffer(inst, gl.DYNAMIC_DRAW);
  const px = new Float32Array(N), py = new Float32Array(N), pz = new Float32Array(N), vx = new Float32Array(N), vy = new Float32Array(N), vz = new Float32Array(N),
    age = new Float32Array(N).fill(9), life = new Float32Array(N).fill(1), seed = new Float32Array(N), kind = new Float32Array(N), strength = new Float32Array(N);
  const inI = (loc, size, offset) => ({ loc, size, buffer: dustBuf, stride: FL, offset, divisor: 1 });
  const dustMesh = kit.mesh({ attributes: [{ loc: 0, size: 2, data: kit.QUAD }, inI(1, 4, 0), inI(2, 4, 4)], mode: gl.TRIANGLE_STRIP, count: 4 });
  const dustProg = kit.program('broom dust', `
layout(location=0) in vec2 aQ; layout(location=1) in vec4 aP; layout(location=2) in vec4 aD;   // centre, radius | alpha, seed, kind, age 0..1
out vec2 vQ; out vec3 vW; flat out vec4 vD;
void main(){
  float a = aD.y*6.2832 + aD.w*(aD.z > 0.5 ? 9.0 : 0.7)*(aD.y - 0.5)*2.0, c = cos(a), s = sin(a); vec2 q = aQ; if (aD.z > 0.5) q.x *= 0.32;
  q = vec2(q.x*c - q.y*s, q.x*s + q.y*c);
  vW = aP.xyz + (uCamRight*q.x + uCamUp*q.y)*aP.w; vQ = aQ; vD = aD; gl_Position = uVP*vec4(vW, 1.0);
}`, `
in vec2 vQ; in vec3 vW; flat in vec4 vD; out vec4 o;
void main(){
  vec3 up = vec3(0.0, 0.0, 1.0);
  if (vD.z > 0.5) {
    float r = abs(vQ.x) + vQ.y*vQ.y; if (r > 1.0) discard;
    o = vec4(applyFog(lit(${G(C.clipping)}*(0.7 + 0.6*vD.y), normalize(up + uSunDir), vW), vW), vD.x); return;
  }
  float r2 = dot(vQ, vQ), n = vnoise(vQ*1.7 + vD.y*37.0)*0.65 + vnoise(vQ*3.9 + vD.y*91.0 + vD.w)*0.35;
  float a = vD.x*pow(max(1.0 - r2, 0.0), 1.5)*mix(1.0, smoothstep(0.05, 0.95, n), 0.35 + 0.35*vD.w)*smoothstep(0.0, ${G(D.soft)}, vW.z);
  if (a < 0.003) discard;
  // thin smoke lets the sun through: brighter when looking towards it
  float through = pow(max(dot(normalize(vW - uEye), uSunDir), 0.0), 3.0);
  vec3 alb = mix(${G(C.dust.polluted)}, ${G(C.dust.restored)}, uProg);
  vec3 c = alb*(uSunColor*sunShadow(vW + uSunDir*3.0, up)*(0.40 + 0.45*through) + hemisphere(up));
  o = vec4(applyFog(c, vW), a);
}`);

  // ───────────── Contact: a soft dark patch where the bristles meet the ground ─────────────
  const K = ART.contact, contactProg = kit.program('broom contact', `
layout(location=0) in vec2 aQ; uniform vec4 uC; uniform vec3 uK; out vec2 vP; flat out vec2 vHalf;   // centre, cos, sin | half width, half depth, opacity
void main(){ vHalf = uK.yx; vP = aQ*(vHalf + ${G(K.spread)}); gl_Position = uVP*vec4(uC.xy + vec2(uC.z, uC.w)*vP.x + vec2(-uC.w, uC.z)*vP.y, 0.4, 1.0); }`, `
in vec2 vP; flat in vec2 vHalf; uniform vec3 uK; out vec4 o;
void main(){ vec2 d = max(abs(vP) - vHalf + 1.5, 0.0); float a = 1.0 - smoothstep(0.0, ${G(K.spread + 1.5)}, length(d)); o = vec4(0.0, 0.0, 0.0, uK.z*a*a); }`);
  const contact = new Float32Array(4), contactK = new Float32Array(3);

  // ───────────── State ─────────────
  const parts = new Float32Array(64), arms = new Float32Array(24), size = new Float32Array(3), bendU = new Float32Array(4), rowU = new Float32Array(3), hands = new Float32Array(2);
  let rnd = layout.rng(7), alive = 0, next = 0, owed = 0, tufts = 0;
  let seen = false, lastX = 0, lastY = 0, lastPX = 0, lastPY = 0, lastThrust = 0, lastLift = 1;
  let speed = 0, sideSpeed = 0, walk = 0, stride = 0, shimmyT = 0, bend = 0, bendV = 0, squash = 0, squashV = 0, follow = 0, load = 0, side = 0;
  const damp = (rate, dt) => 1 - Math.exp(-rate * dt), sstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  // Which tool is in the hands (it lags the game's while they are being exchanged), how far down it is, the jet's strength.
  let held = null, drop = 0, blow = 0, raise = 1, strokeFrom = 1, strokeT = 9, wasDown = false;
  const url = new URLSearchParams(globalThis.location ? location.search : ''), demoTool = url.get('demoTool'), demoBlow = url.get('demoBlow'), demoSuck = url.get('demoSuck'), demoFire = url.get('demoFire'), demoLoad = url.get('demoLoad');
  const hose = new Float32Array(12), pulse = new Float32Array(2), gauge = new Float32Array(2);
  const NO_VAC = {};
  let suck = 0, fire = 0, kickBack = 0, lastShots = -1, pulseT = 0, inAir = 0, wearsPack = false;
  const isVac = t => t === 'vac', isBlower = t => t === 'blower' || (layout.TOOL !== undefined && t === layout.TOOL.BLOWER);

  function restBend(m, v) {              // where the bristles want to be
    if (!m.down) return 0;
    if (m.thrust > 0.5) return ART.bend.flick;
    const B = ART.bend, s = Math.max(-1, Math.min(1, v / B.speedRef));
    return Math.max(-B.max, Math.min(B.max, B.rest + B.load * m.load + B.speed * s));
  }
  function greenAt(view, x, y) {
    const cell = view.W / view.GW, gx = Math.min(view.GW - 1, Math.max(0, x / cell | 0)), gy = Math.min(view.GH - 1, Math.max(0, y / cell | 0));
    return view.greenPix[gy * view.GW + gx] / 255;
  }
  // One puff at the bristle line. t: seconds it has already lived. fan: thrown out by a flick.
  function puff(view, hx, hy, c, s, half, speedF, speedS, fan, t) {
    const i = next; next = (next + 1) % N;
    const u = (rnd() * 2 - 1) * half, f = (fan ? 3 : -2) + (rnd() - 0.5) * D.spawnDepth, ang = fan ? (u / half * 0.7 + (rnd() - 0.5) * 0.6) * D.fan : 0;
    px[i] = hx + c * f - s * u; py[i] = hy + s * f + c * u; pz[i] = mix(D.spawnZ[0], D.spawnZ[1], rnd());
    const green = greenAt(view, px[i], py[i]), clip = rnd() < green * D.clipShare; kind[i] = clip ? 1 : 0;
    const out = fan ? mix(D.burstSpeed[0], D.burstSpeed[1], rnd()) : (rnd() - 0.3) * 24, sd = fan ? 0 : (rnd() - 0.5) * 30;
    const vf = speedF * (fan ? 0 : D.carry) + out * Math.cos(ang), vs = speedS * D.carry + out * Math.sin(ang) + sd;
    vx[i] = c * vf - s * vs; vy[i] = s * vf + c * vs;
    vz[i] = clip ? mix(D.clipRise[0], D.clipRise[1], rnd()) : mix(D.rise[0], D.rise[1], rnd());
    age[i] = 0; life[i] = mix(D.life[0], D.life[1], rnd()); seed[i] = rnd(); strength[i] = (0.55 + 0.45 * rnd()) * (1 - 0.6 * green) * (1 - sstep(D.shore[0], D.shore[1], layout.puddleField(px[i], py[i])));
    for (let k = 0; k < 6 && t > 0; k++) move(i, t / 6);
  }
  function move(i, dt) {
    age[i] += dt; const k = Math.exp(-(kind[i] ? 1.2 : D.drag) * dt);
    vx[i] *= k; vy[i] *= k; vz[i] = kind[i] ? vz[i] - D.gravity * dt : vz[i] * Math.exp(-1.1 * dt);
    px[i] += vx[i] * dt; py[i] += vy[i] * dt; pz[i] += vz[i] * dt;
    if (kind[i] && pz[i] < 0.4) { pz[i] = 0.4; vx[i] = vy[i] = vz[i] = 0; }
  }
  const dustRate = (m, v) => (D.rate + D.rateLoad * m.load) * Math.min(1, v / D.speedRef) * Math.sqrt(m.halfWidth / 24);

  // Write a part's matrix: three axes (each forward, left, up of the player) and an origin in player space.
  let ox = 0, oy = 0, oz = 0, yc = 1, ys = 0, backBy = 0, downBy = 0;     // oz: the feet above the ground (the jetpack)                                        // backBy, downBy: lowered to change tools
  function put(o, a0, a1, a2, b0, b1, b2, c0, c1, c2, x, y, z) {
    parts[o] = yc * a0 - ys * a1; parts[o + 1] = ys * a0 + yc * a1; parts[o + 2] = a2; parts[o + 3] = 0;
    parts[o + 4] = yc * b0 - ys * b1; parts[o + 5] = ys * b0 + yc * b1; parts[o + 6] = b2; parts[o + 7] = 0;
    parts[o + 8] = yc * c0 - ys * c1; parts[o + 9] = ys * c0 + yc * c1; parts[o + 10] = c2; parts[o + 11] = 0;
    x -= backBy; parts[o + 12] = ox + yc * x - ys * y; parts[o + 13] = oy + ys * x + yc * y; parts[o + 14] = z - downBy + oz; parts[o + 15] = 1;
  }
  const armPoint = (o, x, y, z) => { x -= backBy; arms[o] = ox + yc * x - ys * y; arms[o + 1] = oy + ys * x + yc * y; arms[o + 2] = z - downBy + oz; };
  // A glove on the pole at point h (player space), the pole running along d, its arm bending through elbow e to shoulder s.
  function hand(k, hx, hy, hz, dx, dy, dz, A, ef, bobZ) {
    const ex = A.elbow[0] + ef, ey = -A.elbow[1], ez = A.elbow[2] * eyeLow() + bobZ, sx = A.shoulder[0], sy = -A.shoulder[1], sz = A.shoulder[2] * eyeLow();
    let bx = ex - hx, by = ey - hy, bz = ez - hz; const t = bx * dx + by * dy + bz * dz;
    bx -= dx * t; by -= dy * t; bz -= dz * t; let l = Math.hypot(bx, by, bz) || 1; bx /= l; by /= l; bz /= l;
    const m = A.side, cx = (dy * bz - dz * by) * m, cy = (dz * bx - dx * bz) * m, cz = (dx * by - dy * bx) * m;     // mirrored for the left hand
    put(32 + 16 * k, bx, by, bz, cx, cy, cz, dx, dy, dz, hx, hy, hz);
    const st = ART.sleeve.start, wx = hx + bx * st + cx, wy = hy + by * st + cy, wz = hz + bz * st + cz, o = 12 * k;
    armPoint(o, wx, wy, wz); armPoint(o + 3, ex, ey, ez); armPoint(o + 6, sx, sy, sz);
    let nx = (ey - wy) * (sz - ez) - (ez - wz) * (sy - ey), ny = (ez - wz) * (sx - ex) - (ex - wx) * (sz - ez), nz = (ex - wx) * (sy - ey) - (ey - wy) * (sx - ex);
    l = Math.hypot(nx, ny, nz); if (l < 1) { nx = 0; ny = 1; nz = 0; l = 1; } nx /= l; ny /= l; nz /= l;
    arms[o + 9] = yc * nx - ys * ny; arms[o + 10] = ys * nx + yc * ny; arms[o + 11] = nz;
    const a = Math.hypot(ex - wx, ey - wy, ez - wz), b = Math.hypot(sx - ex, sy - ey, sz - ez), ch = Math.hypot(sx - wx, sy - wy, sz - wz);
    size[1 + k] = (2 * ch + a + b) / 3;  // length of the curve through them
  }

  function gaitStep(p, dt) {             // how much the player walks (0..1), and where in the step they are
    if (!(dt > 0)) { walk = 0; stride = 0; return; }
    const d = Math.hypot(p.x - lastPX, p.y - lastPY), v = held === null || d > 60 ? 0 : d / Math.max(dt, 1 / 240);
    walk += (Math.min(1, v / P.walkRef) - walk) * damp(Q.walk, dt); stride = (stride + dt * P.bobHz * TAU) % (TAU * 2);
  }
  function strokeStep(m, dt) {           // raise: 0 head on the ground … 1 carried. Down fast and accelerating; up with a little swing
    if (!(dt > 0)) { raise = strokeFrom = clamp01(m.lift); strokeT = 9; wasDown = m.down; return; }
    if (m.down !== wasDown) { wasDown = m.down; strokeFrom = raise; strokeT = 0; }
    strokeT += dt;
    if (m.down) { const u = clamp01(strokeT / P.downTime); raise = strokeFrom * (1 - u * u); }
    else { const u = clamp01(strokeT / P.upTime) - 1, k = P.overshoot; raise = mix(strokeFrom, 1, 1 + (k + 1) * u * u * u + k * u * u); }
  }
  function swapStep(want, dt) {          // lower the one, change it out of sight, raise the other
    if (!(dt > 0) || held === null) { held = want; drop = 0; } else {
      const k = dt / (ART.swap.time / 2);
      if (held !== want) { drop += k; if (drop >= 1) { held = want; drop = Math.max(0, 2 - drop); } } else drop = Math.max(0, drop - k);
    }
    const e = drop * drop * (3 - 2 * drop); backBy = ART.swap.drop[0] * e; downBy = ART.swap.drop[1] * e;
  }
  function motion(view, dt, m, hx, hy) {
    const p = view.player;
    if (!(dt > 0)) {                     // a frozen frame: every spring at rest
      speed = m.down ? P.stillSpeed : 0; sideSpeed = 0; shimmyT = 0; squash = squashV = 0; bendV = 0; side = 0;
      load = m.load; follow = m.thrust; bend = restBend(m, speed);
    } else {
      const inv = 1 / Math.max(dt, 1 / 240); let dx = hx - lastX, dy = hy - lastY;
      if (!seen || Math.hypot(p.x - lastPX, p.y - lastPY) > 60) { dx = dy = 0; }
      const k = damp(Q.speed, dt);
      speed += ((dx * yc + dy * ys) * inv - speed) * k; sideSpeed += ((dy * yc - dx * ys) * inv - sideSpeed) * k;
      load += (m.load - load) * damp(Q.load, dt); follow += (m.thrust - follow) * damp(Q.thrust, dt);
      shimmyT += dt * P.shimmyHz * TAU * Math.min(1, Math.abs(speed) / 60);
      if (m.down && raise < P.landAt && lastLift >= P.landAt) squashV += P.squashKick;
      const steps = Math.ceil(dt * 240), h = dt / steps, target = restBend(m, speed) + ART.bend.squash * squash * (m.down ? 1 : 0);
      for (let i = 0; i < steps; i++) {  // small steps keep the springs stable at any frame rate
        bendV += ((target - bend) * ART.bend.spring - bendV * ART.bend.damp) * h; bend += bendV * h;
        squashV += (-squash * P.squashSpring - squashV * P.squashDamp) * h; squash += squashV * h;
      }
      bend = Math.max(-ART.bend.max, Math.min(ART.bend.max, bend)); squash = Math.max(-1, Math.min(P.squash, squash));
      side += ((m.down ? Math.max(-3, Math.min(3, -sideSpeed * ART.bend.side)) : 0) - side) * damp(Q.side, dt);
    }
  }
  function dust(view, dt, m, hx, hy) {
    if (!(dt > 0)) {                     // a frozen frame: the cloud a steady push (or this instant of the flick) would have made
      rnd = layout.rng(7); age.fill(9); next = 0;
      if (m.down && m.thrust <= 0.5) {
        const n = Math.min(N, Math.round(dustRate(m, P.stillSpeed) * D.life[1]));
        for (let i = 0; i < n; i++) { const t = (i + rnd()) / n * D.life[1], b = P.stillSpeed * t; puff(view, hx - yc * b, hy - ys * b, yc, ys, m.halfWidth, speed, 0, false, t); }
      } else if (m.thrust > 0.5) for (let i = 0; i < D.burst; i++) puff(view, hx - yc * m.thrust * 0.4, hy - ys * m.thrust * 0.4, yc, ys, m.halfWidth, 0, 0, true, 0.07 + 0.05 * rnd());
    } else {
      for (let i = 0; i < N; i++) if (age[i] < life[i]) move(i, dt);
      const v = Math.hypot(speed, sideSpeed);
      if (m.down && raise < P.landAt && v > D.minSpeed) owed += dustRate(m, v) * dt; else owed = 0;
      while (owed >= 1) { owed--; puff(view, hx, hy, yc, ys, m.halfWidth, speed, sideSpeed, false, rnd() * dt); }
      if (m.thrust > 0 && lastThrust <= 0 && m.down) { const n = Math.round(D.burst * Math.min(2, Math.sqrt(m.halfWidth / 24))); for (let i = 0; i < n; i++) puff(view, hx, hy, yc, ys, m.halfWidth, 0, 0, true, 0); }
    }
    showDust(view);
  }
  function showDust(view) {
    const peak = mix(D.alpha, D.alphaClean, clamp01(view.prog)); alive = 0;
    for (let i = 0; i < N; i++) {
      const t = age[i] / life[i]; if (t >= 1) continue;
      const o = alive++ * FL, clip = kind[i] > 0.5;
      inst[o] = px[i]; inst[o + 1] = py[i]; inst[o + 2] = pz[i]; inst[o + 3] = clip ? D.clipSize : mix(D.size[0], D.size[1], 1 - (1 - t) * (1 - t)) * (0.75 + 0.5 * seed[i]);
      inst[o + 4] = clip ? 1 - sstep(0.75, 1, t) : peak * strength[i] * sstep(0, 0.12, t) * (1 - t) * 1.35; inst[o + 5] = seed[i]; inst[o + 6] = kind[i]; inst[o + 7] = t;
    }
    if (alive) { gl.bindBuffer(gl.ARRAY_BUFFER, dustBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, inst, 0, alive * FL); }
  }

  function poseBroom(view, dt) {
    const p = view.player, m = view.broom, H = ART.handle, O = ART.hold, lift = raise, ground = Math.max(0, 1 - lift);
    const reach = L.reach + m.thrust - lift * L.liftPullback, hx = p.x + yc * reach, hy = p.y + ys * reach;
    motion(view, dt, m, hx, hy); dust(view, dt, m, hx, hy);

    // ── head
    const bobA = Math.sin(stride), swayA = Math.sin(stride * 0.5), breath = Math.sin(view.time * P.breatheHz * TAU) * P.breathe * (1 - walk);
    const bob = lift * (P.carryUp + bobA * P.bob * walk + breath), th = Math.abs(bend) < 1e-3 ? 1e-3 : bend;
    const dip = BR.length * (1 - Math.sin(th) / th), trail = BR.length / th * (1 - Math.cos(th));     // bent bristles are shorter, and end further back
    const jab = m.down ? clamp01(m.thrust / E.jabAt) : 0, tilt = lift * P.carryTilt + ground * (P.loadTilt * load) + jab * P.flickTilt;
    const shim = Math.sin(shimmyT) * load * ground, yaw = shim * P.shimmyYaw + lift * (P.carryYaw + walk * swayA * P.swayYaw), roll = lift * (P.carryRoll + walk * swayA * P.bobRoll);
    const ct = Math.cos(tilt), st = Math.sin(tilt), cy = Math.cos(yaw), sy = Math.sin(yaw), cr = Math.cos(roll), sr = Math.sin(roll);
    // bristles tip forward with +tilt: up leans back, forward leans up
    const fx = ct * cy, fy = ct * sy, fz = st, ux0 = -st * cy, uy0 = -st * sy, uz0 = ct, lx0 = -sy, ly0 = cy;
    const lx = lx0 * cr + ux0 * sr, ly = ly0 * cr + uy0 * sr, lz = uz0 * sr, ux = ux0 * cr - lx0 * sr, uy = uy0 * cr - ly0 * sr, uz = uz0 * cr;
    const piv = BR.length + ART.block.height / 2, cz = piv + lift * L.liftHeight + bob - ground * (dip * E.dip + squash + E.sink);
    const x0 = reach + ground * trail * E.lead - ux * piv, y0 = shim * P.shimmy + lift * walk * swayA * P.swayWalk - uy * piv, z0 = cz - uz * piv;
    put(0, fx, fy, fz, lx, ly, lz, ux, uy, uz, x0, y0, z0);

    // ── handle: rigid, pointed from its seat on the block towards the grip
    const jx = x0 - fx * H.back + ux * H.seat, jy = y0 - fy * H.back + uy * H.seat, jz = z0 - fz * H.back + uz * H.seat, gr = L.handle.grip;
    let dx = gr.fwd + O.carry[0] * lift + O.follow[0] * follow - jx, dy = -(gr.right + O.carry[1] * lift + O.follow[1] * follow) - jy, dz = gr.z * eyeLow() + O.carry[2] * lift + O.follow[2] * follow + bob * 0.6 - jz;
    const reachUp = Math.hypot(dx, dy, dz); dx /= reachUp; dy /= reachUp; dz /= reachUp;
    let qx = -dy, qy = dx; const ql = Math.hypot(qx, qy) || 1; qx /= ql; qy /= ql;                   // horizontal, across the pole
    put(16, -qy * dz, qx * dz, qy * dx - qx * dy, qx, qy, 0, dx, dy, dz, jx, jy, jz);
    const up = Math.min(reachUp + O.topPast, H.length - O.endGap), low = up - mix(O.gapDown, O.gapCarry, lift), ef = O.elbowFollow * O.follow[0] * follow;
    hand(0, jx + dx * low, jy + dy * low, jz + dz * low, dx, dy, dz, O.lower, ef, bob * 0.4);
    hand(1, jx + dx * up, jy + dy * up, jz + dz * up, dx, dy, dz, O.upper, ef, bob * 0.4);
    hands[0] = ART.wornAt[0]; hands[1] = ART.wornAt[1];     // the worn patches stay put on the wood

    size[0] = m.halfWidth;
    const perRow = Math.min(Math.floor(BR.maxTufts / BR.rows), Math.max(2, Math.round((2 * m.halfWidth - 2) / BR.spacing) + 1));
    rowU[0] = perRow; rowU[1] = (2 * m.halfWidth - 2) / (perRow - 1); rowU[2] = m.halfWidth; tufts = perRow * BR.rows;
    bendU[0] = bend; bendU[1] = side; bendU[2] = clamp01(Math.max(0, squash) / P.squash + load * 0.4) * ground; bendU[3] = lift < E.clampBelow ? 1 : 0;
    contact[0] = hx - yc * trail * E.contactLag; contact[1] = hy - ys * trail * E.contactLag; contact[2] = yc; contact[3] = ys;
    contactK[0] = m.halfWidth; contactK[1] = L.radius; contactK[2] = K.alpha * sstep(E.contactBelow, 0, lift);
    lastX = hx; lastY = hy;
  }

  function poseBlower(view, dt) {
    const p = view.player, B = W, want = demoTool ? +(demoBlow || 0) : Number.isFinite(view.blowing) ? view.blowing : view.acting ? 1 : 0;
    blow = dt > 0 ? blow + (clamp01(held === 1 && drop < 0.2 ? want : 0) - blow) * damp(B.spin, dt) : clamp01(want);
    const t = view.time * B.shakeHz, breath = Math.sin(view.time * P.breatheHz * TAU) * P.breathe * (1 - walk), sh = blow * B.shake[1];
    const pitch = B.pitch + sh * Math.sin(t * 5.1), yaw = B.yaw + sh * Math.sin(t * 6.7 + 1), cp = Math.cos(pitch), sp = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw);
    const x = B.at[0] - blow * (B.kick + B.shake[0] * Math.sin(t * 7.3)), y = -B.at[1] + walk * Math.sin(stride * 0.5) * B.sway + blow * B.shake[0] * Math.sin(t * 5.9 + 2), z = B.at[2] + breath + walk * Math.sin(stride) * P.bob * B.bob;
    const fx = cp * cy, fy = cp * sy, fz = sp, ux = -sp * cy, uy = -sp * sy, uz = cp;               // left is (-sy, cy, 0)
    put(0, fx, fy, fz, -sy, cy, 0, ux, uy, uz, x, y, z); size[0] = 0;
    const px0 = B.right, pz0 = B.grip.z, l = 1 / Math.hypot(1, B.side.rise), ly = B.left, lz = B.left * B.side.rise, lx = B.side.x;
    hand(1, x + fx * px0 + ux * pz0, y + fy * px0 + uy * pz0, z + fz * px0 + uz * pz0, fx, fy, fz, B.arms.upper, 0, breath);
    hand(0, x + fx * lx - sy * ly + ux * lz, y + fy * lx + cy * ly + uy * lz, z + fz * lx + uz * lz,
      (sy - ux * B.side.rise) * l, (-cy - uy * B.side.rise) * l, -uz * B.side.rise * l, B.arms.lower, 0, breath);
    // ── the air
    const m = B.tube[7][0], tx = x + fx * m - backBy, ty = y + fy * m;
    tip[0] = ox + yc * tx - ys * ty; tip[1] = oy + ys * tx + yc * ty; tip[2] = z + fz * m - downBy; tip[3] = p.yawSim;
    const told = view.blower || {}; jetU[0] = told.range > 0 ? told.range : J.reach; jetU[1] = told.halfAngle > 0 ? told.halfAngle : J.half; jetU[2] = blow;
    if (dt > 0) { for (let i = 0; i < N; i++) if (age[i] < life[i]) move(i, dt); owed = blow > 0.1 ? owed + J.puffs * blow * dt : 0; while (owed >= 1) { owed--; kick(view, rnd() * dt); } }
    else { rnd = layout.rng(7); age.fill(9); next = 0; for (let i = Math.round(J.puffs * D.life[1] * blow); i > 0; i--) kick(view, rnd() * D.life[1]); }
    showDust(view); contactK[2] = 0;
  }
  function hosePoint(o, a, b, c, ox, oy, yc, ys, backBy, downBy) { a -= backBy; hose[o] = ox + yc * a - ys * b; hose[o + 1] = oy + ys * a + yc * b; hose[o + 2] = c - downBy; }      // one point of the hose's curve
  function poseVac(view, dt) {
    const p = view.player, B = U, V = view.vac || NO_VAC, demo = isVac(demoTool), up1 = drop < 0.2, wantS = demo ? +(demoSuck || 0) : V.sucking || 0, wantF = demo ? +(demoFire || 0) : V.firing || 0;
    suck = dt > 0 ? suck + (clamp01(up1 ? wantS : 0) - suck) * damp(B.spin, dt) : clamp01(wantS); fire = clamp01(wantF);
    const shots = demo ? Math.floor(view.time * 8) * (fire > 0 ? 1 : 0) : V.shots || 0, news = lastShots < 0 ? 0 : Math.max(0, Math.min(3, shots - lastShots)); lastShots = shots;
    if (dt > 0) { kickBack = Math.min(1.4, kickBack * Math.exp(-B.recoil.fade * dt) + news); pulseT += dt * B.pulse.speed * (fire > 0.5 ? -1 : 1); } else { kickBack = fire * 0.7; pulseT = view.time * B.pulse.speed; }
    pulse[0] = pulseT % (TAU * 100); pulse[1] = B.pulse.swell * Math.max(suck, fire); gauge[0] = demo && demoLoad !== null ? clamp01(+demoLoad) : clamp01((V.load || 0) / (V.capacity || 1)); gauge[1] = demo && demoLoad !== null ? (+demoLoad >= 1 ? 1 : 0) : V.full ? 1 : 0;
    const run = Math.max(suck, fire * 0.5), t = view.time * B.shakeHz, breath = Math.sin(view.time * P.breatheHz * TAU) * P.breathe * (1 - walk), sh = run * B.shake[1];
    const pitch = B.pitch + kickBack * B.recoil.up + sh * Math.sin(t * 5.1), yaw = B.yaw + sh * Math.sin(t * 6.7 + 1), cp = Math.cos(pitch), sp = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw);
    const x = B.at[0] - kickBack * B.recoil.back * 0.85 + suck * B.dip * 0.6 + run * B.shake[0] * Math.sin(t * 7.3), y = -B.at[1] + walk * Math.sin(stride * 0.5) * B.sway + run * B.shake[0] * Math.sin(t * 5.9 + 2), z = B.at[2] + breath + walk * Math.sin(stride) * P.bob * B.bob + kickBack * B.recoil.back * 0.5 - suck * B.dip;
    const fx = cp * cy, fy = cp * sy, fz = sp, u0 = -sp * cy, u1 = -sp * sy, cr = Math.cos(B.roll), sr = Math.sin(B.roll);
    const lx = -sy * cr + u0 * sr, ly = cy * cr + u1 * sr, lz = cp * sr, ux = u0 * cr + sy * sr, uy = u1 * cr - cy * sr, uz = cp * cr;       // left, up
    put(0, fx, fy, fz, lx, ly, lz, ux, uy, uz, x, y, z); size[0] = 0;
    const gx = B.right, gz = B.grip.z, k = B.side.rise, l = 1 / Math.hypot(1, k), sx = B.side.x, so = B.left, sz = so * k;
    hand(1, x + fx * gx + ux * gz, y + fy * gx + uy * gz, z + fz * gx + uz * gz, fx, fy, fz, B.arms.upper, 0, breath);
    hand(0, x + fx * sx + lx * so + ux * sz, y + fy * sx + ly * so + uy * sz, z + fz * sx + lz * so + uz * sz, -(lx + ux * k) * l, -(ly + uy * k) * l, -(lz + uz * k) * l, B.arms.lower, 0, breath);
    // ── the hose, from the collar round the player's right to the pack
    const H = B.hose, c0 = B.collar[0] + 1, c1 = c0 - H.leave;
    hosePoint(0, x + fx * c0, y + fy * c0, z + fz * c0, ox, oy, yc, ys, backBy, downBy); hosePoint(3, x + fx * c1, y + fy * c1, z + fz * c1, ox, oy, yc, ys, backBy, downBy); hosePoint(6, H.out[0], H.out[1], H.out[2] + breath, ox, oy, yc, ys, backBy, downBy); hosePoint(9, H.end[0], H.end[1], H.end[2], ox, oy, yc, ys, backBy, downBy);
    // ── the air
    const m = B.shell[B.shell.length - 1][0], tx = x + fx * m - backBy, ty = y + fy * m;
    tip[0] = ox + yc * tx - ys * ty; tip[1] = oy + ys * tx + yc * ty; tip[2] = z + fz * m - downBy; tip[3] = p.yawSim;
    coneU[0] = V.reach || 170; coneU[1] = V.halfAngle || 0.49; coneU[2] = suck; coneU[3] = V.nozzle || 112; standAt[0] = ox; standAt[1] = oy;
    if (dt > 0) { for (let i = 0; i < N; i++) if (age[i] < life[i]) move(i, dt); for (let k = news * UM.puffs; k > 0; k--) muzzle(rnd() * dt); }
    else { rnd = layout.rng(7); age.fill(9); next = 0; if (fire > 0.05) for (let k = UM.puffs * 3; k > 0; k--) muzzle(rnd() * 0.16); }
    owed = 0; showDust(view); contactK[2] = 0;
  }
  function muzzle(t) {                    // one puff out of the mouth, along the nozzle
    const i = next; next = (next + 1) % N; const a = tip[3] + U.yaw + (rnd() - 0.5) * 2 * UM.fan, v = mix(UM.speed[0], UM.speed[1], rnd());
    px[i] = tip[0]; py[i] = tip[1]; pz[i] = tip[2] + (rnd() - 0.5) * 6; vx[i] = Math.cos(a) * v; vy[i] = Math.sin(a) * v; vz[i] = (rnd() - 0.2) * 45;
    kind[i] = 0; age[i] = 0; life[i] = mix(UM.life[0], UM.life[1], rnd()); seed[i] = rnd() * UM.size; strength[i] = 0.5 + 0.4 * rnd(); for (let k = 0; k < 4 && t > 0; k++) move(i, t / 4);
  }
  function showAloft(view) {
    const A = view.vac && view.vac.air; inAir = A ? Math.min(MOST, A.n) : 0; if (!inAir) return;
    for (let i = 0; i < inAir; i++) { const o = i * 5; airData[o] = A.X[i]; airData[o + 1] = A.Y[i]; airData[o + 2] = A.Z[i]; airData[o + 3] = A.R[i]; airData[o + 4] = A.SH[i]; }
    gl.bindBuffer(gl.ARRAY_BUFFER, airBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, airData, 0, inAir * 5);
  }
  function kick(view, t) {               // one puff of dust torn off the ground by the jet
    const i = next; next = (next + 1) % N;
    const q = mix(J.puffAt[0], J.puffAt[1], rnd()), a = tip[3] + (rnd() * 2 - 1) * jetU[1], c = Math.cos(a), s = Math.sin(a), v = mix(J.puffSpeed[0], J.puffSpeed[1], rnd()) * (1.2 - 0.6 * q);
    px[i] = tip[0] + c * q * jetU[0]; py[i] = tip[1] + s * q * jetU[0]; pz[i] = mix(D.spawnZ[0], D.spawnZ[1], rnd());
    const green = greenAt(view, px[i], py[i]), clip = rnd() < green * D.clipShare; kind[i] = clip ? 1 : 0;
    vx[i] = c * v; vy[i] = s * v; vz[i] = clip ? mix(D.clipRise[0], D.clipRise[1], rnd()) : mix(D.rise[0], D.rise[1], rnd());
    age[i] = 0; life[i] = mix(D.life[0], D.life[1], rnd()); seed[i] = rnd(); strength[i] = (0.55 + 0.45 * rnd()) * (1 - 0.6 * green) * (1 - sstep(D.shore[0], D.shore[1], layout.puddleField(px[i], py[i])));
    for (let k = 0; k < 6 && t > 0; k++) move(i, t / 6);
  }

  // Indices from … to of the solid mesh; without the lower glove and its sleeve while that hand blows the gust (gust.js draws it then).
  let away = false;
  function drawSolid(from, to) {
    const b = indexType === gl.UNSIGNED_INT ? 4 : 2, span = (a, z) => { a = Math.max(a, from); z = Math.min(z, to); if (z > a) gl.drawElements(gl.TRIANGLES, z - a, indexType, a * b); };
    if (away) { span(0, handsAt); span((handsAt + sleevesAt) / 2, sleevesAt); span(sleeve2At, to); } else span(from, to);
  }
  function drawMachine() {               // the hands and sleeves, then the blower or the vacuum
    const b = indexType === gl.UNSIGNED_INT ? 4 : 2; gl.bindVertexArray(solid.vao);
    drawSolid(handsAt, solidCount); gl.drawElements(gl.TRIANGLES, held === 2 ? vacCount : blowerCount, indexType, (held === 2 ? vacAt : blowerAt) * b);
  }
  function setSolid(pr) {
    gl.useProgram(pr.p); gl.uniformMatrix4fv(pr.u.uPart, false, parts); gl.uniform3fv(pr.u.uArm, arms); gl.uniform3fv(pr.u.uSize, size); gl.uniform3fv(pr.u.uHose, hose); gl.uniform2fv(pr.u.uPulse, pulse);
  }
  return {
    update(view, dt) {
      away = !!view.gust && view.gust.vis > 0.001;
      const p = view.player, m = view.broom; ox = p.x; oy = p.y; oz = p.z || 0; yc = Math.cos(p.yawSim); ys = Math.sin(p.yawSim);
      gaitStep(p, dt); strokeStep(m, dt); const tool = demoTool || view.tool; swapStep(isVac(tool) ? 2 : isBlower(tool) ? 1 : 0, dt); wearsPack = held === 2 || !!view.vac && view.vac.load > 0; showAloft(view);
      if (held !== 2) { suck = fire = kickBack = 0; lastShots = -1; }
      if (held) { held === 2 ? poseVac(view, dt) : poseBlower(view, dt); load = 0; if (held === 2) blow = 0; } else { poseBroom(view, dt); blow = 0; }
      const half = stride * 0.5;
      bodyAt[0] = ox; bodyAt[1] = oy; bodyAt[2] = yc; bodyAt[3] = ys;
      gait[0] = walk * Math.sin(half); gait[1] = walk * Math.cos(half); gait[2] = walk * Math.sin(half) * ART.body.sway; gait[3] = load * ART.body.lean;
      seen = !held; lastPX = p.x; lastPY = p.y; lastThrust = m.thrust; lastLift = raise;
    },
    drawShadow() {
      gl.useProgram(bodyProg.p); gl.uniform4fv(bodyProg.u.uAt, bodyAt); gl.uniform4fv(bodyProg.u.uGait, gait); gl.uniform1f(bodyProg.u.uUp, oz); gl.bindVertexArray(bodyMesh.vao); gl.drawElements(gl.TRIANGLES, wearsPack ? bg.ix.length : bodyOwn, gl.UNSIGNED_SHORT, 0);
      if (inAir) { gl.useProgram(airDepth.p); airMesh.draw(inAir); }
      setSolid(solidDepth);
      if (held) drawMachine(); else { gl.bindVertexArray(solid.vao); drawSolid(0, blowerAt); }         // with the stand-in for the bristles
    },
    drawOpaque() {
      if (inAir) { gl.useProgram(airProg.p); airMesh.draw(inAir); }
      setSolid(solidProg); gl.uniform2fv(solidProg.u.uHands, hands); gl.uniform2fv(solidProg.u.uGauge, gauge);
      if (held) return drawMachine();
      gl.bindVertexArray(solid.vao); drawSolid(0, solidCount);         // all but the shadow stand-in
      gl.useProgram(tuftProg.p); gl.uniformMatrix4fv(tuftProg.u.uHead, false, parts, 0, 16); gl.uniform3fv(tuftProg.u.uRow, rowU); gl.uniform4fv(tuftProg.u.uBend, bendU);
      tuftMesh.draw(tufts);
    },
    drawTransparent() {
      if (contactK[2] > 0.01) {
        gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-1, -4);
        gl.useProgram(contactProg.p); gl.uniform4fv(contactProg.u.uC, contact); gl.uniform3fv(contactProg.u.uK, contactK); kit.quad.draw();
        gl.disable(gl.POLYGON_OFFSET_FILL);
      }
      if (alive) { gl.useProgram(dustProg.p); dustMesh.draw(alive); }
      if (held && blow > 0.02) { gl.useProgram(jetProg.p); gl.uniform4fv(jetProg.u.uTip, tip); gl.uniform4fv(jetProg.u.uJet, jetU); jetMesh.draw(J.count); }
      if (held === 2 && suck > 0.02) { gl.useProgram(draughtProg.p); gl.uniform4fv(draughtProg.u.uMouth, tip); gl.uniform4fv(draughtProg.u.uCone, coneU); gl.uniform2fv(draughtProg.u.uAt, standAt); jetMesh.draw(UD.count); }
    },
    dispose() {
      solid.dispose(); tuftMesh.dispose(); dustMesh.dispose(); bodyMesh.dispose(); jetMesh.dispose(); airMesh.dispose(); gl.deleteBuffer(airBuf); gl.deleteBuffer(lumpVb); gl.deleteBuffer(vb); gl.deleteBuffer(bodyVb); gl.deleteBuffer(dustBuf);
      for (const pr of [solidProg, solidDepth, tuftProg, dustProg, contactProg, bodyProg, jetProg, draughtProg, airProg, airDepth]) gl.deleteProgram(pr.p);
    },
    stats: { solidTriangles: solidCount / 3, blowerTriangles: blowerCount / 3, vacTriangles: vacCount / 3, bodyTriangles: bg.ix.length / 3, tuftTriangles: tuft.ix.length / 3 },
  };
}
