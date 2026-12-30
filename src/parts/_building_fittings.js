// The pyramid's furniture on the walls: plant shelves, the housings of their screens, of the signs over the doorways and of the boards over
// the lift's doors, the broom's bench and the console beside the oxygen unit. Used by building.js only. Draws: opaque 1, shadow 1 (shelves,
// bench and console; what hangs high up casts none, its shadow would fall in the middle of the room).
//
// Nothing here ever moves, so all of it is one mesh, put in place when it is built. Each thing is described in its own directions, as the
// charger is: u to the right for someone facing it, d out of the wall, z up from the floor.
// The lit faces (_building_screens.js) lie 3.5 cm off the wall: whatever is behind one ends at ART.face, 3 cm.
import { srgb } from '../look.js';
import { ON_SHELF } from './_building_plants.js';

const ART = {
  face: 3,                                                                         // cm off the wall: fronts of screens, signs and boards
  shelf: { thick: 3, lip: { height: 10, thick: 1.6 }, bracket: { u: 48, width: 3, drop: 7.5, out: 23, thick: 0.7 } },       // cm; brackets: from the middle; how far down and out they go
  bezel: { width: 3, bevel: 0.7 },                                                 // round a face, cm
  cable: { r: 0.55, u: 21, d: 1.1, slack: 0.8, clips: [0.25, 0.72] },              // from the screen down between two pots; its unevenness; where its clips are, share of its length
  board: { rim: 1, arm: { u: 34, z: 9, size: 5, into: 2 } },                       // the lift's: edge in the bezel's colour; stub arms: from its middle, along and up; how far they reach into the drum
  bench: {
    top: 72, thick: 3, depth: 30, edge: 0.6, bracket: { u: 66, width: 3, drop: 20, out: 26, thick: 0.8 },       // the worktop
    peg: { z: [76, 160], thick: 2, pitch: 4, hole: 0.42 },                         // the panel; its holes: apart, radius
    hood: { half: 34, z: 150, out: 14, tube: 1.3 },                                // the lamp over it, not lit
    tools: {                                                                       // where they hang: u, z of the top; then each its own, cm
      coils: [[-68, 154, 8.5, 'RUBBER', 0.7, 5], [77, 124, 8.5, 'RUBBER', 0.95, 4], [52, 124, 6.5, 'ROPE', 0.6, 4]],       // radius, what of, thickness, turns
      pan: [-74, 130], head: [67, 151], hammer: [-46, 136], spanners: [[-30, 136, 26], [-22, 136, 21]], saw: [-2, 102],       // the head's straw is shaded for this height; spanners: length
      drivers: [2, 128, [[13, 1.5], [10, 1.3], [15, 1.5], [8, 1.2]]],              // each: length of the blade, thickness of the grip
      chest: [-34, 7, 23, 17, 15], tins: [[56, 12, 5.2, 12], [69, 15, 4, 8]],      // on the worktop: u, from d to d, half width, height; u, d, radius, height
    },
  },
  console: {
    z: [40, 140], depth: 8, edge: 0.8,                                             // a shallow cabinet beside the oxygen unit: bottom and top, how far it stands out (where and how wide: fit.console, the station)
    door: { rim: 3, thick: 1.3, edge: 0.5, hinge: { r: 0.8, half: 4.5, in: 14 } }, // how much of the cabinet shows round it; hinges: half their length, how far from the door's ends
    handle: { u: 17, z: [80, 98], out: 3.4, r: 0.75, foot: 1.3 }, lock: { z: 74, r: 1.3 },        // u from the cabinet's middle
    lamp: { z: 124, w: 26, h: 2.4, rim: 1.1, proud: 0.5 },                         // the status strip in the door, cm; its housing
    vent: { z: [52, 66], half: 15, rows: 5, high: 1.5, out: 0.9 },                 // louvres at the foot of the door
    pipe: { u: -50, d: 3.6, r: 1.4, rise: 153, bend: 4, to: [-27, 144] }, box: { width: 11, depth: 6, z: [137.5, 144.5] },       // the conduit: out of a box on the cabinet's top, over, and down into the oxygen cabinet's top (u, z; see ART.cabinet in _building_charger.js)
  },
  color: {
    wood: [srgb(0.40, 0.255, 0.145), srgb(0.62, 0.43, 0.26)],                      // dark grain, light grain
    bezel: srgb(0.17, 0.18, 0.19), panel: srgb(0.055, 0.06, 0.065), steel: srgb(0.33, 0.35, 0.36), plate: srgb(0.50, 0.53, 0.53), metal: srgb(0.66, 0.67, 0.67),      // steel, metal: as the charger's
    peg: srgb(0.60, 0.56, 0.47), rubber: srgb(0.12, 0.125, 0.13), tube: srgb(0.74, 0.76, 0.74),
    pan: srgb(0.10, 0.38, 0.39), straw: [srgb(0.40, 0.27, 0.12), srgb(0.80, 0.64, 0.36)], block: srgb(0.45, 0.29, 0.16), rope: srgb(0.72, 0.60, 0.42),
  },
  gloss: { wood: 0.12, paint: 0.35, metal: 1.0, power: 40 },            // strength of the lamps' highlight; its narrowness
  wear: 0.16,                                                                      // grime on the paint, as on the charger
};
const TAU = Math.PI * 2, STRIDE = 12;
const M = { WOOD: 0, SHELF: 1, BEZEL: 2, PANEL: 3, STEEL: 4, PLATE: 5, METAL: 6, PEG: 7, RUBBER: 8, TUBE: 9, PAN: 10, STRAW: 11, BLOCK: 12, ROPE: 13 };
export const CONSOLE_LAMP = { z: ART.console.lamp.z, w: ART.console.lamp.w, h: ART.console.lamp.h, out: ART.console.depth + ART.console.door.thick + 0.3 };      // for _building_screens.js, which lights it

export function createFittings({ gl, kit }, building, boards) {
  const g = kit.glsl, A = ART, L = A.color, F = building.fit, { norm3, cross } = kit, v = [], ix = [];
  let at = null;                           // the thing being built: x, y, nx, ny

  // ───────────── Geometry. Vertex: place in the world 3, normal 3, place in the thing's own directions 3, material, how open to the light, a number for the shader
  const turn = (u, d) => [-at.ny * u + at.nx * d, at.nx * u + at.ny * d];
  const put = (p, n, m, open = 1, k = 0) => { const [x, y] = turn(p[0], p[1]), [a, b] = turn(n[0], n[1]); v.push(at.x + x, at.y + y, p[2], a, b, n[2], ...p, m, open, k); return v.length / STRIDE - 1; };
  const quad = (p, n, m, open = 1, k = 0) => { const i = p.map((q, j) => put(q, n, m, Array.isArray(open) ? open[j] : open, k)); ix.push(i[0], i[1], i[2], i[0], i[2], i[3]); };
  // A box, its front edges bevelled by `e`. No back unless asked for: that is against the wall or inside something.
  function box(u0, u1, d0, d1, z0, z1, m, e = 0, { back = false, open = 1, k = 0 } = {}) {
    const f = d1 - e, a = u0 + e, b = u1 - e, c = z0 + e, t = z1 - e, h = Math.SQRT1_2;
    quad([[a, d1, c], [b, d1, c], [b, d1, t], [a, d1, t]], [0, 1, 0], m, open, k);
    quad([[u0, d0, z0], [u0, f, z0], [u0, f, z1], [u0, d0, z1]], [-1, 0, 0], m, open, k); quad([[u1, d0, z0], [u1, f, z0], [u1, f, z1], [u1, d0, z1]], [1, 0, 0], m, open, k);
    quad([[u0, d0, z0], [u1, d0, z0], [u1, f, z0], [u0, f, z0]], [0, 0, -1], m, open, k); quad([[u0, d0, z1], [u1, d0, z1], [u1, f, z1], [u0, f, z1]], [0, 0, 1], m, open, k);
    if (back) quad([[u0, d0, z0], [u1, d0, z0], [u1, d0, z1], [u0, d0, z1]], [0, -1, 0], m, open, k);
    if (!e) return;
    quad([[u0, f, z0], [a, d1, c], [a, d1, t], [u0, f, z1]], [-h, h, 0], m, open, k); quad([[u1, f, z0], [b, d1, c], [b, d1, t], [u1, f, z1]], [h, h, 0], m, open, k);
    quad([[u0, f, z0], [u1, f, z0], [b, d1, c], [a, d1, c]], [0, h, -h], m, open, k); quad([[u0, f, z1], [u1, f, z1], [b, d1, t], [a, d1, t]], [0, h, h], m, open, k);
  }
  // A convex outline in (d, z) or, `flat`, in (u, z), drawn out from a to b
  function prism(a, b, outline, m, flat = false) {
    const P = (q, t) => (flat ? [q[0], t, q[1]] : [t, q[0], q[1]]), N = (x, z) => (flat ? [x, 0, z] : [0, x, z]), n = outline.length, mid = outline.reduce((s, q) => [s[0] + q[0] / n, s[1] + q[1] / n], [0, 0]);
    outline.forEach((q, i) => { const r = outline[(i + 1) % n]; let x = r[1] - q[1], z = q[0] - r[0]; const l = Math.hypot(x, z) || 1; if (x * ((q[0] + r[0]) / 2 - mid[0]) + z * ((q[1] + r[1]) / 2 - mid[1]) < 0) { x = -x; z = -z; } quad([P(q, a), P(r, a), P(r, b), P(q, b)], N(x / l, z / l), m); });
    for (const [t, s] of [[a, -1], [b, 1]]) { const i = outline.map(q => put(P(q, t), flat ? [0, s, 0] : [s, 0, 0], m)); for (let k = 1; k + 1 < n; k++) ix.push(i[0], i[k], i[k + 1]); }
  }
  function tube(path, r, sides, m, closed = false) {
    let side = Math.abs(path[1][1] - path[0][1]) > 0.9 * Math.hypot(...path[1].map((e, k) => e - path[0][k])) ? [0, 0, 1] : [0, 1, 0], was = null, run = 0; const n = path.length;
    path.forEach((p, i) => {
      const a = closed && !i ? path[n - 2] : path[Math.max(0, i - 1)], b = closed && i === n - 1 ? path[1] : path[Math.min(n - 1, i + 1)], t = norm3([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), y = norm3(cross(t, side)); side = norm3(cross(y, t));
      if (i) run += Math.hypot(...p.map((e, k) => e - path[i - 1][k]));
      const now = Array.from({ length: sides + 1 }, (_, k) => { const q = k / sides * TAU, w = [0, 1, 2].map(e => side[e] * Math.cos(q) + y[e] * Math.sin(q)); return put(p.map((e, j) => e + w[j] * r), w, m, 1, run); });
      if (was) for (let k = 0; k < sides; k++) ix.push(was[k], was[k + 1], now[k + 1], was[k], now[k + 1], now[k]); was = now;
      if (!closed && (i === 0 || i === n - 1)) { const w = t.map(e => (i ? e : -e)), o = put(p, w, m); for (let k = 0; k < sides; k++) ix.push(o, put(p.map((e, j) => e + (v[now[k] * STRIDE + 6 + j] - e)), w, m), put(p.map((e, j) => e + (v[now[k + 1] * STRIDE + 6 + j] - e)), w, m)); }
    });
  }
  const rod = (a, b, r, sides, m) => tube([a, b], r, sides, m);
  const hoop = (u, d, z, r, turns, n, spread) => Array.from({ length: turns * n + 1 }, (_, i) => { const a = i / n * TAU + 1.2, w = 1 + 0.045 * Math.sin(i / n * 2.4 + 1); return [u + Math.cos(a) * r * w, d + spread * (0.5 + 0.5 * Math.sin(i / n * 1.9)), z + Math.sin(a) * r * w]; });
  // A dark frame round a flat dark panel, both ending at ART.face. The bevel is on the outside only.
  function bezel(w, h, z) {
    const B = A.bezel, a = w / 2, b = h / 2, o = B.width, e = B.bevel, d = A.face, s = Math.SQRT1_2, U = a + o, Z = b + o;
    quad([[-a, d, z - b], [a, d, z - b], [a, d, z + b], [-a, d, z + b]], [0, 1, 0], M.PANEL);
    for (const [x, y] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const c = (i, k, dd) => (x ? [x * i, dd, z + k] : [k, dd, z + y * i]), [i0, i1, k0, k1] = x ? [a, U, b, Z] : [b, Z, a, U];
      quad([c(i0, -k0, d), c(i1 - e, -k1 + e, d), c(i1 - e, k1 - e, d), c(i0, k0, d)], [0, 1, 0], M.BEZEL);
      quad([c(i1 - e, -k1 + e, d), c(i1, -k1, d - e), c(i1, k1, d - e), c(i1 - e, k1 - e, d)], [x * s, s, y * s], M.BEZEL);
      quad([c(i1, -k1, 0), c(i1, -k1, d - e), c(i1, k1, d - e), c(i1, k1, 0)], [x, 0, y], M.BEZEL, [0.6, 1, 1, 0.6]);
    }
  }
  // A shelf bracket: a leg down the wall, an arm under the board, a gusset between
  function bracket(u, under, B) {
    const w = B.width / 2, t = B.thick; box(u - w, u + w, 0, t, under - B.drop, under, M.STEEL); box(u - w, u + w, t, B.out, under - t, under, M.STEEL);
    prism(u - 0.35, u + 0.35, [[t, under - t], [B.out - 1, under - t], [t, under - B.drop + 0.5]], M.STEEL);
  }

  // ── the plant shelves. First what casts a shadow
  building.shelves.forEach((S, shelf) => {
    at = S; const K = A.shelf, w = S.width / 2, under = S.z - K.thick, front = S.depth - K.lip.thick;
    box(-w, w, 0, front, under, S.z, M.SHELF, 0, { k: shelf }); box(-w, w, front, S.depth, S.z - K.lip.height, S.z, M.WOOD, 0.3, { back: true });
    for (const s of [-1, 1]) bracket(s * K.bracket.u, under, K.bracket);
  });

  // ── the broom's bench
  for (const S of building.stations) if (S.kind === 'broom') {
    at = S; const K = A.bench, P = K.peg, w = S.width / 2, d = P.thick;
    box(-w, w, 0, K.depth, K.top - K.thick, K.top, M.WOOD, K.edge); for (const s of [-1, 1]) bracket(s * K.bracket.u, K.top - K.thick, K.bracket);
    box(-w, w, 0, d, P.z[0], P.z[1], M.PEG);
    // the lamp: a bent sheet over a tube
    const H = K.hood, z = H.z, o = H.out; prism(-H.half, H.half, [[d, z + 9], [d + 5, z + 9], [o, z + 2], [o - 0.6, z + 1.2], [d + 4.6, z + 8], [d, z + 8]], M.STEEL);
    for (const s of [-1, 1]) prism(s * H.half - 0.4, s * H.half + 0.4, [[d, z + 9], [d + 5, z + 9], [o, z + 2], [o, z], [d, z]], M.STEEL);
    rod([-H.half + 0.4, d + 5, z + 3.4], [H.half - 0.4, d + 5, z + 3.4], H.tube, 12, M.TUBE); for (const s of [-1, 1]) rod([s * (H.half - 3.2), d + 5, z + 3.4], [s * (H.half - 0.4), d + 5, z + 3.4], H.tube + 0.35, 12, M.METAL);
    // what hangs there
    const hook = (u, z0, out = 5) => { rod([u, d, z0], [u, d + out, z0], 0.35, 6, M.METAL); rod([u, d + out - 0.3, z0 - 0.2], [u, d + out - 0.3, z0 + 1.6], 0.35, 6, M.METAL); };
    const pan = (u, top) => {              // a dustpan by the loop of its handle, mouth down
      hook(u, top, 4); const q = d + 1.4; tube(Array.from({ length: 15 }, (_, i) => { const t = i / 14 * TAU; return [u + Math.sin(t) * 1.6, q, top - 1.4 + Math.cos(t) * 1.9]; }), 0.45, 6, M.PAN, true);
      prism(q - 0.7, q + 0.7, [[u - 1.3, top - 3], [u + 1.3, top - 3], [u + 1.6, top - 10], [u - 1.6, top - 10]], M.PAN, true);
      prism(d + 0.2, d + 0.9, [[u - 8.5, top - 10], [u + 8.5, top - 10], [u + 10.5, top - 27], [u - 10.5, top - 27]], M.PAN, true); prism(d + 0.9, d + 5.5, [[u - 8.5, top - 9.4], [u + 8.5, top - 9.4], [u + 8.6, top - 10.4], [u - 8.6, top - 10.4]], M.PAN, true);
      for (const s of [-1, 1]) prism(d + 0.9, d + 4.6, [[u + s * 8.5, top - 10], [u + s * 7.8, top - 10], [u + s * 9.8, top - 27], [u + s * 10.5, top - 27]], M.PAN, true);
    };
    const head = (u, top) => {             // a spare broom head on two hooks through its cord
      const half = 19, y = d + 4; for (const s of [-1, 1]) { hook(u + s * 9, top, 5.5); rod([u + s * 9, y, top + 0.4], [u + s * 9, y, top - 3.4], 0.3, 6, M.ROPE); }
      box(u - half, u + half, d + 0.4, d + 7.4, top - 7, top - 3, M.BLOCK, 0.7); rod([u, d + 7.2, top - 5], [u, d + 8.6, top - 5], 1.7, 14, M.METAL);
      prism(u - half + 1, u + half - 1, [[d + 1.2, top - 7], [d + 6.6, top - 7], [d + 7.6, top - 17], [d + 0.3, top - 17]], M.STRAW);
    };
    const coil = (u, top, r, m, thick, turns) => { hook(u, top, 5); tube(hoop(u, d + thick + 0.3, top - r + thick * 0.4, r, turns, 24, 2.4), thick, 7, m); };
    const pin = (u, z) => rod([u, d, z], [u, d + 3.2, z], 0.35, 6, M.METAL), plate = (y, t, outline, m) => prism(y, y + t, outline, m, true);
    const hammer = (u, top) => {           // its head on two pins, the handle down between them
      for (const s of [-1, 1]) pin(u + s * 2, top - 3.4); rod([u, d + 1.7, top - 2], [u, d + 1.7, top - 32], 1.05, 10, M.BLOCK); rod([u, d + 1.7, top - 20], [u, d + 1.7, top - 32.5], 1.35, 10, M.RUBBER);
      box(u - 3.4, u + 3, d + 0.3, d + 3.1, top - 3, top, M.STEEL, 0.4, { back: true }); rod([u + 3, d + 1.7, top - 1.5], [u + 6.2, d + 1.7, top - 1.5], 1.75, 14, M.METAL);
      plate(d + 1, 1.4, [[u - 3.2, top], [u - 3.2, top - 2.6], [u - 7.6, top - 3.6]], M.STEEL);
    };
    const spanner = (u, top, long) => {    // a ring at the top, on a pin; open jaws at the foot
      const y = d + 0.9, k = long / 24, foot = top - long; pin(u, top - 1.3 * k); tube(Array.from({ length: 17 }, (_, i) => { const t = i / 16 * TAU; return [u + Math.sin(t) * 1.7 * k, y, top - 2.2 * k + Math.cos(t) * 1.7 * k]; }), 0.6, 8, M.METAL, true);
      box(u - 0.9 * k, u + 0.9 * k, y - 0.4, y + 0.4, foot + 3.4 * k, top - 4 * k, M.METAL, 0.15, { back: true });
      plate(y - 0.5, 1, [[u - 1, foot + 4.4 * k], [u + 1, foot + 4.4 * k], [u + 2.3 * k, foot + 2.4 * k], [u - 2.3 * k, foot + 2.4 * k]], M.METAL);
      for (const s of [-1, 1]) plate(y - 0.5, 1, [[u + s * 2.3 * k, foot + 2.5 * k], [u + s * 0.9 * k, foot + 2.5 * k], [u + s * 1.1 * k, foot], [u + s * 1.9 * k, foot + 0.3]], M.METAL);
    };
    const drivers = (u, top, list) => {    // a strip of wood with a screwdriver through each of its holes: [length of the blade, thickness of the grip]
      const half = list.length * 3 + 1; box(u - half, u + half, d, d + 5, top - 2, top, M.BLOCK, 0.3);
      list.forEach(([long, r], i) => { const x = u + (i - (list.length - 1) / 2) * 6, y = d + 2.8; rod([x, y, top], [x, y, top + 8.5], r, 10, i % 2 ? M.RUBBER : M.PAN); rod([x, y, top + 8.5], [x, y, top + 9.3], r * 0.7, 10, M.RUBBER); rod([x, y, top - 2], [x, y, top - 2 - long], 0.38, 8, M.METAL); });
    };
    const saw = (u, z) => {                // a handsaw lying along the wall on two pins, teeth down, its grip to the right
      const y = d + 0.7; plate(y - 0.12, 0.24, [[u - 27, z], [u + 14, z], [u + 14, z - 11], [u - 27, z - 4]], M.METAL);
      for (const [a, b, c, e] of [[12.5, 16, -12, 1.2], [22.5, 25.5, -11, 0.4], [16, 22.5, -1.6, 1.2], [16, 22.5, -12, -9.2]]) box(u + a, u + b, y - 0.9, y + 1.1, z + c, z + e, M.BLOCK, 0.4, { back: true });
      pin(u - 20, z - 4.4); pin(u + 19, z - 2);
    };
    const chest = (u, y0, y1, half, high) => {      // a toolbox on the worktop
      const z = K.top, lid = z + high * 0.68; box(u - half, u + half, y0, y1, z, lid, M.PAN, 0.5, { back: true }); box(u - half - 0.4, u + half + 0.4, y0 - 0.4, y1 + 0.4, lid, z + high, M.PAN, 0.9, { back: true });
      for (const s of [-1, 1]) { box(u + s * half * 0.55 - 1.5, u + s * half * 0.55 + 1.5, y1, y1 + 0.9, lid - 2.2, lid + 1.6, M.METAL, 0.2); rod([u + s * 7, (y0 + y1) / 2, z + high - 0.2], [u + s * 7, (y0 + y1) / 2, z + high + 2.6], 0.5, 8, M.METAL); }
      rod([u - 7.6, (y0 + y1) / 2, z + high + 2.8], [u + 7.6, (y0 + y1) / 2, z + high + 2.8], 0.95, 10, M.RUBBER);
    };
    const tin = (u, y, r, high) => { const z = K.top; rod([u, y, z], [u, y, z + high], r, 24, M.STEEL); for (const q of [0.5, high - 0.4]) rod([u, y, z + q - 0.5], [u, y, z + q + 0.5], r + 0.3, 24, M.METAL); };
    const T = K.tools; for (const [u, z, r, m, thick, turns] of T.coils) coil(u, z, r, M[m], thick, turns);
    pan(...T.pan); head(...T.head); hammer(...T.hammer); for (const q of T.spanners) spanner(...q); drivers(...T.drivers); saw(...T.saw); chest(...T.chest); for (const q of T.tins) tin(...q);
  }

  // ── the console beside the oxygen unit
  for (const S of building.stations) if (S.kind === 'air') {
    at = S; const K = A.console, u = F.console.u, w = S.width / 2, [z0, z1] = K.z, d = K.depth, D = K.door, a = w - D.rim, f = d + D.thick, Q = K.pipe, X = K.box, H = K.handle, V = K.vent, L2 = K.lamp;
    box(u - w, u + w, 0, d, z0, z1, M.STEEL, K.edge); box(u - a, u + a, d - 0.1, f, z0 + D.rim, z1 - D.rim, M.PLATE, D.edge);
    for (const z of [z0 + D.rim + D.hinge.in, z1 - D.rim - D.hinge.in]) rod([u - a, d + 0.4, z - D.hinge.half], [u - a, d + 0.4, z + D.hinge.half], D.hinge.r, 10, M.METAL);
    for (const z of H.z) { rod([u + H.u, f, z], [u + H.u, f + 0.3, z], H.foot, 12, M.STEEL); rod([u + H.u, f, z], [u + H.u, f + H.out, z], H.r, 10, M.METAL); }
    rod([u + H.u, f + H.out, H.z[0] - H.r], [u + H.u, f + H.out, H.z[1] + H.r], H.r, 12, M.METAL); rod([u + H.u, f, K.lock.z], [u + H.u, f + 0.5, K.lock.z], K.lock.r, 14, M.METAL);
    { const p = L2.w / 2, q = L2.h / 2, r = L2.rim, e = f + L2.proud; for (const s of [-1, 1]) { box(u + s * (p + r / 2) - r / 2, u + s * (p + r / 2) + r / 2, f, e, L2.z - q - r, L2.z + q + r, M.BEZEL, 0.2); box(u - p, u + p, f, e, L2.z + s * (q + r / 2) - r / 2, L2.z + s * (q + r / 2) + r / 2, M.BEZEL, 0.2); } }
    for (let i = 0; i < V.rows; i++) { const z = V.z[0] + (V.z[1] - V.z[0]) * i / (V.rows - 1); prism(u - V.half, u + V.half, [[f, z + V.high / 2], [f + V.out, z - V.high / 2], [f, z - V.high / 2]], M.PLATE); quad([[u - V.half, f + 0.05, z - V.high / 2 - 0.7], [u + V.half, f + 0.05, z - V.high / 2 - 0.7], [u + V.half, f + 0.05, z - V.high / 2], [u - V.half, f + 0.05, z - V.high / 2]], [0, 1, 0], M.PANEL); }
    box(Q.u - X.width / 2, Q.u + X.width / 2, 0, X.depth, X.z[0], X.z[1], M.STEEL, 0.5);
    const [u1, end] = Q.to, r = Q.bend, turnAt = (cu, from) => Array.from({ length: 7 }, (_, i) => { const t = from - i / 6 * Math.PI / 2; return [cu + Math.cos(t) * r, Q.d, Q.rise - r + Math.sin(t) * r]; });
    tube([[Q.u, Q.d, X.z[1] - 0.5], ...turnAt(Q.u + r, Math.PI), ...turnAt(u1 - r, Math.PI / 2), [u1, Q.d, end - 0.5]], Q.r, 12, M.METAL);
    for (const [q, z] of [[Q.u, X.z[1]], [u1, end]]) rod([q, Q.d, z - 0.2], [q, Q.d, z + 1.8], Q.r + 0.7, 14, M.STEEL);
  }
  const casting = ix.length;

  // ── screens and their cables, signs, boards
  for (const S of building.shelves) {
    at = S; const Q = S.screen, C = A.cable, top = Q.z - Q.h / 2 - A.bezel.width; bezel(Q.w, Q.h, Q.z);
    const n = 16, sag = t => Math.sin(t * Math.PI) * Math.sin(t * 5) * C.slack; tube(Array.from({ length: n + 1 }, (_, i) => { const t = i / n; return [C.u + sag(t), C.d, top + 0.5 + (S.z - top - 0.5) * t]; }), C.r, 8, M.RUBBER);
    for (const t of C.clips) { const z = top + (S.z - top) * t, u = C.u + sag(t); box(u - 1.3, u + 1.3, 0, C.d + C.r + 0.3, z - 0.6, z + 0.6, M.METAL, 0.2); }
    rod([C.u, C.d, S.z], [C.u, C.d, S.z + 1.2], C.r + 0.5, 10, M.STEEL);
  }
  for (const S of building.signs) { at = S; bezel(S.w, S.h, S.z); }
  for (const S of boards) {
    at = S; const K = A.board, w = S.w / 2 + 3, h = S.h / 2 + 3, r = K.rim, d = A.face; box(-w, w, 0, d - 0.02, S.z - h, S.z + h, M.BEZEL, 0.5, { back: true });
    quad([[-w + r, d, S.z - h + r], [w - r, d, S.z - h + r], [w - r, d, S.z + h - r], [-w + r, d, S.z + h - r]], [0, 1, 0], M.PANEL);
    const R = building.core.r, a = K.arm, back = Math.sqrt(R * R - (a.u + a.size / 2) ** 2) - Math.hypot(S.x - building.core.x, S.y - building.core.y) - a.into;      // the drum curves away behind it
    for (const s of [-1, 1]) for (const q of [-1, 1]) box(s * a.u - a.size / 2, s * a.u + a.size / 2, back, 0, S.z + q * a.z - a.size / 2, S.z + q * a.z + a.size / 2, M.STEEL);
  }

  const buf = kit.buffer(new Float32Array(v)), attr = (loc, size, offset) => ({ loc, size, buffer: buf, stride: STRIDE, offset });
  const mesh = kit.mesh({ attributes: [attr(0, 3, 0), attr(1, 3, 3), attr(2, 3, 6), attr(3, 3, 9)], index: new Uint32Array(ix) });

  // ───────────── Shaders
  const K = A.bench, Q = F.shelf, foot = 11.5 * ON_SHELF.rim / 36;      // foot of a pot on the shelf (ART.pot in building.js is 11.5 to a rim of 36)
  const slots = Math.max(1, building.shelves.length * Q.pots), potted = new Float32Array(slots);      // 1 where a pot stands, in the order of view.building.pots
  const prog = kit.program('fittings', `layout(location=0) in vec3 aPos; layout(location=1) in vec3 aN; layout(location=2) in vec3 aAt; layout(location=3) in vec3 aM;
out vec3 vW; out vec3 vN; out vec3 vP; out vec2 vA; flat out int vM;
void main(){ vW = aPos; vN = aN; vP = aAt; vM = int(aM.x + 0.5); vA = aM.yz; gl_Position = uVP*vec4(aPos, 1.0); }`, `
in vec3 vW; in vec3 vN; in vec3 vP; in vec2 vA; flat in int vM; uniform float uPotted[${slots}]; out vec4 o;
void main(){
  vec3 n = normalize(vN), v = normalize(uEye - vW), c; float px = max(length(dFdx(vP)), length(dFdy(vP))), gloss = ${g(A.gloss.paint)}, ao = vA.x, near = 1.0 - smoothstep(0.3, 1.2, px);
  float dirt = vnoise(vP.xz/9.0 + vP.y*0.3)*0.6 + 0.4*vnoise(vP.xz/2.3 + vP.y*0.4), grime = 1.0 - ${g(A.wear)}*dirt*1.2;
  if (vM == ${M.WOOD} || vM == ${M.SHELF}) {                    // boards: grain along u, the same on every side
    vec2 q = vec2(vW.x + vW.y, vP.y + vP.z*1.3); float wave = vnoise(q*vec2(0.022, 0.16)), grain = vnoise(vec2(q.x*0.05, q.y*1.1 + wave*7.0)), fibre = vnoise(vec2(q.x*0.35, q.y*5.0));
    c = mix(${g(L.wood[0])}, ${g(L.wood[1])}, clamp(0.25 + 0.75*grain + (fibre - 0.5)*0.35*near, 0.0, 1.0))*grime; gloss = ${g(A.gloss.wood)};
    if (vM == ${M.SHELF} && n.z > 0.5) {                       // darker at the wall and round the feet of the pots
      vec2 p = vec2(abs(mod(vP.x + ${g(Q.pitch / 2)}, ${g(Q.pitch)}) - ${g(Q.pitch / 2)}), vP.y - ${g(Q.depth / 2)});
      int slot = int(vA.y + 0.5)*${Q.pots} + clamp(int(floor(vP.x/${g(Q.pitch)} + ${g(Q.pots / 2)})), 0, ${Q.pots - 1});
      ao *= (1.0 - 0.40*exp(-vP.y/4.0))*(1.0 - 0.55*uPotted[slot]*exp(-max(length(p) - ${g(foot)}, 0.0)/3.0));
    } else if (vM == ${M.WOOD} && n.z > 0.5) ao *= 1.0 - 0.35*exp(-vP.y/5.0);
    if (n.z < -0.5) ao *= 0.6;
  } else if (vM == ${M.PEG}) {
    c = ${g(L.peg)}*grime*(0.94 + 0.12*vnoise(vP.xz*vec2(3.0, 2.0))*near); gloss = 0.15;
    if (vP.y > ${g(K.peg.thick - 0.05)}) { vec2 p = (fract(vec2(vP.x, vP.z - ${g(K.peg.z[0])})/${g(K.peg.pitch)}) - 0.5)*${g(K.peg.pitch)}; float hole = 1.0 - smoothstep(${g(K.peg.hole)} - 0.5*px, ${g(K.peg.hole)} + 0.5*px, length(p)), far = ${g(Math.PI * K.peg.hole ** 2 / K.peg.pitch ** 2)};
      c *= 1.0 - 0.85*mix(hole, far, smoothstep(0.8, 2.0, px)); }
  } else if (vM == ${M.STRAW}) {
    float s = vnoise(vec2(vP.x*2.6 + vP.y*1.3, vP.z*0.06)), t = smoothstep(0.0, 11.0, ${g(151 - 7)} - vP.z); c = mix(${g(L.straw[0])}, ${g(L.straw[1])}, t*0.8 + 0.2*s)*(1.0 - 0.45*(1.0 - s)*near); gloss = 0.05;
    if (n.z > -0.5 && vP.z < 134.0 + 1.6*vnoise(vec2(vP.x*1.9, vP.y))) c *= 0.8;
  } else if (vM == ${M.METAL}) { c = ${g(L.metal)}*(0.92 + 0.12*vnoise(vP.xz*vec2(0.4, 3.0))); gloss = ${g(A.gloss.metal)}; }
  else if (vM == ${M.RUBBER}) { c = ${g(L.rubber)}*(0.85 + 0.3*vnoise(vec2(vA.y*0.7, 2.0))); gloss = 0.3; }
  else if (vM == ${M.ROPE}) { c = ${g(L.rope)}*mix(0.85, 0.7 + 0.35*smoothstep(-0.5, 0.5, sin(vA.y*5.0 + vP.y*2.0)), near); gloss = 0.0; }
  else if (vM == ${M.BLOCK}) { c = ${g(L.block)}*(0.8 + 0.4*vnoise(vec2(vP.x*0.12, (vP.y + vP.z)*1.4))); gloss = 0.2; }
  else {
    c = vM == ${M.BEZEL} ? ${g(L.bezel)} : vM == ${M.PANEL} ? ${g(L.panel)} : vM == ${M.STEEL} ? ${g(L.steel)} : vM == ${M.PLATE} ? ${g(L.plate)} : vM == ${M.TUBE} ? ${g(L.tube)} : ${g(L.pan)};
    c *= grime;
    if (vM == ${M.PLATE} && vP.y > 1.9) c *= 0.95 + 0.10*vnoise(vP.xz*vec2(0.25, 5.0))*near;                        // brushed
  }
  if (n.z < -0.5 && vM != ${M.WOOD} && vM != ${M.SHELF}) ao *= 0.75;
  float ndl = dot(n, uSunDir), sh = ndl > 0.0 ? sunShadow(vW, n) : 0.0; vec3 r = reflect(-v, n), col = shade(c, n, sh);
  float f = 0.05 + 0.5*pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 5.0); vec2 out2 = normalize(n.xy + 1e-4);
  col += gloss*(f*mix(uGroundAmbient*0.4, uZenith, smoothstep(-0.1, 0.8, r.z)) + uSunColor*(0.25 + 0.75*sh)*0.35*pow(max(dot(r, normalize(uSunDir + vec3(out2*0.9, 0.0))), 0.0), ${g(A.gloss.power)}));      // the lamps hang out in the room, not over the wall
  o = vec4(applyFog(col*ao, vW), 1.0);
}`);
  const depth = kit.program('fittings depth', 'layout(location=0) in vec3 aPos; void main(){ gl_Position = uSunVP*vec4(aPos, 1.0); }', 'void main(){}');
  return {
    update(view) { const { n, G } = view.building.pots; for (let i = 0; i < slots; i++) potted[i] = i < n && G[i] >= 0 ? 1 : 0; },
    drawShadow() { gl.useProgram(depth.p); mesh.range(0, casting); },
    drawOpaque() { gl.useProgram(prog.p); gl.uniform1fv(prog.u.uPotted, potted); mesh.draw(); },
    dispose() { mesh.dispose(); gl.deleteBuffer(buf); for (const p of [prog, depth]) gl.deleteProgram(p.p); },
  };
}
