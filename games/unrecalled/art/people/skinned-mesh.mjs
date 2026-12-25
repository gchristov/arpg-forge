// A glTF primitive's vertices as plain values to add to and change, and written back: each vertex a map from its
// attribute names to their values, and its triangles as a list of corner indices.

/** The vertices and triangles of `primitive`. */
export function readMesh(primitive) {
  const attributes = primitive.listSemantics().map((name) => [name, primitive.getAttribute(name)]);
  const vertices = Array.from({ length: primitive.getAttribute('POSITION').getCount() }, (_, v) =>
    Object.fromEntries(attributes.map(([name, a]) => [name, a.getElement(v, [])])));
  return { vertices, triangles: Array.from(primitive.getIndices().getArray()) };
}

/** Puts `vertices` and `triangles` back into `primitive`, in place of what it held. */
export function writeMesh(primitive, { vertices, triangles }) {
  for (const name of primitive.listSemantics()) {
    const a = primitive.getAttribute(name);
    a.setArray(new (a.getArray().constructor)(vertices.length * a.getElementSize()));
    vertices.forEach((v, i) => a.setElement(i, v[name]));
  }
  primitive.getIndices().setArray(new Uint32Array(triangles));
}

/**
 * The vertex `t` of the way from `a` to `b`: its attributes mixed in that share, and its skin weights (`JOINTS_0`
 * and `WEIGHTS_0`) shared between both corners' joints, keeping the strongest.
 */
export function between(a, b, t) {
  const v = {};
  for (const name of Object.keys(a)) {
    if (name === 'JOINTS_0' || name === 'WEIGHTS_0') continue;
    v[name] = a[name].map((x, k) => x + (b[name][k] - x) * t);
  }
  if (a.JOINTS_0) {
    const shares = new Map();
    for (const [corner, share] of [[a, 1 - t], [b, t]]) {
      corner.JOINTS_0.forEach((j, k) => shares.set(j, (shares.get(j) ?? 0) + corner.WEIGHTS_0[k] * share));
    }
    const strongest = [...shares].filter(([, w]) => w > 0).sort((x, y) => y[1] - x[1]).slice(0, a.JOINTS_0.length);
    const total = strongest.reduce((sum, [, w]) => sum + w, 0);
    v.JOINTS_0 = a.JOINTS_0.map((_, k) => strongest[k]?.[0] ?? 0);
    v.WEIGHTS_0 = a.WEIGHTS_0.map((_, k) => (strongest[k] ? strongest[k][1] / total : 0));
  }
  return v;
}
