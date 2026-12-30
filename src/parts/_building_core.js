// The lift shaft in the middle of a pyramid floor: a drum of brushed metal from floor to ceiling, and a sliding door on a diagonal for every
// room that meets there. Shut until the floor is clean, then open on a lit cabin. Used by building.js only. Draws: opaque 1.
//
// Everything is built once; the vertex shader slides the door leaves round the drum. Each door has a cabin of its own behind it, so that
// nobody looks through the shaft into the next room.
const TAU = Math.PI * 2, M = { SKIN: 0, LEAF: 1, FRAME: 2, RING: 3, BAR: 4, CABIN: 5, LAMP: 6, SILL: 7, CAP: 8, BARSIDE: 9 }, STRIDE = 10;

// Which way the doors face: at the middle of each room round the shaft, or, where one room goes all round it, the ways ART says
export function coreDoors(B, S) {
  const c = B.core, near = B.zones.filter(Z => c.x > Z.x0 && c.x < Z.x1 && c.y > Z.y0 && c.y < Z.y1);
  if (near.length) return S.core.lone.map(d => d * Math.PI / 180);
  const gap = Z => Math.hypot(Math.max(Z.x0 - c.x, 0, c.x - Z.x1), Math.max(Z.y0 - c.y, 0, c.y - Z.y1));
  return B.zones.filter(Z => gap(Z) < c.r).map(Z => Math.atan2(Math.sign((Z.y0 + Z.y1) / 2 - c.y), Math.sign((Z.x0 + Z.x1) / 2 - c.x))).sort((a, b) => a - b);
}

export function createCore({ gl, look, kit }, B, S, lamps, occlusion) {      // occlusion: GLSL with open(), and the texture unit 0 it reads
  const g = kit.glsl, C = B.core, D = S.core, L = look.office.lift, O = look.office, R = C.r, Z1 = B.height + 1, doors = coreDoors(B, S);
  const half = D.door / 2 / R, rim = half + D.frame / R, head = D.height, v = [], ix = [];

  // ───────────── Geometry. Vertex: place 3, normal 3, material, angle from the door's middle (or cm along a cabin wall), height, side
  const put = (r, a, z, n, m, u = 0, side = 0) => { v.push(C.x + Math.cos(a) * r, C.y + Math.sin(a) * r, z, ...n, m, u, z, side); return v.length / STRIDE - 1; };
  const quad = (a, b, c, d) => ix.push(a, b, c, a, c, d), steps = span => Math.max(1, Math.ceil(span / TAU * D.sides));
  function band(r, a0, a1, z0, z1, m, mid = 0, side = 0) {                  // upright and curved
    const n = steps(a1 - a0); let was = null;
    for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n, N = [Math.cos(a), Math.sin(a), 0], now = [z0, z1].map(z => put(r, a, z, N, m, side ? Math.abs(a - mid) : a - mid, side)); if (was) quad(was[0], now[0], now[1], was[1]); was = now; }
  }
  function flat(r0, r1, a0, a1, z, up, m, mid = 0) {                        // level, between two radii
    const n = steps(a1 - a0); let was = null;
    for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n, now = [r0, r1].map(r => put(r, a, z, [0, 0, up], m, a - mid)); if (was) quad(was[0], now[0], now[1], was[1]); was = now; }
  }
  const radial = (r0, r1, a, z0, z1, s, m, mid = 0, side = 0) => { const N = [-Math.sin(a) * s, Math.cos(a) * s, 0], u = side ? Math.abs(a - mid) : a - mid; quad(put(r0, a, z0, N, m, u, side), put(r1, a, z0, N, m, u, side), put(r1, a, z1, N, m, u, side), put(r0, a, z1, N, m, u, side)); };
  const F = R + D.proud, G = R + D.ring.proud, back = R - D.depth, leaf = R - D.leaf.back;

  doors.forEach((at, k) => {
    const next = k + 1 < doors.length ? doors[k + 1] : doors[0] + TAU, tuck = 3 / R;
    band(R, at + half + tuck, next - half - tuck, -1, Z1, M.SKIN, at); band(R, at - half - tuck, at + half + tuck, head + 3, Z1, M.SKIN, at);
    band(G, at + rim - 0.002, next - rim + 0.002, -1, D.ring.height, M.RING); flat(R - 1, G, at + rim - 0.002, next - rim + 0.002, D.ring.height, 1, M.RING);
    for (const s of [-1, 1]) {
      const [a0, a1] = s > 0 ? [at + half, at + rim] : [at - rim, at - half];
      band(F, a0, a1, -1, head + D.frame, M.FRAME, at); radial(R - 1, F, at + s * rim, -1, head + D.frame, s, M.FRAME, at); radial(back, F, at + s * half, -1, head, -s, M.FRAME, at);
      const [b0, b1] = s > 0 ? [at, at + half] : [at - half, at];
      band(leaf, b0, b1, 0.8, head + 1, M.LEAF, at, s); radial(leaf - D.leaf.thick, leaf, at, 0.8, head + 1, -s, M.LEAF, at, s);
    }
    band(F, at - half, at + half, head, head + D.frame, M.FRAME, at); flat(back, F, at - half, at + half, head, -1, M.FRAME, at); flat(R - 1, F, at - rim, at + rim, head + D.frame, 1, M.FRAME, at);
    flat(back - 1, F, at - half, at + half, D.sill, 1, M.SILL, at); band(F, at - half, at + half, -1, D.sill, M.SILL, at);
    // the bar above the door
    const I = D.bar, w = I.width / 2 / R, z0 = head + D.frame + I.gap, z1 = z0 + I.height, r = R + I.proud;
    band(r, at - w, at + w, z0, z1, M.BAR, at); for (const s of [-1, 1]) { radial(R - 1, r, at + s * w, z0, z1, s, M.BARSIDE, at); flat(R - 1, r, at - w, at + w, s > 0 ? z1 : z0, s, M.BARSIDE, at); }
    // the cabin: half its outline, from the door inwards, as [cm from the shaft's middle towards the door, cm to the side]
    const jx = Math.cos(half) * back, jy = Math.sin(half) * back, side = doors.length > 1 ? [[jx, jy], [jy + 1, jy], [D.cabin.back, D.cabin.back - 1]] : [[jx, jy], [-28, jy], [-46, jy - 14]];
    const line = [...side, ...side.slice().reverse().map(([a, b]) => [a, -b])], top = D.cabin.height, c = Math.cos(at), s = Math.sin(at);
    const point = ([a, b], z, n, m, u) => { v.push(C.x + c * a - s * b, C.y + s * a + c * b, z, ...n, m, u, z, 0); return v.length / STRIDE - 1; };
    let run = 0; const whole = line.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - line[i][0], p[1] - line[i][1]), 0);
    for (let i = 0; i + 1 < line.length; i++) {
      const p = line[i], q = line[i + 1], len = Math.hypot(q[0] - p[0], q[1] - p[1]), nx = -(q[1] - p[1]) / len, ny = (q[0] - p[0]) / len, sgn = nx * (20 - p[0]) + ny * -p[1] > 0 ? 1 : -1, N = [(c * nx - s * ny) * sgn, (s * nx + c * ny) * sgn, 0];
      quad(point(p, 0, N, M.CABIN, run - whole / 2), point(q, 0, N, M.CABIN, run + len - whole / 2), point(q, top, N, M.CABIN, run + len - whole / 2), point(p, top, N, M.CABIN, run - whole / 2)); run += len;
    }
    for (const [z, up, m] of [[D.sill * 0.6, 1, M.CABIN], [top, -1, M.LAMP]]) { const lip = Array.from({ length: 9 }, (_, i) => { const a = half * ((i + 1) / 5 - 1); return [Math.cos(a) * back, Math.sin(a) * back]; });      // round to the threshold
      const o = [...line, ...lip].map(p => point(p, z, [0, 0, up], m, 0)); for (let i = 1; i + 1 < o.length; i++) ix.push(o[0], o[i], o[i + 1]); }
  });
  band(G, 0, TAU, B.height - D.ring.height, B.height + 0.5, M.RING); flat(R - 1, G, 0, TAU, B.height - D.ring.height, -1, M.RING);
  flat(0, G, 0, TAU, Z1 + 0.2, 1, M.CAP);                                   // seen only with the roof off
  const buf = kit.buffer(new Float32Array(v)), at = (loc, size, offset) => ({ loc, size, buffer: buf, stride: STRIDE, offset });
  const mesh = kit.mesh({ attributes: [at(0, 3, 0), at(1, 3, 3), at(2, 4, 6)], index: new Uint16Array(ix) });

  // ───────────── Shader. The nearest lamp in each of the four directions draws a bright line down the brushed metal
  const pattern = lamps.all.filter(l => l.zone < B.zones.length), near = [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([sx, sy]) => {
    const l = pattern.filter(q => (q.x - C.x) * sx > 0 && (q.y - C.y) * sy > 0).sort((p, q) => Math.hypot(p.x - C.x, p.y - C.y) - Math.hypot(q.x - C.x, q.y - C.y))[0]; return l ? [l.x, l.y] : [C.x + sx * 150, C.y + sy * 150]; });
  const prog = kit.program('lift shaft', `
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aN; layout(location=2) in vec4 aM; uniform float uOpen;
out vec3 vW; out vec3 vN; out vec3 vL; flat out int vM;
void main(){
  vW = aPos; vN = aN; vL = aM.yzw; vM = int(aM.x + 0.5);
  if (vM == ${M.LEAF}) {                                      // round the drum; what has gone behind the jamb is folded up there
    float a = aM.w*(min(aM.y + uOpen*${g(D.gap / 2 / R)}, ${g(half + 0.06)}) - aM.y), c = cos(a), s = sin(a); mat2 t = mat2(c, s, -s, c);
    vW.xy = ${g([C.x, C.y])} + t*(aPos.xy - ${g([C.x, C.y])}); vN.xy = t*aN.xy;
  }
  gl_Position = uVP*vec4(vW, 1.0);
}`, occlusion + `const vec2 LAMP[4] = vec2[4](${near.map(p => g(p)).join(', ')});
in vec3 vW; in vec3 vN; in vec3 vL; flat in int vM; uniform float uOpen; out vec4 o;      // vL: angle or cm along, height, side
void main(){
  vec3 n = normalize(vN), v = normalize(uEye - vW), c; float z = vW.z, px = max(length(dFdx(vW)), length(dFdy(vW)));
  vec3 warm = ${g(L.cabin)}*${g(L.cabinGain)};
  if (vM == ${M.LAMP}) { o = vec4(applyHaze(${g(L.cabin)}*${g(L.cabinLamp)}, vW), 1.0); return; }
  if (vM == ${M.CABIN}) {                                     // panelled, lit from its ceiling
    float e = n.z > 0.5 ? 0.42 : mix(0.50, 1.0, smoothstep(0.0, ${g(D.cabin.height)}, z)), seam = abs(fract(vL.x/${g(D.cabin.panel)} + 0.5) - 0.5)*${g(D.cabin.panel)};
    if (n.z < 0.5) {
      e *= mix(0.62, 1.0, smoothstep(0.25, 0.5 + px, seam));
      float rail = abs(z - ${g(D.cabin.rail)}); e *= mix(0.45, 1.0, smoothstep(1.8, 2.0 + px, rail)); e *= 1.0 - 0.25*smoothstep(8.0, 0.0, ${g(D.cabin.rail)} - 2.0 - z)*step(z, ${g(D.cabin.rail - 2)});
    }
    o = vec4(applyHaze(warm*e, vW), 1.0); return;
  }
  if (vM == ${M.BAR}) {
    float edge = smoothstep(${g(D.bar.width / 2 / R)}, ${g(D.bar.width / 2 / R - 0.018)}, abs(vL.x))*smoothstep(0.0, 1.2, min(z - ${g(head + D.frame + D.bar.gap)}, ${g(head + D.frame + D.bar.gap + D.bar.height)} - z));
    o = vec4(applyHaze(mix(${g(L.shut)}*${g(L.shutGain)}, ${g(L.open)}*${g(L.openGain)}, uOpen)*(0.45 + 0.55*edge), vW), 1.0); return;
  }
  if (vM == ${M.CAP}) { o = vec4(applyFog(shade(${g(O.wallTop)}, n, 1.0), vW), 1.0); return; }
  float gloss = 1.0, dark = 1.0, a = vL.x*${g(R)}, lines = 1.0 - smoothstep(0.15, 0.7, px);      // the brushing is too fine to see from afar
  if (vM == ${M.LEAF}) {
    c = ${g(L.leaf)}*(0.90 + 0.12*vnoise(vec2(a/9.0, z/60.0)) + 0.20*(vnoise(vec2(a*5.0, z*0.06)) - 0.5)*lines);
    dark = mix(0.18, 1.0, smoothstep(${g(D.leaf.seam)}, ${g(D.leaf.seam)} + 0.15 + px, a))*mix(0.55, 1.0, smoothstep(${g(D.door / 2)}, ${g(D.door / 2 - 5)}, a + uOpen*${g(D.gap / 2)}))*mix(0.55, 1.0, smoothstep(0.0, 9.0, ${g(head)} - z));
  } else if (vM == ${M.SKIN}) c = ${g(L.drum)}*(0.92 + 0.10*vnoise(vec2(a/30.0, z/14.0)) + 0.24*(vnoise(vec2(a*0.05, z*4.0)) - 0.5)*lines);
  else if (vM == ${M.FRAME} || vM == ${M.BARSIDE}) c = ${g(L.frame)}*(0.94 + 0.10*vnoise(vec2(a/7.0, z/40.0)));
  else if (vM == ${M.SILL}) c = ${g(L.frame)}*mix(0.6, 1.0, smoothstep(0.2, 0.35, abs(fract(length(vW.xy - ${g([C.x, C.y])})*0.5) - 0.5) + px));
  else c = ${g(L.ring)};
  vec2 room = vW.xy + n.xy*20.0; float haze = airAt(room).r, ao = min(open(room, 0.75)/${g(1 - 0.75 * 0.5 * Math.exp(-1))}, 1.0);
  ao *= (1.0 - 0.35*exp(-z/14.0))*(1.0 - 0.25*exp(-max(${g(B.height)} - z, 0.0)/18.0))*dark;
  // what the metal mirrors, smeared by the brushing: floor, walls, ceiling, and the lamps as upright lines
  vec3 r = reflect(-v, n), seen = mix(${g(O.slab[0])}*0.8, ${g(O.wall)}, smoothstep(-0.5, 0.05, r.z)); seen = mix(seen, uZenith, smoothstep(0.1, 0.8, r.z));
  float line = 0.0; vec2 vh = normalize(v.xy + 1e-4), nh = normalize(n.xy + 1e-4);
  for (int i = 0; i < 4; i++) { vec2 to = LAMP[i] - vW.xy; line += pow(max(dot(nh, normalize(normalize(to) + vh)), 0.0), ${g(D.shine.power)})*smoothstep(-0.1, 0.4, dot(nh, normalize(to))); }
  line *= (1.0 - abs(n.z))*mix(0.55, 1.0, z/${g(B.height)});
  float ndl = dot(n, uSunDir), sh = ndl > 0.0 ? sunShadow(vW, n) : 0.0;
  vec3 col = shade(c, n, sh)*${g(D.shine.matt)} + c*seen*${g(D.shine.mirror)}*(1.0 - 0.35*haze) + c*mix(${g(O.lampClear)}, ${g(O.lampFoul)}*0.5, haze)*line*${g(D.shine.line)};
  col *= ao;
  if (vM == ${M.FRAME} || vM == ${M.SILL} || vM == ${M.LEAF}) col += c*warm*uOpen*smoothstep(${g(F + 0.3)}, ${g(back + 1)}, length(vW.xy - ${g([C.x, C.y])}))*(1.0 - max(dot(n.xy, nh)*step(abs(n.z), 0.5)*dot(nh, normalize(vW.xy - ${g([C.x, C.y])})), 0.0))*1.1;      // light from the cabin on the reveal
  o = vec4(applyFog(col, vW), 1.0);
}`);

  let way = null;                          // 0 shut … 1 open, before easing
  return {
    doors,
    get open() { return way * way * (3 - 2 * way); },
    update(view, dt) {
      const to = view.building.done === view.building.of ? 1 : 0;
      way = way === null || !(dt > 0) ? to : to > way ? Math.min(to, way + dt / D.slide) : Math.max(to, way - dt / D.slide);
    },
    draw() { gl.useProgram(prog.p); gl.uniform1i(prog.u.uOcc, 0); gl.uniform1f(prog.u.uOpen, this.open); mesh.draw(); },      // the occlusion map is bound on unit 0
    dispose() { mesh.dispose(); gl.deleteBuffer(buf); gl.deleteProgram(prog.p); },
  };
}
