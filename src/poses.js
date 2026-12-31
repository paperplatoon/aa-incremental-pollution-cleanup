// Named, frozen moments of the game, for screenshots. Each one stages the sim through its public API and may return a camera
// { x, y, z, yaw, pitch, fov? } (radians; fov in vertical degrees) to use instead of the player's eyes.
import * as sim from './sim.js';
import { world, collector, player, gate, TOOL } from './layout.js';
import { LEVEL } from './levels.js';

const { W, H } = world, rad = d => d * Math.PI / 180, S = player.start;
const release = () => sim.set({ acting: false, keys: [] });

export const POSES = {
  start() {},
  sweep() {                              // broom down, a heap being pushed across the middle
    sim.herd(22, 625, H / 2, 24);
    sim.set({ x: 480, y: H / 2, yaw: 0, pitch: -0.62, acting: true, keys: ['KeyW'] });
    sim.advance(0.7);
  },
  flick() {                              // the same heap, 0.08 s after letting go
    POSES.sweep(); release();
    for (let k = Math.round(0.08 / sim.DT); k > 0; k--) sim.step(1);
  },
  collector() {                          // 250 cm away, litter queueing at the intake
    sim.herd(68, collector.x - 78, collector.y, 45);
    sim.set({ x: collector.x - 250, y: collector.y, yaw: 0, pitch: -0.5 });
    sim.advance(1.1);
  },
  half() {                               // the left half of the clearing done and regrown, the right half untouched
    const ys = Array.from(sim.view.Y.subarray(0, sim.view.N)).sort((a, b) => a - b), middle = ys[ys.length >> 1];
    sim.collectWhere((x, y) => y > middle); sim.settleGround(); sim.setProg(0.5);
  },
  garden() {                             // mid-game: some of everything planted, part cleaned
    sim.collectWhere((x, y) => x < 700); 
    sim.set({ plants: [[420, 560, 0, 1], [470, 640, 0, 0.6], [330, 380, 0, 1], [600, 380, 1, 1], [900, 640, 1, 0.5], [520, 820, 1, 0.1], [760, 300, 2, 1], [1040, 700, 2, 0.5], [560, 700, 2, 0.15], [300, 220, 2, 0.02]] });
    sim.settleGround(); sim.setProg(0.45);
    sim.set({ x: 480, y: 520, yaw: 0.15, pitch: -0.3 });
  },
  restored() { sim.collectWhere(() => true); sim.settleGround(); sim.forceRestoration(1); },
  // Slightly off-centre: the straight-back view is blocked by tree crowns.
  wide() { return LEVEL === 1 ? { x: -240, y: 700, z: 600, yaw: 0, pitch: rad(-34) } : LEVEL === 4 ? { x: -640, y: H / 2 + 120, z: 1100, yaw: 0, pitch: rad(-33) } : { x: -480, y: H / 2 + 120, z: 900, yaw: 0, pitch: rad(-34) }; },
  gate() { sim.set({ x: 175, y: gate.y, yaw: Math.PI, pitch: -0.2 }); },                 // turned round, facing the way out
  creek() { return { x: W * 0.02, y: H * 0.02, z: 330, yaw: rad(38), pitch: rad(-22) }; },  // along the diagonal, from the corner
  far() { sim.set({ x: W - 260, y: H - 240, yaw: rad(-142), pitch: -0.3 }); },           // the whole field from its far corner, looking back
  helpers() {                            // the hedgehogs at work, burrows round the collector
    const { x, y } = collector;
    sim.set({ x: x - 620, y: y - 60, burrows: [[x - 330, y + 170], [x - 270, y - 230], [x + 40, y + 330]] });
    sim.advance(9); sim.set({ yaw: 0.04, pitch: -0.24 });
  },
  burrow: () => hedgehog(0, 0.2, 38, 110, 58),                                            // one of them close up: asleep on its doorstep,
  walking: () => hedgehog(1, 1.2, 60, 72, 42),                                           // on its way to a piece,
  pushing: () => hedgehog(2, 1.5, 72, 78, 44),                                           // nosing three along,
  blow() {                               // the leaf blower on a heap, half a second in
    sim.set({ lvl: { blower: 1 }, tool: TOOL.BLOWER, x: 480, y: H / 2, yaw: 0, pitch: -0.45 });
    sim.herd(40, 700, H / 2, 40); sim.set({ acting: true }); sim.advance(0.5);
  },
  fly() {                                // the jetpack: three seconds of thrust from the start, heading for the collector
    sim.set({ lvl: { jet: 1, jetFuel: 3 }, fuel: 8, keys: ['KeyW'], thrust: true, pitch: -0.5 }); sim.advance(3);
  },
  hover() { sim.set({ lvl: { jet: 1 }, x: W / 2, y: H / 2, z: 120, fuel: 4, thrust: true, pitch: -1.1 }); sim.herd(40, W / 2, H / 2, 50); sim.advance(0.5); },      // low over a heap: the jets blow it apart
  // The office (level 5). Zones: 0 corridor, 1 Reception, 2 Open office, 3 Archive, 4 Meeting room, 5 Kitchenette, 6 Server room.
  // Pots: 0–1 corridor, 2–3 Reception, 4–6 Open office, 7–8 Archive, 9–10 Meeting room, 11–12 Kitchenette, 13–14 Server room.
  room() { sim.set({ x: 830, y: 420, yaw: rad(-90), pitch: -0.3 }); },                    // in the open office's doorway: a room thick with fumes
  doors() { sim.set({ sweptRooms: [1, 4], pots: [[2, 1], [3, 0.4], [9, 1], [10, 1]], x: 70, y: 575, yaw: 0, pitch: -0.12 }); },      // down the corridor: two rooms swept, four not
  swept() { sim.set({ sweptRooms: [1], pots: [[2, 1], [3, 0.35]], x: 240, y: 400, yaw: rad(-90), pitch: -0.3 }); },                   // inside a swept room, one plant grown, one young
  pot() { sim.set({ sweptRooms: [1], pots: [[3, 1]], organic: 99, x: 110, y: 110, yaw: rad(-135), pitch: -0.75 }); sim.setGhost(0); },   // about to plant: the ring round an empty pot
  push() { sim.herd(30, 240, 300, 30); sim.set({ x: 240, y: 150, yaw: rad(90), pitch: -0.6, acting: true, keys: ['KeyW'] }); sim.advance(0.8); },   // sweeping a heap towards a doorway
  plan() { return sim.view.air ? overhead() : { x: W / 2, y: H / 2 - 560, z: 1500, yaw: rad(90), pitch: rad(-68) }; },    // from above, roof off: the whole floor; the pyramid's straight down
  // The pyramid (levels 6 to 10). Level 6: one room, the lift shaft (the core) in its middle. Below it several rooms, zone 0 the
  // south-west one, numbered eastwards and then row by row; the core where four of them meet. Places are counted from the core.
  floor() { sim.set(acrossBiggest()); },                                                   // from just outside the lift, across the biggest room to its far corner
  summit() { sim.set({ x: 90, y: 90, yaw: rad(45), pitch: -0.25 }); },                     // level 6 from a corner: the room, the core, the collector
  lift() { sim.set({ sweptRooms: everyRoom(), ...fromCore(-230, -40), yaw: rad(8), pitch: -0.05 }); },      // the floor is clean: the lift is open
  shut() { sim.set({ ...fromCore(-230, -40), yaw: rad(8), pitch: -0.05 }); },      // the same view with the floor still dirty
  carry() { sim.set({ sweptRooms: [0], x: W / 2 - 60, y: 180, yaw: rad(200), pitch: -0.55, carry: true }); },        // the collector on the player's back: where it would stand
  noroom() { sim.set({ sweptRooms: [0], x: 120, y: 120, yaw: rad(225), pitch: -0.55, carry: true }); },              // …and where it cannot
  moved() { sim.set({ sweptRooms: [0], col: [W / 2 - 150, H - 190, rad(120)], x: W / 2 - 60, y: H - 420, yaw: rad(110), pitch: -0.4 }); },   // set down somewhere else, turned
  wall() { sim.set({ pieces: [[6, 300, 1], [6, 330, 0], [6, 270, 4], [40, 310, 2]], x: 150, y: 300, yaw: rad(180), pitch: -0.7 }); sim.advance(1.5); },   // litter a hand's width off the wall
  through() { const d = sim.view.building.doors.find(q => q.along === 'x'); sim.set({ sweptRooms: [0], x: d ? d.x : 300, y: d ? d.y - 182.5 : 430, yaw: rad(90), pitch: -0.15 }); },      // below the first floor: from the clean south-west room through a doorway into a foul one
  cross() { sim.set({ ...(sim.view.building.rooms.length > 1 ? fromCore(-172.5, -172.5) : { x: 440, y: 440 }), yaw: rad(45), pitch: -0.1 }); },      // below the first floor: the core where four rooms meet
  // The pyramid's air: the oxygen unit on the wall, pots the player put down, and smog that thins as they work.
  unit() { const c = sim.view.air.charger; sim.set({ x: c.x + c.nx * 170 - c.ny * 50, y: c.y + c.ny * 170 + c.nx * 50, yaw: Math.atan2(-c.ny * 170 - c.nx * 50, -c.nx * 170 + c.ny * 50), pitch: -0.12, tank: 20 }); },      // seen from across the room, idle
  filling() { const c = sim.view.air.charger; sim.set({ x: c.x + c.nx * 95, y: c.y + c.ny * 95, yaw: Math.atan2(-c.ny, -c.nx), pitch: -0.05, tank: 20 }); },        // standing at it, the tank taking oxygen
  potted() { sim.set({ pot: [150, 150, 1] }); sim.set({ pot: [230, 110, 0.5] }); sim.set({ pot: [120, 240, 0.1] }); sim.set({ poll: sim.view.building.rooms.map((r, z) => (z ? r.pollution0 : r.pollution0 * 0.45)), x: 330, y: 150, yaw: rad(180), pitch: -0.3 }); },   // three pots, the air of their room half clear
  // The pyramid's furniture. Shelf 0 is on the south wall of the first room; pots 0–2 stand on it.
  shelf() { const q = atWall(sim.view.building.shelves[0], 150, 20, 96); sim.set({ pots: [[1, 0.6]], coins: 50, organic: 50, poll: sim.view.building.rooms.map((r, z) => (z ? r.pollution0 : r.pollution0 * 0.6)), ...q }); },      // one pot planted, smog thinning, looking at the shelf and its screen
  shelfaim() { const S = sim.view.building.shelves[0]; sim.set({ coins: 50, organic: 50, x: S.x + S.nx * 110, y: S.y + S.ny * 110, yaw: Math.atan2(-S.ny, -S.nx), pitch: -0.14 }); },      // aiming at the empty middle pot, able to pay
  shelfpoor() { POSES.shelfaim(); sim.set({ coins: 0, organic: 0 }); sim.set({ click: 1 }); },                                                           // …and unable: the click was refused this instant
  shelfdone() { const q = atWall(sim.view.building.shelves[0], 150, 20, 96); sim.set({ pots: [[0, 1], [1, 1], [2, 0.5]], sweptRooms: [0], poll: sim.view.building.rooms.map((r, z) => (z ? r.pollution0 : 0)), ...q }); },      // three plants, the room's smog gone
  // Uranium and the pulse: the glowing pieces among the rest; the ring 0.12 s and 0.3 s after it went off in the middle of the litter.
  uranium() { return { ...fromCore(-80, -145), z: 150, yaw: rad(75), pitch: rad(-35) }; },      // from above, over the litter south of the lift
  pulse() { sim.set({ ...fromCore(-135, -135), yaw: rad(45), pitch: -0.45, uranium: 25 }); sim.stationBuy(0, 'pulse'); sim.set({ pulse: 1 }); for (let k = Math.round(0.12 / sim.DT); k > 0; k--) sim.step(1); },
  pulselate() { sim.set({ ...fromCore(-135, -135), yaw: rad(45), pitch: -0.45, uranium: 25 }); sim.stationBuy(0, 'pulse'); sim.set({ pulse: 1 }); for (let k = Math.round(0.3 / sim.DT); k > 0; k--) sim.step(1); },
  // The gust (level 6), out of the left hand: 0.6 s and 3 s into it over dense litter; against a locker and the closet's wall; looking
  // almost straight down, and level; the key up; nearly out of air; the hand close up.
  gust() { gusting(0.6); },
  gustlate() { gusting(3); },
  gustwall() { gusting(0.6, { x: 540, y: 330 }); },
  gustdown() { gusting(0.6, { pitch: -0.9 }); },
  gustlevel() { gusting(0.6, { pitch: 0.05 }); },
  gustoff() { gusting(0.6); sim.set({ gust: false }); sim.advance(0.5); },
  gustlow() { gusting(0.3, { gustLeft: 0.6 }); },
  gusthand() { gusting(0.6, { pitch: -0.25 }); const p = sim.view.player; return { x: p.x - 4, y: p.y - 4, z: p.eye - 2, yaw: p.yaw + rad(33), pitch: rad(-39), fov: 48 }; },
  // The black hole (level 6), thrown into dense litter: the ball two thirds of the way there; the hole 0.15 s, 1.5 s and 4 s after it
  // landed, and as it closes; the largest one; one seen from right above it, and one from beside it with the eyes near the floor.
  holetoss() { holing(0.3); },
  holeopen() { holing(0.6); },
  hole() { holing(1.95); },
  holelate() { holing(4.45); },
  holeshut() { holing(5.3); },
  holenone() { sim.set({ lvl: { hole: 1 }, x: 330, y: 200, yaw: rad(180), pitch: -0.42 }); sim.advance(1.95); },      // the same view with no hole out: what to compare its cost with
  holebig() { holing(1.95, { lvl: { hole: 1, holeSize: 8 } }); },
  holedown() { holing(1.95); const h = sim.view.hole; return { x: h.x + 30, y: h.y, z: 150, yaw: rad(180), pitch: rad(-78), fov: 60 }; },
  holelow() { holing(1.95); const h = sim.view.hole; return { x: h.x + 95, y: h.y + 40, z: 34, yaw: rad(203), pitch: rad(-17), fov: 60 }; },
  // The supply closet: its doors from across the room (shut), from just outside (open), and the inside from the doorway and from the far wall.
  closet() { const D = sim.view.building.closet.door, t = { x: -D.ny, y: D.nx }; sim.set({ x: D.x - D.nx * 300 + t.x * 90, y: D.y - D.ny * 300 + t.y * 90, yaw: Math.atan2(D.ny * 300 - t.y * 90, D.nx * 300 - t.x * 90), pitch: -0.1 }); },
  closetopen() { const D = sim.view.building.closet.door; sim.set({ x: D.x - D.nx * 150, y: D.y - D.ny * 150, yaw: Math.atan2(D.ny, D.nx), pitch: -0.12 }); },
  closetin() { const D = sim.view.building.closet.door; sim.set({ x: D.x + D.nx * 30, y: D.y + D.ny * 30, yaw: Math.atan2(D.ny, D.nx), pitch: -0.1, tank: 20 }); },
  closetout() { const D = sim.view.building.closet.door, c = sim.view.air.charger; sim.set({ x: c.x + c.nx * 50, y: c.y + c.ny * 50, yaw: Math.atan2(-D.ny, -D.nx), pitch: -0.1 }); },
  bench() { const S = sim.view.building.stations[0]; sim.set({ coins: 25, lvl: { width: 2, cap: 1 }, ...atWall(S, 170, 30, 104) }); },                 // the broom's bench, a little from one side
  benchaim() { const S = sim.view.building.stations[0]; sim.set({ coins: 25, lvl: { width: 2 }, x: S.x + S.nx * 100, y: S.y + S.ny * 100, yaw: Math.atan2(-S.ny, -S.nx), pitch: 0.139 }); },      // aiming at its middle button
  console() { const S = sim.view.building.stations[1]; sim.set({ coins: 45, lvl: { tank: 1 }, tank: 30, ...atWall({ ...S, x: S.x - S.ny * -30, y: S.y + S.nx * -30 }, 190, -15, 100) }); },      // the oxygen unit and the console beside it
  board() { sim.set({ pieces: Array.from({ length: 74 }, (_, i) => [60 + (i % 20) * 27, 40 + Math.floor(i / 20) * 28, i % 5]), ...fromCore(-250, -30), yaw: rad(7), pitch: 0.42 }); },      // the board over a lift door: 126 of 180 swept (level 6)
  boardopen() { sim.set({ sweptRooms: everyRoom(), ...fromCore(-250, -30), yaw: rad(7), pitch: 0.42 }); },                                       // …and with the lift open
  doorsign() { const d = sim.view.building.signs[0]; if (d) sim.set({ sweptRooms: [], ...atWall(d, 240, 15, 200) }); },                                  // level 7: the sign over a doorway
  // Lockers and notice boards (every floor of the pyramid): the first locker with a lock, shut and open; its board under soot, half
  // uncovered, and with the note clear; and the player's own locker in the closet (level 6).
  locker() { sim.set(before(sim.view.building.lockers.find(L => L.lock), 150)); },
  lockeropen() { const k = sim.view.building.lockers.findIndex(L => L.lock); sim.set({ lockers: [k] }); POSES.locker(); },
  note() { sim.set(before(sim.view.building.boards[0], 140)); },
  noteivy() { ivied(0.5); },
  noteclear() { ivied(1); },
  mylocker() { const L = sim.view.building.lockers, k = L.findIndex(q => !q.lock); if (k < 0) throw new Error('the player’s own locker is on level 6'); sim.set({ lockers: [k], x: L[k].x - 5, y: L[k].y + 152, yaw: -86 * Math.PI / 180, pitch: -0.07 }); },      // from the door's side: the oxygen unit stands out from the wall on the other
  cleared() { sim.set({ pot: [150, 150, 1] }); sim.set({ pot: [230, 110, 0.5] }); sim.set({ sweptRooms: [0], poll: sim.view.building.rooms.map((r, z) => (z ? r.pollution0 : 0)), x: 330, y: 150, yaw: rad(180), pitch: -0.3 }); },        // their room breathable
  chute() { atChute([]); },                                                              // the west wall's chute from across the room: shut,
  chuteopen() { atChute(Array.from({ length: sim.view.building.slits.n }, (_, k) => k)); },      // and open, as all of them are
  roof() { return { x: W / 2, y: H / 2 - H * 0.42, z: H * 1.25, yaw: rad(90), pitch: rad(-70) }; },                  // from above, roof off
  vac() { vacuum([0, 2, 4]); },                                                          // the vacuum pack in hand: quiet, a few pieces in it,
  suck() { vacuum([0, 2, 4, 1]); sim.herd(26, 640, H / 2, 60); sim.set({ acting: true }); sim.advance(0.75); },      // sucking at a heap,
  full() { vacuum([0, 2, 4, 1, 3, 0, 2, 4, 1, 2, 4, 0]); sim.herd(20, 640, H / 2, 60); sim.set({ acting: true }); sim.advance(0.4); },     // trigger held, no room left,
  shoot() {                              // and firing at the collector
    vacuum([0, 2, 4, 1, 3, 0, 2, 4, 1, 2, 4, 0]); sim.set({ x: collector.x - 400, y: collector.y }); sim.set({ firing: true }); sim.advance(0.78);
  },
};

// The black hole built and thrown so long ago, from the middle of the first room towards its west side.
function holing(seconds, o = {}) { sim.set({ lvl: { hole: 1 }, x: 330, y: 200, yaw: rad(180), pitch: -0.42, ...o }); sim.set({ hole: 1 }); sim.advance(seconds); }
// The gust built and its key held for so long, looking up the first room's west side.
function gusting(seconds, o = {}) { sim.set({ lvl: { gust: 1 }, x: 90, y: 230, yaw: rad(90), pitch: -0.35, ...o }); sim.set({ gust: true }); sim.advance(seconds); }

// The pyramid: a place so far from the middle of the lift shaft; every room's number.
function fromCore(dx, dy) { const c = sim.view.building.core; return { x: c.x + dx, y: c.y + dy }; }
const everyRoom = () => sim.view.building.rooms.map((_, z) => z);
// Just outside the lift, in the biggest room (one without the closet, where two are alike), looking at its corner furthest from the lift.
function acrossBiggest() {
  const { rooms, core: c, closet: K } = sim.view.building, inside = (v, a, b) => Math.min(b - 45, Math.max(a + 45, v));
  const free = r => (r.x1 - r.x0) * (r.y1 - r.y0) - (K && K.x0 >= r.x0 && K.x1 <= r.x1 && K.y0 >= r.y0 && K.y1 <= r.y1 ? (K.x1 - K.x0) * (K.y1 - K.y0) : 0);
  const Q = rooms.reduce((a, b) => (free(b) > free(a) ? b : a)), tx = c.x - Q.x0 >= Q.x1 - c.x ? Q.x0 : Q.x1, ty = c.y - Q.y0 >= Q.y1 - c.y ? Q.y0 : Q.y1, d = Math.hypot(tx - c.x, ty - c.y), out = c.r + 90;
  const x = inside(c.x + (tx - c.x) / d * out, Q.x0, Q.x1), y = inside(c.y + (ty - c.y) / d * out, Q.y0, Q.y1);
  return { x, y, yaw: Math.atan2(ty - y, tx - x), pitch: -0.2 };
}
// `away` cm from the front of a locker or a notice board, straight before it, looking at the upper part of it.
function before(o, away) { const d = away + (o.depth || 0), z = o.z || o.h * 0.6; return { x: o.x + o.nx * d, y: o.y + o.ny * d, yaw: Math.atan2(-o.ny, -o.nx), pitch: Math.atan2(z - player.eye, away) }; }
function ivied(growth) { const b = sim.view.building.boards[0]; sim.set({ ivy: [[0, growth]], poll: sim.view.building.rooms.map((r, z) => (z === b.zone ? 0 : r.pollution0)) }); POSES.note(); }      // in clean air: elsewhere it would not have grown
// Straight down from above the middle, north at the top, high enough for all of the floor in a picture 16 wide by 9 high, some way above the walls.
function overhead() { const fov = 60, k = Math.tan(rad(fov) / 2); return { x: W / 2, y: H / 2, z: sim.view.building.height + Math.max(H / 2 / k, W / 2 / k * 9 / 16) * 1.06, yaw: rad(90), pitch: rad(-90), fov }; }

// 250 cm from the first chute of the west wall, a little to one side of it (the lift shaft stands straight before it), looking at it.
function atChute(open) {
  const S = sim.view.building.slits, k = Math.max(0, S.NX.indexOf(1)), a = rad(25), x = S.X[k] + Math.cos(a) * 250, y = S.Y[k] + Math.sin(a) * 250;
  sim.set({ slits: open, x, y, yaw: a + Math.PI, pitch: -0.16 }); for (let i = 0; i < 120; i++) sim.easeVisuals();      // the flash of opening is over
}

// `away` cm out from something on a wall, `deg` degrees round to one side, looking at the point `z` cm up on it.
function atWall(o, away, deg, z) {
  const a = Math.atan2(o.ny, o.nx) + rad(deg), x = o.x + Math.cos(a) * away, y = o.y + Math.sin(a) * away;
  return { x, y, yaw: a + Math.PI, pitch: Math.atan2(z - player.eye, away) };
}

function vacuum(pack) { sim.set({ lvl: { vac: 1 }, tool: sim.VAC, pack, x: 480, y: H / 2, yaw: 0, pitch: -0.45 }); }

// Play until the only hedgehog has been in `state` for that long; a camera `away` cm from it, that many degrees off its nose.
function hedgehog(state, seconds, degrees, away, up) {
  const x = collector.x - 420, y = collector.y - 60, V = sim.view.helpers; sim.collectWhere((a, b) => Math.hypot(a - x, b - y) < 260); sim.herd(3, x - 60, y + 130, 14);
  sim.set({ x: 60, y: 60, burrows: [[x, y]] });
  for (let k = 0, held = 0; k < 3600 && held < seconds; k++) { sim.advance(1 / 60); held = V.state[0] === state ? held + 1 / 60 : 0; }
  const a = V.yaw[0] + rad(degrees), cx = V.X[0] + Math.cos(a) * away, cy = V.Y[0] + Math.sin(a) * away;
  return { x: cx, y: cy, z: up, yaw: a + Math.PI, pitch: -Math.atan2(up - 9, away), fov: 42 };
}

// Put the game into a named pose. Same name + seed → same state, every time.
export function strike(name, { seed = 1, prog } = {}) {
  if (!Object.hasOwn(POSES, name)) throw new Error(`unknown pose "${name}" (have: ${Object.keys(POSES).join(', ')})`);
  sim.seedRandom(seed); sim.restart(); sim.set({ x: S.x, y: S.y, yaw: S.yaw, pitch: S.pitch, acting: false, keys: [] });
  const camera = POSES[name]();
  if (prog !== undefined) sim.forceRestoration(prog);
  sim.snapVisuals();
  return camera;
}
