// Workshop of landmarks.js: faceted stone, water ribbons, hanging plants, sprites, movable solids. No numbers of taste here: they are in ART there.
import { createRuns, boxVisible } from '../gfx/cull.js';
import { growthPrograms, MAT } from './fence.js';
import { TAU, lerp, add, sub, mul, unit, cross, len, sphereDir, ico, lumps, createGeo, attributes } from './_veg.js';

// ═════════════ Geometry ═════════════
const baked = (kit, geo, layout, reach) => {           // interleaved buffer + frustum runs; reach(data, vertex, add) says where a vertex can be
  const { data, index } = geo.data(), stride = layout.reduce((n, [, s]) => n + s, 0), buffer = kit.buffer(data);
  const m = kit.mesh({ attributes: attributes(buffer, layout), index });
  const runs = createRuns(index.length / 3, (t, put) => { for (let c = t * 3; c < t * 3 + 3; c++) reach(data, index[c] * stride, put); });
  return { draw: f => runs(f, (first, n) => m.range(first * 3, n * 3)), triangles: index.length / 3, dispose() { m.dispose(); kit.gl.deleteBuffer(buffer); } };
};

// Flat-shaded stone and earth. Vertex: position, normal, [tone −1..1, strata 0..1, light 0..1, grass 0..1], palette
export const PAL = { rock: 0, mud: 1, masonry: 2 };
export function createFacets(rnd) {
  const g = createGeo(11), BALL = [ico(1), ico(2)]; let S = { tone: 0, strata: 0, ao: 1, green: 1, pal: 0 };
  const spread = (k = 1) => (rnd() * 2 - 1) * k;
  const api = {
    set(o) { S = { ...S, ...o }; return api; }, get tris() { return g.tris; },
    tri(a, b, c, ao = [S.ao, S.ao, S.ao], tone = S.tone) {
      const n = unit(cross(sub(b, a), sub(c, a))), v = (p, k) => g.vert(p, n, [tone, S.strata, k, S.green], S.pal); g.tri(v(a, ao[0]), v(b, ao[1]), v(c, ao[2])); return api;
    },
    quad(a, b, c, d, ao = [S.ao, S.ao, S.ao, S.ao], tone = S.tone) { return rnd() < 0.5 ? api.tri(a, b, c, [ao[0], ao[1], ao[2]], tone).tri(a, c, d, [ao[0], ao[2], ao[3]], tone) : api.tri(a, b, d, [ao[0], ao[1], ao[3]], tone).tri(b, c, d, [ao[1], ao[2], ao[3]], tone); },
    // A squared block of rock. at(s, d, z) maps along, inwards, up to the world; its face is dressed in 2 × 2 uneven facets.
    block(at, s0, s1, z0, z1, d0, depth, { chamfer = 10, bulge = 8, jitter = 0.1, edge = 0.5, foot = 1, facet = 0.22, open = false, skew = 0, lean = 0 } = {}) {   // open: seen from the side; skew: one end this much further back than the other; lean: the same for the top
      const w = s1 - s0, h = z1 - z0, j = jitter, sm = lerp(s0, s1, 0.5 + spread(0.2)), zm = lerp(z0, z1, 0.5 + spread(0.2)), c = Math.min(chamfer, w * 0.3, h * 0.3), base = S.tone, put = at; at = (s, d, z) => put(s, d + (d < d0 + depth - 1 ? skew * ((s - s0) / w - 0.5) + lean * (z - z0) / h : 0), z);
      const grid = [z0, zm, z1].map((z, a) => [s0, sm, s1].map((s, b) => { const mid = (a === 1) + (b === 1); return at(s + (b - 1) * -c * 0.55 + spread(w * j * 0.15), d0 + (mid === 2 ? -bulge * (0.4 + rnd()) : mid ? spread(c * 0.4) : c * 0.5 + rnd() * c * 0.4), z + (a - 1) * -c * 0.55 + spread(h * j * 0.15)); }));
      const rim = [[s0, z0], [sm, z0], [s1, z0], [s1, zm], [s1, z1], [sm, z1], [s0, z1], [s0, zm]], inner = [[0, 0], [0, 1], [0, 2], [1, 2], [2, 2], [2, 1], [2, 0], [1, 0]].map(([a, b]) => grid[a][b]);
      const R = rim.map(([s, z]) => at(s, d0 + c * 1.5 + spread(c * 0.3), z)), B = rim.map(([s, z]) => at(s, d0 + depth, z)), lo = z => (z === z0 ? foot : 1);
      for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) api.quad(grid[a][b], grid[a][b + 1], grid[a + 1][b + 1], grid[a + 1][b], [a, a, a + 1, a + 1].map((q, i) => (q === 1 && [b, b + 1, b + 1, b][i] === 1 ? 1 : 0.86) * (q ? 1 : foot)), base + spread(facet));
      for (let i = 0; i < 8; i++) { const k = (i + 1) % 8; api.quad(inner[i], inner[k], R[k], R[i], [0.86 * lo(rim[i][1]), 0.86 * lo(rim[k][1]), edge, edge], base + 0.15); api.quad(R[i], R[k], B[k], B[i], rim[i][1] === z1 && rim[k][1] === z1 ? [0.95, 0.95, 0.85, 0.85] : open ? [edge, edge, 0.8, 0.8] : [edge, edge, 0.2, 0.2], base + (open ? spread(facet) : 0)); }
      return api;
    },
    boulder(c, r, { flat = 0.8, yaw = rnd() * TAU, stretch = 1.15, level = r > 34 ? 1 : 0, sunk = 0.25, facet = 0.25 } = {}) {   // c on the ground; `sunk` of its radius is below it
      const ball = level ? BALL[0] : ico(1), s = rnd() * 30, cy = Math.cos(yaw), sy = Math.sin(yaw), cuts = Array.from({ length: 7 }, () => [sphereDir(rnd), 0.62 + 0.22 * rnd()]), base = S.tone;
      const P = ball.pos.map(p => { let f = 1.04 + 0.16 * lumps(p, s, 1.9); for (const [m, d] of cuts) { const k = p[0] * m[0] + p[1] * m[1] + p[2] * m[2]; if (k * f > d) f = d / k; } const x = p[0] * f * r * stretch, y = p[1] * f * r; return [c[0] + x * cy - y * sy, c[1] + x * sy + y * cy, c[2] + Math.max(p[2] * f * flat + flat - sunk, -0.1) * r]; });
      for (const t of ball.tri) { const q = t.map(i => P[i]); if (q.every(p => p[2] <= c[2] - r * 0.09)) continue; api.tri(...q, q.map(p => lerp(0.45, 1, Math.min(1, Math.max(0, (p[2] - c[2]) / (r * 0.6))))), base + spread(facet)); }
      return api;
    },
    mesh: kit => baked(kit, g, [[0, 3], [1, 3], [2, 4], [3, 1]], (d, o, put) => put(d[o], d[o + 1], d[o + 2], 0.1)),
  };
  return api;
}

// Smooth curve through points, sampled about every `step` cm: [{ p, t tangent, s distance }]
export function trace(points, step) {
  const at = (i, t) => { const q = k => points[Math.min(points.length - 1, Math.max(0, k))], [a, b, c, d] = [q(i - 1), q(i), q(i + 1), q(i + 2)]; return b.map((_, k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t)); };
  const P = []; for (let i = 0; i + 1 < points.length; i++) { const n = Math.max(1, Math.round(len(sub(points[i + 1], points[i])) / step)); for (let k = 0; k < n; k++) P.push(at(i, k / n)); } P.push(points[points.length - 1]);
  let s = 0; return P.map((p, i) => { if (i) s += len(sub(p, P[i - 1])); return { p, s, t: unit(sub(P[Math.min(P.length - 1, i + 1)], P[Math.max(0, i - 1)])) }; });
}

// Water. Vertex: centre, side (to the edge), [cm along, −1..1 across, kind, 0..1 fade at the ends]. kind 0 stream, 1 fall, 2 sludge
export function createWater() {
  const g = createGeo(10);
  return {
    ribbon(path, half, kind, { side = null, ends = [30, 30], across = [-1, -0.5, 0, 0.5, 1] } = {}) {
      const last = path[path.length - 1].s; let prev = null;
      for (const q of path) {
        const w = typeof half === 'function' ? half(q.s / last) : half, e = side || unit([q.t[1], -q.t[0], 0]), fade = Math.min(1, ends[0] ? q.s / ends[0] : 1, ends[1] ? (last - q.s) / ends[1] : 1);
        const row = across.map(v => g.vert(q.p, mul(e, w), [q.s, v, kind, Math.max(0, fade)])); if (prev) for (let i = 0; i + 1 < row.length; i++) g.quad(prev[i], prev[i + 1], row[i + 1], row[i]); prev = row;
      }
    },
    disc(c, r, kind, n = 18) { const o = g.vert(c, [0, 0, 0], [0, 0, kind, 1]), rim = Array.from({ length: n }, (_, i) => { const a = i / n * TAU, k = r * (1 + 0.14 * Math.sin(3 * a + c[0]) + 0.07 * Math.sin(5 * a)); return g.vert(c, [Math.cos(a) * k, Math.sin(a) * k, 0], [k * Math.cos(a), 1, kind, 1]); }); rim.forEach((v, i) => g.tri(o, v, rim[(i + 1) % n])); },
    get tris() { return g.tris; },
    mesh: kit => baked(kit, g, [[0, 3], [1, 3], [2, 4]], (d, o, put) => put(d[o], d[o + 1], d[o + 2], Math.hypot(d[o + 3], d[o + 4], d[o + 5]) + 1)),
  };
}

// Hanging greenery: willow whips and creepers. Vertex: root, place on the stem, leaf offset, colour, [0..1 along, prog it starts, span, phase], [how much of its length is there when bare, 1 on the stem]
export function createHanging(rnd) {
  const g = createGeo(18), spread = (k = 1) => (rnd() * 2 - 1) * k;
  return {
    strand(P, { width, leaf, gap, th, span, stem, colors, bare, wide = 0.3 }) {        // P: points from the root down
      const T = trace(P, 16), root = P[0], L = T[T.length - 1].s, ph = rnd(), put = (p, o, c, s, woody = 0) => g.vert(root, p, o, c, [s / L, th, span, ph], [bare, woody]);
      let prev = null; T.forEach(q => { const w = width * (1 - 0.7 * q.s / L), a = ph * TAU, e = [Math.cos(a), Math.sin(a), 0], row = [put(q.p, mul(e, w), stem, q.s, 1), put(q.p, mul(e, -w), stem, q.s, 1)]; if (prev) g.quad(prev[0], prev[1], row[1], row[0]); prev = row; });
      for (let s = gap * (0.5 + rnd()); s < L; s += gap * (0.7 + 0.6 * rnd())) {
        const i = Math.max(1, T.findIndex(q => q.s >= s)), f = (s - T[i - 1].s) / (T[i].s - T[i - 1].s || 1), p = add(T[i - 1].p, sub(T[i].p, T[i - 1].p), f), a = rnd() * TAU, z = leaf * (0.7 + 0.6 * rnd()) * (1 - 0.35 * s / L);
        const d = unit(add([Math.cos(a) * 0.75, Math.sin(a) * 0.75, -0.35 + spread(0.3)], T[i].t, 0.6)), e = unit(cross(d, [Math.sin(a), -Math.cos(a), 0.4])), k = rnd(), c = colors[0].map((v, j) => lerp(v, colors[1][j], k)), tip = c.map(v => v * 1.15);
        const A = put(p, [0, 0, 0], c, s), B = put(p, add(mul(d, z * 0.36), e, z * wide), c, s), C = put(p, mul(d, z), tip, s), D = put(p, add(mul(d, z * 0.36), e, -z * wide), c, s); g.quad(A, B, C, D);
      }
    },
    get tris() { return g.tris; },
    mesh: (kit, sway) => baked(kit, g, [[0, 3], [1, 3], [2, 3], [3, 3], [4, 4], [5, 2]], (d, o, put) => { put(d[o], d[o + 1], d[o + 2], sway * 0.3); put(d[o + 3], d[o + 4], d[o + 5], sway + 14); }),
  };
}

// ═════════════ Programs ═════════════
export function noiseBlock(gl, rnd) {                   // 32³ random bytes, repeating
  const t = gl.createTexture(), P = (k, v) => gl.texParameteri(gl.TEXTURE_3D, k, v); gl.bindTexture(gl.TEXTURE_3D, t); gl.texImage3D(gl.TEXTURE_3D, 0, gl.RG8, 32, 32, 32, 0, gl.RG, gl.UNSIGNED_BYTE, new Uint8Array(65536).map(() => rnd() * 256));
  P(gl.TEXTURE_MIN_FILTER, gl.LINEAR); P(gl.TEXTURE_MAG_FILTER, gl.LINEAR); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) P(k, gl.REPEAT); gl.bindTexture(gl.TEXTURE_3D, null); return t;
}
export function createPrograms(kit, A) {
  const G = kit.glsl, two = p => `mix(${G(p.polluted)}, ${G(p.restored)}, uProg)`, R = A.rock, W = A.water, H = A.hanging;
  const near = 'gl_Position.z = max(gl_Position.z, -gl_Position.w);';       // taller than the shadow map is deep: still casts
  // Timber, iron, painted metal, bark, glass: the look of fence.js's materials, on pieces that may move (the pattern stays with the piece, vO; light and
  // fog follow the world, vW). Each layer of noise is only worked out where it is large enough on screen to be seen.
  const O = A.wood, V = A.window, NOISE = `uniform highp sampler3D uNoise;                 // smooth noise looked up in a small tiling block: a fetch where the sum would be eight hashes
float n3(vec3 p){ vec3 i = floor(p), f = p - i; f = f*f*(3.0 - 2.0*f); return texture(uNoise, (i + f + 0.5)/32.0).r; }
vec2 n3b(vec3 p){ vec3 i = floor(p), f = p - i; f = f*f*(3.0 - 2.0*f); return texture(uNoise, (i + f + 0.5)/32.0).rg; }
float n2(vec2 p){ return n3(vec3(p, 0.37)); }
`;
  const place = `uniform mat4 uModel; layout(location=0) in vec3 aPos;`;
  const solid = {
    color: kit.program('landmarks', `${place} layout(location=1) in vec3 aN; layout(location=2) in vec4 aL; layout(location=3) in vec4 aM;
out vec3 vW; out vec3 vO; out vec3 vN; out vec3 vL; out float vAo; flat out float vSeed; flat out vec3 vMat;
void main(){ vO = aPos; vec4 w = uModel*vec4(aPos, 1.0); vW = w.xyz; vN = mat3(uModel)*aN; vL = aL.xyz; vSeed = aL.w; vMat = aM.xyz; vAo = aM.w; gl_Position = uVP*w; }`, `
in vec3 vW; in vec3 vO; in vec3 vN; in vec3 vL; in float vAo; flat in float vSeed; flat in vec3 vMat; out vec4 o;
${NOISE}
void main(){
  float det = max(length(dFdx(vW)), length(dFdy(vW))), f1 = 1.0 - smoothstep(0.25, 1.0, det*1.2), f2 = 1.0 - smoothstep(0.25, 1.0, det*3.0);      // 1 close up … 0 where that grain would shimmer
  int id = int(vMat.x + 0.5); vec3 n = normalize(vN), c = vec3(0.012, 0.010, 0.009), glow = vec3(0.0); float gloss = 0.0, power = 20.0, mossy = 0.0;
  if (id == ${MAT.wood}) {
    float sd = vSeed, ring = 0.5, fib = 0.5, knot = 0.0, crack = 0.0, g; vec2 bq = n3b(vec3(vL.x*0.032 + sd, vL.yz*0.34)); float broad = bq.x;
    if (f1 > 0.0) {                                                        // rings, knots and cracks only where they can be made out
      float cell = floor(vL.x/50.0 + sd), kx = (cell - sd + 0.25 + 0.5*hash21(vec2(cell, sd)))*50.0, ka = hash21(vec2(cell, sd + 5.0))*6.283, kl = length(vL.yz);
      vec2 kd = vec2((vL.x - kx)*0.42, length(vL.yz - vec2(cos(ka), sin(ka))*min(kl, 9.0))), pith = (fract(vec2(sd*7.13, sd*3.71)) - 0.5)*9.0 + (broad - 0.5)*3.0; float kn = dot(kd, kd);
      ring = mix(0.5, 0.5 + 0.5*sin((length(vL.yz - pith) + 2.4*exp(-kn*0.13))*${G(O.ringScale)} + bq.y*7.0), f1); knot = exp(-kn*0.55)*0.8*f1;
      crack = (1.0 - smoothstep(0.0, 0.035, abs(n3(vec3(vL.x*0.022 + sd*5.0, vL.yz*0.95)) - 0.5)))*smoothstep(0.4, 0.6, broad)*f1*mix(0.8, 0.45, uProg);
    }
    if (f2 > 0.0) fib = mix(0.5, n3(vec3(vL.x*0.09 + sd*3.0, vL.yz*3.4)), f2);
    g = smoothstep(0.2, 0.8, 0.30*ring + 0.34*fib + 0.36*broad);
    c = mix(mix(${G(O.polluted[0])}, ${G(O.polluted[1])}, g), mix(${G(O.restored[0])}, ${G(O.restored[1])}, g), uProg)*(1.0 + vMat.y*${G(O.tint)});
    c = mix(mix(c, ${G(O.knot)}, knot), ${G(O.crack)}, crack);
    if (uProg < 1.0) c = mix(c, ${G(O.soot)}, smoothstep(0.42, 0.95, n3(vec3(vO.xy*0.14, vO.z*0.028) + sd)*0.75 + 0.25*broad)*${G(O.sootAmount)}*(1.0 - uProg)*(1.0 - uProg*0.5));
    c *= mix(0.6, 1.0, smoothstep(0.0, 34.0, vW.z)); gloss = 0.03; power = 14.0; mossy = 1.0;
  } else if (id == ${MAT.iron}) { c = mix(${G(A.iron[0])}, ${G(A.iron[1])}, smoothstep(0.35, 0.75, n3(vO*0.5))*(0.9 - 0.4*uProg)); gloss = 0.2; mossy = 0.2; }
  else if (id == ${MAT.rope}) { c = ${G(A.rope)}*mix(0.45, 0.8, uProg); mossy = 0.4; }
  else if (id == ${MAT.paint}) {                                            // flaking paint over rust
    float a = n3(vO*0.05 + 7.0), b = n3(vO*0.24 + 3.0), r = f1 > 0.0 ? mix(0.5, n3(vO*1.3), f1) : 0.5;
    int k = int(vMat.y + 0.5); vec3 col = k == 0 ? ${G(A.paint[0])} : k == 1 ? ${G(A.paint[1])} : k == 2 ? ${G(A.paint[2])} : ${G(A.paint[3])};
    float m = smoothstep(-0.04, 0.04, a*0.45 + b*0.38 + r*0.17 - 1.0 + ${two(A.rustAmount)});
    c = mix(col*mix(0.70, 1.0, uProg)*(0.85 + 0.3*b), mix(${G(A.rust[0])}, ${G(A.rust[1])}, clamp(b*0.8 + r*0.6 - 0.15, 0.0, 1.0)), m); gloss = mix(0.16, 0.04, m); power = 30.0; mossy = 0.85;
  } else if (id == ${MAT.bark}) {
    float r = n3(vec3(vL.x*0.05, vL.yz*0.42)), plate = smoothstep(0.0, 0.16, abs(r - 0.5))*0.8; c = mix(mix(${G(A.bark.polluted[0])}, ${G(A.bark.polluted[1])}, plate), mix(${G(A.bark.restored[0])}, ${G(A.bark.restored[1])}, plate), uProg); mossy = 1.0;
  } else if (id == ${MAT.glass}) {
    float on = smoothstep(${G(V.from)}, ${G(V.full)}, uProg), dirt = n3(vL*0.12); c = mix(vec3(0.020, 0.022, 0.022), vec3(0.09, 0.05, 0.02), on)*(0.5 + dirt); gloss = 0.06 + 0.2*on; power = 60.0;
    glow = ${G(V.color)}*${G(V.power)}*on*(0.55 + 0.5*dirt)*(0.92 + 0.08*sin(uTime*2.1 + 3.0*dirt));
  } else if (id == ${MAT.soil}) { c = ${G(A.soil)}*(0.7 + 0.6*n3(vO*0.24))*(1.0 + 0.5*uProg); mossy = 1.3; }
  float spread = smoothstep(${G(A.moss.from)}, ${G(A.moss.full)}, uProg);
  if (mossy > 0.0 && spread > 0.0) {                                       // tops, the side away from the sun, and low down
    float where = 0.46*max(n.z, 0.0) + 0.24*max(-dot(n.xy, normalize(uSunDir.xy)), 0.0) + 0.10*(1.0 - smoothstep(0.0, 45.0, vW.z)), a = n3(vO*0.075), b = n3(vO*0.33);
    float m = smoothstep(0.0, 0.14, where*0.8 + 0.5 + (a*0.6 + b*0.4 - 0.5)*1.25 - 1.0 + ${G(A.moss.amount)}*spread*mossy)*min(1.0, spread*3.0);
    c = mix(c, mix(${G(A.moss.color[0])}, ${G(A.moss.color[1])}, b*0.65 + a*0.35), m); gloss *= 1.0 - m;
  }
  float sun = dot(n, uSunDir), sh = sun > 0.0 && vAo > 0.2 ? sunShadow(vW, n) : 0.0, ao = vAo*mix(0.45, 1.0, smoothstep(0.0, 22.0, vW.z)); vec3 v = normalize(uEye - vW);
  vec3 lum = shade(c, n, sh*mix(0.3, 1.0, vAo)) - c*hemisphere(n)*(1.0 - ao);
  lum += uSunColor*sh*vAo*gloss*pow(max(dot(n, normalize(v + uSunDir)), 0.0), power) + hemisphere(reflect(-v, n))*gloss*ao*pow(1.0 - max(dot(n, v), 0.0), 4.0)*0.5;
  o = vec4(applyFog(lum + glow, vW), 1.0);
}`),
    depth: kit.program('landmarks shadow', `${place} void main(){ gl_Position = uSunVP*uModel*vec4(aPos, 1.0); ${near} }`, 'void main(){}'),
  };

  const facetVS = m => `layout(location=0) in vec3 aPos; layout(location=1) in vec3 aN; layout(location=2) in vec4 aK; layout(location=3) in float aPal;
out vec3 vW; out vec3 vN; out vec4 vK; flat out int vP; void main(){ vW = aPos; vN = aN; vK = aK; vP = int(aPal + 0.5); gl_Position = ${m}*vec4(aPos, 1.0); ${m === 'uVP' ? '' : near} }`;
  const facet = {
    color: kit.program('landmarks stone', facetVS('uVP'), `${NOISE} in vec3 vW; in vec3 vN; in vec4 vK; flat in int vP; out vec4 o;
void main(){
  vec3 n = normalize(vN); if (dot(n, uEye - vW) < 0.0) n = -n;
  float far = length(uEye - vW), fine = 1.0 - smoothstep(${G(R.fine[0])}, ${G(R.fine[1])}, far);
  vec2 q = vW.xy + vW.z*vec2(0.61, -0.47);
  float big = n2(q*0.011), mid = n2(q*0.06), f = fine > 0.0 ? mix(0.5, n2(q*0.42), fine) : 0.5;
  float t = clamp(0.5 + vK.x*0.5 + (big - 0.5)*0.35 + (mid - 0.5)*0.30 + (f - 0.5)*0.35, 0.0, 1.0);
  vec3 c = vP == ${PAL.mud} ? ${two({ polluted: A.mud.polluted, restored: A.mud.restored })}*(0.7 + 0.6*t)
         : vP == ${PAL.masonry} ? mix(${two(A.masonry.dark)}, ${two(A.masonry.light)}, t) : mix(${two(R.dark)}, ${two(R.light)}, t);
  if (vK.y > 0.0) {                                                        // beds in the rock: bands of uneven thickness, a little tilted
    float z = vW.z + dot(vW.xy, vec2(${G(R.dip[0])}, ${G(R.dip[1])})) + ${G(R.wander)}*(0.5 + 0.25*sin(vW.x*0.013 + vW.y*0.007) + 0.25*sin(vW.y*0.011 - vW.x*0.005));
    float u = z*${G(R.bands[0])}, k = floor(u); u -= k; vec2 b12 = texture(uNoise, vec3((k + u*u*(3.0 - 2.0*u) + 0.5)/32.0, 0.234, 0.547)).rg; float b = b12.x, b2 = b12.y;      // both kinds of bed from one look
    c = mix(c, ${two(R.band)}*(0.8 + 0.4*t), vK.y*${G(R.bandAmount)}*smoothstep(0.56, 0.66, b)); c *= 1.0 - vK.y*${G(R.bedShade)}*smoothstep(0.62, 0.74, b2);
  }
  float up = smoothstep(0.35, 0.8, n.z + (mid - 0.5)*0.5);
  c = mix(c, ${G(R.dust)}, up*${G(R.dustAmount)}*(1.0 - uProg)*vK.w);
  float grow = smoothstep(${G(R.grass.from)}, ${G(R.grass.full)}, uProg + (big - 0.5)*0.30), side = smoothstep(0.55, 0.9, mid*0.6 + big*0.5)*0.55;       // grass on the ledges, moss in patches down the faces
  c = mix(c, mix(${G(R.grass.color[0])}, ${G(R.grass.color[1])}, clamp(mid*0.7 + f*0.6 - 0.15, 0.0, 1.0)), clamp(up + side*(1.0 - up), 0.0, 1.0)*grow*vK.w);
  float ao = vK.z, sh = dot(n, uSunDir) > 0.0 ? sunShadow(vW, n)*mix(${G(R.sunInCracks)}, 1.0, smoothstep(0.3, 0.9, ao)) : 0.0;
  o = vec4(applyFog(shade(c, n, sh) - c*hemisphere(n)*(1.0 - ao), vW), 1.0);
}`),
    depth: kit.program('landmarks stone shadow', facetVS('uSunVP'), 'void main(){}') };

  const hangVS = m => `layout(location=0) in vec3 aRoot; layout(location=1) in vec3 aPos; layout(location=2) in vec3 aOff; layout(location=3) in vec3 aCol; layout(location=4) in vec4 aG; layout(location=5) in vec2 aBare;
out vec3 vW; out vec3 vC;
void main(){
  float g = smoothstep(aG.y, aG.y + aG.z, uProg), reach = mix(aBare.x, 1.0, g), t = aG.x*reach;
  float w = uTime*${G(H.speed)} + aRoot.x*0.011 + aRoot.y*0.013; vec2 sway = vec2(sin(w + aG.w*2.5), cos(w*0.83 + aG.w*3.1))*0.6 + vec2(sin(w*2.3 + aG.w*6.3), 0.0)*0.25;
  vec3 p = aRoot + (aPos - aRoot)*reach + aOff*mix(aBare.y*step(0.01, aBare.x), 1.0, g); p.xy += sway*t*t*${G(H.sway)};
  vW = p; vC = mix(${G(H.dead)}, aCol, g); gl_Position = ${m}*vec4(p, 1.0); ${m === 'uVP' ? '' : near}
}`;
  const hang = {
    color: kit.program('landmarks greenery', hangVS('uVP'), `in vec3 vW; in vec3 vC; out vec4 o;
void main(){ vec3 n = normalize(cross(dFdx(vW), dFdy(vW)) + vec3(0.0, 0.0, 1e-6)); if (dot(n, uEye - vW) < 0.0) n = -n; n = normalize(n + vec3(0.0, 0.0, 0.7));
  float sh = sunShadow(vW + uSunDir*6.0, uSunDir); o = vec4(applyFog(shade(vC, n, sh) + vC*uSunColor*sh*${G(H.glow)}*max(dot(normalize(vW - uEye), uSunDir)*0.6 + 0.4, 0.0), vW), 1.0); }`),
    depth: kit.program('landmarks greenery shadow', hangVS('uSunVP'), 'void main(){}') };

  const water = kit.program('landmarks water', `layout(location=0) in vec3 aC; layout(location=1) in vec3 aS; layout(location=2) in vec4 aU; out vec3 vW; out vec4 vU; out vec3 vS; out float vOn;
void main(){ float clean = smoothstep(${G(W.from)}, ${G(W.full)}, uProg), fall = smoothstep(${G(W.fallFrom)}, ${G(W.fallFull)}, uProg);
  vOn = aU.z > 1.5 ? 1.0 - smoothstep(${G(W.sludgeGone[0])}, ${G(W.sludgeGone[1])}, uProg) : aU.z > 0.5 ? fall : clean; vU = aU; vS = normalize(aS + vec3(1e-5));
  vW = aC + aS*aU.y*(aU.z > 0.5 ? mix(0.25, 1.0, vOn) : mix(0.55, 1.0, vOn)); gl_Position = uVP*vec4(vW, 1.0); }`, `${NOISE} in vec3 vW; in vec4 vU; in vec3 vS; in float vOn; out vec4 o;
void main(){
  if (vOn <= 0.0) discard; float kind = vU.z, edge = 1.0 - smoothstep(0.72, 1.0, abs(vU.y) + 0.25*(n2(vec2(vU.x*0.05, vU.y*2.0 + 9.0)) - 0.5)); vec3 v = normalize(uEye - vW), c; float a;
  if (kind > 0.5 && kind < 1.5) {                                          // the fall: strands that thin out and gather
    float t = uTime, s = n2(vec2(vU.y*7.0, vU.x*0.010 - t*1.5))*0.55 + n2(vec2(vU.y*19.0 + 5.0, vU.x*0.022 - t*2.6))*0.45;
    c = mix(${G(W.fall[0])}, ${G(W.fall[1])}, smoothstep(0.25, 0.75, s))*(uSunColor*${G(W.fallSun)} + hemisphere(vec3(0.0, 0.0, 1.0))); a = edge*vU.w*mix(0.35, 0.95, smoothstep(0.2, 0.7, s))*smoothstep(0.0, 0.5, vOn);
  } else {
    float t = uTime*(kind > 1.5 ? 0.15 : 1.0); vec2 q = vec2(vU.x*0.035 - t*1.1, vU.y*1.8), e = vec2(0.12, 0.0);
    #define WAVE(p) (n2(p) + 0.5*n2((p)*vec2(2.1, 2.7) - vec2(t*0.9, 3.0)))
    float h = WAVE(q), along = (WAVE(q + e.xy) - h)/0.12, over = (WAVE(q + e.yx) - h)/0.12; vec3 side = vS, dir = vec3(-side.y, side.x, 0.0);
    vec3 n = normalize(vec3(0.0, 0.0, 1.0) - dir*along*${G(W.ripple)} - side*over*${G(W.ripple)}*0.6), r = reflect(-v, n); r.z = abs(r.z);
    float fr = 0.03 + 0.97*pow(1.0 - max(dot(n, v), 0.0), 5.0), sh = sunShadow(vW, vec3(0.0, 0.0, 1.0));
    vec3 body = kind > 1.5 ? ${G(W.sludge)} : mix(${G(W.murky)}, ${G(W.clear)}, smoothstep(0.35, 0.85, uProg));
    c = lit(body, vec3(0.0, 0.0, 1.0), vW) + mix(uFogColor, uZenith, smoothstep(0.0, 0.6, r.z))*fr + uSunColor*sh*pow(max(dot(r, uSunDir), 0.0), 180.0)*${G(W.glint)}*(kind > 1.5 ? 0.15 : 1.0);
    c += (uSunColor*sh*0.3 + uSkyAmbient)*smoothstep(1.02, 1.25, h)*${G(W.foam)}*(kind > 1.5 ? 0.0 : 1.0); a = edge*vU.w*vOn*(kind > 1.5 ? 0.95 : mix(${G(W.alpha)}, 1.0, fr));
  }
  o = vec4(applyFog(c, vW), a);
}`);

  // Sprites: one instance each. kind 0 water drop, 1 mist, 2 sludge drop. [x y z, fall height], [kind, phase, size, seconds per cycle]
  const sprite = kit.program('landmarks drops', `layout(location=0) in vec2 aQ; layout(location=1) in vec4 iA; layout(location=2) in vec4 iB; out vec2 vQ; out float vA; flat out float vKind; out vec3 vW;
void main(){
  float t = fract(uTime/iB.w + iB.y), kind = iB.x; vec3 p = iA.xyz; vec2 s = vec2(iB.z); vA = 1.0;
  if (kind > 0.5 && kind < 1.5) { p += vec3(sin(iB.y*40.0)*t*60.0, cos(iB.y*31.0)*t*60.0, iA.w*t); s *= 0.6 + 0.9*t; vA = sin(t*3.1416)*smoothstep(${G(W.fallFrom)}, ${G(W.fallFull)}, uProg)*${G(W.mist)}; }
  else { float hang = 0.35, f = max(0.0, t - hang)*iB.w, drop = 490.0*f*f; p.z -= drop; vA = step(drop, iA.w)*smoothstep(0.0, 0.2, t); s.y *= 1.0 + min(f*5.0, 3.0);
    vA *= kind > 1.5 ? 1.0 - smoothstep(${G(W.sludgeGone[0])}, ${G(W.sludgeGone[1])}, uProg) : smoothstep(${G(W.drips[0])}, ${G(W.drips[1])}, uProg); }
  vQ = aQ; vKind = kind; vW = p + uCamRight*aQ.x*s.x + (kind > 0.5 && kind < 1.5 ? uCamUp : vec3(0.0, 0.0, 1.0))*aQ.y*s.y; gl_Position = vA <= 0.0 ? vec4(0.0, 0.0, -9.0, 1.0) : uVP*vec4(vW, 1.0);
}`, `in vec2 vQ; in float vA; flat in float vKind; in vec3 vW; out vec4 o;
void main(){ float d = dot(vQ, vQ), a = vKind > 0.5 && vKind < 1.5 ? exp(-d*3.0) - 0.05 : 1.0 - smoothstep(0.5, 1.0, d); if (a <= 0.0) discard;
  vec3 c = vKind > 1.5 ? ${G(W.sludge)}*1.6 : ${G(W.fall[1])}; o = vec4(applyFog(c*(uSunColor*0.35 + hemisphere(vec3(0.0, 0.0, 1.0))), vW), a*vA*(vKind > 0.5 && vKind < 1.5 ? 1.0 : 0.85)); }`);
  return { solid, facet, hang, water, sprite, growth: growthPrograms(kit, 'landmarks growth') };
}

// ═════════════ Growth, in world coordinates ═════════════
export function createPlanter(g, rnd, C, mix3) {        // g: fence.js createGrowth
  const spread = (k = 1) => (rnd() - 0.5) * 2 * k, pick = a => a[Math.floor(rnd() * a.length)];
  const api = {
    tuft(p, h, blades = 8, th = lerp(C.grass[0], C.grass[1], rnd())) {
      g.set({ kind: 0, span: 0.3, phase: 0, anchor: p, th });
      for (let i = 0; i < blades; i++) {
        const a = i * 2.4 + rnd(), d = [Math.cos(a), Math.sin(a), 0], s = [-d[1], d[0], 0], L = h * (0.6 + 0.7 * rnd()), out = L * (0.25 + 0.5 * rnd()), w = h * 0.045 * (0.8 + rnd() * 0.5), o = add(add(p, d, h * 0.12 * rnd()), [0, 0, -1.5]);
        const m = add(add(o, d, out * 0.35), [0, 0, L * 0.62]), t = add(add(o, d, out), [0, 0, L]), n = unit([d[0], d[1], 0.9]); g.set({ color: mix3(C.grassColor[0], C.grassColor[1], rnd()) });
        g.tri(add(o, s, w), add(o, s, -w), add(m, s, w * 0.8), n, n, n, [0.5, 0.5, 0.95]).tri(add(o, s, -w), add(m, s, -w * 0.8), add(m, s, w * 0.8), n, n, n, [0.5, 0.95, 0.95]).tri(add(m, s, w * 0.8), add(m, s, -w * 0.8), t, n, n, n, [0.95, 0.95, 1.3]);
      }
    },
    ivy(path, normal, { th = C.ivy, dense = 3, size = 6, spreadBy = 3, colors = C.ivyColor } = {}) {
      const N = path.length, when = i => th + C.ivySpan * i / N, out = typeof normal === 'function' ? normal : () => normal;
      g.set({ kind: 0, span: 0.1, color: C.stem }).stem(path, size * 0.13, 3, i => g.set({ anchor: path[i], th: when(i) }));
      for (let i = 0; i < N; i++) for (let j = 0; j < dense; j++) {
        const n = unit(add(out(i), [spread(), spread(), spread()], 0.35)), at = add(add(path[i], [spread(), spread(), spread()], spreadBy), n, size * 0.12), d = unit([spread(), spread(), spread() - 0.5]), k = d[0] * n[0] + d[1] * n[1] + d[2] * n[2], z = size * (0.7 + rnd() * 0.6);
        g.set({ anchor: at, th: when(i) + 0.02 + rnd() * 0.06, color: mix3(colors[0], colors[1], rnd()) }).leaf(at, unit(add(add(d, n, -k), n, 0.35)), n, z, z * 0.9);
      }
    },
    flower(p, h, th = C.flowers + rnd() * 0.1, r = 2.6 + rnd() * 1.4) {
      const top = add(p, [spread(h * 0.2), spread(h * 0.2), h]), n = unit([spread(0.5), spread(0.5), 1]), u = unit([n[1], -n[0] - 1e-3, 0]), v = cross(n, u);
      g.set({ kind: 0, span: 0.16, anchor: p, th, color: C.grassColor[0] }).stem([add(p, [0, 0, -1]), add(p, [0, 0, h * 0.55]), top], r * 0.13, 3); g.set({ color: pick(C.petals) });
      for (let i = 0; i < 6; i++) { const a = i / 6 * TAU, d = add(mul(u, Math.cos(a)), v, Math.sin(a)); g.leaf(add(top, n, 0.2), unit(add(d, n, 0.25)), n, r, r * 0.8); }
      g.set({ color: C.heart }).surface(5, 2, (x, y) => { const a = x * TAU, e = y * Math.PI / 2, c = Math.cos(e) * r * 0.32; return add(add(add(top, u, Math.cos(a) * c), v, Math.sin(a) * c), n, 0.3 + Math.sin(e) * r * 0.3); });
    },
    bird(at, heading, spec) {                          // the growth shader turns and dips it along `heading`, packed into the phase
      const S = spec.size, h = ((heading % TAU) + TAU) % TAU, f = [Math.cos(h), Math.sin(h), 0], s = [-f[1], f[0], 0], p = (a, q, z) => add(add([at[0], at[1], at[2] + z * S], f, a * S), s, q * S);
      g.set({ kind: 1, span: 0.12, th: C.birds, anchor: at, phase: (h + TAU * Math.floor(rnd() * 6)) / 40, color: spec.body });
      const egg = (ca, cz, la, lb, lc, tilt, nu, nv, shade) => g.surface(nu, nv, (u, v) => { const e = (v - 0.5) * Math.PI, a = u * TAU, X = Math.sin(e) * la, r = Math.cos(e) * (1 - 0.18 * Math.sin(e)), y = -Math.cos(a) * r * lb, z = Math.sin(a) * r * lc; return p(ca + X * Math.cos(tilt) - z * Math.sin(tilt), y, cz + X * Math.sin(tilt) + z * Math.cos(tilt)); }, shade);
      egg(0, 0.46, 0.44, 0.24, 0.25, 0.45, 12, 8, (u, v) => (u > 0.55 && u < 0.95 && v > 0.35 ? spec.breast : null)); g.set({ color: spec.head }); egg(0.27, 0.77, 0.19, 0.18, 0.18, 0, 10, 6);
      g.set({ color: spec.beak }).stem([p(0.42, 0, 0.77), p(0.6, 0, 0.72)], S * 0.045, 4); g.set({ color: spec.body.map(c => c * 0.6) });
      for (const q of [-1, 1]) g.tri(p(-0.3, 0.09 * q, 0.34), p(-0.3, 0, 0.32), p(-0.78, 0.09 * q, 0.1), [0, 0, 1]);
      for (const q of [-1, 1]) g.tri(p(0.14, q * 0.24, 0.58), p(-0.52, q * 0.12, 0.2), p(-0.1, q * 0.285, 0.32), s.map(c => c * q));
      g.set({ color: spec.beak }); for (const q of [-1, 1]) g.stem([p(0.02, q * 0.09, 0.28), p(0.03, q * 0.09, 0)], S * 0.024, 4);
    },
  };
  return api;
}

// ═════════════ Matrices for the moving pieces (column-major), written into `out` ═════════════
export function place(out, o, yaw = 0, pitch = 0, roll = 0, scale = 1) {   // roll about x, then pitch (nose up) about y, then yaw about z
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
  out[0] = cy * cp * scale; out[1] = sy * cp * scale; out[2] = sp * scale; out[3] = 0;
  out[4] = (-sy * cr - cy * sp * sr) * scale; out[5] = (cy * cr - sy * sp * sr) * scale; out[6] = cp * sr * scale; out[7] = 0;
  out[8] = (sy * sr - cy * sp * cr) * scale; out[9] = (-cy * sr - sy * sp * cr) * scale; out[10] = cp * cr * scale; out[11] = 0;
  out[12] = o[0]; out[13] = o[1]; out[14] = o[2]; out[15] = 1; return out;
}
export const seen = (f, c, r) => boxVisible(f, c[0] - r, c[1] - r, c[2] - r, c[0] + r, c[1] + r, c[2] + r);
export const ALL = new Float32Array(20).map((_, i) => (i % 4 === 3 ? 1 : 0));      // a frustum that holds everything: for meshes already tested whole
