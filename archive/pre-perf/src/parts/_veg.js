// Shared by trees.js and plants.js: vegetation mesh generators (plain JS, no GL) and the GLSL that shades leaves and bark.
import { srgb } from '../look.js';

const ART = {
  // ── leaf clump template: a lumpy ball with leaves on its surface. Sizes are fractions of the clump radius.
  lump: 0.16,                            // how far the inner ball is dented
  coreRadius: 0.74,                      // inner ball, inside the leaves
  leafWidth: 0.48,                       // as a fraction of leaf length (length is per use: `leafLength` in trees.js / plants.js)
  leafLift: 0.42,                        // 0 leaves lie flat on the ball … 1 stand straight out
  leafDroop: 0.16,                       // how far leaves hang down
  leafRoot: 0.10,                        // leaves spring from this far outside the inner ball
  leafFold: 0.20,                        // crease along the midrib, fraction of leaf width
  leafNormal: 0.30,                      // 0 the clump shades as one round mass … 1 every leaf shades alone
  leafShade: [0.80, 0.42],               // brightness of single leaves: [min, random extra]
  // ── foliage light
  coreShade: 0.40,                       // brightness of the inner ball seen between the leaves
  facetShade: 0.45, facetTilt: 0.45,     // how much its facets differ in brightness and direction
  underside: 0.50,                       // brightness of a clump's underside (its top is 1)
  speckle: 0.30, speckleSize: 7,         // leafy brightness noise; cm
  wrap: 0.28,                            // sunlight that passes straight through a leaf turned away from the sun
  back: 1.15, backPower: 3.5,            // glow when looking through leaves towards the sun: strength, tightness
  backTint: srgb(1.0, 0.93, 0.42),       // colour the sun takes on inside a green leaf
  backTintPale: srgb(1.0, 0.90, 0.88),   // … and inside a pale or pink petal
  skyThrough: 0.55,                      // skylight that filters through to the underside of a crown
  shadowPush: 13,                        // cm towards the sun: keeps a clump from speckling itself with shadow
  // ── bark
  ridgeWidth: 3.2, ridgeLength: 20,      // cm around / along the trunk
  ridgeDepth: 1.1,                       // cm, for the relief shading
  crevice: 0.42, crest: 1.22,            // brightness in the cracks / on the ridges
  // ── wind
  windSpeed: 0.9, windWave: 0.006,       // rad/s-ish; phase per cm across the ground
};

export const TAU = Math.PI * 2;
export const lerp = (a, b, t) => a + (b - a) * t;
export const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const len = a => Math.hypot(a[0], a[1], a[2]);
export const unit = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const mixv = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
export const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const sphereDir = rnd => { const z = rnd() * 2 - 1, a = rnd() * TAU, r = Math.sqrt(1 - z * z); return [r * Math.cos(a), r * Math.sin(a), z]; };
// two unit vectors square to d
export function frameOf(d) { const x = unit(cross(Math.abs(d[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1], d)); return [x, cross(d, x)]; }

// Growing interleaved vertex + index lists.
export function createGeo(stride) {
  const v = [], idx = [];
  return {
    v, idx, get count() { return v.length / stride; }, get tris() { return idx.length / 3; },
    vert(...parts) { const at = v.length; for (const p of parts) Array.isArray(p) ? v.push(...p) : v.push(p); if (v.length - at !== stride) throw new Error(`vertex has ${v.length - at} floats, expected ${stride}`); return at / stride; },
    tri(a, b, c) { idx.push(a, b, c); },
    quad(a, b, c, d) { idx.push(a, b, c, a, c, d); },
    data() { return { data: new Float32Array(v), index: new Uint32Array(idx) }; },
  };
}
// attribute list for kit.mesh / raw VAOs from [[loc, size], …] laid out back to back
export function attributes(buffer, layout, divisor = 0) {
  const stride = layout.reduce((n, [, s]) => n + s, 0); let offset = 0;
  return layout.map(([loc, size]) => { const a = { loc, size, buffer, stride, offset, divisor }; offset += size; return a; });
}

// Icosphere, unit radius. level 0: 20 triangles, 1: 80, 2: 320.
export function ico(level) {
  const g = (1 + Math.sqrt(5)) / 2;
  const pos = [[-1, g, 0], [1, g, 0], [-1, -g, 0], [1, -g, 0], [0, -1, g], [0, 1, g], [0, -1, -g], [0, 1, -g], [g, 0, -1], [g, 0, 1], [-g, 0, -1], [-g, 0, 1]].map(unit);
  let tri = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  for (let l = 0; l < level; l++) {
    const seen = new Map(), mid = (a, b) => { const k = a < b ? a * 1e5 + b : b * 1e5 + a; if (!seen.has(k)) { seen.set(k, pos.length); pos.push(unit(add(pos[a], pos[b]))); } return seen.get(k); };
    tri = tri.flatMap(([a, b, c]) => { const x = mid(a, b), y = mid(b, c), z = mid(c, a); return [[a, x, z], [b, y, x], [c, z, y], [x, y, z]]; });
  }
  return { pos, tri };
}
// smooth pseudo-random field on the sphere, about -1..1
export const lumps = (p, s, f = 2.1) => (Math.sin(p[0] * f + s) + Math.sin(p[1] * f * 1.17 + s * 2.3) + Math.sin(p[2] * f * 0.93 + s * 3.1) + 0.5 * Math.sin((p[0] + p[1]) * f * 2.1 + s * 1.7) + 0.5 * Math.sin((p[2] - p[0]) * f * 2.3 + s)) / 3.4;

// One leaf clump of unit radius, leafLength = [min, random extra]: { verts: [{ q anchor, d offset from it, n, leaf 0|1, shade }], tris }.
// q and d are separate so that buds can be small leaves spread along the twigs.
export function clump(rnd, leaves, leafLength, level = 1, coreShade = ART.coreShade) {
  const verts = [], tris = [], ball = ico(level), seed = rnd() * 9, A = ART;
  const surf = p => 1 + A.lump * lumps(p, seed, 2.6);
  for (const t of ball.tri) {            // every facet gets its own brightness and tilt, so the ball reads as leaves in shade
    const P = t.map(i => mul(ball.pos[i], A.coreRadius * surf(ball.pos[i]))), mid = unit(add(add(P[0], P[1]), P[2])), tilt = unit(add(mid, sphereDir(rnd), A.facetTilt)), shade = coreShade * (1 + A.facetShade * (rnd() * 2 - 1)), o = verts.length;
    P.forEach((q, i) => verts.push({ q, d: [0, 0, 0], n: unit(mixv(ball.pos[t[i]], tilt, 0.6)), leaf: 0, shade })); tris.push([o, o + 1, o + 2]);
  }
  for (let i = 0; i < leaves; i++) {
    const z = 1 - 2 * (i + 0.5) / leaves, a = i * 2.39996 + rnd() * 0.7, r = Math.sqrt(1 - z * z), out = unit(add([r * Math.cos(a), r * Math.sin(a), z], sphereDir(rnd), 0.12));
    const [x, y] = frameOf(out), t = rnd() * TAU, tang = add(mul(x, Math.cos(t)), y, Math.sin(t));
    const dir = unit(add(add(mul(tang, 1 - A.leafLift), out, A.leafLift), [0, 0, -1], A.leafDroop * (0.6 + 0.8 * rnd())));
    let side = cross(out, dir); side = len(side) < 1e-3 ? x : unit(side);
    const L = leafLength[0] + leafLength[1] * rnd(), w = L * A.leafWidth * 0.5, face = unit(cross(dir, side)), up = dot(face, out) < 0 ? mul(face, -1) : face;
    const q = mul(out, surf(out) * (A.coreRadius + A.leafRoot)), n = unit(mixv(out, up, A.leafNormal)), shade = A.leafShade[0] + A.leafShade[1] * rnd();
    const o = verts.length, put = (d, k) => verts.push({ q, d, n, leaf: 1, shade: shade * k });
    put(mul(dir, -L * 0.25), 0.85); put(add(add(mul(dir, L * 0.14), side, w), up, w * A.leafFold * 2), 1); put(mul(dir, L * 0.75), 1.08); put(add(add(mul(dir, L * 0.14), side, -w), up, w * A.leafFold * 2), 1);
    tris.push([o, o + 1, o + 2], [o, o + 2, o + 3]);
  }
  return { verts, tris };
}

// A curved run of points from a to c bending through b, with a little wander.
export function curve(a, b, c, n, rnd, wander = 0) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, p = mixv(mixv(a, b, t), mixv(b, c, t), t);
    out.push(i && i < n && wander ? add(p, sphereDir(rnd), wander) : p);
  }
  return out;
}
// Sweep a tube along pts. put({ p, c, n, u, v, r, i }) must return a vertex index (c = centre line, u 0..1 around, v cm along).
//   point: close to a tip. broken: jagged open end closed by a splintered cap (cap = put for it). lobes(i, angle): radius multiplier.
export function tube(geo, pts, radii, sides, put, { point = false, broken = 0, cap = null, lobes = null, rnd = null } = {}) {
  const T = pts.map((p, i) => unit(sub(pts[Math.min(pts.length - 1, i + 1)], pts[Math.max(0, i - 1)])));
  let [x] = frameOf(T[0]), v = 0, prev = null;
  const last = pts.length - 1, bark = radii[last >> 1];   // one radius per tube, so the ridge count never jumps along it
  for (let i = 0; i <= last; i++) {
    x = unit(sub(x, mul(T[i], dot(x, T[i])))); const y = cross(T[i], x);
    if (i) v += len(sub(pts[i], pts[i - 1]));
    if (point && i === last) { const tip = put({ p: pts[i], c: pts[i], n: T[i], u: 0, v, r: bark, i }); for (let s = 0; s < sides; s++) geo.tri(prev[s], prev[s + 1], tip); break; }
    const a = Math.max(0, i - 1), b = Math.min(last, i + 1), slope = (radii[b] - radii[a]) / (len(sub(pts[b], pts[a])) || 1), ring = [];
    const jag = []; for (let s = 0; s < sides; s++) jag.push(broken && i === last ? (rnd() - 0.25) * broken : 0);
    const edge = [];
    for (let s = 0; s <= sides; s++) {
      const th = s / sides * TAU, rad = add(mul(x, Math.cos(th)), y, Math.sin(th)), r = radii[i] * (lobes ? lobes(i, th) : 1), c = pts[i];
      const p = add(add(c, rad, r), T[i], jag[s % sides]);
      edge.push(p); ring.push(put({ p, c, n: unit(add(rad, T[i], -slope)), u: s / sides, v, r: bark, i }));
    }
    if (prev) for (let s = 0; s < sides; s++) geo.quad(prev[s], prev[s + 1], ring[s + 1], ring[s]);
    if (i === last && cap) {
      const mid = cap({ p: add(pts[i], T[i], broken ? -broken * 0.25 : 0), c: pts[i], n: T[i], u: 0, v: 0, r: radii[i], i });
      const rim = edge.map((p, s) => cap({ p, c: pts[i], n: T[i], u: s / sides, v: 1, r: radii[i], i }));
      for (let s = 0; s < sides; s++) geo.tri(rim[s], rim[s + 1], mid);
    }
    prev = ring;
  }
}

// How much sun reaches each ball of a crown past the others, 1 … floor. Stands in for the shadow map, which only covers the clearing.
export function selfShade(balls, sun, floor) {
  return balls.map((a, i) => {
    let k = 1;
    balls.forEach((b, j) => {
      if (i === j) return;
      const d = sub(b.c, a.c), t = dot(d, sun); if (t <= 0) return;
      k *= 1 - 0.6 * (1 - smooth(0.25, 1.25, len(sub(d, mul(sun, t))) / b.r));
    });
    return Math.max(floor, k);
  });
}

// ───────────── GLSL. Vertex stage: WIND. Fragment stage: LEAF, BARK. ─────────────
export const vegGLSL = kit => {
  const g = kit.glsl, A = ART;
  return {
    WIND: `
vec3 wind(vec2 at, float amp){           // sideways drift in cm for something standing at 'at'; amp = the most it moves
  float a = dot(at, vec2(${g(A.windWave)}, ${g(A.windWave * 0.7)})), t = uTime*${g(A.windSpeed)};
  return vec3(0.62*sin(t + a) + 0.38*sin(t*1.83 + a*2.7 + 1.0), 0.6*sin(t*0.81 + a*1.6 + 2.0) + 0.2*sin(t*2.1 + a*3.0), 0.0)*(amp*0.85);
}
`,
    // foliage(): albedo is the leaf colour; up -1..1 is the height inside the clump; sun = baked self-shading; ao darkens the ambient.
    LEAF: `
vec3 foliage(vec3 albedo, vec3 n, float up, float ao, float sun, vec3 wp){
  vec2 q = wp.xy + wp.z*vec2(0.71, -0.63);
  float s = vnoise(q*${g(1 / A.speckleSize)} + uTime*0.12)*0.55 + vnoise(wp.yz*${g(1.9 / A.speckleSize)} - uTime*0.09)*0.45;
  s = mix(0.5, s, clamp(1.6 - length(fwidth(q))*${g(0.8 / A.speckleSize)}, 0.0, 1.0));
  albedo *= 1.0 + ${g(A.speckle)}*(s*2.0 - 1.0);
  float sh = min(sunShadow(wp + uSunDir*${g(A.shadowPush)}, n), sun);
  float under = mix(${g(A.underside)}, 1.0, smoothstep(-0.9, 0.5, up))*ao;
  vec3 c = shade(albedo*under, n, sh);
  vec3 ray = normalize(wp - uEye);
  float glow = ${g(A.wrap)}*max(-dot(n, uSunDir), 0.0) + ${g(A.back)}*pow(max(dot(ray, uSunDir), 0.0), ${g(A.backPower)})*(1.0 - 0.55*abs(dot(n, ray)));
  vec3 tint = mix(${g(A.backTint)}, ${g(A.backTintPale)}, smoothstep(0.45, 0.9, albedo.b/max(albedo.g, 1e-3)));
  return c + albedo*tint*(uSunColor*(glow*sh) + uSkyAmbient*(${g(A.skyThrough)}*(0.5 - 0.5*n.z)));
}
`,
    BARK: `
float ringNoise(vec2 p, float per){      // vnoise that repeats every 'per' cells across x, so a trunk has no seam
  vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); float x0 = mod(i.x, per), x1 = mod(i.x + 1.0, per);
  return mix(mix(hash21(vec2(x0, i.y)), hash21(vec2(x1, i.y)), f.x), mix(hash21(vec2(x0, i.y+1.0)), hash21(vec2(x1, i.y+1.0)), f.x), f.y); }
vec3 bump(vec3 n, vec3 wp, float h){     // tilt n by the slope of height h (cm)
  vec3 dx = dFdx(wp), dy = dFdy(wp), r1 = cross(dy, n), r2 = cross(n, dx); float det = dot(dx, r1);
  vec3 g = sign(det)*(dFdx(h)*r1 + dFdy(h)*r2); return normalize(abs(det)*n - g + n*1e-6); }
// u 0..1 around, v cm along, r radius in cm → ridge height 0..1; faded out where it would be finer than a pixel
float ridges(float u, float v, float r, vec3 wp){
  float per = max(3.0, floor(6.2832*r/${g(A.ridgeWidth)})), x = u*per;
  float wob = ringNoise(vec2(x*0.5, v*0.045), max(1.0, floor(per*0.5)))*1.4;
  float a = ringNoise(vec2(x + 0.0, v/${g(A.ridgeLength)} + wob), per), b = ringNoise(vec2(x*2.0, v/${g(A.ridgeLength * 0.4)} + 7.0 + wob), per*2.0);
  float k = smoothstep(0.15, 0.75, a*0.68 + b*0.32), px = length(fwidth(wp));
  return mix(0.62, k, clamp(1.5 - px/${g(A.ridgeWidth * 0.8)}, 0.0, 1.0)); }
vec3 barkNormal(vec3 n, vec3 wp, float h){ float px = length(fwidth(wp)); return bump(n, wp, h*${g(A.ridgeDepth)}*clamp(1.3 - px/${g(A.ridgeWidth * 0.5)}, 0.0, 1.0)); }
float barkShade(float h){ return mix(${g(A.crevice)}, ${g(A.crest)}, h); }
`,
  };
};
