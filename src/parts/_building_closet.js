// The pyramid's supply closet: the two sliding leaves in its doorway, the metal frame round them, the track housing over the door with its
// sensor light, the hazard-edged sill that keeps the litter out, and the housing of the lit sign (its face is drawn by _building_screens.js).
// Used by building.js only. Draws: opaque 1, shadow 1 (the leaves), transparent 1 (their glass).
//
// Built in the doorway's own directions, from view.building.closet.door: u along the wall, to the right for someone facing the door from the
// room; d across it, 0 in the middle of the wall, above 0 out in the room; z up. The leaves slide into the wall itself (a pocket door): what
// has gone past the jamb is folded up there, so that no leaf can come out at the other end of a short piece of wall.
import { srgb } from '../look.js';

// ═════════════ ART: every colour and size of the closet. Tune here ═════════════
export const ART = {
  // ── the room's air and light (used by building.js)
  light: { foul: 1.45, clear: 1.05 },                                              // brightness in the closet, 1 = a clean room's average: while the building is dirty, and once it is restored (all lamps are brighter then)
  spill: 95,                                                                       // cm the clean air and the light reach out of the open doorway
  tint: [0.93, 1.0, 1.10],                                                         // multiplies the colours of floor, walls and ceiling: the cool white
  paint: { color: srgb(0.88, 0.90, 0.90), wall: 0.62, floor: srgb(0.60, 0.62, 0.62), floorShare: 0.45 },      // washable paint over the sandstone, a paler floor: colours; how much of the stone they hide
  // ── sizes, cm. Door height, frame width and how far the frame stands out are the other doorways' (ART.shell in building.js)
  leaf: { thick: 4, rubber: 1.5, tuck: 4, glass: { from: 13, width: 10, z: [98, 176] }, trim: 1.1, kick: { z: [10, 36], inset: 3 } },      // rubber: at the edge where they meet; tuck: how far behind the jamb; glass, kick: from that edge
  slot: 3.4,                                                                       // half width of the dark slot in jambs and head through which they slide
  sill: { height: 6, slope: 3.2, lip: 3.6, stripe: 9, rib: 1.7 },                  // slope: depth of the bevel on either side; lip: height at which it starts; length of a yellow + black pair; between the ribs on top
  header: { height: 12, depth: 9, gap: 0.5, bevel: 0.8 },                          // the track housing: above the frame, as wide as it
  sensor: { half: 5.5, height: 2.6, rim: 1.4, proud: 0.5 },                        // the light on it
  sign: { w: 112, h: 24, gap: 2.5, rim: 2, depth: 3, em: 15, text: 'SUPPLIES', density: 8 },      // gap: above the housing; depth of its box; em: height of the type; texels per cm
  // ── colours
  color: {
    leaf: srgb(0.60, 0.67, 0.69), steel: srgb(0.60, 0.62, 0.63), frame: srgb(0.44, 0.47, 0.48), header: srgb(0.36, 0.39, 0.41), bezel: srgb(0.10, 0.11, 0.12),
    rubber: srgb(0.115, 0.12, 0.125), slot: srgb(0.05, 0.05, 0.055), yellow: srgb(0.93, 0.70, 0.08), black: srgb(0.09, 0.09, 0.09), glass: srgb(0.70, 0.85, 0.86),
  },
  glass: { alpha: 0.16, shine: 0.55 },                                             // how much it hides; how much it mirrors at a glancing angle
  lamp: { shut: srgb(1.0, 0.34, 0.08), shutGain: 0.55, open: srgb(0.20, 1.0, 0.38), openGain: 1.5, foul: 3.0 },      // the sensor light; foul: times as bright behind so much smog that nothing else shows
  gloss: { paint: 0.35, metal: 0.8, rubber: 0.12, power: 40 }, wear: 0.12,         // strength of the lamps' highlight, its narrowness; grime on the paint
};
const STRIDE = 8, M = { LEAF: 0, KICK: 1, FRAME: 2, HEADER: 3, RUBBER: 4, SLOT: 5, SILL: 6, HAZARD: 7, SENSOR: 8, BEZEL: 9 };

// Where things over the door are, z in cm: [bottom, top] of the housing, middle of the sign
const above = S => { const H = ART.header, G = ART.sign, z0 = S.door.height + S.casing.width + H.gap, z1 = z0 + H.height; return { z0, z1, sign: z1 + G.gap + G.rim + G.h / 2 }; };
// The lit sign for createScreens: on the face of the wall that looks into the room
export function closetSign(K, S) {
  const D = K.door, G = ART.sign, out = D.thick / 2; return { x: D.x - D.nx * out, y: D.y - D.ny * out, nx: -D.nx, ny: -D.ny, z: above(S).sign, w: G.w, h: G.h, out: G.depth + 0.6, em: G.em, text: G.text, density: G.density };
}

export function createCloset({ gl, kit }, K, S, casterHeight) {      // K: view.building.closet; S: ART.shell of building.js; casterHeight: how tall walls count for shadows
  const g = kit.glsl, A = ART, C = A.color, D = K.door, t2 = D.thick / 2, top = S.door.height, l = S.casing.lining, p = S.casing.proud, cw = S.casing.width, clear = D.half - l, v = [], ix = [];
  const slide = D.half + 0.5, limit = D.half + A.leaf.tuck;      // cm a leaf goes; nothing of it gets further than this from the middle

  // ───────────── Geometry. Vertex: place u d z, normal, material, which leaf (-1, 1; 0: does not move)
  const quad = (q, n, m, leaf = 0) => { const o = v.length / STRIDE; for (const a of q) v.push(...a, ...n, m, leaf); ix.push(o, o + 1, o + 2, o, o + 2, o + 3); };
  // A box from d0 out to d1, the edges of its front bevelled by `e`; s = -1: the same on the closet's side of the wall
  function box(u0, u1, d0, d1, z0, z1, m, { e = 0, s = 1, leaf = 0 } = {}) {
    if (u0 > u1) [u0, u1] = [u1, u0];
    const f = d1 - e, a = u0 + e, b = u1 - e, c = z0 + e, t = z1 - e, h = Math.SQRT1_2, Q = (q, n) => quad(q.map(([x, y, z]) => [x, y * s, z]), [n[0], n[1] * s, n[2]], m, leaf);
    Q([[a, d1, c], [b, d1, c], [b, d1, t], [a, d1, t]], [0, 1, 0]); Q([[u0, d0, z0], [u1, d0, z0], [u1, d0, z1], [u0, d0, z1]], [0, -1, 0]);
    Q([[u0, d0, z0], [u0, f, z0], [u0, f, z1], [u0, d0, z1]], [-1, 0, 0]); Q([[u1, d0, z0], [u1, f, z0], [u1, f, z1], [u1, d0, z1]], [1, 0, 0]);
    Q([[u0, d0, z0], [u1, d0, z0], [u1, f, z0], [u0, f, z0]], [0, 0, -1]); Q([[u0, d0, z1], [u1, d0, z1], [u1, f, z1], [u0, f, z1]], [0, 0, 1]);
    if (!e) return;
    Q([[u0, f, z0], [a, d1, c], [a, d1, t], [u0, f, z1]], [-h, h, 0]); Q([[u1, f, z0], [b, d1, c], [b, d1, t], [u1, f, z1]], [h, h, 0]);
    Q([[u0, f, z0], [u1, f, z0], [b, d1, c], [a, d1, c]], [0, h, -h]); Q([[u0, f, z1], [u1, f, z1], [b, d1, t], [a, d1, t]], [0, h, h]);
  }

  // ── the leaves, as they are when shut: each from the middle to behind its jamb
  const L = A.leaf, G = L.glass, h2 = L.thick / 2, foot = A.sill.height - 1, head = top + 1, panes = [];
  for (const k of [-1, 1]) {
    const us = [L.rubber, G.from, G.from + G.width, limit], zs = [foot, ...G.z, head], at = u => k * u;
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) if (i !== 1 || j !== 1) quad([[at(us[i]), s * h2, zs[j]], [at(us[i + 1]), s * h2, zs[j]], [at(us[i + 1]), s * h2, zs[j + 1]], [at(us[i]), s * h2, zs[j + 1]]], [0, s, 0], M.LEAF, k);      // in nine, so that no edge ends in the middle of another
    for (const [u, n] of [[us[1], k], [us[2], -k]]) quad([[at(u), -h2, zs[1]], [at(u), h2, zs[1]], [at(u), h2, zs[2]], [at(u), -h2, zs[2]]], [n, 0, 0], M.LEAF, k);
    for (const [z, n] of [[zs[1], 1], [zs[2], -1]]) quad([[at(us[1]), -h2, z], [at(us[2]), -h2, z], [at(us[2]), h2, z], [at(us[1]), h2, z]], [0, 0, n], M.LEAF, k);
    box(at(0), at(L.rubber), -h2 - 0.2, h2 + 0.2, foot, head, M.RUBBER, { leaf: k });
    for (const s of [-1, 1]) {
      const T = L.trim, o = { s, leaf: k }, d0 = h2 - 0.3, d1 = h2 + 0.45, [z0, z1] = G.z;
      box(at(us[1] - T), at(us[1]), d0, d1, z0 - T, z1 + T, M.BEZEL, o); box(at(us[2]), at(us[2] + T), d0, d1, z0 - T, z1 + T, M.BEZEL, o); box(at(us[1]), at(us[2]), d0, d1, z0 - T, z0, M.BEZEL, o); box(at(us[1]), at(us[2]), d0, d1, z1, z1 + T, M.BEZEL, o);
      box(at(L.kick.inset), at(clear - L.kick.inset), h2 - 0.2, h2 + 0.35, ...L.kick.z, M.KICK, o);
    }
    panes.push([at(us[1]), zs[1], k], [at(us[2]), zs[1], k], [at(us[2]), zs[2], k], [at(us[1]), zs[1], k], [at(us[2]), zs[2], k], [at(us[1]), zs[2], k]);
  }
  const leaves = ix.length;

  // ── the frame: jambs and head, with the slots the leaves slide in; a casing on either face
  for (const k of [-1, 1]) {
    const u = k * clear, e = t2 - 1; quad([[u, -e, -1], [u, e, -1], [u, e, top], [u, -e, top]], [-k, 0, 0], M.FRAME);
    quad([[u - k * 0.15, -A.slot, foot], [u - k * 0.15, A.slot, foot], [u - k * 0.15, A.slot, top], [u - k * 0.15, -A.slot, top]], [-k, 0, 0], M.SLOT);
    for (const s of [-1, 1]) box(u, k * (D.half + cw), e, t2 + p, -1, top + cw, M.FRAME, { e: 0.5, s });
  }
  quad([[-clear, -t2 + 1, top], [clear, -t2 + 1, top], [clear, t2 - 1, top], [-clear, t2 - 1, top]], [0, 0, -1], M.FRAME);
  quad([[-clear, -A.slot, top - 0.15], [clear, -A.slot, top - 0.15], [clear, A.slot, top - 0.15], [-clear, A.slot, top - 0.15]], [0, 0, -1], M.SLOT);
  for (const s of [-1, 1]) box(-clear, clear, t2 - 1, t2 + p, top, top + cw, M.FRAME, { e: 0.5, s });

  // ── over the door: the track housing on either face, a sensor light on it; the sign's box on the room's
  const { z0, z1, sign } = above(S), H = A.header, N = A.sensor, zm = (z0 + z1) / 2, w = D.half + cw, X = A.sign, front = t2 + H.depth;
  for (const s of [-1, 1]) {
    box(-w, w, t2 - 1, front, z0, z1, M.HEADER, { e: H.bevel, s });
    box(-N.half - N.rim, N.half + N.rim, front - 0.5, front + N.proud, zm - N.height / 2 - N.rim, zm + N.height / 2 + N.rim, M.BEZEL, { e: 0.3, s });
    box(-N.half, N.half, front, front + N.proud + 0.3, zm - N.height / 2, zm + N.height / 2, M.SENSOR, { e: 0.2, s });
  }
  box(-X.w / 2 - X.rim, X.w / 2 + X.rim, t2 - 1, t2 + X.depth, sign - X.h / 2 - X.rim, sign + X.h / 2 + X.rim, M.BEZEL, { e: 0.6 });

  // ── the sill
  const Z = A.sill, su = clear + 0.4, n = [Z.height - Z.lip, Z.slope], nl = Math.hypot(...n);
  for (const s of [-1, 1]) {
    quad([[-su, s * t2, -1], [su, s * t2, -1], [su, s * t2, Z.lip], [-su, s * t2, Z.lip]], [0, s, 0], M.HAZARD);
    quad([[-su, s * t2, Z.lip], [su, s * t2, Z.lip], [su, s * (t2 - Z.slope), Z.height], [-su, s * (t2 - Z.slope), Z.height]], [0, s * n[0] / nl, n[1] / nl], M.HAZARD);
  }
  quad([[-su, -t2 + Z.slope, Z.height], [su, -t2 + Z.slope, Z.height], [su, t2 - Z.slope, Z.height], [-su, t2 - Z.slope, Z.height]], [0, 0, 1], M.SILL);

  const buf = kit.buffer(new Float32Array(v)), at = (loc, size, offset) => ({ loc, size, buffer: buf, stride: STRIDE, offset });
  const mesh = kit.mesh({ attributes: [at(0, 3, 0), at(1, 3, 3), at(2, 2, 6)], index: new Uint16Array(ix) });
  const glassMesh = kit.mesh({ attributes: [{ loc: 0, size: 3, data: new Float32Array(panes.flat()) }], count: panes.length });

  // ───────────── Shaders. uOpen: 0 shut … 1 open. Outwards is -(nx, ny), so u runs along (ny, -nx)
  const PLACE = `uniform float uOpen;
float slid(float u, float leaf){ return leaf == 0.0 ? u : leaf*min(abs(u) + uOpen*${g(slide)}, ${g(limit)}); }
vec3 turn(vec3 q){ return vec3(${g([D.ny, -D.nx])}*q.x - ${g([D.nx, D.ny])}*q.y, q.z); }
vec3 place(vec3 q){ return vec3(${g([D.x, D.y])}, 0.0) + turn(q); }
`;
  const prog = kit.program('closet door', PLACE + `layout(location=0) in vec3 aPos; layout(location=1) in vec3 aN; layout(location=2) in vec2 aM;
out vec3 vW; out vec3 vP; flat out vec3 vN; flat out vec3 vNl; flat out int vM; flat out float vLeaf;
void main(){ vP = vec3(slid(aPos.x, aM.y), aPos.yz); vW = place(vP); vN = turn(aN); vNl = aN; vM = int(aM.x + 0.5); vLeaf = aM.y; gl_Position = uVP*vec4(vW, 1.0); }`, `uniform float uOpen;
in vec3 vW; in vec3 vP; flat in vec3 vN; flat in vec3 vNl; flat in int vM; flat in float vLeaf; out vec4 o;
void main(){
  vec3 n = vN, v = normalize(uEye - vW), c; float px = max(length(dFdx(vP)), length(dFdy(vP))), gloss = ${g(A.gloss.paint)}, ao = 1.0, fine = 1.0 - smoothstep(0.15, 0.7, px);
  if (vM == ${M.SENSOR}) {
    vec2 q = abs(vP.xz - ${g([0, zm])})/${g([N.half, N.height / 2])}; float edge = smoothstep(1.05, 0.5, max(q.x, q.y));
    vec3 l = uOpen > 0.0 ? ${g(A.lamp.open)}*${g(A.lamp.openGain)} : ${g(A.lamp.shut)}*${g(A.lamp.shutGain)};
    o = vec4(applyHaze(l*(0.55 + 0.45*edge)*mix(1.0, ${g(A.lamp.foul)}, fogAmount(vW)), vW), 1.0); return;
  }
  float u = vLeaf == 0.0 ? vP.x : abs(vP.x) - uOpen*${g(slide)}, d = vP.y, z = vP.z, deep = ${g(t2)} - abs(d);      // u: on a leaf, cm from the edge where they meet
  float dirt = vnoise(vec2(u*0.11 + d*0.3 + vLeaf*9.0, z*0.11))*0.6 + 0.4*vnoise(vec2(u, z)*0.43 + vLeaf*5.0), grime = 1.0 - ${g(A.wear)}*dirt*(1.0 + 0.8*smoothstep(70.0, 5.0, z));
  if (vM == ${M.LEAF}) c = ${g(C.leaf)}*grime;
  else if (vM == ${M.KICK}) { c = ${g(C.steel)}*grime*(1.0 + 0.16*(vnoise(vec2(u*0.12, z*5.0)) - 0.5)*fine); gloss = ${g(A.gloss.metal)}; }      // brushed
  else if (vM == ${M.FRAME}) { c = ${g(C.frame)}*grime*(1.0 + 0.10*(vnoise(vec2((u + d)*5.0, z*0.1)) - 0.5)*fine); gloss = ${g(A.gloss.metal)}; }
  else if (vM == ${M.HEADER}) { c = ${g(C.header)}*grime; }
  else if (vM == ${M.BEZEL}) c = ${g(C.bezel)};
  else if (vM == ${M.SLOT}) { c = ${g(C.slot)}; gloss = 0.0; }
  else if (vM == ${M.RUBBER}) { c = ${g(C.rubber)}; gloss = ${g(A.gloss.rubber)}; }
  else if (vM == ${M.SILL}) {
    float rib = abs(fract(d/${g(Z.rib)}) - 0.5)*2.0, k = 1.0 - smoothstep(0.2, 0.9, px); c = ${g(C.rubber)}*mix(1.0, 0.65 + 0.6*smoothstep(0.3, 0.6, rib), k)*(0.9 + 0.35*dirt); gloss = ${g(A.gloss.rubber)};
    float groove = smoothstep(${g(A.slot + 0.4)} + px, ${g(A.slot)}, abs(d)); c = mix(c, ${g(C.slot)}, groove); ao = 1.0 - 0.35*smoothstep(8.0, 0.0, ${g(clear)} - abs(u));
  } else {                                                     // yellow and black, slanting
    float s = fract((u + (z - d*sign(d))*0.9)/${g(Z.stripe)}), aa = px/${g(Z.stripe)} + 0.01, yellow = smoothstep(-aa, aa, 0.25 - abs(s - 0.5));
    float worn = smoothstep(0.62, 0.80, vnoise(vec2(u*0.7, z + d)) *0.6 + 0.4*vnoise(vec2(u*2.3, z*3.0 + d*2.0)));
    c = mix(${g(C.black)}, ${g(C.yellow)}, yellow*(1.0 - 0.75*worn))*(0.9 + 0.15*dirt); gloss = ${g(A.gloss.rubber)}; ao = 0.72 + 0.28*smoothstep(0.0, 4.0, z);
  }
  // soft darkness: of what lies back in the doorway, and at its corners
  if (vLeaf != 0.0) {
    if (vM == ${M.KICK} && abs(vNl.y) < 0.5) ao = 0.6;         // the plate's thin edges: no brighter than the leaf, or they glitter from afar
    ao *= (1.0 - 0.42*exp(-max(${g(clear)} - abs(vP.x), 0.0)/5.0))*(1.0 - 0.50*exp(-max(${g(top)} - z, 0.0)/9.0))*(1.0 - 0.30*exp(-max(z - ${g(Z.height)}, 0.0)/7.0));
    if (vM == ${M.LEAF}) { vec2 q = abs(vec2(u - ${g(G.from + G.width / 2)}, z - ${g((G.z[0] + G.z[1]) / 2)})) - ${g([G.width / 2 + L.trim, (G.z[1] - G.z[0]) / 2 + L.trim])}; ao *= 1.0 - 0.22*exp(-max(length(max(q, 0.0)), 0.0)/0.8); vec2 k = abs(vec2(u - ${g(clear / 2)}, z - ${g((L.kick.z[0] + L.kick.z[1]) / 2)})) - ${g([clear / 2 - L.kick.inset, (L.kick.z[1] - L.kick.z[0]) / 2])}; ao *= 1.0 - 0.22*exp(-length(max(k, 0.0))/0.8); }
  } else if (vM == ${M.FRAME}) {
    ao *= 1.0 - 0.30*exp(-max(z, 0.0)/12.0); if (abs(vNl.y) < 0.5) ao *= mix(1.0, 0.70, smoothstep(0.0, ${g(t2)}, deep))*(vNl.z < -0.5 ? 0.75 : 1.0 - 0.25*smoothstep(14.0, 0.0, ${g(top)} - z));
  } else if (vM == ${M.HEADER}) { if (vNl.z < -0.5) ao = 0.6; else if (vNl.z > 0.5) ao = mix(0.6, 1.0, smoothstep(0.0, 7.0, -deep)); }
  float inside = vNl.y < -0.5 || (abs(vNl.y) < 0.5 && d < 0.0) ? 1.0 : 0.0; c *= mix(vec3(1.0), ${g(A.tint)}, inside);
  float ndl = dot(n, uSunDir), sh = ndl > 0.0 ? sunShadow(vW, n) : 0.0; vec3 r = reflect(-v, n), col = shade(c, n, sh);
  float f = 0.05 + 0.5*pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 5.0); vec2 away = normalize(n.xy + 1e-4);
  col += gloss*(f*mix(uGroundAmbient*0.4, uZenith, smoothstep(-0.1, 0.8, r.z)) + uSunColor*(0.25 + 0.75*sh)*0.35*pow(max(dot(r, normalize(uSunDir + vec3(away*0.9, 0.0))), 0.0), ${g(A.gloss.power)}));      // the lamps hang out in the room, not over the wall
  o = vec4(applyHaze(col*ao*roomLight(vW.xy + n.xy*14.0), vW), 1.0);      // the light in front of the face, not in the wall
}`);
  const depth = kit.program('closet door depth', PLACE + `layout(location=0) in vec3 aPos; layout(location=2) in vec2 aM;
void main(){ gl_Position = uSunVP*vec4(place(vec3(slid(aPos.x, aM.y), aPos.y, min(aPos.z, ${g(casterHeight)}))), 1.0); }`, 'void main(){}');
  const glass = kit.program('closet door glass', PLACE + `layout(location=0) in vec3 aPos; out vec3 vW; out vec2 vQ;
void main(){ vQ = vec2(abs(aPos.x), aPos.y); vW = place(vec3(slid(aPos.x, aPos.z), 0.0, aPos.y)); gl_Position = uVP*vec4(vW, 1.0); }`, `in vec3 vW; in vec2 vQ; out vec4 o;
void main(){
  vec3 v = normalize(uEye - vW), n = vec3(${g([D.nx, D.ny])}, 0.0); n *= sign(dot(n, v)); vec3 r = reflect(-v, n); float f = 0.04 + 0.96*pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 5.0), band = smoothstep(0.35, 0.65, vnoise(vec2(vQ.y*0.022 + vQ.x*0.05, 3.0)));
  float a = clamp(${g(A.glass.alpha)}*(0.8 + 0.4*band) + f*${g(A.glass.shine)}, 0.0, 1.0); vec3 c = mix(${g(C.glass)}*0.6, uZenith, 0.35 + 0.4*smoothstep(-0.1, 0.8, r.z));
  o = vec4(applyHaze(c*roomLight(vW.xy + n.xy*14.0), vW), a);
}`);
  let open = 0;
  return {
    update(view) { open = Math.min(1, Math.max(0, view.building.closet.open)); },
    drawShadow() { if (open >= 1) return; gl.useProgram(depth.p); gl.uniform1f(depth.u.uOpen, open); mesh.range(0, leaves); },
    drawOpaque() { gl.useProgram(prog.p); gl.uniform1f(prog.u.uOpen, open); mesh.draw(); },
    drawTransparent() { if (open >= 1) return; gl.useProgram(glass.p); gl.uniform1f(glass.u.uOpen, open); glassMesh.draw(); },
    dispose() { mesh.dispose(); glassMesh.dispose(); gl.deleteBuffer(buf); for (const q of [prog, depth, glass]) gl.deleteProgram(q.p); },
  };
}
