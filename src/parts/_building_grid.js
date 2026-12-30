// The fixed geometry of a 'grid' plan (the pyramid's floors): rooms with doorways in walls along x and along y, round a lift shaft. The same
// vertices, materials and two index lists as _building_shell.js. The shaft itself is _building_core.js. Used by building.js only.
import { MAT, brush, ceilings, buildCasters } from './_building_shell.js';

// How many lamps a room takes along x and along y: one for every so many cm of it
const lampCount = (Z, S) => { const pitch = Math.sqrt(S.areaPerLamp); return [Z.x1 - Z.x0, Z.y1 - Z.y0].map(size => Math.max(1, Math.round(size / pitch))); };
// cm along x by which a room's ceiling grid is moved: with an odd number of columns a lamp, two tiles wide, hangs in the very middle, so a joint must lie there
const gridShift = (Z, S) => (lampCount(Z, S)[0] % 2 ? S.tile / 2 : 0);
// Lamps in columns and rows, as many as the room's own width and depth call for. Each fills two tiles of its room's ceiling grid.
// A lamp whose place is in the supply closet or its walls does not hang there; the first such gives its place in the list
// to the closet's own, in the middle of the closet on the same ceiling grid, zone B.zones.length. `lost`: where the missing ones would be.
// `all`: every lamp of the pattern, then the closet's. The rooms' light is worked out from these, so that a closet does not change it; `at`: a lamp's place in `all`.
export function gridLamps(B, S) {
  const T = S.tile, out = [];
  B.zones.forEach((Z, zone) => {
    const w = Z.x1 - Z.x0, h = Z.y1 - Z.y0, [nx, ny] = lampCount(Z, S);
    const snap = (i, k, size, off) => { const p = ((i + 0.5) / k - 0.5) * size; return Math.sign(p) * (Math.round((Math.abs(p) - off) / T) * T + off); };      // off: half a tile where a lamp lies across a joint
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) out.push({ x: (Z.x0 + Z.x1) / 2 + snap(i, nx, w, T / 2 - gridShift(Z, S)), y: (Z.y0 + Z.y1) / 2 + snap(j, ny, h, 0), zone });
  });
  const all = out.map((l, i) => ({ ...l, seed: (i * 0.618034 + 0.13) % 1, at: i })), K = B.closet; if (!K) return Object.assign(all, { lost: [], all });
  const kx = (K.x0 + K.x1) / 2, ky = (K.y0 + K.y1) / 2, Z = B.zones[B.zoneAt(kx, ky)], cx = (Z.x0 + Z.x1) / 2, cy = (Z.y0 + Z.y1) / 2, off = T / 2 - gridShift(Z, S);
  const own = { x: cx + Math.round((kx - cx - off) / T) * T + off, y: cy + Math.round((ky - cy) / T) * T, zone: B.zones.length, at: all.length, seed: 0.5 }, list = [], lost = [];
  for (const l of all) if (l.x + T > K.ex0 && l.x - T < K.ex1 && l.y + T / 2 > K.ey0 && l.y - T / 2 < K.ey1) { if (!lost.length) list.push(own); lost.push(l); } else list.push(l);
  if (!lost.length) list.push(own);
  return Object.assign(list, { lost, all: [...all, own] });
}

// GLSL for whatever mirrors the lamps: which column and row of rooms a place is in, and how much of that room's lamps lies over it (up: a place
// on the ceiling; soft: blur, cm). Rooms in a column share their width and rooms in a row their depth, so columns and rows do for all of them.
export function lampGlsl(kit, B, S, lamps) {
  const g = kit.glsl, zones = B.zones, pattern = lamps.all.filter(l => l.zone < zones.length), uniq = a => [...new Set(a)].sort((p, q) => p - q);
  const cols = uniq(zones.map(Z => Z.x0)), rows = uniq(zones.map(Z => Z.y0)), at = (key, from) => from.map(v => uniq(pattern.filter(l => zones[l.zone][key + '0'] === v).map(l => l[key])));
  const lx = at('x', cols), ly = at('y', rows), n = Math.ceil(Math.max(...lx.map(a => a.length), ...ly.map(a => a.length)) / 4);      // vec4s per column or row
  const list = (type, a) => `${type}[${a.length}](${a.map(v => g(v)).join(', ')})`, packed = a => list('vec4', a.flatMap(v => Array.from({ length: n }, (_, k) => [0, 1, 2, 3].map(i => v[k * 4 + i] ?? 1e6))));
  const size = (key, from) => from.map(v => { const Z = zones.find(q => q[key + '0'] === v); return [v, Z[key + '1'] - v]; });
  return `const vec2 COL[${cols.length}] = ${list('vec2', size('x', cols))}, ROW[${rows.length}] = ${list('vec2', size('y', rows))};      // where each begins, its size
const vec4 LAMPX[${cols.length * n}] = ${packed(lx)}, LAMPY[${rows.length * n}] = ${packed(ly)};
ivec2 roomCell(vec2 p){ ivec2 c = ivec2(0); for (int i = 1; i < ${cols.length}; i++) if (p.x >= COL[i].x) c.x = i; for (int j = 1; j < ${rows.length}; j++) if (p.y >= ROW[j].x) c.y = j; return c; }      // a wall belongs to the room west or south of it
float lampsAt(vec2 up, ivec2 c, float soft){
  vec2 m = vec2(0.0);
  for (int k = 0; k < ${n}; k++) m += vec2(dot(1.0 - smoothstep(-soft, soft, abs(up.x - LAMPX[c.x*${n} + k]) - ${g(S.tile)}), vec4(1.0)), dot(1.0 - smoothstep(-soft, soft, abs(up.y - LAMPY[c.y*${n} + k]) - ${g(S.tile / 2)}), vec4(1.0)));
  return min(m.x, 1.0)*min(m.y, 1.0);
}
`;
}

// The plan's walls as { along, u0, u1, v0, v1 } (u along the wall, v across it), cut off where they run into the shaft.
function runs(B, S) {
  const C = B.core, out = [];
  for (const w of B.walls) {
    const along = w.y1 - w.y0 > w.x1 - w.x0 ? 'y' : 'x', [u0, u1, v0, v1] = along === 'x' ? [w.x0, w.x1, w.y0, w.y1] : [w.y0, w.y1, w.x0, w.x1];
    const cu = C && (along === 'x' ? C.x : C.y), cv = C && (along === 'x' ? C.y : C.x), hit = C && v0 < cv && v1 > cv && u0 < cu && u1 > cu, cut = C && C.r - S.core.wallIn;
    if (hit) out.push({ along, u0, u1: cu - cut, v0, v1, core1: true }, { along, u0: cu + cut, u1, v0, v1, core0: true }); else out.push({ along, u0, u1, v0, v1, closet: w.closet });
  }
  return out;
}

export function buildGrid({ W, H }, B, S, lamps) {
  const pen = brush(), { quad, box, low, high } = pen, Z1 = B.height + 1, K = S.skirt, C = S.casing, UP = [0, 0, 1];
  // a box in the wall's own directions; skip: faces of 'u U v V z Z'
  const slab = (along, u0, v0, z0, u1, v1, z1, mat, grain, skip = '') => (along === 'x' ? box(u0, v0, z0, u1, v1, z1, mat, grain, skip.replace(/u/g, 'x').replace(/U/g, 'X').replace(/v/g, 'y').replace(/V/g, 'Y'))
    : box(v0, u0, z0, v1, u1, z1, mat, grain, skip.replace(/u/g, 'y').replace(/U/g, 'Y').replace(/v/g, 'x').replace(/V/g, 'X')));
  const skirt = (along, u0, u1, v, s) => slab(along, u0, Math.min(v, v + s * K.thick), -1, u1, Math.max(v, v + s * K.thick), K.height, MAT.SKIRT, along === 'x' ? 0 : 1, s > 0 ? 'vz' : 'Vz');

  // The closet's skirting goes round its corners: on a face that looks into it, from wall to wall; on the outside, from corner to corner
  function closetSkirt({ along, u0, u1, v0, v1 }) {
    const Q = B.closet, D = Q.door, x = along === 'x', E = x ? [Q.ex0, Q.ex1] : [Q.ey0, Q.ey1], I = x ? [Q.x0, Q.x1] : [Q.y0, Q.y1], size = x ? W : H, du = x ? D.x : D.y, dv = x ? D.y : D.x;
    const door = u => D.along === along && dv > v0 && dv < v1 && Math.abs(Math.abs(u - du) - D.half) < 0.5, inward = v1 <= (x ? Q.y0 : Q.x0) ? 1 : -1;      // which of its faces looks into the closet
    for (const [v, s] of [[v0, -1], [v1, 1]]) {
      const lo = E[0] <= 0 ? -3 : s === inward ? I[0] : E[0] - K.thick, hi = E[1] >= size ? size + 3 : s === inward ? I[1] : E[1] + K.thick;
      skirt(along, door(u0) ? u0 + C.width : lo, door(u1) ? u1 - C.width : hi, v, s);
    }
  }
  // ── inner walls. An end is in an outer wall, in the shaft, at a doorway or, the closet's, at a corner
  for (const w of runs(B, S)) {
    const L = w.along === 'x' ? W : H, a = w.u0 <= 0, b = w.u1 >= L, u0 = a ? -3 : w.u0, u1 = b ? L + 3 : w.u1, out = S.core.skirtIn;
    slab(w.along, u0, w.v0, -1, u1, w.v1, Z1, MAT.WALL, 2, `zZ${a || w.core0 ? 'u' : ''}${b || w.core1 ? 'U' : ''}`); slab(w.along, u0, w.v0, Z1 - 1, u1, w.v1, Z1, MAT.TOP, 2, 'uUvVz');
    if (w.closet) { closetSkirt(w); continue; }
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
  // ── over the closet's doorway only the wall: the frame is _building_closet.js
  if (B.closet) { const D = B.closet.door, x = D.along === 'x', [u, v] = x ? [D.x, D.y] : [D.y, D.x]; pen.to(high); slab(D.along, u - D.half, v - D.thick / 2, S.door.height, u + D.half, v + D.thick / 2, Z1, MAT.WALL, 2, 'uUzZ'); }
  pen.to(low);
  // ── outer walls, cut open at the windows (what stands in an opening is _building_windows.js). Every column of the wall is cut at every sill and
  // head there is on it, so that no edge ends in the middle of another: the bright world outside would shine through the seam
  function outer(x, face, s, size) {       // x: the wall runs along x; s: which way the room lies
    const P = (u, z) => (x ? [u, face, z] : [face, u, z]), n = x ? [0, s, 0] : [s, 0, 0], sorted = a => [...new Set(a)].sort((p, q) => p - q);
    const holes = (B.windows || []).filter(w => (x ? w.ny : w.nx) === s && Math.abs((x ? w.y : w.x) - face) < 1).map(w => { const u = x ? w.x : w.y; return { a: u - w.half, b: u + w.half, z0: w.z0, z1: w.z1 }; });
    const us = sorted([-4, size + 4, ...holes.flatMap(h => [h.a, h.b])]), zs = sorted([-2, Z1, ...holes.flatMap(h => [h.z0, h.z1])]);
    for (let i = 0; i + 1 < us.length; i++) for (let k = 0; k + 1 < zs.length; k++) {
      const u = (us[i] + us[i + 1]) / 2, z = (zs[k] + zs[k + 1]) / 2; if (holes.some(h => u > h.a && u < h.b && z > h.z0 && z < h.z1)) continue;
      quad(P(us[i], zs[k]), P(us[i + 1], zs[k]), P(us[i + 1], zs[k + 1]), P(us[i], zs[k + 1]), n, MAT.WALL);
    }
  }
  const t = B.wall;
  for (const [y, s] of [[0, 1], [H, -1]]) {
    outer(true, y, s, W); quad([-t, y, Z1], [W + t, y, Z1], [W + t, y - s * t, Z1], [-t, y - s * t, Z1], UP, MAT.TOP); skirt('x', -3, W + 3, y, s);
  }
  for (const [x, s] of [[0, 1], [W, -1]]) {
    outer(false, x, s, H); quad([x, 0, Z1], [x, H, Z1], [x - s * t, H, Z1], [x - s * t, 0, Z1], UP, MAT.TOP); skirt('y', -3, H + 3, x, s);
  }
  pen.to(high); ceilings(pen, B, S, lamps, Z => gridShift(Z, S));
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
