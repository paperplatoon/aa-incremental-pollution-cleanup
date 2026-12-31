// The HDR scene target and everything after it: resolve → bloom → exposure, tone map, grade, vignette, grain, sRGB.

// Which target formats this GPU can draw to.
export function sceneFormat(gl) {
  const hdr = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float')), packed = !!gl.getExtension('EXT_color_buffer_float');
  const internal = hdr ? gl.RGBA16F : gl.SRGB8_ALPHA8;           // without float targets: 8-bit, clamped at 1, still linear to the shaders
  const offered = f => Array.from(gl.getInternalformatParameter(gl.RENDERBUFFER, f, gl.SAMPLES) || []);
  const pick = wantPacked => (wantPacked && packed ? gl.R11F_G11F_B10F : internal);
  return { hdr, pick, samples: (want, f) => (want > 0 ? Math.max(0, ...offered(f).filter(n => n <= want)) : 0) };
}

export function createPost(kit, look, format) {
  const { gl, quad, glsl } = kit, L = look.post;
  const FULL = 'layout(location=0) in vec2 aPos; out vec2 vUv; void main(){ vUv = aPos*0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }';
  const down = kit.program('bloom down', FULL, `
in vec2 vUv; uniform sampler2D uTex; uniform vec2 uTexel; uniform float uFirst; out vec4 o;
const float T = ${glsl(L.bloom.threshold)}, K = ${glsl(L.bloom.knee)};
vec3 tap(vec2 d){
  vec3 c = min(texture(uTex, vUv + d*uTexel).rgb, vec3(64.0));
  if (uFirst < 0.5) return c;
  float m = max(c.r, max(c.g, c.b)), s = clamp(m - T + K, 0.0, 2.0*K); s = s*s/(4.0*K + 1e-4);
  return c*max(s, m - T)/max(m, 1e-4);
}
void main(){ o = vec4((tap(vec2(0.0))*4.0 + tap(vec2(-1.0)) + tap(vec2(1.0)) + tap(vec2(-1.0,1.0)) + tap(vec2(1.0,-1.0)))/8.0, 1.0); }`);
  const up = kit.program('bloom up', FULL, `
in vec2 vUv; uniform sampler2D uTex; uniform vec2 uTexel; out vec4 o;
vec3 t(float x, float y){ return texture(uTex, vUv + vec2(x, y)*uTexel).rgb; }
void main(){ o = vec4(((t(-1.0,-1.0) + t(1.0,-1.0) + t(-1.0,1.0) + t(1.0,1.0)) + 2.0*(t(-1.0,0.0) + t(1.0,0.0) + t(0.0,-1.0) + t(0.0,1.0)) + 4.0*t(0.0,0.0))/16.0, 1.0); }`);
  const final = kit.program('final image', FULL, `
in vec2 vUv; uniform sampler2D uTex, uBloom; uniform float uExposure, uBloomK, uSat, uGrain; uniform vec3 uLift, uGamma, uGain, uVig; out vec4 o;
vec3 aces(vec3 x){ return clamp(x*(2.51*x + 0.03)/(x*(2.43*x + 0.59) + 0.14), 0.0, 1.0); }
void main(){
  vec3 c = max(texture(uTex, vUv).rgb, 0.0);
  if (uBloomK > 0.0) c += texture(uBloom, vUv).rgb*uBloomK;
  c = aces(c*uExposure);
  c = pow(max(c*uGain + uLift*(1.0 - c), 0.0), 1.0/uGamma);
  c = max(mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, uSat), 0.0);
  c *= 1.0 - uVig.x*smoothstep(uVig.y, uVig.z, length(vUv - 0.5)*1.41421);
  c = mix(c*12.92, 1.055*pow(max(c, 1e-5), vec3(1.0/2.4)) - 0.055, step(0.0031308, c));
  c += (hash21(floor(gl_FragCoord.xy) + 0.5) - 0.5)*uGrain;
  o = vec4(c, 1.0);
}`);

  // w, h: the scene, as rendered; outW, outH: the canvas
  let w = 0, h = 0, outW = 0, outH = 0, internal = 0, samples = 0, levels = 0, owned = [], sceneFbo, resolveFbo, sceneTex, chain = [];
  function target(tw, th) {
    const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, internal, tw, th);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    const fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    owned.push(() => { gl.deleteTexture(tex); gl.deleteFramebuffer(fbo); });
    return { tex, fbo, w: tw, h: th };
  }
  function renderbuffer(fmt, attach) {
    const rb = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
    samples ? gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, fmt, w, h) : gl.renderbufferStorage(gl.RENDERBUFFER, fmt, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, attach, gl.RENDERBUFFER, rb); owned.push(() => gl.deleteRenderbuffer(rb));
  }
  function resize(nw, nh, cw, ch, q) {
    const f = format.pick(q.packed), n = format.samples(q.msaa, f), l = Math.min(q.bloom, L.bloom.levels); outW = cw; outH = ch;
    if (nw === w && nh === h && f === internal && n === samples && l === levels) return;
    w = nw; h = nh; internal = f; samples = n; levels = l; for (const f of owned) f(); owned = []; chain = [];
    const resolved = target(w, h); sceneTex = resolved.tex; resolveFbo = resolved.fbo;
    if (samples) {
      sceneFbo = gl.createFramebuffer(); const f = sceneFbo; owned.push(() => gl.deleteFramebuffer(f));
      gl.bindFramebuffer(gl.FRAMEBUFFER, sceneFbo); renderbuffer(internal, gl.COLOR_ATTACHMENT0);
    } else sceneFbo = resolveFbo;
    renderbuffer(gl.DEPTH24_STENCIL8, gl.DEPTH_STENCIL_ATTACHMENT);          // the stencil is the litter's (src/parts/README.md): 0 when the opaque pass begins
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    for (let k = 0, bw = w, bh = h; k < levels && Math.min(bw, bh) > 8; k++) {
      bw = Math.max(1, bw >> 1); bh = Math.max(1, bh >> 1); chain.push(target(bw, bh));
    }
    if (!ok) throw new Error('scene framebuffer is incomplete');
  }
  function blit(prog, src, dst, sw, sh) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo); gl.viewport(0, 0, dst.w, dst.h);
    gl.useProgram(prog.p); gl.bindTexture(gl.TEXTURE_2D, src); gl.uniform1i(prog.u.uTex, 0); gl.uniform2f(prog.u.uTexel, 1 / sw, 1 / sh);
    quad.draw();
  }
  return {
    resize,
    get sceneFbo() { return sceneFbo; }, get samples() { return samples; }, get width() { return w; }, get height() { return h; },
    finish(outFbo = null) {
      if (samples) {
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, sceneFbo); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, resolveFbo);
        gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      }
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.depthMask(false); gl.activeTexture(gl.TEXTURE0);
      const bloom = L.bloom.on && L.bloom.strength > 0 && chain.length > 0;
      if (bloom) {
        gl.useProgram(down.p);
        for (let k = 0; k < chain.length; k++) {
          const s = k ? chain[k - 1] : { tex: sceneTex, w, h };
          gl.useProgram(down.p); gl.uniform1f(down.u.uFirst, k ? 0 : 1); blit(down, s.tex, chain[k], s.w, s.h);
        }
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
        for (let k = chain.length - 1; k > 0; k--) blit(up, chain[k].tex, chain[k - 1], chain[k].w, chain[k].h);
        gl.disable(gl.BLEND);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, outFbo); gl.viewport(0, 0, outW, outH);
      gl.useProgram(final.p); const u = final.u;
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, bloom ? chain[0].tex : null);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, sceneTex);
      gl.uniform1i(u.uTex, 0); gl.uniform1i(u.uBloom, 1);
      gl.uniform1f(u.uExposure, L.exposure); gl.uniform1f(u.uBloomK, bloom ? L.bloom.strength : 0);
      gl.uniform1f(u.uSat, L.saturation); gl.uniform1f(u.uGrain, L.grain);
      gl.uniform3fv(u.uLift, L.lift); gl.uniform3fv(u.uGamma, L.gamma); gl.uniform3fv(u.uGain, L.gain);
      gl.uniform3f(u.uVig, L.vignette.strength, L.vignette.start, L.vignette.end);
      quad.draw();
      gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE0);
      gl.depthMask(true);
    },
  };
}
