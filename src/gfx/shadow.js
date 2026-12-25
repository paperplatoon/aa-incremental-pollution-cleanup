// The sun's shadow map: one orthographic depth texture fitted to the clearing plus a margin.
import { cross, dot3, norm3 } from './gl.js';

export function createShadow(gl, look, layout, size) {
  const S = look.shadow;
  const depthTexture = n => {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, n, n);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  };
  const blank = depthTexture(1);         // stands in while the real one is being drawn
  const fbo = gl.createFramebuffer();
  function allocate(n) {
    if (api.size === n) return;
    if (api.tex) gl.deleteTexture(api.tex);
    api.size = n; api.tex = depthTexture(n);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, api.tex, 0);
    gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('shadow map framebuffer is incomplete');
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  const VP = new Float32Array(16);
  const api = {
    tex: null, blank, fbo, size: 0, resize: allocate, VP, texelSize: 1, softness: S.softness, normalBias: S.normalBias, slopeBias: S.slopeBias, constBias: S.constBias,
    fit(sunDir) {                        // sunDir: unit vector towards the sun
      const { W, H } = layout.world, { margin: m, receiverTop, casterTop, bottom } = layout.shadowBounds;
      const L = sunDir, right = norm3(cross([0, 1, 0], L)), up = cross(L, right);       // map axes follow the clearing's axes
      let r0 = 1e9, r1 = -1e9, u0 = 1e9, u1 = -1e9, d0 = 1e9, d1 = -1e9;
      const grow = (p, sides) => {
        if (sides) { const r = dot3(p, right), u = dot3(p, up); r0 = Math.min(r0, r); r1 = Math.max(r1, r); u0 = Math.min(u0, u); u1 = Math.max(u1, u); }
        const d = dot3(p, L); d0 = Math.min(d0, d); d1 = Math.max(d1, d);
      };
      for (const x of [-m, W + m]) for (const y of [-m, H + m]) {
        grow([x, y, 0], true); grow([x, y, receiverTop], true); grow([x, y, bottom], false);
        const k = casterTop / Math.max(0.1, L[2]); grow([x + L[0] * k, y + L[1] * k, casterTop], false);   // whatever stands between here and the sun
      }
      const sr = 2 / (r1 - r0), su = 2 / (u1 - u0), sd = 2 / (d1 - d0);
      for (let i = 0; i < 3; i++) { VP[i * 4] = right[i] * sr; VP[i * 4 + 1] = up[i] * su; VP[i * 4 + 2] = -L[i] * sd; VP[i * 4 + 3] = 0; }
      VP[12] = -(r0 + r1) / (r1 - r0); VP[13] = -(u0 + u1) / (u1 - u0); VP[14] = (d0 + d1) / (d1 - d0); VP[15] = 1;
      api.texelSize = Math.max(r1 - r0, u1 - u0) / api.size;
      return VP;
    },
    dispose() { gl.deleteTexture(api.tex); gl.deleteTexture(blank); gl.deleteFramebuffer(fbo); },
  };
  allocate(size);
  return api;
}
