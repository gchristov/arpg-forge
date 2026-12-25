// Splits chosen triangles of a skinned mesh into four, and the triangles next to them in two or three so no crack
// opens where they meet, giving a part of it more points to take a smooth shape. A new point lies halfway along its
// edge, with the corners' attributes averaged and their skin weights shared between their joints, or, if curved, out
// from there on the curve the corners' normals describe.
import { between } from './skinned-mesh.mjs';

/**
 * The mesh of `triangles` (corner indices) over `vertices` (each a map from attribute name to its values), with every
 * triangle `chosen(t)` says yes to (by its first index in `triangles`) split in four. Points in the same `place` (a
 * key) count as one, so an edge split on one side of a texture seam is split on the other too. If `curved`, a new
 * point is moved onto the curve that leaves each corner square to its normal (as PN triangles bend an edge), so a
 * coarse surface rounds out rather than keeping its flat facets.
 */
export function subdivided({ vertices, triangles, chosen, place, curved = false }) {
  const edgeKey = (a, b) => [place(a), place(b)].sort().join('|');
  const split = new Set();
  for (let t = 0; t < triangles.length; t += 3) {
    if (!chosen(t)) continue;
    for (let k = 0; k < 3; k++) split.add(edgeKey(triangles[t + k], triangles[t + ((k + 1) % 3)]));
  }
  const out = [...vertices];
  const middles = new Map();
  const middle = (a, b) => {
    const key = a < b ? `${a},${b}` : `${b},${a}`;
    if (!middles.has(key)) {
      middles.set(key, out.length);
      out.push(curved ? curvedMiddle(vertices[a], vertices[b]) : between(vertices[a], vertices[b], 0.5));
    }
    return middles.get(key);
  };
  const result = [];
  for (let t = 0; t < triangles.length; t += 3) {
    const [a, b, c] = triangles.slice(t, t + 3);
    const cut = [[a, b], [b, c], [c, a]].map(([p, q]) => split.has(edgeKey(p, q)));
    const count = cut.filter(Boolean).length;
    if (count === 0) {
      result.push(a, b, c);
    } else if (count === 3) {
      const [ab, bc, ca] = [middle(a, b), middle(b, c), middle(c, a)];
      result.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
    } else {
      // Turned so the first cut edge starts at the first corner: from p, q, r with p-q cut.
      const turn = cut[0] && !(count === 2 && cut[2]) ? 0 : cut[1] && !(count === 2 && cut[0]) ? 1 : 2;
      const [p, q, r] = [a, b, c].map((_, k) => [a, b, c][(k + turn) % 3]);
      const pq = middle(p, q);
      if (count === 1) {
        result.push(p, pq, r, pq, q, r);
      } else {
        const qr = middle(q, r);
        result.push(p, pq, r, pq, qr, r, pq, q, qr);
      }
    }
  }
  return { vertices: out, triangles: result };
}

/** The middle of edge `a`-`b` on the cubic curve leaving each end square to its normal, with their normals' mean. */
function curvedMiddle(a, b) {
  const v = between(a, b, 0.5);
  const [p, q, m, n] = [a.POSITION, b.POSITION, a.NORMAL, b.NORMAL];
  const [wa, wb] = [[q, p, m], [p, q, n]].map(([to, from, normal]) => [0, 1, 2].reduce((sum, k) => sum + (to[k] - from[k]) * normal[k], 0));
  const normal = m.map((x, k) => x + n[k]);
  const length = Math.hypot(...normal) || 1;
  return { ...v, POSITION: v.POSITION.map((x, k) => x - (wa * m[k] + wb * n[k]) / 8), NORMAL: normal.map((x) => x / length) };
}
