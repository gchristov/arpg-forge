// A smooth solid made from a closed mesh in a box: the mesh filled into voxels, its gaps narrower than a size closed,
// its ridges narrower than another opened away, and blurred, kept as a signed distance to sample anywhere in the box.

const FAR = 1e20;

/** The squared distance from each of `count` cells, `stride` apart from `start`, to the nearest at 0 (Felzenszwalb). */
function distanceAlong(d, start, stride, count, f, z, v, out) {
  for (let i = 0; i < count; i++) f[i] = d[start + i * stride];
  let k = 0;
  v[0] = 0;
  z[0] = -FAR;
  z[1] = FAR;
  for (let q = 1; q < count; q++) {
    const meet = () => (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    let s = meet();
    while (s <= z[k]) {
      k--;
      s = meet();
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = FAR;
  }
  k = 0;
  for (let q = 0; q < count; q++) {
    while (z[k + 1] < q) k++;
    out[q] = (q - v[k]) * (q - v[k]) + f[v[k]];
  }
  for (let i = 0; i < count; i++) d[start + i * stride] = out[i];
}

/** The squared distance, in cells, from every cell of a grid of `size` to the nearest cell where `inside` is true. */
export function squaredDistanceTo(inside, [nx, ny, nz]) {
  const d = new Float64Array(nx * ny * nz);
  for (let i = 0; i < d.length; i++) d[i] = inside[i] ? 0 : FAR;
  const most = Math.max(nx, ny, nz);
  const [f, z, v, out] = [new Float64Array(most), new Float64Array(most + 1), new Int32Array(most), new Float64Array(most)];
  for (let y = 0; y < ny; y++) for (let w = 0; w < nz; w++) distanceAlong(d, (w * ny + y) * nx, 1, nx, f, z, v, out);
  for (let x = 0; x < nx; x++) for (let w = 0; w < nz; w++) distanceAlong(d, w * ny * nx + x, nx, ny, f, z, v, out);
  for (let x = 0; x < nx; x++) for (let y = 0; y < ny; y++) distanceAlong(d, y * nx + x, nx * ny, nz, f, z, v, out);
  return d;
}

const grow = (inside, size, r) => squaredDistanceTo(inside, size).map((d) => (d <= r * r ? 1 : 0));
const shrink = (inside, size, r) => squaredDistanceTo(inside.map((c) => 1 - c), size).map((d) => (d > r * r ? 1 : 0));

/** `values` on a grid of `size` blurred by a Gaussian `sigma` cells across, one axis at a time. */
export function blurred(values, [nx, ny, nz], sigma) {
  const reach = Math.ceil(sigma * 3);
  const kernel = Array.from({ length: reach * 2 + 1 }, (_, i) => Math.exp(-((i - reach) ** 2) / (2 * sigma * sigma)));
  const total = kernel.reduce((a, b) => a + b, 0);
  let from = Float64Array.from(values);
  for (const [stride, count] of [[1, nx], [nx, ny], [nx * ny, nz]]) {
    const to = new Float64Array(from.length);
    for (let i = 0; i < from.length; i++) {
      const at = Math.floor(i / stride) % count;
      let sum = 0;
      for (let k = -reach; k <= reach; k++) sum += kernel[k + reach] * from[i + Math.min(count - 1, Math.max(0, at + k)) * stride - at * stride];
      to[i] = sum / total;
    }
    from = to;
  }
  return from;
}

/** Which cells of a grid of `size` cells `cell` across from `min` lie inside the closed mesh of `points` and `triangles`. */
export function filled(points, triangles, min, cell, [nx, ny, nz]) {
  const crossings = Array.from({ length: ny * nz }, () => []);
  for (let t = 0; t < triangles.length; t += 3) {
    const [a, b, c] = [triangles[t], triangles[t + 1], triangles[t + 2]].map((v) => points[v]);
    const [y0, y1] = [Math.min(a[1], b[1], c[1]), Math.max(a[1], b[1], c[1])].map((y) => (y - min[1]) / cell - 0.5);
    const [z0, z1] = [Math.min(a[2], b[2], c[2]), Math.max(a[2], b[2], c[2])].map((z) => (z - min[2]) / cell - 0.5);
    for (let y = Math.max(0, Math.ceil(y0)); y <= Math.min(ny - 1, Math.floor(y1)); y++) {
      for (let z = Math.max(0, Math.ceil(z0)); z <= Math.min(nz - 1, Math.floor(z1)); z++) {
        const [py, pz] = [min[1] + (y + 0.5) * cell, min[2] + (z + 0.5) * cell];
        // Where the line along x through this cell's middle passes through the triangle, by its barycentric weights.
        const det = (b[1] - a[1]) * (c[2] - a[2]) - (c[1] - a[1]) * (b[2] - a[2]);
        if (Math.abs(det) < 1e-14) continue;
        const u = ((py - a[1]) * (c[2] - a[2]) - (c[1] - a[1]) * (pz - a[2])) / det;
        const w = ((b[1] - a[1]) * (pz - a[2]) - (py - a[1]) * (b[2] - a[2])) / det;
        if (u < 0 || w < 0 || u + w > 1) continue;
        crossings[z * ny + y].push(a[0] + u * (b[0] - a[0]) + w * (c[0] - a[0]));
      }
    }
  }
  const inside = new Uint8Array(nx * ny * nz);
  for (let z = 0; z < nz; z++) {
    for (let y = 0; y < ny; y++) {
      const xs = crossings[z * ny + y].sort((p, q) => p - q);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const [from, to] = [xs[k], xs[k + 1]].map((x) => (x - min[0]) / cell - 0.5);
        for (let x = Math.max(0, Math.ceil(from)); x <= Math.min(nx - 1, Math.floor(to)); x++) inside[(z * ny + y) * nx + x] = 1;
      }
    }
  }
  return inside;
}

/**
 * The solid of the closed mesh in the box from `min` to `max`, sampled every `cell` metres, with gaps narrower than
 * twice `close` filled, ridges narrower than twice `open` taken away and blurred by `blur`, and its edges rounded by
 * blurring its distance by `round`, all in metres: a blurred distance keeps flat faces where they are but rounds
 * edges and smooths ripples about as far across as `round`. Returns
 * `distance(p)`: how far `p` lies outside its surface (negative inside), and `towardsOutside(p)`: the way out.
 */
export function smoothSolid({ points, triangles, min, max, cell, close, open, blur, round = cell * 1.5 }) {
  const size = [0, 1, 2].map((k) => Math.ceil((max[k] - min[k]) / cell));
  let solid = filled(points, triangles, min, cell, size);
  solid = shrink(grow(solid, size, close / cell), size, close / cell);
  solid = grow(shrink(solid, size, open / cell), size, open / cell);
  const smooth = blurred(solid, size, blur / cell).map((v) => (v >= 0.5 ? 1 : 0));
  const outside = squaredDistanceTo(smooth, size);
  const inside = squaredDistanceTo(smooth.map((c) => 1 - c), size);
  // Half a cell either side, so the surface lies between the cells rather than on them; blurred again so the
  // surface is free of the cells' steps.
  const signed = blurred(outside.map((d, i) => (d > 0 ? Math.sqrt(d) - 0.5 : 0.5 - Math.sqrt(inside[i]))), size, round / cell);
  const [nx, ny, nz] = size;
  const at = (x, y, z) => signed[(Math.min(nz - 1, Math.max(0, z)) * ny + Math.min(ny - 1, Math.max(0, y))) * nx + Math.min(nx - 1, Math.max(0, x))];
  const distance = (p) => {
    const g = p.map((v, k) => (v - min[k]) / cell - 0.5);
    const i = g.map(Math.floor);
    const f = g.map((v, k) => v - i[k]);
    let sum = 0;
    for (let c = 0; c < 8; c++) {
      const o = [c & 1, (c >> 1) & 1, (c >> 2) & 1];
      sum += at(i[0] + o[0], i[1] + o[1], i[2] + o[2]) * o.reduce((w, on, k) => w * (on ? f[k] : 1 - f[k]), 1);
    }
    return sum * cell;
  };
  const towardsOutside = (p) => {
    const e = cell / 2;
    const g = [0, 1, 2].map((k) => {
      const [a, b] = [-1, 1].map((s) => p.map((v, j) => (j === k ? v + s * e : v)));
      return (distance(b) - distance(a)) / (2 * e);
    });
    const length = Math.hypot(...g) || 1;
    return g.map((v) => v / length);
  };
  return { distance, towardsOutside };
}
