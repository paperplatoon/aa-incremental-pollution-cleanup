// The office's fixed geometry as one vertex list: walls, skirting, door frames, windows, ceiling, lamps, the way out. Used by building.js only.
// Vertex: position 3, normal 3, material, local x y, extra. Two index lists: `low` is always drawn, `high` (ceiling, lamps, lintels,
// what lies outside) only while the eye is below the ceiling.
export const MAT = { WALL: 0, SKIRT: 1, TIMBER: 2, CEILING: 3, LAMP: 4, METAL: 5, PANE: 6, OUTSIDE: 7, SILL: 8, CONCRETE: 9, DOOR: 10, TOP: 11 };
export const STRIDE = 10;

export function lampList(B, S) {           // [{ x, y, zone, seed }], each filling two tiles of its room's ceiling grid
  const T = S.tile, out = [];
  B.zones.forEach((Z, zone) => {
    const cx = (Z.x0 + Z.x1) / 2, cy = (Z.y0 + Z.y1) / 2, w = Z.x1 - Z.x0;
    if (Z.corridor) { const n = Math.floor(w / S.corridorPitch) + 1; for (let i = 0; i < n; i++) for (const s of [-1, 1]) { const x = (i - (n - 1) / 2) * S.corridorPitch; if (Math.abs(x) + T < w / 2) out.push({ x: cx + x, y: cy + s * T, zone }); } }
    else { const n = Math.max(1, Math.round(w * (Z.y1 - Z.y0) / S.areaPerLamp)); for (let i = 0; i < n; i++) out.push({ x: cx + (Math.round((((i + 0.5) / n - 0.5) * w - T / 2) / T) + 0.5) * T, y: cy, zone }); }
  });
  return out.map((l, i) => ({ ...l, seed: (i * 0.618034 + 0.13) % 1 }));
}

// What the builders draw with: quads and boxes into one vertex list and two index lists, `low` until to(high)
export function brush() {
  const v = [], low = [], high = [], UP = [0, 0, 1]; let idx = low;
  function quad(a, b, c, d, n, mat, extra = 0, uv = [[0, 0], [0, 0], [0, 0], [0, 0]]) {
    const o = v.length / STRIDE; [a, b, c, d].forEach((p, i) => v.push(...p, ...n, mat, uv[i][0], uv[i][1], extra));
    idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  function box(x0, y0, z0, x1, y1, z1, mat, grain = 2, skip = '') {      // skip: faces nobody can see, of 'x X y Y z Z' (capital: the far one)
    const has = f => !skip.includes(f);
    if (has('x')) quad([x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1], [-1, 0, 0], mat, grain);
    if (has('X')) quad([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], [1, 0, 0], mat, grain);
    if (has('y')) quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], mat, grain);
    if (has('Y')) quad([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], [0, 1, 0], mat, grain);
    if (has('z')) quad([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [0, 0, -1], mat, grain);
    if (has('Z')) quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], UP, mat, grain);
  }
  return { quad, box, low, high, to(list) { idx = list; }, done: () => ({ vertices: new Float32Array(v), index: new Uint16Array([...low, ...high]), low: low.length }) };
}

export function buildShell({ W, H }, B, S, lamps, exitY) {
  const pen = brush(), { quad, box, low, high } = pen, Z1 = B.height + 1, UP = [0, 0, 1];
  const K = S.skirt, C = S.casing, t = B.wall;
  const skirtX = (x0, x1, y, s) => box(x0, Math.min(y, y + s * K.thick), -1, x1, Math.max(y, y + s * K.thick), K.height, MAT.SKIRT, 0, s > 0 ? 'yz' : 'Yz');
  const skirtY = (y0, y1, x, s) => box(Math.min(x, x + s * K.thick), y0, -1, Math.max(x, x + s * K.thick), y1, K.height, MAT.SKIRT, 1, s > 0 ? 'xz' : 'Xz');

  // ── inner walls
  for (const w of B.walls) {
    if (w.y1 - w.y0 > w.x1 - w.x0) {       // between two rooms
      box(w.x0, w.y0 - 2, -1, w.x1, w.y1 + 2, Z1, MAT.WALL, 2, 'yYzZ'); box(w.x0, w.y0, Z1 - 1, w.x1, w.y1, Z1, MAT.TOP, 2, 'xXyYz');
      skirtY(w.y0, w.y1, w.x0, -1); skirtY(w.y0, w.y1, w.x1, 1);
    } else {                               // along the corridor
      const a = w.x0 <= 0, b = w.x1 >= W, x0 = a ? -3 : w.x0, x1 = b ? W + 3 : w.x1;
      box(x0, w.y0, -1, x1, w.y1, Z1, MAT.WALL, 2, `zZ${a ? 'x' : ''}${b ? 'X' : ''}`); box(x0, w.y0, Z1 - 1, x1, w.y1, Z1, MAT.TOP, 2, 'xXyYz');
      const s0 = a ? x0 : w.x0 + C.width, s1 = b ? x1 : w.x1 - C.width; skirtX(s0, s1, w.y0, -1); skirtX(s0, s1, w.y1, 1);
    }
  }
  // ── doorways: lining, casing on both faces, wall above
  for (const Z of B.zones) if (Z.door) {
    const { x, half, y0, y1 } = Z.door, h = S.door.height, l = C.lining, p = C.proud, a = x - half, b = x + half;
    box(a - 1, y0 - p, -1, a + l, y1 + p, h, MAT.TIMBER, 2, 'xzZ'); box(b - l, y0 - p, -1, b + 1, y1 + p, h, MAT.TIMBER, 2, 'XzZ');
    for (const [f0, f1] of [[y0 - p, y0 + 1], [y1 - 1, y1 + p]]) { box(a - C.width, f0, -1, a + l * 0.5, f1, h + C.width, MAT.TIMBER, 2, 'z'); box(b - l * 0.5, f0, -1, b + C.width, f1, h + C.width, MAT.TIMBER, 2, 'z'); }
    pen.to(high);
    box(a - 1, y0 - p + 0.1, h - l, b + 1, y1 + p - 0.1, h + 1, MAT.TIMBER, 0, 'xX');
    for (const [f0, f1] of [[y0 - p + 0.15, y0 + 1], [y1 - 1, y1 + p - 0.15]]) box(a, f0, h - l * 0.5, b, f1, h + C.width, MAT.TIMBER, 0, 'xX');
    box(a, y0, h, b, y1, Z1, MAT.WALL, 2, 'xXzZ');
    pen.to(low);
  }
  // ── outer walls. u runs along the wall, d is the depth into it (negative: into the room)
  function outer(axis, at, s, length, holes) {        // s: +1 when the inside is on the wall's larger side
    const P = axis === 'x' ? (u, z, d) => [u, at - s * d, z] : (u, z, d) => [at - s * d, u, z], n = axis === 'x' ? [0, s, 0] : [s, 0, 0], N = (a, b) => (axis === 'x' ? [a, 0, b] : [0, a, b]);
    const slab = (u0, z0, d0, u1, z1, d1, mat, grain) => { const p = P(u0, z0, d0), q = P(u1, z1, d1), lo = p.map((e, i) => Math.min(e, q[i])), hi = p.map((e, i) => Math.max(e, q[i])); box(...lo, ...hi, mat, grain); };
    const cuts = [-4, ...holes.flatMap(h => [h.a, h.b]), length + 4], rows = holes.length ? [-2, ...(holes[0].z0 > 0 ? [holes[0].z0] : []), holes[0].z1, Z1] : [-2, Z1];
    for (let i = 0; i + 1 < cuts.length; i++) for (let k = 0; k + 1 < rows.length; k++) {
      if (i % 2 === 1 && k === rows.length - 3) continue;            // the opening: the row below the topmost
      quad(P(cuts[i], rows[k], 0), P(cuts[i + 1], rows[k], 0), P(cuts[i + 1], rows[k + 1], 0), P(cuts[i], rows[k + 1], 0), n, MAT.WALL);
    }
    quad(P(-t, Z1, 0), P(length + t, Z1, 0), P(length + t, Z1, t), P(-t, Z1, t), UP, MAT.TOP);
    for (const h of holes) {
      const D = h.z0 > 0 ? S.window.depth : t, F = S.window.frame, mid = (h.a + h.b) / 2;
      quad(P(h.a, h.z0, 0), P(h.a, h.z1, 0), P(h.a, h.z1, D), P(h.a, h.z0, D), N(1, 0), MAT.WALL); quad(P(h.b, h.z0, 0), P(h.b, h.z1, 0), P(h.b, h.z1, D), P(h.b, h.z0, D), N(-1, 0), MAT.WALL);
      quad(P(h.a, h.z1, 0), P(h.b, h.z1, 0), P(h.b, h.z1, D), P(h.a, h.z1, D), N(0, -1), MAT.WALL);
      if (h.z0 > 0) {
        quad(P(h.a, h.z0, D - 1), P(h.b, h.z0, D - 1), P(h.b, h.z1, D - 1), P(h.a, h.z1, D - 1), n, MAT.PANE);
        slab(h.a - 4, h.z0 - 2.5, -S.window.sill, h.b + 4, h.z0 + 0.4, 0.5, MAT.SILL, 0); slab(h.a, h.z0 - 2.4, 0, h.b, h.z0 + 0.3, D, MAT.SILL, 0);
        slab(h.a, h.z0, D - 5, h.a + F, h.z1, D, MAT.METAL); slab(h.b - F, h.z0, D - 5, h.b, h.z1, D, MAT.METAL); slab(mid - F / 2, h.z0, D - 5, mid + F / 2, h.z1, D, MAT.METAL);
        slab(h.a, h.z0, D - 4.8, h.b, h.z0 + F, D, MAT.METAL); slab(h.a, h.z1 - F, D - 4.8, h.b, h.z1, D, MAT.METAL); slab(h.a, h.z1 - S.window.transom - F, D - 4.8, h.b, h.z1 - S.window.transom, D, MAT.METAL);
      }
    }
    return { slab, quad: (a, b, c, d, nn, mat) => quad(P(...a), P(...b), P(...c), P(...d), nn, mat) };
  }
  const windows = [...B.zones].filter(Z => !Z.corridor), row = south => windows.filter(Z => (Z.y0 <= 0) === south).flatMap(Z => {
    const w = Z.x1 - Z.x0, n = Math.min(3, Math.max(2, Math.round(w / S.window.pitch))), half = S.window.width / 2;
    return Array.from({ length: n }, (_, i) => { const c = Z.x0 + w * (i + 0.5) / n; return { a: c - half, b: c + half, z0: S.window.sillZ, z1: S.window.head }; });
  });
  outer('x', 0, 1, W, row(true)); outer('x', H, -1, W, row(false)); outer('y', W, -1, H, []);
  skirtX(-3, W + 3, 0, 1); skirtX(-3, W + 3, H, -1); skirtY(-3, H + 3, W, -1);
  // ── the way out, in the west wall
  const E = S.exit, a = exitY - E.half, b = exitY + E.half, west = outer('y', 0, 1, H, [{ a, b, z0: -2, z1: E.height }]);
  skirtY(-3, a - C.width, 0, 1); skirtY(b + C.width, H + 3, 0, 1);
  west.slab(a - C.width, -1, -C.proud, a + 1.5, E.height + C.width, t, MAT.DOOR); west.slab(b - 1.5, -1, -C.proud, b + C.width, E.height + C.width, t, MAT.DOOR);
  pen.to(high);
  west.slab(a, E.height - 1.5, -C.proud + 0.1, b, E.height + C.width, t, MAT.DOOR, 0);
  for (const [y, s] of [[a, 1], [b, -1]]) {            // two leaves, folded back outwards
    const y0 = Math.min(y, y + s * E.thick), y1 = Math.max(y, y + s * E.thick), x1 = -t - 1, x0 = x1 - (E.half - 2), r = E.rail;
    box(x0, y0, 1, x0 + r, y1, E.height - 2, MAT.DOOR); box(x1 - r, y0, 1, x1, y1, E.height - 2, MAT.DOOR);
    for (const [z0, z1] of [[1, 1 + 2.4 * r], [98, 98 + r], [E.height - 2 - r, E.height - 2]]) box(x0 + r, y0 + 0.2, z0, x1 - r, y1 - 0.2, z1, MAT.DOOR, 0, 'xX');
  }
  const R = E.reach, y0 = exitY - R, y1 = exitY + R;
  quad([-S.floorPast, y0, 0], [-R, y0, 0], [-R, y1, 0], [-S.floorPast, y1, 0], UP, MAT.CONCRETE);
  for (const q of [[[-R, y0, -1], [-R, y1, -1], [-R, y1, R], [-R, y0, R]], [[-t, y0, -1], [-R, y0, -1], [-R, y0, R], [-t, y0, R]], [[-t, y1, -1], [-R, y1, -1], [-R, y1, R], [-t, y1, R]], [[-t, y0, R], [-R, y0, R], [-R, y1, R], [-t, y1, R]]]) quad(...q, UP, MAT.OUTSIDE);

  ceilings(pen, B, S, lamps);
  return pen.done();
}

// ── ceilings and lamps
export function ceilings({ quad, box }, B, S, lamps, shift = () => 0) {      // shift: cm along x by which a room's tiles are moved
  B.zones.forEach((Z, k) => {
    const cx = (Z.x0 + Z.x1) / 2 - shift(Z), cy = (Z.y0 + Z.y1) / 2, e = 3, c = [[Z.x0 - e, Z.y0 - e], [Z.x1 + e, Z.y0 - e], [Z.x1 + e, Z.y1 + e], [Z.x0 - e, Z.y1 + e]];
    quad(...c.map(([x, y]) => [x, y, B.height]), [0, 0, -1], MAT.CEILING, k, c.map(([x, y]) => [x - cx, y - cy]));
  });
  lamps.forEach(({ x, y }, i) => {
    const hx = S.tile - 1.5, hy = S.tile / 2 - 1.5, r = S.lamp.rim, z = B.height - S.lamp.drop, uv = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    quad(...uv.map(([a, b]) => [x + a * (hx - r * 0.5), y + b * (hy - r * 0.5), z + 0.7]), [0, 0, -1], MAT.LAMP, i, uv);
    box(x - hx, y - hy, z, x + hx, y - hy + r, B.height + 0.5, MAT.METAL, 0, 'Z'); box(x - hx, y + hy - r, z, x + hx, y + hy, B.height + 0.5, MAT.METAL, 0, 'Z');
    box(x - hx, y - hy + r, z, x - hx + r, y + hy - r, B.height + 0.5, MAT.METAL, 0, 'yYZ'); box(x + hx - r, y - hy + r, z, x + hx, y + hy - r, B.height + 0.5, MAT.METAL, 0, 'yYZ');
  });
}

// What throws the inner walls' shadows: plain boxes, lower than the walls, so that the shadow stays a short one.
export function buildCasters(B, height, inset) {      // inset: cm inside the drawn faces, so that a wall does not shade itself
  const v = [], ix = [], e = inset;
  for (const w of B.walls) {
    const o = v.length / 3; for (const z of [0, height]) for (const [x, y] of [[w.x0 + e, w.y0 + e], [w.x1 - e, w.y0 + e], [w.x1 - e, w.y1 - e], [w.x0 + e, w.y1 - e]]) v.push(x, y, z);
    ix.push(o + 4, o + 5, o + 6, o + 4, o + 6, o + 7); for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; ix.push(o + i, o + j, o + 4 + j, o + i, o + 4 + j, o + 4 + i); }
  }
  return { vertices: new Float32Array(v), index: new Uint16Array(ix) };
}
