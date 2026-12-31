// The black hole, the pyramid's third special ability: a small dark ball tossed out ahead, and where it lands a funnel in the floor with
// a ring of light round it, light winding down it, more of it swirling over the floor as far as it pulls, and a twist of it in the air
// above, which shows where the hole is while litter still crowds it. The floor leaves the hole
// free (parts/building.js draws `view.pit` as a hole), and the pieces going down it are the litter's own (parts/litter.js, which also
// takes its light and lets them go dark on the way down). So what is drawn here is the funnel itself, and light. Everything follows from
// `view.hole`, so a frozen picture is exact; this file keeps no clock. With no hole out nothing is drawn and no GL call is made.

const ART = {
  well: {                                  // the funnel
    segments: 72, rows: 26,                // of its mesh: round it, and down it
    lip: 1.06, drop: 0.5,                  // its first row lies under the floor, this far out (radii of the hole) and down (cm), so that nothing shows between floor and funnel
    arms: 5, twist: 2.4, sharp: 2.6,       // streaks of light down it: how many; radians they wind per halving of the distance from the middle; the higher, the thinner
    turn: 0.5, flow: 0.9,                  // radians/s they turn; halvings/s the lumps of light travel down them
    grain: 0.65, fine: 2.6, long: 1.4,     // how uneven they are; lumps across them, and per halving along them
    glow: 0.5, reach: 1.5,                 // how far down the rim's glow and the streaks reach (radii of the hole, to a third)
  },
  rim: { z: 0.4, width: 1.0, halo: 7, lift: 1.6 },      // the ring of light: cm above the floor; half width of its line, reach of its glow on the floor (cm, to a third); so many times brighter while the hole opens and closes
  disc: { arms: 3, twist: 3.4, sharp: 1.6, turn: 0.35, flow: 0.7, fade: 1.6 },      // the light swirling over the floor: as the streaks; exponent of its falling off towards the reach
  twist: {                                 // the light in the air above it, drawn down into it: a sheet of streaks that widens upwards
    segments: 48, rows: 10,                // of its mesh
    height: [1.3, 30, 100], spread: 1.0,   // how high it stands: radii of the hole plus cm, and at most cm; how many radii of the hole wider it is at the top than at the floor
    arms: 4, wind: 4.2, sharp: 2.4,        // its streaks: how many; radians they wind from its top to the floor; the higher, the thinner
    turn: 1.5, flow: 0.7,                  // radians/s they turn; heights/s the lumps of light sink down them
    soft: 0.5, foot: 5, fade: 1.5,         // it fades out where one looks along it (cosine), over these cm at the floor, and upwards with this exponent
  },
  orb: {                                   // the ball on its way
    r: 5.5, halo: 4, edge: 0.16,           // its radius (cm); reach of its glow and width of its bright edge (radii)
    from: [24, 20, -36], arc: 26,          // where it leaves the hand: cm ahead of, to the left of and above the eyes; cm it rises above the straight way
  },
  flash: { life: 0.3, from: 0.7, to: 2.3, width: 6 },      // the ring thrown out over the floor as it opens: s; radii of the hole it runs from and to; cm wide (to a third)
  burst: { life: 0.38, z: 16, size: [14, 1.2, 34] },       // the puff of light where the ball lands, which shows above the litter: s; cm above the floor; its radius (to a third) grows from so many cm to so many radii of the hole plus cm
};

export function createHole({ gl, look, kit }) {
  const L = look.hole, A = ART, W = A.well, D = A.disc, O = A.orb, T = A.twist, g = kit.glsl;
  // Light that streams round the hole and into it: arms that wind inwards the way the litter goes round, with lumps of light travelling
  // down them. p: the place from the hole's middle, in radii of the hole; way: which way round (the sign of the change of angle).
  const STREAM = `
float stream(vec2 p, float way, float arms, float twist, float sharp, float turn, float flow){
  float lk = log2(max(length(p), 0.03)), a = atan(p.y, p.x) + way*(twist*lk - turn*uTime);
  float lump = vnoise(vec2(cos(a), sin(a))*${g(W.fine)} + vec2(1.0, 0.7)*((lk + flow*uTime)*${g(W.long)}) + 17.0);
  return pow(max(0.5 + 0.5*cos(arms*a), 0.0), sharp)*(${g(1 - W.grain)} + ${g(W.grain * 2)}*lump*lump);
}
`;
  // uAt: x, y, the rim's radius now, strength. uShape: the funnel's slope at the rim, the share of the rim at which it is cut off, which way round
  const well = kit.program('hole well', `
layout(location=0) in vec2 aPos; uniform vec4 uAt; uniform vec3 uShape; out vec3 vW; out vec3 vL;      // aPos: round the funnel (radians); how far down it 0 … 1 (below 0: the lip, above 1: the bottom)
void main(){
  float u = aPos.y, k = u < 0.0 ? ${g(W.lip)} : u > 1.0 ? 0.0 : mix(1.0, uShape.y, 1.0 - (1.0 - u)*(1.0 - u));
  float z = u < 0.0 ? ${g(-W.drop)}/uAt.z : -uShape.x*(1.0/max(k, uShape.y) - 1.0);
  vL = vec3(vec2(cos(aPos.x), sin(aPos.x))*k, z); vW = vec3(uAt.xy, 0.0) + vL*uAt.z; gl_Position = uVP*vec4(vW, 1.0);
}`, STREAM + `
in vec3 vW; in vec3 vL; uniform vec4 uAt; uniform vec3 uShape; out vec4 o;      // vL: the place from the hole's middle in its radii: x, y, and z below the floor
void main(){
  float down = -vL.z, s = stream(vL.xy, uShape.z, ${g(W.arms)}, ${g(W.twist)}, ${g(W.sharp)}, ${g(W.turn)}, ${g(W.flow)});
  vec3 c = ${g(L.deep)}*(${g(L.deepGain)}*exp(-down/${g(W.glow)})) + ${g(L.well)}*(${g(L.wellGain)}*s*exp(-down/${g(W.reach)}));
  o = vec4(applyHaze(c*uAt.w, vW), 1.0);
}`);
  // uMore: the hole's radius when open, its reach, the flash's radius and strength. All of it is light added to the floor.
  const floor = kit.program('hole floor', `
layout(location=0) in vec2 aPos; uniform vec4 uAt; uniform vec4 uMore; out vec3 vW; out vec2 vP;
void main(){ vP = aPos*(max(uMore.y, uMore.z) + ${g(A.flash.width * 3)}); vW = vec3(uAt.xy + vP, ${g(A.rim.z)}); gl_Position = uVP*vec4(vW, 1.0); }`, STREAM + `
in vec3 vW; in vec2 vP; uniform vec4 uAt; uniform vec4 uMore; uniform float uWay; out vec4 o;
void main(){
  float d = length(vP), x = d - uAt.z, soft = max(${g(A.rim.width)}, fwidth(d));      // far away, never thinner than a pixel
  vec3 c = ${g(L.rim)}*(${g(L.rimGain)}*exp(-x*x/(soft*soft))*${g(A.rim.width)}/soft);
  if (x > 0.0) {                              // nothing of the rest hangs over the hole itself
    c += ${g(L.halo)}*(${g(L.haloGain)}*exp(-x/${g(A.rim.halo)}));
    float far = 1.0 - smoothstep(uMore.x, uMore.y, d);
    c += ${g(L.stream)}*(${g(L.streamGain)}*pow(far, ${g(D.fade)})*stream(vP/uMore.x, uWay, ${g(D.arms)}, ${g(D.twist)}, ${g(D.sharp)}, ${g(D.turn)}, ${g(D.flow)}));
  }
  float f = (d - uMore.z)/${g(A.flash.width)};
  c = c*uAt.w + ${g(L.flash)}*(${g(L.flashGain)}*uMore.w*exp(-f*f));
  o = vec4(c*(1.0 - fogAmount(vW)), 0.0);
}`);
  // The twist of light above it. uSize: its height; how much wider it is at the top (cm); which way round
  const twist = kit.program('hole twist', `
layout(location=0) in vec2 aPos; uniform vec4 uAt; uniform vec3 uSize; out vec3 vW; out vec3 vN; out vec3 vD;      // aPos: round it (radians); up it 0 … 1
void main(){
  vec2 r = vec2(cos(aPos.x), sin(aPos.x)); float v = aPos.y, wide = uSize.y*pow(max(v, 1e-4), 1.6);
  vW = vec3(uAt.xy + r*(uAt.z + wide), v*uSize.x); vN = vec3(r*uSize.x, -1.6*uSize.y*pow(max(v, 1e-3), 0.6)); vD = vec3(r, v); gl_Position = uVP*vec4(vW, 1.0);
}`, `
in vec3 vW; in vec3 vN; in vec3 vD; uniform vec4 uAt; uniform vec3 uSize; out vec4 o;
void main(){
  float v = vD.z, a = atan(vD.y, vD.x) - uSize.z*(${g(T.wind)}*(1.0 - v) + ${g(T.turn)}*uTime);      // further round, the further down
  float lump = vnoise(vec2(cos(a), sin(a))*2.2 + vec2(1.0, 0.7)*((v + ${g(T.flow)}*uTime)*3.0) + 5.0);
  float s = pow(max(0.5 + 0.5*cos(${g(T.arms)}*a), 0.0), ${g(T.sharp)})*(0.3 + 1.4*lump*lump);
  float k = s*pow(clamp(1.0 - v, 0.0, 1.0), ${g(T.fade)})*smoothstep(0.0, ${g(T.foot)}, vW.z)*smoothstep(0.0, ${g(T.soft)}, abs(dot(normalize(vN), normalize(uEye - vW))));
  o = vec4(${g(L.twist)}*(${g(L.twistGain)}*k*uAt.w*(1.0 - fogAmount(vW))), 0.0);
}`);
  // The puff of light where it lands. uOrb: where it is; its strength. uSize: its radius, to a third
  const burst = kit.program('hole burst', `
layout(location=0) in vec2 aPos; uniform vec4 uOrb; uniform float uSize; out vec2 vQ; out vec3 vW;
void main(){ vQ = aPos*2.2; vW = uOrb.xyz + (uCamRight*vQ.x + uCamUp*vQ.y)*uSize; gl_Position = uVP*vec4(vW, 1.0); }`, `
in vec2 vQ; in vec3 vW; uniform vec4 uOrb; out vec4 o;
void main(){ float r2 = dot(vQ, vQ); o = vec4(${g(L.burst)}*(${g(L.burstGain)}*uOrb.w*exp(-r2*1.1)*(1.0 - smoothstep(3.2, 4.84, r2))*(1.0 - fogAmount(vW))), 0.0); }`);
  // The ball: a black disc that hides what is behind it, a bright edge, a glow round it. uOrb: where it is; its strength
  const orb = kit.program('hole orb', `
layout(location=0) in vec2 aPos; uniform vec4 uOrb; out vec2 vQ; out vec3 vW;
void main(){ vQ = aPos*${g(O.halo)}; vW = uOrb.xyz + (uCamRight*vQ.x + uCamUp*vQ.y)*${g(O.r)}; gl_Position = uVP*vec4(vW, 1.0); }`, `
in vec2 vQ; in vec3 vW; uniform vec4 uOrb; out vec4 o;      // vQ: from its middle, in its radii
void main(){
  float r = length(vQ), px = fwidth(r), body = 1.0 - smoothstep(1.0 - px, 1.0 + px, r), e = (r - 1.0)/${g(O.edge)};
  float light = exp(-e*e) + (r > 1.0 ? 0.5*exp(-(r - 1.0)*1.6) : 0.25*r*r*r*r);
  light *= 1.0 - smoothstep(${g(O.halo * 0.7)}, ${g(O.halo)}, r);
  o = vec4(${g(L.orb)}*(${g(L.orbGain)}*light*uOrb.w*(1.0 - fogAmount(vW))), body*uOrb.w);
}`);

  // The funnel: a lip under the floor, rows from the rim down to where it is cut off, and a last row that closes it.
  const S = W.segments, R = W.rows, at = new Float32Array(S * (R + 2) * 2), index = new Uint16Array(S * (R + 1) * 6);
  for (let j = 0, k = 0; j < R + 2; j++) for (let i = 0; i < S; i++) { at[k++] = i / S * 2 * Math.PI; at[k++] = j === 0 ? -1 : j > R ? 2 : (j - 1) / (R - 1); }
  for (let j = 0, k = 0; j < R + 1; j++) for (let i = 0; i < S; i++) { const a = j * S + i, b = j * S + (i + 1) % S, c = a + S, d = b + S; index.set([a, b, c, c, b, d], k); k += 6; }
  const funnel = kit.mesh({ attributes: [{ loc: 0, size: 2, data: at }], index });
  const TS = T.segments, TR = T.rows, up = new Float32Array(TS * (TR + 1) * 2), upIndex = new Uint16Array(TS * TR * 6);
  for (let j = 0, k = 0; j <= TR; j++) for (let i = 0; i < TS; i++) { up[k++] = i / TS * 2 * Math.PI; up[k++] = j / TR; }
  for (let j = 0, k = 0; j < TR; j++) for (let i = 0; i < TS; i++) { const a = j * TS + i, b = j * TS + (i + 1) % TS, c = a + TS, d = b + TS; upIndex.set([a, b, c, c, b, d], k); k += 6; }
  const sheet = kit.mesh({ attributes: [{ loc: 0, size: 2, data: up }], index: upIndex });

  const smooth = t => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
  const bright = h => smooth(h.open * 4) * (A.rim.lift + (1 - A.rim.lift) * h.open);      // nothing as it begins to open, most while it is small, 1 when it is open
  const place = [0, 0, 0];
  function flight(h, p) {                  // where the ball is: from the left hand, in an arc, to where the hole will open
    let dx = h.x - h.fromX, dy = h.y - h.fromY; const d = Math.hypot(dx, dy), t = Math.min(1, Math.max(0, h.age / h.fly));
    if (d < 1) { dx = Math.cos(p.yaw); dy = Math.sin(p.yaw); } else { dx /= d; dy /= d; }
    const sx = h.fromX + dx * O.from[0] - dy * O.from[1], sy = h.fromY + dy * O.from[0] + dx * O.from[1], sz = p.eye + O.from[2];
    place[0] = sx + (h.x - sx) * t; place[1] = sy + (h.y - sy) * t; place[2] = sz + (O.r - sz) * t + O.arc * 4 * t * (1 - t);
    return place;
  }

  return {
    // The funnel, where the floor leaves it free.
    drawOpaque({ view }) {
      const h = view.hole; if (!h || !h.on) return;
      const rim = h.rim; if (!(rim > 0.05)) return;
      gl.useProgram(well.p); gl.uniform4f(well.u.uAt, h.x, h.y, rim, bright(h)); gl.uniform3f(well.u.uShape, h.well, h.throat, h.turn); funnel.draw();
    },
    drawTransparent({ view }) {
      const h = view.hole; if (!h || !(h.count > 0)) return;
      if (h.flying) {
        const at = flight(h, view.player);
        gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
        gl.useProgram(orb.p); gl.uniform4f(orb.u.uOrb, at[0], at[1], at[2], 1); kit.quad.draw();
      } else if (h.on) {
        const t = (h.age - h.fly) / A.flash.life, f = t < 1 ? 1 - (1 - t) * (1 - t) : 1;
        gl.blendFunc(gl.ONE, gl.ONE); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-1, -1);
        gl.useProgram(floor.p); gl.uniform4f(floor.u.uAt, h.x, h.y, h.rim, bright(h)); gl.uniform1f(floor.u.uWay, h.turn);
        gl.uniform4f(floor.u.uMore, h.radius, h.reach, h.radius * (A.flash.from + (A.flash.to - A.flash.from) * f), t < 1 ? (1 - t) * (1 - t) : 0);
        kit.quad.draw();
        gl.disable(gl.POLYGON_OFFSET_FILL);
        gl.useProgram(twist.p); gl.uniform4f(twist.u.uAt, h.x, h.y, h.rim, bright(h));
        gl.uniform3f(twist.u.uSize, Math.min(T.height[2], T.height[0] * h.radius + T.height[1]) * Math.min(1, h.open * 1.5), T.spread * h.radius, h.turn); sheet.draw();
        const b = (h.age - h.fly) / A.burst.life;
        if (b < 1) { const B = A.burst.size, e = 1 - (1 - b) * (1 - b); gl.useProgram(burst.p); gl.uniform4f(burst.u.uOrb, h.x, h.y, A.burst.z, (1 - b) * (1 - b)); gl.uniform1f(burst.u.uSize, B[0] + (B[1] * h.radius + B[2] - B[0]) * e); kit.quad.draw(); }
      }
    },
    dispose() { funnel.dispose(); sheet.dispose(); for (const q of [well, floor, twist, burst, orb]) gl.deleteProgram(q.p); },
  };
}
