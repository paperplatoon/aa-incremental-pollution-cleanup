// Litter: every piece is one quad whose fragment shader casts a ray, in the piece's own rolling frame, at one analytic
// shape: a many-sided polyhedron (paper, foam), a squashed can, or a noise-dented ball (bag, apple; in the pyramid a rotten orange takes the bag's place, and a
// glowing uranium pellet the foam's: that one also has a halo and lights the floor, drawn with the transparent things).
// The sun's shadow pass casts the same shape along the sun's direction, so shadows have the right outline.
// All shape sizes are in units of the piece's physics radius; the shape always fits inside that radius.
//
// What is hidden should cost nothing (README.md here, "Litter, floor, contact shadows", has the whole order of drawing). The shader
// writes each pixel's true depth, which by itself means that every pixel of every quad is shaded before the GPU can tell whether a wall
// covers it. So the quad stands in front of its piece (ART.cull.front), on the same rays from the eye, and where the browser has
// EXT_conservative_depth the shader promises that the depth it writes is never nearer than the quad: the GPU can then drop a pixel whose
// quad is behind what has been drawn before it runs the shader. The picture does not change (an edge pixel here and there falls the
// other way, because the rays are rounded differently). The pieces are drawn nearest first, for the GPUs that draw at once, where a
// near piece then hides a far one in the same way; an Apple GPU, measured, gains nothing from the order and loses nothing by it.
//
// That is because a GPU that works in tiles cannot test one piece against another: the depth a shader writes is not known until the
// shader has run. In a room full of litter seen from standing height it shades three pixels of litter for every one that is seen. So
// each piece first gets a blocker: a small cone of plain triangles inside it, its point towards the eye, drawn into the depth buffer
// alone (ART.block, and `block` in createPrograms). Its depth is known without running anything, so the pixels of the pieces behind it
// are dropped before they are shaded. A blocker never shows and changes no pixel: it lies inside its piece, clear of the outline by more
// than the pixels over which that outline is smoothed, so the piece always covers all of it, nearer. `?blockers=0` leaves them out, and
// `?blockers=show` draws them bright red: if any red is left in the picture, a blocker is too large.
import { srgb, gain } from '../look.js';

const ART = {
  roll: {
    track: true,                               // true: each piece's turn is built up from its real path. false: turn = position / radius (only right along x)
    maxStep: 40,                               // cm in one frame; anything further is a teleport, and the piece returns to its first orientation
  },
  cull: {                                      // see the top of this file
    front: 1.12,                               // how far in front of a piece's centre its quad stands, radii: past everything the shape can reach (the apple's stalk comes to 1.08)
    step: 4, buckets: 1024,                    // nearest first: the pieces are sorted by distance from the eye in steps of this many cm, and all those beyond the last step together
  },
  block: {                                     // the blockers: see the top of this file
    sides: 12,                                 // corners round the base of the cone
    edge: 1.5,                                 // pixels kept between a blocker and the outline of its piece (at least 1.21: see createPrograms)
    slack: 0.01,                               // taken off the radius worked out for each shape (radii)
  },
  counts: { planes: 14, folds: 4, cells: 24 }, // cut faces per paper/foam piece; long folds and small crushed facets per wad (each costs a few instructions per pixel)
  detail: [0.18, 0.50],                        // cycles per pixel at which fine detail starts to fade … is gone
  jitter: 0.38,                                // how irregular the facets of paper and foam are (0 = like dice)
  light: {
    ambient: [1.45, 1.25, 1.15, 1.7, 1.12],    // per type (paper, can, bag, apple, foam): multiplies look.litter.<type>.ambient
    rim: 0.55, rimPower: 3.0,                  // sky light caught on upper edges; higher power = thinner rim
    bounce: 0.45,                              // sunlit ground colour thrown up onto the underside
    groundDark: 0.62,                          // how dark the underside gets at the contact point (0..1)
    selfPush: 0.35,                            // shadow lookups start at least this far (radii) sunward of the centre, clear of the piece's own shadow disc
  },
  contact: { strength: 0.72, radius: 2.0, sharpness: 1.25, z: 0.35 },   // darkness under a piece; disc size (radii) at which it is gone; falloff; height above ground (cm)
  grass: { sink: 0.30 },                       // how deep a piece sits in full-grown grass (radii; 0.30 = 15 % of its height)
  water: {                                     // round a piece standing in a puddle; everything in radii, on the water's surface
    dark: 0.72, width: 0.28,                   // clear water: ring where the reflection is broken: opacity, how far out it fades
    mud: 0.68, mudWidth: 0.48,                 // the same in sludge: a wet rim, wider
    clear: [0.22, 0.85], local: 0.55,          // sludge → clear water, as in ground.js (water.clear, water.local)
    reach: 5.0, waves: 1.15, speed: 1.7,       // ripples: how far they run; rings per radius; radii per second
    light: 0.20, shade: 0.18, fade: 1.3,       // opacity of a ripple's lit and dark side; distance at which it has dropped to a third
    sky: 1.6, sun: 0.25, stop: [0.55, 0.95], rim: 0.3,        // colour of the lit side: sky, sun; where ripples die, share of the way out or to the shore; rings fade over this at the disc's edge
    stirAt: 45, calm: 1.5,                     // cm/s at which the ripples are at full strength; how fast they die once the piece rests, per second
  },
  puddle: { sink: 0.28, edge: 0.10,            // how deep a piece sits in water (radii); puddleField value where it is fully in
    dark: 0.50, line: 0.75, lineWidth: 0.07, height: 0.62,              // wet darkening; waterline brightness; its thickness; height of the wet zone (radii)
    cell: 5 },                                 // cm; resolution of the baked puddle map
  paper: {
    planes: [0.68, 0.88],                      // nearest … farthest facet from the centre
    bright: gain(0.93),                        // keeps sunlit wads just short of flat white
    crumple: 1.05, hollow: 0.30, fold: 0.22, crease: 0.22,   // tilt of the small crushed facets; shade gathering in the creases between them; tilt of the long folds; brightness step along big creases
    valley: 0.20,                              // darkness of the small fold lines
    ink: srgb(0.36, 0.50, 0.78), ruled: 0.40, ruledLines: 6.0, ruledAmount: 0.6,   // share of wads that are ruled; lines per radius; ink opacity
    news: srgb(0.30, 0.30, 0.31), newsShare: 0.28, newsRows: 11.0, newsAmount: 0.62,  // share that are newsprint; text rows per radius; ink opacity
    glow: 0.16,                                // sunlight soaking through thin paper on the unlit side
  },
  can: {
    size: [0.70, 0.55, 0.64], tilt: 0.17,      // squashed half-width, half-thickness, half-length; slant of the ends
    dent: 0.24, dentScale: 2.3, dentTilt: 0.75, // depth, frequency, and how strongly dents bend reflections
    bright: gain(1.18),                        // lifts look.litter.can paint so that far cans still read as colour
    label: 0.47, stripe: srgb(0.95, 0.94, 0.90), stripeWidth: 0.16,     // half-length of the painted band; the swoosh across it
    sun: 6.0, sunPower: 220, broad: 0.55, broadPower: 22,               // tight sun glint (HDR) and the wider sheen around it
    reflect: 1.05, reflectPaint: 0.15,         // mirror strength on bare metal and on paint
    groundTint: 0.35, skyTint: 0.45,           // how much of the ground's and the sky's own colour shows in the metal (0 = grey)
    swoosh: 0.22,                              // how far the stripe wanders up and down
    lid: [0.74, 0.88], lidShade: 0.72,         // where the raised rim starts and peaks (share of the width); brightness of the sunken lid
    mouth: [0.24, 0.0], mouthSize: 0.15, tab: [-0.10, 0.0], tabSize: 0.13, tabWire: 0.035,   // opening and pull tab on the lid
    treeline: 0.55, landGain: 1.4, skyGain: 1.3, diffuse: 0.40,         // dark band on the reflected horizon; reflected ground and sky brightness; matte light left on full mirror
    dark: srgb(0.10, 0.10, 0.11),              // mouth opening and pull-tab recess
  },
  bag: {
    puff: 2.4, puffTilt: 0.42,                 // size of the big lumps; how strongly they bend the light
    wrinkle: [6.5, 6.5, 2.6], wrinkleTilt: 0.55, // wrinkle frequency (stretched along one axis); strength
    wrap: 0.70, through: 1.0,                  // light wrapping past the terminator; sun shining through towards the viewer
    sun: 2.0, sunPower: 70,                    // glossy wrinkle highlight
    body: [0.91, 0.06, 0.08],                  // base brightness; extra on the lumps; extra along the creases
    logo: srgb(0.14, 0.32, 0.62), logoShare: 0.45, logoSize: 0.46, logoAmount: 0.55,  // faded print
  },
  apple: {
    radius: 0.95, dimple: 0.30, dimpleWidth: 0.42,    // body size; stem hollow depth and width (radians)
    bright: gain(1.22),                        // lifts look.litter.apple colours off the mud
    blush: srgb(0.80, 0.52, 0.16), blushAmount: 0.5,  // yellow streaks round the stem
    spot: srgb(0.16, 0.09, 0.05),              // dark rot spots
    bite: 0.45, biteSize: 0.55, flesh: srgb(0.90, 0.78, 0.50), fleshEdge: srgb(0.50, 0.29, 0.12),  // share bitten; bite radius
    biteAt: [0.98, 0.20, 0.12],                // centre of the bite, in the apple's frame (stem along +z)
    bruise: [0.50, 0.68], spots: [0.70, 0.88], // noise range where bruises and dark spots appear (higher = fewer)
    stalkFrom: [0, 0, 0.60], stalkTo: [0.09, 0, 1.0], stalkGain: 2.0,   // stalk ends; brightness of look.litter.apple.stem
    stalk: 0.055,                              // stalk thickness (half)
    sun: 0.8, sunPower: 38,                    // waxy highlight
  },
  orange: {                                    // drawn instead of the bag where view.types[2] is the rotten orange (the pyramid)
    radius: 0.94, flat: 0.04, dentScale: 1.7,  // body size; how much shorter it is from pole to pole (share); size of the dents (look.litter.orange.lump) in the outline
    ambient: 1.3, bright: gain(1.15),          // multiplies look.litter.orange.ambient, as light.ambient does for the others; lifts the peel in the smog
    mottle: 0.16,                              // uneven colour of the peel, light to dark
    pores: 18, poreSize: [0.08, 0.36], poreJitter: 0.30, poreWarp: 0.55,           // pores per radius; where a pore's floor ends and its lip is (share of the spacing); how unevenly they sit
    poreTilt: 1.1, poreDark: 0.16, poreFade: 1.5,        // how strongly pores bend the light; darkness inside them; they fade as detail this many times finer, a pore being narrower than the gap between two
    rotFrom: 0.30, rotNoise: 0.95, rotEdge: 0.10, rotScale: 2.1,       // the rot is a cap: cosine of its half angle (0.30 = 35 % of the surface); raggedness, softness and lump size of its edge
    sink: 0.055, rotBright: gain(1.25), rotDark: 0.18, rotGloss: 0.35, rotPores: 0.45,        // rot: depth (radii); lift of its colour in the smog; darkening towards its middle; share of the shine and of the pores left on it
    halo: 0.22, haloDark: 0.35,                // stale peel round the rot: how far it reaches (cosine), and how much of the rot's colour it takes on
    mould: 0.70, mouldFrom: 0.84, mouldNoise: 0.38, mouldEdge: 0.15, mouldScale: 5.5, mouldFine: 15, mouldFuzz: 0.30, mouldAmount: 0.92, mouldBright: gain(1.2),   // share of oranges with mould; cosine of its half angle; raggedness, softness, noise frequency; frequency and strength of the fuzz; opacity; lift of its colour
    navel: 0.10, navelPit: 0.45,               // radius of the stem end; how strongly the peel dips towards it
    sun: 1.6, sunPower: 34,                    // multiplies look.litter.orange.spec; tightness of the waxy highlight
  },
  foam: {
    planes: [0.62, 0.98], round: 0.10,         // facet distances (wide range = irregular); width of the worn edges
    bright: gain(0.95),                        // as for paper
    beads: 5.0, beadTilt: 0.35, beadDark: gain(0.86),  // beads per radius; roundness; brightness of the gaps between beads
    glow: 0.10,                                // soft light inside the foam in shade
  },
  uranium: {                                   // drawn instead of the foam where view.types[4].rare (the pyramid)
    radius: 0.95,                              // body size: a true sphere in outline
    facet: 0.60, seam: 0.05, seamLight: 0.30,  // how flat the pressed facets are (0 = smooth ball); width of the seams between them (radii); brightness lost in a seam
    uneven: 0.30,                              // how much the facets differ in brightness
    corePower: 1.7,                            // how tightly the bright middle is gathered
    sunPower: 60,                              // tightness of the lamps' highlight
    breathe: 0.14, rate: 1.9,                  // the slow swell in brightness: share up and down; radians per second (each piece has its own phase and a rate up to 30 % faster)
    halo: { size: 2.7, power: 2.4, lift: 0.9, inside: 0.35, floor: 0.9 },          // reach (radii); falloff; how far it stands towards the eye, so it also washes over the neighbours (radii); share of it over the pellet itself; height over which it rises from nothing at the floor (radii)
    pool: { size: 3.6, z: 0.8, sharp: 1.1 },   // reach (radii); height above the floor (cm); falloff
  },
  pulse: { ahead: 16, behind: 40, wrap: 0.50 },   // the pulse's light on the pieces (the pyramid): how far in front of the ring and behind it it reaches (cm, to a third); share that also reaches the sides turned away
  hole: { lift: 0.45, wrap: 0.30, dark: 55 },     // the black hole's light on them: how far above the floor it seems to come from (as a slope); share that also reaches the sides turned away; cm below the floor at which a piece going down it has gone dark
};

const frac = x => x - Math.floor(x);
const { planes: PLANES, folds: FOLDS, cells: CELLS } = ART.counts;
const fib = (n, turn) => Array.from({ length: n }, (_, k) => {   // evenly spread directions
  const z = 1 - 2 * (k + 0.5) / n, a = k * 2.39996 + turn, r = Math.sqrt(1 - z * z); return [r * Math.cos(a), r * Math.sin(a), z];
});
// Facet directions: spread, then knocked about so that no two edges look machine-made.
const rough = (d, k) => {
  const j = [0, 1, 2].map(i => d[i] + ART.jitter * (2 * frac(Math.sin(k * 12.99 + i * 78.23 + 1) * 43758.5) - 1)), l = Math.sqrt(j[0] * j[0] + j[1] * j[1] + j[2] * j[2]);
  return j.map(x => x / l);
};
const FACE = fib(PLANES, 0).map(rough), CELL = fib(CELLS, 0.5).map(rough), FOLD = fib(FOLDS * 2, 1.1).filter((_, k) => k % 2 === 0);

// orange: type 2 is a rotten orange, not a plastic bag. uranium: type 4 is a uranium pellet, not a foam chunk, and the pulse can light the
// pieces. Settled when the shaders are built: the others' source is the same either way.
// conservative: the browser has EXT_conservative_depth.
// blockers: false for none, 'show' to draw them in red.
function createPrograms({ look, kit }, orange, uranium, conservative, blockers) {
  const L = look.litter, g = kit.glsl, A = ART, O = A.orange, U = A.uranium, avg = c => c[0].map((x, i) => (x + c[1][i]) / 2);
  const pick = a => `(ty == 0 ? ${g(a[0])} : ty == 1 ? ${g(a[1])} : ty == 2 ? ${g(a[2])} : ty == 3 ? ${g(a[3])} : ${g(a[4])})`;
  const table = (name, rows) => `const vec3 ${name}[${rows.length}] = vec3[${rows.length}](${rows.map(g).join(',')});\n`;
  const INPUT = `
layout(location=0) in vec2 aPos;
layout(location=1) in vec4 aI;                  // centre, radius
layout(location=2) in vec2 aS;                  // type + seed; puddle depth 0..1, or -1 while falling
layout(location=3) in vec4 aQ;                  // orientation
layout(location=4) in vec2 aM;                  // how much it stirs the water 0..1; cm to the water's edge
uniform sampler2D uGreen; uniform vec2 uWorld;
float lushAt(){ return textureLod(uGreen, aI.xy/uWorld, 0.0).r; }
vec3 seat(){ return vec3(aI.xy, aI.z - (aS.y < 0.0 ? 0.0 : ${g(A.grass.sink)}*aI.w*lushAt()*(1.0 - aS.y))); }   // the centre, settled into the grass
`;
  const TURN = `
vec3 turn(vec4 q, vec3 v){ return v + 2.0*cross(q.xyz, cross(q.xyz, v) + q.w*v); }
vec3 unturn(vec4 q, vec3 v){ return turn(vec4(-q.xyz, q.w), v); }
`;
  // Everything below works in the piece's own frame, scaled so its physics radius is 1.
  const SHAPE = TURN + table('FACE', FACE) + table('FOLD', FOLD) + table('CELL', CELL) + `
float h31(vec3 p){ p = fract(p*0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y)*p.z); }
vec4 noise3(vec3 x){                            // value noise 0..1 in .x, its gradient in .yzw
  vec3 i = floor(x), f = x - i, u = f*f*(3.0 - 2.0*f), d = 6.0*f*(1.0 - f);
  float a = h31(i), b = h31(i + vec3(1,0,0)), c = h31(i + vec3(0,1,0)), e = h31(i + vec3(1,1,0)),
    k = h31(i + vec3(0,0,1)), l = h31(i + vec3(1,0,1)), m = h31(i + vec3(0,1,1)), n = h31(i + vec3(1,1,1));
  float k1 = b - a, k2 = c - a, k3 = k - a, k4 = a - b - c + e, k5 = a - c - k + m, k6 = a - b - k + l, k7 = -a + b + c - e + k - l - m + n;
  return vec4(a + k1*u.x + k2*u.y + k3*u.z + k4*u.x*u.y + k5*u.y*u.z + k6*u.z*u.x + k7*u.x*u.y*u.z,
    d*vec3(k1 + k4*u.y + k6*u.z + k7*u.y*u.z, k2 + k5*u.z + k4*u.x + k7*u.z*u.x, k3 + k6*u.x + k5*u.y + k7*u.x*u.y));
}
struct Hit { float a, t, edge; vec3 n, n2; int part; };   // coverage; distance; distance to the nearest facet edge; normals; which piece of the shape
// Coverage of a gap between two surfaces along the ray: its rate of change across the screen is known exactly.
float gapCover(float gap, vec3 n1, vec3 n2, vec3 rd, float px){
  float d1 = dot(n1, rd), d2 = dot(n2, rd);
  return gap/(px*max(length(n2/max(d2, 0.2) - n1/min(d1, -0.2)), 1e-3)) + 0.5;     // limited, or a grazed surface would smear along its own edge
}
Hit solve(int ty, float sd, vec3 ro, vec3 rd, float px){
  Hit h; h.a = 0.0; h.t = 0.0; h.edge = 1.0; h.n = -rd; h.n2 = -rd; h.part = 0;
  float tb = -dot(ro, rd); vec3 c = ro + rd*tb; float dd = length(c); vec3 cd = c/max(dd, 1e-4);   // closest approach to the centre
  if (ty == 0${uranium ? '' : ' || ty == 4'}) {                     // polyhedron, its corners rubbed off by the unit sphere
    float half0 = sqrt(max(1.0 - dd*dd, 0.0)), t0 = -1e6, t1 = -1e6, tf = 1e6; vec3 nf = rd;
    vec2 range = ty == 0 ? ${g(A.paper.planes)} : ${g(A.foam.planes)};
    for (int k = 0; k < ${PLANES}; k++) {
      float off = mix(range.x, range.y, fract(sd*(float(k)*7.31 + 13.7) + float(k)*0.618));
      float dn = dot(FACE[k], rd); if (abs(dn) < 1e-5) dn = 1e-5;
      float t = (off - dot(FACE[k], ro))/dn;
      if (dn < 0.0) { if (t > t0) { t1 = t0; h.n2 = h.n; t0 = t; h.n = FACE[k]; } else if (t > t1) { t1 = t; h.n2 = FACE[k]; } }
      else if (t < tf) { tf = t; nf = FACE[k]; }
    }
    h.edge = (t0 - t1)*abs(dot(h.n2, rd));
    h.a = min(gapCover(tf - t0, h.n, nf, rd, px), (1.0 - dd)/px + 0.5);
    float ts = tb - half0;
    if (ts > t0) { h.edge = 0.0; h.n2 = h.n; h.n = normalize(ro + rd*ts); h.part = 1; }
    h.t = max(t0, ts);
  } else if (ty == 1) {                         // squashed can: elliptic cylinder between two slanted ends
    const vec3 S = ${g(A.can.size)};
    vec2 o2 = ro.xy/S.xy, d2 = rd.xy/S.xy; float a2 = max(dot(d2, d2), 1e-6), tc = -dot(o2, d2)/a2;
    vec2 c2 = o2 + d2*tc; float r2 = length(c2); vec3 q = vec3(c2, clamp(ro.z + rd.z*tc, -S.z, S.z));
    float re = 1.0 - ${g(A.can.dent)}*mix(0.35, smoothstep(0.35, 0.95, noise3(q*${g(A.can.dentScale)} + sd*71.0).x), min(r2*r2, 1.0));
    float hw = sqrt(max(re*re - r2*r2, 0.0)/a2), t0 = tc - hw, tf = tc + hw;
    float side = (re - r2)/(px*max(length(c2/S.xy)/max(r2, 1e-3), 1.0)) + 0.5;
    h.n = normalize(vec3((o2 + d2*t0)/S.xy, 0.0)); vec3 nf = normalize(vec3((o2 + d2*tf)/S.xy, 0.0));
    vec2 tl = (vec2(fract(sd*37.1), fract(sd*91.7)) - 0.5)*2.0*${g(A.can.tilt)}; bool capped = false;
    for (int k = 0; k < 2; k++) {
      vec3 nc = k == 0 ? normalize(vec3(tl, 1.0)) : normalize(vec3(tl.y, -tl.x*0.5, -1.0));
      float dn = dot(nc, rd); if (abs(dn) < 1e-5) dn = 1e-5;
      float t = (S.z*abs(nc.z) - dot(nc, ro))/dn;
      if (dn < 0.0) { if (t > t0) { t0 = t; h.n2 = h.n; h.n = nc; h.part = k + 1; capped = true; } } else if (t < tf) { tf = t; nf = nc; capped = true; }
    }
    h.a = min(side, capped ? gapCover(tf - t0, h.n, nf, rd, px) : 1.0); h.t = t0;
  } else {                                      // ball whose outline follows the lumps
    float re;
    ${uranium ? `if (ty == 4) re = ${g(U.radius)};
    else ` : ''}if (ty == 2) ${orange
    ? `re = ${g(O.radius)}*(1.0 - dd*dd*(${g(L.orange.lump)}*(noise3(cd*${g(O.dentScale)} + sd*83.0).x - 0.5) + ${g(O.flat)}*cd.z*cd.z))`
    : `re = 1.0 - ${g(L.bag.lump)}*mix(0.45, noise3(cd*${g(A.bag.puff)} + sd*83.0).x, dd*dd)`};
    else { float th = acos(clamp(cd.z, -1.0, 1.0))/${g(A.apple.dimpleWidth)}; re = ${g(A.apple.radius)}*(1.0 - ${g(A.apple.dimple)}*exp(-th*th)*dd*dd - 0.05*smoothstep(0.2, 1.0, -cd.z)); }
    h.a = (re - dd)/px + 0.5; float hw = sqrt(max(re*re - dd*dd, 0.0)); h.t = tb - hw; h.n = normalize(ro + rd*h.t);
    if (ty == 3) {
      if (fract(sd*57.3) < ${g(A.apple.bite)}) {              // carve a sphere out of it
        const vec3 B = ${g(A.apple.biteAt)}; const float RB = ${g(A.apple.biteSize)};
        vec3 m = ro - B; float mb = -dot(m, rd), md = RB*RB - dot(m, m) + mb*mb;
        if (md > 0.0 && distance(ro + rd*h.t, B) < RB) {
          float te = mb + sqrt(md);
          h.a = min(h.a, (tb + hw - te)/(px*3.0) + 0.5); h.t = te; h.n = (B - ro - rd*te)/RB; h.part = 1;
        }
      }
      const vec3 SA = ${g(A.apple.stalkFrom)}, SB = ${g(A.apple.stalkTo)} - SA;         // stalk: from SA along SB
      vec3 w = SA - ro; float bb = dot(SB, SB), bd = dot(SB, rd), s = clamp((dot(w, rd)*bd - dot(w, SB))/max(bb - bd*bd, 1e-4), 0.0, 1.0);
      vec3 sp = SA + SB*s; float ts = dot(sp - ro, rd); vec3 off = ro + rd*ts - sp; float ds = length(off), rs = ${g(A.apple.stalk)}*(0.8 + 0.5*s);
      float as = clamp((rs - ds)/px + 0.5, 0.0, 1.0);
      if (as > 0.0 && (h.a <= 0.5 || ts < h.t)) {
        h.a = max(as, clamp(h.a, 0.0, 1.0)); float k = sqrt(max(rs*rs - ds*ds, 0.0)); h.t = ts - k; h.n = normalize(off - rd*k + 1e-5); h.part = 2;
      }
    }
  }
  h.a = clamp(h.a, 0.0, 1.0);
  return h;
}
`;
  const VARY = q => `flat ${q} ivec2 vType; flat ${q} vec4 vI; flat ${q} vec4 vQ; ${q} vec3 vRay;\n`;

  const BAG = `                         // ── plastic bag
    c = sd < 0.5 ? ${g(L.bag.colors[0])} : (sd < 0.8 ? ${g(L.bag.colors[1])} : ${g(L.bag.colors[2])});
    const vec3 WF = ${g(A.bag.wrinkle)}; vec3 base = n;
    vec4 big = noise3(n*${g(A.bag.puff)} + sd*83.0), fine = noise3(n*WF + big.yzw*0.35 + sd*31.0);
    float x = 2.0*fine.x - 1.0, ridge = 1.0 - smoothstep(0.0, 0.35 + 4.0*px, abs(x)), f = seen(3.0, px);
    vec3 tilt = big.yzw*${g(A.bag.puffTilt)} + clamp(x*4.0, -1.0, 1.0)*fine.yzw*WF/WF.x*${g(A.bag.wrinkleTilt)}*f*mix(0.2, 1.0, ridge);   // tilt at the creases, calm between them
    n = normalize(n + tilt - n*dot(n, tilt));
    if (s1 < ${g(A.bag.logoShare)}) {
      const float LS = ${g(A.bag.logoSize)}; vec2 q = (base.xy + big.yz*0.025)/LS;                // a panel of three shop-name bars, one short
      float row = (q.y + 0.66)/0.44, bar = floor(row), end = bar < 0.5 ? 0.35 : 1.0, e = 0.06 + px/LS;
      float ink = (1.0 - smoothstep(0.30 - e, 0.30 + e, abs(row - bar - 0.5)))*(1.0 - smoothstep(end - e, end + e, abs(q.x)))*step(0.0, row)*step(row, 3.0);
      c = mix(c, ${g(A.bag.logo)}, ${g(A.bag.logoAmount)}*ink*step(0.0, base.z)*(0.55 + 0.45*fine.x));
    }
    c *= ${g(A.bag.body[0])} + ${g(A.bag.body[1])}*big.x + ${g(A.bag.body[2])}*ridge*f;
    wrap = ${g(A.bag.wrap)}; specK = ${g(A.bag.sun)}; specP = mix(12.0, ${g(A.bag.sunPower)}, f);
    float thin = 1.0 - max(dot(base, -rd), 0.0);
    glow = c*${g(A.bag.through)}*(0.15 + 0.85*thin*thin)*pow(max(dot(view, uSunDir), 0.0), 2.0);
`, ORANGE = `                         // ── rotten orange
    vec3 at = normalize(p), axis = normalize(vec3(fract(sd*vec2(61.7, 149.3)) - 0.5, fract(sd*223.1) - 0.5) + vec3(1e-4, 0.0, 0.0));
    vec4 soft = noise3(at*${g(O.rotScale)} + sd*47.0), fuzz = noise3(at*${g(O.mouldScale)} + sd*19.0);
    vec3 q = at*${g(O.pores)} + (soft.yzw + fuzz.yzw)*${g(O.poreWarp)} + sd*23.0, ia = floor(q + 0.5), ib = floor(q), a = q - ia, b = q - ib - 0.5;
    if (dot(b, b) < dot(a, a)) { a = b; ia = ib + 0.5; }                            // nearest point of a packed lattice, as in the foam; the peel cuts through it, so the pores vary in size
    a -= (vec3(h31(ia), h31(ia + 17.3), h31(ia + 41.9)) - 0.5)*${g(O.poreJitter)};
    float cap = dot(at, axis), x = cap + ${g(O.rotNoise)}*(soft.x - 0.5) + 0.12*(fuzz.x - 0.5) - ${g(O.rotFrom)};      // above 0: rotten
    float rot = smoothstep(-${g(O.rotEdge)}, ${g(O.rotEdge)}, x), halo = smoothstep(-${g(O.rotEdge)} - ${g(O.halo)}, ${g(O.rotEdge)}, x), f = seen(${g(O.pores * O.poreFade)}, px);
    c = ${g(L.orange.peel)}*${g(O.bright)}*(1.0 + ${g(O.mottle)}*(fuzz.x + soft.z*0.25 - 0.5));
    c = mix(c, ${g(L.orange.rot)}, ${g(O.haloDark)}*halo);
    c = mix(c, ${g(L.orange.rot)}*${g(O.rotBright)}*(1.0 - ${g(O.rotDark)}*smoothstep(0.0, 0.7, x)), rot);
    vec2 np = at.xy; float nd = length(np), top = step(0.0, at.z), navel = top*(1.0 - smoothstep(${g(O.navel)} - w, ${g(O.navel)} + w, nd*${g(O.radius)}));
    c = mix(c, ${g(L.orange.navel)}, navel);
    float mould = 0.0;
    if (rot > 0.0 && fract(sd*57.3) < ${g(O.mould)}) {
      float fluff = ${g(O.mouldFuzz)}*(noise3(at*${g(O.mouldFine)} + sd*31.0).x - 0.5)*seen(${g(O.mouldFine * 0.5)}, px);
      mould = ${g(O.mouldAmount)}*rot*smoothstep(-${g(O.mouldEdge)}, ${g(O.mouldEdge)}, cap + ${g(O.mouldNoise)}*(fuzz.x - 0.5) + fluff - ${g(O.mouldFrom)});
    }
    c = mix(c, ${g(L.orange.mould)}*${g(O.mouldBright)}, mould);
    float pit = (1.0 - smoothstep(${g(O.poreSize[0])}, ${g(O.poreSize[1])}, length(a)))*f*mix(1.0, ${g(O.rotPores)}, rot)*(1.0 - mould)*(1.0 - navel);
    c *= 1.0 - ${g(O.poreDark)}*pit;
    vec3 tilt = -a*${g(O.poreTilt)}*4.0*pit*(1.0 - pit);                                     // each pore is a dent: its walls lean towards its middle
    tilt += (axis + ${g(O.rotNoise * O.rotScale)}*soft.yzw)*(${g(O.sink)}*rot*(1.0 - rot)*4.0/${g(2 * O.rotEdge)});      // the peel steps down into the rot
    tilt -= vec3(np/max(nd, 1e-3), 0.0)*(${g(O.navelPit)}*top*smoothstep(0.0, 0.08, nd)*(1.0 - smoothstep(0.08, 0.30, nd)));
    n = normalize(n + tilt - n*dot(n, tilt));
    specK = ${g(L.orange.spec * O.sun)}*mix(1.0, ${g(O.rotGloss)}, rot)*(1.0 - mould)*(1.0 - 0.7*navel); specP = ${g(O.sunPower)};
`;

  const FOAM = `                                      // ── foam chunk
    c = ${g(L.foam.color)}*${g(A.foam.bright)};
    float worn = max(${g(A.foam.round)}, px);
    n = normalize(mix(n, h.n + h.n2, 0.5*(1.0 - smoothstep(0.0, worn, h.edge))));
    vec3 q = p*${g(A.foam.beads)} + sd*23.0 + 0.22*sin(p.yzx*7.0), a = q - floor(q + 0.5), b = q - floor(q) - 0.5;
    if (dot(b, b) < dot(a, a)) a = b;           // nearest bead of a packed lattice
    float f = seen(${g(A.foam.beads)}*1.4, px), gap = smoothstep(0.30, 0.56, length(a));
    n = normalize(n + a*${g(A.foam.beadTilt)}*2.0*f);
    c *= mix(1.0, ${g(A.foam.beadDark)}, mix(0.35, gap, f));
    glow = c*${g(A.foam.glow)}; wrap = 0.15;
  }
`, URANIUM = `                                      // ── uranium pellet: pressed facets over a light that sits inside
    vec3 at = normalize(p); float b0 = -9.0, b1 = -9.0; int cell = 0;
    for (int k = 0; k < ${CELLS}; k++) { float d = dot(at, CELL[k]); if (d > b0) { b1 = b0; b0 = d; cell = k; } else b1 = max(b1, d); }
    float wide = max(${g(U.seam)}, 1.5*px), seam = (1.0 - smoothstep(0.0, wide, b0 - b1))*${g(U.seam)}/wide;
    float own = fract(sin(float(cell)*12.9898 + sd*61.0)*43758.5) - 0.5;
    n = normalize(mix(at, CELL[cell], ${g(U.facet)}*(1.0 - seam)));
    c = ${g(L.uranium.body)}; specK = ${g(L.uranium.spec)}; specP = ${g(U.sunPower)};
    float deep = pow(max(dot(n, -rd), 0.0), ${g(U.corePower)});                      // looking at the middle, one looks through the most of it
    emit = mix(${g(L.uranium.edge)}*${g(L.uranium.edgeGain)}, ${g(L.uranium.core)}*${g(L.uranium.coreGain)}, deep);
    emit *= (1.0 + ${g(U.uneven)}*own)*(1.0 - ${g(U.seamLight)}*seam)*breathe(sd);
  }
`;
  // One pellet's brightness over time, about 1: shared by the pellet, its halo and its light on the floor.
  const BREATHE = `float breathe(float sd){ return 1.0 + ${g(U.breathe)}*sin(uTime*${g(U.rate)}*(1.0 + 0.3*fract(sd*91.7)) + sd*6.2832); }\n`;
  // The pulse's ring as it passes: light from the front, on the sides turned to it.
  const RING = `
  if (uPulse.w > 0.0) {
    vec2 away = wp.xy - uPulse.xy; float d = length(away), x = d - uPulse.z; vec3 to = vec3(-away/max(d, 1.0)*sign(x), 0.35);
    emit += (c + 0.04)*${g(look.pulse.litter)}*(${g(look.pulse.litterGain)}*uPulse.w*exp(-abs(x)/(x > 0.0 ? ${g(A.pulse.ahead)} : ${g(A.pulse.behind)}))*mix(max(dot(n, normalize(to)), 0.0), 1.0, ${g(A.pulse.wrap)}));
  }
  // The black hole: light from its rim on the sides turned to it, falling off towards its reach. What goes down it goes dark.
  if (uHoleOn > 0.0) {
    vec2 away = wp.xy - uHole.xy; float d = length(away), k = 1.0 - smoothstep(uHole.z, uHole.w, d);
    emit += (c + 0.04)*${g(look.hole.litter)}*(${g(look.hole.litterGain)}*uHoleOn*k*k*mix(max(dot(n, normalize(vec3(-away/max(d, 1.0), ${g(A.hole.lift)}))), 0.0), 1.0, ${g(A.hole.wrap)}));
  }
  float clear = dot(emit, vec3(1.0)) > 0.0 ? 1.0 - fogAmount(wp) : 0.0;
  float dim = vWet < 0.0 ? smoothstep(${g(-A.hole.dark)}, 0.0, wp.z) : 1.0;`;

  const prog = kit.program('litter', INPUT + TURN + VARY('out') + `
flat out float vSeed; flat out float vWet; flat out vec3 vEye; flat out vec3 vGround;
void main(){
  vI = vec4(seat(), aI.w); vQ = aQ; vType = ivec2(int(aS.x)); vSeed = fract(aS.x); vWet = aS.y;
  vec3 f = vI.xyz - uEye; float d = length(f); f /= d;
  float px = 2.0*d/(uP[1][1]*uResolution.y*aI.w);                                 // one pixel, in radii
  float k = (d/sqrt(max(d*d - aI.w*aI.w, 0.04*d*d)) + 0.04 + 1.5*px)*aI.w;        // exactly covers the sphere in perspective
  vec3 r = normalize(uCamRight - f*dot(f, uCamRight)), u = cross(r, f);
  vRay = f*d + (r*aPos.x + u*aPos.y)*k;
  vEye = unturn(aQ, -f*d)/aI.w;
  vGround = mix(${g(avg(look.ground.dirt))}, ${g(avg(look.ground.grass))}, lushAt());
  gl_Position = uVP*vec4(uEye + vRay*(max(d - ${g(A.cull.front)}*aI.w, ${g(2 * look.camera.near)})/d), 1.0);     // the same rays, met in front of the piece
}`, SHAPE + VARY('in') + `
flat in float vSeed; flat in float vWet; flat in vec3 vEye; flat in vec3 vGround; out vec4 o;
${conservative ? 'layout (depth_greater) out float gl_FragDepth;      // never nearer than the quad\n' : ''}${uranium ? BREATHE + 'uniform vec4 uPulse;                             // where it went off; how far the ring is; its strength\nuniform vec4 uHole; uniform float uHoleOn;       // the black hole: where it lies; its radius now; how far its light reaches; its strength\n' : ''}float seen(float freq, float px){ return 1.0 - smoothstep(${g(A.detail[0])}, ${g(A.detail[1])}, freq*px); }  // detail finer than the pixels fades out
void main(){
  int ty = vType.x; float sd = vSeed, r = vI.w;
  vec3 view = normalize(vRay), rd = unturn(vQ, view);
  float px = 2.0*length(vI.xyz - uEye)/(uP[1][1]*uResolution.y*r);
  Hit h = solve(ty, sd, vEye, rd, px);
  if (h.a <= (MSAA == 1 ? 0.02 : 0.5)) discard;
  vec3 p = vEye + rd*h.t, n = h.n, c, glow = vec3(0.0);
  float wrap = 0.0, specK = 0.0, specP = 1.0, mirror = 0.0, s1 = fract(sd*57.31), s2 = fract(sd*113.7), w = max(px, 0.012);
  vec3 tint = vec3(1.0);${uranium ? ' vec3 emit = vec3(0.0);' : ''}

  if (ty == 0) {                                // ── paper wad
    c = ${g(L.paper.color)}*mix(${g(L.paper.shade[0])}, ${g(L.paper.shade[1])}, s2);
    c *= ${g(A.paper.bright)}; float valley = 0.0, b0 = -9.0, b1 = -9.0; int cell = 0;
    vec3 at = p + 0.10*sin(p.yzx*5.0 + sd*40.0);
    for (int k = 0; k < ${CELLS}; k++) { float d = dot(at, CELL[k]); if (d > b0) { b1 = b0; b0 = d; cell = k; } else b1 = max(b1, d); }
    vec3 lean = fract(sin(vec3(12.9, 78.2, 37.7)*(float(cell) + 1.0) + sd*61.0)*43758.5) - 0.5; float open0 = smoothstep(0.0, w*2.0, b0 - b1);
    n += lean*${g(A.paper.crumple)}*mix(0.3, 1.0, open0); valley = 1.0 - open0; c *= 1.0 - ${g(A.paper.hollow)}*(1.0 - smoothstep(0.0, 0.14, b0 - b1));      // a patchwork of small crushed facets
    for (int k = 0; k < ${FOLDS}; k++) {        // each plane creases the surface once: flat, crisp little facets
      float x = dot(p, FOLD[k]) - (fract(sd*(float(k)*17.3 + 5.1)) - 0.5)*1.1, side = clamp(x/w, -1.0, 1.0);
      n += FOLD[k]*side*${g(A.paper.fold)}*(k % 2 == 0 ? 1.0 : -1.0);
      valley = max(valley, (k % 2 == 0 ? 0.35 : 1.0)*(1.0 - smoothstep(0.0, w*2.2, abs(x))));
    }
    vec3 pn = h.part == 1 ? h.n2 : h.n, u = normalize(cross(pn, vec3(0.31, 0.77, 0.55) + pn.yzx*0.7)), v = cross(pn, u);   // print direction changes at every big crease
    vec2 q = vec2(dot(p, u), dot(p, v));
    if (s1 < ${g(A.paper.ruled)}) {
      float x = abs(fract(q.y*${g(A.paper.ruledLines)}) - 0.5)/${g(A.paper.ruledLines)};
      c = mix(c, ${g(A.paper.ink)}, ${g(A.paper.ruledAmount)}*(1.0 - smoothstep(0.012, 0.012 + 1.5*px, x))*seen(${g(A.paper.ruledLines)}, px));
    } else if (s1 < ${g(A.paper.ruled + A.paper.newsShare)}) {
      float row = q.y*${g(A.paper.newsRows)}, f = seen(${g(A.paper.newsRows)}*1.5, px);
      float ink = smoothstep(0.30, 0.42, vnoise(vec2(q.x*22.0, floor(row)*7.7 + sd*50.0)))*smoothstep(0.36, 0.22, abs(fract(row) - 0.5));
      c = mix(c, ${g(A.paper.news)}, ${g(A.paper.newsAmount)}*mix(0.35, ink, f));
    }
    c *= 1.0 - ${g(A.paper.valley)}*valley;
    c *= 1.0 + ${g(A.paper.crease)}*(1.0 - smoothstep(0.0, w*2.5, h.edge));
    glow = c*${g(A.paper.glow)};
  } else if (ty == 1) {                         // ── crushed can
    const vec3 S = ${g(A.can.size)};
    vec3 metal = ${g(L.can.metal)}, paint = sd < 0.33 ? ${g(L.can.paint[0])} : (sd < 0.66 ? ${g(L.can.paint[1])} : ${g(L.can.paint[2])});
    c = metal; mirror = ${g(A.can.reflect)}; tint = metal;
    if (h.part == 0) {
      vec4 d = noise3(vec3(p.xy/S.xy, p.z)*${g(A.can.dentScale)} + sd*71.0);
      n += ${g(A.can.dentTilt)}*(d.yzw - n*dot(n, d.yzw))*smoothstep(0.35, 0.6, d.x);
      float az = abs(p.z), lab = 1.0 - smoothstep(${g(A.can.label)} - w*0.5, ${g(A.can.label)} + w*0.5, az);
      float sw = p.z - ${g(A.can.swoosh)}*sin(atan(p.y/S.y, p.x/S.x) + s1*6.28);
      float st = 1.0 - smoothstep(${g(A.can.stripeWidth)}*0.5 - w*0.5, ${g(A.can.stripeWidth)}*0.5 + w*0.5, abs(sw));
      c = mix(metal, mix(paint*${g(A.can.bright)}, ${g(A.can.stripe)}, st), lab);
      mirror = mix(mirror, ${g(A.can.reflectPaint)}, lab); tint = mix(metal, vec3(1.0), lab);
      n = mix(n, vec3(0.0, 0.0, sign(p.z)), 0.55*smoothstep(S.z - 0.16, S.z, az));      // neck
    } else {
      vec2 q = p.xy/S.xy; float rr = length(q), lip = smoothstep(${g(A.can.lid[0])}, ${g(A.can.lid[0])} + 0.06, rr);
      n = normalize(n + vec3(q/max(rr, 1e-3), 0.0)*lip*(rr > ${g(A.can.lid[1])} ? 0.9 : -0.8));       // raised rim round a sunken lid
      c *= mix(${g(A.can.lidShade)}, 1.0, lip);
      if (h.part == 1) {                        // pull tab and mouth
        float mouth = length((p.xy - ${g(A.can.mouth)})*vec2(1.0, 1.15)) - ${g(A.can.mouthSize)}, tab = length((p.xy - ${g(A.can.tab)})*vec2(0.62, 1.0)) - ${g(A.can.tabSize)};
        float ring = abs(tab) - ${g(A.can.tabWire)}, dark = 1.0 - smoothstep(-0.5*w, 0.5*w, min(mouth, tab + 0.05));
        c = mix(c, ${g(A.can.dark)}, dark); mirror *= 1.0 - 0.9*dark;
        c = mix(c, metal*1.15, 1.0 - smoothstep(-0.5*w, 0.5*w, ring));
      } else n = normalize(n - vec3(q, 0.0)*0.7*(1.0 - lip));                            // domed base
    }
    specK = ${g(A.can.sun)}; specP = ${g(A.can.sunPower)};
  } else if (ty == 2) {${orange ? ORANGE : BAG}  } else if (ty == 3) {                         // ── rotten apple
    if (h.part == 2) c = ${g(L.apple.stem)}*${g(A.apple.stalkGain)};
    else {
      vec3 skin = ${g(L.apple.skin)}*${g(A.apple.bright)}, rot = ${g(L.apple.rot)}*${g(A.apple.bright)};
      vec3 at = normalize(p); float th = acos(clamp(at.z, -1.0, 1.0));
      vec4 soft = noise3(at*1.9 + sd*47.0), spots = noise3(at*4.2 + sd*19.0);
      float streak = vnoise(vec2(atan(at.y, at.x)*7.0, th*1.3 + sd*30.0));
      c = mix(skin, ${g(A.apple.blush)}, ${g(A.apple.blushAmount)}*(1.0 - smoothstep(0.25, 1.35, th))*(0.35 + 0.65*streak));
      float bruise = smoothstep(${g(A.apple.bruise[0])}, ${g(A.apple.bruise[1])}, soft.x + 0.12*(spots.x - 0.5)); c = mix(c, rot, 0.85*bruise);
      c = mix(c, ${g(A.apple.spot)}, 0.9*smoothstep(${g(A.apple.spots[0])}, ${g(A.apple.spots[1])}, spots.x));
      specK = ${g(A.apple.sun)}*(1.0 - 0.7*bruise); specP = ${g(A.apple.sunPower)};
      if (h.part == 1) {
        float e = smoothstep(0.66, ${g(A.apple.radius)} - 0.02, length(p));
        c = mix(${g(A.apple.flesh)}, ${g(A.apple.fleshEdge)}, clamp(e*e*1.1 + 0.35*spots.x*soft.x, 0.0, 1.0));
        n = normalize(n + 0.22*(spots.yzw - n*dot(n, spots.yzw))*seen(3.0, px)); specK *= 0.4;
      } else {                                  // the hollow round the stem
        float k = th/${g(A.apple.dimpleWidth)}, slope = ${g(A.apple.dimple)}*2.0*k/${g(A.apple.dimpleWidth)}*exp(-k*k);
        n = normalize(n - slope*(at*at.z - vec3(0.0, 0.0, 1.0))/max(sin(th), 0.05)); c *= 1.0 - 0.45*exp(-k*k*2.5);
      }
    }
  } else {${uranium ? URANIUM : FOAM}
  // ── light, in world space
  n = normalize(turn(vQ, n)); vec3 rel = turn(vQ, p), wp = vI.xyz + rel*r, ball = normalize(rel);
  float sh = sunShadow(wp + uSunDir*max(${g(A.light.selfPush)} - dot(rel, uSunDir), 0.0)*r, ball);
  float nl = max((dot(n, uSunDir) + wrap)/(1.0 + wrap), 0.0), up = n.z*0.5 + 0.5, facing = max(dot(n, -view), 0.0);
  float low = vWet < 0.0 ? 0.0 : (1.0 - smoothstep(0.0, 1.3, wp.z/r))*(1.0 - up);
  float open = 1.0 - ${g(A.light.groundDark)}*low;                                 // sky and bounce blocked near the contact point
  vec3 bounce = vGround*(uSunColor*(uSunDir.z*sh) + uSkyAmbient)*((1.0 - up)*${g(A.light.bounce)}*(vWet < 0.0 ? 0.0 : 1.0));
  vec3 amb = (hemisphere(n)*${pick(['paper', 'can', 'bag', 'apple', 'foam'].map((k, i) => (i === 2 && orange ? L.orange.ambient * O.ambient : i === 4 && uranium ? L.uranium.ambient : L[k].ambient * A.light.ambient[i])))} + bounce)*open;
  float fres = pow(1.0 - facing, ${g(A.light.rimPower)});
  vec3 col = c*(uSunColor*(nl*sh) + amb)*(1.0 - (1.0 - ${g(A.can.diffuse)})*mirror) + glow*(uSunColor*sh + uSkyAmbient);
  col += uSkyAmbient*(${g(A.light.rim)}*fres*up*up*open);
  vec3 half0 = normalize(uSunDir - view); float nh = max(dot(n, half0), 0.0), lit0 = sh*smoothstep(0.0, 0.15, dot(n, uSunDir));
  float blur = 1.0/(1.0 + 0.8*px*px*specP);                                        // far away, spread the glint instead of letting it sparkle
  col += uSunColor*(specK*blur*pow(nh, max(specP*blur, 8.0))*lit0);
  if (mirror > 0.0) {
    vec3 R = reflect(view, n);
    vec3 sky = mix(uFogColor, uZenith, smoothstep(0.0, 0.75, R.z)), land = mix(vec3(dot(vGround, vec3(0.2126, 0.7152, 0.0722))), vGround, ${g(A.can.groundTint)})*(uSunColor*(uSunDir.z*sh) + uSkyAmbient)*${g(A.can.landGain)};
    sky = mix(vec3(dot(sky, vec3(0.2126, 0.7152, 0.0722)))*${g(A.can.skyGain)}, sky, ${g(A.can.skyTint)});
    vec3 env = mix(land*open, sky, smoothstep(-0.10, 0.10, R.z))*(1.0 - ${g(A.can.treeline)}*exp(-pow(R.z*7.0, 2.0)));      // dark treeline on the horizon
    col += env*tint*(mirror + (1.0 - mirror)*fres);
    col += uSunColor*tint*(${g(A.can.broad)}*pow(nh, ${g(A.can.broadPower)})*lit0);
  }
  if (vWet > 0.0) {
    float z = wp.z/r;
    col *= 1.0 - ${g(A.puddle.dark)}*vWet*(1.0 - smoothstep(${g(A.puddle.height)} - 0.15, ${g(A.puddle.height)}, z));
    float lw = max(${g(A.puddle.lineWidth)}, 2.5*px);                             // at least a couple of pixels, fainter as it widens
    col += (uSkyAmbient + uSunColor*0.35*sh)*(${g(A.puddle.line)}*${g(A.puddle.lineWidth)}/lw*vWet*(1.0 - smoothstep(lw*0.5, lw, abs(z))));
  }
  vec4 clip = uVP*vec4(wp, 1.0); gl_FragDepth = ${conservative ? 'max(clamp(clip.z/clip.w*0.5 + 0.5, 0.0, 1.0), gl_FragCoord.z)' : 'clamp(clip.z/clip.w*0.5 + 0.5, 0.0, 1.0)'};${uranium ? RING : ''}
  o = vec4(${uranium ? '(applyFog(col, wp) + emit*clear)*dim' : 'applyFog(col, wp)'}, h.a);
}`, { extensions: conservative ? ['GL_EXT_conservative_depth'] : [] });

  // ── blockers (the top of this file). For each type an ellipsoid, as three half-axes in the piece's own frame, that is inside the shape
  // whatever its seed and however it lies, and the pixels each half-axis gives up so that the blocker stays clear of the outline. These
  // follow `solve`: whoever changes a shape there changes its line here.
  //   A pixel shows the whole of a piece (coverage 1, so that it covers every sample a blocker has written) where its ray passes half a
  // pixel or more inside the outline: `solve` gives every shape's coverage as that distance plus a half (for flat faces too: the way
  // through a rounded shape shrinks towards its outline no faster than gapCover's straight line). A pixel's ray is at most 0.71 pixels
  // from any of its samples: 1.21 pixels in all, which is what ART.block.edge has to exceed. The same distance keeps the blocker behind
  // the depth the pixel writes.
  const K = A.block, AP = A.apple, CS = A.can.size;
  const least = f => { let lo = 0, hi = 1; for (let i = 0; i < 40; i++) { const q = (lo + hi) / 2; if (f(q) >= q) lo = q; else hi = q; } return lo; };   // f(q): the smallest outline a ray can meet that passes within q of the centre. The largest q that is no larger than it
  const ball = r => ({ axes: [r - K.slack, r - K.slack, r - K.slack], lose: K.edge });
  // An ellipsoid with every half-axis shortened by m is not m inside the first one all round, only this share of it (the least, over all
  // directions, of the difference between the two widths; taken at the most a blocker is ever shortened by, where it is smallest): so
  // each half-axis gives up that much more.
  const ellipsoid = axes => {
    const q = axes.map(x => x - K.slack), m = 0.65 * Math.min(...q), wide = (h, v) => Math.hypot(h[0] * v[0], h[1] * v[1], h[2] * v[2]); let share = 1;
    for (let i = 0; i <= 48; i++) for (let j = 0; j <= 48; j++) { const a = i / 48 * Math.PI / 2, b = j / 48 * Math.PI / 2, v = [Math.sin(a) * Math.cos(b), Math.sin(a) * Math.sin(b), Math.cos(a)]; share = Math.min(share, (wide(q, v) - wide(q.map(x => x - m), v)) / m); }
    return { axes: q, lose: K.edge / share };
  };
  const appleBody = least(q => {               // the hollow round the stem is the deepest place
    let m = 1;
    for (let i = 0; i <= 2000; i++) { const z = i / 1000 - 1, th = Math.acos(z) / AP.dimpleWidth, t = Math.min(1, Math.max(0, (-z - 0.2) / 0.8)); m = Math.min(m, AP.radius * (1 - AP.dimple * Math.exp(-th * th) * q * q - 0.05 * t * t * (3 - 2 * t))); }
    return m;
  });
  const biteFar = Math.hypot(...AP.biteAt), shift = Math.max(0, (appleBody - biteFar + AP.biteSize) / 2);     // a bitten apple: the largest ball inside the body that the bite does not reach has its centre this far from the apple's, away from the bite
  // The can: its wall is never dented deeper than `dent`, and its slanted ends never lean more than `tilt` either way: the ellipsoid touches the
  // most dented wall all round its middle and reaches as far along the can as the most slanted end allows.
  const canX = CS[0] * (1 - A.can.dent), canY = CS[1] * (1 - A.can.dent), canZ = Math.sqrt(Math.max(CS[2] * CS[2] - A.can.tilt * A.can.tilt * (canX * canX + canY * canY), 0));
  const sets = [
    ball(A.paper.planes[0]),                   // inside the nearest a facet can be
    ellipsoid([canX, canY, canZ]),
    ball(orange ? least(q => O.radius * (1 - q * q * (L.orange.lump / 2 + O.flat))) : least(q => 1 - L.bag.lump * (0.45 + 0.55 * q * q))),
    ball(appleBody),
    ball(uranium ? U.radius : A.foam.planes[0]),
  ], bitten = ball(appleBody - shift);
  const block = conservative && blockers ? kit.program('litter blocker', INPUT + TURN + `
void main(){
  int ty = int(aS.x); vec3 at = vec3(0.0), ax = ${pick(sets.map(e => e.axes))}; float lose = ${pick(sets.map(e => e.lose))};
  if (ty == 3 && fract(fract(aS.x)*57.3) < ${g(AP.bite + 0.001)}) { ax = ${g(bitten.axes)}; at = ${g(AP.biteAt.map(x => -x / biteFar * shift))}; }   // rather one apple too many taken for bitten than one too few
  vec3 mid = seat(); float r = aI.w, d = length(mid - uEye), px = 2.0*d/(uP[1][1]*uResolution.y*r);       // px: one pixel in radii, as the pieces' own shader has it
  ax -= lose*px;
  // Seen from the eye, an ellipsoid's outline is a ring round its middle, across g: the line of sight as the ellipsoid, made a ball, would
  // see it. The base of the cone is that ring, and its point (aPos 0, 0) is where the ellipsoid comes nearest the eye.
  vec3 c = mid + turn(aQ, at)*r, g = normalize(unturn(aQ, c - uEye)/max(ax, 1e-3));
  vec3 e1 = normalize(cross(g, abs(g.z) < 0.9 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0))), e2 = cross(g, e1);
  // None for a piece that would get one under a pixel wide, nor for one so near that its quad is held at the near plane, where its depth is the quad's and no longer its own.
  gl_Position = min(ax.x, min(ax.y, ax.z)) > px && d - ${g(A.cull.front)}*r > ${g(2 * look.camera.near)} ? uVP*vec4(c + turn(aQ, ax*(e1*aPos.x + e2*aPos.y - g*(1.0 - dot(aPos, aPos))))*r, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`, `out vec4 o; void main(){ o = vec4(${blockers === 'show' ? '60.0' : '0.0'}, 0.0, 0.0, 1.0); }`) : null;

  const depth = kit.program('litter shadow', INPUT + TURN + VARY('out') + `
flat out float vSeed;
void main(){
  vI = vec4(seat(), aI.w); vQ = aQ; vType = ivec2(int(aS.x)); vSeed = fract(aS.x);
  vec3 r = normalize(cross(vec3(0.0, 1.0, 0.0), uSunDir)), u = cross(uSunDir, r), at = r*aPos.x + u*aPos.y;
  vRay = unturn(aQ, at + uSunDir*4.0);
  gl_Position = uSunVP*vec4(vI.xyz + at*aI.w, 1.0);
}`, SHAPE + VARY('in') + `
flat in float vSeed;
void main(){ if (solve(vType.x, vSeed, vRay, unturn(vQ, -uSunDir), 0.02).a < 0.5) discard; }`);

  const contact = kit.program('litter contact shadow', INPUT + `
out vec2 vP; out vec3 vW; flat out float vK; flat out vec4 vPool; flat out float vClear;   // vPool: wet, ripples, radius at the waterline, radii to the shore
void main(){
  float wet = max(aS.y, 0.0), z = clamp(aI.z/aI.w, 0.0, 0.95);
  vPool = vec4(wet, aM.x*wet, sqrt(1.0 - z*z), aM.y/aI.w);
  vClear = wet > 0.0 ? smoothstep(${g(A.water.clear[0])}, ${g(A.water.clear[1])}, mix(uProg, lushAt(), ${g(A.water.local)})) : 0.0;
  vP = aPos*(vPool.y*vClear > 0.01 ? ${g(A.water.reach)} : ${g(A.contact.radius)}); vW = vec3(aI.xy + vP*aI.w, ${g(A.contact.z)}); vK = 1.0 - 0.7*max(aS.y, 0.0);
  gl_Position = uVP*vec4(vW, 1.0);
}`, `
in vec2 vP; in vec3 vW; flat in float vK; flat in vec4 vPool; flat in float vClear; uniform vec3 uPit; out vec4 o;
void main(){
  float d2 = dot(vP, vP), edge = 1.0 - sqrt(d2)/${g(A.contact.radius)};
  if ((edge <= 0.0 && vPool.y <= 0.0) || distance(vW.xy, uPit.xy) < uPit.z) discard;
  float a = pow(1.0 + d2, -1.5*${g(A.contact.sharpness)})*smoothstep(0.0, 0.5, edge)*${g(A.contact.strength)}*vK, lightA = 0.0;   // how much sky a ball resting here blocks
  if (vPool.x > 0.0) {                          // standing in a puddle
    float d = sqrt(d2), out0 = max(d - vPool.z, 0.0), ring = mix(${g(A.water.mud)}*exp(-out0/${g(A.water.mudWidth)}), ${g(A.water.dark)}*exp(-out0/${g(A.water.width)}), vClear);
    a = 1.0 - (1.0 - a)*(1.0 - ring*vPool.x*smoothstep(0.0, ${g(A.water.rim)}, edge));
    float end = min(${g(A.water.reach)}, vPool.w), amp = vPool.y*vClear*exp(-out0/${g(A.water.fade)})*(1.0 - smoothstep(${g(A.water.stop[0])}, ${g(A.water.stop[1])}, d/end));
    float s = sin(6.2832*(out0*${g(A.water.waves)} - uTime*${g(A.water.speed * A.water.waves)}));
    a = 1.0 - (1.0 - a)*(1.0 - amp*${g(A.water.shade)}*max(-s, 0.0)); lightA = amp*${g(A.water.light)}*max(s, 0.0)*max(s, 0.0);
  }
  float all = 1.0 - (1.0 - a)*(1.0 - lightA);   // the lit side of a ripple over the dark
  o = vec4((uSkyAmbient*${g(A.water.sky)} + uSunColor*${g(A.water.sun)})*(lightA/max(all, 1e-3)), all*(1.0 - fogAmount(vW)));
}`);

  // Uranium's light in the air round it and on the floor: added to the picture, so premultiplied with nothing covered.
  const LIGHTS = `
layout(location=0) in vec2 aPos;
layout(location=1) in vec4 aI;                  // centre, radius
layout(location=2) in vec2 aS;                  // seed; 1 on the floor, 0 falling
${BREATHE}out vec2 vP; out vec3 vW; flat out vec3 vK;`;
  const halo = uranium && kit.program('uranium halo', `${LIGHTS}
float fogAmountAt(vec3 wp){ vec2 h = hazeTo(wp); return 1.0 - exp(-(length(wp - uEye)*uFogDensity + h.x*h.y*${g(look.airMap.density)})); }      // as in the shared fog, which only the fragment stage has
void main(){
  vec3 to = uEye - aI.xyz; float d = length(to); to /= d; float lift = min(${g(U.halo.lift)}*aI.w, d*0.5);
  vP = aPos*${g(U.halo.size)}; vW = aI.xyz + to*lift + (uCamRight*vP.x + uCamUp*vP.y)*(aI.w*(1.0 - lift/d));      // nearer the eye, so smaller by as much
  vK = vec3(breathe(aS.x)*(1.0 - fogAmountAt(aI.xyz)), aI.w, aS.y); gl_Position = uVP*vec4(vW, 1.0);
}`, `
in vec2 vP; in vec3 vW; flat in vec3 vK; out vec4 o;
void main(){
  float d = length(vP), x = max(1.0 - max(d - 1.0, 0.0)/${g(U.halo.size - 1)}, 0.0);          // 1 at the pellet's outline … 0 at the reach
  float a = pow(x, ${g(U.halo.power)})*mix(${g(U.halo.inside)}, 1.0, smoothstep(0.55, 1.0, d))*mix(1.0, smoothstep(0.0, ${g(U.halo.floor)}*vK.y, vW.z), vK.z);
  if (a <= 0.0) discard;
  o = vec4(${g(L.uranium.halo)}*(${g(L.uranium.haloGain)}*a*vK.x), 0.0);
}`), glow = uranium && kit.program('uranium light on the floor', `${LIGHTS}
void main(){ vP = aPos*${g(U.pool.size)}; vW = vec3(aI.xy + vP*aI.w, ${g(U.pool.z)}); vK = vec3(breathe(aS.x)*aS.y, 0.0, 0.0); gl_Position = uVP*vec4(vW, 1.0); }`, `
in vec2 vP; in vec3 vW; flat in vec3 vK; out vec4 o;
void main(){
  float d2 = dot(vP, vP), a = pow(1.0 + d2, -${g(U.pool.sharp)})*smoothstep(1.0, 0.5, sqrt(d2)/${g(U.pool.size)});
  if (a*vK.x <= 0.0) discard;
  o = vec4(${g(L.uranium.pool)}*(${g(L.uranium.poolGain)}*a*vK.x*(1.0 - fogAmount(vW))), 0.0);
}`);
  return { prog, depth, contact, halo, glow, block };
}

export function createLitter({ gl, look, layout, kit }) {
  const L = look.litter, A = ART, conservative = !!gl.getExtension('EXT_conservative_depth');
  const asked = new URLSearchParams(globalThis.location ? location.search : '').get('blockers'), blockers = asked === '0' ? false : asked === 'show' ? 'show' : true;
  let prog = null, depth = null, contact = null, halo = null, glow = null, block = null, fan = null, orange = false, uranium = false;      // built at the first update, once the view tells what types 2 and 4 are

  // ── orientation: a quaternion x, y, z, w in Q. These functions work on Q in place, so nothing is allocated per frame.
  const Q = new Float64Array(4);
  function start(seed) {                       // a random but repeatable first pose (Shoemake)
    const a = frac(seed * 131.7), b = frac(seed * 71.3) * 6.28319, c = frac(seed * 293.1) * 6.28319, s = Math.sqrt(1 - a), t = Math.sqrt(a);
    Q[0] = s * Math.sin(b); Q[1] = s * Math.cos(b); Q[2] = t * Math.sin(c); Q[3] = t * Math.cos(c);
  }
  function spin(ax, ay, angle) {               // turn Q about a horizontal world axis (unit ax, ay)
    const s = Math.sin(angle / 2), w = Math.cos(angle / 2), x = ax * s, y = ay * s, a = Q[0], b = Q[1], c = Q[2], d = Q[3];
    const q0 = w * a + x * d + y * c, q1 = w * b + y * d - x * c, q2 = w * c + x * b - y * a, q3 = w * d - x * a - y * b;
    const l = 1 / Math.sqrt(q0 * q0 + q1 * q1 + q2 * q2 + q3 * q3); Q[0] = q0 * l; Q[1] = q1 * l; Q[2] = q2 * l; Q[3] = q3 * l;
  }
  // How far the shape reaches below its centre, so that it touches the ground whichever way up it is.
  function reach(type, seed) {
    const a = Q[0], b = Q[1], c = Q[2], d = Q[3], x = -2 * (a * c - d * b), y = -2 * (b * c + d * a), z = -(1 - 2 * (a * a + b * b));    // world down, in the piece's frame
    if (type === 1) { const S = A.can.size, u = x * S[0], v = y * S[1]; return Math.abs(z) * S[2] + Math.sqrt(u * u + v * v); }
    if (type === 2) return orange ? A.orange.radius * (1 - A.orange.flat * z * z) : 1 - L.bag.lump * 0.45;
    if (type === 3) return A.apple.radius;
    if (type === 4 && uranium) return A.uranium.radius;
    const P = type === 0 ? A.paper.planes : A.foam.planes, lo = P[0], hi = P[1]; let m = 1;
    for (let k = 0; k < PLANES; k++) {
      const f = FACE[k], e = f[0] * x + f[1] * y + f[2] * z;
      if (e > 0.05) m = Math.min(m, (lo + (hi - lo) * frac(seed * (k * 7.31 + 13.7) + k * 0.618)) / e);
    }
    return (m + 1) / 2;                        // between the facet below and the nearest corner
  }

  // puddleField, sampled once into a grid: the exact formula is too slow for thousands of moving pieces
  const PC = A.puddle.cell, PW = Math.ceil(layout.world.W / PC) + 2, PH = Math.ceil(layout.world.H / PC) + 2, pool = new Float32Array(PW * PH), shore = new Float32Array(PW * PH);
  for (let j = 0; j < PH; j++) for (let i = 0; i < PW; i++) pool[j * PW + i] = layout.puddleField(i * PC, j * PC);
  for (let j = 0; j < PH; j++) for (let i = 0; i < PW; i++) if (pool[j * PW + i] > 0) {      // about how many cm of water lie round this spot
    let near = 1e9, cm = 0; for (const p of layout.puddles) { const d = Math.hypot((i * PC - p.x) / p.rx, (j * PC - p.y) / p.ry); if (d < near) { near = d; cm = Math.min(p.rx, p.ry); } } shore[j * PW + i] = pool[j * PW + i] * cm;
  }
  const roomAt = (x, y) => shore[Math.min(PH - 1, Math.max(0, Math.round(y / PC))) * PW + Math.min(PW - 1, Math.max(0, Math.round(x / PC)))];
  function wetness(x, y) {
    const u = Math.min(PW - 1.001, Math.max(0, x / PC)), v = Math.min(PH - 1.001, Math.max(0, y / PC)), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * PW + i;
    const f = (pool[k] * (1 - a) + pool[k + 1] * a) * (1 - b) + (pool[k + PW] * (1 - a) + pool[k + PW + 1] * a) * b;
    return Math.min(1, Math.max(0, f / A.puddle.edge));
  }

  // ── instances: x, y, z, radius, type + seed, puddle depth (-1 falling), quaternion, stir, cm to the shore. `was` is the same table one frame ago.
  // Both are in the game's order. What is drawn is `near`: the resting pieces nearest the eye first, then the falling ones as they come.
  const STRIDE = 12, SCANS = 64, tex = gl.createTexture();       // SCANS: full searches allowed per frame (a new game changes every piece at once)
  let now = null, was = null, near = null, count = 0, resting = 0, buf = null, mesh = null, GW = 0, GH = 0, pit = null, pitR = 0;
  const STEPS = A.cull.buckets, slot = new Uint32Array(STEPS + 1); let step = null;      // step: which step of distance each piece is in
  function nearestFirst(n, ex, ey) {
    slot.fill(0);
    for (let i = 0, o = 0; i < n; i++, o += STRIDE) { const dx = now[o] - ex, dy = now[o + 1] - ey, k = Math.min(STEPS - 1, Math.sqrt(dx * dx + dy * dy) / A.cull.step | 0); step[i] = k; slot[k + 1]++; }
    for (let k = 0; k < STEPS; k++) slot[k + 1] += slot[k];                             // where each step's pieces begin
    for (let i = 0, o = 0; i < n; i++, o += STRIDE) { const to = slot[step[i]]++ * STRIDE; for (let j = 0; j < STRIDE; j++) near[to + j] = now[o + j]; }
  }
  function build(v) {
    orange = v.types[2].name === 'rotten orange'; uranium = !!v.types[4].rare; ({ prog, depth, contact, halo, glow, block } = createPrograms({ look, kit }, orange, uranium, conservative, blockers));
    const max = v.X.length + v.FX.length;
    now = new Float32Array(max * STRIDE); was = new Float32Array(max * STRIDE); near = new Float32Array(max * STRIDE); step = new Uint16Array(max); buf = kit.buffer(now, gl.DYNAMIC_DRAW);
    const at = (loc, size, offset) => ({ loc, size, buffer: buf, stride: STRIDE, offset, divisor: 1 });
    mesh = kit.mesh({ mode: gl.TRIANGLE_STRIP, count: 4, attributes: [{ loc: 0, size: 2, data: kit.QUAD }, at(1, 4, 0), at(2, 2, 4), at(3, 4, 6), at(4, 2, 10)] });
    if (block) {                               // a blocker: the point, then the corners of the base, the first of them again to close it
      const n = A.block.sides, xy = [0, 0]; for (let k = 0; k <= n; k++) xy.push(Math.cos(k % n * 2 * Math.PI / n), Math.sin(k % n * 2 * Math.PI / n));
      fan = kit.mesh({ mode: gl.TRIANGLE_FAN, count: n + 2, attributes: [{ loc: 0, size: 2, data: new Float32Array(xy) }, at(1, 4, 0), at(2, 2, 4), at(3, 4, 6)] });
    }
    if (uranium) {
      gems = new Float32Array(max * GEM); gemBuf = kit.buffer(gems, gl.DYNAMIC_DRAW);
      const gem = (loc, size, offset) => ({ loc, size, buffer: gemBuf, stride: GEM, offset, divisor: 1 });
      gemMesh = kit.mesh({ mode: gl.TRIANGLE_STRIP, count: 4, attributes: [{ loc: 0, size: 2, data: kit.QUAD }, gem(1, 4, 0), gem(2, 2, 4)] });
    }
    GW = v.GW; GH = v.GH;
    gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, GW, GH);
    for (const [k, x] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, x);
  }
  // ── the uranium among them, for its halo and floor light: x, y, z, radius, seed, 1 on the floor or 0 falling. And the pulse's ring.
  const GEM = 6; let gems = null, gemBuf = null, gemMesh = null, gemCount = 0; const ring = new Float32Array(4), well = new Float32Array(4); let wellOn = 0;
  function shine(v) {
    let n = 0;
    for (let i = 0, o = 0; i < count; i++, o += STRIDE) if (now[o + 4] >= 4 && now[o + 4] < 5) {
      const k = n++ * GEM; for (let j = 0; j < 4; j++) gems[k + j] = now[o + j]; gems[k + 4] = now[o + 4] - 4; gems[k + 5] = now[o + 5] < 0 ? 0 : 1;
    }
    gemCount = n; if (n) { gl.bindBuffer(gl.ARRAY_BUFFER, gemBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, gems, 0, n * GEM); }
    const p = v.pulse, left = p && p.count > 0 ? 1 - Math.max(0, p.age - p.wave) / look.pulse.fade : 0;
    ring[3] = left > 0 ? left * left : 0; if (left > 0) { ring[0] = p.x; ring[1] = p.y; ring[2] = p.radius * Math.min(1, p.age / p.wave); }
    const h = v.hole, open = h && h.on ? h.open : 0;
    wellOn = open > 0 ? Math.sqrt(open) : 0; if (open > 0) { well[0] = h.x; well[1] = h.y; well[2] = Math.max(1, h.rim); well[3] = Math.max(well[2] + 1, h.reach); }
  }
  let scans = 0, calm = 1;
  const demoStir = +new URLSearchParams(globalThis.location ? location.search : '').get('demoStir') || 0;      // ?demoStir=1: every piece in water ripples, even in a frozen frame
  // Where the piece with this seed was in last frame's table, or -1. Collecting a piece moves the last one into its slot.
  function find(sh, i, live, before, beforeLive) {
    if (i < before && was[i * STRIDE + 4] === sh) return i;
    for (let k = beforeLive - 1; k >= live; k--) if (was[k * STRIDE + 4] === sh) return k;
    if (scans-- > 0) for (let k = 0; k < before; k++) if (was[k * STRIDE + 4] === sh) return k;
    return -1;
  }
  function write(i, x0, y0, zf, r0, sh0, fall, dt, live, before, beforeLive) {
    const o = i * STRIDE, x = Math.fround(x0), y = Math.fround(y0), r = Math.fround(r0), sh = Math.fround(sh0), type = Math.floor(sh), seed = sh - type;
    const k = A.roll.track || !fall ? find(sh, i, live, before, beforeLive) : -1, p = k * STRIDE;
    if (k >= 0 && !fall && was[p] === x && was[p + 1] === y && was[p + 3] === r && was[p + 5] >= 0) {     // has not moved: nothing to work out
      for (let j = 0; j < STRIDE; j++) now[o + j] = was[p + j];
      now[o + 10] = demoStir * was[p + 5] || (was[p + 10] > 0.01 ? was[p + 10] * calm : 0);
      return;
    }
    start(seed); let stir = k >= 0 ? was[p + 10] * calm : 0;
    if (!A.roll.track) { spin(-1, 0, y / r); spin(0, 1, x / r); }                     // the top moves the way the piece travels
    else if (k >= 0 && dt > 0) {
      const dx = x - was[p], dy = y - was[p + 1], d = Math.sqrt(dx * dx + dy * dy);
      if (d <= A.roll.maxStep) { stir = Math.max(stir, Math.min(1, d / dt / A.water.stirAt)); for (let j = 0; j < 4; j++) Q[j] = was[p + 6 + j]; if (d > 1e-5) spin(-dy / d, dx / d, d / r); }
    }
    const deep = fall ? -1 : wetness(x, y);
    now[o] = x; now[o + 1] = y; now[o + 2] = fall ? zf : r * (reach(type, seed) - A.puddle.sink * deep); now[o + 3] = r; now[o + 4] = sh; now[o + 5] = deep;
    for (let j = 0; j < 4; j++) now[o + 6 + j] = Q[j];
    now[o + 10] = deep > 0 ? demoStir || stir : 0; now[o + 11] = deep > 0 ? roomAt(x, y) : 0;
  }

  const lush = p => { gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(p.u.uGreen, 0); gl.uniform2f(p.u.uWorld, layout.world.W, layout.world.H); };
  return {
    update(v, dt, frame) {
      if (!now) build(v);
      gl.bindTexture(gl.TEXTURE_2D, tex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, GW, GH, gl.RED, gl.UNSIGNED_BYTE, v.greenPix);
      pit = v.pit; pitR = pit.r;             // the one hole in the ground: none while the collector is on the player's back
      const t = was, before = count, beforeLive = resting; was = now; now = t; scans = SCANS; calm = Math.exp(-A.water.calm * dt);
      const N = v.N, NF = v.NF;
      for (let i = 0; i < N; i++) write(i, v.X[i], v.Y[i], 0, v.R[i], v.SH[i], false, dt, N, before, beforeLive);
      for (let i = 0; i < NF; i++) write(N + i, v.FX[i], v.FY[i], v.FZ[i], v.FR[i], v.FSH[i], true, dt, N, before, beforeLive);
      count = N + NF; resting = N;
      const eye = frame ? frame.eye : [v.player.x, v.player.y]; nearestFirst(N, eye[0], eye[1]);
      for (let o = N * STRIDE, end = count * STRIDE; o < end; o++) near[o] = now[o];
      gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, near, 0, count * STRIDE);
      if (uranium) shine(v);
    },
    drawShadow() { gl.useProgram(depth.p); lush(depth); mesh.draw(count); },
    // The pieces, each marking in the stencil the samples it shows in.
    drawOpaque() {
      if (block) {                             // the blockers, into the depth buffer alone: before settle(), which makes them count
        gl.useProgram(block.p); lush(block); if (blockers !== 'show') gl.colorMask(false, false, false, false);
        fan.draw(count); gl.colorMask(true, true, true, true);
      }
      kit.settle();
      gl.useProgram(prog.p); lush(prog); if (uranium) { gl.uniform4fv(prog.u.uPulse, ring); gl.uniform4fv(prog.u.uHole, well); gl.uniform1f(prog.u.uHoleOn, wellOn); }
      gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);         // smooth outlines; a no-op without MSAA
      gl.enable(gl.STENCIL_TEST); gl.stencilFunc(gl.ALWAYS, 1, 0xff); gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
      mesh.draw(count);
    },
    // Their contact shadows, once the floor is there, on the samples no piece shows in. The picture is what it would be with the shadows
    // drawn first and the pieces over them, but a floor covered in litter has several shadows under every piece, and those cost nothing now.
    drawOnFloor() {
      gl.useProgram(contact.p); gl.uniform3f(contact.u.uPit, pit.x, pit.y, pitR); lush(contact);
      gl.enable(gl.STENCIL_TEST); gl.stencilFunc(gl.EQUAL, 0, 0xff); gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
      mesh.draw(resting);
    },
    drawTransparent() {
      if (!gemCount) return;
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.useProgram(glow.p); gemMesh.draw(gemCount);
      gl.useProgram(halo.p); gemMesh.draw(gemCount);
    },
    dispose() { if (mesh) mesh.dispose(); if (fan) fan.dispose(); if (gemMesh) { gemMesh.dispose(); gl.deleteBuffer(gemBuf); } gl.deleteBuffer(buf); gl.deleteTexture(tex); for (const p of [prog, depth, contact, halo, glow, block]) if (p) gl.deleteProgram(p.p); },
  };
}
