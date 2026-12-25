// The air and the small life in it: haze, ash, flies, sunlit dust, pollen, butterflies, bees, seeds, leaves, birds.
// Everything is a quad whose position is a pure, continuous function of (seed, uTime), computed in the vertex shader.
// Four instanced draws, static buffers, no per-frame CPU work. Blending is premultiplied: alpha 0 adds light, alpha > 0 covers.
import { srgb } from '../look.js';

// Ranges are [from, to]. `prog` pairs are the restoration values between which a thing fades (in or out).
const ART = {
  seed: 4711,                              // placement of everything below
  wind: [9, -5],                           // cm/s; carries dust, ash and seeds
  haze: {
    grid: [4, 3],                          // cards across, along the clearing (12 cards)
    prog: [0.10, 0.60],                    // fades out
    opacity: 0.085,                        // of one card at its densest
    halfWidth: [190, 250], halfHeight: [75, 105],  // cm
    z: [95, 165],                          // height of a card's centre
    drift: 35, driftRate: 0.035,           // cm sideways, cycles per second
    ground: [12, 85],                      // height over which a card appears out of the ground
    near: [170, 400],                      // distance from the eye over which it appears, so nobody walks into one
    noiseScale: [2.6, 1.7], noiseFloor: 0.35,      // wisps across / up a card; density of the thinnest part
    glow: 0.16, glowPower: 3,              // warm sunlight scattered when looking towards the sun
    sunSide: 0.25,                         // extra of that on the half of the card nearer the sun
  },
  ash: {
    count: 400, box: [420, 280],           // half-width of the volume around the eye, its height (cm)
    prog: [0.10, 0.60],                    // fades out
    radius: [0.28, 0.75],                  // cm
    sink: 8, sway: 7,                      // cm/s, cm
    tumble: [0.15, 0.5],                   // turns per second
    color: srgb(0.17, 0.15, 0.13), opacity: 0.75,
    floor: [35, 75],                       // height over which it appears: none in among the litter
    lookingDown: 0.35,                     // opacity left where the view is steeply down, over the litter
  },
  flies: {
    swarms: 6, perSwarm: 16, margin: 130, apart: 260,   // cm from the edge, cm between swarms
    prog: [0.35, 0.60],                    // fades out
    z: [32, 48], spread: [17, 11],         // swarm centre height; orbit radius sideways, up (cm)
    rate: [0.45, 1.1],                     // orbits per second
    radius: 0.58, color: srgb(0.09, 0.08, 0.07), opacity: 0.9,
    wander: 9,                             // cm the whole swarm drifts about
    glint: 0.8, glintRate: 1.7,           // wing flash: brightness against sunlight, per second
  },
  dust: {                                  // polluted: seen only in sunlight, looking towards the sun
    count: 1300, prog: [0.25, 0.80],       // fades out
    color: srgb(0.95, 0.72, 0.42), bright: 2.6, radius: [0.25, 0.60], rise: -1.5, wobble: 6,
  },
  pollen: {                                // restored
    count: 700, prog: [0.40, 0.90],        // fades in
    color: srgb(1.0, 0.86, 0.50), bright: 2.0, radius: [0.28, 0.62], rise: 5, wobble: 10,
  },
  shafts: {                                // shared by dust and pollen
    box: [480, 300],                       // half-width around the eye, height (cm)
    phase: 6,                              // how tightly the sparkle gathers around the sun
    twinkle: [0.15, 0.7], twinkleDepth: 0.65,      // per second, how far it dims
    maxLight: 1.5,                         // HDR ceiling
  },
  butterflies: {
    count: 12, prog: [0.55, 0.90],         // fades in
    span: [7, 9],                          // cm, wing tip to wing tip
    flapHz: [8, 11], flapAngle: [-0.45, 1.25],     // radians below / above level
    glideHz: 0.33, glideAngle: 0.32,       // how often the beating pauses, wing angle while it does
    margin: 70, hoverZ: [55, 80],          // "flower" anchors: cm inside the edge, hover height
    period: [15, 24], rest: 0.22, travel: 0.2,     // s per outing; fraction hovering; fraction leaving (and returning)
    amp: [90, 260], loopHz: 0.055,         // size of the loops (cm), loops per second
    z: [80, 170], flutter: 2.6,            // flying height, wing-beat jitter (cm)
    fenceZ: 112, fenceRamp: [-70, -5],     // they rise above this to cross the fence, over this distance from the edge (cm)
    tilt: 0.35, idleTurn: 9,               // nose-up angle (radians); speed (cm/s) below which they stop turning into their path
    chord: 0.85, body: [0.26, 0.62],       // half-length of a wing, half-width and -length of the body, all per half-span
    orange: [srgb(0.93, 0.42, 0.08), srgb(0.98, 0.62, 0.16)], yellow: [srgb(0.95, 0.90, 0.52), srgb(0.98, 0.95, 0.72)],
    blue: [srgb(0.30, 0.48, 0.90), srgb(0.52, 0.70, 0.97)],        // at the hinge, further out
    dark: srgb(0.07, 0.05, 0.05), pale: srgb(0.96, 0.95, 0.90), blueSize: 0.8,
  },
  bees: {
    count: 20, prog: [0.55, 0.90],         // fades in
    radius: 0.85, z: [14, 42], range: 48,  // cm; height, how far one dart goes from home
    hop: [1.3, 2.4], dart: 0.32,           // s per hover-and-dart, fraction of it spent moving
    jitter: 1.3, lowest: 7,                // cm of trembling while hovering, height they never go below
    fur: srgb(0.88, 0.60, 0.16), stripe: srgb(0.14, 0.09, 0.05), wing: srgb(0.85, 0.88, 0.92),
  },
  seeds: {
    count: 60, prog: [0.55, 0.90],         // fades in
    box: [650, 40, 270],                   // half-width around the eye, lowest, highest (cm)
    radius: [1.1, 1.8], speed: 1.8, bob: 14,       // cm, multiple of the wind, cm
    color: srgb(0.96, 0.95, 0.90), core: srgb(0.42, 0.30, 0.18), opacity: 0.6, glow: 0.35,
    hairs: 19,                             // around the full circle; the parasol shows about half of them
  },
  leaves: {
    count: 12, prog: [0.55, 0.90],         // fades in
    outside: [35, 150], top: [270, 400],   // cm beyond the clearing's edge, height it lets go
    period: [10, 15], fall: 0.72,          // s per leaf, fraction of it spent falling (then it lies and fades)
    spiral: 20, spiralHz: 0.45, size: [3.2, 4.6],  // cm, per second, half-length in cm
    lie: 0.8,                              // height at which a landed leaf rests (cm)
    colors: [srgb(0.80, 0.62, 0.16), srgb(0.52, 0.60, 0.18)],
  },
  birds: {
    count: 6, prog: [0.55, 0.85],          // fades in
    span: [38, 52], radius: [1150, 2100], z: [480, 900], speed: 420, flapHz: 3.4, color: srgb(0.13, 0.12, 0.13),
  },
  crows: {
    count: 3, prog: [0.12, 0.30],          // fades out
    span: [85, 100], radius: [1050, 1500], z: [450, 700], speed: 260, flapHz: 1.7, color: srgb(0.07, 0.065, 0.06),
  },
  birdShape: {                             // birds and crows
    up: 0.55, down: -0.35, glide: 0.30, glideHz: 0.13, bank: 0.22,     // wing angles (radians), pauses per second, lean into the turn
    chord: 0.52, body: [0.08, 0.50],       // half-length of a wing, half-width and -length of the body, all per half-span
    bob: 45, wobble: 0.10,                 // cm up and down; how far the circle breathes (fraction of its radius)
  },
  nearFade: [30, 85],                      // cm from the eye over which small things appear
  minPixels: 0.9,                          // smallest drawn radius; anything smaller is drawn this big and fainter
};

export function createMotes({ gl, layout, kit }) {
  const g = kit.glsl, { W, H } = layout.world, rnd = layout.rng(ART.seed), TAU = '6.2831853';
  const between = ([a, b]) => a + (b - a) * rnd();

  // ───────────── Shared by the vertex shaders ─────────────
  const COMMON = `
float fadeIn(vec2 r, float x){ return smoothstep(r.x, r.y, x); }
float fadeOut(vec2 r, float x){ return 1.0 - smoothstep(r.x, r.y, x); }
vec3 rand3(float n){ return fract(sin(vec3(n, n + 17.3, n + 41.9)*vec3(12.9898, 78.233, 39.425))*43758.5453); }
float cmPerPixel(vec3 p){ return 2.0*max(dot(p - uEye, cross(uCamUp, uCamRight)), 1.0)/(uP[1][1]*uResolution.y); }
// A drifting box of things that follows the eye: x,y wrap around it, z wraps between 0 and size.y. The caller fades the seams.
vec3 wrapped(vec3 seed, vec3 move, vec2 size){
  vec3 box = vec3(2.0*size.x, 2.0*size.x, size.y), corner = vec3(uEye.xy - size.x, 0.0);
  return corner + mod(seed*box + move - corner, box);
}
float rimFade(vec3 p, float halfWidth){ return 1.0 - smoothstep(0.7, 0.96, length(p.xy - uEye.xy)/halfWidth); }
const vec4 GONE = vec4(0.0, 0.0, 2.0, 1.0);
`;
  // Instanced quads: corner at location 0, then vec4 per-instance attributes from location 1.
  function quads(rows, vec4s) {
    const stride = vec4s * 4, data = new Float32Array(rows.flat());
    const buf = kit.buffer(data), attributes = [{ loc: 0, size: 2, data: kit.QUAD }];
    for (let i = 0; i < vec4s; i++) attributes.push({ loc: i + 1, size: 4, buffer: buf, stride, offset: i * 4, divisor: 1 });
    const mesh = kit.mesh({ attributes, mode: gl.TRIANGLE_STRIP }), count = data.length / stride;
    return { draw: () => mesh.draw(count), dispose() { mesh.dispose(); gl.deleteBuffer(buf); } };
  }

  // ───────────── 1. Haze sheets ─────────────
  const Z = ART.haze, hazeRows = [];
  {
    const [nx, ny] = Z.grid, m = Z.halfWidth[1] + Z.drift + 10;       // never reaches the fence
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) hazeRows.push([
      m + (W - 2 * m) * (i + rnd()) / nx, m + (H - 2 * m) * (j + rnd()) / ny, between(Z.z), rnd(),
      between(Z.halfWidth), between(Z.halfHeight), rnd(), rnd()]);
  }
  const hazeProg = kit.program('motes haze', `
layout(location=0) in vec2 aPos; layout(location=1) in vec4 aAt; layout(location=2) in vec4 aSize;
out vec2 vQ; out vec3 vWp; flat out vec2 vSeed; flat out float vFade; flat out vec2 vSide;
${COMMON}
void main(){
  vec3 c = aAt.xyz;
  float ph = ${TAU}*aAt.w, w = ${TAU}*${g(Z.driftRate)}*(0.7 + 0.6*aSize.z);
  c.xy += ${g(Z.drift)}*vec2(sin(uTime*w + ph), 0.5*cos(uTime*w*0.8 + ph));
  vec2 to = c.xy - uEye.xy; float d = length(to); to /= max(d, 1.0);
  vec3 side = vec3(to.y, -to.x, 0.0);                                  // upright card, turned to the eye
  vFade = fadeOut(${g(Z.prog)}, uProg)*smoothstep(${g(Z.near[0])}, ${g(Z.near[1])}, d);
  vWp = c + side*aPos.x*aSize.x + vec3(0.0, 0.0, aPos.y*aSize.y);
  vQ = aPos; vSeed = aSize.zw*50.0; vSide = vec2(dot(side, uSunDir), uSunDir.z);
  gl_Position = vFade <= 0.002 ? GONE : uVP*vec4(vWp, 1.0);
}`, `
in vec2 vQ; in vec3 vWp; flat in vec2 vSeed; flat in float vFade; flat in vec2 vSide; out vec4 o;
void main(){
  float k = max(1.0 - dot(vQ, vQ), 0.0);
  float n = vnoise(vQ*${g(Z.noiseScale)} + vSeed + vec2(uTime*0.04, 0.0));
  float a = ${g(Z.opacity)}*vFade*k*k*mix(${g(Z.noiseFloor)}, 1.0, n)*smoothstep(${g(Z.ground[0])}, ${g(Z.ground[1])}, vWp.z);
  float toSun = pow(max(dot(normalize(vWp - uEye), uSunDir), 0.0), ${g(Z.glowPower)});
  float sunHalf = 1.0 + ${g(Z.sunSide)}*dot(vQ, vSide);
  o = vec4((uFogColor + uSunColor*(${g(Z.glow)}*toSun*sunHalf))*a, a);
}`);
  const haze = quads(hazeRows, 2);

  // ───────────── 2. Dust and pollen, lit only where the sun reaches ─────────────
  const D = ART.dust, N = ART.pollen, X = ART.shafts, dustRows = [];
  for (const [kind, n] of [[0, D.count], [1, N.count]]) for (let i = 0; i < n; i++) dustRows.push([rnd(), rnd(), rnd(), kind, rnd(), rnd(), rnd(), rnd()]);
  const dustProg = kit.program('motes dust', `
layout(location=0) in vec2 aPos; layout(location=1) in vec4 aSeed; layout(location=2) in vec4 aMore;
out vec2 vQ; flat out vec3 vC; flat out vec3 vLight; uniform float uShare;
${COMMON}
void main(){
  bool pollen = aSeed.w > 0.5;
  if (float(gl_InstanceID % 10) >= uShare*10.0) { gl_Position = GONE; vQ = vec2(0.0); vC = vLight = vec3(0.0); return; }   // kit.quality.motes
  float show = pollen ? fadeIn(${g(N.prog)}, uProg) : fadeOut(${g(D.prog)}, uProg);
  float rise = pollen ? ${g(N.rise)} : ${g(D.rise)}, wob = pollen ? ${g(N.wobble)} : ${g(D.wobble)};
  vec3 c = wrapped(aSeed.xyz, vec3(${g(ART.wind)}, rise)*(0.6 + 0.8*aMore.x)*uTime, ${g(X.box)});
  float hz = c.z/${g(X.box[1])};
  c += wob*sin(uTime*(0.25 + 0.5*aMore.xyz) + ${TAU}*aMore.yzw);
  vec3 v = c - uEye; float dist = length(v);
  show *= pow(max(dot(v/dist, uSunDir), 0.0), ${g(X.phase)});
  show *= smoothstep(0.0, 0.08, hz)*(1.0 - smoothstep(0.85, 1.0, hz))*rimFade(c, ${g(X.box[0])})*smoothstep(${g(ART.nearFade[0])}, ${g(ART.nearFade[1])}, dist);
  float tw = 0.5 + 0.5*sin(${TAU}*(uTime*mix(${g(X.twinkle[0])}, ${g(X.twinkle[1])}, aMore.y) + aMore.w));
  show *= 1.0 - ${g(X.twinkleDepth)}*tw;
  float r = pollen ? mix(${g(N.radius[0])}, ${g(N.radius[1])}, aMore.z) : mix(${g(D.radius[0])}, ${g(D.radius[1])}, aMore.z);
  float least = ${g(ART.minPixels)}*cmPerPixel(c), R = max(r, least); show *= (r*r)/(R*R);
  vLight = (pollen ? ${g(N.color)}*${g(N.bright)} : ${g(D.color)}*${g(D.bright)})*uSunColor*show;
  vQ = aPos; vC = c;
  vec3 p = c + (uCamRight*aPos.x + uCamUp*aPos.y)*R*1.5;               // 1.5: room for the soft edge
  gl_Position = show <= 0.003 ? GONE : uVP*vec4(p, 1.0);
}`, `
in vec2 vQ; flat in vec3 vC; flat in vec3 vLight; out vec4 o;
void main(){
  float d = 1.0 - smoothstep(0.25, 1.0, length(vQ));
  if (d <= 0.0) discard;
  vec3 c = vLight*(d*sunShadow(vC, uSunDir)*(1.0 - fogAmount(vC)));
  o = vec4(min(c, vec3(${g(X.maxLight)})), 0.0);
}`);
  const dust = quads(dustRows, 2);

  // ───────────── 3. Soft specks: ash, flies, bees, seeds ─────────────
  const A = ART.ash, F = ART.flies, B = ART.bees, S = ART.seeds, speckRows = [];
  for (let i = 0; i < A.count; i++) speckRows.push([rnd(), rnd(), rnd(), 0, rnd(), rnd(), rnd(), rnd()]);
  const swarms = [];
  for (let tries = 0; swarms.length < F.swarms; tries++) {
    const x = F.margin + rnd() * (W - 2 * F.margin), y = F.margin + rnd() * (H - 2 * F.margin);
    if (tries < 500 && swarms.some(s => Math.hypot(s[0] - x, s[1] - y) < F.apart)) continue;
    swarms.push([x, y, between(F.z)]);
  }
  for (const s of swarms) for (let i = 0; i < F.perSwarm; i++) speckRows.push([...s, 1, rnd(), rnd(), rnd(), rnd()]);
  for (let i = 0; i < B.count; i++) speckRows.push([60 + rnd() * (W - 120), 60 + rnd() * (H - 120), between(B.z), 2, rnd(), rnd(), rnd(), rnd()]);
  for (let i = 0; i < S.count; i++) speckRows.push([rnd(), rnd(), rnd(), 3, rnd(), rnd(), rnd(), rnd()]);
  const speckProg = kit.program('motes specks', `
layout(location=0) in vec2 aPos; layout(location=1) in vec4 aAt; layout(location=2) in vec4 aS;
out vec2 vQ; flat out vec3 vC; flat out float vA; flat out int vKind; flat out float vGlint; flat out float vSeed;
${COMMON}
// Hover, dart to the next spot, hover: spots are hashed per hop, and each hop starts where the last one ended.
vec3 beeSpot(float k){ vec3 r = rand3(k*1.37 + aS.x*311.0) - 0.5; return aAt.xyz + r*vec3(2.0, 2.0, 0.45)*${g(B.range)}; }
vec3 beePath(float t){
  float h = t/mix(${g(B.hop[0])}, ${g(B.hop[1])}, aS.y) + aS.z*37.0, k = floor(h);
  vec3 p = mix(beeSpot(k), beeSpot(k + 1.0), smoothstep(1.0 - ${g(B.dart)}, 1.0, h - k));
  p += ${g(B.jitter)}*vec3(1.0, 1.0, 0.8)*sin(t*vec3(5.1, 4.3, 6.7) + ${TAU}*aS.xyz);
  return vec3(p.xy, max(p.z, ${g(B.lowest)}));
}
void main(){
  vKind = int(aAt.w + 0.5); vGlint = 0.0; vSeed = aS.x*60.0;
  vec3 c; float r, show, turn = 0.0; vec2 squash = vec2(1.0);
  if (vKind == 0) {
    c = wrapped(aAt.xyz, vec3(${g(ART.wind)}*0.6, -${g(A.sink)})*(0.6 + 0.8*aS.x)*uTime, ${g(A.box)});
    float hz = c.z/${g(A.box[1])};
    show = ${g(A.opacity)}*fadeOut(${g(A.prog)}, uProg)*rimFade(c, ${g(A.box[0])})*(1.0 - smoothstep(0.85, 0.98, hz));
    show *= smoothstep(${g(A.floor[0])}, ${g(A.floor[1])}, c.z);
    c.xy += ${g(A.sway)}*sin(uTime*(0.5 + 0.7*aS.yz) + ${TAU}*aS.zw);
    show *= mix(1.0, ${g(A.lookingDown)}, smoothstep(0.15, 0.5, -normalize(c - uEye).z));
    r = mix(${g(A.radius[0])}, ${g(A.radius[1])}, aS.w*aS.w);
    float spin = ${TAU}*(uTime*mix(${g(A.tumble[0])}, ${g(A.tumble[1])}, aS.y) + aS.x);
    turn = spin*0.6; squash = vec2(1.0, 0.3 + 0.6*abs(cos(spin)));
  } else if (vKind == 1) {
    float w = ${TAU}*mix(${g(F.rate[0])}, ${g(F.rate[1])}, aS.x); vec3 ph = ${TAU}*aS.yzw;
    vec3 q = 0.62*sin(uTime*w*vec3(1.0, 1.13, 0.71) + ph) + 0.38*sin(uTime*w*vec3(2.37, 1.91, 2.83) + ph.zxy*1.7);
    c = aAt.xyz + q*${g(F.spread)}.xxy*(0.55 + 0.75*aS.w);
    c.xy += ${g(F.wander)}*sin(uTime*vec2(0.31, 0.23) + aAt.xy);                  // the swarm itself wanders
    show = ${g(F.opacity)}*fadeOut(${g(F.prog)}, uProg); r = ${g(F.radius)}; turn = ph.x + uTime*2.0; squash = vec2(1.0, 0.7);
    vGlint = ${g(F.glint)}*pow(0.5 + 0.5*sin(${TAU}*uTime*${g(F.glintRate)}*(0.7 + 0.6*aS.y) + ph.y), 10.0);
  } else if (vKind == 2) {
    c = beePath(uTime);
    show = fadeIn(${g(B.prog)}, uProg); r = ${g(B.radius)};
    float sx = dot(beePath(uTime + 0.05) - c, uCamRight);
    squash.x = sx/sqrt(sx*sx + 0.04); squash.x = (squash.x < 0.0 ? -1.0 : 1.0)*max(abs(squash.x), 0.8);
  } else {
    float span = ${g(S.box[2] - S.box[1])};
    c = wrapped(aAt.xyz, vec3(${g(ART.wind)}*${g(S.speed)}, 1.5)*(0.7 + 0.6*aS.x)*uTime, vec2(${g(S.box[0])}, span));
    float hz = c.z/span; c.z += ${g(S.box[1])};
    show = ${g(S.opacity)}*fadeIn(${g(S.prog)}, uProg)*rimFade(c, ${g(S.box[0])})*smoothstep(0.0, 0.1, hz)*(1.0 - smoothstep(0.9, 1.0, hz));
    c += ${g(S.bob)}*sin(uTime*(0.3 + 0.4*aS.xyz) + ${TAU}*aS.yzw)*vec3(1.0, 1.0, 0.5);
    r = mix(${g(S.radius[0])}, ${g(S.radius[1])}, aS.z);
    turn = 0.9*sin(uTime*(0.5 + 0.6*aS.w) + ${TAU}*aS.x); squash = vec2(0.8 + 0.2*cos(uTime*0.9 + ${TAU}*aS.y), 1.0);
  }
  show *= smoothstep(${g(ART.nearFade[0])}, ${g(ART.nearFade[1])}, distance(c, uEye));
  float least = ${g(ART.minPixels)}*cmPerPixel(c), R = max(r, least); show *= (r*r)/(R*R);
  vec2 e = aPos*squash*R*1.4; float s = sin(turn), k = cos(turn);
  vQ = aPos*1.4; vC = c; vA = show;
  vec3 p = c + uCamRight*(e.x*k - e.y*s) + uCamUp*(e.x*s + e.y*k);
  gl_Position = show <= 0.004 ? GONE : uVP*vec4(p, 1.0);
}`, `
in vec2 vQ; flat in vec3 vC; flat in float vA; flat in int vKind; flat in float vGlint; flat in float vSeed; out vec4 o;
void main(){
  float d = length(vQ), a = 0.0; vec3 c = vec3(0.0), add = vec3(0.0);
  vec3 up = vec3(0.0, 0.0, 1.0);
  if (vKind == 0) { a = 1.0 - smoothstep(0.6, 1.15, d + 0.25*vnoise(vQ*2.5 + vSeed)); c = ${g(A.color)}*(hemisphere(up) + 0.25*uSunColor); }
  else if (vKind == 1) {
    a = 1.0 - smoothstep(0.55, 1.1, d); c = ${g(F.color)}*hemisphere(up);
    add = uSunColor*vGlint*(1.0 - smoothstep(0.0, 0.7, length(vQ - vec2(0.25, 0.4))));
  } else if (vKind == 2) {
    float body = 1.0 - smoothstep(0.65, 1.05, length(vQ*vec2(1.0, 1.5) + vec2(0.0, 0.25)));
    float wing = 0.4*(1.0 - smoothstep(0.35, 0.75, length((vQ - vec2(-0.05, 0.6))*vec2(1.0, 1.3))));
    float band = smoothstep(-0.15, 0.15, sin(vQ.x*9.0));
    vec3 fur = mix(${g(B.stripe)}, ${g(B.fur)}, band*step(-0.7, vQ.x));
    a = body + wing*(1.0 - body);
    c = shade(mix(${g(B.wing)}, fur, body/max(a, 1e-3)), up, sunShadow(vC, uSunDir));
  } else {
    vec2 q = vQ - vec2(0.0, -0.10); float l = length(q)/1.05, th = atan(q.x, q.y);     // a parasol of hairs over a stalk and its seed
    float small = smoothstep(0.05, 0.16, fwidth(vQ.x));                 // hairs and stalk melt into a soft fan when tiny
    float hair = mix(pow(0.5 + 0.5*cos(th*${g(S.hairs)}), 3.0), 0.45, small)*(0.55 + 0.45*smoothstep(0.5, 0.95, l));
    float fluff = hair*(1.0 - smoothstep(0.85, 1.0, l))*(1.0 - smoothstep(1.15, 1.45, abs(th)));
    float stalk = (1.0 - smoothstep(0.02, 0.07, abs(vQ.x)))*step(vQ.y, -0.05)*step(-0.95, vQ.y)*mix(0.6, 0.2, small);
    float core = max(stalk, 1.0 - smoothstep(0.55, 1.0, length((vQ - vec2(0.0, -0.95))/vec2(0.10, 0.24))));
    a = max(fluff, core);
    float sun = sunShadow(vC, uSunDir), ahead = pow(max(dot(normalize(vC - uEye), uSunDir), 0.0), 4.0);
    c = shade(mix(${g(S.color)}, ${g(S.core)}, core), up, sun);
    add = uSunColor*(${g(S.glow)}*ahead*sun*fluff);
  }
  a = clamp(a, 0.0, 1.0)*vA;
  if (a + vGlint*vA <= 0.003) discard;
  o = vec4(applyFog(c, vC)*a + add*vA*(1.0 - fogAmount(vC)), a);
}`);
  const specks = quads(speckRows, 2);

  // ───────────── 4. Things with a shape: butterflies, birds, crows, leaves ─────────────
  const U = ART.butterflies, L = ART.leaves, R = ART.birds, C = ART.crows, J = ART.birdShape, shapeRows = [];
  const threeParts = (at, more) => { for (const part of [-1, 1, 0]) shapeRows.push([at[0], at[1], at[2], at[3], part, ...more]); };   // wings, then body
  for (const [kind, K] of [[1, R], [2, C]]) for (let i = 0; i < K.count; i++) {
    const r = between(K.radius), dir = i % 3 ? 1 : -1;
    threeParts([r, dir * K.speed / r, between(K.z), kind], [between(K.span) / 2, rnd(), rnd()]);
  }
  for (let i = 0; i < L.count; i++) shapeRows.push([rnd(), rnd(), rnd(), 3, 0, between(L.size), rnd(), rnd()]);
  const cells = Math.ceil(Math.sqrt(U.count));       // anchors spread evenly: one per cell of a grid
  for (let i = 0; i < U.count; i++) {
    const livery = i % 3, m = U.margin; let x, y, tries = 0;
    do {                                               // no flowers in the puddles
      x = m + (W - 2 * m) * (i % cells + rnd()) / cells; y = m + (H - 2 * m) * (Math.floor(i / cells) + rnd()) / Math.ceil(U.count / cells);
    } while (layout.puddleField(x, y) > -0.2 && ++tries < 40);
    const half = between(U.span) / 2 * (livery === 2 ? U.blueSize : 1);
    threeParts([x, y, between(U.hoverZ), 4 + livery], [half, rnd(), rnd()]);
  }
  const shapeProg = kit.program('motes shapes', `
layout(location=0) in vec2 aPos; layout(location=1) in vec4 aAt; layout(location=2) in vec4 aS;     // aS: part, half-span, seeds
out vec2 vQ; out vec3 vWp; flat out vec3 vNormal; flat out float vA; flat out int vKind; flat out int vPart; flat out float vTint;
${COMMON}
const vec2 WORLD = vec2(${g(W)}, ${g(H)});
vec3 butterflyPath(float t){
  vec3 s = rand3(aS.z*91.0 + 3.0); float a = aS.z, b = aS.w;
  float f = fract(t/mix(${g(U.period[0])}, ${g(U.period[1])}, a) + b);
  float out1 = smoothstep(${g(U.rest)}, ${g(U.rest + U.travel)}, f)*(1.0 - smoothstep(${g(1 - U.travel)}, 1.0, f));
  float w = ${TAU}*${g(U.loopHz)};
  vec2 loop = mix(vec2(${g(U.amp[0])}), vec2(${g(U.amp[1])}), s.xy)*vec2(sin(t*w*(0.8 + 0.5*s.x) + ${TAU}*s.z), sin(t*w*(1.1 + 0.6*s.y) + ${TAU}*a));
  vec3 p = vec3(aAt.xy + loop*out1, 0.0);
  float fly = mix(${g(U.z[0])}, ${g(U.z[1])}, 0.5 + 0.35*sin(t*0.9 + ${TAU}*b) + 0.15*sin(t*2.3 + ${TAU}*a));
  p.z = mix(aAt.z, fly, out1);
  p += ${g(U.flutter)}*(0.35 + 0.65*out1)*(sin(t*vec3(5.3, 4.7, 7.9) + ${TAU}*s) + 0.5*sin(t*vec3(9.1, 11.3, 13.7) + ${TAU}*s.yzx));
  vec2 e = max(-p.xy, p.xy - WORLD);                                   // over the fence, not through it
  p.z = mix(p.z, max(p.z, ${g(U.fenceZ)}), smoothstep(${g(U.fenceRamp[0])}, ${g(U.fenceRamp[1])}, max(e.x, e.y)));
  return p;
}
vec3 birdPath(float t){                                                // aAt: orbit radius, angular speed, height
  float th = t*aAt.y + ${TAU}*aS.z, r = aAt.x*(1.0 + ${g(J.wobble)}*sin(t*0.11 + ${TAU}*aS.w));
  return vec3(WORLD*0.5 + r*vec2(cos(th), sin(th)), aAt.z + ${g(J.bob)}*sin(t*0.23 + ${TAU}*aS.w));
}
void main(){
  vKind = int(aAt.w + 0.5); vPart = int(floor(aS.x + 0.5)); vTint = aS.w; vQ = aPos;
  float hs = aS.y, t = uTime; vec3 c, F, U, S, p;
  if (vKind == 3) {
    float cyc = t/mix(${g(L.period[0])}, ${g(L.period[1])}, aS.z) + aS.w, k = floor(cyc), f = cyc - k;
    vec3 r = rand3(k*2.17 + aAt.x*401.0), q = rand3(k*3.31 + aAt.y*257.0);
    float along = r.x*2.0*(WORLD.x + WORLD.y), off = mix(${g(L.outside[0])}, ${g(L.outside[1])}, r.y);     // walk the perimeter
    if (along < WORLD.x) c.xy = vec2(along, -off);
    else if (along < WORLD.x + WORLD.y) c.xy = vec2(WORLD.x + off, along - WORLD.x);
    else if (along < 2.0*WORLD.x + WORLD.y) c.xy = vec2(along - WORLD.x - WORLD.y, WORLD.y + off);
    else c.xy = vec2(-off, along - 2.0*WORLD.x - WORLD.y);
    float down = min(f/${g(L.fall)}, 1.0), air = 1.0 - smoothstep(0.93, 1.0, down), sp = ${TAU}*(t*${g(L.spiralHz)}*(0.8 + 0.4*q.x) + q.y);
    c.z = ${g(L.lie)} + mix(${g(L.top[0])}, ${g(L.top[1])}, r.z)*(1.0 - down);
    c.xy += min(${g(L.spiral)}, 0.6*${g(L.outside[0])})*air*vec2(cos(sp), sin(sp));
    vec3 n = normalize(mix(vec3(0.0, 0.0, 1.0), vec3(0.75*cos(sp*1.7), 0.75*sin(sp*1.3), 0.55), air));
    float yaw = ${TAU}*q.z + sp*air; F = vec3(cos(yaw), sin(yaw), 0.0); F = normalize(F - n*dot(F, n)); S = cross(F, n);
    p = c + F*aPos.y*hs + S*aPos.x*hs*0.55; vNormal = n;
    vA = fadeIn(${g(L.prog)}, uProg)*smoothstep(0.0, 0.08, f)*(1.0 - smoothstep(0.88, 1.0, f));
  } else {
    bool bird = vKind < 3; float ang, tilt, chord, dt = bird ? 0.1 : 0.06;
    c = bird ? birdPath(t) : butterflyPath(t);
    vec3 v = ((bird ? birdPath(t + dt) : butterflyPath(t + dt)) - c)/dt;
    vec2 rest = vec2(cos(${TAU}*aS.z), sin(${TAU}*aS.z));              // heading while (almost) still
    F = vec3(normalize(v.xy + rest*(bird ? 0.0 : ${g(U.idleTurn)})), 0.0); S = vec3(F.y, -F.x, 0.0); U = vec3(0.0, 0.0, 1.0);
    if (bird) {
      bool crow = vKind == 2;
      float hz = (crow ? ${g(C.flapHz)} : ${g(R.flapHz)})*(0.9 + 0.2*aS.w);
      float beat = smoothstep(-0.35, 0.25, sin(${TAU}*(t*${g(J.glideHz)}*(0.8 + 0.4*aS.z) + aS.w)));
      ang = mix(${g(J.glide)}, mix(${g(J.down)}, ${g(J.up)}, 0.5 + 0.5*sin(${TAU}*(t*hz + aS.z))), beat);
      float bank = ${g(J.bank)}*sign(aAt.y); vec3 S0 = S; S = S0*cos(bank) + U*sin(bank); U = cross(S, F);
      chord = ${g(J.chord)}*hs; vA = crow ? fadeOut(${g(C.prog)}, uProg) : fadeIn(${g(R.prog)}, uProg);
    } else {
      float hz = mix(${g(U.flapHz[0])}, ${g(U.flapHz[1])}, aS.w);
      float beat = smoothstep(-0.75, -0.35, sin(${TAU}*(t*${g(U.glideHz)}*(0.8 + 0.4*aS.z) + aS.w)));
      ang = mix(${g(U.glideAngle)}, mix(${g(U.flapAngle[0])}, ${g(U.flapAngle[1])}, 0.5 + 0.5*sin(${TAU}*(t*hz + aS.z))), beat);
      tilt = ${g(U.tilt)}; vec3 F0 = F; F = F0*cos(tilt) + U*sin(tilt); U = cross(S, F);
      chord = ${g(U.chord)}*hs; vA = fadeIn(${g(U.prog)}, uProg)*smoothstep(${g(ART.nearFade[0])}, ${g(ART.nearFade[1])}, distance(c, uEye));
    }
    if (vPart == 0) {                                                  // body: a strip along the heading, turned to the eye
      vec3 side = cross(F, normalize(uEye - c)); side = normalize(side + S*1e-3);
      p = c + F*aPos.y*hs*(bird ? ${g(J.body[1])} : ${g(U.body[1])}) + side*aPos.x*hs*(bird ? ${g(J.body[0])} : ${g(U.body[0])}); vNormal = U;
    } else {
      float sd = float(vPart); vQ = vec2(aPos.x*0.5 + 0.5, aPos.y);     // x: hinge 0 … tip 1, y: tail -1 … head 1
      vec3 arm = S*(sd*cos(ang)) + U*sin(ang);
      p = c + arm*vQ.x*hs + F*vQ.y*chord; vNormal = normalize(cross(arm, F));
    }
  }
  vWp = p;
  gl_Position = vA <= 0.003 ? GONE : uVP*vec4(p, 1.0);
}`, `
in vec2 vQ; in vec3 vWp; flat in vec3 vNormal; flat in float vA; flat in int vKind; flat in int vPart; flat in float vTint; out vec4 o;
float oval(vec2 p, vec2 c, vec2 r, float turn){                        // <0 inside, roughly in units of the smaller radius
  p -= c; float s = sin(turn), k = cos(turn); p = vec2(p.x*k + p.y*s, -p.x*s + p.y*k); return length(p/r) - 1.0;
}
float line(vec2 p, vec2 a, vec2 b){ vec2 d = b - a; return length(p - a - d*clamp(dot(p - a, d)/dot(d, d), 0.0, 1.0)); }
void main(){
  float px = max(length(vec2(dFdx(vQ.x), dFdy(vQ.x))), length(vec2(dFdx(vQ.y), dFdy(vQ.y))));       // one pixel, in vQ
  float d; vec3 c;
  if (vKind == 3) {                                                    // leaf: two arcs meeting in points, a midrib
    float w = 0.8*(1.0 - vQ.y*vQ.y); d = abs(vQ.x) - w;
    c = mix(${g(L.colors[0])}, ${g(L.colors[1])}, vTint);
    c *= 1.0 - 0.3*(1.0 - smoothstep(0.05, 0.05 + 2.0*px, abs(vQ.x)));
  } else if (vKind < 3) {
    c = vKind == 2 ? ${g(C.color)} : ${g(R.color)};
    if (vPart == 0) d = abs(vQ.x) - (vQ.y > -0.45 ? 0.85*sqrt(max(1.0 - pow((vQ.y - 0.25)/0.75, 2.0), 0.0)) : mix(0.42, 0.24, smoothstep(-1.0, -0.45, vQ.y)));
    else {                                                             // swept back towards the tip, trailing edge scooped
      float x = vQ.x, front = 0.55 + 0.35*sin(x*2.2) - 1.15*x*x, back = -0.75 + 0.75*sin(x*3.0)*0.6 - 0.05*x;
      d = max(vQ.y - front, back - vQ.y); d = max(d, x - 0.985);
    }
  } else if (vPart == 0) {
    d = min(oval(vQ, vec2(0.0, 0.30), vec2(0.34, 0.24), 0.0)*0.3, oval(vQ, vec2(0.0, -0.25), vec2(0.24, 0.55), 0.0)*0.3);
    vec2 m = vec2(abs(vQ.x), vQ.y);
    d = min(d, line(m, vec2(0.04, 0.5), vec2(0.62, 0.95)) - max(0.035, 0.35*px));                      // antennae
    c = ${g(U.dark)};
  } else {
    float fore = oval(vQ, vec2(0.50, 0.34), vec2(0.60, 0.40), 0.55), hind = oval(vQ, vec2(0.33, -0.40), vec2(0.42, 0.50), 0.35);
    d = min(fore, hind)*0.42;
    float edge = -d, x = vQ.x;                                         // depth in from the outline
    float vein = abs(sin(atan(vQ.y, x + 0.12)*7.0)), veins = 1.0 - smoothstep(0.06, 0.2 + 3.0*px, vein);
    if (vKind == 4) {
      c = mix(${g(U.orange[0])}, ${g(U.orange[1])}, x);
      float border = 1.0 - smoothstep(0.07, 0.10 + px, edge - 0.05*smoothstep(0.6, 1.0, x));
      c = mix(c, ${g(U.dark)}, max(border, veins*0.75));
      vec2 spot = vec2(fract(atan(vQ.y, x)*5.0) - 0.5, (edge - 0.045)*9.0);
      c = mix(c, ${g(U.pale)}, border*(1.0 - smoothstep(0.18, 0.30, length(spot)))*step(0.45, x));
    } else if (vKind == 5) {
      c = mix(${g(U.yellow[0])}, ${g(U.yellow[1])}, x)*(1.0 - 0.12*veins);
      c = mix(c, ${g(U.dark)}, 0.8*smoothstep(0.62, 0.80, x*0.8 + vQ.y*0.35)*(1.0 - smoothstep(0.05, 0.09 + px, edge)));
      c = mix(c, ${g(U.orange[0])}, 0.8*(1.0 - smoothstep(0.05, 0.08 + px, length(vQ - vec2(0.42, 0.40)))));
    } else {
      c = mix(${g(U.blue[0])}, ${g(U.blue[1])}, x)*(1.0 - 0.18*veins);
      c = mix(c, ${g(U.dark)}, 1.0 - smoothstep(0.055, 0.08 + px, edge));
      c = mix(c, ${g(U.pale)}, 1.0 - smoothstep(0.012, 0.03 + px, edge));
    }
  }
  float a = (1.0 - smoothstep(-0.5*px, 0.5*px, d))*vA;
  if (a <= 0.004) discard;
  vec3 n = vKind >= 3 && dot(vNormal, uSunDir) < 0.0 ? -vNormal : vNormal;      // thin things glow through
  o = vec4(applyFog(lit(c, n, vWp), vWp)*a, a);
}`);
  const shapes = quads(shapeRows, 2);

  const LAYERS = [[shapeProg, shapes], [hazeProg, haze], [speckProg, specks], [dustProg, dust]];     // birds lie behind the haze
  return {
    drawTransparent() {
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      for (const [prog, mesh] of LAYERS) { gl.useProgram(prog.p); if (prog === dustProg) gl.uniform1f(prog.u.uShare, kit.quality.motes); mesh.draw(); }
    },
    dispose() { for (const [prog, mesh] of LAYERS) { mesh.dispose(); gl.deleteProgram(prog.p); } },
  };
}
