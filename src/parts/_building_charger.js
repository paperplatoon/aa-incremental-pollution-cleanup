// The pyramid's oxygen unit: a cabinet on the wall with two cylinders, a gauge, a hose on its hook and a lit sign, and the painted half-ring on
// the floor where the player stands to fill the tank. Used by building.js only. Draws: opaque 1, shadow 1, transparent 2 (soft darkness on
// the wall behind it, glow of the sign in the smog). The half-ring is painted by the floor's own shader (floorMark).
//
// Built once in the unit's own directions: u to the right as seen by someone facing it, d out of the wall, z up from the floor. The vertex
// shader puts it at view.air.charger, so it fits any wall. (u, d, z) is a mirrored frame, which matters to nothing here: nothing is culled.
import { srgb } from '../look.js';

const ART = {
  cabinet: { width: 64, height: 96, depth: 20, bottom: 48, frame: 4, bevel: 0.8, panelIn: 1.5 },     // cm; width of the grey frame and its bevel; how far the white front lies behind it
  recess: { half: 22, z: [5.5, 76.5], back: 1, trim: 1, trimProud: 0.6 },          // the opening for the cylinders; z from the cabinet's bottom; its lip
  cylinder: { r: 9, height: 70, apart: 10.5, d: 10, shoulder: 52, neck: 2.6, cap: 4.4, capHeight: 8.5, sides: 32 },       // apart: from the middle; d: from the wall; shoulder: where the dome begins
  strap: { z: 34, height: 3, thick: 0.8 },                                         // the metal band across both cylinders
  gauge: { r: 7, z: 85, proud: 2.6, rim: 0.9, sides: 40, sweep: 135, needle: 0.45 },        // z from the cabinet's bottom; degrees either side of straight up; half width of the needle
  bar: { half: 27, z: 85, height: 3, proud: 0.5, cell: 3 },                                 // the status bar, passing behind the gauge; cell: length of its segments
  hose: {
    r: 1.15, sides: 8, u: 44, z: 56, coil: 9, turns: 3.5, d: [6.5, 12], slack: 0.7,          // tube; middle and radius of the coil (z from the cabinet's bottom); from the wall, first and last turn; unevenness of the turns
    outlet: [34, 9, 26], fitting: { r: 2, down: 4, up: 2 }, end: 27,                                                 // where it comes up out of its fitting on the cabinet's side; that; height of its free end
    nozzle: { r: 2.1, length: 15 }, hook: { width: 3, thick: 2, out: 15, lip: 4 },
  },
  sign: {
    width: 40, height: 14, gap: 4, depth: [2, 7], border: 1.1, bracket: 2,         // cm; gap: above the cabinet; border: the dark housing round the lit face
    gain: { clear: 1.5, foul: 6.0 },                                               // brightness with nothing in between, and behind so much smog that nothing else shows (bloom starts at 1.3)
    ink: 0.10,                                                                    // brightness of the letters, share of the face's
    halo: { width: 95, height: 70, gain: 0.45, clear: 0.12, falloff: 3 },                      // its glow in the smog: half size, cm; strength; share left in clear air; how fast it fades outwards
  },
  light: { idle: srgb(0.62, 0.93, 1.0), ready: srgb(0.16, 1.0, 0.34), barGain: 0.62, pulse: [0.35, 1.15], rate: 2, ease: 0.15, spill: 0.22, dial: 0.12 },   // colours; bar against sign; dimmest and brightest while filling; pulses per second; s to change colour; what the sign throws on the cabinet's top, and on the dial
  color: {
    paint: srgb(0.86, 0.85, 0.79), frame: srgb(0.33, 0.35, 0.36), inside: srgb(0.21, 0.23, 0.24), metal: srgb(0.66, 0.67, 0.67),
    cylinder: srgb(0.62, 0.80, 0.66), cap: srgb(0.16, 0.34, 0.25), hose: srgb(0.14, 0.15, 0.16), grip: srgb(0.80, 0.40, 0.12),
    dial: srgb(0.93, 0.92, 0.86), ink: srgb(0.10, 0.11, 0.12), low: srgb(0.80, 0.16, 0.10), good: srgb(0.16, 0.56, 0.26), needle: srgb(0.78, 0.10, 0.06),
  },
  gloss: { paint: 0.35, cylinder: 0.8, metal: 1.0, power: 40 },                    // strength of the lamps' highlight; its narrowness
  wear: 0.16,                                                                      // grime on the paint
  contact: { reach: 11, dark: 0.42, off: 0.35 },                                   // soft darkness on the wall round it: cm; at its edge; cm off the wall
  mark: { color: srgb(0.92, 0.70, 0.10), width: 4, dash: 24, share: 0.62, wear: [0.34, 0.52], opacity: 0.85, inset: 13 },       // the half-ring (in a closet: the border of its floor; inset: that far from the walls): line and dash + gap, cm; dash's share of that; noise range over which paint is gone
};
const TAU = Math.PI * 2, STRIDE = 9, M = { PAINT: 0, FRAME: 1, INSIDE: 2, METAL: 3, CYL: 4, CAP: 5, HOSE: 6, GRIP: 7, DIAL: 8, BAR: 9, SIGN: 10 };

// GLSL for the floor's shader. uAirUnit: x, y and the way it faces; uAirReach: radius of the ring. Expects vP, px, mid, fine, n, sh, ao, col.
// Where the unit hangs in a supply closet the tank fills anywhere inside it: then the same paint goes round the closet's floor instead.
export function floorMark({ glsl: g }, closet) {
  const K = ART.mark;
  if (closet) {
    const hx = (closet.x1 - closet.x0) / 2 - K.inset, hy = (closet.y1 - closet.y0) / 2 - K.inset, n = [hx, hy].map(h => Math.max(2, Math.round(2 * h / K.dash)));      // whole dashes from corner to corner, one bent round each
    return { uniforms: '', paint: `  // the dashed border of the supply closet's floor
  { vec2 q = vP - ${g([(closet.x0 + closet.x1) / 2, (closet.y0 + closet.y1) / 2])}, h = ${g([hx, hy])}, e = abs(abs(q) - h); float hw = ${g(K.width / 2)}, out2 = max(abs(q.x) - h.x, abs(q.y) - h.y);
    if (abs(out2) < hw + 2.0*px) {
      bool side = abs(q.x) - h.x > abs(q.y) - h.y; float len = side ? ${g(2 * hy / n[1])} : ${g(2 * hx / n[0])}, s = side ? q.y + h.y : q.x + h.x, da = (${g(K.share / 2)} - abs(fract(s/len + 0.5) - 0.5))*len;
      float line = clamp((hw - abs(out2))/max(px, 0.3) + 0.5, 0.0, 1.0)*min(1.0, ${g(K.width)}/px)*smoothstep(-0.5, 0.5, da/max(px, 0.5))*smoothstep(${g(K.wear[0])}, ${g(K.wear[1])}, mid*0.45 + fine*0.55 + 0.12);
      col = mix(col, shade(${g(K.color)}*(0.85 + 0.2*fine), n, sh)*ao, line*${g(K.opacity)});
    } }
` };
  }
  return { uniforms: 'uniform vec4 uAirUnit; uniform float uAirReach;\n', paint: `  // the half-ring in front of the oxygen unit
  { vec2 dU = vP - uAirUnit.xy; float along = dot(dU, uAirUnit.zw), off = abs(length(dU) - uAirReach), hw = ${g(K.width / 2)};
    if (along > 0.0 && off < hw + 2.0*px) {
      float arc = atan(dot(dU, vec2(-uAirUnit.w, uAirUnit.z)), along)*uAirReach, nD = floor(3.14159*uAirReach/${g(K.dash)}) + 0.5, len = 3.14159*uAirReach/nD;      // a whole dash in the middle, half a gap at either wall
      float da = (${g(K.share / 2)} - abs(fract(arc/len + 0.5) - 0.5))*len;
      float line = clamp((hw - off)/max(px, 0.3) + 0.5, 0.0, 1.0)*min(1.0, ${g(K.width)}/px)*smoothstep(-0.5, 0.5, da/max(px, 0.5))*smoothstep(${g(K.wear[0])}, ${g(K.wear[1])}, mid*0.45 + fine*0.55 + 0.12);
      col = mix(col, shade(${g(K.color)}*(0.85 + 0.2*fine), n, sh)*ao, line*${g(K.opacity)});
    } }
` };
}

export function createCharger({ gl, kit }) {
  const g = kit.glsl, A = ART, C = A.cabinet, R = A.recess, Y = A.cylinder, G = A.gauge, H = A.hose, S = A.sign, L = A.color, { norm3, cross } = kit, Z = C.bottom, W = C.width / 2, D = C.depth, face = D - C.panelIn;
  const v = [], ix = [];

  // ───────────── Geometry. Vertex: place 3, normal 3, material, two numbers for the shader
  const put = (p, n, m, a = 0, b = 0) => { v.push(...p, ...n, m, a, b); return v.length / STRIDE - 1; };
  const quad = (p, n, m, ab) => { const i = p.map((q, k) => put(q, n, m, ...(ab ? ab[k] : [0, 0]))); ix.push(i[0], i[1], i[2], i[0], i[2], i[3]); };
  // A box; its front edges bevelled by `e`. No back: that is against the wall or inside something.
  function box(u0, u1, d0, d1, z0, z1, m, e = 0) {
    const f = d1 - e, a = u0 + e, b = u1 - e, c = z0 + e, t = z1 - e, h = Math.SQRT1_2;
    quad([[a, d1, c], [b, d1, c], [b, d1, t], [a, d1, t]], [0, 1, 0], m);
    quad([[u0, d0, z0], [u0, f, z0], [u0, f, z1], [u0, d0, z1]], [-1, 0, 0], m); quad([[u1, d0, z0], [u1, f, z0], [u1, f, z1], [u1, d0, z1]], [1, 0, 0], m);
    quad([[u0, d0, z0], [u1, d0, z0], [u1, f, z0], [u0, f, z0]], [0, 0, -1], m); quad([[u0, d0, z1], [u1, d0, z1], [u1, f, z1], [u0, f, z1]], [0, 0, 1], m);
    if (!e) return;
    quad([[u0, f, z0], [a, d1, c], [a, d1, t], [u0, f, z1]], [-h, h, 0], m); quad([[u1, f, z0], [b, d1, c], [b, d1, t], [u1, f, z1]], [h, h, 0], m);
    quad([[u0, f, z0], [u1, f, z0], [b, d1, c], [a, d1, c]], [0, h, -h], m); quad([[u0, f, z1], [u1, f, z1], [b, d1, t], [a, d1, t]], [0, h, h], m);
  }
  // A turned body: rows [radius, height, material] round an axis from `at`, pointing up (z) or out of the wall (d)
  function turned(at, rows, sides, out = false) {
    for (let k = 0; k + 1 < rows.length; k++) {
      const [r0, h0] = rows[k], [r1, h1, m] = rows[k + 1], l = Math.hypot(r1 - r0, h1 - h0) || 1, nr = (h1 - h0) / l, nh = (r0 - r1) / l; let was = null;
      for (let i = 0; i <= sides; i++) {
        const a = i / sides * TAU, c = Math.cos(a), s = Math.sin(a), p = (r, h) => (out ? [at[0] + c * r, at[1] + h, at[2] + s * r] : [at[0] + c * r, at[1] + s * r, at[2] + h]), n = out ? [c * nr, nh, s * nr] : [c * nr, s * nr, nh];
        const now = [put(p(r0, h0), n, m, a, h0), put(p(r1, h1), n, m, a, h1)]; if (was) ix.push(was[0], now[0], now[1], was[0], now[1], was[1]); was = now;
      }
    }
  }
  function tube(path, r, sides, m) {
    let side = [0, 1, 0], was = null, run = 0;
    path.forEach((p, i) => {
      const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)], t = norm3([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), y = norm3(cross(t, side)); side = norm3(cross(y, t));      // carried along, so that it does not twist
      if (i) run += Math.hypot(p[0] - path[i - 1][0], p[1] - path[i - 1][1], p[2] - path[i - 1][2]);
      const now = Array.from({ length: sides + 1 }, (_, k) => { const q = k / sides * TAU, n = [0, 1, 2].map(e => side[e] * Math.cos(q) + y[e] * Math.sin(q)); return put([0, 1, 2].map(e => p[e] + n[e] * r), n, m, q, run); });
      if (was) for (let k = 0; k < sides; k++) ix.push(was[k], was[k + 1], now[k + 1], was[k], now[k + 1], now[k]); was = now;
    });
  }

  // ── cabinet: sides, frame, front, recess
  const top = Z + C.height, z0 = Z + R.z[0], z1 = Z + R.z[1], h = R.half, F = C.frame, fd = face - 1;
  quad([[-W, 0, Z], [-W, fd, Z], [-W, fd, top], [-W, 0, top]], [-1, 0, 0], M.PAINT); quad([[W, 0, Z], [W, fd, Z], [W, fd, top], [W, 0, top]], [1, 0, 0], M.PAINT);
  quad([[-W, 0, Z], [W, 0, Z], [W, fd, Z], [-W, fd, Z]], [0, 0, -1], M.PAINT); quad([[-W, 0, top], [W, 0, top], [W, fd, top], [-W, fd, top]], [0, 0, 1], M.PAINT);
  box(-W, -W + F, fd, D, Z, top, M.FRAME, C.bevel); box(W - F, W, fd, D, Z, top, M.FRAME, C.bevel);
  box(-W + F, W - F, fd, D - 0.05, Z, Z + F, M.FRAME, C.bevel); box(-W + F, W - F, fd, D - 0.05, top - F, top, M.FRAME, C.bevel);
  const front = (u0, u1, a, b) => quad([[u0, face, a], [u1, face, a], [u1, face, b], [u0, face, b]], [0, 1, 0], M.PAINT);
  front(-W + 1, -h, Z + 1, top - 1); front(h, W - 1, Z + 1, top - 1); front(-h, h, Z + 1, z0); front(-h, h, z1, top - 1);
  quad([[-h, R.back, z0], [h, R.back, z0], [h, R.back, z1], [-h, R.back, z1]], [0, 1, 0], M.INSIDE);
  for (const s of [-1, 1]) quad([[s * h, R.back, z0], [s * h, face, z0], [s * h, face, z1], [s * h, R.back, z1]], [-s, 0, 0], M.INSIDE);
  quad([[-h, R.back, z0], [h, R.back, z0], [h, face, z0], [-h, face, z0]], [0, 0, 1], M.INSIDE); quad([[-h, R.back, z1], [h, R.back, z1], [h, face, z1], [-h, face, z1]], [0, 0, -1], M.INSIDE);
  const T = R.trim, lip = face + R.trimProud;
  for (const s of [-1, 1]) box(Math.min(s * h, s * (h + T)), Math.max(s * h, s * (h + T)), face - 0.5, lip, z0 - T, z1 + T, M.FRAME);
  box(-h, h, face - 0.5, lip, z0 - T, z0, M.FRAME); box(-h, h, face - 0.5, lip, z1, z1 + T, M.FRAME);

  // ── cylinders, their strap
  const dome = Array.from({ length: 7 }, (_, i) => { const a = (i + 1) / 7 * Math.PI / 2; return [Y.neck + (Y.r - Y.neck) * Math.cos(a), Y.shoulder + (Y.height - Y.capHeight - 1 - Y.shoulder) * Math.sin(a), i < 2 ? M.CYL : M.CAP]; });
  const capZ = Y.height - Y.capHeight;
  for (const s of [-1, 1]) turned([s * Y.apart, Y.d, z0], [[0, 0, 0], [Y.r - 0.8, 0.02, M.CYL], [Y.r, 1, M.CYL], [Y.r, Y.shoulder, M.CYL], ...dome, [Y.neck, capZ, M.METAL], [Y.cap, capZ, M.CAP], [Y.cap, Y.height - 1.2, M.CAP], [Y.cap - 1.2, Y.height, M.CAP], [0, Y.height, M.CAP]], Y.sides);
  box(-h, h, Y.d + Y.r - 0.2, Y.d + Y.r + A.strap.thick, z0 + A.strap.z, z0 + A.strap.z + A.strap.height, M.METAL, 0.3);

  // ── status bar and gauge. The dial and its needle are drawn by the shader: a, b are cm from its middle
  const B = A.bar, bz = Z + B.z; box(-B.half - 0.6, B.half + 0.6, face - 0.5, face + B.proud, bz - B.height / 2 - 0.6, bz + B.height / 2 + 0.6, M.FRAME);
  quad([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [a * B.half, face + B.proud + 0.12, bz + b * B.height / 2]), [0, 1, 0], M.BAR, [[-1, -1], [1, -1], [1, 1], [-1, 1]]);
  turned([0, face, Z + G.z], [[G.r, -0.5, 0], [G.r, G.proud - 0.5, M.METAL], [G.r - 0.5, G.proud, M.METAL], [G.r - G.rim, G.proud, M.METAL], [G.r - G.rim - 0.1, G.proud - 0.7, M.FRAME]], G.sides, true);
  { const r = G.r - G.rim, d = face + G.proud - 0.7, o = put([0, d, Z + G.z], [0, 1, 0], M.DIAL); let was = 0; for (let i = 0; i <= G.sides; i++) { const a = i / G.sides * TAU, c = Math.cos(a) * r, s = Math.sin(a) * r, now = put([c, d, Z + G.z + s], [0, 1, 0], M.DIAL, c, s); if (i) ix.push(o, was, now); was = now; } }

  // ── hose: out of the cabinet's side, up, round the hook, and down to the nozzle
  const Q = H.hook, hz = Z + H.z, path = [], curve = (p, q, t0, t1, n) => { for (let i = 0; i < n; i++) { const t = i / n, a = (1 - t) ** 3, b = 3 * t * (1 - t) ** 2, c = 3 * t * t * (1 - t), e = t ** 3; path.push([0, 1, 2].map(k => p[k] * a + (p[k] + t0[k]) * b + (q[k] - t1[k]) * c + q[k] * e)); } };
  const from = [H.outlet[0], H.outlet[1], Z + H.outlet[2]], left = [H.u - H.coil, H.d[0], hz], right = [H.u + H.coil, H.d[1], hz], end = [H.u + H.coil - 1, H.d[1] - 1, Z + H.end];
  curve(from, left, [0, 0, 10], [0, 0, 12], 14);
  const NT = Math.round(H.turns * 26); for (let i = 0; i < NT; i++) { const t = i / NT, a = Math.PI - t * H.turns * TAU, loose = H.slack * (1 - Math.sin(a)) * Math.sin(Math.floor(t * H.turns) * 2.3 + 1) * Math.sin(Math.PI * t); path.push([H.u + Math.cos(a) * H.coil, H.d[0] + (H.d[1] - H.d[0]) * t, hz + Math.sin(a) * H.coil - loose]); }
  curve(right, end, [0, 0, -9], [0, 0, -9], 10); path.push(end); tube(path, H.r, H.sides, M.HOSE);
  { const f = H.fitting; turned([W + f.r - 0.3, from[1], from[2]], [[0, -f.down, 0], [f.r - 0.4, -f.down, M.METAL], [f.r, 0.4 - f.down, M.METAL], [f.r, f.up - 0.4, M.METAL], [f.r - 0.4, f.up, M.METAL], [0, f.up, M.METAL]], 14); }
  { const N = H.nozzle, l = N.length, r = N.r; turned([end[0], end[1], end[2] - l], [[0, 0, 0], [r * 0.45, 0, M.METAL], [r * 0.55, l * 0.3, M.METAL], [r * 0.95, l * 0.34, M.METAL], [r, l * 0.36, M.GRIP], [r * 0.86, l * 0.6, M.GRIP], [r, l * 0.86, M.GRIP], [r * 0.7, l * 0.9, M.METAL], [r * 0.7, l + 0.8, M.METAL], [0, l + 1, M.METAL]], 16);
    box(end[0] - 0.5, end[0] + 0.5, end[1] + r * 0.8, end[1] + r + 1.6, end[2] - l * 0.5, end[2] - l * 0.2, M.FRAME, 0.2); }     // its trigger
  const under = hz + H.coil - H.r - 0.1; box(H.u - Q.width / 2, H.u + Q.width / 2, 0, Q.out, under - Q.thick, under, M.METAL, 0.4); box(H.u - Q.width / 2, H.u + Q.width / 2, Q.out - 1.2, Q.out + 0.05, under - Q.thick, under + Q.lip, M.METAL, 0.4);
  box(H.u - Q.width, H.u + Q.width, 0, 0.8, under - Q.thick - 3, under + 3, M.METAL, 0.3);                 // its plate on the wall

  // ── sign on two brackets
  const s0 = top + S.gap, s1 = s0 + S.height, sw = S.width / 2, e = S.border;
  box(-sw - e, sw + e, S.depth[0], S.depth[1], s0 - e, s1 + e, M.FRAME, 0.5); quad([[-sw - e, S.depth[0], s0 - e], [sw + e, S.depth[0], s0 - e], [sw + e, S.depth[0], s1 + e], [-sw - e, S.depth[0], s1 + e]], [0, -1, 0], M.FRAME);
  quad([[-sw, s0], [sw, s0], [sw, s1], [-sw, s1]].map(([u, z]) => [u, S.depth[1] + 0.15, z]), [0, 1, 0], M.SIGN, [[-sw, -S.height / 2], [sw, -S.height / 2], [sw, S.height / 2], [-sw, S.height / 2]]);
  for (const s of [-1, 1]) box(s * sw * 0.6 - S.bracket / 2, s * sw * 0.6 + S.bracket / 2, S.depth[0] + 0.5, S.depth[1] - 1.5, top - 0.5, s0 - e + 0.3, M.METAL);

  const buf = kit.buffer(new Float32Array(v)), at = (loc, size, offset) => ({ loc, size, buffer: buf, stride: STRIDE, offset });
  const mesh = kit.mesh({ attributes: [at(0, 3, 0), at(1, 3, 3), at(2, 3, 6)], index: new Uint16Array(ix) });

  // ───────────── Shaders. uUnit: x, y, nx, ny. uLight: tank 0 … 1, green 0 … 1, brightness
  const PLACE = 'uniform vec4 uUnit;\nvec3 turn(vec3 p){ return vec3(vec2(-uUnit.w, uUnit.z)*p.x + uUnit.zw*p.y, p.z); }\nvec3 place(vec3 p){ return vec3(uUnit.xy, 0.0) + turn(p); }\n';
  const GLOW = `uniform vec3 uLight;\nvec3 signal(){ return mix(${g(A.light.idle)}, ${g(A.light.ready)}, uLight.y)*uLight.z; }\n`, room = 'airAt(uUnit.xy + uUnit.zw*20.0).r';
  const prog = kit.program('oxygen unit', PLACE + `layout(location=0) in vec3 aPos; layout(location=1) in vec3 aN; layout(location=2) in vec3 aM;
out vec3 vW; out vec3 vN; out vec3 vP; out vec2 vA; flat out int vM;
void main(){ vP = aPos; vW = place(aPos); vN = turn(aN); vM = int(aM.x + 0.5); vA = aM.yz; gl_Position = uVP*vec4(vW, 1.0); }`, 'uniform vec4 uUnit;\n' + GLOW + `
in vec3 vW; in vec3 vN; in vec3 vP; in vec2 vA; flat in int vM; out vec4 o;
float seg(vec2 p, vec2 a, vec2 b){ vec2 q = p - a, d = b - a; return length(q - d*clamp(dot(q, d)/dot(d, d), 0.0, 1.0)); }
void main(){
  vec3 n = normalize(vN), v = normalize(uEye - vW), c, add = vec3(0.0); float px = max(length(dFdx(vP)), length(dFdy(vP))), gloss = 0.0, ao = 1.0;
  if (vM == ${M.SIGN}) {                                      // "O₂" on a lit face
    vec2 p = vA, q = abs(p - vec2(-3.6, 0.3)) - vec2(1.5, 2.1), t = p - vec2(5.4, -1.4); float ring = abs(length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 2.7) - 1.25;      // the letter: a stadium's outline
    float bow = t.y > -0.45*t.x || t.x > 0.0 && t.y > -1.0 ? abs(length(t) - 1.8) : 9.0, two = min(min(bow, seg(t, vec2(-1.8, 0.0), vec2(-1.8, -0.05))), min(seg(t, vec2(1.49, -1.0), vec2(-1.75, -4.0)), seg(t, vec2(-1.75, -4.0), vec2(2.0, -4.0)))) - 0.85;      // the figure: a bow, a slant, a foot
    float ink = 1.0 - smoothstep(-0.5*px, 0.5*px, min(ring, two)), edge = smoothstep(0.0, 1.6, min(${g(S.width / 2)} - abs(p.x), ${g(S.height / 2)} - abs(p.y)));
    o = vec4(applyHaze(signal()*mix(${g(S.gain.clear)}, ${g(S.gain.foul)}, fogAmount(vW))*(0.6 + 0.4*edge)*mix(1.0, ${g(S.ink)}, ink), vW), 1.0); return;
  }
  if (vM == ${M.BAR}) {
    float cells = smoothstep(0.02, 0.05 + px*0.3, 0.5 - abs(fract(vP.x/${g(A.bar.cell)}) - 0.5)), edge = smoothstep(1.0, 0.5, abs(vA.y));
    o = vec4(applyHaze(signal()*mix(${g(S.gain.clear)}, ${g(S.gain.foul)}, fogAmount(vW))*${g(A.light.barGain)}*(0.45 + 0.55*edge)*(0.35 + 0.65*cells), vW), 1.0); return;
  }
  if (vM == ${M.DIAL}) {
    float r = length(vA), a = degrees(atan(vA.x, vA.y)), w = ${g(G.sweep)}, R = ${g(G.r - G.rim)};
    c = ${g(L.dial)}; float on = step(abs(a), w), arc = (1.0 - smoothstep(-0.5*px, 0.5*px, abs(r - R*0.80) - 0.42))*on;
    c = mix(c, a < -w*0.5 ? ${g(L.low)} : ${g(L.good)}, arc);
    float t = (a + w)/(2.0*w)*10.0, tick = (1.0 - smoothstep(0.16 - 0.5*px, 0.16 + 0.5*px, abs(t - floor(t + 0.5))*radians(2.0*w)/10.0*r))*smoothstep(R*0.62 - px, R*0.62, r)*(1.0 - smoothstep(R*0.90, R*0.90 + px, r))*on; c = mix(c, ${g(L.ink)}, tick);
    float k = radians(mix(-w, w, clamp(uLight.x, 0.0, 1.0))); vec2 d = vec2(sin(k), cos(k));
    c *= 1.0 - 0.35*(1.0 - smoothstep(0.0, 0.9, seg(vA - vec2(0.25, -0.35), -d*R*0.18, d*R*0.84) - ${g(G.needle)}));      // the needle's shadow
    c = mix(c, ${g(L.needle)}, 1.0 - smoothstep(-0.5*px, 0.5*px, seg(vA, -d*R*0.18, d*R*0.84) - mix(${g(G.needle)}, 0.15, clamp(dot(vA, d)/R, 0.0, 1.0)))); c = mix(c, ${g(L.ink)}, 1.0 - smoothstep(-0.5*px, 0.5*px, r - 0.95));
    ao = mix(0.6, 1.0, smoothstep(0.0, 0.8, R - r)); gloss = 0.5; add = signal()*c*${g(A.light.dial)};
  } else if (vM == ${M.PAINT} || vM == ${M.FRAME}) {
    bool paint = vM == ${M.PAINT}; float dirt = vnoise(vP.xz/9.0 + vP.y*0.3)*0.6 + 0.4*vnoise(vP.xz/2.3), low = smoothstep(${g(Z + 40)}, ${g(Z)}, vP.z);
    c = (paint ? ${g(L.paint)} : ${g(L.frame)})*(1.0 - ${g(A.wear)}*dirt*(0.6 + 0.8*low)); gloss = ${g(A.gloss.paint)};
    if (paint && abs(vN.z) < 0.5) {                            // darker where the front meets its frame and the recess's lip
      float e = min(${g(W - F)} - abs(vP.x), min(vP.z - ${g(Z + F)}, ${g(top - F)} - vP.z)); vec2 q = abs(vec2(vP.x, vP.z - ${g((z0 + z1) / 2)})) - ${g([h + T, (z1 - z0) / 2 + T])};
      if (vP.y > ${g(face - 0.2)}) ao = (1.0 - 0.35*exp(-max(e, 0.0)/1.2))*(1.0 - 0.25*exp(-max(length(max(q, 0.0)) + min(max(q.x, q.y), 0.0), 0.0)/1.0)); else ao = mix(0.72, 1.0, smoothstep(0.0, 9.0, vP.y));
    }
  } else if (vM == ${M.INSIDE}) { c = ${g(L.inside)}; ao = mix(0.45, 1.0, smoothstep(${g(R.back)}, ${g(face)}, vP.y)); }
  else if (vM == ${M.CYL} || vM == ${M.CAP}) {
    c = vM == ${M.CYL} ? ${g(L.cylinder)} : ${g(L.cap)}; c *= 0.93 + 0.12*vnoise(vec2(vA.x*5.0, vA.y/7.0)); gloss = ${g(A.gloss.cylinder)};
    float band = abs(vA.y - ${g(Y.shoulder - 5)}); if (vM == ${M.CYL}) c = mix(${g(L.cap)}, c, smoothstep(1.3, 1.3 + px, band));
    ao = mix(0.30, 1.0, smoothstep(${g(Y.d - 3)}, ${g(Y.d + Y.r)}, vP.y))*(1.0 - 0.45*exp(-vA.y/3.0))*(1.0 - 0.3*smoothstep(${g(Y.height - 14)}, ${g(Y.height)}, vA.y));
  } else if (vM == ${M.HOSE}) { c = ${g(L.hose)}*(0.8 + 0.35*smoothstep(-0.4, 0.4, sin(vA.y*7.0))*(1.0 - smoothstep(0.15, 0.5, px)) + 0.17*smoothstep(0.15, 0.5, px)); gloss = 0.4; }
  else if (vM == ${M.GRIP}) { c = ${g(L.grip)}; gloss = 0.4; }
  else { c = ${g(L.metal)}*(0.92 + 0.12*vnoise(vP.xz*vec2(0.4, 3.0))); gloss = ${g(A.gloss.metal)}; }
  float ndl = dot(n, uSunDir), sh = ndl > 0.0 ? sunShadow(vW, n) : 0.0; vec3 r = reflect(-v, n), col = shade(c, n, sh);
  float f = 0.05 + 0.5*pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 5.0);
  col += gloss*(f*mix(uGroundAmbient*0.4, uZenith, smoothstep(-0.1, 0.8, r.z)) + uSunColor*(0.25 + 0.75*sh)*0.35*pow(max(dot(r, normalize(uSunDir + vec3(uUnit.zw*0.9, 0.0))), 0.0), ${g(A.gloss.power)}));      // the lamps hang out in the room, not over the wall
  float under = smoothstep(${g(top + 14)}, ${g(top - 26)}, vP.z)*smoothstep(${g(top - 40)}, ${g(top)}, vP.z)*smoothstep(${g(S.depth[1])}, ${g(D)}, vP.y);
  add += signal()*c*(${g(A.light.spill)}*under*max(n.z*0.6 + 0.4, 0.0));                                     // light the sign throws on the top of the cabinet
  o = vec4(applyFog(col*ao + add, vW), 1.0);
}`);
  const depth = kit.program('oxygen unit depth', PLACE + 'layout(location=0) in vec3 aPos; void main(){ gl_Position = uSunVP*vec4(place(aPos), 1.0); }', 'void main(){}');
  // Two upright rectangles facing the room: darkness on the wall behind the unit, and the sign's glow
  const PLANE = PLACE + 'layout(location=0) in vec2 aPos; uniform vec4 uRect; uniform float uOut; out vec2 vQ; out vec3 vW;\nvoid main(){ vQ = aPos*uRect.zw; vW = place(vec3(uRect.x + vQ.x, uOut, uRect.y + vQ.y)); gl_Position = uVP*vec4(vW, 1.0); }';      // uRect: middle u, z; half width, half height
  const K = A.contact, contact = kit.program('oxygen unit contact', PLANE, `in vec2 vQ; in vec3 vW; out vec4 o;
void main(){ vec2 q = max(abs(vQ) - ${g([W, C.height / 2])}, 0.0); float a = ${g(K.dark)}*pow(clamp(1.0 - length(q)/${g(K.reach)}, 0.0, 1.0), 2.0); o = vec4(0.0, 0.0, 0.0, a*(1.0 - fogAmount(vW))); }`);
  const halo = kit.program('oxygen unit glow', PLANE, 'uniform vec4 uUnit;\n' + GLOW + `in vec2 vQ; in vec3 vW; out vec4 o;
void main(){ vec2 q = max(abs(vQ) - ${g([sw, S.height / 2])}, 0.0)/${g([S.halo.width - sw, S.halo.height - S.height / 2])}; float k = clamp(1.0 - length(q), 0.0, 1.0), a = pow(k, ${g(S.halo.falloff)})*mix(${g(S.halo.clear)}, 1.0, ${room}); if (abs(vQ.x) < ${g(W)} && vQ.y < ${g(top - (s0 + s1) / 2)}) discard;      // not inside the cabinet, which reaches further out
  o = vec4(signal()*(${g(S.halo.gain)}*a*(1.0 - fogAmount(vW))), 1.0); }`);

  const unit = new Float32Array(4), light = new Float32Array([0, 0, 1]); let green = -1;
  const rect = (p, u, z, w, hh, out) => { gl.useProgram(p.p); gl.uniform4fv(p.u.uUnit, unit); gl.uniform4f(p.u.uRect, u, z, w, hh); gl.uniform1f(p.u.uOut, out); };
  return {
    unit, reach: 0,
    update(view, dt) {
      const a = view.air, c = a.charger, P = A.light, Q = view.building.closet, P2 = view.player, still = !(dt > 0) && (Q ? P2.x > Q.x0 && P2.x < Q.x1 && P2.y > Q.y0 && P2.y < Q.y1 : Math.hypot(P2.x - c.x, P2.y - c.y) < c.reach);      // still: a staged picture, where the rules have not run since the player was put there
      const near = a.near || still, filling = a.filling || (still && a.tank < a.capacity), to = near ? 1 : 0; unit[0] = c.x; unit[1] = c.y; unit[2] = c.nx; unit[3] = c.ny; this.reach = c.reach;
      green = green < 0 || !(dt > 0) ? to : green + Math.max(-dt / P.ease, Math.min(dt / P.ease, to - green));
      light[0] = a.tank / a.capacity; light[1] = green; light[2] = filling ? P.pulse[0] + (P.pulse[1] - P.pulse[0]) * (0.5 + 0.5 * Math.sin(view.time * P.rate * TAU)) : 1;
    },
    drawShadow() { gl.useProgram(depth.p); gl.uniform4fv(depth.u.uUnit, unit); mesh.draw(); },
    drawOpaque() { gl.useProgram(prog.p); gl.uniform4fv(prog.u.uUnit, unit); gl.uniform3fv(prog.u.uLight, light); mesh.draw(); },
    drawTransparent() {
      rect(contact, 0, Z + C.height / 2, W + K.reach, C.height / 2 + K.reach, K.off); kit.quad.draw();
      rect(halo, 0, (s0 + s1) / 2, S.halo.width, S.halo.height, S.depth[1] + 0.3); gl.uniform3fv(halo.u.uLight, light); gl.blendFunc(gl.ONE, gl.ONE); kit.quad.draw(); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    },
    dispose() { mesh.dispose(); gl.deleteBuffer(buf); for (const p of [prog, depth, contact, halo]) gl.deleteProgram(p.p); },
  };
}
