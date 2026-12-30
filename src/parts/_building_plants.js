// The office's planters and what grows in them. One planter mesh and two kinds of plant, each drawn instanced; growth, sway and the bend
// away from the walls happen in the vertex shader. Used by building.js only.
// Two ways to use it: with the floor plan's fixed pots, on the floor (the office), or, given `slots`, with that many smaller pots on the
// pyramid's plant shelves, placed from view.building.pots and standing at its `z`. In the office an unplanted one is an empty pot with soil; on a
// shelf there is no pot until there is a plant in it.
const TAU = Math.PI * 2;

export const ON_SHELF = {
  rim: 25.6, height: 22,                   // cm, over the whole pot; the shelf is 26 deep, so any wider would stand in the wall or out over its edge
  spread: 0.42,                            // width of a plant against the office's; its height is whatever fits under the screen
  headroom: 4.5,                           // cm between the tallest a plant can get and the bottom of the screen's face
  wallGap: 2, wallSoft: 4,                 // as ART.plant's, for these smaller plants
};

// ART.pot, ART.plant → { update(pots) → true when a pot came, went or moved, drawShadow(), drawOpaque(), dispose() }
export function createPlants({ gl, look, layout, kit }, B, A, slots = 0) {
  const g = kit.glsl, C = look.office, P = A.pot, L = A.plant, { norm3, cross, clamp01 } = kit;

  // ── planter: a turned profile [radius, height], outside from the floor up, over the rim and down to the soil
  const prof = [[P.foot - 1.5, 0], [P.foot, 1], [P.foot + 0.5, 3], [P.belly, P.height * 0.55], [P.rim - 1.2, P.height - 5], [P.rim, P.height - 4], [P.rim, P.height - 0.8], [P.rim - 0.8, P.height], [P.rim - 1.8, P.height], [P.rim - 2.4, P.height - 0.8], [P.rim - 2.6, P.soil]];
  const pv = [], pi = [], N = P.sides, ring = (r, z, nr, nz, mat) => { const o = pv.length / 7; for (let i = 0; i < N; i++) { const a = i / N * TAU, c = Math.cos(a), s = Math.sin(a); pv.push(c * r, s * r, z, c * nr, s * nr, nz, mat); } return o; };
  const join = (a, b) => { for (let i = 0; i < N; i++) { const j = (i + 1) % N; pi.push(a + i, a + j, b + j, a + i, b + j, b + i); } };
  for (let k = 0; k + 1 < prof.length; k++) { const [r0, z0] = prof[k], [r1, z1] = prof[k + 1], l = Math.hypot(r1 - r0, z1 - z0) || 1, nr = (z1 - z0) / l, nz = (r0 - r1) / l; join(ring(r0, z0, nr, nz, 0), ring(r1, z1, nr, nz, 0)); }
  { const o = ring(P.rim - 2.5, P.soil, 0, 1, 1), c = pv.length / 7; pv.push(0, 0, P.soil + 1.2, 0, 0, 1, 1); for (let i = 0; i < N; i++) pi.push(c, o + i, o + (i + 1) % N); }

  // ── plants, full grown, height 1 = L.height. Vertex: place 3, normal 3, root 3 (where the leaf leaves its stem), birth, u along, v across
  const rnd = layout.rng(L.seed);
  function plant(kind) {
    const v = [], ix = [], base = [], S = 12;      // base: per vertex, where its leaf's blade begins
    let from = [0, 0, 0]; const put = (p, n, root, birth, u, w) => { base.push(...from); v.push(...p, ...n, ...root, birth, u, w); return v.length / S - 1; };
    const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
    function stalk(path, r0, r1, birth, root) {        // a tapering tube; u = -1 marks stems
      const n = 5, rows = path.map((p, i) => { const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)], t = norm3([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), x = norm3(cross(t, Math.abs(t[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1])), y = cross(t, x), r = r0 + (r1 - r0) * i / (path.length - 1);
        return Array.from({ length: n }, (_, j) => { const c = Math.cos(j / n * TAU), s = Math.sin(j / n * TAU), d = [0, 1, 2].map(k => x[k] * c + y[k] * s); return put(add(p, d, r), d, root || p, birth, -1, 0); }); });
      for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j < n; j++) { const k = (j + 1) % n; ix.push(rows[i][j], rows[i][k], rows[i + 1][k], rows[i][j], rows[i + 1][k], rows[i + 1][j]); }
    }
    // A leaf from `at`, pointing along yaw, rising `up` (rad) and drooping along its length. shape(s) → half width at s = 0…1, share of the greatest.
    function leaf(at, root, yaw, up, length, width, droop, birth, shape) {
      const nu = 7, h = [Math.cos(yaw), Math.sin(yaw)], side = [-h[1], h[0], 0]; let p = at, e = up; const rows = []; from = at;
      for (let i = 0; i <= nu; i++) {
        const s = i / nu, d = [h[0] * Math.cos(e), h[1] * Math.cos(e), Math.sin(e)], up3 = cross(d, side).map(x => x), n = up3[2] < 0 ? up3.map(x => -x) : up3, w = width * shape(s);
        rows.push([-1, 0, 1].map(q => put(add(add(p, side, q * w), n, q ? w * 0.28 : 0), norm3(add(n, side, -q * 0.35)), root, birth, s, q)));       // folded a little along the midrib
        p = add(p, d, length / nu); e -= droop / nu;
      }
      for (let i = 0; i < nu; i++) for (let q = 0; q < 2; q++) ix.push(rows[i][q], rows[i][q + 1], rows[i + 1][q + 1], rows[i][q], rows[i + 1][q + 1], rows[i + 1][q]);
    }
    const oval = s => Math.pow(Math.sin(Math.PI * Math.min(1, 0.03 + 0.97 * Math.pow(s, 0.8))), 0.75), heart = s => (s < 0.22 ? 0.55 + 0.45 * Math.sin(s / 0.22 * Math.PI / 2) : Math.pow(Math.cos((s - 0.22) / 0.78 * Math.PI / 2), 0.8));
    if (kind === 0) {                      // rubber plant: upright stems with glossy oval leaves all the way up
      const K = L.upright; for (let k = 0; k < K.stems; k++) {
        const a = k / K.stems * TAU + 0.5, tall = 0.86 - 0.17 * k, path = Array.from({ length: 7 }, (_, i) => { const s = i / 6; return [Math.cos(a) * (0.03 + 0.09 * s), Math.sin(a) * (0.03 + 0.09 * s), s * tall]; });
        stalk(path, 0.011, 0.006, 0);
        for (let i = 0; i < K.leaves; i++) { const s = 0.2 + 0.8 * i / (K.leaves - 1), j = Math.min(5, Math.floor(s * 6)), f = s * 6 - j, at = path[j].map((e, q) => e + (path[j + 1][q] - e) * f);
          leaf(at, at, a + i * 2.4 + rnd() * 0.5, 0.35 + 0.75 * s ** 3 + rnd() * 0.2, K.length * (1.1 - 0.35 * s) * (0.85 + 0.3 * rnd()), K.width * (1.05 - 0.3 * s), 0.9 - 0.4 * s, i >= K.leaves - 2 ? 0 : 0.55 * rnd(), oval); }
      }
    } else {                               // philodendron: long stalks from the soil, each with one large heart-shaped leaf
      const K = L.arching; for (let k = 0; k < K.stalks; k++) {
        const f = k / (K.stalks - 1), a = k * 2.4 + rnd() * 0.4, tall = 0.88 - 0.62 * f + 0.06 * rnd(), out = 0.09 + 0.17 * f + 0.05 * rnd(), birth = k < 4 ? 0 : 0.6 * f, foot = [Math.cos(a) * 0.03, Math.sin(a) * 0.03, 0];
        const path = Array.from({ length: 6 }, (_, i) => { const s = i / 5, r = 0.03 + out * s ** 1.7; return [Math.cos(a) * r, Math.sin(a) * r, tall * s]; }), end = path[5];
        stalk(path, 0.008, 0.005, birth, foot);
        leaf(end, foot, a + (rnd() - 0.5) * 0.5, 0.35 - 0.25 * f, K.length * (0.8 + 0.35 * rnd()), K.width * (0.85 + 0.3 * rnd()), 1.15, birth, heart);
      }
    }
    return { v: new Float32Array(v), ix: new Uint16Array(ix), base: new Float32Array(base) };
  }

  // On a shelf everything is squeezed: pots by `fit` across and up, plants by `grow`, which leaves room for the tallest at any age
  const E = ON_SHELF, fit = slots ? [E.rim / 2 / P.rim, E.height / P.height] : [1, 1], shapes = [plant(0), plant(1)]; let grow = [1, 1];
  if (slots) {
    let most = 0; for (const { v, base } of shapes) for (let G = 0; G <= 1.001; G += 0.1) for (let i = 0, k = 2; k < v.length; i += 3, k += 12) {        // the same sum as pose() does
      const birth = v[k + 7], t = clamp01((G - birth) / 0.25), open = birth <= 0 ? 1 : t * t * (3 - 2 * t), size = (L.sprout / L.height + (1 - L.sprout / L.height) * (1 - (1 - G) ** 2)) * L.vary[1];
      most = Math.max(most, size * L.height * (v[k + 6] + (v[k] - v[k + 6]) * open + (v[k + 8] >= 0 ? (v[k] - base[i + 2]) * open * L.youngLeaf * (1 - G) : 0)));
    }
    grow = [E.spread, (B.fit.screen.z - B.fit.screen.h / 2 - E.headroom - B.fit.shelf.z - P.soil * fit[1]) / most];
  }

  // ── instances: x, y, growth, seed | the room it stands in x0 y0 x1 y1. Two kinds, by the pot's number.
  const n = slots || B.pots.length, data = new Float32Array(n * 8), kinds = [[], []]; for (let i = 0; i < n; i++) kinds[i % 2].push(i);
  const order = [...kinds[0], ...kinds[1]], first = kinds[0].length;
  if (slots) for (let k = 0; k < n; k++) data[k * 8 + 2] = -1;
  else order.forEach((i, k) => { const q = B.pots[i], Z = B.zones[q.zone]; data.set([q.x, q.y, -1, 0, Z.x0, Z.y0, Z.x1, Z.y1], k * 8); });
  const inst = kit.buffer(data, gl.DYNAMIC_DRAW), at = (skip = 0) => [{ loc: 4, size: 4, buffer: inst, stride: 8, offset: skip * 8, divisor: 1 }, { loc: 5, size: 4, buffer: inst, stride: 8, offset: skip * 8 + 4, divisor: 1 }];
  const potMesh = kit.mesh({ attributes: [{ loc: 0, size: 3, data: new Float32Array(pv), stride: 7 }, ...[1, 2].map(k => ({ loc: k, size: k === 1 ? 3 : 1, data: new Float32Array(pv), stride: 7, offset: k === 1 ? 3 : 6 })), ...at()], index: new Uint16Array(pi) });
  const green = [0, 1].map(k => { const { v, ix, base } = shapes[k], b = kit.buffer(v); return { b, mesh: kit.mesh({ attributes: [[0, 3, 0], [1, 3, 3], [2, 3, 6], [3, 3, 9]].map(([loc, size, offset]) => ({ loc, size, buffer: b, stride: 12, offset })).concat(at(k ? first : 0), slots ? [{ loc: 6, size: 3, data: base }] : []), index: ix }), n: k ? n - first : first }; });

  // Pots: from the mesh to the world, for normals too; height above what they stand on, as in the office, for the shading
  const STAND = slots ? 'uniform float uStand;\n' : '', potAt = slots ? `vec3(iA.xy, uStand) + aPos*${g([fit[0], fit[0], fit[1]])}` : 'vec3(iA.xy, 0.0) + aPos', shown = p => (slots ? `iA.z < 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : ${p}` : p), potN = slots ? `aN/${g([fit[0], fit[0], fit[1]])}` : 'aN';
  const potZ = slots ? `((vW.z - uStand)/${g(fit[1])})` : 'vW.z', leafZ = slots ? `(${g(P.soil)} + (vW.z - uStand - ${g(P.soil * fit[1])})/${g(grow[1])})` : 'vW.z', gap = slots ? E.wallGap : L.wallGap, soft = slots ? E.wallSoft : L.wallSoft;
  const POT_V = STAND + 'layout(location=0) in vec3 aPos; layout(location=1) in vec3 aN; layout(location=2) in float aM; layout(location=4) in vec4 iA; layout(location=5) in vec4 iB;\n';
  const LEAF_V = STAND + `layout(location=0) in vec3 aPos; layout(location=1) in vec3 aN; layout(location=2) in vec3 aRoot; layout(location=3) in vec3 aL; layout(location=4) in vec4 iA; layout(location=5) in vec4 iB;
${slots ? 'layout(location=6) in vec3 aBase;\n' : ''}void pose(out vec3 p, out vec3 n){
  float G = clamp(iA.z, 0.0, 1.0), s = iA.w, size = mix(${g(L.sprout / L.height)}, 1.0, 1.0 - (1.0 - G)*(1.0 - G))*mix(${g(L.vary[0])}, ${g(L.vary[1])}, fract(s*7.3));
  float open = aL.x <= 0.0 ? 1.0 : smoothstep(aL.x, aL.x + 0.25, G);
  vec3 q = aRoot + (aPos - aRoot)*open; if (aL.y >= 0.0) q += (aPos - ${slots ? 'aBase' : 'aRoot'})*open*${g(L.youngLeaf)}*(1.0 - G);        // young leaves are large for their plant. aBase: they grow from the end of their stalk (the office grows them from the plant's foot, which parts the arching kind's from their stalks)
  float a = s*6.2832*3.0, c = cos(a), d = sin(a);
  q.xy = mat2(c, d, -d, c)*q.xy; n = vec3(mat2(c, d, -d, c)*aN.xy, aN.z);
  q *= size*${g(L.height)};
  float bend = q.z*q.z*${g(1 / L.height / L.height)};
  q.xy += (vec2(sin(uTime*${g(L.swayRate)} + s*40.0), cos(uTime*${g(L.swayRate * 0.83)} + s*70.0))*bend + vec2(sin(uTime*1.7 + aL.x*30.0 + s*9.0))*0.35*max(aL.y, 0.0)*bend)*${g(L.sway)};
  ${slots ? `p = vec3(iA.xy, uStand + ${g(P.soil * fit[1])}) + q*${g([grow[0], grow[0], grow[1]])}; n /= ${g([grow[0], grow[0], grow[1]])};` : `p = vec3(iA.xy, ${g(P.soil)}) + q;`}
  // leaves lie along a wall instead of going through it
  vec2 lo = iB.xy + ${g(gap)} - p.xy, hi = p.xy - iB.zw + ${g(gap)}; float k = ${g(soft)};
  p.xy += (lo + sqrt(lo*lo + k*k))*0.5 - (hi + sqrt(hi*hi + k*k))*0.5;
}
`;
  const pot = kit.program('office planters', POT_V + `out vec3 vN; out vec3 vW; out float vM; out vec2 vA; flat out float vS;
void main(){ vA = aPos.xy; vN = ${potN}; vM = aM; vS = iA.w; vW = ${potAt}; gl_Position = ${shown('uVP*vec4(vW, 1.0)')}; }`, STAND + `
in vec3 vN; in vec3 vW; in float vM; in vec2 vA; flat in float vS; out vec4 o;
void main(){
  vec3 n = normalize(vN), v = normalize(uEye - vW), c;
  float gloss = 1.0; int k = int(fract(vS*2.7 + 0.1)*4.0);
  if (vM > 0.5) { c = ${g(C.soil)}*(0.6 + 0.8*vnoise(vW.xy*1.3)); gloss = 0.0; n = normalize(n + 0.5*vec3(vnoise(vW.xy*1.1) - 0.5, vnoise(vW.yx*1.1 + 9.0) - 0.5, 0.0)); }
  else { c = k == 0 ? ${g(C.pots[0])} : k == 1 ? ${g(C.pots[1])} : k == 2 ? ${g(C.pots[2])} : ${g(C.pots[3])};
    c *= 0.9 + 0.2*vnoise(vec2(atan(vA.y, vA.x)*4.0, vW.z*0.35) + vS*50.0); c *= mix(1.0, 0.72, smoothstep(4.0, 0.0, ${potZ})); }
  float sh = dot(n, uSunDir) > 0.0 ? sunShadow(vW, n) : 0.0;
  vec3 col = shade(c, n, sh)*(1.0 - 0.35*smoothstep(12.0, 0.0, ${potZ}));
  vec3 r = reflect(-v, n); float f = 0.05 + 0.6*pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 5.0);
  col += gloss*(f*mix(uGroundAmbient*0.5, uZenith, smoothstep(-0.1, 0.8, r.z)) + uSunColor*sh*${g(P.spec)}*pow(max(dot(r, uSunDir), 0.0), ${g(P.power)}));
  o = vec4(applyFog(col, vW), 1.0);
}`);
  const leaf = kit.program('office plants', LEAF_V + `out vec3 vN; out vec3 vW; out vec3 vL; flat out float vS;
void main(){ vec3 p; pose(p, vN); vW = p; vL = aL; vS = iA.w; gl_Position = iA.z < 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : uVP*vec4(p, 1.0); }`, STAND + `
in vec3 vN; in vec3 vW; in vec3 vL; flat in float vS; out vec4 o;
void main(){
  vec3 n = normalize(vN), v = normalize(uEye - vW); bool back = dot(n, v) < 0.0; if (back) n = -n;
  vec3 c = ${g(C.stem)}; float gloss = 0.1, thin = 0.0;
  if (vL.y > -0.5) {
    c = mix(${g(C.leaf[0])}, ${g(C.leaf[1])}, clamp(0.6*fract(vS*5.1) + 0.5*(fract(vL.x*17.3 + 0.31) - 0.3), 0.0, 1.0));
    float across = abs(vL.z), fw = fwidth(vL.z) + 1e-3, rib = 1.0 - smoothstep(0.03, 0.06 + fw, across), side = abs(fract(vL.y*7.0 - across*1.4) - 0.5)*2.0;
    c = mix(c, ${g(C.leafVein)}, max(rib*0.7, 0.22*smoothstep(0.80, 0.98, side)*(1.0 - smoothstep(0.1, 0.5, fw))));
    c *= 0.82 + 0.3*across; gloss = 0.5; thin = 1.0; if (back) { c = mix(c, vec3(dot(c, vec3(0.33))), 0.25)*1.1; gloss = 0.1; }
  }
  float ndl = dot(n, uSunDir), sh = sunShadow(vW, ndl > 0.0 ? n : -n);
  vec3 col = shade(c, n, ndl > 0.0 ? sh : 0.0) + thin*c*vec3(1.1, 1.25, 0.5)*uSunColor*(max(-ndl, 0.0)*0.5*sh);          // light through the leaf
  col *= 0.62 + 0.38*smoothstep(${g(P.soil)}, ${g(P.soil + L.height * 0.6)}, ${leafZ});
  vec3 r = reflect(-v, n); col += gloss*(0.06*uZenith*smoothstep(0.0, 0.9, r.z) + uSunColor*sh*0.35*pow(max(dot(r, uSunDir), 0.0), 24.0));
  o = vec4(applyFog(col, vW), 1.0);
}`);
  const EMPTY = 'void main(){}';
  const potDepth = kit.program('office planters depth', POT_V + `void main(){ gl_Position = ${shown(`uSunVP*vec4(${potAt}, 1.0)`)}; }`, EMPTY);
  const leafDepth = kit.program('office plants depth', LEAF_V + 'void main(){ vec3 p, n; pose(p, n); gl_Position = iA.z < 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : uSunVP*vec4(p, 1.0); }', EMPTY);
  let stand = 0;                           // height of what they stand on
  const use = p => { gl.useProgram(p.p); if (slots) gl.uniform1f(p.u.uStand, stand); };
  const draw = (a, b) => { use(a); potMesh.draw(n); use(b); for (const k of green) k.mesh.draw(k.n); };
  return {
    update(pots, rooms) {
      let changed = false, moved = false;
      if (slots) {
        stand = pots.z;
        for (let k = 0; k < n; k++) {
          const i = order[k], o = k * 8, Z = rooms[pots.room[i]], x = pots.X[i], y = pots.Y[i];
          if (data[o] !== x || data[o + 1] !== y) { moved = true; data[o] = x; data[o + 1] = y; data.set([Z.x0, Z.y0, Z.x1, Z.y1], o + 4); }
        }
      }
      order.forEach((i, k) => { const o = k * 8; if (data[o + 2] !== pots.G[i] || data[o + 3] !== pots.S[i]) { data[o + 2] = pots.G[i]; data[o + 3] = pots.S[i]; changed = true; } });
      if (changed || moved) { gl.bindBuffer(gl.ARRAY_BUFFER, inst); gl.bufferSubData(gl.ARRAY_BUFFER, 0, data); }
      return moved;
    },
    drawShadow() { draw(potDepth, leafDepth); },
    drawOpaque() { draw(pot, leaf); },
    dispose() { potMesh.dispose(); for (const k of green) { k.mesh.dispose(); gl.deleteBuffer(k.b); } gl.deleteBuffer(inst); for (const p of [pot, leaf, potDepth, leafDepth]) gl.deleteProgram(p.p); },
  };
}
