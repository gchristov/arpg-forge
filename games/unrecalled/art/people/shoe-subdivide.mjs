// Rounds off the low part of U-7's shoes, where their sole's outline at the heel and toe shows its few corners: one
// pass of Loop's subdivision over just that part, each triangle there split in four and the points moved to where a
// smooth surface through them would be. Triangles on its border split only the edges inside it, so the surface stays
// joined, and the rest of the shoe keeps its triangles.
import { addVertices } from '../../../../tools/assets/triangle-cut.mjs';

/** Joins the vertices of `primitive` that sit on one place, as a seam in its texture splits them, so it's one surface. */
export function weld(primitive) {
  const position = primitive.getAttribute('POSITION');
  const first = new Map();
  const indices = primitive.getIndices().getArray();
  const welded = indices.map((v) => {
    const key = position.getElement(v, []).map((x) => x.toFixed(4)).join();
    if (!first.has(key)) first.set(key, v);
    return first.get(key);
  });
  primitive.getIndices().setArray(new Uint32Array(welded));
}

/** Subdivides the triangles of welded `primitive` whose corners are all below `height`, and those bordering them. */
export function subdivideBelow(primitive, height) {
  const position = primitive.getAttribute('POSITION');
  const at = (v) => position.getElement(v, []);
  const indices = [...primitive.getIndices().getArray()];
  const low = (v) => at(v)[1] < height;
  const key = (a, b) => (a < b ? `${a},${b}` : `${b},${a}`);
  const opposite = new Map();
  const neighbours = new Map();
  for (let t = 0; t < indices.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const [a, b, c] = [indices[t + k], indices[t + ((k + 1) % 3)], indices[t + ((k + 2) % 3)]];
      opposite.set(key(a, b), [...(opposite.get(key(a, b)) ?? []), c]);
      for (const [p, q] of [[a, b], [b, a]]) neighbours.set(p, (neighbours.get(p) ?? new Set()).add(q));
    }
  }
  const count = position.getCount();
  const added = [];
  const middle = new Map();
  for (const edge of opposite.keys()) {
    const [a, b] = edge.split(',').map(Number);
    if (!low(a) || !low(b)) continue;
    middle.set(edge, count + added.length);
    added.push({ a, b, t: 0.5 });
  }
  // Loop's rules: a point on an edge between two triangles takes 3/8 of each end and 1/8 of each far corner; a point
  // with all its edges split moves towards the middle of its neighbours. The rest stay, so the border doesn't shift.
  const edgePoints = [...middle].map(([edge]) => {
    const [a, b] = edge.split(',').map(Number);
    const far = opposite.get(edge);
    if (far.length !== 2) return at(a).map((x, k) => (x + at(b)[k]) / 2);
    return at(a).map((x, k) => (3 * (x + at(b)[k]) + at(far[0])[k] + at(far[1])[k]) / 8);
  });
  const moved = new Map();
  for (const [v, around] of neighbours) {
    if (![...around].every((n) => middle.has(key(v, n))) || [...around].some((n) => opposite.get(key(v, n)).length !== 2)) continue;
    const n = around.size;
    const beta = n > 3 ? 3 / (8 * n) : 3 / 16;
    const sum = [...around].reduce((s, u) => s.map((x, k) => x + at(u)[k]), [0, 0, 0]);
    moved.set(v, at(v).map((x, k) => x * (1 - n * beta) + sum[k] * beta));
  }
  addVertices(primitive, count, added);
  edgePoints.forEach((p, i) => position.setElement(count + i, p));
  for (const [v, p] of moved) position.setElement(v, p);

  const split = [];
  for (let t = 0; t < indices.length; t += 3) {
    const corners = indices.slice(t, t + 3);
    const mids = [0, 1, 2].map((k) => middle.get(key(corners[k], corners[(k + 1) % 3])));
    const cuts = mids.filter((m) => m !== undefined).length;
    if (cuts === 0) split.push(...corners);
    else if (cuts === 3) {
      const [a, b, c] = corners;
      const [ab, bc, ca] = mids;
      split.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
    } else {
      // Turned so the first split edge starts the walk, then fanned from the corner after it, keeping the winding.
      const polygon = [];
      for (let k = 0; k < 3; k++) {
        polygon.push(corners[k]);
        if (mids[k] !== undefined) polygon.push(mids[k]);
      }
      const start = polygon.indexOf(mids.find((m) => m !== undefined));
      const ring = [...polygon.slice(start), ...polygon.slice(0, start)];
      for (let k = 1; k + 1 < ring.length; k++) split.push(ring[0], ring[k], ring[k + 1]);
    }
  }
  primitive.getIndices().setArray(new Uint32Array(split));
}
