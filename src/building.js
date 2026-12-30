// An indoor level's floor plan, worked out from its data in levels.js. Pure data, no WebGL, no DOM. null on the outdoor levels.
// GAMEPLAY: sim.js reads all of it. Two kinds:
//   'rows'  one corridor along x with a row of rooms on either side (the office). Zone 0 is the corridor.
//   'grid'  n × n square rooms with walls between them, a doorway in the middle of every wall between two rooms, and a round lift
//           shaft, the core, in the very middle of the floor (the pyramid). No corridor: every zone is a room.
//   kind     'rows' | 'grid'
//   height   cm, floor to ceiling (only the picture uses it)
//   walls    [{ x0, y0, x1, y1 }]  solid boxes inside the world; the world's own edge is the outer wall
//   core     { x, y, r } | null  a solid round column
//   zones    [{ name, corridor, x0, y0, x1, y1, door: { x, y, half, y0, y1 } | null, litter, pots: [[x, y], …] }]
//   doors    [{ x, y, half, along: 'x' | 'y', thick }]  every doorway: its middle, half its width, the axis its wall runs along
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
  reach: 170,                                                     // cm from the eye within which something on a wall can be clicked
};
export function plan(L) {
  const B = L.building; if (!B) return null;
  return B.grid ? grid(L) : rows(L);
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
function grid(L) {
  const B = L.building, { W, H } = L.world, n = B.grid, t = B.wall, room = B.room, pitch = room + t, half = B.door / 2, zones = [], walls = [], doors = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const z = j * n + i;
    zones.push({ name: B.names[z] || `Room ${z + 1}`, corridor: false, x0: i * pitch, y0: j * pitch, x1: i * pitch + room, y1: j * pitch + room, door: null, litter: (B.scrap[z] || 0) + (B.organic[z] || 0), organic: B.organic[z] || 0, pollution: (B.pollution || [])[z] || 0, pots: [] });
  }
  for (let k = 1; k < n; k++) {            // the wall lines between rows and between columns, each with a doorway per room it passes
    const a = k * pitch - t, b = k * pitch; let from = 0;
    for (let j = 0; j < n; j++) {
      const mid = j * pitch + room / 2;
      walls.push({ x0: a, y0: from, x1: b, y1: mid - half }, { x0: from, y0: a, x1: mid - half, y1: b }); from = mid + half;
      doors.push({ x: (a + b) / 2, y: mid, half, along: 'y', thick: t }, { x: mid, y: (a + b) / 2, half, along: 'x', thick: t });
    }
    walls.push({ x0: a, y0: from, x1: b, y1: H }, { x0: from, y0: a, x1: W, y1: b });
  }
  const cell = v => Math.min(n - 1, Math.max(0, Math.floor(v / pitch)));
  // Things on the walls. Each has (x, y) on the wall's face and (nx, ny) the way into the room; "u" is cm along the wall to the right of
  // someone facing it, which is the direction (-ny, nx); z is cm above the floor.
  const C = B.charger, F = FIT, along = (o, u, out = 0) => ({ x: o.x - o.ny * u + o.nx * out, y: o.y + o.nx * u + o.ny * out });
  // A plant shelf in every room, on its south or north outside wall a quarter of the way in from the corner, with three pots; and a
  // screen above it. spots: the pots, three per shelf in shelf order.
  const shelves = [], spots = [];
  zones.forEach((Z, z) => { const i = z % n, j = (z - i) / n; if (j !== 0 && j !== n - 1) return;
    const S = { x: i === 0 ? Z.x0 + room * 0.25 : Z.x1 - room * 0.25, y: j === 0 ? Z.y0 : Z.y1, nx: 0, ny: j === 0 ? 1 : -1, zone: z, z: F.shelf.z, width: F.shelf.width, depth: F.shelf.depth, screen: { ...F.screen } };
    for (let k = 0; k < F.shelf.pots; k++) { const u = (k - (F.shelf.pots - 1) / 2) * F.shelf.pitch; spots.push({ ...along(S, u, F.shelf.depth / 2), zone: z, shelf: shelves.length, u, z: F.shelf.z }); }
    shelves.push(S); });
  // A sign over every doorway, on both of its faces: each tells of the room it looks into.
  const signs = [];
  for (const d of doors) for (const s of [-1, 1]) { const nx = d.along === 'y' ? s : 0, ny = d.along === 'y' ? 0 : s, x = d.x + nx * d.thick / 2, y = d.y + ny * d.thick / 2;
    signs.push({ x, y, nx, ny, z: F.sign.z, w: F.sign.w, h: F.sign.h, zone: cell(y + ny * t) * n + cell(x + nx * t) }); }
  // Upgrade stations: the broom's bench (B.bench), and a console beside the oxygen unit. Each button: what it sells, u, z, and its size.
  const stations = [], row = (ids, u0, z) => ids.map((id, k) => ({ id, u: u0 + (k - (ids.length - 1) / 2) * F.button.pitch, z, w: F.button.w, h: F.button.h }));
  if (B.bench) stations.push({ kind: 'broom', ...B.bench, width: F.bench.width, buttons: row(['width', 'cap', 'flick', ...(L.tower >= 2 ? ['walk'] : [])], 0, F.bench.z) });
  if (C) stations.push({ kind: 'air', ...C, width: F.console.width, buttons: ['tank', 'saver', 'pump'].map((id, k) => ({ id, u: F.console.u, z: F.console.z - k * F.console.pitch, w: F.console.w, h: F.console.h })) });
  // Chutes: a slot a tenth of the wall wide in the middle of every outside wall of a room. (x, y) on the wall's face, (nx, ny) into the room.
  const slits = [], slot = room * 0.05;
  zones.forEach((Z, z) => { const i = z % n, j = (z - i) / n, mx = (Z.x0 + Z.x1) / 2, my = (Z.y0 + Z.y1) / 2;
    if (i === 0) slits.push({ x: Z.x0, y: my, nx: 1, ny: 0, half: slot, zone: z }); if (i === n - 1) slits.push({ x: Z.x1, y: my, nx: -1, ny: 0, half: slot, zone: z });
    if (j === 0) slits.push({ x: mx, y: Z.y0, nx: 0, ny: 1, half: slot, zone: z }); if (j === n - 1) slits.push({ x: mx, y: Z.y1, nx: 0, ny: -1, half: slot, zone: z }); });
  return { kind: 'grid', height: B.height, wall: t, walls, core: B.core ? { x: W / 2, y: H / 2, r: B.core } : null, zones, doors, pots: [], spots, shelves, signs, stations, fit: F, slits, charger: B.charger ? { ...B.charger } : null, zoneAt: (x, y) => cell(y) * n + cell(x) };
}
export const building = plan(level);
