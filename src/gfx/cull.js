// Frustum culling that cannot change the picture: what is left out would have been clipped anyway, and the drawing order stays.
// A frustum is 20 floats: left, right, bottom, top and near planes (nothing here ever reaches the far one). stage.js puts the
// current pass's into frame.frustum: the camera's, or the sun's in the shadow pass.
export function readFrustum(out, m) {    // m: column-major view-projection
  for (let i = 0; i < 5; i++) {
    const row = i >> 1, sign = i & 1 ? -1 : 1;
    for (let k = 0; k < 4; k++) out[i * 4 + k] = m[k * 4 + 3] + sign * m[k * 4 + row];
  }
  return out;
}
export function boxVisible(f, x0, y0, z0, x1, y1, z1) {
  for (let i = 0; i < 20; i += 4) {
    const a = f[i], b = f[i + 1], c = f[i + 2];
    if (a * (a > 0 ? x1 : x0) + b * (b > 0 ? y1 : y0) + c * (c > 0 ? z1 : z0) + f[i + 3] < 0) return false;
  }
  return true;
}
// Splits one baked mesh, in the order it was built, into runs of `size` triangles with a box each. Builders go object by object, so
// a run is a compact piece of the scene. touch(t, add) calls add(x, y, z, r) for every place triangle t can ever reach, give or take r.
export function createRuns(triangles, touch, size = 512) {
  const n = Math.ceil(triangles / size), box = new Float32Array(n * 6);
  for (let k = 0; k < n; k++) {
    let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9;
    const add = (x, y, z, r) => { if (x - r < x0) x0 = x - r; if (y - r < y0) y0 = y - r; if (z - r < z0) z0 = z - r; if (x + r > x1) x1 = x + r; if (y + r > y1) y1 = y + r; if (z + r > z1) z1 = z + r; };
    for (let t = k * size; t < Math.min(triangles, (k + 1) * size); t++) touch(t, add);
    box.set([x0, y0, z0, x1, y1, z1], k * 6);
  }
  // Calls draw(first, count), in triangles, for every stretch of runs in view, among the first `limit` triangles.
  return function visit(f, draw, limit = triangles) {
    let from = -1;
    for (let k = 0; k <= n; k++) {
      const o = k * 6, on = k < n && k * size < limit && boxVisible(f, box[o], box[o + 1], box[o + 2], box[o + 3], box[o + 4], box[o + 5]);
      if (on) { if (from < 0) from = k; } else if (from >= 0) { draw(from * size, Math.min(limit, k * size) - from * size); from = -1; }
    }
  };
}
