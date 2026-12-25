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
};

// ?level=N, else where the save says the player is, else the first.
export function resolveLevel(search, saved) {
  const asked = new URLSearchParams(search).get('level');
  if (asked && Object.hasOwn(LEVELS, asked)) return +asked;
  return saved && Object.hasOwn(LEVELS, saved.level) ? saved.level : 1;
}
const search = globalThis.location ? globalThis.location.search : '';
export const store = openStore(search);    // null in pose mode, in tests, and where the browser keeps nothing
export const saved = readSave(store);
export const LEVEL = resolveLevel(search, saved);
export const level = LEVELS[LEVEL];
