// Props: what was dumped around the clearing, and what stood there before. Everything is outside the fence.
// Two static meshes: solids (which age and grow moss in the shader) and growth (plants, flowers, mushrooms, birds).
import { srgb } from '../look.js';
import { site } from '../layout.js';
import { createBuilder, createGrowth, solidPrograms, growthPrograms, solidPart, signTexture, paintedFace, section, fencePlan, MAT, SIGN } from './fence.js';

const D = Math.PI / 180;
const ART = {
  seed: 407,
  // ── where things stand: cm, yaw in radians
  place: {
    warning: { at: [905, -72], yaw: 1.25 },            // NO DUMPING, facing the clearing
    tyres:   { at: [1035, -98] },
    drums:   { at: [1165, -112], lying: [1262, -92], lyingYaw: 0.35 },
    bags:    { at: [800, 1122] },
    trolley: { at: [945, 1108], yaw: -0.5 },
    pallet:  { at: [700, 1112], yaw: 0.3 },
    trunk:   { at: [1210, 1128], yaw: -0.10 },
    wall:    { x: 1655, y0: 40, y1: 840, tumbled: 230 },             // the last `tumbled` cm have collapsed
    rocks:   { at: [1660, -150] },
    bench:   { at: [-92, 735], yaw: 90 * D },
    birdTable: { at: [-92, 335], yaw: 0.35 },
    shed:    { at: [-190, 1108], yaw: 70 * D },
  },
  // ── painted metal: colour by index
  paint: [srgb(0.16, 0.32, 0.42), srgb(0.62, 0.27, 0.12), srgb(0.70, 0.67, 0.58), srgb(0.46, 0.47, 0.47), srgb(0.62, 0.13, 0.10)],   // blue drum, orange drum, sign plate, bare metal, trolley handle
  rust: [srgb(0.155, 0.09, 0.065), srgb(0.40, 0.235, 0.13)],
  rustAmount: 0.56, reclaim: 0.12,                     // rust cover; extra moss on dump relics when restored
  rubber: srgb(0.075, 0.073, 0.072), rubberDust: srgb(0.27, 0.235, 0.18), dust: 0.55,
  stone: [srgb(0.33, 0.32, 0.30), srgb(0.55, 0.53, 0.49)], stoneRestored: [srgb(0.42, 0.41, 0.39), srgb(0.68, 0.65, 0.58)],
  lichen: srgb(0.66, 0.66, 0.44), lichenAmount: 0.35,
  bag: srgb(0.030, 0.031, 0.036), bagGloss: 0.55,
  bark: [srgb(0.17, 0.145, 0.12), srgb(0.37, 0.315, 0.255)], barkRestored: [srgb(0.20, 0.13, 0.08), srgb(0.46, 0.33, 0.21)],
  straw: srgb(0.66, 0.49, 0.24),
  soil: srgb(0.115, 0.085, 0.06),                      // spill, planter soil, rain-barrel water
  // the ground each prop covers, in its own frame (cm): discs [x, y, radius]; boxes [x, y, half length, half width, turn]
  solid: {
    discs: {
      warning: [[0, 0, 4]], tyres: [[0, 0, 38]], drums: [[0, 0, 31]], birdTable: [[0, 0, 9]],
      bags: [[0, 0, 30], [48, -8, 27], [-46, 6, 28], [22, 34, 29], [-26, 38, 27], [78, 22, 24]],
      rocks: [[0, 0, 80], [-92, 28, 50], [62, -72, 64], [-38, -80, 44], [88, 34, 46], [-24, 74, 28], [-132, -14, 23]],
    },
    boxes: {
      tyres: [[-55, -8, 22, 32, 0.25]], trolley: [[-4, 0, 54, 29]], pallet: [[0, 0, 54, 43]], trunk: [[0, 0, 128, 31]], bench: [[0, 2, 77, 22]],
      shed: [[0, 0, 103, 78], [-46.5, -84, 44, 13], [-67.7, -114, 40, 5, -62 * D], [91, -93, 14, 18], [132, -30, 30, 30]],     // walls, step, open door, leaning tools, barrel
    },
    lyingDrum: [0, 0, 46, 30],
    wall: { steps: 14, bow: 14, half: 21, rubble: 40, ruin: 0.8 },           // pieces it is cut into; its curve; half width; the same where it has collapsed; share of that length that is rubble
  },
  shedTint: { wall: 0.15, roof: -0.65 },               // brightness of the shed's boards and shingles
  // ── the lantern by the shed door
  lantern: { color: srgb(1.0, 0.62, 0.24), power: 3.0, pool: 1.5, reach: 48, window: 0.34 },   // emissive; light on the wall and its radius (cm); glow in the window
  // ── growth: prog at which each begins
  grow: {
    grass: [0.28, 0.42], ivy: 0.40, planter: 0.70, nest: 0.60, mushrooms: 0.50, birds: 0.80, crowsGone: 0.12,
    grassColor: [srgb(0.17, 0.33, 0.08), srgb(0.44, 0.62, 0.17)], ivyColor: [srgb(0.12, 0.31, 0.09), srgb(0.36, 0.56, 0.16)], stem: srgb(0.22, 0.20, 0.08),
    petals: [srgb(0.93, 0.36, 0.52), srgb(0.98, 0.80, 0.22), srgb(0.95, 0.93, 0.88), srgb(0.55, 0.42, 0.86)], heart: srgb(0.85, 0.55, 0.10),
    cap: [srgb(0.70, 0.30, 0.13), srgb(0.86, 0.60, 0.30)], stalk: srgb(0.88, 0.82, 0.68),
    twig: srgb(0.30, 0.20, 0.11), egg: srgb(0.52, 0.76, 0.78),
  },
  tufts: 10,                                           // grass blades per tuft
  // ── birds: body, breast, head, beak
  birds: [
    { size: 12, body: srgb(0.35, 0.26, 0.18), breast: srgb(0.85, 0.34, 0.12), head: srgb(0.36, 0.27, 0.19) },           // robin
    { size: 12, body: srgb(0.18, 0.40, 0.62), breast: srgb(0.95, 0.80, 0.25), head: srgb(0.16, 0.34, 0.60) },           // blue tit
  ],
  crow: { size: 23, body: srgb(0.035, 0.035, 0.045), breast: srgb(0.05, 0.05, 0.06), head: srgb(0.035, 0.035, 0.042) },
  beak: srgb(0.16, 0.13, 0.10),
};

for (const p of Object.values(ART.place)) {             // written for the first level's fence; moved to where the same spot is on this one
  if (p.at) p.at = site(p.at);
  if (p.lying) p.lying = site(p.lying);
  if (p.x) { [p.x, p.y0] = site([p.x, p.y0]); p.y1 = site([p.x, p.y1])[1]; }
}

const TAU = Math.PI * 2, lerp = (a, b, t) => a + (b - a) * t;
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const unit = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); };

const materials = (kit, lamp) => { const G = kit.glsl, A = ART; return `
void extra(int id, inout Surf s, vec3 n){
  float a = n3(vW*0.10 + 7.0), b = n3(vW*0.45 + 3.0), c = mix(0.5, n3(vW*1.9), fine(1.9));
  if (id == ${MAT.paint}) {
    int k = int(vMat.y + 0.5); vec3 col = k == 0 ? ${G(A.paint[0])} : k == 1 ? ${G(A.paint[1])} : k == 2 ? ${G(A.paint[2])} : k == 3 ? ${G(A.paint[3])} : ${G(A.paint[4])};
    float r = a*0.45 + b*0.38 + c*0.17 + 0.16*(1.0 - smoothstep(0.0, 40.0, vW.z)), m = smoothstep(-0.03, 0.03, r - 1.0 + ${G(A.rustAmount)}*mix(1.0, 0.86, uProg));
    float run = smoothstep(0.62, 0.8, n3(vec3(vW.xy*0.5, vW.z*0.03)));
    vec3 rust = mix(${G(A.rust[0])}, ${G(A.rust[1])}, clamp(b*0.7 + c*0.6 - 0.1, 0.0, 1.0));
    s.c = mix(col*mix(0.72, 1.0, uProg)*(0.85 + 0.3*b), rust*1.1, run*0.5); s.c = mix(s.c, rust, m);
    s.h = m*(c - 0.3)*0.12 - (1.0 - m)*0.02; s.gloss = mix(0.45, 0.05, m); s.power = 36.0; s.moss = 1.0 + ${G(A.reclaim)}*2.0;
  } else if (id == ${MAT.rubber}) {
    float tread = smoothstep(0.35, 0.5, abs(fract(vL.x/7.0 + 0.12*sign(vL.z)) - 0.5)*2.0)*smoothstep(0.55, 0.75, vMat.z)*fine(0.5);
    float rings = smoothstep(0.8, 1.0, sin(vL.y*2.4))*fine(0.8)*(1.0 - smoothstep(0.55, 0.75, vMat.z));
    s.c = mix(${G(A.rubber)}, ${G(A.rubberDust)}, smoothstep(0.35, 0.85, a*0.6 + b*0.3 + 0.25*max(n.z, 0.0))*${G(A.dust)}); s.c *= 1.0 - 0.45*tread;
    s.h = -tread*0.7 + rings*0.12; s.gloss = 0.10; s.power = 12.0; s.moss = 1.0 + ${G(A.reclaim)}*1.4;
  } else if (id == ${MAT.stone}) {
    float t = clamp(a*0.45 + b*0.35 + c*0.3 + vMat.y*0.22, 0.0, 1.0);
    s.c = mix(mix(${G(A.stone[0])}, ${G(A.stone[1])}, t), mix(${G(A.stoneRestored[0])}, ${G(A.stoneRestored[1])}, t), uProg);
    float ring = n3(vW*0.23 + 19.0); s.c = mix(s.c, ${G(A.lichen)}, smoothstep(0.66, 0.72, ring + 0.10*c)*${G(A.lichenAmount)}*(0.35 + 0.65*uProg));
    s.c *= 1.0 - 0.4*(1.0 - uProg)*smoothstep(0.45, 0.85, n3(vec3(vW.xy*0.2, vW.z*0.03)));
    s.h = (b*0.8 + c*0.35)*0.55*fine(0.6); s.gloss = 0.05; s.power = 16.0; s.moss = 1.05;
  } else if (id == ${MAT.bag}) {
    vec3 q = vW*vec3(0.15, 0.15, 0.085) + vSeed, e = vec3(0.12, 0.0, 0.0);    // folds: ridged noise, slope taken directly
    #define FOLD(p) (abs(n3(p) - 0.5) + 0.35*abs(n3((p)*2.3 + 5.0) - 0.5))
    float w = FOLD(q); s.grad = (vec3(FOLD(q + e.xyy), FOLD(q + e.yxy), FOLD(q + e.yyx)) - w)/0.12*0.85*fine(0.15);
    float dust = smoothstep(0.35, 1.0, 0.7*max(n.z, 0.0) + 0.5*a + 0.2*b);
    s.c = mix(${G(A.bag)}, ${G(A.rubberDust)}, dust*mix(0.30, 0.75, uProg));
    s.gloss = ${G(A.bagGloss)}*(1.0 - 0.8*dust)*(1.0 - 0.7*uProg); s.power = 26.0; s.moss = 1.0 + ${G(A.reclaim)}*2.6;
  } else if (id == ${MAT.glass}) {
    s.c = vec3(0.02); s.gloss = 0.5; s.power = 60.0;
    s.glow = ${G(A.lantern.color)}*(vMat.y > 0.5 ? ${G(A.lantern.power)}*(0.75 + 0.5*max(dot(n, normalize(uEye - vW)), 0.0)) : ${G(A.lantern.window)}*(0.45 + 0.8*n3(vL*0.07)));
  } else if (id == ${MAT.bark}) {
    float an = atan(vL.z, vL.y)*vMat.z*30.0, ridge = n3(vec3(vL.x*0.05, vL.yz*0.42)), plate = smoothstep(0.0, 0.16, abs(ridge - 0.5));
    s.c = mix(mix(${G(A.bark[0])}, ${G(A.bark[1])}, plate*(0.5 + 0.6*b)), mix(${G(A.barkRestored[0])}, ${G(A.barkRestored[1])}, plate*(0.5 + 0.6*b)), uProg);
    s.h = (plate*1.0 + b*0.3)*fine(0.5); s.gloss = 0.02; s.moss = 1.05;
  } else if (id == ${MAT.straw}) { s.c = ${G(A.straw)}*(0.55 + 0.6*n3(vec3(vL.x*0.05, vL.yz*2.5)*vec3(1.0, 1.0, 1.0)))*mix(0.55, 1.0, uProg); s.moss = 0.2; }
  else if (id == ${MAT.soil}) { s.c = ${G(A.soil)}*(0.7 + 0.6*b)*(1.0 + 0.5*uProg); s.gloss = mix(0.05, 0.5, vMat.z); s.power = 50.0; s.h = b*0.4*(1.0 - vMat.z); s.moss = (1.0 - vMat.z)*1.3; }
  else { s.c = vec3(0.012, 0.010, 0.009); }
}
void finish(inout Surf s){                                                  // the lantern's own small pool of light
  vec3 d = vW - ${G(lamp)}; float f = dot(d, d)/${G(A.lantern.reach * A.lantern.reach)};
  if (f < 9.0) s.glow += s.c*vAo*vAo*${G(A.lantern.color)}*${G(A.lantern.pool)}*exp(-f*1.4)*(0.35 + 0.65*max(dot(normalize(vN), -normalize(d)), 0.0));
}`; };

export function createProps(ctx) {
  const { gl, kit, layout } = ctx, b = createBuilder(ART.seed), g = createGrowth(), rnd = b.rnd, P = ART.place, C = ART.grow, mix3 = kit.mix3;
  const spread = (k = 1) => (rnd() - 0.5) * 2 * k, pick = a => a[Math.floor(rnd() * a.length)], wood = (tint = spread()) => b.set({ mat: MAT.wood, tint, wear: 0.5 });
  const rect = section.rect, round = section.round, iron = () => b.set({ mat: MAT.iron, tint: 0 }), circle = (n, f) => Array.from({ length: n }, (_, i) => f(i / n * TAU));
  const nail = (c, d) => { iron().nail(c, d); };

  // ───────────── growth helpers (world coordinates) ─────────────
  const solids = propSolids(), covered = (x, y) => solids.some(q => { const a = x - q.x, b = y - q.y; return q.hy ? Math.abs(a * q.c + b * q.s) < q.hx && Math.abs(b * q.c - a * q.s) < q.hy : a * a + b * b < q.hx * q.hx; });
  function tuft(x, y, z = 0, h = 20, blades = ART.tufts, th = lerp(C.grass[0], C.grass[1], rnd())) {
    const hidden = z === 0 && covered(x, y);           // on the ground inside a prop: drawn by lot like the rest, but left out
    g.set({ kind: 0, span: 0.3, phase: 0, anchor: [x, y, z], th });
    for (let i = 0; i < blades; i++) {
      const a = i * 2.4 + rnd(), d = [Math.cos(a), Math.sin(a), 0], s = [-d[1], d[0], 0], L = h * (0.6 + 0.7 * rnd()), out = L * (0.25 + 0.45 * rnd()), w = 0.7 + rnd() * 0.5;
      const o = [x + d[0] * 2.5 * rnd(), y + d[1] * 2.5 * rnd(), z - 1.5], m = add(add(o, d, out * 0.35), [0, 0, L * 0.62]), t = add(add(o, d, out), [0, 0, L]), n = unit([d[0], d[1], 0.9]);
      g.set({ color: mix3(C.grassColor[0], C.grassColor[1], rnd()) });
      if (!hidden) g.tri(add(o, s, w), add(o, s, -w), add(m, s, w * 0.8), n, n, n, [0.5, 0.5, 0.95]).tri(add(o, s, -w), add(m, s, -w * 0.8), add(m, s, w * 0.8), n, n, n, [0.5, 0.95, 0.95]).tri(add(m, s, w * 0.8), add(m, s, -w * 0.8), t, n, n, n, [0.95, 0.95, 1.3]);
    }
  }
  const tufts = (c, r, n, h) => { for (let i = 0; i < n; i++) { const a = i / n * TAU + rnd() * 0.6, k = r * (0.9 + rnd() * 0.35); tuft(c[0] + Math.cos(a) * k, c[1] + Math.sin(a) * k, 0, h * (0.7 + rnd() * 0.6)); } };
  function ivy(path, out, th = C.ivy, dense = 3, size = 5.5) {       // path of world points, out(i) the surface normal there
    const N = path.length, when = i => th + 0.28 * i / N;
    g.set({ kind: 0, span: 0.1, color: C.stem }).stem(path, 0.7, 4, i => g.set({ anchor: path[i], th: when(i) }));
    for (let i = 0; i < N; i++) for (let j = 0; j < dense; j++) {
      const n = unit(add(out(i), [spread(), spread(), spread()], 0.35)), at = add(add(path[i], [spread(), spread(), spread()], 2.6), n, 0.6);
      const d = unit([spread(), spread(), spread() - 0.5]), k = d[0] * n[0] + d[1] * n[1] + d[2] * n[2], sz = size * (0.7 + rnd() * 0.6);
      g.set({ anchor: at, th: when(i) + 0.02 + rnd() * 0.06, color: mix3(C.ivyColor[0], C.ivyColor[1], rnd()) }).leaf(at, unit(add(add(d, n, -k), n, 0.35)), n, sz, sz * 0.9);
    }
  }
  function flower(x, y, z, h, th = C.planter + rnd() * 0.08) {
    const top = [x + spread(h * 0.22), y + spread(h * 0.22), z + h], n = unit([top[0] - x + 0.35 * h, top[1] - y + 0.25 * h, h * 1.1]), r = 2.6 + rnd() * 1.4;
    g.set({ kind: 0, span: 0.16, anchor: [x, y, z], th, color: C.grassColor[0] }).stem([[x, y, z - 1], [lerp(x, top[0], 0.35), lerp(y, top[1], 0.35), z + h * 0.55], top], 0.35, 3);
    for (const k of [0.3, 0.5]) { const a = rnd() * TAU; g.set({ color: C.grassColor[1] }).leaf([lerp(x, top[0], k * 0.6), lerp(y, top[1], k * 0.6), z + h * k], [Math.cos(a), Math.sin(a), 0.6], [0, 0, 1], 5, 2); }
    const u = unit([n[1], -n[0], 0]), v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]], col = pick(C.petals);
    g.set({ color: col }); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU, d = add(u.map(q => q * Math.cos(a)), v, Math.sin(a)); g.leaf(add(top, n, 0.2), unit(add(d, n, 0.25)), n, r, r * 0.8); }
    g.set({ color: C.heart }).surface(6, 3, (p, q) => { const a = p * TAU, e = q * Math.PI / 2, c = Math.cos(e) * r * 0.32; return add(add(add(top, u, Math.cos(a) * c), v, Math.sin(a) * c), n, 0.3 + Math.sin(e) * r * 0.3); });
  }
  function mushroom(c, h, th) {
    const r = h * (0.42 + rnd() * 0.2), lean = [spread(0.15), spread(0.15)], at = (k, z, a) => [c[0] + lean[0] * z + Math.cos(a) * k, c[1] + lean[1] * z + Math.sin(a) * k, c[2] + z];
    g.set({ kind: 0, span: 0.2, anchor: c, th, color: C.stalk }).surface(5, 1, (u, v) => at(h * (0.16 - 0.04 * v), v * h * 0.8 - 1, u * TAU));
    const cap = mix3(C.cap[0], C.cap[1], rnd()), prof = [[0, 0.72], [0.9, 0.66], [1, 0.72], [0.86, 0.90], [0.5, 1.05], [0.0, 1.1]];
    g.set({ color: cap }).surface(8, 5, (u, v) => { const q = Math.min(4.999, Math.max(0, v * 5)), i = Math.floor(q), f = q - i; return at(r * lerp(prof[i][0], prof[i + 1][0], f), h * lerp(prof[i][1], prof[i + 1][1], f), u * TAU); }, (u, v) => (v < 0.2 ? C.stalk : null));
  }
  function bird(at, heading, spec, kind) {             // chunky: egg body, round head, wedge tail, two legs
    const S = spec.size, h = ((heading % TAU) + TAU) % TAU, phase = (h + TAU * Math.floor(rnd() * 6)) / 40, f = [Math.cos(h), Math.sin(h), 0], s = [-f[1], f[0], 0], crow = kind === 2;
    const p = (a, q, z) => add(add([at[0], at[1], at[2] + z * S], f, a * S), s, q * S);
    g.set({ kind, span: crow ? 0.25 : 0.12, th: crow ? C.crowsGone + rnd() * 0.1 : C.birds + rnd() * 0.05, anchor: at, phase, color: spec.body });
    const slope = crow ? 0.55 : 0.45, egg = (ca, cz, la, lb, lc, tilt, nu, nv, shade) => g.surface(nu, nv, (u, v) => { const e = (v - 0.5) * Math.PI, a = u * TAU, X = Math.sin(e) * la, r = Math.cos(e) * (1 - 0.18 * Math.sin(e)), y = -Math.cos(a) * r * lb, z = Math.sin(a) * r * lc; return p(ca + X * Math.cos(tilt) - z * Math.sin(tilt), y, cz + X * Math.sin(tilt) + z * Math.cos(tilt)); }, shade);
    egg(0, 0.44, 0.44, 0.24, 0.25, slope, 12, 8, (u, v) => (u > 0.55 && u < 0.95 && v > 0.35 ? spec.breast : null));
    for (const q of [-1, 1]) { g.set({ color: spec.body.map(c => c * 0.72) }); const a = p(0.16, q * 0.225, 0.56), t = p(-0.50, q * 0.10, 0.16), m = p(-0.12, q * 0.275, 0.30), o = p(-0.14, q * 0.22, 0.50), n = unit(add(s.map(c => c * q), [0, 0, 1], 0.25)); g.tri(a, m, o, n).tri(m, t, o, n); }
    g.set({ color: spec.head }); const hz = crow ? 0.66 : 0.76, ha = crow ? 0.36 : 0.27; egg(ha, hz, 0.19, 0.18, 0.18, 0, 10, 6, (u, v) => (!crow && u > 0.6 && u < 0.9 && v > 0.45 ? spec.breast : null));
    g.set({ color: ART.beak }); const L = crow ? 0.30 : 0.16, w = crow ? 0.055 : 0.04, tip = p(ha + 0.16 + L, 0, hz - 0.05), B = [p(ha + 0.15, w, hz), p(ha + 0.15, 0, hz + w * 1.3), p(ha + 0.15, -w, hz), p(ha + 0.15, 0, hz - w * 1.3)];
    B.forEach((q, i) => { const r = B[(i + 1) % 4], n = unit(add(add(q, r).map((c, j) => c / 2 - p(ha + 0.15, 0, hz)[j]), f, 0.2 * S * w)); g.tri(q, r, tip, n); });
    for (const q of [-1, 1]) { const e = p(ha + 0.095, q * 0.155, hz + 0.045), n = s.map(c => c * q); g.set({ color: [0.004, 0.004, 0.004] }).surface(6, 3, (u, v) => { const a = u * TAU, r = 0.028 * S * Math.cos(v * 1.57); return add(add(add(e, f, Math.cos(a) * r), [0, 0, Math.sin(a) * r]), n, Math.sin(v * 1.57) * 0.03 * S); }); }
    g.set({ color: spec.body.map(c => c * 0.6) }); const T = [p(-0.30, 0.08, 0.32), p(-0.30, -0.08, 0.32), p(-0.74, -0.10, 0.08), p(-0.74, 0.10, 0.08)], dn = 0.035 * S, U = T.map(q => add(q, [0, 0, dn]));
    const up = unit(add([0, 0, 1], f, -0.5)); g.tri(U[0], U[1], U[2], up).tri(U[0], U[2], U[3], up).tri(T[0], T[1], T[2], up.map(c => -c)).tri(T[0], T[2], T[3], up.map(c => -c)); T.forEach((q, i) => { const j = (i + 1) % 4, n = [s, f.map(c => -c), s.map(c => -c), f][0]; g.tri(q, T[j], U[j], n).tri(q, U[j], U[i], n); });
    g.set({ color: ART.beak }); for (const q of [-1, 1]) { g.stem([p(0.02, q * 0.09, 0.26), p(0.03, q * 0.09, 0.0)], S * 0.022, 4); for (const t of [-0.35, 0, 0.35]) g.stem([p(0.03, q * 0.09, 0.012), p(0.14, q * 0.09 + t * 0.14, 0.008)], S * 0.018, 3); }
  }
  const crows = [];                                    // perches found while building: { at, heading }

  // ───────────── dump relics ─────────────
  { // NO DUMPING: a dented plate on a bent post, facing local -y
    const { at, yaw } = P.warning; b.at([at[0], at[1], 0], { yaw: yaw - Math.PI / 2 - Math.PI / 2 + 0.0, roll: 0, pitch: 0 }, () => {
      b.set({ mat: MAT.paint, tint: 3 }).tube([[0, 0, -12], [0, 0, 20], [1.5, 1, 60], [5, 3, 100], [11, 6, 138], [15, 8, 158]], 2.5, 8);
      b.at([10, 1.6, 124], { roll: -0.08, pitch: -0.20 }, () => {
        b.set({ mat: MAT.paint, tint: 2 }).box([0, 0, 0], [100, 1.6, 55], { bevel: 0.6 });
        paintedFace(b, [0, -1.15, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], 97, 52.5, SIGN.warning, 1);
        for (const z of [-20, 20]) nail([0, -1.2, z], [0, -1, 0]);
        crows.push({ at: b.world([-28, 0, 28.6]), heading: 2.6 });
      });
    });
    tufts([at[0], at[1]], 7, 4, 24);
    ivy(Array.from({ length: 26 }, (_, i) => { const t = i / 25, a = t * 15, z = t * 92; return [at[0] + Math.cos(a) * 3.4, at[1] + Math.sin(a) * 3.4, z]; }), i => { const a = i / 25 * 15; return [Math.cos(a), Math.sin(a), 0.2]; }, C.ivy, 3, 5);
  }
  function tyre(o, turn, R = 33, w = 10.5) {
    b.at(o, turn, () => { b.set({ mat: MAT.rubber, tint: 0 });
      const sec = v => { const a = v * TAU, c = Math.cos(a), s = Math.sin(a), e = 0.55; return [R - 11 + 11 * Math.sign(c) * Math.pow(Math.abs(c), e), w * Math.sign(s) * Math.pow(Math.abs(s), e)]; };
      for (const [v0, v1, tread] of [[-0.11, 0.11, 1], [0.11, 0.89, 0]]) { b.set({ wear: tread });
        b.grid(34, tread ? 3 : 11, (u, v) => { const [r, z] = sec(lerp(v0, v1, v)), a = u * TAU; return [Math.cos(a) * r, Math.sin(a) * r, z]; }, { closed: false, local: (u, v, p) => [u * 210, Math.hypot(p[0], p[1]), p[2]] }); }
      b.set({ wear: 0 });
    });
  }
  { // three tyres, slipping
    const [x, y] = P.tyres.at; tyre([x, y, 10], { yaw: 0.3 }); tyre([x + 5, y - 4, 31], { yaw: 1.2, pitch: 0.03 }); tyre([x - 5, y + 3, 53.5], { yaw: 2.6, pitch: -0.13, roll: 0.07 }, 32);
    tyre([x - 55, y - 8, 29], { yaw: 0.25, pitch: 1.18, roll: 0 }, 33);
    b.set({ mat: MAT.soil, wear: 0 }).at([x - 5, y + 3, 53.5], { pitch: -0.13, roll: 0.07 }, () => b.grid(18, 4, (u, v) => { const a = u * TAU, r = 24 * (1 - v); return [Math.cos(a) * r, Math.sin(a) * r, 2.5 + 3 * v + Math.sin(a * 3) * 0.5 * r / 24]; }));
    for (let i = 0; i < 17; i++) { const a = i * 2.4, r = 20 * Math.sqrt((i + 0.4) / 17); flower(x - 5 + Math.cos(a) * r, y + 3 + Math.sin(a) * r, 56, 13 + rnd() * 13); }
    for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; tuft(x - 5 + Math.cos(a) * 17, y + 3 + Math.sin(a) * 17, 56, 13, 7, C.planter - 0.06); }
    ivy(Array.from({ length: 24 }, (_, i) => { const t = i / 23, a = 0.7 + t * 2.3; return [x + Math.cos(a) * 34.5, y + Math.sin(a) * 34.5, 4 + t * 52]; }), i => { const a = 0.7 + i / 23 * 2.3; return [Math.cos(a), Math.sin(a), 0.2]; });
    tufts([x, y], 38, 11, 20); tufts([x - 62, y - 8], 20, 4, 18); crows.push({ at: [x - 5 + 18, y + 3 + 12, 64.5], heading: 2.2 });
  }
  function drum(tint, dents) {                         // stands on local z = 0, 88 tall
    const R = 29, prof = [[0, 3], [R - 2.5, 3], [R - 2.5, 0], [R + 0.4, 0], [R + 0.4, 2.2], [R - 0.6, 3.2]];
    for (const z of [29, 58]) prof.push([R - 0.6, z - 3], [R + 1.1, z - 0.9], [R + 1.1, z + 0.9], [R - 0.6, z + 3]);
    prof.push([R - 0.6, 84.8], [R + 0.4, 85.8], [R + 0.4, 88], [R - 2.5, 88], [R - 2.5, 85.5], [0, 85.5]);
    const P2 = []; prof.forEach((p, i) => { P2.push(p); const q = prof[i + 1]; if (q && Math.abs(q[1] - p[1]) > 15) for (let k = 1; k < 4; k++) P2.push([lerp(p[0], q[0], k / 4), lerp(p[1], q[1], k / 4)]); if (i > 0 && i < prof.length - 1 && (i < 6 || i > 13)) P2.push(p); });
    b.set({ mat: MAT.paint, tint }).lathe(P2, 32, { squash: (p, a) => { let k = 1; for (const [da, dz, w, deep] of dents) { const d = Math.atan2(Math.sin(a - da), Math.cos(a - da)) * 29, z = p[2] - dz; k -= deep * Math.exp(-(d * d + z * z * 0.7) / (w * w)); } return [p[0] * k, p[1] * k, p[2]]; } });
    b.box([10, 12, 86], [7, 7, 2.4], { bevel: 0.8 });
  }
  {
    const [x, y] = P.drums.at, [lx, ly] = P.drums.lying, yaw = P.drums.lyingYaw;
    b.at([x, y, -4], { yaw: 0.4, pitch: 0.045 }, () => { drum(0, [[1.2, 66, 15, 0.16], [2.9, 20, 12, 0.10], [0.2, 44, 10, 0.09]]); crows.push({ at: b.world([-6, 4, 85.8]), heading: 1.9 }); });
    b.at([lx - Math.cos(yaw) * 44, ly - Math.sin(yaw) * 44, 26], { yaw, pitch: -Math.PI / 2 + 0.03 }, () => b.at([0, 0, 0], { yaw: 0 }, () => { b.at([0, 0, 0], { pitch: Math.PI }, () => b.at([0, 0, -88], {}, () => drum(1, [[0.4, 40, 16, 0.18], [2.4, 70, 11, 0.12]]))); }));
    b.set({ mat: MAT.soil, tint: 0, wear: 0.7 }).at([lx - Math.cos(yaw) * 74, ly - Math.sin(yaw) * 74 + 6, -0.6], { yaw }, () => b.grid(30, 4, (u, v) => { const a = u * TAU, r = (1 - v) * (30 + 7 * Math.sin(a * 3 + 1) + 4 * Math.sin(a * 5)); return [Math.cos(a) * r * 1.25, Math.sin(a) * r * 0.8, 2.1 * Math.min(1, v * 3)]; }));
    b.set({ wear: 0.5 }); tufts([x, y], 32, 8, 22); for (let i = 0; i < 9; i++) { const t = i / 8 - 0.5, s = i % 2 ? 1 : -1; tuft(lx + Math.cos(yaw) * t * 90 - Math.sin(yaw) * 27 * s, ly + Math.sin(yaw) * t * 90 + Math.cos(yaw) * 27 * s, 0, 22); }
    ivy(Array.from({ length: 30 }, (_, i) => { const t = i / 29, a = 0.5 + t * 2.9; return [x + Math.cos(a) * 31.5, y + Math.sin(a) * 31.5, 3 + t * 74]; }), i => { const a = 0.5 + i / 29 * 2.9; return [Math.cos(a), Math.sin(a), 0.1]; });
    ivy(Array.from({ length: 24 }, (_, i) => { const t = i / 23, a = -0.4 + t * 3.0, w = Math.sin(a) * 31, q = -30 + t * 45; return [lx + Math.cos(yaw) * q - Math.sin(yaw) * Math.cos(a) * 31, ly + Math.sin(yaw) * q + Math.cos(yaw) * Math.cos(a) * 31, Math.max(1, 26 + w)]; }), i => { const a = -0.4 + i / 23 * 3; return [-Math.sin(yaw) * Math.cos(a), Math.cos(yaw) * Math.cos(a), Math.sin(a)]; }, C.ivy + 0.05);
  }
  { // bin bags, heaped
    const [x, y] = P.bags.at, bag = (dx, dy, dz, r, h, tip) => b.at([x + dx, y + dy, dz], { yaw: rnd() * TAU, pitch: tip }, () => {
      const s = rnd() * 9; b.set({ mat: MAT.bag, tint: 0 });
      b.grid(24, 13, (u, v) => { const a = u * TAU, e = v * Math.PI, neck = Math.pow(v, 6); let k = Math.pow(Math.sin(Math.min(e, Math.PI * 0.94)), 0.62); k *= 1 + 0.07 * Math.sin(3 * a + s) + 0.05 * Math.sin(5 * a - s * 2 + v * 4) + 0.09 * neck * Math.cos(9 * a) + 0.035 * Math.sin(11 * a + v * 9 + s); const z = h * (0.5 - 0.5 * Math.cos(e)); return [Math.cos(a) * r * k, Math.sin(a) * r * k, z * (1 - 0.06 * Math.sin(2 * a + s))]; });
      b.set({ mat: MAT.bag }).grid(12, 4, (u, v) => { const a = u * TAU, r2 = 2.2 + 7 * v * v * (1 + 0.35 * Math.cos(5 * a)); return [Math.cos(a) * r2 + v * 2, Math.sin(a) * r2, h * 0.965 + v * 9]; });
    });
    for (const q of [[0, 0, -4, 30, 46, 0], [48, -8, -4, 27, 40, 0.15], [-46, 6, -4, 28, 42, -0.12], [22, 34, -4, 29, 44, 0.1], [-26, 38, -4, 27, 38, 0], [20, 10, 30, 25, 36, 0.3], [-20, 14, 29, 24, 35, -0.35], [72, 22, -4, 21, 30, 0.9]]) bag(...q);
    crows.push({ at: [x + 24, y + 6, 70], heading: -1.7 }); tufts([x + 6, y + 14], 64, 15, 24);
    for (let k = 0; k < 4; k++) { const a0 = -2.7 + k * 0.75, N = 22; ivy(Array.from({ length: N }, (_, i) => { const t = i / (N - 1), r = 68 * (1 - t * 0.8), a = a0 + Math.sin(t * 5 + k) * 0.18; return [x + 5 + Math.cos(a) * r, y + 14 + Math.sin(a) * r * 0.85, 3 + 60 * Math.pow(Math.sin(t * Math.PI / 2), 0.8)]; }), () => unit([Math.cos(a0), Math.sin(a0), 1]), C.ivy + 0.04 * k, 4, 6.5); }
  }
  { // shopping trolley, half sunk
    const { at, yaw } = P.trolley, line = (p, q, r = 0.5, n = 4) => b.tube([p, q], r, n), metal = (t = 3) => b.set({ mat: MAT.paint, tint: t });
    b.at([at[0], at[1], -16], { yaw, pitch: -0.20, roll: 0.17 }, () => {
      const z0 = 38, z1 = 82, X = (t, e) => (e < 0 ? lerp(-40, -46, t) : lerp(34, 48, t)), Y = t => lerp(20, 27, t), corner = (t, i) => [[X(t, -1), -Y(t)], [X(t, 1), -Y(t) * 0.86], [X(t, 1), Y(t) * 0.86], [X(t, -1), Y(t)]][i % 4], at3 = (t, i, f) => { const p = corner(t, i), q = corner(t, i + 1); return [lerp(p[0], q[0], f), lerp(p[1], q[1], f), lerp(z0, z1, t)]; };
      metal(); for (let k = 0; k <= 5; k++) { const t = k / 5; for (let i = 0; i < 4; i++) line(at3(t, i, 0), at3(t, i, 1), k === 5 ? 1.2 : 0.55, k === 5 ? 6 : 4); }
      for (let i = 0; i < 4; i++) { const n = i % 2 ? 7 : 13; for (let k = 0; k < n; k++) line(at3(0, i, k / n), at3(1, i, k / n), k ? 0.42 : 0.9, k ? 4 : 6); }
      for (let k = 1; k < 8; k++) { const y = lerp(-20, 20, k / 8) * 0.93; line([-40, y, z0], [34, y, z0], 0.42); } for (let k = 1; k < 6; k++) { const x = lerp(-40, 34, k / 6); line([x, -18, z0], [x, 18, z0], 0.42); }
      for (const s of [-1, 1]) { b.tube([[-46, s * 26, 84], [-56, s * 26, 94], [-61, s * 25, 97]], 1.3, 6); b.tube([[-44, s * 22, z0], [-42, s * 21, 16], [-20, s * 20, 13], [36, s * 17, 13], [37, s * 17, z0]], 1.4, 6); }
      metal(4).bar([-61, -27, 97], [-61, 27, 97], round(2.1, 9), { cap: 0.6 });
      for (const [wx, wy] of [[-34, -21], [-34, 21], [32, -18], [32, 18]]) { b.set({ mat: MAT.rubber, wear: 0 }).bar([wx, wy - 1.6, 5.5], [wx, wy + 1.6, 5.5], round(5.6, 14), { cap: 0.8 }); metal().box([wx, wy, 10], [3, 5, 7], { bevel: 0.6 }); }
      crows.push({ at: b.world([-61, 4, 99]), heading: yaw + 3.4 });
      // a nest in the basket, later
      const N = b.world([4, 0, 45]); g.set({ kind: 0, span: 0.15, anchor: N, th: C.nest });
      for (let i = 0; i < 70; i++) { const a = rnd() * TAU, r = 11 + rnd() * 4, z = rnd() * 9, d = 0.5 + rnd() * 0.5, k = 0.6 + rnd() * 0.6; g.set({ color: C.twig.map(c => c * k * 1.3) }); const q = t => [N[0] + Math.cos(a + t) * (r + spread(1.2)), N[1] + Math.sin(a + t) * (r + spread(1.2)), N[2] + z + spread(1.6)]; g.stem([q(-d), q(0), q(d)], 0.55, 3); }
      g.set({ color: C.twig }).surface(14, 3, (u, v) => { const a = u * TAU, r = 13 * v; return [N[0] + Math.cos(a) * r, N[1] + Math.sin(a) * r, N[2] + 1 + 6 * v * v]; });
      for (let i = 0; i < 3; i++) { const a = i * 2.1, c = add(N, [Math.cos(a) * 3.6, Math.sin(a) * 3.6, 4.2]); g.set({ color: C.egg }).surface(8, 6, (u, v) => { const e = (v - 0.5) * Math.PI, r = Math.cos(e) * 2.1; return add(c, [Math.cos(u * TAU) * r, Math.sin(u * TAU) * r, Math.sin(e) * 2.7]); }); }
      for (const [i, f0, up] of [[0, 0.15, 1], [0, 0.72, 1], [1, 0.4, 1]]) { const pts = Array.from({ length: 18 }, (_, k) => b.world(at3(k / 17 * up, i, f0 + 0.08 * Math.sin(k * 0.8)))), n = i ? [0.8, 0, 0.3] : [0.2, -1, 0.3]; ivy(pts, () => n, C.ivy + 0.03, 3, 5.5); }
    });
    tufts(at, 42, 14, 26);
  }
  { // pallet with a broken slat, one end up on a block
    const { at, yaw } = P.pallet; wood(-0.3); b.box([at[0] - 32, at[1] - 8, 7], [22, 26, 18], { rough: 0.06 });
    b.at([at[0], at[1], 9], { yaw, pitch: -0.13, roll: 0.03 }, () => {
      for (const y of [-36, 0, 36]) { wood().box([0, y, 5.5], [104, 8, 8.5], { rough: 0.03 }); }
      for (const x of [-46, 0, 46]) wood().bar([x, -41, 0], [x, 41, 0], rect(10, 2, 0.5), { cap: 0.4 });
      [-46, -28, -9, 10, 29, 46].forEach((x, i) => { wood(); const w = i === 5 ? 10 : 13;
        if (i === 3) { b.bar([x, -41, 11], [x + 1, -6, 11.6], rect(w, 2.1, 0.5), { cap: 0.4, slant: [1.4, 0] }); b.bar([x + 2, 41, 11], [x + 9, 14, 14.5], rect(w, 2.1, 0.5), { cap: 0.4, slant: [-1.2, 0] }); }
        else b.bar([x + spread(1), -41 + spread(1), 11], [x + spread(1), 41 + spread(1), 11], rect(w, 2.1, 0.5), { cap: 0.4, segs: 3, bow: [0, spread(0.5)] });
        for (const y of [-36, 36]) nail([x, y, 12], [0, 0, 1]); });
    });
    tufts(at, 50, 11, 22); for (let i = 0; i < 6; i++) tuft(at[0] + spread(38), at[1] + spread(30), 6, 24);
  }

  // ───────────── natural anchors ─────────────
  { // hollow trunk
    const { at, yaw } = P.trunk, L = 250, wob = (a, x) => 1 + 0.05 * Math.sin(3 * a + 1) + 0.04 * Math.sin(5 * a + x * 0.02) + 0.05 * Math.sin(x * 0.035 + 2), R = x => 31 - x / L * 6;
    b.at([at[0], at[1], 24], { yaw, pitch: -0.012 }, () => {
      const tube = (k0, dir, vN) => b.grid(26, vN, (u, v) => { const x = (v - 0.5) * L, a = u * TAU * dir, r = R(x + L / 2) * wob(a, x) * k0, end = 5 * Math.sin(3 * a) * Math.abs(v * 2 - 1); return [x + end * Math.sign(v - 0.5), Math.cos(a) * r, Math.sin(a) * r]; });
      b.set({ mat: MAT.bark, wear: 1 }); tube(1, 1, 12); b.set({ mat: MAT.wood, tint: -1, ao: () => 0.28 }); tube(0.74, -1, 6); b.set({ ao: null, tint: 0.4 });
      for (const e of [0, 1]) b.grid(26, 2, (u, v) => { const x = (e - 0.5) * L, a = u * TAU * (e ? 1 : -1), r = R(x + L / 2) * wob(a, x) * lerp(1, 0.74, v), q = 5 * Math.sin(3 * a); return [x + q * Math.sign(e - 0.5), Math.cos(a) * r, Math.sin(a) * r]; });
      for (const [x, a, l, r] of [[-60, 1.0, 34, 7], [35, 1.9, 46, 6], [80, 0.5, 26, 5]]) { b.set({ mat: MAT.bark, tint: 0, wear: 0.3 }).bar([x, Math.cos(a) * 20, Math.sin(a) * 20], [x + l * 0.35, Math.cos(a) * (24 + l), Math.sin(a) * (24 + l)], round(r, 9), { segs: 2, cap: 0.8, rough: 0.12, scale: t => 1 - 0.35 * t, slant: [0.7, 0.4] }); }
      for (let i = 0; i < 26; i++) { const c = Math.floor(i / 5), x = -88 + c * 36 + spread(11), a = Math.PI * 1.0 - 0.35 - ((c * 0.37) % 1) * 0.9 + spread(0.16), r = R(x + L / 2) * wob(a, x) - 0.6; mushroom(b.world([x, Math.cos(a) * r, Math.sin(a) * r]), 5 + rnd() * 6, C.mushrooms + rnd() * 0.12); }
      ivy(Array.from({ length: 30 }, (_, i) => { const x = 20 + i * 2.8, a = 3.4 - i * 0.075, r = R(x + L / 2) * wob(a, x) + 0.5; return b.world([x, Math.cos(a) * r, Math.sin(a) * r]); }), i => { const a = 3.4 - i * 0.075; return [0.1, Math.cos(a), Math.sin(a)]; });
    });
    for (let i = 0; i < 16; i++) { const t = (i / 15 - 0.5) * 250, s = i % 2 ? 1 : -1; tuft(at[0] + Math.cos(yaw) * t - Math.sin(yaw) * 30 * s, at[1] + Math.sin(yaw) * t + Math.cos(yaw) * 30 * s, 0, 22); }
  }
  function boulder(x, y, z, r, flat, yaw = rnd() * TAU) {
    const s = rnd() * 40, tint = spread(); b.set({ mat: MAT.stone, tint }).at([x, y, z], { yaw }, () => b.grid(20, 12, (u, v) => {
      const a = u * TAU, e = (v - 0.5) * Math.PI, d = [Math.cos(e) * Math.cos(a), Math.cos(e) * Math.sin(a), Math.sin(e)];
      const k = 1 + 0.11 * Math.sin(d[0] * 2.7 + s) * Math.cos(d[1] * 2.3 + s * 2) + 0.07 * Math.sin(d[2] * 4.5 + d[0] * 3 + s * 3) + 0.03 * Math.sin(d[1] * 9 + s) * Math.sin(d[0] * 8), q = d.map(c => Math.sign(c) * Math.pow(Math.abs(c), 0.82));
      return [q[0] * r * k * 1.18, q[1] * r * k, q[2] * r * k * flat]; }));
  }
  { const [x, y] = P.rocks.at; for (const [dx, dy, z, r, f] of [[0, 0, 30, 72, 0.95], [-92, 28, 14, 46, 0.8], [62, -72, 22, 58, 0.85], [-38, -80, 8, 40, 0.75], [88, 34, 10, 42, 0.8], [-24, 74, 4, 27, 0.75], [-132, -14, 3, 22, 0.8]]) boulder(x + dx, y + dy, z, r, f); tufts([x - 30, y + 10], 100, 14, 26); }
  { // dry-stone wall, collapsed at its far end
    const W = P.wall, len = W.y1 - W.y0, course = 14.5, top = y => { const t = (y - (W.y1 - W.tumbled)) / W.tumbled; return t < 0 ? 6 : Math.max(0, 6 * (1 - t * 1.05) + spread(0.5)); }, X = y => W.x + 14 * Math.sin((y - W.y0) / len * Math.PI);
    b.set({ mat: MAT.dark }).bar([X(W.y0 + 8), W.y0 + 8, 38], [X(W.y0 + 300), W.y0 + 300, 38], rect(20, 74, 2), {}).bar([X(W.y0 + 300), W.y0 + 300, 38], [X(W.y1 - W.tumbled), W.y1 - W.tumbled - 4, 38], rect(20, 74, 2), {});
    const stone = (x, y, z, l, h, d, yaw = 0, roll = 0) => b.set({ mat: MAT.stone, tint: spread() }).at([x, y, z], { yaw: Math.PI / 2 + yaw, roll }, () => b.bar([-l / 2, spread(1.5), spread(0.7)], [l / 2, spread(1.5), spread(0.7)], rect(d, h, Math.min(h * 0.32, 4.5)), { segs: 1, cap: 3, rough: 0.13, slant: [spread(0.12), spread(0.12)], slantA: [spread(0.12), spread(0.12)] }));
    for (let c = 0; c < 6; c++) for (let y = W.y0 - (c % 2) * 12; y < W.y1;) { const l = 22 + rnd() * 26; if (c < top(y + l / 2)) stone(X(y) + spread(1.6), y + l / 2, course * (c + 0.42) - 1, l - 0.9, course + 0.6, 40 - c * 2 + spread(2), spread(0.03), spread(0.03)); y += l; }
    for (let y = W.y0 + 2; y < W.y1 - W.tumbled - 8;) { const l = 8 + rnd() * 7; b.set({ mat: MAT.stone, tint: spread() }).at([X(y), y + l / 2, 6 * course + 9], { yaw: spread(0.08), pitch: spread(0.06) }, () => b.bar([-18, 0, 0], [18, 0, 0], rect(l - 0.6, 20 + rnd() * 5, 3), { segs: 1, cap: 3.5, rough: 0.12, scale: t => 1 - 0.12 * Math.abs(2 * t - 1) })); y += l; }   // cope stones on edge
    for (let i = 0; i < 20; i++) { const y = W.y1 - W.tumbled * 0.8 + rnd() * W.tumbled * 1.05, s = 14 + rnd() * 16; stone(X(W.y1) + spread(1) * 58, y, s * 0.26, s * 1.35, s * 0.7, s, rnd() * 3, spread(0.25)); }
    for (let y = W.y0; y < W.y1; y += 30) tuft(X(y) - 27 + spread(4), y + spread(9), 0, 24);
  }
  { // bench: length along local x, facing local -y
    const { at, yaw } = P.bench; b.at([at[0], at[1], 0], { yaw, roll: 0.012 }, () => {
      for (const x of [-58, 58]) { wood(-0.4).box([x, 0, 19], [8, 34, 46], { bevel: 1.6, rough: 0.03 }); wood(-0.2).bar([x, 15, 30], [x, 25, 84], rect(7, 6, 1.2), { up: [1, 0, 0], cap: 1 }); }
      wood(-0.3).box([0, 2, 22], [108, 5, 7], { bevel: 1.2 });
      for (const y of [-13, 0, 13]) wood().box([0, y, 44.5 + spread(0.3)], [152 + spread(2), 12, 4.6], { bevel: 1.3, segs: 3, bow: [0, -0.5] });
      for (const [y, z] of [[17.5, 62], [20.5, 78]]) wood().bar([-76, y, z], [76, y, z], rect(3.4, 12, 1.1), { up: [0, 0.98, -0.18].map((v, i) => [0, 0.18, 0.98][i]), segs: 3, cap: 0.8, bow: [0, -0.4] });
      for (const x of [-58, 58]) { for (const y of [-13, 0, 13]) nail([x, y, 47], [0, 0, 1]); for (const [y, z] of [[15.6, 62], [18.6, 78]]) nail([x, y, z], [0, -1, 0]); }
    });
    tufts(at, 34, 7, 18);
  }
  let trayTop;
  { // bird table
    const { at, yaw } = P.birdTable; b.at([at[0], at[1], 0], { yaw, pitch: 0.02 }, () => {
      wood(-0.2).bar([0, 0, -10], [0, 0, 122], rect(7.5, 7.5, 1.4), { segs: 2, cap: 0.8 }); for (const a of [0, 1.57, 3.14, 4.71]) wood().bar([Math.cos(a) * 4, Math.sin(a) * 4, 26], [Math.cos(a) * 27, Math.sin(a) * 27, 0], rect(4, 4.5, 0.8), { cap: 0.6 });
      for (const a of [0.78, 2.36, 3.93, 5.5]) wood().bar([Math.cos(a) * 3, Math.sin(a) * 3, 104], [Math.cos(a) * 18, Math.sin(a) * 18, 121], rect(3, 3, 0.6), { cap: 0.4 });
      for (const y of [-15, 0, 15]) wood().box([0, y, 124], [50, 14.6, 2.6], { bevel: 0.7 });
      for (const s of [-1, 1]) { wood().box([0, s * 23, 126.5], [51, 2.4, 6], { bevel: 0.7 }); wood().bar([s * 24, -21.7, 126.5], [s * 24, 21.7, 126.5], rect(2.4, 6, 0.7), { cap: 0.5 }); }
      for (const x of [-20, 20]) for (const y of [-18, 18]) wood().bar([x, y, 124], [x, y, 152], rect(3, 3, 0.6), { cap: 0.4 });
      for (const s of [-1, 1]) for (let k = 0; k < 3; k++) { const t0 = k / 3, y = 27 * (1 - t0) - 4, z = 150 + 19 * t0 + 3; wood(-0.3).bar([-29, s * y, z], [29, s * y, z], rect(12.5, 1.9, 0.6), { up: [0, 0.57 * s * -1 * -1, 0.82], cap: 0.5 }); }
      wood(-0.6).bar([-30, 0, 173.5], [30, 0, 173.5], rect(6, 3, 0.9), { cap: 0.7 });
      trayTop = [b.world([-12, -14, 125.3]), b.world([13, 9, 125.3]), b.world([10, 0, 175])];
    }); tufts(at, 24, 7, 20);
  }

  // ───────────── the shed: front is local -y, ridge along x ─────────────
  let lamp;
  {
    const { at, yaw } = P.shed, w = 100, d = 75, eave = 185, ridge = 246, pitch = Math.atan2(ridge - eave, d), T = ART.shedTint, inside = p => (Math.abs(p[0]) < w - 0.4 && Math.abs(p[1]) < d - 0.4 && p[2] > 0 && p[2] < 250 ? 0.14 : 1);
    const plank = (x0, y0, x1, z0, z1, face) => { wood(T.wall + spread(0.8)); const q = 13.33 - 0.5, c = face === 'y' ? [x0, y0] : [y0, x0]; b.bar([c[0], c[1], z0], [c[0] + spread(0.25), c[1] + spread(0.25), z1], face === 'y' ? rect(2.6, q, 0.55) : rect(q, 2.6, 0.55), { up: [1, 0, 0], flat: true }); };
    b.at([at[0], at[1], 0], { yaw }, () => {
      b.set({ ao: inside }); wood(-0.8).box([0, 0, 3], [2 * w - 4, 2 * d - 4, 8], { bevel: 1 });
      for (let k = 0; k < 15; k++) { const x = -w + 13.33 * (k + 0.5), z0 = -5 + spread(1);
        plank(x, d, 0, z0, eave + 3, 'y');             // back
        if (k >= 1 && k <= 6) plank(x, -d, 0, 172, eave + 3, 'y'); else if (k >= 9 && k <= 12) { plank(x, -d, 0, z0, 94, 'y'); plank(x, -d, 0, 146, eave + 3, 'y'); } else plank(x, -d, 0, z0, eave + 3, 'y'); }
      for (let k = 0; k < 11; k++) { const y = -d + 13.63 * (k + 0.5), z1 = eave + (ridge - eave) * (1 - (Math.abs(y) + 6) / d) - 1; for (const s of [-1, 1]) plank(y, s * w, 0, -5 + spread(1), z1, 'x'); }
      b.set({ ao: null });
      for (const x of [-1, 1]) for (const y of [-1, 1]) wood(-0.3).bar([x * (w + 0.8), y * (d + 0.8), -8], [x * (w + 0.8), y * (d + 0.8), eave - 2], rect(9, 9, 1.4), { segs: 2, cap: 0.8, up: [1, 0, 0] });
      // door frame, door ajar (hinged on the left)
      for (const x of [-89, -4]) wood(0.1).bar([x, -d - 1.8, 0], [x, -d - 1.8, 176], rect(3.4, 6.5, 0.8), { cap: 0.6, up: [1, 0, 0] }); wood(0.1).box([-46.5, -d - 1.8, 176], [96, 4, 7.5], { bevel: 0.9 });
      wood(-0.5).box([-46.5, -d - 9, 2], [88, 24, 8], { bevel: 1.6, rough: 0.05 });         // step
      b.at([-86, -d - 4.6, 0], { yaw: -62 * D }, () => {
        for (let k = 0; k < 6; k++) wood(0.25 + spread(0.6)).bar([6.8 + k * 13.1, 0, 9], [6.8 + k * 13.1, 0, 170], rect(2.6, 12.7, 0.6), { up: [1, 0, 0], segs: 2, cap: 0.6 });
        for (const s of [-1, 1]) { for (const z of [32, 146]) wood(-0.1).box([39.5, s * 2.6, z], [76, 2.6, 10], { bevel: 0.7 }); wood(-0.1).bar([8, s * 2.5, 38], [71, s * 2.5, 140], rect(2.4, 9, 0.7), { cap: 0.6 }); }
        iron().bar([70, -4, 88], [70, -4, 104], round(0.9, 7), { cap: 0.3 }); for (const z of [89, 103]) b.bar([70, 0, z], [70, -4.4, z], round(0.9, 7), { cap: 0.3 });
      });
      for (const z of [32, 146]) iron().bar([-88, -d - 4.3, z], [-80, -d - 5, z], rect(1, 6, 0.3), { cap: 0.3 });
      // window
      const wx = 46.6, wz = 120, ww = 53.3, wh = 52; b.set({ mat: MAT.glass, tint: 0 }).quad([[wx - ww / 2, -d + 0.3, wz - wh / 2], [wx + ww / 2, -d + 0.3, wz - wh / 2], [wx + ww / 2, -d + 0.3, wz + wh / 2], [wx - ww / 2, -d + 0.3, wz + wh / 2]], [0, -1, 0], [[0, 0, 0], [ww, 0, 0], [ww, 0, wh], [0, 0, wh]]);
      for (const s of [-1, 1]) wood(0.3).bar([wx + s * ww / 2, -d - 1.9, wz - wh / 2 - 3], [wx + s * ww / 2, -d - 1.9, wz + wh / 2 + 3], rect(3.6, 6, 0.9), { up: [1, 0, 0], cap: 0.6 });
      wood(0.3).box([wx, -d - 2.1, wz + wh / 2], [ww + 11, 4.2, 6.5], { bevel: 1 }); wood(0.3).box([wx, -d - 4, wz - wh / 2 - 1], [ww + 15, 9, 4], { bevel: 1 });
      wood(0.2).box([wx, -d - 0.7, wz], [ww, 1.8, 2.8], { bevel: 0.5 }); wood(0.2).bar([wx, -d - 0.8, wz - wh / 2], [wx, -d - 0.8, wz + wh / 2], rect(1.8, 2.8, 0.5), { up: [1, 0, 0] });
      // roof: boards, then shingles laid from the eaves up
      const over = 17, slope = (d + over) / Math.cos(pitch), rows = 8, step = slope / rows;
      for (const s of [-1, 1]) {
        const dn = [0, s * Math.cos(pitch), -Math.sin(pitch)], out = [0, s * Math.sin(pitch), Math.cos(pitch)], from = k => add([0, 0, ridge + 3], dn, k);
        b.set({ ao: inside }); wood(-0.9); const m = add(from(slope / 2 - 1), out, -0.6); b.bar(add(m, [-w - 12, 0, 0]), add(m, [w + 12, 0, 0]), rect(slope - 4, 2.4, 0.6), { up: out }); b.set({ ao: null });
        for (let r = 0; r < rows; r++) for (let k = 0; k < 14; k++) {
          const bw = 16.4, x = -w - 13 + bw * (k + 0.5) + (r % 2 ? bw * 0.25 : -bw * 0.25), k1 = slope - r * step + 1.5 + spread(1.3), a = add(from(k1 - step * 1.55), out, 1.0 + rnd() * 0.3), e = add(from(k1), out, 3.4 + rnd() * 0.8);
          a[0] = e[0] = x; e[0] += spread(0.4); if (rnd() < 0.02) continue;
          wood(T.roof + spread(0.5)).bar(a, e, rect(bw - 0.8 - rnd() * 0.8, 1.7, 0.45), { up: out, flat: true });
        }
        for (const x of [-1, 1]) wood(-0.2).bar(add(add([x * (w + 15), 0, ridge + 2], dn, 0), out, -1), add(add([x * (w + 15), 0, ridge + 2], dn, slope + 1), out, -1), rect(2.6, 11, 0.8), { up: out, cap: 0.7 });
        wood(-0.3).bar([-w - 17, s * 4, ridge + 6], [w + 17, s * 4, ridge + 6], rect(11, 2, 0.6), { up: out, cap: 0.6 });
      }
      // rain barrel: bowed staves, three hoops, dark water
      b.at([132, -30, -2], { yaw: 0.2 }, () => {
        const n = 16, r = z => 25 + 5.5 * Math.sin(Math.PI * z / 84);
        for (let i = 0; i < n; i++) { const a = i / n * TAU, c = Math.cos(a), s = Math.sin(a); wood(spread(0.7)).bar([c * 25, s * 25, 0], [c * 25, s * 25, 84 + spread(0.7)], rect(10.6, 2.6, 0.5), { up: [c, s, 0], segs: 4, cap: 0.5, bow: [0, 5.5], scale: t => 0.94 + 0.2 * Math.sin(Math.PI * t) }); }
        for (const z of [10, 42, 74]) iron().grid(28, 3, (u, v) => { const a = u * TAU, q = r(z) + 2.0 + 0.5 * Math.sin(v * Math.PI); return [Math.cos(a) * q, Math.sin(a) * q, z - 2 + v * 4]; });
        b.set({ mat: MAT.soil, wear: 1, tint: 0 }).grid(20, 2, (u, v) => { const a = u * TAU, q = 26.5 * (1 - v); return [Math.cos(a) * q, Math.sin(a) * q, 73]; }); b.set({ wear: 0.5 });
      });
      // spade and spare broom against the front wall
      wood(0.4).bar([82, -d - 27, 30], [86, -d - 3.6, 128], round(1.9, 8), { segs: 2, cap: 0.5 }); wood(0.2).bar([80, -d - 3.6, 129], [92, -d - 3.6, 129], round(1.8, 8), { cap: 0.7 });
      b.set({ mat: MAT.paint, tint: 3 }).at([81.2, -d - 31.6, 11], { roll: -0.235 }, () => b.grid(16, 8, (u, v) => { const a = u * TAU, z = -14 + 36 * v, wide = 10 * Math.min(1, Math.pow(Math.max(0.0, v) * 1.6 + 0.12, 0.6)) * (v > 0.94 ? 0.8 : 1); return [Math.cos(a) * wide, Math.sin(a) * 0.8 + 1.4 * Math.pow(Math.cos(a), 2), z]; }));
      wood(0.5).bar([100, -d - 31, 22], [96, -d - 3.8, 150], round(1.7, 8), { segs: 2, cap: 0.5 });
      b.at([100.5, -d - 33.8, 9], { roll: -0.21 }, () => { wood(-0.2).box([0, 0, 13], [34, 7, 5.5], { bevel: 1.3 }); b.set({ mat: MAT.straw, tint: 0 }); for (let i = 0; i < 15; i++) for (const y of [-2, 0, 2]) b.bar([-15 + i * 2.15, y, 12], [(-15 + i * 2.15) * 1.10 + spread(0.6), y * 1.5, -1.5 + spread(0.8)], round(1.25, 4), { up: [1, 0, 0], flat: true }); });
      // lantern on an iron bracket
      const L = [8, -d - 17, 150]; iron().tube([[8, -d - 1, 164], [8, -d - 8, 171], [8, -d - 17, 171], [8, -d - 17, 167]], 0.9, 6); b.box([8, -d - 1.8, 163], [4, 1.4, 12], { bevel: 0.4 });
      b.tube(circle(12, a => [8 + Math.cos(a) * 3, -d - 17, 164.5 + Math.sin(a) * 3]), 0.45, 5, { closed: true });
      b.at(L, {}, () => {
        iron().lathe([[0, -11], [7.4, -11], [7.4, -11], [7.8, -9.6], [7.0, -8.4], [7.0, -8.4], [0, -8.4]], 14).lathe([[7.2, 8.2], [8.2, 8.2], [8.2, 8.2], [7.6, 9.4], [3.6, 13], [2.4, 13.4], [2.4, 14.6], [0, 14.8]], 14);
        b.set({ mat: MAT.glass, tint: 1 }).lathe([[5.0, -8.4], [6.0, -5], [6.2, 0], [6.0, 5], [5.0, 8.4]], 16); iron(); for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + 0.4; b.bar([Math.cos(a) * 7, Math.sin(a) * 7, -9], [Math.cos(a) * 7, Math.sin(a) * 7, 9], round(0.55, 5), { cap: 0.2 }); }
        lamp = b.world([0, -2, 0]);
      });
      // ivy at the right corner, grass along the walls
      const corner = Array.from({ length: 46 }, (_, i) => { const t = i / 45; return [w + 6.2 + Math.sin(i * 0.5) * 0.6, d - 14 - 50 * t * t + Math.sin(i * 0.45) * 5, 2 + t * 176]; }); ivy(corner.map(b.world), () => [0.94, 0.34, 0].map((v, i) => [Math.cos(yaw), Math.sin(yaw), 0.1][i]), C.ivy, 5, 7);
      for (let i = 0; i < 26; i++) { const t = i / 26 * 700, q = t < 200 ? [t - 100, d + 6] : t < 350 ? [w + 7, d - (t - 200)] : t < 550 ? [w - (t - 350), -d - 7] : [-w - 7, -d + (t - 550)]; if (q[1] < -d && q[0] < 0) continue; const p = b.world([q[0] + spread(4), q[1], 0]); tuft(p[0], p[1], 0, 22); }
    });
  }

  // ───────────── birds ─────────────
  crows.slice(0, 5).filter((_, i) => i !== 1).slice(0, 3).forEach(c => bird(c.at, c.heading, ART.crow, 2));
  const posts = fencePlan(layout), perch = (i, heading, k) => { const p = posts[i % posts.length], t = p.at(p.h - 0.4); bird(t, heading, ART.birds[k], 1); };
  perch(5, 2.0, 0); perch(12, 3.6, 1); perch(18, -1.2, 1); perch(26, 0.4, 0);
  bird(trayTop[0], 0.6, ART.birds[1], 1); bird(trayTop[1], 2.9, ART.birds[0], 1); bird(trayTop[2], -0.4, ART.birds[0], 1);

  const solid = b.mesh(kit), growth = g.mesh(kit);
  return { ...solidPart(ctx, solid, growth, solidPrograms(kit, 'props', materials(kit, lamp)), growthPrograms(kit, 'props growth'), signTexture(gl)), triangles: [solid.triangles, growth.triangles] };
}

// The ground each prop really covers, for small plants: no blade grows inside it, and right up to it they may. Oriented boxes and
// discs { x, y, c, s, hx, hy } (hy 0: a disc of radius hx). propFootprints below is the generous version, for trees and shrubs.
export function propSolids() {
  const P = ART.place, S = ART.solid, W = P.wall, out = [], disc = (x, y, r) => out.push({ x, y, c: 1, s: 0, hx: r, hy: 0 });
  // a box given in a prop's own frame: its place and turn, then centre, half-sizes and turn within it
  const box = ([x, y], yaw, [cx, cy, hx, hy, turn = 0]) => { const c = Math.cos(yaw), s = Math.sin(yaw); out.push({ x: x + c * cx - s * cy, y: y + s * cx + c * cy, c: Math.cos(yaw + turn), s: Math.sin(yaw + turn), hx, hy }); };
  for (const k in S.discs) for (const [dx, dy, r] of S.discs[k]) disc(P[k].at[0] + dx, P[k].at[1] + dy, r);
  for (const k in S.boxes) for (const q of S.boxes[k]) box(P[k].at, P[k].yaw || 0, q);
  box(P.drums.lying, P.drums.lyingYaw, S.lyingDrum);
  const h = (W.y1 - W.y0) / S.wall.steps / 2;
  for (let i = 0; i < S.wall.steps; i++) { const y = W.y0 + (2 * i + 1) * h; box([W.x + S.wall.bow * Math.sin((y - W.y0) / (W.y1 - W.y0) * Math.PI), y], 0, [0, 0, y > W.y1 - W.tumbled * S.wall.ruin ? S.wall.rubble : S.wall.half, h]); }
  return out;
}
// What the props occupy: circles { x, y, r } other parts can keep clear of.
export function propFootprints() {
  const P = ART.place, W = P.wall, out = [];
  for (const [p, r] of [[P.warning, 45], [P.tyres, 85], [P.drums, 45], [{ at: P.drums.lying }, 95], [P.bags, 95], [P.trolley, 75], [P.pallet, 75], [P.rocks, 160], [P.bench, 90], [P.birdTable, 40], [P.shed, 190]]) out.push({ x: p.at[0], y: p.at[1], r });
  for (const t of [-90, 0, 90]) out.push({ x: P.trunk.at[0] + t, y: P.trunk.at[1], r: 60 });
  for (let y = W.y0; y <= W.y1; y += 60) out.push({ x: W.x + 7, y, r: 70 });
  return out;
}
