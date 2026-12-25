// Ground: one flat plane at z = 0 (all relief is shading). Polluted cracked mud that turns to loam and moss where the
// regrowth map says so, the wet banks of the puddles, and the collector's painted rings. The water itself is a second, small
// mesh a hair above the plane with its own shader: sludge that clears into a pool with a bed, depth, ripples and a mirrored sky.
// Receives shadows, casts none, and leaves the intake hole open.
//
// Four small tiling textures (noise, cracked mud, stones, waves) are rendered once at start-up. They carry their own slopes, so
// relief costs no extra samples, and their mip chains average fine detail away with distance instead of letting it shimmer.
import { srgb } from '../look.js';

const ART = {
  // ───────────── Baked textures (tile = size in cm of one repeat) ─────────────
  noise:  { px: 512, period: 6 },                      // general tonal noise; period = blobs per tile
  mud:    { px: 1024, tile: 330, plates: 9, chips: 23, // big plates and secondary cracks per tile
            crackWidth: 0.055, crackDepth: 1.5,        // width in plate units; depth in cm
            dish: 1.1, chipDepth: 0.35, wobble: 0.30 },// curl of a plate's rim (cm); secondary crack depth (cm); raggedness of the cracks
  stones: { px: 1024, tile: 150, cells: 52, height: 0.8, round: 0.38 },   // stones per tile; dome height (cm); how rounded the corners are
  disc: { segments: 96, inner: 300 },                  // the plane's mesh: sides of the intake hole; radius of the first ring (cm)
  detail: 300,                                         // cm outside the clearing where puddles, ruts and oil stop being evaluated
  anisotropy: 4,                                       // texture filtering at grazing angles

  // ───────────── Tonal noise scales (cm per tile; a blob is about 1/6 of it) ─────────────
  scale: { broad: 1500, patch: 260, fine: 52 },        // large patches; ~40 cm mottling; ~8 cm mottling

  // ───────────── Polluted soil ─────────────
  soil: {
    tone: 0.84, grey: 0.40,                            // overall brightness of look.ground.dirt; how far it is greyed
    broad: [0.70, 1.22],                               // brightness range of the large patches
    fine: 0.30,                                        // strength of the ~8 cm mottling
    dry: srgb(0.50, 0.46, 0.38), dryAmount: 0.38,      // dusty crust on the driest plates
    dryZone: [0.38, 0.60],                             // broad noise range over which the mud becomes dry enough to crack
    crack: srgb(0.10, 0.085, 0.07), crackAmount: 0.82, // colour and opacity of the cracks
    crackBase: 0.22,                                   // how much of the crack network shows outside the dry zones
    plateTone: 0.24,                                   // brightness difference from plate to plate
    patchRelief: 3.2, fineRelief: 0.75, mudRelief: 1.0,// cm of implied bumps: 40 cm lumps, 8 cm lumps; multiplier for the cracks
  },
  stone: {
    color: [srgb(0.27, 0.25, 0.23), srgb(0.44, 0.42, 0.38)],   // darkest and lightest stone in the soil
    pick: [0.965, 0.98], opacity: 0.80, relief: 0.9,    // share of cells that hold a stone; opacity; relief multiplier
    grit: 0.36, gritPick: [0.93, 0.96], gritOpacity: 0.45,     // the same stones again, this much smaller
  },
  damp: {
    reach: 0.60,                                       // how far from a waterline the mud is damp (puddle-field units)
    dark: 0.68, spec: 0.10, power: 26,                 // darkening; soft sun highlight and its tightness
  },
  // Paired wheel ruts: a line through (x, y) at `rot` rad, bent by a sine of `bow` cm over `wave` cm.
  ruts: {
    tracks: [[640, 420, 0.16, 46, 1500], [900, 640, 2.62, 60, 1700], [1130, 420, 1.36, 34, 1200]],
    gauge: 118, width: 15,                             // distance between the two wheels; half-width of a rut
    depth: 2.4, berm: 0.9, dark: 0.36,                 // cm sunk; cm pushed up at the edge; darkening
    pitch: 9, lug: 0.30, lugDepth: 0.7,                // tread: cm between ticks; darkness; cm deep
    worn: [0.30, 0.52],                                // noise range that wears the tracks away in places
  },
  oil: {
    spots: [[395, 520, 34], [760, 410, 26], [905, 505, 38], [560, 860, 30], [1150, 720, 32], [1215, 130, 28]],   // x, y, radius
    amount: 0.86, tone: 0.35, edge: 0.55,              // opacity; brightness of look.ground.stain; raggedness of the outline
    bands: [2.2, 0.5, 1.4],                            // rainbow turns across broad patches, fine patches, viewing angle
    sheen: 0.22, spec: 0.09, power: 60,                // rainbow at grazing angles; sun highlight
  },

  // ───────────── Restored soil ─────────────
  loam: srgb(0.19, 0.145, 0.10),
  moss: {
    tone: 0.40,                                        // brightness of look.ground.grass under the blades
    soil: 0.24,                                        // loam showing through
    fine: 0.84,                                        // strength of the ~8 cm mottling
    warm: srgb(0.52, 0.50, 0.16), warmTone: 0.64, warmAmount: 0.48,    // yellow where the sun lands
    relief: 1.5,                                       // cm of implied cushioning at the 8 cm scale
  },
  // ───────────── From bare to regrown (k = local green 0..1, after warping) ─────────────
  grow: {
    warp: 46, ragged: 0.42, raggedFine: 0.26,          // cm the map lookup is pushed about; noise added to k at two scales
    moisture: [0.04, 0.38], wet: 0.62,                 // k range over which cracks close and soil darkens; how dark
    moss: [0.50, 0.62], crackLead: 0.20,               // k range over which moss arrives; head start along cracks
  },

  // ───────────── Puddles ─────────────
  water: {
    local: 0.55, clear: [0.22, 0.85],                  // state = smoothstep(clear, mix(prog, green around the puddle, local))
    ringAt: 1.35, ringSamples: 16,                     // where "around the puddle" is sampled (radii), and at how many points
    bank: 0.25, bankDark: 0.55, bankSlope: 0.16,       // wet mud outside the waterline (field units); darkening; tilt to the water
    lap: [5, 0.62],                                    // darkest strip right at the waterline: cm it fades over, brightness
    lift: 0.12, margin: 30, inset: 3, segments: 72,    // the water's mesh: cm above the ground plane, cm past the waterline, cm inside it where the rim's strip begins, corners per puddle

    // ── the surface
    waves: { px: 512, count: 44, ripple: [3, 24], fall: 1.15, swing: 0.75, web: [3, 9], fold: 0.75 },   // baked tile: waves; fewest and most per tile; how fast small ones weaken; spread of directions (rad); the same for the light web; how hard it is focused
    ripple: [230, 58], rippleTilt: [0.046, 0.046],     // two layers: cm per tile, typical slope of each
    wind: [15, 11], windFrom: 0.6, cross: 0.9,         // drift of each layer (cm/s); wind direction (rad); angle between the layers
    gust: [900, 32], gustRange: [0.45, 1.45], gustPool: [55, 120],            // wind patches: cm per tile, cm/s; calm and windy strength; smallest radius from which pools have them
    calmEdge: 10,                                      // cm from the rim where ripples are at full strength
    flow: { gap: 45, least: 3, speed: 34, stretch: 1.7, tilt: 1.15 },         // creeks: widest gap (cm) between puddles that still link, puddles in a chain, cm/s, ripples drawn out along the stream, ripple strength
    fresnel: [0.045, 3.6],                             // reflection looking straight down; falloff power
    meniscus: [0.55, 0.11],                             // bright line at the edge: cm wide, strength

    // ── what it mirrors. `air` and `sun` are the defaults of parts/sky.js (keep them equal), changed per level by look.skyArt in the same way
    air: {
      falloff: { polluted: 0.55, restored: 0.30 }, mid: { polluted: srgb(0.56, 0.49, 0.37), restored: srgb(0.50, 0.70, 0.90) }, midAmount: { polluted: 0.5, restored: 0.85 },
      lobe: { polluted: srgb(0.80, 0.55, 0.26), restored: srgb(1.0, 0.80, 0.52) }, lobeLevel: { polluted: 0.75, restored: 1.25 }, lobeAmount: { polluted: 0.55, restored: 0.85 },
      lobeTight: { polluted: 3.0, restored: 5.0 }, lobeHug: { polluted: 0.9, restored: 0.34 }, away: { polluted: 0.86, restored: 0.80 }, halfway: [0.78, 1.0, 0.94],
    },
    sun: { halo: { polluted: srgb(1.0, 0.56, 0.22), restored: srgb(1.0, 0.88, 0.55) }, haloGain: { polluted: 0.55, restored: 0.9 }, haloSize: { polluted: 11.0, restored: 4.5 } },
    smog: { dark: srgb(0.36, 0.32, 0.26), light: srgb(0.63, 0.56, 0.44) }, smogGone: [0.2, 0.7], sunClears: [0.2, 0.85],
    cloud: { lit: srgb(1.0, 0.87, 0.66), amount: 0.55, when: [0.5, 0.85], scale: 7.0, drift: 0.002, at: [0.52, 0.74] },     // soft white patches: colour, opacity, prog range, sky per noise tile, tiles/s, noise range
    trees: { columns: 256, crown: [0.44, 0.62], reach: 650, soft: 0.05, dark: srgb(0.10, 0.20, 0.09), sunny: 0.30, amount: 0.92, leaf: [0.15, 0.7],   // tree line, from layout.treeList: columns around the horizon; crown from this share of the height, half-width as share of tree.s; cm at which it is taken to stand; softness; shaded colour; sunlight on the far side; opacity; prog range in which it leafs out
      low: 0.055, lowColor: srgb(0.20, 0.30, 0.14) },  // hedge, fence and hills all round: height (sine of elevation), colour

    // ── the sun on it
    glint: 0.0042, glintRough: 0.028, glintCap: 1.5, glintFar: 350,    // strength of the sun's path; how far unseen ripples lean; brightest it can get (times the sun's light); how much less where ripples are too small to see
    glow: 0.0015, glowRough: 0.17,                     // the broad shimmer round it
    sparkle: 2.4, sparkleCell: 2.6, sparkleSize: 0.10, // peak, times the sun's light; cm between possible sparkles; size in cells
    sparkleTilt: 0.24, sparkleRough: 0.050, twinkle: 2.4, sparkleEdge: [3, 12],               // how far wavelets lean (path width); tightness; speed; cm from the rim where they begin

    // ── what is under it
    depth: { most: 72, perRadius: 0.55, shelf: 0.62, ragged: 30 },            // cm at the deepest; the same per cm of the puddle's radius; share of the radius over which it gets there; cm the contours wander
    absorb: [0.050, 0.013, 0.0105], down: 0.7,         // light lost per cm of water: red, green, blue; share of the depth the light crossed before it reached the bed
    deep: srgb(0.02, 0.36, 0.49), deepLight: 0.62, mottle: [0.45, 2.2],     // colour of deep water, brightness; unevenness of the water's own colour: broad, along ripples
    bend: 0.45,                                        // how far ripples push the bed about, cm per cm of depth at slope 1
    sand: [srgb(0.36, 0.30, 0.19), srgb(0.62, 0.53, 0.36)],                   // silt and clean sand
    silt: srgb(0.24, 0.205, 0.125), siltEdge: [4, 44, 34],                    // dark mud at the rim: colour; cm over which it gives way to sand, and how raggedly
    pebble: [srgb(0.30, 0.28, 0.25), srgb(0.61, 0.57, 0.48)], pebbleScale: 1.7, pebbleShare: [0.16, 0.62], grit: 0.42, gritShare: 0.30,       // stones: darkest, lightest; size relative to soil stones; share of them present in bare and in stony spots; the same again smaller, share
    caustic: 1.5, causticTile: [150, 118], causticDrift: [9, 7], causticDepth: [1, 9, 34],    // light web: strength, cm per tile, cm/s, where it appears, is full, and has faded to a third (cm deep)

    // ── polluted
    sludge: [srgb(0.27, 0.26, 0.10), srgb(0.085, 0.085, 0.05)], swirl: 190, curl: 85,         // olive brown, dark swirls, cm per tile, how far they are stirred
    drift: 0.006, thick: 0.9,                          // motion; height of the folds (cm)
    foam: srgb(0.54, 0.50, 0.37), foamWidth: 7, foamAmount: 0.70,             // rim scum: colour, cm, opacity
    film: 0.62, filmDull: 0.40, filmScale: 210, filmBands: 3.4, filmAt: [0.47, 0.62],         // oil rainbow: strength, how far greyed, cm per tile, bands, noise range where it lies
    dullSpec: 0.10, dullPower: 38, dullSky: 0.30,      // oily highlight, tightness, share of a clean surface's reflection
    bubble: { cell: 21, size: [1.1, 2.6], share: 0.42, life: [5, 11], pop: 0.10, ring: 2.0 },                 // cm between possible bubbles; radius; share of cells that have one; seconds; share of that it takes to pop; radii its last ring spreads to
    retreat: { from: -0.32, to: 1.5, lead: 0.6, soft: [0.26, 0.14], ragged: 0.55, murk: 2.6, murkColor: srgb(0.33, 0.33, 0.13), scum: 0.6 },   // while it clears: field value up to which it is clean, at the start and end, and how early it sets off (less than 1: sooner); softness of that front, both ways; how ragged; extra cloudiness and its colour; foam along the front
  },


  // ───────────── Collector paint ─────────────
  paint: {
    rimTone: 0.62, rimSpec: 0.55, rimPower: 40, rimGrain: 0.22, bolts: 12, boltSize: 1.3, seam: 0.55,   // brushed steel: brightness, highlight, tightness, grain; bolts; dark line round them
    chevron: 0.75, chip: [0.65, 0.73], grime: 0.30, plate: 0.55,             // slant of the stripes; paint loss range; dirt; brightness of bare plate
    edge: 1.2, edgeDark: 0.6,                          // dark gap at each ring's border: cm, darkness
    ringWear: [0.48, 0.74], ringTone: 0.55, ringBoost: 1.3, ringFeather: 0.7, // reach ring: wear range, brightness, multiplier on look.collector.ringOpacity, soft edge (cm)
  },

  // ───────────── Fence line and beyond ─────────────
  fence: { reach: 40, dark: 0.42 },                    // contact shading either side of the fence
  forest: { from: 150, to: 520, wobble: 160, dark: 0.72, blend: 180, // darker under the trees; distance over which the map gives way to overall progress
            bladesEnd: [180, 420], meadow: 1.7,       // where the real grass thins out, and how much brighter the painted green is from there on
            open: [700, 2400], calm: 0.92, drift: [1300, 0.35] },   // beyond the trees: where; how much the repeating mottling flattens; broad tonal drift (cm, amount)
};

const SLOPE = 1.5, GRAD = 40;            // encoding ranges of the baked slopes (cm per cm) and noise gradient (per tile)

const FULL = 'layout(location=0) in vec2 aPos; out vec2 vUv; void main(){ vUv = aPos*0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }';
const bakeSource = g => `
in vec2 vUv; uniform int uKind; out vec4 o;
// Integer hash: with a float one, rounding differs from one side of the tile to the other and leaves a visible seam.
float ph(vec2 i, float per, float s){ ivec2 n = ivec2(per + 0.5), c = (ivec2(floor(i + 0.5)) + 4*n) % n;
  uint h = uint(c.x)*374761393u + uint(c.y)*668265263u + uint(s*10.0 + 0.5)*2246822519u; h = (h ^ (h >> 13))*1274126177u; h = (h ^ (h >> 16))*2654435761u;
  return float((h ^ (h >> 15)) & 65535u)/65536.0; }
float pn(vec2 p, float per, float s){ vec2 i = floor(p), f = fract(p); f = f*f*f*(f*(f*6.0-15.0)+10.0);
  return mix(mix(ph(i,per,s), ph(i+vec2(1,0),per,s), f.x), mix(ph(i+vec2(0,1),per,s), ph(i+vec2(1,1),per,s), f.x), f.y); }
float fbm(vec2 uv, float per, float s){ float a = 0.5, h = 0.0, n = 0.0;
  for (int k = 0; k < 5; k++) { h += a*pn(uv*per, per, s); n += a; a *= 0.5; per *= 2.0; s += 7.7; }
  return clamp((h/n - 0.5)*1.7 + 0.5, 0.0, 1.0); }
// distance to the nearest cell border (corners rounded off by soft), and a random number for the cell
vec2 cells(vec2 p, float per, float s, float soft){
  vec2 n = floor(p), f = p - n, mg = vec2(0), mr = vec2(0); float md = 9.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 c = vec2(i, j);
    vec2 r = c + 0.12 + 0.76*vec2(ph(n+c, per, s), ph(n+c, per, s+3.3)) - f; float d = dot(r, r); if (d < md) { md = d; mr = r; mg = c; } }
  md = 9.0;
  for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) { vec2 c = mg + vec2(i, j);
    vec2 r = c + 0.12 + 0.76*vec2(ph(n+c, per, s), ph(n+c, per, s+3.3)) - f; if (dot(mr-r, mr-r) > 1e-5) { float e = dot(0.5*(mr+r), normalize(r-mr)), q = max(soft - abs(md - e), 0.0)/max(soft, 1e-4); md = min(md, e) - q*q*soft*0.25; } }
  return vec2(md, ph(n+mg, per, s+5.1));
}
// x height in cm, y crack mask, z plate tone
vec3 mud(vec2 uv){
  vec2 w = (vec2(fbm(uv, 24.0, 11.0), fbm(uv, 24.0, 23.0)) - 0.5)*${g(ART.mud.wobble)};
  vec2 a = cells(uv*${g(ART.mud.plates)} + w, ${g(ART.mud.plates)}, 2.0, 0.0), b = cells(uv*${g(ART.mud.chips)} + w*1.6, ${g(ART.mud.chips)}, 31.0, 0.0);
  float some = smoothstep(0.42, 0.58, pn(uv*7.0, 7.0, 60.0)), cw = ${g(ART.mud.crackWidth)}*(0.5 + 1.1*pn(uv*13.0, 13.0, 71.0));
  float big = 1.0 - smoothstep(cw*0.35, cw, a.x), small = (1.0 - smoothstep(0.02, 0.075, b.x))*some;
  float h = -big*${g(ART.mud.crackDepth)} - small*${g(ART.mud.chipDepth)} + ${g(ART.mud.dish)}*exp(-a.x*7.0);
  return vec3(h, max(big, small*0.5), mix(a.y, b.y, 0.35*some));
}
vec3 stones(vec2 uv){
  vec2 w = (vec2(pn(uv*104.0, 104.0, 5.0), pn(uv*104.0, 104.0, 15.0)) - 0.5)*0.10;
  vec2 c = cells(uv*${g(ART.stones.cells)} + w, ${g(ART.stones.cells)}, 40.0, ${g(ART.stones.round)});
  c.x -= 0.10*fract(c.y*13.0);                                             // some sit apart, some touch
  float t = clamp(c.x/0.30, 0.0, 1.0);
  return vec3(sqrt(1.0 - (1.0-t)*(1.0-t))*${g(ART.stones.height)}, smoothstep(0.0, 0.10, c.x), c.y);
}
// A periodic sea: x y slope (one standard deviation = 1/6), z light focused by such a surface onto a bed, w height
uniform vec4 uWaves[${ART.water.waves.count}], uWeb[${ART.water.waves.count}];   // wave vector, amplitude, phase
vec4 waves(vec2 uv){
  vec3 a = vec3(0.0); vec3 h = vec3(0.0);
  for (int i = 0; i < ${ART.water.waves.count}; i++) { vec4 w = uWaves[i]; float p = 6.28318531*dot(w.xy, uv) + w.w; a += w.z*vec3(w.xy*cos(p), sin(p)); }
  for (int i = 0; i < ${ART.water.waves.count}; i++) { vec4 w = uWeb[i]; float p = 6.28318531*dot(w.xy, uv) + w.w; h += w.z*sin(p)*vec3(w.x*w.x, w.y*w.y, w.x*w.y); }
  float det = (1.0 + h.x)*(1.0 + h.y) - h.z*h.z;
  return vec4(a.xy/6.0 + 0.5, clamp(0.28/(abs(det) + 0.12), 0.0, 1.0), a.z*0.5 + 0.5);
}
void main(){
  if (uKind == 0) {
    float e = 1.0/${g(ART.noise.px)}, P = ${g(ART.noise.period)}, h = fbm(vUv, P, 0.0);
    vec2 d = vec2(fbm(vUv + vec2(e,0), P, 0.0) - fbm(vUv - vec2(e,0), P, 0.0), fbm(vUv + vec2(0,e), P, 0.0) - fbm(vUv - vec2(0,e), P, 0.0))/(2.0*e);
    o = vec4(h, fbm(vUv, P, 90.0), d/${g(GRAD)}*0.5 + 0.5);
  } else if (uKind == 3) { o = waves(vUv);
  } else {
    float e = 1.0/(uKind == 1 ? ${g(ART.mud.px)} : ${g(ART.stones.px)}), T = uKind == 1 ? ${g(ART.mud.tile)} : ${g(ART.stones.tile)};
    vec3 c, x, y;
    if (uKind == 1) { c = mud(vUv); x = mud(vUv + vec2(e,0)); y = mud(vUv + vec2(0,e)); }
    else { c = stones(vUv); x = stones(vUv + vec2(e,0)); y = stones(vUv + vec2(0,e)); }
    o = vec4(vec2(x.x - c.x, y.x - c.x)/(e*T)/${g(SLOPE)}*0.5 + 0.5, c.yz);
  }
}`;

// Waves for the baked tile, always the same ones: whole numbers of them per tile, so that it repeats without a seam.
function waveSet(W, [few, many], swing, seed, second) {    // second: scaled for its curvature instead of its slope
  const r = (s => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; })(seed), out = new Float32Array(W.count * 4); let sum = 0;
  for (let i = 0; i < W.count; i++) {
    const n = few * (many / few) ** ((i + r()) / W.count), a = (r() + r() + r() - 1.5) / 0.5 * swing, x = Math.round(n * Math.cos(a)) || 1, y = Math.round(n * Math.sin(a)), k = Math.hypot(x, y), h = k ** (second ? -2 : -W.fall) * (0.5 + r());
    out.set([x, y, h, r() * 6.2832], i * 4); sum += (h * (second ? k * k / Math.SQRT2 : k)) ** 2 / 2;
  }
  for (let i = 0; i < W.count; i++) out[i * 4 + 2] *= (second ? W.fold : Math.SQRT2) / Math.sqrt(sum);
  return out;
}
const overlaid = (base, over) => { const out = { ...base }; for (const k of Object.keys(base)) if (over && over[k] !== undefined) out[k] = base[k] && typeof base[k] === 'object' && !Array.isArray(base[k]) ? overlaid(base[k], over[k]) : over[k]; return out; };

export function createGround({ gl, look, layout, kit }) {
  const G = look.ground, C = look.collector, K = layout.collector, S = look.sky, g = kit.glsl, { W, H, far } = layout.world;
  const A = ART, WT = A.water, P = A.paint, puddles = layout.puddles, NP = puddles.length, S_ART = look.skyArt || {};
  const tracks = A.ruts.tracks.map(t => [...layout.site(t), ...t.slice(2)]), spots = A.oil.spots.map(t => [...layout.site(t), t[2]]);
  const list = (type, name, rows) => `const ${type} ${name}[${rows.length}] = ${type}[${rows.length}](${rows.map(r => g(r)).join(',')});`;

  // ── bake the tiling textures
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  const float = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float');
  const baker = kit.program('ground bake', FULL, bakeSource(g)), fbo = gl.createFramebuffer();
  const most = aniso ? gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT) : 1, sharp = q => Math.min(A.anisotropy, q, most);
  let filtered = kit.quality.anisotropy;
  function bake(kind, px, format) {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, Math.log2(px) + 1, format, px, px);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, sharp(filtered));
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    gl.viewport(0, 0, px, px); gl.disable(gl.DEPTH_TEST); gl.useProgram(baker.p); gl.uniform1i(baker.u.uKind, kind);
    if (kind === 3) { gl.uniform4fv(baker.u.uWaves, waveSet(WT.waves, WT.waves.ripple, WT.waves.swing, 7, false)); gl.uniform4fv(baker.u.uWeb, waveSet(WT.waves, WT.waves.web, 3.2, 19, true)); }
    kit.quad.draw();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindTexture(gl.TEXTURE_2D, t); gl.generateMipmap(gl.TEXTURE_2D);
    return t;
  }
  const baked = [bake(0, A.noise.px, float ? gl.RGBA16F : gl.RGBA8), bake(1, A.mud.px, gl.RGBA8), bake(2, A.stones.px, gl.RGBA8), bake(3, WT.waves.px, float ? gl.RGBA16F : gl.RGBA8)];
  gl.deleteFramebuffer(fbo); gl.deleteProgram(baker.p);

  const FIELD = `uniform vec4 uPudA[${NP}], uPudB[${NP}]; // x y rx ry | cos sin seed state
// layout.puddleField, term for term. Beyond field -1 it returns -1. state: 0 sludge .. 1 clear. cm: distance per field unit. away: unit vector away from the middle. id: which puddle
float puddleField(vec2 p, out float state, out float cm, out vec2 away, out int id){
  float best = -1.0; state = 0.0; cm = 1e4; away = vec2(0.0); id = 0;
  for (int i = 0; i < ${NP}; i++) {
    vec4 a = uPudA[i], b = uPudB[i]; vec2 d = p - a.xy; float reach = 2.6*max(a.z, a.w);
    if (dot(d, d) > reach*reach) continue;
    float u = (d.x*b.x + d.y*b.y)/a.z, v = (-d.x*b.y + d.y*b.x)/a.w, r = length(vec2(u, v));
    if (r > 2.6) continue;                                                // field is below -1 here
    float th = r > 1e-5 ? atan(v, u) : 0.0;
    float f = 1.0 - r*(1.0 + 0.14*sin(3.0*th + b.z) + 0.08*sin(5.0*th + 2.3*b.z));
    if (f > best) { best = f; state = b.w; id = i;
      vec2 q = vec2(u/a.z, v/a.w); float l = max(length(q), 1e-6);
      cm = max(r, 1e-5)/l; away = vec2(q.x*b.x - q.y*b.y, q.x*b.y + q.y*b.x)/l; }
  }
  return best;
}
`;
  const prog = kit.program('ground', `
layout(location=0) in vec3 aPos; out vec2 vW; uniform vec4 uCol;   // unit direction, radius beyond the hole's edge
void main(){ vW = uCol.xy + aPos.xy*(uCol.z + aPos.z); gl_Position = uVP*vec4(vW, 0.0, 1.0); }`, `
in vec2 vW; out vec4 o;
uniform sampler2D uGreen, uNoise, uMud, uStone;
uniform vec4 uCol;                       // collector x, y, intake radius, reach
uniform float uSkyHalo, uBare;             // uBare: 0 when moss covers all of it, so the stones need not be looked up
const vec2 area = ${g([W, H])};
${list('vec4', 'RUT', tracks.map(t => [t[0], t[1], t[2], t[3]]))}
${list('vec2', 'RUTDIR', A.ruts.tracks.map(t => [Math.cos(t[2]), Math.sin(t[2])]))}
${list('float', 'RUTWAVE', A.ruts.tracks.map(t => 6.2832 / t[4]))}
${list('vec3', 'OIL', spots)}
vec2 dX, dY;
vec2 slope(vec4 t){ return (t.xy*2.0 - 1.0)*${g(SLOPE)}; }
vec2 grad(vec4 t, float tile, float cm){ return (t.zw*2.0 - 1.0)*(${g(GRAD)}*cm/tile); }
vec4 at(sampler2D t, vec2 p, float tile){ return textureGrad(t, p/tile, dX/tile, dY/tile); }   // safe inside branches
vec3 rainbow(float x){ return 0.5 + 0.5*cos(6.2832*(x + vec3(0.0, 0.33, 0.67))); }

${FIELD}vec3 skyAt(vec3 r){
  vec3 c = mix(uFogColor, uZenith, smoothstep(0.0, ${g(S.zenithAt)}, r.z));
  return c + ${g(S.glow)}*(pow(max(dot(r, uSunDir), 0.0), ${g(S.haloSharpness)})*uSkyHalo);
}

void main(){
  dX = dFdx(vW); dY = dFdy(vW);
  float fw = max(length(dX), length(dY));
  vec2 dc = vW - uCol.xy; float dC = length(dc), aC = max(fwidth(dC), 1e-3);
  vec4 nB = texture(uNoise, vW/${g(A.scale.broad)}), nP = texture(uNoise, vW/${g(A.scale.patch)} + 0.37), nF = texture(uNoise, vW/${g(A.scale.fine)} + 0.71);
  float dOut = length(max(max(-vW, vW - area), 0.0)), open = smoothstep(${g(A.forest.open[0])}, ${g(A.forest.open[1])}, dOut);
  { float calm = 1.0 - open*${g(A.forest.calm)}; nB.rg = 0.5 + (nB.rg - 0.5)*calm; nP.rg = 0.5 + (nP.rg - 0.5)*calm; }
  vec4 mud = texture(uMud, vW/${g(A.mud.tile)}), st = vec4(0.0), gr = vec4(0.0);
  if (uBare > 0.5) { st = texture(uStone, vW/${g(A.stones.tile)}); gr = texture(uStone, vW/${g(A.stones.tile * A.stone.grit)} + 0.43); }
  vec2 gw = vW + (nP.rg - 0.5)*${g(A.grow.warp)};
  float local = texture(uGreen, clamp(gw/area, 0.0, 1.0)).r;

  vec3 wp = vec3(vW, 0.0), V = normalize(uEye - wp), up = vec3(0.0, 0.0, 1.0), Hv = normalize(V + uSunDir);
  bool near = dOut < ${g(A.detail)};                                  // puddles, ruts and oil only exist around the clearing
  float state = 0.0, cm = 1e4, pf = -1.0; vec2 away = vec2(0.0); int id = 0;
  if (near) pf = puddleField(vW, state, cm, away, id);
  float sh = sunShadow(wp, up);
  float damp = smoothstep(-${g(A.damp.reach)}, -0.1, pf + (nP.r - 0.5)*0.9);
  float inWater = clamp(pf*cm/max(fw, 0.05) + 0.5, 0.0, 1.0);            // anti-aliased waterline; cm is huge where there is no puddle, so far pixels stay dry

  // ── how far regrown this spot is
  float k = mix(local, uProg, smoothstep(0.0, ${g(A.forest.blend)}, dOut));
  float env = smoothstep(0.0, 0.3, k)*smoothstep(1.0, 0.8, k);
  k += env*((nP.g - 0.5)*${g(A.grow.ragged)} + (nF.r - 0.5)*${g(A.grow.raggedFine)});
  float moist = smoothstep(${g(A.grow.moisture[0])}, ${g(A.grow.moisture[1])}, k);
  float moss = smoothstep(${g(A.grow.moss[0])}, ${g(A.grow.moss[1])}, k + env*mud.b*${g(A.grow.crackLead)});

  // ── bare soil (skipped where moss has covered it)
  vec3 c = vec3(0.0); vec2 s = vec2(0.0); float oil = 0.0, crackK = 0.0;
  if (moss < 0.999) {
  float dry = smoothstep(${g(A.soil.dryZone[0])}, ${g(A.soil.dryZone[1])}, nB.g)*(1.0 - damp);
  crackK = mix(${g(A.soil.crackBase)}, 1.0, dry)*(1.0 - 0.85*damp)*(1.0 - 0.75*moist);
  c = mix(${g(G.dirt[0])}, ${g(G.dirt[1])}, nP.r)*(${g(A.soil.tone)}*mix(${g(A.soil.broad[0])}, ${g(A.soil.broad[1])}, nB.r));
  c = mix(c, ${g(A.soil.dry)}*${g(A.soil.tone)}, dry*nP.g*${g(A.soil.dryAmount)});
  c = mix(c, vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), ${g(A.soil.grey)});
  c *= 1.0 + (nF.r - 0.5)*${g(A.soil.fine)} + (mud.a - 0.5)*${g(A.soil.plateTone)}*crackK;
  s = grad(nP, ${g(A.scale.patch)}, ${g(A.soil.patchRelief)}) + grad(nF, ${g(A.scale.fine)}, ${g(A.soil.fineRelief)}) + slope(mud)*(crackK*${g(A.soil.mudRelief)});
  c = mix(c, ${g(A.soil.crack)}, mud.b*crackK*${g(A.soil.crackAmount)});

  // ── wheel ruts
  float lugFade = 1.0 - smoothstep(0.15, 0.5, fw/${g(A.ruts.pitch)});
  if (near) for (int i = 0; i < ${A.ruts.tracks.length}; i++) {
    vec4 r = RUT[i]; vec2 d = vW - r.xy, f = RUTDIR[i], n = vec2(-f.y, f.x);
    float a = dot(d, f), t = dot(d, n) - r.w*sin(a*RUTWAVE[i]);
    float e = abs(t) - ${g(A.ruts.gauge / 2)}, q = e/${g(A.ruts.width)};
    if (abs(q) > 1.8) continue;
    float keep = smoothstep(${g(A.ruts.worn[0])}, ${g(A.ruts.worn[1])}, nP.g)*(1.0 - 0.8*moist)*(1.0 - smoothstep(-0.35, -0.05, pf))*(1.0 - smoothstep(${g(A.detail / 2)}, ${g(A.detail)}, dOut));
    float in1 = 1.0 - smoothstep(0.72, 1.0, abs(q));
    float x = clamp((abs(q) - 0.7)/0.55, 0.0, 1.0), y = clamp((abs(q) - 1.25)/0.55, 0.0, 1.0);     // up the wall, then down the berm
    float side = sign(q)*sign(t), dh = (6.0*x*(1.0-x)*${g(A.ruts.depth + A.ruts.berm)} - 6.0*y*(1.0-y)*${g(A.ruts.berm)})/${g(0.55 * A.ruts.width)};
    float ph = (a + abs(q)*5.0)/${g(A.ruts.pitch)}, lug = sin(6.2832*ph);
    s += keep*(n*side*dh + f*(cos(6.2832*ph)*in1*lugFade*${g(A.ruts.lugDepth * 6.2832 / A.ruts.pitch / 2)}));
    c *= 1.0 - keep*in1*(${g(A.ruts.dark)} + ${g(A.ruts.lug)}*smoothstep(0.1, 0.7, lug)*lugFade);
  }

  // ── stones and grit
  float pebble = smoothstep(${g(A.stone.pick[0])}, ${g(A.stone.pick[1])}, st.a)*st.b, grit = smoothstep(${g(A.stone.gritPick[0])}, ${g(A.stone.gritPick[1])}, gr.a)*gr.b;
  c = mix(c, mix(${g(A.stone.color[0])}, ${g(A.stone.color[1])}, nF.g), grit*${g(A.stone.gritOpacity)});
  c = mix(c, mix(${g(A.stone.color[0])}, ${g(A.stone.color[1])}, fract(st.a*97.0)*0.6 + nF.g*0.4), pebble*${g(A.stone.opacity)});
  s = mix(s, slope(st)*${g(A.stone.relief)}, pebble);

  // ── moisture and oil
  float wet = max(damp*${g(1 - A.damp.dark)}, moist*${g(1 - A.grow.wet)});
  c *= 1.0 - wet;
  if (near) for (int i = 0; i < ${A.oil.spots.length}; i++) {
    float d = length(vW - OIL[i].xy)/OIL[i].z;
    if (d < 1.6) oil = max(oil, 1.0 - smoothstep(0.80, 1.0, d + ((nP.r - 0.5) + (nF.r - 0.5)*0.35)*${g(A.oil.edge)}));
  }
  oil *= 1.0 - smoothstep(0.2, 0.6, k);
  c = mix(c, ${g(G.stain)}*${g(A.oil.tone)}, oil*${g(A.oil.amount)}); s *= 1.0 - 0.88*oil;
  }

  // ── loam and moss
  vec3 green = mix(${g(G.grass[0])}, ${g(G.grass[1])}, nP.r)*${g(A.moss.tone)};
  green = mix(green, ${g(A.loam)}, ${g(A.moss.soil)}*smoothstep(0.62, 0.30, nF.g));
  green *= 1.0 + (nF.r - 0.5)*${g(A.moss.fine)};
  green = mix(green, ${g(A.moss.warm)}*${g(A.moss.warmTone)}, sh*smoothstep(0.40, 0.75, nP.g)*nF.r*${g(A.moss.warmAmount)});
  c = mix(c, green, moss);
  s = mix(s, grad(nP, ${g(A.scale.patch)}, ${g(A.soil.patchRelief)}) + grad(nF, ${g(A.scale.fine)}, ${g(A.moss.relief)}), moss);

  // ── wet bank around the water
  float bank = smoothstep(-${g(WT.bank)}, -0.02, pf);
  c *= 1.0 - bank*${g(1 - WT.bankDark)}*(1.0 - 0.45*moss);
  s = s*(1.0 - 0.5*bank) + away*(bank*${g(WT.bankSlope)});

  if (near) { float lap = exp(-max(-pf*cm, 0.0)/${g(WT.lap[0])}); c *= 1.0 - ${g(1 - WT.lap[1])}*lap; }      // the strip the water has just left

  // ── shade the soil
  vec3 n = normalize(vec3(-s, 1.0)); float cosV = max(dot(n, V), 0.0);
  float contact = 1.0;
  { vec2 q = abs(vW - area*0.5) - (area*0.5 + ${g(layout.fence.offset)}); float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
    contact -= ${g(A.fence.dark)}*pow(1.0 - clamp(abs(d)/${g(A.fence.reach)}, 0.0, 1.0), 2.0);
    contact *= 1.0 - ${g(1 - A.forest.dark)}*smoothstep(${g(A.forest.from)}, ${g(A.forest.to)}, d + (nP.r - 0.5)*${g(A.forest.wobble)})*(1.0 - open);
    contact *= mix(1.0, ${g(A.forest.meadow)}, smoothstep(${g(A.forest.bladesEnd[0])}, ${g(A.forest.bladesEnd[1])}, dOut)*moss);
    contact *= 1.0 + open*(vnoise(vW/${g(A.forest.drift[0])}) - 0.5)*${g(A.forest.drift[1])}; }
  vec3 col = shade(c, n, sh)*contact;
  float gloss = max(damp, bank)*(1.0 - 0.8*moss);
  col += uSunColor*(sh*gloss*${g(A.damp.spec)}*pow(max(dot(n, Hv), 0.0), ${g(A.damp.power)}));
  if (oil > 0.01) {
    float graze = pow(1.0 - max(V.z, 0.0), 2.0);
    col += oil*(rainbow(dot(vec3(nP.r, nF.r, V.z), ${g(A.oil.bands)}))*skyAt(reflect(-V, up))*(graze*${g(A.oil.sheen)}) + uSunColor*(sh*${g(A.oil.spec)}*pow(max(dot(n, Hv), 0.0), ${g(A.oil.power)})));
  }

  // ── collector: steel rim, painted chevrons, reach ring
  float rimR = uCol.z + ${g(K.rimWidth)}, hazR = uCol.z + ${g(K.hazardOuter)};
  if (dC < hazR + 2.0*aC) {
    vec2 rad = dc/dC, tan = vec2(-rad.y, rad.x); float ang = atan(dc.y, dc.x);
    float onRim = clamp((rimR - dC)/aC + 0.5, 0.0, 1.0), on = clamp((hazR - dC)/aC + 0.5, 0.0, 1.0);
    // paint on a thin plate
    float nS = ${g(K.hazardStripes)}, x = (dC - rimR)/${g(K.hazardOuter - K.rimWidth)};
    float phs = fract(ang*nS/6.2832 + abs(x - 0.5)*${g(P.chevron)}), aa = fw*nS/(6.2832*dC);
    float stripe = smoothstep(-aa, aa, 0.25 - abs(phs - 0.5));
    vec3 paint = mix(${g(C.hazard[1])}, ${g(C.hazard[0])}, stripe);
    float chip = smoothstep(${g(P.chip[0])}, ${g(P.chip[1])}, nF.r*0.75 + nP.g*0.35);
    paint = mix(paint, ${g(C.base)}*${g(P.plate)}, chip)*(1.0 - ${g(P.grime)}*smoothstep(0.35, 0.7, nP.r));
    vec3 pc = shade(paint, normalize(vec3(-grad(nF, ${g(A.scale.fine)}, 0.25), 1.0)), sh);
    // brushed steel: the grain runs round the ring, so the highlight fans out from the middle
    float grain = vnoise(vec2(dC*5.0, 3.0)) - 0.5; grain *= 1.0 - smoothstep(0.1, 0.4, aC);
    float across = (dC - uCol.z)/${g(K.rimWidth)}, th = dot(vec3(tan, 0.0), Hv);
    vec3 nr = normalize(vec3(rad*(smoothstep(0.75, 1.0, across) - smoothstep(0.25, 0.0, across))*0.8, 1.0));
    vec3 steel = shade(${g(C.rim)}*(${g(P.rimTone)} + grain*${g(P.rimGrain)}), nr, sh);
    steel += (uSunColor*sh + uSkyAmbient*0.6)*(${g(P.rimSpec)}*pow(max(1.0 - th*th, 0.0), ${g(P.rimPower)})*(0.7 + grain));
    float seg = 6.2832/${g(P.bolts)}, ba = (fract(ang/seg) - 0.5)*seg; vec2 bq = vec2(sin(ba)*dC, cos(ba)*dC - uCol.z - ${g(K.rimWidth * 0.5)});
    float bd = length(bq);
    steel *= 1.0 - ${g(P.seam)}*(1.0 - smoothstep(${g(P.boltSize)}, ${g(P.boltSize * 1.7)} + aC, bd));
    steel = mix(steel, shade(${g(C.rim)}, normalize(vec3((rad*bq.y + tan*bq.x)*0.5, 1.0)), sh), 1.0 - smoothstep(${g(P.boltSize)} - aC*0.5, ${g(P.boltSize)} + aC*0.5, bd));
    vec3 dcol = mix(pc, steel, onRim);
    float gap = min(abs(dC - rimR), abs(dC - hazR));
    dcol *= 1.0 - ${g(P.edgeDark)}*(1.0 - smoothstep(0.0, ${g(P.edge)} + aC, gap));
    col = mix(col, dcol, on);
  }
  float rw = ${g(K.ringWidth / 2 + P.ringFeather)} , dR = abs(dC - uCol.w);
  if (dR < rw + 2.0*aC) {
    float nD = max(1.0, floor(6.2832*uCol.w/${g(K.ringDash)} + 0.5)), ph = fract((atan(dc.y, dc.x)/6.2832 + 0.5)*nD);   // whole dashes only
    float da = (0.25 - abs(ph - 0.5))*6.2832*uCol.w/nD;                    // cm inside the dash's end
    float line = clamp((rw - dR)/max(${g(P.ringFeather * 2)}, aC) + 0.0, 0.0, 1.0)*min(1.0, ${g(K.ringWidth)}/aC)*smoothstep(-0.5, 0.5, da/max(${g(P.ringFeather * 2)}, fw));
    line *= smoothstep(${g(P.ringWear[1])}, ${g(P.ringWear[0])}, nF.r*0.6 + nP.r*0.4)*(1.0 - inWater)*(1.0 - 0.5*mud.b*crackK);
    col = mix(col, shade(${g(C.ring)}*${g(P.ringTone)}, n, sh), line*${g(C.ringOpacity * P.ringBoost)});
  }
  o = vec4(applyFog(col, wp), 1.0);
}`);

  // ── the water. Tiers: uTier 2 everything, 1 one ripple layer and no light web, 0 flat mirror and colour by depth
  const AIR = overlaid(WT.air, S_ART.air), SUN = overlaid(WT.sun, S_ART.sun), SMOG = overlaid(WT.smog, S_ART.smog), CLOUD = (S_ART.cumulus || {}).lit || WT.cloud.lit;
  const TR = WT.trees, D = WT.depth, FL = WT.flow, BU = WT.bubble, RT = WT.retreat, RV = WT.rippleTilt.map(v => v * v), leaf = look.trees.leaf.restored;
  const water = kit.program('water', `
layout(location=0) in vec2 aPos; out vec2 vW;
void main(){ vW = aPos; gl_Position = uVP*vec4(aPos, ${g(WT.lift)}, 1.0); }`, `
in vec2 vW; out vec4 o;
uniform sampler2D uNoise, uStone, uWave, uTrees; uniform int uTier;
uniform vec4 uPudC[${NP}], uPudD[${NP}];      // direction x y, stream speed, small radius | greatest depth, size of gusts 0..1, ripple strength, stretch
uniform vec4 uAir, uMid, uWarm, uHalo, uHalf, uSmog; uniform vec3 uLobe;   // falloff, side away from the sun, cloud amount, leaf | colour, amount | colour, amount | colour x gain, size | tint, – | colour, amount | tightness, hug, –
${FIELD.replaceAll('2.6', '1.5')}
vec2 dX, dY;
vec4 at(sampler2D t, vec2 p, float tile){ return textureGrad(t, p/tile, dX/tile, dY/tile); }   // safe inside branches
vec4 turned(sampler2D t, vec2 p, vec2 a, vec2 tile, vec2 off){ vec2 b = vec2(-a.y, a.x);          // the tile's own x axis runs along a
  return textureGrad(t, (vec2(dot(p, a), dot(p, b)) - off)/tile, vec2(dot(dX, a), dot(dX, b))/tile, vec2(dot(dY, a), dot(dY, b))/tile); }
vec2 grad(vec4 t, float tile, float cm){ return (t.zw*2.0 - 1.0)*(${g(GRAD)}*cm/tile); }
vec3 rainbow(float x){ return 0.5 + 0.5*cos(6.2832*(x + vec3(0.0, 0.33, 0.67))); }
float sq(float x){ return x*x; }

// parts/sky.js without its disc and its detail: the air, the glow round the sun, the smog
vec3 airAt(vec3 r){
  float z = max(r.z, 0.0), climb = (1.0 - exp(-z/uAir.x))/(1.0 - exp(-1.0/uAir.x)), toward = dot(r, uSunDir);
  vec3 c = mix(uFogColor, uZenith, climb);
  c = mix(c, uMid.rgb, uMid.a*sq(4.0*climb*(1.0 - climb)));
  c *= mix(vec3(1.0), uHalf.rgb, min(climb*2.0, 1.0));
  c *= mix(uAir.y, 1.0, smoothstep(-0.8, 0.7, toward));
  c = mix(c, uWarm.rgb, uWarm.a*pow(max(0.5 + 0.5*toward, 0.0), uLobe.x)*exp(-sq(z/uLobe.y)));
  c += uHalo.rgb*exp(-length(r - uSunDir)*57.2958/uHalo.w);
  return mix(c, uSmog.rgb, uSmog.a*smoothstep(0.03, 0.25, z));
}
// … with clouds and the tree line around this puddle
vec3 mirrored(vec3 r, vec2 from, int id){
  vec3 c = airAt(r);
  if (uTier > 0) {
    float n = textureLod(uNoise, r.xy/(r.z + 0.22)/${g(WT.cloud.scale)} + uTime*${g(WT.cloud.drift)}, 1.5).r;
    c = mix(c, ${g(CLOUD)}*1.25, uAir.z*smoothstep(${g(WT.cloud.at[0])}, ${g(WT.cloud.at[1])}, n)*smoothstep(0.05, 0.3, r.z));
  }
  vec2 q = from + normalize(r.xy + 1e-5)*${g(TR.reach)};                     // towards which part of the forest, seen from the middle
  vec2 t = textureLod(uTrees, vec2(atan(q.y, q.x)/6.2832, (float(id) + 0.5)/${g(NP)}), 0.0).rg;
  float away = 0.5 - 0.5*dot(normalize(r.xy + 1e-5), normalize(uSunDir.xy));
  float crown = smoothstep(t.y - ${g(TR.soft)}, t.y + ${g(TR.soft)}, r.z)*(1.0 - smoothstep(t.x - ${g(TR.soft)}, t.x + ${g(TR.soft)}, r.z))*step(0.01, t.x);
  vec3 green = ${g(TR.dark)}*uSkyAmbient*2.0 + ${g(kit.mix3(leaf[0], leaf[1], 0.5))}*uSunColor*(${g(TR.sunny)}*away*smoothstep(t.y - 0.1, t.x, r.z));
  c = mix(c, mix(uFogColor*0.35, green, uAir.w), crown*${g(TR.amount)}*mix(0.35, 1.0, uAir.w));
  vec3 low = mix(uFogColor*0.5, ${g(TR.lowColor)}*(uSkyAmbient + uSunColor*0.35*away), uAir.w);
  return mix(c, low, 0.85*(1.0 - smoothstep(${g(TR.low)}*0.5, ${g(TR.low)}*1.6, r.z)));
}

void main(){
  vec4 nP = texture(uNoise, vW/${g(A.scale.patch)} + 0.37), nF = texture(uNoise, vW/${g(A.scale.fine)} + 0.71);
  dX = dFdx(vW); dY = dFdy(vW);
  float fw = max(length(dX), length(dY)), state, cm; vec2 away; int id;
  float pf = puddleField(vW, state, cm, away, id), rim = pf*cm;              // rim: cm inside the waterline
  float across = max(length(vec2(dot(away, dX), dot(away, dY))), 0.05), cover = clamp(rim/across + 0.5, 0.0, 1.0);
  if (cover <= 0.0) { o = vec4(0.0); return; }
  float f = max(pf, 0.0); rim = max(rim, 0.0);
  vec4 C = uPudC[id], Q = uPudD[id]; vec2 along = C.xy;
  vec3 wp = vec3(vW, 0.0), V = normalize(uEye - wp), up = vec3(0.0, 0.0, 1.0), Hv = normalize(V + uSunDir);
  float sh = sunShadow(wp, up), t = uTime;

  // ── how clean it is here: the sludge draws back from the rim to the middle, then goes
  float front = f + (nP.r - 0.5)*${g(RT.ragged)} + (nF.g - 0.5)*0.12, upTo = mix(${g(RT.from)}, ${g(RT.to)}, pow(state, ${g(RT.lead)}));
  float w = 1.0 - smoothstep(upTo - ${g(RT.soft[0])}, upTo + ${g(RT.soft[1])}, front);
  float murk = 1.0 - smoothstep(0.35, 1.0, state);

  vec3 sludge = vec3(0.0), clear = vec3(0.0);
  if (w < 0.999) {
    vec2 q = vW + (at(uNoise, vW + t*${g(WT.drift * WT.swirl)}, ${g(WT.swirl * 1.7)}).rg - 0.5)*${g(WT.curl)};
    vec4 sw = at(uNoise, q - t*${g(WT.drift * WT.swirl * 0.6)}, ${g(WT.swirl)});
    vec3 a = mix(${g(WT.sludge[0])}, ${g(WT.sludge[1])}, smoothstep(0.24, 0.74, sw.r));
    a *= mix(1.0, 0.72, smoothstep(0.0, 0.7, f));
    float lace = smoothstep(0.42, 0.72, nP.g + nF.g*0.3);
    float foam = (1.0 - smoothstep(0.25, 1.0, rim/${g(WT.foamWidth)} + (nF.r - 0.5)*1.8))*mix(0.35, 1.0, lace);
    foam = max(foam, 0.35*smoothstep(0.62, 0.80, sw.g)*smoothstep(0.45, 0.65, nF.r));               // drifting rafts of scum
    foam = max(foam, ${g(RT.scum)}*smoothstep(0.02, 0.35, w)*smoothstep(0.35, 0.6, nF.r));         // and along the edge that draws back
    foam = max(foam, 0.8*(1.0 - smoothstep(0.6, 1.8 + across, rim)));                               // the line it leaves on the bank
    a = mix(a, ${g(WT.foam)}*(0.8 + 0.4*nF.r), foam*${g(WT.foamAmount)});
    vec3 ns = normalize(vec3(-grad(sw, ${g(WT.swirl)}, ${g(WT.thick)}) - grad(nF, ${g(A.scale.fine)}, 0.22*foam), 1.0));
    float film = smoothstep(${g(WT.filmAt[0])}, ${g(WT.filmAt[1])}, nP.g*0.5 + sw.g*0.5)*(1.0 - foam)*smoothstep(0.0, 0.10, f), gleam = 1.0;
    if (uTier > 0) {                                                         // bubbles: swell, burst, leave a ring
      vec2 b = vW/${g(BU.cell)}, c0 = floor(b); float h = hash21(c0 + 3.1), life = mix(${g(BU.life[0])}, ${g(BU.life[1])}, h), ph = t/life + h*17.0, n = floor(ph), x = ph - n;
      vec2 r = vec2(hash21(c0 + n*1.37), hash21(c0 + 9.7 + n*2.11)); float big = mix(${g(BU.size[0])}, ${g(BU.size[1])}, r.x);
      if (fract(h*7.0 + n*0.618) < ${g(BU.share)}) {
        vec2 d = (b - c0 - 0.28 - 0.44*r)*${g(BU.cell)}; float l = length(d), pop = clamp((x - ${g(1 - BU.pop)})/${g(BU.pop)}, 0.0, 1.0), R = big*sqrt(clamp(x/0.8, 0.0, 1.0));
        float on = pop > 0.0 ? 0.0 : 1.0 - smoothstep(R - fw*0.6, R + fw*0.6, l), seen = 1.0 - smoothstep(0.4, 1.0, fw/big);
        ns = normalize(mix(ns, vec3(d/max(R, 0.3)*0.9, 1.0), on*seen*step(0.05, R)));
        float ring = max(on*smoothstep(0.72, 0.98, l/max(R, 0.1)), (1.0 - smoothstep(0.0, 0.35 + fw, abs(l - big*mix(1.0, ${g(BU.ring)}, pop))))*step(1e-4, pop)*(1.0 - pop));
        a = mix(a, a*1.35, on*seen*0.7); a *= 1.0 - 0.5*ring*seen; film = max(film, 0.7*on*seen);
      }
    }
    float F = ${g(0.2)} + 0.8*pow(1.0 - max(dot(ns, V), 0.0), 3.2);
    vec3 R = reflect(-V, ns); R.z = abs(R.z); vec3 sky = airAt(R);
    sludge = shade(a, ns, sh);
    sludge = mix(sludge, sky, F*${g(WT.dullSky)}*(1.0 - 0.8*foam));
    sludge += uSunColor*(sh*${g(WT.dullSpec)}*(1.0 - 0.8*foam)*pow(max(dot(ns, Hv), 0.0), ${g(WT.dullPower)}));
    vec3 oil = rainbow(sw.r*${g(WT.filmBands)} + nP.r*1.3 + V.z*0.7); oil = mix(oil, vec3(dot(oil, vec3(0.333))), ${g(WT.filmDull)});
    sludge = mix(sludge, sludge*0.8 + oil*sky*(0.35 + 0.65*F), film*${g(WT.film)});
  }
  if (w > 0.001) {
    // ── ripples
    float still = smoothstep(0.0, ${g(WT.calmEdge)}, rim), gust = 0.5, lost = 0.0; vec2 s = vec2(0.0); vec4 w1 = vec4(0.5);
    if (uTier > 0) {
      vec2 wind = vec2(${g(Math.cos(WT.windFrom))}, ${g(Math.sin(WT.windFrom))});
      if (Q.y > 0.0) gust = mix(0.5, smoothstep(0.36, 0.66, textureLod(uNoise, (vW - wind*(t*${g(WT.gust[1])}))/${g(WT.gust[0])}, log2(max(fw*${g(A.noise.px / WT.gust[0])}, 1.0))).r), Q.y);
      float amp = Q.z*still*mix(${g(WT.gustRange[0])}, ${g(WT.gustRange[1])}, gust);
      vec2 b = vec2(-along.y, along.x), run = vec2(C.z*t, 0.0);
      w1 = turned(uWave, vW, along, vec2(${g(WT.ripple[0])}*Q.w, ${g(WT.ripple[0])}), run + vec2(t*${g(WT.wind[0])}, 0.0));
      vec2 g1 = (w1.xy - 0.5)*${g(6 * WT.rippleTilt[0])}; g1.x /= Q.w; s = along*g1.x + b*g1.y;
      lost = ${g(RV[0])}*smoothstep(0.03, 0.30, fw/${g(WT.ripple[0])}*4.0) + ${g(RV[1])};
      if (uTier > 1) {
        float turn = ${g(WT.cross)}*(C.z > 0.0 ? 0.35 : 1.0); vec2 a2 = along*cos(turn) + b*sin(turn), b2 = vec2(-a2.y, a2.x);
        vec4 w2 = turned(uWave, vW, a2, vec2(${g(WT.ripple[1])}*Q.w, ${g(WT.ripple[1])}), run*1.25 + vec2(t*${g(WT.wind[1])}, 0.0));
        vec2 g2 = (w2.xy - 0.5)*${g(6 * WT.rippleTilt[1])}; g2.x /= Q.w; s += a2*g2.x + b2*g2.y;
        lost += ${g(RV[1])}*(smoothstep(0.03, 0.30, fw/${g(WT.ripple[1])}*4.0) - 1.0);
      }
      s *= amp; lost *= amp*amp;
    }
    vec3 n = normalize(vec3(-s, 1.0)), R = reflect(-V, n); R.z = abs(R.z);

    // ── the bed, seen along the bent ray
    float x = clamp((rim + (nP.r - 0.5)*${g(D.ragged)}*still)/(${g(D.shelf)}*C.w), 0.0, 1.0), depth = Q.x*mix(x, x*x*(3.0 - 2.0*x), 0.6)*still + rim*0.10*(1.0 - still);
    vec2 T = V.xy/1.33; float down = sqrt(1.0 - dot(T, T)), path = depth*(1.0/down + ${g(WT.down)});
    vec3 trans = exp(-${g(WT.absorb)}*(path*(1.0 + ${g(RT.murk)}*murk)));
    vec3 deepC = mix(${g(WT.deep)}*${g(WT.deepLight)}, ${g(RT.murkColor)}*0.5, murk*0.7);
    vec3 body = deepC*(uSunColor*(uSunDir.z*mix(0.30, 1.0, sh)) + uSkyAmbient)*(1.0 - trans);
    if (uTier > 0) {
      vec2 p = vW - T/down*depth + s*(depth*${g(WT.bend)});
      float plain = smoothstep(26.0, 42.0, depth), web = 0.0;                  // 1: too deep to make anything out
      const vec3 mean = ${g(kit.mix3(WT.sand[0], WT.sand[1], 0.55))}; vec3 bed = mean; vec2 bs = vec2(0.0);
      if (plain < 1.0) {
      vec4 nb = at(uNoise, p, 173.0), nc = at(uNoise, p.yx, 47.0);
      bed = mix(${g(WT.sand[0])}, ${g(WT.sand[1])}, clamp(0.55 + (nb.r - 0.5)*1.1 + (nc.r - 0.5)*0.7, 0.0, 1.0));
      bed = mix(${g(WT.silt)}*(0.75 + 0.5*nc.r), bed, smoothstep(${g(WT.siltEdge[0])}, ${g(WT.siltEdge[1])}, rim + (nb.r + nF.r - 1.0)*${g(WT.siltEdge[2])}));   // mud washed down from the bank
      bs = grad(nc, 47.0, 0.7);
      float stony = smoothstep(0.40, 0.66, nb.g);
      if (uTier > 1) {
        vec4 gr = at(uStone, p + 31.0, ${g(A.stones.tile * WT.pebbleScale * WT.grit)}); float gk = smoothstep(0.0, 0.05, mix(0.10, ${g(WT.gritShare)}, stony) - gr.a)*gr.b*(1.0 - smoothstep(0.25, 0.9, fw));
        bed = mix(bed, mix(${g(WT.pebble[0])}, ${g(WT.pebble[1])}, 0.7*fract(gr.a*53.0)), gk*0.7); bs = mix(bs, (gr.xy*2.0 - 1.0)*${g(SLOPE * 0.8)}, gk);
      }
      vec4 st = at(uStone, p, ${g(A.stones.tile * WT.pebbleScale)}); float k = smoothstep(0.0, 0.03, mix(${g(WT.pebbleShare[0])}, ${g(WT.pebbleShare[1])}, stony) - st.a)*st.b;
      vec3 rock = mix(${g(WT.pebble[0])}, ${g(WT.pebble[1])}, fract(st.a*97.0)); rock *= mix(vec3(1.0), vec3(1.10, 0.98, 0.86), step(0.5, fract(st.a*41.0)));
      bed = mix(mix(bed, rock*(0.85 + 0.3*nc.g), k), mean, plain); bs = mix(bs, (st.xy*2.0 - 1.0)*${g(SLOPE)}, k)*(1.0 - plain);
      }
      vec3 nn = normalize(vec3(-bs, 1.0));
      if (uTier > 1 && sh > 0.0 && plain < 1.0) {
        float w3 = turned(uWave, p, vec2(0.8, 0.6), vec2(${g(WT.causticTile[0])}), vec2(t*${g(WT.causticDrift[0])}, 0.0)).b, w4 = turned(uWave, p, vec2(-0.6, 0.8), vec2(${g(WT.causticTile[1])}), vec2(t*${g(WT.causticDrift[1])}, 20.0)).b;
        web = (min(w3, w4) - 0.17)*${g(WT.caustic)}*smoothstep(${g(WT.causticDepth[0])}, ${g(WT.causticDepth[1])}, depth)*exp(-depth/${g(WT.causticDepth[2])})*(1.0 - murk)*(1.0 - plain);
      }
      bed = bed*(uSunColor*(max(dot(nn, uSunDir), 0.0)*sh*(1.0 + 3.0*max(web, -0.2))) + hemisphere(nn));
      body += bed*trans;
    } else body += shade(mix(${g(WT.silt)}, ${g(kit.mix3(WT.sand[0], WT.sand[1], 0.5))}, smoothstep(0.0, ${g(WT.siltEdge[1])}, rim + (nP.g + nF.r - 1.0)*${g(WT.siltEdge[2])})), up, sh)*trans;

    body *= 1.0 + (nP.g - 0.5)*${g(WT.mottle[0])} + clamp(-dot(s, uSunDir.xy)*${g(WT.mottle[1])}, -0.25, 0.25)*mix(0.3, 1.0, sh);      // cloudy water, and ripples lighter on their sunny side

    // ── the mirror
    float F = ${g(WT.fresnel[0])} + ${g(1 - WT.fresnel[0])}*pow(1.0 - max(dot(n, V), 0.0), ${g(WT.fresnel[1])});
    vec3 mir = uTier > 0 ? mirrored(R, vW - uPudA[id].xy, id) : airAt(R);
    clear = mix(body, mir, F);
    // ── the sun in it: how nearly the ripple here leans the way that mirrors the sun, given the ripples too small to see
    if (uTier > 0 && sh > 0.0) {
      vec2 e = Hv.xy/Hv.z + s; float d2 = dot(e, e);
      if (d2 < 0.25) {                                                       // further off, not even a sparkle leans that way
      float v1 = ${g(2 * WT.glintRough ** 2)} + 2.0*lost, v2 = ${g(2 * WT.glowRough ** 2)};
      float Fs = 0.3 + 4.0*pow(1.0 - max(dot(V, Hv), 0.0), 3.0);
      float sun = Fs*(${g(WT.glint)}*exp(-d2/v1)/v1*2.0 + ${g(WT.glow)}*exp(-d2/v2)/v2*2.0); sun = sun/(1.0 + sun*(1.0 + lost*${g(WT.glintFar)})/${g(WT.glintCap)});
      // sparkles: at most one leaning wavelet per cell, lit when it happens to mirror the sun
      vec2 sp = vW/${g(WT.sparkleCell)}, c0 = floor(sp); float h1 = hash21(c0), h2 = hash21(c0 + 17.3);
      float pt = t*${g(WT.twinkle)}*(0.6 + 0.8*h2) + h1*6.2832;
      vec2 e2 = e + vec2(cos(pt), sin(pt*0.83 + h2*6.2832))*(${g(WT.sparkleTilt)}*h2*(0.6 + 0.8*gust));
      vec2 off = (sp - c0 - 0.5 - (vec2(h2, h1) - 0.5)*0.5)*${g(WT.sparkleCell)}, px = vec2(length(vec2(dX.x, dY.x)), length(vec2(dX.y, dY.y)));
      float size = ${g(WT.sparkleSize * WT.sparkleCell)}, dotR = length(off/max(vec2(size), px*0.9));
      float keep = size*size/(max(size, px.x*0.9)*max(size, px.y*0.9));                             // the same energy when a sparkle is under a pixel
      sun += ${g(WT.sparkle)}*exp(-dot(e2, e2)/${g(2 * WT.sparkleRough ** 2)})*max(0.0, 1.0 - dotR)*sqrt(keep)*(1.0 - smoothstep(0.5, 1.2, fw/${g(WT.sparkleCell)}))*smoothstep(${g(WT.sparkleEdge[0])}, ${g(WT.sparkleEdge[1])}, rim);
      clear += uSunColor*(sh*sun*(1.0 - 0.7*murk)*smoothstep(0.25, 0.17, d2));
      }
    }
    // ── the bright line where it climbs the bank
    float lw = max(${g(WT.meniscus[0])}, across*1.3);
    clear += (uSkyAmbient*1.2 + uSunColor*0.3*sh)*((0.25 + 1.5*smoothstep(0.35, 0.7, nF.r))*${g(WT.meniscus[1] * WT.meniscus[0])}/lw*(1.0 - smoothstep(0.35*lw, lw, abs(rim - 0.4*lw))));
  }
  o = vec4(applyFog(mix(sludge, clear, w), wp), cover);
}`);

  // A disc around the intake with the hole left out as geometry, not `discard`: this edge gets antialiased, and tile-based
  // GPUs can skip ground that something drawn later hides.
  const rings = [0, A.disc.inner, far + W], verts = [], index = [], n = A.disc.segments;
  rings.forEach((r, j) => { for (let i = 0; i < n; i++) {
    const a = i / n * 2 * Math.PI, k = j * n + i, l = j * n + (i + 1) % n; verts.push(Math.cos(a), Math.sin(a), r);
    if (j) index.push(k - n, k, l, k - n, l, l - n);
  } });
  const plane = kit.mesh({ attributes: [{ loc: 0, size: 3, data: new Float32Array(verts) }], index: new Uint16Array(index) });
  const pudA = new Float32Array(NP * 4), pudB = new Float32Array(NP * 4), RING = WT.ringSamples, ring = new Int32Array(NP * RING);
  puddles.forEach((p, i) => { pudA.set([p.x, p.y, p.rx, p.ry], i * 4); pudB.set([Math.cos(p.rot), Math.sin(p.rot), p.seed, 0], i * 4); });

  // ── the water's mesh: every puddle's outline, a little outside the waterline
  const pudC = new Float32Array(NP * 4), pudD = new Float32Array(NP * 4), radius = (p, th) => 1 / (1 + 0.14 * Math.sin(3 * th + p.seed) + 0.08 * Math.sin(5 * th + 2.3 * p.seed));     // where layout.puddleField is 0, in the ellipse's own units
  const shore = (p, dx, dy) => {                       // cm from the middle to the waterline in a direction
    const c = Math.cos(p.rot), s = Math.sin(p.rot), u = (dx * c + dy * s) / p.rx, v = (dy * c - dx * s) / p.ry; return radius(p, Math.atan2(v, u)) * Math.hypot(dx, dy) / Math.hypot(u, v);
  };
  const pool = [], poolIndex = [], SEG = WT.segments, inside = 3 * SEG * NP;      // indices: all the insides, then all the rims
  const rims = [];
  puddles.forEach(p => {
    const o = pool.length / 2; pool.push(p.x, p.y);
    for (let j = 0; j < SEG; j++) {
      const a = j / SEG * 2 * Math.PI, dx = Math.cos(a), dy = Math.sin(a), r = shore(p, dx, dy), k = o + 1 + 2 * j, l = o + 1 + 2 * ((j + 1) % SEG);
      for (const e of [r * 0.97 - WT.inset, r * 1.03 + WT.margin]) pool.push(p.x + dx * e, p.y + dy * e);
      poolIndex.push(o, k, l); rims.push(k, k + 1, l + 1, k, l + 1, l);
    }
  });
  const sheet = kit.mesh({ attributes: [{ loc: 0, size: 2, data: new Float32Array(pool) }], index: new Uint16Array([...poolIndex, ...rims]) });

  // ── streams: puddles that follow each other in the list with hardly any bank between them. They run in list order.
  const linked = puddles.map((p, i) => { const q = puddles[i + 1]; if (!q) return false;
    const dx = q.x - p.x, dy = q.y - p.y; return Math.hypot(dx, dy) - shore(p, dx, dy) - shore(q, -dx, -dy) < FL.gap; });
  puddles.forEach((p, i) => {
    let a = i, b = i; while (a > 0 && linked[a - 1]) a--; while (linked[b]) b++;
    const stream = b - a + 1 >= FL.least, small = Math.min(p.rx, p.ry), from = puddles[Math.max(a, i - 1)], to = puddles[Math.min(b, i + 1)];
    const dir = stream ? Math.atan2(to.y - from.y, to.x - from.x) : WT.windFrom;
    pudC.set([Math.cos(dir), Math.sin(dir), stream ? FL.speed : 0, small], i * 4);
    pudD.set([Math.min(D.most, D.perRadius * small), stream ? 0 : kit.clamp01((small - WT.gustPool[0]) / (WT.gustPool[1] - WT.gustPool[0])), stream ? FL.tilt : 1, stream ? FL.stretch : 1], i * 4);
  });

  // ── the tree line as each puddle sees it: per direction, sine of the elevation of the crowns' tops and of their undersides
  const CO = TR.columns, line = new Uint8Array(CO * NP * 2), forest = layout.treeList();
  puddles.forEach((p, i) => {
    const top = new Float32Array(CO), low = new Float32Array(CO).fill(1);
    for (const t of forest) {
      const dx = t.x - p.x, dy = t.y - p.y, d = Math.hypot(dx, dy), half = Math.atan(t.s * TR.crown[1] / d), mid = Math.atan2(dy, dx), n = Math.ceil(half / Math.PI * CO / 2) + 1, at = Math.round(mid / (2 * Math.PI) * CO);
      for (let k = -n; k <= n; k++) {
        const c = at + k; let a = (c + 0.5) / CO * 2 * Math.PI - mid; a = (a / half); if (Math.abs(a) >= 1) continue;
        const bulge = Math.sqrt(1 - a * a), lo = t.h * TR.crown[0], z0 = (lo + t.h) / 2, r = (t.h - lo) / 2, j = ((c % CO) + CO) % CO, sine = z => z / Math.hypot(z, d);
        top[j] = Math.max(top[j], sine(z0 + r * bulge)); low[j] = Math.min(low[j], sine(z0 - r * bulge));
      }
    }
    for (let j = 0; j < CO; j++) { line[(i * CO + j) * 2] = top[j] * 255; line[(i * CO + j) * 2 + 1] = (top[j] ? low[j] : 0) * 255; }
  });
  const treeTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, treeTex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RG8, CO, NP);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, CO, NP, gl.RG, gl.UNSIGNED_BYTE, line);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);

  const step = (r, x) => { const t = kit.clamp01((x - r[0]) / (r[1] - r[0])); return t * t * (3 - 2 * t); };
  const pick = (pair, p) => (Array.isArray(pair.polluted) ? kit.mix3(pair.polluted, pair.restored, p) : kit.mix(pair.polluted, pair.restored, p));
  const plain = gl.createSampler();        // without the ground's anisotropic filtering: ripples hide the difference
  gl.samplerParameteri(plain, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.samplerParameteri(plain, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  // part 0, before the ground: the insides, which then hide the ground under them. part 1, after it: the rims, blended over the bank
  function drawWater(p, part) {
    const u = water.u, q = kit.quality, half = 4 * p * (1 - p), sunny = step(WT.sunClears, p); gl.useProgram(water.p);
    gl.uniform1i(u.uTier, q.floraDensity > 0.9 ? 2 : q.floraDensity > 0.6 ? 1 : 0);      // quality.js has no word for water: it follows the grass
    [[baked[0], u.uNoise], [baked[2], u.uStone], [baked[3], u.uWave], [treeTex, u.uTrees]].forEach(([t, at], i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(at, i); if (i < 3) gl.bindSampler(i, plain); });
    gl.uniform4fv(u.uPudA, pudA); gl.uniform4fv(u.uPudB, pudB); gl.uniform4fv(u.uPudC, pudC); gl.uniform4fv(u.uPudD, pudD);
    gl.uniform4f(u.uAir, pick(AIR.falloff, p), pick(AIR.away, p), WT.cloud.amount * step(WT.cloud.when, p), step(TR.leaf, p));
    gl.uniform4f(u.uMid, ...pick(AIR.mid, p), pick(AIR.midAmount, p));
    gl.uniform4f(u.uWarm, ...kit.scale3(pick(AIR.lobe, p), pick(AIR.lobeLevel, p)), pick(AIR.lobeAmount, p));
    gl.uniform4f(u.uHalo, ...kit.scale3(pick(SUN.halo, sunny), pick(SUN.haloGain, sunny)), pick(SUN.haloSize, sunny));
    gl.uniform4f(u.uHalf, ...kit.mix3([1, 1, 1], AIR.halfway, half), 0);
    gl.uniform4f(u.uSmog, ...kit.mix3(SMOG.dark, SMOG.light, 0.5), 0.9 * (1 - step(WT.smogGone, p)));
    gl.uniform3f(u.uLobe, pick(AIR.lobeTight, p), pick(AIR.lobeHug, p), 0);
    if (part) { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(0, -4); }
    sheet.range(part ? inside : 0, part ? 2 * inside : inside);
    if (part) { gl.disable(gl.BLEND); gl.disable(gl.POLYGON_OFFSET_FILL); }
    for (let i = 0; i < 3; i++) gl.bindSampler(i, null);
  }
  const disposeWater = () => { sheet.dispose(); gl.deleteSampler(plain); gl.deleteTexture(treeTex); gl.deleteProgram(water.p); };
  let tex = null, bare = 1;

  function firstUpdate(view) {
    tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, view.GW, view.GH);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    const cell = (v, size, n) => Math.min(n - 1, Math.max(0, Math.floor(v / size * n)));
    puddles.forEach((p, i) => {            // the regrowth cells that ring each puddle
      const c = Math.cos(p.rot), s = Math.sin(p.rot);
      for (let j = 0; j < RING; j++) {
        const a = j / RING * 2 * Math.PI, u = Math.cos(a) * p.rx * WT.ringAt, v = Math.sin(a) * p.ry * WT.ringAt;
        ring[i * RING + j] = cell(p.y + u * s + v * c, H, view.GH) * view.GW + cell(p.x + u * c - v * s, W, view.GW);
      }
    });
  }
  return {
    update(view) {
      if (!tex) firstUpdate(view);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, view.GW, view.GH, gl.RED, gl.UNSIGNED_BYTE, view.greenPix);
      // The regrowth at which moss is complete (moss[1]) even where the noise that ragged its edge takes the most away
      let least = view.prog * 255; for (const v of view.greenPix) if (v < least) least = v;
      const k = least / 255, t = kit.clamp01((1 - k) / 0.2), env = t * t * (3 - 2 * t);
      bare = k > 0.88 && k - env * (A.grow.ragged + A.grow.raggedFine) / 2 > A.grow.moss[1] ? 0 : 1;
      for (let i = 0; i < NP; i++) {       // each puddle clears with the clearing as a whole and with its own surroundings
        let sum = 0; for (let j = 0; j < RING; j++) sum += view.greenPix[ring[i * RING + j]];
        const x = kit.clamp01((kit.mix(view.prog, sum / (RING * 255), WT.local) - WT.clear[0]) / (WT.clear[1] - WT.clear[0]));
        pudB[i * 4 + 3] = x * x * (3 - 2 * x);
      }
    },
    drawOpaque({ view, prog: p }) {
      if (aniso && filtered !== kit.quality.anisotropy) {
        filtered = kit.quality.anisotropy;
        for (const t of baked) { gl.bindTexture(gl.TEXTURE_2D, t); gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, sharp(filtered)); }
      }
      gl.depthFunc(gl.LESS);             // drawn after what stands on it: at equal depth that stays in front
      drawWater(p, 0);
      const u = prog.u; gl.useProgram(prog.p);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(u.uGreen, 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, baked[0]); gl.uniform1i(u.uNoise, 1);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, baked[1]); gl.uniform1i(u.uMud, 2);
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, baked[2]); gl.uniform1i(u.uStone, 3);
      gl.uniform4f(u.uCol, view.col.x, view.col.y, view.col.intakeR, view.col.suctionR);
      gl.uniform4fv(u.uPudA, pudA); gl.uniform4fv(u.uPudB, pudB);
      gl.uniform1f(u.uBare, bare); gl.uniform1f(u.uSkyHalo, kit.mix(S.halo.polluted, S.halo.restored, p));
      plane.draw();
      drawWater(p, 1);
    },
    dispose() { plane.dispose(); gl.deleteTexture(tex); for (const t of baked) gl.deleteTexture(t); gl.deleteProgram(prog.p); disposeWater(); },
  };
}
