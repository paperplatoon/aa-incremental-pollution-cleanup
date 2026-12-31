// An indoor level's floor plan, worked out from its data in levels.js. Pure data, no WebGL, no DOM. null on the outdoor levels.
// GAMEPLAY: sim.js reads all of it. Two kinds:
//   'rows'  one corridor along x with a row of rooms on either side (the office). Zone 0 is the corridor.
//   'grid'  columns and rows of rooms, each of its own size, with walls between them, a doorway in the middle of every wall between two
//           rooms, and a round lift shaft, the core, where two of those walls cross (the pyramid). No corridor: every zone is a room.
//   kind     'rows' | 'grid'
//   height   cm, floor to ceiling (only the picture uses it)
//   walls    [{ x0, y0, x1, y1 }]  solid boxes inside the world; the world's own edge is the outer wall
//   core     { x, y, r } | null  a solid round column
//   zones    [{ name, corridor, x0, y0, x1, y1, door: { x, y, half, y0, y1 } | null, litter, pots: [[x, y], …] }]
//   doors    [{ x, y, half, along: 'x' | 'y', thick }]  every doorway: its middle, half its width, the axis its wall runs along
//   closet   { x0, y0, x1, y1, door } | null  the pyramid's supply closet, see grid()
//   windows  [{ x, y, nx, ny, half, z0, z1, zone }]  'grid' only: panes in the outside walls, see FIT.window
//   lockers  [{ x, y, nx, ny, w, h, depth, number, lore, code, zone, x0, y0, x1, y1 }]  'grid' only: solid; (x, y) on the wall's face, x0 … y1 its
//            footprint, which reaches a little into the wall. number: 1 … on its floor; code '' where it has no lock
//   boards   [{ x, y, nx, ny, z, w, h, locker, number, zone }]  'grid' only: the notice boards; locker: index into lockers, number: that locker's
//   pots     [{ x, y, zone }]  every pot, in zone order
//   zoneAt(x, y) → index into zones; in 'rows' a doorway belongs to the corridor
import { level } from './levels.js';

// Sizes of what hangs on the pyramid's walls, cm. The rules (what can be clicked, from where) and the picture both read these.
export const FIT = {
  shelf: { z: 56, width: 132, depth: 26, pots: 3, pitch: 42 },      // z: the top of the board; pitch: from pot to pot
  pot: { w: 36, h: 46, up: 20 },                                  // the box a click must hit: its size, and its middle above the board
  screen: { z: 132, w: 96, h: 40 },                               // the screen above a shelf: its middle, its size
  sign: { z: 236, w: 120, h: 30 },                                // the sign over a doorway
  button: { w: 36, h: 46, pitch: 42 },                            // a button on the broom's bench
  bench: { z: 104, width: 180 },                                  // the middle of its row of buttons; how much wall the bench takes
  console: { u: -60, z: 122, pitch: 32, w: 44, h: 28, width: 52 },      // beside the oxygen unit: a column of buttons, the top one at z
  board: { z: 248, w: 104, h: 40 },                               // the board over each of the lift's doors
  unit: { u: -20, width: 150 },                                   // the oxygen unit and its console together: the middle of the wall they take, and how much
  window: { half: 95, z0: 50, z1: 262, least: 50, corner: 40, chute: 50, clear: 30, gap: 60 },      // a pane: half its width, sill, head; a stretch too short for one that wide takes one narrower, down to least. At least this far from a corner, a chute's slot, anything else on the wall, and the next pane
  chute: { frame: 9, clear: 3 },                                  // a chute's steel surround, either side of its opening; and how near a widened one's surround may come to the next thing on its wall
  locker: { w: 46, h: 185, depth: 40 },                           // a steel locker, standing on the floor against a wall
  notice: { z: 140, w: 80, h: 60, planter: { z: 82, w: 70, h: 20, depth: 20 } },      // a notice board: its middle, its size; and the planter on the wall under it: its middle, its size
  reach: 170,                                                     // cm from the eye within which something on a wall can be clicked
};
export function plan(L) {
  const B = L.building; if (!B) return null;
  return B.grid || B.cols ? grid(L) : rows(L);
}
function rows(L) {
  const B = L.building, { W, H } = L.world, t = B.wall, [c0, c1] = B.corridor, zones = [], walls = [], doors = [];
  zones.push({ name: 'Corridor', corridor: true, x0: 0, y0: c0, x1: W, y1: c1, door: null, litter: B.corridorLitter, pots: B.corridorPots });
  for (const [row, y0, y1, wy0, wy1] of [[B.south, 0, c0 - t, c0 - t, c0], [B.north, c1 + t, H, c1, c1 + t]]) {
    let x = 0, from = 0;
    for (const [k, R] of row.entries()) {
      zones.push({ name: R.name, corridor: false, x0: x, y0, x1: R.to, y1, door: { x: R.door, y: (wy0 + wy1) / 2, half: B.door / 2, y0: wy0, y1: wy1 }, litter: R.litter, pots: R.pots });
      doors.push({ x: R.door, y: (wy0 + wy1) / 2, half: B.door / 2, along: 'x', thick: t });
      walls.push({ x0: from, y0: wy0, x1: R.door - B.door / 2, y1: wy1 }); from = R.door + B.door / 2;      // the corridor's wall, up to this room's door
      if (k < row.length - 1) walls.push({ x0: R.to, y0, x1: R.to + t, y1 });                                // the wall to the next room
      x = R.to + t;
    }
    walls.push({ x0: from, y0: wy0, x1: W, y1: wy1 });
  }
  const pots = zones.flatMap((Z, zone) => Z.pots.map(([x, y]) => ({ x, y, zone })));
  const south = B.south.length;
  function zoneAt(x, y) {
    if (y > c0 - t && y < c1 + t) return 0;
    const row = y < c0 ? B.south : B.north, base = y < c0 ? 1 : 1 + south;
    for (let k = 0; k < row.length - 1; k++) if (x < row[k].to + t / 2) return base + k;
    return base + row.length - 1;
  }
  return { kind: 'rows', height: B.height, wall: t, walls, core: null, zones, doors, pots, zoneAt };
}
// B.cols, B.rows: the rooms' inside sizes, cm: columns west to east, rows from y = 0 (south) up. B.grid with B.room is short for that many
// of each, all the same size. Rooms (zones) are numbered row by row. B.coreAt [i, j] stands the shaft where the wall between columns
// i − 1 and i crosses the one between rows j − 1 and j; without it, in the very middle.
function grid(L) {
  const B = L.building, { W, H } = L.world, t = B.wall, half = B.door / 2, zones = [], walls = [], doors = [];
  const cols = B.cols || Array(B.grid).fill(B.room), rows = B.rows || Array(B.grid).fill(B.room), nc = cols.length, nr = rows.length;
  const starts = sizes => sizes.map((_, k) => sizes.slice(0, k).reduce((a, b) => a + b + t, 0)), cx = starts(cols), cy = starts(rows);      // where every column and row begins
  for (let j = 0; j < nr; j++) for (let i = 0; i < nc; i++) {
    const z = j * nc + i;
    zones.push({ name: B.names[z] || `Room ${z + 1}`, corridor: false, x0: cx[i], y0: cy[j], x1: cx[i] + cols[i], y1: cy[j] + rows[j], door: null, litter: (B.scrap[z] || 0) + (B.organic[z] || 0) + ((B.rare || [])[z] || 0), organic: B.organic[z] || 0, rare: (B.rare || [])[z] || 0, pollution: (B.pollution || [])[z] || 0, pots: [] });
  }
  for (let k = 1; k < Math.max(nc, nr); k++) {            // the wall lines: k-th between columns (along y) and k-th between rows (along x), each with a doorway per room it passes
    let fromY = 0, fromX = 0; const ax = cx[k] - t, bx = cx[k], ay = cy[k] - t, by = cy[k];
    for (let j = 0; j < Math.max(nc, nr); j++) {
      const v = k < nc && j < nr, h = k < nr && j < nc, my = cy[j] + rows[j] / 2, mx = cx[j] + cols[j] / 2;
      if (v) { walls.push({ x0: ax, y0: fromY, x1: bx, y1: my - half }); fromY = my + half; }
      if (h) { walls.push({ x0: fromX, y0: ay, x1: mx - half, y1: by }); fromX = mx + half; }
      if (v) doors.push({ x: (ax + bx) / 2, y: my, half, along: 'y', thick: t });
      if (h) doors.push({ x: mx, y: (ay + by) / 2, half, along: 'x', thick: t });
    }
    if (k < nc) walls.push({ x0: ax, y0: fromY, x1: bx, y1: H });
    if (k < nr) walls.push({ x0: fromX, y0: ay, x1: W, y1: by });
  }
  const at = B.coreAt, core = B.core ? { x: at ? cx[at[0]] - t / 2 : W / 2, y: at ? cy[at[1]] - t / 2 : H / 2, r: B.core } : null;
  if (core) for (const d of doors) {      // a mistake in the level's data, said at once: the shaft must leave every doorway free
    const x = d.along === 'x', gap = Math.hypot(Math.max(0, Math.abs(core.x - d.x) - (x ? half : t / 2)), Math.max(0, Math.abs(core.y - d.y) - (x ? t / 2 : half))) - core.r;
    if (gap < 50) throw new Error(`the lift shaft blocks the doorway at ${d.x}, ${d.y}`);      // cm: what the player needs to walk between the two
  }
  const cell = (v, from) => { let k = from.length - 1; while (k > 0 && v < from[k]) k--; return k; }, zoneAt = (x, y) => cell(y, cy) * nc + cell(x, cx);      // a wall belongs to the room west or south of it
  // The supply closet (B.closet): a small room walled off inside one of the rooms, most often in a corner, with one doorway. It is not
  // a zone: it belongs to the room it stands in. x0 … y1: its inside. door: { x, y, half, along, thick, nx, ny }, (nx, ny) the way in.
  let closet = null;
  if (B.closet) {
    const K = B.closet, D = K.door, dh = (D.width || B.door) / 2, vert = D.side === 'w' || D.side === 'e';
    const sides = { w: K.x0 > 0, e: K.x1 < W, s: K.y0 > 0, n: K.y1 < H }, ex0 = K.x0 - (sides.w ? t : 0), ex1 = K.x1 + (sides.e ? t : 0);      // which sides need a wall of their own
    for (const side of 'we') if (sides[side]) { const a = side === 'w' ? K.x0 - t : K.x1, cuts = D.side === side ? [[K.y0 - (sides.s ? t : 0), D.at - dh], [D.at + dh, K.y1 + (sides.n ? t : 0)]] : [[K.y0 - (sides.s ? t : 0), K.y1 + (sides.n ? t : 0)]];
      for (const [y0, y1] of cuts) walls.push({ x0: a, y0, x1: a + t, y1, closet: true }); }
    for (const side of 'sn') if (sides[side]) { const a = side === 's' ? K.y0 - t : K.y1, cuts = D.side === side ? [[K.x0, D.at - dh], [D.at + dh, K.x1]] : [[K.x0, K.x1]];
      for (const [x0, x1] of cuts) walls.push({ x0, y0: a, x1, y1: a + t, closet: true }); }
    const mid = D.side === 'w' ? K.x0 - t / 2 : D.side === 'e' ? K.x1 + t / 2 : D.side === 's' ? K.y0 - t / 2 : K.y1 + t / 2;
    closet = { x0: K.x0, y0: K.y0, x1: K.x1, y1: K.y1, ex0, ex1, ey0: K.y0 - (sides.s ? t : 0), ey1: K.y1 + (sides.n ? t : 0),
      door: { x: vert ? mid : D.at, y: vert ? D.at : mid, half: dh, along: vert ? 'y' : 'x', thick: t, nx: D.side === 'w' ? 1 : D.side === 'e' ? -1 : 0, ny: D.side === 's' ? 1 : D.side === 'n' ? -1 : 0 } };
  }
  // Things on the walls. Each has (x, y) on the wall's face and (nx, ny) the way into the room; "u" is cm along the wall to the right of
  // someone facing it, which is the direction (-ny, nx); z is cm above the floor.
  const C = B.charger, F = FIT, along = (o, u, out = 0) => ({ x: o.x - o.ny * u + o.nx * out, y: o.y + o.nx * u + o.ny * out });
  // A plant shelf in every room, on its south or north outside wall a quarter of the way in from the corner, with three pots; and a
  // screen above it. spots: the pots, three per shelf in shelf order.
  const shelves = [], spots = [];
  zones.forEach((Z, z) => { const i = z % nc, j = (z - i) / nc, w = Z.x1 - Z.x0; if (j !== 0 && j !== nr - 1) return;
    const at = (B.shelfAt || {})[z];       // a shelf that hangs somewhere else: in the closet
    const S = { ...(at || { x: i === 0 ? Z.x0 + w * 0.25 : Z.x1 - w * 0.25, y: j === 0 ? Z.y0 : Z.y1, nx: 0, ny: j === 0 ? 1 : -1 }), zone: z, z: F.shelf.z, width: F.shelf.width, depth: F.shelf.depth, screen: { ...F.screen } };
    for (let k = 0; k < F.shelf.pots; k++) { const u = (k - (F.shelf.pots - 1) / 2) * F.shelf.pitch; spots.push({ ...along(S, u, F.shelf.depth / 2), zone: z, shelf: shelves.length, u, z: F.shelf.z }); }
    shelves.push(S); });
  // A sign over every doorway, on both of its faces: each tells of the room it looks into.
  const signs = [];
  for (const d of doors) for (const s of [-1, 1]) { const nx = d.along === 'y' ? s : 0, ny = d.along === 'y' ? 0 : s, x = d.x + nx * d.thick / 2, y = d.y + ny * d.thick / 2;
    signs.push({ x, y, nx, ny, z: F.sign.z, w: F.sign.w, h: F.sign.h, zone: zoneAt(x + nx * t, y + ny * t) }); }
  // Upgrade stations: the broom's bench (B.bench), and a console beside the oxygen unit. Each button: what it sells, u, z, and its size.
  const stations = [], row = (ids, u0, z) => ids.map((id, k) => ({ id, u: u0 + (k - (ids.length - 1) / 2) * F.button.pitch, z, w: F.button.w, h: F.button.h }));
  if (B.bench) stations.push({ kind: 'broom', ...B.bench, width: F.bench.width, buttons: row(['width', 'cap', 'flick', ...(L.tower >= 2 ? ['walk'] : [])], 0, F.bench.z) });
  if (C) stations.push({ kind: 'air', ...C, width: F.console.width, buttons: ['tank', 'saver', 'pump'].map((id, k) => ({ id, u: F.console.u, z: F.console.z - k * F.console.pitch, w: F.console.w, h: F.console.h })) });
  // Chutes: a slot (60 cm wide; in rooms all alike, a tenth of the wall) in the middle of every outside wall of a room. (x, y) on the wall's face, (nx, ny) into the room.
  const slits = [], slot = B.grid ? B.room * 0.05 : 30;
  zones.forEach((Z, z) => { const i = z % nc, j = (z - i) / nc, mx = (Z.x0 + Z.x1) / 2, my = (Z.y0 + Z.y1) / 2;
    if (i === 0) slits.push({ x: Z.x0, y: my, nx: 1, ny: 0, half: slot, zone: z }); if (i === nc - 1) slits.push({ x: Z.x1, y: my, nx: -1, ny: 0, half: slot, zone: z });
    if (j === 0) slits.push({ x: mx, y: Z.y0, nx: 0, ny: 1, half: slot, zone: z }); if (j === nr - 1) slits.push({ x: mx, y: Z.y1, nx: 0, ny: -1, half: slot, zone: z }); });
  // Lockers and notice boards (B.lockers, B.boards), placed by hand: a board belongs to a locker and shows its number and code.
  const roomAt = o => zoneAt(o.x + o.nx * t, o.y + o.ny * t);
  const lockers = (B.lockers || []).map((o, k) => { const { w, h, depth } = F.locker, back = t / 2, a = o.nx || o.ny, s = o.nx ? o.x : o.y, lo = a > 0 ? s - back : s - depth, hi = a > 0 ? s + depth : s + back;
    return { ...o, code: o.code || '', w, h, depth, number: k + 1, zone: roomAt(o), ...(o.nx ? { x0: lo, x1: hi, y0: o.y - w / 2, y1: o.y + w / 2 } : { y0: lo, y1: hi, x0: o.x - w / 2, x1: o.x + w / 2 }) }; });
  const boards = (B.boards || []).map(o => ({ ...o, z: F.notice.z, w: F.notice.w, h: F.notice.h, number: o.locker + 1, zone: roomAt(o) }));
  // Windows in the outside walls, wherever there is wall to spare. (x, y) on the wall's face under the middle of the pane. On every stretch
  // that nothing else takes, as many as fit, the group in the middle of it; where not even one does, a narrower one if there is room for it.
  const windows = [], P = F.window;
  zones.forEach((Z, zone) => { for (const side of 'wesn') {
    const vert = side === 'w' || side === 'e', face = side === 'w' ? Z.x0 : side === 'e' ? Z.x1 : side === 's' ? Z.y0 : Z.y1;
    if (face !== (side === 'w' || side === 's' ? 0 : vert ? W : H)) continue;      // an inner wall
    const nx = side === 'w' ? 1 : side === 'e' ? -1 : 0, ny = side === 's' ? 1 : side === 'n' ? -1 : 0, [a, b] = vert ? [Z.y0, Z.y1] : [Z.x0, Z.x1], taken = [];
    const hung = (o, u, wide, clear) => { if (o.nx !== nx || o.ny !== ny || (vert ? o.x : o.y) !== face) return; const q = along(o, u), m = vert ? q.y : q.x; taken.push([m - wide / 2 - clear, m + wide / 2 + clear]); };
    for (const s of slits) hung(s, 0, s.half * 2, P.chute); for (const s of shelves) hung(s, 0, s.width, P.clear);
    for (const s of stations) hung(s, s.kind === 'air' ? F.unit.u : 0, s.kind === 'air' ? F.unit.width : s.width, P.clear);
    for (const s of [...lockers, ...boards]) hung(s, 0, s.w, P.clear);
    if (closet && (side === 'w' ? closet.x0 <= 0 : side === 'e' ? closet.x1 >= W : side === 's' ? closet.y0 <= 0 : closet.y1 >= H)) taken.push(vert ? [closet.ey0 - P.corner, closet.ey1 + P.corner] : [closet.ex0 - P.corner, closet.ex1 + P.corner]);
    let from = a + P.corner;
    for (const [low, hi] of [...taken.sort((p, q) => p[0] - q[0]), [b, b]]) {      // what other rooms have on the same wall lies past its end
      const lo = Math.min(low, b - P.corner), step = 2 * P.half + P.gap, n = Math.floor((lo - from + P.gap + 1e-6) / step), mid = (from + lo) / 2;
      for (let k = 0; k < n; k++) { const m = mid + (k - (n - 1) / 2) * step; windows.push({ x: vert ? face : m, y: vert ? m : face, nx, ny, half: P.half, z0: P.z0, z1: P.z1, zone }); }
      if (n < 1 && lo - from >= 2 * P.least) windows.push({ x: vert ? face : mid, y: vert ? mid : face, nx, ny, half: (lo - from) / 2, z0: P.z0, z1: P.z1, zone });
      from = Math.max(from, hi);
    }
  } });
  // How much wider every chute can get (the workbench widens them). room: the cm of wall its opening can take on, towards the lower and
  // towards the higher x or y, before its surround comes within F.chute.clear of the next thing on that wall or of the room's corner.
  for (const s of slits) {
    const vert = s.nx !== 0, m = vert ? s.y : s.x, Z = zones[s.zone], edge = s.half + F.chute.frame + F.chute.clear; let lo = m - (vert ? Z.y0 : Z.x0) - edge, hi = (vert ? Z.y1 : Z.x1) - m - edge;
    const next = (a, b) => { if (b <= m) lo = Math.min(lo, m - edge - b); else if (a >= m) hi = Math.min(hi, a - m - edge); else lo = hi = 0; };
    const hung = (o, u, wide) => { if (o === s || o.nx !== s.nx || o.ny !== s.ny || (vert ? o.x !== s.x : o.y !== s.y)) return; const q = along(o, u), c = vert ? q.y : q.x; next(c - wide / 2, c + wide / 2); };
    for (const o of shelves) hung(o, 0, o.width); for (const o of stations) hung(o, o.kind === 'air' ? F.unit.u : 0, o.kind === 'air' ? F.unit.width : o.width);
    for (const o of [...lockers, ...boards, ...windows.map(w => ({ ...w, w: w.half * 2 })), ...slits.map(q => (q === s ? q : { ...q, w: q.half * 2 }))]) hung(o, 0, o.w);
    if (closet && (vert ? (s.nx > 0 ? closet.x0 <= 0 : closet.x1 >= W) : (s.ny > 0 ? closet.y0 <= 0 : closet.y1 >= H))) next(vert ? closet.ey0 : closet.ex0, vert ? closet.ey1 : closet.ex1);
    s.room = [Math.max(0, lo), Math.max(0, hi)];
  }
  return { kind: 'grid', height: B.height, wall: t, walls, core, zones, doors, pots: [], spots, shelves, signs, stations, fit: F, slits, lockers, boards, windows, closet, charger: B.charger ? { ...B.charger } : null, zoneAt };
}
export const building = plan(level);
