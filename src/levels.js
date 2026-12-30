// The levels, as plain data, and which one this page is playing. Resolved once, at load: changing level is a page load.
// Imports nothing but the save, so layout.js, look.js and sim.js can all read it. Colours per level are in look.js (LEVEL_LOOK).
import { openStore, readSave } from './save.js';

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
  // The pyramid: a game of its own (?tower), with its own save. Floor n has n × n rooms round a lift shaft in the very middle; the
  // lift goes down once a floor is clean. Only the broom can be upgraded. `tower`: the floor, counted from the top.
  6: {
    name: 'The Summit', tower: 1,
    world: { W: 650, H: 650 },
    goal: 200,                             // the pieces there are: the meter counts them
    density: 1, mix: [0.30, 0.20, 0.15, 0.10, 0.25], clumps: 0,
    start: { x: 110, y: 325 }, collector: { x: 441, y: 325 },      // the collector's hole right beside the lift
    gate: { x: 325, y: 325, half: 0, near: 150, to: 7, needsWon: true },
    trees: 0, sign: [], puddles: [],
    building: { height: 300, wall: 25, door: 130, grid: 1, room: 650, core: 70, scrap: [100], organic: [100], names: ['The summit room'],      // pieces of each kind per room; in the pyramid every piece is worth 1
      pollution: [100], charger: { x: 650, y: 540, nx: -1, ny: 0 }, bench: { x: 0, y: 488, nx: 1, ny: 0 } },      // pollution per room; the oxygen unit, on a wall, facing into the room
  },
  7: {
    name: 'Second Floor', tower: 2,
    world: { W: 1225, H: 1225 },
    goal: 1000,
    density: 1, mix: [0.30, 0.20, 0.15, 0.10, 0.25], clumps: 0,
    start: { x: 545, y: 455, yaw: -2.356 }, collector: { x: 440, y: 540 },      // out of the lift, looking into the south-west room
    gate: { x: 612.5, y: 612.5, half: 0, near: 150, to: 0, sealed: true, needsWon: true, back: 6 },      // the floor below is not built yet
    trees: 0, sign: [], puddles: [],
    // Rooms row by row, from y = 0 (south) up, west to east.
    building: { height: 300, wall: 25, door: 130, grid: 2, room: 600, core: 70, scrap: [120, 140, 160, 180], organic: [100, 100, 100, 100], names: ['South-west room', 'South-east room', 'North-west room', 'North-east room'],
      pollution: [150, 150, 150, 150], charger: { x: 450, y: 0, nx: 0, ny: 1 }, bench: { x: 0, y: 450, nx: 1, ny: 0 } },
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
export const store = openStore(search, TOWER ? { suffix: '.tower' } : {});    // null in pose mode, in tests, and where the browser keeps nothing
export const saved = readSave(store);
export const LEVEL = resolveLevel(search, saved, TOWER);
export const level = LEVELS[LEVEL];
