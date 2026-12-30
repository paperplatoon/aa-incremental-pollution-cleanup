// The levels, as plain data, and which one this page is playing. Resolved once, at load: changing level is a page load.
// Imports nothing but the save, so layout.js, look.js and sim.js can all read it. Colours per level are in look.js (LEVEL_LOOK).
import { openStore, readSave, TOWER_SLOT } from './save.js';

export const LEVELS = {
  1: {
    name: 'The First Clearing',
    world: { W: 1500, H: 1000 },           // cm, multiples of 25; H / 200 odd, so that a gate bay sits in the middle
    goal: 2000,                            // restoration points; each piece binned is 1
    density: 1,                            // × the pieces per cm² of the first level
    mix: null,                             // share of each litter type (sim TYPES order); null: the shares in TYPES
    clumps: 7,                             // heaps the mess is gathered in
    start: { x: 200, y: 500 }, collector: { x: 1180, y: 500 },
    gate: { to: 2, needsWon: true },
    trees: 64,
    // Lettering on the gate's sign: text, left, baseline, height, width, brush (on a 1024 × 384 board, emblem at the left)
    sign: [['THE FIRST', 372, 160, 104, 548, 21], ['CLEARING', 330, 328, 118, 630, 25]],
    puddles: [
      { x: 520,  y: 300, rx: 120, ry: 70, rot: 0.4,  seed: 1.3 },
      { x: 820,  y: 720, rx: 150, ry: 85, rot: -0.3, seed: 4.1 },
      { x: 330,  y: 760, rx: 80,  ry: 55, rot: 1.0,  seed: 2.2 },
      { x: 1010, y: 220, rx: 95,  ry: 60, rot: 0.2,  seed: 5.7 },
      { x: 1330, y: 800, rx: 110, ry: 65, rot: -0.8, seed: 0.6 },
      { x: 640,  y: 520, rx: 60,  ry: 40, rot: 0.6,  seed: 3.4 },
      { x: 1380, y: 260, rx: 70,  ry: 45, rot: 1.2,  seed: 6.5 },
    ],
  },
  2: {
    name: 'Creek Bend',
    world: { W: 2200, H: 1400 },
    goal: 9000, density: 1.6,
    mix: [0.18, 0.38, 0.14, 0.16, 0.14],   // paper, can, bag, apple, foam: cans lead, organics a third
    clumps: 13,
    start: { x: 200, y: 700 }, collector: { x: 1660, y: 520 },
    gate: { to: 3, needsWon: true, back: 1 },
    trees: 78,
    sign: [['CREEK', 400, 160, 108, 480, 24], ['BEND', 400, 328, 118, 480, 25]],
    // The dried-up creek: pools along an S from the near right corner to the far left one, turning round the middle of the field
    puddles: [
      { x: 230,  y: 190,  rx: 105, ry: 55, rot: 0.25,  seed: 1.3 },
      { x: 430,  y: 245,  rx: 85,  ry: 42, rot: 0.40,  seed: 4.1 },
      { x: 625,  y: 350,  rx: 130, ry: 62, rot: 0.62,  seed: 2.2 },
      { x: 795,  y: 500,  rx: 80,  ry: 44, rot: 0.95,  seed: 5.7 },
      { x: 905,  y: 700,  rx: 150, ry: 72, rot: 1.15,  seed: 0.6 },
      { x: 1035, y: 905,  rx: 95,  ry: 55, rot: 0.85,  seed: 3.4 },
      { x: 1270, y: 1030, rx: 190, ry: 84, rot: 0.28,  seed: 6.5 },
      { x: 1500, y: 1065, rx: 70,  ry: 38, rot: 0.05,  seed: 2.9 },
      { x: 1680, y: 1085, rx: 115, ry: 58, rot: 0.15,  seed: 5.0 },
      { x: 1865, y: 1140, rx: 75,  ry: 42, rot: 0.40,  seed: 0.2 },
      { x: 2020, y: 1230, rx: 95,  ry: 56, rot: 0.60,  seed: 4.6 },
    ],
  },
  3: {
    name: 'Old Quarry',
    world: { W: 2600, H: 1800 },
    goal: 22000, density: 2.0,
    mix: [0.14, 0.34, 0.10, 0.14, 0.28],   // cans and foam: what the building trade left behind
    clumps: 20,
    start: { x: 200, y: 900 }, collector: { x: 1260, y: 900 },
    gate: { to: 4, needsWon: true, back: 2 },
    trees: 92,
    // OLD QUARRY. The painter's alphabet (parts/fence.js) has no Q and no Y: an O with a tail, and a U standing on an I
    sign: [['OLD', 476, 160, 108, 340, 24], ['O', 356, 328, 118, 78, 25], ['I', 414, 342, 46, 10, 22], ['UARR', 470, 328, 118, 374, 25], ['U', 880, 270, 60, 66, 25], ['I', 908, 328, 66, 10, 25]],
    // The flooded pits, all at the far end
    puddles: [
      { x: 1860, y: 420,  rx: 210, ry: 135, rot: 0.35,  seed: 1.3 },
      { x: 2310, y: 330,  rx: 190, ry: 150, rot: -0.30, seed: 4.1 },
      { x: 2080, y: 800,  rx: 250, ry: 155, rot: 0.15,  seed: 2.2 },
      { x: 2430, y: 1080, rx: 125, ry: 200, rot: 0.10,  seed: 5.7 },
      { x: 1840, y: 1270, rx: 200, ry: 130, rot: -0.45, seed: 0.6 },
      { x: 2220, y: 1510, rx: 230, ry: 140, rot: 0.20,  seed: 3.4 },
    ],
  },
  4: {
    name: 'Tidewater Flats',
    world: { W: 3200, H: 2200 },
    goal: 80000, density: 2.3,
    mix: [0.24, 0.12, 0.26, 0.10, 0.28],   // bags, foam and paper: what the wind and the tide bring in
    clumps: 30,
    start: { x: 200, y: 1100 }, collector: { x: 2060, y: 960 },
    gate: { to: 3, needsWon: false },
    trees: 70,
    sign: [['TIDEWATER', 326, 160, 104, 640, 21], ['FLATS', 392, 328, 118, 500, 25]],
    // Tide pools: three big ones, and the small ones the ebb left between them
    puddles: [
      { x: 880,  y: 560,  rx: 215, ry: 125, rot: 0.30,  seed: 1.3 },
      { x: 1480, y: 1640, rx: 240, ry: 140, rot: -0.20, seed: 4.1 },
      { x: 2720, y: 1420, rx: 205, ry: 150, rot: 0.65,  seed: 2.2 },
      { x: 470,  y: 1480, rx: 85,  ry: 52,  rot: -0.50, seed: 5.7 },
      { x: 640,  y: 1900, rx: 70,  ry: 45,  rot: 0.35,  seed: 0.6 },
      { x: 980,  y: 1230, rx: 60,  ry: 40,  rot: 1.10,  seed: 3.4 },
      { x: 1310, y: 300,  rx: 90,  ry: 55,  rot: -0.15, seed: 6.5 },
      { x: 1420, y: 860,  rx: 75,  ry: 48,  rot: 0.70,  seed: 2.9 },
      { x: 1760, y: 420,  rx: 55,  ry: 40,  rot: 0.10,  seed: 5.0 },
      { x: 2010, y: 1960, rx: 80,  ry: 50,  rot: 0.45,  seed: 0.2 },
      { x: 2380, y: 330,  rx: 90,  ry: 60,  rot: -0.60, seed: 4.6 },
      { x: 2560, y: 820,  rx: 65,  ry: 44,  rot: 0.90,  seed: 1.9 },
      { x: 2930, y: 560,  rx: 80,  ry: 50,  rot: -0.25, seed: 3.8 },
      { x: 430,  y: 260,  rx: 65,  ry: 42,  rot: 0.20,  seed: 6.1 },
    ],
  },
  // An experiment, off the chain of gates: reached with ?level=5 or from the start screen. Indoors: walls, rooms, pots (building.js).
  5: {
    name: 'The Office', side: true,
    world: { W: 1700, H: 1150 },
    goal: 1000,                            // indoors: 600 for the litter, 400 for the potted plants, however many there are of either
    density: 1, mix: [0.40, 0.14, 0.12, 0.12, 0.22],     // paper first, then packing foam
    clumps: 0,
    start: { x: 130, y: 575 }, collector: { x: 1570, y: 575 },      // the way in at the corridor's west end, the waste chute at its east end
    gate: { to: 1, needsWon: false, near: 70 },
    trees: 0, sign: [], puddles: [],
    // One corridor along x, rooms south (y below it) and north of it. `to`: the x of a room's far wall; `door`: the middle of its
    // doorway; `litter`: pieces it starts with; `pots`: where its plant pots stand, flush with the walls so nothing gets behind them.
    building: {
      height: 280, wall: 24, door: 120,
      corridor: [475, 675], corridorLitter: 40, corridorPots: [[560, 495], [1100, 655]],
      south: [
        { name: 'Reception',    to: 480,  door: 240,  litter: 90,  pots: [[20, 20], [460, 20]] },
        { name: 'Open office',  to: 1160, door: 830,  litter: 170, pots: [[524, 20], [832, 20], [1140, 20]] },
        { name: 'Archive',      to: 1700, door: 1340, litter: 110, pots: [[1204, 20], [1680, 20]] },
      ],
      north: [
        { name: 'Meeting room', to: 620,  door: 310,  litter: 140, pots: [[20, 1130], [600, 1130]] },
        { name: 'Kitchenette',  to: 1080, door: 860,  litter: 90,  pots: [[664, 1130], [1060, 1130]] },
        { name: 'Server room',  to: 1700, door: 1300, litter: 120, pots: [[1124, 1130], [1680, 1130]] },
      ],
    },
  },
  // The pyramid: a game of its own (?tower), with its own save. Each floor is a few rooms round a lift shaft, larger and less
  // alike the further down; the lift goes down once a floor is clean. Only the broom can be upgraded. `tower`: the floor, counted from the top.
  6: {
    name: 'The Summit', tower: 1,
    world: { W: 650, H: 650 },
    goal: 450,                             // the pieces there are: the meter counts them. Enough to cover the floor
    density: 1, mix: [0.25, 0.25, 0.25, 0.25, 0], clumps: 0, noCollector: true, size: 2.6,      // paper, cans, rotten oranges, apples; no collector: the chutes take it all
    start: { x: 590, y: 550, yaw: Math.PI }, collector: { x: 441, y: 325 },      // in the supply closet, back to the oxygen unit, facing its door
    gate: { x: 325, y: 325, half: 0, near: 150, to: 7, needsWon: true },
    trees: 0, sign: [], puddles: [],
    building: { height: 300, wall: 25, door: 130, grid: 1, room: 650, core: 70, scrap: [210], organic: [210], rare: [30], names: ['The summit room'],      // pieces of each kind per room; in the pyramid every piece is worth 1
      // pollution per room. The supply closet in the north-east corner, its door in its west wall: the oxygen unit faces the door,
      // the broom's bench is on the left and the plant shelf on the right. Each is on a wall, facing (nx, ny) into the closet.
      open: [2], pollution: [100], closet: { x0: 430, y0: 450, x1: 650, y1: 650, door: { side: 'w', at: 550, width: 110 } },
      charger: { x: 650, y: 550, nx: -1, ny: 0 }, bench: { x: 540, y: 650, nx: 0, ny: -1 }, shelfAt: { 0: { x: 498, y: 450, nx: 0, ny: 1 } },
      // Lockers and notice boards, on a wall's face like the rest: which entry of lore.js is in it, and the code of its lock (none: it has no
      // lock); which locker (counted from 0) the note under a board's soot tells of. The player's own locker is in the closet, beside the shelf.
      lockers: [{ x: 617, y: 450, nx: 0, ny: 1, lore: 'order' },
        { x: 520, y: 425, nx: 0, ny: -1, lore: 'gymbag', code: '386' }],
      boards: [{ x: 650, y: 52, nx: -1, ny: 0, locker: 1 }] },
  },
  7: {
    name: 'Second Floor', tower: 2,
    world: { W: 1225, H: 1225 },
    goal: 1835,
    density: 1, mix: [0.25, 0.25, 0.25, 0.25, 0], clumps: 0, noCollector: true, size: 2.6,      // paper, cans, rotten oranges, apples; no collector: the chutes take it all
    start: { x: 545, y: 455, yaw: -2.356 }, collector: { x: 440, y: 540 },      // out of the lift, looking into the south-west room
    gate: { x: 612.5, y: 612.5, half: 0, near: 150, to: 8, needsWon: true, back: 6 },
    trees: 0, sign: [], puddles: [],
    // Rooms row by row, from y = 0 (south) up, west to east.
    building: { height: 300, wall: 25, door: 130, grid: 2, room: 600, core: 70, scrap: [190, 230, 240, 250], organic: [185, 220, 220, 220], rare: [20, 20, 20, 20], names: ['South-west room', 'South-east room', 'North-west room', 'North-east room'],
      pollution: [150, 150, 150, 150], closet: { x0: 0, y0: 0, x1: 220, y1: 200, door: { side: 'e', at: 100, width: 110 } },      // the closet in the south-west corner
      charger: { x: 0, y: 100, nx: 1, ny: 0 }, bench: { x: 110, y: 0, nx: 0, ny: 1 }, shelfAt: { 0: { x: 110, y: 200, nx: 0, ny: -1 } },
      lockers: [{ x: 625, y: 110, nx: 1, ny: 0, lore: 'skyline', code: '742' },
        { x: 110, y: 625, nx: 0, ny: 1, lore: 'ducts', code: '915' }],
      boards: [{ x: 600, y: 1110, nx: -1, ny: 0, locker: 0 },
        { x: 1110, y: 625, nx: 0, ny: 1, locker: 1 }] },
  },
  // From here down the rooms differ. cols, rows: their inside sizes, cm, west to east and south to north; coreAt: the crossing of walls the
  // lift stands on (building.js), whose place `gate` repeats. About 12.6 pieces for every m² of free floor, one in 25 of them uranium.
  8: {
    name: 'Third Floor', tower: 3,
    world: { W: 1525, H: 1325 },
    goal: 2377,
    density: 1, mix: [0.25, 0.25, 0.25, 0.25, 0], clumps: 0, noCollector: true, size: 2.6,
    start: { x: 980, y: 605, yaw: -0.785 }, collector: { x: 1085, y: 690 },      // out of the lift, looking into the south-east room
    gate: { x: 912.5, y: 762.5, half: 0, near: 150, to: 9, needsWon: true, back: 7 },
    trees: 0, sign: [], puddles: [],
    building: { height: 300, wall: 25, door: 130, core: 70, coreAt: [1, 1], cols: [900, 600], rows: [750, 550],
      scrap: [407, 238, 298, 198], organic: [407, 237, 298, 198], rare: [34, 20, 25, 17], names: ['South-west hall', 'South-east room', 'North-west room', 'North-east room'],
      pollution: [280, 190, 205, 140], closet: { x0: 1305, y0: 0, x1: 1525, y1: 200, door: { side: 'w', at: 100, width: 110 } },      // the closet in the south-east corner
      charger: { x: 1525, y: 100, nx: -1, ny: 0 }, bench: { x: 1415, y: 0, nx: 0, ny: 1 }, shelfAt: { 1: { x: 1415, y: 200, nx: 0, ny: -1 } },
      lockers: [{ x: 900, y: 180, nx: -1, ny: 0, lore: 'canopy', code: '404' },
        { x: 900, y: 1220, nx: -1, ny: 0, lore: 'declined', code: '629' },
        { x: 1410, y: 775, nx: 0, ny: 1, lore: 'postcard', code: '173' }],
      boards: [{ x: 200, y: 775, nx: 0, ny: 1, locker: 0 },
        { x: 925, y: 180, nx: 1, ny: 0, locker: 1 },
        { x: 200, y: 750, nx: 0, ny: -1, locker: 2 }] },
  },
  9: {
    name: 'Fourth Floor', tower: 4,
    world: { W: 2150, H: 1125 },
    goal: 2830,
    density: 1, mix: [0.25, 0.25, 0.25, 0.25, 0], clumps: 0, noCollector: true, size: 2.6,
    start: { x: 545, y: 505, yaw: -2.356 }, collector: { x: 440, y: 590 },      // out of the lift, looking into the south-west room
    gate: { x: 612.5, y: 662.5, half: 0, near: 150, to: 10, needsWon: true, back: 8 },
    trees: 0, sign: [], puddles: [],
    building: { height: 300, wall: 25, door: 130, core: 70, coreAt: [1, 1], cols: [600, 1000, 500], rows: [650, 450],
      scrap: [201, 392, 197, 162, 271, 137], organic: [201, 391, 197, 162, 270, 136], rare: [17, 33, 16, 13, 23, 11], names: ['South-west room', 'The great hall', 'South-east room', 'North-west room', 'The long room', 'North-east room'],
      pollution: [165, 270, 135, 115, 190, 95], closet: { x0: 0, y0: 0, x1: 220, y1: 200, door: { side: 'e', at: 100, width: 110 } },      // the closet in the south-west corner
      charger: { x: 0, y: 100, nx: 1, ny: 0 }, bench: { x: 110, y: 0, nx: 0, ny: 1 }, shelfAt: { 0: { x: 110, y: 200, nx: 0, ny: -1 } },
      lockers: [{ x: 1625, y: 140, nx: -1, ny: 0, lore: 'pellets', code: '235' },
        { x: 1650, y: 520, nx: 1, ny: 0, lore: 'ivy', code: '518' },
        { x: 1650, y: 1040, nx: 1, ny: 0, lore: 'settling', code: '310' }],
      boards: [{ x: 1400, y: 675, nx: 0, ny: 1, locker: 0 },
        { x: 120, y: 675, nx: 0, ny: 1, locker: 1 },
        { x: 1400, y: 650, nx: 0, ny: -1, locker: 2 }] },
  },
  10: {
    name: 'Fifth Floor', tower: 5,
    world: { W: 1825, H: 1425 },
    goal: 2996,
    density: 1, mix: [0.25, 0.25, 0.25, 0.25, 0], clumps: 0, noCollector: true, size: 2.6,
    start: { x: 1180, y: 670, yaw: 0.785 }, collector: { x: 1285, y: 585 },      // out of the lift, looking into the north-east room
    gate: { x: 1112.5, y: 512.5, half: 0, near: 150, to: 0, sealed: true, needsWon: true, back: 9 },      // the floor below is not built yet
    trees: 0, sign: [], puddles: [],
    building: { height: 300, wall: 25, door: 130, core: 70, coreAt: [1, 1], cols: [1100, 700], rows: [500, 900],      // 12.2 pieces per m²: 3,000 in all
      scrap: [321, 204, 579, 336], organic: [320, 203, 578, 335], rare: [27, 17, 48, 28], names: ['The long room', 'South-east room', 'The great hall', 'North-east room'],
      pollution: [230, 145, 415, 265], closet: { x0: 1605, y0: 1225, x1: 1825, y1: 1425, door: { side: 'w', at: 1325, width: 110 } },      // the closet in the north-east corner
      charger: { x: 1825, y: 1325, nx: -1, ny: 0 }, bench: { x: 1715, y: 1425, nx: 0, ny: -1 }, shelfAt: { 3: { x: 1715, y: 1225, nx: 0, ny: 1 } },
      lockers: [{ x: 250, y: 525, nx: 0, ny: 1, lore: 'draft', code: '867' },
        { x: 1125, y: 90, nx: 1, ny: 0, lore: 'zero', code: '261' },
        { x: 1125, y: 1200, nx: 1, ny: 0, lore: 'broom', code: '954' }],
      boards: [{ x: 1670, y: 500, nx: 0, ny: -1, locker: 0 },
        { x: 1100, y: 1200, nx: -1, ny: 0, locker: 1 },
        { x: 250, y: 500, nx: 0, ny: -1, locker: 2 }] },
  },
};
export const TOWER_TOP = 6;

// ?level=N, else where the save says the player is, else the first (of the clearings, or of the pyramid).
export function resolveLevel(search, saved, tower = false) {
  const asked = new URLSearchParams(search).get('level');
  if (asked && Object.hasOwn(LEVELS, asked)) return +asked;
  return saved && Object.hasOwn(LEVELS, saved.level) && !!LEVELS[saved.level].tower === tower ? saved.level : tower ? TOWER_TOP : 1;
}
const search = globalThis.location ? globalThis.location.search : '';
const query = new URLSearchParams(search), asked = query.get('level');
export const TOWER = query.has('tower') || !!(asked && Object.hasOwn(LEVELS, asked) && LEVELS[asked].tower);     // the pyramid, not the clearings
export const store = openStore(search, TOWER ? { suffix: TOWER_SLOT } : {});    // null in pose mode, in tests, and where the browser keeps nothing
export const saved = readSave(store);
export const LEVEL = resolveLevel(search, saved, TOWER);
export const level = LEVELS[LEVEL];
// Trying other amounts and sizes of litter in the pyramid, from the address: &fill=2 doubles every room's pieces, &size=2.6 sets how
// many times the usual size they are. Use it with &fresh=1: a save remembers the pieces it had.
if (level.tower) {
  const fill = +query.get('fill'), size = +query.get('size'), B = level.building;
  if (fill > 0 && fill <= 8) { B.scrap = B.scrap.map(n => Math.round(n * fill)); B.organic = B.organic.map(n => Math.round(n * fill)); level.goal = [...B.scrap, ...B.organic, ...(B.rare || [])].reduce((a, b) => a + b, 0); }
  if (size >= 1 && size <= 4) level.size = size;
}
