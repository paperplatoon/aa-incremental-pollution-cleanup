// The whole simulation and economy. No DOM, no WebGL: imports cleanly in Node.
// Renderers read the `view` object at the bottom and nothing else. Input goes through the setters.
import { world, player, broom, blower, collector, gate, TOOL, rng, puddleField } from './layout.js';
import { level } from './levels.js';
import { createHelpers, HELPER, HELP, MAXH } from './helpers.js';
import { building } from './building.js';
import { LORE } from './lore.js';

// ───────────── World (1 unit = 1 cm; x,y is the ground, z is up) ─────────────
const { W, H } = world;
const DENSITY = 500 / (2000 * 1200) * level.density;      // pieces per cm² on the first mess
export const MAXN = 10000, MAXF = 4096;
export const DT = 1 / 120;
const ITER = 3;
const PIT_DEPTH = collector.pitDepth;
const MAX_SPEED = 1500;

// Litter. Everything is a circle to the physics; the look is painted on.
export const TYPES = [
  { name: 'paper wad',     share: 0.30, rMin: 3.8, rMax: 6.5, mass: 0.40, drag: 6.5, coin: 1, organic: true },
  { name: 'crushed can',   share: 0.20, rMin: 4.6, rMax: 5.4, mass: 1.30, drag: 4.0, coin: 2 },
  { name: 'plastic bag',   share: 0.20, rMin: 5.5, rMax: 8.0, mass: 0.22, drag: 7.5, coin: 1 },
  { name: 'rotten apple',  share: 0.15, rMin: 4.0, rMax: 4.8, mass: 1.60, drag: 3.0, coin: 2, organic: true },
  { name: 'foam chunk',    share: 0.15, rMin: 4.0, rMax: 7.0, mass: 0.30, drag: 7.0, coin: 1 },
];
// The pyramid has four kinds, all close to one size so that they pack and roll like balls: paper and cans are scrap, the rotten
// orange (in the bag's place) and the apple are organic. Foam is not found there. level.size: how many times the usual size.
if (level.tower) {
  Object.assign(TYPES[0], { rMin: 4.7, rMax: 5.6, organic: false });
  Object.assign(TYPES[1], { rMin: 4.8, rMax: 5.3 });
  Object.assign(TYPES[2], { name: 'rotten orange', rMin: 4.9, rMax: 5.4, mass: 1.2, drag: 3.5, organic: true });
  Object.assign(TYPES[3], { rMin: 4.6, rMax: 5.1 });
  Object.assign(TYPES[4], { name: 'uranium', rMin: 4.6, rMax: 4.9, mass: 1.8, drag: 3.2, rare: true });      // rare: a third purse, for the special abilities
}
const SIZE = level.tower ? level.size || 2 : 1;               // the pyramid's litter is larger (and no heavier to push)
if (SIZE !== 1) for (const T of TYPES) { T.rMin *= SIZE; T.rMax *= SIZE; }
const MASS_AT = 25 * SIZE * SIZE;         // the radius squared at which a piece weighs what its type says
const SHARE = level.mix || TYPES.map(t => t.share);
const DRAG_MUL = TYPES.map(t => Math.exp(-t.drag * DT));
const FRICTION = 60;
const REST = 0.15;
const WALL_REST = 0.3;

// ───────────── Tuning: player and tools ─────────────
const EYE = player.eye, PLAYER_R = player.radius, START = player.start;
const BROOM_R = broom.radius;
const BROOM_REACH = broom.reach;
const STROKE_OUT = 0.14, STROKE_BACK = 0.24;
// The leaf blower: a cone of air from the nozzle. It throws light things and leaves heavy ones lying, and it spreads what it moves.
const BLOW_COS = Math.cos(blower.halfAngle);
const BLOW_FORCE = 7600;                 // before upgrades
const BLOW_CAP = 90;                     // pieces it can move at full strength
const BLOW_SPREAD = 0.55, BLOW_SWIRL = 0.45;   // share of the push that points away from the nozzle, not ahead; random sideways push
const NOZZLE = blower.nozzle;
const { BROOM, BLOWER } = TOOL;
// The vacuum pack: a cone of suction before the nozzle, a pack on the player's back that holds a few pieces, and a cannon that empties it.
export const VAC = 'vac';                // the value of view.tool, next to layout's TOOL
const VACUUM = {
  reach: 170, halfAngle: 28 * Math.PI / 180,       // of the cone, from the nozzle, before upgrades
  nozzle: 112,                           // cm ahead of the player: the spot on the ground everything is pulled to
  mouth: { fwd: 96, right: 9, z: 56 },   // the nozzle in the player's hands, where pieces go in and come out
  force: 950, near: 34,                 // pull before upgrades; within this many cm of the nozzle the cone does not matter
  heavy: 1.5,                            // how much harder heavy pieces are to pull: the power of the inverse mass
  share: 14,                             // pieces it pulls at full strength; more of them share it
  gulp: 12, rate: 1.5,                   // cm: a piece touching this circle is swallowed; at most so many a second
  capacity: 12, slow: 0.25,              // pieces; share of the walking speed a full pack costs
  shots: 8, speed: 450, up: 140, spread: 0.055,    // pieces per second; cm/s ahead and upwards; radians either way
  drag: 0.5, fall: 980, land: 0.75,      // of a piece in the air; share of its speed it keeps when it comes down
  rise: 0.13,                            // seconds a swallowed piece is seen on its way up into the nozzle
};
const VAC_COS = Math.cos(VACUUM.halfAngle);
// The jetpack: hold the thrust key to climb; near the ceiling the climb fades out and the flight goes on level. Heights are of the
// feet above the ground, cm. Tools only work with the feet on the ground; the jets blow light litter away from under them.
const JET = {
  ceiling: 650, soft: 170,               // as high as it goes; the last stretch below that, over which the climb fades to nothing
  climb: 300, accel: 1500,               // cm/s upwards at full thrust; how fast it gets there, cm/s²
  gravity: 900, fall: 640,               // without thrust: cm/s² down, and the fastest it falls
  fuel: 4, refill: 2.2,                  // seconds of thrust in the tank before upgrades; seconds of fuel that come back per second on the ground
  speed: 1.5,                            // × walking speed while off the ground
  tools: 12,                             // below this the tools work
  low: 40, bush: 150,                    // above these the pit and the burrows, and the bushes, are flown over; machine and trees never
  hard: 220,                             // coming down faster than this is a landing one hears
  wash: { height: 320, radius: 95, spread: 0.45, force: 900 },      // the jets' downdraught: up to this high; reach on the ground at 0 cm, more of it per cm of height; push
};

// Indoors (building.js): walls stop litter, player, broom and shots; every room is a goal of its own. A room is clean once no litter
// lies in it, and stays clean; its pots take plants from then on (the corridor's always do). No jetpack, no burrows, no new rounds.
const INDOOR = !!building, ZONES = INDOOR ? building.zones : [], NZ = ZONES.length;
const LOCKERS = INDOOR && building.lockers || [], BOARDS = INDOOR && building.boards || [], SOLID = INDOOR ? [...building.walls, ...LOCKERS] : [], NW = SOLID.length;      // the pyramid's lockers stop whatever a wall stops
const ROOM0 = INDOOR && ZONES[0].corridor ? 1 : 0;       // the first zone that is a room: a corridor, where there is one, is zone 0 and never "clean"
const CORE = INDOOR ? building.core : null;              // the pyramid's lift shaft: a solid round column
const TOWER = level.tower || 0;                          // the pyramid: which floor, from the top; 0 anywhere else
const SKIRT = 8, SKIRT_PUSH = 260;      // the floor rises a hair towards every wall: within this many cm of one, litter rolls away from it, this hard at the wall (cm/s²)
// The supply closet (the pyramid): the oxygen unit, the broom's bench and the plant shelf are in it. Its air is clean, the tank fills
// anywhere inside, and its doors slide open when the player comes near. Litter stays out: the doorway has a sill, a wall to litter only.
const CLOSET = INDOOR && building.closet || null, DOOR = { near: 190, time: 0.35 };      // cm from the doorway at which the doors open; s they take
const NWL = NW + (CLOSET ? 1 : 0);        // walls as litter meets them: the sill is the last
const WR = new Float32Array(NWL * 4); SOLID.forEach((w, k) => WR.set([w.x0, w.y0, w.x1, w.y1], k * 4));
if (CLOSET) { const D = CLOSET.door, a = D.along === 'y'; WR.set([D.x - (a ? D.thick / 2 : D.half), D.y - (a ? D.half : D.thick / 2), D.x + (a ? D.thick / 2 : D.half), D.y + (a ? D.half : D.thick / 2)], NW * 4); }
const inCloset = (x, y, pad = 0) => !!CLOSET && x > CLOSET.ex0 - pad && x < CLOSET.ex1 + pad && y > CLOSET.ey0 - pad && y < CLOSET.ey1 + pad;
let doorOpen = 0;                         // 0 shut … 1 open
export const POT = { id: 'pot', name: 'Potted plant', what: 'stand by an empty pot', base: 10, mul: 1.1, grow: 40, radius: 18, reach: 150 };
const ROOM_BONUS = TOWER ? 100 : 20;                   // scrap for a room swept clean
// The pyramid's air. Pollution is a number per room and the smog is what is left of it; sweeping does nothing for it. Potted plants
// make oxygen, which eats the pollution of their own room, then of the nearest room that still has some, and once the whole floor
// is clear it goes into the bank. The player breathes from a tank that drains in foul air and fills at the unit on the wall; with
// the tank empty their health goes, and at none they black out and come round at the unit, some scrap lighter.
const AIR = {
  tank: 60, drain: 1, fill: 10,          // oxygen in a full tank; lost per second in foul air; gained per second at the unit: before upgrades
  near: 105,                             // cm from the unit within which it fills the tank
  health: 100, hurt: 4, heal: 10,        // lost per second with an empty tank in foul air; regained per second otherwise
  fine: 0.2,                             // share of the scrap a blackout costs
  potO2: 1, potScrap: 25, potBase: 125,     // oxygen a plant makes per second; scrap for the pot; organic matter for the plant: the same every time
};
const CHARGER = TOWER ? building.charger : null;           // { x, y, nx, ny }: on a wall, facing (nx, ny) into the room
const NPOT = TOWER ? building.spots.length : INDOOR ? building.pots.length : 0;       // in the pyramid: the spots along the walls where a plant can go
const SHARE_LITTER = NPOT && !TOWER ? 0.6 : 1;     // of the goal that the litter is worth indoors; the potted plants, where there are any, are the rest
const POX = new Float32Array(NPOT), POY = new Float32Array(NPOT), POG = new Float32Array(NPOT).fill(-1), POS = new Float32Array(NPOT), POZ = new Uint8Array(NPOT);   // POG: -1 empty, else growth 0 … 1
if (INDOOR) (TOWER ? building.spots : building.pots).forEach((q, i) => { POX[i] = q.x; POY[i] = q.y; POZ[i] = q.zone; POS[i] = (i * 0.618034) % 1; });
const zleft = new Int32Array(NZ), zclean = new Uint8Array(NZ), zair = new Float32Array(NZ);
const START_LITTER = ZONES.reduce((n, Z) => n + Z.litter, 0);
const LIFT_SHARE = 0.9, NEED = TOWER ? Math.ceil(START_LITTER * LIFT_SHARE) : START_LITTER;      // the pyramid's lift opens with this much of the floor's litter gone
let sweptZone = 0, sweptCount = 0;      // the room the last piece was swept out of; pieces swept so far in this visit
let potsPlanted = 0, roomsDone = 0, roomEvents = 0, lastRoom = '';
const POLL0 = Float32Array.from(ZONES, Z => Z.pollution || 0), poll = Float32Array.from(POLL0), made = new Float32Array(NZ);
// For every room, the others from the nearest on, counted in doorways: where its spare oxygen goes.
const SPILL = ZONES.map((_, z) => {
  if (!TOWER) return [];
  const next = ZONES.map(() => []);
  for (const d of building.doors) { const t = d.thick, a = d.along === 'y' ? building.zoneAt(d.x - t, d.y) : building.zoneAt(d.x, d.y - t), b = d.along === 'y' ? building.zoneAt(d.x + t, d.y) : building.zoneAt(d.x, d.y + t); next[a].push(b); next[b].push(a); }
  const seen = new Set([z]), order = [z];
  for (let k = 0; k < order.length; k++) for (const n of next[order[k]].sort((p, q) => p - q)) if (!seen.has(n)) { seen.add(n); order.push(n); }
  for (let n = 0; n < NZ; n++) if (!seen.has(n)) order.push(n);
  return order.slice(1);
});
// The pyramid's chutes: slots in the outside walls that pull litter in and swallow it, like the collector. Each is shut until the player pays to open it.
const SLIT = { cost: 15, reach: 120, strength: 2400, near: 130, aim: 0.6, height: 44 };      // scrap; cm it pulls from; pull; cm from which the player can open it; cosine of how squarely they must face it to click it open; cm the slot is high
// The workbench betters all of them at once, on every floor, for scrap at the price of the broom's upgrades: wider slots, and a pull from
// further away. ("Vent" is the player's word for a chute.) A slot gets twice as wide, as far as its wall lets it: the plan says how much
// wall each can take on either side (`room`, src/building.js), and what one side cannot take the other does, so a slot beside the supply
// closet grows away from it (applyStats). A widened slot pulls along a front as much wider as its opening (step).
export const VENT = { wider: 0.125, further: 15 };      // share of its first width that a level adds to every slot; cm a level adds to how far they pull
export const VENT_ITEMS = [
  { id: 'ventWidth', name: 'Wider vents' },
  { id: 'ventReach', name: 'Stronger suction' },
];
const SLITS = TOWER ? building.slits : [], NS = SLITS.length, slitOpen = new Uint8Array(NS), slitLamp = new Float32Array(NS);
const SLX = Float32Array.from(SLITS, s => s.x), SLY = Float32Array.from(SLITS, s => s.y), SLNX = Float32Array.from(SLITS, s => s.nx), SLNY = Float32Array.from(SLITS, s => s.ny), SLH = Float32Array.from(SLITS, s => s.half), SLF = new Float32Array(NS);      // SLH: half the opening as it is now; SLF: what the workbench has added to that
let slitIn = 0;
// Lockers and notice boards (the pyramid). A locker opens with its code, for good, and gives what lore.js says is in it, once. The code is
// on a note under the soot of a board on the same floor: soot ivy planted there eats the soot, but grows only in air without pollution.
const IVY = { organic: 40, grow: 20 };    // organic matter, always the same; s of clean air until the note is clear
const lockOpen = new Uint8Array(LOCKERS.length), ivy = new Float64Array(BOARDS.length).fill(-1), papers = [];      // ivy: -1 not planted, else growth 0 … 1; papers: ids of the documents found, on any floor
const loreOf = L => LORE.find(e => e.id === L.lore), noLock = L => !!loreOf(L).open;
let tank = AIR.tank, health = AIR.health, o2bank = 0, charging = false, foulHere = false, blackouts = 0, airDone = false, airEvents = 0, airTick = 0;

// The only source of randomness; poses and tests seed it.
let rnd = Math.random;
export const seedRandom = seed => { rnd = seed === undefined ? Math.random : rng(seed); };

// The collector: every number here is a future upgrade.
const col = {
  x: collector.x, y: collector.y, yaw: 0,   // yaw: which way its machine stands from the hole
  intakeR: collector.intakeR,          // size of the hole
  suctionR: 110,                       // reach (upgrade)
  strength: 2600,                      // pull
  capacity: 60,                        // pieces it can pull at full strength
  throughput: 6,                       // pieces swallowed per second (upgrade)
};

// ───────────── Upgrades: every stat the player can buy ─────────────
export const UPGRADES = [
  { id: 'width', name: 'Wider head',       what: 'broom width',          base: 8,  mul: 1.55 },
  { id: 'cap',   name: 'Stiffer bristles', what: 'push more at once',    base: 10, mul: 1.6 },
  { id: 'flick', name: 'Snappier flick',   what: 'flick litter further', base: 10, mul: 1.6 },
  { id: 'walk',  name: 'Lighter boots',    what: 'walk faster',          base: 12, mul: 1.7 },
  { id: 'reach', name: 'Stronger suction', what: 'collector reach',      base: 15, mul: 1.7 },
  { id: 'rate',  name: 'Faster intake',    what: 'collector speed',      base: 15, mul: 1.6 },
];
// The oxygen tank (the pyramid): sold at the console beside the oxygen unit.
export const TANK_ITEMS = [
  { id: 'tank',  name: 'Bigger tank',   what: 'holds 10 more oxygen',              base: 20, mul: 1 },
  { id: 'saver', name: 'Rebreather',    what: 'the tank drains 7% slower',         base: 20, mul: 1 },
  { id: 'pump',  name: 'Faster pump',   what: 'the unit fills 4 more a second',    base: 20, mul: 1 },
];
// The blower is sold from the second level on: first the tool itself, then its upgrades. `max`: how often it can be bought.
export const BLOWER_ITEMS = [
  { id: 'blower',    name: 'Leaf blower',  what: 'blows light litter away', base: 150, mul: 1, max: 1 },
  { id: 'blowPower', name: 'Blower power', what: 'blow harder',             base: 60,  mul: 1.6 },
  { id: 'blowReach', name: 'Blower reach', what: 'blow further',            base: 50,  mul: 1.6 },
];
// The vacuum pack is sold from the third level on, the same way.
// The jetpack is sold from the third level on, too.
export const JET_ITEMS = [
  { id: 'jet',       name: 'Jetpack',     what: 'hold Shift to fly',     base: 1000, mul: 1, max: 1 },
  { id: 'jetFuel',   name: 'Bigger tank', what: '1.5 s more flight',     base: 180, mul: 1.6 },
  { id: 'jetThrust', name: 'Hotter jets', what: 'climb and fly faster',  base: 160, mul: 1.6 },
];
export const VAC_ITEMS = [
  { id: 'vac',      name: 'Vacuum pack',    what: 'sucks litter up, fires it out', base: 1600, mul: 1, max: 1 },
  { id: 'vacCap',   name: 'Bigger pack',    what: 'holds 6 more pieces',  base: 160, mul: 1.6 },
  { id: 'vacPull',  name: 'Stronger motor', what: 'sucks harder',         base: 140, mul: 1.6 },
  { id: 'vacReach', name: 'Longer hose',    what: 'sucks from further',   base: 130, mul: 1.6 },
];
// The hedgehog sweepers (helpers.js) come with their burrows, for organic matter, from the second level on; then what they can learn.
export const HELPER_ITEMS = [
  { id: 'nosing', name: 'More nosing',   what: 'one more piece at once', base: 45, mul: 1.6 },
  { id: 'paws',   name: 'Quicker paws',  what: 'hedgehogs 15% faster',   base: 35, mul: 1.6 },
  { id: 'roam',   name: 'Wider roaming', what: 'fetch from further off', base: 30, mul: 1.6 },
];
export const lvl = { width: 0, cap: 0, flick: 0, walk: 0, reach: 0, rate: 0, blower: 0, blowPower: 0, blowReach: 0, vac: 0, vacCap: 0, vacPull: 0, vacReach: 0, jet: 0, jetFuel: 0, jetThrust: 0, nosing: 0, paws: 0, roam: 0, tank: 0, saver: 0, pump: 0, pulse: 0, pulseRange: 0, pulsePower: 0, pulseCharge: 0, gust: 0, gustTime: 0, gustPower: 0, gustReach: 0, gustCharge: 0, hole: 0, holeSize: 0, holeCharge: 0, ventWidth: 0, ventReach: 0 };
const stat = { ventReach: SLIT.reach, pulseR: 0, pulseV: 0, pulseT: 0, gustTime: 0, gustV: 0, gustR: 0, gustT: 0, holeR: 0, holeT: 0, tank: AIR.tank, drain: AIR.drain, fill: AIR.fill, walk: 0, loadK: 0, flickLen: 0, flickKick: 1, blowForce: 0, blowRange: 0, vacCap: 0, vacForce: 0, vacRange: 0, jetFuel: 0, jetMul: 1 };
let changes = 0;                         // goes up with everything worth saving
export const changeCount = () => changes;
let uranium = 0;                         // the pyramid's rare material: buys and upgrades the special abilities
let scrap = 0, organic = 0, round = 1, cleared = false;   // scrap (cans, bags, foam) buys tools; organic matter (paper, apples) buys plants

// ───────────── Planting: living things that restore the clearing on their own, for good ─────────────
// rate: restoration points per second when mature. grow: seconds to maturity. radius: trunk the litter bumps into
// (0 = none). greenR: how far its roots keep the ground green, whatever lies on it.
export const PLANTS = [
  { id: 'flower', name: 'Wildflower patch', what: 'slow, steady restoration', base: 6,  mul: 1.18, rate: 0.15, grow: 25,  radius: 0,  greenR: 70,  space: 40 },
  { id: 'bush',   name: 'Berry bush',       what: 'restores faster',          base: 20, mul: 1.22, rate: 0.5,  grow: 50,  radius: 20, greenR: 120, space: 70 },
  { id: 'tree',   name: 'Young tree',       what: 'restores the most',        base: 55, mul: 1.28, rate: 1.6,  grow: 100, radius: 12, greenR: 220, space: 130 },
];
export const GOAL = level.goal;           // restoration points for a fully restored clearing; each piece binned is 1
export const MAXP = 200;
const PX = new Float32Array(MAXP), PY = new Float32Array(MAXP), PG = new Float32Array(MAXP), PS = new Float32Array(MAXP);
const PK = new Uint8Array(MAXP), planted = [0, 0, 0];
let NP = 0, restoration = 0, plantRate = 0, plantMsg = '', plantMsgT = 0, won = false, wonFor = 0;
const PLANT_REACH = 115;                  // planted this far ahead of the player
export const plantCost = k => Math.round(PLANTS[k].base * Math.pow(PLANTS[k].mul, planted[k]));
export function plantSpot() { return { x: px + Math.cos(yawSim) * PLANT_REACH, y: py + Math.sin(yawSim) * PLANT_REACH }; }
// A burrow goes into the ground the way a plant does; its number follows theirs.
export const BURROW = 3, BURROW_ITEM = { id: 'burrow', name: 'Hedgehog burrow', what: 'its hedgehog noses litter in', base: 40, mul: 1.35, max: MAXH, greenR: 45, space: 110 };
let helpersSold = false;
export function sellHelpers(on) { helpersSold = on; }
export const burrowShop = () => !INDOOR && (helpersSold || helpers.n > 0);
export const burrowCost = () => Math.round(BURROW_ITEM.base * Math.pow(BURROW_ITEM.mul, helpers.n));
export const potCost = () => (TOWER ? AIR.potBase : Math.round(POT.base * Math.pow(POT.mul, potsPlanted)));
const potThere = () => !TOWER;            // the pyramid's pots stand on shelves: nothing bumps into them
const potAt = () => false;                 // the pyramid's pots stand on shelves, out of the collector's way
function potSpot(x, y) {                  // the pyramid: the empty pot nearest to here, on any shelf
  let i = -1, near = Infinity;
  for (let j = 0; j < NPOT; j++) { if (POG[j] >= 0) continue; const d = (POX[j] - x) ** 2 + (POY[j] - y) ** 2; if (d < near) { near = d; i = j; } }
  return { i, why: i < 0 ? 'every pot is planted' : '' };
}
const potShort = () => (scrap < AIR.potScrap ? 'not enough scrap for the pot' : organic < potCost() ? 'not enough organic matter' : '');
function plantSlot(i, free) {             // the pyramid: plant pot i of the shelves
  if (!(i >= 0 && i < NPOT) || POG[i] >= 0) return false;
  if (!free) { if (potShort()) return false; scrap -= AIR.potScrap; organic -= potCost(); }
  POG[i] = 0; POS[i] = rnd(); potsPlanted++; planted[0] = potsPlanted; changes++; return true;
}
function placePot(x, y, free) { return plantSlot(potSpot(x, y).i, free); }      // tests, saves: the empty pot nearest to there
function potNear() {                      // the empty pot the player stands at, and why it cannot be planted ('' when it can)
  let i = -1, near = POT.reach * POT.reach;
  for (let k = 0; k < NPOT; k++) { if (POG[k] >= 0) continue; const d2 = (POX[k] - px) ** 2 + (POY[k] - py) ** 2; if (d2 < near) { near = d2; i = k; } }
  if (i < 0) return { i, why: potsPlanted >= NPOT ? 'every pot is planted' : 'stand next to an empty pot' };
  const Z = ZONES[POZ[i]];
  return { i, why: !Z.corridor && !zclean[POZ[i]] ? `sweep the ${Z.name.toLowerCase()} clean first` : '' };
}
function plantPot(free) {
  let { i, why } = potNear(); const c = potCost();
  if (!why && !free && organic < c) why = 'not enough organic matter';
  if (why) { plantMsg = why; plantMsgT = 2.5; return false; }
  if (!free) organic -= c;
  POG[i] = 0; potsPlanted++; planted[0] = potsPlanted; changes++; plantMsg = ''; return true;
}
export function canPlant(k, x, y) {       // '' when fine, else why not
  if (INDOOR) return 'in here, plants go in the pots';
  const P = k === BURROW ? BURROW_ITEM : PLANTS[k]; if (!P) return 'nothing to plant';
  if (k === BURROW && helpers.n >= MAXH) return `${MAXH} burrows are all this place has room for`;
  if (k !== BURROW && NP >= MAXP) return 'the clearing is full';
  if (x < 35 || x > W - 35 || y < 35 || y > H - 35) return 'too close to the fence';
  if (Math.hypot(x - col.x, y - col.y) < col.intakeR + 90) return 'too close to the collector';
  if (k === BURROW) {                      // the mound stands clear of the machine, and the hedgehog can get to its doorstep
    const d = Math.hypot(x - col.x, y - col.y), m = Math.hypot(x - MACHINE.x, y - MACHINE.y), dx = x + (col.x - x) / d * HELP.door - MACHINE.x, dy = y + (col.y - y) / d * HELP.door - MACHINE.y;
    if (m < MACHINE.r + HELP.mound + 6 || Math.hypot(dx, dy) < MACHINE.r + HELP.radius + 6) return 'too close to the collector';
  }
  if (puddleField(x, y) > -0.08) return "can't plant in a puddle";
  for (let i = 0; i < NP; i++) if (Math.hypot(x - PX[i], y - PY[i]) < (P.space + PLANTS[PK[i]].space) / 2) return 'too close to another plant';
  for (let i = 0; i < helpers.n; i++) if (Math.hypot(x - helpers.view.burrowX[i], y - helpers.view.burrowY[i]) < (P.space + BURROW_ITEM.space) / 2) return 'too close to a burrow';
  return '';
}
export function plant(k, x, y, free = false) {
  if (INDOOR) return TOWER ? placePot(x, y, free) : plantPot(free);
  if (x === undefined) ({ x, y } = plantSpot());
  let why = canPlant(k, x, y);
  if (!why && !free && organic < plantCost(k)) why = 'not enough organic matter';
  if (why) { plantMsg = why; plantMsgT = 2.5; return false; }
  if (!free) organic -= plantCost(k);
  PX[NP] = x; PY[NP] = y; PK[NP] = k; PG[NP] = 0; PS[NP] = rnd(); NP++; planted[k]++; changes++; helpers.groundChanged();
  plantMsg = ''; return true;
}
export function dig(x, y, free = false) {                                      // a new burrow
  if (!free && !burrowShop()) return false;
  if (x === undefined) ({ x, y } = plantSpot());
  let why = canPlant(BURROW, x, y); const c = burrowCost();
  if (!why && !free && organic < c) why = 'not enough organic matter';
  if (why) { plantMsg = why; plantMsgT = 2.5; return false; }
  if (!free) organic -= c;
  helpers.add(x, y); changes++; plantMsg = ''; return true;
}
// While a plant key is held: where it would go, and whether it may. Refreshed once per frame; planted when the key is let go.
const ghost = { x: 0, y: 0, kind: 0, ok: false, greenR: 0, why: '' };
let ghostKind = -1;
export function setGhost(k) { if (TOWER) return; ghostKind = (INDOOR ? k === 0 && NPOT > 0 : PLANTS[k] || k === BURROW && burrowShop()) ? k : -1; refreshGhost(); }
export function dropGhost(k) { if (ghostKind !== k) return false; ghostKind = -1; return k === BURROW ? dig() : plant(k); }     // the key was let go
function refreshGhost() {
  if (ghostKind < 0) return;
  if (INDOOR) {                            // the ring goes round the pot, not ahead of the feet
    const { i, why } = potNear(), at = i < 0 ? plantSpot() : { x: POX[i], y: POY[i] };
    ghost.x = at.x; ghost.y = at.y; ghost.kind = 0; ghost.greenR = 0; ghost.why = why || (organic < potCost() ? 'not enough organic matter' : ''); ghost.ok = !ghost.why; return;
  }
  const { x, y } = plantSpot();
  ghost.x = x; ghost.y = y; ghost.kind = ghostKind; ghost.greenR = (PLANTS[ghostKind] || BURROW_ITEM).greenR;
  ghost.why = canPlant(ghostKind, x, y) || (organic < (ghostKind === BURROW ? burrowCost() : plantCost(ghostKind)) ? 'not enough organic matter' : ''); ghost.ok = !ghost.why;
}
export function updatePlants(dt) {
  let rate = 0;
  for (let i = 0; i < NP; i++) {
    const P = PLANTS[PK[i]];
    if (PG[i] < 1) PG[i] = Math.min(1, PG[i] + dt / P.grow);
    rate += P.rate * (0.25 + 0.75 * PG[i]);
  }
  plantRate = rate; restoration = Math.min(GOAL, restoration + rate * dt);
  if (INDOOR) updateRooms(dt);
  if (plantMsgT > 0) plantMsgT -= dt;
  if (won) wonFor += dt; else if (restoration >= GOAL) { won = true; changes++; }
  refreshGhost();
}
// Indoors the meter is not a sum over time but what has been done: the litter that is gone, and how far the potted plants have grown.
function updateRooms(dt) {
  if (TOWER) updateAir(dt);
  let grown = 0, growing = 0;
  for (let i = 0; i < NPOT; i++) { if (POG[i] < 0) continue; if (POG[i] < 1) { POG[i] = Math.min(1, POG[i] + dt / POT.grow); growing++; } grown += POG[i]; }
  const left = Math.min(START_LITTER, N + pack.length + aloftShots());
  restoration = Math.min(GOAL, GOAL * (SHARE_LITTER * Math.min(1, (START_LITTER - left) / NEED) + (NPOT ? (1 - SHARE_LITTER) * grown / NPOT : 0)));
  plantRate = NPOT ? GOAL * (1 - SHARE_LITTER) * growing / (NPOT * POT.grow) : 0;
  const k = Math.min(1, dt * 0.5); let sum = 0;
  for (let z = ROOM0; z < NZ; z++) { const t = airWanted(z); sum += t; zair[z] += (t - zair[z]) * k; }
  if (ROOM0) zair[0] += (sum / (NZ - 1) - zair[0]) * k;
}
function airWanted(z) {                    // 0 thick with fumes … 1 clear: most of it from sweeping the room, the rest from its plants
  if (TOWER) return POLL0[z] ? 1 - poll[z] / POLL0[z] : 1;
  if (!zclean[z]) return 0;
  let n = 0, g = 0; for (let i = 0; i < NPOT; i++) if (POZ[i] === z) { n++; g += Math.max(0, POG[i]); }
  return 0.7 + 0.3 * (n ? g / n : 1);
}
function snapAir() { let sum = 0; for (let z = ROOM0; z < NZ; z++) sum += zair[z] = airWanted(z); if (ROOM0) zair[0] = sum / (NZ - 1); }
function updateAir(dt) {
  if (dt > 0 && potsPlanted) {
    made.fill(0); for (let i = 0; i < NPOT; i++) if (POG[i] >= 0) made[POZ[i]] += AIR.potO2 * dt;
    for (let z = 0; z < NZ; z++) {
      let o = made[z]; if (!o) continue;
      const own = Math.min(o, poll[z]); poll[z] -= own; o -= own;
      for (const n of SPILL[z]) { if (o <= 0) break; const t = Math.min(o, poll[n]); poll[n] -= t; o -= t; }
      o2bank += o;
    }
    airTick += dt; if (airTick >= 5) { airTick = 0; changes++; }      // worth saving now and then
  }
  let left = 0; for (let z = 0; z < NZ; z++) left += poll[z];
  if (!airDone && left <= 0) { airDone = true; if (dt > 0) { airEvents++; changes++; } }
  if (dt > 0) for (let b = 0; b < ivy.length; b++) if (ivy[b] >= 0 && ivy[b] < 1 && poll[BOARDS[b].zone] <= 0) { ivy[b] += dt / IVY.grow; if (ivy[b] > 1 - 1e-6) { ivy[b] = 1; changes++; } }
  const inside = inCloset(px, py);
  if (dt > 0) { pulseWait = Math.max(0, pulseWait - dt); holeWait = Math.max(0, holeWait - dt); }
  if (CLOSET) { const D = CLOSET.door, want = inside || Math.hypot(px - D.x, py - D.y) < DOOR.near ? 1 : 0; doorOpen = dt > 0 ? Math.min(1, Math.max(0, doorOpen + (want ? dt : -dt) / DOOR.time)) : want; }
  foulHere = !inside && poll[building.zoneAt(px, py)] > 0;
  charging = CLOSET ? inside : Math.hypot(px - CHARGER.x, py - CHARGER.y) < AIR.near;
  if (charging) tank = Math.min(stat.tank, tank + stat.fill * dt);
  else if (foulHere) tank = Math.max(0, tank - stat.drain * dt);
  if (foulHere && tank <= 0) { health -= AIR.hurt * dt; if (health <= 0) blackout(); }
  else health = Math.min(AIR.health, health + AIR.heal * dt);
}
// The only way the player is put somewhere, or turned, other than by walking and by the mouse: a blackout, starting over, a save, a test.
// Everything else moves the player a step at a time (tools/steady.test.mjs holds it to that).
function place(x, y, a) {
  if (x !== undefined) px = ppx = x; if (y !== undefined) py = ppy = y;
  if (a !== undefined) yaw = yawSim = a;
  broomPrevValid = false; placed++;
}
function blackout() {                      // out of air for too long: back at the unit, with a full tank and less scrap
  const lost = Math.round(scrap * AIR.fine); scrap -= lost; blackouts++; health = AIR.health; tank = stat.tank;
  place(CHARGER.x + CHARGER.nx * 62, CHARGER.y + CHARGER.ny * 62, Math.atan2(CHARGER.ny, CHARGER.nx));
  acting = trigger = false; wasHeld = false; ghostKind = -1; changes++;
  plantMsg = 'You blacked out, and came round at the oxygen unit' + (lost ? `: ${lost} scrap lighter` : ''); plantMsgT = 7;
}
function resetAir() { poll.set(POLL0); ivy.fill(-1); lockOpen.fill(0); tank = stat.tank; health = AIR.health; o2bank = 0; airDone = false; airTick = 0; blackouts = 0; }
// Which room every piece lies in; a room with none left is clean from now on.
function countRooms() {
  zleft.fill(0); for (let i = 0; i < N; i++) zleft[building.zoneAt(X[i], Y[i])]++;
  for (let z = ROOM0; z < NZ; z++) if (!zclean[z] && !zleft[z]) { zclean[z] = 1; roomsDone++; roomEvents++; lastRoom = ZONES[z].name; scrap += ROOM_BONUS; changes++; }
}
// Nothing starts where an open chute would take it at once: the first thing the player sees is a floor that lies still.
function nearOpenSlit(x, y, r) { for (let k = 0; k < NS; k++) if (slitOpen[k] && Math.hypot(x - SLX[k], y - SLY[k]) < stat.ventReach + SLH[k] + r + 20) return true; return false; }
let spawnOrg = null;                      // the pyramid, coming back from a save: organic pieces left per room
const KIND = [false, true].map(org => TYPES.map((T, t) => t).filter(t => !TYPES[t].rare && !!TYPES[t].organic === org)), RARE = TYPES.findIndex(T => T.rare);
let spawnRare = null;                     // likewise: uranium left per room
function typeOf(org, u) { const ids = KIND[+org]; u *= ids.reduce((s, t) => s + SHARE[t], 0); for (const t of ids) { if (u <= SHARE[t]) return t; u -= SHARE[t]; } return ids[ids.length - 1]; }
const CLEAR = 30;                        // cm
function spawnIndoor(counts) {             // counts: pieces per zone; without them, what each starts with
  cleared = false; N = 0; binned = 0; load = 0; NF = 0; tokens = 0;
  const keep = col.suctionR + 25;
  ZONES.forEach((Z, z) => {
    const n = counts ? counts[z] || 0 : Z.litter, w = Z.x1 - Z.x0, h = Z.y1 - Z.y0;
    const orgN = !TOWER ? 0 : counts ? Math.min(n, spawnOrg ? spawnOrg[z] || 0 : Math.round(n * Z.organic / (Z.litter || 1))) : Z.organic;
    const rareN = !TOWER ? 0 : counts ? Math.min(n - orgN, spawnRare ? spawnRare[z] || 0 : Math.round(n * (Z.rare || 0) / (Z.litter || 1))) : Z.rare || 0;
    const heaps = [0, 1].map(() => [Z.x0 + w * (0.2 + 0.6 * rnd()), Z.y0 + h * (0.2 + 0.6 * rnd()), 40 + rnd() * 50]);
    for (let k = 0; k < n && N < MAXN; k++) {
      let u = rnd(), t = 0;
      if (TOWER) t = k >= n - rareN ? RARE : typeOf(k < orgN, u); else while (t < TYPES.length - 1 && u > SHARE[t]) { u -= SHARE[t]; t++; }
      const T = TYPES[t], i = N++;
      R[i] = T.rMin + rnd() * (T.rMax - T.rMin); IM[i] = 1 / (T.mass * (R[i] * R[i]) / MASS_AT); TY[i] = t; SH[i] = t + rnd() * 0.98;
      let x, y, tries = 0, fine = false, free = false, fx = 0, fy = 0; const edge = TOWER ? CLEAR + R[i] : 10;      // the pyramid: nothing starts within a foot of a wall or the lift
      do {
        if (!TOWER && rnd() < 0.5) { const c = heaps[(rnd() * 2) | 0],      // the pyramid has no heaps: the litter covers the whole floor
          a = rnd() * 6.283, d = Math.sqrt(-2 * Math.log(1 - rnd())) * c[2] * 0.6; x = c[0] + Math.cos(a) * d; y = c[1] + Math.sin(a) * d; }
        else { x = Z.x0 + rnd() * w; y = Z.y0 + rnd() * h; }
        x = Math.min(Z.x1 - edge, Math.max(Z.x0 + edge, x)); y = Math.min(Z.y1 - edge, Math.max(Z.y0 + edge, y));
        const taken = !NOCOL && ((x - col.x) ** 2 + (y - col.y) ** 2 < keep * keep || (x - MACHINE.x) ** 2 + (y - MACHINE.y) ** 2 < (MACHINE.r + 10) ** 2) || (x - START.x) ** 2 + (y - START.y) ** 2 < (TOWER ? 45 * 45 : 70 * 70) || wallOut(x, y, TOWER ? edge : 9, true) || inCloset(x, y, edge);
        if (!taken && !free) { free = true; fx = x; fy = y; }
        fine = !taken && !nearOpenSlit(x, y, R[i]);
      } while (++tries < 30 && !fine);
      if (!fine && free) { x = fx; y = fy; }      // open vents that pull from far leave no still place: then a free one, never one in a wall or the closet
      X[i] = x; Y[i] = y; VX[i] = 0; VY[i] = 0;
    }
  });
  total = N;
  for (let k = 0; k < 12; k++) { buildGrid(); solve(1); trunks(); walls(); }
  for (let z = ROOM0; z < NZ; z++) if (zclean[z]) continue; else if (counts && !counts[z]) { zclean[z] = 1; roomsDone++; }      // came back swept: no bonus twice
  countRooms(); snapAir(); broomPrevValid = false; helpers.forget();
}

const BIG = { width: 7, cap: 1.4, flick: 12, kick: 0.05, walk: 0.12 }, SMALL = { width: 3, cap: 1.15, flick: 5, kick: 0.02, walk: 0.05 };      // what a level of each adds
// The pulse (the pyramid): the first special ability, unlocked and upgraded with uranium. A ring that goes out from the player and
// throws every piece it can see away from them; then it has to recharge.
export const PULSE = { cost: 25, range: 110, speed: 450, push: 4500, least: 0.4, recharge: 20, stepCost: [10, 5], grow: 30, harder: 0.12, quicker: 0.9, wave: 0.35 };      // uranium to unlock; cm; cm/s the kick gives at the player, and cm/s² the ring keeps pushing with while it is on its way; share of both at the rim; s; an upgrade's first price and what each level adds; cm, share and factor a level of each brings; s the ring is on its way
export const PULSE_ITEMS = [
  { id: 'pulse',       name: 'Pulse',           max: 1 },
  { id: 'pulseRange',  name: 'Wider pulse',     floor: 2 },
  { id: 'pulsePower',  name: 'Stronger pulse',  floor: 2 },
  { id: 'pulseCharge', name: 'Faster recharge', floor: 2 },
];
// The gust (the pyramid): the second special ability. While its key is held the off hand blows a fan of air along the floor ahead, and
// what lies in the fan is carried along with it. It runs on a charge of a few seconds, which fills again whenever the hand is down.
export const GUST = {
  cost: 25,                               // uranium to unlock
  time: 4, recharge: 12, least: 0.5,      // s of air in a full charge; s an empty one takes to fill; s of air it must hold before it starts
  reach: 260, half: 0.2, mouth: 14, nozzle: 40,      // cm the fan runs over the floor; its half angle, radians; its half width where it begins, cm; how far ahead of the player that is, cm
  speed: 850, far: 0.5, edge: 0.4,        // cm/s of its air where it begins; share of that left at the end of the reach, and at the fan's sides
  grip: 10, spread: 0.12, flutter: 0.4,   // per s: how quickly a piece of usual weight takes up the air's speed; how far the air at the sides leans outwards; how unsteady it is
  lanes: 7, bin: 20, shade: 0.82,         // a piece takes the wind out of what lies behind it: the fan is followed in so many lanes across, in steps of so many cm; share of the air that gets past one piece
  stepCost: [10, 5], longer: 0.75, harder: 0.12, further: 35, quicker: 0.9,      // an upgrade's first price and what each level adds; s, share, cm and factor a level of each brings
};
const GUST_TAN = Math.tan(GUST.half), GBINS = 32;      // steps along the fan: enough for the longest reach there is
const gBlock = new Float32Array(GUST.lanes * GBINS), gPass = new Float32Array(GUST.lanes * GBINS).fill(1);      // per lane and step: pieces in it now; share of the air that got that far (as of the step before)
export const GUST_ITEMS = [
  { id: 'gust',       name: 'Gust',            max: 1 },
  { id: 'gustTime',   name: 'Longer gust',     floor: 2 },
  { id: 'gustPower',  name: 'Stronger gust',   floor: 2 },
  { id: 'gustReach',  name: 'Further gust',    floor: 2 },
  { id: 'gustCharge', name: 'Faster recharge', floor: 2 },
];
// The black hole (the pyramid): the third special ability. Tossed onto the floor a few steps ahead, it opens there for some seconds, draws
// the litter around it in and round, and swallows what comes over its rim: collected, like what goes down a vent. Then it recharges.
// Inside its rim the floor is a funnel, and what it has caught goes down that, round and round, squeezed ever smaller. It never opens in
// the supply closet: thrown from in there it goes out through the doorway, or not at all.
export const HOLE = {
  cost: 25,                               // uranium to unlock
  radius: 26, reach: 3,                   // cm: the hole itself (a piece is 13 or so); it pulls from this many times that
  toss: 190, fly: 0.45, clear: 1.05,      // cm ahead of the player it lands; s it is on its way there; its middle lands no nearer a wall than this share of its radius
  back: 12,                               // where it does not fit it lands this many cm nearer, as often as it takes
  settle: 16, snug: 0.5,                  // how often it is moved off what it touches, and how many cm short of clear still counts (the rim is 5% inside that)
  near: 2,                                // with no room anywhere on the way it opens where it fits nearest the player's feet, at most this many times its clear radius from them
  open: 0.3, life: 5, shut: 0.35,         // s it takes to open; s from then until it is gone; s, the last of those, in which it closes
  pull: 300, far: 0.5, swirl: 0.5,        // cm/s² towards it at its rim, whatever a piece weighs; share of that left at its reach; share turned sideways, so that what comes in goes round it
  well: 0.3, throat: 0.06,                // the funnel: its slope at the rim (it is well × radius × (radius / distance from the middle − 1) deep); the share of the radius at which it is cut off
  roll: [1.2, 3], gain: 2,                // what it has caught, in radii of the hole, so that a large one takes as long as a small one: how fast it comes over the rim, at least and at most (/s); what it gains on the way in at the rim (/s²), and more the further in
  spin: 4, spinMost: 7, fit: 0.8,         // radians/s it goes round at the rim; how many times that further in at most; it is squeezed to this share of its distance from the middle
  recharge: 30,                           // s, from the throw
  stepCost: [10, 5], grow: 4.5, quicker: 0.9,    // an upgrade's first price and what each level adds; cm of radius and factor a level of each brings
};
export const HOLE_ITEMS = [
  { id: 'hole',       name: 'Black hole',      max: 1 },
  { id: 'holeSize',   name: 'Bigger hole',     floor: 2 },
  { id: 'holeCharge', name: 'Faster recharge', floor: 2 },
];
// What the workbench has of the abilities: the first step of each from the start; its upgrades once it is built, on the floors that sell
// them. → [{ u: the item, of: the ability it belongs to, c: its price in uranium }]
const ABILITIES = [{ id: 'pulse', K: PULSE, items: PULSE_ITEMS }, { id: 'gust', K: GUST, items: GUST_ITEMS }, { id: 'hole', K: HOLE, items: HOLE_ITEMS }];
const abilityShop = () => (TOWER ? ABILITIES.flatMap(A => A.items.filter(u => u.id === A.id || lvl[A.id] && TOWER >= u.floor)
  .map(u => ({ u, of: A.id, c: u.id === A.id ? A.K.cost : A.K.stepCost[0] + A.K.stepCost[1] * lvl[u.id] }))) : []);
// blowing now; s of air left; it ran out, or was asked for with too little, and the key is still down; held by a test; 0 … 1 eased, for the
// picture; cm of the fan before a wall, straight ahead; pieces in it; times it was started, ran out under a held key, found too little air
let gusting = false, gustLeft = GUST.time, gustDry = false, gustHeld = false, gustVis = 0, gustLen = GUST.reach, gustHit = 0, gustCount = 0, gustDries = 0, gustRefused = 0;
let pulseWait = 0, pulseCount = 0, pulseX = 0, pulseY = 0, pulseAge = 1e9, pulseHit = 0;      // s until it can be used again; times used; where the last went off, s ago, and how many pieces it threw
// The black hole: s until another can be thrown; times thrown; the last one: where it lies, where it was thrown from, its radius, s since
// the throw, pieces it has swallowed; and pieces all of them have
let holeWait = 0, holeCount = 0, holeX = 0, holeY = 0, holeFromX = 0, holeFromY = 0, holeR = HOLE.radius, holeAge = 1e9, holeIn = 0, holeTotal = 0;
let holeRefused = 0;                      // times its key found it recharging, or with nowhere to land
// How far open it is, 0 … 1, so long after the throw: nothing while it flies, then it opens, and closes at the end of its life.
function holeOpen(age) {
  const t = age - HOLE.fly; if (!(t > 0 && t < HOLE.life)) return 0;
  const a = Math.min(1, t / HOLE.open), b = Math.min(1, (HOLE.life - t) / HOLE.shut); return a * a * (3 - 2 * a) * b * b * (3 - 2 * b);
}
const holeTakes = () => holeAge < HOLE.fly + HOLE.life - HOLE.shut;      // it swallows until it begins to close: what it has must be under by the time it is gone
const holeRim = () => holeR * holeOpen(holeAge);                         // cm: its radius right now
// The funnel inside a rim of radius r: how far below the floor it is, d from the middle (0 at the rim and outside it).
const wellZ = (d, r) => (d >= r ? 0 : -HOLE.well * r * (r / Math.max(d, HOLE.throat * r) - 1));
// Whether a round thing of radius r on the floor lies clear of every wall, the closet and its doorway, and the lift's core.
function clearOf(x, y, r) {
  if (x < r || y < r || x > W - r || y > H - r || inCloset(x, y)) return false;
  for (let k = 0; k < NWL * 4; k += 4) { const dx = Math.max(WR[k] - x, 0, x - WR[k + 2]), dy = Math.max(WR[k + 1] - y, 0, y - WR[k + 3]); if (dx * dx + dy * dy < r * r) return false; }
  return !CORE || Math.hypot(x - CORE.x, y - CORE.y) >= CORE.r + r;
}
// The spot nearest (x0, y0) where such a thing lies clear and `fine` says yes, among those of a grid within `reach` of it; left in wox, woy.
// The last resort where moving a spot off the walls one at a time does not settle: a nook between an outer wall, a wall and a locker.
function clearNear(x0, y0, r, reach, fine) {
  const step = Math.max(3, r / 12), n = Math.ceil(reach / step); let best = n * n + 1, found = false;
  for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) {
    const d2 = i * i + j * j, x = x0 + i * step, y = y0 + j * step; if (d2 >= best || !clearOf(x, y, r) || !fine(x, y)) continue;
    best = d2; wox = x; woy = y; found = true;
  }
  return found;
}
// Throw one: it lands HOLE.toss ahead of where the player looks, or as far that way as the walls leave room for it. The closet's doorway
// is a wall to it, as it is to litter; from inside the closet it flies out through that doorway and lands beyond it. A wall beside its
// path moves it aside; where that is not enough (a corner, the gap between the closet and the lift), or would put it out of the player's
// sight behind a wall, it lands nearer, as near as it must: at the player's feet at the least, moved off the walls there.
export function throwHole() {
  if (!lvl.hole) return false;
  const no = () => { holeRefused++; return false; };
  if (holeWait > 0 || carried) return no();
  const c = Math.cos(yaw), s = Math.sin(yaw), r = stat.holeR, pad = r * HOLE.clear, inside = inCloset(px, py);
  let want = HOLE.toss, out = 0;
  if (inside) {                           // how far it is to where the whole of it is outside the closet, if nothing but the doorway is in the way
    out = Math.min(c > 1e-9 ? (CLOSET.ex1 + pad - px) / c : c < -1e-9 ? (CLOSET.ex0 - pad - px) / c : 1e9, s > 1e-9 ? (CLOSET.ey1 + pad - py) / s : s < -1e-9 ? (CLOSET.ey0 - pad - py) / s : 1e9) + 1;
    if (out > HOLE.toss * 2 || rayWalls(px, py, c, s, out, 0) < out - 1e-3) return no();
    want = Math.max(want, out);
  }
  const far = Math.max(0, Math.min(want, rayWalls(px, py, c, s, want + pad, 0, inside ? NW : NWL) - pad)); if (far < out) return no();
  // Never where the ball would have had to fly through a wall. Looked at from where it lands: that is clear of every wall, the player may be touching the sill.
  const seen = (x, y) => { const wx = px - x, wy = py - y, d = Math.hypot(wx, wy), way = d - 0.05; return way <= 1 || rayWalls(x, y, wx / d, wy / d, way, 0, inside ? NW : NWL) >= way - 1e-3; };
  const land = (x, y) => { holeX = x; holeY = y; holeFromX = px; holeFromY = py; holeR = r; holeAge = 0; holeIn = 0; holeWait = stat.holeT; holeCount++; changes++; return true; };
  for (let f = far, last = false; !last; f -= HOLE.back) {
    if (f <= out) { f = out; last = true; }
    let x = px + c * f, y = py + s * f;
    for (let k = 0; k < HOLE.settle; k++) {      // off the walls beside it and off the outer wall, in turns: one can push it into the other
      const hit = INDOOR && wallOut(x, y, pad, true); if (hit) { x = wox; y = woy; }
      const ax = Math.min(W - pad, Math.max(pad, x)), ay = Math.min(H - pad, Math.max(pad, y)); if (!hit && ax === x && ay === y) break;
      x = ax; y = ay;
    }
    if (clearOf(x, y, pad - HOLE.snug) && seen(x, y)) return land(x, y);
  }
  // Nowhere along the way: then the nearest spot to the player's feet where it does fit. From inside the closet there is none: it never opens in there.
  return !inside && INDOOR && clearNear(px, py, pad - HOLE.snug, pad * HOLE.near, seen) ? land(wox, woy) : no();
}
export function firePulse() {
  if (!lvl.pulse || pulseWait > 0 || carried) return false;
  const R0 = stat.pulseR; pulseHit = 0;
  for (let i = 0; i < N; i++) {
    const dx = X[i] - px, dy = Y[i] - py, d = Math.hypot(dx, dy); if (d >= R0 || d < 1e-3) continue;
    if (INDOOR && rayWalls(px, py, dx / d, dy / d, d, 0) < d - 1) continue;      // not through walls
    const v = stat.pulseV * (1 - (1 - PULSE.least) * d / R0); VX[i] += dx / d * v; VY[i] += dy / d * v; pulseHit++;
  }
  pulseWait = stat.pulseT; pulseCount++; pulseX = px; pulseY = py; pulseAge = 0; changes++; return true;
}
// While its ring is on the way the pulse keeps pushing: a kick alone dies in the first collision on a crowded floor.
function pulsePush() {
  if (pulseAge >= PULSE.wave) return;
  const R0 = stat.pulseR, a = PULSE.push * stat.pulseV / PULSE.speed * DT;
  for (let i = 0; i < N; i++) {
    const dx = X[i] - pulseX, dy = Y[i] - pulseY, d = Math.hypot(dx, dy); if (d >= R0 * 1.25 || d < 1e-3) continue;
    if (INDOOR && rayWalls(pulseX, pulseY, dx / d, dy / d, d, 0) < d - 1) continue;
    const v = a * (1 - (1 - PULSE.least) * Math.min(1, d / R0)); VX[i] += dx / d * v; VY[i] += dy / d * v;
  }
}
export function applyStats() {
  stat.pulseR = PULSE.range + PULSE.grow * lvl.pulseRange; stat.pulseV = PULSE.speed * (1 + PULSE.harder * lvl.pulsePower); stat.pulseT = PULSE.recharge * Math.pow(PULSE.quicker, lvl.pulseCharge);
  stat.ventReach = SLIT.reach + VENT.further * lvl.ventReach; for (let k = 0; k < NS; k++) {                       // every chute as wide as bought, and where it then stands on its wall
    const s = SLITS[k], g = s.half * VENT.wider * lvl.ventWidth, [lo, hi] = s.room || [g, g], a = Math.min(lo, g + Math.max(0, g - hi)), b = Math.min(hi, g + Math.max(0, g - lo));      // cm more towards the lower and the higher x or y
    SLF[k] = (a + b) / 2; SLH[k] = s.half + SLF[k]; if (s.nx) SLY[k] = s.y + (b - a) / 2; else SLX[k] = s.x + (b - a) / 2;
  }
  stat.gustTime = GUST.time + GUST.longer * lvl.gustTime; stat.gustV = GUST.speed * (1 + GUST.harder * lvl.gustPower); stat.gustR = GUST.reach + GUST.further * lvl.gustReach; stat.gustT = GUST.recharge * Math.pow(GUST.quicker, lvl.gustCharge);
  stat.holeR = HOLE.radius + HOLE.grow * lvl.holeSize; stat.holeT = HOLE.recharge * Math.pow(HOLE.quicker, lvl.holeCharge);
  const S = TOWER ? SMALL : BIG;                     // the pyramid sells many small steps
  broomHalf = 24 + S.width * lvl.width;              // 48 cm wide broom to start
  stat.loadK = 20 * Math.pow(S.cap, lvl.cap);        // moving pieces at the broom that halve walking speed
  stat.flickLen = 38 + S.flick * lvl.flick;          // how far the head jabs forward on release
  stat.flickKick = 1 + S.kick * lvl.flick;
  stat.walk = 220 * (1 + S.walk * lvl.walk);
  stat.tank = AIR.tank + 10 * lvl.tank; stat.drain = AIR.drain * Math.pow(0.93, lvl.saver); stat.fill = AIR.fill + 4 * lvl.pump;
  col.suctionR = 110 + 32 * lvl.reach;
  col.throughput = 6 * Math.pow(1.45, lvl.rate);
  stat.blowForce = BLOW_FORCE * (1 + 0.25 * lvl.blowPower);
  stat.blowRange = blower.range + 45 * lvl.blowReach;
  stat.vacCap = VACUUM.capacity + 6 * lvl.vacCap;
  stat.vacForce = VACUUM.force * (1 + 0.25 * lvl.vacPull);
  stat.vacRange = VACUUM.reach + 30 * lvl.vacReach;
  stat.jetFuel = JET.fuel + 1.5 * lvl.jetFuel; stat.jetMul = 1 + 0.15 * lvl.jetThrust;
  helpers.stats.pieces = HELP.pieces + lvl.nosing; helpers.stats.speed = 1 + 0.15 * lvl.paws; helpers.stats.range = HELP.range + 150 * lvl.roam;
}
const STEP = { first: 100, more: 50 };    // the pyramid: what an upgrade costs at first, and how much more each time
export const cost = u => (TOWER ? STEP.first + STEP.more * lvl[u.id] : Math.round(u.base * Math.pow(u.mul, lvl[u.id])));

// Ground regrowth
const GC = world.groundCell, GW = W / GC, GH = H / GC;
const GROW = 0.30, WILT = 0.15;        // per second

let broomHalf = 24;

// ───────────── State ─────────────
const X = new Float32Array(MAXN), Y = new Float32Array(MAXN);
const VX = new Float32Array(MAXN), VY = new Float32Array(MAXN);
const OX = new Float32Array(MAXN), OY = new Float32Array(MAXN);      // where each piece was when the step began
const R = new Float32Array(MAXN), IM = new Float32Array(MAXN);
const SH = new Float32Array(MAXN);     // type + per-piece seed in the fraction
const TY = new Uint8Array(MAXN);
let N = 0, total = 1, binned = 0, tokens = 0, prog = 0, lamp = 0, suckCount = 0, suckVis = 0;

const FX = new Float32Array(MAXF), FY = new Float32Array(MAXF), FZ = new Float32Array(MAXF);
const FVX = new Float32Array(MAXF), FVY = new Float32Array(MAXF), FVZ = new Float32Array(MAXF);
const FR = new Float32Array(MAXF), FSH = new Float32Array(MAXF);
const FK = new Uint8Array(MAXF);          // 0: into the collector's pit. 1: down the black hole's funnel; then FVX is how far from the hole's middle it touches the funnel, FVY which way from there (radians), FVZ how fast it is going in
const FR0 = new Float32Array(MAXF);       // and its radius before the funnel squeezed it (FR is what is left)
let NF = 0;

// The vacuum's pack: the types of the pieces in it, last in, first out. And what is in the air between nozzle and ground:
// swallowed pieces on their way up (only for the eye: they are in the pack already), and shots, which land as litter again.
const pack = [], GULP = 1, SHOT = 2, MAXA = 64;
const AX = new Float32Array(MAXA), AY = new Float32Array(MAXA), AZ = new Float32Array(MAXA), AVX = new Float32Array(MAXA), AVY = new Float32Array(MAXA), AVZ = new Float32Array(MAXA);
const AR = new Float32Array(MAXA), ASH = new Float32Array(MAXA), AAGE = new Float32Array(MAXA), AK = new Uint8Array(MAXA);
let NA = 0, inVac = 0, gulpWait = 0, shotWait = 0, firing = false, gulps = 0, shots = 0, vacVis = 0, fireVis = 0;
const packFull = () => pack.length >= stat.vacCap;

const green = new Float32Array(GW * GH), dirty = new Uint8Array(GW * GH), dtmp = new Uint8Array(GW * GH);
const greenPix = new Uint8Array(GW * GH), rooted = new Uint8Array(GW * GH);

const CS = 16 * SIZE;
const COLS = Math.ceil(W / CS), ROWS = Math.ceil(H / CS);
const cellStart = new Int32Array(COLS * ROWS + 1);
const cellFill = new Int32Array(COLS * ROWS);
const cellItems = new Int32Array(MAXN);
const ballCell = new Int32Array(MAXN);

let tool = BROOM, acting = false, trigger = false, liftHeld = false;      // trigger: the key is held; acting: and the tool answers (feet on the ground)
let pz = 0, pvz = 0, fuel = JET.fuel, thrusting = false, jetVis = 0, landings = 0;     // the jetpack: height and climb of the feet, seconds of fuel left
let px = START.x, py = START.y, ppx = px, ppy = py;
let yaw = START.yaw, pitch = START.pitch, yawSim = START.yaw, placed = 0;      // placed: times place() moved or turned the player
let fx = 1, fy = 0;
let strokeT = -1, thrust = 0, broomDown = false, wasHeld = false;
let pax = 0, pay = 0, pbx = 0, pby = 0, broomPrevValid = false;
let load = 0, time = 0, blowCount = 0, liftVis = 0, blowVis = 0, reachCut = 0;
const keys = Object.create(null);

// ───────────── Spawn ─────────────
export function spawn(count) {
  if (INDOOR) return spawnIndoor(Array.isArray(count) ? count : null);
  if (!count) count = Math.round(W * H * DENSITY * (1 + 0.5 * (round - 1)));
  cleared = false;
  N = Math.min(count, MAXN); total = N; binned = 0; load = 0; NF = 0; tokens = 0;
  const clumps = [];
  for (let c = 0; c < level.clumps; c++) clumps.push([150 + rnd() * (W - 300), 120 + rnd() * (H - 240), 60 + rnd() * 130]);
  const keep = col.suctionR + 25;
  for (let i = 0; i < N; i++) {
    let u = rnd(), t = 0;
    while (t < TYPES.length - 1 && u > SHARE[t]) { u -= SHARE[t]; t++; }
    const T = TYPES[t];
    R[i] = T.rMin + rnd() * (T.rMax - T.rMin);
    IM[i] = 1 / (T.mass * (R[i] * R[i]) / MASS_AT);
    TY[i] = t; SH[i] = t + rnd() * 0.98;
    let x, y, tries = 0;
    do {
      if (rnd() < 0.45) {
        const c = clumps[(rnd() * clumps.length) | 0];
        const a = rnd() * 6.283, d = Math.sqrt(-2 * Math.log(1 - rnd())) * c[2] * 0.6;
        x = c[0] + Math.cos(a) * d; y = c[1] + Math.sin(a) * d;
      } else { x = rnd() * W; y = rnd() * H; }
      x = Math.min(W - 9, Math.max(9, x)); y = Math.min(H - 9, Math.max(9, y));
    } while (++tries < 30 && ((x - col.x) ** 2 + (y - col.y) ** 2 < keep * keep || (x - MACHINE.x) ** 2 + (y - MACHINE.y) ** 2 < (MACHINE.r + 10) ** 2));   // nothing starts inside the collector's reach
    X[i] = x; Y[i] = y; VX[i] = 0; VY[i] = 0;
  }
  for (let k = 0; k < 12; k++) { buildGrid(); solve(1); walls(); }
  broomPrevValid = false; helpers.forget();
}

// ───────────── Broad phase + solver (2D, on the ground) ─────────────
function buildGrid() {
  cellStart.fill(0);
  for (let i = 0; i < N; i++) {
    let cx = (X[i] / CS) | 0, cy = (Y[i] / CS) | 0;
    if (cx < 0) cx = 0; else if (cx >= COLS) cx = COLS - 1;
    if (cy < 0) cy = 0; else if (cy >= ROWS) cy = ROWS - 1;
    const c = cy * COLS + cx; ballCell[i] = c; cellStart[c + 1]++;
  }
  for (let c = 0, n = COLS * ROWS; c < n; c++) { cellStart[c + 1] += cellStart[c]; cellFill[c] = cellStart[c]; }
  for (let i = 0; i < N; i++) cellItems[cellFill[ballCell[i]]++] = i;
}

function pair(i, j) {
  const dx = X[j] - X[i], dy = Y[j] - Y[i];
  const rr = R[i] + R[j], d2 = dx * dx + dy * dy;
  if (d2 >= rr * rr) return;
  let d = Math.sqrt(d2), nx, ny;
  if (d > 1e-4) { nx = dx / d; ny = dy / d; } else { nx = 1; ny = 0; d = 0; }
  const imi = IM[i], imj = IM[j], ims = imi + imj;
  const pen = (rr - d) / ims;
  X[i] -= nx * pen * imi; Y[i] -= ny * pen * imi;
  X[j] += nx * pen * imj; Y[j] += ny * pen * imj;
  const vn = (VX[j] - VX[i]) * nx + (VY[j] - VY[i]) * ny;
  if (vn < 0) {
    const jimp = -(1 + REST) * vn / ims;
    VX[i] -= jimp * imi * nx; VY[i] -= jimp * imi * ny;
    VX[j] += jimp * imj * nx; VY[j] += jimp * imj * ny;
  }
}

function cellVsCell(a0, a1, c) {
  const b0 = cellStart[c], b1 = cellStart[c + 1];
  if (b0 === b1) return;
  for (let a = a0; a < a1; a++) { const i = cellItems[a]; for (let b = b0; b < b1; b++) pair(i, cellItems[b]); }
}

function solve(iters) {
  for (let it = 0; it < iters; it++) {
    for (let cy = 0; cy < ROWS; cy++) {
      for (let cx = 0; cx < COLS; cx++) {
        const c = cy * COLS + cx, a0 = cellStart[c], a1 = cellStart[c + 1];
        if (a0 === a1) continue;
        for (let a = a0; a < a1; a++) { const i = cellItems[a]; for (let b = a + 1; b < a1; b++) pair(i, cellItems[b]); }
        if (cx + 1 < COLS) cellVsCell(a0, a1, c + 1);
        if (cy + 1 < ROWS) {
          if (cx > 0) cellVsCell(a0, a1, c + COLS - 1);
          cellVsCell(a0, a1, c + COLS);
          if (cx + 1 < COLS) cellVsCell(a0, a1, c + COLS + 1);
        }
      }
    }
  }
}

// `held`: called from a step. Then a piece that a crush of others has shoved right across a wall in this one step (further than its own
// radius, which nothing does by rolling) goes back to where the step found it: nothing gets through a wall, however hard it is pressed.
function walls(held = false) {
  for (let i = 0; i < N; i++) {
    const r = R[i];
    if (held && INDOOR) { const jx = X[i] - OX[i], jy = Y[i] - OY[i], j2 = jx * jx + jy * jy;
      if (j2 > r * r) { const j = Math.sqrt(j2); if (rayWalls(OX[i], OY[i], jx / j, jy / j, j, 0, NWL) < j - 1e-3) { X[i] = OX[i]; Y[i] = OY[i]; VX[i] = VY[i] = 0; } } }
    if (X[i] < r) { X[i] = r; if (VX[i] < 0) VX[i] *= -WALL_REST; }
    else if (X[i] > W - r) { X[i] = W - r; if (VX[i] > 0) VX[i] *= -WALL_REST; }
    if (Y[i] < r) { Y[i] = r; if (VY[i] < 0) VY[i] *= -WALL_REST; }
    else if (Y[i] > H - r) { Y[i] = H - r; if (VY[i] > 0) VY[i] *= -WALL_REST; }
    if (INDOOR && wallOut(X[i], Y[i], r, true)) {
      const dx = wox - X[i], dy = woy - Y[i], d = Math.hypot(dx, dy); X[i] = wox; Y[i] = woy;
      if (d > 1e-6) { const vn = (VX[i] * dx + VY[i] * dy) / d; if (vn < 0) { VX[i] -= (1 + WALL_REST) * vn * dx / d; VY[i] -= (1 + WALL_REST) * vn * dy / d; } }
    }
  }
}
// The inner walls. wallOut: is a circle in one? Then (wox, woy) is the nearest place where it is in none. A wall is thicker than
// anything moves in one step, so the near side is always the side it came from.
let wox = 0, woy = 0;
function wallOut(x, y, r, litter = false) {
  let hit = false;
  for (let k = 0, n = (litter ? NWL : NW) * 4; k < n; k += 4) {
    const x0 = WR[k], y0 = WR[k + 1], x1 = WR[k + 2], y1 = WR[k + 3];
    if (x <= x0 - r || x >= x1 + r || y <= y0 - r || y >= y1 + r) continue;
    const qx = x < x0 ? x0 : x > x1 ? x1 : x, qy = y < y0 ? y0 : y > y1 ? y1 : y, dx = x - qx, dy = y - qy, d2 = dx * dx + dy * dy;
    if (d2 >= r * r) continue;
    if (d2 > 1e-8) { const d = Math.sqrt(d2); x = qx + dx / d * r; y = qy + dy / d * r; }
    else {                                 // the centre is inside: out through the nearest face
      const a = x - x0, b = x1 - x, c = y - y0, e = y1 - y, m = Math.min(a, b, c, e);
      if (m === a) x = x0 - r; else if (m === b) x = x1 + r; else if (m === c) y = y0 - r; else y = y1 + r;
    }
    hit = true;
  }
  if (CORE) { const dx = x - CORE.x, dy = y - CORE.y, m = CORE.r + r, d2 = dx * dx + dy * dy; if (d2 < m * m) { const d = Math.sqrt(d2); if (d > 1e-4) { x = CORE.x + dx / d * m; y = CORE.y + dy / d * m; } else x = CORE.x - m; hit = true; } }
  wox = x; woy = y; return hit;
}
// How far a ray gets before a wall grown by `pad` (or the world's edge) stops it, at most `max`. (dx, dy) is a unit vector.
function rayWalls(ox, oy, dx, dy, max, pad, count = NW) {      // count: NWL to stop at what only litter cannot cross as well
  let best = max;
  if (dx > 1e-9) best = Math.min(best, (W - pad - ox) / dx); else if (dx < -1e-9) best = Math.min(best, (pad - ox) / dx);
  if (dy > 1e-9) best = Math.min(best, (H - pad - oy) / dy); else if (dy < -1e-9) best = Math.min(best, (pad - oy) / dy);
  for (let k = 0; k < count * 4; k += 4) {
    let t0 = 0, t1 = best, miss = false;
    for (let a = 0; a < 2 && !miss; a++) {
      const o = a ? oy : ox, d = a ? dy : dx, lo = WR[k + a] - pad, hi = WR[k + 2 + a] + pad;
      if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) miss = true; continue; }
      let u = (lo - o) / d, v = (hi - o) / d; if (u > v) { const w = u; u = v; v = w; }
      if (u > t0) t0 = u; if (v < t1) t1 = v; if (t0 > t1) miss = true;
    }
    if (!miss) best = t0;
  }
  if (CORE) {                              // and the round core
    const cx = CORE.x - ox, cy = CORE.y - oy, m = CORE.r + pad, b = cx * dx + cy * dy, c = cx * cx + cy * cy - m * m, disc = b * b - c;
    if (c <= 0) best = 0; else if (b > 0 && disc > 0) best = Math.min(best, b - Math.sqrt(disc));
  }
  return Math.max(0, best);
}

// The collector's machine housing stands just beyond the hole: solid to litter and to the player.
const MACHINE = { x: collector.x + collector.intakeR + 46, y: collector.y, r: 36 }, MACHINE_OFF = collector.intakeR + 46;
const NOCOL = !!level.noCollector;         // this place has no collector at all: what is swept goes down the chutes
let carried = false, colZone = 0, moves = 0;       // the collector is on the player's back; the zone it stands in; times it was picked up or set down
function seat(x, y, yaw) {                // stand the collector here, its machine on the far side of the hole
  col.x = x; col.y = y; col.yaw = yaw; MACHINE.x = x + Math.cos(yaw) * MACHINE_OFF; MACHINE.y = y + Math.sin(yaw) * MACHINE_OFF;
  colZone = INDOOR ? building.zoneAt(x, y) : 0;
}
seat(collector.x, collector.y, 0);
// Carrying the collector (the pyramid): earned by cleaning the top floor. One key picks it up from beside it, and sets it down ahead.
const PICK = 120;                        // cm from the rim of the hole
const gone = () => carried || NOCOL;      // nothing of the collector is in the world
export const canMove = () => !NOCOL && (TOWER > 1 || TOWER === 1 && (won || restoration >= GOAL));
function placeSpot() {
  const c = Math.cos(yawSim), s = Math.sin(yawSim), d = PLAYER_R + col.intakeR + 34, x = px + c * d, y = py + s * d, mx = x + c * MACHINE_OFF, my = y + s * MACHINE_OFF;
  const a = col.intakeR + 14, b = MACHINE.r + 3;
  const ok = x > a && x < W - a && y > a && y < H - a && mx > b && mx < W - b && my > b && my < H - b && !wallOut(x, y, a) && !wallOut(mx, my, b) && !potAt(x, y, a) && !potAt(mx, my, b);
  return { x, y, yaw: yawSim, ok };
}
// Things on the walls that a click works: the pots on the shelves and the buttons of the upgrade stations. The eye's ray must hit one's box
// from within reach. BUTTONS: every station's buttons in one list.
const FITS = TOWER ? building.fit : null, STATIONS = TOWER ? building.stations : [];
const BUTTONS = STATIONS.flatMap((S, s) => S.buttons.map(b => ({ ...b, station: s, x: S.x - S.ny * b.u, y: S.y + S.nx * b.u, nx: S.nx, ny: S.ny, item: UPGRADES.find(u => u.id === b.id) || TANK_ITEMS.find(u => u.id === b.id) })));
// Every station is one thing to click: the workbench, the oxygen unit with its console, and each plant shelf (the pollution station).
// Lockers and notice boards are the same: one thing, one menu. A locker is clicked on its door, which stands `depth` out from the wall.
// STALLS: the stations, then the shelves, the lockers and the boards; a click on one, or E beside it, opens its menu on the page.
const STALLS = TOWER ? [...STATIONS, ...building.shelves.map((S, k) => ({ kind: 'plants', x: S.x, y: S.y, nx: S.nx, ny: S.ny, width: S.width, shelf: k })),
  ...LOCKERS.map((L, k) => ({ kind: 'locker', x: L.x + L.nx * L.depth, y: L.y + L.ny * L.depth, nx: L.nx, ny: L.ny, width: L.w, locker: k })), ...BOARDS.map((N, k) => ({ kind: 'board', x: N.x, y: N.y, nx: N.nx, ny: N.ny, width: N.w, board: k }))] : [];
const STALL_BOX = { broom: { u: 0, z: 110, w: 180, h: 110 }, air: { u: -20, z: 100, w: 150, h: 150 }, plants: { u: 0, z: 100, w: 132, h: 130 }, locker: { u: 0, z: 92.5, w: 46, h: 185 }, board: { u: 0, z: 120, w: 84, h: 110 } };      // what a click must hit, in the station's own frame
const TARGETS = STALLS.map((S, i) => { const b = STALL_BOX[S.kind]; return { kind: 'station', i, x: S.x - S.ny * b.u, y: S.y + S.nx * b.u, z: b.z, nx: S.nx, ny: S.ny, w: b.w, h: b.h }; });
const aim = { kind: '', i: -1 }, deny = { kind: '', i: -1, t: 0 }, bought = { kind: '', i: -1, t: 0, n: 0 };
function aimAt() {                         // what the middle of the screen is on, within reach
  aim.kind = ''; aim.i = -1; if (!TARGETS.length || carried) return aim;
  const cp = Math.cos(pitch), dx = Math.cos(yaw) * cp, dy = Math.sin(yaw) * cp, dz = Math.sin(pitch), ez = player.eye + pz; let best = FITS.reach;
  for (const T of TARGETS) {
    const facing = dx * T.nx + dy * T.ny; if (facing > -0.2) continue;
    const t = ((T.x - px) * T.nx + (T.y - py) * T.ny) / facing; if (t <= 0 || t >= best) continue;
    const hx = px + dx * t - T.x, hy = py + dy * t - T.y, hz = ez + dz * t - T.z;
    if (Math.abs(hx * -T.ny + hy * T.nx) > T.w / 2 || Math.abs(hz) > T.h / 2) continue;
    if (cp > 1e-3 && rayWalls(px, py, dx / cp, dy / cp, t * cp, 0) < t * cp - 14) continue;      // nor is anything behind a wall (a pot stands 13 cm off its own)
    best = t; aim.kind = T.kind; aim.i = T.i;
  }
  return aim;
}
export function clickAim() {               // the mouse button: plant the pot or buy what the button sells. true when the click was for one of them
  const { kind, i } = aimAt(); if (!kind) return false;
  wantStation = i; return true;           // a station: the page opens its menu (takeStation)
}
// The upgrade stations: a click on one, or E beside it, opens its menu on the page. Each thing on it can be bought MAX_LEVEL times.
export const MAX_LEVEL = 8;
let wantStation = -1;
export function takeStation() { const s = wantStation; wantStation = -1; return s; }       // the station a click just asked for, once; -1: none
export function stationAt() {             // the station the player is looking at, or stands at and faces; -1: none
  if (!STALLS.length || carried) return -1;
  if (aimAt().kind) return aim.i;
  let best = -1, near = 125; const c = Math.cos(yaw), s = Math.sin(yaw);
  STALLS.forEach((S, k) => { const d = (px - S.x) * S.nx + (py - S.y) * S.ny, u = Math.abs((px - S.x) * -S.ny + (py - S.y) * S.nx);
    if (d > 0 && d < near && u < S.width / 2 + 30 && -(c * S.nx + s * S.ny) > 0.5) { near = d; best = k; } });
  return best;
}
const STATION_NAME = { broom: 'Workbench', air: 'Upgrades', plants: 'Pollution station', board: 'Notice board' };
const shelfPots = k => { const out = []; building.spots.forEach((q, i) => { if (q.shelf === k) out.push(i); }); return out; };
// What station k sells: { kind, title, scrap, organic, uranium, items: [{ id, name, tab, of, level, max, cost (scrap), organic and uranium (0 where
// it costs none), can, maxed }] }. The workbench's things are on three tabs: [{ id: 'broom' | 'abilities' | 'vents', name }]; an item's `tab` says
// which, and `of` which ability it belongs to ('pulse' | 'gust' | 'hole', '' for anything else). Other stations have no tabs.
// A locker: { kind, title, number, open, locked (it still wants its code), doc: { owner, title, text, reward } once open, else null }.
// A notice board also: state 'bare' (nothing planted) | 'dormant' (the room's air is foul) | 'growing' | 'clear' (the note can be read), growth 0 … 1.
export function stationMenu(k) {
  const S = STALLS[k]; if (!S) return null;
  if (S.kind === 'locker') { const L = LOCKERS[S.locker], open = !!lockOpen[S.locker], { owner, title, text, reward } = loreOf(L);
    return { kind: S.kind, title: `Locker ${L.number}`, number: L.number, open, locked: !open && !noLock(L), doc: open ? { owner, title, text, reward: { ...reward } } : null }; }
  if (S.kind === 'board') { const g = ivy[S.board], maxed = g >= 0;
    return { kind: S.kind, title: STATION_NAME[S.kind], organic, items: [{ id: 'ivy', name: 'Soot ivy', level: maxed ? 1 : 0, max: 1, cost: 0, organic: IVY.organic, can: !maxed && organic >= IVY.organic, maxed }],
      state: g < 0 ? 'bare' : g >= 1 ? 'clear' : poll[BOARDS[S.board].zone] > 0 ? 'dormant' : 'growing', growth: Math.max(0, g) }; }
  if (S.kind === 'plants') { const pots = shelfPots(S.shelf), n = pots.filter(i => POG[i] >= 0).length, maxed = n >= pots.length;
    return { kind: S.kind, title: STATION_NAME[S.kind], scrap, organic, uranium, items: [{ id: 'pot', name: 'Potted plant', level: n, max: pots.length, cost: AIR.potScrap, organic: potCost(), can: !maxed && !potShort(), maxed }] }; }
  const special = S.kind === 'broom' ? abilityShop().map(({ u, of, c }) => { const max = u.max || MAX_LEVEL, maxed = lvl[u.id] >= max;      // the workbench also builds the special abilities, for uranium
    return { id: u.id, name: u.name, tab: 'abilities', of, level: lvl[u.id], max, cost: 0, organic: 0, uranium: c, can: !maxed && uranium >= c, maxed }; }) : [];
  const forScrap = (u, tab) => { const maxed = lvl[u.id] >= MAX_LEVEL; return { id: u.id, name: u.name, tab, of: '', level: lvl[u.id], max: MAX_LEVEL, cost: cost(u), organic: 0, uranium: 0, can: !maxed && scrap >= cost(u), maxed }; };
  const vents = S.kind === 'broom' && NS ? VENT_ITEMS.map(u => forScrap(u, 'vents')) : [];      // and betters the vents
  return { kind: S.kind, title: STATION_NAME[S.kind], scrap, organic, uranium, ...(special.length ? { tabs: [{ id: 'broom', name: 'Broom' }, { id: 'abilities', name: 'Abilities' }, ...(vents.length ? [{ id: 'vents', name: 'Vents' }] : [])] } : {}),
    items: [...S.buttons.map(b => forScrap(UPGRADES.find(q => q.id === b.id) || TANK_ITEMS.find(q => q.id === b.id), S.kind)), ...special, ...vents] };
}
export function stationBuy(k, id) {       // buy that at station k: an upgrade, or a plant for the first empty pot of its shelf
  const S = STALLS[k]; if (!S) return false;
  if (S.kind === 'locker') return false;
  if (S.kind === 'board') { if (id !== 'ivy' || ivy[S.board] >= 0 || organic < IVY.organic) return false; organic -= IVY.organic; ivy[S.board] = 0; changes++; return true; }
  if (S.kind === 'plants') return id === 'pot' && plantSlot(shelfPots(S.shelf).find(i => POG[i] < 0), false);
  const a = S.kind === 'broom' && abilityShop().find(q => q.u.id === id);
  if (a) { const { u, of, c } = a; if (lvl[u.id] >= (u.max || MAX_LEVEL) || uranium < c) return false; uranium -= c; lvl[u.id]++; changes++; applyStats(); if (of === 'gust') gustLeft = stat.gustTime; return true; }      // a gust just built or bettered starts full
  const vent = S.kind === 'broom' && NS ? VENT_ITEMS.find(u => u.id === id) : null; if (vent) return purchase(vent);
  return S.buttons.some(b => b.id === id) && buyItem(id);
}
// Try a code (a string of digits) on the locker that is station k; one without a lock needs none. true when it opens, which it does once:
// what is in it goes to the purses, and its document to the papers.
export function tryLocker(k, code = '') {
  const S = STALLS[k]; if (!S || S.kind !== 'locker') return false;
  const L = LOCKERS[S.locker], e = loreOf(L); if (lockOpen[S.locker] || !noLock(L) && String(code) !== L.code) return false;
  const { scrap: s = 0, organic: o = 0, uranium: u = 0 } = e.reward || {};
  lockOpen[S.locker] = 1; scrap += s; organic += o; uranium += u; if (!papers.includes(e.id)) papers.push(e.id); changes++; return true;
}
const nearCollector = () => !gone() && Math.hypot(px - col.x, py - col.y) < col.intakeR + PICK;
function slitNear(aimed) {                // the shut chute the player stands at (and, for a click, faces); -1: none
  let best = -1, near = SLIT.near;
  for (let k = 0; k < NS; k++) { if (slitOpen[k]) continue; const dx = SLX[k] - px, dy = SLY[k] - py, d = Math.hypot(dx, dy); if (d < near && (!aimed || (dx * Math.cos(yawSim) + dy * Math.sin(yawSim)) > SLIT.aim * d)) { near = d; best = k; } }
  return best;
}
const slitCost = () => (NOCOL && !slitOpen.includes(1) ? 0 : SLIT.cost);      // without a collector nothing can be earned before a chute is open: the first is free
const openFirst = () => { for (const k of (level.building && level.building.open) || []) if (k < NS) slitOpen[k] = 1; };
openFirst();
export function openSlit(aimed = false, free = false, k = slitNear(aimed)) {
  if (k < 0 || slitOpen[k]) return false;
  if (!free && slitCost() > 0) { if (scrap < SLIT.cost) { plantMsg = `opening a vent costs ${SLIT.cost} scrap`; plantMsgT = 2.5; return false; } scrap -= SLIT.cost; }
  slitOpen[k] = 1; slitLamp[k] = 1; changes++; return true;
}
export function useCollector() {
  if (!carried && slitNear(false) >= 0 && !(canMove() && nearCollector())) return openSlit();
  if (!canMove()) return false;
  if (!carried) {
    if (!nearCollector()) { plantMsg = 'stand next to the collector to pick it up'; plantMsgT = 2.5; return false; }
    carried = true; NF = 0; tokens = 0; suckCount = 0; moves++; return true;
  }
  const at = placeSpot();
  if (!at.ok) { plantMsg = 'no room for the collector here'; plantMsgT = 2.5; return false; }
  seat(at.x, at.y, at.yaw); carried = false; moves++; changes++; return true;
}
function bump(cx, cy, pr) {                 // looks only at the cells around it; the margin covers what solve() moved since buildGrid()
  const reach = pr + 9 + 14;
  const x0 = Math.max(0, ((cx - reach) / CS) | 0), x1 = Math.min(COLS - 1, ((cx + reach) / CS) | 0), y0 = Math.max(0, ((cy - reach) / CS) | 0), y1 = Math.min(ROWS - 1, ((cy + reach) / CS) | 0);
  for (let gy = y0; gy <= y1; gy++) for (let k = cellStart[gy * COLS + x0], e = cellStart[gy * COLS + x1 + 1]; k < e; k++) {
    const i = cellItems[k], dx = X[i] - cx, dy = Y[i] - cy;
    const rr = pr + R[i], d2 = dx * dx + dy * dy; if (d2 >= rr * rr) continue;
    const d = Math.sqrt(d2) || 1, nx = dx / d, ny = dy / d;
    X[i] = cx + nx * rr; Y[i] = cy + ny * rr;
    const vn = VX[i] * nx + VY[i] * ny; if (vn < 0) { VX[i] -= (1 + WALL_REST) * vn * nx; VY[i] -= (1 + WALL_REST) * vn * ny; }
  }
}
// Litter bumps into bushes and tree trunks.
function trunks() {
  if (!gone()) bump(MACHINE.x, MACHINE.y, MACHINE.r); helpers.bumpMounds(bump);
  for (let j = 0; j < NPOT; j++) if (potThere(j)) bump(POX[j], POY[j], POT.radius);
  for (let j = 0; j < NP; j++) { const r = PLANTS[PK[j]].radius; if (r) bump(PX[j], PY[j], r * (0.4 + 0.6 * PG[j])); }
}

// Swept kinematic capsule: the broom head (a segment) and the player's feet (a point).
function sweep(ax0, ay0, bx0, by0, ax1, ay1, bx1, by1, rad, kick) {
  const ma = Math.hypot(ax1 - ax0, ay1 - ay0), mb = Math.hypot(bx1 - bx0, by1 - by0);
  const k = Math.min(24, Math.max(1, Math.ceil(Math.max(ma, mb) / 3)));
  const vax = (ax1 - ax0) / DT, vay = (ay1 - ay0) / DT, vbx = (bx1 - bx0) / DT, vby = (by1 - by0) / DT;
  const pad = rad + 10;
  const minX = Math.min(ax0, ax1, bx0, bx1) - pad, maxX = Math.max(ax0, ax1, bx0, bx1) + pad;
  const minY = Math.min(ay0, ay1, by0, by1) - pad, maxY = Math.max(ay0, ay1, by0, by1) + pad;
  for (let s = 1; s <= k; s++) {
    const t = s / k;
    const ax = ax0 + (ax1 - ax0) * t, ay = ay0 + (ay1 - ay0) * t;
    const ex = bx0 + (bx1 - bx0) * t - ax, ey = by0 + (by1 - by0) * t - ay;
    const el2 = ex * ex + ey * ey || 1;
    for (let i = 0; i < N; i++) {
      const x = X[i], y = Y[i];
      if (x < minX || x > maxX || y < minY || y > maxY) continue;
      let u = ((x - ax) * ex + (y - ay) * ey) / el2;
      if (u < 0) u = 0; else if (u > 1) u = 1;
      const qx = ax + ex * u, qy = ay + ey * u;
      const dx = x - qx, dy = y - qy, rr = R[i] + rad, d2 = dx * dx + dy * dy;
      if (d2 >= rr * rr) continue;
      const d = Math.sqrt(d2);
      let nx, ny;
      if (d > 1e-4) { nx = dx / d; ny = dy / d; } else { nx = fx; ny = fy; }
      X[i] = qx + nx * rr; Y[i] = qy + ny * rr;
      const vn = (VX[i] - (vax + (vbx - vax) * u)) * nx + (VY[i] - (vay + (vby - vay) * u)) * ny;
      if (vn < 0) { VX[i] -= kick * vn * nx; VY[i] -= kick * vn * ny; }
    }
  }
}

// ───────────── The hedgehog sweepers ─────────────
const me = Object.freeze({ get x() { return px; }, get y() { return py; } });
const helpers = createHelpers({ W, H, DT, X, Y, VX, VY, R, max: MAXN, count: () => N, CS, COLS, ROWS, cellStart, cellItems, col, machine: MACHINE, puddleField, player: me,
  plants(visit) { for (let j = 0; j < NP; j++) { const pr = PLANTS[PK[j]].radius; if (pr) visit(PX[j], PY[j], pr * (0.4 + 0.6 * PG[j])); } } });
export const helperCount = () => helpers.n, helperBanked = () => helpers.banked;     // burrows here; pieces a hedgehog had its nose to and the collector has

// ───────────── One fixed step ─────────────
export function step(stepsLeft) {
  if (TOWER) { pulsePush(); pulseAge += DT; holeAge += DT; }
  yawSim += (yaw - yawSim) / stepsLeft;
  fx = Math.cos(yawSim); fy = Math.sin(yawSim);

  // The jetpack: up while the key is held and there is fuel, fading out below the ceiling; down again without it.
  const jetKey = !!(keys.ShiftLeft || keys.ShiftRight || jetHeld);
  if (!jetKey) jetDry = false; else if (fuel <= 0) jetDry = true;     // an empty tank wants the key let go before it lights again
  thrusting = !INDOOR && !!lvl.jet && jetKey && !jetDry && fuel > 0;
  if (thrusting) {
    fuel = Math.max(0, fuel - DT);
    const want = JET.climb * stat.jetMul * Math.min(1, Math.max(0, (JET.ceiling - pz) / JET.soft));
    pvz += Math.max(-JET.accel * DT, Math.min(JET.accel * DT, want - pvz));
  } else if (pz > 0) pvz = Math.max(-JET.fall, pvz - JET.gravity * DT);
  else if (lvl.jet && fuel < stat.jetFuel) fuel = Math.min(stat.jetFuel, fuel + JET.refill * DT);
  if (pz > 0 || pvz > 0) {
    pz += pvz * DT;
    if (pz <= 0) { if (pvz < -JET.hard) landings++; pz = 0; pvz = 0; } else if (pz > JET.ceiling) { pz = JET.ceiling; pvz = 0; }
  }
  const aloft = pz > JET.tools;
  if (aloft) { acting = false; wasHeld = false; firing = false; ghostKind = -1; } else acting = trigger;

  let mf = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0), ms = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
  if (mf || ms) {
    const l = Math.hypot(mf, ms), sp = (pz > 0 ? stat.walk * JET.speed * stat.jetMul : stat.walk / (1 + load / stat.loadK)) * (1 - VACUUM.slow * Math.min(1, pack.length / stat.vacCap)) * DT / l;
    px += (fx * mf + fy * ms) * sp; py += (fy * mf - fx * ms) * sp;
  }
  px = Math.min(W - PLAYER_R, Math.max(PLAYER_R, px)); py = Math.min(H - PLAYER_R, Math.max(PLAYER_R, py));
  if (pz < JET.low && !gone()) {                           // don't walk into the collector's hole
    const dx = px - col.x, dy = py - col.y, d = Math.hypot(dx, dy), m = col.intakeR + PLAYER_R;
    if (d < m) { if (d > 1e-3) { px = col.x + dx / d * m; py = col.y + dy / d * m; } else px = col.x - m; }
  }
  if (!gone()) {                                           // …or through its machine
    const m = MACHINE.r + PLAYER_R * 0.6, dx = px - MACHINE.x, dy = py - MACHINE.y, d2 = dx * dx + dy * dy;
    if (d2 < m * m && d2 > 1e-6) { const d = Math.sqrt(d2); px = MACHINE.x + dx / d * m; py = MACHINE.y + dy / d * m; }
  }
  for (let j = 0; j < NP; j++) {                            // …or through a trunk
    const pr = PLANTS[PK[j]].radius; if (!pr || PK[j] === 1 && pz > JET.bush) continue;      // a bush can be flown over, a tree cannot
    const m = pr * (0.4 + 0.6 * PG[j]) + PLAYER_R * 0.6, dx = px - PX[j], dy = py - PY[j], d2 = dx * dx + dy * dy;
    if (d2 < m * m && d2 > 1e-6) { const d = Math.sqrt(d2); px = PX[j] + dx / d * m; py = PY[j] + dy / d * m; }
  }
  if (pz < JET.low) for (let j = 0; j < helpers.n; j++) {   // …or over a burrow
    const m = HELP.mound + PLAYER_R * 0.6, dx = px - helpers.view.burrowX[j], dy = py - helpers.view.burrowY[j], d2 = dx * dx + dy * dy;
    if (d2 < m * m && d2 > 1e-6) { const d = Math.sqrt(d2); px += dx / d * (m - d); py += dy / d * (m - d); }
  }

  for (let j = 0; j < NPOT; j++) {                          // …or a plant pot
    if (!potThere(j)) continue;
    const m = POT.radius + PLAYER_R * 0.6, dx = px - POX[j], dy = py - POY[j], d2 = dx * dx + dy * dy;
    if (d2 < m * m && d2 > 1e-6) { const d = Math.sqrt(d2); px = POX[j] + dx / d * m; py = POY[j] + dy / d * m; }
  }
  if (INDOOR && wallOut(px, py, PLAYER_R)) { px = wox; py = woy; }        // …or a wall
  if (!Number.isFinite(px) || !Number.isFinite(py)) { px = ppx; py = ppy; }      // whatever went wrong, the player stays put

  // Broom: carried in the air; hold to put it down and push; let go to flick it forward, then it lifts again.
  let kick = 1;
  if (tool === BROOM) {
    if (strokeT < 0) {
      thrust = 0;
      if (acting) { broomDown = true; wasHeld = true; }
      else if (wasHeld) { wasHeld = false; strokeT = 0; }
      else broomDown = false;
    }
    if (strokeT >= 0) {
      strokeT += DT; kick = stat.flickKick;
      if (strokeT < STROKE_OUT) { const u = strokeT / STROKE_OUT; thrust = stat.flickLen * u * (2 - u); broomDown = true; }
      else if (strokeT < STROKE_OUT + STROKE_BACK) { const u = (strokeT - STROKE_OUT) / STROKE_BACK; thrust = stat.flickLen * (1 - u * u * (3 - 2 * u)); broomDown = false; }
      else { strokeT = -1; thrust = 0; broomDown = false; }
    }
  } else { strokeT = -1; thrust = 0; broomDown = false; wasHeld = false; }
  let headAt = BROOM_REACH + thrust, halfA = broomHalf, halfB = broomHalf;
  reachCut = 0;
  if (broomDown) { const cut = rayWalls(px, py, fx, fy, headAt, BROOM_R + 1); reachCut = cut - headAt; headAt = cut; }       // a wall in the way: the head stops in front of it,
  const hx = px + fx * headAt, hy = py + fy * headAt;
  if (INDOOR && broomDown) { halfA = rayWalls(hx, hy, -fy, fx, broomHalf, BROOM_R + 1); halfB = rayWalls(hx, hy, fy, -fx, broomHalf, BROOM_R + 1); }      // and its ends do not reach into one

  // The gust: on while its key is held and there is air in its charge. One that ran out, or was asked for with too little air, wants
  // the key let go before it blows again. Its fan begins on the floor a step ahead and does not go through walls.
  if (TOWER) {
    const key = !!lvl.gust && !carried && !!(keys.KeyQ || gustHeld);
    if (!key) gustDry = false;
    if (gusting) { if (!key || gustLeft <= 0) { gusting = false; if (key) { gustDry = true; gustDries++; } } }
    else if (key && !gustDry) { if (gustLeft >= GUST.least) { gusting = true; gustCount++; gPass.fill(1); } else { gustDry = true; gustRefused++; } }
    if (gusting) gustLeft = Math.max(0, gustLeft - DT); else if (gustLeft < stat.gustTime) gustLeft = Math.min(stat.gustTime, gustLeft + stat.gustTime / stat.gustT * DT);
  }
  const gust = gusting, gx0 = px + fx * GUST.nozzle, gy0 = py + fy * GUST.nozzle, gR = stat.gustR, gV = stat.gustV, gGrip = GUST.grip * DT, gFar = (1 - GUST.far) / gR;
  if (gust) gustLen = Math.max(0, rayWalls(px, py, fx, fy, GUST.nozzle + gR, 0) - GUST.nozzle);
  let inGust = 0;

  const blow = tool === BLOWER && acting;
  const nx0 = px + fx * NOZZLE, ny0 = py + fy * NOZZLE;
  const blowMul = blow ? Math.min(1, BLOW_CAP / Math.max(1, blowCount)) * stat.blowForce * DT : 0;
  if (tool !== VAC) firing = false; else if (firing) fire();
  const vac = tool === VAC && acting && !firing && !packFull();
  const vx0 = Math.min(W - 8, Math.max(8, px + fx * VACUUM.nozzle)), vy0 = Math.min(H - 8, Math.max(8, py + fy * VACUUM.nozzle));
  const vacR = stat.vacRange, vacR2 = vacR * vacR, vacNear2 = VACUUM.near * VACUUM.near;
  const vacMul = vac ? Math.min(1, VACUUM.share / Math.max(1, inVac)) * stat.vacForce * DT / Math.pow(3, VACUUM.heavy - 1) : 0;
  const blowR = stat.blowRange, R2 = blowR * blowR;
  const wash = thrusting && pz < JET.wash.height, washR = JET.wash.radius + pz * JET.wash.spread, washR2 = washR * washR, washMul = wash ? JET.wash.force * (1 - pz / JET.wash.height) * DT : 0;
  const cX = col.x, cY = col.y, sR = col.suctionR, sR2 = sR * sR, iR = col.intakeR;
  const suckMul = Math.min(1, col.capacity / Math.max(1, suckCount)) * col.strength * DT;
  const maxS2 = MAX_SPEED * MAX_SPEED;
  let moving = 0, inCone = 0, inSuck = 0, inPull = 0;
  const loadR2 = (broomHalf + 70) * (broomHalf + 70), ventR = stat.ventReach;
  const hOpen = TOWER ? holeOpen(holeAge) : 0, hReach = holeR * HOLE.reach, hReach2 = hReach * hReach, hPull = HOLE.pull * hOpen * DT, hFar = (1 - HOLE.far) / (hReach - holeR);

  for (let i = 0; i < N; i++) {
    let vx = VX[i], vy = VY[i], sucked = false;
    OX[i] = X[i]; OY[i] = Y[i];                             // where the step found it: see walls()
    const im = IM[i] < 3 ? IM[i] : 3;                       // very light pieces don't get silly accelerations
    if (blow) {
      const bx = X[i] - nx0, by = Y[i] - ny0, d2 = bx * bx + by * by;
      if (d2 < R2 && d2 > 4) {
        const d = Math.sqrt(d2), c = (bx * fx + by * fy) / d;
        if (c > BLOW_COS) {
          const a = (c - BLOW_COS) / (1 - BLOW_COS), fall = 1 - d / blowR;
          const f = blowMul * fall * a * (2 - a) * im * im * im / 9 * (0.75 + 0.5 * rnd());     // im cubed: heavy pieces catch little wind
          const side = (rnd() * 2 - 1) * BLOW_SWIRL, ahead = 1 - BLOW_SPREAD;
          vx += (fx * ahead + bx / d * BLOW_SPREAD - fy * side) * f; vy += (fy * ahead + by / d * BLOW_SPREAD + fx * side) * f;
          inCone++;
        }
      }
    }
    if (gust) {                                             // the gust: what lies in the fan takes up the speed of the air there, and no more
      const bx = X[i] - gx0, by = Y[i] - gy0, s = bx * fx + by * fy;
      if (s > -R[i] && s < gR) {
        const along = s > 0 ? s : 0, q = (by * fx - bx * fy) / (GUST.mouth + along * GUST_TAN + R[i] * 0.5);      // -1 at the fan's right side … 1 at its left
        if (q > -1 && q < 1) {
          const ex = X[i] - px, ey = Y[i] - py, ed = Math.sqrt(ex * ex + ey * ey);
          if (!INDOOR || ed < 1 || rayWalls(px, py, ex / ed, ey / ed, ed, 0) >= ed - 1) {      // not through walls
            const lean = GUST.spread * q + GUST.flutter * (rnd() * 2 - 1), l = 1 / Math.sqrt(1 + lean * lean), dx = (fx - fy * lean) * l, dy = (fy + fx * lean) * l;
            // what stands nearer the hand has taken some of the wind already; this piece takes its share from what lies behind it
            const b = Math.min(GBINS - 1, (along / GUST.bin) | 0), lane = (q + 1) * 0.5 * GUST.lanes, wide = R[i] * GUST.lanes / (2 * (GUST.mouth + along * GUST_TAN));      // its middle and half its width, in lanes
            const w = gV * (1 - gFar * along) * (1 - (1 - GUST.edge) * q * q) * gPass[Math.min(GUST.lanes - 1, lane | 0) * GBINS + b], u = vx * dx + vy * dy;
            for (let k = Math.max(0, Math.floor(lane - wide)), e = Math.min(GUST.lanes - 1, Math.floor(lane + wide)); k <= e; k++) gBlock[k * GBINS + b] += Math.min(k + 1, lane + wide) - Math.max(k, lane - wide);
            if (u < w) { const dv = (w - u) * Math.min(1, gGrip * Math.sqrt(im)); vx += dx * dv; vy += dy * dv; }      // light pieces are quicker off the mark
            inGust++;
          }
        }
      }
    }
    if (wash) {                                             // the jets: away from under the feet
      const bx = X[i] - px, by = Y[i] - py, d2 = bx * bx + by * by;
      if (d2 < washR2 && d2 > 1) { const d = Math.sqrt(d2), f = washMul * (1 - d / washR) * im / d; vx += bx * f; vy += by * f; }
    }
    if (vac) {                                              // everything in the cone towards the nozzle, heavy pieces slowly
      const bx = vx0 - X[i], by = vy0 - Y[i], d2 = bx * bx + by * by;
      if (d2 < vacR2 && d2 > 1) {
        const d = Math.sqrt(d2);
        if (d2 < vacNear2 || -(bx * fx + by * fy) > VAC_COS * d) { const f = vacMul * (1 - d / vacR) * Math.pow(im, VACUUM.heavy) / d; vx += bx * f; vy += by * f; inPull++; }
      }
    }
    {                                                       // collector suction, with a little swirl
      const sx = cX - X[i], sy = cY - Y[i], d2 = sx * sx + sy * sy;
      if (!gone() && d2 < sR2 && d2 > 1 && (!INDOOR || building.zoneAt(X[i], Y[i]) === colZone)) {      // indoors it does not pull through walls: only what is in its own room
        const d = Math.sqrt(d2), fall = 1 - d / sR;
        const f = suckMul * fall * fall * im * (d < iR ? d / iR : 1) / d;
        vx += (sx - sy * 0.3) * f; vy += (sy + sx * 0.3) * f;
        inSuck++; sucked = true;
      }
    }
    for (let k = 0; k < NS; k++) {                          // open chutes: towards a point just inside the wall
      if (!slitOpen[k]) continue;
      let ax = SLX[k], ay = SLY[k]; const more = SLF[k];
      if (more > 0) { const u = Math.max(-more, Math.min(more, (Y[i] - ay) * SLNX[k] - (X[i] - ax) * SLNY[k])); ax -= SLNY[k] * u; ay += SLNX[k] * u; }      // a widened one: the nearest such point of the stretch added to it, so it pulls along a front as much wider as its opening
      const sx = ax - SLNX[k] * 12 - X[i], sy = ay - SLNY[k] * 12 - Y[i], d2 = sx * sx + sy * sy;
      if (d2 < ventR * ventR && building.zoneAt(X[i], Y[i]) === SLITS[k].zone) { const d = Math.sqrt(d2), fall = 1 - d / ventR, f = SLIT.strength * DT * fall * (2 - fall) * im / d; vx += sx * f; vy += sy * f; sucked = true; }
    }
    if (hOpen > 0) {                                        // the black hole: towards it and round it, every piece alike
      const sx = holeX - X[i], sy = holeY - Y[i], d2 = sx * sx + sy * sy;
      if (d2 < hReach2 && d2 > 1) {
        const d = Math.sqrt(d2);
        if (rayWalls(holeX, holeY, -sx / d, -sy / d, d, 0) >= d - 1) {      // not through walls
          const f = hPull * (1 - hFar * Math.max(0, d - holeR)) / d; vx += (sx - sy * HOLE.swirl) * f; vy += (sy + sx * HOLE.swirl) * f; sucked = true;
        }
      }
    }
    {                                                       // the skirt: a hair of a slope away from every wall, so nothing rests hard against one
      const r = R[i], x = X[i], y = Y[i]; let gx = 0, gy = 0, g;
      if ((g = x - r) < SKIRT) gx += 1 - g / SKIRT; else if ((g = W - r - x) < SKIRT) gx -= 1 - g / SKIRT;
      if ((g = y - r) < SKIRT) gy += 1 - g / SKIRT; else if ((g = H - r - y) < SKIRT) gy -= 1 - g / SKIRT;
      if (INDOOR) {
        const m = r + SKIRT;
        for (let k = 0; k < NW * 4; k += 4) {
          const x0 = WR[k], y0 = WR[k + 1], x1 = WR[k + 2], y1 = WR[k + 3];
          if (x <= x0 - m || x >= x1 + m || y <= y0 - m || y >= y1 + m) continue;
          const ex = x - (x < x0 ? x0 : x > x1 ? x1 : x), ey = y - (y < y0 ? y0 : y > y1 ? y1 : y), d = Math.sqrt(ex * ex + ey * ey);
          if (d > 1e-4 && d < m) { const f = (1 - (d - r) / SKIRT) / d; gx += ex * f; gy += ey * f; }
        }
        if (CORE) { const ex = x - CORE.x, ey = y - CORE.y, d = Math.sqrt(ex * ex + ey * ey), gap = d - CORE.r - r; if (gap < SKIRT && d > 1e-4) { const f = (1 - gap / SKIRT) / d; gx += ex * f; gy += ey * f; } }
      }
      if (gx || gy) { const l = Math.hypot(gx, gy), f = SKIRT_PUSH * DT * Math.min(1, l) / l; vx += gx * f; vy += gy * f; }
    }
    const s2 = vx * vx + vy * vy;
    if (s2 > 0) {
      let s = Math.sqrt(s2);
      if (s2 > maxS2) { vx *= MAX_SPEED / s; vy *= MAX_SPEED / s; s = MAX_SPEED; }
      const ns = s * DRAG_MUL[TY[i]] - FRICTION * DT;
      if (ns <= 0) { vx = 0; vy = 0; }
      else { const m = ns / s; vx *= m; vy *= m; X[i] += vx * DT; Y[i] += vy * DT; }
      // the collector's pull doesn't count as broom load
      if (s2 > 900 && !sucked) { const bx = X[i] - hx, by = Y[i] - hy; if (bx * bx + by * by < loadR2) moving++; }
    }
    VX[i] = vx; VY[i] = vy;
  }
  blowCount = inCone; suckCount = inSuck; inVac = inPull; gustHit = inGust;
  if (gust) for (let l = 0; l < GUST.lanes; l++) { let pass = 1; for (let b = 0, k = l * GBINS; b < GBINS; b++, k++) { gPass[k] = pass; if (gBlock[k]) { pass *= Math.pow(GUST.shade, gBlock[k]); gBlock[k] = 0; } } }
  load += ((broomDown ? moving : 0) - load) * 0.08;

  buildGrid();
  solve(ITER);
  trunks();
  walls(true);

  // feet step over litter: only the broom moves it
  ppx = px; ppy = py;

  if (broomDown) {
    const ax1 = hx - fy * halfA, ay1 = hy + fx * halfA, bx1 = hx + fy * halfB, by1 = hy - fx * halfB;
    if (!broomPrevValid) { pax = ax1; pay = ay1; pbx = bx1; pby = by1; broomPrevValid = true; }
    sweep(pax, pay, pbx, pby, ax1, ay1, bx1, by1, BROOM_R, kick);
    pax = ax1; pay = ay1; pbx = bx1; pby = by1;
  } else broomPrevValid = false;
  helpers.step();
  walls(true);
  if (vac) swallow(vx0, vy0);
}

// ───────────── The vacuum pack: in at the nozzle, out of the nozzle ─────────────
const mouthX = () => px + fx * VACUUM.mouth.fwd + fy * VACUUM.mouth.right, mouthY = () => py + fy * VACUUM.mouth.fwd - fx * VACUUM.mouth.right;
function take(i) {                         // piece i leaves the ground, and is not binned
  const l = --N;
  X[i] = X[l]; Y[i] = Y[l]; VX[i] = VX[l]; VY[i] = VY[l]; R[i] = R[l]; IM[i] = IM[l]; SH[i] = SH[l]; TY[i] = TY[l]; helpers.replaced(i, l, false);
}
function aloft(kind, x, y, z, vx, vy, vz, r, sh) {
  if (NA >= MAXA) return false;
  AX[NA] = x; AY[NA] = y; AZ[NA] = z; AVX[NA] = vx; AVY[NA] = vy; AVZ[NA] = vz; AR[NA] = r; ASH[NA] = sh; AK[NA] = kind; AAGE[NA] = 0; NA++; return true;
}
function swallow(x, y) {
  if ((gulpWait -= DT) > 0) return;
  gulpWait = 0; let best = -1, near = 1e9;
  for (let i = 0; i < N; i++) { const dx = X[i] - x, dy = Y[i] - y, d = Math.sqrt(dx * dx + dy * dy) - R[i]; if (d < VACUUM.gulp && d < near) { near = d; best = i; } }
  if (best < 0) return;
  pack.push(TY[best]); aloft(GULP, X[best], Y[best], R[best], X[best], Y[best], R[best], R[best], SH[best]); take(best);
  gulpWait = 1 / VACUUM.rate; gulps++; changes++;
}
function fire() {
  if ((shotWait -= DT) > 0) return;
  shotWait = 0; if (!pack.length) { firing = false; return; }
  const t = pack[pack.length - 1], T = TYPES[t], r = T.rMin + rnd() * (T.rMax - T.rMin), a = yawSim + (rnd() + rnd() - 1) * 2 * VACUUM.spread, v = VACUUM.speed * (0.95 + 0.1 * rnd());
  if (!aloft(SHOT, mouthX(), mouthY(), VACUUM.mouth.z, Math.cos(a) * v, Math.sin(a) * v, VACUUM.up * (0.9 + 0.2 * rnd()), r, t + rnd() * 0.98)) return;
  pack.pop(); shotWait = 1 / VACUUM.shots; shots++; changes++;
}
function rebound(k, x, y, r) {             // a shot against something that stands there
  const dx = AX[k] - x, dy = AY[k] - y, m = r + AR[k], d2 = dx * dx + dy * dy; if (d2 >= m * m) return;
  const d = Math.sqrt(d2) || 1, nx = dx / d, ny = dy / d, vn = AVX[k] * nx + AVY[k] * ny; AX[k] = x + nx * m; AY[k] = y + ny * m;
  if (vn < 0) { AVX[k] -= (1 + WALL_REST) * vn * nx; AVY[k] -= (1 + WALL_REST) * vn * ny; }
}
function updateAloft(dt) {
  for (let k = NA - 1; k >= 0; k--) {
    AAGE[k] += dt; let done = false;
    if (AK[k] === GULP) {                  // from where it lay (kept in AV) to the nozzle, wherever that is now
      const u = Math.min(1, AAGE[k] / VACUUM.rise), e = u * u; done = u >= 1;
      AX[k] = AVX[k] + (mouthX() - AVX[k]) * e; AY[k] = AVY[k] + (mouthY() - AVY[k]) * e; AZ[k] = AVZ[k] + (VACUUM.mouth.z - AVZ[k]) * e;
    } else {
      const keep = Math.exp(-VACUUM.drag * dt), r = AR[k]; AVX[k] *= keep; AVY[k] *= keep; AVZ[k] -= VACUUM.fall * dt;
      AX[k] += AVX[k] * dt; AY[k] += AVY[k] * dt; AZ[k] = Math.max(r, AZ[k] + AVZ[k] * dt);
      if (AX[k] < r || AX[k] > W - r) { AX[k] = Math.min(W - r, Math.max(r, AX[k])); AVX[k] *= -WALL_REST; }
      if (AY[k] < r || AY[k] > H - r) { AY[k] = Math.min(H - r, Math.max(r, AY[k])); AVY[k] *= -WALL_REST; }
      if (!gone()) rebound(k, MACHINE.x, MACHINE.y, MACHINE.r);
      if (INDOOR && wallOut(AX[k], AY[k], r, true)) {
        const dx = wox - AX[k], dy = woy - AY[k], d = Math.hypot(dx, dy); AX[k] = wox; AY[k] = woy;
        if (d > 1e-6) { const vn = (AVX[k] * dx + AVY[k] * dy) / d; if (vn < 0) { AVX[k] -= (1 + WALL_REST) * vn * dx / d; AVY[k] -= (1 + WALL_REST) * vn * dy / d; } }
      }
      for (let j = 0; j < NP; j++) { const pr = PLANTS[PK[j]].radius; if (pr) rebound(k, PX[j], PY[j], pr * (0.4 + 0.6 * PG[j])); }
      if (AZ[k] < 26) for (let j = 0; j < helpers.n; j++) rebound(k, helpers.view.burrowX[j], helpers.view.burrowY[j], HELP.mound);
      if (AZ[k] <= r && N < MAXN) {        // down: litter like any other
        const t = ASH[k] | 0, T = TYPES[t]; X[N] = AX[k]; Y[N] = AY[k]; VX[N] = AVX[k] * VACUUM.land; VY[N] = AVY[k] * VACUUM.land; R[N] = r; IM[N] = 1 / (T.mass * r * r / MASS_AT); TY[N] = t; SH[N] = ASH[k]; N++; done = true;
      }
    }
    if (done) { const l = --NA; for (const a of [AX, AY, AZ, AVX, AVY, AVZ, AR, ASH, AK, AAGE]) a[k] = a[l]; }
  }
}
const aloftShots = () => { let n = 0; for (let k = 0; k < NA; k++) if (AK[k] === SHOT) n++; return n; };
function packed() {                        // by type, with what is in the air on its way out
  const n = TYPES.map(() => 0); for (const t of pack) n[t]++; for (let k = 0; k < NA; k++) if (AK[k] === SHOT) n[ASH[k] | 0]++; return n;
}
function emptyPack() { pack.length = 0; NA = 0; firing = false; inVac = 0; gulpWait = shotWait = 0; }
export function setFiring(on) { firing = !!on && tool === VAC && pack.length > 0; return firing; }     // empties the pack, piece by piece, until it is told to stop
export const toggleFiring = () => setFiring(!firing);

function bank(t) { const T = TYPES[t], c = TOWER ? 1 : T.coin; if (T.rare) uranium += c; else if (T.organic) organic += c; else scrap += c; restoration = Math.min(GOAL, restoration + 1); changes++; }

// The collector swallows what reaches its hole, up to its throughput; the rest queues at the rim.
export function collect(dt) {
  tokens = Math.min(Math.max(1, col.throughput * 0.2), tokens + col.throughput * dt);
  const iR = col.intakeR, iR2 = iR * iR;
  for (let i = gone() ? -1 : N - 1; i >= 0; i--) {
    const dx = X[i] - col.x, dy = Y[i] - col.y, d2 = dx * dx + dy * dy;
    if (d2 >= iR2) continue;
    const d = Math.sqrt(d2) || 1;
    if (tokens < 1) {                                       // jammed: hold it at the rim
      X[i] = col.x + dx / d * iR; Y[i] = col.y + dy / d * iR;
      const vn = (VX[i] * dx + VY[i] * dy) / d;
      if (vn < 0) { VX[i] -= vn * dx / d; VY[i] -= vn * dy / d; }
      VX[i] *= 0.6; VY[i] *= 0.6;                           // settle the queue
      continue;
    }
    tokens--; bank(TY[i]); if (INDOOR) { sweptZone = colZone; sweptCount++; }
    if (NF < MAXF) {
      FX[NF] = X[i]; FY[NF] = Y[i]; FZ[NF] = R[i];
      FVX[NF] = VX[i] * 0.3 - dx / d * 110; FVY[NF] = VY[i] * 0.3 - dy / d * 110; FVZ[NF] = 0;
      FR[NF] = R[i]; FSH[NF] = SH[i]; FK[NF] = 0; NF++;
    }
    const l = --N;
    X[i] = X[l]; Y[i] = Y[l]; VX[i] = VX[l]; VY[i] = VY[l];
    R[i] = R[l]; IM[i] = IM[l]; SH[i] = SH[l]; TY[i] = TY[l]; helpers.replaced(i, l, true);
    binned++; lamp = 1;
  }
  for (let k = 0; k < NS; k++) {                            // chutes swallow what is pressed into them, as fast as it comes
    if (!slitOpen[k]) continue;
    const nx = SLNX[k], ny = SLNY[k];
    for (let i = N - 1; i >= 0; i--) {
      const dx = X[i] - SLX[k], dy = Y[i] - SLY[k], out = dx * nx + dy * ny;
      if (out > R[i] + 2.5 || Math.abs(dx * ny - dy * nx) > SLH[k]) continue;
      bank(TY[i]); sweptZone = SLITS[k].zone; sweptCount++; const l = --N;
      X[i] = X[l]; Y[i] = Y[l]; VX[i] = VX[l]; VY[i] = VY[l]; R[i] = R[l]; IM[i] = IM[l]; SH[i] = SH[l]; TY[i] = TY[l]; helpers.replaced(i, l, true);
      binned++; slitIn++; slitLamp[k] = 1;
    }
  }
  const hr = TOWER && holeTakes() ? holeRim() : 0;      // the black hole swallows what has come over its rim
  if (hr > 0) for (let i = N - 1; i >= 0; i--) {
    const dx = X[i] - holeX, dy = Y[i] - holeY, d2 = dx * dx + dy * dy; if (d2 >= hr * hr) continue;
    bank(TY[i]); sweptZone = building.zoneAt(X[i], Y[i]); sweptCount++;
    if (NF < MAXF) {
      const d = Math.sqrt(d2), v = d > 1e-3 ? -(VX[i] * dx + VY[i] * dy) / d : 0;      // how fast it was coming in
      FX[NF] = X[i]; FY[NF] = Y[i]; FZ[NF] = R[i]; FVX[NF] = d; FVY[NF] = Math.atan2(dy, dx); FVZ[NF] = Math.min(HOLE.roll[1] * hr, Math.max(HOLE.roll[0] * hr, v)); FR[NF] = FR0[NF] = R[i]; FSH[NF] = SH[i]; FK[NF] = 1; NF++;
    }
    const l = --N;
    X[i] = X[l]; Y[i] = Y[l]; VX[i] = VX[l]; VY[i] = VY[l]; R[i] = R[l]; IM[i] = IM[l]; SH[i] = SH[l]; TY[i] = TY[l]; helpers.replaced(i, l, true);
    binned++; holeIn++; holeTotal++;
  }
  if (INDOOR) countRooms();
}

export function updateFalling(dt) {
  updateAloft(dt);
  const hr = holeRim(), least = HOLE.throat * hr * 2;
  for (let i = NF - 1; i >= 0; i--) {
    let gone = false;
    if (FK[i]) {                           // down the black hole's funnel: in, faster and faster, and round it the way the litter outside goes round
      const k = hr > 0 ? Math.max(HOLE.throat, Math.min(1, FVX[i] / hr)) : 1;      // how far out it is, as a share of the rim
      FVZ[i] += HOLE.gain * hr / k * dt; FVY[i] -= HOLE.spin * Math.min(HOLE.spinMost, 1 / (k * Math.sqrt(k))) * dt;
      const d = FVX[i] = Math.max(0, Math.min(hr, FVX[i]) - FVZ[i] * dt), r = FR[i] = Math.min(FR0[i], FR[i], HOLE.fit * d);
      const e = Math.min(1, (hr - d) / (0.15 * hr + 1e-6)), dd = Math.max(d, HOLE.throat * hr), m = HOLE.well * hr * hr / (dd * dd) * e * e * (3 - 2 * e), q = 1 / Math.sqrt(1 + m * m);      // the funnel's slope where it touches, eased in at the rim; it stands off the funnel along the normal there
      const dc = d - r * m * q, a = FVY[i];
      FX[i] = holeX + Math.cos(a) * dc; FY[i] = holeY + Math.sin(a) * dc; FZ[i] = Math.min(FZ[i], wellZ(d, hr) + r * q);      // never up again, whatever the rim does as it closes
      gone = hr <= 0 || d <= least || r < 0.6;
    } else {
      FVZ[i] -= 980 * dt;
      FX[i] += FVX[i] * dt; FY[i] += FVY[i] * dt; FZ[i] += FVZ[i] * dt;
      const dx = FX[i] - col.x, dy = FY[i] - col.y, d = Math.hypot(dx, dy), m = Math.max(0, col.intakeR - FR[i]);
      if (d > m) { FX[i] = col.x + dx / d * m; FY[i] = col.y + dy / d * m; }
      gone = FZ[i] < -PIT_DEPTH + 12;
    }
    if (gone) {
      const l = --NF;
      FX[i] = FX[l]; FY[i] = FY[l]; FZ[i] = FZ[l]; FVX[i] = FVX[l]; FVY[i] = FVY[l]; FVZ[i] = FVZ[l]; FR[i] = FR[l]; FSH[i] = FSH[l]; FK[i] = FK[l]; FR0[i] = FR0[l];
    }
  }
}

// Ground regrows wherever there has been no litter nearby for a while.
export function updateGround(dt) {
  rooted.fill(0);                                           // ground held green by the roots of what was planted
  for (let j = 0; j < NP; j++) {
    const rr = PLANTS[PK[j]].greenR * (0.3 + 0.7 * PG[j]), x0 = Math.max(0, ((PX[j] - rr) / GC) | 0), x1 = Math.min(GW - 1, ((PX[j] + rr) / GC) | 0);
    for (let y = Math.max(0, ((PY[j] - rr) / GC) | 0), y1 = Math.min(GH - 1, ((PY[j] + rr) / GC) | 0); y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const dx = (x + 0.5) * GC - PX[j], dy = (y + 0.5) * GC - PY[j]; if (dx * dx + dy * dy < rr * rr) rooted[y * GW + x] = 1;
    }
  }
  dirty.fill(0);
  for (let i = 0; i < N; i++) {
    let gx = (X[i] / GC) | 0, gy = (Y[i] / GC) | 0;
    if (gx >= GW) gx = GW - 1; if (gy >= GH) gy = GH - 1;
    dirty[gy * GW + gx] = 1;
  }
  for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {     // spread "dirty" two cells sideways…
    let v = 0;
    for (let k = Math.max(0, x - 2), e = Math.min(GW - 1, x + 2); k <= e; k++) v |= dirty[y * GW + k];
    dtmp[y * GW + x] = v;
  }
  const up = GROW * dt, down = WILT * dt;
  for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {     // …and two cells up and down
    let v = 0;
    for (let k = Math.max(0, y - 2), e = Math.min(GH - 1, y + 2); k <= e; k++) v |= dtmp[k * GW + x];
    const c = y * GW + x;
    const g = rooted[c] ? Math.min(1, green[c] + 2 * up) : v ? Math.max(0, green[c] - down) : Math.min(1, green[c] + up);
    green[c] = g; greenPix[c] = g * 255;
  }
  prog += (restoration / GOAL - prog) * Math.min(1, dt * 2);
}

// ───────────── Shopping and rounds ─────────────
function purchase(u, forOrganic = false) {
  if (TOWER && lvl[u.id] >= MAX_LEVEL) return false;
  const c = cost(u); if ((forOrganic ? organic : scrap) < c) return false;
  if (forOrganic) organic -= c; else scrap -= c; lvl[u.id]++; changes++; applyStats(); return true;
}
const TOWER_SOLD = ['width', 'cap', 'flick', ...(TOWER >= 2 ? ['walk'] : [])];      // of the usual upgrades the pyramid sells the broom's, and boots from the second floor down
export const tankShop = () => (TOWER ? TANK_ITEMS : []);
export function buyTank(id) { const u = tankShop().find(b => b.id === id); return u ? purchase(u) : false; }
const sold = u => !TOWER || TOWER_SOLD.includes(u.id);
export function buy(i) { const u = UPGRADES[i]; return u && sold(u) ? purchase(u) : false; }
// Everything that can be bought right now, by what it belongs to: [{ id, name, items: [{ id, name, what, tag, cost, currency, can,
// key (index into UPGRADES, or -1) }], notes: [{ name, what, on }] }]. A note is something earned, not bought.
export function catalogue() {
  const item = (u, currency = 'scrap') => ({ id: u.id, name: u.name, what: u.what, tag: u.max ? 'new' : 'Lv ' + (lvl[u.id] + 1), cost: cost(u), currency, can: (currency === 'scrap' ? scrap : organic) >= cost(u), key: UPGRADES.indexOf(u) });
  const up = id => item(UPGRADES.find(u => u.id === id)), all = list => list.map(u => item(u));
  if (TOWER) return [
    { id: 'broom', name: 'Broom', items: ['width', 'cap', 'flick'].map(up), notes: [] },
    { id: 'tank', name: 'Oxygen', items: all(tankShop()), notes: [] },
    ...(NOCOL ? [] : [{ id: 'collector', name: 'Collector', items: [], notes: [{ name: 'Carry the collector', what: canMove() ? 'E beside it picks it up, E again sets it down' : 'yours once the top floor is clean', on: canMove() }] }]),
    ...(TOWER >= 2 ? [{ id: 'walk', name: 'Walking', items: [up('walk')], notes: [] }] : []),
  ];
  return [
    { id: 'broom', name: 'Broom', items: ['width', 'cap', 'flick'].map(up), notes: [] },
    { id: 'collector', name: 'Collector', items: ['reach', 'rate'].map(up), notes: [] },
    { id: 'walk', name: 'Walking', items: [up('walk'), ...all(jetShop())], notes: [] },
    { id: 'blower', name: 'Leaf blower', items: all(blowerShop()), notes: [] },
    { id: 'vac', name: 'Vacuum pack', items: all(vacShop()), notes: [] },
    { id: 'helpers', name: 'Hedgehogs', items: helperShop().map(u => item(u, 'organic')), notes: [] },
  ].filter(g => g.items.length);
}
export function buyItem(id) {
  const i = UPGRADES.findIndex(u => u.id === id);
  return i >= 0 ? buy(i) : buyBlower(id) || buyVac(id) || buyJet(id) || buyHelper(id) || buyTank(id);
}
// What the shop has of the blower: nothing before the second level, then the tool, then its upgrades.
let blowerSold = false;
export function sellBlower(on) { blowerSold = on; }
export const blowerShop = () => (lvl.blower ? BLOWER_ITEMS.slice(1) : blowerSold ? BLOWER_ITEMS.slice(0, 1) : []);
export function buyBlower(id) { const u = blowerShop().find(b => b.id === id); return u ? purchase(u) : false; }
// What hedgehogs can learn, once there is one.
export const helperShop = () => (helpers.n ? HELPER_ITEMS : []);
export function buyHelper(id) { const u = helperShop().find(b => b.id === id); return u ? purchase(u, true) : false; }
// The vacuum pack: nothing before the third level, then the tool, then its upgrades.
let vacSold = false;
export function sellVac(on) { vacSold = on; }
export const vacShop = () => (lvl.vac ? VAC_ITEMS.slice(1) : vacSold ? VAC_ITEMS.slice(0, 1) : []);
export function buyVac(id) { const u = vacShop().find(b => b.id === id); return u ? purchase(u) : false; }
// The jetpack, the same way.
let jetSold = false, jetHeld = false, jetDry = false;
export function sellJet(on) { jetSold = on; }
export const jetShop = () => (INDOOR ? [] : lvl.jet ? JET_ITEMS.slice(1) : jetSold ? JET_ITEMS.slice(0, 1) : []);
export function buyJet(id) { const u = jetShop().find(b => b.id === id); if (!u || !purchase(u)) return false; if (id !== 'jetThrust') fuel = stat.jetFuel; return true; }
export function setThrust(on) { jetHeld = on; }           // for anything but the Shift keys, which step() reads itself
export const ownedTools = () => [BROOM, ...(lvl.blower ? [BLOWER] : []), ...(lvl.vac ? [VAC] : [])];
export function swapTool(by = 1) {       // broom → blower → vacuum → broom, of those that are owned
  const own = ownedTools(); if (own.length < 2) return false;
  acting = trigger = false; wasHeld = false; firing = false; tool = own[(Math.max(0, own.indexOf(tool)) + by + own.length) % own.length]; return true;
}
// Is the player at the gate, and may they go? → { to, open }, or null when they are not there. `back`: another level the same gate
// leads to, always open (in the middle of the chain).
export function atGate() {
  const dx = px - gate.x, dy = Math.max(0, Math.abs(py - gate.y) - gate.half);
  return dx * dx + dy * dy <= gate.near * gate.near ? { to: gate.to, open: !gate.sealed && (!gate.needsWon || won || restoration >= GOAL), ...(gate.back ? { back: gate.back } : {}) } : null;
}
// What a save holds of the game, and putting it back. Litter comes back as a new scatter of as many pieces as were left.
export function snapshot() {
  const plants = []; for (let i = 0; i < NP; i++) plants.push([+PX[i].toFixed(1), +PY[i].toFixed(1), PK[i], +PG[i].toFixed(3), PS[i]]);
  const burrows = []; for (let i = 0; i < helpers.n; i++) burrows.push([+helpers.view.burrowX[i].toFixed(1), +helpers.view.burrowY[i].toFixed(1)]);
  const rooms = INDOOR ? { rooms: Array.from(zleft), clean: Array.from(zclean), pots: TOWER ? [] : Array.from(POG, g => +g.toFixed(3)),
    ...(TOWER ? { col: [+col.x.toFixed(1), +col.y.toFixed(1), +col.yaw.toFixed(3)], poll: Array.from(poll, v => +v.toFixed(2)), tpots: tpots(), org: orgLeft(), rare: rareLeft(), slits: Array.from(slitOpen), lockers: Array.from(lockOpen), ivy: Array.from(ivy, g => +g.toFixed(3)) } : {}) } : {};
  return { scrap, organic, ...(TOWER ? { oxygen: +o2bank.toFixed(2), uranium, papers: papers.slice() } : {}), pack: packed(), lvl: { ...lvl }, place: { restoration, round, won: won || restoration >= GOAL, left: N, plants, burrows, ...rooms } };
}
function rareLeft() { const n = Array(NZ).fill(0); for (let i = 0; i < N; i++) if (TYPES[TY[i]].rare) n[building.zoneAt(X[i], Y[i])]++; return n; }
function orgLeft() { const n = Array(NZ).fill(0); for (let i = 0; i < N; i++) if (TYPES[TY[i]].organic) n[building.zoneAt(X[i], Y[i])]++; return n; }
function tpots() { const out = []; for (let i = 0; i < NPOT; i++) if (POG[i] >= 0) out.push([+POX[i].toFixed(1), +POY[i].toFixed(1), +POG[i].toFixed(3), +POS[i].toFixed(3)]); return out; }
export function restore({ scrap: s = 0, organic: o = 0, oxygen = 0, uranium: u = 0, papers: found = [], pack: held = [], lvl: levels = {}, place = null }) {
  restart(); scrap = s; organic = o; uranium = u; papers.push(...found.filter(id => LORE.some(e => e.id === id)));
  for (const k in lvl) lvl[k] = levels[k] || 0;
  if (lvl.blower) lvl.blower = 1; if (lvl.jet) lvl.jet = 1;
  if (lvl.vac) { lvl.vac = 1; TYPES.forEach((T, t) => { for (let k = held[t] || 0; k > 0; k--) pack.push(t); }); }
  applyStats(); fuel = stat.jetFuel; tank = stat.tank; o2bank = oxygen; gustLeft = stat.gustTime;
  if (!place) { spawn(); return; }       // again: the collector's reach has changed
  round = place.round; restoration = Math.min(GOAL, place.restoration); won = place.won; wonFor = won ? Infinity : 0;
  if (INDOOR) {
    (place.clean || []).forEach((c, z) => { if (c && z >= ROOM0 && z < NZ) { zclean[z] = 1; roomsDone++; } });
    if (TOWER && place.col) { const [x, y, a] = place.col; if (x > 0 && x < W && y > 0 && y < H) seat(x, y, a); }
    if (TOWER) {
      (place.slits || []).forEach((v, k) => { if (k < NS) slitOpen[k] = v ? 1 : 0; });
      (place.poll || []).forEach((v, z) => { if (z < NZ) poll[z] = Math.min(POLL0[z], Math.max(0, v)); });
      (place.lockers || []).forEach((v, k) => { if (k < lockOpen.length) lockOpen[k] = v ? 1 : 0; });
      (place.ivy || []).forEach((g, k) => { if (k < ivy.length) ivy[k] = g < 0 ? -1 : Math.min(1, g); });
      for (const [x, y, g, seed] of place.tpots || []) if (x > 0 && x < W && y > 0 && y < H) { const { i } = potSpot(x, y); if (i >= 0) { POG[i] = g; POS[i] = seed; potsPlanted++; } }
    } else (place.pots || []).forEach((g, i) => { if (i < NPOT && g >= 0) { POG[i] = Math.min(1, g); potsPlanted++; } });
    planted[0] = potsPlanted;
    spawnOrg = TOWER && Array.isArray(place.org) ? place.org : null; spawnRare = TOWER && Array.isArray(place.rare) ? place.rare : null; spawn(Array.isArray(place.rooms) && place.rooms.length === NZ ? place.rooms : null); spawnOrg = spawnRare = null; cleared = N === 0 && !pack.length;
    prog = restoration / GOAL; updatePlants(0); prog = restoration / GOAL; return;
  }
  for (const [x, y, k, g, seed] of place.plants) {
    if (NP >= MAXP || x < 0 || x > W || y < 0 || y > H) continue;
    PX[NP] = x; PY[NP] = y; PK[NP] = k; PG[NP] = g; PS[NP] = seed; NP++; planted[k]++;
  }
  for (const [i, [x, y]] of (place.burrows || []).entries()) if (x >= 0 && x <= W && y >= 0 && y <= H) helpers.add(x, y, 1 + i * 0.9);      // they come out one after the other
  spawn(place.left === null ? 0 : Math.max(1, place.left)); if (place.left === 0) { N = 0; cleared = !pack.length; }
  settleGround(); prog = restoration / GOAL; updatePlants(0);
}
export function restart() { helpers.clearAll(); emptyPack(); carried = false; seat(collector.x, collector.y, 0); zclean.fill(0); zair.fill(0); slitOpen.fill(0); openFirst(); slitLamp.fill(0); slitIn = 0; sweptCount = 0; deny.t = bought.t = 0; POG.fill(-1); potsPlanted = roomsDone = roomEvents = 0; lastRoom = ''; reachCut = 0; vacVis = fireVis = blowVis = jetVis = 0; pz = pvz = 0; thrusting = jetHeld = jetDry = trigger = acting = false; landings = 0; scrap = 0; organic = 0; uranium = 0; papers.length = 0; pulseWait = 0; holeWait = 0; holeAge = 1e9; holeIn = 0; restoration = 0; prog = 0; NP = 0; planted.fill(0); plantMsg = ''; green.fill(0); greenPix.fill(0); round = 1; won = false; wonFor = 0; ghostKind = -1; tool = BROOM; for (const k in lvl) lvl[k] = 0; applyStats(); fuel = stat.jetFuel; gusting = gustDry = gustHeld = false; gustVis = 0; gustLeft = stat.gustTime; resetAir(); spawn(); place(START.x, START.y, START.yaw); }
export function nextMess() { if (!cleared || INDOOR) return; round++; spawn(); changes++; }
export function checkCleared() { if (!cleared && N === 0 && NF === 0 && total > 0 && !pack.length && !aloftShots()) cleared = true; return cleared; }

// ───────────── Input ─────────────
export { keys };                                            // KeyboardEvent.code → held?
export function setTool(t) { tool = t; }
export function setActing(on, click = false) { if (on && click && clickAim()) return; if (on && NS && !carried && slitNear(true) >= 0 && openSlit(true)) return; trigger = on; if (pz <= JET.tools) acting = on; }
export function setLift(on) { liftHeld = on; }
export function letGo() { acting = trigger = false; jetHeld = false; gustHeld = false; firing = false; wasHeld = false; liftHeld = false; ghostKind = -1; }      // drop the tool without a flick, plant nothing
export function turn(dYaw, dPitch) { if (!Number.isFinite(dYaw) || !Number.isFinite(dPitch)) return; yaw += dYaw; pitch = Math.max(-1.45, Math.min(1.2, pitch + dPitch)); }

// ───────────── Eased values that only the picture uses; once per rendered frame ─────────────
export function easeVisuals() {
  lamp *= 0.92; for (let k = 0; k < NS; k++) slitLamp[k] *= 0.92; deny.t *= 0.9; bought.t *= 0.93;
  blowVis += ((tool === BLOWER && acting ? 1 : 0) - blowVis) * 0.2;
  jetVis += ((thrusting ? 1 : 0) - jetVis) * 0.25; gustVis += ((gusting ? 1 : 0) - gustVis) * 0.25;
  vacVis += ((sucking() ? 1 : 0) - vacVis) * 0.2; fireVis += ((firing ? 1 : 0) - fireVis) * 0.25;
  liftVis += ((broomDown ? 0 : 1) - liftVis) * 0.3;
  suckVis += ((suckCount > 0 ? 1 : 0.25) - suckVis) * 0.08;
}
const sucking = () => tool === VAC && acting && !firing && !packFull();
export function snapVisuals() { if (INDOOR) snapAir(); if (CLOSET) doorOpen = inCloset(px, py) || Math.hypot(px - CLOSET.door.x, py - CLOSET.door.y) < DOOR.near ? 1 : 0; jetVis = thrusting ? 1 : 0; gustVis = gusting ? 1 : 0; vacVis = sucking() ? 1 : 0; fireVis = firing ? 1 : 0; blowVis = tool === BLOWER && acting ? 1 : 0; liftVis = broomDown ? 0 : 1; suckVis = suckCount > 0 ? 1 : 0.25; }
export function setTime(seconds) { time = seconds; }

// ───────────── Staging: poses and tests ─────────────
export function advance(seconds) {                          // play the game at a steady 60 fps
  for (let f = Math.round(seconds * 60); f > 0; f--) { step(2); step(1); collect(1 / 60); updatePlants(1 / 60); updateGround(1 / 60); updateFalling(1 / 60); easeVisuals(); }
}
export function herd(count, x, y, radius) {                 // move the nearest `count` pieces into a heap
  const near = Array.from({ length: N }, (_, i) => i).sort((a, b) => Math.hypot(X[a] - x, Y[a] - y) - Math.hypot(X[b] - x, Y[b] - y));
  for (const i of near.slice(0, count)) { const a = rnd() * 6.283, d = Math.sqrt(rnd()) * radius; X[i] = x + Math.cos(a) * d; Y[i] = y + Math.sin(a) * d; VX[i] = VY[i] = 0; }
  for (let k = 0; k < 40; k++) { buildGrid(); solve(1); walls(); }
}
export function collectWhere(test) {                        // bin every piece for which test(x, y) holds
  for (let i = N - 1; i >= 0; i--) {
    if (!test(X[i], Y[i])) continue;
    const l = --N; bank(TY[i]); binned++;
    X[i] = X[l]; Y[i] = Y[l]; VX[i] = VX[l]; VY[i] = VY[l]; R[i] = R[l]; IM[i] = IM[l]; SH[i] = SH[l]; TY[i] = TY[l]; helpers.replaced(i, l, false);
  }
}
export function settleGround() { for (let k = 0; k < 80; k++) updateGround(0.25); }
export function forceRestoration(p) {
  if (INDOOR && p >= 1) { for (let z = ROOM0; z < NZ; z++) if (!zclean[z]) { zclean[z] = 1; roomsDone++; } if (TOWER) poll.fill(0); else for (let i = 0; i < NPOT; i++) if (POG[i] < 0) { POG[i] = 1; potsPlanted++; } else POG[i] = 1; planted[0] = potsPlanted; countRooms(); snapAir(); }
  setProg(p); green.fill(p); greenPix.fill(Math.round(p * 255)); }
export function setProg(p) { prog = p; restoration = p * GOAL; }

// Test hooks (window.__set / window.__bench). bench times raw physics steps while walking the broom around;
// packed = true puts everything in one dense heap and ploughs through it (the worst case).
export function set(o) {
  if ('x' in o || 'y' in o || 'yaw' in o) place(o.x, o.y, o.yaw);
  if ('pitch' in o) pitch = o.pitch;
  if ('tool' in o) setTool(o.tool); if ('acting' in o) acting = trigger = o.acting;
  if ('z' in o) { pz = o.z; pvz = 0; } if ('fuel' in o) fuel = o.fuel; if ('thrust' in o) { jetHeld = o.thrust; thrusting = !!lvl.jet && o.thrust && fuel > 0; }
  if ('keys' in o) { for (const k in keys) keys[k] = false; for (const k of o.keys) keys[k] = true; }
  if ('pack' in o) { emptyPack(); pack.push(...o.pack); }                    // types
  if ('firing' in o) setFiring(o.firing);
  if ('clear' in o) { binned += N; N = 0; helpers.forget(); }                 // pretend everything was collected
  if ('coins' in o) scrap = o.coins;
  if ('organic' in o) organic = o.organic; if ('uranium' in o) uranium = o.uranium; if ('pulse' in o) return firePulse(); if ('hole' in o) return throwHole();
  if ('plants' in o) for (const q of o.plants) { if (plant(q[2], q[0], q[1], true)) PG[NP - 1] = q[3] ?? 1; }
  if ('burrows' in o) for (const [x, y] of o.burrows) dig(x, y, true);
  if ('sweptRooms' in o) { for (const z of o.sweptRooms) collectWhere((x, y) => building.zoneAt(x, y) === z); countRooms(); updatePlants(0); }      // zone numbers: these rooms are swept
  if ('pots' in o) { for (const [i, g = 1] of o.pots) { if (POG[i] < 0) potsPlanted++; POG[i] = g; } planted[0] = potsPlanted; updatePlants(0); }   // [pot, growth]: planted, free
  if ('slits' in o) for (const k of o.slits) openSlit(false, true, k);       // open these chutes, free
  if ('col' in o) seat(...o.col); if ('carry' in o) carried = !!o.carry;       // [x, y, yaw] of the collector; it is on the player's back
  if ('plant' in o) plant(o.plant);
  if ('pot' in o) { const { i } = potSpot(o.pot[0], o.pot[1]); if (plantSlot(i, true) && o.pot[2] !== undefined) POG[i] = o.pot[2]; }      // the pyramid: [x, y, growth]: the empty pot nearest to there, free
  if ('lockers' in o) for (const k of o.lockers) tryLocker(STALLS.findIndex(S => S.locker === k), LOCKERS[k].code);      // open these, with what is in them
  if ('ivy' in o) for (const [k, g = 0] of o.ivy) ivy[k] = g;      // [board, growth]: planted, free
  if ('click' in o) return clickAim();
  if ('tank' in o) tank = o.tank; if ('health' in o) health = o.health; if ('poll' in o) { o.poll.forEach((v, z) => { poll[z] = v; }); airDone = false; }
  if ('restoration' in o) restoration = o.restoration;
  if ('lvl' in o) { Object.assign(lvl, o.lvl); applyStats(); }
  if ('gust' in o) gustHeld = !!o.gust; if ('gustLeft' in o) gustLeft = Math.max(0, Math.min(stat.gustTime, o.gustLeft));      // hold the gust's key down, or let it go; s of air in its charge
  if ('buy' in o) buy(o.buy);
  if ('next' in o) { cleared = true; nextMess(); }
  if ('pieces' in o) { N = o.pieces.length; total = N; binned = 0; o.pieces.forEach((q, i) => { X[i] = q[0]; Y[i] = q[1]; VX[i] = VY[i] = 0; const T = TYPES[q[2] || 0]; R[i] = (T.rMin + T.rMax) / 2; IM[i] = 1 / (T.mass * R[i] * R[i] / MASS_AT); TY[i] = q[2] || 0; SH[i] = TY[i] + 0.5; }); helpers.forget(); }
  if ('dump' in o) return { X: Array.from(X.subarray(0, N)), Y: Array.from(Y.subarray(0, N)) };
  if ('x' in o || 'y' in o || 'yaw' in o || 'pieces' in o) broomPrevValid = false;
  let gsum = 0; for (let i = 0; i < green.length; i++) gsum += green[i];
  return { x: Math.round(px), y: Math.round(py), live: N, binned, prog: +prog.toFixed(2), green: +(gsum / green.length).toFixed(2), inReach: suckCount,
    coins: scrap, round, cleared, load: +load.toFixed(1), broomDown, thrust: +thrust.toFixed(1), walk: stat.walk, broomHalf, lvl: { ...lvl },
    organic, plants: NP, restoration: +restoration.toFixed(1), rate: +plantRate.toFixed(2), msg: plantMsgT > 0 ? plantMsg : '',
    ...(INDOOR ? { rooms: Array.from(zleft), clean: Array.from(zclean), pots: potsPlanted, col: [Math.round(col.x), Math.round(col.y), +col.yaw.toFixed(2)], carried, canMove: canMove() } : {}),
    ...(TOWER ? { tank: +tank.toFixed(2), health: +health.toFixed(2), poll: Array.from(poll, v => +v.toFixed(2)), bank: +o2bank.toFixed(2), charging, blackouts } : {}), placed };
}
export function bench(count = 3000, steps = 360, packed = false) {
  spawn(count); setTool(BROOM); acting = trigger = true; liftHeld = false;
  const cx = packed ? 600 : W / 2, rx = packed ? 330 : 600, ry = packed ? 280 : 380;
  if (packed) {
    const rad = Math.sqrt(count) * 8;
    for (let i = 0; i < N; i++) { const a = rnd() * 6.283, d = Math.sqrt(rnd()) * rad; X[i] = cx + Math.cos(a) * d; Y[i] = H / 2 + Math.sin(a) * d; }
    for (let k = 0; k < 60; k++) { buildGrid(); solve(1); walls(); }
  }
  const pos = i => [cx + Math.sin(i / 60) * rx, H / 2 + Math.cos(i / 43) * ry];
  [px, py] = pos(0); ppx = px; ppy = py; broomPrevValid = false;
  const t0 = performance.now();
  for (let i = 1; i <= steps; i++) {
    const [nx, ny] = pos(i);
    yaw = yawSim = Math.atan2(ny - py, nx - px); px = nx; py = ny;
    step(1); collect(DT);
  }
  const ms = (performance.now() - t0) / steps;
  return { count, packed, msPerStep: +ms.toFixed(3), msPerFrameAt60: +(ms * 2).toFixed(3) };
}

// ───────────── The seam between game and renderer: live, read-only ─────────────
export const view = Object.freeze({
  W, H, GW, GH, greenPix, col,                              // greenPix: GW*GH bytes, 0 bare … 255 regrown
  types: Object.freeze(TYPES.map(T => Object.freeze({ name: T.name, organic: !!T.organic, rare: !!T.rare }))),      // what each litter type is here
  X, Y, R, SH, get N() { return N; },                       // litter; SH = type index + per-piece seed in the fraction
  FX, FY, FZ, FR, FSH, get NF() { return NF; },             // pieces falling into the pit
  player: Object.freeze({
    get x() { return px; }, get y() { return py; }, get yaw() { return yaw; }, get yawSim() { return yawSim; },
    get pitch() { return pitch; }, get eye() { return player.eye; }, get z() { return pz; },      // z: the feet above the ground, cm (the jetpack)
  }),
  broom: Object.freeze({
    get down() { return broomDown; }, get thrust() { return thrust + reachCut; }, get halfWidth() { return broomHalf; },
    get lift() { return liftVis; },                         // 0 on the ground … 1 carried
    get load() { return Math.min(1, load / (stat.loadK * 2)); },   // 0 … 1
  }),
  get prog() { return prog; }, get tool() { return tool; }, get acting() { return acting; },
  get blowing() { return blowVis; },                        // 0 … 1, eased: the blower's trigger
  blower: Object.freeze({ get range() { return stat.blowRange; }, halfAngle: blower.halfAngle, nozzle: NOZZLE, get power() { return stat.blowForce / BLOW_FORCE; } }),   // cm from the nozzle, radians, cm ahead of the player
  // The vacuum pack: cm from the nozzle, radians, pieces in it, how many fit, no room left; trigger and cannon 0 … 1, eased; how many
  // pieces went in and out so far; where on the ground it pulls to and where the nozzle is held (cm from the player); and what is
  // in the air: n, X, Y, Z, R, SH as above, kind (1 on its way in, 2 a shot), VX, VY of a shot.
  vac: Object.freeze({
    get reach() { return stat.vacRange; }, halfAngle: VACUUM.halfAngle, get load() { return pack.length; }, get capacity() { return stat.vacCap; }, get full() { return packFull(); },
    get sucking() { return vacVis; }, get firing() { return fireVis; }, get gulps() { return gulps; }, get shots() { return shots; }, get power() { return stat.vacForce / VACUUM.force; },
    nozzle: VACUUM.nozzle, mouth: Object.freeze({ ...VACUUM.mouth }),
    air: Object.freeze({ get n() { return NA; }, X: AX, Y: AY, Z: AZ, R: AR, SH: ASH, kind: AK, VX: AVX, VY: AVY }),
  }),
  // The jetpack: has one; jets 0 … 1, eased; fuel left 0 … 1; feet above the ground and as high as it goes, cm; climb, cm/s; hard landings so far.
  jet: Object.freeze({
    get owned() { return !INDOOR && !!lvl.jet; }, get thrust() { return jetVis; }, get on() { return thrusting; }, get fuel() { return fuel / stat.jetFuel; }, get seconds() { return stat.jetFuel; },
    get height() { return pz; }, ceiling: JET.ceiling, get climb() { return pvz; }, get landings() { return landings; }, washHeight: JET.wash.height,
  }),
  // Indoors (null outdoors): height cm; walls [{ x0, y0, x1, y1 }]; rooms, the corridor first: { name, corridor, x0, y0, x1, y1,
  // door { x, y, half, y0, y1 } | null, left (pieces in it), clean, air (0 thick with fumes … 1 clear, eased) }; pots: n, X, Y,
  // G (-1 empty, else growth 0 … 1), S (seed 0..1), room (index into rooms), radius; done: rooms swept clean, of: how many there are.
  building: INDOOR ? Object.freeze({
    kind: building.kind, core: CORE && Object.freeze({ ...CORE }), doors: Object.freeze(building.doors.map(d => Object.freeze({ ...d }))),
    height: building.height, wallThick: building.wall, walls: Object.freeze(building.walls.map(w => Object.freeze({ ...w }))),
    rooms: Object.freeze(ZONES.map((Z, z) => Object.freeze({ name: Z.name, corridor: Z.corridor, x0: Z.x0, y0: Z.y0, x1: Z.x1, y1: Z.y1, door: Z.door && Object.freeze({ ...Z.door }),
      total: Z.litter, get rate() { let n = 0; for (let i = 0; i < NPOT; i++) if (POZ[i] === z && POG[i] >= 0) n++; return n * AIR.potO2; }, get left() { return zleft[z]; }, get clean() { return !!zclean[z]; }, get air() { return zair[z]; }, get pollution() { return poll[z]; }, pollution0: POLL0[z] }))),
    pots: Object.freeze({ n: NPOT, X: POX, Y: POY, G: POG, S: POS, room: POZ, radius: POT.radius, z: TOWER ? FITS.shelf.z : 0, scrap: TOWER ? AIR.potScrap : 0, get organic() { return potCost(); }, get can() { return !potShort(); } }),      // z: what they stand on, cm above the floor; what planting one costs
    // The pyramid's furniture on the walls (see building.js for the frames and FIT for the sizes): shelves [{ x, y, nx, ny, zone, z, width,
    // depth, screen { z, w, h } }], three pots each in order (pot 3k … 3k+2 on shelf k); signs over the doorways [{ x, y, nx, ny, z, w, h,
    // zone }]; stations [{ kind 'broom' | 'air', x, y, nx, ny, width, buttons [{ id, u, z, w, h }] }]; buttons: all of those in one list, in
    // station order, each { id, station, x, y, z, nx, ny, w, h, name, level, cost, can }; fit: the sizes. lift: what the lift asks for:
    // swept of need pieces (of total on the floor), open.
    shelves: Object.freeze(TOWER ? building.shelves.map(S => Object.freeze({ ...S })) : []), signs: Object.freeze(TOWER ? building.signs.map(S => Object.freeze({ ...S })) : []),
    stations: Object.freeze(STATIONS.map(S => Object.freeze({ ...S }))), fit: FITS,
    buttons: Object.freeze(BUTTONS.map(b => Object.freeze({ id: b.id, station: b.station, x: b.x, y: b.y, z: b.z, nx: b.nx, ny: b.ny, w: b.w, h: b.h, name: b.item.name, get level() { return lvl[b.id]; }, get cost() { return cost(b.item); }, get can() { return lvl[b.id] < MAX_LEVEL && scrap >= cost(b.item); } }))),
    lift: Object.freeze({ need: NEED, total: START_LITTER, get swept() { return Math.min(NEED, START_LITTER - Math.min(START_LITTER, N)); }, get open() { return won || restoration >= GOAL; } }),
    get station() { return stationAt(); },                    // the upgrade station E would open right now, or -1
    get sweptRoom() { return sweptZone; }, get sweptCount() { return sweptCount; },      // the room the last piece went from, and how many have gone in this visit
    // Lockers [{ x, y, nx, ny, w, h, depth, number, lock (it has a lock with a code), zone, open }] and notice boards [{ x, y, nx, ny, z (its
    // middle), w, h, zone, number (the locker the note tells of), code (its three digits), ivy (-1 not planted, else growth 0 … 1), readable }].
    lockers: Object.freeze(LOCKERS.map((L, k) => Object.freeze({ x: L.x, y: L.y, nx: L.nx, ny: L.ny, w: L.w, h: L.h, depth: L.depth, number: L.number, lock: !noLock(L), zone: L.zone, get open() { return !!lockOpen[k]; } }))),
    boards: Object.freeze(BOARDS.map((N, k) => Object.freeze({ x: N.x, y: N.y, nx: N.nx, ny: N.ny, z: N.z, w: N.w, h: N.h, zone: N.zone, number: N.number, code: LOCKERS[N.locker].code, get ivy() { return ivy[k]; }, get readable() { return ivy[k] >= 1; } }))),
    // Windows in the pyramid's outside walls: [{ x, y, nx, ny, half, z0, z1, zone }], (x, y) on the wall's face under the middle of the pane.
    windows: Object.freeze(TOWER ? building.windows.map(w => Object.freeze({ ...w })) : []),
    // The pyramid's chutes: n of them; X, Y on the wall's face, NX, NY the way into the room, half their width (cm); height of the slot; open 0 | 1;
    // lamp 1 when one opens or swallows, fading; near: the shut one the player could open now, or -1; swallowed: pieces so far; cost in scrap.
    // The supply closet (null where there is none): its inside x0 … y1; door { x, y, half, along, thick, nx, ny }, (nx, ny) the way in;
    // open 0 shut … 1 open. The tank fills anywhere inside it, and litter cannot cross its doorway.
    closet: CLOSET && Object.freeze({ x0: CLOSET.x0, y0: CLOSET.y0, x1: CLOSET.x1, y1: CLOSET.y1, door: Object.freeze({ ...CLOSET.door }), get open() { return doorOpen; } }),
    slits: Object.freeze({ n: NS, X: SLX, Y: SLY, NX: SLNX, NY: SLNY, half: SLH, flat: SLF, height: SLIT.height, open: slitOpen, lamp: slitLamp, get reach() { return stat.ventReach; }, get cost() { return slitCost(); }, get near() { return carried ? -1 : slitNear(false); }, get swallowed() { return slitIn; } }),
    get done() { return roomsDone; }, of: NZ - ROOM0, get events() { return roomEvents; }, get lastRoom() { return lastRoom; },
  }) : null,
  // The pyramid's air (null elsewhere): oxygen in the tank and how much it holds; health and its most; foul: the air here cannot be
  // breathed; near: the player stands at the unit; filling: and the tank is taking oxygen; charger { x, y, nx, ny, reach }: the unit, on
  // a wall, facing (nx, ny) into the room; bank: oxygen made since the floor came clear; rate: oxygen the plants make per second;
  // clear: no pollution left on the floor; events: times that happened in this visit; blackouts so far. In the pyramid building.pots
  // are slots: G < 0 means there is no pot there at all, and X, Y are only good where G >= 0.
  air: TOWER ? Object.freeze({
    get tank() { return tank; }, get capacity() { return stat.tank; }, get health() { return health; }, maxHealth: AIR.health, get foul() { return foulHere; },
    get near() { return charging; }, get filling() { return charging && tank < stat.tank; }, charger: Object.freeze({ ...CHARGER, reach: AIR.near }),
    get bank() { return o2bank; }, get rate() { return potsPlanted * AIR.potO2; }, get clear() { return airDone; }, get events() { return airEvents; }, get blackouts() { return blackouts; },
    potScrap: AIR.potScrap,
  }) : null,
  // The collector as it stands: x, y of the hole; yaw, which way its machine is from the hole; the machine { x, y, r }. carried: it is
  // on the player's back and not in the world; then place: where it would be set down { x, y, yaw, ok }. near: it can be picked up
  // from here; movable: the player may carry it at all; moves: times it was picked up or set down.
  collector: Object.freeze({
    get x() { return col.x; }, get y() { return col.y; }, get yaw() { return col.yaw; }, machine: MACHINE, offset: MACHINE_OFF,
    get carried() { return gone(); }, absent: NOCOL, get place() { return carried ? placeSpot() : null; }, get near() { return canMove() && nearCollector(); }, get movable() { return canMove(); }, get moves() { return moves; },
  }),
  // The pyramid: what a click would open right now: kind 'station' | '', i: 0 … the stations in order, then the shelves, the lockers and the boards.
  // denied and bought are no longer set (buying happens in the page's menu): kind '', t 0.
  get aim() { return aimAt(); }, denied: deny, bought,
  get ghost() { return ghostKind < 0 ? null : ghost; },     // while a plant key is held: { x, y, kind, ok, greenR, why }
  get lamp() { return lamp; }, get suckCount() { return suckCount; }, get suckVis() { return suckVis; },
  get time() { return time; },                              // seconds
  get pulse() { return economy.pulse; },                    // the pyramid's pulse: see economy.pulse
  get gust() { return economy.gust; },                      // and its gust: see economy.gust
  get hole() { return economy.hole; },                      // and its black hole: see economy.hole
  get pit() { return economy.pit; },                        // and the one hole there is in the floor: see economy.pit
  // what the player planted. K: 0 flower patch, 1 bush, 2 tree. G: growth 0 … 1. S: per-plant seed 0..1
  plants: Object.freeze({ get n() { return NP; }, X: PX, Y: PY, K: PK, G: PG, S: PS }),
  // hedgehogs, one per burrow: n, X, Y, yaw, state (HELPER in helpers.js: 0 asleep on its doorstep, 1 walking to a piece, 2 pushing,
  // 3 making way for the player, 4 walking home), phase (cm walked), burrowX, burrowY, burrowYaw (where the door faces), held (pieces before its nose)
  helpers: helpers.view,
});
// What the HUD shows.
export const economy = Object.freeze({
  get scrap() { return scrap; }, get organic() { return organic; }, get uranium() { return uranium; }, get coins() { return scrap; }, get papers() { return papers.slice(); },      // papers: ids of the documents found so far, on every floor
  get restoration() { return restoration; }, get rate() { return plantRate; }, get won() { return won || restoration >= GOAL; }, get wonFor() { return wonFor; },   // seconds since; Infinity if it was won before this visit
  get message() { return plantMsgT > 0 ? plantMsg : ''; }, planted,
  get round() { return round; }, get cleared() { return cleared; },
  get binned() { return binned; }, get total() { return total; }, get live() { return N; },
  // The pulse (the pyramid): owned; ready 0 just used … 1 can be used; wait: s until then; radius cm; count: times used; the last one:
  // x, y where it went off, age s ago, hit: pieces it threw, wave: s its ring takes to reach the radius.
  pulse: Object.freeze({ get owned() { return !!lvl.pulse; }, get ready() { return stat.pulseT ? 1 - pulseWait / stat.pulseT : 1; }, get wait() { return pulseWait; }, get radius() { return stat.pulseR; },
    get count() { return pulseCount; }, get x() { return pulseX; }, get y() { return pulseY; }, get age() { return pulseAge; }, get hit() { return pulseHit; }, wave: PULSE.wave }),
  // The gust (the pyramid): owned; on: blowing now; vis: the same, eased 0 … 1; charge 0 empty … 1 full; left: s of air in it, of `seconds`;
  // refill: s an empty one takes to fill; least: s of air it needs to start, and ready: it has them. The fan: it begins `nozzle` cm ahead of
  // the player, on the floor, `mouth` cm to either side, and widens by `half` (radians) over `reach` cm; length: cm of that before a wall,
  // straight ahead (as of the last time it blew). speed: cm/s of its air where it begins, power: that against an unimproved one's; far,
  // edge: share of the speed left at the end of the reach and at the fan's sides. hit: pieces in the fan now. count: times it was
  // started; dry: times it ran out under a held key; refused: times the key found too little air.
  gust: Object.freeze({ get owned() { return !!lvl.gust; }, get on() { return gusting; }, get vis() { return gustVis; }, get charge() { return gustLeft / stat.gustTime; }, get left() { return gustLeft; },
    get seconds() { return stat.gustTime; }, get refill() { return stat.gustT; }, least: GUST.least, get ready() { return gustLeft >= GUST.least; },
    nozzle: GUST.nozzle, mouth: GUST.mouth, half: GUST.half, get reach() { return stat.gustR; }, get length() { return Math.min(gustLen, stat.gustR); },
    get speed() { return stat.gustV; }, get power() { return stat.gustV / GUST.speed; }, far: GUST.far, edge: GUST.edge,
    get hit() { return gusting ? gustHit : 0; }, get count() { return gustCount; }, get dry() { return gustDries; }, get refused() { return gustRefused; } }),
  // The black hole (the pyramid): owned; ready 0 just thrown … 1 can be thrown; wait: s until then; count: times thrown; refused: times its
  // key found it recharging or with nowhere to land. The last one: x, y where it lies; fromX, fromY where it was thrown from; age: s since
  // the throw (huge when there has been none); it is `fly` s on its way, opens, and `life` s after landing it is gone, having closed over
  // the last `shut` s; open: how far open it is now, 0 … 1; on: it is there, open or opening or closing; flying: it is on its way.
  // radius: cm of the hole when fully open, reach: cm it pulls from (both of the one that is out; of the next one while none is); rim: cm
  // of the hole right now. Inside the rim the floor is a funnel, well × rim × (rim / distance from the middle − 1) deep, cut off where it
  // is `throat` × rim wide. turn: which way round what it pulls goes, as the sign of the change of its angle. swallowed: pieces this one
  // has taken, total: all of them so far.
  hole: Object.freeze({ get owned() { return !!lvl.hole; }, get ready() { return stat.holeT ? 1 - holeWait / stat.holeT : 1; }, get wait() { return holeWait; }, get count() { return holeCount; }, get refused() { return holeRefused; },
    get x() { return holeX; }, get y() { return holeY; }, get fromX() { return holeFromX; }, get fromY() { return holeFromY; }, get age() { return holeAge; },
    fly: HOLE.fly, life: HOLE.life, shut: HOLE.shut, get open() { return holeOpen(holeAge); }, get on() { return holeAge >= HOLE.fly && holeAge < HOLE.fly + HOLE.life; }, get flying() { return holeAge < HOLE.fly; },
    get radius() { return holeAge < HOLE.fly + HOLE.life ? holeR : stat.holeR; }, get reach() { return (holeAge < HOLE.fly + HOLE.life ? holeR : stat.holeR) * HOLE.reach; }, get rim() { return holeRim(); },
    well: HOLE.well, throat: HOLE.throat, turn: -1, get swallowed() { return holeIn; }, get total() { return holeTotal; } }),
  // The one hole there is in the floor: the black hole while it is open, else the collector's intake where there is one. r: its radius, 0: none.
  pit: Object.freeze({ get x() { return TOWER && holeRim() > 0 ? holeX : col.x; }, get y() { return TOWER && holeRim() > 0 ? holeY : col.y; }, get r() { const r = TOWER ? holeRim() : 0; return r > 0 ? r : gone() ? 0 : col.intakeR; } }),
  tower: TOWER, indoor: INDOOR, get pots() { return potsPlanted; }, potCount: TOWER ? 0 : NPOT, get oxygen() { return o2bank; },
});

applyStats();
