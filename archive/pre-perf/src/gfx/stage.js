// Frame orchestration: owns the camera, the per-frame light and colour mix, the passes, and the fault isolation around parts.
import { getContext, createKit, SHADOW_UNIT, norm3, cross, mix, mix3, scale3, clamp01, mul4, perspective, viewMatrix } from './gl.js';
import { createBoxes } from './boxes.js';
import { createShadow } from './shadow.js';
import { createPost, sceneFormat } from './post.js';

// Drawn in this order. Each is src/parts/<name>.js exporting create<Name>.
export const PARTS = ['sky', 'ground', 'flora', 'props', 'fence', 'trees', 'plants', 'collector', 'litter', 'broom', 'air', 'motes'];

export async function createStage(canvas, { look, layout, quality = 'high', strict = false }) {
  const low = quality === 'low', gl = getContext(canvas);
  const format = sceneFormat(gl, low ? 0 : 4);
  const kit = createKit(gl, { msaa: format.samples });
  kit.boxes = () => createBoxes(kit);
  const post = createPost(kit, look, format, { bloom: !low }), shadow = createShadow(gl, look, layout, low);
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
      baseline('build'); part.api = part.make(ctx); if (!part.api) throw new Error('factory returned nothing');
    } catch (e) { fail(part, 'create', e); }
  }

  // ── a known GL state before every part, so no part can be broken by its neighbour
  function baseline(pass) {
    gl.bindVertexArray(null); gl.useProgram(null);
    gl.disable(gl.CULL_FACE); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.STENCIL_TEST); gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    gl.colorMask(true, true, true, true); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.cullFace(gl.BACK); gl.frontFace(gl.CCW);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    if (pass === 'shadow') { gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(shadow.slopeBias, shadow.constBias); } else gl.disable(gl.POLYGON_OFFSET_FILL);
    if (pass === 'transparent') { gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); }
    else { gl.disable(gl.BLEND); gl.depthMask(true); }
    if (pass === 'shadow') { gl.bindFramebuffer(gl.FRAMEBUFFER, shadow.fbo); gl.viewport(0, 0, shadow.size, shadow.size); }
    else if (pass === 'opaque' || pass === 'transparent') { gl.bindFramebuffer(gl.FRAMEBUFFER, post.sceneFbo); gl.viewport(0, 0, canvas.width, canvas.height); }
    gl.activeTexture(gl.TEXTURE0 + SHADOW_UNIT); gl.bindTexture(gl.TEXTURE_2D, pass === 'opaque' || pass === 'transparent' ? shadow.tex : shadow.blank);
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
    const dpr = low ? 1 : Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(innerWidth * dpr)), h = Math.max(1, Math.round(innerHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    post.resize(w, h);
  }
  // camera: { x, y, z, yaw, pitch, fov? } — radians, fov in vertical degrees
  function render(view, camera, dt, outFbo) {
    const width = canvas.width, height = canvas.height, prog = clamp01(view.prog), C = look.camera;
    const fov = (camera.fov || C.fov) * Math.PI / 180, cp = Math.cos(camera.pitch);
    const eye = [camera.x, camera.y, camera.z], fwd = [Math.cos(camera.yaw) * cp, Math.sin(camera.yaw) * cp, Math.sin(camera.pitch)];
    const right = [Math.sin(camera.yaw), -Math.cos(camera.yaw), 0], camUp = cross(right, fwd);
    perspective(P, fov, width / height, C.near, C.far); viewMatrix(V, eye, right, camUp, fwd); mul4(VP, P, V);
    const sunDir = norm3(look.sun.dir), sunVP = shadow.fit(sunDir);
    const frame = {
      view, VP, V, P, eye, camRight: right, camUp, camFwd: fwd, fov, aspect: width / height, width, height,
      sunDir, sunVP, shadowTex: shadow.tex, sunColor: scale3(pick(look.sun.color, prog), pick(look.sun.intensity, prog)),
      skyAmbient: pick(look.ambient.sky, prog), groundAmbient: pick(look.ambient.ground, prog),
      skyHorizon: pick(look.sky.horizon, prog), skyZenith: pick(look.sky.zenith, prog),
      fogColor: pick(look.sky.horizon, prog), fogDensity: pick(look.fog.density, prog),
      time: view.time, dt, prog, pass: 'update',
    };
    if (strict || glChecks > 0) while (gl.getError()) { /* start clean, so blame lands on the right part */ }
    for (const p of parts) run(p, 'update', 'build', view, dt);
    kit.setFrame(frame, shadow);

    frame.pass = 'shadow'; baseline('shadow'); gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT);
    for (const p of parts) run(p, 'drawShadow', 'shadow', frame);

    frame.pass = 'opaque'; baseline('opaque'); gl.clearColor(...frame.fogColor, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    for (const p of parts) run(p, 'drawOpaque', 'opaque', frame);
    frame.pass = 'transparent';
    for (const p of parts) run(p, 'drawTransparent', 'transparent', frame);

    baseline('post'); post.finish(outFbo);
    if (glChecks > 0) glChecks--;
  }
  resize();
  return { gl, render, resize, failed, info: { quality, hdr: format.hdr, samples: format.samples, shadowSize: shadow.size } };
}
