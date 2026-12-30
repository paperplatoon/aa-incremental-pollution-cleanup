// The fixed geometry of a 'grid' plan (the pyramid's floors): rooms with doorways in walls along x and along y, round a lift shaft. The same
// vertices, materials and two index lists as _building_shell.js. The shaft itself is _building_core.js. Used by building.js only.
import { MAT, brush, ceilings, buildCasters } from './_building_shell.js';

// Lamps in a square pattern, so that none hangs where the shaft stands. Each fills two tiles of its room's ceiling grid.
export function gridLamps(B, S) {
  const T = S.tile, out = [];
  B.zones.forEach((Z, zone) => {
    const w = Z.x1 - Z.x0, h = Z.y1 - Z.y0, k = Math.max(1, Math.round(Math.sqrt(w * h / S.areaPerLamp)));
    const snap = (i, size, off) => { const p = ((i + 0.5) / k - 0.5) * size; return Math.sign(p) * (Math.round((Math.abs(p) - off) / T) * T + off); };      // off: half a tile where a lamp lies across a joint
    for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) out.push({ x: (Z.x0 + Z.x1) / 2 + snap(i, w, T / 2), y: (Z.y0 + Z.y1) / 2 + snap(j, h, 0), zone });
  });
  return out.map((l, i) => ({ ...l, seed: (i * 0.618034 + 0.13) % 1 }));
}

// The plan's walls as { along, u0, u1, v0, v1 } (u along the wall, v across it), cut off where they run into the shaft.
function runs(B, S) {
  const C = B.core, out = [];
  for (const w of B.walls) {
    const along = w.y1 - w.y0 > w.x1 - w.x0 ? 'y' : 'x', [u0, u1, v0, v1] = along === 'x' ? [w.x0, w.x1, w.y0, w.y1] : [w.y0, w.y1, w.x0, w.x1];
    const cu = C && (along === 'x' ? C.x : C.y), cv = C && (along === 'x' ? C.y : C.x), hit = C && v0 < cv && v1 > cv && u0 < cu && u1 > cu, cut = C && C.r - S.core.wallIn;
    if (hit) out.push({ along, u0, u1: cu - cut, v0, v1, core1: true }, { along, u0: cu + cut, u1, v0, v1, core0: true }); else out.push({ along, u0, u1, v0, v1 });
  }
  return out;
}

export function buildGrid({ W, H }, B, S, lamps) {
  const pen = brush(), { quad, box, low, high } = pen, Z1 = B.height + 1, K = S.skirt, C = S.casing, UP = [0, 0, 1];
  // a box in the wall's own directions; skip: faces of 'u U v V z Z'
  const slab = (along, u0, v0, z0, u1, v1, z1, mat, grain, skip = '') => (along === 'x' ? box(u0, v0, z0, u1, v1, z1, mat, grain, skip.replace(/u/g, 'x').replace(/U/g, 'X').replace(/v/g, 'y').replace(/V/g, 'Y'))
    : box(v0, u0, z0, v1, u1, z1, mat, grain, skip.replace(/u/g, 'y').replace(/U/g, 'Y').replace(/v/g, 'x').replace(/V/g, 'X')));
  const skirt = (along, u0, u1, v, s) => slab(along, u0, Math.min(v, v + s * K.thick), -1, u1, Math.max(v, v + s * K.thick), K.height, MAT.SKIRT, along === 'x' ? 0 : 1, s > 0 ? 'vz' : 'Vz');

  // ── inner walls. An end is in an outer wall, in the shaft, or at a doorway
  for (const w of runs(B, S)) {
    const L = w.along === 'x' ? W : H, a = w.u0 <= 0, b = w.u1 >= L, u0 = a ? -3 : w.u0, u1 = b ? L + 3 : w.u1, out = S.core.skirtIn;
    slab(w.along, u0, w.v0, -1, u1, w.v1, Z1, MAT.WALL, 2, `zZ${a || w.core0 ? 'u' : ''}${b || w.core1 ? 'U' : ''}`); slab(w.along, u0, w.v0, Z1 - 1, u1, w.v1, Z1, MAT.TOP, 2, 'uUvVz');
    const s0 = a ? u0 : w.core0 ? w.u0 + out : w.u0 + C.width, s1 = b ? u1 : w.core1 ? w.u1 - out : w.u1 - C.width;
    skirt(w.along, s0, s1, w.v0, -1); skirt(w.along, s0, s1, w.v1, 1);
  }
  // ── doorways: lining, casing on both faces, wall above
  for (const D of B.doors) {
    const [u, v] = D.along === 'x' ? [D.x, D.y] : [D.y, D.x], h = S.door.height, l = C.lining, p = C.proud, a = u - D.half, b = u + D.half, v0 = v - D.thick / 2, v1 = v + D.thick / 2, A = D.along, across = A === 'x' ? 0 : 1;
    pen.to(low);
    slab(A, a - 1, v0 - p, -1, a + l, v1 + p, h, MAT.TIMBER, 2, 'uzZ'); slab(A, b - l, v0 - p, -1, b + 1, v1 + p, h, MAT.TIMBER, 2, 'UzZ');
    for (const [f0, f1] of [[v0 - p, v0 + 1], [v1 - 1, v1 + p]]) { slab(A, a - C.width, f0, -1, a + l * 0.5, f1, h + C.width, MAT.TIMBER, 2, 'z'); slab(A, b - l * 0.5, f0, -1, b + C.width, f1, h + C.width, MAT.TIMBER, 2, 'z'); }
    pen.to(high);
    slab(A, a - 1, v0 - p + 0.1, h - l, b + 1, v1 + p - 0.1, h + 1, MAT.TIMBER, across, 'uU');
    for (const [f0, f1] of [[v0 - p + 0.15, v0 + 1], [v1 - 1, v1 + p - 0.15]]) slab(A, a, f0, h - l * 0.5, b, f1, h + C.width, MAT.TIMBER, across, 'uU');
    slab(A, a, v0, h, b, v1, Z1, MAT.WALL, 2, 'uUzZ');
  }
  pen.to(low);
  // ── outer walls: no way out and no windows for now
  const t = B.wall;
  for (const [y, s] of [[0, 1], [H, -1]]) {
    quad([-4, y, -2], [W + 4, y, -2], [W + 4, y, Z1], [-4, y, Z1], [0, s, 0], MAT.WALL); quad([-t, y, Z1], [W + t, y, Z1], [W + t, y - s * t, Z1], [-t, y - s * t, Z1], UP, MAT.TOP); skirt('x', -3, W + 3, y, s);
  }
  for (const [x, s] of [[0, 1], [W, -1]]) {
    quad([x, -4, -2], [x, H + 4, -2], [x, H + 4, Z1], [x, -4, Z1], [s, 0, 0], MAT.WALL); quad([x, 0, Z1], [x, H, Z1], [x - s * t, H, Z1], [x - s * t, 0, Z1], UP, MAT.TOP); skirt('y', -3, H + 3, x, s);
  }
  pen.to(high); ceilings(pen, B, S, lamps);
  return pen.done();
}

// What throws the shadows of the walls and the shaft, as buildCasters does
export function gridCasters(B, S, height, inset) {
  const base = buildCasters({ walls: runs(B, S).map(w => (w.along === 'x' ? { x0: w.u0, y0: w.v0, x1: w.u1, y1: w.v1 } : { x0: w.v0, y0: w.u0, x1: w.v1, y1: w.u1 })) }, height, inset);
  if (!B.core) return base;
  const v = [...base.vertices], ix = [...base.index], o = v.length / 3, n = 40, r = B.core.r - inset;
  for (let i = 0; i < n; i++) { const a = i / n * 2 * Math.PI, x = B.core.x + Math.cos(a) * r, y = B.core.y + Math.sin(a) * r, k = o + 2 * i, j = o + 2 * ((i + 1) % n); v.push(x, y, 0, x, y, height); ix.push(k, j, j + 1, k, j + 1, k + 1, o + 2 * n, k + 1, j + 1); }
  v.push(B.core.x, B.core.y, height);
  return { vertices: new Float32Array(v), index: new Uint16Array(ix) };
}
