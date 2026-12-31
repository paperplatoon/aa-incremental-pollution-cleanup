// The pyramid's chutes: slots at the foot of the outside walls that swallow litter. A steel surround with hazard chevrons, a roller shutter
// (shut) or a dark throat (open), a lit sign above, and the painted half-ring on the floor that shows how far an open one pulls. Used by
// building.js only. All chutes are drawn at once (instanced): opaque 1, shadow 1, transparent 2 (soft darkness on the wall, glow of the
// signs in the smog). The half-rings are painted by the floor's own shader (slitMark).
//
// Built once in the chute's own directions, as the charger is: u to the right for someone facing it, d out of the wall, z up from the floor.
// A vertex is either in the middle or belongs to one side of the opening, so that every chute can have its own width (`half`), and a
// width and a place on its wall that change while the game runs: the workbench widens them, and one with something beside it grows away from that.
// The wall and its skirting run on behind the opening, so the throat is a flat plate just before them; its depth is worked out per pixel.
import { srgb } from '../look.js';

const ART = {
  frame: { width: 9, proud: 5.5, round: 1.3, corner: 4, steps: 7, border: 1.5 },     // cm: width of the surround; how far it stands out of the wall; radius of its edges; of the opening's upper corners; segments of a corner; bare steel either side of the chevrons
  chevron: { pitch: 11, lean: 0.9, wear: [0.60, 0.74] },                             // cm from one yellow stripe to the next along the surround; how pointed (cm along per cm across); noise range over which the paint is rubbed off
  sill: { height: 0.6 },                                                             // the metal threshold under the opening, cm
  shutter: { d: 2.5, pitch: 4, rib: 0.45, steps: 6, rail: 5, railProud: 1.2, lock: 2.6, slide: 0.4 },      // cm off the wall; height of a slat; how far it bulges; segments per slat; height of the bottom rail; how far that stands out; radius of the lock on it; seconds to open
  throat: { d: 1.6, deep: 60, slope: 0.55, fall: 9, light: 1.1, lip: 2.2, lipGain: 1.8, haze: 0.5 },                 // plate's distance off the wall, cm (the skirting is 1.2 thick); depth of the hole; cm the ramp drops per cm; cm over which the light dies; its strength at the mouth; the bright worn edge: cm, times as bright; share of the smog that shows before it, so that it stays dark from across the room
  sign: {
    width: 27, height: 17, gap: 3.5, depth: [1, 6], border: 1.1, bracket: 2,         // cm; gap: above the surround; depth: from the wall; border: dark housing round the lit face
    gain: { clear: 1.5, foul: 6.0 },                                                 // brightness with nothing in between, and behind so much smog that nothing else shows (as the charger's sign)
    ink: 0.08,                                                                       // brightness of the glyph, share of the face's
    halo: { width: 72, height: 58, gain: 0.40, clear: 0.12, falloff: 3 },            // its glow in the smog: half size, cm; strength; share left in clear air; how fast it fades outwards
  },
  light: { shut: srgb(1.0, 0.09, 0.05), open: srgb(0.16, 1.0, 0.34), pulse: [0.30, 1.35], rate: 1.1, flash: 0.9, spill: 0.20, inside: 0.25 },      // colours; dimmest and brightest while it can be opened; pulses per second; how much brighter when it swallows; what the sign throws on the surround; the flash's light in the throat
  color: {
    frame: srgb(0.33, 0.35, 0.36), metal: srgb(0.66, 0.67, 0.67), shutter: srgb(0.60, 0.62, 0.61),        // steel surround and housing; sill, brackets, lock; slats
    yellow: srgb(0.93, 0.72, 0.10), black: srgb(0.12, 0.12, 0.12), throat: srgb(0.52, 0.53, 0.52),        // chevrons; the ramp and the walls of the hole
  },
  gloss: { paint: 0.35, metal: 1.0, shutter: 0.6, power: 40 },                       // strength of the lamps' highlight; its narrowness
  wear: 0.22,                                                                        // grime on the paint
  contact: { reach: 9, dark: 0.42, off: 0.35 },                                      // soft darkness on the wall round it: cm; at its edge; cm off the wall
  mark: { color: srgb(0.52, 0.61, 0.53), width: 4, dash: 24, share: 0.55, wear: [0.34, 0.52], opacity: 0.55 },      // the half-ring: line and dash + gap, cm; dash's share of that; noise range over which paint is gone; opacity
};
const TAU = Math.PI * 2, STRIDE = 10, M = { FRAME: 0, FACE: 1, METAL: 2, SLAT: 3, RAIL: 4, LOCK: 5, THROAT: 6, SIGN: 7 };
export const SURROUND = ART.frame.width;      // cm of wall a chute takes either side of its opening. The plan gives every slot room to widen with the same number (FIT.chute.frame): a test holds the two together

// GLSL for the floor's shader. uSlit: x, y and the way it faces; uSlitOpen: 0 … 1; uSlitFlat: cm a widened one pulls straight in from,
// either side of its middle (the ring is then flat in front of it, as its pull is). Expects vP, px, mid, fine, n, sh, ao, col, as floorMark does.
export function slitMark({ glsl: g }, count) {
  const K = ART.mark;
  return { uniforms: `uniform vec4 uSlit[${count}]; uniform float uSlitOpen[${count}], uSlitFlat[${count}], uSlitReach;\n`, paint: `  // the half-rings in front of the open chutes
  for (int k = 0; k < ${count}; k++) {
    if (uSlitOpen[k] <= 0.0) continue;
    vec2 dU = vP - uSlit[k].xy; float along = dot(dU, uSlit[k].zw), lat = dot(dU, vec2(-uSlit[k].w, uSlit[k].z)), past = sign(lat)*max(abs(lat) - uSlitFlat[k], 0.0);
    float off = abs(length(vec2(past, along)) - uSlitReach), hw = ${g(K.width / 2)};
    if (along <= 0.0 || off >= hw + 2.0*px) continue;
    float run = 3.14159*uSlitReach + 2.0*uSlitFlat[k], arc = atan(past, along)*uSlitReach + clamp(lat, -uSlitFlat[k], uSlitFlat[k]), nD = floor(run/${g(K.dash)}) + 0.5, len = run/nD;      // a whole dash in the middle, half a gap at either wall
    float da = (${g(K.share / 2)} - abs(fract(arc/len + 0.5) - 0.5))*len;
    float line = clamp((hw - off)/max(px, 0.3) + 0.5, 0.0, 1.0)*min(1.0, ${g(K.width)}/px)*smoothstep(-0.5, 0.5, da/max(px, 0.5))*smoothstep(${g(K.wear[0])}, ${g(K.wear[1])}, mid*0.45 + fine*0.55 + 0.12);
    col = mix(col, shade(${g(K.color)}*(0.85 + 0.2*fine), n, sh)*ao, line*uSlitOpen[k]*${g(K.opacity)});
  }
` };
}

export function createSlits({ gl, kit }, slits) {
  const g = kit.glsl, A = ART, F = A.frame, U = A.shutter, T = A.throat, S = A.sign, L = A.color, D = F.proud, H = slits.height, N = slits.n, h0 = slits.half[0], top = H + F.width;
  const v = [], ix = [];

  // ───────────── Geometry. Vertex: place 3 (u from the middle, or from its side of the opening), side −1 0 1, normal 3, material, two numbers for the shader
  const put = (p, n, m, a = 0, b = 0) => { const side = p[0] <= 0.01 - h0 + F.corner ? -1 : p[0] >= h0 - F.corner - 0.01 ? 1 : 0; v.push(p[0] - side * h0, p[1], p[2], side, ...n, m, a, b); return v.length / STRIDE - 1; };
  const quad = (p, n, m, ab) => { const i = p.map((q, k) => put(q, n, m, ...(ab ? ab[k] : [0, 0]))); ix.push(i[0], i[1], i[2], i[0], i[2], i[3]); };
  // A box, its front edges bevelled by `e`. No back: that is against the wall or inside something.
  function box(u0, u1, d0, d1, z0, z1, m, e = 0) {
    const f = d1 - e, a = u0 + e, b = u1 - e, c = z0 + e, t = z1 - e, h = Math.SQRT1_2;
    quad([[a, d1, c], [b, d1, c], [b, d1, t], [a, d1, t]], [0, 1, 0], m);
    quad([[u0, d0, z0], [u0, f, z0], [u0, f, z1], [u0, d0, z1]], [-1, 0, 0], m); quad([[u1, d0, z0], [u1, f, z0], [u1, f, z1], [u1, d0, z1]], [1, 0, 0], m);
    quad([[u0, d0, z0], [u1, d0, z0], [u1, f, z0], [u0, f, z0]], [0, 0, -1], m); quad([[u0, d0, z1], [u1, d0, z1], [u1, f, z1], [u0, f, z1]], [0, 0, 1], m);
    if (!e) return;
    quad([[u0, f, z0], [a, d1, c], [a, d1, t], [u0, f, z1]], [-h, h, 0], m); quad([[u1, f, z0], [b, d1, c], [b, d1, t], [u1, f, z1]], [h, h, 0], m);
    quad([[u0, f, z0], [u1, f, z0], [b, d1, c], [a, d1, c]], [0, h, -h], m); quad([[u0, f, z1], [u1, f, z1], [b, d1, t], [a, d1, t]], [0, h, h], m);
  }

  // ── surround: one section swept up, across and down. a: cm along its middle from the top's middle; b: cm across, from the opening outwards
  { const w = F.width, r = F.round, q = F.corner, cz = H - q, path = [];
    const bend = q * Math.PI / 2 + w * Math.PI / 4, flat = h0 - q, half = [[[flat, H], [0, 1], flat]];         // the right half, from the top's corner to the floor: point of the opening's edge, way outwards, cm run
    for (let i = 1; i <= F.steps; i++) { const a = Math.PI / 2 * (1 - i / F.steps), c = Math.cos(a), s = Math.sin(a); half.push([[flat + c * q, cz + s * q], [c, s], flat + bend * i / F.steps]); }
    half.push([[h0, -0.5], [1, 0], flat + bend + cz + 0.5]);
    for (const [p, o, s] of [...half].reverse()) path.push([[-p[0], p[1]], [-o[0], o[1]], -s]); path.push(...half);
    const section = [[0, 0, -1, 0], [0, D - r, -1, 0]], n = 4;                                                 // across, off the wall, normal across, normal off the wall
    for (let i = 1; i <= n; i++) { const a = i / n * Math.PI / 2; section.push([r - r * Math.cos(a), D - r + r * Math.sin(a), -Math.cos(a), Math.sin(a)]); }
    for (let i = 0; i <= n; i++) { const a = i / n * Math.PI / 2; section.push([w - r + r * Math.sin(a), D - r + r * Math.cos(a), Math.sin(a), Math.cos(a)]); }
    section.push([w, 0, 1, 0]);
    for (let j = 0; j + 1 < section.length; j++) { let was = null; const m = j === n + 1 ? M.FACE : M.FRAME;
      for (const [p, o, s] of path) { const at = ([t, d, nt, nd]) => put([p[0] + o[0] * t, d, p[1] + o[1] * t], [o[0] * nt, nd, o[1] * nt], m, s, t), now = [at(section[j]), at(section[j + 1])]; if (was) ix.push(was[0], now[0], now[1], was[0], now[1], was[1]); was = now; } }
  }
  box(-h0, h0, 1.3, D - F.round, -1, A.sill.height, M.METAL, 0.3);

  // ── shutter: slats, the rail at its foot, the lock on that. Moved up by the vertex shader, cut off at the surround. a: place in its slat
  { const n = Math.ceil((H - U.rail) / U.pitch * U.steps); let was = null;
    for (let i = 0; i <= n; i++) { const t = i / U.steps, z = U.rail + t * U.pitch, a = t * TAU, k = U.rib * Math.sin(a) * TAU / U.pitch, l = Math.hypot(1, k), row = [-h0, h0].map(u => put([u, U.d - U.rib * Math.cos(a), z], [0, 1 / l, -k / l], M.SLAT, t, 0)); if (was) ix.push(was[0], was[1], row[1], was[0], row[1], row[0]); was = row; }
    const f = U.d + U.railProud; box(-h0, h0, U.d - 0.4, f, A.sill.height + 0.1, U.rail, M.RAIL, 0.5);
    const zc = U.rail / 2 + 0.4, R = U.lock, turn = i => [Math.cos(i / 20 * TAU), Math.sin(i / 20 * TAU)], o = put([0, f + 0.9, zc], [0, 1, 0], M.LOCK);
    for (let i = 0; i < 20; i++) { const [a, b] = [turn(i), turn(i + 1)], p = (c, r, d) => [c[0] * r, d, zc + c[1] * r]; ix.push(o, put(p(a, R, f + 0.9), [0, 1, 0], M.LOCK, a[0] * R, a[1] * R), put(p(b, R, f + 0.9), [0, 1, 0], M.LOCK, b[0] * R, b[1] * R)); quad([p(a, R, f - 0.2), p(b, R, f - 0.2), p(b, R, f + 0.9), p(a, R, f + 0.9)], [(a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2], M.LOCK); } }
  quad([[-h0, T.d, 0], [h0, T.d, 0], [h0, T.d, H], [-h0, T.d, H]], [0, 1, 0], M.THROAT);

  // ── sign on two brackets
  const s0 = top + S.gap, s1 = s0 + S.height, sw = S.width / 2, e = S.border, sz = (s0 + s1) / 2;
  box(-sw - e, sw + e, S.depth[0], S.depth[1], s0 - e, s1 + e, M.FRAME, 0.5);
  quad([[-sw, s0], [sw, s0], [sw, s1], [-sw, s1]].map(([u, z]) => [u, S.depth[1] + 0.15, z]), [0, 1, 0], M.SIGN, [[-sw, -S.height / 2], [sw, -S.height / 2], [sw, S.height / 2], [-sw, S.height / 2]]);
  for (const s of [-1, 1]) box(s * sw * 0.6 - S.bracket / 2, s * sw * 0.6 + S.bracket / 2, S.depth[0] + 0.5, S.depth[1] - 1.5, top - 0.5, s0 - e + 0.3, M.METAL);

  const buf = kit.buffer(new Float32Array(v)), at = (loc, size, offset) => ({ loc, size, buffer: buf, stride: STRIDE, offset });
  const mesh = kit.mesh({ attributes: [at(0, 4, 0), at(1, 3, 4), at(2, 3, 7)], index: new Uint16Array(ix) });

  // ───────────── Shaders. uUnit: x, y, nx, ny. uState: shutter's lift 0 … 1, green 0 … 1, brightness of the sign, flash. uHalf: half the opening
  const PLACE = `uniform vec4 uUnit[${N}]; uniform vec4 uState[${N}]; uniform float uHalf[${N}];
vec3 turn(vec4 k, vec3 p){ return vec3(vec2(-k.w, k.z)*p.x + k.zw*p.y, p.z); }\n`;
  const GLOW = `vec3 signal(vec4 s){ return mix(${g(A.light.shut)}, ${g(A.light.open)}, s.y)*s.z; }\n`;
  const prog = kit.program('chute', PLACE + `layout(location=0) in vec4 aPos; layout(location=1) in vec3 aN; layout(location=2) in vec3 aM;
out vec3 vW; out vec3 vN; out vec3 vP; out vec2 vA; flat out int vM; flat out vec4 vU; flat out vec4 vS; flat out float vH;
void main(){
  vU = uUnit[gl_InstanceID]; vS = uState[gl_InstanceID]; vH = uHalf[gl_InstanceID]; vM = int(aM.x + 0.5); vA = aM.yz;
  if (vM <= ${M.FACE}) vA.x += aPos.w*(vH - ${g(h0)});          // the surround of a slot that has been widened: its chevrons keep their pitch along the longer top
  vP = vec3(aPos.x + aPos.w*vH, aPos.yz); if (vM >= ${M.SLAT} && vM <= ${M.LOCK}) vP.z += vS.x*${g(H + 2)};
  vW = vec3(vU.xy, 0.0) + turn(vU, vP); vN = turn(vU, aN); gl_Position = uVP*vec4(vW, 1.0);
}`, GLOW + `
in vec3 vW; in vec3 vN; in vec3 vP; in vec2 vA; flat in int vM; flat in vec4 vU; flat in vec4 vS; flat in float vH; out vec4 o;
float slab(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
void main(){
  bool moving = vM >= ${M.SLAT} && vM <= ${M.LOCK}; if (moving && vP.z > ${g(H + 1)}) discard;                // gone up behind the surround
  vec3 n = normalize(vN), v = normalize(uEye - vW), c, add = vec3(0.0); float px = max(length(dFdx(vP)), length(dFdy(vP))), gloss = 0.0, ao = 1.0;
  if (vM == ${M.SIGN}) {                                      // a padlock, or an arrow pointing down, on a lit face
    vec2 p = vA; float body = max(slab(p - vec2(0.0, -2.3), vec2(4.5, 3.4), 0.8), 0.95 - min(length(p - vec2(0.0, -1.7)), slab(p - vec2(0.0, -3.0), vec2(0.5, 1.4), 0.1) + 0.95));
    float bow = p.y > 2.4 ? abs(length(p - vec2(0.0, 2.4)) - 2.7) - 0.75 : max(abs(abs(p.x) - 2.7) - 0.75, 0.5 - p.y), lock = min(body, bow);
    float arrow = min(slab(p - vec2(0.0, 3.2), vec2(2.0, 3.2), 0.2), max(p.y - 0.8, (abs(p.x) - (p.y + 6.4)*0.85)*0.762));
    float ink = 1.0 - smoothstep(-0.5*px, 0.5*px, vS.y > 0.5 ? arrow : lock), edge = smoothstep(0.0, 1.6, min(${g(sw)} - abs(p.x), ${g(S.height / 2)} - abs(p.y)));
    o = vec4(applyHaze(signal(vS)*mix(${g(S.gain.clear)}, ${g(S.gain.foul)}, fogAmount(vW))*(0.6 + 0.4*edge)*mix(1.0, ${g(S.ink)}, ink), vW), 1.0); return;
  }
  if (vM == ${M.THROAT}) {                                    // follow the ray on into the wall: a hole with upright sides and a floor that drops away
    // From a place on the opening itself. On a pixel that the opening only partly covers the place is worked out for the pixel's middle,
    // which can lie beside the opening: seen from in line with that side, the ray then met the side behind its start, a long way back
    // towards the eye, and the light that fades with depth grew without limit instead: a row of white sparks down the edge.
    vec3 at = vec3(clamp(vP.x, -vH, vH), vP.y, clamp(vP.z, 0.0, ${g(H)}));
    vec2 er = uEye.xy - vU.xy; vec3 eye = vec3(dot(er, vec2(-vU.w, vU.z)), dot(er, vU.zw), uEye.z), l = normalize(at - eye); l.y = min(l.y, -1e-3);
    float side = ((l.x > 0.0 ? vH : -vH) - at.x)/(abs(l.x) < 1e-4 ? 1e-4*(l.x > 0.0 ? 1.0 : -1.0) : l.x), over = l.z > 1e-4 ? (${g(H)} - at.z)/l.z : 1e5, back = ${g(T.deep)}/-l.y;
    float dz = l.z - ${g(T.slope)}*l.y, ramp = dz < -1e-4 ? at.z/-dz : 1e5, t = max(min(min(side, over), min(back, ramp)), 0.0); vec3 q = at + l*t; float deep = ${g(T.d)} - q.y;
    bool low = ramp <= t; vec3 m = low ? vec3(0.0, 0.0, 1.0) : vec3(-vU.w, vU.z, 0.0)*(q.x > 0.0 ? -1.0 : 1.0);
    c = ${g(L.throat)}*(low ? 0.8 + 0.5*vnoise(vec2(q.x*0.9, deep*0.12)) : 0.55); if (low) c *= mix(${g(T.lipGain)}, 1.0, smoothstep(0.0, ${g(T.lip)}, deep));
    float die = exp(-deep/${g(T.fall)}); vec3 inside = shade(c, m, 0.0)*die*${g(T.light)}*(low ? 1.0 - 0.45*exp(-(vH - abs(q.x))/3.0) : 1.0);
    inside += ${g(A.light.open)}*(vS.w*vS.y*${g(A.light.inside)}*die*c); o = vec4(mix(inside*roomLight(vW.xy), applyFog(inside, vW), ${g(T.haze)}), 1.0); return;
  }
  float dirt = vnoise(vP.xz/9.0 + vP.y*0.3)*0.6 + 0.4*vnoise(vP.xz/2.3), low = smoothstep(26.0, 0.0, vP.z), fine = 1.0 - smoothstep(0.3, 1.2, px);
  if (vM == ${M.FRAME} || vM == ${M.FACE}) {
    c = ${g(L.frame)}; gloss = ${g(A.gloss.paint)};
    if (vM == ${M.FACE}) {
      float s = abs(vA.x) - abs(vA.y - ${g(F.width / 2)})*${g(A.chevron.lean)}, aa = max(px/${g(A.chevron.pitch)}, 0.01), y = smoothstep(-aa, aa, 0.25 - abs(fract(s/${g(A.chevron.pitch)}) - 0.5));
      vec3 paint = mix(${g(L.black)}, ${g(L.yellow)}, y); float rub = smoothstep(${g(A.chevron.wear[0])}, ${g(A.chevron.wear[1])}, vnoise(vP.xz/1.7)*0.45 + vnoise(vP.xz/6.0 + 3.0)*0.55 + 0.10*low);
      float band = ${g(F.width / 2 - F.border)} - abs(vA.y - ${g(F.width / 2)}); c = mix(c, mix(paint, c*1.25, rub*0.85), smoothstep(-0.5*px, 0.5*px, band));
    }
    c *= 1.0 - ${g(A.wear)}*dirt*(0.6 + 0.9*low);
    if (vN.z < 0.5 && vA.y < 0.1 && vM == ${M.FRAME} && vP.z < ${g(top - 0.5)}) ao = mix(0.45, 1.0, smoothstep(1.0, ${g(D)}, vP.y));      // inside of the opening
    ao *= 1.0 - 0.35*exp(-max(vP.z, 0.0)/3.0);
  } else if (vM == ${M.SLAT}) {
    float dip = 0.5 - 0.5*cos(vA.x*6.28318); c = ${g(L.shutter)}*(1.0 - ${g(A.wear)}*(dirt + 0.5*low)); ao = mix(0.42, 1.0, mix(0.6, dip, fine)); gloss = ${g(A.gloss.shutter)};
    n = normalize(mix(vec3(vU.zw, 0.0), n, mix(0.35, 1.0, fine)));                                             // too far off to tell the slats apart: flatter, so that they do not shimmer
  } else if (vM == ${M.RAIL}) { c = ${g(L.frame)}*(1.0 - ${g(A.wear)}*dirt); gloss = ${g(A.gloss.paint)}; }
  else {
    c = ${g(L.metal)}*(0.90 + 0.14*vnoise(vP.xz*vec2(0.4, 3.0))); gloss = ${g(A.gloss.metal)};
    if (vM == ${M.LOCK}) c *= mix(0.12, 1.0, smoothstep(-0.5*px, 0.5*px, min(slab(vA, vec2(0.35, 1.2), 0.1), 9.0)));       // its keyhole
  }
  if (moving) ao *= (1.0 - 0.5*exp(-(${g(H)} - vP.z)/4.0))*(1.0 - 0.45*exp(-(vH - abs(vP.x))/2.5));               // in the shade of the surround
  float ndl = dot(n, uSunDir), sh = ndl > 0.0 ? sunShadow(vW, n) : 0.0; vec3 r = reflect(-v, n), col = shade(c, n, sh);
  float f = 0.05 + 0.5*pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 5.0);
  col += gloss*(f*mix(uGroundAmbient*0.4, uZenith, smoothstep(-0.1, 0.8, r.z)) + uSunColor*(0.25 + 0.75*sh)*0.35*pow(max(dot(r, normalize(uSunDir + vec3(vU.zw*0.9, 0.0))), 0.0), ${g(A.gloss.power)}));      // the lamps hang out in the room, not over the wall
  float under = smoothstep(${g(H - 6)}, ${g(top)}, vP.z)*smoothstep(${g(sw + 16)}, ${g(sw * 0.5)}, abs(vP.x))*step(vP.z, ${g(top + 0.1)});
  add += signal(vS)*c*(${g(A.light.spill)}*under*max(n.z*0.6 + 0.4, 0.0));                                       // light the sign throws on the top of the surround
  o = vec4(applyFog(col*ao + add, vW), 1.0);
}`);
  const depth = kit.program('chute depth', PLACE + 'layout(location=0) in vec4 aPos; void main(){ vec4 k = uUnit[gl_InstanceID]; gl_Position = uSunVP*vec4(vec3(k.xy, 0.0) + turn(k, vec3(aPos.x + aPos.w*uHalf[gl_InstanceID], aPos.yz)), 1.0); }', 'void main(){}');
  // Two upright rectangles per chute, facing the room: darkness on the wall round the surround, and the sign's glow. uRect: middle z; half width (uWide: + uHalf), half height; cm off the wall
  const PLANE = PLACE + `layout(location=0) in vec2 aPos; uniform vec4 uRect; uniform float uWide; out vec2 vQ; out vec3 vW; flat out vec4 vU; flat out vec4 vS; flat out float vH;
void main(){ vU = uUnit[gl_InstanceID]; vS = uState[gl_InstanceID]; vH = uHalf[gl_InstanceID]; vQ = aPos*vec2(uRect.y + uWide*vH, uRect.z); vW = vec3(vU.xy, 0.0) + turn(vU, vec3(vQ.x, uRect.w, uRect.x + vQ.y)); gl_Position = uVP*vec4(vW, 1.0); }`;
  const K = A.contact, contact = kit.program('chute contact', PLANE, `in vec2 vQ; in vec3 vW; flat in float vH; out vec4 o;
void main(){ vec2 q = max(abs(vQ) - vec2(vH + ${g(F.width - F.corner)}, ${g(top / 2 - F.corner)}), 0.0); float a = ${g(K.dark)}*pow(clamp(1.0 - max(length(q) - ${g(F.corner)}, 0.0)/${g(K.reach)}, 0.0, 1.0), 2.0); o = vec4(0.0, 0.0, 0.0, a*(1.0 - fogAmount(vW))); }`);
  const halo = kit.program('chute glow', PLANE, GLOW + `in vec2 vQ; in vec3 vW; flat in vec4 vU; flat in vec4 vS; out vec4 o;
void main(){ vec2 q = max(abs(vQ) - ${g([sw, S.height / 2])}, 0.0)/${g([S.halo.width - sw, S.halo.height - S.height / 2])}; float k = clamp(1.0 - length(q), 0.0, 1.0), a = pow(k, ${g(S.halo.falloff)})*mix(${g(S.halo.clear)}, 1.0, airAt(vU.xy + vU.zw*20.0).r);
  o = vec4(signal(vS)*(${g(S.halo.gain)}*a*(1.0 - fogAmount(vW))), 1.0); }`);

  const unit = new Float32Array(N * 4), state = new Float32Array(N * 4), half = new Float32Array(N), flat = new Float32Array(N), slid = new Float32Array(N).fill(-1), lift = new Float32Array(N);
  const use = p => { gl.useProgram(p.p); gl.uniform4fv(p.u.uUnit, unit); if (p.u.uState) gl.uniform4fv(p.u.uState, state); if (p.u.uHalf) gl.uniform1fv(p.u.uHalf, half); };
  return {
    unit, lift, flat, reach: 0,            // for the floor's shader
    update(view, dt) {
      const s = view.building.slits, P = A.light, near = s.near, wave = P.pulse[0] + (P.pulse[1] - P.pulse[0]) * (0.5 + 0.5 * Math.sin(view.time * P.rate * TAU)); this.reach = s.reach;
      for (let k = 0; k < N; k++) {
        const to = s.open[k] ? 1 : 0, was = slid[k], x = was < 0 || !(dt > 0) ? to : was + Math.max(-dt / U.slide, Math.min(dt / U.slide, to - was)), o = k * 4;      // at once on the first frame and in a staged picture
        slid[k] = x; lift[k] = x * x * (3 - 2 * x); half[k] = s.half[k]; flat[k] = s.flat ? s.flat[k] : 0; unit[o] = s.X[k]; unit[o + 1] = s.Y[k]; unit[o + 2] = s.NX[k]; unit[o + 3] = s.NY[k];
        state[o] = lift[k]; state[o + 1] = Math.min(1, x * 4); state[o + 2] = to ? 1 + P.flash * s.lamp[k] : near === k ? wave : 1; state[o + 3] = s.lamp[k];
      }
    },
    drawShadow() { use(depth); mesh.draw(N); },
    drawOpaque() { use(prog); mesh.draw(N); },
    drawTransparent() {
      use(contact); gl.uniform4f(contact.u.uRect, top / 2, F.width + K.reach, top / 2 + K.reach, K.off); gl.uniform1f(contact.u.uWide, 1); kit.quad.draw(N);
      use(halo); gl.uniform4f(halo.u.uRect, sz, S.halo.width, S.halo.height, S.depth[1] + 0.3); gl.uniform1f(halo.u.uWide, 0); gl.blendFunc(gl.ONE, gl.ONE); kit.quad.draw(N); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    },
    dispose() { mesh.dispose(); gl.deleteBuffer(buf); for (const p of [prog, depth, contact, halo]) gl.deleteProgram(p.p); },
  };
}
