// World effects that answer the player: banked pieces, flicks, planting (and its preview), restoration milestones, purchases, the round
// cleared. Events are found by comparing `view` with the previous frame (plus the scrap purse, which camfeel.js passes on). Each one writes
// a few instances with their birth time; the shaders do all the moving. With nothing alive, nothing is drawn and no GL call is made.
// Draws (transparent, premultiplied: alpha 0 adds light, alpha > 0 covers): ground rings, sparks, tokens, confetti, ghost.
import { srgb } from '../look.js';
import { seen } from '../camfeel.js';

const ART = {
  largeGap: 0.35,                          // s, least time between two large rings or waves: never three in a second
  air: { sun: 0.20, sky: 0.75 },           // light on dust and smoke: share of the sun, of the sky (as in air.js)
  bank: {                                  // a piece swallowed
    organicTypes: [0, 3],                  // litter types that count as organic. Mirrors TYPES in sim.js
    scrap: srgb(0.98, 0.76, 0.30), organic: srgb(0.52, 0.86, 0.30), outline: srgb(0.16, 0.13, 0.07), outlineAlpha: 0.75,
    bright: 1.1,                           // HDR level of the figures (bloom starts at 1.3)
    size: 5.2, minScreen: 0.0105,          // half height: cm, and at least this share of the picture's height
    z: 14, rise: 40, life: 0.7,            // cm above ground at birth, cm climbed, s
    spread: 15, pop: 0.09,                 // cm of sideways scatter; s to grow to full size
    max: 64,
    crowd: { full: 22, size: 0.65, alpha: 0.7, spread: 2.2 },        // with this many alive: × size, opacity, scatter, so that the queue at the rim stays readable
    puff: { from: 0.92, to: 1.75, width: 13, z: 5, life: 0.55, opacity: 0.8, gap: 0.12, color: srgb(0.86, 0.82, 0.73) },
                                           // smoke ring: radii as shares of the hole, cm wide, cm high, s, alpha, least time between two
  },
  jet: {                                   // the jetpack: flames from the two nozzles behind the shoulders, and the dust they raise below
    every: 0.035, back: 20, side: 13, z: 104,        // s between two flames per nozzle; cm behind and either side of the player, cm above the feet
    speed: [520, 760], scatter: 60, life: [0.16, 0.26], width: 1.9, color: srgb(1.0, 0.62, 0.22), bright: 2.6, opacity: 0.9,
    dust: { every: 0.11, from: 18, width: 24, z: 3, life: 0.5, opacity: 0.55, color: srgb(0.84, 0.78, 0.66) },      // rings on the ground, out to the reach of the downdraught
    wash: { radius: 95, spread: 0.45 },    // cm on the ground at 0 cm, more per cm of height. Mirrors JET.wash in sim.js
  },
  flick: {
    streaks: [6, 10], perLevel: 1,         // at the first level … at most; added per flick level
    life: 0.25, speed: [620, 1050], drag: 3.0, speedLevel: 0.06,       // s, cm/s, slow-down per second, faster per level
    trail: 0.06, width: 0.7, z: [3, 13], ahead: 12, fan: 0.10,       // s of path one streak covers, half width cm, cm above ground, cm in front of the head, radians outwards
    color: srgb(1.0, 0.95, 0.84), opacity: 0.8,
    arc: { back: 46, half: 0.62, start: 14, travel: 74, travelLevel: 7, width: 26, z: 2.2, life: 0.36, opacity: 0.85, opacityClean: 0.30, color: srgb(0.86, 0.76, 0.60) },
                                           // dust crescent: centre this far behind the head (cm), half angle, cm before it at birth, cm travelled, +cm per level, cm wide, …, alpha at prog 0 / 1
    reach: 38, reachLevel: 12,             // cm of jab at level 0, per level: how the level is read. Mirrors applyStats in sim.js
  },
  plant: {
    greenR: [70, 120, 220],                // flower, bush, tree. Mirrors PLANTS in sim.js; view.ghost.greenR wins when present
    color: srgb(0.60, 0.92, 0.42), start: 8, width: 34, z: 2.4, life: 1.2, opacity: 0.28,
    sparks: 30, sparkRise: [35, 95], sparkLife: [0.7, 1.4], sparkSize: 0.95, sparkSpread: 0.38, sparkBright: 1.0,  // count, cm/s, s, cm, share of greenR
  },
  ghost: {                                 // where the next plant would go
    ok: srgb(0.24, 0.80, 0.74), no: srgb(0.74, 0.32, 0.26), opacity: 0.55, line: 2.6, inner: 26, innerShare: 0.22, z: 1.6,  // half width of the line cm; glow inside it cm, its strength
    marker: 9, markerOpacity: 0.75, pulse: 0.22, pulseHz: 0.7, fade: 12,   // cm; depth and rate of the pulse; per second, appearing and moving between sizes
  },
  wave: {                                  // 25 / 50 / 75 / 100 % restored
    at: [0.25, 0.5, 0.75, 0.995],          // view.prog eases towards 1 and never quite arrives
    life: 2.5, width: 165, z: 3, opacity: 0.22,
    crest: 11, crestOpacity: 0.16,         // cm: a low curtain of light at the front, so that the wave has some body
    color: { polluted: srgb(1.0, 0.82, 0.48), restored: srgb(0.80, 0.98, 0.52) },
    glints: 11, glintSize: [2.6, 5.2], glintLife: [0.45, 0.95], glintBright: 1.15, glintColor: srgb(1.0, 0.95, 0.82), glintMin: 0.0035,   // per puddle; smallest: share of picture height
  },
  buy: {                                   // brass sparks at the mast
    count: 46, z: [135, 236], speed: [70, 210], up: 110, gravity: 300, drag: 1.6, life: [0.5, 1.0], trail: 0.045, width: 1.15,
    color: srgb(1.0, 0.70, 0.22), bright: 1.25,
  },
  confetti: {                              // the round is cleared
    count: 260, near: 0.6, nearR: [110, 560], nearYaw: 0.95,           // pieces; share of them before the player, cm from the player, radians either side
    zIndoors: [150, 265],                  // where they start, under a ceiling
    z: [150, 390], fall: [62, 100], sway: 16, stagger: 1.1, life: [3.2, 4.2], size: [2.6, 4.4], out: 0.5,   // cm, cm/s, cm, s over which they start, s, half length cm, s of fading
    leaf: [srgb(0.50, 0.33, 0.16), srgb(0.62, 0.45, 0.20), srgb(0.38, 0.25, 0.15)],
    petal: [srgb(0.95, 0.58, 0.70), srgb(0.98, 0.86, 0.45), srgb(0.96, 0.94, 0.90)],
    swept: 3,                              // per second: how fast it goes when new litter arrives
    nearFade: [35, 90],                    // cm from the eye over which pieces appear
  },
};
const KIND = { SPARK: 0, MOTE: 1, TOKEN: 2, STREAK: 3, GLINT: 4, LEAF: 5, PETAL: 6 };
const RING = { PUFF: 0, LIGHT: 1, ARC: 2, WAVE: 3, CREST: 4, GHOST: 5, MARKER: 6 };
const FL = 16;                             // floats per instance: four vec4
const TAU = Math.PI * 2, clamp01 = x => Math.min(1, Math.max(0, x)), mix = (a, b, t) => a + (b - a) * t;

export function createFx({ gl, layout, kit }) {
  const g = kit.glsl, A = ART, { W, H } = layout.world;
  const between = ([a, b]) => a + (b - a) * Math.random();
  const INST = `layout(location=1) in vec4 iA; layout(location=2) in vec4 iB; layout(location=3) in vec4 iC; layout(location=4) in vec4 iD; uniform float uNow;
const vec4 GONE = vec4(0.0, 0.0, 2.0, 1.0);
`;
  // iA: x y z birth · iB: velocity, life · iC: colour, kind · iD: size, extra (kind's own), seed, strength
  const pieces = kit.program('fx pieces', INST + `
layout(location=0) in vec2 aPos; uniform float uSwept;
out vec2 vQ; out vec3 vW; out float vA; flat out vec3 vC; flat out int vK; flat out vec3 vN;
vec3 path(float t, int k){
  if (k == ${KIND.MOTE}) return iA.xyz + vec3(iB.xy*(1.0 - exp(-2.0*t))*0.5, iB.z*(1.0 - exp(-1.3*t))/1.3) + vec3(sin(t*4.0 + iD.z*40.0), cos(t*3.4 + iD.z*70.0), 0.0)*2.0*t;
  float d = k == ${KIND.SPARK} ? ${g(A.buy.drag)} : ${g(A.flick.drag)}, fall = k == ${KIND.SPARK} ? ${g(A.buy.gravity)} : 0.0;
  vec3 p = iA.xyz + iB.xyz*(1.0 - exp(-d*t))/d; p.z = max(p.z - 0.5*fall*t*t, 0.6); return p;
}
float cmPerPixel(vec3 p){ return 2.0*max(dot(p - uEye, cross(uCamUp, uCamRight)), 1.0)/(uP[1][1]*uResolution.y); }
void main(){
  int k = int(iC.w + 0.5); float t = uNow - iA.w, life = iB.w, u = t/life;
  vK = k; vQ = aPos; vC = iC.rgb; vN = vec3(0.0, 0.0, 1.0); vA = 0.0; vW = vec3(0.0); gl_Position = GONE;
  if (t < 0.0 || u >= 1.0) return;
  vec3 p; float w = iD.x;
  if (k == ${KIND.SPARK} || k == ${KIND.STREAK}) {                       // a short piece of its own path
    float back = k == ${KIND.SPARK} ? ${g(A.buy.trail)} : ${g(A.flick.trail)};
    vec3 a = path(max(t - back, 0.0), k), b = path(t, k), d = b - a; float l = length(d); d = l > 1e-3 ? d/l : vec3(0.0, 0.0, 1.0);
    p = mix(a - d*w, b + d*w, aPos.y*0.5 + 0.5);
    float px = 0.75*cmPerPixel(p), thin = min(1.0, w/px); w = max(w, px);
    p += normalize(cross(d, uEye - p))*aPos.x*w;
    vA = iD.w*thin*(k == ${KIND.SPARK} ? 1.0 - u*u : smoothstep(0.0, 0.12, u)*(1.0 - u)*(1.0 - u)*1.6);
  } else if (k == ${KIND.TOKEN}) {
    p = iA.xyz; p.z += ${g(A.bank.rise)}*(1.0 - (1.0 - u)*(1.0 - u));
    float s = max(w, cmPerPixel(p)*uResolution.y*${g(A.bank.minScreen)}*w/${g(A.bank.size)}), pop = min(1.0, t/${g(A.bank.pop)});
    s *= mix(0.4, 1.0, pop*(2.0 - pop)); vA = iD.w*(1.0 - smoothstep(0.45, 1.0, u));
    vQ = aPos*vec2(1.35, 1.0); p += (uCamRight*vQ.x + uCamUp*vQ.y)*s;
  } else if (k == ${KIND.LEAF} || k == ${KIND.PETAL}) {
    float rest = 0.8 + iD.z*0.6, land = max(iA.z - rest, 0.0)/iB.z, a = min(t, land), down = smoothstep(land - 0.35, land, t);
    vec2 sway = vec2(sin(a*2.6 + iD.z*50.0), cos(a*2.1 + iD.z*90.0))*${g(A.confetti.sway)};
    p = vec3(iA.xy + iB.xy*a + sway, iA.z - iB.z*a);
    float yaw = iD.z*6.28 + a*(1.0 + iD.y), roll = (iD.z*20.0 + a*(3.0 + 3.0*iD.y))*(1.0 - down), nod = 0.6*sin(a*3.1 + iD.z*30.0)*(1.0 - down);
    vec3 f = vec3(cos(yaw)*cos(nod), sin(yaw)*cos(nod), sin(nod)), s0 = vec3(-sin(yaw), cos(yaw), 0.0), n0 = cross(f, s0);
    vec3 s = s0*cos(roll) + n0*sin(roll); vN = cross(f, s);
    float near = smoothstep(${g(A.confetti.nearFade[0])}, ${g(A.confetti.nearFade[1])}, length(p - uEye));
    p += (f*aPos.y + s*aPos.x*(k == ${KIND.LEAF} ? 0.5 : 0.72))*w;
    vA = smoothstep(0.0, 0.25, t)*(1.0 - smoothstep(life - ${g(A.confetti.out)}, life, t))*near*uSwept;
  } else {                                                              // round glow, or a star
    p = k == ${KIND.MOTE} ? path(t, k) : iA.xyz;
    float px = k == ${KIND.MOTE} ? cmPerPixel(p) : cmPerPixel(p)*uResolution.y*${g(A.wave.glintMin)}, thin = min(1.0, w/px); w = max(w, px);
    if (k == ${KIND.MOTE}) { vA = iD.w*thin*smoothstep(0.0, 0.1, u)*(1.0 - smoothstep(0.35, 1.0, u)); w *= 2.4; }
    else { float s = sin(u*3.14159); vA = iD.w*s*s; w *= 0.6 + 0.4*s; }
    p += (uCamRight*aPos.x + uCamUp*aPos.y)*w;
  }
  vW = p; gl_Position = uVP*vec4(p, 1.0);
}`, `
in vec2 vQ; in vec3 vW; in float vA; flat in vec3 vC; flat in int vK; flat in vec3 vN; out vec4 o;
float seg(vec2 p, vec2 a, vec2 b){ vec2 d = b - a; return length(p - a - d*clamp(dot(p - a, d)/dot(d, d), 0.0, 1.0)); }
void main(){
  vec3 c = vC; float a = 0.0, cover = 0.0;
  vec2 q = vQ, fw = fwidth(vQ); float r = length(q);
  if (vK == ${KIND.TOKEN}) {
    float d = min(min(seg(q, vec2(-0.92, -0.02), vec2(-0.14, -0.02)), seg(q, vec2(-0.53, -0.41), vec2(-0.53, 0.37))),
                  min(seg(q, vec2(0.68, -0.62), vec2(0.68, 0.62)), seg(q, vec2(0.68, 0.62), vec2(0.36, 0.36)))), e = max(fw.y, 1e-4);
    float ink = 1.0 - smoothstep(-0.7*e, 0.7*e, d - 0.15), rim = (1.0 - smoothstep(0.15, 0.36 + e, d))*${g(A.bank.outlineAlpha)};
    a = max(ink, rim)*vA; c = mix(${g(A.bank.outline)}, c, ink); cover = 1.0;
  } else if (vK == ${KIND.LEAF} || vK == ${KIND.PETAL}) {
    float half_ = vK == ${KIND.LEAF} ? (1.0 - q.y*q.y)*(1.0 - 0.25*q.y) : sqrt(max(1.0 - q.y*q.y, 0.0))*(0.72 + 0.28*q.y), e = max(fw.x + fw.y, 1e-4);
    if (vK == ${KIND.PETAL}) half_ = min(half_, (0.93 - q.y)*3.0 + abs(q.x)*2.0);                 // the notch in its tip
    a = (1.0 - smoothstep(-e, e, abs(q.x) - half_*0.92))*vA; cover = 1.0;
    c *= vK == ${KIND.LEAF} ? 1.0 - 0.35*(1.0 - smoothstep(0.03, 0.10 + e, abs(q.x))) : 0.85 + 0.2*r;
    vec3 n = normalize(vN); if (dot(n, uEye - vW) < 0.0) n = -n;
    c = c*(uSunColor*(max(dot(n, uSunDir), 0.0) + 0.35*max(-dot(n, uSunDir), 0.0)) + hemisphere(n));      // some light comes through
  } else if (vK == ${KIND.GLINT}) {
    vec2 m = abs(q); float arm = max(1.0 - max(m.x, m.y), 0.0);
    a = (exp(-r*r*26.0) + 0.75*arm*arm*(exp(-m.x*m.x*900.0) + exp(-m.y*m.y*900.0)))*(1.0 - smoothstep(0.7, 1.0, r))*vA; a = min(a, vA);
  } else if (vK == ${KIND.MOTE}) {
    float core = 1.0 - smoothstep(0.18, 0.42, r), halo = max(1.0 - r, 0.0); a = min(core + 0.35*halo*halo, 1.0)*vA; cover = 0.55*core;
  } else {
    float e = min(1.0, 1.6*(1.0 - q.x*q.x)), tail = smoothstep(-1.0, 0.6, q.y)*(1.0 - smoothstep(0.75, 1.0, q.y));
    a = e*tail*vA; cover = vK == ${KIND.SPARK} ? 0.95 : 0.5;
    if (vK == ${KIND.STREAK}) c *= uSunColor*${g(A.air.sun)} + uSkyAmbient*${g(A.air.sky)} + 0.25;
  }
  if (a <= 0.002) discard;
  float f = fogAmount(vW);
  o = vec4(c*a*(1.0 - f) + uFogColor*(f*a*cover), a*cover);
}`);
  // iA: x y z birth · iB: first radius, last radius, width, life · iC: colour, style · iD: opacity, yaw, half angle, seed
  const rings = kit.program('fx rings', INST + `
layout(location=0) in vec2 aPos; out vec2 vQ; out vec3 vW; out float vU; flat out vec4 vC; flat out vec4 vD; flat out vec4 vR;
void main(){
  int k = int(iC.w + 0.5); float t = uNow - iA.w, u = t/iB.w;
  vQ = aPos; vU = u; vC = iC; vD = iD; vW = vec3(0.0); vR = vec4(iA.xy, 0.0, 0.0); gl_Position = GONE;
  if (t < 0.0 || u >= 1.0) return;
  float go = k == ${RING.WAVE} || k == ${RING.CREST} ? u : 1.0 - (1.0 - u)*(1.0 - u);        // the waves run evenly, the rest slow down
  float R = mix(iB.x, iB.y, go), a = iD.y + (aPos.x*2.0 - 1.0)*iD.z, r, z = iA.z;
  if (k == ${RING.CREST}) { r = max(R - ${g(A.wave.width * 0.1)}, 0.0); z += aPos.y*iB.z; }      // just behind the edge of the wave
  else if (k == ${RING.MARKER}) r = aPos.y*iB.y;
  else if (k == ${RING.PUFF}) { r = R + (aPos.y - 0.5)*iB.z*(0.5 + 0.9*u); z += 9.0*u; }
  else if (k == ${RING.GHOST}) r = max(R - iB.z, 0.0) + aPos.y*(min(R, iB.z) + ${g(A.ghost.line * 2)});
  else r = max(R - iB.z*(1.0 - aPos.y), 0.0);
  vR.zw = vec2(R, r);
  vW = vec3(iA.xy + vec2(cos(a), sin(a))*r, z); gl_Position = uVP*vec4(vW, 1.0);
}`, `
in vec2 vQ; in vec3 vW; in float vU; flat in vec4 vC; flat in vec4 vD; flat in vec4 vR; out vec4 o;
void main(){
  int k = int(vC.w + 0.5); vec3 c = vC.rgb; float a = 0.0, cover = 0.0, y = vQ.y;
  vec2 d = vW.xy - vR.xy; float r = length(d);
  if (k == ${RING.PUFF}) {
    float e = 1.0 - abs(y*2.0 - 1.0), n = vnoise(d/max(r, 1e-3)*3.5 + vec2(vD.w*37.0, vU*1.5));       // seamless all the way round
    a = e*e*(3.0 - 2.0*e)*(0.35 + 0.9*n)*(1.0 - vU)*(1.0 - vU)*smoothstep(0.0, 0.1, vU); cover = 1.0;
    c *= uSunColor*${g(A.air.sun)} + uSkyAmbient*${g(A.air.sky)};
  } else if (k == ${RING.ARC}) {
    float n = vnoise(vec2(r*0.09 - vU*2.0, (vQ.x*2.0 - 1.0)*vD.z*7.0 + vD.w*50.0)), side = 1.0 - abs(vQ.x*2.0 - 1.0);
    a = smoothstep(0.0, 0.75, y)*(1.0 - smoothstep(0.80, 1.0, y))*smoothstep(0.0, 0.45, side)*(0.35 + 0.95*n)*(1.0 - vU)*smoothstep(0.0, 0.12, vU); cover = 1.0;
    c *= uSunColor*${g(A.air.sun)} + uSkyAmbient*${g(A.air.sky)};
  } else if (k == ${RING.LIGHT}) {
    a = (y*y*0.5 + smoothstep(0.45, 0.88, y))*(1.0 - smoothstep(0.86, 1.0, y))*(1.0 - smoothstep(0.45, 1.0, vU)); cover = 0.25;
  } else if (k == ${RING.WAVE} || k == ${RING.CREST}) {
    vec2 in_ = min(vW.xy, vec2(${g(W)}, ${g(H)}) - vW.xy); float inside = smoothstep(0.0, 50.0, min(in_.x, in_.y));
    float n = 0.5 + 0.5*vnoise(vW.xy/34.0), fade = smoothstep(0.0, 0.10, vU)*(1.0 - smoothstep(0.70, 1.0, vU));
    a = (k == ${RING.WAVE} ? y*y*(1.0 - smoothstep(0.87, 1.0, y)) : (1.0 - y)*(1.0 - y)*smoothstep(0.0, 0.1, y))*n*fade*inside;
  } else if (k == ${RING.GHOST}) {
    float w = ${g(A.ghost.line)}, px = max(fwidth(r), 1e-3), l = max(w, 0.75*px), e = max(1.0 - abs(r - vR.z)/l, 0.0);
    a = (smoothstep(0.0, 0.7, e)*min(1.0, w/l) + ${g(A.ghost.innerShare)}*smoothstep(0.0, 1.0, 1.0 - (vR.z - r)/${g(A.ghost.inner)})*step(r, vR.z)); a = min(a, 1.0); cover = 0.6;
  } else {
    float px = max(fwidth(y), 1e-3), rim = 1.0 - smoothstep(0.09, 0.09 + 1.5*px, abs(y - 0.84)), dot_ = 1.0 - smoothstep(0.24, 0.24 + 1.5*px, y);
    a = max(max(rim, dot_), 0.18*step(y, 0.9)); cover = 0.8;
  }
  a *= vD.x; if (a <= 0.0015) discard;
  float f = fogAmount(vW);
  o = vec4(c*a*(1.0 - f) + uFogColor*(f*a*cover), a*cover);
}`);

  const SEG = 128, strip = new Float32Array((SEG + 1) * 4);
  for (let i = 0; i <= SEG; i++) strip.set([i / SEG, 0, i / SEG, 1], i * 4);
  const stripBuf = kit.buffer(strip), quadBuf = kit.buffer(kit.QUAD);
  let clock = 0;                           // seconds of effect time; stands still while nothing is alive
  // A ring buffer of instances: the oldest is overwritten first. Uploaded only when something was added.
  function pool(n, shape) {
    const data = new Float32Array(n * FL); for (let i = 0; i < n; i++) data[i * FL + 3] = 1e9;       // not born yet
    const buffer = kit.buffer(data, gl.DYNAMIC_DRAW), at = loc => ({ loc, size: 4, buffer, stride: FL, offset: (loc - 1) * 4, divisor: 1 });
    const mesh = kit.mesh({ mode: gl.TRIANGLE_STRIP, count: shape === stripBuf ? (SEG + 1) * 2 : 4, attributes: [{ loc: 0, size: 2, buffer: shape }, at(1), at(2), at(3), at(4)] });
    let next = 0, dirty = false, until = -1;
    return {
      add(x, y, z, birth, bx, by, bz, life, rgb, kind, dx, dy, dz, dw) {
        const o = next * FL; next = (next + 1) % n; dirty = true; if (birth + life > until) until = birth + life;
        data[o] = x; data[o + 1] = y; data[o + 2] = z; data[o + 3] = birth; data[o + 4] = bx; data[o + 5] = by; data[o + 6] = bz; data[o + 7] = life;
        data[o + 8] = rgb[0]; data[o + 9] = rgb[1]; data[o + 10] = rgb[2]; data[o + 11] = kind; data[o + 12] = dx; data[o + 13] = dy; data[o + 14] = dz; data[o + 15] = dw;
      },
      rewind() { next = 0; until = -1; },
      get alive() { return until > clock; },
      upload() { if (!dirty) return; dirty = false; gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferSubData(gl.ARRAY_BUFFER, 0, data); },
      draw() { mesh.draw(n); },
      dispose() { mesh.dispose(); gl.deleteBuffer(buffer); },
    };
  }
  const ground = pool(40, stripBuf), sparks = pool(320, quadBuf), tokens = pool(A.bank.max, quadBuf), confetti = pool(A.confetti.count, quadBuf), ghost = pool(2, stripBuf);
  const all = [ground, sparks, tokens, confetti];
  const share = n => Math.max(1, Math.round(n * kit.quality.motes));

  // ───────────── What each event sets off ─────────────
  let lastLarge = -9, lastPuff = -9, crowd = 0;         // crowd: tokens in the air, roughly
  const large = () => (lastLarge = Math.max(clock, lastLarge + A.largeGap));         // when the next large ring may start
  const tint = [0, 0, 0], scaled = (c, k) => { for (let i = 0; i < 3; i++) tint[i] = c[i] * k; return tint; };

  function banked(view, x, y, organic) {      // at the hole it went down: the collector's, or the pyramid's black hole (view.pit is whichever there is)
    const B = A.bank, P = B.puff, C = view.pit, a = Math.random() * TAU, k = Math.min(1, crowd / B.crowd.full), d = Math.sqrt(Math.random()) * B.spread * mix(1, B.crowd.spread, k); crowd++;
    tokens.add(mix(C.x, x, 0.7) + Math.cos(a) * d, mix(C.y, y, 0.7) + Math.sin(a) * d, B.z + Math.random() * 8, clock, 0, 0, 0, B.life, scaled(organic ? B.organic : B.scrap, B.bright), KIND.TOKEN, B.size * mix(1, B.crowd.size, k), 0, 0, mix(1, B.crowd.alpha, k));
    if (clock - lastPuff < P.gap || (view.hole && view.hole.on)) return;      // a black hole raises no dust
    lastPuff = clock;
    ground.add(C.x, C.y, P.z, clock, C.r * P.from, C.r * P.to, P.width, P.life, P.color, RING.PUFF, P.opacity, 0, Math.PI, Math.random());
  }
  function flicked(view, level) {
    const F = A.flick, R = F.arc, p = view.player, half = view.broom.halfWidth, fx = Math.cos(p.yawSim), fy = Math.sin(p.yawSim), reach = layout.broom.reach + view.broom.thrust;
    const hx = p.x + fx * reach, hy = p.y + fy * reach, n = share(Math.min(F.streaks[1], F.streaks[0] + F.perLevel * level));
    for (let i = 0; i < n; i++) {
      const s = ((i + 0.15 + 0.7 * Math.random()) / n) * 2 - 1, a = p.yawSim - s * F.fan, v = between(F.speed) * (1 + F.speedLevel * level);
      sparks.add(hx + fx * F.ahead + fy * s * half, hy + fy * F.ahead - fx * s * half, between(F.z), clock + Math.random() * 0.03, Math.cos(a) * v, Math.sin(a) * v, 0, F.life * (0.8 + 0.4 * Math.random()), F.color, KIND.STREAK, F.width, 0, 0, F.opacity);
    }
    const r = Math.max(R.back, half * 1.15), wide = Math.max(R.half, Math.asin(Math.min(0.95, half / r)));
    ground.add(hx - fx * r, hy - fy * r, R.z, clock, r + R.start, r + R.start + R.travel + R.travelLevel * level, R.width, R.life, R.color, RING.ARC, mix(R.opacity, R.opacityClean, clamp01(view.prog)), p.yawSim, wide, Math.random());
  }
  let jetWait = 0, dustWait = 0;
  function jets(view, dt) {              // while the jetpack burns
    const J = view.jet; if (!J || !(J.thrust > 0.3)) { jetWait = dustWait = 0; return; }
    const T = A.jet, D = T.dust, p = view.player, fx = Math.cos(p.yawSim), fy = Math.sin(p.yawSim);
    for (jetWait -= dt; jetWait <= 0; jetWait += T.every) for (const q of [1, -1]) {
      const x = p.x - fx * T.back - fy * q * T.side, y = p.y - fy * T.back + fx * q * T.side, k = () => (Math.random() * 2 - 1) * T.scatter;
      sparks.add(x, y, p.z + T.z, clock, k() - fx * 40, k() - fy * 40, -between(T.speed), between(T.life), scaled(T.color, T.bright), KIND.STREAK, T.width, 0, 0, T.opacity * J.thrust);
    }
    const low = 1 - J.height / J.washHeight; if (!(low > 0)) { dustWait = 0; return; }
    for (dustWait -= dt; dustWait <= 0; dustWait += D.every)
      ground.add(p.x, p.y, D.z, clock, D.from, T.wash.radius + J.height * T.wash.spread, D.width, D.life, D.color, RING.PUFF, D.opacity * low, 0, Math.PI, Math.random());
  }
  function planted(x, y, radius) {
    const P = A.plant;
    ground.add(x, y, P.z, large(), P.start, radius, P.width, P.life, P.color, RING.LIGHT, P.opacity, 0, Math.PI, 0);
    for (let i = share(P.sparks); i > 0; i--) {
      const a = Math.random() * TAU, d = Math.sqrt(Math.random()) * radius * P.sparkSpread, c = Math.cos(a), s = Math.sin(a);
      sparks.add(x + c * d, y + s * d, 1 + Math.random() * 5, clock + d / radius * 0.8 + Math.random() * 0.2, c * 14, s * 14, between(P.sparkRise), between(P.sparkLife), scaled(P.color, P.sparkBright), KIND.MOTE, P.sparkSize * (0.7 + 0.6 * Math.random()), 0, Math.random(), 1);
    }
  }
  function milestone(view) {
    const V = A.wave, C = view.col, t0 = large(), c = clamp01(view.prog), color = [0, 1, 2].map(i => mix(V.color.polluted[i], V.color.restored[i], c));
    const far = Math.hypot(Math.max(C.x, W - C.x), Math.max(C.y, H - C.y));
    ground.add(C.x, C.y, V.z, t0, C.intakeR, far, V.width, V.life, color, RING.WAVE, V.opacity, 0, Math.PI, 0);
    ground.add(C.x, C.y, 0.5, t0, C.intakeR, far, V.crest, V.life, color, RING.CREST, V.crestOpacity, 0, Math.PI, 0);
    for (const q of layout.puddles) for (let i = share(V.glints); i > 0; i--) {
      let x = 0, y = 0, tries = 0;
      do {
        const a = Math.random() * TAU, d = Math.sqrt(Math.random()), u = Math.cos(a) * d * q.rx, v = Math.sin(a) * d * q.ry, co = Math.cos(q.rot), si = Math.sin(q.rot);
        x = q.x + u * co - v * si; y = q.y + u * si + v * co;
      } while (layout.puddleField(x, y) < 0.12 && ++tries < 12);
      if (tries >= 12) continue;
      const when = (Math.hypot(x - C.x, y - C.y) - C.intakeR) / (far - C.intakeR) * V.life;       // as the wave goes over it
      sparks.add(x, y, 1.2, t0 + when + Math.random() * 0.45, 0, 0, 0, between(V.glintLife), V.glintColor, KIND.GLINT, between(V.glintSize), 0, 0, V.glintBright);
    }
  }
  function bought(view) {
    const at = view.collector; if (at.carried) return;                                         // no mast in the world
    const B = A.buy, K = layout.collector, d = K.intakeR + K.mast.gap, m = { x: at.x + Math.cos(at.yaw) * d, y: at.y + Math.sin(at.yaw) * d };
    for (let i = share(B.count); i > 0; i--) {
      const a = Math.random() * TAU, v = between(B.speed), c = Math.cos(a), s = Math.sin(a);
      sparks.add(m.x + c * 3, m.y + s * 3, between(B.z), clock + Math.random() * 0.06, c * v, s * v, B.up * (Math.random() * 1.4 - 0.2), between(B.life), scaled(B.color, B.bright), KIND.SPARK, B.width, 0, 0, 1);
    }
  }
  let swept = 1;                           // share of the confetti still showing
  function cleared(view) {
    const F = layout.ceiling ? { ...A.confetti, z: A.confetti.zIndoors } : A.confetti, p = view.player; swept = 1;
    for (let i = share(F.count); i > 0; i--) {
      let x, y;
      if (Math.random() < F.near) { const a = p.yaw + (Math.random() * 2 - 1) * F.nearYaw, d = between(F.nearR); x = p.x + Math.cos(a) * d; y = p.y + Math.sin(a) * d; }
      if (x === undefined || x < 0 || x > W || y < 0 || y > H) { x = Math.random() * W; y = Math.random() * H; }
      const petal = Math.random() < clamp01(view.prog * 1.2 - 0.1), set = petal ? F.petal : F.leaf;
      confetti.add(x, y, between(F.z), clock + Math.random() * F.stagger, 6 * Math.random() - 3, 6 * Math.random() - 3, between(F.fall), between(F.life), set[(Math.random() * set.length) | 0], petal ? KIND.PETAL : KIND.LEAF, between(F.size), Math.random(), Math.random(), 1);
    }
  }

  // ───────────── What happened since the last frame ─────────────
  const lastFSH = new Float32Array(256), lastFZ = new Float32Array(256), matched = new Uint8Array(256);     // more than these falling at once: the rest goes unseen
  let known = false, lastNF = 0, lastN = 0, lastThrust = 0, lastPlants = 0, reached = 0, scrap = 0, jab = A.flick.reach, peak = 0, ghostK = 1, ghostR = 0, ghostA = 0, ghostKind = -1, ghostGreen = 0;
  const steps = prog => { let n = 0; while (n < A.wave.at.length && prog >= A.wave.at[n]) n++; return n; };

  function watch(view, dt) {
    const E = seen.economy, b = view.broom, plants = view.plants, G = view.ghost || null, fresh = !known || view.N > lastN + 8 || plants.n < lastPlants;     // first frame, new round, restart
    if (!fresh && dt > 0) {
      // Falling pieces that were not falling before. The list reorders as pieces land, and only ever falls: match by look and height.
      const n = Math.min(view.NF, 256); matched.fill(0, 0, lastNF);
      let news = 0;
      for (let i = 0; i < n && news < 12; i++) {
        let old = false;
        for (let j = 0; j < lastNF; j++) if (!matched[j] && lastFSH[j] === view.FSH[i] && view.FZ[i] <= lastFZ[j]) { matched[j] = 1; old = true; break; }
        if (!old) { news++; banked(view, view.FX[i], view.FY[i], (view.types ? view.types[view.FSH[i] | 0].organic : A.bank.organicTypes.includes(view.FSH[i] | 0))); }
      }
      if (b.thrust > 0 && lastThrust === 0) flicked(view, Math.max(0, Math.round((jab - A.flick.reach) / A.flick.reachLevel)));
      if (plants.n - lastPlants <= 3) for (let i = lastPlants; i < plants.n; i++) if (plants.G[i] < 0.5) {
        const k = plants.K[i]; planted(plants.X[i], plants.Y[i], k === ghostKind && ghostGreen > 0 ? ghostGreen : A.plant.greenR[k] || A.plant.greenR[0]);
      }
      const now = steps(view.prog); if (now > reached) milestone(view);
      reached = view.prog < (A.wave.at[reached - 1] || 0) - 0.1 ? now : Math.max(reached, now);      // hovering round a threshold fires once
      if (E && E.scrap < scrap) bought(view);
      if (view.N === 0 && view.NF === 0 && lastN + lastNF > 0 && !(view.vac && view.vac.load)) cleared(view);
    } else if (fresh) reached = steps(view.prog);
    if (dt > 0) jets(view, dt);
    if (view.N > 0) swept = Math.max(0, swept - dt * A.confetti.swept);
    if (b.thrust > 0) peak = Math.max(peak, b.thrust); else if (peak > 0) { if (peak > A.flick.reach * 0.7) jab = peak; peak = 0; }      // how far the last jab went
    if (!(dt === 0 && known)) {
      known = true; lastNF = Math.min(view.NF, 256); for (let i = 0; i < lastNF; i++) { lastFSH[i] = view.FSH[i]; lastFZ[i] = view.FZ[i]; }
      lastN = view.N; lastThrust = b.thrust; lastPlants = plants.n; if (E) scrap = E.scrap;
    }
    if (G) { ghostKind = G.kind; ghostGreen = G.greenR || 0; }
  }
  function preview(view, dt) {
    const P = A.ghost, G = !layout.ceiling && view.ghost || null, k = dt > 0 ? 1 - Math.exp(-P.fade * dt) : 1;
    if (!G && ghostA < 0.01) { ghostA = 0; ghost.rewind(); return; }
    if (G) {
      const r = G.greenR || A.plant.greenR[G.kind] || A.plant.greenR[0];
      if (ghostA === 0) { ghostR = r; ghostK = G.ok ? 1 : 0; }
      ghostR += (r - ghostR) * k; ghostK += ((G.ok ? 1 : 0) - ghostK) * k; gx = G.x; gy = G.y;
    }
    ghostA += ((G ? 1 : 0) - ghostA) * k;
    const pulse = ghostA * (1 - P.pulse * (0.5 + 0.5 * Math.sin(view.time * TAU * P.pulseHz)));
    for (let i = 0; i < 3; i++) tint[i] = mix(P.no[i], P.ok[i], ghostK);
    ghost.rewind();
    ghost.add(gx, gy, P.z, clock, ghostR, ghostR, P.inner, 1e6, tint, RING.GHOST, P.opacity * pulse, 0, Math.PI, 0);
    ghost.add(gx, gy, P.z + 0.3, clock, 0, P.marker, 0, 1e6, tint, RING.MARKER, P.markerOpacity * pulse, 0, Math.PI, 0);
  }
  let gx = 0, gy = 0;

  return {
    update(view, dt) {
      if (all.some(p => p.alive)) clock += dt;
      crowd *= Math.exp(-dt / A.bank.life);
      watch(view, dt); preview(view, dt);
      for (const p of all) p.upload();
      ghost.upload();
    },
    drawTransparent() {
      const busy = ground.alive, pre = sparks.alive || tokens.alive || confetti.alive, G = ghostA > 0;
      if (!busy && !pre && !G) return;
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      if (busy || G) { gl.useProgram(rings.p); gl.uniform1f(rings.u.uNow, clock); if (G) ghost.draw(); if (busy) ground.draw(); }
      if (pre) {
        gl.useProgram(pieces.p); gl.uniform1f(pieces.u.uNow, clock); gl.uniform1f(pieces.u.uSwept, swept);
        if (confetti.alive) confetti.draw(); if (sparks.alive) sparks.draw(); if (tokens.alive) tokens.draw();
      }
    },
    dispose() { for (const p of [...all, ghost]) p.dispose(); gl.deleteBuffer(stripBuf); gl.deleteBuffer(quadBuf); gl.deleteProgram(rings.p); gl.deleteProgram(pieces.p); },
  };
}
