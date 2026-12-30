// The gust, the pyramid's second special ability: while its key is held the player's left hand comes up into view and a small blower
// strapped to its wrist drives a fan of air along the floor ahead. This file draws that arm (the broom leaves its own left hand out
// meanwhile) and the air: streaks of dust, a faint sheet on the floor, a low billow where a wall stops the fan. Everything follows from
// `view.gust` and `view.time`; no clock is kept here, so a frozen picture is exact (only how far the arm makes way for a wall is eased while the game runs). While the hand is down nothing is drawn and no GL
// call is made. `?demoGust=0..1` sets how far the hand is up, for looking at the way there (use it with a pose that holds the gust).

const RAD = Math.PI / 180;
const ART = {
  // ───────────── Where the arm is. cm from the player's EYES: forward, left, up, at the pitch `at`; angles in degrees ─────────────
  arm: {
    at: -0.25, ride: 0.5,                    // the pitch (rad) these places are meant for; share of any other pitch the arm turns with, about the eyes
    // hand: the knuckles. yaw: + to the left; pitch: where the fingers point, + up; roll: 0 palm down, -90 thumb up, + the back turned to the right, to the eyes
    up: { hand: [37.0, 22.8, -24.4], yaw: -3, pitch: 0, roll: 20, elbow: [-6, 27, -38], shoulder: [-22, 22, -11] },
    down: { hand: [-26, 31, -44], yaw: 0, pitch: -62, roll: -90, elbow: [-34, 33, -26], shoulder: [-24, 22, -11] },
    via: [8, 30, -42],                       // the hand's way from one to the other bends towards this point
    room: [50, 34],                          // walls: the arm is held back, and closer in, so that it needs no more than this ahead of the eyes and to the left, cm
    roomEase: 14,                            // per s: how quickly it makes way (at once in a frozen picture)
    wrist: 16.4,                             // cm from the knuckles to where the sleeve begins, along the cuff
    kick: 1.5,                               // blowing: pushed back, cm
    shake: 0.25, shakeHz: 23, shakeSide: [0.6, 0.83],      // and trembling, ± cm up and down; sideways: share of that, share of its rate
  },
  glove: {
    cell: 0.5,                               // cm; size of the grid it is modelled on (smaller = more triangles)
    reach: [8.0, 8.9, 8.3, 6.7],             // fingers, index first: length from the knuckle
    radius: [1.32, 1.38, 1.34, 1.18],        // and thickness
    spread: 0.07, droop: 1.1,                // how much they part towards the tips (share); how far the tips bend down (cm)
    cuffTo: 17.2,                            // the knitted cuff ends here, cm from the knuckles (inside the sleeve)
    weave: 2.6,                              // canvas threads per cm, as on the broom's gloves
  },
  sleeve: { radius: 4.5, roll: 5.4, upper: 6.2 },      // arm, rolled hem, at the shoulder
  // ───────────── The blower on the wrist. Glove space, cm: x from the knuckles to the arm, y up from the palm, z away from the thumb ─────────────
  band: { from: 8.9, to: 12.1, over: 0.5, rim: 0.4, press: [0.5, 0.7] },  // teal band: along the wrist, height above the cuff; width of the cream rims either side; darkening of the cuff beside it: how much, over how many cm
  saddle: { from: 7.4, to: 12.4, y: -2.7, half: [1.25, 2.9] },      // cream housing under the wrist: middle height; half height, half width
  nozzle: { at: [8.0, -3.1], tilt: 27.1, aside: 23, long: 7, wide: 9, high: 1.6, lip: 0.8, lipOver: 0.22, deep: 3 },   // x, y of its root; degrees it points below the fingers and towards the thumb: at the floor 120 cm ahead; the slot; brass lip: length, thickness; depth of the dark inside
  gauge: {
    foot: [10.4, 3.2, -0.6], face: [0.34, 0.90, -0.30], rise: 3.9, turn: 62,      // middle of its foot; the way it faces (the eyes, when up); cm from foot to face; degrees its top is turned from the fingers away from the thumb: upright on the screen
    radius: 2.2, rim: 0.36,                  // 4.4 across; width of the brass rim
    swing: 60, needle: [0.13, 1.5], tick: [1.18, 1.62], ticks: 7, tickHalf: [0.05, 0.09], hub: 0.26,       // degrees either side; half width and length of the needle; ticks from … to, how many, half their width (small, big); the hub
  },
  lamp: { at: 10.4, around: 58, radius: 0.45, bezel: 0.18 },            // cm along the wrist; degrees round it from the top towards the thumb
  hose: { around: -34, radius: 1.0, rib: 0.62, ribDeep: 0.13, from: 11.6, to: 18.4, height: [5.0, 5.3, 3.7] },      // degrees (− is away from the thumb); ribs: spacing, depth; along the wrist; height of its middle above the wrist's axis: at the band, half way, inside the sleeve
  gloss: { enamel: 0.55, brass: 1.6, plastic: 0.30, dial: 0.10 },       // highlight strength, as on the broom's blower
  // ───────────── The air ─────────────
  air: {
    seed: 11, fanAt: 1.0,                    // of the streaks' random numbers; share of the rules' speed they move at
    rows: [40, 20], lanes: 17,               // of the sheet's mesh, along and across; ways across the fan in which walls are looked for
    crowd: [0.3, 90],                        // close to a wall all the streaks lie over each other just under the hand: so much of their opacity is left there; none is taken at this many cm
    wallFade: 30, wallShare: 0.7,            // cm in front of a wall over which it all fades out; at most this share of the way there
  },
  streaks: {
    count: 90, segments: 14, life: [0.25, 0.5],        // s
    length: [30, 60], width: [1.0, 1.6],     // cm
    height: [3, 22], low: 2.0, land: 6,      // height they skim the floor at; larger = more of them low; they come down to this first
    down: 0.25, rise: 0.55, over: 1.7,       // share of their life in which they come down; share of it by which they have found their own height; they reach their place across the fan after this many times the way down
    steep: 20,                               // where a wall is near they come down sooner, but over at least this many cm
    lean: 0.14, fan: 0.93,                   // how far they drift outwards; share of the fan's width they start in
    fadeIn: 0.10, fadeOut: 0.25,             // shares of their path
  },
  sheet: { shape: [0.30, 0.85], z: 1.5, stretch: 70, grain: 13, side: 0.30, start: 45, end: 0.35 },      // what of the noise shows: from … in full; cm above the floor; size of its noise along and across the flow, cm; soft: outer share of the sides, cm at the start, share at the end
  billow: { count: 8, life: 0.75, radius: [7, 19], rise: [6, 38], back: [4, 17], wide: 0.75, soft: 9, grown: 60, below: 5 },    // puffs; s; size, height and distance from the wall: born … gone (cm); share of the fan's width; cm over which walls and floor fade them; full strength when the wall takes this much of the reach; none when it takes less than this
};

const M = { GLOVE: 0, SLEEVE: 1, ENAMEL: 2, BAND: 3, BRASS: 4, TUBE: 5, DIAL: 6, LAMP: 7, HOSE: 8 }, STRIDE = 12, TAU = Math.PI * 2;
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = a => { const l = Math.hypot(...a) || 1; return a.map(x => x / l); };
const add = (a, b, k = 1) => a.map((x, i) => x + b[i] * k), sub = (a, b) => a.map((x, i) => x - b[i]);
const WRIST = [0, 1, 0];                     // the wrist's axis runs through here, along x
const cuffR = x => 3.05 + 1.15 * Math.min(1, Math.max(0, (x - 7.6) / 5.4));

// ───────────── Geometry: one static mesh in glove space (the sleeve: x, y round the arm, z along it). Vertex = position 3, normal 3,
// the place the material is worked out from 3, (material, side, occlusion) 3 ─────────────
function builder() {
  const v = [], ix = [];
  const api = {
    v, ix, get n() { return v.length / STRIDE; },
    vert(p, n, l, mat, side = 0, ao = 1) { v.push(p[0], p[1], p[2], n[0], n[1], n[2], l[0], l[1], l[2], mat, side, ao); },
    grid(rows, cols, start) { for (let r = 0; r + 1 < rows; r++) for (let c = 0; c + 1 < cols; c++) { const a = start + r * cols + c, b = a + cols; ix.push(a, a + 1, b, b, a + 1, b + 1); } },
    // Turned about the axis `Z` through `o`; pts = [radius, height]. Repeat a point for a hard edge.
    lathe(pts, seg, mat, o, X, Y, Z, ao = 1) {
      const start = api.n, N = pts.length, same = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6;
      pts.forEach((p, i) => {
        const a = i > 0 && !same(pts[i - 1], p) ? pts[i - 1] : p, b = i + 1 < N && !same(pts[i + 1], p) ? pts[i + 1] : p, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nr = (b[1] - a[1]) / l, nz = -(b[0] - a[0]) / l;
        for (let j = 0; j <= seg; j++) { const t = j / seg * TAU, c = Math.cos(t), s = Math.sin(t), at = (r, z) => X.map((x, k) => x * c * r + Y[k] * s * r + Z[k] * z); api.vert(add(o, at(p[0], p[1])), at(nr, nz), [c * p[0], s * p[0], p[1]], mat, 0, ao); }
      });
      api.grid(N, seg + 1, start);
    },
    // A skin over rings: at(r) = { c: centre, a, b: the ring's half-axes }; soft: 2 = ellipse, more = squarer; flip: seen from inside.
    skin(rows, seg, at, mat, { ao = () => 1, soft = 2, flip = 1 } = {}) {
      const start = api.n, P = [], C = [], sq = x => Math.sign(x) * Math.pow(Math.abs(x), 2 / soft);
      for (let r = 0; r < rows; r++) { const { c, a, b } = at(r); C.push(c); P.push(Array.from({ length: seg }, (_, j) => { const t = (j + 0.5) / seg * TAU, p = sq(Math.cos(t)), q = sq(Math.sin(t)); return c.map((x, i) => x + a[i] * p + b[i] * q); })); }
      for (let r = 0; r < rows; r++) for (let j = 0; j <= seg; j++) {
        const p = P[r][j % seg], n = cross(sub(P[r][(j + 1) % seg], P[r][(j + seg - 1) % seg]), sub(P[Math.min(rows - 1, r + 1)][j % seg], P[Math.max(0, r - 1)][j % seg]));
        const out = sub(p, C[r]), s = (n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0 ? -1 : 1) * flip;
        api.vert(p, unit(n).map(x => x * s), p, mat, 0, ao(r));
      }
      api.grid(rows, seg + 1, start);
    },
  };
  return api;
}

// The glove: an open hand, palm down, modelled like the broom's fist: smoothly merged capsules and the same flared cuff.
function gloveField() {
  const G = ART.glove, caps = [], cap = (a, b, ra, rb, k) => caps.push([...a, b[0] - a[0], b[1] - a[1], b[2] - a[2], ra, rb, k]);
  for (let f = 0; f < 4; f++) {              // index at -z, beside the thumb
    const z = (f - 1.5) * 2.5, r = G.radius[f], L = G.reach[f], at = t => [-0.6 - L * t, 1.35 - G.droop * t * t + 0.25 * Math.sin(t * Math.PI), z * (1 + G.spread * t)];
    cap([6.2, 1.1, z * 0.62], [-0.6, 1.2, z], 2.0, r + 0.26, 1.1);         // back of the hand
    cap(at(0), at(0.42), r + 0.18, r + 0.05, 0.6); cap(at(0.42), at(0.75), r + 0.05, r, 0.5); cap(at(0.75), at(1), r, r * 0.9, 0.5);
  }
  cap([5.4, 0.4, -2.3], [1.9, 0.0, -5.6], 2.05, 1.72, 1.4);                // thumb, out to the side
  cap([1.9, 0.0, -5.6], [-1.6, -0.1, -7.2], 1.62, 1.45, 0.5); cap([-1.6, -0.1, -7.2], [-3.9, -0.2, -7.7], 1.45, 1.28, 0.5);
  cap([4.4, 0.6, 0], [7.4, 1.0, 0], 2.7, 2.75, 1.2);                       // heel of the hand and wrist
  const mid = (7.6 + G.cuffTo) / 2, half = (G.cuffTo - 7.6) / 2;
  const cone = (x, y, z) => { const d = Math.hypot(y - 1.0, z) - cuffR(x), e = Math.abs(x - mid) - half, a = Math.max(d, e); return a > 0 ? Math.hypot(Math.max(d + 0.35, 0), Math.max(e + 0.35, 0)) - 0.35 : a; };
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
async function buildGlove(g, kit) {          // surface nets
  const f = gloveField(), h = ART.glove.cell, lo = [-12.2, -4.2, -10.2], n = [ART.glove.cuffTo + 1.2 + 12.2, 11.2, 17.6].map(s => Math.ceil(s / h) + 1), [nx, ny, nz] = n;
  const val = new Float32Array(nx * ny * nz), id = new Int32Array(nx * ny * nz).fill(-1), at = (i, j, k) => (k * ny + j) * nx + i, verts = [];
  for (let k = 0; k < nz; k++) { for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) val[at(i, j, k)] = f(lo[0] + i * h, lo[1] + j * h, lo[2] + k * h); if (k % 8 === 7) await kit.breathe(); }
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
  await kit.breathe();
  const e = 0.12, base = g.n;
  verts.forEach(([x, y, z], i) => {
    let gx = f(x + e, y, z) - f(x - e, y, z), gy = f(x, y + e, z) - f(x, y - e, z), gz = f(x, y, z + e) - f(x, y, z - e);
    const l = Math.hypot(gx, gy, gz) || 1; gx /= l; gy /= l; gz /= l;
    const d = f(x, y, z), p = [x - gx * d, y - gy * d, z - gz * d];        // snap onto the surface
    let ao = 1; for (const s of [0.6, 1.4, 2.6]) ao -= 0.42 * Math.max(0, s - f(p[0] + gx * s, p[1] + gy * s, p[2] + gz * s)) / s;      // creases between the fingers
    g.vert(p, [gx, gy, gz], p, M.GLOVE, 0, Math.max(0.25, ao));
  });
  for (const [a, b, c, d] of quads) g.ix.push(base + a, base + b, base + c, base + a, base + c, base + d);
}
function buildSleeve(g) {
  const S = ART.sleeve, a = S.radius, r = S.roll;
  // [radius, cm along the arm, share of the remaining length]: two folds of the rolled hem, then the sleeve up to the shoulder
  const pts = [[a - 1.6, 0.6, 0], [a - 0.6, 0, 0], [r - 0.3, 0.1, 0], [r, 0.7, 0], [r, 1.6, 0], [r - 0.35, 2.1, 0], [r - 0.05, 2.5, 0], [r + 0.05, 3.3, 0], [r - 0.2, 4.1, 0], [a, 4.5, 0], [a, 5, 0]];
  for (let k = 1; k <= 14; k++) pts.push([a + (S.upper - a) * k / 14, 5, k / 14]);
  const start = g.n, seg = 24;
  pts.forEach((p, i) => {
    const q0 = pts[Math.max(0, i - 1)], q1 = pts[Math.min(pts.length - 1, i + 1)], dr = q1[0] - q0[0], dz = q1[1] - q0[1] + (q1[2] - q0[2]) * 50, l = Math.hypot(dr, dz) || 1;
    for (let j = 0; j <= seg; j++) { const t = j / seg * TAU, c = Math.cos(t), s = Math.sin(t), at = [c * p[0], s * p[0], p[1]]; g.vert(at, [c * dz / l, s * dz / l, -dr / l], at, M.SLEEVE, p[2], i < 2 ? 0.35 : 1); }
  });
  g.grid(pts.length, seg + 1, start);
}
// The blower: band, housing, nozzle, gauge, lamp, hose. Returns the middle of the slot and the directions along and across it.
function buildBlower(g) {
  const B = ART.band, X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1], up = B.over;
  const ring = (a, b, over, mat) => g.lathe([[cuffR(a) - 0.2, a], [cuffR(a) + over - 0.12, a], [cuffR(a) + over - 0.12, a], [cuffR(a) + over, a + 0.12], [cuffR(b) + over, b - 0.12], [cuffR(b) + over - 0.12, b], [cuffR(b) + over - 0.12, b], [cuffR(b) - 0.2, b]], 48, mat, WRIST, Y, Z, X);
  ring(B.from, B.to, up, M.BAND); ring(B.from - B.rim, B.from + 0.02, up + 0.12, M.ENAMEL); ring(B.to - 0.02, B.to + B.rim, up + 0.12, M.ENAMEL);
  const S = ART.saddle, sx = [[0, 0.01], [0, 0.7], [0.25, 0.9], [0.8, 1], [S.to - S.from - 0.8, 1], [S.to - S.from - 0.25, 0.9], [S.to - S.from, 0.7], [S.to - S.from, 0.01]];
  g.skin(sx.length, 32, r => ({ c: [S.from + sx[r][0], S.y, 0], a: [0, S.half[0] * sx[r][1], 0], b: [0, 0, S.half[1] * sx[r][1]] }), M.ENAMEL, { soft: 3.4, ao: () => 0.85 });

  const N = ART.nozzle, t = N.tilt * RAD, y = N.aside * RAD, d = [-Math.cos(t) * Math.cos(y), -Math.sin(t), -Math.cos(t) * Math.sin(y)], b = unit(cross(d, [0, 1, 0])), n = cross(b, d), root = [N.at[0], N.at[1], 0], w = N.wide / 2, h = N.high / 2, slot = add(root, d, N.long);
  const tube = (pts, mat, o) => g.skin(pts.length, 44, r => ({ c: add(root, d, pts[r][0]), a: n.map(x => x * pts[r][1]), b: b.map(x => x * pts[r][2]) }), mat, { soft: 5, ...o });
  tube([[-0.8, 0.01, 0.01], [-0.8, h * 1.05, w * 0.5], [0.4, h * 1.2, w * 0.6], [2.2, h, w * 0.88], [3.6, h, w], [N.long, h, w]], M.TUBE);
  const o = N.lipOver, a = N.long - N.lip; tube([[a, h - 0.05, w - 0.05], [a, h + o, w + o], [a + 0.08, h + o, w + o], [N.long, h + o, w + o], [N.long + 0.1, h + o * 0.5, w + o * 0.5], [N.long + 0.1, h - 0.2, w - 0.2], [N.long, h - 0.25, w - 0.25]], M.BRASS);
  tube([[N.long, h - 0.25, w - 0.25], [N.long - N.deep, h - 0.3, w - 0.3], [N.long - N.deep, 0.01, 0.01]], M.TUBE, { flip: -1, ao: r => [0.4, 0.05, 0.05][r] });

  const Q = ART.gauge, F = unit(Q.face), k = F[0], fore = unit([-1 + k * F[0], k * F[1], k * F[2]]), aside = cross(F, fore), ct = Math.cos(Q.turn * RAD), st = Math.sin(Q.turn * RAD), dial = add(fore.map(x => x * ct), aside, st), right = cross(dial, F), R = Q.radius, z = Q.rise;      
  g.lathe([[R - 0.5, 0], [R - 0.1, z - 1.0], [R - 0.05, z - 0.45]], 40, M.ENAMEL, Q.foot, right, dial, F);
  g.lathe([[R - 0.12, z - 0.55], [R, z - 0.45], [R, z - 0.1], [R - 0.12, z + 0.04], [R - Q.rim + 0.08, z + 0.04], [R - Q.rim, z - 0.06], [R - Q.rim, z - 0.3]], 40, M.BRASS, Q.foot, right, dial, F);
  g.lathe([[R - Q.rim + 0.02, z - 0.2], [0.001, z - 0.2]], 40, M.DIAL, Q.foot, right, dial, F);

  const round = deg => { const c = Math.cos(deg * RAD), s = Math.sin(deg * RAD); return [0, c, -s]; };      // from the top towards the thumb
  const L = ART.lamp, l = round(L.around), lo = add(add(WRIST, X, L.at), l, cuffR(L.at) + up - 0.05), side = cross(l, X), r = L.radius;
  g.lathe([[r + L.bezel, 0], [r + L.bezel, 0.28], [r + L.bezel * 0.5, 0.36], [r - 0.03, 0.34]], 20, M.BRASS, lo, X, side, l);
  g.lathe(Array.from({ length: 6 }, (_, i) => { const q = i / 5 * Math.PI / 2; return [Math.max(0.001, r * Math.cos(q)), 0.26 + r * 0.7 * Math.sin(q)]; }), 20, M.LAMP, lo, X, side, l);

  const H = ART.hose, u = round(H.around), v = cross(X, u), ribs = Math.round((H.to - H.from) / H.rib), rows = ribs * 4 + 1;
  g.skin(rows, 14, i => {
    const s = i / (rows - 1), c = add(add(WRIST, X, H.from + (H.to - H.from) * s), u, H.height[0] * (1 - s) * (1 - s) + (4 * H.height[1] - H.height[0] - H.height[2]) / 2 * 2 * s * (1 - s) + H.height[2] * s * s), q = H.radius - H.ribDeep * (0.5 - 0.5 * Math.cos(i / 4 * TAU));
    return { c, a: u.map(x => x * q), b: v.map(x => x * q) };
  }, M.HOSE, { ao: i => 1 - 0.55 * (0.5 - 0.5 * Math.cos(i / 4 * TAU)) });
  const boss = add(add(WRIST, X, B.to - 0.4), u, H.height[0]); g.lathe([[H.radius + 0.3, -1.0], [H.radius + 0.3, 0.7], [H.radius + 0.15, 0.85], [H.radius - 0.1, 0.85]], 20, M.BRASS, boss, u, v, X);
  return { slot, d, side: b[2] < 0 ? b.map(x => -x) : b, half: w - 0.4 };
}

export async function createGust({ gl, look, layout, kit }) {
  const L = look.gust, A = ART.arm, G = kit.glsl, S = ART.streaks, F = ART.air, O = ART.sheet, W = ART.billow, Q = ART.gauge, { clamp01, mix } = kit;

  // ───────────── The arm ─────────────
  const g = builder(); await buildGlove(g, kit); buildSleeve(g); const nozzle = buildBlower(g);
  const vb = kit.buffer(new Float32Array(g.v)), at = (loc, size, offset) => ({ loc, size, buffer: vb, stride: STRIDE, offset });
  const armMesh = kit.mesh({ attributes: [at(0, 3, 0), at(1, 3, 3), at(2, 3, 6), at(3, 3, 9)], index: g.n > 65535 ? new Uint32Array(g.ix) : new Uint16Array(g.ix) });
  await kit.breathe();
  const PLACE = `
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aN; layout(location=2) in vec3 aL; layout(location=3) in vec3 aExt;
uniform mat4 uHand; uniform vec3 uArm[4]; uniform float uLong;       // wrist, elbow, shoulder, normal of the plane the arm bends in; its length
vec3 place(out vec3 n, out vec3 local){
  local = aL;
  if (int(aExt.x + 0.5) != ${M.SLEEVE}) { n = mat3(uHand)*aN; return (uHand*vec4(aPos, 1.0)).xyz; }
  float along = aPos.z + aExt.y*max(uLong - 5.0, 1.0), t = along/uLong, ang = atan(aPos.y, aPos.x);
  vec3 a = uArm[0], b = uArm[1], c = uArm[2], N = uArm[3], T = normalize(mix(b - a, c - b, t)), S = normalize(cross(T, N));
  float puff = 1.0 + 0.035*sin(along*0.9 + 2.0*sin(ang)) + 0.03*sin(along*0.43 + ang*2.0);      // soft folds
  local.z = along; n = N*aN.x + S*aN.y + T*aN.z;
  return mix(mix(a, b, t), mix(b, c, t), t) + (N*aPos.x + S*aPos.y)*puff;
}`;
  const armProg = kit.program('gust arm', PLACE + `
out vec3 vW; out vec3 vN; out vec3 vL; out vec3 vLN; flat out int vMat; out float vAo;
void main(){ vec3 n, l; vW = place(n, l); vN = n; vL = l; vLN = aN; vMat = int(aExt.x + 0.5); vAo = aExt.z; gl_Position = uVP*vec4(vW, 1.0); }`, `
in vec3 vW; in vec3 vN; in vec3 vL; in vec3 vLN; flat in int vMat; in float vAo; out vec4 o;
uniform vec2 uGauge;                     // how full the charge is; 1 when it holds enough to start
void main(){
  vec3 n = normalize(vN), V = normalize(uEye - vW), alb = vec3(0.5), glow = vec3(0.0), specTint = vec3(1.0); float spec = 0.0, power = 24.0, metal = 0.0, ao = vAo;
  if (vMat == ${M.GLOVE}) {              // as the broom's gloves: canvas, a knitted cuff, stitching, three seams down the back
    float cuff = smoothstep(-0.05, 0.05, vL.x - 7.7);
    vec2 w = abs(vLN.z) > 0.6 ? vL.xy : (abs(vLN.y) > abs(vLN.x) ? vL.xz : vL.yz);
    vec2 th = w*${G(ART.glove.weave)}; float fade = 1.0 - smoothstep(0.3, 0.9, max(fwidth(th.x), fwidth(th.y)));
    float weave = (sin(th.x*6.2832)*sin(th.y*6.2832))*fade;
    alb = mix(${G(L.glove)}, ${G(L.cuff)}, cuff)*(1.0 + 0.10*weave)*(0.84 + 0.30*vnoise(vL.xy*0.45 + vL.z*0.6));
    float ang = atan(vL.z, vL.y - 1.0), dash = smoothstep(0.35, 0.5, abs(fract(ang*4.4) - 0.5)*2.0);
    float seamZ = vL.z/mix(1.0, 0.62, clamp((vL.x + 0.5)/6.0, 0.0, 1.0)), sd = min(abs(seamZ - 2.5), min(abs(seamZ), abs(seamZ + 2.5)));
    float back = smoothstep(0.35, 0.65, vLN.y)*(1.0 - smoothstep(4.0, 5.0, vL.x))*smoothstep(-1.6, -1.0, vL.x);
    alb = mix(alb, ${G(L.cuff)}, (1.0 - smoothstep(0.13, 0.26, sd))*back*0.8);
    float line = min(abs(vL.x - 8.35), abs(vL.x - 13.1));
    alb = mix(alb, ${G(L.stitch)}, (1.0 - smoothstep(0.09, 0.2, line))*dash*0.85);
    ao *= 1.0 - 0.4*(1.0 - smoothstep(0.0, 0.35, abs(vL.x - 7.7)));
    float under = max(${G(ART.band.from - ART.band.rim)} - vL.x, vL.x - ${G(ART.band.to + ART.band.rim)}); ao *= ${G(1 - ART.band.press[0])} + ${G(ART.band.press[0])}*smoothstep(0.0, ${G(ART.band.press[1])}, under);      // where the band presses
    n = normalize(n + 0.10*(vec3(vnoise(vL.xy*1.3 + vL.z), vnoise(vL.yz*1.3 + 7.0), vnoise(vL.zx*1.3 + 13.0)) - 0.5)*2.0);
  } else if (vMat == ${M.SLEEVE}) {
    float ang = atan(vL.y, vL.x); vec2 th = vec2(ang*9.0, vL.z*1.6); float fade = 1.0 - smoothstep(0.3, 0.9, fwidth(th.y));
    float turn = abs(ang), fold = vnoise(vec2(turn*1.6 + 4.0, vL.z*0.30)) - 0.5;      // the same both ways round, so that it meets itself
    alb = ${G(L.sleeve)}*(1.0 + 0.05*sin(th.y*6.2832)*fade)*(0.93 + 0.24*fold);
    ao *= 1.0 - 0.45*(1.0 - smoothstep(0.0, 0.5, abs(vL.z - 2.1))) - 0.4*(1.0 - smoothstep(0.0, 0.7, abs(vL.z - 4.6)));
    n = normalize(n + vec3(fold*0.35, 0.0, (vnoise(vec2(turn*1.6 + 9.0, vL.z*0.30)) - 0.5)*0.35));
  } else if (vMat == ${M.ENAMEL}) { alb = ${G(L.shell)}*(0.94 + 0.10*vnoise(vL.xz*0.8 + vL.y*0.5)); spec = ${G(ART.gloss.enamel)}; power = 70.0;
  } else if (vMat == ${M.BAND}) { alb = ${G(L.band)}*(0.9 + 0.2*vnoise(vL.xy*0.8 + vL.z)); spec = ${G(ART.gloss.enamel)}; power = 70.0;
  } else if (vMat == ${M.BRASS}) { alb = ${G(L.brass)}*(0.85 + 0.25*vnoise(vL.xy*1.7 + vL.z)); metal = 1.0; spec = ${G(ART.gloss.brass)}; power = 60.0; specTint = ${G(L.brass)};
  } else if (vMat == ${M.TUBE}) { alb = ${G(L.tube)}*(0.88 + 0.24*vnoise(vL.xz*0.8 + vL.y*0.7)); spec = ${G(ART.gloss.plastic)}*vAo; power = 26.0;
  } else if (vMat == ${M.HOSE}) { alb = ${G(L.tube)}*0.9; spec = ${G(ART.gloss.plastic)}*vAo; power = 22.0;
  } else if (vMat == ${M.DIAL}) {
    float aw = max(fwidth(vL.x) + fwidth(vL.y), 0.01)*0.75, r = length(vL.xy), a = atan(vL.x, vL.y), step1 = ${G(2 * Q.swing * RAD / (Q.ticks - 1))};
    alb = ${G(L.dial)};
    float k = clamp(floor(a/step1 + 0.5), ${G(-(Q.ticks - 1) / 2)}, ${G((Q.ticks - 1) / 2)}), off = abs(r*sin(a - k*step1)), big = abs(k) > ${G((Q.ticks - 1) / 2 - 0.5)} || abs(k) < 0.5 ? 1.0 : 0.0;
    float tick = (1.0 - smoothstep(0.0, aw, off - mix(${G(Q.tickHalf[0])}, ${G(Q.tickHalf[1])}, big)))*smoothstep(-aw, aw, r - mix(${G(Q.tick[0] + 0.14)}, ${G(Q.tick[0])}, big))*(1.0 - smoothstep(-aw, aw, r - ${G(Q.tick[1])}))*step(0.0, cos(a - k*step1));
    alb = mix(alb, ${G(L.ink)}, tick);
    float na = mix(${G(-Q.swing * RAD)}, ${G(Q.swing * RAD)}, uGauge.x); vec2 nd = vec2(sin(na), cos(na)); float along = dot(vL.xy, nd), across = abs(dot(vL.xy, vec2(nd.y, -nd.x)));
    float needle = (1.0 - smoothstep(-aw, aw, across - ${G(Q.needle[0])}*(1.0 - 0.55*clamp(along/${G(Q.needle[1])}, 0.0, 1.0))))*smoothstep(-aw, aw, along + 0.4)*(1.0 - smoothstep(-aw, aw, along - ${G(Q.needle[1])}));
    alb = mix(alb, ${G(L.needle)}, needle); alb = mix(alb, ${G(L.brass)}*0.8, 1.0 - smoothstep(-aw, aw, r - ${G(Q.hub)}));
    ao *= 0.6 + 0.4*(1.0 - smoothstep(${G(Q.radius - Q.rim - 0.4)}, ${G(Q.radius - Q.rim)}, r)); glow = alb*${G(L.dialGlow)}; spec = ${G(ART.gloss.dial)}; power = 90.0;
  } else if (vMat == ${M.LAMP}) {
    vec3 c = mix(${G(L.wait)}*${G(L.waitGain)}, ${G(L.ready)}*${G(L.readyGain)}, uGauge.y); alb = c*${G(L.lampBody)}; glow = c*(1.0 - ${G(L.lampEdge)} + ${G(L.lampEdge)}*max(dot(n, V), 0.0)); spec = 0.3; power = 60.0;
  }
  float sh = sunShadow(vW, n);
  vec3 H = normalize(V + uSunDir), R = reflect(-V, n); float fres = 0.04 + 0.5*pow(1.0 - max(dot(n, V), 0.0), 5.0);
  vec3 c = shade(alb, n, sh)*mix(1.0, 0.25, metal);
  c += specTint*spec*(uSunColor*sh*pow(max(dot(n, H), 0.0), power)*step(0.0, dot(n, uSunDir)) + hemisphere(normalize(vec3(R.xy, R.z*mix(1.0, 5.0, metal))))*mix(fres, 0.9, metal));
  o = vec4(applyFog(c*ao + glow, vW), 1.0);
}`);
  const armDepth = kit.program('gust arm shadow', PLACE + 'void main(){ vec3 n, l; gl_Position = uSunVP*vec4(place(n, l), 1.0); }', 'void main(){}');

  // ───────────── The air. s: cm from where the fan begins; q: across it, -1 the right side … 1 the left ─────────────
  const FAN = `
uniform vec4 uFrom; uniform vec4 uFan; uniform vec4 uAir;       // where the fan begins, the way it points | half width there, tangent of its half angle, reach, length before a wall | strength of the streaks, the sheet, the billow; phase of the noise
uniform float uFree[${F.lanes}];                                // cm before a wall, for ways across the fan
float freeAt(float q){ float k = clamp(q*0.5 + 0.5, 0.0, 1.0)*${G(F.lanes - 1)}; int i = min(int(k), ${F.lanes - 2}); return mix(uFree[i], uFree[i + 1], k - float(i)); }
float wallFade(float s, float q){ float f = freeAt(q); return smoothstep(0.0, min(${G(F.wallFade)}, f*${G(F.wallShare)} + 0.01), f - s); }
vec3 onFan(float s, float q, float z){ return vec3(uFrom.xy + uFrom.zw*s + vec2(-uFrom.w, uFrom.z)*(q*(uFan.x + max(s, 0.0)*uFan.y)), z); }
`, DUST = `${G(L.air)}*${G(L.airGain)}*min(uSunColor*${G(L.airLight[0])} + uSkyAmbient*${G(L.airLight[1])}, vec3(${G(L.airLight[2])}))`;
  const SEG = S.segments, strip = new Float32Array((SEG + 1) * 4); for (let i = 0; i <= SEG; i++) strip.set([i / SEG, -1, i / SEG, 1], i * 4);
  const FL = 8, inst = new Float32Array(S.count * FL), instBuf = kit.buffer(inst, gl.DYNAMIC_DRAW);
  const streakMesh = kit.mesh({ mode: gl.TRIANGLE_STRIP, attributes: [{ loc: 0, size: 2, data: strip }, { loc: 1, size: 4, buffer: instBuf, stride: FL, offset: 0, divisor: 1 }, { loc: 2, size: 4, buffer: instBuf, stride: FL, offset: 4, divisor: 1 }] });
  const streakProg = kit.program('gust streaks', FAN + `
layout(location=0) in vec2 aPos; layout(location=1) in vec4 aA; layout(location=2) in vec4 aB;      // where its head is, its length, q, height | where its path ends, where it is down, where it has its own height; half its width, less a bit when fainter
uniform vec3 uSlot; uniform vec3 uAcross;                        // middle of the nozzle's slot, half of it sideways
out float vA; out float vE; out vec3 vW;
float qAt(float s){ return clamp(aA.z*(1.0 + ${G(S.lean)}*s/uFan.z), -1.0, 1.0); }
vec3 path(float s){
  float t = clamp(s/aB.y, 0.0, 1.0), e = t*(1.5 - 0.5*t*t), z = mix(${G(S.land)}, aA.w, smoothstep(aB.y*0.8, aB.z, s));
  vec3 a = uSlot + uAcross*aA.z + vec3(uFrom.zw*s, 0.0), b = onFan(s, qAt(s), z); float m = clamp(s/(aB.y*${G(S.over)}), 0.0, 1.0);      // they come down first, and are still moving over into their place in the fan
  return vec3(mix(a.xy, b.xy, m*m*(3.0 - 2.0*m)), mix(a.z, b.z, e));
}
void main(){
  float s = max(aA.x - aA.y*(1.0 - aPos.x), 0.0); vec3 p = path(s), dir = path(s + 1.0) - p;
  float w = aB.w*(0.25 + 0.75*sin(aPos.x*3.14159)), px = length(p - uEye)*2.0/(uP[1][1]*uResolution.y), thin = min(1.0, w/px), u = s/aB.x, u0 = s/min(aB.x, max(freeAt(aA.z), 1.0));
  p += normalize(cross(dir, uEye - p) + vec3(0.0, 0.0, 1e-5))*(aPos.y*max(w, px));
  vA = thin*smoothstep(0.0, 0.5, aPos.x)*(1.0 - smoothstep(0.85, 1.0, aPos.x))*smoothstep(0.0, ${G(S.fadeIn)}, u0)*(1.0 - smoothstep(${G(1 - S.fadeOut)}, 1.0, u))*wallFade(s, qAt(s))*uAir.x;
  vE = aPos.y; vW = p; gl_Position = uVP*vec4(p, 1.0);
}`, `
in float vA; in float vE; in vec3 vW; out vec4 o;
void main(){ float e = 1.0 - vE*vE; o = vec4(applyFog(${DUST}, vW), vA*e*e); }`);

  const [SR, SC] = F.rows, lattice = new Float32Array((SR + 1) * (SC + 1) * 2), latticeIx = new Uint16Array(SR * SC * 6);
  for (let j = 0, k = 0; j <= SR; j++) for (let i = 0; i <= SC; i++) { lattice[k++] = j / SR; lattice[k++] = i / SC * 2 - 1; }
  for (let j = 0, k = 0; j < SR; j++) for (let i = 0; i < SC; i++) { const a = j * (SC + 1) + i, b = a + SC + 1; latticeIx.set([a, a + 1, b, b, a + 1, b + 1], k); k += 6; }
  const sheetMesh = kit.mesh({ attributes: [{ loc: 0, size: 2, data: lattice }], index: latticeIx });
  const sheetProg = kit.program('gust sheet', FAN + `
layout(location=0) in vec2 aPos; out vec2 vS; out vec3 vW;
void main(){ vS = vec2(aPos.x*uFan.z, aPos.y); vW = onFan(vS.x, vS.y, ${G(O.z)}); gl_Position = uVP*vec4(vW, 1.0); }`, FAN + `
in vec2 vS; in vec3 vW; out vec4 o; uniform float uFar;        // share of the speed left at the end
void main(){
  float s = vS.x, q = vS.y, k = (1.0 - uFar)/uFan.z, along = -log(max(1.0 - k*s, 0.05))/k, across = q*(uFan.x + s*uFan.y);      // along: cm the air would have come had it not slowed
  vec2 c = vec2(along/${G(O.stretch)} - uAir.w, across/${G(O.grain)});
  float noise = vnoise(c + 17.0)*0.6 + vnoise(c*vec2(1.7, 2.3) - vec2(uAir.w*0.4, -31.0))*0.4;
  float a = smoothstep(${G(O.shape[0])}, ${G(O.shape[1])}, noise)*(1.0 - smoothstep(${G(1 - O.side)}, 1.0, abs(q)))*smoothstep(0.0, ${G(O.start)}, s)*(1.0 - smoothstep(${G(1 - O.end)}, 1.0, s/uFan.z));
  o = vec4(applyFog(${DUST}, vW), a*wallFade(s, q)*uAir.y);
}`);
  const billowProg = kit.program('gust billow', FAN + `
layout(location=0) in vec2 aPos; uniform float uT; out vec2 vQ; out vec3 vW; flat out vec2 vD;
void main(){
  float k = float(gl_InstanceID), r = k/${G(W.count)} + uT, n = floor(r), a = fract(r), h1 = hash21(vec2(k, n + 1.3)), h2 = hash21(vec2(k + 5.0, n + 2.7)), h3 = hash21(vec2(k + 11.0, n + 4.1));
  float q = (h1*2.0 - 1.0)*${G(W.wide)}*(0.8 + 0.35*a), size = mix(${G(W.radius[0])}, ${G(W.radius[1])}, sqrt(a))*(0.8 + 0.4*h2);
  vec3 c = onFan(min(uFan.w, freeAt(q)) - mix(${G(W.back[0])}, ${G(W.back[1])}, a)*(0.7 + 0.6*h3), q, mix(${G(W.rise[0])}, ${G(W.rise[1])}, a*(1.6 - 0.6*a))*(0.6 + 0.7*h2));
  float t = h3*6.2832 + a*(h1 - 0.5)*2.0; vec2 p = mat2(cos(t), sin(t), -sin(t), cos(t))*aPos;
  vW = c + (uCamRight*p.x + uCamUp*p.y)*size; vQ = aPos; vD = vec2(sin(a*3.14159)*uAir.z, h1*37.0 + a*0.6); gl_Position = uVP*vec4(vW, 1.0);
}`, FAN + `
in vec2 vQ; in vec3 vW; flat in vec2 vD; out vec4 o;
void main(){
  float r2 = dot(vQ, vQ), n = vnoise(vQ*1.6 + vD.y)*0.65 + vnoise(vQ*3.7 + vD.y*2.3)*0.35, s = dot(vW.xy - uFrom.xy, uFrom.zw);
  float a = vD.x*pow(max(1.0 - r2, 0.0), 1.5)*smoothstep(0.1, 0.9, n)*smoothstep(0.0, ${G(W.soft)}, vW.z)*smoothstep(0.0, ${G(W.soft)}, min(uFan.w, freeAt(dot(vW.xy - uFrom.xy, vec2(-uFrom.w, uFrom.z))/(uFan.x + max(s, 0.0)*uFan.y))) - s);
  o = vec4(applyFog(${DUST}, vW), a);
}`);

  // ───────────── State: worked out afresh each frame, but for how far the arm makes way for walls ─────────────
  const rnd = layout.rng(F.seed), POOL = 1024, dice = Float32Array.from({ length: POOL }, () => rnd());
  const hand = new Float32Array(16), arm = new Float32Array(12), from = new Float32Array(4), fan = new Float32Array(4), air = new Float32Array(4), free = new Float32Array(F.lanes), slot = new Float32Array(3), across = new Float32Array(3), gauge = new Float32Array(2);
  let vis = 0, long = 1, puffT = 0, close = 0, back = 0, settled = false, lastRoom;      // close, back: cm the arm makes way for walls
  const demo = globalThis.location && new URLSearchParams(location.search).get('demoGust');
  const turn = (v, c, s) => [v[0] * c - v[2] * s, v[1], v[0] * s + v[2] * c];      // up or down, about the axis to the left
  const between = (a, b, t) => a.map((x, i) => mix(x, b[i], t));

  function poseArm(view, power, dt) {
    const p = view.player, e = vis * vis * (3 - 2 * vis), D = A.down, U = A.up, yc = Math.cos(p.yawSim), ys = Math.sin(p.yawSim), z = p.eye + (p.z || 0);
    const ride = A.ride * (p.pitch - A.at), c = Math.cos(ride), s = Math.sin(ride), a = mix(D.yaw, U.yaw, e) * RAD, b = mix(D.pitch, U.pitch, e) * RAD, r = mix(D.roll, U.roll, e) * RAD;
    const F = [Math.cos(b) * Math.cos(a), Math.cos(b) * Math.sin(a), Math.sin(b)], L0 = [-Math.sin(a), Math.cos(a), 0], U0 = cross(F, L0);
    let X = F.map(x => -x), Y = add(U0.map(x => x * Math.cos(r)), L0, -Math.sin(r)), Z = add(L0.map(x => x * Math.cos(r)), U0, Math.sin(r));
    let h = D.hand.map((x, i) => x * (1 - e) * (1 - e) + A.via[i] * 2 * e * (1 - e) + U.hand[i] * e * e);
    const k = power * vis, w = view.time * A.shakeHz * TAU, q = A.shake * k; h = add(h, X, A.kick * k); h = add(h, Y, q * Math.sin(w)); h = add(h, Z, q * A.shakeSide[0] * Math.sin(w * A.shakeSide[1] + 1));
    // Walls near by. This one thing is eased by the frame's own time, so that turning past a corner does not make the hand jump.
    const B = view.building, wantClose = Math.max(0, A.room[1] - clear(B, p.x, p.y, -ys, yc, A.room[1])), ease = dt > 0 && settled ? 1 - Math.exp(-A.roomEase * dt) : 1; close += (wantClose - close) * ease;
    const out = U.hand[1] - close; back += (Math.max(0, A.room[0] - clear(B, p.x - ys * out, p.y + yc * out, yc, ys, A.room[0])) - back) * ease; settled = true;
    h[0] -= back * e; h[1] -= close * e; const inner = v => [v[0], v[1] - close * e, v[2]];
    X = turn(X, c, s); Y = turn(Y, c, s); Z = turn(Z, c, s); h = turn(h, c, s);
    const elbow = turn(inner(between(D.elbow, U.elbow, e)), c, s), shoulder = turn(inner(between(D.shoulder, U.shoulder, e)), c, s), wrist = add(add(h, X, A.wrist), Y, WRIST[1]);
    const way = v => [yc * v[0] - ys * v[1], ys * v[0] + yc * v[1], v[2]], place = v => { const q = way(v); return [q[0] + p.x, q[1] + p.y, q[2] + z]; };
    hand.set(way(X), 0); hand.set(way(Y), 4); hand.set(way(Z), 8); hand.set(place(h), 12); hand[15] = 1;
    let n = cross(sub(elbow, wrist), sub(shoulder, elbow)); n = Math.hypot(...n) < 1 ? [0, 1, 0] : unit(n);
    arm.set(place(wrist), 0); arm.set(place(elbow), 3); arm.set(place(shoulder), 6); arm.set(way(n), 9);
    const l = (u, v) => Math.hypot(...sub(u, v)); long = (2 * l(shoulder, wrist) + l(elbow, wrist) + l(shoulder, elbow)) / 3;
    for (let i = 0; i < 3; i++) { const at = v => hand[i] * v[0] + hand[4 + i] * v[1] + hand[8 + i] * v[2]; slot[i] = hand[12 + i] + at(nozzle.slot); across[i] = at(nozzle.side) * nozzle.half; }
  }
  // cm from (x, y) along (dx, dy) to the first wall, the world's edge or the lift shaft, at most `far`
  let solid = null;                          // walls and lockers: what stops the air in the rules, too
  function clear(B, x, y, dx, dy, far) {
    const { W: ww, H: wh } = layout.world;
    far = Math.max(0, Math.min(far, dx > 1e-6 ? (ww - x) / dx : dx < -1e-6 ? -x / dx : far, dy > 1e-6 ? (wh - y) / dy : dy < -1e-6 ? -y / dy : far));
    solid ??= [...B.walls, ...(B.lockers || []).map(({ x, y, nx, ny, w, depth: d }) => ({ x0: Math.min(x, x + nx * d) - Math.abs(ny) * w / 2, y0: Math.min(y, y + ny * d) - Math.abs(nx) * w / 2, x1: Math.max(x, x + nx * d) + Math.abs(ny) * w / 2, y1: Math.max(y, y + ny * d) + Math.abs(nx) * w / 2 }))];
    for (const w of solid) {
      let t0 = 0, t1 = far;
      for (let a = 0; a < 2; a++) {
        const o = a ? y : x, d = a ? dy : dx, lo = a ? w.y0 : w.x0, hi = a ? w.y1 : w.x1;
        if (Math.abs(d) < 1e-6) { if (o < lo || o > hi) t1 = -1; continue; }
        const u = (lo - o) / d, v = (hi - o) / d; t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v));
      }
      if (t0 <= t1) far = t0;
    }
    if (B.core) { const cx = B.core.x - x, cy = B.core.y - y, b = cx * dx + cy * dy, h = B.core.r ** 2 - (cx * cx + cy * cy - b * b); if (b > 0 && h > 0) far = Math.min(far, Math.max(0, b - Math.sqrt(h))); }
    return far;
  }
  function poseAir(view, u) {
    const p = view.player, B = view.building, fx = Math.cos(p.yawSim), fy = Math.sin(p.yawSim), tan = Math.tan(u.half), sx = p.x + fx * u.nozzle, sy = p.y + fy * u.nozzle;
    from.set([sx, sy, fx, fy]); fan.set([u.mouth, tan, u.reach, u.length]);
    for (let i = 0; i < F.lanes; i++) {      // each way across: first out to it from the player, as far as the fan's beginning, then along it
      const q = i / (F.lanes - 1) * 2 - 1, side = q * u.mouth, l0 = Math.hypot(u.nozzle, side), slope = q * tan, l1 = Math.hypot(1, slope);
      const ok = clear(B, p.x, p.y, (fx * u.nozzle - fy * side) / l0, (fy * u.nozzle + fx * side) / l0, l0) >= l0 - 0.01;
      free[i] = ok ? Math.min(u.length, clear(B, sx - fy * side, sy + fx * side, (fx - fy * slope) / l1, (fy + fx * slope) / l1, u.reach * l1) / l1) : 0;
      if (free[i] > u.reach - 0.5) free[i] = u.reach + F.wallFade;         // nothing in the way: the end of the reach has its own fading
    }
    const room = lastRoom = B.rooms.find(r => p.x >= r.x0 && p.x <= r.x1 && p.y >= r.y0 && p.y <= r.y1) || lastRoom, foul = room ? 1 - room.air : 1;
    const seen = vis * (L.clear + (1 - L.clear) * foul) * (1 + L.powerGain * (u.power - 1)), stopped = clamp01((u.reach - W.below - u.length) / W.grown);
    air[0] = seen * L.streaks * mix(F.crowd[0], 1, clamp01(u.length / F.crowd[1])); air[1] = Math.min(seen, 1) * L.sheet; air[2] = seen * L.billow * stopped; air[3] = view.time * u.speed / O.stretch % 4096; puffT = view.time / W.life % 4096;
    // The streaks: where each would be had the gust been running for ever, from the time alone.
    const k = (1 - u.far) / u.reach, put = (t, v) => (1 - Math.exp(-v * k * t)) / k;
    for (let i = 0, o = 0; i < S.count; i++, o += FL) {
      const life = mix(S.life[0], S.life[1], dice[i]);
      const turns = view.time / life + dice[i + 256], n = Math.floor(turns), t = (turns - n) * life, d = j => dice[(i * 61 + n * 389 + j * 131) % POOL];
      const q = (d(0) * 2 - 1) * S.fan, v = u.speed * F.fanAt * (1 - (1 - u.edge) * q * q), lo = S.height[0], hi = S.height[1];
      inst[o] = put(t, v); inst[o + 1] = mix(S.length[0], S.length[1], d(1)); inst[o + 2] = q; inst[o + 3] = lo + (hi - lo) * Math.pow(d(2), S.low);
      inst[o + 4] = Math.min(put(life, v), u.reach); inst[o + 5] = Math.min(put(life * S.down, v), Math.max(S.steep, u.length * 0.8)); inst[o + 6] = Math.max(inst[o + 5] + 1, put(life * S.rise, v)); inst[o + 7] = mix(S.width[0], S.width[1], d(3)) / 2;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, instBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, inst);
  }
  function setArm(q) { gl.useProgram(q.p); gl.uniformMatrix4fv(q.u.uHand, false, hand); gl.uniform3fv(q.u.uArm, arm); gl.uniform1f(q.u.uLong, long); }
  function setAir(q) { gl.useProgram(q.p); gl.uniform4fv(q.u.uFrom, from); gl.uniform4fv(q.u.uFan, fan); gl.uniform4fv(q.u.uAir, air); if (q.u.uFree) gl.uniform1fv(q.u.uFree, free); }

  return {
    update(view, dt) {
      const u = view.gust; vis = u && u.owned && view.building ? u.vis : 0; if (demo !== null && demo !== undefined && vis > 0) vis = clamp01(+demo);
      if (!(vis > 0.001)) { vis = 0; settled = false; return; }
      poseArm(view, u.power, dt); poseAir(view, u); gauge[0] = clamp01(u.charge); gauge[1] = u.ready ? 1 : 0;
    },
    drawShadow() { if (vis) { setArm(armDepth); armMesh.draw(); } },
    drawOpaque() { if (vis) { setArm(armProg); gl.uniform2fv(armProg.u.uGauge, gauge); armMesh.draw(); } },
    drawTransparent({ view }) {
      if (!vis) return;
      setAir(sheetProg); gl.uniform1f(sheetProg.u.uFar, view.gust.far); sheetMesh.draw();
      if (air[2] > 0.001) { setAir(billowProg); gl.uniform1f(billowProg.u.uT, puffT); gl.bindVertexArray(kit.quad.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, W.count); }
      setAir(streakProg); gl.uniform3fv(streakProg.u.uSlot, slot); gl.uniform3fv(streakProg.u.uAcross, across); streakMesh.draw(S.count);
    },
    dispose() { for (const m of [armMesh, streakMesh, sheetMesh]) m.dispose(); gl.deleteBuffer(vb); gl.deleteBuffer(instBuf); for (const q of [armProg, armDepth, streakProg, sheetProg, billowProg]) gl.deleteProgram(q.p); },
    stats: { armTriangles: g.ix.length / 3, streakTriangles: SEG * 2 * S.count, sheetTriangles: latticeIx.length / 3, billowTriangles: W.count * 2 },
  };
}
