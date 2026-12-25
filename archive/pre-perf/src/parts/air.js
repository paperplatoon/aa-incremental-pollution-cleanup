// Moving air: soft ribbons spiralling into the collector with dust carried along them, a faint shimmer on the ground at
// the edge of its reach, and the leafblower's jet. Nothing is rebuilt: every shape is posed in the vertex shader from its
// instance number and the clock. Draws (all transparent): shimmer, ribbons, dust, and the jet while the blower runs.
import { srgb } from '../look.js';

const ART = {
  tint: srgb(1.0, 0.95, 0.86),             // pale warm white; multiplied by look.air.*.color and by the light level
  light: { sun: 0.20, sky: 0.75, max: 1.05 },  // brightness of lit air: share of the sun, of the sky, and a ceiling (HDR)
  ribbons: {
    count: 26,
    speed: 0.42,                           // trips from ring to hole per second (constant; suckVis drives opacity and length)
    turn: 2.3,                             // radians swept from ring to lip: a logarithmic spiral
    length: [0.22, 0.42],                  // share of the trip one ribbon covers, idle … busy
    width: [2.6, 1.0],                     // half width in cm at the ring … at the lip
    height: [3.0, 15],                     // lowest / highest above the ground at the ring, cm
    lipHeight: 3.6,                        // clears the rolled steel lip
    plunge: 34,                            // how far down the hole the end dives, cm
    opacity: 0.62,                         // × look.air.suction.opacity × suckVis
  },
  dust: { count: 70, speed: 0.55, size: [0.32, 0.75], opacity: 1.15 },    // size: radius in cm, smallest … largest
  shimmer: { width: 13, height: 5, opacity: 0.06, waves: 0.35 },        // band inside the reach ring: cm, cm above ground, alpha, drift per second
  jet: { count: 30, speed: 1.5, length: 105, width: [1.0, 7.5], opacity: 0.42 },   // cycles/s, cm, half width near … far, × look.air.blower.opacity
};
const RIB = 22;                            // segments along a ribbon

export function createAir({ gl, look, layout, kit }) {
  const g = kit.glsl, S = look.air.suction, J = look.air.blower, U = layout.blower, A = ART, W = A.ribbons;
  const LIGHT = `
vec3 airLight(vec3 tint){ vec3 c = tint*${g(A.tint)}*(uSunColor*${g(A.light.sun)} + uSkyAmbient*${g(A.light.sky)}); float m = max(c.r, max(c.g, c.b)); return c*min(1.0, ${g(A.light.max)}/max(m, 1e-3)); }`;
  const strip = new Float32Array((RIB + 1) * 4);
  for (let i = 0; i <= RIB; i++) strip.set([i / RIB, -1, i / RIB, 1], i * 4);
  const ribbon = kit.mesh({ mode: gl.TRIANGLE_STRIP, attributes: [{ loc: 0, size: 2, data: strip }] });
  const SEG = 128, band = new Float32Array((SEG + 1) * 4);
  for (let i = 0; i <= SEG; i++) band.set([i / SEG, 0, i / SEG, 1], i * 4);
  const ring = kit.mesh({ mode: gl.TRIANGLE_STRIP, attributes: [{ loc: 0, size: 2, data: band }] });

  // Where a parcel of air is after a share s of its trip: 0 at the reach ring, 1 at the lip, beyond 1 down the hole.
  const PATH = `
uniform vec4 uCol; uniform float uVis;     // x, y, hole radius, reach
vec3 path(float s, float a0, float h){
  float lip = uCol.z*0.97, r = s < 1.0 ? uCol.w*pow(lip/uCol.w, s) : lip*(1.0 - 0.9*(s - 1.0));
  float a = a0 + ${g(W.turn)}*s*(1.0 + 0.25*max(s - 1.0, 0.0)), over = max(s - 0.94, 0.0)/0.36;
  return vec3(uCol.xy + vec2(cos(a), sin(a))*r, mix(h, ${g(W.lipHeight)}, smoothstep(0.1, 0.9, s)) - ${g(W.plunge)}*over*over);
}
// half a width that never gets thinner than a pixel; what is lost in width is taken out of the opacity
float widen(inout float w, vec3 p){ float px = length(p - uEye)*2.0/(uP[1][1]*uResolution.y), k = min(1.0, w/px); w = max(w, px); return k; }
`;
  const BODY = LIGHT + `
in float vA; in float vE; in vec3 vW; out vec4 o;
void main(){ float e = 1.0 - vE*vE; o = vec4(applyFog(airLight(TINT), vW), clamp(vA*e*e, 0.0, 0.6)); }`;
  const suck = kit.program('air ribbons', PATH + `
layout(location=0) in vec2 aPos; out float vA; out float vE; out vec3 vW;
void main(){
  float k = float(gl_InstanceID), h1 = hash21(vec2(k, 1.7)), h2 = hash21(vec2(k, 5.1)), h3 = hash21(vec2(k, 9.4));
  float len = mix(${g(W.length[0])}, ${g(W.length[1])}, uVis)*(0.7 + 0.6*h2), span = 1.3 + len;
  float head = fract(uTime*${g(W.speed)}*(0.8 + 0.4*h3)/span + h1)*span, s = clamp(head - len*(1.0 - aPos.x), 0.0, 1.3);
  float a0 = k*2.39996 + h2, h = mix(${g(W.height[0])}, ${g(W.height[1])}, h3*h3);
  vec3 p = path(s, a0, h), d = path(s + 0.01, a0, h) - path(s - 0.01, a0, h);
  float w = mix(${g(W.width[0])}, ${g(W.width[1])}, min(s, 1.0))*(0.6 + 0.7*h1)*(0.15 + 0.85*sin(aPos.x*3.14159)), thin = widen(w, p);
  p += normalize(cross(d, uEye - p))*aPos.y*w;
  float taper = smoothstep(0.0, 0.55, aPos.x)*(1.0 - smoothstep(0.80, 1.0, aPos.x));
  vA = thin*taper*smoothstep(0.0, 0.22, s)*(1.0 - smoothstep(0.98, 1.28, s))*mix(1.0, 0.7, min(s, 1.0))*uVis*${g(W.opacity * S.opacity)};
  vE = aPos.y; vW = p; gl_Position = uVP*vec4(p, 1.0);
}`, BODY.replace('TINT', g(S.color)));
  const dust = kit.program('air dust', PATH + `
layout(location=0) in vec2 aPos; out float vA; out vec2 vQ; out vec3 vW;
void main(){
  float k = float(gl_InstanceID), h1 = hash21(vec2(k, 2.9)), h2 = hash21(vec2(k, 6.3)), h3 = hash21(vec2(k, 11.8));
  float f = fract(uTime*${g(A.dust.speed)}*(0.6 + 0.8*h3) + h1), s = 1.25*mix(f, f*f, 0.5);          // gathers speed on the way in
  vec3 p = path(s, k*2.39996 + h2*2.0, mix(2.0, ${g(W.height[1] * 1.2)}, h2)); p.z += sin(uTime*3.0 + k)*0.8*(1.0 - min(s, 1.0));
  float w = mix(${g(A.dust.size[0])}, ${g(A.dust.size[1])}, h3*h3), thin = widen(w, p);
  vA = thin*thin*smoothstep(0.0, 0.15, s)*(1.0 - smoothstep(1.0, 1.22, s))*uVis*${g(A.dust.opacity * S.opacity)};
  vQ = aPos; vW = p + (uCamRight*aPos.x + uCamUp*aPos.y)*w*1.6; gl_Position = uVP*vec4(vW, 1.0);
}`, LIGHT + `
in float vA; in vec2 vQ; in vec3 vW; out vec4 o;
void main(){ float d = 1.0 - smoothstep(0.2, 1.0, length(vQ)); o = vec4(applyFog(airLight(${g(S.color)}), vW), clamp(vA*d, 0.0, 0.6)); }`);
  const glint = kit.program('air shimmer', `
layout(location=0) in vec2 aPos; uniform vec4 uCol; out vec2 vP; out vec3 vW;
void main(){
  float a = aPos.x*6.2831853, r = uCol.w - ${g(A.shimmer.width)}*(1.0 - aPos.y);
  vP = aPos; vW = vec3(uCol.xy + vec2(cos(a), sin(a))*r, ${g(A.shimmer.height)}); gl_Position = uVP*vec4(vW, 1.0);
}`, LIGHT + `
in vec2 vP; in vec3 vW; uniform vec4 uCol; uniform float uVis; out vec4 o;
void main(){
  vec2 d = vW.xy - uCol.xy; float r = length(d), a = atan(d.y, d.x), t = uTime*${g(A.shimmer.waves)};
  vec2 q = vec2(cos(a + r*0.02 - t), sin(a + r*0.02 - t))*uCol.w;                       // seamless all the way round
  float n = vnoise(q/17.0 + r/9.0 + t*3.0)*0.6 + vnoise(q/6.0 - r/5.0)*0.4;
  float edge = smoothstep(0.0, 0.85, vP.y)*(1.0 - smoothstep(0.88, 1.0, vP.y));
  o = vec4(applyFog(airLight(${g(S.color)}), vW), ${g(A.shimmer.opacity)}*(0.5 + uVis)*edge*smoothstep(0.30, 0.75, n));
}`);
  const jet = kit.program('air jet', PATH + `
layout(location=0) in vec2 aPos; uniform vec4 uBlow; out float vA; out float vE; out vec3 vW;   // uBlow: nozzle x, y, yaw
void main(){
  float k = float(gl_InstanceID), h1 = hash21(vec2(k, 3.3)), h2 = hash21(vec2(k, 7.7)), h3 = hash21(vec2(k, 12.1));
  float range = ${g(U.range - U.streaks.endMargin)}, f = fract(uTime*${g(A.jet.speed)}*(0.75 + 0.5*h3) + h1);
  float d = max(${g(U.streaks.start)}, f*(range + ${g(A.jet.length)}) - ${g(A.jet.length)}*(1.0 - aPos.x)), far = min(d/range, 1.0);
  float a = uBlow.z + (h2*2.0 - 1.0)*${g(U.halfAngle * U.streaks.spread)} + 0.05*sin(d*0.02 + k*2.0 - uTime*5.0)*far;
  vec3 dir = vec3(cos(a), sin(a), 0.0);
  vec3 p = vec3(uBlow.xy, 0.0) + dir*d; p.z = mix(${g(layout.blower.tube.z * 0.55)}, ${g(U.streaks.zMin)} + h3*${g(U.streaks.zRange)}, smoothstep(0.0, 0.5, far));
  float w = mix(${g(A.jet.width[0])}, ${g(A.jet.width[1])}, far)*(0.5 + 0.5*h1)*(0.2 + 0.8*sin(aPos.x*3.14159)), thin = widen(w, p);
  p += normalize(cross(dir, uEye - p))*aPos.y*w;
  vA = thin*smoothstep(0.0, 0.5, aPos.x)*(1.0 - smoothstep(0.85, 1.0, aPos.x))*smoothstep(0.0, 0.06, far)*(1.0 - smoothstep(0.45, 1.0, far))*${g(A.jet.opacity * J.opacity)};
  vE = aPos.y; vW = p; gl_Position = uVP*vec4(p, 1.0);
}`, BODY.replace('TINT', g(J.color)));

  return {
    drawTransparent({ view }) {
      const C = view.col, P = view.player;
      const use = p => { gl.useProgram(p.p); gl.uniform4f(p.u.uCol, C.x, C.y, C.intakeR, C.suctionR); gl.uniform1f(p.u.uVis, view.suckVis); };
      use(glint); ring.draw();
      use(suck); ribbon.draw(W.count);
      use(dust); kit.quad.draw(A.dust.count);
      if (view.tool === layout.TOOL.BLOWER && view.acting) {
        gl.useProgram(jet.p); gl.uniform4f(jet.u.uBlow, P.x + Math.cos(P.yawSim) * U.nozzle, P.y + Math.sin(P.yawSim) * U.nozzle, P.yawSim, 0);
        ribbon.draw(A.jet.count);
      }
    },
    dispose() { ribbon.dispose(); ring.dispose(); for (const p of [suck, dust, glint, jet]) gl.deleteProgram(p.p); },
  };
}
