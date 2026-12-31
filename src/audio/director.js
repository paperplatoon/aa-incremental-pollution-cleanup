// What happened since the last frame, as sound cues. Pure: no Web Audio, no DOM; imports cleanly in Node.
// Reads the game's `view` and `economy`, never writes them. The returned frame and its events are reused every
// call: use them at once, don't keep them.
import * as sim from '../sim.js';
import { broom as BROOM } from '../layout.js';
const { lvl: gameLevels, TYPES, PLANTS, MAXF, DT } = sim;

const SAMPLE = 200;                        // pieces watched for movement
const MOVING = 30, IMPOSSIBLE = 2000;      // cm/s: slower counts as still; faster means the slot was handed to another piece
const SMOOTH = { push: 0.05, walk: 0.08, moving: 0.10 };   // seconds; a frame holds 0–4 physics steps, so raw speeds flicker
const JUMP = { player: 100, pieces: 30, restoration: 5, plants: 3, landed: 8 };   // more than this in one frame is a load or a reset, not play (landed: pieces put back on the ground)
const STROKE_OUT = 0.14, SHORTEST_FLICK = 38;   // the flick: its duration and its reach before any upgrade (see sim.js)
// The jetpack. air: cm; above this the hands and feet are silent (the tools stop there too, see sim.js). ground: cm; lower counts as standing.
// lit, out: thrust at which the jets have caught, and below which they may catch again; rest: s between two ignitions at least; spark: share of the tank needed to catch (with the key held on an empty tank the jets stutter on the drops that trickle in). low: a tank below this share, once full again, is worth a cue
const JET = { air: 12, ground: 15, lit: 0.3, out: 0.08, rest: 0.4, spark: 0.04, low: 0.25, full: 0.999, hardest: 640, softest: 220 };      // hardest, softest: cm/s of a hard landing, for its strength
const JET_JUMP = { height: 60, fuel: 0.1, landings: 1 };     // more than this in one frame is a load, a reset or a new tank, not flying
const HEAR = { paws: 520, nap: 300 };      // cm at which a hedgehog walking, or asleep, falls silent
const CONE_LOOKS = 700;                    // pieces looked at, at most, to guess how many the blower has in its cone
// The pulse. full: pieces thrown at which it sounds its strongest. slack: s; a wait that ends from more than this (on top of the frame) was
// cut short by a load or a reset, not lived through
const PULSE = { full: 120, slack: 0.25 };
// The gust. deep: a charge below this share, once full again, is worth a cue. last: s; with less air than this left the stream is running out.
// slack: s, as the pulse's: a charge that fills faster than it can was loaded or bought, not lived through
const GUST = { deep: 0.5, last: 0.5, slack: 0.25 };
// The black hole. full: cm of radius at which it sounds its largest. slack: s, as the pulse's
const HOLE = { full: 62, slack: 0.25 };
// Lockers and notice boards. hand: cm; a locker opened, or ivy planted, from further off than this was not done by the player but loaded. sown: growth
// up to which ivy counts as planted just now; ripe: growth from which it can get to 1 by growing. locker, ivy, note, growing: cm at which each falls
// silent, and least: a clear note is never quieter than this. scatter: cm; pieces that lie this much elsewhere are a new scatter, which only a load makes
const FOUND = { hand: 320, sown: 0.02, ripe: 0.95, locker: 1200, ivy: 1200, note: 1800, least: 0.35, growing: 300, scatter: 110 };
const INDOOR = { follow: 0.5 };            // s: how quickly the foul air is felt when the player walks into another room
const NAP = 0;                             // view.helpers.state: asleep
const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);

// goal: restoration of a finished place; gate(): what sim.atGate() says; helped(): pieces hedgehogs have banked
export function createDirector({ levels = gameLevels, goal = sim.GOAL, gate = () => (sim.atGate ? sim.atGate() : null), helped = () => (sim.helperBanked ? sim.helperBanked() : 0) } = {}) {
  const lastX = new Float32Array(SAMPLE), lastY = new Float32Array(SAMPLE);
  const lastFSH = new Float32Array(MAXF), matched = new Uint8Array(MAXF);
  const lastPlanted = [0, 0, 0], levelIds = Object.keys(levels);
  const pool = [];
  const frame = {
    events: [],                            // { type, strength, litter, organic, rare, kind, afterFlick, pan }
    pushSpeed: 0, walkSpeed: 0,            // cm/s
    load: 0, suction: 0, prog: 0,          // 0..1
    movingPieces: 0,                       // estimate for the whole clearing
    movingMix: new Float32Array(TYPES.length),   // …and how many of each litter type
    suctionDist: 0, suctionPan: 0,         // cm to the collector; -1 left … 1 right of where the player looks
    headGreen: 0, footGreen: 0,            // 0 mud … 1 grass, under the broom and underfoot
    x: 0, y: 0, yaw: 0,                    // where the player stands and looks
    blowing: 0, blowPower: 1, blownPieces: 0,    // the blower's trigger; its force, 1 before upgrades; estimate of the pieces in its cone
    pawNear: 0, pawPan: 0, pawWalked: 0,   // the hedgehog up and about that is heard best: 1 close by … 0 out of earshot; cm it walked since the last frame
    napNear: 0, napPan: 0,                 // the same for one asleep
    jet: 0, height: 0, climb: 0,           // the jetpack: its jets 0 … 1; the feet above the ground, cm; cm/s, negative when falling
    indoor: false, room: 0, foul: 0,       // indoors: which room the player is in (0: the corridor and the doorways), and its air, 0 clear … 1 thick with fumes, eased
    gust: 0, gustPower: 1, gustHit: 0, gustEnd: 0,       // the gust: 1 while it blows; its air's speed, 1 before upgrades; pieces in its fan; 0 air enough … 1 the last of it
    hole: 0, holeSize: 0, holeLeft: 1,     // the black hole: how far open it is, 0 … 1; its size, 0 … 1 the largest there is; the share of its time it has left
    ivyNear: 0, ivyPan: 0,                 // the nearest soot ivy that is growing right now: 1 close by … 0 out of earshot
    aloft: 0, wash: 0,                     // how near the ceiling, 0 … 1; how near the ground the jets blow at: 1 on it … 0 out of reach
  };
  const lastPhase = new Float32Array(16);
  let lastTool = 0, lastGhost = -1, lastGate = false, lastQuarter = 0, lastHelped = 0, lastBurrows = 0;
  let jetOwned = false, jetHeight = 0, jetClimb = 0, jetFuel = 1, landings = 0, lit = false, flying = false, thirsty = false, sinceLit = 9;
  let pots = 0, roomEvents = 0;
  const lastOpen = [], lastIvy = [];
  let uranium = 0, pulseOwned = false, pulses = 0, pulseWait = 0, holeOwned = false, holes = 0, holeWait = 0, holeRefusals = 0, holeAge = 1e9;
  let gustOwned = false, gusts = 0, gustDries = 0, gustRefusals = 0, gustCharge = 1, drained = false;
  let fresh = true, sampled = 0, lastNF = 0, lastN = 0;
  let binned = 0, scrap = 0, organic = 0, levelSum = 0, round = 0, restoration = 0, cleared = false, won = false, message = '';
  let px = 0, py = 0, hx = 0, hy = 0, down = false, thrust = 0;

  function emit(type) {
    const n = frame.events.length, e = pool[n] || (pool[n] = {});
    e.type = type; e.strength = 1; e.litter = -1; e.organic = false; e.rare = false; e.kind = -1; e.afterFlick = false; e.pan = 0;
    frame.events.push(e); return e;
  }
  const sumLevels = () => { let s = 0; for (const id of levelIds) s += levels[id]; return s; };
  function greenAt(view, x, y) {
    const { GW, GH } = view, gx = Math.min(GW - 1, Math.max(0, (x / view.W * GW) | 0)), gy = Math.min(GH - 1, Math.max(0, (y / view.H * GH) | 0));
    return view.greenPix[gy * GW + gx] / 255;
  }

  function jumped(view, economy, dt) {
    let plants = 0; for (let k = 0; k < 3; k++) { const d = economy.planted[k] - lastPlanted[k]; if (d < 0) return true; plants += d; }
    const swallowed = economy.binned - binned, newRound = economy.round - round;
    if (newRound < 0 || newRound > 1 || plants > JUMP.plants || economy.restoration < restoration - 0.01) return true;
    if (Math.hypot(view.player.x - px, view.player.y - py) > JUMP.player || sumLevels() < levelSum) return true;
    if (newRound) return false;
    return swallowed < 0 || swallowed > JUMP.pieces || view.N > lastN + JUMP.landed
      || economy.restoration - restoration > swallowed + economy.rate * dt * 2 + JUMP.restoration;
  }

  // One event per swallowed piece. The count comes from `binned`; the types from the falling pieces that were not
  // falling last frame (the list is reordered as pieces land, so its tail is not a safe place to look).
  function bankedEvents(view, economy) {
    let left = economy.binned - binned, gain = 0, rare = Math.max(0, (economy.uranium || 0) - uranium);      // rare: pieces for the third purse still to be named
    if (left <= 0) return 0;
    matched.fill(0, 0, lastNF);
    for (let i = view.NF - 1; i >= 0 && left > 0; i--) {
      const s = view.FSH[i]; let old = false;
      for (let j = 0; j < lastNF; j++) if (!matched[j] && lastFSH[j] === s) { matched[j] = 1; old = true; break; }
      if (old) continue;
      const e = emit('banked'); e.litter = Math.min(TYPES.length - 1, s | 0); e.organic = !!TYPES[e.litter].organic; e.rare = !!TYPES[e.litter].rare; left--;
      if (e.rare) rare--; else if (!e.organic) gain += TYPES[e.litter].coin;
    }
    while (left-- > 0) {                   // not identifiable: go by which purse filled
      const e = emit('banked'); if (rare > 0) { rare--; e.rare = true; e.litter = TYPES.findIndex(T => T.rare); continue; }
      e.organic = economy.organic > organic; e.litter = e.organic ? 0 : 1;
      if (!e.organic) gain += 1;
    }
    return gain;
  }

  const toolOf = view => (!view.tool || view.tool === 'broom' ? 0 : view.tool === 'blower' ? 1 : 2), ghostOf = view => (view.ghost ? (view.ghost.ok ? 1 : 0) : -1), quarterOf = economy => Math.min(4, Math.floor(economy.restoration / goal * 4 + 1e-6));
  const loudness = (d, reach) => (d < reach ? (1 - d / reach) ** 1.5 : 0);
  function side(p, dx, dy, d) { return d > 1 ? (dx * Math.sin(p.yaw) - dy * Math.cos(p.yaw)) / d * Math.min(1, d / 60) : 0; }
  function listen(view) {                  // the nearest hedgehog walking, and the nearest one asleep
    const h = view.helpers, p = view.player; frame.pawNear = frame.pawWalked = frame.napNear = 0; if (!h || !h.n) return;
    let walker = -1, wd = HEAR.paws, sleeper = -1, sd = HEAR.nap;
    for (let i = 0; i < h.n; i++) { const d = Math.hypot(h.X[i] - p.x, h.Y[i] - p.y); if (h.state[i] === NAP) { if (d < sd) { sd = d; sleeper = i; } } else if (d < wd) { wd = d; walker = i; } }
    if (walker >= 0) { frame.pawNear = loudness(wd, HEAR.paws); frame.pawPan = side(p, h.X[walker] - p.x, h.Y[walker] - p.y, wd); const went = h.phase[walker] - lastPhase[walker]; frame.pawWalked = went > 0 && went < 30 ? went : 0; }
    if (sleeper >= 0) { frame.napNear = loudness(sd, HEAR.nap); frame.napPan = side(p, h.X[sleeper] - p.x, h.Y[sleeper] - p.y, sd); }
  }
  function cone(view, fx, fy) {            // how many pieces the blower has hold of, from a sample
    const b = view.blower, p = view.player, N = view.N; if (!b || !N) return 0;
    const every = Math.max(1, Math.ceil(N / CONE_LOOKS)), r2 = b.range * b.range, edge = Math.cos(b.halfAngle), ox = p.x + fx * b.nozzle, oy = p.y + fy * b.nozzle; let n = 0;
    for (let i = 0; i < N; i += every) { const dx = view.X[i] - ox, dy = view.Y[i] - oy, d2 = dx * dx + dy * dy, ahead = dx * fx + dy * fy; if (d2 < r2 && ahead > 0 && ahead * ahead > edge * edge * d2) n++; }
    return n * every;
  }

  function jetNow(view) {                  // the continuous part
    const j = view.jet; if (!j) { frame.jet = frame.height = frame.climb = frame.aloft = frame.wash = 0; return; }
    frame.jet = clamp01(j.thrust); frame.height = Math.max(0, j.height); frame.climb = j.climb; frame.aloft = clamp01(j.height / j.ceiling); frame.wash = clamp01(1 - j.height / j.washHeight);
  }
  function rememberJet(j) { jetOwned = !!j && j.owned; jetHeight = j ? j.height : 0; jetClimb = j ? j.climb : 0; jetFuel = j ? j.fuel : 1; landings = j ? j.landings : 0; }
  function jetAsFound(j) { rememberJet(j); lit = !!j && j.thrust >= JET.lit; flying = jetHeight > JET.ground; thirsty = jetOwned && jetFuel < JET.low; sinceLit = 9; }
  function jetEvents(j, dt) {
    if (!j) { jetAsFound(j); return; }
    const landed = j.landings - landings;
    if (j.owned !== jetOwned || landed < 0 || landed > JET_JUMP.landings || Math.abs(j.height - jetHeight) > JET_JUMP.height || Math.abs(j.fuel - jetFuel) > JET_JUMP.fuel) { jetAsFound(j); return; }
    sinceLit += dt;
    if (!lit && j.thrust >= JET.lit) { lit = true; if (j.height < JET.ground && j.fuel > JET.spark && sinceLit > JET.rest) { emit('jet-ignite'); sinceLit = 0; } } else if (lit && j.thrust < JET.out) lit = false;
    if (j.fuel <= 0 && jetFuel > 0 && j.height > JET.ground) emit('jet-dry');
    if (landed > 0) { emit('landing').strength = 0.5 + 0.5 * clamp01((-jetClimb - JET.softest) / (JET.hardest - JET.softest)); flying = false; }      // the climb is 0 again by now: the last one counts
    else if (j.height <= 0 && flying) { emit('touch-down'); flying = false; }
    if (j.height > JET.ground) flying = true;
    if (j.fuel < JET.low) thirsty = true; else if (thirsty && j.fuel >= JET.full) { thirsty = false; emit('jet-full'); }
    rememberJet(j);
  }

  function rememberPulse(view, economy) { const P = view.pulse; uranium = economy.uranium || 0; pulseOwned = !!P && P.owned; pulses = P ? P.count : 0; pulseWait = P ? P.wait : 0; }
  function pulseEvents(view, economy, dt) {
    const P = view.pulse; if (!P || !P.owned) return;
    if (!pulseOwned) { if ((economy.uranium || 0) < uranium) emit('pulse-bought'); return; }      // paid for: not a load
    if (P.count === pulses && pulseWait > 0 && P.wait <= 0 && pulseWait <= dt + PULSE.slack) emit('pulse-ready');
  }

  // The black hole: its hum follows the hole itself; its throw, its closing, a press that throws nothing and its being ready again are moments.
  const holeSize = h => clamp01(h.radius / HOLE.full);
  function holeNow(h) {                    // the continuous part
    const out = !!h && h.owned && h.on; frame.hole = out ? h.open : 0; frame.holeSize = out ? holeSize(h) : 0; frame.holeLeft = out ? clamp01(1 - (h.age - h.fly) / h.life) : 1;
  }
  function rememberHole(h) { holeOwned = !!h && h.owned; holes = h ? h.count : 0; holeWait = h ? h.wait : 0; holeRefusals = h ? h.refused : 0; holeAge = h ? h.age : 1e9; }
  function holeCounts(h) {                 // never loaded or reset, so a jump does not hide them
    if (!h) return;
    if (h.count > holes) { const e = emit('hole'); e.strength = holeSize(h); e.fly = h.fly; }
    if (h.refused > holeRefusals) emit('hole-refused');
  }
  function holeEvents(view, economy, dt) {
    const h = view.hole; if (!h || !h.owned) return;
    if (!holeOwned) { if ((economy.uranium || 0) < uranium) emit('hole-bought'); return; }      // paid for: not a load
    const closes = h.fly + h.life - h.shut;      // its age when it begins to close. A reset or a load takes the hole away at once: its age leaps, and nothing closes
    if (h.count === holes && holeAge < closes && h.age >= closes && h.age <= closes + dt + HOLE.slack) { const e = emit('hole-shut'); e.strength = holeSize(h); e.shut = h.shut; }
    if (h.count === holes && holeWait > 0 && h.wait <= 0 && holeWait <= dt + HOLE.slack) emit('hole-ready');
  }

  function gustNow(g) {                    // the continuous part
    frame.gust = g && g.owned && g.on ? 1 : 0; frame.gustPower = g ? g.power : 1; frame.gustHit = frame.gust ? g.hit : 0; frame.gustEnd = frame.gust ? clamp01(1 - g.left / GUST.last) : 0;
  }
  function rememberGust(g) {               // drained: it was used deeply since it was last full
    const charge = g ? g.charge : 1; drained = !!g && g.owned && charge < 1 && (charge < GUST.deep || drained);
    gustOwned = !!g && g.owned; gusts = g ? g.count : 0; gustDries = g ? g.dry : 0; gustRefusals = g ? g.refused : 0; gustCharge = charge;
  }
  function gustCounts(g) { if (!g) return; if (g.count > gusts) emit('gust-start'); if (g.dry > gustDries) emit('gust-dry'); if (g.refused > gustRefusals) emit('gust-refused'); }      // never loaded or reset, so a jump does not hide them
  function gustEvents(view, economy, dt) {
    const g = view.gust; if (!g || !g.owned) return;
    if (!gustOwned) { if ((economy.uranium || 0) < uranium && !scattered(view)) emit('gust-bought'); return; }      // paid for: not a load
    if (drained && g.charge >= 1 && (1 - gustCharge) * g.refill <= dt + GUST.slack && sumLevels() <= levelSum && !scattered(view)) emit('gust-full');      // an upgrade fills it too, and has a cue of its own
  }

  // Lockers and boards. The first frame and a jump never get here; what looks loaded all the same is taken as found
  function rememberFound(B) {
    const L = B && B.lockers || [], N = B && B.boards || []; lastOpen.length = L.length; lastIvy.length = N.length;
    for (let i = 0; i < L.length; i++) lastOpen[i] = L[i].open; for (let i = 0; i < N.length; i++) lastIvy[i] = N[i].ivy;
  }
  function scattered(view) {
    const n = Math.min(sampled, view.N, 24); let moved = 0; for (let i = 0; i < n; i++) if (Math.hypot(view.X[i] - lastX[i], view.Y[i] - lastY[i]) > FOUND.scatter) moved++;
    return n > 0 && moved > n / 2;
  }
  function cueAt(type, p, o, reach, least) { const dx = o.x - p.x, dy = o.y - p.y, d = Math.hypot(dx, dy), e = emit(type); e.strength = Math.max(least, loudness(d, reach)); e.pan = side(p, dx, dy, d) * 0.7; return e; }
  function foundEvents(view) {
    const p = view.player, L = view.building && view.building.lockers || [], N = view.building && view.building.boards || [], near = o => Math.hypot(o.x - p.x, o.y - p.y) < FOUND.hand;
    let opened = -1, sown = -1, changes = 0, bd = FOUND.growing; frame.ivyNear = 0;
    for (let i = 0; i < L.length; i++) if (L[i].open !== lastOpen[i]) { changes++; if (L[i].open && near(L[i])) opened = i; }
    for (let i = 0; i < N.length; i++) {
      const g = N[i].ivy, was = lastIvy[i]; if (was < 0 && g >= 0) { changes++; if (g <= FOUND.sown && near(N[i])) sown = i; }
      if (was >= 0 && g > was && g < 1) { const dx = N[i].x - p.x, dy = N[i].y - p.y, d = Math.hypot(dx, dy); if (d < bd) { bd = d; frame.ivyNear = loudness(d, FOUND.growing); frame.ivyPan = side(p, dx, dy, d); } }
    }
    if (changes === 1 && (opened >= 0 || sown >= 0) && !scattered(view)) { if (opened >= 0) cueAt('locker-open', p, L[opened], FOUND.locker, 0).kind = L[opened].lock ? 1 : 0; else cueAt('ivy-planted', p, N[sown], FOUND.ivy, 0); }      // the player does one thing at a time; kind: 1 it had a lock, 0 it is the player's own
    for (let i = 0; i < N.length; i++) if (N[i].readable && lastIvy[i] < 1 && lastIvy[i] >= FOUND.ripe && !scattered(view)) cueAt('note-clear', p, N[i], FOUND.note, FOUND.least);
  }

  function roomAt(rooms, x, y) { for (let r = 1; r < rooms.length; r++) { const R = rooms[r]; if (x >= R.x0 && x <= R.x1 && y >= R.y0 && y <= R.y1) return r; } return 0; }
  function breathe(view, dt) {             // dt null: as found
    const B = view.building; frame.indoor = !!B; if (!B) { frame.room = frame.foul = 0; return; }
    frame.room = roomAt(B.rooms, view.player.x, view.player.y); const foul = clamp01(1 - B.rooms[frame.room].air);
    frame.foul = dt === null ? foul : frame.foul + (foul - frame.foul) * (1 - Math.exp(-dt / INDOOR.follow));
    frame.headGreen = frame.footGreen = 0; // a floor, however restored
  }

  function remember(view, economy, headX, headY) {
    rememberPulse(view, economy); rememberGust(view.gust); rememberHole(view.hole); rememberFound(view.building);
    lastTool = toolOf(view); lastGhost = ghostOf(view); lastGate = !!gate(); lastQuarter = quarterOf(economy);
    pots = economy.pots || 0; roomEvents = view.building ? view.building.events : 0; lastHelped = helped(); lastBurrows = view.helpers ? view.helpers.n : 0;
    for (let i = 0; i < lastBurrows; i++) lastPhase[i] = view.helpers.phase[i];
    const p = view.player, n = Math.min(SAMPLE, view.N);
    for (let i = 0; i < n; i++) { lastX[i] = view.X[i]; lastY[i] = view.Y[i]; }
    sampled = n; lastN = view.N;
    lastNF = view.NF; for (let i = 0; i < lastNF; i++) lastFSH[i] = view.FSH[i];
    for (let k = 0; k < 3; k++) lastPlanted[k] = economy.planted[k];
    binned = economy.binned; scrap = economy.scrap; organic = economy.organic; levelSum = sumLevels(); round = economy.round;
    restoration = economy.restoration; cleared = economy.cleared; won = economy.won; message = economy.message;
    px = p.x; py = p.y; hx = headX; hy = headY; down = view.broom.down; thrust = view.broom.thrust;
  }

  function update(view, economy, dt) {
    const p = view.player, b = view.broom, yaw = p.yawSim, fx = Math.cos(yaw), fy = Math.sin(yaw);
    const headX = p.x + fx * (BROOM.reach + b.thrust), headY = p.y + fy * (BROOM.reach + b.thrust);
    frame.events.length = 0;
    frame.load = clamp01(b.load); frame.suction = clamp01(view.suckVis); frame.prog = clamp01(view.prog);
    frame.headGreen = greenAt(view, headX, headY); frame.footGreen = greenAt(view, p.x, p.y);
    const cx = view.col.x - p.x, cy = view.col.y - p.y, cd = Math.hypot(cx, cy);
    frame.suctionDist = cd;
    frame.suctionPan = cd > 1 ? (cx * Math.sin(p.yaw) - cy * Math.cos(p.yaw)) / cd : 0;   // the player's right is (sin yaw, -cos yaw)

    frame.x = p.x; frame.y = p.y; frame.yaw = p.yaw; frame.blowing = clamp01(view.blowing || 0); frame.blowPower = view.blower ? view.blower.power : 1;
    frame.blownPieces = frame.blowing > 0.05 ? cone(view, fx, fy) : 0; listen(view); jetNow(view); gustNow(view.gust); holeNow(view.hole);
    const inAir = frame.height > JET.air; if (inAir) frame.blowing = frame.blownPieces = 0;

    // A room swept clean. The sim's own count never moves on a load, so it is heard even when so much went at once that the rest looks like one
    const swept = !fresh && !!view.building && view.building.events > roomEvents;
    const pulsed = !fresh && !!view.pulse && view.pulse.count > pulses, blast = () => { emit('pulse').strength = clamp01(view.pulse.hit / PULSE.full); };      // likewise: the count is never loaded or reset
    const blown = !fresh; if (fresh) drained = false;
    if (fresh || jumped(view, economy, dt)) {                // shown as found
      if (blown) { gustCounts(view.gust); holeCounts(view.hole); } fresh = false; frame.pushSpeed = frame.walkSpeed = frame.movingPieces = 0; frame.movingMix.fill(0); frame.ivyNear = 0;
      breathe(view, null); jetAsFound(view.jet); remember(view, economy, headX, headY); if (swept) emit('room-clean').kind = view.building.done; if (pulsed) blast(); return frame;
    }

    breathe(view, dt); if (swept) emit('room-clean').kind = view.building.done;      // kind: rooms clean so far
    if (economy.round > round) emit('mess-arrived');
    else {
      const gain = bankedEvents(view, economy);
      const learned = view.pulse && view.pulse.owned && !pulseOwned || view.gust && view.gust.owned && !gustOwned || view.hole && view.hole.owned && !holeOwned;      // these have cues of their own
      if (!learned && sumLevels() > levelSum && (economy.scrap < scrap + gain || economy.organic < organic || (economy.uranium || 0) < uranium)) emit('bought');      // hedgehogs' lessons cost organic matter, the upgrades of the pulse and the gust uranium
    }
    if (pulsed) blast(); pulseEvents(view, economy, dt); gustCounts(view.gust); gustEvents(view, economy, dt); holeCounts(view.hole); holeEvents(view, economy, dt); foundEvents(view);
    if (view.building) { if (economy.pots > pots) emit('potted'); }
    else for (let k = 0; k < PLANTS.length; k++) if (economy.planted[k] > lastPlanted[k]) emit('planted').kind = k;
    if (economy.message && economy.message !== message) emit('refused');
    if (view.helpers && view.helpers.n > lastBurrows) emit('dug');
    const nosed = helped() - lastHelped; if (nosed > 0) { const e = emit('helper-banked'); e.strength = Math.max(0.3, loudness(cd, 900)); e.pan = frame.suctionPan * 0.7; }
    if (toolOf(view) !== lastTool) emit('tool-swap').kind = toolOf(view);
    const ghost = ghostOf(view); if (ghost >= 0 && ghost !== lastGhost) emit('ghost').kind = ghost;      // 1: it may go here
    const way = gate(); if (way && !lastGate) emit('gate-prompt').strength = way.open || way.back ? 1 : 0.5;
    const quarter = quarterOf(economy); if (quarter > lastQuarter && quarter < 4) emit('milestone').kind = quarter;      // the last quarter is "won"

    if (inAir) { /* lifted off: the broom is not heard leaving the ground, nor finishing its flick */ }
    else if (b.thrust > 0 && thrust === 0) {                      // let go: from the first bit of travel, how fast the jab is
      const u = Math.min(4, Math.max(1, Math.round(dt / DT))) * DT / STROKE_OUT;
      const speed = 2 * Math.max(SHORTEST_FLICK, b.thrust / (u * (2 - u))) / STROKE_OUT;
      if (!down) emit('sweep-down');
      emit('flick').strength = clamp01(0.65 * speed / 1100 + 0.35 * b.halfWidth / 70);
    } else if (b.down && !down) emit('sweep-down');
    else if (!b.down && down) emit('sweep-lift').afterFlick = b.thrust > 0 || thrust > 0;

    jetEvents(view.jet, dt);

    if (economy.cleared && !cleared) emit('cleared');
    if (economy.won && !won) emit('won');

    if (dt > 0) {
      const push = b.down && down && !inAir ? Math.hypot(headX - hx, headY - hy) / dt : 0;
      frame.pushSpeed = b.down && !inAir ? frame.pushSpeed + (push - frame.pushSpeed) * (1 - Math.exp(-dt / SMOOTH.push)) : 0;
      if (frame.pushSpeed < 0.5) frame.pushSpeed = 0;
      frame.walkSpeed += (Math.hypot(p.x - px, p.y - py) / dt - frame.walkSpeed) * (1 - Math.exp(-dt / SMOOTH.walk));
      if (frame.walkSpeed < 0.5 || inAir) frame.walkSpeed = 0;
      const n = economy.round > round ? 0 : Math.min(sampled, view.N), ease = 1 - Math.exp(-dt / SMOOTH.moving), mix = frame.movingMix;
      const lo = (MOVING * dt) ** 2, hi = (IMPOSSIBLE * dt) ** 2, each = n ? view.N / n * ease : 0;
      let total = 0;
      for (let t = 0; t < mix.length; t++) mix[t] *= 1 - ease;
      for (let i = 0; i < n; i++) {
        const dx = view.X[i] - lastX[i], dy = view.Y[i] - lastY[i], d2 = dx * dx + dy * dy;
        if (d2 > lo && d2 < hi) mix[view.SH[i] | 0] += each;
      }
      for (let t = 0; t < mix.length; t++) { if (mix[t] < 0.01) mix[t] = 0; total += mix[t]; }
      frame.movingPieces = total;
    }
    remember(view, economy, headX, headY);
    return frame;
  }
  return { update, reset() { fresh = true; } };
}
