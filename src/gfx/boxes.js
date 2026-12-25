// The grey-box brush: a batch of oriented boxes, lit, fogged and shadow-casting, drawn in one instanced call.
// Colours are linear (straight from look.js). `glow` boxes ignore light and fog; `alpha` only matters in the transparent pass.
const CUBE = [];
for (const [n, u, v] of [[[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], [[0, 1, 0], [0, 0, 1], [1, 0, 0]],
  [[0, -1, 0], [1, 0, 0], [0, 0, 1]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [0, 1, 0], [1, 0, 0]]])
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]])
    CUBE.push((n[0] + u[0] * a + v[0] * b) / 2, (n[1] + u[1] * a + v[1] * b) / 2, (n[2] + u[2] * a + v[2] * b) / 2, n[0], n[1], n[2]);
const FLOATS = 17, AZ = [0, 0, 1];

const XFORM = `
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aN;
layout(location=2) in vec3 aX; layout(location=3) in vec3 aY; layout(location=4) in vec3 aZ; layout(location=5) in vec3 aC;
layout(location=6) in vec4 aColor; layout(location=7) in float aGlow;
vec3 place(){ return aC + aX*aPos.x + aY*aPos.y + aZ*aPos.z; }`;
let shared = null;                       // one pair of programs per kit, however many batches

export function createBoxes(kit) {
  const { gl, norm3, cross } = kit;
  if (!shared || shared.kit !== kit) shared = {
    kit,
    color: kit.program('boxes', XFORM + `
out vec3 vN; out vec3 vW; flat out vec4 vColor; flat out float vGlow;
void main(){
  vW = place(); vColor = aColor; vGlow = aGlow;
  vN = normalize(aX)*aN.x + normalize(aY)*aN.y + normalize(aZ)*aN.z;
  gl_Position = uVP*vec4(vW, 1.0);
}`, `
in vec3 vN; in vec3 vW; flat in vec4 vColor; flat in float vGlow; out vec4 o;
void main(){
  vec3 c = vGlow > 0.5 ? vColor.rgb : applyFog(lit(vColor.rgb, normalize(vN), vW), vW);
  o = vec4(c, vColor.a);
}`),
    depth: kit.program('boxes shadow', XFORM + 'void main(){ gl_Position = uSunVP*vec4(place(), 1.0); }', 'void main(){}'),
  };
  let data = new Float32Array(FLOATS * 16), count = 0, dirty = true, room = 0;
  const vb = gl.createBuffer(), at = (loc, size, offset) => ({ loc, size, buffer: vb, stride: FLOATS, offset, divisor: 1 });
  const cube = new Float32Array(CUBE), cubeBuf = kit.buffer(cube);
  const mesh = kit.mesh({ count: 36, attributes: [
    { loc: 0, size: 3, buffer: cubeBuf, stride: 6, offset: 0 }, { loc: 1, size: 3, buffer: cubeBuf, stride: 6, offset: 3 },
    at(2, 3, 0), at(3, 3, 3), at(4, 3, 6), at(5, 3, 9), at(6, 4, 12), at(7, 1, 16)] });
  function flush() {
    if (!dirty) return; dirty = false;
    gl.bindBuffer(gl.ARRAY_BUFFER, vb);
    if (room < data.length) { gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW); room = data.length; }
    else gl.bufferSubData(gl.ARRAY_BUFFER, 0, data.subarray(0, count * FLOATS));
  }
  const api = {
    clear() { count = 0; dirty = true; return api; },
    // centre, three unit axes, full sizes along them, linear rgb
    box(c, ex, ey, ez, sx, sy, sz, rgb, { glow = false, alpha = 1 } = {}) {
      if ((count + 1) * FLOATS > data.length) { const d = new Float32Array(data.length * 2); d.set(data); data = d; }
      const o = count++ * FLOATS; dirty = true;
      for (let i = 0; i < 3; i++) { data[o + i] = ex[i] * sx; data[o + 3 + i] = ey[i] * sy; data[o + 6 + i] = ez[i] * sz; data[o + 9 + i] = c[i]; data[o + 12 + i] = rgb[i]; }
      data[o + 15] = alpha; data[o + 16] = glow ? 1 : 0;
      return api;
    },
    turned(x, y, z, rot, sx, sy, sz, rgb, opt) {       // turned about the vertical
      const c = Math.cos(rot), s = Math.sin(rot); return api.box([x, y, z], [c, s, 0], [-s, c, 0], AZ, sx, sy, sz, rgb, opt);
    },
    upright(x, y, z, sx, sy, sz, rgb, opt) { return api.turned(x, y, z, 0, sx, sy, sz, rgb, opt); },
    rod(a, b, thick, rgb, opt) {
      const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], ex = norm3(d), ey = norm3(cross(AZ, ex));
      return api.box([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], ex, ey, cross(ex, ey), Math.hypot(...d), thick, thick, rgb, opt);
    },
    draw() { flush(); gl.useProgram(shared.color.p); mesh.draw(count); },
    drawShadow() { flush(); gl.useProgram(shared.depth.p); mesh.draw(count); },
    dispose() { mesh.dispose(); gl.deleteBuffer(vb); gl.deleteBuffer(cubeBuf); },
  };
  return api;
}
