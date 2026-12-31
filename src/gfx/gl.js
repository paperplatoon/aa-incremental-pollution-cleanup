// WebGL2 plumbing: context, programs, meshes, small maths, and the GLSL every program shares.

// ───────────── Maths (column-major mat4, arrays for vec3) ─────────────
export const norm3 = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const scale3 = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const mix = (a, b, t) => a + (b - a) * t;
export const mix3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
export const clamp01 = x => Math.min(1, Math.max(0, x));
export function mul4(out, a, b) {
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
    out[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return out;
}
export function perspective(out, fovy, aspect, near, far) {
  const f = 1 / Math.tan(fovy / 2); out.fill(0);
  out[0] = f / aspect; out[5] = f; out[10] = (far + near) / (near - far); out[11] = -1; out[14] = 2 * far * near / (near - far);
  return out;
}
export function viewMatrix(out, eye, right, up, fwd) {
  for (let i = 0; i < 3; i++) { out[i * 4] = right[i]; out[i * 4 + 1] = up[i]; out[i * 4 + 2] = -fwd[i]; out[i * 4 + 3] = 0; }
  out[12] = -dot3(right, eye); out[13] = -dot3(up, eye); out[14] = dot3(fwd, eye); out[15] = 1;
  return out;
}

// ───────────── Shared GLSL ─────────────
export const SHADOW_UNIT = 7;            // texture unit reserved for the shadow map; parts use 0–5
export const AIR_UNIT = 6;               // and for the map of the rooms' air, indoors only

// One uniform block, filled once per pass by the stage. Every program built with kit.program can read it.
const FRAME_FIELDS = [                   // vec4-packed so the layout is obvious
  ['mat4', 'uVP'], ['mat4', 'uV'], ['mat4', 'uP'], ['mat4', 'uSunVP'],
  ['vec4', 'uEye4'], ['vec4', 'uRight4'], ['vec4', 'uUp4'], ['vec4', 'uSunDir4'], ['vec4', 'uSunColor4'],
  ['vec4', 'uSkyAmb4'], ['vec4', 'uGroundAmb4'], ['vec4', 'uFog4'], ['vec4', 'uZenith4'], ['vec4', 'uShadow4'], ['vec4', 'uScreen4'],      // uScreen4: width, height, MSAA on, shadow comparisons
];
const FRAME_FLOATS = FRAME_FIELDS.reduce((n, [t]) => n + (t === 'mat4' ? 16 : 4), 0);
const FRAME_GLSL = `layout(std140) uniform Frame {
${FRAME_FIELDS.map(([t, n]) => `  ${t} ${n};`).join('\n')}
};
#define uEye uEye4.xyz
#define uTime uEye4.w
#define uCamRight uRight4.xyz
#define uCamUp uUp4.xyz
#define uProg uRight4.w
#define uSunDir uSunDir4.xyz
#define uSunColor uSunColor4.rgb
#define uSkyAmbient uSkyAmb4.rgb
#define uGroundAmbient uGroundAmb4.rgb
#define uFogColor uFog4.rgb
#define uFogDensity uFog4.w
#define uZenith uZenith4.rgb
#define uResolution uScreen4.xy
#define MSAA (uScreen4.z > 0.5 ? 1 : 0)
`;
const NOISE_GLSL = `
float hash21(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(hash21(i), hash21(i+vec2(1.0,0.0)), f.x), mix(hash21(i+vec2(0.0,1.0)), hash21(i+vec2(1.0,1.0)), f.x), f.y); }
`;
const LIGHT_GLSL = `
uniform mediump sampler2DShadow uShadowMap;
// 1 = in the sun, 0 = in shade. n is the surface normal in world space.
float sunShadow(vec3 wp, vec3 n){
  float slope = 1.0 - max(dot(n, uSunDir), 0.0);
  vec3 p = wp + n*(uShadow4.x*uShadow4.y*(0.5 + slope));                 // texel size in cm * normal bias
  vec3 s = (uSunVP*vec4(p, 1.0)).xyz*0.5 + 0.5;
  vec2 e = min(s.xy, 1.0 - s.xy);
  if (min(e.x, e.y) <= 0.0 || s.z >= 1.0) return 1.0;                    // outside the map everything is lit
  float px = uShadow4.z*uShadow4.w, sum = 0.0;                          // 1/size * softness
  float taps = uScreen4.w;
  if (taps > 8.5) { for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) sum += texture(uShadowMap, vec3(s.xy + vec2(x, y)*px, s.z)); }
  else for (int y = 0; y <= 1; y++) for (int x = 0; x <= 1; x++) sum += texture(uShadowMap, vec3(s.xy + (vec2(x, y)*1.4 - 0.7)*px, s.z));
  return mix(1.0, sum/taps, smoothstep(0.0, 0.04, min(e.x, e.y)));
}
vec3 hemisphere(vec3 n){ return mix(uGroundAmbient, uSkyAmbient, n.z*0.5 + 0.5); }
// The one lighting model: sun diffuse * shadow + hemisphere ambient.
vec3 shade(vec3 albedo, vec3 n, float shadow){ return albedo*(uSunColor*(max(dot(n, uSunDir), 0.0)*shadow) + hemisphere(n)); }
vec3 lit(vec3 albedo, vec3 n, vec3 wp){ return shade(albedo, n, dot(n, uSunDir) > 0.0 ? sunShadow(wp, n) : 0.0); }   // facing away: no need to look
`;
const FOG_GLSL = `float fogAmount(vec3 wp){ return 1.0 - exp(-length(wp - uEye)*uFogDensity); }
vec3 applyFog(vec3 c, vec3 wp){ return mix(c, uFogColor, fogAmount(wp)); }
`;

// Indoors only (createKit's `indoor`): the air differs from room to room. uAirMap covers the world rectangle; r: haze, 0 clear … 1 thick with
// fumes; g: how much of the lamps' light arrives there, about 1. Written by parts/building.js, both stages can read it. These replace the two
// fog functions of LIGHT_GLSL, so every part gets the haze and the dimmer light of a foul room without knowing about it.
const airGlsl = ({ W, H, height, look: A }) => `
uniform mediump sampler2D uAirMap;
vec2 airAt(vec2 p){ return textureLod(uAirMap, p/${glsl([W, H])}, 0.0).rg; }
// Mean haze from the eye to wp, over the part of the way that lies below the ceiling (y: that part's length, cm)
vec2 hazeTo(vec3 wp){
  vec3 a = uEye; if (a.z > ${flt(height)}) a = mix(wp, a, clamp((${flt(height)} - wp.z)/(a.z - wp.z), 0.0, 1.0));
  vec2 d = wp.xy - a.xy;
  float h = 0.5*(airAt(a.xy).r + airAt(wp.xy).r) + airAt(a.xy + d*0.25).r + airAt(a.xy + d*0.5).r + airAt(a.xy + d*0.75).r;
  return vec2(h*0.25, length(wp - a));
}
vec3 roomLight(vec2 p){ vec2 a = airAt(p); return mix(${glsl(A.lightClear)}, ${glsl(A.lightFoul)}, a.r)*a.g; }
`;
const airFogGlsl = ({ look: A }) => `
float fogAmount(vec3 wp){ vec2 h = hazeTo(wp); return 1.0 - exp(-(length(wp - uEye)*uFogDensity + h.x*h.y*${flt(A.density)})); }
vec3 applyHaze(vec3 c, vec3 wp){ return mix(c, ${glsl(A.color)}, fogAmount(wp)); }                         // for what glows by itself
vec3 applyFog(vec3 c, vec3 wp){ return applyHaze(c*roomLight(wp.xy), wp); }
`;

// Bake a look.js value into shader source.
const flt = x => { const s = String(+x); return /[.e]/.test(s) ? s : s + '.0'; };
export const glsl = v => (Array.isArray(v) ? `vec${v.length}(${v.map(flt).join(',')})` : flt(v));

export function getContext(canvas) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('This game needs WebGL2, and the browser did not provide it.');
  return gl;
}

export function createKit(gl, quality, indoor = null) {  // quality: the live values of quality.js; the stage changes them while the game runs. indoor: null, or { W, H, height, look: look.airMap }
  // ── the rooms' air, indoors: one small float texture, clear until parts/building.js fills it
  const AIR = indoor ? airGlsl(indoor) : '', FOG = indoor ? airFogGlsl(indoor) : FOG_GLSL;
  let airTex = null, airW = 0, airH = 0;
  function setAir(w, h, data) {          // data: w × h pairs (haze, light), row 0 at y = 0
    if (!airTex) airTex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + AIR_UNIT); gl.bindTexture(gl.TEXTURE_2D, airTex);
    if (w === airW && h === airH) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RG, gl.FLOAT, data);
    else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, w, h, 0, gl.RG, gl.FLOAT, data); airW = w; airH = h;
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    }
    gl.activeTexture(gl.TEXTURE0);
  }
  if (indoor) setAir(1, 1, new Float32Array([0, 1]));

  // ── programs
  function compile(type, src, name) {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (gl.getShaderParameter(s, gl.COMPILE_STATUS)) return s;
    const log = (gl.getShaderInfoLog(s) || '').trim(), lines = src.split('\n'), at = [...log.matchAll(/ERROR: \d+:(\d+)/g)].map(m => +m[1]);
    const near = [...new Set(at)].slice(0, 3).map(n => lines.slice(Math.max(0, n - 3), n + 2).map((l, i) => {
      const k = Math.max(0, n - 3) + i + 1; return `${k === n ? '>' : ' '} ${k}: ${l}`; }).join('\n')).join('\n  …\n');
    gl.deleteShader(s);
    throw new Error(`${name}: ${type === gl.VERTEX_SHADER ? 'vertex' : 'fragment'} shader does not compile\n${log}\n${near}`);
  }
  // program(name, vs, fs, { extensions }) → { p, u } with u.<uniform> locations. The Frame block, noise, lighting and fog are already included.
  // extensions: GLSL extensions to switch on in both stages, e.g. ['GL_EXT_conservative_depth']. Ask gl.getExtension for one first: a
  // shader that names an extension the browser lacks does not compile.
  function program(name, vs, fs, { extensions = [] } = {}) {
    const head = `#version 300 es\n${extensions.map(e => `#extension ${e} : enable\n`).join('')}precision highp float;\nprecision highp int;\n` + FRAME_GLSL + NOISE_GLSL + AIR;
    const p = gl.createProgram(), a = compile(gl.VERTEX_SHADER, head + vs, name), b = compile(gl.FRAGMENT_SHADER, head + LIGHT_GLSL + FOG + fs, name);
    gl.attachShader(p, a); gl.attachShader(p, b); gl.linkProgram(p);
    gl.deleteShader(a); gl.deleteShader(b);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`${name}: program does not link\n${gl.getProgramInfoLog(p)}`);
    const u = {};
    for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) {
      const key = gl.getActiveUniform(p, i).name; u[key.replace(/\[0\]$/, '')] = gl.getUniformLocation(p, key);
    }
    const block = gl.getUniformBlockIndex(p, 'Frame');
    if (block !== gl.INVALID_INDEX) gl.uniformBlockBinding(p, block, 0);
    if (u.uShadowMap || u.uAirMap) { gl.useProgram(p); if (u.uShadowMap) gl.uniform1i(u.uShadowMap, SHADOW_UNIT); if (u.uAirMap) gl.uniform1i(u.uAirMap, AIR_UNIT); gl.useProgram(null); }
    return { p, u, name };
  }

  // ── geometry
  // mesh({ attributes: [{ loc, size, data | buffer, stride, offset, divisor }], index, mode }) → { vao, draw(instances) }
  // Attribute strides and offsets are in floats. `count` defaults to the first per-vertex attribute's length.
  function buffer(data, usage = gl.STATIC_DRAW, target = gl.ARRAY_BUFFER) {
    const b = gl.createBuffer(); gl.bindVertexArray(null); gl.bindBuffer(target, b); gl.bufferData(target, data, usage); return b;
  }
  function mesh({ attributes, index, mode = gl.TRIANGLES, count }) {
    const vao = gl.createVertexArray(), owned = [];
    for (const a of attributes) if (!a.buffer) owned.push(a.made = buffer(a.data));
    const ib = index && buffer(index, gl.STATIC_DRAW, gl.ELEMENT_ARRAY_BUFFER);
    gl.bindVertexArray(vao);
    for (const a of attributes) {
      gl.bindBuffer(gl.ARRAY_BUFFER, a.buffer || a.made);
      gl.enableVertexAttribArray(a.loc);
      gl.vertexAttribPointer(a.loc, a.size, gl.FLOAT, false, (a.stride || 0) * 4, (a.offset || 0) * 4);
      if (a.divisor) gl.vertexAttribDivisor(a.loc, a.divisor);
      if (count === undefined && !index && !a.divisor && a.data) count = a.data.length / (a.stride || a.size);
    }
    if (ib) { gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); count = index.length; }
    gl.bindVertexArray(null);
    const type = index && (index instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT);
    return {
      vao, count,
      draw(instances) {
        gl.bindVertexArray(vao);
        if (instances === undefined) ib ? gl.drawElements(mode, count, type, 0) : gl.drawArrays(mode, 0, count);
        else if (instances > 0) ib ? gl.drawElementsInstanced(mode, count, type, 0, instances) : gl.drawArraysInstanced(mode, 0, count, instances);
      },
      range(first, n) { gl.bindVertexArray(vao); ib ? gl.drawElements(mode, n, type, first * index.BYTES_PER_ELEMENT) : gl.drawArrays(mode, first, n); },   // part of it, in vertices
      dispose() { gl.deleteVertexArray(vao); for (const b of owned) gl.deleteBuffer(b); if (ib) gl.deleteBuffer(ib); },
    };
  }
  // await kit.breathe() inside an async factory: lets the browser draw and take input if this start-up step has run for a while.
  // A message, not requestAnimationFrame: that would stop in a background tab.
  let since = performance.now();
  const lane = new MessageChannel(), waiting = [];
  lane.port1.onmessage = () => { since = performance.now(); waiting.shift()(); };
  const breathe = () => (performance.now() - since < 12 ? undefined : new Promise(ok => { waiting.push(ok); lane.port2.postMessage(0); }));

  const QUAD = new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]);
  const quad = mesh({ attributes: [{ loc: 0, size: 2, data: QUAD }], mode: gl.TRIANGLE_STRIP });      // -1..1 at location 0

  // settle(): for a part whose shader writes its own depth and has promised that it is never nearer than its polygons (the litter),
  // called before it draws in the opaque pass. A GPU that works in tiles (Apple's) puts off shading opaque surfaces until it knows which
  // of them are seen, and until it has settled that it does not test such a part's pixels against them: all of the part that is behind
  // a wall is shaded in full, then thrown away. One draw across the screen that writes nothing makes it settle what has been drawn so
  // far. No pixel changes, and a GPU that draws at once does next to nothing. Expects and leaves the opaque pass's state.
  let still = null;
  function settle() {
    still ??= program('settle', 'layout(location=0) in vec2 aPos; void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }', 'out vec4 o; void main(){ o = vec4(0.0); }');
    gl.useProgram(still.p); gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.colorMask(false, false, false, false);
    quad.draw();
    gl.colorMask(true, true, true, true); gl.depthMask(true); gl.enable(gl.DEPTH_TEST);
  }

  // ── per-frame uniform block
  const ubo = gl.createBuffer(), uboData = new Float32Array(FRAME_FLOATS);
  gl.bindBuffer(gl.UNIFORM_BUFFER, ubo); gl.bufferData(gl.UNIFORM_BUFFER, uboData.byteLength, gl.DYNAMIC_DRAW);
  function setFrame(f, shadow) {
    let o = 0;
    const put = (v, w) => { uboData.set(v, o); if (w !== undefined) uboData[o + 3] = w; o += w === undefined ? v.length : 4; };
    put(f.VP); put(f.V); put(f.P); put(f.sunVP);
    put(f.eye, f.time); put(f.camRight, f.prog); put(f.camUp, 0); put(f.sunDir, 0); put(f.sunColor, 0);
    put(f.skyAmbient, 0); put(f.groundAmbient, 0); put(f.fogColor, f.fogDensity); put(f.skyZenith, 0);
    put([shadow.texelSize, shadow.normalBias, 1 / shadow.size, shadow.softness]); put([f.width, f.height, quality.msaa > 0 ? 1 : 0, quality.pcf]);
    gl.bindBuffer(gl.UNIFORM_BUFFER, ubo); gl.bufferSubData(gl.UNIFORM_BUFFER, 0, uboData);
  }
  const bindFrame = () => { gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, ubo); if (airTex) { gl.activeTexture(gl.TEXTURE0 + AIR_UNIT); gl.bindTexture(gl.TEXTURE_2D, airTex); gl.activeTexture(gl.TEXTURE0); } };

  return { gl, quality, breathe, program, buffer, mesh, quad, QUAD, settle, setFrame, bindFrame, setAir, glsl, SHADOW_UNIT, norm3, cross, dot3, scale3, mix, mix3, clamp01, mul4 };
}
