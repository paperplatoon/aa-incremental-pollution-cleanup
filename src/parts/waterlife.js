// What lives on and in the water once it is clear: lily pads with a few flowers, floating petals, rushes on the near banks, and the
// shadows of small fish in the deep pools. All of it keeps to the rims or lies flat, so that litter in the water stays easy to see;
// a pad that litter comes near drifts out of its way, and dips under where there is no room.
// Everything that moves is a function of the time, except the pads' way back to their places.
import { srgb } from '../look.js';

const ART = {
  clear: { local: 0.55, range: [0.22, 0.85], ringAt: 1.35, ringSamples: 16 },          // how clear a puddle is: as ground.js works it out (water.local, .clear, .ringAt)
  pads: {
    smallest: 55, perArea: 1 / 5200, most: 20,         // smaller radius (cm) from which a puddle has any; pads per cm²; most per puddle
    groups: 3, spread: 0.30, field: [0.13, 0.40],      // they gather in groups along the rim: how many, how wide (rad), at which layout.puddleField
    radius: [5.5, 11.5], gap: 0.8, notch: 0.30, curl: 0.09,        // cm; least water between two, in cm; opening of the cut (rad, half); how far the edge turns up (radii)
    z: 0.55, bob: 0.22, tilt: 0.035, sway: 1.1,        // cm above the ground plane; cm up and down; rad; cm to and fro
    start: [0.55, 0.85], span: 0.15,                   // clearness at which the first and the last begin to grow, and how much more it takes
    room: 2.0, stray: 1.7, ease: 5,                    // cm kept from litter; how far one may be pushed (radii) before it dips under; how fast it moves (1/s)
    top: srgb(0.20, 0.42, 0.14), warm: srgb(0.45, 0.50, 0.17), edge: srgb(0.44, 0.27, 0.16), vein: 0.30, spec: 0.30, power: 50,      // leaf, some paler ones, reddish edge, brightness of the veins, waxy highlight
    shadow: 0.42, shadowOff: 5, shadowSoft: 0.35,      // on the bed: darkness, cm of water it falls through, softness
  },
  flower: {
    perPads: 0.24, atLeast: 1, radius: [4.6, 6.2], z: 1.0,         // share of pads that carry one beside them; per puddle with pads; cm; height
    rings: [[8, 1.0, 0.30], [8, 0.80, 0.72], [6, 0.54, 1.12]], width: 0.34,             // petals, length, how steeply they stand (rad), for each ring; width of a petal
    white: [srgb(0.97, 0.90, 0.90), srgb(0.95, 0.60, 0.72)], pink: [srgb(0.96, 0.66, 0.77), srgb(0.84, 0.24, 0.47)],                    // tip and foot
    pinkShare: 0.65, heart: srgb(0.98, 0.74, 0.16),
  },
  petals: { perPads: 0.7, radius: 1.25, z: 0.42, drift: [16, 0.05] },                   // cm; height; how far they wander (cm) and how fast (rad/s)
  rushes: {
    groups: 2, blades: 7, spread: 5.5, field: [-0.16, -0.05], height: [13, 23], width: 0.55, sway: 1.5,      // per puddle, on the side where flora.js puts no reeds
    foot: srgb(0.10, 0.24, 0.10), tip: srgb(0.40, 0.56, 0.24), edge: 12, start: [0.35, 0.7],
  },
  fish: {
    smallest: 100, perPool: 5, length: [11, 19], width: 0.26, z: 0.17,                // smaller radius (cm) from which a pool has them; cm; share of the length
    reach: 0.40, turn: [5.5, 9], dart: 0.24,           // how far from the middle (radii); seconds from one resting place to the next; share of that spent swimming
    color: srgb(0.02, 0.13, 0.16), dark: 0.62,
  },
};
const TAU = Math.PI * 2, STRIDE = 10;                  // instance: x y z size | yaw tilt tilt tint | grown, unused

export function createWaterlife({ gl, look, layout, kit }) {
  const A = ART, P = A.pads, F = A.flower, R = A.rushes, S = A.fish, g = kit.glsl, { W, H } = layout.world, pools = layout.puddles, NP = pools.length;
  const rnd = layout.rng(90210), span = ([a, b]) => a + (b - a) * rnd(), field = layout.puddleField;

  // ── shapes. Vertex: position 3, normal 3, along 0..1, across −1..1 (a leaf: x y in radii), material (0 leaf, 1 petal, 2 heart, 3 blade)
  const shape = () => ({ v: [], i: [], put(p, n, u, w, m) { this.v.push(...p, ...n, u, w, m); return this.v.length / 9 - 1; } });
  const mesh = (s, buffer) => { const vertices = kit.buffer(new Float32Array(s.v));
    return kit.mesh({ index: new Uint16Array(s.i), attributes: [
      ...[[0, 3, 0], [1, 3, 3], [2, 3, 6]].map(([loc, size, offset]) => ({ loc, size, offset, stride: 9, buffer: vertices })),
      ...[[3, 4, 0], [4, 4, 4], [5, 2, 8]].map(([loc, size, offset]) => ({ loc, size, offset, stride: STRIDE, buffer, divisor: 1 }))] }); };
  function padShape() {
    const s = shape(), n = 26, c = s.put([0, 0, -0.02], [0, 0, 1], 0, 0, 0);
    for (let k = 0; k <= n; k++) {
      const a = P.notch + (TAU - 2 * P.notch) * k / n, x = Math.cos(a), y = Math.sin(a), lip = 1 - 0.05 * Math.max(0, 1 - Math.min(k, n - k) / 2);
      s.put([x * 0.86 * lip, y * 0.86 * lip, 0], [-x * 0.12, -y * 0.12, 0.99], x * 0.86, y * 0.86, 0); s.put([x * lip, y * lip, P.curl * (0.6 + 0.4 * Math.sin(a * 5))], [-x * 0.6, -y * 0.6, 0.8], x, y, 0);
      if (k) { const q = c + 1 + 2 * k; s.i.push(c, q - 2, q, q - 2, q - 1, q + 1, q - 2, q + 1, q); }
    }
    return s;
  }
  function petal(s, yaw, long, rise, m = 1) {            // pointed, cupped along its length
    const cy = Math.cos(yaw), sy = Math.sin(yaw), w = F.width * long, steps = [[0, 0.30], [0.35, 0.95], [0.68, 0.85], [1, 0]], at = (r, z, side) => [cy * r - sy * side, sy * r + cy * side, z]; let last = null;
    for (const [t, half] of steps) {
      const a = rise + t * 0.45, r = 0.08 + long * t * Math.cos(rise + t * 0.22), z = long * t * Math.sin(rise + t * 0.22), n = [-cy * Math.sin(a), -sy * Math.sin(a), Math.cos(a)];
      const row = [s.put(at(r, z + w * half * 0.3, w * half), n, t, 1, m), s.put(at(r, z, 0), n, t, 0, m), s.put(at(r, z + w * half * 0.3, -w * half), n, t, -1, m)];
      if (last) for (const k of [0, 1]) s.i.push(last[k], last[k + 1], row[k + 1], last[k], row[k + 1], row[k]);
      last = row;
    }
  }
  function flowerShape() {
    const s = shape(); F.rings.forEach(([n, long, rise], j) => { for (let k = 0; k < n; k++) petal(s, (k + j * 0.5) / n * TAU, long, rise); });
    const c = s.put([0, 0, 0.34], [0, 0, 1], 0, 0, 2); for (let k = 0; k < 9; k++) { const a = k / 9 * TAU; s.put([Math.cos(a) * 0.20, Math.sin(a) * 0.20, 0.26 + 0.07 * (k & 1)], [Math.cos(a) * 0.7, Math.sin(a) * 0.7, 0.7], 1, 0, 2); s.i.push(c, c + 1 + k, c + 1 + (k + 1) % 9); }
    return s;
  }
  function looseShape() { const s = shape(); petal(s, 0, 1.7, 0.06); for (let k = 0; k < s.v.length; k += 9) s.v[k] -= 0.85; return s; }
  function bladeShape() {
    const s = shape(); let last = null;
    for (const t of [0, 0.4, 0.75, 1]) { const w = 1 - t * t * 0.95, row = [s.put([0, -w, t], [0.5, 0, 0.6], t, -1, 3), s.put([0, w, t], [0.5, 0, 0.6], t, 1, 3)]; if (last) s.i.push(last[0], last[1], row[1], last[0], row[1], row[0]); last = row; }
    return s;
  }

  // ── places
  const pads = [], flowers = [], petals = [], rushes = [], fish = [];
  const inside = (x, y, edge) => x > edge && y > edge && x < W - edge && y < H - edge;
  const out = (p, a, want) => { const c = Math.cos(a), s = Math.sin(a); let r = 1.5 * Math.max(p.rx, p.ry); while (r > 0 && field(p.x + c * r, p.y + s * r) < want) r -= 1; return [p.x + c * r, p.y + s * r]; };       // from outside in, to that field value
  pools.forEach((p, i) => {
    const small = Math.min(p.rx, p.ry), side = p.y < H / 2 ? 1 : -1;       // the side towards the long centre line, where flora.js has no reeds
    if (small >= P.smallest) {
      const want = Math.min(P.most, Math.round(Math.PI * p.rx * p.ry * P.perArea) + 3), first = rnd() * TAU, mine = [];
      for (let tries = 0; mine.length < want && tries < 600; tries++) {
        const a = first + (tries % P.groups) / P.groups * TAU * 0.8 + (rnd() + rnd() - 1) * P.spread * 2, [x, y] = out(p, a, span(P.field)), r = P.radius[0] + (P.radius[1] - P.radius[0]) * rnd() ** 1.6;
        if (!inside(x, y, 20) || field(x, y) > P.field[1] + 0.05 || mine.some(q => Math.hypot(q.x - x, q.y - y) < q.r + r + P.gap)) continue;
        mine.push({ x, y, r, pool: i, yaw: rnd() * TAU, tint: rnd(), start: span(P.start), ph: rnd() * TAU, dx: 0, dy: 0, dip: 0 });
      }
      const blooms = Math.max(F.atLeast, Math.round(mine.length * F.perPads)); let made = 0;
      for (const q of mine.slice().sort((a, b) => b.r - a.r)) {            // beside a big pad, resting on its edge
        if (made >= blooms) break;
        flowers.push({ on: q, a: rnd() * TAU, r: span(F.radius), yaw: rnd() * TAU, tint: rnd() < F.pinkShare ? 1 : 0, start: Math.min(0.92, q.start + 0.12) }); made++;
      }
      for (let k = Math.round(mine.length * A.petals.perPads); k > 0; k--) { const [x, y] = out(p, rnd() * TAU, 0.10 + rnd() * 0.35); petals.push({ x, y, pool: i, yaw: rnd() * TAU, tint: rnd() < 0.6 ? 1 : 0, start: 0.7 + 0.2 * rnd(), ph: rnd() * TAU }); }
      pads.push(...mine);
    }
    for (let k = 0; k < R.groups; k++) {
      const [x, y] = out(p, side * Math.PI * (k ? 0.80 + 0.14 * rnd() : 0.06 + 0.14 * rnd()), span(R.field)), start = span(R.start);
      for (let b = 0; b < R.blades; b++) {
        const bx = x + (rnd() + rnd() - 1) * R.spread, by = y + (rnd() + rnd() - 1) * R.spread, f = field(bx, by);
        if (!inside(bx, by, R.edge) || f > -0.01 || f < R.field[0] - 0.12 || Math.hypot(bx - layout.collector.x, by - layout.collector.y) < 80) continue;
        rushes.push({ x: bx, y: by, h: span(R.height), yaw: rnd() * TAU, lean: 0.05 + 0.30 * rnd(), tint: rnd(), start, pool: i });
      }
    }
    if (small >= S.smallest) for (let k = 0; k < S.perPool; k++) fish.push({ p, pool: i, seed: rnd() * 1000, long: span(S.length), every: span(S.turn), start: 0.75 + 0.2 * rnd() });
  });

  // ── programs
  const LAYOUT = `layout(location=0) in vec3 aPos; layout(location=1) in vec3 aN; layout(location=2) in vec3 aM; layout(location=3) in vec4 aI; layout(location=4) in vec4 aT; layout(location=5) in vec2 aG;`;
  const solid = kit.program('waterlife', `${LAYOUT}
out vec3 vW, vN, vM; out float vTint;
void main(){
  float c = cos(aT.x), s = sin(aT.x), k = aI.w*aG.x; vec3 p = aPos, n = aN;
  if (aM.z > 2.5) {                                                         // a rush: size is its height, tilt y its lean
    float t = aM.x; p = vec3(aT.y*t*t*aI.w, aPos.y*${g(R.width / 2)}, t*aI.w*(1.0 - 0.3*aT.y*t))*aG.x;
    p.x += t*t*aG.x*${g(R.sway)}*(sin(uTime*1.3 + aI.x*0.02 + aI.y*0.013) + 0.4*sin(uTime*2.9 + aI.x*0.11));
  } else p = vec3(p.xy, p.z + dot(p.xy, aT.yz))*k;
  vW = vec3(aI.xy + mat2(c, s, -s, c)*p.xy, aI.z + p.z); vN = vec3(mat2(c, s, -s, c)*n.xy, n.z) - vec3(aT.yz, 0.0); vM = aM; vTint = aT.w;
  gl_Position = uVP*vec4(vW, 1.0);
}`, `
in vec3 vW, vN, vM; in float vTint; out vec4 o;
void main(){
  vec3 n = normalize(vN), V = normalize(uEye - vW); if (dot(n, V) < 0.0 && vM.z > 0.5) n = -n;
  float sh = sunShadow(vW, vec3(0.0, 0.0, 1.0)), thru = 0.0; vec3 c;
  if (vM.z < 0.5) {
    float r = length(vM.xy), a = atan(vM.y, vM.x)*13.0/6.2832, w = abs(fract(a) - 0.5)*6.2832/13.0*r, px = max(length(vec2(length(dFdx(vM.xy)), length(dFdy(vM.xy)))), 1e-3), vein = (1.0 - smoothstep(0.006, 0.018 + px, w))*min(1.0, 0.03/px);
    c = mix(${g(P.top)}, ${g(P.warm)}, vTint*vTint*0.8); c *= 0.82 + 0.25*r; c *= 1.0 + ${g(P.vein)}*vein;
    c = mix(c, ${g(P.edge)}, smoothstep(0.90, 1.0, r)*0.7);
  } else if (vM.z < 1.5) { c = mix(mix(${g(F.white[1])}, ${g(F.pink[1])}, vTint), mix(${g(F.white[0])}, ${g(F.pink[0])}, vTint), smoothstep(0.05, 0.75, vM.x)); c *= 1.0 - 0.12*(1.0 - abs(vM.y)); thru = 0.35; }
  else if (vM.z < 2.5) c = ${g(F.heart)}*(0.75 + 0.25*vM.x);
  else { c = mix(${g(R.foot)}, ${g(R.tip)}, vM.x*(0.75 + 0.5*vTint)); thru = 0.3; }
  vec3 col = shade(c, n, sh) + c*uSunColor*(sh*thru*0.5);
  if (vM.z < 0.5) { vec3 h = normalize(V + uSunDir); col += uSunColor*(sh*${g(P.spec)}*pow(max(dot(n, h), 0.0), ${g(P.power)})) + uSkyAmbient*0.25*pow(1.0 - max(dot(n, V), 0.0), 4.0); }
  o = vec4(applyFog(col, vW), 1.0);
}`);
  const flat = kit.program('waterlife shadows', `${LAYOUT}
out vec2 vP; out vec3 vW; flat out vec4 vK;
void main(){
  float c = cos(aT.x), s = sin(aT.x); vP = aPos.xy; vec2 size = aT.w > 0.0 ? vec2(1.0, ${g(S.width * 2.2)}) : vec2(1.0);
  vW = vec3(aI.xy + mat2(c, s, -s, c)*(aPos.xy*size*aI.w), aI.z); vK = vec4(aT.w, aG.x, aT.y, 0.0); gl_Position = uVP*vec4(vW, 1.0);
}`, `
in vec2 vP; in vec3 vW; flat in vec4 vK; out vec4 o;
void main(){
  if (vK.x > 0.0) {                                                         // a fish: a body that narrows to a waist, then the tail fin; it bends as it swims
    float x = vP.x, y = vP.y*2.2 - sin(x*2.6 - vK.z)*0.45*smoothstep(0.5, -1.0, x), t = (x + 0.62)/1.55;
    float body = t > 0.0 && t < 1.0 ? 1.9*pow(t, 0.75)*sqrt(1.0 - t) : 0.0, fin = smoothstep(-0.50, -0.95, x)*0.75;
    float a = 1.0 - smoothstep(-0.18, 0.22, abs(y) - max(max(body, fin), 0.10)); a *= smoothstep(1.0, 0.86, abs(x));
    o = vec4(${g(S.color)}*(uSkyAmbient + uSunColor*0.3), a*${g(S.dark)}*vK.y*(1.0 - fogAmount(vW)));
  } else o = vec4(0.0, 0.0, 0.0, (1.0 - smoothstep(${g(1 - P.shadowSoft)}, 1.0, length(vP)))*${g(P.shadow)}*vK.y*(0.35 + 0.65*sunShadow(vW, vec3(0.0, 0.0, 1.0))));
}`);

  // ── instance tables: one buffer per kind
  const kind = (s, n) => { const data = new Float32Array(Math.max(1, n) * STRIDE), buf = kit.buffer(data, gl.DYNAMIC_DRAW); return { data, buf, mesh: mesh(s, buf), n: 0 }; };
  const square = shape(); for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) square.put([x, y, 0], [0, 0, 1], 0, 0, 0); square.i.push(0, 1, 2, 0, 2, 3);
  const K = { shade: kind(square, pads.length + fish.length), pad: kind(padShape(), pads.length), flower: kind(flowerShape(), flowers.length), petal: kind(looseShape(), petals.length), rush: kind(bladeShape(), rushes.length) };
  const put = (k, x, y, z, size, yaw, tx, ty, tint, grown) => { const d = k.data, o = k.n++ * STRIDE; d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = size; d[o + 4] = yaw; d[o + 5] = tx; d[o + 6] = ty; d[o + 7] = tint; d[o + 8] = grown; d[o + 9] = 0; };
  const send = k => { if (!k.n) return; gl.bindBuffer(gl.ARRAY_BUFFER, k.buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, k.data, 0, k.n * STRIDE); };

  // ── litter near pads: a coarse map of where that matters, then only those pieces
  const G = 25, gw = Math.ceil(W / G) + 1, gh = Math.ceil(H / G) + 1, map = new Uint8Array(gw * gh), reach = P.radius[1] * (1 + P.stray) + 12, NEAR = 1024, near = new Int32Array(NEAR);
  for (const q of pads) for (let y = Math.max(0, (q.y - reach) / G | 0); y <= Math.min(gh - 1, (q.y + reach) / G | 0); y++) for (let x = Math.max(0, (q.x - reach) / G | 0); x <= Math.min(gw - 1, (q.x + reach) / G | 0); x++) map[y * gw + x] = 1;
  const clear = new Float32Array(NP), ring = new Int32Array(NP * A.clear.ringSamples), smooth = (a, b, x) => { const t = kit.clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const sun = kit.norm3(look.sun.dir), off = [sun[0] / sun[2] * P.shadowOff, sun[1] / sun[2] * P.shadowOff];     // how far to the side a pad's shadow falls
  let ready = false;
  function firstUpdate(view) {
    ready = true; const cell = (v, size, n) => Math.min(n - 1, Math.max(0, Math.floor(v / size * n)));
    pools.forEach((p, i) => { const c = Math.cos(p.rot), s = Math.sin(p.rot); for (let j = 0, n = A.clear.ringSamples; j < n; j++) {
      const a = j / n * TAU, u = Math.cos(a) * p.rx * A.clear.ringAt, v = Math.sin(a) * p.ry * A.clear.ringAt; ring[i * n + j] = cell(p.y + u * s + v * c, H, view.GH) * view.GW + cell(p.x + u * c - v * s, W, view.GW); } });
  }
  const spot = (f, n) => { const h = Math.sin(f.seed + n * 12.9898) * 43758.5453, u = h - Math.floor(h), k = Math.sin(f.seed * 1.7 + n * 78.233) * 24634.6345, v = k - Math.floor(k), r = Math.sqrt(u) * S.reach, a = v * TAU, c = Math.cos(f.p.rot), s = Math.sin(f.p.rot), x = Math.cos(a) * r * f.p.rx, y = Math.sin(a) * r * f.p.ry; at[0] = f.p.x + x * c - y * s; at[1] = f.p.y + x * s + y * c; }, at = [0, 0];

  return {
    update(view, dt) {
      if (!ready) firstUpdate(view);
      const n = A.clear.ringSamples, t = view.time, full = kit.quality.floraDensity > 0.6; let any = false;
      for (let i = 0; i < NP; i++) { let sum = 0; for (let j = 0; j < n; j++) sum += view.greenPix[ring[i * n + j]]; clear[i] = smooth(...A.clear.range, kit.mix(view.prog, sum / (n * 255), A.clear.local)); if (clear[i] > 0.3) any = true; }
      for (const k in K) K[k].n = 0;
      if (!any) return;
      let count = 0; const { X, Y, R: rad } = view;
      for (let i = 0; i < view.N && count < NEAR; i++) { const x = X[i] / G | 0, y = Y[i] / G | 0; if (x >= 0 && y >= 0 && x < gw && y < gh && map[y * gw + x]) near[count++] = i; }
      const ease = dt > 0 ? 1 - Math.exp(-dt * P.ease) : 1;
      for (const q of pads) {
        const grown = smooth(q.start, q.start + P.span, clear[q.pool]);
        if (grown <= 0) { q.dx = q.dy = q.dip = 0; q.now = 0; continue; }
        const r = q.r * grown, sx = Math.sin(t * 0.5 + q.ph) * P.sway, sy = Math.cos(t * 0.41 + q.ph * 1.7) * P.sway; let x = q.x + sx, y = q.y + sy, crowd = 0;
        for (let pass = 0; pass < 3; pass++) { crowd = 0; for (let k = 0; k < count; k++) {              // out of the way of every piece
          const i = near[k], ex = x - X[i], ey = y - Y[i], keep = r + rad[i] + P.room, d2 = ex * ex + ey * ey; if (d2 >= keep * keep) continue;
          const d = Math.sqrt(d2) || 1, over = keep - d; x += ex / d * over; y += ey / d * over; crowd = Math.max(crowd, over);
        } }
        const far = Math.hypot(x - q.x - sx, y - q.y - sy), lost = crowd > 0.5 || far > q.r * P.stray || (far > 0.5 && field(x, y) * Math.min(pools[q.pool].rx, pools[q.pool].ry) < r * 0.8) ? 1 : 0;
        if (!lost) { q.dx += (x - q.x - sx - q.dx) * ease; q.dy += (y - q.y - sy - q.dy) * ease; }
        q.dip += (lost - q.dip) * ease; q.now = grown * (1 - q.dip); q.px = q.x + sx + q.dx; q.py = q.y + sy + q.dy;
        if (q.now < 0.02) continue;
        const z = P.z + P.bob * Math.sin(t * 1.1 + q.ph) - 0.6 * q.dip;
        put(K.pad, q.px, q.py, z, q.r, q.yaw + 0.08 * Math.sin(t * 0.3 + q.ph), P.tilt * Math.sin(t * 0.9 + q.ph * 2), P.tilt * Math.cos(t * 0.8 + q.ph), q.tint, q.now);
        put(K.shade, q.px - off[0], q.py - off[1], 0.2, q.r * q.now * 1.12, 0, 0, 0, 0, q.now);
      }
      for (const f of flowers) {
        const q = f.on, grown = smooth(f.start, f.start + 0.08, clear[q.pool]) * (1 - q.dip); if (!q.now || grown < 0.02) continue;
        const c = Math.cos(f.a) * q.r * 0.45, s = Math.sin(f.a) * q.r * 0.45; put(K.flower, q.px + c, q.py + s, F.z + P.bob * Math.sin(t * 1.1 + q.ph), f.r, f.yaw, 0.05 * Math.sin(t * 0.7 + q.ph), 0.05 * Math.cos(t * 0.6 + q.ph), f.tint, grown);
      }
      if (full) for (const q of petals) {
        const grown = smooth(q.start, q.start + 0.08, clear[q.pool]); if (grown < 0.02) continue; const [wide, w] = A.petals.drift;
        put(K.petal, q.x + Math.sin(t * w + q.ph) * wide * 0.5, q.y + Math.cos(t * w * 0.8 + q.ph) * wide * 0.5, A.petals.z, A.petals.radius, q.yaw + t * 0.05, 0.05 * Math.sin(t + q.ph), 0, q.tint, grown);
      }
      for (const q of rushes) { const grown = smooth(q.start, q.start + 0.3, clear[q.pool]); if (grown > 0.02) put(K.rush, q.x, q.y, -0.2, q.h, q.yaw, q.lean, 0, q.tint, grown); }
      if (full) for (const f of fish) {
        const grown = smooth(f.start, f.start + 0.05, clear[f.pool]); if (grown < 0.02) continue;
        const u = (t + f.seed) / f.every, k = Math.floor(u), e = kit.clamp01((u - k) / S.dart), go = 1 - (1 - e) ** 3; spot(f, k); const ax = at[0], ay = at[1]; spot(f, k + 1); const bx = at[0], by = at[1];     // darts off, glides, then hangs still
        const yaw = Math.atan2(by - ay, bx - ax); spot(f, k - 1); let turn = Math.atan2(ay - at[1], ax - at[0]) - yaw; turn -= TAU * Math.round(turn / TAU);
        put(K.shade, ax + (bx - ax) * go, ay + (by - ay) * go, S.z, f.long / 2, yaw + turn * (1 - kit.clamp01(e * 6)) ** 2, t * 2.2 + go * 26, 0, 1, grown);
      }
      for (const k in K) send(K[k]);
    },
    drawOpaque() {
      if (K.shade.n) { gl.useProgram(flat.p); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(0, -8); K.shade.mesh.draw(K.shade.n); gl.disable(gl.POLYGON_OFFSET_FILL); gl.disable(gl.BLEND); gl.depthMask(true); }
      gl.useProgram(solid.p); for (const k of [K.pad, K.flower, K.petal, K.rush]) if (k.n) k.mesh.draw(k.n);
    },
    dispose() { for (const k of Object.values(K)) { k.mesh.dispose(); gl.deleteBuffer(k.buf); } gl.deleteProgram(solid.p); gl.deleteProgram(flat.p); },
  };
}
