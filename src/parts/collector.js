// Collector: a friendly machine that eats litter. A riveted steel shaft with shredder drums and an amber glow at the
// bottom, a cream-and-teal enamel housing beyond it (porthole, gauge, exhaust), and a mast with a lamp, an anemometer
// and a pennant. (The rim plate, hazard stripes and reach ring are painted by ground.js.)
//
// Everything is built once, where layout.js puts it, and carried to where view.collector says it stands. Moving bits carry a group number and are posed in the vertex shader (POSE), which the
// colour and the shadow programs share. Draws: opaque 2 (machine, shaft), shadow 1 (machine), transparent 2 (glass, puffs).
import { srgb } from '../look.js';
import { building } from '../building.js';

const ART = {
  // ── colours (as picked on screen)
  cream: srgb(0.84, 0.78, 0.64),           // enamel of the upper housing
  teal: srgb(0.12, 0.46, 0.45),            // enamel of the skirt, pole, lamp hat, valve wheel
  brass: srgb(0.81, 0.63, 0.36),           // trims, bezels, maker's plate, collars
  steel: srgb(0.39, 0.38, 0.36),           // feet, louvres, exhaust
  rubber: srgb(0.17, 0.17, 0.17),          // ribbed duct and foot pads
  flag: srgb(0.10, 0.52, 0.50),            // pennant cloth
  flagStripe: srgb(0.90, 0.84, 0.68),      // the pennant's pale band
  gaugeFace: srgb(0.90, 0.87, 0.77),       // dial
  gaugeMark: srgb(0.14, 0.13, 0.12),       // ticks
  gaugeZones: [srgb(0.25, 0.55, 0.32), srgb(0.88, 0.62, 0.16), srgb(0.76, 0.20, 0.14)],   // dial arc: easy, busy, full
  needle: srgb(0.72, 0.13, 0.09),
  mud: srgb(0.27, 0.21, 0.15),             // splashes low on the housing
  tumble: [srgb(0.82, 0.79, 0.70), srgb(0.62, 0.20, 0.16), srgb(0.24, 0.38, 0.58), srgb(0.76, 0.60, 0.28), srgb(0.48, 0.63, 0.70), srgb(0.28, 0.47, 0.30)],  // shapes behind the porthole
  drum: srgb(0.24, 0.25, 0.26),            // tumbler wall behind the porthole
  shaftSteel: srgb(0.27, 0.28, 0.29),      // plates down the hole
  lipSteel: srgb(0.47, 0.45, 0.42),        // rolled lip and hoops; warm, because the sky light turns it blue
  shredder: srgb(0.42, 0.42, 0.42),        // drums at the bottom
  rust: srgb(0.36, 0.20, 0.11),            // streaks in the shaft
  groundSeen: srgb(0.33, 0.28, 0.20),      // the ground as it appears in reflections
  puff: srgb(0.80, 0.78, 0.74),            // exhaust smoke

  // ── light
  glow: { color: [1.0, 0.42, 0.09], idle: 2.0, busy: 2.7, flash: 1.3, climb: 3.4, reach: 2400, scatter: 0.42 },
                                           // amber at the shaft bottom: HDR tint, level at rest / sucking, extra with `lamp`,
                                           // strength of its light on the walls, falloff area in cm² (bigger = climbs higher), share that wraps round surfaces
  lamp: { idle: [0.32, 1.5, 0.55], flash: [4.6, 6.0, 3.9], glass: [0.62, 0.86, 0.72], halo: 0.09 },  // bulb at rest / at lamp = 1; glass tint; light caught by the glass
  windowLight: { color: [1.0, 0.74, 0.44], idle: 0.55, busy: 0.80 },   // lamp inside the porthole
  enamel: { f0: 0.05, power: 42, spec: 0.55, reflect: 0.8 },          // facing reflectance, highlight tightness and strength, share of the sky mirrored
  metal: { power: 60, spec: 1.1, reflect: 0.95, diffuse: 0.30 },
  specMax: 2.0,                            // cap on any sun highlight (HDR)
  glass: { f0: 0.06, reflect: 1.0, body: 0.10, power: 220 },           // Fresnel, mirror strength, opacity face-on, highlight tightness
  skyMute: 0.55,                           // how far the mirrored sky is pulled towards grey, so steel and brass stay steel and brass
  treeline: 0.55,                          // how dark the horizon band is in reflections
  contact: 0.55,                           // darkness of the soft patch on the ground under the housing

  // ── wear
  mudTop: [44, 26],                        // splash height above ground in cm at prog 0 / prog 1
  scratches: 0.5,                          // strength of scratches in the enamel, 0..1

  // ── motion (radians per second at suckVis = 1; proportional to suckVis)
  speed: { cups: 7.0, drums: 3.2, tumble: 0.55 },                     // tumble: trips round the porthole per second
  gauge: { sweep: 2.1, ease: 5, tremble: 0.03 },                      // half sweep (rad), easing per second, shake (rad)
  flap: { rest: 0.10, open: 0.85, ease: 14 },                          // exhaust flap angles (rad), easing per second
  flutter: { amp: 5.0, waves: 6.5, rate: 6.0, droop: 5 },             // pennant: cm at the tip, phase along it, rad/s, sag in cm
  puffs: { size: [3.2, 15], rise: 46, drift: [14, -9], life: 1.1, gap: 0.15, opacity: 0.75, poseRate: 0.9 },  // cm start/end, cm, cm, s, shortest time between puffs, peak alpha

  // ── sizes (cm). x offsets are measured from the hole's centre, towards the mast
  body: { front: 55, depth: 54, width: 70, bottom: 16, waist: 50, top: 110, corner: 14, topRound: 13 },
  duct: { x: 49, z: 35, r: 7.6, rib: 0.9, ribs: 11, mouthZ: -25, mouthR: 8.5 },
  port: { y: 9, z: 75, r: 14.5, depth: 13, shapes: 18 },
  dial: { y: -19, z: 82, r: 6.4 },
  plate: { y: -18.5, z: 63, w: 12.5, h: 6.5 },
  exhaust: { x: 96, y: 21, r: 3.3, top: 133 },
  mast: { r: 1.9, top: 249, lampR: 8.2, lampZ: 253, cupsZ: 289, cupArm: 13, cupR: 4.2, flagZ: 222, flagLen: 40, flagH: 9 },
  mastIndoors: { top: 209, lampZ: 213, cupsZ: 249, flagZ: 190 },      // shorter, to stand clear of a 280 cm ceiling
  lip: { inner: 0.7, outer: 3.0, height: 2.0 },                       // rolled edge: overhang into the hole, width outside it, height
  shaft: { hopperZ: -78, throatR: 25, throatZ: -86, floorZ: -101, drumR: 8.6, tooth: 2.6, drumX: 11.6, drumZ: -90.5 },
                                           // falling pieces vanish at z = -78, so the hopper starts there
};

const N_PUFF = 8, N_SPRITE = 3;            // puffs alive at once × sprites in each
const M = { CREAM: 0, TEAL: 1, BRASS: 2, STEEL: 3, RUBBER: 4, BULB: 5, FLAG: 6, DIAL: 7, NEEDLE: 8, TUMBLE: 9, DRUM: 10, PLATE: 11 };
const S = { WALL: 0, STEEL: 1, HOPPER: 2, SHREDDER: 3, GLOW: 4, DUCT: 5 };
const GL = { PORT: 0, LAMP: 1, DIAL: 2, CONTACT: 3 };
const G = { STILL: 0, CUPS: 1, NEEDLE: 2, FLAP: 3, FLAG: 4, TUMBLE: 5, DRUM_A: 6, DRUM_B: 7 };
const TAU = Math.PI * 2;

// ───────────── A small modeller: outlines swept along profiles, tubes along paths ─────────────
function modeller({ norm3, cross }) {
  const v = [], idx = [];
  const vert = (p, n, mat, group, u, ao) => { v.push(p[0], p[1], p[2], n[0], n[1], n[2], mat, group, u, ao); return v.length / 10 - 1; };
  const grid = (rows, cols, at) => { for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) { const a = at(i, j), b = at(i, j + 1), c = at(i + 1, j), d = at(i + 1, j + 1); idx.push(a, b, d, a, d, c); } };
  const frame = (o, z = [0, 0, 1], hint = Math.abs(z[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1]) => { z = norm3(z); const y = norm3(cross(z, hint)); return { o, x: cross(y, z), y, z }; };
  const circle = n => Array.from({ length: n }, (_, i) => { const a = i / n * TAU; return [0, 0, Math.cos(a), Math.sin(a)]; });
  function rounded(hx, hy, r, k = 7) {     // rounded rectangle; [centre of the corner, outward normal], so offsets stay exact
    const out = [];
    for (let q = 0; q < 4; q++) for (let i = 0; i <= k; i++) {
      const a = (q + i / k) * Math.PI / 2, sx = q === 0 || q === 3 ? 1 : -1, sy = q < 2 ? 1 : -1;
      out.push([sx * (hx - r), sy * (hy - r), Math.cos(a), Math.sin(a)]);
    }
    return out;
  }
  const place = (F, a, b, c) => [0, 1, 2].map(i => F.o[i] + F.x[i] * a + F.y[i] * b + F.z[i] * c);
  const turn = (F, a, b, c) => [0, 1, 2].map(i => F.x[i] * a + F.y[i] * b + F.z[i] * c);
  // profile: [offset along the outline's normal, height] going up the outside (normals point left of travel → outwards)
  function sweep(F, outline, profile, mat, { group = 0, u = 0, ao = 1, cap = 0 } = {}) {
    const seg = []; for (let i = 0; i + 1 < profile.length; i++) { const a = profile[i + 1][0] - profile[i][0], b = profile[i + 1][1] - profile[i][1], l = Math.hypot(a, b) || 1; seg.push([b / l, -a / l]); }
    const n = outline.length, aoAt = typeof ao === 'function' ? ao : () => ao;
    const row = (k, nn) => { const base = v.length / 10; for (const [px, py, nx, ny] of outline) { const [o, h] = profile[k]; vert(place(F, px + nx * o, py + ny * o, h), norm3(turn(F, nx * nn[0], ny * nn[0], nn[1])), mat, group, u, aoAt(h)); } return base; };
    let end = null;                        // the row the previous segment ended on, if the join is smooth
    for (let i = 0; i < seg.length; i++) {
      const a = end === null ? row(i, seg[i]) : end, nx = seg[i + 1], smooth = nx && nx[0] * seg[i][0] + nx[1] * seg[i][1] > 0.72;
      const b = row(i + 1, smooth ? [nx[0] + seg[i][0], nx[1] + seg[i][1]] : seg[i]);
      grid(1, n, (r, j) => (r ? b : a) + j % n); end = smooth ? b : null;
    }
    if (cap) { const [o, h] = profile[cap > 0 ? profile.length - 1 : 0], nn = turn(F, 0, 0, cap), c = vert(place(F, 0, 0, h), nn, mat, group, u, aoAt(h)), base = c + 1;
      for (const [px, py, nx, ny] of outline) vert(place(F, px + nx * o, py + ny * o, h), nn, mat, group, u, aoAt(h));
      for (let j = 0; j < n; j++) idx.push(c, base + j, base + (j + 1) % n); }
  }
  const arc = (cx, cy, r, a0, a1, k) => Array.from({ length: k + 1 }, (_, i) => { const a = a0 + (a1 - a0) * i / k; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; });
  function tube(path, radius, mat, sides = 12, opt = {}) {
    const P = path.length, { group = 0, u = 0, ao = 1, inward = false } = opt; let ref = null; const base = v.length / 10, s = inward ? -1 : 1;
    for (let i = 0; i < P; i++) {
      const a = path[Math.max(0, i - 1)], b = path[Math.min(P - 1, i + 1)], d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], len = Math.hypot(...d) || 1, t = norm3(d);
      const slope = (radius(Math.min(P - 1, i + 1) / (P - 1)) - radius(Math.max(0, i - 1) / (P - 1))) / len, r = radius(i / (P - 1));
      const y = norm3(cross(t, ref || (Math.abs(t[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1]))), x = cross(y, t); ref = x;
      for (let j = 0; j < sides; j++) { const w = j / sides * TAU, c = Math.cos(w), q = Math.sin(w), rad = [0, 1, 2].map(k => x[k] * c + y[k] * q);
        vert([0, 1, 2].map(k => path[i][k] + rad[k] * r), norm3([0, 1, 2].map(k => s * (rad[k] - t[k] * slope))), mat, group, u, ao); }
    }
    grid(P - 1, sides, (i, j) => base + i * sides + j % sides);
  }
  const rivet = (p, n, r, mat, opt) => sweep(frame(p, n), circle(7), arc(0, -r * 0.35, r, 0.35, Math.PI / 2, 3), mat, opt);
  function blob(c, r, lump, seed, mat, opt) {          // a lumpy little sphere; for the tumbler its centre is posed in the shader
    const nu = 10, nv = 7, base = v.length / 10, { group = 0, u = 0, ao = 1 } = opt;
    const pt = (a, b) => { const d = [Math.sin(b) * Math.cos(a), Math.sin(b) * Math.sin(a), Math.cos(b)], k = r * (1 + lump * Math.sin(d[0] * 3.1 + seed) * Math.cos(d[1] * 3.7 + seed * 2) + lump * 0.6 * Math.sin(d[2] * 4 + seed)); return [d[0] * k, d[1] * k, d[2] * k]; };
    for (let j = 0; j <= nv; j++) for (let i = 0; i < nu; i++) { const a = i / nu * TAU, b = 0.001 + j / nv * (Math.PI - 0.002), p = pt(a, b), e = 0.05, pa = pt(a + e, b), pb = pt(a, b + e);
      let n = norm3(cross([pb[0] - p[0], pb[1] - p[1], pb[2] - p[2]], [pa[0] - p[0], pa[1] - p[1], pa[2] - p[2]])); if (j === 0 || j === nv) n = norm3(p);
      vert([c[0] + p[0], c[1] + p[1], c[2] + p[2]], n, mat, group, u, ao); }
    grid(nv, nu, (i, j) => base + i * nu + j % nu);
  }
  return { v, idx, vert, grid, frame, circle, rounded, sweep, arc, tube, rivet, blob, build: kit => {
    const data = new Float32Array(v), b = kit.buffer(data), at = (loc, size, offset) => ({ loc, size, buffer: b, stride: 10, offset });
    const m = kit.mesh({ attributes: [at(0, 3, 0), at(1, 3, 3), at(2, 4, 6)], index: new Uint32Array(idx) });
    return { draw: m.draw, tris: idx.length / 3, dispose() { m.dispose(); kit.gl.deleteBuffer(b); } };
  } };
}

export function createCollector({ gl, layout, kit }) {
  const K = layout.collector, g = kit.glsl, A = ART, { x: cx, y: cy, intakeR: R0 } = K, mp = layout.mastPos();
  const B = A.body, D = A.duct, Po = A.port, Di = A.dial, Pl = A.plate, Ex = A.exhaust, Ma = layout.ceiling ? { ...A.mast, ...A.mastIndoors } : A.mast, Sh = A.shaft, UP = [0, 0, 1], FACE = [-1, 0, 0];
  const front = cx + B.front, midX = front + B.depth / 2, dialAt = [front - 1.2, cy + Di.y, Di.z], hinge = [cx + Ex.x + Ex.r + 0.6, cy + Ex.y, Ex.top + 0.5];

  // ───────────── The machine ─────────────
  function machine() {
    const m = modeller(kit), Q = Math.PI / 2, base = [midX, cy, 0], up = m.frame(base);
    const shell = m.rounded(B.depth / 2, B.width / 2, B.corner, 8), under = h => 0.55 + 0.45 * Math.min(1, (h - B.bottom) / 14);
    // skirt, waist band, upper housing
    m.sweep(up, shell, [...m.arc(B.corner - 5, B.bottom + 5, 5, -Q, 0, 5), [B.corner, B.waist]], M.TEAL, { ao: under, cap: -1 });
    m.sweep(up, shell, [[B.corner - 1, B.waist - 1.9], ...m.arc(B.corner - 0.4, B.waist, 1.7, -Q, Q, 8), [B.corner - 2, B.waist + 1.8]], M.BRASS);
    m.sweep(up, shell, [[B.corner - 1, B.waist], [B.corner - 1, B.top - B.topRound], ...m.arc(B.corner - 1 - B.topRound, B.top - B.topRound, B.topRound, 0, Q, 9).slice(1)], M.CREAM, { cap: 1 });
    // raised lid seam on top, and rivets along the skirt
    m.sweep(m.frame([midX + 4, cy, B.top]), m.rounded(15, 20, 6, 6), [[6, -0.5], ...m.arc(5.2, 0.4, 0.8, 0, Q, 3)], M.CREAM, { cap: 1 });
    const hy = B.width / 2, hx = B.depth / 2;
    for (const z of [B.waist - 4.6, B.bottom + 7]) {
      for (const y of [-19, -12, 12, 19]) { m.rivet([front, cy + y, z], FACE, 0.95, M.BRASS); m.rivet([front + B.depth, cy + y, z], [1, 0, 0], 0.95, M.BRASS); }
      for (const x of [-11, -3.7, 3.7, 11]) for (const s of [-1, 1]) m.rivet([midX + x, cy + s * hy, z], [0, s, 0], 0.95, M.BRASS);
    }
    // feet: rubber pad, steel leg, flange
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      const F = m.frame([midX + sx * (hx - 10), cy + sy * (hy - 11), 0]), o = m.circle(16);
      m.sweep(F, o, [[5.2, -0.6], [5.4, 1.6], ...m.arc(4.4, 1.6, 1, 0, Q, 3).slice(1), [2.4, 3]], M.RUBBER, { ao: 0.6 });
      m.sweep(F, o, [[2.4, 2.6], [2.4, 13], [4.6, 15], [4.6, 17]], M.STEEL, { ao: h => 0.85 - 0.4 * h / 17 });
    }
    // duct: out of the skirt, over, and down through the ground towards the shaft
    const bend = B.front + 5 - D.x, path = [], P = 90;
    for (let i = 0; i <= P; i++) { const t = i / P, a = Math.min(1, t / 0.55) * Q, down = Math.max(0, t - 0.55) / 0.45; path.push([cx + D.x + bend * (1 - Math.sin(a)), cy, D.z - 13 * (1 - Math.cos(a)) - down * 27]); }
    m.tube(path, t => D.r + D.rib * Math.pow(0.5 + 0.5 * Math.cos(t * D.ribs * TAU), 2), M.RUBBER, 22, { ao: 0.85 });
    m.sweep(m.frame([front - 0.2, cy, D.z], FACE), m.circle(28), [[D.r + 3.4, -1], [D.r + 3.4, 1.2], ...m.arc(D.r + 2.6, 1.2, 0.8, 0, Q, 3).slice(1), [D.r + 0.4, 2], [D.r + 0.4, -1]], M.BRASS);
    for (let i = 0; i < 6; i++) { const a = (i + 0.5) / 6 * TAU; m.rivet([front - 2.1, cy + Math.cos(a) * (D.r + 2), D.z + Math.sin(a) * (D.r + 2)], FACE, 0.6, M.STEEL); }
    m.sweep(m.frame([cx + D.x, cy, 0]), m.circle(28), [[D.r + 2.6, -0.6], [D.r + 2.6, 0.8], ...m.arc(D.r + 1.9, 0.8, 0.7, 0, Q, 3).slice(1), [D.r - 0.2, 1.5]], M.STEEL, { ao: 0.8 });
    // porthole: bezel, bolts, tumbler wall and back, tumbling shapes
    const PF = m.frame([front, cy + Po.y, Po.z], FACE), ring = m.circle(44), r = Po.r;
    m.sweep(PF, ring, [[r + 3.8, -2.5], [r + 3.8, 0.7], ...m.arc(r + 2.2, 0.7, 1.6, 0, Q, 5).slice(1), [r + 1.4, 2.3], ...m.arc(r + 1.2, 1.1, 1.2, Q, Math.PI, 4), [r, -2.4]], M.BRASS);
    for (let i = 0; i < 8; i++) { const a = (i + 0.5) / 8 * TAU; m.rivet([front - 2.2, cy + Po.y + Math.cos(a) * (r + 2.4), Po.z + Math.sin(a) * (r + 2.4)], FACE, 0.75, M.BRASS); }
    m.sweep(PF, ring, [[r + 0.4, -1], [r + 0.4, -Po.depth + 2], [r - 2, -Po.depth], [0, -Po.depth]], M.DRUM, { ao: h => 1 + 0.5 * h / Po.depth });   // travelling inwards: normals face the viewer
    for (let i = 0; i < Po.shapes; i++) { const f = i * 0.618 % 1; m.blob([front + 3.6 + f * (Po.depth - 6), 0, 0], 1.9 + 1.5 * (i * 0.377 % 1), 0.13, i * 1.7, M.TUMBLE, { group: G.TUMBLE, u: i }); }
    // gauge: bezel, face, hub, needle
    const DF = m.frame([front, cy + Di.y, Di.z], FACE), o24 = m.circle(28);
    m.sweep(DF, o24, [[Di.r + 1.5, -3], [Di.r + 1.5, 1.5], ...m.arc(Di.r + 0.5, 1.5, 1, 0, Math.PI, 7).slice(1), [Di.r - 0.5, 0.4]], M.BRASS);
    m.sweep(DF, o24, [[Di.r, 0.6], [0, 0.6]], M.DIAL);
    m.sweep(DF, m.circle(10), [[1.1, 0.5], [1.1, 1.3], [0.7, 1.7], [0, 1.7]], M.BRASS);
    { const z0 = -1.6, z1 = Di.r * 0.80, w = 0.42, X = dialAt[0], y = dialAt[1], z = dialAt[2], a = [[X, y - w, z + z0], [X, y + w, z + z0], [X, y, z + z1], [X - 0.4, y, z + z0]].map(p => p);
      for (const [i, j, k] of [[0, 3, 2], [3, 1, 2], [0, 1, 3]]) { const n = kit.norm3([-1, (a[i][1] + a[j][1]) / 2 - y, 0]), at = [i, j, k].map(q => m.vert(a[q], n, M.NEEDLE, G.NEEDLE, 0, 1)); m.idx.push(...at); } }
    // maker's plate
    m.sweep(m.frame([front, cy + Pl.y, Pl.z], FACE), m.rounded(Pl.h / 2, Pl.w / 2, 1.2, 4), [[1.2, -2], [1.2, 0.5], ...m.arc(0.8, 0.5, 0.4, 0, Q, 2).slice(1)], M.PLATE, { cap: 1 });
    for (const s of [-1, 1]) m.rivet([front - 0.9, cy + Pl.y + s * (Pl.w / 2 - 1.3), Pl.z], FACE, 0.45, M.STEEL);
    // louvres on both sides, valve wheel on the right-hand side as the player sees it
    for (const s of [-1, 1]) for (let i = 0; i < 5; i++) {
      const F = m.frame([midX + 4, cy + s * (hy - 1.6), 62 + i * 5.4], kit.norm3([0, s, -0.9]));
      m.sweep(F, m.rounded(1.5, 11, 1.1, 5), [[1.1, -2.5], [1.1, 1.5], ...m.arc(0.7, 1.5, 0.4, 0, Q, 3).slice(1)], M.STEEL, { cap: 1 });
    }
    { const F = m.frame([midX - 4, cy - hy, 33], [0, -1, 0]), c = m.circle(24);
      m.sweep(F, m.circle(12), [[2.6, -1], [2.6, 1], [1.3, 2], [1.3, 6.4], [0.8, 7], [0, 7]], M.BRASS);
      m.sweep(F, c, m.arc(6.4, 5, 1, -Math.PI, Math.PI, 8), M.TEAL);
      for (let i = 0; i < 5; i++) { const a = i / 5 * TAU + 0.3; m.tube([[midX - 4, cy - hy - 5, 33], [midX - 4 + Math.cos(a) * 6.2, cy - hy - 5, 33 + Math.sin(a) * 6.2]], () => 0.55, M.TEAL, 6); } }
    // exhaust with a hinged rain flap
    const EF = m.frame([cx + Ex.x, cy + Ex.y, 0]), o16 = m.circle(18), er = Ex.r;
    m.sweep(EF, o16, [[er + 2.6, B.top - 4], [er + 2.6, B.top + 0.6], [er + 1.6, B.top + 1.6], [er, B.top + 1.8]], M.BRASS);
    m.sweep(EF, o16, [[er, B.top - 2], [er, Ex.top - 1], ...m.arc(er, Ex.top - 0.6, 0.45, -Q, Q, 4), [er - 0.5, Ex.top - 0.3], [er - 0.5, Ex.top - 14]], M.STEEL);
    m.sweep(EF, o16, [[er, B.top + 6], [er + 1.1, B.top + 6.3], [er + 1.1, B.top + 15.7], [er, B.top + 16]], M.STEEL);
    m.sweep(EF, o16, [[0, Ex.top + 0.2], [er + 0.8, Ex.top + 0.2], [er + 0.8, Ex.top + 0.7], [0, Ex.top + 1.1]], M.BRASS, { group: G.FLAP });
    m.tube([[hinge[0], cy + Ex.y - 1.8, hinge[2]], [hinge[0], cy + Ex.y + 1.8, hinge[2]]], () => 0.6, M.BRASS, 8);

    // ── mast
    const MF = m.frame([mp.x, mp.y, 0]), mr = Ma.r, z0 = Ma.lampZ, lr = Ma.lampR;
    m.sweep(MF, o16, [[6.2, B.top - 3], [6.2, B.top + 0.5], [5, B.top + 1.6], [mr + 1, B.top + 3], [mr + 0.8, B.top + 7], [mr, B.top + 7.6]], M.BRASS);
    m.sweep(MF, m.circle(14), [[mr + 0.25, B.top], [mr, 180], [mr - 0.25, Ma.top]], M.TEAL);
    for (const z of [172, Ma.flagZ + Ma.flagH + 2, Ma.flagZ - Ma.flagH - 2]) m.sweep(MF, m.circle(14), [[mr - 0.1, z - 1.6], [mr + 0.75, z - 1.1], [mr + 0.75, z + 1.1], [mr - 0.1, z + 1.6]], M.BRASS);
    m.sweep(MF, m.circle(24), [[mr - 0.3, z0 - 8], [mr + 1.4, z0 - 6], [lr - 0.8, z0 - 2.4], [lr + 1.1, z0 - 1.6], [lr + 1.1, z0 + 0.6], [lr - 0.6, z0 + 0.9], [0, z0 + 0.9]], M.BRASS);
    m.sweep(MF, m.circle(12), [[2, z0], [2, z0 + 4]], M.STEEL);
    m.blob([mp.x, mp.y, z0 + 8], 4.3, 0, 0, M.BULB, {});
    const top = z0 + 17.5;                 // the hat: a brim that shades the glass, and a low crown
    m.sweep(MF, m.circle(28), [[0, top - 0.6], [lr + 4, top - 2.4], [lr + 4.4, top - 1.9], [lr + 1, top + 0.4], [lr - 2.5, top + 3.2], [2.2, top + 5], [0, top + 5]], M.TEAL);
    for (let i = 0; i < 4; i++) { const a = (i + 0.5) / 4 * TAU, p = (rr, z) => [mp.x + Math.cos(a) * rr, mp.y + Math.sin(a) * rr, z]; m.tube([p(lr + 0.5, z0), p(lr + 1.1, z0 + 6), p(lr + 0.9, z0 + 12), p(lr - 0.4, top - 0.8)], () => 0.38, M.BRASS, 6); }
    m.sweep(MF, m.circle(10), [[0.9, top + 4], [0.7, Ma.cupsZ - 2]], M.STEEL);
    m.sweep(MF, m.circle(12), [[0.7, Ma.cupsZ - 2.4], [1.9, Ma.cupsZ - 1.4], [1.9, Ma.cupsZ + 1], [0.9, Ma.cupsZ + 2.6], [0, Ma.cupsZ + 3]], M.BRASS, { group: G.CUPS });
    for (let i = 0; i < 3; i++) {
      const a = i / 3 * TAU, d = [Math.cos(a), Math.sin(a), 0], t = [-d[1], d[0], 0], c = [mp.x + d[0] * Ma.cupArm, mp.y + d[1] * Ma.cupArm, Ma.cupsZ], q = Ma.cupR;
      m.tube([[mp.x, mp.y, Ma.cupsZ], [mp.x + d[0] * (Ma.cupArm - q + 0.4), mp.y + d[1] * (Ma.cupArm - q + 0.4), Ma.cupsZ]], () => 0.45, M.STEEL, 6, { group: G.CUPS });
      m.sweep(m.frame(c, t), m.circle(16), [...m.arc(0, 0, q, -Q, 0, 6), ...m.arc(0, 0, q - 0.45, 0, -Q, 6)], M.CREAM, { group: G.CUPS });
    }
    // pennant: a flat triangle that the vertex shader waves; `u` is the distance from the pole, 0..1
    { const nu = 22, nv = 4, b0 = m.v.length / 10;
      for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const s = i / nu; m.vert([mp.x, mp.y - mr - s * Ma.flagLen, Ma.flagZ + (j / nv * 2 - 1) * Ma.flagH * (1 - s * 0.97)], [1, 0, 0], M.FLAG, G.FLAG, s, 1); }
      m.grid(nu, nv, (i, j) => b0 + i * (nv + 1) + j); }
    return m.build(kit);
  }

  // ───────────── The shaft: lip, plates, hoops, hopper, shredder drums, glowing floor, end of the duct ─────────────
  function shaft() {
    const m = modeller(kit), F = m.frame([cx, cy, 0]), I = A.lip, wallR = R0 + 0.35, o64 = m.circle(64), o32 = m.circle(32), Q = Math.PI / 2;
    // the lip straddles the edge of the ground's hole, and its outer edge runs under the surface: no gap, no shared plane
    const lipMid = (I.outer - I.inner) / 2, half = (I.outer + I.inner) / 2;
    m.sweep(F, o64, [[R0 + I.outer, -1], ...Array.from({ length: 13 }, (_, i) => { const a = i / 12 * Math.PI; return [R0 + lipMid + Math.cos(a) * half, Math.sin(a) * I.height]; }), [R0 - I.inner, -4.5], [wallR + 0.2, -5]], S.STEEL);
    m.sweep(F, o32, [[wallR, -3], [wallR, Sh.hopperZ]], S.WALL);
    for (const z of [-29 - 24, Sh.hopperZ + 1.4]) m.sweep(F, o64, [[wallR + 0.3, z + 1.7], [wallR - 0.9, z + 1.2], [wallR - 0.9, z - 1.2], [wallR + 0.3, z - 1.7]], S.STEEL);
    m.sweep(F, o32, [[wallR, Sh.hopperZ], [Sh.throatR + 1, Sh.throatZ], [Sh.throatR, Sh.throatZ - 1.4], [Sh.throatR, Sh.floorZ]], S.HOPPER);
    m.sweep(F, o32, [[Sh.throatR, Sh.floorZ], [0, Sh.floorZ]], S.GLOW);
    for (const s of [-1, 1]) {
      const group = s < 0 ? G.DRUM_A : G.DRUM_B, c = [cx + s * Sh.drumX, cy, Sh.drumZ], DF = m.frame(c, [0, 1, 0]), len = 24;
      m.sweep(DF, m.circle(20), [[Sh.drumR - 1.6, -len], [Sh.drumR - 1.6, len]], S.SHREDDER, { group });
      for (let k = 0; k < 7; k++) {        // toothed discs; the two drums' discs interleave
        const n = 9, y = -20 + k * 6.6 + (s > 0 ? 3.3 : 0), outline = [];
        for (let i = 0; i < n; i++) for (const [da, rr] of [[0, 0], [0.42, Sh.tooth], [0.52, Sh.tooth], [0.6, 0]]) { const a = (i + da + k * 0.31) / n * TAU; outline.push([Math.cos(a) * (Sh.drumR + rr - 1), Math.sin(a) * (Sh.drumR + rr - 1), Math.cos(a), Math.sin(a)]); }
        m.sweep({ ...DF, o: [c[0], c[1] + y, c[2]] }, outline, [[0.6, -1.5], [1, -1.1], [1, 1.1], [0.6, 1.5]], S.SHREDDER, { group, cap: 1 });
        m.sweep({ ...DF, o: [c[0], c[1] + y, c[2]] }, outline, [[0.6, -1.5], [0.6, -1.49]], S.SHREDDER, { group, cap: -1 });
      }
    }
    // where the duct comes through the wall
    const DM = m.frame([cx + R0, cy, D.mouthZ], FACE), r = D.mouthR;
    m.sweep(DM, m.circle(30), [[r + 2.6, -2.5], [r + 2.6, 1.4], ...m.arc(r + 1.7, 1.4, 0.9, 0, Q, 3).slice(1), [r + 0.8, 2.3], [r, 1.6], [r, -14], [0, -14]], S.DUCT);
    for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; m.rivet([cx + R0 - 2.2, cy + Math.cos(a) * (r + 1.6), D.mouthZ + Math.sin(a) * (r + 1.6)], FACE, 0.6, S.STEEL); }
    return m.build(kit);
  }

  // ───────────── Glass (and the soft contact patch under the housing) ─────────────
  function glass() {
    const m = modeller(kit), Q = Math.PI / 2, dome = (F, r, h, mat, n) => m.sweep(F, m.circle(n), Array.from({ length: 9 }, (_, i) => { const a = i / 8 * Q; return [Math.cos(a) * r, Math.sin(a) * h]; }), mat);
    { const w = B.depth / 2 + 16, h = B.width / 2 + 16, b = m.v.length / 10; for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) m.vert([midX + i * w, cy + j * h, 0.35], UP, GL.CONTACT, 0, 0, 1); m.idx.push(b, b + 1, b + 3, b, b + 3, b + 2); }
    dome(m.frame([front - 0.4, cy + Po.y, Po.z], FACE), Po.r + 0.4, 3.2, GL.PORT, 40);
    dome(m.frame([front - 1.6, cy + Di.y, Di.z], FACE), Di.r - 0.3, 1.0, GL.DIAL, 24);
    const lr = Ma.lampR, z0 = Ma.lampZ + 0.6;
    m.sweep(m.frame([mp.x, mp.y, z0]), m.circle(44), [[lr - 0.9, 0], [lr, 3], [lr + 0.2, 6.5], [lr - 0.4, 10], [lr - 2, 13.4], [lr - 4.4, 15.4]], GL.LAMP);
    return m.build(kit);
  }

  // ───────────── Shaders ─────────────
  // Everything is modelled where layout.js puts the collector, its machine towards +x. uSeat carries it to where it stands now: xy, how far
  // the hole has moved; zw, cos − 1 and sin of its turn. Only the pyramid's collectors can move: elsewhere the shaders do without.
  const MOVES = !!building && building.kind === 'grid';
  const SEAT = MOVES ? `uniform vec4 uSeat;
vec2 swing(vec2 d){ return vec2(d.x*uSeat.z - d.y*uSeat.w, d.x*uSeat.w + d.y*uSeat.z); }      // what turning adds to a direction …
vec2 unswing(vec2 d){ return vec2(d.x*uSeat.z + d.y*uSeat.w, d.y*uSeat.z - d.x*uSeat.w); }    // … and what turning it back does
vec2 seated(vec2 p){ return p + (swing(p - ${g([cx, cy])}) + uSeat.xy); }
vec3 seated(vec3 p){ return vec3(seated(p.xy), p.z); }
vec3 turned(vec3 n){ n.xy += swing(n.xy); return n; }
vec3 local(vec3 n){ n.xy += unswing(n.xy); return n; }
` : '\n#define seated(p) (p)\n#define turned(n) (n)\n#define local(n) (n)\n';
  const POSE = `
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aN; layout(location=2) in vec4 aD;    // aD: material, group, index, occlusion
uniform vec4 uTurn;      // cups, drums, needle, flap: angles
uniform vec4 uLive;      // tumbler phase, lamp, suckVis, intake radius
${SEAT}vec3 rotX(vec3 v, float a){ float c = cos(a), s = sin(a); return vec3(v.x, c*v.y - s*v.z, s*v.y + c*v.z); }
vec3 rotY(vec3 v, float a){ float c = cos(a), s = sin(a); return vec3(c*v.x + s*v.z, v.y, c*v.z - s*v.x); }
vec3 rotZ(vec3 v, float a){ float c = cos(a), s = sin(a); return vec3(c*v.x - s*v.y, s*v.x + c*v.y, v.z); }
void pose(out vec3 p, out vec3 n){
  p = aPos; n = aN; int g = int(aD.y + 0.5);
  if (g == ${G.CUPS}) { vec3 o = ${g([mp.x, mp.y, 0])}; p = o + rotZ(p - o, uTurn.x); n = rotZ(n, uTurn.x); }
  else if (g == ${G.NEEDLE}) { vec3 o = ${g(dialAt)}; p = o + rotX(p - o, uTurn.z); n = rotX(n, uTurn.z); }
  else if (g == ${G.FLAP}) { vec3 o = ${g(hinge)}; p = o + rotY(p - o, uTurn.w); n = rotY(n, uTurn.w); }
  else if (g == ${G.DRUM_A}) { vec3 o = ${g([cx - Sh.drumX, cy, Sh.drumZ])}; p = o + rotY(p - o, uTurn.y); n = rotY(n, uTurn.y); }
  else if (g == ${G.DRUM_B}) { vec3 o = ${g([cx + Sh.drumX, cy, Sh.drumZ])}; p = o + rotY(p - o, -uTurn.y); n = rotY(n, -uTurn.y); }
  else if (g == ${G.FLAG}) {
    float s = aD.z, w = s*${g(A.flutter.waves)} - uTime*${g(A.flutter.rate)}, w2 = s*${g(A.flutter.waves * 1.7)} - uTime*${g(A.flutter.rate * 1.31)};
    float a = ${g(A.flutter.amp)};
    p.x += a*s*(sin(w) + 0.35*sin(w2)); p.z -= ${g(A.flutter.droop)}*s*s + 0.8*s*sin(w*0.7);
    float slope = a*(sin(w) + 0.35*sin(w2)) + a*s*(${g(A.flutter.waves)}*cos(w) + ${g(A.flutter.waves * 1.7 * 0.35)}*cos(w2));
    n = normalize(vec3(${g(Ma.flagLen)}, slope, 0.0));
  } else if (g == ${G.TUMBLE}) {                       // carried up the wall by the turning drum, then falling back across it
    float i = aD.z, k = fract(uLive.x + i*0.381966), r = ${g(Po.r - 3.6)}*(0.82 + 0.18*fract(i*0.71));
    vec2 lo = vec2(-0.59, -0.81), hi = vec2(0.80, 0.60), q; float up = 0.6;
    if (k < up) { float a = mix(-2.20, 0.64, k/up); q = vec2(cos(a), sin(a)); }
    else { float t = (k - up)/(1.0 - up); q = mix(hi, lo, vec2(t, t*t)) + vec2(0.0, 0.25*t*(1.0 - t)*2.0); }
    q *= 0.62 + 0.38*fract(i*0.47);
    if (mod(i, 2.0) < 0.5) { float a = -1.75 + 0.80*sin(uLive.x*6.2831853*(0.6 + 0.5*fract(i*0.29)) + i*2.4); q = vec2(cos(a), sin(a))*(0.62 + 0.38*fract(i*0.83)); }   // half of them just churn at the bottom
    float a = uLive.x*(5.0 + 3.0*fract(i*0.53)) + i*2.1;
    vec3 c = vec3(0.0, ${g(cy + Po.y)}, ${g(Po.z)}), l = vec3(p.x - (${g(front + 3.6)} + fract(i*0.618)*${g(Po.depth - 6)}), p.yz);
    l = rotX(rotY(l, a*0.7), a); n = rotX(rotY(n, a*0.7), a);
    p = vec3(${g(front + 3.6)} + fract(i*0.618)*${g(Po.depth - 6)} + l.x, c.y - q.x*r + l.y, c.z + q.y*r + l.z);
  }
}`;
  // reflections: no cube map, so the world is a gradient (sky down to the horizon haze, a dark treeline, the ground)
  const SURFACE = `
vec3 seen(vec3 r){
  vec3 sky = mix(uFogColor, uZenith, smoothstep(0.02, 0.75, r.z))*mix(${g(A.treeline)}, 1.0, smoothstep(0.05, 0.30, r.z));
  vec3 gnd = ${g(A.groundSeen)}*(uSkyAmbient + uSunColor*0.35);
  sky = mix(sky, vec3(dot(sky, vec3(0.2126, 0.7152, 0.0722))), ${g(A.skyMute)});
  return mix(gnd, sky, smoothstep(-0.05, 0.05, r.z));
}
float fres(float f0, float nv){ return f0 + (1.0 - f0)*pow(1.0 - clamp(nv, 0.0, 1.0), 5.0); }
vec3 sunSpec(vec3 n, vec3 v, float power, float k, float sh){ return min(uSunColor*sh*k*pow(max(dot(n, normalize(uSunDir + v)), 0.0), power), vec3(${g(A.specMax)})); }
`;
  const surface = kit.program('collector', POSE + `
out vec3 vN; out vec3 vW; out vec3 vL; flat out float vMat; flat out float vI; out float vAo; out float vS;
void main(){ vec3 p, n; pose(p, n); p = seated(p); n = turned(n); vN = n; vW = p; vL = aPos; vMat = aD.x; vI = aD.z; vS = aD.z; vAo = aD.w; gl_Position = uVP*vec4(p, 1.0); }`, SURFACE + `
in vec3 vN; in vec3 vW; in vec3 vL; flat in float vMat; flat in float vI; in float vAo; in float vS; ${SEAT}uniform vec4 uLive; out vec4 o;
void main(){
  int m = int(vMat + 0.5);
  vec3 v = normalize(uEye - vW), n = normalize(vN), c = vec3(0.0);
  vec2 port = vec2(${g(cy + Po.y)} - vL.y, vL.z - ${g(Po.z)});                       // as the player sees it: right, up
  if (m == ${M.CREAM} && vL.x < ${g(front + 3)} && dot(port, port) < ${g((Po.r + 1) ** 2)}) discard;       // the window
  if (m == ${M.BULB}) {
    float core = pow(max(dot(n, v), 0.0), 1.5);
    o = vec4(mix(${g(A.lamp.idle)}, ${g(A.lamp.flash)}, uLive.y)*(0.55 + 0.45*core), 1.0); return;
  }
  if (m == ${M.DRUM} || m == ${M.TUMBLE}) {                                         // inside the porthole: lit by its own lamp
    vec3 toLamp = seated(vec3(${g(front - 1)}, ${g(cy + Po.y)}, ${g(Po.z + Po.r * 0.8)})) - vW; float d2 = dot(toLamp, toLamp);
    vec3 warm = ${g(A.windowLight.color)}*mix(${g(A.windowLight.idle)}, ${g(A.windowLight.busy)}, uLive.z);
    vec3 e = warm*(0.35 + 1.1*max(dot(n, normalize(toLamp)), 0.0)*220.0/(120.0 + d2)) + hemisphere(n)*0.35;
    vec3 a;
    if (m == ${M.DRUM}) {
      float ang = atan(port.y, port.x) + uLive.x*2.5, r = length(port);
      a = ${g(A.drum)}; vec2 cell = abs(local(n).x) > 0.5 ? vec2(ang*3.8197, r/3.2) : vec2(ang*3.8197, vL.x/3.2);
      vec2 h = (fract(cell) - 0.5)*vec2(max(r, 4.0)*0.2618, 3.2);
      a *= mix(1.0, 0.25, (1.0 - smoothstep(0.75, 1.0, length(h)))*step(4.0, r));     // perforations
      e *= vAo;
    } else {
      int k = int(mod(vI, 6.0));
      a = k == 0 ? ${g(A.tumble[0])} : k == 1 ? ${g(A.tumble[1])} : k == 2 ? ${g(A.tumble[2])} : k == 3 ? ${g(A.tumble[3])} : k == 4 ? ${g(A.tumble[4])} : ${g(A.tumble[5])};
    }
    o = vec4(applyFog(a*e, vW), 1.0); return;
  }
  float sh, ao = vAo;
  if (m == ${M.FLAG}) {
    n = dot(n, v) < 0.0 ? -n : n; sh = sunShadow(vW + uSunDir*6.0, n);
    c = mix(${g(A.flag)}, ${g(A.flagStripe)}, smoothstep(0.145, 0.155, vS)*(1.0 - smoothstep(0.235, 0.245, vS)));
    vec3 through = c*uSunColor*sh*max(-dot(n, uSunDir), 0.0)*0.55;                    // sun through the cloth
    o = vec4(applyFog(shade(c, n, sh) + through, vW), 1.0); return;
  }
  sh = sunShadow(vW, n);
  // splashed mud: a ragged edge, denser near the ground, washed lower as the place heals
  float top = mix(${g(A.mudTop[0])}, ${g(A.mudTop[1])}, uProg), side = vL.x*0.6 + vL.y;
  float splash = vnoise(vec2(side/7.0, vL.z/9.0))*0.6 + vnoise(vec2(side/2.1, vL.z/2.6))*0.4;
  float mud = smoothstep(0.46, 0.56, splash + (top - vL.z)/top*0.55 - 0.22)*step(vL.z, 90.0);
  if (m <= ${M.TEAL}) {                                                              // enamel
    c = m == ${M.CREAM} ? ${g(A.cream)} : ${g(A.teal)};
    c *= 0.94 + 0.10*vnoise(vL.yz/11.0 + vL.x/13.0);
    float px = max(fwidth(side), fwidth(vL.z)); vec2 sq = vec2(side, vL.z)/11.0, id = floor(sq); float sa = 0.5 + 1.9*hash21(id + 4.0);
    vec2 sd = (fract(sq) - 0.5)*11.0 - (vec2(hash21(id), hash21(id + 9.0)) - 0.5)*5.0, sx = vec2(cos(sa), sin(sa)); float along = dot(sd, sx), across = abs(sd.x*sx.y - sd.y*sx.x + along*along*0.02);
    float scratch = (1.0 - smoothstep(0.05, 0.10 + px, across + 0.012*abs(along)))*(1.0 - smoothstep(1.2, 3.2, abs(along)))*step(0.66, hash21(id + 21.0))*min(1.0, 0.12/px)*${g(A.scratches)};
    c = mix(c, ${g(A.steel)}, scratch);
    c = mix(c, ${g(A.mud)}, mud*0.85); float gloss = 1.0 - 0.9*mud - 0.4*scratch;
    float nv = dot(n, v);
    c = shade(c, n, sh)*mix(ao, 1.0, 0.25) + seen(reflect(-v, n))*fres(${g(A.enamel.f0)}, nv)*${g(A.enamel.reflect)}*gloss*ao;
    c += sunSpec(n, v, ${g(A.enamel.power)}, ${g(A.enamel.spec)}*gloss, sh) + sunSpec(n, v, 9.0, ${g(A.enamel.spec * 0.16)}*gloss, sh);
  } else if (m == ${M.BRASS} || m == ${M.STEEL} || m == ${M.PLATE}) {
    c = m == ${M.STEEL} ? ${g(A.steel)} : ${g(A.brass)};
    float dull = 0.75 + 0.35*vnoise(vec2(side, vL.z)/2.3), groove = 0.0;
    if (m == ${M.PLATE}) {                                                           // a leaf, and engraved rules beside it
      vec2 q = vec2(${g(cy + Pl.y)} - vL.y, vL.z - ${g(Pl.z)});
      vec2 l = mat2(0.82, 0.57, -0.57, 0.82)*(q - vec2(-3.0, 0.0));
      float leaf = max(length(l - vec2(0.0, 1.5)), length(l + vec2(0.0, 1.5))) - 2.6, aa = fwidth(q.x) + 0.02;
      groove = (1.0 - smoothstep(-aa, aa, leaf))*smoothstep(0.08, 0.08 + aa, abs(l.y) - 0.05);
      float rules = (1.0 - smoothstep(0.18, 0.18 + aa, abs(abs(q.y) - 1.3)))*step(-0.2, q.x)*step(q.x, 4.4) + (1.0 - smoothstep(0.12, 0.12 + aa, abs(max(abs(q.x)/${g(Pl.w / Pl.h)}, abs(q.y)) - ${g(Pl.h / 2 - 0.7)})));
      groove = clamp(groove + rules, 0.0, 1.0)*step(vL.x, ${g(front - 0.85)});
    }
    c = mix(c, ${g(A.mud)}, mud*0.6); float shine = (1.0 - 0.8*mud)*dull*(1.0 - 0.65*groove); c *= 1.0 - 0.6*groove;
    vec3 r = seen(reflect(-v, n));
    c = shade(c, n, sh)*${g(A.metal.diffuse)}*mix(ao, 1.0, 0.25) + c*r*${g(A.metal.reflect)}*shine*ao + r*fres(0.0, dot(n, v))*0.4*shine*ao
      + mix(vec3(1.0), c, 0.6)*sunSpec(n, v, ${g(A.metal.power)}, ${g(A.metal.spec)}*shine, sh);
  } else if (m == ${M.RUBBER}) {
    c = mix(${g(A.rubber)}, ${g(A.mud)}, mud*0.5 + 0.15);
    c = shade(c, n, sh)*ao + seen(reflect(-v, n))*fres(0.04, dot(n, v))*0.45*ao + sunSpec(n, v, 18.0, 0.10, sh);
  } else if (m == ${M.DIAL}) {
    vec2 q = vec2(${g(cy + Di.y)} - vL.y, vL.z - ${g(Di.z)})/${g(Di.r)}; float r = length(q), a = atan(q.x, q.y), aa = fwidth(r) + 0.01, sw = ${g(A.gauge.sweep)};
    c = ${g(A.gaugeFace)}; float t = (a + sw)/(2.0*sw), inArc = step(0.0, t)*step(t, 1.0);
    vec3 zone = t < 0.55 ? ${g(A.gaugeZones[0])} : t < 0.82 ? ${g(A.gaugeZones[1])} : ${g(A.gaugeZones[2])};
    c = mix(c, zone, inArc*smoothstep(0.76 - aa, 0.76 + aa, r)*(1.0 - smoothstep(0.88 - aa, 0.88 + aa, r)));
    float tick = abs(fract(t*8.0 + 0.5) - 0.5)/8.0*2.0*sw*r;
    c = mix(c, ${g(A.gaugeMark)}, inArc*(1.0 - smoothstep(0.02, 0.02 + aa, tick))*smoothstep(0.58 - aa, 0.58 + aa, r)*(1.0 - smoothstep(0.90 - aa, 0.90 + aa, r)));
    c = shade(c, n, sh)*mix(1.0, 0.7, smoothstep(0.75, 1.0, r));
  } else c = shade(${g(A.needle)}, n, sh);
  o = vec4(applyFog(c, vW), 1.0);
}`);
  const depth = kit.program('collector shadow', POSE + 'void main(){ vec3 p, n; pose(p, n); p = seated(p); gl_Position = uSunVP*vec4(p, 1.0); }', 'void main(){}');

  // The ground casts no shadow, so the shaft works out for itself which of its points the sun reaches through the hole.
  const pit = kit.program('collector shaft', POSE + `
out vec3 vN; out vec3 vW; out vec3 vL; flat out float vMat;
void main(){
  vec3 p, n; pose(p, n);
  p.xy = ${g([cx, cy])} + (p.xy - ${g([cx, cy])})*(uLive.w/${g(R0)});
  p = seated(p); n = turned(n);
  vN = n; vW = p; vL = aPos; vMat = aD.x; gl_Position = uVP*vec4(p, 1.0);
}`, SURFACE + `
in vec3 vN; in vec3 vW; in vec3 vL; flat in float vMat; uniform vec4 uLive; ${SEAT}out vec4 o;
void main(){
  int m = int(vMat + 0.5); vec2 C0 = ${g([cx, cy])}, C = C0${MOVES ? ' + uSeat.xy' : ''};           // the hole's middle: as modelled (for vL), and in the world (for vW)
  vec3 v = normalize(uEye - vW), n = normalize(vN); float R = uLive.w, depth = max(-vW.z, 0.0);
  vec3 amber = ${g(A.glow.color)}*(mix(${g(A.glow.idle)}, ${g(A.glow.busy)}, uLive.z) + ${g(A.glow.flash)}*uLive.y);
  if (m == ${S.GLOW}) {
    float r = length(vW.xy - C)/${g(Sh.throatR)};
    o = vec4(amber*(1.15 - 0.55*r*r), 1.0); return;
  }
  vec2 mouth = vec2(vL.y - C0.y, vL.z - ${g(D.mouthZ)});
  if (m == ${S.WALL} && vL.x > C0.x && dot(mouth, mouth) < ${g((D.mouthR + 0.4) ** 2)}) discard;
  vec3 c = ${g(A.shaftSteel)}; float gloss = 0.5, dark = 1.0;
  if (m == ${S.WALL} || m == ${S.HOPPER}) {
    vec2 d = vL.xy - C0; float ang = atan(d.y, d.x), fw = fwidth(vL.z) + 0.02;
    float w = ${g(TAU * R0 / 8)}, s = (ang/6.2831853 + 0.5)*8.0*w + 0.5*w, row = floor((vL.z + 3.0)/-25.0);
    s += mod(row, 2.0)*w*0.5;
    vec2 e = vec2(min(mod(s, w), w - mod(s, w)), 1e3);                               // distance to the plate's side seam
    vec2 b = vec2(0.0); float in1 = 0.0;
    if (m == ${S.WALL}) {
      float h = mod(-(vL.z + 3.0), 25.0), eh = min(h, 25.0 - h);
      float sg = mod(s, w) < 0.5*w ? 1.0 : -1.0;
      vec2 a1 = vec2((e.x - 2.4)*sg, mod(vL.z, 5.0) - 2.5);                          // rivets down the seam …
      vec2 a2 = vec2(mod(s, 4.71) - 2.355, (eh - 4.4)*(h < 12.5 ? -1.0 : 1.0));      // … and along the hoops
      vec2 q = eh > 7.0 && dot(a1, a1) < dot(a2, a2) ? a1 : a2; float r = length(q);
      in1 = 1.0 - smoothstep(0.85, 0.85 + fw, r); b = q/0.95*in1;
      dark *= 1.0 - 0.45*(1.0 - in1)*(1.0 - smoothstep(0.9, 1.7, r));               // grime around each head
      dark *= mix(0.35, 1.0, smoothstep(0.10, 0.22 + fw, min(e.x, eh)));
    }
    vec3 T = turned(normalize(vec3(-d.y, d.x, 0.0))); n = normalize(n + (T*b.x + vec3(0.0, 0.0, 1.0)*b.y)*0.8);
    float streak = vnoise(vec2(s/1.7, vL.z/19.0))*0.6 + vnoise(vec2(s/6.0, vL.z/11.0))*0.4;
    c = mix(c, ${g(A.rust)}, smoothstep(0.52, 0.78, streak)*0.38)*(0.8 + 0.4*vnoise(vec2(s, vL.z)/3.0));
  } else if (m == ${S.SHREDDER}) { c = ${g(A.shredder)}; gloss = 0.9; }
  else if (m == ${S.STEEL}) { c = mix(${g(A.lipSteel)}, ${g(A.mud)}, 0.35*smoothstep(0.4, 0.7, vnoise(vL.xy/5.0))); gloss = 0.9; }
  else if (m == ${S.DUCT}) { dark = 1.0 - 0.9*smoothstep(${g(R0)}, ${g(R0 + 9)}, vL.x - C0.x); }
  c *= dark;
  // sun: follow the ray up to ground level. It must come out inside the hole, and nothing up there may be in its way.
  vec3 exitAt = vW + uSunDir*(depth/uSunDir.z);
  float sun = depth > 0.0 ? 1.0 - smoothstep(R - 3.0, R + 0.5, length(exitAt.xy - C)) : 1.0;
  if (vW.z > -5.0 && m == ${S.STEEL} && dot(n.xy, vW.xy - C) > 0.0) sun = 1.0;
  sun *= sunShadow(vec3(exitAt.xy, max(vW.z, 0.6)), depth > 0.0 ? vec3(0.0, 0.0, 1.0) : n);
  float open = R*R/(R*R + depth*depth*1.3);                                          // how much sky is left at this depth
  vec3 low = vec3(C, ${g(Sh.floorZ)}) - vW; float d2 = dot(low, low);
  float wrap = max(dot(n, low)/sqrt(d2), 0.0)*${g(1 - A.glow.scatter)} + ${g(A.glow.scatter)};
  vec3 warm = amber*wrap*${g(A.glow.climb)}*(m == ${S.SHREDDER} ? 0.22 : 1.0)*${g(A.glow.reach)}/(${g(A.glow.reach)} + d2)*smoothstep(4.0, -12.0, vW.z);
  vec3 col = c*(uSunColor*max(dot(n, uSunDir), 0.0)*sun + hemisphere(n)*open + warm);
  vec3 r = reflect(-v, n);
  col += (mix(warm*0.5, seen(r), smoothstep(-0.1, 0.5, r.z)*open))*c*gloss*1.4*dark;
  col += sunSpec(n, v, 40.0, 0.8*gloss, sun);
  o = vec4(applyFog(col, vW), 1.0);
}`);

  const pane = kit.program('collector glass', POSE + `
out vec3 vN; out vec3 vW; out vec2 vL; flat out float vMat;
void main(){ vN = turned(aN); vW = seated(aPos); vL = aPos.xy; vMat = aD.x; gl_Position = uVP*vec4(vW, 1.0); }`, SURFACE + `
in vec3 vN; in vec3 vW; in vec2 vL; flat in float vMat; uniform vec4 uLive; ${SEAT}out vec4 o;                       // premultiplied
void main(){
  int m = int(vMat + 0.5);
  if (m == ${GL.CONTACT}) {
    vec2 q = abs(vL - ${g([midX, cy])}) - ${g([B.depth / 2 - 14, B.width / 2 - 14])}; float d = length(max(q, 0.0));
    float hole = smoothstep(${g(R0 + 4)}, ${g(R0 + 9)}, length(vL - ${g([cx, cy])}));
    o = vec4(0.0, 0.0, 0.0, ${g(A.contact)}*pow(1.0 - smoothstep(0.0, 28.0, d), 1.5)*hole${layout.ceiling ? '*(1.0 - fogAmount(vW))' : ''}); return;      // indoors the haze is thick enough to hide it
  }
  vec3 v = normalize(uEye - vW), n = normalize(vN); float nv = dot(n, v); if (nv < 0.0) { n = -n; nv = -nv; }
  vec3 r = reflect(-v, n); float f = fres(${g(A.glass.f0)}, nv), sh = sunShadow(vW, n);
  vec3 c = seen(r)*f*${g(A.glass.reflect)} + sunSpec(n, v, ${g(A.glass.power)}, 1.5, sh);
  // a soft window-shaped glint, up and to the left, so the glass reads even in the housing's own shade
  if (m != ${GL.LAMP}) { float s = r.z*0.8 + local(r).y*0.6; c += seen(vec3(0.0, 0.0, 1.0))*0.22*smoothstep(0.30, 0.36, s)*(1.0 - smoothstep(0.52, 0.58, s)); }
  float a = ${g(A.glass.body)} + f*0.7;
  if (m == ${GL.LAMP}) {
    vec3 bulb = mix(${g(A.lamp.idle)}, ${g(A.lamp.flash)}, uLive.y);
    c += ${g(A.lamp.glass)}*hemisphere(n)*0.14 + bulb*${g(A.lamp.halo)}*(0.6 + 0.8*pow(1.0 - nv, 2.0));
  }
  o = vec4(mix(c, uFogColor*a, fogAmount(vW)), a);
}`);

  const smoke = kit.program('collector puffs', `
layout(location=0) in vec2 aPos; uniform float uAge[${N_PUFF}]; ${SEAT}out vec2 vQ; out float vA; flat out float vS; out vec3 vW;
void main(){
  int p = gl_InstanceID/${N_SPRITE}; float k = float(gl_InstanceID - p*${N_SPRITE}), t = uAge[p], seed = hash21(vec2(float(p), k + 3.0));
  float live = step(0.0, t)*step(t, 1.0), e = 1.0 - (1.0 - t)*(1.0 - t);
  vec3 c = seated(${g([cx + Ex.x, cy + Ex.y, Ex.top + 1])}) + vec3(${g(A.puffs.drift)}*t*(0.7 + 0.6*seed), ${g(A.puffs.rise)}*e*(0.72 + 0.16*k));
  c.xy += vec2(cos(seed*40.0), sin(seed*40.0))*5.0*e;
  float r = mix(${g(A.puffs.size[0])}, ${g(A.puffs.size[1])}, e)*(0.75 + 0.4*seed)*live;
  vQ = aPos; vS = seed*20.0 + t; vA = ${g(A.puffs.opacity)}*smoothstep(0.0, 0.08, t)*(1.0 - t)*(1.0 - t);
  vW = c + (uCamRight*aPos.x + uCamUp*aPos.y)*r; gl_Position = uVP*vec4(vW, 1.0);
}`, `
in vec2 vQ; in float vA; flat in float vS; in vec3 vW; out vec4 o;
void main(){
  float d = length(vQ), body = (1.0 - smoothstep(0.15, 1.0, d))*(0.45 + 0.75*vnoise(vQ*2.2 + vS*3.0));
  if (d > 1.0) discard;
  vec3 n = normalize(uCamRight*vQ.x + uCamUp*vQ.y + cross(uCamRight, uCamUp)*sqrt(1.0 - d*d)*0.8);
  vec3 c = ${g(A.puff)}*(hemisphere(n) + uSunColor*(0.25 + 0.40*max(dot(n, uSunDir)*0.5 + 0.5, 0.0)));
  o = vec4(applyFog(c, vW), clamp(vA*body, 0.0, 1.0));
}`);

  const body = machine(), hole = shaft(), panes = glass();
  const turn = new Float32Array(4), live = new Float32Array(4), ages = new Float32Array(N_PUFF).fill(-1), born = new Float32Array(N_PUFF).fill(-1e6);
  const seat = new Float32Array(4); let carried = false;           // uSeat; on the player's back: nothing of it is drawn
  let lastLamp = 0, lastPuff = -1e6, next = 0, needle = 0, flap = 0, tumble = 0, puffing = false;
  const wrapTurn = a => a % (TAU * 60);
  function set(prog) { gl.useProgram(prog.p); gl.uniform4fv(prog.u.uTurn, turn); gl.uniform4fv(prog.u.uLive, live); if (MOVES) gl.uniform4fv(prog.u.uSeat, seat); }
  return {
    triangles: { machine: body.tris, shaft: hole.tris, glass: panes.tris, puffs: N_PUFF * N_SPRITE * 2 },
    update(view, dt) {
      const C = view.col, V = view.suckVis, t = view.time, sp = A.speed, lamp = Math.min(1, view.lamp);
      const want = Math.min(1, view.suckCount / Math.max(1, C.capacity));
      if (dt > 0) {
        turn[0] = wrapTurn(turn[0] + dt * sp.cups * V); turn[1] = wrapTurn(turn[1] + dt * sp.drums * V); tumble = (tumble + dt * sp.tumble * V) % 1000;
        needle += (want - needle) * Math.min(1, dt * A.gauge.ease); flap += (lamp - flap) * Math.min(1, dt * A.flap.ease);
        if (view.lamp > lastLamp * 0.92 + 0.001 && t - lastPuff > A.puffs.gap) { born[next] = lastPuff = t; next = (next + 1) % N_PUFF; }   // `lamp` fades by 0.92 a frame: anything above that is a new piece
        puffing = false;
        for (let i = 0; i < N_PUFF; i++) { const a = (t - born[i]) / A.puffs.life; ages[i] = a >= 0 && a <= 1 ? a : -1; if (ages[i] >= 0) puffing = true; }
      } else {                             // a frozen frame: everything follows from the clock and the view
        turn[0] = t * sp.cups * V; turn[1] = t * sp.drums * V; tumble = t * sp.tumble * V; needle = want; flap = lamp;
        puffing = lamp > 0.05;
        for (let i = 0; i < N_PUFF; i++) ages[i] = puffing && i < 4 ? (t * A.puffs.poseRate + 0.12 + i / 4) % 1 : -1;
      }
      lastLamp = view.lamp;
      turn[2] = (needle * 2 - 1) * A.gauge.sweep + Math.sin(t * 31) * A.gauge.tremble * V;      // clockwise as the player sees it
      turn[3] = A.flap.rest * (1 + 0.5 * V * Math.sin(t * 23)) + A.flap.open * flap;
      live[0] = tumble; live[1] = lamp; live[2] = V; live[3] = C.intakeR;
      const at = view.collector, still = at.x === cx && at.y === cy && at.yaw === 0; carried = at.carried;
      seat[0] = at.x - cx; seat[1] = at.y - cy; seat[2] = still ? 0 : Math.cos(at.yaw) - 1; seat[3] = still ? 0 : Math.sin(at.yaw);
    },
    drawShadow() { if (carried) return; set(depth); body.draw(); },
    drawOpaque() { if (carried) return; set(surface); body.draw(); set(pit); hole.draw(); },
    drawTransparent() {
      if (carried) return;
      if (puffing) { gl.useProgram(smoke.p); gl.uniform1fv(smoke.u.uAge, ages); if (MOVES) gl.uniform4fv(smoke.u.uSeat, seat); kit.quad.draw(N_PUFF * N_SPRITE); }
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); set(pane); panes.draw();
    },
    dispose() { body.dispose(); hole.dispose(); panes.dispose(); for (const p of [surface, depth, pit, pane, smoke]) gl.deleteProgram(p.p); },
  };
}
