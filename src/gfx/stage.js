// Frame orchestration: owns the camera, the per-frame light and colour mix, the passes, and the fault isolation around parts.
import { getContext, createKit, SHADOW_UNIT, norm3, cross, mix, mix3, scale3, clamp01, mul4, perspective, viewMatrix } from './gl.js';
import { createBoxes } from './boxes.js';
import { createShadow } from './shadow.js';
import { createPost, sceneFormat } from './post.js';
import { readFrustum } from './cull.js';
import { MIN_RATIO, MAX_RATIO } from './quality.js';
import { building } from '../building.js';

// Built, updated and drawn (shadows, transparent things) in this order. Each is src/parts/<name>.js exporting create<Name>.
const OUTDOOR = ['sky', 'ground', 'flora', 'props', 'fence', 'trees', 'plants', 'collector', 'litter', 'waterlife', 'broom', 'wildlife', 'helpers', 'landmarks', 'air', 'fx', 'motes'];
// Opaque things: the ground after everything that stands on it and the sky last of all, so that hidden pixels are not shaded.
// The rest keeps the order of PARTS: where two surfaces lie at exactly the same depth, the later one shows. (The ground draws with
// LESS, so it still loses such ties.) Litter needs the ground in place, because its contact shadows are blended onto it.
const OUTDOOR_OPAQUE = ['flora', 'props', 'fence', 'trees', 'plants', 'collector', 'landmarks', 'ground', 'litter', 'broom', 'sky'];
// Indoors (building.js says so) one part draws the floor, walls, ceiling, pots and the air; nothing of the clearing is built.
// The pulse, the gust and the black hole belong to the pyramid (the grid plans) alone, and so does the vista: the world outside its windows, drawn last like the sky.
export const PARTS = building ? ['building', 'collector', 'litter', 'broom', 'fx', ...(building.kind === 'grid' ? ['pulse', 'gust', 'hole', 'vista'] : [])] : OUTDOOR;
const OPAQUE = building ? ['collector', 'building', 'litter', 'broom', ...(building.kind === 'grid' ? ['gust'] : [])] : OUTDOOR_OPAQUE;

export async function createStage(canvas, { look, layout, quality, strict = false, timing = false }) {      // quality: a row of quality.js; timing: measure GPU time now and then
  const gl = getContext(canvas), format = sceneFormat(gl);
  const kit = createKit(gl, { ...quality }, building && { ...layout.world, height: building.height, look: look.airMap });
  kit.boxes = () => createBoxes(kit);
  const post = createPost(kit, look, format), shadow = createShadow(gl, look, layout, kit.quality.shadow);
  const ctx = Object.freeze({ gl, look, layout, kit });

  // ── parts. Loaded one by one so that a half-saved file only takes itself out.
  const failed = {};                     // part name → message
  const parts = [];
  function fail(part, where, err) {
    if (failed[part.name]) return;
    failed[part.name] = `${where}: ${err && err.message || err}`; part.dead = true;
    console.error(`[part ${part.name}] ${where} failed, skipped for this session:`, err && err.stack || err);
  }
  const loaded = await Promise.all(PARTS.map(async name => {
    const part = { name, dead: false, api: null };
    try { part.make = (await import(`../parts/${name}.js`))[`create${name[0].toUpperCase()}${name.slice(1)}`]; } catch (e) { fail(part, 'import', e); }
    return part;
  }));
  for (const part of loaded) {
    parts.push(part);
    if (part.dead) continue;
    try {
      if (typeof part.make !== 'function') throw new Error(`does not export create${part.name[0].toUpperCase()}${part.name.slice(1)}`);
      baseline('build'); part.api = await part.make(ctx); if (!part.api) throw new Error('factory returned nothing');
    } catch (e) { fail(part, 'create', e); }
    await kit.breathe();
  }
  const opaque = [...OPAQUE.map(n => parts.find(p => p.name === n)), ...parts.filter(p => !OPAQUE.includes(p.name))];

  // ── a known GL state before every part, so no part can be broken by its neighbour
  function baseline(pass) {
    const scene = pass === 'opaque' || pass === 'floor' || pass === 'transparent';
    gl.bindVertexArray(null); gl.useProgram(null);
    gl.disable(gl.CULL_FACE); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.STENCIL_TEST); gl.stencilMask(0xff); gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    gl.colorMask(true, true, true, true); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.cullFace(gl.BACK); gl.frontFace(gl.CCW);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    if (pass === 'shadow') { gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(shadow.slopeBias, shadow.constBias); } else gl.disable(gl.POLYGON_OFFSET_FILL);
    if (pass === 'transparent') { gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); }
    else { gl.disable(gl.BLEND); gl.depthMask(true); }
    if (pass === 'floor') { gl.enable(gl.STENCIL_TEST); gl.stencilFunc(gl.ALWAYS, 0, 0xff); gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE); }      // a floor takes the litter's mark off the samples it shows in
    if (pass === 'shadow') { gl.bindFramebuffer(gl.FRAMEBUFFER, shadow.fbo); gl.viewport(0, 0, shadow.size, shadow.size); }
    else if (scene) { gl.bindFramebuffer(gl.FRAMEBUFFER, post.sceneFbo); gl.viewport(0, 0, post.width, post.height); }
    gl.activeTexture(gl.TEXTURE0 + SHADOW_UNIT); gl.bindTexture(gl.TEXTURE_2D, scene ? shadow.tex : shadow.blank);
    gl.activeTexture(gl.TEXTURE0);
    kit.bindFrame();
  }
  let glChecks = 2;                      // gl.getError stalls the GPU: every frame in pose mode, only the first two in play
  function run(part, method, pass, ...args) {
    if (part.dead || !part.api[method]) return;
    try {
      baseline(pass); part.api[method](...args);
      if (strict || glChecks > 0) {
        const e = gl.getError();
        if (e) { const n = ['INVALID_ENUM', 'INVALID_VALUE', 'INVALID_OPERATION', 'INVALID_FRAMEBUFFER_OPERATION', 'OUT_OF_MEMORY'][e - 1280] || e; throw new Error(`GL ${n}`); }
      }
    } catch (e) { fail(part, method, e); }
  }

  // ── frame
  const P = new Float32Array(16), V = new Float32Array(16), VP = new Float32Array(16);
  const pick = (pair, t) => (Array.isArray(pair.polluted) ? mix3(pair.polluted, pair.restored, t) : mix(pair.polluted, pair.restored, t));
  function resize() {
    const Q = kit.quality, dpr = Math.min(MAX_RATIO, window.devicePixelRatio || 1), k = Math.min(1, Math.max(Q.scale, MIN_RATIO / dpr));
    const w = Math.max(1, Math.round(innerWidth * dpr)), h = Math.max(1, Math.round(innerHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    shadow.resize(Q.shadow);
    post.resize(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k)), w, h, Q); Q.msaa = post.samples;      // the GPU may offer fewer
  }
  function setQuality(q) { Object.assign(kit.quality, q); resize(); }

  // ── GPU time of a frame, where the browser can tell: one query at a time, the median of the last five
  const timer = timing && gl.getExtension('EXT_disjoint_timer_query_webgl2'), spent = [];
  let query = null, open = false, wait = 0;
  function beginTiming() {
    if (query && gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) { spent.push(gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6); if (spent.length > 5) spent.shift(); gl.deleteQuery(query); query = null; wait = 6; }
    if (!query && --wait <= 0) { query = gl.createQuery(); gl.beginQuery(timer.TIME_ELAPSED_EXT, query); open = true; }
  }
  const camFrustum = new Float32Array(20), sunFrustum = new Float32Array(20);
  // camera: { x, y, z, yaw, pitch, fov? } — radians, fov in vertical degrees
  function render(view, camera, dt, outFbo) {
    const width = post.width, height = post.height, prog = clamp01(view.prog), C = look.camera;
    const fov = (camera.fov || C.fov) * Math.PI / 180, cp = Math.cos(camera.pitch);
    const eye = [camera.x, camera.y, camera.z], fwd = [Math.cos(camera.yaw) * cp, Math.sin(camera.yaw) * cp, Math.sin(camera.pitch)];
    let right = [Math.sin(camera.yaw), -Math.cos(camera.yaw), 0], camUp = cross(right, fwd);
    if (camera.roll) { const cr = Math.cos(camera.roll), sr = Math.sin(camera.roll), r0 = right, u0 = camUp; right = r0.map((v, i) => v*cr - u0[i]*sr); camUp = u0.map((v, i) => v*cr + r0[i]*sr); }
    perspective(P, fov, canvas.width / canvas.height, C.near, C.far); viewMatrix(V, eye, right, camUp, fwd); mul4(VP, P, V);
    const sunDir = norm3(look.sun.dir), sunVP = shadow.fit(sunDir);
    const frame = {
      view, VP, V, P, eye, camRight: right, camUp, camFwd: fwd, fov, aspect: canvas.width / canvas.height, width, height, frustum: null,
      sunDir, sunVP, shadowTex: shadow.tex, sunColor: scale3(pick(look.sun.color, prog), pick(look.sun.intensity, prog)),
      skyAmbient: pick(look.ambient.sky, prog), groundAmbient: pick(look.ambient.ground, prog),
      skyHorizon: pick(look.sky.horizon, prog), skyZenith: pick(look.sky.zenith, prog),
      fogColor: pick(look.sky.horizon, prog), fogDensity: pick(look.fog.density, prog),
      time: view.time, dt, prog, pass: 'update',
    };
    readFrustum(camFrustum, VP); readFrustum(sunFrustum, sunVP);
    if (timer) beginTiming();
    if (strict || glChecks > 0) while (gl.getError()) { /* start clean, so blame lands on the right part */ }
    for (const p of parts) run(p, 'update', 'build', view, dt, frame);
    kit.setFrame(frame, shadow);

    frame.pass = 'shadow'; frame.frustum = sunFrustum; baseline('shadow'); gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT);
    for (const p of parts) run(p, 'drawShadow', 'shadow', frame);

    frame.pass = 'opaque'; frame.frustum = camFrustum; baseline('opaque'); gl.clearColor(...frame.fogColor, 1); gl.clearStencil(0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    // The litter, then the floor it lies on, then what the litter leaves on that floor: src/parts/README.md says why
    let floored = false;
    for (const p of opaque) {
      run(p, 'drawOpaque', 'opaque', frame);
      if (p.name === 'litter') { for (const q of parts) run(q, 'drawFloor', 'floor', frame); floored = true; run(p, 'drawOnFloor', 'opaque', frame); }
    }
    if (!floored) for (const q of parts) run(q, 'drawFloor', 'floor', frame);
    frame.pass = 'transparent';
    for (const p of parts) run(p, 'drawTransparent', 'transparent', frame);

    baseline('post'); post.finish(outFbo);
    if (open) { gl.endQuery(timer.TIME_ELAPSED_EXT); open = false; }
    if (glChecks > 0) glChecks--;
  }
  resize();
  return { gl, render, resize, setQuality, failed, parts, quality: kit.quality, info: { hdr: format.hdr },
    get gpuMs() { return spent.length ? spent.slice().sort((a, b) => a - b)[spent.length >> 1] : null; },      // null: not measured
    clearTiming() { spent.length = 0; } };
}
