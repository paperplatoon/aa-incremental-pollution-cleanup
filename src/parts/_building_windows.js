// The pyramid's windows, one per entry of view.building.windows: the reveal in the thickness of the outer wall, a sill board, a slim dark
// frame with one or two mullions, and the glass. Used by building.js only. Draws: opaque 1, transparent 1 (all the glass). The wall itself is
// cut open by buildGrid; nothing opaque stands in the opening, so the world outside (vista.js, on the far plane) shows through it.
//
// The glass is caked with grime while its room is foul and clears in patches as the room's `air` rises. The view behind it is fogged by
// vista.js, so only the pane's own colour is hazed here.
// The daylight on the floor is worked out once, at the start, into a small texture (bakeDaylight); the floor's shader fades it in with the air.
//
// Built in a window's own directions: u along the wall, to the right for someone facing it; d into the wall, 0 at its inner face; z up.

const ART = {                              // cm
  sill: { thick: 3, over: 5, side: 6, past: 2 },         // the board: its top is the rules' sill; how far it stands into the room, past the opening on either side, and out of the wall
  frame: { d: [13, 19], width: 3.6, foot: 2.4 },         // depth in the wall, from and to; its bars; the bottom one, slim so as not to hide the drop
  mullion: { d: [13.6, 18.4], width: 2.8, two: 55 },     // two from this half width up, else one
  glass: 16,                                             // depth in the wall
  dirt: { blot: [44, 14], streak: [2.6, 46], shares: [0.50, 0.30, 0.20], range: [0.22, 0.74], rim: 0.6, rimReach: 9, low: 0.12, soft: 0.17, veil: 0.5 },
  //   size of the blots; width and length of the streaks; how much each counts; the noise range stretched to 0…1; how much longer the rims stay dirty, and how wide; the same for the lower part;
  //   softness of a patch's edge, in air; the thin film left between the patches, gone in clear air
  sun: { az: 1.6, el: 4.6 },               // degrees: ART.sun of parts/vista.js
  floorEl: 26,                             // the height the sun is given for its patch on the floor. At the true 6° the light would first touch the floor 9 m from the wall
  patch: { fade: [330, 520], soft: 5, spread: 0.035 },   // cm from the wall over which it fades out; blur of its edges, cm, and more per cm of the light's way
  bake: 5,                                 // cm per texel of the daylight on the floor
};
const STRIDE = 15;
const M = { STONE: 0, SILL: 1, FRAME: 2 }, rad = Math.PI / 180;
const mullions = half => (half >= ART.mullion.two ? [-half / 3, half / 3] : [0]);

// How much daylight reaches the floor: one byte for the sky (its largest value is 1), one for the sun. Room by room, so none of it passes a wall.
export function bakeDaylight(gl, B, { W, H }) {
  const A = ART, w = Math.round(W / A.bake), h = Math.round(H / A.bake), sky = new Float32Array(w * h), sun = new Float32Array(w * h), K = B.closet, C = B.core;
  const clamp = x => Math.min(1, Math.max(0, x)), edge = (x, half, s) => clamp((half - Math.abs(x)) / s + 0.5), S = [Math.cos(A.sun.az * rad), Math.sin(A.sun.az * rad)], rise = Math.tan(A.floorEl * rad);
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  for (const q of B.windows) {
    const Z = B.zones[q.zone], ax = -q.ny, ay = q.nx, out = -(S[0] * q.nx + S[1] * q.ny), side = S[0] * ax + S[1] * ay, zs = [0, 1, 2, 3].map(i => q.z0 + (q.z1 - q.z0) * (i + 0.5) / 4), us = [0, 1, 2, 3, 4].map(i => q.half * ((i + 0.5) / 2.5 - 1));
    for (let j = Math.floor(Z.y0 / H * h); j <= Math.min(h - 1, Math.floor(Z.y1 / H * h)); j++) for (let i = Math.floor(Z.x0 / W * w); i <= Math.min(w - 1, Math.floor(Z.x1 / W * w)); i++) {
      const x = (i + 0.5) * W / w, y = (j + 0.5) * H / h; if (K && x > K.ex0 && x < K.ex1 && y > K.ey0 && y < K.ey1) continue;
      const u = (x - q.x) * ax + (y - q.y) * ay, v = Math.max(1, (x - q.x) * q.nx + (y - q.y) * q.ny); let s = 0;
      for (const z of zs) for (const k of us) { const r2 = (u - k) ** 2 + v * v + z * z; s += z * v / (r2 * r2); }      // an upright patch of even sky, seen from the floor
      sky[j * w + i] += s * q.half * (q.z1 - q.z0);
      if (out < 0.2) continue;
      const far = (v + A.glass) / out, z = far * rise, p = A.patch.soft + A.patch.spread * far, at = u + side * far;      // where the light came through the glass
      let l = edge(at, q.half - A.frame.width, p) * edge(u + side * v / out, q.half, p) * edge(z - (q.z0 + q.z1) / 2, (q.z1 - q.z0) / 2 - A.frame.width, p * rise) * (1 - smooth(...A.patch.fade, v));
      if (l > 0) for (const m of mullions(q.half)) l *= 1 - edge(at - m, A.mullion.width / 2, p) * Math.min(1, A.mullion.width / p);
      if (l > 0 && C) { const t = clamp(((C.x - x) * S[0] + (C.y - y) * S[1]) / (v / out)) * v / out; l *= clamp((Math.hypot(x + S[0] * t - C.x, y + S[1] * t - C.y) - C.r) / p + 0.5); }      // the lift shaft in the way
      sun[j * w + i] = Math.max(sun[j * w + i], l);
    }
  }
  const top = sky.reduce((a, b) => Math.max(a, b), 1e-9), data = new Uint8Array(w * h * 2), tex = gl.createTexture();
  for (let t = 0; t < w * h; t++) { data[t * 2] = Math.round(255 * sky[t] / top); data[t * 2 + 1] = Math.round(255 * sun[t]); }
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, w, h, 0, gl.RG, gl.UNSIGNED_BYTE, data); gl.generateMipmap(gl.TEXTURE_2D);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  return tex;
}

const sunColor = (look, L) => (look.vista ? look.vista.sun.light : L.sun).map(v => v * L.sunGain);
// The floor shader's share: what the daylight adds to a floor of colour c at p, in air of that haze
export function floorDay(kit, look, { W, H }) {
  const g = kit.glsl, L = look.office.windows;
  return `uniform sampler2D uDay;
vec3 windowLight(vec2 p, float haze){ vec2 d = texture(uDay, p/${g([W, H])}).rg; float a = 1.0 - haze; return (${g(L.sky.map(v => v * L.skyGain))}*d.r + ${g(sunColor(look, L))}*d.g)*a*a; }
`;
}

export function createWindows({ gl, look, kit }, B, S, lampGlsl) {      // S: ART.shell of building.js; lampGlsl: roomCell() and lampsAt(), see _building_grid.js
  const g = kit.glsl, A = ART, O = look.office, L = O.windows, t = B.wall, NZ = B.zones.length, v = [], ix = [], gv = [], gi = [];
  const sun = [Math.cos(A.sun.az * rad) * Math.cos(A.sun.el * rad), Math.sin(A.sun.az * rad) * Math.cos(A.sun.el * rad), Math.sin(A.sun.el * rad)];

  // ───────────── Geometry. Vertex: place 3, normal 3, u d z, material, half width, room, how squarely the sun looks in, sill, head
  for (const q of B.windows) {
    const { half: h, z0, z1 } = q, ax = -q.ny, ay = q.nx, P = ([u, d, z]) => [q.x + ax * u - q.nx * d, q.y + ay * u - q.ny * d, z], N = ([u, d, z]) => [ax * u - q.nx * d, ay * u - q.ny * d, z], east = Math.max(0, -(q.nx * sun[0] + q.ny * sun[1]));
    const quad = (pts, n, m) => { const o = v.length / STRIDE; for (const p of pts) v.push(...P(p), ...N(n), ...p, m, h, q.zone, east, z0, z1); ix.push(o, o + 1, o + 2, o, o + 2, o + 3); };
    const box = (u0, u1, d0, d1, a, b, m, skip = '') => {      // skip: of 'l r' (sides) 'i o' (towards the room, out) 'b t' (bottom, top)
      const has = f => !skip.includes(f);
      if (has('i')) quad([[u0, d0, a], [u1, d0, a], [u1, d0, b], [u0, d0, b]], [0, -1, 0], m); if (has('o')) quad([[u0, d1, a], [u1, d1, a], [u1, d1, b], [u0, d1, b]], [0, 1, 0], m);
      if (has('l')) quad([[u0, d0, a], [u0, d1, a], [u0, d1, b], [u0, d0, b]], [-1, 0, 0], m); if (has('r')) quad([[u1, d0, a], [u1, d1, a], [u1, d1, b], [u1, d0, b]], [1, 0, 0], m);
      if (has('b')) quad([[u0, d0, a], [u1, d0, a], [u1, d1, a], [u0, d1, a]], [0, 0, -1], m); if (has('t')) quad([[u0, d0, b], [u1, d0, b], [u1, d1, b], [u0, d1, b]], [0, 0, 1], m);
    };
    for (const s of [-1, 1]) quad([[s * h, 0, z0 - 1], [s * h, t, z0 - 1], [s * h, t, z1], [s * h, 0, z1]], [-s, 0, 0], M.STONE);
    quad([[-h, 0, z1], [h, 0, z1], [h, t, z1], [-h, t, z1]], [0, 0, -1], M.STONE);
    const I = A.sill, w = h + I.side;
    box(-w, w, -I.over, 0.5, z0 - I.thick, z0, M.SILL, 'o'); quad([[-h, 0.5, z0], [h, 0.5, z0], [h, t + I.past, z0], [-h, t + I.past, z0]], [0, 0, 1], M.SILL);
    const F = A.frame, [d0, d1] = F.d, b = F.width;
    box(-h, -h + b, d0, d1, z0, z1, M.FRAME, 'lbt'); box(h - b, h, d0, d1, z0, z1, M.FRAME, 'rbt'); box(-h + b, h - b, d0, d1, z0, z0 + F.foot, M.FRAME, 'lrb'); box(-h + b, h - b, d0, d1, z1 - b, z1, M.FRAME, 'lrt');
    for (const m of mullions(h)) box(m - A.mullion.width / 2, m + A.mullion.width / 2, ...A.mullion.d, z0 + F.foot - 0.5, z1 - b + 0.5, M.FRAME, 'bt');
    const o = gv.length / STRIDE; for (const p of [[-h + b * 0.5, A.glass, z0 + 1], [h - b * 0.5, A.glass, z0 + 1], [h - b * 0.5, A.glass, z1 - b * 0.5], [-h + b * 0.5, A.glass, z1 - b * 0.5]]) gv.push(...P(p), ...N([0, -1, 0]), ...p, 0, h, q.zone, east, z0, z1); gi.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  const mesh = (data, index) => { const buffer = kit.buffer(new Float32Array(data)), at = (loc, size, offset) => ({ loc, size, buffer, stride: STRIDE, offset }), m = kit.mesh({ attributes: [at(0, 3, 0), at(1, 3, 3), at(2, 3, 6), at(3, 4, 9), at(4, 2, 13)], index: new Uint16Array(index) }); return { draw: () => m.draw(), dispose() { m.dispose(); gl.deleteBuffer(buffer); } }; };
  const solid = mesh(v, ix), panes = mesh(gv, gi);

  // ───────────── Shaders
  const VS = `layout(location=0) in vec3 aPos; layout(location=1) in vec3 aN; layout(location=2) in vec3 aL; layout(location=3) in vec4 aM; layout(location=4) in vec2 aZ; uniform float uAir[${NZ}];
out vec3 vW; out vec3 vL; flat out vec3 vN; flat out vec3 vI; flat out vec2 vZ; flat out int vM;      // vI: half width, sun, the room's air; vZ: sill, head
void main(){ vW = aPos; vL = aL; vN = aN; vM = int(aM.x + 0.5); vZ = aZ; vI = vec3(aM.y, aM.w, uAir[int(aM.z + 0.5)]); gl_Position = uVP*vec4(aPos, 1.0); }`;
  const IN = `in vec3 vW; in vec3 vL; flat in vec3 vN; flat in vec3 vI; flat in vec2 vZ; flat in int vM; out vec4 o;\nconst vec3 SKY = ${g(L.sky)}*${g(L.revealGain)}, SUN = ${g(sunColor(look, L))};\n`;
  const prog = kit.program('window frames', VS, IN + `void main(){
  vec3 n = vN, v = normalize(uEye - vW), c, r = reflect(-v, n); float d = vL.y, haze = airAt(vW.xy).r, day = vI.z*vI.z, deep = clamp(d/${g(t)}, 0.0, 1.0), px = max(length(dFdx(vL)), length(dFdy(vL))), spec = 0.0;
  float grit = vnoise(vL.xz/1.3 + d)*(1.0 - smoothstep(0.5, 1.8, px)), blot = vnoise(vec2(vL.x + d, vL.z)/11.0), see = 0.25 + 0.75*deep, ao = 1.0;      // see: how much of the sky the spot looks at
  if (vM == ${M.STONE}) {
    c = mix(${g(O.wall)}, ${g(O.wallBand || O.wall)}, 0.35*blot)*(0.98 + 0.05*(grit - 0.5)); see *= n.z < -0.5 ? 0.55 : 0.8;
    float e = n.z < -0.5 ? 1e3 : abs(fract(vL.z/50.0 + 0.5) - 0.5)*50.0; c *= mix(1.0, mix(0.86, 1.0, smoothstep(0.35 - 0.5*px, 0.35 + 0.5*px, e)), min(1.0, 0.7/px));      // the courses run on round the corner
    ao = (1.0 - 0.30*deep)*(1.0 - 0.25*exp(-max(vZ.y - vL.z, 0.0)/7.0)*step(-0.5, n.z))*(1.0 - 0.25*exp(-max(vL.z - vZ.x, 0.0)/5.0));
  } else if (vM == ${M.SILL}) {
    c = ${g(L.sill)}*(0.94 + 0.10*blot + 0.06*(grit - 0.5)); spec = 0.10; if (n.z < -0.5) see = 0.0; if (n.z < 0.5) see *= 0.3;
    ao = n.z > 0.5 ? (1.0 - 0.45*smoothstep(0.0, 14.0, d))*(1.0 - 0.3*exp(-max(vI.x - abs(vL.x), 0.0)/5.0)*step(0.0, d)) : n.z < -0.5 ? 0.6 : 0.9;
  } else { c = ${g(L.frame)}*(0.94 + 0.12*blot); spec = 0.22; see = (d > ${g(A.glass)} ? 1.0 : 0.35)*(1.0 - 0.6*step(n.z, -0.5)); ao = 0.8; }
  c = mix(c, ${g(O.grime)}, haze*(0.25 + 0.45*blot)*(vM == ${M.FRAME} ? 0.4 : 1.0));
  float lamp = n.z > 0.5 ? 1.0 - 0.75*smoothstep(-2.0, 14.0, d) : 1.0;                       // the ceiling's light does not reach deep into the wall
  vec3 col = shade(c, n, lamp)*ao + spec*uZenith*(0.15 + 0.85*pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 4.0))*smoothstep(-0.2, 0.8, r.z)*ao;
  col += c*see*(SKY*day + SUN*day*vI.y*(0.10 + max(dot(n, ${g(sun)}), 0.0)) + ${g(L.film[1])}*${g(L.filmGain * 0.35)}*(1.0 - vI.z));      // daylight; through the grime a brown gleam of it
  o = vec4(applyFog(col, vW), 1.0);
}`);
  const D = A.dirt;
  const glass = kit.program('window glass', VS, lampGlsl + IN + `void main(){
  vec3 n = vN, v = normalize(uEye - vW), r = reflect(-v, n); float u = vL.x, z = vL.z, air = vI.z; vec2 seed = floor(n.xy*7.0 + 20.0);
  vec2 q = vec2(dot(vW.xy, vec2(-n.y, n.x)), z);                                             // along the wall of the whole building: no two windows alike
  // ── grime: 0…1, the higher the longer it stays
  float blot = vnoise(q/${g(D.blot[0])} + seed), spot = vnoise(q/${g(D.blot[1])} + seed*3.0), run = vnoise(vec2(q.x/${g(D.streak[0])}, z/${g(D.streak[1])}) + seed)*vnoise(vec2(q.x/9.0, z/60.0) + 5.0)*1.8;      // where water ran down: here and there
  float dirt = clamp((dot(vec3(blot, spot, run), ${g(D.shares)}) - ${g(D.range[0])})/${g(D.range[1] - D.range[0])}, 0.0, 1.0);
  float bar = vI.x >= ${g(A.mullion.two)} ? abs(abs(u) - vI.x/3.0) : abs(u), rim = min(min(vI.x - abs(u), bar) - 2.0, min(z - vZ.x - ${g(A.frame.foot)}, vZ.y - ${g(A.frame.width)} - z));
  float hold = clamp(mix(dirt, 1.0, ${g(D.rim)}*exp(-max(rim, 0.0)/${g(D.rimReach)})) + ${g(D.low)}*smoothstep(70.0, 0.0, z - vZ.x), 0.0, 1.0);
  float at = mix(${g(-D.soft)}, ${g(1 + D.soft)}, air), cover = 1.0 - (1.0 - smoothstep(at - ${g(D.soft)}, at + ${g(D.soft)}, hold))*(1.0 - ${g(D.veil)}*(1.0 - air));      // all of it at air 0, none at 1
  float thin = 1.0 - hold, fine = vnoise(q/2.3)*(1.0 - smoothstep(0.8, 3.0, length(fwidth(q))));
  vec3 film = mix(${g(L.film[0])}, ${g(L.film[1])}, clamp(0.12 + 0.85*thin + 0.18*(fine - 0.5), 0.0, 1.0))*${g(L.filmGain)}*mix(vec3(1.0), ${g(L.filmSun)}, vI.y);
  // ── clean glass: a slight tint, and the room in it
  float f = min(0.04 + 0.96*pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 5.0), 0.7)*${g(L.mirror)}, fog = fogAmount(vW);
  vec3 seen = mix(${g((O.slab || O.carpet)[0])}*1.2, ${g(O.wall)}*1.3, smoothstep(-0.5, -0.05, r.z)); seen = mix(seen, uZenith, smoothstep(0.15, 0.7, r.z));
  if (r.z > 0.02) { vec2 up = vW.xy + r.xy/r.z*(${g(B.height)} - z); seen += ${g(O.lampClear)}*${g(O.lampClearGain)}*lampsAt(up, roomCell(vW.xy), 14.0); }
  seen *= roomLight(vW.xy)*(1.0 - fog);
  vec3 clean = applyHaze(${g(L.tint)}, vW)*${g(L.tintAlpha)}*(1.0 - f) + seen*f; float hide = 1.0 - (1.0 - ${g(L.tintAlpha)})*(1.0 - f);
  o = vec4(mix(clean, applyHaze(film, vW), cover), mix(hide, 1.0, cover));                   // premultiplied
}`);
  const airs = new Float32Array(NZ);
  return {
    update(view) { for (let z = 0; z < NZ; z++) airs[z] = Math.min(1, Math.max(0, view.building.rooms[z].air)); },
    drawOpaque() { gl.useProgram(prog.p); gl.uniform1fv(prog.u.uAir, airs); solid.draw(); },
    drawTransparent() { gl.useProgram(glass.p); gl.uniform1fv(glass.u.uAir, airs); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); panes.draw(); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); },
    dispose() { solid.dispose(); panes.dispose(); gl.deleteProgram(prog.p); gl.deleteProgram(glass.p); },
  };
}
