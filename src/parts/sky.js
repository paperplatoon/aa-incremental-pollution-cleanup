// Sky: atmosphere, sun, smog ceiling, cumulus, cirrus, and two rings of distant hills with chimneys.
// One full-screen pass, drawn first, behind everything. All cloud detail comes from one small noise tile built at load.
import { srgb } from '../look.js';

// These are the defaults, made for level 1. Another level changes any of them through `skyArt` in its LEVEL_LOOK entry (../look.js): same
// shape as here, only the entries that differ; arrays are replaced whole. A key that does not exist here is an error.
// Angles are degrees unless noted. { polluted, restored } pairs blend with prog; [from, to] "when" ranges are prog values.
const ART = {
  noise: { size: 512, bias: 0.0 },                     // noise tile resolution; bias > 0 blurs distant cloud detail, < 0 sharpens it

  air: {                                               // the gradient. Its end colours are look.sky.horizon and look.sky.zenith
    falloff:  { polluted: 0.55, restored: 0.30 },      // height (sine of elevation) over which horizon turns to zenith; larger = flatter
    mid:      { polluted: srgb(0.56, 0.49, 0.37), restored: srgb(0.50, 0.70, 0.90) }, // colour half way up: keeps warm-to-blue from passing through mauve
    midAmount:{ polluted: 0.5, restored: 0.85 },
    lobe:     { polluted: srgb(0.80, 0.55, 0.26), restored: srgb(1.0, 0.80, 0.52) },  // warm scattering around the sun
    lobeLevel:{ polluted: 0.75, restored: 1.25 },      // its brightness
    lobeAmount:{ polluted: 0.55, restored: 0.85 },     // how far it replaces the gradient, 0..1
    lobeTight:{ polluted: 3.0, restored: 5.0 },        // exponent: larger = narrower
    lobeHug:  { polluted: 0.9, restored: 0.34 },       // sine of elevation by which the lobe has faded; small = hugs the horizon
    away:     { polluted: 0.86, restored: 0.80 },      // brightness of the half of the sky opposite the sun
    meet: 0.8,                                         // the sky equals frame.fogColor at 0 and is fully itself at this elevation
    halfway: [0.78, 1.0, 0.94],                        // linear multiplier, strongest at prog 0.5: brown + blue would otherwise read as violet
    dither: 0.004,                                     // relative noise against banding
  },

  sun: {
    clears: [0.2, 0.85],                               // the pairs in this block blend over this prog range: it stays dull while smog covers it
    radius: 1.2, limb: { polluted: 0.35, restored: 0.16 },                             // disc radius, width of its soft edge
    core: { polluted: srgb(1.0, 0.33, 0.12), restored: srgb(1.0, 0.92, 0.76) },
    coreGain: { polluted: 2.7, restored: 16.0 },       // linear HDR level at the centre
    darkening: { polluted: 0.45, restored: 0.25 },     // how much dimmer the limb is than the centre
    halo: { polluted: srgb(1.0, 0.56, 0.22), restored: srgb(1.0, 0.88, 0.55) },
    haloGain: { polluted: 0.55, restored: 0.9 },
    haloSize: { polluted: 11.0, restored: 4.5 },       // degrees over which the halo drops to 1/e
    veil: { polluted: 0.95, restored: 1.0 },           // least share of the disc's light that gets through the smog
  },

  smog: {                                              // the low ceiling at prog 0
    thins: [0.2, 0.7],                                 // from full ceiling to none
    opacity: 0.94,
    dark: srgb(0.36, 0.32, 0.26), light: srgb(0.63, 0.56, 0.44),                      // undersides, and lumps that catch light
    tatter: srgb(0.80, 0.74, 0.64),                    // the last shreds lighten towards this as the ceiling breaks up
    relief: 2.3,                                       // contrast of the lumps
    threshold: [-0.45, 0.72], soft: 0.38,              // noise level that turns to cloud, at full ceiling and at none; edge width
    scale: 0.19, liftScale: 1.7,                       // tiles per unit of the cloud plane; multiplied by liftScale as it lifts away
    bend: 0.22,                                        // flattens the plane towards the horizon; smaller = stronger perspective
    glow: srgb(0.92, 0.66, 0.20), glowGain: 0.60, glowSize: 17,                       // sick yellow light behind it, around the sun
    fade: [2.0, 15.0],                                 // elevations where it dissolves into the horizon haze
    warp: 0.06,                                        // how much the lumps are pulled into wisps
    drift: [0.0030, 0.0016],                           // cloud-plane units per second
  },

  cumulus: {
    appears: [0.5, 0.80],
    lit: srgb(1.0, 0.87, 0.66), litGain: 1.55,         // sunward sides
    shade: srgb(0.60, 0.67, 0.78), shadeGain: 0.95,    // bases and far sides
    rim: srgb(1.0, 0.86, 0.60), rimGain: 3.2, rimTight: 9,                            // bright edges, only near the sun
    relief: 1.9,                                       // contrast of the billows
    lump: 0.95, billow: 0.50,                          // how far big and small noise push the outline
    edge: 0.17,                                        // edge softness
    noiseSize: [36, 17],                               // degrees spanned by one noise tile, for big and small lumps
    drift: 0.10,                                       // degrees per second
    // one row per distance, far to near: clouds around the horizon, base elevation, half-width, height, share present, haze
    rows: [
      { count: 22, base: 5.2, half: 4.6, height: 3.2, present: 0.60, haze: 0.50 },
      { count: 13, base: 9.5, half: 8.2, height: 6.4, present: 0.55, haze: 0.26 },
      { count: 8, base: 17.0, half: 13.0, height: 8.6, present: 0.55, haze: 0.10 },
    ],
  },

  cirrus: {
    appears: [0.55, 1.0], color: srgb(1.0, 0.96, 0.90), opacity: 0.42,
    scale: [0.055, 0.30], bend: 0.14, turn: 24,        // tiles per plane unit along and across the streaks; direction of the streaks
    threshold: [0.50, 0.95], drift: 0.0012, fade: [10, 26],
  },

  hills: {                                             // heights are mean elevations of the ridge line
    far:  { height: 3.3, swell: 1.05, color: { polluted: srgb(0.42, 0.37, 0.30), restored: srgb(0.24, 0.42, 0.46) }, haze: { polluted: 0.80, restored: 0.32 }, trees: 0.10 },
    near: { height: 1.75, swell: 0.55, color: { polluted: srgb(0.32, 0.27, 0.21), restored: srgb(0.16, 0.38, 0.18) }, haze: { polluted: 0.55, restored: 0.18 }, trees: 0.22 },
    sunny: srgb(0.95, 0.80, 0.42), sunnyGain: { polluted: 0.04, restored: 0.06 },     // sunlight on the hills opposite the sun
    mottle: { polluted: 0.16, restored: 0.42 },        // light and dark patches: bare gullies, then tree crowns
    treesGrow: [0.35, 0.9],                            // crowns appear along the ridge lines ("trees" above = their height)
    mist: 0.45,                                         // elevation over which the foot of the hills melts into fogColor
    // null: below the horizon there is flat fogColor, and the hills rise out of it. Else the meadow runs on from the end of the ground
    // plane to the foot of the hills: { meadow: its albedo, haze: share of fogColor at the hills' foot, reach: cm over which it gets there }
    foot: null,
  },

  chimneys: {                                          // on the far ridge
    gone: [0.25, 0.6],
    at: [-17.5, -15.2, -13.6, 21.0], tall: [2.0, 2.6, 1.6, 2.1],                     // azimuths (0 = the starting view's centre), heights
    width: 0.17, taper: 0.35, band: 0.16,              // half-width at the foot, narrowing towards the top, height of the lip
    color: srgb(0.30, 0.26, 0.22), haze: 0.52,
    smoke: srgb(0.40, 0.35, 0.28), smokeOpacity: 0.62, smokeLength: 11, smokeRise: 2.3, smokeSpread: 0.85, smokeSpeed: 0.05,
  },
};

function overridden(base, over, path = 'skyArt') {     // a copy of base with over's entries on top
  const out = { ...base };
  for (const [k, v] of Object.entries(over)) {
    if (!Object.hasOwn(base, k)) throw new Error(`${path}.${k}: no such setting in sky.js`);
    out[k] = v && base[k] && typeof v === 'object' && !Array.isArray(v) && !Array.isArray(base[k]) ? overridden(base[k], v, `${path}.${k}`) : v;
  }
  return out;
}

// One tile of noise, three independent patterns: R soft fbm, G billows (rounded lumps), B a second fbm.
// Baked, with mipmaps, so clouds stay free of shimmer and the sky costs a few texture reads instead of dozens of noise calls.
function bakeNoise(size) {
  let s = 1234567; const rnd = () => ((s = Math.imul(s ^ (s >>> 15), 2246822519) + 3266489917 | 0) >>> 0) / 4294967296;
  const layers = [new Float32Array(size * size), new Float32Array(size * size), new Float32Array(size * size)];
  const fade = t => t * t * t * (t * (t * 6 - 15) + 10);
  function addGradient(out, cells, amp) {              // tiling gradient noise
    const gx = new Float32Array(cells * cells), gy = new Float32Array(cells * cells);
    for (let i = 0; i < gx.length; i++) { const a = rnd() * Math.PI * 2; gx[i] = Math.cos(a); gy[i] = Math.sin(a); }
    for (let y = 0; y < size; y++) {
      const v = y / size * cells, j = v | 0, fy = v - j, wy = fade(fy), j0 = j * cells, j1 = (j + 1) % cells * cells;
      for (let x = 0; x < size; x++) {
        const u = x / size * cells, i = u | 0, fx = u - i, wx = fade(fx), i1 = (i + 1) % cells;
        const a = gx[j0 + i] * fx + gy[j0 + i] * fy, b = gx[j0 + i1] * (fx - 1) + gy[j0 + i1] * fy;
        const c = gx[j1 + i] * fx + gy[j1 + i] * (fy - 1), d = gx[j1 + i1] * (fx - 1) + gy[j1 + i1] * (fy - 1);
        out[y * size + x] += amp * (a + (b - a) * wx + (c + (d - c) * wx - a - (b - a) * wx) * wy);
      }
    }
  }
  function addBillow(out, cells, amp) {                // tiling round bumps with soft creases: smooth maximum of (1 - squared distance) over the seeds
    const px = new Float32Array(cells * cells), py = new Float32Array(cells * cells);
    for (let i = 0; i < px.length; i++) { px[i] = rnd(); py[i] = rnd(); }
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const u = x / size * cells, v = y / size * cells, i = u | 0, j = v | 0; let sum = 0;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
        const k = (j + b + cells) % cells * cells + (i + a + cells) % cells, dx = i + a + px[k] - u, dy = j + b + py[k] - v, w = 1 - dx * dx - dy * dy;
        if (w > 0) { const w2 = w * w; sum += w2 * w2 * w2; }
      }
      out[y * size + x] += amp * Math.pow(sum, 1 / 6);
    }
  }
  [3, 6, 12, 24, 48].forEach((c, k) => { addGradient(layers[0], c, 0.5 ** k); addGradient(layers[2], c + 1, 0.5 ** k); });
  [5, 11, 23].forEach((c, k) => addBillow(layers[1], c, 0.5 ** k));
  const data = new Float32Array(size * size * 4);
  layers.forEach((l, k) => {                           // each to mean 0.5, two standard deviations = 0..1
    let m = 0, v = 0; for (const x of l) m += x; m /= l.length; for (const x of l) v += (x - m) ** 2;
    const f = 0.25 / Math.sqrt(v / l.length);
    for (let i = 0; i < l.length; i++) data[i * 4 + k] = 0.5 + (l[i] - m) * f;
  });
  return data;
}

function noiseTexture(gl, size) {
  const tex = gl.createTexture(), levels = Math.log2(size) + 1;
  gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, levels, gl.RGBA16F, size, size);
  let data = bakeNoise(size), n = size;
  for (let l = 0; l < levels; l++) {                   // mips by hand: float mipmap generation is an optional feature
    gl.texSubImage2D(gl.TEXTURE_2D, l, 0, 0, n, n, gl.RGBA, gl.FLOAT, data);
    const h = n >> 1; if (!h) break;
    const next = new Float32Array(h * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < h; x++) for (let c = 0; c < 4; c++) {
      const a = (y * 2 * n + x * 2) * 4 + c, b = a + n * 4;
      next[(y * h + x) * 4 + c] = (data[a] + data[a + 4] + data[b] + data[b + 4]) / 4;
    }
    data = next; n = h;
  }
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  return tex;
}

export function createSky({ gl, look, layout, kit }) {
  const art = overridden(ART, look.skyArt || {});
  const g = kit.glsl, A = art.air, S = art.sun, M = art.smog, C = art.cumulus, I = art.cirrus, H = art.hills, F = art.chimneys, L = H.foot;
  const pair = p => `mix(${g(p.polluted)}, ${g(p.restored)}, uProg)`;
  const sunPair = p => `mix(${g(p.polluted)}, ${g(p.restored)}, clearing)`;
  const when = r => `smoothstep(${g(r[0])}, ${g(r[1])}, uProg)`;
  const rad = d => d * Math.PI / 180, chord = d => 2 * Math.sin(rad(d) / 2);
  const hillLayer = (R, seed) => `
    { float top = ridge(az, ${g(R.height)}, ${g(R.swell)}, ${g(seed)}, ${g(R.trees)}, grown);
      if (el < top + px) {
        float m = 0.5*(tile(vec2(az*0.09, el*0.16) + ${g(seed)}, 82.0).r + tile(vec2(az*0.25, el*0.40) + ${g(seed)}, 205.0).g);
        vec3 h = ${pair(R.color)}*(1.0 + (m - 0.5)*2.0*${pair(H.mottle)});
        h += ${g(H.sunny)}*${pair(H.sunnyGain)}*facing*(0.4 + 0.6*m);
        h = mix(h, mix(uFogColor, warmHaze, 0.5), ${pair(R.haze)});
        h = mix(${L ? 'footColor' : 'uFogColor'}, h, smoothstep(0.0, ${g(H.mist)}, el));
        c = mix(c, h, 1.0 - smoothstep(top - px, top + px, el));
      } }`;

  // The meadow past the end of the ground plane. It starts in the ground's own colour and fog and turns into the foot of the hills.
  const { W, far } = layout.world;
  const footColor = L && `vec3 footColor = mix(${pair(H.near.color)}, uFogColor, ${pair(L.haze)});`;
  const below = L ? `
    ${footColor}
    float away = uEye.z/max(-d.z, 1e-5), end = ${g(far + W)};
    vec3 field = ${pair(L.meadow)}*(uSunColor*uSunDir.z + uSkyAmbient);
    field = mix(field, uFogColor, 1.0 - exp(-min(away, end)*uFogDensity));
    o = vec4(mix(footColor, field, exp(-max(away - end, 0.0)/${g(L.reach)})), 1.0); return;` : ' o = vec4(uFogColor, 1.0); return;';

  const prog = kit.program('sky', `
layout(location=0) in vec2 aPos; out vec2 vN;
void main(){ vN = aPos; gl_Position = vec4(aPos, 1.0, 1.0); }             // on the far plane: drawn last, only where nothing else is`, `
in vec2 vN; uniform vec3 uFwd; uniform vec2 uTan; uniform float uPixel; uniform highp sampler2D uNoise; out vec4 o;
const float DEG = 57.29578;
// Noise tile read at an explicit mip: texels = noise texels crossed per degree of view. No derivatives, so no seams.
vec4 tile(vec2 p, float texels){ return textureLod(uNoise, p, max(log2(max(texels*uPixel, 1e-4)) + ${g(art.noise.bias)}, 0.0)); }
float sq(float x){ return x*x; }

// Ridge line elevation at an azimuth. Whole-number frequencies, so it closes on itself.
float ridge(float az, float height, float swell, float seed, float trees, float grown){
  float a = az/DEG;
  float h = 0.42*sin(a*3.0 + seed) + 0.30*sin(a*7.0 + seed*2.3) + 0.20*sin(a*13.0 + seed*4.1) + 0.10*sin(a*29.0 + seed*1.7) + 0.05*sin(a*61.0 + seed*3.3);
  float crowns = tile(vec2(a*${g(1 / (2 * Math.PI))}*16.0, seed*0.37), 23.0).g*0.6 + tile(vec2(a*${g(1 / (2 * Math.PI))}*41.0, seed*0.61), 58.0).g*0.4;
  return height + swell*h + trees*grown*(crowns*2.0 - 0.6);
}

// How deep inside a cumulus a point is (> 0 inside). p: x -1..1 across, y 0 at the base, 1 at the top. q: degrees, for the noise.
float cloudDepth(vec2 p, vec2 q){
  float big = tile(q/${g(C.noiseSize[0])}, ${g(art.noise.size / C.noiseSize[0])}).r - 0.5;
  float small = tile(q/${g(C.noiseSize[1])}, ${g(art.noise.size / C.noiseSize[1])}).g - 0.5;
  float r = length(vec2(p.x, max(p.y, 0.0)));
  float body = 1.0 - r + (big*${g(C.lump)} + small*${g(C.billow)})*(1.0 - smoothstep(0.90, 1.3, r));   // no crumbs far from the cloud
  return min(body, (p.y + 0.06 + big*0.10)*2.2);                             // flat base
}
void cumulusRow(inout vec3 c, inout float sunlight, vec2 at, vec2 toSun, float nearSun, vec3 haze, float amount,
                float count, float base, float halfW, float height, float present, float hazeK, float row){
  float width = 360.0/count, u = (at.x + uTime*${g(C.drift)}/(1.0 + 0.5*(2.0 - row)))/width, id = mod(floor(u), count);
  float r1 = hash21(vec2(id, row + 0.5)), r2 = hash21(vec2(id + 40.0, row + 0.5)), r3 = hash21(vec2(id + 80.0, row + 0.5));
  if (r1 > present) return;
  float grow = smoothstep(r1/present*0.5, r1/present*0.5 + 0.5, amount);     // each cloud forms at its own moment
  if (grow <= 0.0) return;
  float size = mix(0.62, 1.0, r2);
  float x = (fract(u) - 0.5 - (r3 - 0.5)*0.18)*width;
  float y = at.y - base - (r2 - 0.5)*base*0.28;
  vec2 dim = vec2(halfW*mix(0.75, 1.0, r3), height)*size*mix(0.55, 1.0, grow);
  vec2 p = vec2(x, y)/dim;
  if (p.y < -0.5 || p.y > 1.9 || abs(p.x) > 1.9) return;
  vec2 q = vec2(x, y)*(1.0 + 0.5*(2.0 - row)) + vec2(r2, r3)*97.0;           // distant rows get finer lumps
  float d = cloudDepth(p, q) - (1.0 - grow)*0.6 - smoothstep(0.38, 0.5, abs(fract(u) - 0.5))*3.0;
  if (d <= 0.0) return;
  float step1 = 0.16;
  vec2 off = toSun*step1*dim.y;
  float d2 = cloudDepth(p + off/dim, q + off*(1.0 + 0.5*(2.0 - row)));
  float light = clamp(0.5 + (d - d2)*${g(C.relief)}, 0.0, 1.0);
  light *= mix(0.35, 1.0, smoothstep(-0.05, 0.55, p.y));                     // flat bases sit in shade
  float a = smoothstep(0.0, ${g(C.edge)}, d)*grow;
  vec3 col = mix(${g(C.shade)}*${g(C.shadeGain)}, ${g(C.lit)}*${g(C.litGain)}, light);
  col += ${g(C.rim)}*${g(C.rimGain)}*nearSun*grow*smoothstep(-0.05, 0.4, p.y)*(1.0 - smoothstep(0.0, 0.34, d));
  col = mix(col, haze, hazeK);
  c = mix(c, col, a); sunlight *= 1.0 - a;
}

void main(){
  vec3 d = normalize(uFwd + uCamRight*vN.x*uTan.x + uCamUp*vN.y*uTan.y);
  if (d.z <= 0.0) {${below} }                      // the ground covers this
  float z = d.z, el = asin(min(z, 1.0))*DEG, px = uPixel*0.75;
  float toward = dot(d, uSunDir), sunDist = length(d - uSunDir)*DEG;         // chord: precise near the sun, where acos is not

  // ── air
  float climb = (1.0 - exp(-z/${pair(A.falloff)}))/(1.0 - exp(-1.0/${pair(A.falloff)}));
  vec3 c = mix(uFogColor, uZenith, climb);
  c = mix(c, ${pair(A.mid)}, ${pair(A.midAmount)}*sq(4.0*climb*(1.0 - climb)));
  c *= mix(vec3(1.0), ${g(A.halfway)}, 4.0*uProg*(1.0 - uProg)*min(climb*2.0, 1.0));
  c *= mix(${pair(A.away)}, 1.0, smoothstep(-0.8, 0.7, toward));
  float lobe = pow(max(0.5 + 0.5*toward, 0.0), ${pair(A.lobeTight)});
  vec3 warm = ${pair(A.lobe)}*${pair(A.lobeLevel)};
  float warmth = lobe*${pair(A.lobeAmount)};
  c = mix(c, warm, warmth*exp(-sq(z/${pair(A.lobeHug)})));                   // blended, not added: gold over blue stays gold
  vec3 warmHaze = mix(uFogColor, warm, warmth*0.6);

  float clearing = ${when(S.clears)};
  // ── sun: halo now, disc once we know what covers it
  c += ${sunPair(S.halo)}*${sunPair(S.haloGain)}*exp(-sunDist/${sunPair(S.haloSize)});
  float sunlight = 1.0, veil = 1.0;

  // ── cirrus
  float cir = ${when(I.appears)}*smoothstep(${g(I.fade[0])}, ${g(I.fade[1])}, el);
  if (cir > 0.0) {
    const vec2 along = ${g([Math.cos(rad(I.turn)), Math.sin(rad(I.turn))])};
    vec2 p = d.xy/(z + ${g(I.bend)}); float spread = ${g(art.noise.size / 57.3)}/(z + ${g(I.bend)});
    p = vec2(dot(p, along) + uTime*${g(I.drift)}, dot(p, vec2(-along.y, along.x)));
    float bow = tile(p*0.05, spread*0.05).b - 0.5;
    p.y += bow*0.5;
    float n = tile(p*${g(I.scale)}, spread*${g(I.scale[1])}).r*0.65 + tile(p*${g(I.scale)}*2.7 + 0.4, spread*${g(I.scale[1] * 2.7)}).b*0.35;
    float a = smoothstep(${g(I.threshold[0])}, ${g(I.threshold[1])}, n)*smoothstep(0.35, 0.7, tile(p*0.09 + 0.2, spread*0.09).r)*cir*${g(I.opacity)};
    c = mix(c, ${g(I.color)}*(1.0 + 0.5*lobe), a); sunlight *= 1.0 - a*0.5;
  }

  // ── azimuth, only needed low down
  float az = 0.0;
  bool low = el < 32.0;
  if (low) az = atan(d.y, d.x)*DEG;

  // ── cumulus, far to near
  float cum = ${when(C.appears)};
  if (cum > 0.0 && low && el > 2.0) {
    float sunAz = atan(uSunDir.y, uSunDir.x)*DEG, dAz = mod(sunAz - az + 180.0, 360.0) - 180.0;
    vec2 toSun = normalize(vec2(dAz, asin(uSunDir.z)*DEG - el + 14.0) + 1e-3);   // aimed a little high, so tops are always lit
    float nearSun = pow(max(toward, 0.0), ${g(C.rimTight)});
    vec3 behind = c;
    ${C.rows.map((r, k) => `cumulusRow(c, sunlight, vec2(az, el), toSun, nearSun, mix(behind, warmHaze, 0.35), cum, ${[r.count, r.base, r.half, r.height, r.present, r.haze, k].map(g).join(', ')});`).join('\n    ')}
  }

  // ── smog ceiling
  float gone = ${when(M.thins)};
  if (gone < 1.0) {
    vec2 plane = d.xy/(z + ${g(M.bend)}); float k = ${g(M.scale)}*mix(1.0, ${g(M.liftScale)}, gone);
    float spread = ${g(art.noise.size / 57.3)}*k/(z + ${g(M.bend)})*mix(1.0/(z + ${g(M.bend)}), 1.0, 0.5);
    vec2 p = (plane + uTime*${g(M.drift)})*k;
    p += (tile(p*0.6 + 0.3, spread*0.6).rb - 0.5)*${g(M.warp)};
    vec2 off = normalize(uSunDir.xy)*0.022;
    float n  = tile(p, spread).r*0.7 + tile(p*2.9 + 0.17, spread*2.9).g*0.3;
    float n2 = tile(p + off, spread).r*0.7 + tile((p + off)*2.9 + 0.17, spread*2.9).g*0.3;
    float a = smoothstep(0.0, ${g(M.soft)}, n - mix(${g(M.threshold[0])}, ${g(M.threshold[1])}, gone))*${g(M.opacity)}*(1.0 - smoothstep(0.86, 1.0, gone));
    float lump = smoothstep(-0.35, 1.35, 0.55 - 1.2*(n - 0.5) + (n - n2)*${g(M.relief)}*1.4);   // thick parts are darker underneath
    vec3 s = mix(${g(M.dark)}, ${g(M.light)}, lump);
    s = mix(s, ${g(M.tatter)}*(0.6 + 0.6*lump), 0.75*smoothstep(0.3, 1.0, gone));
    s += ${g(M.glow)}*${g(M.glowGain)}*exp(-sunDist/${g(M.glowSize)})*mix(0.45, 1.25, lump);
    s = mix(warmHaze, s, smoothstep(${g(M.fade[0])}, ${g(M.fade[1])}, el));
    c = mix(c, s, a); veil = mix(1.0, max(1.0 - a, ${sunPair(S.veil)}*mix(0.7, 1.1, lump)), a);
  }

  // ── sun's disc, through whatever is in front of it
  float r = sunDist/${g(S.radius)};
  float disc = (1.0 - smoothstep(1.0 - ${sunPair(S.limb)}, 1.0 + ${sunPair(S.limb)}*0.5, r))*sunlight*min(veil, 1.0);
  c = mix(c, ${sunPair(S.core)}*${sunPair(S.coreGain)}*(1.0 - ${sunPair(S.darkening)}*min(r*r, 1.0)), disc);

  c = mix(uFogColor, c, smoothstep(0.0, ${g(A.meet)}, el));                  // no seam against the fogged ground

  // ── distant land
  if (el < 12.0) {
    float facing = 0.5 - 0.5*dot(normalize(d.xy), normalize(uSunDir.xy)), grown = ${when(H.treesGrow)};${L ? footColor : ''}
    float works = 1.0 - ${when(F.gone)};
    if (works > 0.0) {
      vec4 at = ${g(F.at)}, tall = ${g(F.tall)};
      for (int i = 0; i < 4; i++) {
        float x = az - at[i];
        if (x < -1.0 || x > ${g(F.smokeLength)}) continue;
        float foot = ridge(at[i], ${g(H.far.height)}, ${g(H.far.swell)}, 1.3, 0.0, 0.0), y = el - foot - tall[i];
        float t = x/${g(F.smokeLength)};
        if (t > 0.0) {                                                       // smoke: rises, bends over, spreads and thins
          float n = tile(vec2(x*0.055 - uTime*${g(F.smokeSpeed)}*0.2, y*0.11 + float(i)*0.31), 56.0).r - 0.5;
          float wide = 0.10 + ${g(F.smokeSpread)}*t, v = (y - ${g(F.smokeRise)}*(1.0 - exp(-t*3.5)) - n*1.5*sqrt(t))/wide;
          float a = exp(-v*v*1.4)*(1.0 - smoothstep(0.25, 1.0, t))*smoothstep(0.0, 0.01, t)*clamp(0.75 + n, 0.0, 1.0);
          c = mix(c, mix(${g(F.smoke)}, uFogColor, 0.25), a*${g(F.smokeOpacity)}*works);
        }
        float rise = clamp(1.0 + y/tall[i], 0.0, 1.0);
        float w = ${g(F.width)}*(1.0 - ${g(F.taper)}*rise)*(y > -${g(F.band)} ? 1.25 : 1.0);
        float a = (1.0 - smoothstep(w - px, w + px, abs(x)))*(1.0 - smoothstep(-px, px, y));
        c = mix(c, mix(${g(F.color)}, uFogColor, ${g(F.haze)}), a*works);
      }
    }${hillLayer(H.far, 1.3)}${hillLayer(H.near, 4.7)}
  }

  c *= 1.0 + (hash21(gl_FragCoord.xy + 0.5) - 0.5)*${g(A.dither)};
  o = vec4(c, 1.0);
}`);
  const noise = noiseTexture(gl, art.noise.size);
  return {
    drawOpaque(f) {
      const u = prog.u, ty = Math.tan(f.fov / 2);
      gl.depthMask(false); gl.useProgram(prog.p);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, noise); gl.uniform1i(u.uNoise, 0);
      gl.uniform3fv(u.uFwd, f.camFwd); gl.uniform2f(u.uTan, ty * f.aspect, ty);
      gl.uniform1f(u.uPixel, 2 * ty / f.height * 180 / Math.PI);             // degrees per pixel at the centre of the view
      kit.quad.draw();
    },
    dispose() { gl.deleteTexture(noise); gl.deleteProgram(prog.p); },
  };
}
