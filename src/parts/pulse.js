// The pulse, the pyramid's first special ability: a ring of light that runs out from the player over the floor, a low dome of light that
// travels with it, and a flash where it began. Everything follows from `view.pulse` (above all its `age`), so a frozen picture is exact;
// this file keeps no clock. With no pulse under way nothing is drawn and no GL call is made. All of it is light added to the picture.
// The ring's light on the pieces themselves is in litter.js (ART.pulse there).

const ART = {
  ring: {                                  // on the floor; cm
    z: 3, width: 5, ahead: 9,              // height above the floor; half width of the bright front; how far its glow reaches in front of it
    trail: 0.30, trailLeast: 14,           // length of the glow behind the front (to a third), as a share of the ring's radius; at least this
    ripples: 1.6, ripple: 0.4,             // fainter rings that follow in the trail: how many per trail length, how strong
  },
  shell: {                                 // the low dome
    height: [26, 62],                      // cm: when it sets off … when the ring has reached its radius. Pieces are about 25 high
    lean: 0.50, end: [0.6, 1.10],          // how quickly it fades from the front up towards the crown (radians, to a third); where it starts to end, and is gone
    wall: 30,                              // walls stop it: cm over which it fades out in front of one, so that it leaves no hard line there
    soft: 0.50,                            // the sheet fades out where one looks along it (cosine), so that its outline is no hard line
    uneven: 0.45, grain: 7,                // unevenness round the ring; how many lumps of it per radius
    foot: 5,                               // cm over which it fades in where it meets the floor, so that it does not double the ring
  },
  flash: {
    life: 0.10, height: 45,                // s; cm above the floor where the light sits
    air: 60, reach: 520,                   // light scattered by the smog: size of the source (cm); how far along the line of sight it counts (cm)
    floor: 95, floorGain: 0.9,             // the light on the floor below it: radius to a third (cm); brightness as a multiple of the flash
  },
  segments: 96, rows: 14,                  // of the dome
};

export function createPulse({ gl, look, layout, kit }) {
  const L = look.pulse, A = ART, g = kit.glsl;
  // uAt: x, y, how far the ring is, its strength. uFlash: strength, 0 when over
  const FLOOR = A.flash.floor * 2.2;
  const ring = kit.program('pulse ring', `
layout(location=0) in vec2 aPos; uniform vec4 uAt; uniform float uFlash; out vec3 vW; out vec2 vP;
void main(){ float size = max(uAt.z + ${g(A.ring.ahead * 4)}, uFlash > 0.0 ? ${g(FLOOR)} : 0.0); vP = aPos*size; vW = vec3(uAt.xy + vP, ${g(A.ring.z)}); gl_Position = uVP*vec4(vW, 1.0); }`, `
in vec3 vW; in vec2 vP; uniform vec4 uAt; uniform float uFlash; out vec4 o;
void main(){
  float d = length(vP), x = d - uAt.z, back = max(-x, 0.0), soft = max(${g(A.ring.width)}, fwidth(d));      // far away, never thinner than a pixel
  float line = exp(-x*x/(soft*soft))*${g(A.ring.width)}/soft, len = max(${g(A.ring.trail)}*uAt.z, ${g(A.ring.trailLeast)});
  float trail = x > 0.0 ? exp(-x/${g(A.ring.ahead)}) : exp(-back/len)*(1.0 - ${g(A.ring.ripple)}*(0.5 - 0.5*cos(back/len*${g(6.2832 * A.ring.ripples)})));
  trail *= 1.0 - smoothstep(${g(A.ring.ahead * 2)}, ${g(A.ring.ahead * 4)}, x);
  vec3 c = (${g(L.front)}*(${g(L.frontGain)}*line) + ${g(L.trail)}*(${g(L.trailGain)}*trail))*uAt.w;
  float f = d/${g(A.flash.floor)}; c += ${g(L.flash)}*(${g(L.flashGain * A.flash.floorGain)}*uFlash*exp(-f*f)*(1.0 - smoothstep(${g(FLOOR * 0.7)}, ${g(FLOOR)}, d)));
  o = vec4(c*(1.0 - fogAmount(vW)), 0.0);
}`);
  const shell = kit.program('pulse shell', `
layout(location=0) in vec2 aPos; layout(location=1) in float aFree; uniform vec4 uAt; uniform float uHeight; out vec3 vW; out vec3 vN; out vec4 vD;      // aPos: round the ring, up the dome (radians); aFree: cm to the first wall that way
void main(){
  vec2 r = vec2(cos(aPos.x), sin(aPos.x)); float c = cos(aPos.y), s = sin(aPos.y);
  vW = vec3(uAt.xy + r*(c*uAt.z), s*uHeight); vN = vec3(r*(c*uHeight), s*uAt.z); vD = vec4(r, aPos.y, aFree - c*uAt.z); gl_Position = uVP*vec4(vW, 1.0);
}`, `
in vec3 vW; in vec3 vN; in vec4 vD; uniform vec4 uAt; uniform float uHeight; out vec4 o;
void main(){
  float along = abs(dot(normalize(vN), normalize(uEye - vW))), up = vD.z;
  float lump = vnoise(vD.xy*${g(A.shell.grain)} + vec2(0.0, up*3.0) + 40.0);
  float a = exp(-up/${g(A.shell.lean)})*(1.0 - smoothstep(${g(A.shell.end[0])}, ${g(A.shell.end[1])}, up))*smoothstep(0.0, ${g(A.shell.foot)}, vW.z)*smoothstep(0.0, ${g(A.shell.soft)}, along);
  a *= (1.0 - ${g(A.shell.uneven)}*lump)*smoothstep(0.0, ${g(A.shell.wall)}, vD.w);
  o = vec4(${g(L.shell)}*(${g(L.shellGain)}*a*uAt.w*(1.0 - fogAmount(vW))), 0.0);
}`);
  // The flash as the smog shows it: the light of a small source, gathered along each line of sight as far as the floor. It works from
  // the middle of it (the player's own eyes) as well as from outside.
  const flash = kit.program('pulse flash', `
layout(location=0) in vec2 aPos; out vec3 vRay;
void main(){ vRay = uCamRight*(aPos.x/uP[0][0]) + uCamUp*(aPos.y/uP[1][1]) - vec3(uV[0][2], uV[1][2], uV[2][2]); gl_Position = vec4(aPos, 0.0, 1.0); }`, `
in vec3 vRay; uniform vec4 uAt; uniform float uFlash; out vec4 o;
void main(){
  vec3 rd = normalize(vRay), to = vec3(uAt.xy, ${g(A.flash.height)}) - uEye; float end = ${g(A.flash.reach)};
  if (rd.z < -1e-3) end = min(end, uEye.z/-rd.z);
  float b = dot(to, rd), h = sqrt(max(dot(to, to) - b*b, 0.0) + ${g(A.flash.air ** 2)});
  o = vec4(${g(L.flash)}*(${g(L.flashGain)}*uFlash*(atan((end - b)/h) + atan(b/h))*${g(A.flash.air ** 2 / Math.PI)}/(h*h)), 0.0);
}`);

  const S = A.segments, R = A.rows, at = new Float32Array((S + 1) * (R + 1) * 2), index = new Uint16Array(S * R * 6);
  for (let j = 0, k = 0; j <= R; j++) for (let i = 0; i <= S; i++) { at[k++] = (i % S) / S * 2 * Math.PI; at[k++] = (j / R) ** 1.6 * A.shell.end[1]; }      // rows closer together near the front
  for (let j = 0, k = 0; j < R; j++) for (let i = 0; i < S; i++) { const a = j * (S + 1) + i, b = a + S + 1; index.set([a, a + 1, b, b, a + 1, b + 1], k); k += 6; }
  const free = new Float32Array((S + 1) * (R + 1)), freeBuf = kit.buffer(free, gl.DYNAMIC_DRAW);
  const dome = kit.mesh({ attributes: [{ loc: 0, size: 2, data: at }, { loc: 1, size: 1, buffer: freeBuf }], index });
  // How far each way is clear of walls and of the lift shaft. Worked out once per pulse.
  let known = 0, fromX = NaN, fromY = NaN;
  function clearings(p, B) {
    if (p.count === known && p.x === fromX && p.y === fromY) return;
    known = p.count; fromX = p.x; fromY = p.y;
    for (let i = 0; i <= S; i++) {
      const a = (i % S) / S * 2 * Math.PI, dx = Math.cos(a), dy = Math.sin(a), { W, H } = layout.world;
      let far = Math.max(0, Math.min(dx > 1e-6 ? (W - p.x) / dx : dx < -1e-6 ? -p.x / dx : 1e5, dy > 1e-6 ? (H - p.y) / dy : dy < -1e-6 ? -p.y / dy : 1e5));      // the outer walls stand at the edge of the world
      for (const w of B.walls) {
        let t0 = 0, t1 = far;
        for (const [o, d, lo, hi] of [[p.x, dx, w.x0, w.x1], [p.y, dy, w.y0, w.y1]]) {
          if (Math.abs(d) < 1e-6) { if (o < lo || o > hi) t1 = -1; continue; }
          const u = (lo - o) / d, v = (hi - o) / d; t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v));
        }
        if (t0 <= t1) far = t0;
      }
      if (B.core) { const x = B.core.x - p.x, y = B.core.y - p.y, b = x * dx + y * dy, h = B.core.r ** 2 - (x * x + y * y - b * b); if (b > 0 && h > 0) far = Math.min(far, Math.max(0, b - Math.sqrt(h))); }
      for (let j = 0; j <= R; j++) free[j * (S + 1) + i] = far;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, freeBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, free);
  }

  return {
    drawTransparent({ view }) {
      const p = view.pulse; if (!p || !(p.count > 0) || !(p.age >= 0) || p.age >= p.wave + L.fade) return;
      const way = Math.min(1, p.age / p.wave), left = 1 - Math.max(0, p.age - p.wave) / L.fade, burst = Math.max(0, 1 - p.age / A.flash.life);
      const set = q => { gl.useProgram(q.p); gl.uniform4f(q.u.uAt, p.x, p.y, p.radius * way, left * left); if (q.u.uFlash) gl.uniform1f(q.u.uFlash, burst * burst); };
      gl.blendFunc(gl.ONE, gl.ONE);
      set(ring); kit.quad.draw();
      if (way > 0) { clearings(p, view.building); set(shell); gl.uniform1f(shell.u.uHeight, A.shell.height[0] + (A.shell.height[1] - A.shell.height[0]) * way); dome.draw(); }
      if (burst > 0) { gl.disable(gl.DEPTH_TEST); set(flash); kit.quad.draw(); }
    },
    dispose() { dome.dispose(); gl.deleteBuffer(freeBuf); for (const q of [ring, shell, flash]) gl.deleteProgram(q.p); },
  };
}
