// The office (level 5): floor, walls, ceiling, lamps, windows, the way out, potted plants, and the fumes, room by room.
//
// It also keeps the map of the rooms' air that the shared fog reads (kit.setAir, see gfx/gl.js): how much haze hangs over each spot and
// how much lamp light falls there. Draws: opaque floor 1, shell 1, plants 3; shadow 4; transparent specks 1, wisps 1, pot ring 1.
// Colours are in look.office and look.airMap (LEVEL_LOOK[5]).
// The pyramid's floors (levels 6 and 7, plan kind 'grid') are drawn by the same shaders, with a stone floor, sandstone walls, the lift shaft
// (_building_core.js: opaque 1), the oxygen unit on the wall (_building_charger.js: opaque 1, shadow 1, transparent 2), the pots the player puts
// down (plants 3, shadow 3, none while there are none), the chutes in the walls (_building_slits.js: opaque 1, shadow 1, transparent 2), the supply closet's
// door (_building_closet.js: opaque 1, shadow 1, transparent 1), the lockers and notice boards (_building_lockers.js: opaque 1, 2 once ivy is planted,
// shadow 1, transparent 1), the windows (_building_windows.js: opaque 1, transparent 1), and rings where the carried collector would stand (transparent 2).
import { building } from '../building.js';
import { buildShell, buildCasters, lampList, MAT, STRIDE } from './_building_shell.js';
import { buildGrid, gridCasters, gridLamps, lampGlsl } from './_building_grid.js';
import { createCore, coreDoors } from './_building_core.js';
import { createFittings } from './_building_fittings.js';
import { createScreens } from './_building_screens.js';
import { createPlants } from './_building_plants.js';
import { createCharger, floorMark } from './_building_charger.js';
import { createSlits, slitMark } from './_building_slits.js';
import { createLockers } from './_building_lockers.js';
import { createWindows, bakeDaylight, floorDay } from './_building_windows.js';
import { createCloset, closetSign, ART as CLOSET } from './_building_closet.js';

const ART = {
  shell: {                                 // cm
    tile: 60,                              // ceiling grid
    areaPerLamp: 90000, corridorPitch: 300,            // cm² of a room per lamp; between the lamps of the corridor's two rows (a multiple of 60)
    lamp: { rim: 3, drop: 1.6 },           // metal edge; how far a lamp hangs below the tiles
    skirt: { height: 10, thick: 1.2 },
    casing: { width: 7, proud: 2, lining: 0.8 },       // door frames: width on the wall, how far they stand out, thickness in the opening
    door: { height: 210 },
    window: { sillZ: 90, head: 210, width: 120, pitch: 230, depth: 16, frame: 5, transom: 30, sill: 5 },     // pitch: about one per so many cm of wall, 2 to 3 a room; sill: how far it stands out
    exit: { half: 85, height: 215, thick: 4, rail: 9, reach: 600 },                 // the double doorway; its leaves; how far the ground outside goes
    floorPast: 5,                          // the floor runs this far under the outer walls
    core: {                                // the lift shaft of a grid plan; its radius is the plan's
      lone: [0, 90, 180, 270],                       // degrees from +x: where the doors are when one room goes all round it (else one per room, on its diagonal)
      door: 84, height: 205, gap: 60,      // the doorway, measured round the drum; how wide the leaves open
      frame: 6, proud: 2,                  // width of the frame; how far it stands out
      ring: { height: 4, proud: 1.5 },     // at the floor and at the ceiling
      bar: { width: 30, height: 6, gap: 4, proud: 1.5 },         // the light above a door; gap: above the frame
      leaf: { back: 3.5, thick: 2.5, seam: 0.25 },               // how far behind the drum's face; half the dark line between the two
      depth: 7, sill: 0.6,                 // of the doorway, drum to cabin; height of the metal threshold
      cabin: { height: 214, back: 22, panel: 19, rail: 92 },     // its ceiling; its back wall from the shaft's middle; width of its panels; its handrail
      sides: 120,                          // of the drum
      slide: 0.8,                          // s to open
      shine: { power: 26, line: 2.0, mirror: 0.55, matt: 0.55 }, // brushed metal: narrowness and strength of the lamps' streaks; of the room in it; its plain share
      wallIn: 2.5, skirtIn: 3.5,           // walls end this far inside the drum's face, skirting that much sooner
    },
  },
  casterInset: 3,
  casterHeight: 70,                        // walls count as this tall for shadows: their shadow is about a third of it wide
  air: {
    cell: 12.5,                            // cm per texel of the haze map
    doorBlend: 75,                         // haze of the two sides mixes over this distance from a doorway
    lampSpread: 150, lampDepth: 0.55,      // cm a lamp reaches; how uneven its light is on the floor (0 even)
  },
  flicker: {                               // of one lamp in foul air; all of it is gone in clear air
    level: [0.55, 1.0],                    // steady brightness, from lamp to lamp
    dead: 0.14, deadLevel: 0.10,           // share of lamps that hardly burn
    rate: 1.3, dip: [0.60, 0.72], depth: 0.75,         // noise steps per second (fewer than 0.7 dips a second); noise range of a dip; how deep
    buzz: 0.06, buzzRate: 9,               // a faint tremble, too small to be a flash
  },
  occlusion: { cell: 6.25, reach: 20, corner: 0.5, pot: 0.55, potReach: 7, walls: 0.75, floor: 0.9, ceiling: 0.8 },    // soft darkness in corners: cm; share at the corner; round pots; how much shows on each
  floor: {
    tile: 50, tone: 0.13, seam: 0.80, fibre: 0.30,     // carpet: cm; brightness from tile to tile; at the seams; of the pile
    stainScale: 95, stain: 0.72,           // cm; strength in a foul room
    gloss: 0.26, blur: 14,                 // the lamps mirrored in the corridor's vinyl: strength, softness (cm)
    rimSpec: 0.5,
  },
  wall: { grime: [0.10, 0.80], grimeTop: 55, roller: 0.05 },        // in clear / foul air; cm over which it thins out upwards
  ceil: { bar: 1.3, holes: 0.16, tone: 0.06, stain: 0.75 },          // half width of the grid's bars, cm; pinholes; tile to tile; in a foul room
  stone: {                                 // the floor of a grid plan
    tile: 50, tone: 0.65, joint: 0.35,     // cm; how much tiles differ; half a joint, cm
    vein: 0.10, gloss: 0.20, blur: 16,     // cloudiness; the lamps mirrored in it: strength, softness (cm)
    pool: { reach: 120, spread: 0.45, soft: 16 },      // light from an open lift: cm; widening per cm; softness of its sides, cm
  },
  sandstone: { course: 50, block: 100, joint: 0.35, line: 0.86, band: 0.42 },        // the walls of a grid plan: size of the blocks, half a joint (cm); how dark it is; how much of the darker layers shows
  place: { z: [2.5, 10], flare: 1.5, floorZ: 1.2, alpha: 0.9, fill: 0.16, pulse: 0.3, rate: 3.6 },         // where the carried collector would stand: band of light, cm; cm wider at the top; height, opacity of the glow inside it; the pulse
  day: { reach: 110, exitReach: 190 },     // cm the daylight comes in from a window wall / from the way out
  pot: { rim: 18, belly: 16, foot: 11.5, height: 34, soil: 30.5, sides: 28, spec: 0.7, power: 60 },    // cm; highlight
  plant: {
    height: 108, sprout: 11, vary: [0.88, 1.06],       // cm above the soil, grown and just planted; from plant to plant
    seed: 77, youngLeaf: 1.1, sway: 1.3, swayRate: 0.8, wallGap: 6.5, wallSoft: 5,         // extra leaf size when young; cm; radians per second; cm kept from walls, softness of that
    upright: { stems: 3, leaves: 11, length: 0.27, width: 0.066 },      // rubber plant; lengths are shares of `height`, width is half a leaf's
    arching: { stalks: 17, length: 0.25, width: 0.095 },                // philodendron
  },
  specks: { count: 1500, size: [0.22, 0.65], alpha: 0.75, drift: 26, rate: 0.10, dust: 0.06, dustAlpha: 0.35, near: [25, 70] },   // at 1 − air = 1; cm; opacity; cm of wandering; radians/s; share that stays as pale dust in clear air; cm from the eye over which they fade in
  wisps: { count: 110, size: [35, 75], alpha: 0.17, drift: 30, rate: 0.09, near: [110, 260], edge: 40, squash: 0.6 },              // the same; edge: cm over which they fade out at walls and floor
  ring: { radius: 19.2, z: [24, 37], bareZ: [1, 14], alpha: 0.85, pulse: 0.25, rate: 4.4 },         // the band of light round the pot about to be planted; bareZ: on the bare floor, where the pot is yet to come
};

const OFFICE_AREA = 1830104;               // cm² of the office's rooms, for which specks.count and wisps.count were set

export function createBuilding(ctx) {
  const { gl, look, layout, kit } = ctx, B = building, g = kit.glsl, A = ART, C = look.office, K = layout.collector, { W, H } = layout.world, { clamp01, mix } = kit;
  if (!B) throw new Error('this level has no building');
  const grid = B.kind === 'grid', K0 = B.closet || null, own0 = B.zones.length;      // the supply closet; its number among the rooms in the map of the air, after the last
  const corridor = B.zones[0], c0 = corridor.y0 - B.wall, c1 = corridor.y1 + B.wall, exitY = (corridor.y0 + corridor.y1) / 2;
  const lamps = (grid ? gridLamps : lampList)(B, A.shell), NL = lamps.length, burning = lamps.all || lamps, levels = new Float32Array(burning.length).fill(1), shown = new Float32Array(NL);      // burning: what the light is worked out from; shown: the brightness of those that hang there
  const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

  // ───────────── The map of the air ─────────────
  // Every texel belongs to the room whose wall is nearest; round a doorway the two sides mix. Lamp light: each room's lamps, evened out so
  // that a room with all lamps burning averages 1.
  const AW = Math.round(W / A.air.cell), AH = Math.round(H / A.air.cell), NT = AW * AH, map = new Float32Array(NT * 2);
  // The supply closet has clear air and a lamp of its own. At its doorway the clean air spills out, `leak`, as far as its doors are open.
  const own = new Uint8Array(NT), other = new Uint8Array(NT), share = new Float32Array(NT), leak = K0 && new Float32Array(NT), places = K0 ? [...B.zones, K0] : B.zones, light = places.map(() => new Float32Array(NT));
  const inCloset = (x, y) => !!K0 && x > (K0.x0 + K0.ex0) / 2 && x < (K0.x1 + K0.ex1) / 2 && y > (K0.y0 + K0.ey0) / 2 && y < (K0.y1 + K0.ey1) / 2;      // to the middle of its walls
  const byZone = places.map((_, z) => burning.map((l, i) => i).filter(i => burning[i].zone === z)), reach = byZone.map(L => L.map(() => new Float32Array(NT)));
  const inZone = (x, y) => {              // nearest rectangle; walls are split down the middle
    let best = 0, d = 1e9; B.zones.forEach((Z, z) => { const e = Math.hypot(Math.max(Z.x0 - x, 0, x - Z.x1), Math.max(Z.y0 - y, 0, y - Z.y1)); if (e < d) { d = e; best = z; } }); return best;
  };
  places.forEach((Z, z) => {
    let sum = 0, n = 0; const L = byZone[z], R2 = 2 * A.air.lampSpread ** 2;
    for (let t = 0; t < NT; t++) {
      const x = (t % AW + 0.5) * W / AW, y = ((t / AW | 0) + 0.5) * H / AH, inside = x > Z.x0 && x < Z.x1 && y > Z.y0 && y < Z.y1; let s = 0;
      L.forEach((i, k) => { s += reach[z][k][t] = Math.exp(-((x - burning[i].x) ** 2 + (y - burning[i].y) ** 2) / R2); }); if (inside) { sum += s; n++; }
    }
    for (const r of reach[z]) for (let t = 0; t < NT; t++) r[t] *= n / sum;
  });
  const doorways = B.doors.map(D => { const e = D.thick / 2 + 5, s = D.along === 'x' ? [0, e] : [e, 0]; return { ...D, a: inZone(D.x - s[0], D.y - s[1]), b: inZone(D.x + s[0], D.y + s[1]) }; });      // a, b: the rooms it joins
  for (let t = 0; t < NT; t++) {
    const x = (t % AW + 0.5) * W / AW, y = ((t / AW | 0) + 0.5) * H / AH; own[t] = other[t] = inCloset(x, y) ? own0 : inZone(x, y);
    if (K0 && own[t] !== own0) { const D = K0.door, v = (D.x - x) * D.nx + (D.y - y) * D.ny, u = Math.abs((x - D.x) * D.ny - (y - D.y) * D.nx); if (v > 0) leak[t] = 1 - smooth(0, CLOSET.spill, Math.hypot(Math.max(0, u - D.half + 12), v)); }
    for (const D of doorways) {
      const [u, v] = D.along === 'x' ? [x - D.x, y - D.y] : [y - D.y, x - D.x], d = Math.hypot(Math.max(0, Math.abs(u) - D.half + 12), v), m = 0.5 * (1 - smooth(0, A.air.doorBlend, d));
      if (m > share[t] && (own[t] === D.a || own[t] === D.b)) { share[t] = m; other[t] = own[t] === D.a ? D.b : D.a; }
    }
  }
  function noise(x) { const i = Math.floor(x), f = x - i, h = n => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); }; return mix(h(i), h(i + 1), f * f * (3 - 2 * f)); }
  function lampLevel(seed, time, air) {   // a pure function of time
    if (air >= 0.999) return 1;
    const F = A.flicker, q = (seed * 7.7) % 1; let v = F.deadLevel;
    if (q >= F.dead) v = mix(F.level[0], F.level[1], (seed * 3.3) % 1) * (1 - F.depth * smooth(F.dip[0], F.dip[1], noise(time * F.rate + seed * 531)));
    return mix(v * (1 - F.buzz * noise(time * F.buzzRate + seed * 77)), 1, air * air * (3 - 2 * air));
  }
  const airs = new Float32Array(places.length).fill(-1); let ajar = -1, bright = -1; if (K0) airs[own0] = 1;
  function breathe(view) {
    const rooms = view.building.rooms; let changed = false;
    if (K0) { const o = view.building.closet.open, b = mix(CLOSET.light.foul, CLOSET.light.clear, clamp01(view.prog)); if (o !== ajar || Math.abs(b - bright) > 1e-3) { ajar = o; bright = b; changed = true; } }
    for (let z = 0; z < rooms.length; z++) if (Math.abs(rooms[z].air - airs[z]) > 1e-4) { airs[z] = rooms[z].air; changed = true; }
    for (let i = 0; i < burning.length; i++) { const l = lampLevel(burning[i].seed, view.time, clamp01(airs[burning[i].zone])); if (Math.abs(l - levels[i]) > 1e-3) { levels[i] = l; changed = true; } }
    if (!changed) return;
    const k = A.air.lampDepth;
    for (let z = 0; z < light.length; z++) { const out = light[z], L = byZone[z]; out.fill(1 - k); for (let j = 0; j < L.length; j++) { const r = reach[z][j], v = levels[L[j]] * k; for (let t = 0; t < NT; t++) out[t] += r[t] * v; }
      const mean = L.reduce((s, i) => s + levels[i], 0) / L.length, dim = (1 - k) * (1 - mean); for (let t = 0; t < NT; t++) out[t] -= dim; if (z === own0) for (let t = 0; t < NT; t++) out[t] *= bright; }      // the even part dims with the room's lamps too
    for (let t = 0; t < NT; t++) { const a = own[t], b = other[t], m = share[t]; map[t * 2] = 1 - (airs[a] + (airs[b] - airs[a]) * m); map[t * 2 + 1] = light[a][t] + (light[b][t] - light[a][t]) * m;
      if (K0 && leak[t] > 0) { const m1 = leak[t] * ajar; map[t * 2] *= 1 - m1; map[t * 2 + 1] += (light[own0][t] - map[t * 2 + 1]) * m1; } }
    kit.setAir(AW, AH, map);
  }

  // ───────────── Darkness in the corners, baked once: distance to walls and pots ─────────────
  const O = A.occlusion, OW = Math.round(W / O.cell), OH = Math.round(H / O.cell), dark = new Uint8Array(OW * OH * 2), occTex = gl.createTexture();
  for (let j = 0; j < OH; j++) for (let i = 0; i < OW; i++) {
    const x = (i + 0.5) * W / OW, y = (j + 0.5) * H / OH; let open = 1, round = 1; const by = d => { if (d < O.reach * 4) open *= 1 - O.corner * Math.exp(-Math.max(d, 0) / O.reach); };
    by(x); by(y); by(W - x); by(H - y); for (const w of B.walls) by(Math.hypot(Math.max(w.x0 - x, 0, x - w.x1), Math.max(w.y0 - y, 0, y - w.y1))); if (B.core) by(Math.hypot(x - B.core.x, y - B.core.y) - B.core.r);
    for (const q of B.pots) { const d = Math.hypot(x - q.x, y - q.y) - A.pot.foot; if (d < 40) round *= 1 - O.pot * Math.exp(-Math.max(d, 0) / O.potReach); }
    dark[(j * OW + i) * 2] = Math.round(255 * open); dark[(j * OW + i) * 2 + 1] = Math.round(255 * round);      // the pots darken only the floor
  }
  gl.bindTexture(gl.TEXTURE_2D, occTex); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, OW, OH, 0, gl.RG, gl.UNSIGNED_BYTE, dark);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);

  let plants = null, charger = null, slits = null, fittings = null, screens = null, closet = null, lockers = null, boards = null;      // boards: over each of the lift's doors, see below       // the pyramid's are made in the first update: how many pots there can be is only known there
  // The pyramid's pots come and go: their darkness on the floor is worked out again when one does
  function darken(pots) {
    const far = A.pot.foot + 40, cx = W / OW, cy = H / OH; for (let t = 1; t < dark.length; t += 2) dark[t] = 255;
    for (let k = 0; k < pots.n; k++) {
      if (pots.G[k] < 0) continue; const X = pots.X[k], Y = pots.Y[k];
      for (let j = Math.max(0, Math.floor((Y - far) / cy)), j1 = Math.min(OH - 1, Math.ceil((Y + far) / cy)); j <= j1; j++) for (let i = Math.max(0, Math.floor((X - far) / cx)), i1 = Math.min(OW - 1, Math.ceil((X + far) / cx)); i <= i1; i++) {
        const d = Math.hypot((i + 0.5) * cx - X, (j + 0.5) * cy - Y) - A.pot.foot, t = (j * OW + i) * 2 + 1; if (d < 40) dark[t] = Math.round(dark[t] * (1 - O.pot * Math.exp(-Math.max(d, 0) / O.potReach)));
      }
    }
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, occTex); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, OW, OH, gl.RG, gl.UNSIGNED_BYTE, dark);
  }

  // ───────────── GLSL shared by floor and shell ─────────────
  const D = C.day, pair = p => `mix(${g(p.polluted)}, ${g(p.restored)}, uProg)`;
  const NEAR = K0 ? `// 1 in the supply closet, to the middle of its walls; the way from p to its outside
float inCloset(vec2 p){ vec2 d = abs(p - ${g([(K0.x0 + K0.ex0 + K0.x1 + K0.ex1) / 4, (K0.y0 + K0.ey0 + K0.y1 + K0.ey1) / 4])}) - ${g([(K0.x1 + K0.ex1 - K0.x0 - K0.ex0) / 4, (K0.y1 + K0.ey1 - K0.y0 - K0.ey0) / 4])}; return step(max(d.x, d.y), 0.0); }
float toCloset(vec2 p){ return length(max(abs(p - ${g([(K0.ex0 + K0.ex1) / 2, (K0.ey0 + K0.ey1) / 2])}) - ${g([(K0.ex1 - K0.ex0) / 2, (K0.ey1 - K0.ey0) / 2])}, 0.0)); }
` : '';
  const OPEN = NEAR + `
uniform sampler2D uOcc;
float open(vec2 p, float amount){ return mix(1.0, textureLod(uOcc, p/${g([W, H])}, 0.0).r, amount); }
`, COMMON = OPEN + (grid ? 'vec3 dayLight(){ return vec3(0.0); }\nvec3 daylight(vec2 p){ return vec3(0.0); }\nvec3 outside(vec3 r){ return vec3(0.0); }\n' : `vec3 dayLight(){ return ${pair(D.horizon)}*${pair(D.wash)}; }
// Daylight that comes in: strongest under the windows and at the way out
vec3 daylight(vec2 p){
  float w = exp(-max(min(p.y, ${g(H)} - p.y), 0.0)/${g(A.day.reach)});
  vec2 e = vec2(max(p.x, 0.0), max(abs(p.y - ${g(exitY)}) - ${g(A.shell.exit.half * 0.6)}, 0.0)*2.5); w = max(w, 1.3*exp(-length(e)/${g(A.day.exitReach)}));
  return dayLight()*w;
}
// The world outside, by direction only, so it lies infinitely far away
vec3 outside(vec3 r){
  vec3 c = mix(${pair(D.horizon)}, ${pair(D.zenith)}, smoothstep(0.0, 0.6, r.z));
  float a = atan(r.y, r.x)*14.0, h = 0.02 + 0.075*hash21(vec2(floor(a), 3.0)) + 0.03*hash21(vec2(floor(a*2.7), 8.0)), e = fwidth(r.z) + 0.002;
  c = mix(${pair(D.roofs)}, c, smoothstep(h - e, h + e, r.z));
  c = mix(mix(${pair(D.roofs)}, ${g(C.concrete)}, 0.35)*0.85, c, smoothstep(-0.05, 0.0, r.z));
  return c*${pair(D.gain)};
}
`);
  const core = B.core ? createCore(ctx, B, A.shell, lamps, OPEN) : null;

  // ───────────── Floor: from the rim of the one hole in it to under the outer walls ─────────────
  // Same construction as the ground's: the hole is geometry, not `discard`. It is `view.pit`: the collector's intake, or the black hole
  // while that is open (parts/hole.js draws what is inside it).
  const past = A.shell.floorPast, floorAt = [K.x, K.y];
  function fan(cx, cy) {                   // its vertices with the hole at cx, cy: unit direction, cm to the outer edge. Worked out again only when a carried collector is set down
    const corners = [[-past, -past], [W + past, -past], [W + past, H + past], [-past, H + past]].map(([x, y]) => Math.atan2(y - cy, x - cx)), v = [];
    for (const a of [...Array.from({ length: 96 }, (_, i) => -Math.PI + (i + 0.5) / 96 * 2 * Math.PI), ...corners].sort((a, b) => a - b)) {
      const c = Math.cos(a), s = Math.sin(a), far = Math.min(c > 0 ? (W + past - cx) / c : c < 0 ? (-past - cx) / c : 1e9, s > 0 ? (H + past - cy) / s : s < 0 ? (-past - cy) / s : 1e9);
      v.push(c, s, 0, c, s, far);
    }
    return new Float32Array(v);
  }
  const floorBuf = kit.buffer(fan(K.x, K.y)), fi = []; for (let i = 0, n = 100; i < n; i++) { const j = (i + 1) % n; fi.push(2 * i, 2 * i + 1, 2 * j + 1, 2 * i, 2 * j + 1, 2 * j); }
  const floorMesh = kit.mesh({ attributes: [{ loc: 0, size: 3, buffer: floorBuf }], index: new Uint16Array(fi) });
  const F = A.floor, LC = look.collector, lampRow = lamps.filter(l => l.zone === 0), pitch = A.shell.corridorPitch;
  // What the floor is made of: sets c, the colour, and extra, the lamps mirrored in it
  const closetLamp = lamps.find(l => l.zone === own0), ST = A.stone, mirrored = grid ? lampGlsl(kit, B, A.shell, lamps) : '', NW = grid && B.windows ? B.windows.length : 0;
  const SURFACE = grid ? `
  bool hall = false; vec3 c, extra = vec3(0.0);
  ivec2 cr = roomCell(vP); vec2 cell = vec2(cr), q = vP - vec2(COL[cr.x].x, ROW[cr.y].x), size = vec2(COL[cr.x].y, ROW[cr.y].y); bool sill = q.x > size.x || q.y > size.y;
  if (sill) { vec2 e = vec2(min(q.x > size.x ? q.x - size.x : 1e3, q.y > size.y ? q.y - size.y : 1e3)); e.y = ${g(B.wall)} - e.x; c = ${g(C.sill || C.strip)}*(0.88 + 0.16*big + 0.08*mid)*mix(0.7, 1.0, smoothstep(${g(ST.joint)}, ${g(ST.joint)} + px, min(e.x, e.y))); }      // one slab in a doorway
  else {
    vec2 id = floor(q/${g(ST.tile)}), t = fract(q/${g(ST.tile)}), e = min(t, 1.0 - t)*${g(ST.tile)}; float h = hash21(id + cell*17.0);
    c = mix(${g((C.slab || C.carpet)[0])}, ${g((C.slab || C.carpet)[1])}, mix(0.5, h, ${g(ST.tone)}));
    vec2 w = vP + h*300.0; float cloud = vnoise(w/vec2(34.0, 13.0) + 1.5*vnoise(w/19.0)); c *= 1.0 + ${g(ST.vein)}*(cloud - 0.5)*2.0 + 0.10*(fine - 0.5)*(1.0 - smoothstep(1.0, 4.0, px));
    float joint = smoothstep(${g(ST.joint)} - 0.5*px, ${g(ST.joint)} + 0.5*px, min(e.x, e.y)); c = mix(mix(c, ${g(C.grout || C.strip)}, min(1.0, ${g(ST.joint * 2)}/px)), c, joint);
    vec3 r = reflect(-v, n); vec2 up = vP + r.xy/max(r.z, 0.02)*${g(B.height)};        // where the mirrored ray meets the ceiling
    float b = ${g(ST.blur)}*(1.0 + 0.6*cloud);
    float m = lampsAt(up, cr, b), f = 0.12 + 0.88*pow(1.0 - clamp(v.z, 0.0, 1.0), 4.0);
    ${B.core ? `vec2 along = up - vP, mc = ${g([B.core.x, B.core.y])} - vP; m *= smoothstep(${g(B.core.r - 6)}, ${g(B.core.r + 6)}, length(mc - along*clamp(dot(mc, along)/max(dot(along, along), 1e-3), 0.0, 1.0)));      // the shaft in between` : ''}
    ${lamps.lost && lamps.lost.length ? `{ vec2 h = ${g([A.shell.tile * 1.5, A.shell.tile])}, d; ${lamps.lost.map(o => `d = abs(up - ${g([o.x, o.y])})/h; m *= step(1.0, max(d.x, d.y));`).join(' ')} }      // no lamp where the supply closet stands` : ''}
    ${K0 ? `if (inCloset(vP) > 0.5) { vec2 k = abs(up - ${g([closetLamp.x, closetLamp.y])}) - ${g([A.shell.tile, A.shell.tile / 2])}; m = (1.0 - smoothstep(-b, b, k.x))*(1.0 - smoothstep(-b, b, k.y)); c = mix(c, ${g(CLOSET.paint.floor)}*(0.94 + 0.12*h + 0.06*(cloud - 0.5)), ${g(CLOSET.paint.floorShare)}*joint)*${g(CLOSET.tint)}; }` : ''}
    extra = mix(${g(C.lampClear)}, ${g(C.lampFoul)}*0.5, haze)*(m*f*${g(ST.gloss)}*joint*(0.8 + 0.4*h)*(1.0 - 0.6*haze));
  }` : `  bool hall = vP.y > ${g(c0)} && vP.y < ${g(c1)}; vec3 c, extra = vec3(0.0);
  if (hall) {
    c = ${g(C.vinyl)}*(0.93 + 0.10*big + 0.05*mid);
    c *= 1.0 + 0.16*(fine - 0.5)*(1.0 - smoothstep(1.0, 4.0, px));                                     // flecks
    float walk = 1.0 - smoothstep(20.0, 75.0, abs(vP.y - ${g(exitY)}) + 18.0*(mid - 0.5)); c *= 1.0 - 0.07*walk;             // worn dull down the middle
    float seam = abs(mod(vP.x, 200.0) - 100.0); c *= mix(0.82, 1.0, smoothstep(0.3, 0.6 + px, seam));
    vec3 r = reflect(-v, n); vec2 q = vP + r.xy/max(r.z, 0.02)*${g(B.height)};                         // where the mirrored ray meets the ceiling
    float b = ${g(F.blur)}*(1.0 + 0.5*mid); vec2 e = vec2(abs(mod(q.x - ${g(lampRow[0].x)} + ${g(pitch / 2)}, ${g(pitch)}) - ${g(pitch / 2)}) - ${g(A.shell.tile)}, abs(abs(q.y - ${g(exitY)}) - ${g(A.shell.tile)}) - ${g(A.shell.tile / 2)});
    float m = (1.0 - smoothstep(-b, b, e.x))*(1.0 - smoothstep(-b, b, e.y))*step(0.0, q.x)*step(q.x, ${g(W)}), f = 0.10 + 0.9*pow(1.0 - clamp(v.z, 0.0, 1.0), 4.0);
    extra = mix(${g(C.lampClear)}, ${g(C.lampFoul)}*0.5, haze)*(m*f*${g(F.gloss)}*(1.0 - 0.45*walk)*(1.0 - 0.6*haze));
  } else {
    vec2 id = floor(vP/${g(F.tile)}), t = fract(vP/${g(F.tile)}); float h = hash21(id), way = mod(id.x + id.y, 2.0);
    c = mix(${g(C.carpet[0])}, ${g(C.carpet[1])}, 0.65*h + 0.35*big)*(1.0 + ${g(F.tone)}*(way - 0.5));
    vec2 w = way > 0.5 ? vP.yx : vP; float rib = vnoise(vec2(w.x*0.35, w.y*1.6)), near = 1.0 - smoothstep(0.4, 1.6, px);
    c *= 1.0 + ${g(F.fibre)}*((rib - 0.5)*near + (fine - 0.5)*0.5*(1.0 - smoothstep(1.0, 4.0, px)));
    vec2 e = min(t, 1.0 - t)*${g(F.tile)}; c *= mix(${g(F.seam)}, 1.0, smoothstep(0.0, 0.7 + px, min(e.x, e.y)));
  }`;
  const STRIP = grid ? '' : `  float strip = min(abs(vP.y - ${g(c0)}), abs(vP.y - ${g(c1)})); c = mix(${g(C.strip)}*(0.8 + 0.3*vnoise(vec2(vP.x*0.05, vP.y*4.0))), c, smoothstep(1.8, 2.0 + px, strip));   // metal bars in the doorways
`;
  // Light from the open lift, one patch before each door
  const POOL = core ? core.doors.map(a => `{ vec2 d = vP - ${g([B.core.x, B.core.y])}; float f = dot(d, ${g([Math.cos(a), Math.sin(a)])}) - ${g(B.core.r)}, s = abs(dot(d, ${g([-Math.sin(a), Math.cos(a)])})), h = ${g(A.shell.core.gap / 2)} + ${g(ST.pool.spread)}*f, k = ${g(ST.pool.soft)}*(0.35 + max(f, 0.0)*0.02);
    if (f > -8.0) pool += (1.0 - smoothstep(h - k, h + k, s))*pow(1.0 - clamp(f/${g(ST.pool.reach)}, 0.0, 1.0), 1.4); }`).join('\n  ') : '';
  const MARK = grid ? floorMark(kit, K0) : { uniforms: '', paint: '' }, NS = grid && B.slits ? B.slits.length : 0;
  if (NS) { const m = slitMark(kit, NS); MARK.uniforms += m.uniforms; MARK.paint += m.paint; }
  const floor = kit.program('office floor', `
layout(location=0) in vec3 aPos; out vec2 vP; uniform vec4 uCol;      // unit direction; 0 at the hole, else cm from its middle
void main(){ vP = uCol.xy + aPos.xy*(aPos.z > 0.0 ? aPos.z : uCol.z); gl_Position = uVP*vec4(vP, 0.0, 1.0); }`, COMMON + `
in vec2 vP; out vec4 o; uniform vec4 uCol;                             // collector x, y, hole radius, reach (below 0: there is no collector here)
${core ? 'uniform float uLift;\n' : ''}${MARK.uniforms}${mirrored}${NW ? floorDay(kit, look, layout.world) : ''}void main(){
  vec3 wp = vec3(vP, 0.0), n = vec3(0.0, 0.0, 1.0), toEye = uEye - wp, v = normalize(toEye); float dist = length(toEye), haze = airAt(vP).r;
  float px = max(length(dFdx(vP)), length(dFdy(vP))), sh = sunShadow(wp, n), big = vnoise(vP/${g(F.stainScale)}), mid = vnoise(vP/21.0 + 7.0), fine = vnoise(vP/3.1);
${SURFACE}
  float st = smoothstep(0.52, 0.80, big*0.65 + mid*0.35 + 0.10*(fine - 0.5)); c = mix(c, ${g(C.stain)}, st*${g(F.stain)}*haze*(hall ? 0.7 : 1.0));
  c *= 1.0 - 0.14*haze*mid;
${STRIP}  float ao = open(vP, ${g(O.floor)})*textureLod(uOcc, vP/${g([W, H])}, 0.0).g; vec3 col = (shade(c, n, sh) + c*daylight(vP)${NW ? ' + c*windowLight(vP, haze)' : ''})*ao + extra;
${core ? `  if (uLift > 0.0 && distance(vP, ${g([B.core.x, B.core.y])}) < ${g(B.core.r + ST.pool.reach * 1.5)}) { float pool = 0.0;
  ${POOL}
  col += c*${g(C.lift.pool)}*(${g(C.lift.poolGain)}*pool*uLift); }
` : ''}
${MARK.paint}  // the collector's painted plate and the reach of its suction
  vec2 dc = vP - uCol.xy; float dC = length(dc), rimR = uCol.z + ${g(K.rimWidth)}, hazR = uCol.z + ${g(K.hazardOuter)}, ang = atan(dc.y, dc.x);
  if (${grid ? 'uCol.w > 0.0 && ' : ''}dC < hazR + 2.0*px) {
    float nS = ${g(K.hazardStripes)}, x = (dC - rimR)/${g(K.hazardOuter - K.rimWidth)}, aa = px*nS/(6.2832*dC) + 0.01;
    float stripe = smoothstep(-aa, aa, 0.25 - abs(fract(ang*nS/6.2832 + abs(x - 0.5)*0.75) - 0.5));
    vec3 paint = mix(${g(LC.hazard[1])}, ${g(LC.hazard[0])}, stripe); paint = mix(paint, ${g(LC.base)}*0.7, smoothstep(0.62, 0.72, fine*0.6 + mid*0.4))*(0.85 + 0.15*mid);
    vec3 hv = normalize(v + uSunDir); float th = dot(normalize(vec3(-dc.y, dc.x, 0.0)), hv), grain = (vnoise(vec2(dC*5.0, 3.0)) - 0.5)*(1.0 - smoothstep(0.1, 0.4, px));
    vec3 steel = shade(${g(LC.rim)}*(0.8 + 0.3*grain), n, sh) + (uSunColor*sh + uSkyAmbient*0.5)*(${g(F.rimSpec)}*pow(max(1.0 - th*th, 0.0), 24.0)*(0.7 + grain));
    vec3 plate = mix(shade(paint, n, sh), steel, clamp((rimR - dC)/px + 0.5, 0.0, 1.0));
    plate *= 1.0 - 0.5*(1.0 - smoothstep(0.0, 1.2 + px, min(abs(dC - rimR), abs(dC - hazR)))); col = mix(col, plate, clamp((hazR - dC)/px + 0.5, 0.0, 1.0));
  }
  float dR = abs(dC - uCol.w), hw = ${g(K.ringWidth / 2)};
  if (${grid ? 'uCol.w > 0.0 && ' : ''}dR < hw + 2.0*px) {
    float nD = max(1.0, floor(6.2832*uCol.w/${g(K.ringDash)} + 0.5)), da = (0.25 - abs(fract((ang/6.2832 + 0.5)*nD) - 0.5))*6.2832*uCol.w/nD;
    float line = clamp((hw - dR)/max(px, 0.4) + 0.5, 0.0, 1.0)*min(1.0, ${g(K.ringWidth)}/px)*smoothstep(-0.5, 0.5, da/max(px, 0.8))*smoothstep(0.85, 0.45, mid*0.5 + fine*0.5);
    col = mix(col, shade(${g(LC.ring)}*0.75, n, sh), line*${g(LC.ringOpacity)});
  }
  o = vec4(applyFog(col, wp), 1.0);
}`);

  // ───────────── Shell ─────────────
  const S = grid ? buildGrid(layout.world, B, A.shell, lamps) : buildShell(layout.world, B, A.shell, lamps, exitY), sb = kit.buffer(S.vertices), all = S.index.length;
  const shellMesh = kit.mesh({ attributes: [{ loc: 0, size: 3, buffer: sb, stride: STRIDE }, { loc: 1, size: 3, buffer: sb, stride: STRIDE, offset: 3 }, { loc: 2, size: 4, buffer: sb, stride: STRIDE, offset: 6 }], index: S.index });
  const SS = A.sandstone, WL = A.wall, CE = A.ceil, T = A.shell.tile;
  const shell = kit.program('office shell', `
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aN; layout(location=2) in vec4 aM; uniform float uLamp[${NL}];
out vec3 vW; out vec2 vL; flat out vec3 vN; flat out int vM; flat out float vX; out vec2 vLamp;
void main(){
  vW = aPos; vN = aN; vM = int(aM.x + 0.5); vL = aM.yz; vX = aM.w; vLamp = vec2(0.0);
  if (vM == ${MAT.LAMP}) { int i = int(aM.w + 0.5); vLamp = vec2(uLamp[i], airAt(aPos.xy).r); }
  gl_Position = uVP*vec4(aPos, 1.0);
}`, COMMON + `
in vec3 vW; in vec2 vL; flat in vec3 vN; flat in int vM; flat in float vX; in vec2 vLamp; out vec4 o;
void main(){
  vec3 n = vN, v = normalize(uEye - vW), c;
  if (vM == ${MAT.OUTSIDE}) { o = vec4(applyHaze(outside(-v), vW), 1.0); return; }
  if (vM == ${MAT.PANE}) {                                                                                  // glass with a film of dirt that goes with the fumes
    float h = airAt(vW.xy).r, dirt = vnoise(vW.xz/17.0)*0.6 + vnoise(vW.xz/5.0)*0.4;
    vec3 day = outside(-v); float edge = smoothstep(${g(A.shell.window.sillZ + 30)}, ${g(A.shell.window.sillZ)}, vW.z);
    day = mix(day, ${pair(D.horizon)}*${pair(D.gain)}*0.72, (0.25 + 0.5*h)*clamp(dirt + 0.4*edge, 0.0, 1.0)); o = vec4(applyHaze(day, vW), 1.0); return;
  }
  if (vM == ${MAT.LAMP}) {
    vec2 q = abs(vL); float tubes = 0.86 + 0.14*cos(vL.y*9.4248), edge = smoothstep(1.02, 0.86, max(q.x, q.y)), ends = mix(1.0, 0.72 + 0.28*smoothstep(1.0, 0.7, q.x), vLamp.y);
    float prism = 1.0 - 0.10*smoothstep(0.35, 0.5, max(abs(fract(vL.x*10.0) - 0.5), abs(fract(vL.y*5.0) - 0.5)))*(1.0 - smoothstep(0.1, 0.4, fwidth(vL.x)*10.0));
    vec3 glow = mix(${g(C.lampClear)}*${g(C.lampClearGain)}, ${g(C.lampFoul)}*${g(C.lampFoulGain)}, vLamp.y);${K0 ? ` glow *= mix(vec3(1.0), ${g(CLOSET.tint)}, inCloset(vW.xy));` : ''}
    o = vec4(applyHaze(glow*(vLamp.x*tubes*ends*prism*(0.75 + 0.25*edge)), vW), 1.0); return;
  }
  vec2 face = abs(n.x) > 0.5 ? vW.yz : abs(n.y) > 0.5 ? vW.xz : vW.xy; float px = max(length(dFdx(face)), length(dFdy(face))), ao = 1.0, spec = 0.0;
  vec2 room = vW.xy + n.xy*20.0; float haze = airAt(room).r;                                                // the air in front of the wall, not in it
  if (vM == ${MAT.WALL}) {
    ${grid ? `float row = floor(vW.z/${g(SS.course)}), sx = face.x/${g(SS.block)} + 0.5*mod(row, 2.0), id = hash21(vec2(floor(sx), row) + n.xy*3.0);                   // courses of sandstone blocks
    float layer = vnoise(vec2(face.x/70.0 + id*9.0, vW.z/5.0 + 1.6*vnoise(face/37.0) + id*40.0)), grit = vnoise(face/1.3)*(1.0 - smoothstep(0.5, 1.8, px));
    c = mix(${g(C.wall)}, ${g(C.wallBand || C.wall)}, ${g(SS.band)}*smoothstep(0.35, 0.9, layer))*(0.96 + 0.06*id + 0.05*(grit - 0.5));
    vec2 e = vec2(abs(fract(sx + 0.5) - 0.5)*${g(SS.block)}, abs(fract(vW.z/${g(SS.course)} + 0.5) - 0.5)*${g(SS.course)}); c *= mix(1.0, mix(${g(SS.line)}, 1.0, smoothstep(${g(SS.joint)} - 0.5*px, ${g(SS.joint)} + 0.5*px, min(e.x, e.y))), min(1.0, ${g(SS.joint * 2)}/px));${K0 ? `
    c = mix(c, ${g(CLOSET.paint.color)}*(0.97 + 0.03*id + 0.05*(vnoise(face/vec2(9.0, 30.0)) - 0.5))*mix(0.93, 1.0, smoothstep(0.0, ${g(SS.joint * 2)} + px, min(e.x, e.y))), ${g(CLOSET.paint.wall)}*inCloset(room));` : ''}`
    : `c = ${g(C.wall)}*(1.0 + ${g(WL.roller)}*(vnoise(face/vec2(9.0, 30.0)) + 0.6*vnoise(face/1.7)*(1.0 - smoothstep(0.6, 2.0, px)) - 0.8));`}
    float z = vW.z, soft = vnoise(face/vec2(38.0, 26.0)), streak = vnoise(vec2(face.x/6.0, z/90.0));
    float g0 = exp(-max(z - 8.0, 0.0)/${g(WL.grimeTop)})*(0.55 + 0.75*soft) + 0.14*smoothstep(0.5, 0.95, streak)*smoothstep(0.35, 0.8, soft) + 0.22*smoothstep(${g(B.height - 70)}, ${g(B.height)}, z)*soft;
    c = mix(c, ${g(C.grime)}, clamp(g0, 0.0, 1.0)*mix(${g(WL.grime[0])}, ${g(WL.grime[1])}, haze));
    ao = open(room, ${g(O.walls)})${grid ? `/${g(1 - O.walls * O.corner * Math.exp(-1))}` : `/open(vec2(${g(W * 0.5)}, ${g((corridor.y0 + corridor.y1) / 2)}), ${g(O.walls)})`}; ao = min(ao, 1.0);
    ao *= (1.0 - 0.28*exp(-z/16.0))*(1.0 - 0.22*exp(-(${g(B.height)} - z)/18.0));
  } else if (vM == ${MAT.SKIRT}) { c = ${g(C.skirting)}*(0.9 + 0.2*vnoise(face/6.0)); c = mix(c, ${g(C.grime)}, 0.35*haze*vnoise(face/11.0)); ao = n.z > 0.5 ? 0.85 : 0.62 + 0.03*vW.z; spec = 0.08; }
  else if (vM == ${MAT.TIMBER}) {
    vec2 q = vX > 1.5 ? vec2(vW.x + vW.y, vW.z) : ${grid ? 'vX > 0.5 ? vec2(vW.z + vW.x, vW.y) : ' : ''}vec2(vW.z + vW.y, vW.x); float gr = vnoise(vec2(q.x*1.1 + 2.0*vnoise(q/vec2(9.0, 60.0)), q.y*0.03)), fi = vnoise(vec2(q.x*4.0, q.y*0.15));
    c = ${g(C.timber)}*(0.72 + 0.38*gr + 0.14*fi*(1.0 - smoothstep(0.3, 1.2, px))); c *= 1.0 - 0.25*haze*exp(-vW.z/60.0); spec = 0.12;
  } else if (vM == ${MAT.CEILING}) {
    vec2 q = vL/${g(T)} + 0.5, id = floor(q), e = (0.5 - abs(fract(q) - 0.5))*${g(T)}; float h = hash21(id + vX*17.0), d = min(e.x, e.y);
    c = ${g(C.ceiling)}*(1.0 - ${g(CE.tone)}*h);
    float holes = smoothstep(0.62, 0.80, vnoise(vW.xy*1.4)); c *= 1.0 - ${g(CE.holes)}*mix(holes, 0.25, smoothstep(0.3, 1.0, px));
    float st = smoothstep(0.50, 0.85, vnoise(vW.xy/34.0 + 40.0)*0.7 + 0.3*vnoise(vW.xy/11.0))*step(0.45, h); c = mix(c, ${g(C.ceilingStain)}, st*${g(CE.stain)}*haze); c *= 1.0 - 0.16*haze;
    float bar = 1.0 - smoothstep(${g(CE.bar)} - 0.5*px, ${g(CE.bar)} + 0.5*px, d); c = mix(c*mix(0.80, 1.0, smoothstep(${g(CE.bar)}, ${g(CE.bar + 1.6)} + px, d)), ${g(C.ceilingGrid)}*(1.0 - 0.2*haze), bar*min(1.0, ${g(CE.bar * 2)}/px));
    ao = open(vW.xy, ${g(O.ceiling)});
  } else if (vM == ${MAT.CONCRETE}) {                                                                       // outdoors: daylight only
    vec3 day = ${pair(D.horizon)}*${pair(D.gain)}; c = ${g(C.concrete)}*(0.75 + 0.35*vnoise(vW.xy/40.0) + 0.12*(vnoise(vW.xy/3.0) - 0.5)); c *= mix(0.7, 1.0, smoothstep(0.4, 1.0 + px, abs(mod(vW.x, 120.0) - 60.0)));
    o = vec4(applyHaze(mix(c*day, mix(${pair(D.roofs)}, ${g(C.concrete)}, 0.35)*0.85*${pair(D.gain)}, smoothstep(-250.0, ${g(-A.shell.exit.reach)}, vW.x))*mix(0.55, 1.0, smoothstep(0.0, -90.0, vW.x)), vW), 1.0); return;
  } else if (vM == ${MAT.TOP}) c = ${g(C.wallTop)};
  else if (vM == ${MAT.DOOR}) { c = ${g(C.doorMetal)}*(0.92 + 0.16*vnoise(face/8.0)); spec = 0.25; }
  else if (vM == ${MAT.SILL}) { c = ${g(C.metal)}*0.95; spec = 0.2; }
  else { c = ${g(C.metal)}*(1.0 - 0.18*haze); spec = 0.15; }
${K0 ? `  c *= mix(vec3(1.0), ${g(CLOSET.tint)}, inCloset(room));
` : ''}  float ndl = dot(n, uSunDir), sh = ndl > 0.0 ? sunShadow(vW, n) : 0.0; vec3 r = reflect(-v, n);
  vec3 col = (shade(c, n, sh) + c*daylight(vW.xy)*(n.z < -0.5 ? 0.6 : 0.45))*ao + spec*uZenith*(0.15 + 0.85*pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 4.0))*smoothstep(-0.2, 0.8, r.z);
  o = vec4(vM == ${MAT.DOOR} && vW.x < -1.0 ? applyHaze(col + c*dayLight(), vW) : applyFog(col, vW), 1.0);
}`);
  const windows = NW ? createWindows(ctx, B, A.shell, mirrored) : null, dayTex = NW ? bakeDaylight(gl, B, layout.world) : null;
  const casters = grid ? gridCasters(B, A.shell, A.casterHeight, A.casterInset) : buildCasters(B, A.casterHeight, A.casterInset), castMesh = kit.mesh({ attributes: [{ loc: 0, size: 3, data: casters.vertices }], index: casters.index });
  const cast = kit.program('office walls depth', 'layout(location=0) in vec3 aPos; void main(){ gl_Position = uSunVP*vec4(aPos, 1.0); }', 'void main(){}');
  if (B.pots.length) plants = createPlants(ctx, B, A);

  // ───────────── What drifts in the air. Each speck stays in its room: place, wander and look are functions of its seed and the time ─────────────
  const rnd = layout.rng(4242), areas = B.zones.map(Z => (Z.x1 - Z.x0) * (Z.y1 - Z.y0)), area = areas.reduce((a, b) => a + b);
  const crowd = { specks: A.specks.count, wisps: A.wisps.count };
  function cloud(count, size, margin) {   // x y z size | seeds | room
    const d = new Float32Array(count * 12);
    for (let i = 0; i < count; i++) {
      let u = rnd() * area, z = 0; while (z < areas.length - 1 && u > areas[z]) u -= areas[z++];
      const Z = B.zones[z], s = mix(size[0], size[1], rnd()), m = margin(s, Z);
      d.set([mix(Z.x0 + m, Z.x1 - m, rnd()), mix(Z.y0 + m, Z.y1 - m, rnd()), rnd(), s, rnd(), rnd(), rnd(), rnd(), Z.x0, Z.y0, Z.x1, Z.y1], i * 12);
    }
    const b = kit.buffer(d); return { b, count, mesh: kit.mesh({ mode: gl.TRIANGLE_STRIP, count: 4, attributes: [{ loc: 0, size: 2, data: kit.QUAD }, ...[1, 2, 3].map(k => ({ loc: k, size: 4, buffer: b, stride: 12, offset: (k - 1) * 4, divisor: 1 }))] }) };
  }
  if (grid) for (const [k, n] of [['specks', A.specks.count], ['wisps', A.wisps.count]]) crowd[k] = Math.round(n * area / OFFICE_AREA);      // as thick as in the office
  const SP = A.specks, WI = A.wisps, specks = cloud(crowd.specks, SP.size, () => 8), wisps = cloud(crowd.wisps, WI.size, (s, Z) => Math.min(s * 0.7, (Z.y1 - Z.y0) * 0.3));
  const DRIFT = 'layout(location=0) in vec2 aPos; layout(location=1) in vec4 iA; layout(location=2) in vec4 iB; layout(location=3) in vec4 iC;\nvec3 wander(float t, float far){ return vec3(sin(t*(0.7 + iB.x) + iB.y*40.0), sin(t*(0.6 + iB.y) + iB.z*50.0), sin(t*(0.5 + iB.z) + iB.x*60.0))*far; }\n';
  const speck = kit.program('office specks', DRIFT + `out vec2 vQ; out vec3 vW; flat out vec4 vC;
void main(){
  vec3 p = vec3(iA.xy, mix(12.0, ${g(B.height - 12)}, iA.z)) + wander(uTime*${g(SP.rate)}*6.2832, ${g(SP.drift)}*0.5);
  p = clamp(p, vec3(iC.xy + 3.0, 4.0), vec3(iC.zw - 3.0, ${g(B.height - 4)}));
  float haze = airAt(p.xy).r, d = distance(p, uEye), foul = smoothstep(iB.w - 0.02, iB.w + 0.06, haze), dust = step(iB.w, ${g(SP.dust)})*(1.0 - haze);
  float a = max(foul*${g(SP.alpha)}, dust*${g(SP.dustAlpha)})*smoothstep(${g(SP.near[0])}, ${g(SP.near[1])}, d);
  vQ = aPos; vC = vec4(mix(${g(C.dust)}, ${g(C.fume)}*(0.65 + 0.7*iB.x), foul), 0.0);
  float px = d*2.0/(uP[1][1]*uResolution.y), r = max(iA.w, px*0.9); a *= min(1.0, iA.w*iA.w/(r*r)*1.6); vC.a = a;        // never thinner than a pixel, fainter instead
  vW = p + (uCamRight*aPos.x + uCamUp*aPos.y)*r; gl_Position = a < 0.004 ? vec4(2.0, 2.0, 2.0, 1.0) : uVP*vec4(vW, 1.0);
}`, `in vec2 vQ; in vec3 vW; flat in vec4 vC; out vec4 o;
void main(){ float r = dot(vQ, vQ), a = vC.a*(1.0 - smoothstep(0.15, 1.0, r)); if (a < 0.003) discard; o = vec4(vC.rgb*(uSunColor*0.5 + uSkyAmbient*0.8), a*(1.0 - fogAmount(vW))); }`);
  const wisp = kit.program('office fumes', DRIFT + `out vec2 vQ; out vec3 vW; flat out vec4 vC; flat out vec4 vR;
void main(){
  vec3 p = vec3(iA.xy, mix(25.0, ${g(B.height - 50)}, iA.z)) + wander(uTime*${g(WI.rate)}*6.2832, ${g(WI.drift)}*0.5)*vec3(1.0, 1.0, 0.4);
  float haze = airAt(p.xy).r, d = distance(p, uEye), a = ${g(WI.alpha)}*smoothstep(iB.w*0.8, iB.w*0.8 + 0.2, haze)*smoothstep(${g(WI.near[0])}, ${g(WI.near[1])}, d);
  vQ = aPos; vC = vec4(iB.xyz*40.0, a); vR = iC;
  vW = p + (uCamRight*aPos.x + uCamUp*aPos.y*${g(WI.squash)})*iA.w; gl_Position = a < 0.004 ? vec4(2.0, 2.0, 2.0, 1.0) : uVP*vec4(vW, 1.0);
}`, NEAR + `in vec2 vQ; in vec3 vW; flat in vec4 vC; flat in vec4 vR; out vec4 o;
void main(){
  float r = length(vQ); if (r > 1.0) discard;
  vec2 q = vQ*1.7 + vC.xy + uTime*vec2(0.05, -0.03); float n = vnoise(q + 1.3*vnoise(q*0.8 + vC.z)), m = vnoise(q*2.6 + 5.0);
  vec3 lo = vW - vec3(vR.xy, 0.0), hi = vec3(vR.zw, ${g(B.height)}) - vW; vec3 e = min(lo, hi); float edge = smoothstep(0.0, ${g(WI.edge)}, ${B.core ? `min(length(vW.xy - ${g([B.core.x, B.core.y])}) - ${g(B.core.r)}, ` : ''}${K0 ? 'min(toCloset(vW.xy), ' : ''}min(e.x, min(e.y, e.z))${K0 ? ')' : ''}${B.core ? ')' : ''});      // gone before it meets a wall
  float a = vC.a*(1.0 - r*r)*(1.0 - r*r)*smoothstep(0.25, 0.8, 0.7*n + 0.3*m)*2.0*edge; if (a < 0.002) discard;
  o = vec4(mix(${g(look.airMap.color)}, ${g(C.fume)}, 0.25), a*(1.0 - 0.7*fogAmount(vW)));
}`);

  // ───────────── The ring round the pot about to be planted ─────────────
  const R = A.ring, ringZ = grid ? R.bareZ : R.z, band = [], NB = 48; for (let i = 0; i <= NB; i++) { const a = i / NB * 2 * Math.PI; band.push(Math.cos(a), Math.sin(a), 0, Math.cos(a), Math.sin(a), 1); }
  const bandMesh = kit.mesh({ mode: gl.TRIANGLE_STRIP, attributes: [{ loc: 0, size: 3, data: new Float32Array(band) }] });
  const ring = kit.program('office pot ring', `layout(location=0) in vec3 aPos; uniform vec3 uAt; out float vH;
void main(){ vH = aPos.z; gl_Position = uVP*vec4(uAt.xy + aPos.xy*${g(R.radius)}, mix(${g(ringZ[0])}, ${g(ringZ[1])}, aPos.z), 1.0); }`, `in float vH; uniform vec3 uAt; out vec4 o;
void main(){ float core = smoothstep(0.62, 0.72, vH)*smoothstep(1.0, 0.92, vH), glow = vH*vH*(1.0 - smoothstep(0.85, 1.0, vH)); vec3 c = mix(${g(C.ringNo)}, ${g(C.ringOk)}, uAt.z);
  o = vec4(c*1.4, (core + 0.45*glow)*${g(R.alpha)}*(1.0 - ${g(R.pulse)}*(0.5 + 0.5*sin(uTime*${g(R.rate)})))); }`);
  let ghost = null;

  // ───────────── Where the carried collector would stand: a ring as wide as its hole, one as wide as its machine ─────────────
  const Q = A.place, mark = grid ? kit.program('collector place', `layout(location=0) in vec3 aPos; uniform vec4 uAt; uniform float uFill; out vec3 vH;      // uAt: x, y, radius, ok
void main(){ float r = uFill > 0.5 ? aPos.z*uAt.z : uAt.z + aPos.z*${g(Q.flare)}; vH = vec3(aPos.xy*r, aPos.z); gl_Position = uVP*vec4(uAt.xy + aPos.xy*r, uFill > 0.5 ? ${g(Q.floorZ)} : mix(${g(Q.z[0])}, ${g(Q.z[1])}, aPos.z), 1.0); }`, `in vec3 vH; uniform vec4 uAt; uniform float uFill; out vec4 o;
void main(){ float r = length(vH.xy), a = uFill > 0.5 ? ${g(Q.fill)}*(0.35 + 0.65*pow(r/uAt.z, 3.0)) + 0.8*smoothstep(uAt.z - 2.6, uAt.z - 1.8, r) : 1.0 - 0.85*vH.z; vec3 c = mix(${g(C.ringNo)}, ${g(C.ringOk)}, uAt.w);
  o = vec4(c*1.3, a*${g(Q.alpha)}*(1.0 - ${g(Q.pulse)}*(0.5 + 0.5*sin(uTime*${g(Q.rate)})))); }`) : null;
  let place = null, reachMachine = 0, machineR = 0, carried = false;
  function drawPlace() {
    gl.useProgram(mark.p);
    for (const [d, r] of [[0, K.intakeR], [reachMachine, machineR]]) { gl.uniform4f(mark.u.uAt, place.x + Math.cos(place.yaw) * d, place.y + Math.sin(place.yaw) * d, r, place.ok ? 1 : 0); for (const f of [1, 0]) { gl.uniform1f(mark.u.uFill, f); bandMesh.draw(); } }
  }

  return {
    update(view, dt) {
      breathe(view);
      const pots = view.building.pots; if (grid && !plants && pots.n) plants = createPlants(ctx, B, A, pots.n);
      if (plants && plants.update(pots, view.building.rooms) && !pots.z) darken(pots);      // pots on a shelf darken no floor
      if (view.air) { charger ??= createCharger(ctx); charger.update(view, dt); }
      const chutes = view.building.slits; if (NS && chutes && chutes.n) { slits ??= createSlits(ctx, chutes); slits.update(view, dt); }
      if (grid && view.building.shelves.length) {      // the pyramid's furniture on the walls, and what its screens say
        // boards: one over each of the lift's doors, a flat panel standing off the drum: { x, y, nx, ny, z, w, h }, (x, y) on its back, (nx, ny) out of the drum
        boards ??= B.core ? coreDoors(B, A.shell).map(a => ({ x: B.core.x + Math.cos(a) * (B.core.r + 1), y: B.core.y + Math.sin(a) * (B.core.r + 1), nx: Math.cos(a), ny: Math.sin(a), ...view.building.fit.board })) : [];
        fittings ??= createFittings(ctx, view.building, boards); screens ??= createScreens(ctx, view.building, boards, view.building.closet ? [closetSign(view.building.closet, A.shell)] : []);
        fittings.update(view, dt); screens.update(view, dt);
      }
      if (grid && view.building.lockers.length + view.building.boards.length) { lockers ??= createLockers(ctx, view); lockers.update(view, dt); }
      if (view.building.closet) { closet ??= createCloset(ctx, view.building.closet, A.shell, A.casterHeight); closet.update(view); }
      if (windows) windows.update(view); if (core) core.update(view, dt); ghost = view.ghost;
      const at = view.collector; carried = at.carried; place = at.place; reachMachine = at.offset; machineR = at.machine.r;
      const pit = view.pit; if (pit.x !== floorAt[0] || pit.y !== floorAt[1]) { floorAt[0] = pit.x; floorAt[1] = pit.y; gl.bindBuffer(gl.ARRAY_BUFFER, floorBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, fan(pit.x, pit.y)); }
    },
    drawShadow() { gl.useProgram(cast.p); castMesh.draw(); if (plants) plants.drawShadow(); if (charger) charger.drawShadow(); if (slits) slits.drawShadow(); if (fittings) fittings.drawShadow(); if (closet) closet.drawShadow(); if (lockers) lockers.drawShadow(); },
    drawOpaque(frame) {
      if (plants) plants.drawOpaque(); if (charger) charger.drawOpaque(); if (slits) slits.drawOpaque(); if (fittings) fittings.drawOpaque(frame); if (screens) screens.drawOpaque(frame); if (closet) closet.drawOpaque(); if (lockers) lockers.drawOpaque();
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, occTex);
      gl.useProgram(shell.p); gl.uniform1i(shell.u.uOcc, 0); lamps.forEach((l, i) => { shown[i] = levels[l.at ?? i]; }); gl.uniform1fv(shell.u.uLamp, shown);
      shellMesh.range(0, frame.eye[2] > B.height ? S.low : all);
      if (core) core.draw(); if (windows) windows.drawOpaque();
    },
    // The floor on its own, after the litter: most of it lies under litter for most of a floor's life, and need not be shaded there.
    drawFloor(frame) {
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, occTex);
      gl.useProgram(floor.p); gl.uniform1i(floor.u.uOcc, 0); if (dayTex) { gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, dayTex); gl.activeTexture(gl.TEXTURE0); gl.uniform1i(floor.u.uDay, 1); } if (core) gl.uniform1f(floor.u.uLift, core.open);
      if (charger && !K0) { gl.uniform4fv(floor.u.uAirUnit, charger.unit); gl.uniform1f(floor.u.uAirReach, charger.reach); }
      if (slits) { gl.uniform4fv(floor.u.uSlit, slits.unit); gl.uniform1fv(floor.u.uSlitOpen, slits.lift); gl.uniform1fv(floor.u.uSlitFlat, slits.flat); gl.uniform1f(floor.u.uSlitReach, slits.reach); }
      const pit = frame.view.pit; gl.uniform4f(floor.u.uCol, pit.x, pit.y, pit.r, carried ? -1 : frame.view.col.suctionR); floorMesh.draw();
    },
    drawTransparent() {
      const q = kit.quality.motes; let haze = 0; for (const a of airs) haze = Math.max(haze, 1 - a);
      if (windows) windows.drawTransparent();      // first: what drifts in the room drifts before the glass
      if (lockers) lockers.drawTransparent(); if (closet) closet.drawTransparent(); if (charger) charger.drawTransparent(); if (slits) slits.drawTransparent(); if (screens) screens.drawTransparent();
      if (haze > 0.01) { gl.useProgram(wisp.p); wisps.mesh.draw(Math.round(wisps.count * q)); }
      gl.useProgram(speck.p); specks.mesh.draw(Math.round(specks.count * q));
      if (ghost) { gl.useProgram(ring.p); gl.uniform3f(ring.u.uAt, ghost.x, ghost.y, ghost.ok ? 1 : 0); bandMesh.draw(); }
      if (place && mark) drawPlace();
    },
    dispose() {
      if (windows) { windows.dispose(); gl.deleteTexture(dayTex); } if (fittings) fittings.dispose(); if (screens) screens.dispose(); if (closet) closet.dispose(); if (lockers) lockers.dispose(); if (plants) plants.dispose(); if (charger) charger.dispose(); if (slits) slits.dispose(); if (core) core.dispose(); if (mark) gl.deleteProgram(mark.p); for (const m of [floorMesh, shellMesh, castMesh, specks.mesh, wisps.mesh, bandMesh]) m.dispose(); for (const b of [sb, floorBuf, specks.b, wisps.b]) gl.deleteBuffer(b);
      gl.deleteTexture(occTex); for (const p of [floor, shell, cast, speck, wisp, ring]) gl.deleteProgram(p.p);
    },
  };
}
