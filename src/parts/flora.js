// Flora: the carpet of small growing things. Lawn, clover and wildflowers inside the clearing, reeds at the puddles,
// weeds along the fence and the meadow outside it. Every position is fixed at build time; the vertex shaders decide
// how much of each plant exists from the regrowth map (inside) or overall restoration (outside).
// Static instanced geometry, lit by the shared model; only the reeds cast shadows. A few small textures are uploaded per frame.
import { srgb } from '../look.js';
import { boxVisible } from '../gfx/cull.js';
import { propSolids } from './props.js';

const ART = {
  seed: 90210,
  wind: {
    dir: [0.83, -0.56],                  // the way gusts travel (unit)
    length: 260, speed: 0.9,             // cm between gust crests; radians per second
    flutter: 2.3,                        // rad/s of the small per-plant shiver
    shine: 0.10,                         // how much a passing gust lightens the grass
  },
  backlight: { power: 5, warm: srgb(1.0, 0.93, 0.55) },            // glow of tips when looking towards the sun: focus, tint
  minPixels: 0.9,                        // blades never get thinner than this many screen pixels (stops shimmer)

  lawn: {
    spacing: 3.6,                        // cm between tufts before thinning
    chunk: 125,                          // cm, culling tile
    height: [2.9, 4.8], tall: [5.0, 6.0], tallShare: 0.05,         // cm; tallShare = fraction of tufts from `tall`
    blade: 0.62,                         // cm, blade width
    spread: 1.5,                         // cm, how far from the tuft's centre blades are rooted
    lean: [0.35, 0.95],                  // sideways reach of a blade as a share of its height
    sway: 1.4,                           // cm at the tip of a 5 cm blade
    sprout: 0.22, pressLean: 0.8,        // height of a new sprout as a share of full; extra lean of blades flattened by litter
    start: [0.12, 0.76], span: 0.22,     // regrowth value at which a tuft sprouts, and how long it takes to be full grown
    thin: { near: 230, far: 750, keep: 0.22, fade: 0.07 },         // distance thinning; keep = share left beyond `far`
    widen: 2.1,                          // distant blades are this much wider, to make up for the thinning
    lod: [190, 320],                     // cm: between these, one of five blades fades; beyond, the simple mesh is used
    base: [srgb(0.13, 0.27, 0.13), srgb(0.18, 0.29, 0.12)],        // blade foot: lush patch, dry patch
    tip: [srgb(0.31, 0.49, 0.20), srgb(0.49, 0.55, 0.25)],         // blade tip: lush patch, dry patch
    hue: 0.16,                           // random brightness and warmth from tuft to tuft
    patch: 150,                          // cm, size of the lush and dry areas
    glow: 0.55,                          // back-lighting strength
    puddle: -0.05,                       // nothing grows where layout.puddleField is above this
    overlap: 12,                         // cm the lawn runs past the clearing's edge, to meet the fence line
    mastMargin: 3,                       // cm kept clear round the foot of the lamp mast
  },
  contact: { dark: 0.78, from: 100, to: 800, core: [0.05, 0.9] },   // shade on the blades round a piece of litter, which hide its contact shadow from afar: strength; cm from the eye at which it begins and is complete; press values it spans
  propMargin: 9,                                                   // cm kept clear round every prop outside the fence
  press: { cell: 5, margin: 6, soft: 7, left: 0.12, lawn: 0.34 },              // grass flattened round litter: map cell, full-press margin past the ball, fade (cm); height left of flowers, and of the lawn, which hides the foot of the piece

  clover: {                              // three-leaf rosettes in drifts
    count: 1500, drifts: 26, sigma: 34,
    height: [1.6, 2.5], start: [0.62, 0.86], span: 0.12,
    reach: [450, 850],                   // cm: rosettes drop out one by one between these distances
    leaf: srgb(0.13, 0.34, 0.15), mark: 1.5,                       // mark: brightness of the pale chevron
  },
  flowers: {                             // inside the clearing
    lone: 0.18, sigma: [18, 42], perDrift: 8,                      // share outside any drift; drift radius; flowers per drift
    start: [0.85, 0.95], span: 0.05,
    puddle: -0.14,
    kinds: {                             // count, stem height, head radius (cm)
      daisy: { count: 150, height: [5, 8.5], size: [1.5, 2.1] },
      buttercup: { count: 115, height: [5.5, 9], size: [1.15, 1.55] },
      cloverHead: { count: 115, height: [5, 7.5], size: [1.05, 1.4] },
      speedwell: { count: 55, height: [5, 6.5], size: [0.95, 1.25] },
    },
  },
  reeds: {
    perPuddle: 12, groups: 3, groupSpread: 0.20,                   // clumps per puddle, gathered in groups (spread in radians)
    band: [-0.30, -0.04],                // puddleField range they stand in
    edge: 10,                            // cm kept from the clearing's edge
    height: [18, 30], dry: 0.44,         // cm restored; share of it left when polluted
    blade: 0.95, spread: 3.2, lean: [0.06, 0.34], sway: 2.2,
    start: [0.15, 0.60], span: 0.35,
    snap: 0.6, dryShare: 0.55,           // share of dead blades that are snapped; share of blades present when polluted
    base: srgb(0.13, 0.27, 0.11), tip: srgb(0.42, 0.53, 0.25),
    dryBase: srgb(0.33, 0.28, 0.19), dryTip: srgb(0.64, 0.56, 0.39),
    head: srgb(0.33, 0.23, 0.15), dryHead: srgb(0.29, 0.22, 0.16), headWidth: 0.72, culm: 1.12, glow: 0.55,
    pressed: 0.3, pressSplay: 0.5,       // clumps with litter in them: height left, extra outward lean
    shadowWiden: 1.7,                    // blades are this much wider in the shadow map, where a real one would fall between texels
    unshade: 24,                         // cm towards the sun at which a clump looks up its shade, so it does not darken itself
    chunk: 300,                          // cm, culling tile
    headShare: 0.6,                      // share of the seed-head stalks that carry one
  },
  meadow: {
    count: 34000, range: 700, taper: 0.45,          // tufts; cm out from the fence; outer share of that over which it peters out
    falloff: 0.8, floor: 0.10,           // how density drops with distance; density left at the far edge
    chunk: 250,
    height: [15, 34], dry: 0.36,         // cm restored; share left as dead stubble
    snap: 0.25, dryShare: 0.7,           // share of dead blades that are snapped; share of blades present when dead
    stubble: 0.13,                       // share of tufts already standing (dead) at prog 0
    blade: 1.15, spread: 4.5, lean: [0.18, 0.62], sway: 3.6,
    start: [0.06, 0.78], span: 0.22,
    thin: { near: 450, far: 1500, keep: 0.34, fade: 0.08 }, widen: 1.9,
    lod: [450, 700],                     // cm: blades fade to the simple mesh between these
    base: srgb(0.15, 0.29, 0.11), tip: srgb(0.52, 0.60, 0.25),
    dryBase: srgb(0.36, 0.32, 0.23), dryTip: srgb(0.68, 0.62, 0.46),
    head: srgb(0.70, 0.58, 0.33), dryHead: srgb(0.52, 0.42, 0.26), headWidth: 0.95, culm: 1.35, glow: 0.6, headShare: 0.8,
    trunk: 6,                            // cm kept clear round tree trunks
  },
  weeds: {                               // along the fence, both sides, always there
    perPost: 10, reach: 15,              // tufts round each post, within this many cm
    between: 11, off: [3, 9],            // average cm between tufts along the rails is about this; distance from the fence line
    height: [16, 32], postHeight: [24, 40], insideMax: 26, dry: 0.8,         // insideMax: cm cap on the clearing's side; dry: share of the height standing dead at prog 0
  },
  meadowFlowers: {
    sigma: [40, 110], perDrift: 20, lone: 0.15,
    start: [0.40, 0.90], span: 0.10, range: 620,
    kinds: {
      poppy: { count: 420, height: [24, 38], size: [2.9, 4.1] },
      cornflower: { count: 380, height: [24, 38], size: [2.2, 3.1] },
      oxeye: { count: 520, height: [22, 36], size: [2.4, 3.4] },
      tansy: { count: 340, height: [26, 42], size: [2.7, 3.8] },
      thistle: { count: 110, height: [24, 44], size: [2.2, 3.1] },           // dry stalks at prog 0, purple later
    },
  },
  petals: {                              // [petal, petal near the centre, centre]
    daisy: [srgb(0.98, 0.97, 0.93), srgb(0.93, 0.92, 0.80), srgb(0.98, 0.74, 0.10)],
    buttercup: [srgb(1.0, 0.85, 0.08), srgb(0.95, 0.70, 0.04), srgb(0.80, 0.66, 0.10)],
    cloverHead: [srgb(0.86, 0.50, 0.74), srgb(0.82, 0.74, 0.72), srgb(0.80, 0.40, 0.72)],
    speedwell: [srgb(0.27, 0.40, 0.93), srgb(0.80, 0.86, 1.0), srgb(0.95, 0.95, 0.90)],
    poppy: [srgb(0.92, 0.13, 0.07), srgb(0.55, 0.04, 0.04), srgb(0.09, 0.08, 0.09)],
    cornflower: [srgb(0.20, 0.34, 0.95), srgb(0.28, 0.22, 0.78), srgb(0.30, 0.10, 0.48)],
    oxeye: [srgb(0.98, 0.97, 0.93), srgb(0.92, 0.91, 0.80), srgb(0.97, 0.68, 0.08)],
    tansy: [srgb(0.98, 0.76, 0.07), srgb(0.80, 0.55, 0.05), srgb(0.98, 0.76, 0.07)],
    thistle: [srgb(0.68, 0.24, 0.78), srgb(0.50, 0.20, 0.55), srgb(0.30, 0.42, 0.22)],
  },
  stem: srgb(0.24, 0.42, 0.15), leaf: srgb(0.22, 0.41, 0.15),
  dead: srgb(0.46, 0.40, 0.29),          // colour of dry flower stalks
  flowerSway: [0.8, 3.0], flowerGlow: 0.55,                        // cm at the head inside / outside; back-lighting strength
  flowerLod: 480,                        // cm: beyond this flowers use a mesh of about a quarter of the triangles
  flowerPixels: 1.3,                     // flower heads never get smaller than this radius in pixels
};

const BLEND = 40;                        // cm outside the clearing over which the regrowth map hands over to overall restoration
const GREEN_UNIT = 0, PRESS_UNIT = 1, GOLDEN = 2.399963;

export async function createFlora({ gl, look, layout, kit }) {
  const g = kit.glsl, { W, H } = layout.world, col = layout.collector, off = layout.fence.offset;
  const rnd = layout.rng(ART.seed);
  for (let i = 0; i < 8; i++) rnd();
  const span = ([a, b]) => a + (b - a) * rnd();
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd() * 0.99999)) * Math.cos(6.28319 * rnd());

  // ───────────── Where things may stand ─────────────
  const mast = layout.mastPos(), mastHalf = col.mast.base.size[0] / 2 + ART.lawn.mastMargin;
  const steel = col.intakeR + col.hazardOuter;
  const clearOfCollector = (x, y, m = 0) => Math.hypot(x - col.x, y - col.y) > steel + m
    && (Math.abs(x - mast.x) > mastHalf + m || Math.abs(y - mast.y) > mastHalf + m);
  const trunks = layout.treeList();
  const clearOfTrunks = (x, y) => { for (const t of trunks) { const a = x - t.x, b = y - t.y, r = t.w * 0.7 + ART.meadow.trunk; if (a * a + b * b <= r * r) return false; } return true; };
  // layout.puddleField(x, y) > -limit for 0 < limit < 0.2, without the trigonometry where no puddle is near: its wobble is at most 22 %, so the field is below -0.2 from 1.54 radii out
  const nearPuddle = (x, y, limit) => { for (const p of layout.puddles) { const a = x - p.x, b = y - p.y, r = 1.6 * Math.max(p.rx, p.ry); if (a * a + b * b < r * r) return layout.puddleField(x, y) > -limit; } return false; };
  const solids = propSolids().map(q => { const m = ART.propMargin, round = q.hy === 0, hx = q.hx + m, hy = round ? 0 : q.hy + m; return { ...q, hx, hy, round, far: round ? hx * hx : hx * hx + hy * hy }; });
  const inProp = (x, y) => { for (const q of solids) { const a = x - q.x, b = y - q.y; if (a * a + b * b < q.far && (q.round || (Math.abs(a * q.c + b * q.s) < q.hx && Math.abs(b * q.c - a * q.s) < q.hy))) return true; } return false; };
  const posts = layout.fencePosts(), postHalf = layout.fence.postSize / 2;
  const clearOfPosts = (x, y) => posts.every(p => Math.max(Math.abs(x - p.x), Math.abs(y - p.y)) > postHalf + 1);
  const outside = (x, y) => Math.hypot(Math.max(-off - x, x - W - off, 0), Math.max(-off - y, y - H - off, 0));   // cm beyond the fence line

  // smooth value noise for the build, 0..1
  const cell = (i, j) => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); };
  const noise = (x, y) => {
    const i = Math.floor(x), j = Math.floor(y), e = t => t * t * (3 - 2 * t), u = e(x - i), v = e(y - j);
    return (cell(i, j) * (1 - u) + cell(i + 1, j) * u) * (1 - v) + (cell(i, j + 1) * (1 - u) + cell(i + 1, j + 1) * u) * v;
  };

  // ───────────── Shared shader pieces ─────────────
  const VS_COMMON = `
uniform sampler2D uGreen; uniform sampler2D uPress;
const vec2 AREA = ${g([W, H])};
// how far this spot has recovered: the regrowth map in the clearing, overall restoration beyond the fence
float greenAt(vec2 p){
  float o = length(max(max(-p, p - AREA), 0.0));
  return mix(textureLod(uGreen, clamp(p/AREA, 0.0, 1.0), 0.0).r, uProg, smoothstep(10.0, ${g(BLEND)}, o));
}
float gustAt(vec2 p){                                               // -1..1, long crests travelling downwind
  float s = dot(p, ${g(ART.wind.dir)}), c = dot(p, vec2(-${g(ART.wind.dir)}.y, ${g(ART.wind.dir)}.x));
  float w = s*${g(6.28319 / ART.wind.length)} - uTime*${g(ART.wind.speed)};
  return 0.65*sin(w + 0.9*sin(c*0.011 + 1.7)) + 0.35*sin(w*2.3 + c*0.017);
}
vec3 bladeRandom(vec3 plant, float blade){                          // three 0..1 numbers per blade, from the plant's own random values
  return fract(plant + plant.yzx*(1.0 + blade*1.37) + blade*vec3(0.618, 0.755, 0.570));
}
vec2 windAt(vec2 p, float gust, float seed){                         // tip displacement for a sway of 1
  float f = sin(uTime*${g(ART.wind.flutter)} + seed*6.2832 + p.x*0.05);
  return ${g(ART.wind.dir)}*(0.35 + 0.65*gust) + vec2(-${g(ART.wind.dir)}.y, ${g(ART.wind.dir)}.x)*f*0.22;
}
float pixelAt(float d){ return d*2.0/(uP[1][1]*uResolution.y); }     // cm covered by one pixel at distance d
vec2 widthDir(vec2 across){                                          // blades turn part of the way to the viewer, so none is edge-on
  vec2 r = normalize(uCamRight.xy + vec2(1e-5, 0.0)); if (dot(across, r) < 0.0) across = -across;
  return normalize(across + r*0.9);
}
centroid out vec3 vCol; centroid out vec3 vN; centroid out vec3 vW; centroid out float vGlow; flat out vec3 vRoot;   // centroid: slivers must not extrapolate
void hide(){ gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vCol = vec3(0.0); vN = vec3(0.0, 0.0, 1.0); vW = vec3(0.0); vGlow = 0.0; vRoot = vec3(0.0); }
`;
  const FS = `
centroid in vec3 vCol; centroid in vec3 vN; centroid in vec3 vW; centroid in float vGlow; flat in vec3 vRoot; out vec4 o;
void main(){
  float sh = sunShadow(vRoot, vec3(0.0, 0.0, 1.0));                  // one shadow lookup spot per plant: no flicker along blades
  vec3 c = shade(vCol, normalize(vN), sh);
  float back = pow(max(dot(normalize(vW - uEye), uSunDir), 0.0), ${g(ART.backlight.power)});
  c += vCol*${g(ART.backlight.warm)}*uSunColor*(sh*back*vGlow);
  o = vec4(applyFog(c, vW), 1.0);
}`;

  const Lw = ART.lawn;
  const lawnProg = kit.program('flora lawn', `
layout(location=0) in vec3 aV;                                       // side, height along the blade, blade number
layout(location=1) in vec4 aA; layout(location=2) in vec4 aB;        // x y turn height; sprout-at, thinning rank, hue, patch
uniform float uFar;` + VS_COMMON + `
void main(){
  vec2 p = aA.xy; float d = length(vec3(p, 0.0) - uEye);
  float away = smoothstep(${g(Lw.thin.near)}, ${g(Lw.thin.far)}, d);
  float keep = mix(1.0, ${g(Lw.thin.keep)}, away);
  float there = clamp((keep - aB.y)/${g(Lw.thin.fade)} + 1.0, 0.0, 1.0);
  float grow = clamp((greenAt(p) - aB.x)/${g(Lw.span)}, 0.0, 1.0);
  float extra = aV.z > 3.5 ? 1.0 - smoothstep(${g(Lw.lod[0])}, ${g(Lw.lod[1])}, d) : 1.0;
  there *= extra;
  if (grow*there <= 0.0) { hide(); return; }
  float press = textureLod(uPress, clamp(p/AREA, 0.0, 1.0), 0.0).r;
  vec3 h123 = bladeRandom(vec3(aA.z*7.31, aB.z*13.7, aB.x*41.9), aV.z); float h1 = h123.x, h2 = h123.y, h3 = h123.z;
  float h = aA.w*(0.68 + 0.42*h2)*mix(${g(Lw.sprout)}, 1.0, grow)*there*mix(1.0, ${g(ART.press.lawn)}, press);
  float t = aV.y, az = aA.z + aV.z*${g(GOLDEN)} + (h1 - 0.5)*1.4;
  vec2 dir = vec2(cos(az), sin(az));
  float lean = mix(${g(Lw.lean[0])}, ${g(Lw.lean[1])}, h3) + press*${g(Lw.pressLean)};
  float gust = gustAt(p);
  vec2 q = p + dir*(${g(Lw.spread)}*(0.15 + 0.85*h2) + lean*h*t*t) + windAt(p, gust, h1)*(${g(Lw.sway)}*h/5.0*t*t);
  float z = h*t*(1.0 - 0.28*lean*t);
  float w = max(${g(Lw.blade)}*mix(1.0, ${g(Lw.widen)}, away), pixelAt(d)*${g(ART.minPixels)});
  w *= smoothstep(0.0, 0.35, grow)*smoothstep(0.0, 0.5, there)*(uFar > 0.5 ? 1.25 : 1.0);
  vec2 s = widthDir(vec2(-dir.y, dir.x));
  q += s*(aV.x*w*0.5);
  vRoot = vec3(p, 1.0); vW = vec3(q, z);
  vN = normalize(vec3(dir*0.30 + s*aV.x*0.22, 1.0));
  float patchy = clamp(aB.w + (h1 - 0.5)*0.25, 0.0, 1.0);
  vec3 foot = mix(${g(Lw.base[0])}, ${g(Lw.base[1])}, patchy), tip = mix(${g(Lw.tip[0])}, ${g(Lw.tip[1])}, patchy);
  vCol = mix(foot, tip, mix(t*(0.55 + 0.45*t), 0.55, away*0.6));     // far away the gradient is below a pixel: settle on its mean
  vCol *= (1.0 + (aB.z - 0.5)*${g(2 * Lw.hue)}*vec3(1.25, 1.0, 0.6))*(1.0 + gust*t*${g(ART.wind.shine)});
  float dim = 1.0 - ${g(ART.contact.dark)}*smoothstep(${g(ART.contact.core[0])}, ${g(ART.contact.core[1])}, press)*smoothstep(${g(ART.contact.from)}, ${g(ART.contact.to)}, d);
  vCol *= dim;
  vGlow = t*t*${g(Lw.glow)};
  gl_Position = uVP*vec4(vW, 1.0);
}`, FS);

  // Reeds, meadow grass and weeds: taller blades, seed heads, and a dead form each plant starts from.
  const Rd = ART.reeds, tallVS = `
layout(location=0) in vec4 aV;                                       // side, height, blade number, 0 blade | 1 stalk | 2 seed head
layout(location=1) in vec4 aA; layout(location=2) in vec4 aB;        // x y turn height; greens-up-at, thinning rank, hue, dead form at prog 0: 0 none, 1 stubble, 1 + share of full height
uniform vec2 uLod; uniform vec4 uThin;                                                  // near far keep fade
uniform vec4 uForm; uniform vec4 uForm2; uniform vec4 uForm3;        // blade spread leanMin leanMax; sway dryHeight snap dryShare; span widen culm headWidth
// uPressed: 1 for reeds, which bend round litter and cast shadows
uniform float uGlow, uHeads, uPressed; uniform vec3 uBase, uTip, uDryBase, uDryTip, uHead, uDryHead;` + VS_COMMON + `
void main(){
  vec2 p = aA.xy; float d = length(vec3(p, 0.0) - uEye);
  float away = smoothstep(uThin.x, uThin.y, d);
  float there = clamp((mix(1.0, uThin.z, away) - aB.y)/uThin.w + 1.0, 0.0, 1.0);
  float life = smoothstep(aB.x, aB.x + uForm3.x, greenAt(p));
  vec3 h123 = bladeRandom(vec3(aA.z*7.31, aB.z*13.7, aB.x*41.9), aV.z); float h1 = h123.x, h2 = h123.y, h3 = h123.z;
  if (aV.z > 2.5 && aV.w < 0.5) there *= 1.0 - smoothstep(uLod.x, uLod.y, d);
  there *= mix(smoothstep(0.0, 0.3, life), 1.0, min(aB.w, 1.0));
  there *= smoothstep(-0.12, 0.0, mix(uForm2.w, 1.0, life) - h1);    // some blades are missing until it recovers
  bool stalk = aV.w > 0.5;
  if (stalk) there *= mix(step(h2, 0.45)*0.85, step(h2, uHeads), life)*(0.74 + 0.26*h3);
  if (there <= 0.001) { hide(); return; }
  float t = aV.y, az = aA.z + aV.z*${g(GOLDEN)} + (h1 - 0.5)*1.2;
  vec2 dir = vec2(cos(az), sin(az));
  float h = aA.w*(stalk ? uForm3.z : 0.62 + 0.38*h2)*mix(aB.w > 1.0 ? aB.w - 1.0 : uForm2.y, 1.0, life)*there;
  float press = uPressed*textureLod(uPress, clamp(p/AREA, 0.0, 1.0), 0.0).r;
  h *= mix(1.0, ${g(Rd.pressed)}, press);
  float lean = mix(uForm.z, uForm.w, h3)*(stalk ? 0.55 : 1.0) + press*${g(Rd.pressSplay)};
  float gust = gustAt(p);
  float broken = stalk ? 0.0 : step(h2, uForm2.z)*(1.0 - life), tb = min(t, mix(1.0, 0.5, step(0.01, broken)*broken));
  vec3 q = vec3(p + dir*(uForm.y*(0.1 + 0.9*h3) + lean*h*tb*tb), h*tb*(1.0 - 0.22*lean*tb));
  q += (vec3(dir*0.86, -0.42)*(t - tb))*h;                           // the snapped half hangs out sideways
  q.xy += windAt(p, gust, h1)*(uForm2.x*mix(0.45, 1.0, life)*tb*tb*h/aA.w);
  float w = max((aV.w > 1.5 ? uForm3.w : uForm.x)*mix(1.0, uForm3.y, away), pixelAt(d)*${g(ART.minPixels)})*min(1.0, there*1.5)*mix(0.72, 1.0, life);
  vec2 s = aV.w > 0.5 ? normalize(uCamRight.xy + vec2(1e-5, 0.0)) : widthDir(vec2(-dir.y, dir.x));
  q.xy += s*(aV.x*w*0.5);
  vRoot = vec3(p, 1.0) + uSunDir*(uPressed*${g(Rd.unshade)}); vW = q;
  vN = normalize(vec3(dir*0.35 + s*aV.x*(aV.w > 1.5 ? 0.7 : 0.3), 0.9));
  float k = t*(0.5 + 0.5*t);
  vec3 live = mix(uBase, uTip, k), dry = mix(uDryBase, uDryTip, k);
  if (aV.w > 1.5) { live = uHead; dry = uDryHead; }
  vCol = mix(dry, live, clamp(life*1.15 - h2*0.15, 0.0, 1.0));       // the odd straw blade stays among the green
  vCol *= (1.0 + (aB.z - 0.5)*0.36*vec3(1.2, 1.0, 0.7))*(1.0 + gust*t*${g(ART.wind.shine)});
  vGlow = t*uGlow*(aV.w > 1.5 ? 0.3 : 1.0);
  gl_Position = uVP*vec4(vW, 1.0);
}`;
  const tallProg = kit.program('flora tall grass', tallVS, FS);
  const tallDepth = kit.program('flora reed shadow', tallVS.replace('gl_Position = uVP*', 'gl_Position = uSunVP*').replace('(aV.x*w*0.5)', `(aV.x*w*${g(Rd.shadowWiden / 2)})`), 'void main(){}');

  // Flowers, clover and thistles: a bending stem with a modelled head at its end.
  const flowerProg = kit.program('flora flowers', `
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor;
layout(location=2) in vec3 aM;                                       // 0 stem/leaf (xy cm, z along the stem) | 1 head (in radii); colour slot; shade
layout(location=3) in vec4 aA; layout(location=4) in vec4 aB;        // x y turn height; head radius, opens-at, tint, bend
uniform vec4 uGrow;                                                  // span, sway, stands dead from the start, glow
uniform vec3 uPalette[5];` + VS_COMMON + `
void main(){
  vec2 p = aA.xy; float d = length(vec3(p, 0.0) - uEye);
  float life = clamp((greenAt(p) - aB.y)/uGrow.x, 0.0, 1.0), up = max(smoothstep(0.0, 0.6, life), uGrow.z*0.82);
  if (up <= 0.0) { hide(); return; }
  float press = textureLod(uPress, clamp(p/AREA, 0.0, 1.0), 0.0).r*step(length(max(max(-p, p - AREA), 0.0)), 0.0);
  float h = aA.w*up*mix(1.0, ${g(ART.press.left)}, press);
  float c = cos(aA.z), s = sin(aA.z); vec2 bendDir = vec2(c, s); mat2 turn = mat2(c, s, -s, c);
  float bend = aB.w, gust = gustAt(p);
  vec2 wind = windAt(p, gust, aB.z)*uGrow.y*mix(1.0, 0.2, press);
  float t = aM.x < 0.5 ? aPos.z : 1.0;
  vec3 q = vec3(p + (bendDir*bend*h + wind)*t*t, h*t);
  vec3 n;
  if (aM.x < 0.5) {
    vec2 o = turn*aPos.xy; float fat = max(1.0, pixelAt(d)*2.0);     // stems keep about a pixel of width
    q.xy += o*(length(aPos.xy) < 0.5 ? fat : up);
    n = normalize(vec3(turn*aNor.xy, aNor.z));
  } else {
    float open = max(smoothstep(0.35, 1.0, life), uGrow.z*0.8);
    vec3 az = normalize(vec3(bendDir*bend*1.2 + uSunDir.xy*0.22 + wind*0.03, 1.0));
    vec3 ax = normalize(vec3(turn[0], 0.0) - az*dot(vec3(turn[0], 0.0), az)), ay = cross(az, ax);
    float r = max(aB.x, pixelAt(d)*${g(ART.flowerPixels)})*open*mix(1.0, 0.45, press);
    q += (ax*aPos.x + ay*aPos.y + az*aPos.z)*r;
    n = normalize(ax*aNor.x + ay*aNor.y + az*aNor.z);
  }
  vRoot = vec3(p, 1.0); vW = q; vN = n;
  vCol = uPalette[int(aM.y + 0.5)]*aM.z*(1.0 + (aB.z - 0.5)*vec3(0.22, 0.26, 0.16));
  vCol = mix(vCol, ${g(ART.dead)}*(0.7 + 0.5*aM.z*t), uGrow.z*(1.0 - life));
  vGlow = uGrow.w*(aM.x < 0.5 ? t*0.6 : 1.0);
  gl_Position = uVP*vec4(vW, 1.0);
}`, FS);

  // ───────────── Blade meshes ─────────────
  const buffers = [], meshes = [];
  const keepBuffer = data => { const b = kit.buffer(new Float32Array(data)); buffers.push(b); return b; };
  function strip(V, I, extra, rows) {                                // rows: [half-width share, t]; a zero width closes to a point
    let prev = null;
    for (const [w, t] of rows) {
      const at = V.length / (2 + extra.length), now = w === 0 ? [at] : [at, at + 1];
      if (w === 0) V.push(0, t, ...extra); else V.push(-w, t, ...extra, w, t, ...extra);
      if (prev) {
        if (prev.length === 2 && now.length === 2) I.push(prev[0], prev[1], now[1], prev[0], now[1], now[0]);
        else if (prev.length === 2) I.push(prev[0], prev[1], now[0]); else I.push(prev[0], now[1], now[0]);
      }
      prev = now;
    }
  }
  const geometry = make => { const V = [], I = []; make(V, I); return { verts: keepBuffer(V), index: new Uint16Array(I) }; };
  const lawnNear = geometry((V, I) => { for (let b = 0; b < 5; b++) strip(V, I, [b], [[0.85, 0], [0.9, 0.5], [0, 1]]); });
  const lawnFar = geometry((V, I) => { for (let b = 0; b < 4; b++) strip(V, I, [b], [[1, 0], [0, 1]]); });
  const meadowGeo = geometry((V, I) => {
    for (let b = 0; b < 5; b++) strip(V, I, [b, 0], [[0.8, 0], [0.95, 0.5], [0, 1]]);
    strip(V, I, [5, 1], [[0.3, 0], [0.25, 0.8]]); strip(V, I, [5, 2], [[0, 0.74], [1, 0.84], [0, 1]]);
  });
  const meadowFar = geometry((V, I) => {
    for (let b = 0; b < 3; b++) strip(V, I, [b, 0], [[1.1, 0], [0, 1]]);
    strip(V, I, [5, 1], [[0.4, 0], [0, 0.85]]); strip(V, I, [5, 2], [[0, 0.74], [1, 0.84], [0, 1]]);
  });
  const reedGeo = geometry((V, I) => {
    for (let b = 0; b < 9; b++) strip(V, I, [b, 0], [[0.75, 0], [1, 0.3], [0.9, 0.5], [0.6, 0.78], [0, 1]]);
    for (const b of [9, 10, 11]) {
      strip(V, I, [b, 1], [[0.45, 0], [0.4, 0.5], [0.35, 0.8]]);
      strip(V, I, [b, 2], [[0.7, 0.77], [1.15, 0.79], [1.15, 0.90], [0.6, 0.93]]); strip(V, I, [b, 1], [[0.2, 0.92], [0, 1]]);
    }
  });

  // ───────────── Fields: instances sorted into tiles, each tile ordered by thinning rank ─────────────
  // Drawing the first n instances of a tile is then the same as dropping the ones the shader would have hidden.
  const FLOATS = 8;
  // gone(x, y): plants to leave out. They are dropped only after everything has been drawn by lot, so that no other plant changes.
  function field(list, tile, top, lods, vSize, gone = null) {
    const tiles = new Map();
    for (const p of list) {
      const k = Math.floor(p[0] / tile) + ',' + Math.floor(p[1] / tile);
      if (!tiles.has(k)) tiles.set(k, []); tiles.get(k).push(p);
    }
    const data = new Float32Array(list.length * FLOATS); let n = 0;
    const chunks = [];
    for (const items of tiles.values()) {
      for (const p of items) p.rank = rnd();
      items.sort((a, b) => a.rank - b.rank);
      const c = { start: n, count: items.length, kept: null, x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9, top, live: 1, near: 0, meshes: null };
      items.forEach((p, i) => {
        p[5] = (i + 0.5) / items.length;
        if (gone && (c.kept || gone(p[0], p[1]))) {
          c.kept = c.kept || Uint16Array.from({ length: items.length + 1 }, (_, k) => Math.min(k, i));                     // kept[k]: how many of the first k are left
          const out = gone(p[0], p[1]); c.kept[i + 1] = c.kept[i] + (out ? 0 : 1); if (out) return;
        }
        data.set(p, n++ * FLOATS);
        c.x0 = Math.min(c.x0, p[0] - 6); c.y0 = Math.min(c.y0, p[1] - 6); c.x1 = Math.max(c.x1, p[0] + 6); c.y1 = Math.max(c.y1, p[1] + 6);
      });
      chunks.push(c);
    }
    const inst = kit.buffer(data); buffers.push(inst);
    for (const c of chunks) c.meshes = lods.map(geo => {
      const m = kit.mesh({ index: geo.index, attributes: [{ loc: 0, size: vSize, buffer: geo.verts },
        { loc: 1, size: 4, buffer: inst, stride: FLOATS, offset: c.start * FLOATS, divisor: 1 },
        { loc: 2, size: 4, buffer: inst, stride: FLOATS, offset: c.start * FLOATS + 4, divisor: 1 }] });
      meshes.push(m); return m;
    });
    return { chunks, order: chunks.slice(), total: list.length };
  }
  let planes = null;                                                 // the camera's frustum this frame
  const visible = c => boxVisible(planes, c.x0, c.y0, 0, c.x1, c.y1, c.top);
  const nearest = (c, e) => Math.hypot(Math.max(c.x0 - e[0], 0, e[0] - c.x1), Math.max(c.y0 - e[1], 0, e[1] - c.y1), Math.max(e[2] - c.top, 0));
  const first = (c, share) => { const k = Math.ceil(c.count * share); return c.kept ? c.kept[Math.min(c.count, k)] : k; };          // instances to draw for a share of a tile
  const share = (T, d) => { const t = kit.clamp01((d - T.near) / (T.far - T.near)); return Math.min(1, 1 + (T.keep - 1) * t * t * (3 - 2 * t) + T.fade); };
  function sortNear(f, eye) {                                        // front to back, so hidden blades are never shaded
    const o = f.order;
    for (const c of o) c.near = nearest(c, eye);
    for (let i = 1; i < o.length; i++) { const c = o[i]; let j = i - 1; while (j >= 0 && o[j].near > c.near) { o[j + 1] = o[j]; j--; } o[j + 1] = c; }
  }

  // ───────────── Lawn ─────────────
  const lawnList = [];
  {
    const s = Lw.spacing, m = Lw.overlap;
    for (let y = -m; y < H + m; y += s) for (let x = -m; x < W + m; x += s) {
      const px = x + rnd() * s, py = y + rnd() * s;
      if (nearPuddle(px, py, -Lw.puddle) || !clearOfCollector(px, py) || !clearOfPosts(px, py)) continue;
      const patch = kit.clamp01((noise(px / Lw.patch + 3.7, py / Lw.patch + 9.2) * 0.7 + noise(px / 47, py / 47) * 0.3 - 0.5) * 2.2 + 0.5);
      const start = kit.clamp01(rnd() * 0.7 + noise(px / 38 + 40, py / 38) * 0.6 - 0.15);
      lawnList.push([px, py, rnd() * 6.2832, rnd() < Lw.tallShare ? span(Lw.tall) : span(Lw.height),
        Lw.start[0] + (Lw.start[1] - Lw.start[0]) * start, 0, rnd(), patch]);
    }
  }
  await kit.breathe();
  const lawn = field(lawnList, Lw.chunk, 8, [lawnNear, lawnFar], 3);

  await kit.breathe();

  // ───────────── Reeds: on the far side of each puddle, seen from the clearing's long centre line ─────────────
  const reedList = [];
  for (const p of layout.puddles) {
    const side = p.y < H / 2 ? -1 : 1, groups = [];
    for (let k = 0; k < Rd.groups; k++) groups.push(Math.PI * (0.10 + 0.80 * (k + 0.2 + 0.6 * rnd()) / Rd.groups) * side);
    for (let tries = 0, n = 0; n < Rd.perPuddle && tries < 4000; tries++) {
      const world = groups[tries % Rd.groups] + gauss() * Rd.groupSpread, want = span(Rd.band);
      const cx = Math.cos(world), cy = Math.sin(world);
      let r = 0; while (r < 400 && layout.puddleField(p.x + cx * r, p.y + cy * r) > want) r += 1;     // walk out to the wanted ring
      const x = p.x + cx * r, y = p.y + cy * r, f = layout.puddleField(x, y);
      if ((y - p.y) * side < 0 || f > Rd.band[1] || f < Rd.band[0] - 0.03) continue;
      if (x < Rd.edge || y < Rd.edge || x > W - Rd.edge || y > H - Rd.edge || !clearOfCollector(x, y, 10)) continue;
      const a = [x, y, rnd() * 6.2832, span(Rd.height), span(Rd.start), 0, rnd(), 1]; reedList.push(a); n++;
    }
  }
  const reeds = field(reedList, Rd.chunk, 60, [reedGeo], 4);

  await kit.breathe();

  // ───────────── Meadow and fence weeds ─────────────
  const Md = ART.meadow, We = ART.weeds, meadowList = [];
  while (meadowList.length < Md.count * layout.moreAround) {
    const R = Md.range + off, x = -R + rnd() * (W + 2 * R), y = -R + rnd() * (H + 2 * R), dOut = outside(x, y);
    if (dOut < 5 || dOut > Md.range) continue;
    const thick = noise(x / 85 + 11, y / 85 + 4);
    if (rnd() > (1 - (1 - Md.floor) * Math.pow(dOut / Md.range, Md.falloff)) * (0.45 + 0.75 * thick)
      * kit.clamp01((1 - dOut / Md.range) / Md.taper)) continue;
    if (!clearOfTrunks(x, y)) continue;
    meadowList.push([x, y, rnd() * 6.2832, span(Md.height) * (0.75 + 0.35 * thick), span(Md.start), 0, rnd(), rnd() < Md.stubble ? 1 : 0]);
  }
  const weed = (x, y, tall) => {
    if (!clearOfPosts(x, y)) return;
    const inside = x > -off && x < W + off && y > -off && y < H + off;
    if (inside && x > 0 && x < W && y > 0 && y < H) return;          // never on the playing floor
    const h = span(tall ? We.postHeight : We.height);
    meadowList.push([x, y, rnd() * 6.2832, inside ? Math.min(h, We.insideMax) : h, span(Md.start), 0, rnd(), 1 + We.dry]);
  };
  for (const p of posts) for (let i = 0; i < We.perPost; i++) {
    const a = 6.2832 * (i + rnd()) / We.perPost, r = postHalf + 1.5 + rnd() * (We.reach - postHalf); weed(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r, true);
  }
  for (const s of [-1, 1]) {
    for (let x = -off; x < W + off; x += We.between * (0.5 + rnd())) { weed(x, -off + s * span(We.off), false); weed(x, H + off + s * span(We.off), false); }
    for (let y = -off; y < H + off; y += We.between * (0.5 + rnd())) { weed(-off + s * span(We.off), y, false); weed(W + off + s * span(We.off), y, false); }
  }
  await kit.breathe();
  const meadow = field(meadowList, Md.chunk, 60, [meadowGeo, meadowFar], 4, inProp);

  await kit.breathe();

  // ───────────── Flower heads ─────────────
  // Vertex: position, normal, part (0 stem, 1 head), colour slot (0 petal, 1 petal foot, 2 centre, 3 stem, 4 leaf), shade.
  const STEM = 3, LEAF = 4;
  function flowerMesh(make, low = false) {                           // low: the same flower, far fewer triangles
    const out = [], v = (p, n, part, slot, shade) => out.push(p[0], p[1], p[2], n[0], n[1], n[2], part, slot, shade);
    const api = {
      tri(a, b, c) { v(...a); v(...b); v(...c); },
      quad(a, b, c, d) { api.tri(a, b, c); api.tri(a, c, d); },
      stem(r, rows = 2, sides = 3) {
        if (low) { rows = 1; sides = 3; }
        for (let k = 0; k < rows; k++) for (let i = 0; i < sides; i++) {
          const at = (j, t) => { const a = j * 6.28319 / sides, c = Math.cos(a), s = Math.sin(a); return [[c * r, s * r, t], [c * 0.7, s * 0.7, 0.7], 0, STEM, 0.65 + 0.4 * t]; };
          api.quad(at(i, k / rows), at(i + 1, k / rows), at(i + 1, (k + 1) / rows), at(i, (k + 1) / rows));
        }
      },
      leaf(a, t0, len, wide, rise, slot = LEAF, shade = 1) {         // a pointed leaf springing from the stem at height t0
        if (low) return;
        const c = Math.cos(a), s = Math.sin(a), at = (d, w, t, k) => [[c * d - s * w, s * d + c * w, t], [c * 0.3, s * 0.3, 1], 0, slot, shade * k];
        const m1 = at(len * 0.45, -wide / 2, t0 + rise * 0.7, 0.9), m2 = at(len * 0.45, wide / 2, t0 + rise * 0.7, 1.05), tip = at(len, 0, t0 + rise, 1.15);
        api.tri(at(0.55, 0, t0, 0.7), m1, m2); api.tri(m1, tip, m2);
      },
      petals(count, rows, { slots = [1, 0], turn = 0, wobble = 0 } = {}) {      // rows: [radius, half-width, height]
        if (low) rows = [rows[0], rows[rows.length > 2 ? rows.length - 2 : rows.length - 1]];
        for (let i = 0; i < count; i++) {
          const a = turn + i * 6.28319 / count, c = Math.cos(a), s = Math.sin(a), k = 1 + wobble * Math.sin(i * 2.7 + 1);
          const at = (j, side) => {
            const [r, w, z] = rows[j], q = j / (rows.length - 1), next = rows[Math.min(j + 1, rows.length - 1)], last = rows[Math.max(0, j - 1)];
            const slope = (next[2] - last[2]) / Math.max(0.05, next[0] - last[0]);
            return [[c * r * k - s * w * side, s * r * k + c * w * side, z + (i % 2) * 0.012], kit.norm3([-c * slope * 0.7 - s * side * 0.18, -s * slope * 0.7 + c * side * 0.18, 1]), 1, q < 0.34 && !low ? slots[0] : slots[1], 0.88 + 0.12 * q - 0.05 * (i % 2)];
          };
          for (let j = 0; j + 1 < rows.length; j++) api.quad(at(j, -1), at(j + 1, -1), at(j + 1, 1), at(j, 1));
        }
      },
      dome(cx, cy, z0, r, h, slot, sides = 6, shade = 1) {           // two rings and a cap
        if (low) sides = 4;
        const ring = (i, e) => { const a = i * 6.28319 / sides, c = Math.cos(a), s = Math.sin(a), k = Math.cos(e), u = Math.sin(e);
          return [[cx + c * r * k, cy + s * r * k, z0 + h * u], kit.norm3([c * k, s * k, u + 0.35]), 1, slot, shade * (0.68 + 0.38 * u)]; };
        for (let i = 0; i < sides; i++) {
          if (low) { api.tri(ring(i, 0.2), ring(i + 1, 0.2), ring(0, 1.5708)); continue; }
          api.quad(ring(i, 0), ring(i + 1, 0), ring(i + 1, 0.8), ring(i, 0.8)); api.tri(ring(i, 0.8), ring(i + 1, 0.8), ring(0, 1.5708));
        }
      },
      puff(z, r, h, bands, sides, slotOf, shadeOf, ragged = 0) {     // a closed, slightly tufted ball
        if (low) { bands = 3; sides = 5; }
        const at = (i, j) => { const e = -1.5708 + 3.14159 * j / bands, a = (i + (j % 2) * 0.5) * 6.28319 / sides, k = Math.cos(e), u = Math.sin(e), f = 1 + ragged * (((i % sides) * 7 + j * 5) % 3 - 1);
          return [[Math.cos(a) * r * k * f, Math.sin(a) * r * k * f, z + u * h], kit.norm3([Math.cos(a) * k, Math.sin(a) * k, u + 0.25]), 1, slotOf(j / bands), shadeOf(j / bands) * (ragged ? 0.8 + 0.3 * ((i % sides + j) % 2) : 1)]; };
        for (let j = 0; j < bands; j++) for (let i = 0; i < sides; i++) {
          if (j > 0) api.tri(at(i, j), at(i + 1, j), at(i, j + 1)); if (j < bands - 1) api.tri(at(i + 1, j), at(i + 1, j + 1), at(i, j + 1));
        }
      },
    };
    make(api);
    return { verts: keepBuffer(out), count: out.length / 9 };
  }
  const daisyHead = n => m => { m.petals(n, [[0.18, 0.09, 0.02], [0.66, 0.20, 0.08], [0.93, 0.17, 0.04], [1.0, 0.07, 0.01]], { wobble: 0.05 }); m.dome(0, 0, 0.03, 0.31, 0.2, 2); };
  const HEADS = {
    daisy: m => { m.stem(0.13); daisyHead(8)(m); m.leaf(0.6, 0.05, 2.2, 0.8, 0.12); m.leaf(3.4, 0.05, 2.0, 0.8, 0.10); },
    buttercup: m => { m.stem(0.12); m.petals(6, [[0.08, 0.10, 0], [0.55, 0.36, 0.18], [0.92, 0.36, 0.42], [1.02, 0.16, 0.5]]); m.dome(0, 0, 0.02, 0.26, 0.24, 2); m.leaf(1.1, 0.25, 1.9, 0.7, 0.15); m.leaf(4.0, 0.12, 2.0, 0.8, 0.15); },
    cloverHead: m => { m.stem(0.13); m.puff(0.5, 0.92, 0.85, 5, 8, q => (q < 0.3 ? 1 : 0), q => 0.72 + 0.4 * q, 0.13); for (const a of [0.3, 2.4, 4.5]) m.leaf(a, 0.62, 1.9, 1.2, 0.05, LEAF, 0.9); },
    speedwell: m => { m.stem(0.11); m.petals(5, [[0.05, 0.08, 0], [0.35, 0.28, 0.05], [0.85, 0.40, 0.10], [1.02, 0.18, 0.08]]); m.dome(0, 0, 0.02, 0.17, 0.14, 2, 5); m.leaf(0.2, 0.55, 1.4, 0.8, 0.1); m.leaf(3.3, 0.45, 1.4, 0.8, 0.1); },
    poppy: m => { m.stem(0.22, 3); m.petals(4, [[0.05, 0.14, 0], [0.45, 0.52, 0.16], [0.90, 0.62, 0.50], [1.04, 0.34, 0.66]], { wobble: 0.05 }); m.dome(0, 0, 0.02, 0.24, 0.34, 2); m.leaf(0.5, 0.1, 7, 1.6, 0.25); m.leaf(2.8, 0.2, 6, 1.4, 0.2); m.leaf(4.9, 0.05, 7, 1.6, 0.2); },
    cornflower: m => { m.stem(0.2, 3); m.petals(8, [[0.10, 0.05, 0.1], [0.62, 0.16, 0.32], [1.0, 0.33, 0.42]], { wobble: 0.08 }); m.petals(6, [[0.05, 0.05, 0.2], [0.5, 0.15, 0.55]], { slots: [2, 1], turn: 0.4 }); m.puff(-0.12, 0.26, 0.34, 3, 6, () => LEAF, q => 0.6 + 0.4 * q); m.leaf(0.9, 0.2, 6, 0.8, 0.35); m.leaf(3.9, 0.35, 5, 0.7, 0.3); },
    oxeye: m => { m.stem(0.2, 3); daisyHead(11)(m); m.leaf(0.6, 0.05, 6, 1.5, 0.2); m.leaf(3.0, 0.2, 4.5, 1.1, 0.2); m.leaf(5.0, 0.4, 3.5, 0.9, 0.15); },
    tansy: m => { m.stem(0.24, 3); for (let i = 0; i < 9; i++) { const r = i ? (i % 2 ? 0.52 : 0.8) : 0, a = i * 0.785; m.dome(Math.cos(a) * r, Math.sin(a) * r, 0.14 - r * 0.2, 0.27, 0.2, 0, 6, 0.9 + 0.07 * (i % 3)); }
      m.petals(5, [[0, 0.05, -0.7], [0.75, 0.06, -0.06]], { slots: [LEAF, LEAF] }); m.leaf(0.8, 0.3, 6, 2, 0.15); m.leaf(2.9, 0.45, 5, 1.8, 0.15); m.leaf(5.0, 0.6, 4, 1.6, 0.12); },
    thistle: m => { m.stem(0.32, 3, 4); m.puff(0.25, 0.62, 0.62, 4, 7, () => 2, q => 0.7 + 0.45 * q, 0.10); m.petals(9, [[0.25, 0.10, 0.6], [0.5, 0.11, 1.15], [0.8, 0.02, 1.55]], { wobble: 0.2 }); m.petals(6, [[0.08, 0.08, 0.7], [0.3, 0.02, 1.6]], { turn: 0.5 });
      for (let i = 0; i < 6; i++) m.leaf(i * 2.4, 0.08 + i * 0.12, 6.5 - i * 0.6, 1.5, 0.10); },
  };
  // One clover rosette: four three-part leaves on a common foot, each leaflet folded along its pale mark.
  const cloverGeo = flowerMesh(m => {
    [[0, 0], [2.0, 1.1], [1.9, 3.2], [2.1, 5.2]].forEach(([d, dir], k) => {
      const cx = Math.cos(dir) * d, cy = Math.sin(dir) * d, z = 1 - k * 0.13, r = 1.25 - k * 0.08;
      for (let i = 0; i < 3; i++) {
        const a = k * 0.9 + i * 2.0944, at = (rr, da, dz, shade) => [[cx + Math.cos(a + da) * r * rr, cy + Math.sin(a + da) * r * rr, z + dz], kit.norm3([Math.cos(a) * 0.2 + Math.cos(a + da) * da * 0.2, Math.sin(a) * 0.2, 1]), 0, LEAF, shade];
        const foot = at(0.05, 0, -0.10, 0.7), l = at(0.72, 0.62, 0.02, 0.95), rt = at(0.72, -0.62, 0.02, 1.0), mid = at(0.62, 0, -0.03, ART.clover.mark), tl = at(1.02, 0.34, 0.03, 1.1), tr = at(1.02, -0.34, 0.03, 1.1), notch = at(0.94, 0, 0, 1.05);
        m.tri(foot, rt, mid); m.tri(foot, mid, l); m.tri(rt, tr, mid); m.tri(tr, notch, mid); m.tri(notch, tl, mid); m.tri(tl, l, mid);
      }
    });
  });

  // One bed per kind. Each frame the plants that are out and on screen are packed into two short lists, near and far.
  const beds = [], BED = 8;
  function bed(geos, list, petals, grow, { leaf = ART.leaf, reach = null } = {}) {
    if (!list.length) return;
    const all = new Float32Array(list.flat());
    const lods = geos.map(geo => {
      const data = new Float32Array(all.length), inst = kit.buffer(data, gl.DYNAMIC_DRAW); buffers.push(inst);
      const at = (loc, offset) => ({ loc, size: 3, buffer: geo.verts, stride: 9, offset });
      const mesh = kit.mesh({ count: geo.count, attributes: [at(0, 0), at(1, 3), at(2, 6),
        { loc: 3, size: 4, buffer: inst, stride: BED, offset: 0, divisor: 1 }, { loc: 4, size: 4, buffer: inst, stride: BED, offset: 4, divisor: 1 }] });
      meshes.push(mesh);
      return { mesh, data, inst, n: 0, tris: geo.count / 3 };
    });
    beds.push({ all, lods, reach, palette: new Float32Array([...petals.flat(), ...ART.stem, ...leaf]), grow: new Float32Array(grow) });
  }
  const spot = { x0: 0, x1: 0, y0: 0, y1: 0, top: 60 };              // a box round one plant, for the frustum test
  function packBed(b, { view, eye, prog }) {
    const { all, lods, reach } = b, dead = b.grow[2] > 0, last = lods.length - 1; let shown = 0;
    for (const l of lods) l.n = 0;
    for (let i = 0; i < all.length; i += BED) {
      const x = all[i], y = all[i + 1];
      if (!dead) {                                                   // the brightest of the four cells round it bounds the shader's sample
        let k = prog * 255;
        if (x > -BLEND && y > -BLEND && x < W + BLEND && y < H + BLEND) {        // within the shader's blend band the map counts too
          const u = Math.floor(x / W * view.GW - 0.5), v = Math.floor(y / H * view.GH - 0.5); if (x > 0 && y > 0 && x < W && y < H) k = 0;
          for (let q = 0; q < 4; q++) k = Math.max(k, view.greenPix[Math.min(view.GH - 1, Math.max(0, v + (q >> 1))) * view.GW + Math.min(view.GW - 1, Math.max(0, u + (q & 1)))]);
        }
        if (k <= all[i + 5] * 255) continue;
      }
      const d = Math.hypot(x - eye[0], y - eye[1], eye[2]);
      if (reach && d > reach[0] + (reach[1] - reach[0]) * all[i + 6]) continue;
      spot.x0 = x - 12; spot.x1 = x + 12; spot.y0 = y - 12; spot.y1 = y + 12;
      if (!visible(spot)) continue;
      const l = lods[d > ART.flowerLod ? last : 0], o = l.n++ * BED; shown++;
      for (let k = 0; k < BED; k++) l.data[o + k] = all[i + k];
    }
    return shown;
  }
  await kit.breathe();
  const bothMeshes = name => [flowerMesh(HEADS[name]), flowerMesh(HEADS[name], true)];
  // Scatter `count` spots: mostly gaussian drifts, a few loners. ok(x, y) says whether a spot is allowed.
  function drifts(count, perDrift, sigma, lone, pick, ok) {
    const out = [];
    while (out.length < count) {
      const c = pick(), alone = rnd() < lone, n = alone ? 1 : Math.round(perDrift * (0.6 + 0.8 * rnd())), s = span(sigma), stretch = 0.5 + rnd(), a = rnd() * 3.1416;
      for (let i = 0; i < n && out.length < count; i++) {
        const u = alone ? 0 : gauss() * s * stretch, v = alone ? 0 : gauss() * s / stretch, x = c[0] + u * Math.cos(a) - v * Math.sin(a), y = c[1] + u * Math.sin(a) + v * Math.cos(a);
        if (ok(x, y)) out.push([x, y]);
      }
    }
    return out;
  }
  {
    const F = ART.flowers, C = ART.clover;
    const inField = (x, y) => x > 6 && y > 6 && x < W - 6 && y < H - 6 && !nearPuddle(x, y, -F.puddle) && clearOfCollector(x, y, 6);
    const anywhere = () => [rnd() * W, rnd() * H];
    for (const [name, K] of Object.entries(F.kinds)) bed(bothMeshes(name),
      drifts(K.count * layout.moreInside, F.perDrift, F.sigma, F.lone, anywhere, inField).map(([x, y]) => [x, y, rnd() * 6.2832, span(K.height), span(K.size), span(F.start), rnd(), 0.08 + 0.3 * rnd()]),
      ART.petals[name], [F.span, ART.flowerSway[0], 0, ART.flowerGlow]);
    bed([cloverGeo], drifts(C.count * layout.moreInside, C.count / C.drifts, [C.sigma, C.sigma], 0.01, anywhere, inField)
      .map(([x, y]) => [x, y, rnd() * 6.2832, span(C.height), 1, span(C.start), rnd(), 0]), [C.leaf, C.leaf, C.leaf], [C.span, 0.12, 0, ART.flowerGlow], { leaf: C.leaf, reach: C.reach });

    const M = ART.meadowFlowers;
    const beyond = (x, y) => { const d = outside(x, y); return d > 9 && d < M.range && clearOfTrunks(x, y); };
    const round = () => { for (;;) { const R = M.range, x = -R + rnd() * (W + 2 * R), y = -R + rnd() * (H + 2 * R), d = outside(x, y); if (d > 15 && d < R && rnd() < Math.pow(1 - d / R, 1.3)) return [x, y]; } };
    for (const [name, K] of Object.entries(M.kinds)) bed(bothMeshes(name),
      drifts(K.count * layout.moreAround, name === 'thistle' ? 4 : M.perDrift, M.sigma, M.lone, round, beyond).map(([x, y]) => [x, y, rnd() * 6.2832, span(K.height), span(K.size), span(M.start), rnd(), 0.05 + 0.25 * rnd()]).filter(p => !inProp(p[0], p[1])),
      ART.petals[name], [M.span, ART.flowerSway[1], name === 'thistle' ? 1 : 0, ART.flowerGlow]);
  }

  await kit.breathe();

  // ───────────── Per-frame maps ─────────────
  function mapTexture(w, h) {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, w, h);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  }
  const Pr = ART.press, PW = Math.ceil(W / Pr.cell), PH = Math.ceil(H / Pr.cell), pressPix = new Uint8Array(PW * PH);
  const pressTex = mapTexture(PW, PH);
  let greenTex = null;
  function flatten({ X, Y, R, N }) {
    pressPix.fill(0);
    for (let i = 0; i < N; i++) {
      const full = R[i] + Pr.margin, r = full + Pr.soft, x = X[i], y = Y[i];
      const i0 = Math.max(0, Math.floor((x - r) / Pr.cell)), i1 = Math.min(PW - 1, Math.floor((x + r) / Pr.cell));
      const j0 = Math.max(0, Math.floor((y - r) / Pr.cell)), j1 = Math.min(PH - 1, Math.floor((y + r) / Pr.cell));
      for (let j = j0; j <= j1; j++) for (let k = i0; k <= i1; k++) {
        const dx = (k + 0.5) * Pr.cell - x, dy = (j + 0.5) * Pr.cell - y, v = 255 * (r - Math.sqrt(dx * dx + dy * dy)) / Pr.soft, o = j * PW + k;
        if (v > pressPix[o]) pressPix[o] = v > 255 ? 255 : v;
      }
    }
  }
  function wake(f, view) {                                           // a tile whose ground is all bare has nothing to draw
    const sx = view.GW / W, sy = view.GH / H, G = view.greenPix;
    for (const c of f.chunks) {
      const i0 = Math.max(0, Math.floor(c.x0 * sx) - 1), i1 = Math.min(view.GW - 1, Math.floor(c.x1 * sx) + 1);
      const j0 = Math.max(0, Math.floor(c.y0 * sy) - 1), j1 = Math.min(view.GH - 1, Math.floor(c.y1 * sy) + 1);
      c.live = 0;
      for (let j = j0; j <= j1 && !c.live; j++) for (let i = i0; i <= i1; i++) if (G[j * view.GW + i] > Lw.start[0] * 255) { c.live = 1; break; }
    }
  }

  const useMaps = p => {
    gl.useProgram(p.p);
    gl.activeTexture(gl.TEXTURE0 + GREEN_UNIT); gl.bindTexture(gl.TEXTURE_2D, greenTex); gl.uniform1i(p.u.uGreen, GREEN_UNIT);
    if (p.u.uPress) { gl.activeTexture(gl.TEXTURE0 + PRESS_UNIT); gl.bindTexture(gl.TEXTURE_2D, pressTex); gl.uniform1i(p.u.uPress, PRESS_UNIT); }
  };
  const NO_LOD = [1e6, 2e6], NO_THIN = { near: 1e6, far: 2e6, keep: 1, fade: 1 };
  function drawTall(program, f, A, thin, eye, everything) {          // everything: ignore the camera's frustum (shadow pass)
    const u = program.u;
    gl.uniform4f(u.uThin, thin.near, thin.far, thin.keep, thin.fade);
    gl.uniform4f(u.uForm, A.blade, A.spread, A.lean[0], A.lean[1]); gl.uniform4f(u.uForm2, A.sway, A.dry, A.snap, A.dryShare); gl.uniform1f(u.uPressed, A.pressed ? 1 : 0);
    gl.uniform4f(u.uForm3, A.span, A.widen || 1, A.culm, A.headWidth); gl.uniform1f(u.uGlow, A.glow); gl.uniform1f(u.uHeads, A.headShare);
    gl.uniform3fv(u.uBase, A.base); gl.uniform3fv(u.uTip, A.tip); gl.uniform3fv(u.uDryBase, A.dryBase); gl.uniform3fv(u.uDryTip, A.dryTip);
    gl.uniform3fv(u.uHead, A.head); gl.uniform3fv(u.uDryHead, A.dryHead);
    const lod = A.lod || NO_LOD; gl.uniform2f(u.uLod, lod[0], lod[1]);
    sortNear(f, eye);
    for (const c of f.order) if (everything || visible(c)) c.meshes[c.near > lod[1] ? 1 : 0].draw(first(c, share(thin, c.near) * kit.quality.floraDensity));
  }

  return {
    counts: { lawn: lawn.total, reeds: reeds.total, meadow: meadow.total, flowers: beds.map(b => [b.all.length / BED, ...b.lods.map(l => l.tris)]) },
    update(view) {
      if (!greenTex) greenTex = mapTexture(view.GW, view.GH);
      gl.bindTexture(gl.TEXTURE_2D, greenTex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, view.GW, view.GH, gl.RED, gl.UNSIGNED_BYTE, view.greenPix);
      flatten(view);
      gl.bindTexture(gl.TEXTURE_2D, pressTex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, PW, PH, gl.RED, gl.UNSIGNED_BYTE, pressPix);
      wake(lawn, view);
    },
    drawShadow({ eye }) { useMaps(tallDepth); drawTall(tallDepth, reeds, Rd, NO_THIN, eye, true); },      // reeds only: the rest is finer than a shadow texel
    drawOpaque(frame) {
      const eye = frame.eye;
      planes = frame.frustum;
      useMaps(tallProg);
      drawTall(tallProg, reeds, Rd, NO_THIN, eye, false);
      drawTall(tallProg, meadow, Md, Md.thin, eye, false);

      useMaps(flowerProg);
      for (const b of beds) {
        if (!packBed(b, frame)) continue;
        gl.uniform4fv(flowerProg.u.uGrow, b.grow); gl.uniform3fv(flowerProg.u.uPalette, b.palette);
        for (const l of b.lods) if (l.n) {
          gl.bindBuffer(gl.ARRAY_BUFFER, l.inst); gl.bufferSubData(gl.ARRAY_BUFFER, 0, l.data, 0, l.n * BED);
          l.mesh.draw(l.n);
        }
      }

      useMaps(lawnProg);
      sortNear(lawn, eye);
      let far = -1;
      for (const c of lawn.order) {
        if (!c.live || !visible(c)) continue;
        const simple = c.near > Lw.lod[1] ? 1 : 0;
        if (simple !== far) gl.uniform1f(lawnProg.u.uFar, far = simple);
        c.meshes[simple].draw(Math.ceil(c.count * share(Lw.thin, c.near) * kit.quality.floraDensity));
      }
    },
    dispose() {
      for (const m of meshes) m.dispose();
      for (const b of buffers) gl.deleteBuffer(b);
      gl.deleteTexture(greenTex); gl.deleteTexture(pressTex);
      for (const p of [lawnProg, tallProg, tallDepth, flowerProg]) gl.deleteProgram(p.p);
    },
  };
}
