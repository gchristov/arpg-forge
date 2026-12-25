// Plates raised out of a skinned mesh's own surface: the mesh cut along where a plate's edge runs, the plate's side
// lifted along its normals, and a wall put up along the cut so the edge is a hard step rather than a slope. Every new
// point is skinned as the surface where it lies, so the plates bend with it.
import { between } from './skinned-mesh.mjs';

/**
 * The mesh of `vertices` and `triangles` cut along where `edge(position)` is zero, in the triangles `chosen(t)` says
 * yes to, with the side where it's below zero (the plate) given its own points along the cut. Returns the cut mesh,
 * and which of its points are on the cut on the lower side (`foot`), on the plate's side (`lip`), and on the wall
 * between them, at its foot (`wallFoot`) and at its top (`wallTop`). The wall faces away from the plate, so its points
 * have normals of their own; `surface` holds the surface's normal where each of them stands, to lift them along.
 */
export function cutAlong({ vertices, triangles, chosen, edge }) {
  const out = [...vertices];
  const level = vertices.map((v) => edge(v.POSITION));
  const [foot, lip, wallFoot, wallTop] = [new Set(), new Set(), new Set(), new Set()];
  const surface = new Map();
  const crossings = new Map();
  // Where the cut crosses edge a-b: its point on the lower side and its copy on the plate's side.
  const crossing = (a, b) => {
    const key = a < b ? `${a},${b}` : `${b},${a}`;
    if (!crossings.has(key)) {
      const v = between(vertices[a], vertices[b], level[a] / (level[a] - level[b]));
      crossings.set(key, [out.length, out.length + 1]);
      out.push(v, { ...v });
      foot.add(out.length - 2);
      lip.add(out.length - 1);
    }
    return crossings.get(key);
  };
  const result = [];
  for (let t = 0; t < triangles.length; t += 3) {
    const corners = triangles.slice(t, t + 3);
    const onPlate = corners.map((v) => level[v] < 0);
    const count = onPlate.filter(Boolean).length;
    if (!chosen(t) || count === 0 || count === 3) {
      result.push(...corners);
      continue;
    }
    // Turned so the corner alone on its side comes first.
    const alone = onPlate.findIndex((on) => on === (count === 1));
    const [a, b, c] = [0, 1, 2].map((k) => corners[(alone + k) % 3]);
    const [ab, ac] = [crossing(a, b), crossing(a, c)];
    const [aSide, otherSide] = count === 1 ? [1, 0] : [0, 1];
    result.push(a, ab[aSide], ac[aSide], ab[otherSide], b, c, ab[otherSide], c, ac[otherSide]);
    addWall(out, result, vertices, [a, b, c], count === 1, [ab[0], ac[0]], { wallFoot, wallTop, surface });
  }
  return { vertices: out, triangles: result, foot, lip, wallFoot, wallTop, surface };
}

/**
 * A wall along the cut through triangle `a, b, c` (with `a` alone on the plate if `plateIsA`), from its points `p, q`
 * on the lower side, made of points of its own that face away from the plate, so the step's edge shades hard.
 */
function addWall(out, result, vertices, [a, b, c], plateIsA, [p, q], { wallFoot, wallTop, surface }) {
  const at = (v) => vertices[v].POSITION;
  const away = [0, 1, 2].map((k) => ((at(b)[k] + at(c)[k]) / 2 - at(a)[k]) * (plateIsA ? 1 : -1));
  const up = out[p].NORMAL;
  const run = [0, 1, 2].map((k) => out[q].POSITION[k] - out[p].POSITION[k]);
  // Across the cut, along the surface, and away from the plate; the wall is wound to face that way too.
  const across = cross(run, up);
  const outwards = across.reduce((sum, x, k) => sum + x * away[k], 0) > 0;
  const facing = normalised(across.map((x) => (outwards ? x : -x)));
  const [pFoot, qFoot, pTop, qTop] = [p, q, p, q].map((v, i) => {
    out.push({ ...out[v], NORMAL: facing });
    (i < 2 ? wallFoot : wallTop).add(out.length - 1);
    surface.set(out.length - 1, out[v].NORMAL);
    return out.length - 1;
  });
  if (outwards) result.push(pFoot, qFoot, qTop, pFoot, qTop, pTop);
  else result.push(qFoot, pFoot, pTop, qFoot, pTop, qTop);
}

const cross = (u, w) => [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
const normalised = (v) => {
  const length = Math.hypot(...v) || 1;
  return v.map((x) => x / length);
};

/**
 * Moves each of `vertices` out by `lift(index, vertex)` metres along the surface's normal there: its own, or the one
 * `surface` holds for it.
 */
export function lifted(vertices, lift, surface = new Map()) {
  return vertices.map((v, i) => {
    const by = lift(i, v);
    if (!by) return v;
    const n = surface.get(i) ?? v.NORMAL;
    return { ...v, POSITION: v.POSITION.map((x, k) => x + n[k] * by) };
  });
}
