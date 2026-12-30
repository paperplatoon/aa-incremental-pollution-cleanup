// The whole simulation and economy. No DOM, no WebGL: imports cleanly in Node.
// Renderers read the `view` object at the bottom and nothing else. Input goes through the setters.
import { world, player, broom, blower, collector, gate, TOOL, rng, puddleField } from './layout.js';
import { level } from './levels.js';
import { createHelpers, HELPER, HELP, MAXH } from './helpers.js';
import { building } from './building.js';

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
const SIZE = level.tower ? 2 : 1;               // the pyramid's litter is twice the size (and no heavier to push)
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
const INDOOR = !!building, ZONES = INDOOR ? building.zones : [], NZ = ZONES.length, NW = INDOOR ? building.walls.length : 0;
const ROOM0 = INDOOR && ZONES[0].corridor ? 1 : 0;       // the first zone that is a room: a corridor, where there is one, is zone 0 and never "clean"
const CORE = INDOOR ? building.core : null;              // the pyramid's lift shaft: a solid round column
const TOWER = level.tower || 0;                          // the pyramid: which floor, from the top; 0 anywhere else
const SKIRT = 8, SKIRT_PUSH = 260;      // the floor rises a hair towards every wall: within this many cm of one, litter rolls away from it, this hard at the wall (cm/s²)
const WR = new Float32Array(NW * 4); if (INDOOR) building.walls.forEach((w, k) => WR.set([w.x0, w.y0, w.x1, w.y1], k * 4));
export const POT = { id: 'pot', name: 'Potted plant', what: 'stand by an empty pot', base: 10, mul: 1.1, grow: 40, radius: 18, reach: 150 };
const ROOM_BONUS = TOWER ? 40 : 20;                   // scrap for a room swept clean
// The pyramid's air. Pollution is a number per room and the smog is what is left of it; sweeping does nothing for it. Potted plants
// make oxygen, which eats the pollution of their own room, then of the nearest room that still has some, and once the whole floor
// is clear it goes into the bank. The player breathes from a tank that drains in foul air and fills at the unit on the wall; with
// the tank empty their health goes, and at none they black out and come round at the unit, some scrap lighter.
const AIR = {
  tank: 60, drain: 1, fill: 20,          // oxygen in a full tank; lost per second in foul air; gained per second at the unit: before upgrades
  near: 105,                             // cm from the unit within which it fills the tank
  health: 100, hurt: 4, heal: 10,        // lost per second with an empty tank in foul air; regained per second otherwise
  fine: 0.2,                             // share of the scrap a blackout costs
  potO2: 1, potScrap: 10, potBase: 50,     // oxygen a plant makes per second; scrap for the pot; organic matter for the plant: the same every time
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
const SLIT = { cost: 6, reach: 120, strength: 2400, near: 130, aim: 0.6, height: 44 };      // scrap; cm it pulls from; pull; cm from which the player can open it; cosine of how squarely they must face it to click it open; cm the slot is high
const SLITS = TOWER ? building.slits : [], NS = SLITS.length, slitOpen = new Uint8Array(NS), slitLamp = new Float32Array(NS);
const SLX = Float32Array.from(SLITS, s => s.x), SLY = Float32Array.from(SLITS, s => s.y), SLNX = Float32Array.from(SLITS, s => s.nx), SLNY = Float32Array.from(SLITS, s => s.ny), SLH = Float32Array.from(SLITS, s => s.half);
let slitIn = 0;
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
export const lvl = { width: 0, cap: 0, flick: 0, walk: 0, reach: 0, rate: 0, blower: 0, blowPower: 0, blowReach: 0, vac: 0, vacCap: 0, vacPull: 0, vacReach: 0, jet: 0, jetFuel: 0, jetThrust: 0, nosing: 0, paws: 0, roam: 0, tank: 0, saver: 0, pump: 0 };
const stat = { tank: AIR.tank, drain: AIR.drain, fill: AIR.fill, walk: 0, loadK: 0, flickLen: 0, flickKick: 1, blowForce: 0, blowRange: 0, vacCap: 0, vacForce: 0, vacRange: 0, jetFuel: 0, jetMul: 1 };
let changes = 0;                         // goes up with everything worth saving
export const changeCount = () => changes;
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
  foulHere = poll[building.zoneAt(px, py)] > 0;
  charging = Math.hypot(px - CHARGER.x, py - CHARGER.y) < AIR.near;
  if (charging) tank = Math.min(stat.tank, tank + stat.fill * dt);
  else if (foulHere) tank = Math.max(0, tank - stat.drain * dt);
  if (foulHere && tank <= 0) { health -= AIR.hurt * dt; if (health <= 0) blackout(); }
  else health = Math.min(AIR.health, health + AIR.heal * dt);
}
function blackout() {                      // out of air for too long: back at the unit, with a full tank and less scrap
  const lost = Math.round(scrap * AIR.fine); scrap -= lost; blackouts++; health = AIR.health; tank = stat.tank;
  px = ppx = CHARGER.x + CHARGER.nx * 62; py = ppy = CHARGER.y + CHARGER.ny * 62; yaw = yawSim = Math.atan2(CHARGER.ny, CHARGER.nx);
  acting = trigger = false; wasHeld = false; broomPrevValid = false; ghostKind = -1; changes++;
  plantMsg = 'You blacked out, and came round at the oxygen unit' + (lost ? `: ${lost} scrap lighter` : ''); plantMsgT = 7;
}
function resetAir() { poll.set(POLL0); tank = stat.tank; health = AIR.health; o2bank = 0; airDone = false; airTick = 0; blackouts = 0; }
// Which room every piece lies in; a room with none left is clean from now on.
function countRooms() {
  zleft.fill(0); for (let i = 0; i < N; i++) zleft[building.zoneAt(X[i], Y[i])]++;
  for (let z = ROOM0; z < NZ; z++) if (!zclean[z] && !zleft[z]) { zclean[z] = 1; roomsDone++; roomEvents++; lastRoom = ZONES[z].name; scrap += ROOM_BONUS; changes++; }
}
let spawnOrg = null;                      // the pyramid, coming back from a save: organic pieces left per room
const KIND = [false, true].map(org => TYPES.map((T, t) => t).filter(t => !!TYPES[t].organic === org));
function typeOf(org, u) { const ids = KIND[+org]; u *= ids.reduce((s, t) => s + SHARE[t], 0); for (const t of ids) { if (u <= SHARE[t]) return t; u -= SHARE[t]; } return ids[ids.length - 1]; }
const CLEAR = 30;                        // cm
function spawnIndoor(counts) {             // counts: pieces per zone; without them, what each starts with
  cleared = false; N = 0; binned = 0; load = 0; NF = 0; tokens = 0;
  const keep = col.suctionR + 25;
  ZONES.forEach((Z, z) => {
    const n = counts ? counts[z] || 0 : Z.litter, w = Z.x1 - Z.x0, h = Z.y1 - Z.y0;
    const orgN = !TOWER ? 0 : counts ? Math.min(n, spawnOrg ? spawnOrg[z] || 0 : Math.round(n * Z.organic / (Z.litter || 1))) : Z.organic;
    const heaps = [0, 1].map(() => [Z.x0 + w * (0.2 + 0.6 * rnd()), Z.y0 + h * (0.2 + 0.6 * rnd()), 40 + rnd() * 50]);
    for (let k = 0; k < n && N < MAXN; k++) {
      let u = rnd(), t = 0;
      if (TOWER) t = typeOf(k < orgN, u); else while (t < TYPES.length - 1 && u > SHARE[t]) { u -= SHARE[t]; t++; }
      const T = TYPES[t], i = N++;
      R[i] = T.rMin + rnd() * (T.rMax - T.rMin); IM[i] = 1 / (T.mass * (R[i] * R[i]) / MASS_AT); TY[i] = t; SH[i] = t + rnd() * 0.98;
      let x, y, tries = 0; const edge = TOWER ? CLEAR + R[i] : 10;      // the pyramid: nothing starts within a foot of a wall or the lift
      do {
        if (!TOWER && rnd() < 0.5) { const c = heaps[(rnd() * 2) | 0],      // the pyramid has no heaps: the litter covers the whole floor
          a = rnd() * 6.283, d = Math.sqrt(-2 * Math.log(1 - rnd())) * c[2] * 0.6; x = c[0] + Math.cos(a) * d; y = c[1] + Math.sin(a) * d; }
        else { x = Z.x0 + rnd() * w; y = Z.y0 + rnd() * h; }
        x = Math.min(Z.x1 - edge, Math.max(Z.x0 + edge, x)); y = Math.min(Z.y1 - edge, Math.max(Z.y0 + edge, y));
      } while (++tries < 30 && ((x - col.x) ** 2 + (y - col.y) ** 2 < keep * keep || (x - MACHINE.x) ** 2 + (y - MACHINE.y) ** 2 < (MACHINE.r + 10) ** 2 || (x - START.x) ** 2 + (y - START.y) ** 2 < 70 * 70 || wallOut(x, y, TOWER ? edge : 9)));
      X[i] = x; Y[i] = y; VX[i] = 0; VY[i] = 0;
    }
  });
  total = N;
  for (let k = 0; k < 12; k++) { buildGrid(); solve(1); trunks(); walls(); }
  for (let z = ROOM0; z < NZ; z++) if (zclean[z]) continue; else if (counts && !counts[z]) { zclean[z] = 1; roomsDone++; }      // came back swept: no bonus twice
  countRooms(); snapAir(); broomPrevValid = false; helpers.forget();
}

const BIG = { width: 7, cap: 1.4, flick: 12, kick: 0.05, walk: 0.12 }, SMALL = { width: 3, cap: 1.15, flick: 5, kick: 0.02, walk: 0.05 };      // what a level of each adds
export function applyStats() {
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
const STEP = { first: 40, more: 20 };    // the pyramid: what an upgrade costs at first, and how much more each time
export const cost = u => (TOWER ? STEP.first + STEP.more * lvl[u.id] : Math.round(u.base * Math.pow(u.mul, lvl[u.id])));

// Ground regrowth
const GC = world.groundCell, GW = W / GC, GH = H / GC;
const GROW = 0.30, WILT = 0.15;        // per second

let broomHalf = 24;

// ───────────── State ─────────────
const X = new Float32Array(MAXN), Y = new Float32Array(MAXN);
const VX = new Float32Array(MAXN), VY = new Float32Array(MAXN);
const R = new Float32Array(MAXN), IM = new Float32Array(MAXN);
const SH = new Float32Array(MAXN);     // type + per-piece seed in the fraction
const TY = new Uint8Array(MAXN);
let N = 0, total = 1, binned = 0, tokens = 0, prog = 0, lamp = 0, suckCount = 0, suckVis = 0;

const FX = new Float32Array(MAXF), FY = new Float32Array(MAXF), FZ = new Float32Array(MAXF);
const FVX = new Float32Array(MAXF), FVY = new Float32Array(MAXF), FVZ = new Float32Array(MAXF);
const FR = new Float32Array(MAXF), FSH = new Float32Array(MAXF);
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
let yaw = START.yaw, pitch = START.pitch, yawSim = START.yaw;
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

function walls() {
  for (let i = 0; i < N; i++) {
    const r = R[i];
    if (X[i] < r) { X[i] = r; if (VX[i] < 0) VX[i] *= -WALL_REST; }
    else if (X[i] > W - r) { X[i] = W - r; if (VX[i] > 0) VX[i] *= -WALL_REST; }
    if (Y[i] < r) { Y[i] = r; if (VY[i] < 0) VY[i] *= -WALL_REST; }
    else if (Y[i] > H - r) { Y[i] = H - r; if (VY[i] > 0) VY[i] *= -WALL_REST; }
    if (INDOOR && wallOut(X[i], Y[i], r)) {
      const dx = wox - X[i], dy = woy - Y[i], d = Math.hypot(dx, dy); X[i] = wox; Y[i] = woy;
      if (d > 1e-6) { const vn = (VX[i] * dx + VY[i] * dy) / d; if (vn < 0) { VX[i] -= (1 + WALL_REST) * vn * dx / d; VY[i] -= (1 + WALL_REST) * vn * dy / d; } }
    }
  }
}
// The inner walls. wallOut: is a circle in one? Then (wox, woy) is the nearest place where it is in none. A wall is thicker than
// anything moves in one step, so the near side is always the side it came from.
let wox = 0, woy = 0;
function wallOut(x, y, r) {
  let hit = false;
  for (let k = 0; k < NW * 4; k += 4) {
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
function rayWalls(ox, oy, dx, dy, max, pad) {
  let best = max;
  if (dx > 1e-9) best = Math.min(best, (W - pad - ox) / dx); else if (dx < -1e-9) best = Math.min(best, (pad - ox) / dx);
  if (dy > 1e-9) best = Math.min(best, (H - pad - oy) / dy); else if (dy < -1e-9) best = Math.min(best, (pad - oy) / dy);
  for (let k = 0; k < NW * 4; k += 4) {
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
let carried = false, colZone = 0, moves = 0;       // the collector is on the player's back; the zone it stands in; times it was picked up or set down
function seat(x, y, yaw) {                // stand the collector here, its machine on the far side of the hole
  col.x = x; col.y = y; col.yaw = yaw; MACHINE.x = x + Math.cos(yaw) * MACHINE_OFF; MACHINE.y = y + Math.sin(yaw) * MACHINE_OFF;
  colZone = INDOOR ? building.zoneAt(x, y) : 0;
}
seat(collector.x, collector.y, 0);
// Carrying the collector (the pyramid): earned by cleaning the top floor. One key picks it up from beside it, and sets it down ahead.
const PICK = 120;                        // cm from the rim of the hole
export const canMove = () => TOWER > 1 || TOWER === 1 && (won || restoration >= GOAL);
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
const TARGETS = TOWER ? [
  ...building.spots.map((q, i) => { const S = building.shelves[q.shelf]; return { kind: 'pot', i, x: q.x, y: q.y, z: q.z + FITS.pot.up, nx: S.nx, ny: S.ny, w: FITS.pot.w, h: FITS.pot.h }; }),
  ...BUTTONS.map((b, i) => ({ kind: 'buy', i, x: b.x, y: b.y, z: b.z, nx: b.nx, ny: b.ny, w: b.w, h: b.h })),
] : [];
const aim = { kind: '', i: -1 }, deny = { kind: '', i: -1, t: 0 }, bought = { kind: '', i: -1, t: 0, n: 0 };
function aimAt() {                         // what the middle of the screen is on, within reach
  aim.kind = ''; aim.i = -1; if (!TARGETS.length || carried) return aim;
  const cp = Math.cos(pitch), dx = Math.cos(yaw) * cp, dy = Math.sin(yaw) * cp, dz = Math.sin(pitch), ez = player.eye + pz; let best = FITS.reach;
  for (const T of TARGETS) {
    const facing = dx * T.nx + dy * T.ny; if (facing > -0.2) continue;
    const t = ((T.x - px) * T.nx + (T.y - py) * T.ny) / facing; if (t <= 0 || t >= best) continue;
    const hx = px + dx * t - T.x, hy = py + dy * t - T.y, hz = ez + dz * t - T.z;
    if (Math.abs(hx * -T.ny + hy * T.nx) > T.w / 2 || Math.abs(hz) > T.h / 2) continue;
    if (T.kind === 'pot' && POG[T.i] >= 0) continue;        // a planted pot is nothing to click
    best = t; aim.kind = T.kind; aim.i = T.i;
  }
  return aim;
}
export function clickAim() {               // the mouse button: plant the pot or buy what the button sells. true when the click was for one of them
  const { kind, i } = aimAt(); if (!kind) return false;
  const ok = kind === 'pot' ? plantSlot(i, false) : purchase(BUTTONS[i].item);
  const mark = ok ? bought : deny; mark.kind = kind; mark.i = i; mark.t = 1; if (ok) bought.n++;
  return true;
}
const nearCollector = () => !carried && Math.hypot(px - col.x, py - col.y) < col.intakeR + PICK;
function slitNear(aimed) {                // the shut chute the player stands at (and, for a click, faces); -1: none
  let best = -1, near = SLIT.near;
  for (let k = 0; k < NS; k++) { if (slitOpen[k]) continue; const dx = SLX[k] - px, dy = SLY[k] - py, d = Math.hypot(dx, dy); if (d < near && (!aimed || (dx * Math.cos(yawSim) + dy * Math.sin(yawSim)) > SLIT.aim * d)) { near = d; best = k; } }
  return best;
}
export function openSlit(aimed = false, free = false, k = slitNear(aimed)) {
  if (k < 0 || slitOpen[k]) return false;
  if (!free) { if (scrap < SLIT.cost) { plantMsg = `opening a chute costs ${SLIT.cost} scrap`; plantMsgT = 2.5; return false; } scrap -= SLIT.cost; }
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
  if (!carried) bump(MACHINE.x, MACHINE.y, MACHINE.r); helpers.bumpMounds(bump);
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
  if (pz < JET.low && !carried) {                           // don't walk into the collector's hole
    const dx = px - col.x, dy = py - col.y, d = Math.hypot(dx, dy), m = col.intakeR + PLAYER_R;
    if (d < m) { if (d > 1e-3) { px = col.x + dx / d * m; py = col.y + dy / d * m; } else px = col.x - m; }
  }
  if (!carried) {                                           // …or through its machine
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
  const loadR2 = (broomHalf + 70) * (broomHalf + 70);

  for (let i = 0; i < N; i++) {
    let vx = VX[i], vy = VY[i], sucked = false;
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
      if (!carried && d2 < sR2 && d2 > 1 && (!INDOOR || building.zoneAt(X[i], Y[i]) === colZone)) {      // indoors it does not pull through walls: only what is in its own room
        const d = Math.sqrt(d2), fall = 1 - d / sR;
        const f = suckMul * fall * fall * im * (d < iR ? d / iR : 1) / d;
        vx += (sx - sy * 0.3) * f; vy += (sy + sx * 0.3) * f;
        inSuck++; sucked = true;
      }
    }
    for (let k = 0; k < NS; k++) {                          // open chutes: towards a point just inside the wall
      if (!slitOpen[k]) continue;
      const sx = SLX[k] - SLNX[k] * 12 - X[i], sy = SLY[k] - SLNY[k] * 12 - Y[i], d2 = sx * sx + sy * sy;
      if (d2 < SLIT.reach * SLIT.reach && building.zoneAt(X[i], Y[i]) === SLITS[k].zone) { const d = Math.sqrt(d2), fall = 1 - d / SLIT.reach, f = SLIT.strength * DT * fall * (2 - fall) * im / d; vx += sx * f; vy += sy * f; sucked = true; }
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
  blowCount = inCone; suckCount = inSuck; inVac = inPull;
  load += ((broomDown ? moving : 0) - load) * 0.08;

  buildGrid();
  solve(ITER);
  trunks();
  walls();

  // feet step over litter: only the broom moves it
  ppx = px; ppy = py;

  if (broomDown) {
    const ax1 = hx - fy * halfA, ay1 = hy + fx * halfA, bx1 = hx + fy * halfB, by1 = hy - fx * halfB;
    if (!broomPrevValid) { pax = ax1; pay = ay1; pbx = bx1; pby = by1; broomPrevValid = true; }
    sweep(pax, pay, pbx, pby, ax1, ay1, bx1, by1, BROOM_R, kick);
    pax = ax1; pay = ay1; pbx = bx1; pby = by1;
  } else broomPrevValid = false;
  helpers.step();
  walls();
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
      if (!carried) rebound(k, MACHINE.x, MACHINE.y, MACHINE.r);
      if (INDOOR && wallOut(AX[k], AY[k], r)) {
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

function bank(t) { const T = TYPES[t], c = TOWER ? 1 : T.coin; if (T.organic) organic += c; else scrap += c; restoration = Math.min(GOAL, restoration + 1); changes++; }

// The collector swallows what reaches its hole, up to its throughput; the rest queues at the rim.
export function collect(dt) {
  tokens = Math.min(Math.max(1, col.throughput * 0.2), tokens + col.throughput * dt);
  const iR = col.intakeR, iR2 = iR * iR;
  for (let i = carried ? -1 : N - 1; i >= 0; i--) {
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
      FR[NF] = R[i]; FSH[NF] = SH[i]; NF++;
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
  if (INDOOR) countRooms();
}

export function updateFalling(dt) {
  updateAloft(dt);
  for (let i = NF - 1; i >= 0; i--) {
    FVZ[i] -= 980 * dt;
    FX[i] += FVX[i] * dt; FY[i] += FVY[i] * dt; FZ[i] += FVZ[i] * dt;
    const dx = FX[i] - col.x, dy = FY[i] - col.y, d = Math.hypot(dx, dy), m = Math.max(0, col.intakeR - FR[i]);
    if (d > m) { FX[i] = col.x + dx / d * m; FY[i] = col.y + dy / d * m; }
    if (FZ[i] < -PIT_DEPTH + 12) {
      const l = --NF;
      FX[i] = FX[l]; FY[i] = FY[l]; FZ[i] = FZ[l]; FVX[i] = FVX[l]; FVY[i] = FVY[l]; FVZ[i] = FVZ[l]; FR[i] = FR[l]; FSH[i] = FSH[l];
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
    { id: 'collector', name: 'Collector', items: [], notes: [{ name: 'Carry the collector', what: canMove() ? 'E beside it picks it up, E again sets it down' : 'yours once the top floor is clean', on: canMove() }] },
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
    ...(TOWER ? { col: [+col.x.toFixed(1), +col.y.toFixed(1), +col.yaw.toFixed(3)], poll: Array.from(poll, v => +v.toFixed(2)), tpots: tpots(), org: orgLeft(), slits: Array.from(slitOpen) } : {}) } : {};
  return { scrap, organic, ...(TOWER ? { oxygen: +o2bank.toFixed(2) } : {}), pack: packed(), lvl: { ...lvl }, place: { restoration, round, won: won || restoration >= GOAL, left: N, plants, burrows, ...rooms } };
}
function orgLeft() { const n = Array(NZ).fill(0); for (let i = 0; i < N; i++) if (TYPES[TY[i]].organic) n[building.zoneAt(X[i], Y[i])]++; return n; }
function tpots() { const out = []; for (let i = 0; i < NPOT; i++) if (POG[i] >= 0) out.push([+POX[i].toFixed(1), +POY[i].toFixed(1), +POG[i].toFixed(3), +POS[i].toFixed(3)]); return out; }
export function restore({ scrap: s = 0, organic: o = 0, oxygen = 0, pack: held = [], lvl: levels = {}, place = null }) {
  restart(); scrap = s; organic = o;
  for (const k in lvl) lvl[k] = levels[k] || 0;
  if (lvl.blower) lvl.blower = 1; if (lvl.jet) lvl.jet = 1;
  if (lvl.vac) { lvl.vac = 1; TYPES.forEach((T, t) => { for (let k = held[t] || 0; k > 0; k--) pack.push(t); }); }
  applyStats(); fuel = stat.jetFuel; tank = stat.tank; o2bank = oxygen;
  if (!place) { spawn(); return; }       // again: the collector's reach has changed
  round = place.round; restoration = Math.min(GOAL, place.restoration); won = place.won; wonFor = won ? Infinity : 0;
  if (INDOOR) {
    (place.clean || []).forEach((c, z) => { if (c && z >= ROOM0 && z < NZ) { zclean[z] = 1; roomsDone++; } });
    if (TOWER && place.col) { const [x, y, a] = place.col; if (x > 0 && x < W && y > 0 && y < H) seat(x, y, a); }
    if (TOWER) {
      (place.slits || []).forEach((v, k) => { if (k < NS) slitOpen[k] = v ? 1 : 0; });
      (place.poll || []).forEach((v, z) => { if (z < NZ) poll[z] = Math.min(POLL0[z], Math.max(0, v)); });
      for (const [x, y, g, seed] of place.tpots || []) if (x > 0 && x < W && y > 0 && y < H) { const { i } = potSpot(x, y); if (i >= 0) { POG[i] = g; POS[i] = seed; potsPlanted++; } }
    } else (place.pots || []).forEach((g, i) => { if (i < NPOT && g >= 0) { POG[i] = Math.min(1, g); potsPlanted++; } });
    planted[0] = potsPlanted;
    spawnOrg = TOWER && Array.isArray(place.org) ? place.org : null; spawn(Array.isArray(place.rooms) && place.rooms.length === NZ ? place.rooms : null); spawnOrg = null; cleared = N === 0 && !pack.length;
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
export function restart() { helpers.clearAll(); emptyPack(); carried = false; seat(collector.x, collector.y, 0); zclean.fill(0); zair.fill(0); slitOpen.fill(0); slitLamp.fill(0); slitIn = 0; sweptCount = 0; deny.t = bought.t = 0; POG.fill(-1); potsPlanted = roomsDone = roomEvents = 0; lastRoom = ''; reachCut = 0; vacVis = fireVis = blowVis = jetVis = 0; pz = pvz = 0; thrusting = jetHeld = jetDry = trigger = acting = false; landings = 0; scrap = 0; organic = 0; restoration = 0; prog = 0; NP = 0; planted.fill(0); plantMsg = ''; green.fill(0); greenPix.fill(0); round = 1; won = false; wonFor = 0; ghostKind = -1; tool = BROOM; for (const k in lvl) lvl[k] = 0; applyStats(); fuel = stat.jetFuel; resetAir(); spawn(); px = ppx = START.x; py = ppy = START.y; yaw = yawSim = START.yaw; }
export function nextMess() { if (!cleared || INDOOR) return; round++; spawn(); changes++; }
export function checkCleared() { if (!cleared && N === 0 && NF === 0 && total > 0 && !pack.length && !aloftShots()) cleared = true; return cleared; }

// ───────────── Input ─────────────
export { keys };                                            // KeyboardEvent.code → held?
export function setTool(t) { tool = t; }
export function setActing(on, click = false) { if (on && click && clickAim()) return; if (on && NS && !carried && slitNear(true) >= 0 && openSlit(true)) return; trigger = on; if (pz <= JET.tools) acting = on; }
export function setLift(on) { liftHeld = on; }
export function letGo() { acting = trigger = false; jetHeld = false; firing = false; wasHeld = false; liftHeld = false; ghostKind = -1; }      // drop the tool without a flick, plant nothing
export function turn(dYaw, dPitch) { yaw += dYaw; pitch = Math.max(-1.45, Math.min(1.2, pitch + dPitch)); }

// ───────────── Eased values that only the picture uses; once per rendered frame ─────────────
export function easeVisuals() {
  lamp *= 0.92; for (let k = 0; k < NS; k++) slitLamp[k] *= 0.92; deny.t *= 0.9; bought.t *= 0.93;
  blowVis += ((tool === BLOWER && acting ? 1 : 0) - blowVis) * 0.2;
  jetVis += ((thrusting ? 1 : 0) - jetVis) * 0.25;
  vacVis += ((sucking() ? 1 : 0) - vacVis) * 0.2; fireVis += ((firing ? 1 : 0) - fireVis) * 0.25;
  liftVis += ((broomDown ? 0 : 1) - liftVis) * 0.3;
  suckVis += ((suckCount > 0 ? 1 : 0.25) - suckVis) * 0.08;
}
const sucking = () => tool === VAC && acting && !firing && !packFull();
export function snapVisuals() { if (INDOOR) snapAir(); jetVis = thrusting ? 1 : 0; vacVis = sucking() ? 1 : 0; fireVis = firing ? 1 : 0; blowVis = tool === BLOWER && acting ? 1 : 0; liftVis = broomDown ? 0 : 1; suckVis = suckCount > 0 ? 1 : 0.25; }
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
  if ('x' in o) px = ppx = o.x; if ('y' in o) py = ppy = o.y;
  if ('yaw' in o) yaw = yawSim = o.yaw; if ('pitch' in o) pitch = o.pitch;
  if ('tool' in o) setTool(o.tool); if ('acting' in o) acting = trigger = o.acting;
  if ('z' in o) { pz = o.z; pvz = 0; } if ('fuel' in o) fuel = o.fuel; if ('thrust' in o) { jetHeld = o.thrust; thrusting = !!lvl.jet && o.thrust && fuel > 0; }
  if ('keys' in o) { for (const k in keys) keys[k] = false; for (const k of o.keys) keys[k] = true; }
  if ('pack' in o) { emptyPack(); pack.push(...o.pack); }                    // types
  if ('firing' in o) setFiring(o.firing);
  if ('clear' in o) { binned += N; N = 0; helpers.forget(); }                 // pretend everything was collected
  if ('coins' in o) scrap = o.coins;
  if ('organic' in o) organic = o.organic;
  if ('plants' in o) for (const q of o.plants) { if (plant(q[2], q[0], q[1], true)) PG[NP - 1] = q[3] ?? 1; }
  if ('burrows' in o) for (const [x, y] of o.burrows) dig(x, y, true);
  if ('sweptRooms' in o) { for (const z of o.sweptRooms) collectWhere((x, y) => building.zoneAt(x, y) === z); countRooms(); updatePlants(0); }      // zone numbers: these rooms are swept
  if ('pots' in o) { for (const [i, g = 1] of o.pots) { if (POG[i] < 0) potsPlanted++; POG[i] = g; } planted[0] = potsPlanted; updatePlants(0); }   // [pot, growth]: planted, free
  if ('slits' in o) for (const k of o.slits) openSlit(false, true, k);       // open these chutes, free
  if ('col' in o) seat(...o.col); if ('carry' in o) carried = !!o.carry;       // [x, y, yaw] of the collector; it is on the player's back
  if ('plant' in o) plant(o.plant);
  if ('pot' in o) { const { i } = potSpot(o.pot[0], o.pot[1]); if (plantSlot(i, true) && o.pot[2] !== undefined) POG[i] = o.pot[2]; }      // the pyramid: [x, y, growth]: the empty pot nearest to there, free
  if ('click' in o) return clickAim();
  if ('tank' in o) tank = o.tank; if ('health' in o) health = o.health; if ('poll' in o) { o.poll.forEach((v, z) => { poll[z] = v; }); airDone = false; }
  if ('restoration' in o) restoration = o.restoration;
  if ('lvl' in o) { Object.assign(lvl, o.lvl); applyStats(); }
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
    ...(TOWER ? { tank: +tank.toFixed(2), health: +health.toFixed(2), poll: Array.from(poll, v => +v.toFixed(2)), bank: +o2bank.toFixed(2), charging, blackouts } : {}) };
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
    buttons: Object.freeze(BUTTONS.map(b => Object.freeze({ id: b.id, station: b.station, x: b.x, y: b.y, z: b.z, nx: b.nx, ny: b.ny, w: b.w, h: b.h, name: b.item.name, get level() { return lvl[b.id]; }, get cost() { return cost(b.item); }, get can() { return scrap >= cost(b.item); } }))),
    lift: Object.freeze({ need: NEED, total: START_LITTER, get swept() { return Math.min(NEED, START_LITTER - Math.min(START_LITTER, N)); }, get open() { return won || restoration >= GOAL; } }),
    get sweptRoom() { return sweptZone; }, get sweptCount() { return sweptCount; },      // the room the last piece went from, and how many have gone in this visit
    // The pyramid's chutes: n of them; X, Y on the wall's face, NX, NY the way into the room, half their width (cm); height of the slot; open 0 | 1;
    // lamp 1 when one opens or swallows, fading; near: the shut one the player could open now, or -1; swallowed: pieces so far; cost in scrap.
    slits: Object.freeze({ n: NS, X: SLX, Y: SLY, NX: SLNX, NY: SLNY, half: SLH, height: SLIT.height, open: slitOpen, lamp: slitLamp, reach: SLIT.reach, cost: SLIT.cost, get near() { return carried ? -1 : slitNear(false); }, get swallowed() { return slitIn; } }),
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
    get carried() { return carried; }, get place() { return carried ? placeSpot() : null; }, get near() { return canMove() && nearCollector(); }, get movable() { return canMove(); }, get moves() { return moves; },
  }),
  // The pyramid: what a click would work right now: kind 'pot' | 'buy' | '', i its index into building.pots or building.buttons. denied: the
  // last click that could not be paid for, t 1 fading to 0; bought: the last that could, likewise, and n how many so far.
  get aim() { return aimAt(); }, denied: deny, bought,
  get ghost() { return ghostKind < 0 ? null : ghost; },     // while a plant key is held: { x, y, kind, ok, greenR, why }
  get lamp() { return lamp; }, get suckCount() { return suckCount; }, get suckVis() { return suckVis; },
  get time() { return time; },                              // seconds
  // what the player planted. K: 0 flower patch, 1 bush, 2 tree. G: growth 0 … 1. S: per-plant seed 0..1
  plants: Object.freeze({ get n() { return NP; }, X: PX, Y: PY, K: PK, G: PG, S: PS }),
  // hedgehogs, one per burrow: n, X, Y, yaw, state (HELPER in helpers.js: 0 asleep on its doorstep, 1 walking to a piece, 2 pushing,
  // 3 making way for the player, 4 walking home), phase (cm walked), burrowX, burrowY, burrowYaw (where the door faces), held (pieces before its nose)
  helpers: helpers.view,
});
// What the HUD shows.
export const economy = Object.freeze({
  get scrap() { return scrap; }, get organic() { return organic; }, get coins() { return scrap; },
  get restoration() { return restoration; }, get rate() { return plantRate; }, get won() { return won || restoration >= GOAL; }, get wonFor() { return wonFor; },   // seconds since; Infinity if it was won before this visit
  get message() { return plantMsgT > 0 ? plantMsg : ''; }, planted,
  get round() { return round; }, get cleared() { return cleared; },
  get binned() { return binned; }, get total() { return total; }, get live() { return N; },
  tower: TOWER, indoor: INDOOR, get pots() { return potsPlanted; }, potCount: TOWER ? 0 : NPOT, get oxygen() { return o2bank; },
});

applyStats();
