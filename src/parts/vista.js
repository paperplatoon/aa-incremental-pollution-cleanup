// Vista: the world outside the pyramid, a mile below and all around: sky, low sun, a sea of smog, megatowers. Pyramid levels only.
//
// Two halves.
//   Baked   everything far away (sky, smog deck, towers, their shadows) is drawn once, at start-up, into a cube map seen from the middle of
//           the floor. Real triangles with a depth buffer and a shadow map; every face is averaged over ART.map.passes jittered pictures.
//   Live    one full-screen pass on the far plane, drawn last: a look-up in that map, the sun's disc (the map's alpha says where the sky is
//           open), and the pyramid's own slope, worked out per pixel from the true eye so that it has true parallax. Then a few points of light.
// It writes no depth, and shows wherever nothing nearer was drawn. A foul room's fumes veil it: they are measured from the eye to where the line
// of sight leaves the building, with the shared fogAmount. Light and fog are its own (look.vista): the shared ones describe the lamp-lit rooms.
//
// Units: metres in ART and in the bake, from an origin at the eye; cm in the live pass. +x east, +y north. Azimuths in degrees, 0 = east, 90 = north.

const ART = {
  map: { sizes: [[0.6, 1024], [0, 512]], passes: 8, range: 2.0, shadow: 2048 },      // [from this rendering scale up, pixels along a face]; jittered pictures per face; brightest value kept
  altitude: 1600, deck: 700,                           // of this floor, and of the top of the smog, above the ground
  sun: { az: 1.6, el: 4.6, radius: 1.1 },              // degrees; the disc is four times life size
  billow: { size: 430, height: 80 },                   // of the smog's lumps
  fade: 190,                                           // over how many metres a tower's foot sinks into it

  // ── the towers. Heights are above the ground: 1600 is eye level.
  seed: 41,
  // What a window shows from the middle of a room is the band from about 8° below the horizon to 12° above it, 22° wide. So that every pane has
  // smog below and sky above, whatever passes eye level stands 4 km off or more (its foot is then in the picture) and stays under `rise`.
  rise: 6.2,                                           // degrees above the horizon that no ordinary tower's top passes
  // Rings of ordinary ones. dist, top, width: [least, most]; tall: the share that may pass eye level, up to `peak`; plain: no detail at all.
  rings: [
    { count: 13, dist: [2100, 3300],   top: [860, 1470],  width: [160, 270], tall: 0.0,  peak: 1500 },
    { count: 17, dist: [4400, 5900],   top: [1000, 1560], width: [220, 370], tall: 0.42, peak: 2250 },
    { count: 26, dist: [6300, 8300],   top: [1050, 1650], width: [280, 500], tall: 0.42, peak: 2550 },
    { count: 38, dist: [8800, 12000],  top: [1050, 1800], width: [360, 760], tall: 0.40, peak: 2900, plain: true },
    { count: 46, dist: [12500, 20000], top: [1100, 2100], width: [500, 1400], tall: 0.30, peak: 3300, plain: true },
  ],
  clear: [                                             // kept free of ordinary towers that would stand before a landmark: azimuth, half width, up to this distance
    { az: 90, half: 9, to: 12500 }, { az: 0, half: 10, to: 21000 }, { az: -90, half: 9, to: 12500 }, { az: 180, half: 11, to: 12500 },
  ],
  north: { az: 90, dist: 6800, half: 190, gap: 330, top: [2390, 2270], bridges: [[2060, 90], [1770, 26]] },      // twin towers; bridges: [altitude, height]
  east: { az: 0, dist: 11000, half: 1180, top: 2160, steps: 11 },                                                // the distant pyramid before the sun
  south: { az: -90, dist: 9000, half: 820, deep: 170,  // the wall, in blocks: [from, to (shares of its half width), top, how far it stands forward]. Between the second and the third it is cleft to the smog
    blocks: [[-1, -0.74, 1700, 0], [-0.74, -0.34, 2010, 70], [-0.22, 0.26, 2290, 120], [0.26, 0.62, 2090, 40], [0.62, 0.84, 1850, 0], [0.84, 1, 1620, -60]], ties: [[1420, 40], [1800, 40]] },
  west: { az: 180, dist: 7600, ring: { alt: 1740, radius: 470, thick: 54, turn: 24 },                            // the ring; needles: [across, behind, width, top]
    needles: [[-620, 160, 56, 2330], [-480, -260, 44, 1960], [-270, 330, 62, 2480], [60, 420, 50, 2150], [215, -180, 40, 1830], [520, 80, 64, 2560], [690, 420, 48, 2230], [800, -120, 38, 1900], [-780, 380, 40, 2040]] },
  farPyramids: [[38, 16500, 2100, 2350], [128, 18500, 2600, 2500], [-41, 15500, 1700, 2150], [-140, 17500, 2300, 2400], [158, 14500, 1200, 1980], [-17, 19000, 1900, 2150]],      // [az, distance, half base, top]
  bridges: 9,                                          // thin ones between neighbours of the second and third ring
  signs: { count: 9, share: 0.66 },                   // panels, on the nearest towers that rise high enough; their width as a share of the wall's

  // ── the pyramid's slope, from the outer walls down. Tiers of terraces, `run` cm out for each floor of 300 cm, with a wide setback under
  // every tier: `shelf` metres. (Looking down from inside, a plain 55° slope hides below the sill; the setbacks are what comes into view.)
  flank: { floor: 300, run: 210, tiers: [{ floors: 22, shelf: 44 }, { floors: 40, shelf: 150 }, { floors: 75, shelf: 320 }, { floors: 100, shelf: 450 }, { floors: 130, shelf: 0 }],
    bay: 480, vents: 0.16, lit: 0.42, rib: 4800, warn: 11 },      // cm between skylights; share of bays with a vent; share of panes lit; cm between maintenance tracks; floors between corner lights
  // ── lights
  beacon: { size: 0.62, every: [2.2, 3.6] },           // degrees across; seconds from flash to flash
  lanes: [                                             // air traffic: from and to [azimuth, distance, altitude], how many, m/s
    { from: [150, 2100, 1690], to: [40, 2300, 1760], n: 9, speed: 62 }, { from: [-30, 2200, 1530], to: [-160, 2000, 1500], n: 8, speed: 55 }, { from: [70, 1700, 1420], to: [-66, 1800, 1480], n: 8, speed: 58 },
  ],
  vehicle: 0.30,                                      // degrees across
};
const D2R = Math.PI / 180, at = (az, dist) => [Math.cos(az * D2R) * dist, Math.sin(az * D2R) * dist];

export async function createVista({ gl, look, layout, kit }) {
  const L = look.vista, g = kit.glsl, { W, H } = layout.world, t0 = performance.now();
  const sunDir = [Math.cos(ART.sun.az * D2R) * Math.cos(ART.sun.el * D2R), Math.sin(ART.sun.az * D2R) * Math.cos(ART.sun.el * D2R), Math.sin(ART.sun.el * D2R)];
  const city = buildCity(kit), far = await bake(gl, kit, L, city, sunDir), F = ART.flank;
  const bakeMs = performance.now() - t0;               // compiling and submitting; the GPU finishes a little later

  // The slope as a profile: straight pieces from (s, z) to (s, z), s cm out from the walls, z cm up (down: negative). stairs: terraces along it.
  const pieces = []; { let s = 0, z = 0;
    for (const T of F.tiers) { pieces.push([s, z, s += T.floors * F.run, z -= T.floors * F.floor, 1]); if (T.shelf) pieces.push([s, z, s += T.shelf * 100, z, 0]); } }
  const N = pieces.length, deckZ = -(ART.altitude - ART.deck) * 100, K = L.flank;

  const main = kit.program('vista', `layout(location=0) in vec2 aPos; out vec2 vN; void main(){ vN = aPos; gl_Position = vec4(aPos, 1.0, 1.0); }`, `
in vec2 vN; uniform vec3 uFwd; uniform vec2 uTan; uniform float uPixel; uniform samplerCube uFar; out vec4 o;
${filters}
vec3 farAt(vec3 d, float lod){ return textureLod(uFar, d, lod).rgb*${g(ART.map.range)}; }
const vec4 PIECE[${N}] = vec4[${N}](${pieces.map(p => g(p.slice(0, 4))).join(', ')});
const float STAIR[${N}] = float[${N}](${pieces.map(p => g(p[4])).join(', ')});
const float RUN = ${g(F.run)}, FLOOR = ${g(F.floor)}, BAY = ${g(F.bay)};

// A ventilator on a terrace: box from a to b, in (along, out, up). x: distance or -1, yzw: normal.
vec4 boxHit(vec3 o, vec3 d, vec3 a, vec3 b){
  vec3 t0 = (a - o)/d, t1 = (b - o)/d, n = min(t0, t1), f = max(t0, t1); float t = max(n.x, max(n.y, n.z));
  if (t > min(f.x, min(f.y, f.z)) || t < 0.0) return vec4(-1.0);
  return vec4(t, -sign(d)*step(vec3(t), n));
}

// The pyramid below. start: where the line of sight leaves the building. Returns the colour, and in a how much of it shows.
vec4 slope(vec3 eye, vec3 d, float start){
  vec2 c = ${g([W / 2, H / 2])}, e = eye.xy - c;
  float best = 1e9, bs = 0.0, bz = 0.0, bq = 0.0; int side = -1, piece = 0;
  for (int i = 0; i < 4; i++) {
    vec2 n = i == 0 ? vec2(1,0) : i == 1 ? vec2(0,1) : i == 2 ? vec2(-1,0) : vec2(0,-1), a = vec2(-n.y, n.x);
    float half_ = i % 2 == 0 ? ${g(W / 2)} : ${g(H / 2)}, wide = i % 2 == 0 ? ${g(H / 2)} : ${g(W / 2)};
    float so = dot(e, n) - half_, sd = dot(d.xy, n), qo = dot(e, a), qd = dot(d.xy, a);
    if (so <= 0.0 && sd <= 0.0) continue;                                                         // the line of sight never gets to this side
    for (int k = 0; k < ${N}; k++) {
      vec4 P = PIECE[k]; vec2 along = P.zw - P.xy;
      float g0 = (eye.z - P.y)*along.x - (so - P.x)*along.y, gd = d.z*along.x - sd*along.y;       // height over this piece, and its change
      if (gd >= 0.0) continue;
      float t = -g0/gd; if (t < start || t >= best) continue;
      float s = so + sd*t; if (s < P.x || s > P.z) continue;
      float q = qo + qd*t; if (abs(q) - wide > s) continue;                                       // the next side's
      best = t; side = i; piece = k; bs = s; bz = eye.z + d.z*t; bq = q;
      if (sd > 0.0) break;                                                                        // going outwards, the first is the nearest
    }
  }
  if (side < 0) return vec4(0.0);
  vec2 n = side == 0 ? vec2(1,0) : side == 1 ? vec2(0,1) : side == 2 ? vec2(-1,0) : vec2(0,-1), a = vec2(-n.y, n.x);
  float wide = side % 2 == 0 ? ${g(H / 2)} : ${g(W / 2)};
  vec3 ld = vec3(dot(d.xy, a), dot(d.xy, n), d.z), lp = vec3(bq, bs, bz);                         // local: along the wall, out, up
  float t = best, px = t*uPixel, sunny = max(dot(n, ${g(sunDir.slice(0, 2))}), 0.0), up = ${g(sunDir[2])};
  vec3 sun = ${g(L.sun.light)}*${g(L.sun.gain)}, amb = ${g(L.ambient.sky)}, c0; vec3 nrm = vec3(0,0,1);
  if (STAIR[piece] > 0.5) {
    float j = floor((lp.y - PIECE[piece].x)/RUN), riser = PIECE[piece].x + j*RUN, tread = PIECE[piece].y - (j + 1.0)*FLOOR;      // inside this step's notch
    float dt = (tread - lp.z)/ld.z; bool wall = false;
    if (ld.y < 0.0) { float tr = (riser - lp.y)/ld.y; if (tr < dt) { dt = tr; wall = true; } }
    vec3 p = lp + ld*dt; float level = j + float(piece)*37.0;
    float bay = floor(p.x/BAY), r = hash21(vec2(bay + 0.5, level + float(side)*211.0));
    float detail = 1.0 - smoothstep(60.0, 260.0, px), lamps = r < ${g(F.lit)} ? 0.55 + 0.45*fract(r*37.0) : 0.0;
    float seenStep = abs(ld.z*RUN + ld.y*FLOOR)/px, coarse = 1.0 - smoothstep(2.0, 6.0, seenStep), fan = 0.0;      // pixels a step takes up: looked at along the slope, very few
    if (r > ${g(1 - F.vents)} && px < 40.0 && coarse < 0.9) {                                                     // a ventilator stands in this bay
      vec3 m = vec3((bay + 0.5)*BAY, riser + RUN*0.55, tread); float w = 60.0 + 90.0*fract(r*91.0), h = (60.0 + 70.0*fract(r*57.0))*(1.0 - max(smoothstep(10.0, 34.0, px), coarse));
      vec4 b = boxHit(lp, ld, m - vec3(w, 48.0, 0.0), m + vec3(w, 48.0, h));
      if (b.x >= 0.0 && b.x <= dt) { p = lp + ld*b.x; nrm = b.yzw; fan = 1.0; wall = false; }
      else if (!wall) fan = -smoothstep(60.0, 0.0, length(max(abs(p.xy - m.xy) - vec2(w, 48.0), 0.0)))*(1.0 - max(smoothstep(10.0, 34.0, px), coarse));      // its shade on the terrace
    }
    vec2 uv = vec2(abs(fract(p.x/BAY) - 0.5)*BAY, p.y - riser);
    if (fan > 0.5) {
      float slat = nrm.z > 0.5 ? stripe(p.x, 26.0, 9.0, px) : stripe(p.z, 14.0, 6.0, px);
      c0 = mix(${g(K.metal)}*1.5, ${g(K.metal)}*0.5, slat*0.7);
      vec3 w = vec3(a*nrm.x + n*nrm.y, nrm.z); c0 *= amb*(0.62 + 0.38*nrm.z) + sun*max(dot(w, ${g(sunDir)}), 0.0);
    } else if (wall) {                                                                            // facing out: seen only from outside
      float h = tread + FLOOR - p.z, pane = box1(h - 150.0, 95.0, px)*(1.0 - stripe(p.x, 160.0, 14.0, px));
      vec3 w = vec3(n, 0.0), r3 = reflect(d, w); r3.z = abs(r3.z);
      vec3 glass = ${g(K.glass)} + farAt(r3, 3.0)*${g(K.mirror)}*0.8;
      c0 = mix(${g(K.concrete)}*(amb*0.75 + sun*sunny), mix(glass, ${g(K.lamp)}*${g(K.lampGain)}, lamps*0.85), pane);
    } else {                                                                                      // the terrace: a skylight and paving
      float roof = box1(uv.x, BAY*0.40, px)*box1(uv.y - RUN*0.47, RUN*0.30, px)*(r > ${g(1 - F.vents)} ? 0.0 : 1.0);
      float bars = max(stripe(p.x, BAY*0.2, 9.0, px), 1.0 - box1(uv.y - RUN*0.47, RUN*0.30 - 5.0, px));
      vec3 r3 = vec3(d.xy, -d.z), glass = ${g(K.glass)} + farAt(r3, 3.0)*${g(K.mirror)};
      float some = r < ${g(F.lit)} ? 1.0 : 0.0; vec3 lamp = ${g(K.lamp)}*${g(K.lampGain)};
      vec3 pane = mix(glass, lamp, lamps*0.9);
      float grime = 0.86 + 0.28*vnoise(p.xy*vec2(0.011, 0.02) + level*7.0);
      float edge = box1(uv.y - RUN + 9.0, 9.0, px), under = smoothstep(0.0, 70.0, uv.y);
      vec3 stone = ${g(K.concrete)}*grime*(1.0 - 0.16*stripe(p.x, 160.0, 4.0, px)*detail)*(0.55 + 0.45*under);
      stone = mix(stone, ${g(K.concrete)}*1.28, edge);
      vec3 light = amb + sun*up*sunny;
      c0 = stone*light*(1.0 + 0.55*min(fan, 0.0)) + lamp*some*lamps*0.22*exp(-abs(uv.y - RUN*0.47)/70.0)*(1.0 - smoothstep(BAY*0.36, BAY*0.5, uv.x))*(1.0 - roof);
      c0 = mix(c0, mix(pane, ${g(K.metal)}*light, bars*0.8), roof);
      float track = box1(abs(fract(p.x/${g(F.rib)}) - 0.5)*${g(F.rib)}, 45.0, px);           // maintenance tracks straight down the slope
      vec3 rail = ${g(K.metal)}*light*(0.8 + 0.5*stripe(p.y, 42.0, 14.0, px));
      c0 = mix(c0, rail, track);
      c0 = mix(c0, ${g(K.metal)}*light*1.2, step(8.5, mod(level, 10.0))*0.6);                     // every tenth floor: machinery, a dark line
    }
    c0 = mix(c0, ${g(K.concrete)}*0.82*(amb + sun*up*sunny) + ${g(K.lamp)}*${g(K.lampGain * ART.flank.lit * 0.06)}, coarse);
  } else {                                                                                        // a setback: roof gardens, pads, plant rooms
    float across = PIECE[piece].z - PIECE[piece].x, q = lp.y - PIECE[piece].x; vec2 p = lp.xy;
    vec3 light = amb + sun*up*sunny;
    vec2 cell = vec2(2600.0, max(across/floor(across/1700.0 + 0.5), 900.0)), id = floor(vec2(p.x, q)/cell), f = (fract(vec2(p.x, q)/cell) - 0.5)*cell;
    float r = hash21(id + float(piece)*31.0 + float(side)*17.0), w = min(cell.x, cell.y)*0.5;
    vec3 stone = ${g(K.plaza)}*(0.86 + 0.28*vnoise(p*0.0012 + 3.0))*(1.0 - 0.14*max(stripe(p.x, 650.0, 26.0, px), stripe(q, 650.0, 26.0, px)));
    c0 = stone*light;
    vec2 af = abs(f), room = cell*0.5 - 190.0;
    if (r < 0.34) {                                                                               // planting beds
      float bed = box1(af.x, room.x, px)*box1(af.y, room.y, px)*(1.0 - stripe(f.x, 860.0, 150.0, px));
      c0 = mix(c0, ${g(K.green)}*(0.7 + 0.7*vnoise(p*0.012))*light, bed);
    } else if (r < 0.40) {                                                                        // a landing pad
      float l = length(f), R = w*0.80, ring = box1(abs(l - R*0.86), R*0.045, px), disc = 1.0 - smoothstep(R - px, R + px, l);
      c0 = mix(c0, ${g(K.metal)}*0.8*light, disc);
      c0 = mix(c0, ${g(K.lamp)}*0.9, ring*0.85); c0 = mix(c0, ${g(K.concrete)}*1.1*light, box1(l, R*0.36, px)*(1.0 - 0.6*box1(l, R*0.28, px)));
    } else if (r < 0.74) {                                                                        // glass roofs over the halls below
      float roof = box1(af.x, room.x, px)*box1(af.y, room.y, px), bars = max(stripe(f.x, 240.0, 26.0, px), stripe(f.y, 480.0, 34.0, px));
      float pane = hash21(floor(f/vec2(240.0, 480.0) + 0.5) + id*23.0 + 5.0), on = pane < 0.45 ? 0.25 + 1.2*pane : 0.05;
      vec3 glass = mix(${g(K.glass)} + farAt(vec3(d.xy, -d.z), 3.0)*${g(K.mirror)}, ${g(K.lamp)}*${g(K.lampGain)}, on*(1.0 - smoothstep(70.0, 240.0, px)) + 0.25*smoothstep(70.0, 240.0, px));
      c0 = mix(c0, mix(glass, ${g(K.metal)}*light, bars*0.8), roof);
    } else {                                                                                      // plant rooms: dark roofs in rows
      float hut = box1(af.x, room.x, px)*box1(af.y, room.y*0.8, px)*(1.0 - stripe(f.x, 520.0, 190.0, px));
      c0 = mix(c0, ${g(K.metal)}*light*(0.8 + 0.6*stripe(f.y, 130.0, 50.0, px)), hut);
    }
    c0 *= 0.5 + 0.5*smoothstep(0.0, 900.0, q);                                                    // the tier above shades its foot
    c0 = mix(c0, ${g(K.concrete)}*1.3*light, box1(across - q - 60.0, 60.0, px));
  }
  // the corner's edge: a dark rib where two sides meet
  c0 = mix(c0, ${g(K.metal)}*(amb + sun*up*sunny)*1.3, box1(abs(abs(bq) - wide - bs), 40.0, px));
  // distance, then the smog the slope goes down into; its top billows
  float m = t*0.01, lump = vnoise((eye.xy + d.xy*t)*0.000045 + 9.0)*0.65 + vnoise((eye.xy + d.xy*t)*0.00013)*0.35;
  float seen = exp(-m/${g(K.reach)})*smoothstep(${g(deckZ - 4000)}, ${g(deckZ + 26000)}, bz - lump*15000.0 + 6000.0);
  return vec4(c0, seen);
}

void main(){
  vec3 d = normalize(uFwd + uCamRight*vN.x*uTan.x + uCamUp*vN.y*uTan.y), eye = uEye;
  vec4 back = texture(uFar, d); vec3 c = back.rgb*${g(ART.map.range)};
  float r = length(d - ${g(sunDir)})/${g(ART.sun.radius * D2R)};
  c = mix(c, ${g(L.sun.disc)}*${g(L.sun.discGain)}, (1.0 - smoothstep(0.86, 1.08, r))*back.a);
  bool inside = all(greaterThan(eye.xy, vec2(-1.0))) && all(lessThan(eye.xy, ${g([W + 1, H + 1])})); float leave = 0.0;
  if (inside) { vec2 k = (mix(vec2(0.0), ${g([W, H])}, step(0.0, d.xy)) - eye.xy)/(d.xy + (1.0 - step(1e-6, abs(d.xy)))*1e-6); leave = max(min(k.x, k.y), 0.0); }
  if (d.z < -0.2) { vec4 s = slope(eye, d, leave); c = mix(mix(c, farAt(d, 5.0), smoothstep(0.0, 0.30, s.a)), s.rgb, s.a); }      // its haze is a blurred copy of what lies behind: clouds must not show through it
  if (inside && eye.z < ${g(Math.max(layout.ceiling, 1))}) {                                       // through the room's own air
    float fume = 1.0 - pow(1.0 - fogAmount(eye + d*leave), ${g(L.veil)});
    c = mix(c, ${g(look.airMap.color)}, fume);
  }
  o = vec4(c*(1.0 + (hash21(gl_FragCoord.xy + 0.5) - 0.5)*0.012), 1.0);
}`);

  // ── points of light: beacons and traffic, seen from the middle of the floor like the map; the slope's corner lights from the true eye
  const dots = lightList(L, city, pieces, W, H, deckZ), inst = kit.buffer(new Float32Array(dots.flat())), S = 16;
  const lamps = kit.mesh({ mode: gl.TRIANGLE_STRIP, count: 4, attributes: [{ loc: 0, size: 2, data: kit.QUAD },
    ...[1, 2, 3, 4].map((loc, k) => ({ loc, size: 4, buffer: inst, stride: S, offset: k * 4, divisor: 1 }))] });
  const points = kit.program('vista lights', `
layout(location=0) in vec2 aPos; layout(location=1) in vec4 aAt; layout(location=2) in vec4 aColor; layout(location=3) in vec4 aMove; layout(location=4) in vec4 aBlink;
uniform float uPixel; out vec2 vP; out vec3 vC; out float vA;
void main(){
  float run = aMove.w > 0.0 ? fract(uTime*aMove.w + aBlink.x) : 0.0;                              // traffic: how far along its lane
  vec3 rel = aAt.w > 0.5 ? aAt.xyz - uEye : aAt.xyz + aMove.xyz*run;
  float on = aBlink.y > 0.0 ? pow(0.5 + 0.5*cos(6.2832*(uTime/aBlink.y + aBlink.x)), 10.0)*0.9 + 0.1 : 1.0;
  on *= aMove.w > 0.0 ? smoothstep(0.0, 0.06, run)*(1.0 - smoothstep(0.94, 1.0, run)) : 1.0;
  if (aAt.w > 0.5) {                                                                              // on the slope: does the edge of a setback above it stand in the way?
    vec2 half_ = ${g([W / 2, H / 2])}, side = sign(aAt.xy - half_), o = (uEye.xy - half_)*side - half_, d = (aAt.xy - half_)*side - half_ - o;
    ${pieces.filter(p => !p[4]).map(p => `{ vec2 t = (${g(p[2])} - o)/max(d, vec2(1.0)); float k = min(t.x, t.y); if (k > 0.0 && k < 0.995) on *= smoothstep(-60.0, 60.0, mix(uEye.z, aAt.z, k) - ${g(p[3])}); }`).join(' ')}
  }
  float want = aColor.w/uPixel*0.5, r = max(want, 2.4);                                           // pixels; a smaller one keeps its light, not its size
  vec4 p = uVP*vec4(uEye + normalize(rel)*1000.0, 1.0);
  p.xy += aPos*r*2.0/uResolution*p.w; p.z = p.w;
  vP = aPos; vC = aColor.rgb; vA = on*min(1.0, want*want/(r*r) + 0.25);
  gl_Position = p;
}`, `
in vec2 vP; in vec3 vC; in float vA; uniform float uVeil; out vec4 o;
void main(){ float r = dot(vP, vP); if (r > 1.0) discard; float a = min((exp(-r*4.5) - 0.011)*1.5, 1.0)*vA*uVeil; o = vec4(vC*a, a); }      // laid over, not added: red added to a bright sky is only a paler sky`);

  const bytes = 6 * far.size * far.size * 4 * 4 / 3;
  return {
    info: { bakeMs, size: far.size, megabytes: bytes / 1048576, triangles: city.count / 3, lights: dots.length },
    drawOpaque(f) {
      const ty = Math.tan(f.fov / 2), pixel = 2 * ty / f.height;                                  // radians per pixel at the centre of the view
      gl.depthMask(false); gl.useProgram(main.p);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_CUBE_MAP, far.tex); gl.uniform1i(main.u.uFar, 0);
      gl.uniform3fv(main.u.uFwd, f.camFwd); gl.uniform2f(main.u.uTan, ty * f.aspect, ty); gl.uniform1f(main.u.uPixel, pixel);
      kit.quad.draw();
      const e = f.eye, B = f.view.building, inside = e[0] > 0 && e[0] < W && e[1] > 0 && e[1] < H;      // a room's fumes put the small lights out first
      const foul = inside && B ? 1 - B.rooms[Math.max(0, roomAt(B, e))].air : 0;
      gl.useProgram(points.p); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.uniform1f(points.u.uPixel, pixel); gl.uniform1f(points.u.uVeil, (1 - Math.min(1, Math.max(0, foul))) ** 2);
      lamps.draw(dots.length);
    },
    dispose() { gl.deleteTexture(far.tex); gl.deleteProgram(main.p); gl.deleteProgram(points.p); gl.deleteBuffer(inst); lamps.dispose(); },
  };
}
const roomAt = (B, e) => B.rooms.findIndex(r => e[0] >= r.x0 - 13 && e[0] <= r.x1 + 13 && e[1] >= r.y0 - 13 && e[1] <= r.y1 + 13);

// ───────────── Shared by the bake and the live pass: stripes and edges that fade to their mean when they get finer than a pixel ─────────────
const filters = `
float box1(float x, float half_, float px){ px = max(px, 1e-3); return clamp((min(x + px*0.5, half_) - max(x - px*0.5, -half_))/px, 0.0, 1.0); }      // the share of a pixel at x that lies within ±half_
float stripe(float x, float period, float w, float px){                                           // stripes of width w, one in the middle of every period
  float d = (fract(x/period) - 0.5)*period;
  return mix(box1(d, w*0.5, px), w/period, smoothstep(0.22, 0.42, px/period));                                          // gone when a period is under 2.4 pixels, fading from 4.5
}`;

// ───────────── The bake ─────────────
async function bake(gl, kit, L, city, sunDir) {
  const g = kit.glsl, A = L.air, M = ART.map, S = L.smog, T = L.towers;
  const size = M.sizes.find(([from]) => kit.quality.scale >= from)[1], drop = ART.altitude - ART.deck, rel = z => z - ART.altitude;
  const float = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
  const AIR = `
uniform float uPix; uniform highp sampler2DShadow uShade; uniform mat4 uToShade;
${filters}
const vec3 SUN = ${g(sunDir)};
vec3 hazeAt(vec3 d){ float s = 0.5 + 0.5*dot(normalize(d.xy + 1e-5), normalize(SUN.xy)); return mix(${g(A.hazeAway)}, ${g(A.hazeSun)}, pow(s, ${g(A.sunSpread)})); }
float shadeAt(vec3 p, float soft){
  vec3 s = (uToShade*vec4(p, 1.0)).xyz*0.5 + 0.5; if (any(greaterThan(abs(s - 0.5), vec3(0.5)))) return 1.0;
  float sum = 0.0; for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) sum += texture(uShade, vec3(s.xy + vec2(x, y)*soft, s.z));
  return sum/25.0;
}
float fbm(vec2 p, float fine){ float a = 0.5, s = 0.0; for (int i = 0; i < 6; i++) { s += a*(vnoise(p)*(1.0 - fine) + 0.5*fine); p = mat2(1.6, 1.2, -1.2, 1.6)*p + 3.7; a *= 0.5; fine = min(1.0, fine*2.0); } return s; }
float lumps(vec2 p, float fine){                                                                  // soft heaps with creases between them, 0..1
  float a = 0.55, s = 0.0; p += (vec2(vnoise(p*0.45), vnoise(p*0.45 + 40.0)) - 0.5)*1.3;
  for (int i = 0; i < 5; i++) { float n = abs(vnoise(p)*2.0 - 1.0); s += a*mix(n*(2.0 - n), 0.58, min(fine, 1.0)); p = mat2(1.7, 1.1, -1.1, 1.7)*p + 7.3; a *= 0.45; fine *= 2.0; }
  return s;
}
vec3 backdrop(vec3 d){
  vec3 haze = hazeAt(d); float toward = dot(d, SUN), off = length(d - SUN)*57.2958;
  if (d.z >= -0.0005) {
    float z = max(d.z, 0.0), climb = (1.0 - exp(-z/${g(A.climb)}))/(1.0 - exp(-1.0/${g(A.climb)}));
    vec3 c = mix(haze, ${g(A.zenith)}, climb);
    vec2 p = d.xy/(z + 0.09); p = vec2(dot(p, vec2(0.83, 0.56)), dot(p, vec2(-0.56, 0.83))*3.2);
    float s = smoothstep(0.46, 0.80, fbm(p*0.75 + 2.0, 0.0))*smoothstep(0.35, 0.62, fbm(p*0.21 + 11.0, 0.0))*smoothstep(0.02, 0.22, z);
    c = mix(c, ${g(A.streaks)}*(0.80 + 0.35*max(toward, 0.0)), s*${g(A.streakAmount)});
    c = mix(c, ${g(A.band)}*mix(0.92, 1.45, smoothstep(0.3, 1.0, toward)), ${g(A.bandAmount)}*exp(-z/${g(A.bandHeight)}));
    return c + ${g(L.sun.halo)}*${g(L.sun.haloGain)}*exp(-off/${g(L.sun.haloSize)});
  }
  float t = ${g(drop)}/(-d.z); vec3 P = d*t; vec2 q = P.xy/${g(ART.billow.size)};
  float px = t*uPix, fine = clamp(px*t/${g(drop)}/${g(ART.billow.size)}*1.2, 0.0, 1.0);
  float h = lumps(q, fine), h2 = lumps(q + normalize(SUN.xy)*0.22, fine), swell = fbm(q*0.13 + 5.0, 0.0);
  float light = clamp(0.52 + (h - h2)*${g(S.relief)} + (swell - 0.5)*1.5 + (h - 0.62)*0.55, 0.0, 1.0);
  float sh = mix(${g(S.shadow)}, 1.0, shadeAt(P + SUN*30.0 + vec3(0.0, 0.0, 15.0), 0.0016));
  vec3 c = mix(${g(S.shade)}, ${g(S.lit)}, smoothstep(0.0, 1.0, light)*mix(0.25, 1.0, (sh - ${g(S.shadow)})/${g(1 - S.shadow)}))*mix(1.0, sh, 0.55);
  float thin = smoothstep(0.50, 0.34, swell)*smoothstep(0.72, 0.40, h);
  c = mix(c, ${g(S.hollow)}, thin*0.55) + ${g(S.glow)}*${g(S.glowGain)}*thin*(0.5 + vnoise(P.xy/90.0));
  c = mix(c, haze, 1.0 - exp(-pow(t/${g(A.reach * 1.15)}, 1.3)));
  c = mix(c, ${g(A.band)}*mix(0.92, 1.45, smoothstep(0.3, 1.0, toward)), ${g(A.bandAmount)}*exp(d.z/${g(A.bandHeight * 0.4)}));
  return c + ${g(L.sun.halo)}*${g(L.sun.haloGain)}*exp(-off/${g(L.sun.haloSize)});
}`;
  const back = kit.program('vista backdrop', `layout(location=0) in vec2 aPos; uniform vec3 uN, uS, uT; uniform vec2 uJit; out vec3 vD;
void main(){ vD = uN + uS*(aPos.x - uJit.x) + uT*(aPos.y - uJit.y); gl_Position = vec4(aPos, 1.0, 1.0); }`,
    `${AIR}\nin vec3 vD; out vec4 o; void main(){ vec3 d = normalize(vD); o = vec4(backdrop(d), d.z > 0.0 ? 1.0 : 0.0); }`);
  const ATTR = `layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNormal; layout(location=2) in vec4 aFace; layout(location=3) in vec4 aKind;`;
  const towers = kit.program('vista towers', `${ATTR}
uniform vec3 uN, uS, uT; uniform vec2 uJit; out vec3 vP, vNor; out vec4 vF; flat out vec4 vK;
void main(){
  vP = aPos; vNor = aNormal; vF = aFace; vK = aKind;
  float w = dot(aPos, uN); const float n = 150.0, f = 60000.0;
  gl_Position = vec4(dot(aPos, uS) + uJit.x*w, dot(aPos, uT) + uJit.y*w, (w*(f + n) - 2.0*f*n)/(f - n), w);
}`, `${AIR}
in vec3 vP, vNor; in vec4 vF; flat in vec4 vK; out vec4 o;
// vF: along the wall from its middle, height above the ground, half the wall's width, the tower's top. vK: kind, seed 0..1, metres from us, emblem
float seg(vec2 p, vec2 a, vec2 b){ vec2 q = p - a, e = b - a; return length(q - e*clamp(dot(q, e)/dot(e, e), 0.0, 1.0)); }
float emblem(vec2 p, float k){                                                                    // < 0 inside the mark
  float r = length(p);
  if (k < 0.5) return min(abs(r - 0.52) - 0.13, max(abs(p.x) - 0.11, abs(p.y) - 0.52));            // a ring, barred
  if (k < 1.5) return min(max(r - 0.62, p.y + 0.06), max(length(p - vec2(0.0, 0.12)) - 0.34, -p.y + 0.12));       // two halves
  if (k < 2.5) { float d = 1e3; for (int i = 0; i < 3; i++) { float y = p.y + 0.46 - float(i)*0.38; d = min(d, abs(y - abs(p.x)*0.55) - 0.10); } return max(d, abs(p.x) - 0.56); }    // chevrons
  if (k < 3.5) return min(length(p - vec2(-0.30, -0.22)) - 0.27, min(length(p - vec2(0.30, -0.22)) - 0.27, length(p - vec2(0.0, 0.32)) - 0.27));       // three discs
  if (k < 4.5) { vec2 q = abs(p); return max(max(q.x*0.866 + q.y*0.5, q.y) - 0.60, -(max(q.x*0.866 + q.y*0.5, q.y) - 0.34)); }                          // a hexagon
  return max(abs(p.x) + abs(p.y) - 0.68, -(abs(p.x - 0.14) + abs(p.y) - 0.36));                    // a lozenge, notched
}
void main(){
  vec3 d = normalize(vP), n = normalize(vNor); float dist = length(vP), px = dist*uPix, alt = vP.z + ${g(ART.altitude)}, u = vF.x, hw = vF.z, top = vF.w, kind = vK.x, seed = vK.y;
  float texel = vK.z*uPix, s1 = fract(seed*17.31), s2 = fract(seed*71.77), s3 = fract(seed*193.1), sunny = max(dot(n, SUN), 0.0);
  float sh = sunny > 0.0 ? shadeAt(vP + n*25.0, 0.0006) : 0.0, gain = 0.0; vec3 glow = vec3(0.0), alb = ${g(T.concrete)}; bool roof = n.z > 0.9;
  if (kind > 5.5) {                                                                               // a sign: vF.xy run from -1 to 1
    vec3 ink = ${g(T.signInk)}, col = s1 < 0.34 ? ${g(T.sign[0])} : s1 < 0.6 ? ${g(T.sign[1])} : s1 < 0.8 ? ${g(T.sign[2])} : ${g(T.sign[3])};
    float e = emblem(vF.xy*vec2(hw/top, 1.0)*(hw > top ? 1.0 : top/hw)*1.02, floor(vK.w)), w = px/min(hw, top), m = 1.0 - smoothstep(-w, w, e);
    float rim = max(abs(vF.x)*hw - hw, abs(vF.y)*top - top) + 7.0;
    if (s2 < 0.5) { vec3 c = col; col = ink; ink = c; }
    glow = mix(mix(col, ink, m), ${g(T.dark)}, step(0.0, rim))*${g(T.signGain)}; alb = vec3(0.0);
  } else if (kind > 4.5) {                                                                        // bridges, needles and the ring's outside
    alb = mix(${g(T.concrete)}, ${g(T.glass)}, 0.75)*(1.0 - 0.35*stripe(alt, 90.0, 30.0, px));
    glow = ${g(T.lamp)}*${g(T.lampGain)}*stripe(alt + s1*90.0, 210.0, 14.0, px)*0.8;
    if (kind > 5.2) { alb = mix(${g(T.concrete)}, ${g(T.glass)}, 0.7)*(1.0 - 0.45*stripe(u, 150.0, 30.0, px)); glow = ${g(T.seam[0])}*${g(T.seamGain)}*box1(vF.y, 0.13, px/60.0); }
  } else if (kind > 2.5) {                                                                        // too far for detail
    alb = mix(${g(T.concrete)}, ${g(T.glass)}, 0.3 + 0.5*s1);
  } else if (roof) { alb = ${g(T.concrete)}*0.8; }
  else if (kind > 1.5) {                                                                          // the wall: broad decks, piers, deep dark recesses, lit floors in blocks
    float bay = max(150.0, texel*8.0), deck = max(105.0, texel*6.0), tall = deck*3.0; vec2 q = vec2(u + hw, alt - 700.0);
    vec2 f = (fract(q/vec2(bay, tall)) - 0.5)*vec2(bay, tall); float r = hash21(floor(q/vec2(bay, tall)) + seed*31.0);
    float piers = stripe(q.x + bay*0.5, bay, bay*0.16, px), decks = stripe(q.y + deck*0.5, deck, deck*0.20, px), belt = stripe(q.y + tall*0.5, tall, deck*0.42, px);
    float pit = step(r, 0.24)*box1(f.x, bay*0.34, px)*box1(f.y, tall*0.36, px);
    alb = mix(${g(T.glass)}*1.05, ${g(T.concrete)}*0.80, max(piers, decks)); alb = mix(alb, ${g(T.concrete)}*1.05, belt); alb = mix(alb, ${g(T.dark)}*0.35, pit);
    float block = hash21(floor(q/vec2(bay*2.0, tall)) + 3.5 + seed), row = hash21(vec2(floor(q.y/deck), floor(q.x/(bay*2.0)) + 40.0));
    glow = ${g(T.lamp)}*${g(T.lampGain)}*step(0.52, block)*step(0.35, row)*(0.35 + 0.65*row)*(1.0 - max(max(piers, decks), belt))*(1.0 - pit)*0.75;
  } else {
    float storey = max(13.0 + 6.0*s1, texel*4.6), id = floor(alt/storey), r = hash21(vec2(id, seed*91.0)), fins = stripe(u, 30.0 + 40.0*s2, 7.0, px), rows = stripe(alt, storey, storey*0.42, px);
    float crown = smoothstep(90.0, 60.0, top - alt);
    if (kind > 0.5) alb = mix(${g(T.glass)}, ${g(T.dark)}, 0.5*rows)*(0.8 + 0.5*s3) + 0.10*fins*${g(T.concrete)};                        // dark glass
    else alb = mix(${g(T.concrete)}*(0.75 + 0.35*s3), ${g(T.glass)}, rows*0.75)*(1.0 - 0.25*fins);                                       // pale concrete, banded
    alb = mix(alb, ${g(T.dark)}, 0.6*stripe(alt + 40.0*s2, 210.0, 22.0, px));
    float run = hash21(vec2(floor(u/max(46.0, texel*7.0) + seed*9.0), id)), busy = hash21(vec2(floor(alt/210.0), seed*37.0)), on = step(0.93 - 0.30*busy*busy, run)*(0.4 + 0.6*fract(run*47.0));
    glow = ${g(T.lamp)}*${g(T.lampGain)}*on*rows*1.0;
    vec3 seam = s2 < 0.55 ? ${g(T.seam[0])} : ${g(T.seam[1])};
    if (s3 < 0.62 && hw > 75.0) glow += seam*${g(T.seamGain)}*box1(abs(u) - hw*(0.25 + 0.5*s1)*step(0.3, s1), max(3.6, texel*0.45), px)*smoothstep(1100.0, 1500.0, alt)*(1.0 - crown*0.4);
    if (s1 > 0.55 && top > 1600.0) glow += seam*0.7*${g(T.seamGain)}*box1(top - alt - 16.0, max(4.0, texel*0.4), px);
  }
  float low = smoothstep(${g(ART.deck)}, ${g(ART.deck + 900)}, alt);                               // walls near the smog get its light, and lose some of the sky's
  vec3 amb = mix(${g(L.ambient.deck)}, ${g(L.ambient.sky)}, clamp(0.5 + 0.5*n.z + 0.25*low, 0.0, 1.0))*(0.78 + 0.22*low);
  float glance = pow(1.0 - abs(dot(d, n)), 4.0);
  vec3 c = alb*(${g(L.sun.light)}*${g(L.sun.gain)}*sunny*sh + amb) + glow + hazeAt(reflect(d, n))*(kind < 5.5 && !roof ? 0.10 + 0.12*glance : 0.0);
  float thick = 1.0 + ${g(A.thick)}*exp(-max(alt - ${g(ART.deck)}, 0.0)/${g(A.thickHeight)});
  float toward = max(dot(d, SUN), 0.0), f = 1.0 - exp(-dist/${g(A.reach)}*thick);
  vec3 behind = backdrop(d);
  c = mix(c, mix(hazeAt(d), behind, 0.45*f), f);
  float lump = lumps(vP.xy/${g(ART.billow.size)}, 0.0), sink = smoothstep(${g(ART.deck - 20)}, ${g(ART.deck - 20 + ART.fade)}, alt - lump*${g(ART.billow.height)} + ${g(ART.billow.height * 0.4)});
  o = vec4(mix(behind, c, sink), 0.0);
}`);
  const dark = kit.program('vista shadow', `${ATTR} uniform mat4 uToShade; void main(){ gl_Position = uToShade*vec4(aPos, 1.0); }`, 'void main(){}');
  const out = kit.program('vista store', `layout(location=0) in vec2 aPos; void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }`, `
uniform sampler2D uTex; out vec4 o;
void main(){ vec4 c = texelFetch(uTex, ivec2(gl_FragCoord.xy), 0)/${g(ART.map.range)};                                 // stored as sRGB bytes; the grain hides their steps
  vec3 r = vec3(hash21(gl_FragCoord.xy + 0.5), hash21(gl_FragCoord.xy + 41.5), hash21(gl_FragCoord.xy + 97.5)) - 0.5;
  o = vec4(max(c.rgb + r*2.2*pow(max(c.rgb, 1e-4), vec3(0.545))/255.0, 0.0), c.a*${g(ART.map.range)}); }`);

  // ── targets
  const made = [], tex2 = (internal, w, filter) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, internal, w, w);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); made.push(() => gl.deleteTexture(t)); return t; };
  const target = (texture, where = gl.TEXTURE_2D, attach = gl.COLOR_ATTACHMENT0) => { const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); if (texture) gl.framebufferTexture2D(gl.FRAMEBUFFER, attach, where, texture, 0); made.push(() => gl.deleteFramebuffer(f)); return f; };
  const whole = what => { if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error(`${what} target is incomplete`); };
  const shadeTex = tex2(gl.DEPTH_COMPONENT24, M.shadow, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
  const shadeFbo = target(shadeTex, gl.TEXTURE_2D, gl.DEPTH_ATTACHMENT); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE); whole('shadow');
  const kind = float ? gl.RGBA16F : gl.RGBA8, one = tex2(kind, size, gl.NEAREST), sum = tex2(kind, size, gl.NEAREST);
  const oneFbo = target(one), rb = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, size, size);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb); made.push(() => gl.deleteRenderbuffer(rb)); whole('bake');
  const sumFbo = target(sum); whole('sum');
  const cube = gl.createTexture(), levels = Math.log2(size) + 1 | 0; gl.bindTexture(gl.TEXTURE_CUBE_MAP, cube); gl.texStorage2D(gl.TEXTURE_CUBE_MAP, levels, gl.SRGB8_ALPHA8, size, size);
  gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  const cubeFbo = target(null);
  const add = kit.program('vista add', `layout(location=0) in vec2 aPos; void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }`, `uniform sampler2D uTex; out vec4 o; void main(){ o = texelFetch(uTex, ivec2(gl_FragCoord.xy), 0); }`);

  // ── the sun's view of it all, own pyramid included: along the light, over ±reach metres
  const reach = 9000, zr = 14000, right = kit.norm3(kit.cross([0, 0, 1], sunDir)), up = kit.cross(sunDir, right), m = new Float32Array(16), mid = [-2500, 0, -400], dot = kit.dot3;
  const upSpan = 2400;                                 // seen from so low a sun everything lies in a flat strip
  for (let i = 0; i < 3; i++) { m[i * 4] = right[i] / reach; m[i * 4 + 1] = up[i] / upSpan; m[i * 4 + 2] = -sunDir[i] / zr; }
  m[12] = -dot(right, mid) / reach; m[13] = -dot(up, mid) / upSpan; m[14] = dot(sunDir, mid) / zr; m[15] = 1;
  const reset = () => { gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LEQUAL); gl.colorMask(true, true, true, true); };
  reset(); gl.bindFramebuffer(gl.FRAMEBUFFER, shadeFbo); gl.viewport(0, 0, M.shadow, M.shadow); gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(2, 4); gl.useProgram(dark.p); gl.uniformMatrix4fv(dark.u.uToShade, false, m); city.mesh.draw(); city.own.draw(); gl.disable(gl.POLYGON_OFFSET_FILL);

  const FACES = [[[1, 0, 0], [0, 0, -1], [0, -1, 0]], [[-1, 0, 0], [0, 0, 1], [0, -1, 0]], [[0, 1, 0], [1, 0, 0], [0, 0, 1]], [[0, -1, 0], [1, 0, 0], [0, 0, -1]], [[0, 0, 1], [1, 0, 0], [0, -1, 0]], [[0, 0, -1], [-1, 0, 0], [0, -1, 0]]];
  const jit = Array.from({ length: M.passes }, (_, k) => [((k + 0.5) / M.passes - 0.5) * 2 / size, (((k * 0.618034 + 0.31) % 1) - 0.5) * 2 / size]);      // within one pixel
  for (const [i, [n, s, t]] of FACES.entries()) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, sumFbo); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    for (const [k, j] of jit.entries()) {
      reset(); gl.viewport(0, 0, size, size); gl.bindFramebuffer(gl.FRAMEBUFFER, oneFbo); gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, shadeTex);
      for (const [p, draw] of [[towers, () => city.mesh.draw()], [back, () => kit.quad.draw()]]) {      // the backdrop last, where no tower is
        gl.useProgram(p.p); gl.uniform1i(p.u.uShade, 0); gl.uniformMatrix4fv(p.u.uToShade, false, m); gl.uniform1f(p.u.uPix, 2 / size);
        gl.uniform3fv(p.u.uN, n); gl.uniform3fv(p.u.uS, s); gl.uniform3fv(p.u.uT, t); gl.uniform2fv(p.u.uJit, j); draw();
      }
      gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendColor(0, 0, 0, 1 / (k + 1)); gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA);      // a running mean
      gl.bindFramebuffer(gl.FRAMEBUFFER, sumFbo); gl.bindTexture(gl.TEXTURE_2D, one); gl.useProgram(add.p); gl.uniform1i(add.u.uTex, 0); kit.quad.draw(); gl.disable(gl.BLEND);
      gl.flush(); await kit.breathe();
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, cubeFbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + i, cube, 0); if (!i) whole('cube map');
    reset(); gl.disable(gl.DEPTH_TEST); gl.viewport(0, 0, size, size); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, sum); gl.useProgram(out.p); gl.uniform1i(out.u.uTex, 0); kit.quad.draw();
  }
  gl.bindTexture(gl.TEXTURE_CUBE_MAP, cube); gl.generateMipmap(gl.TEXTURE_CUBE_MAP);
  gl.bindTexture(gl.TEXTURE_2D, null); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindRenderbuffer(gl.RENDERBUFFER, null); reset();
  const err = gl.getError(); if (err) throw new Error(`GL error ${err} while baking`);      // the stage would not see it
  for (const f of made) f(); for (const p of [back, towers, dark, out, add]) gl.deleteProgram(p.p); city.mesh.dispose(); city.own.dispose();
  return { tex: cube, size };
}

// ───────────── The city: triangles, in metres from the eye ─────────────
// Every corner: position 3, normal 3, (along, altitude, half width, top) 4, (kind, seed, metres from us, emblem) 4.
// Kinds: 0 pale concrete, 1 dark glass, 2 the wall's grid of lights, 3 plain, 5 needles and bridges, 5.5 the ring, 6 a sign.
function buildCity(kit) {
  let seed = ART.seed; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }, between = ([a, b]) => a + (b - a) * rnd();
  const V = [], solids = [], ends = [], beacons = [], A0 = ART.altitude;
  function quad(p, uv, half, top, kind, sd, extra = 0, into = V, n = null) {
    n = n || kit.norm3(kit.cross(sub(p[1], p[0]), sub(p[3], p[0])));
    for (const i of [0, 1, 2, 0, 2, 3]) into.push(p[i][0], p[i][1], p[i][2] - A0, ...n, uv[i][0], uv[i][1], half, top, kind, sd, Math.hypot(p[0][0], p[0][1]), extra);
  }
  // A tower section: `sides` walls round (x, y), half widths a × b, turned by rot, from z0 to z1, scaled by s1 at the top.
  function loft(x, y, a, b, rot, z0, z1, s1, kind, sd, { sides = 4, top = z1, into = V } = {}) {
    const c = Math.cos(rot), s = Math.sin(rot), ring = (k, z) => Array.from({ length: sides }, (_, i) => { const w = (i + 0.5) / sides * Math.PI * 2, m = sides === 4 ? Math.SQRT2 : 1, u = Math.cos(w) * a * k * m, v = Math.sin(w) * b * k * m; return [x + u * c - v * s, y + u * s + v * c, z]; });
    const lo = ring(1, z0), hi = ring(s1, z1);
    for (let i = 0; i < sides; i++) { const j = (i + 1) % sides, h = Math.hypot(lo[j][0] - lo[i][0], lo[j][1] - lo[i][1]) / 2, h1 = h * s1; quad([lo[i], lo[j], hi[j], hi[i]], [[-h, z0], [h, z0], [h1, z1], [-h1, z1]], h, top, kind, sd, 0, into); }
    if (s1 > 0.02) for (let i = 1; i < sides - 1; i += 2) quad([hi[0], hi[i], hi[i + 1], hi[Math.min(i + 2, sides - 1)]], [[0, z1], [0, z1], [0, z1], [0, z1]], a, top, kind, sd, 0, into, [0, 0, 1]);
    if (into === V) solids.push({ x, y, a: a * Math.max(s1, 0.5), b: b * Math.max(s1, 0.5), rot, z1 });
  }
  const beacon = (x, y, z, big = 1) => beacons.push({ x, y, z: z - A0, big });
  const free = (az, dist, half) => ART.clear.every(c => dist > c.to || Math.abs(((az - c.az + 540) % 360) - 180) > c.half + half);

  // ── ordinary towers, in rings
  const signs = [];
  ART.rings.forEach((R, layer) => { const shift = rnd() * 360;
    for (let i = 0; i < R.count; i++) {
      let az = shift + (i + 0.15 + rnd() * 0.7) * 360 / R.count, dist = between(R.dist); const w = between(R.width) / 2, half = Math.atan(w * 1.3 / dist) / D2R;
      const giant = rnd() < R.tall, form = rnd(), sd = rnd(), glass = rnd() < 0.45 ? 1 : 0, kind = R.plain ? 3 : glass, r1 = rnd(), r2 = rnd();
      if (!free(az, dist, half)) continue;
      const top = giant ? Math.min(1700 + (R.peak - 1700) * (0.25 + 0.75 * r1), ART.altitude + dist * Math.tan(ART.rise * D2R) * (0.72 + 0.28 * r2)) : between(R.top), [x, y] = at(az, dist), rot = az * D2R + (r2 - 0.5) * 1.1, b = w * (0.55 + 0.45 * r1), z0 = 400;
      if (form < 0.34) {                               // a slab, with a second one leaning on it
        loft(x, y, w * 0.62, w * 1.15, rot, z0, top, 1, kind, sd); loft(x + Math.cos(rot) * w * 0.5, y + Math.sin(rot) * w * 0.5, w * 0.42, w * 0.8, rot, z0, top * (0.80 + 0.12 * r2), 1, kind, fr(sd * 3.3), { top: top * 0.86 });
        beacon(x, y, top + 6);
      } else if (form < 0.60) {                        // stepped back three times
        let z = z0; const cuts = [0.52, 0.74, 0.90, 1], keep = [1, 0.78, 0.55, 0.32];
        cuts.forEach((c, k) => { const z1 = 500 + (top - 500) * c; loft(x, y, w * keep[k], b * keep[k], rot, z, z1, 1, kind, sd, { top: z1 }); z = z1; }); beacon(x, y, top + 6);
      } else if (form < 0.80) {                        // a drum that widens upwards, on a stem
        const waist = 600 + (top - 600) * 0.35, brow = top - (top - 600) * 0.10; loft(x, y, w * 0.72, w * 0.72, rot, z0, waist, 0.86, kind, sd, { sides: 12 }); loft(x, y, w * 0.62, w * 0.62, rot, waist, brow, 1.45, kind, sd, { sides: 12 }); loft(x, y, w * 0.55, w * 0.55, rot, brow, top, 0.9, kind, fr(sd * 2.7), { sides: 12 }); beacon(x, y, top + 5);
      } else if (form < 0.92) {                        // an open top: two blades with a gap, tied by floors
        const q = [-Math.sin(rot) * w * 0.7, Math.cos(rot) * w * 0.7];
        for (const k of [-1, 1]) loft(x + q[0] * k, y + q[1] * k, w * 0.6, w * 0.36, rot, z0, top * (k > 0 ? 1 : 0.86), 1, kind, sd, { top: top * (k > 0 ? 1 : 0.86) }); loft(x, y, w * 0.5, w * 0.5, rot, z0, z0 + (top - z0) * 0.72, 1, kind, fr(sd * 5.1)); beacon(x + q[0], y + q[1], top + 5);
      } else {                                         // a ziggurat, broad
        for (let k = 0; k < 5; k++) loft(x, y, w * (1.8 - k * 0.32), w * (1.8 - k * 0.32), rot, k ? 500 + (top - 500) * k / 5 : z0, 500 + (top - 500) * (k + 1) / 5, 0.94, kind, sd, { top: 500 + (top - 500) * (k + 1) / 5 });
        beacon(x, y, top + 5, 0.7);
      }
      if (!R.plain) ends.push({ x, y, az, dist, top, layer, w });
      if (!R.plain && form < 0.34 && top > 1380) signs.push({ x, y, a: w * 0.62, b: w * 1.15, rot, top, dist });
    }
  });
  for (const [az, dist, half, top] of ART.farPyramids) { const [x, y] = at(az, dist); loft(x, y, half, half, az * D2R + 0.5, 500, top, 0.03, 3, 0.2); }

  // ── north: twin towers joined by bridges
  { const N = ART.north, [x, y] = at(N.az, N.dist), r = N.az * D2R, off = N.half + N.gap / 2, px = -Math.sin(r), py = Math.cos(r);
    N.top.forEach((top, k) => { const t = k ? 1 : -1, cx = x + px * off * t, cy = y + py * off * t, w = N.half, lean = i => [cx - px * t * i, cy - py * t * i];      // monoliths, stepped on the outside only, so that they lean together
      [[0, 400, 1420], [0.16, 1420, 1880], [0.30, 1880, top - 130], [0.52, top - 130, top]].forEach(([cut, z0, z1]) => { const [qx, qy] = lean(w * cut); loft(qx, qy, w * 0.62, w * (1 - cut), r, z0, z1, 1, 1, k ? 0.031 : 0.034, { top: z1 }); });
      const [bx, by] = lean(w * 0.52); beacon(bx, by, top + 6, 1.4); });
    for (const [z, h] of N.bridges) { loft(x, y, N.half * 0.34, off, r, z - h / 2, z + h / 2, 1, 5, 0.07); loft(x, y, N.half * 0.2, off, r, z - h * 0.9, z - h / 2, 1, 5, 0.5); } }
  // ── east: a stepped pyramid far off, the sun behind it
  { const E = ART.east, [x, y] = at(E.az, E.dist); for (let k = 0; k < E.steps; k++) { const f = k / E.steps, z = 500 + (E.top - 500) * f, z1 = 500 + (E.top - 500) * (k + 1) / E.steps, h = E.half * (1 - f); loft(x, y, h, h, E.az * D2R, z, z1, (1 - (k + 0.86) / E.steps) / (1 - f), 3, 0.1); } beacon(x, y, E.top + 6); }
  // ── south: one enormous wall, stepped, cleft down to the smog
  { const Q = ART.south, r = Q.az * D2R, h = Q.half, put = (u, f) => { const [x, y] = at(Q.az, Q.dist - f); return [x - Math.sin(r) * u, y + Math.cos(r) * u]; };
    Q.blocks.forEach(([a, b, top, f], i) => { const [x, y] = put((a + b) / 2 * h, f), w = (b - a) / 2 * h, z = top - (top - 700) * 0.16, sd = 0.11 + i * 0.13; loft(x, y, Q.deep, w, r, 400, z, 1, 2, sd, { top }); loft(x, y, Q.deep * 0.7, w * 0.74, r, z, top, 1, 2, sd, { top }); beacon(x, y, top + 8, 1.2); });
    const [a, b] = [Q.blocks[1][1] * h, Q.blocks[2][0] * h]; for (const [z, t] of Q.ties) { const [x, y] = put((a + b) / 2, 60); loft(x, y, 60, (b - a) / 2 + 20, r, z - t, z + t, 1, 5, 0.4); } }
  // ── west: needles round a ring
  { const Q = ART.west, O = Q.ring, r = Q.az * D2R, put = (u, b) => { const [x, y] = at(Q.az, Q.dist + b); return [x - Math.sin(r) * u, y + Math.cos(r) * u]; };
    for (const [u, b, w, top] of Q.needles) { const [x, y] = put(u, b); loft(x, y, w, w, r, 400, top * 0.62, 0.62, 5, fr(u * 0.0137 + 3), { sides: 10, top }); loft(x, y, w * 0.62, w * 0.62, r, top * 0.62, top, 0.10, 5, fr(u * 0.0137 + 3), { sides: 10 }); beacon(x, y, top + 5, 1.1); }
    const [cx, cy] = put(0, 0), q = r + O.turn * D2R, ax = [-Math.sin(q), Math.cos(q)], fw = [Math.cos(q), Math.sin(q)], n = 96, R0 = O.radius - O.thick, R1 = O.radius + O.thick, deep = O.thick * 1.15;
    const p = (w, R, f) => [cx + ax[0] * Math.cos(w) * R + fw[0] * f, cy + ax[1] * Math.cos(w) * R + fw[1] * f, O.alt + Math.sin(w) * R];
    for (let i = 0; i < n; i++) { const w0 = i / n * Math.PI * 2, w1 = (i + 1) / n * Math.PI * 2, a0 = w0 * O.radius, a1 = w1 * O.radius, uv = [[a0, -1], [a1, -1], [a1, 1], [a0, 1]], mid = (w0 + w1) / 2, rad = [ax[0] * Math.cos(mid), ax[1] * Math.cos(mid), Math.sin(mid)];
      quad([p(w0, R0, -deep), p(w1, R0, -deep), p(w1, R1, -deep), p(w0, R1, -deep)], uv, 1, 1, 5.5, 0.5, 0, V, [-fw[0], -fw[1], 0]);
      quad([p(w0, R1, -deep), p(w1, R1, -deep), p(w1, R1, deep), p(w0, R1, deep)], uv, 1, 1, 5.5, 0.5, 0, V, rad); quad([p(w0, R0, -deep), p(w1, R0, -deep), p(w1, R0, deep), p(w0, R0, deep)], uv, 1, 1, 5.5, 0.5, 0, V, rad.map(v => -v)); }
    for (const u of [-1, 1]) { const w = u * (O.radius * 0.72), x = cx + ax[0] * w, y = cy + ax[1] * w; loft(x, y, 34, 34, q, 400, O.alt - O.radius * 0.69, 0.7, 5, 0.6); } }
  // ── thin sky-bridges between neighbours
  { const near = ends.filter(e => e.layer >= 1 && e.top > 1250).sort((a, b) => a.az - b.az); let n = 0;
    for (let i = 0; i + 1 < near.length && n < ART.bridges; i++) { const a = near[i], b = near[i + 1], d = Math.hypot(a.x - b.x, a.y - b.y); if (d > 2000 || d < 300) continue;
      const z = Math.min(a.top, b.top) * (0.80 + 0.12 * fr(i * 0.37)), r = Math.atan2(b.y - a.y, b.x - a.x); loft((a.x + b.x) / 2, (a.y + b.y) / 2, d / 2, 11, r, z - 9, z + 9, 1, 5, 0.9); n++; } }
  // ── signs, on the wall that looks our way
  signs.sort((a, b) => a.dist - b.dist).slice(0, ART.signs.count).forEach((S, i) => {
    let best = null; for (let k = 0; k < 4; k++) { const w = S.rot + k * Math.PI / 2, n = [Math.cos(w), Math.sin(w)], f = -(n[0] * S.x + n[1] * S.y) / S.dist; if (!best || f > best.f) best = { f, n, out: k % 2 ? S.b : S.a, half: k % 2 ? S.a : S.b }; }
    const { n, out, half } = best, hw = half * ART.signs.share, hh = Math.min(hw * (0.8 + 0.7 * fr(i * 0.41)), 130), t = [-n[1], n[0]], cx = S.x + n[0] * (out + 3), cy = S.y + n[1] * (out + 3), z = S.top - 34 - hh, c = (u, v) => [cx + t[0] * hw * u, cy + t[1] * hw * u, z + hh * v];
    quad([c(-1, -1), c(1, -1), c(1, 1), c(-1, 1)], [[-1, -1], [1, -1], [1, 1], [-1, 1]], hw, hh, 6, fr(i * 0.618 + 0.21), i % 6 + 0.1, V, [n[0], n[1], 0]); });
  // ── our own pyramid, for its shadow only
  const own = []; { let s = 3, z = A0 + 6; for (const T of ART.flank.tiers) { const z1 = z - T.floors * 3, s1 = s + T.floors * ART.flank.run / 100; loft(0, 0, s1, s1, 0, Math.max(z1, 0), z, s / s1, 3, 0, { into: own }); s = s1 + T.shelf; z = z1; } }

  const mesh = list => { const data = new Float32Array(list), buffer = kit.buffer(data), m = kit.mesh({ count: data.length / 14, attributes: [[0, 3, 0], [1, 3, 3], [2, 4, 6], [3, 4, 10]].map(([loc, size, offset]) => ({ loc, size, offset, stride: 14, buffer })) }), end = m.dispose; m.dispose = () => { end(); kit.gl.deleteBuffer(buffer); }; return m; };
  // A beacon shows if no tower stands between it and the eye.
  const hidden = b => solids.some(S => { const len = Math.hypot(b.x, b.y), c = Math.cos(S.rot), s = Math.sin(S.rot), turn = (x, y) => [x * c + y * s, -x * s + y * c], o = turn(-S.x, -S.y), d = turn(b.x, b.y); let a = 0, z = 1 - 30 / len;
    for (const [k, h] of [[0, S.a], [1, S.b]]) { if (Math.abs(d[k]) < 1e-6) { if (Math.abs(o[k]) > h) return false; continue; } const p = (-h - o[k]) / d[k], q = (h - o[k]) / d[k]; a = Math.max(a, Math.min(p, q)); z = Math.min(z, Math.max(p, q)); }
    return a < z && b.z * a < S.z1 - A0; });
  return { mesh: mesh(V), own: mesh(own), count: V.length / 14, beacons: beacons.filter(b => !hidden(b)) };
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], fr = x => x - Math.floor(x);

// ───────────── Points of light. 16 floats: (place 3, 1 = in the room's cm, 0 = far), (colour 3, radians across), (way 3, laps per s), (phase, blink period, –, –) ─────────────
function lightList(L, city, pieces, W, H, deckZ) {
  const out = [], K = L.lights, A = L.air, F = ART.flank, B = ART.beacon, tint = (c, k) => c.map(v => v * k);
  city.beacons.forEach((b, i) => { const d = Math.hypot(b.x, b.y, b.z), clear = Math.exp(-d / A.reach * 0.7); if (clear < 0.16) return;
    out.push([b.x, b.y, b.z, 0, ...tint(K.beacon, K.beaconGain * (0.45 + 0.55 * clear)), B.size * D2R * b.big * Math.min(1, 3500 / d + 0.35), 0, 0, 0, 0, fr(i * 0.618), B.every[0] + (B.every[1] - B.every[0]) * fr(i * 0.37), 0, 0]); });
  for (const [k, l] of ART.lanes.entries()) {
    const a = [...at(l.from[0], l.from[1]), l.from[2] - ART.altitude], b = [...at(l.to[0], l.to[1]), l.to[2] - ART.altitude], way = sub(b, a), lap = l.speed / Math.hypot(...way);
    for (let i = 0; i < l.n; i++) { const p = (i + 0.6 * fr(i * 0.618 + k * 0.3)) / l.n, lift = (fr(i * 0.754) - 0.5) * 26, q = [a[0], a[1], a[2] + lift]; out.push([...q, 0, ...tint(i % 3 ? K.traffic : K.tail, K.trafficGain), ART.vehicle * D2R, ...way, lap, p, 0, 0, 0]); }
  }
  let j = 0;                                           // down the four edges of the slope
  for (const [s0, z0, s1, z1, stairs] of pieces) { if (!stairs) continue; const floors = Math.round((z0 - z1) / F.floor);
    for (let n = F.warn; n <= floors; n += F.warn, j++) { const s = s0 + n * F.run - 20, z = z0 - n * F.floor + 60, deep = -z / -deckZ; if (deep > 0.86) continue;
      for (const [x, y] of [[-s, -s], [W + s, -s], [W + s, H + s], [-s, H + s]]) out.push([x, y, z, 1, ...tint(K.beacon, K.beaconGain * Math.exp(-(-z / 100) / L.flank.reach * 1.3)), Math.max(0.0075, 0.03 / (1 + deep * 40)), 0, 0, 0, 0, fr(j * 0.13), 2.8, 0, 0]); } }
  return out;
}
