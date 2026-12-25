// Ground: one flat plane at z = 0 (all relief is shading). Polluted cracked mud that turns to loam and moss where the
// regrowth map says so, seven puddles that go from sludge to clear water, and the collector's painted rings.
// Receives shadows, casts none, and leaves the intake hole open.
//
// Three small tiling textures (noise, cracked mud, stones) are rendered once at start-up. They carry their own slopes, so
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
    depth: 15, shelf: 0.75,                            // cm at the deepest; field value where it gets there
    // polluted
    sludge: [srgb(0.35, 0.26, 0.12), srgb(0.13, 0.10, 0.06)], swirl: 190, curl: 85,   // ochre, dark swirls, cm per tile, how far they are stirred
    foam: srgb(0.54, 0.50, 0.39), foamWidth: 6, foamAmount: 0.65,            // rim scum: colour, cm, opacity
    film: 0.08, filmScale: 210, filmBands: 3.2, drift: 0.006,                // oil rainbow: strength, cm per tile, bands; motion speed
    dullSpec: 0.09, dullPower: 14, dullSky: 0.25,      // broad highlight, tightness, share of the clear water's reflection
    // clear
    deep: srgb(0.13, 0.36, 0.42), murk: 0.07,         // colour of depth; absorption per cm along the view ray
    bed: [srgb(0.24, 0.22, 0.14), srgb(0.52, 0.49, 0.35)], bedScale: 1.15,   // pebbles; size relative to soil stones
    silt: srgb(0.24, 0.215, 0.12), siltAmount: 0.75, siltEdge: 16,            // mud lying over and between the pebbles; cm of bare mud inside the rim
    fresnel: [0.20, 3.2],                              // reflection looking straight down; falloff power
    ripple: [130, 47], rippleHeight: [0.42, 0.10], wind: [0.030, 0.055],     // two octaves: cm per tile, cm high, tiles per second
    calmEdge: 14, sparkleEdge: [3, 12], bend: [0.6, 1.5],                    // cm from the rim where ripples and sparkles are at full strength; refraction by depth and by ripples
    treeline: 0.26, treeColor: srgb(0.24, 0.33, 0.20), treeLight: 2.0, treeAmount: 0.60,   // reflected forest: height (sine of elevation), colour, light, opacity
    halo: 0.55,                                        // strength of the sun's glow in the reflection
    glint: 2.2, glintPower: 160,                      // soft body of the sun's reflection
    sparkle: 2.33, sparkleCell: 2.4, sparkleSize: 0.16, // peak, times the sun's light (about 3 once restored); cm between possible sparkles; size in cells
    sparkleTilt: 0.26, sparklePower: 420, twinkle: 2.4,// how far wavelets lean (path width); tightness; speed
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
void main(){
  if (uKind == 0) {
    float e = 1.0/${g(ART.noise.px)}, P = ${g(ART.noise.period)}, h = fbm(vUv, P, 0.0);
    vec2 d = vec2(fbm(vUv + vec2(e,0), P, 0.0) - fbm(vUv - vec2(e,0), P, 0.0), fbm(vUv + vec2(0,e), P, 0.0) - fbm(vUv - vec2(0,e), P, 0.0))/(2.0*e);
    o = vec4(h, fbm(vUv, P, 90.0), d/${g(GRAD)}*0.5 + 0.5);
  } else {
    float e = 1.0/(uKind == 1 ? ${g(ART.mud.px)} : ${g(ART.stones.px)}), T = uKind == 1 ? ${g(ART.mud.tile)} : ${g(ART.stones.tile)};
    vec3 c, x, y;
    if (uKind == 1) { c = mud(vUv); x = mud(vUv + vec2(e,0)); y = mud(vUv + vec2(0,e)); }
    else { c = stones(vUv); x = stones(vUv + vec2(e,0)); y = stones(vUv + vec2(0,e)); }
    o = vec4(vec2(x.x - c.x, y.x - c.x)/(e*T)/${g(SLOPE)}*0.5 + 0.5, c.yz);
  }
}`;

export function createGround({ gl, look, layout, kit }) {
  const G = look.ground, C = look.collector, K = layout.collector, S = look.sky, g = kit.glsl, { W, H, far } = layout.world;
  const A = ART, WT = A.water, P = A.paint, puddles = layout.puddles, NP = puddles.length;
  const list = (type, name, rows) => `const ${type} ${name}[${rows.length}] = ${type}[${rows.length}](${rows.map(r => g(r)).join(',')});`;

  // ── bake the tiling textures
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  const float = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float');
  const baker = kit.program('ground bake', FULL, bakeSource(g)), fbo = gl.createFramebuffer();
  function bake(kind, px, format) {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, Math.log2(px) + 1, format, px, px);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(A.anisotropy, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    gl.viewport(0, 0, px, px); gl.disable(gl.DEPTH_TEST); gl.useProgram(baker.p); gl.uniform1i(baker.u.uKind, kind); kit.quad.draw();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindTexture(gl.TEXTURE_2D, t); gl.generateMipmap(gl.TEXTURE_2D);
    return t;
  }
  const baked = [bake(0, A.noise.px, float ? gl.RGBA16F : gl.RGBA8), bake(1, A.mud.px, gl.RGBA8), bake(2, A.stones.px, gl.RGBA8)];
  gl.deleteFramebuffer(fbo); gl.deleteProgram(baker.p);

  const prog = kit.program('ground', `
layout(location=0) in vec3 aPos; out vec2 vW; uniform vec4 uCol;   // unit direction, radius beyond the hole's edge
void main(){ vW = uCol.xy + aPos.xy*(uCol.z + aPos.z); gl_Position = uVP*vec4(vW, 0.0, 1.0); }`, `
in vec2 vW; out vec4 o;
uniform sampler2D uGreen, uNoise, uMud, uStone;
uniform vec4 uCol;                       // collector x, y, intake radius, reach
uniform vec4 uPudA[${NP}], uPudB[${NP}]; // x y rx ry | cos sin seed state
uniform float uSkyHalo;
const vec2 area = ${g([W, H])};
${list('vec4', 'RUT', A.ruts.tracks.map(t => [t[0], t[1], t[2], t[3]]))}
${list('vec2', 'RUTDIR', A.ruts.tracks.map(t => [Math.cos(t[2]), Math.sin(t[2])]))}
${list('float', 'RUTWAVE', A.ruts.tracks.map(t => 6.2832 / t[4]))}
${list('vec3', 'OIL', A.oil.spots)}
vec2 dX, dY;
vec2 slope(vec4 t){ return (t.xy*2.0 - 1.0)*${g(SLOPE)}; }
vec2 grad(vec4 t, float tile, float cm){ return (t.zw*2.0 - 1.0)*(${g(GRAD)}*cm/tile); }
vec4 at(sampler2D t, vec2 p, float tile){ return textureGrad(t, p/tile, dX/tile, dY/tile); }   // safe inside branches
vec3 rainbow(float x){ return 0.5 + 0.5*cos(6.2832*(x + vec3(0.0, 0.33, 0.67))); }

// layout.puddleField, term for term. Beyond field -1 it returns -1. state: 0 sludge .. 1 clear. cm: distance per field unit. away: unit vector away from the middle
float puddleField(vec2 p, out float state, out float cm, out vec2 away){
  float best = -1.0; state = 0.0; cm = 1e4; away = vec2(0.0);
  for (int i = 0; i < ${NP}; i++) {
    vec4 a = uPudA[i], b = uPudB[i]; vec2 d = p - a.xy; float reach = 2.6*max(a.z, a.w);
    if (dot(d, d) > reach*reach) continue;
    float u = (d.x*b.x + d.y*b.y)/a.z, v = (-d.x*b.y + d.y*b.x)/a.w, r = length(vec2(u, v));
    if (r > 2.6) continue;                                                // field is below -1 here
    float th = r > 1e-5 ? atan(v, u) : 0.0;
    float f = 1.0 - r*(1.0 + 0.14*sin(3.0*th + b.z) + 0.08*sin(5.0*th + 2.3*b.z));
    if (f > best) { best = f; state = b.w;
      vec2 q = vec2(u/a.z, v/a.w); float l = max(length(q), 1e-6);
      cm = max(r, 1e-5)/l; away = vec2(q.x*b.x - q.y*b.y, q.x*b.y + q.y*b.x)/l; }
  }
  return best;
}
vec3 skyAt(vec3 r){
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
  vec4 mud = texture(uMud, vW/${g(A.mud.tile)}), st = texture(uStone, vW/${g(A.stones.tile)}), gr = texture(uStone, vW/${g(A.stones.tile * A.stone.grit)} + 0.43);
  vec2 gw = vW + (nP.rg - 0.5)*${g(A.grow.warp)};
  float local = texture(uGreen, clamp(gw/area, 0.0, 1.0)).r;

  vec3 wp = vec3(vW, 0.0), V = normalize(uEye - wp), up = vec3(0.0, 0.0, 1.0), Hv = normalize(V + uSunDir);
  float sh = sunShadow(wp, up);
  bool near = dOut < ${g(A.detail)};                                  // puddles, ruts and oil only exist around the clearing
  float state = 0.0, cm = 1e4, pf = -1.0; vec2 away = vec2(0.0);
  if (near) pf = puddleField(vW, state, cm, away);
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

  // ── water
  if (inWater > 0.0) {
    float f = max(pf, 0.0), rim = f*cm;
    float w = clamp(state + (nP.r - 0.5)*2.0*state*(1.0 - state), 0.0, 1.0);
    float t = uTime;
    vec4 r1 = at(uNoise, vW + vec2(t*${g(WT.wind[0] * WT.ripple[0])}, t*${g(WT.wind[0] * WT.ripple[0] * 0.4)}), ${g(WT.ripple[0])});
    vec4 r2 = at(uNoise, vW.yx + vec2(-t*${g(WT.wind[1] * WT.ripple[1] * 0.5)}, t*${g(WT.wind[1] * WT.ripple[1])}), ${g(WT.ripple[1])});
    vec2 rs = grad(r1, ${g(WT.ripple[0])}, ${g(WT.rippleHeight[0])}) + grad(r2, ${g(WT.ripple[1])}, ${g(WT.rippleHeight[1])}).yx;
    rs *= smoothstep(0.0, ${g(WT.calmEdge)}, rim);                                      // still at the very edge
    vec3 sludge = vec3(0.0), clear = vec3(0.0);
    if (w < 0.999) {
      vec2 q = vW + (at(uNoise, vW + t*${g(WT.drift * WT.swirl)}, ${g(WT.swirl * 1.7)}).rg - 0.5)*${g(WT.curl)};
      vec4 sw = at(uNoise, q - t*${g(WT.drift * WT.swirl * 0.6)}, ${g(WT.swirl)}), fi = at(uNoise, q*vec2(1.0, 1.6), ${g(WT.filmScale)});
      vec3 a = mix(${g(WT.sludge[0])}, ${g(WT.sludge[1])}, smoothstep(0.22, 0.78, sw.r));
      a *= mix(1.0, 0.72, smoothstep(0.0, 0.7, f));
      float foam = (1.0 - smoothstep(0.25, 1.0, rim/${g(WT.foamWidth)} + (nF.r - 0.5)*1.8))*smoothstep(0.42, 0.72, nP.g + nF.g*0.3);
      foam = max(foam, 0.35*smoothstep(0.62, 0.80, sw.g)*smoothstep(0.45, 0.65, nF.r));             // drifting rafts of scum
      a = mix(a, ${g(WT.foam)}, foam*${g(WT.foamAmount)});
      vec3 ns = normalize(vec3(-grad(sw, ${g(WT.swirl)}, 0.5), 1.0)), R = reflect(-V, ns); R.z = abs(R.z);
      float F = ${g(WT.fresnel[0])} + ${g(1 - WT.fresnel[0])}*pow(1.0 - max(dot(ns, V), 0.0), ${g(WT.fresnel[1])});
      sludge = shade(a, ns, sh);
      sludge = mix(sludge, skyAt(R), F*${g(WT.dullSky)}*(1.0 - foam));
      sludge += uSunColor*(sh*${g(WT.dullSpec)}*pow(max(dot(ns, Hv), 0.0), ${g(WT.dullPower)}));
      sludge += rainbow(fi.r*${g(WT.filmBands)} + V.z*0.5)*skyAt(R)*(${g(WT.film)}*smoothstep(0.42, 0.62, fi.g)*(1.0 - foam)*smoothstep(0.0, 0.12, f));
    }
    if (w > 0.001) {
      vec3 nw = normalize(vec3(-rs, 1.0)), R = reflect(-V, nw); R.z = abs(R.z);
      float depth = ${g(WT.depth)}*smoothstep(0.0, ${g(WT.shelf)}, f);
      vec2 bp = vW - V.xy/max(V.z, 0.35)*depth*${g(WT.bend[0])} + rs*depth*${g(WT.bend[1])};         // where the bent view ray meets the bed
      vec4 b1 = at(uStone, bp, ${g(A.stones.tile * WT.bedScale)});
      vec3 bed = mix(${g(WT.bed[0])}, ${g(WT.bed[1])}, b1.a);
      bed = mix(${g(WT.silt)}, bed, b1.b*(1.0 - ${g(WT.siltAmount)}*smoothstep(0.40, 0.62, nP.g*0.7 + nF.g*0.3)));
      bed = mix(bed, ${g(WT.silt)}, 1.0 - smoothstep(0.1, 1.0, rim/${g(WT.siltEdge)} + (nF.r - 0.5)*0.9));   // mud first, then pebbles
      bed = shade(bed, normalize(vec3(-slope(b1)*0.6*b1.b, 1.0)), sh);
      bed *= 1.0 + 0.5*(r2.r - 0.5)*smoothstep(0.0, 6.0, depth);           // moving light on the bed
      float murk = 1.0 - exp(-depth*${g(WT.murk)}/max(V.z, 0.35));
      clear = mix(bed, shade(${g(WT.deep)}, up, sh), murk);
      float F = ${g(WT.fresnel[0])} + ${g(1 - WT.fresnel[0])}*pow(1.0 - max(dot(nw, V), 0.0), ${g(WT.fresnel[1])});
      vec3 sky = mix(uFogColor, uZenith, smoothstep(0.0, ${g(S.zenithAt)}, R.z));
      float top = ${g(WT.treeline)} + (vnoise(vec2(atan(R.y, R.x)*9.0, 2.0)) - 0.5)*0.16;                     // the forest stands in the reflection too
      sky = mix(sky, ${g(WT.treeColor)}*uSkyAmbient*${g(WT.treeLight)}, ${g(WT.treeAmount)}*(1.0 - smoothstep(top - 0.05, top + 0.05, R.z)));
      sky += ${g(S.glow)}*(${g(WT.halo)}*sh*pow(max(dot(R, uSunDir), 0.0), ${g(S.haloSharpness)}));
      clear = mix(clear, sky, F);
      clear += uSunColor*(sh*${g(WT.glint)}*F*pow(max(dot(R, uSunDir), 0.0), ${g(WT.glintPower)}));
      // sparkles: at most one leaning wavelet per cell, lit when it happens to mirror the sun
      vec2 sp = vW/${g(WT.sparkleCell)}, id = floor(sp); float h1 = hash21(id), h2 = hash21(id + 17.3);
      float pt = t*${g(WT.twinkle)}*(0.6 + 0.8*h2) + h1*6.2832;
      vec3 ng = normalize(vec3(-rs + vec2(cos(pt), sin(pt*0.83 + h2*6.2832))*(${g(WT.sparkleTilt)}*h2), 1.0));
      float hit = pow(max(dot(reflect(-V, ng), uSunDir), 0.0), ${g(WT.sparklePower)});
      vec2 off = (sp - id - 0.5 - (vec2(h2, h1) - 0.5)*0.5)*${g(WT.sparkleCell)};
      vec2 px = vec2(length(vec2(dX.x, dY.x)), length(vec2(dX.y, dY.y)));
      float size = ${g(WT.sparkleSize * WT.sparkleCell)}, dotR = length(off/max(vec2(size), px*0.9));
      float keep = size*size/(max(size, px.x*0.9)*max(size, px.y*0.9));                           // the same energy when a sparkle is under a pixel
      clear += uSunColor*(sh*${g(WT.sparkle)}*hit*max(0.0, 1.0 - dotR)*sqrt(keep)*(1.0 - smoothstep(0.5, 1.2, fw/${g(WT.sparkleCell)}))*smoothstep(${g(WT.sparkleEdge[0])}, ${g(WT.sparkleEdge[1])}, rim));
    }
    col = mix(col, mix(sludge, clear, w), inWater);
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
  let tex = null;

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
      for (let i = 0; i < NP; i++) {       // each puddle clears with the clearing as a whole and with its own surroundings
        let sum = 0; for (let j = 0; j < RING; j++) sum += view.greenPix[ring[i * RING + j]];
        const x = kit.clamp01((kit.mix(view.prog, sum / (RING * 255), WT.local) - WT.clear[0]) / (WT.clear[1] - WT.clear[0]));
        pudB[i * 4 + 3] = x * x * (3 - 2 * x);
      }
    },
    drawOpaque({ view, prog: p }) {
      const u = prog.u; gl.useProgram(prog.p);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(u.uGreen, 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, baked[0]); gl.uniform1i(u.uNoise, 1);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, baked[1]); gl.uniform1i(u.uMud, 2);
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, baked[2]); gl.uniform1i(u.uStone, 3);
      gl.uniform4f(u.uCol, view.col.x, view.col.y, view.col.intakeR, view.col.suctionR);
      gl.uniform4fv(u.uPudA, pudA); gl.uniform4fv(u.uPudB, pudB);
      gl.uniform1f(u.uSkyHalo, kit.mix(S.halo.polluted, S.halo.restored, p));
      plane.draw();
    },
    dispose() { plane.dispose(); gl.deleteTexture(tex); for (const t of baked) gl.deleteTexture(t); gl.deleteProgram(prog.p); },
  };
}
