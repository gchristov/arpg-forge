// Plates raised out of a skinned mesh's own surface, or sunk into it: the mesh cut along where a plate's edge runs, the
// plate's side moved along its normals, and a wall put up along the cut so the edge is a hard step rather than a
// slope. Round each plate may run a narrow rim of the surface, to be drawn dark as a panel line. Every new point is
// skinned as the surface where it lies, so the plates bend with it.
import { between } from './skinned-mesh.mjs';

/** How close two points of a wall are, in metres, to count as one place. */
const SAME_PLACE = 1e-6;

/**
 * The mesh of `vertices` and `triangles` with `plates` raised out of it, among the triangles whose corners `inside`
 * says yes to. Each plate has an `edge(position)`, in metres, below zero on the plate, and is lifted `lift(position)`
 * metres along the surface's normal (below zero, sunk into it, if it's `sunk`); a `dark` plate's face is drawn dark.
 * A rim `rim` wide (none if 0) runs round each plate. Plates must lie apart, further than `rim` from each other.
 * Returns the mesh, with its triangles sorted into the surface and plates (`triangles`) and the walls, rims and dark
 * faces (`dark`).
 */
export function raisePlates({ vertices, triangles, inside, plates, rim = 0 }) {
  const walls = new Set();
  const chosenIn = (mesh) => (t) => [0, 1, 2].every((k) => {
    const v = mesh.triangles[t + k];
    return !walls.has(v) && inside(mesh.vertices[v]);
  });
  let mesh = { vertices, triangles };
  // The rims' outer edges first: cuts that only add points, so the plates' cuts may cross them.
  if (rim > 0) for (const plate of plates) mesh = splitAlong({ ...mesh, chosen: chosenIn(mesh), edge: (p) => plate.edge(p) - rim });
  const lip = new Map();
  // The cut's points on the surface's side. Set along straight lines between corners, they can lie a hair inside a
  // curved edge, and would otherwise be lifted with the plate, pulling the surface beside it along.
  const beside = new Set();
  const directions = new Map();
  for (const plate of plates) {
    const cut = cutAlong({ ...mesh, chosen: chosenIn(mesh), edge: plate.edge, sunk: plate.sunk });
    for (const i of [...cut.wallFoot, ...cut.wallTop]) walls.add(i);
    for (const i of cut.foot) beside.add(i);
    for (const i of [...cut.lip, ...cut.wallTop]) lip.set(i, plate);
    for (const [i, n] of cut.surface) directions.set(i, n);
    mesh = cut;
  }
  const onPlate = (i, v) => {
    if (lip.has(i)) return lip.get(i);
    if (walls.has(i) || beside.has(i) || !inside(v)) return null;
    const on = plates.filter((plate) => plate.edge(v.POSITION) < 0);
    if (on.length > 1) throw new Error(`plates overlap at ${v.POSITION.join(', ')}`);
    return on[0] ?? null;
  };
  const owner = mesh.vertices.map((v, i) => onPlate(i, v));
  const raised = mesh.vertices.map((v, i) => {
    const plate = owner[i];
    if (!plate) return v;
    const along = directions.get(i) ?? v.NORMAL;
    const by = plate.lift(v.POSITION);
    return { ...v, POSITION: v.POSITION.map((x, k) => x + along[k] * by) };
  });
  const [surface, dark] = [[], []];
  for (let t = 0; t < mesh.triangles.length; t += 3) {
    const corners = mesh.triangles.slice(t, t + 3);
    const middle = [0, 1, 2].map((k) => corners.reduce((sum, v) => sum + mesh.vertices[v].POSITION[k], 0) / 3);
    const darkFace = corners.every((v) => owner[v]?.dark && !walls.has(v) && owner[v] === owner[corners[0]]);
    const onRim = rim > 0 && corners.every((v) => inside(mesh.vertices[v]))
      && plates.every((plate) => plate.edge(middle) >= 0) && plates.some((plate) => plate.edge(middle) < rim);
    (darkFace || onRim || corners.some((v) => walls.has(v)) ? dark : surface).push(...corners);
  }
  return { vertices: raised, triangles: surface, dark };
}

/**
 * The mesh of `vertices` and `triangles` cut along where `edge(position)` is zero, in the triangles `chosen(t)` says
 * yes to, with the points on the cut shared by both sides, so the surface stays as it was.
 */
export function splitAlong({ vertices, triangles, chosen, edge }) {
  const out = [...vertices];
  const level = vertices.map((v) => edge(v.POSITION));
  const crossings = new Map();
  const crossing = (a, b) => {
    const key = a < b ? `${a},${b}` : `${b},${a}`;
    if (!crossings.has(key)) {
      crossings.set(key, out.length);
      out.push(between(vertices[a], vertices[b], level[a] / (level[a] - level[b])));
    }
    return crossings.get(key);
  };
  const result = [];
  for (let t = 0; t < triangles.length; t += 3) {
    const corners = triangles.slice(t, t + 3);
    const below = corners.map((v) => level[v] < 0);
    const count = below.filter(Boolean).length;
    if (!chosen(t) || count === 0 || count === 3) {
      result.push(...corners);
      continue;
    }
    const alone = below.findIndex((on) => on === (count === 1));
    const [a, b, c] = [0, 1, 2].map((k) => corners[(alone + k) % 3]);
    const [ab, ac] = [crossing(a, b), crossing(a, c)];
    result.push(a, ab, ac, ab, b, c, ab, c, ac);
  }
  return { vertices: out, triangles: result };
}

/**
 * The mesh of `vertices` and `triangles` cut along where `edge(position)` is zero, in the triangles `chosen(t)` says
 * yes to, with the side where it's below zero (the plate) given its own points along the cut. Returns the cut mesh,
 * and which of its points are on the cut on the lower side (`foot`), on the plate's side (`lip`), and on the wall
 * between them, at its foot (`wallFoot`) and at its top (`wallTop`). The wall faces away from the plate, or towards it
 * if it's `sunk`, so its points have normals of their own; `surface` holds the surface's normal where each of them
 * stands, to move them along.
 */
export function cutAlong({ vertices, triangles, chosen, edge, sunk = false }) {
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
    addWall(out, result, vertices, [a, b, c], (count === 1) !== sunk, [ab[0], ac[0]], { wallFoot, wallTop, surface });
  }
  // Each triangle's piece of wall faces its own way; where two pieces meet their normals are evened out, so the wall
  // shades smoothly along its length and stays hard only at its top and foot.
  const facings = new Map();
  const placeOf = (i) => out[i].POSITION.map((x) => Math.round(x / SAME_PLACE)).join(',');
  for (const i of [...wallFoot, ...wallTop]) {
    const sum = facings.get(placeOf(i)) ?? [0, 0, 0];
    facings.set(placeOf(i), sum.map((x, k) => x + out[i].NORMAL[k]));
  }
  for (const i of [...wallFoot, ...wallTop]) out[i] = { ...out[i], NORMAL: normalised(facings.get(placeOf(i))) };
  return { vertices: out, triangles: result, foot, lip, wallFoot, wallTop, surface };
}

/**
 * A wall along the cut through triangle `a, b, c`, facing away from `a` if `awayFromA` and towards it if not, from its
 * points `p, q` on the lower side, made of points of its own facing that way, so the step's edge shades hard.
 */
function addWall(out, result, vertices, [a, b, c], awayFromA, [p, q], { wallFoot, wallTop, surface }) {
  const at = (v) => vertices[v].POSITION;
  const away = [0, 1, 2].map((k) => ((at(b)[k] + at(c)[k]) / 2 - at(a)[k]) * (awayFromA ? 1 : -1));
  const up = out[p].NORMAL;
  const run = [0, 1, 2].map((k) => out[q].POSITION[k] - out[p].POSITION[k]);
  // Across the cut, along the surface, and the way the wall faces; it's wound to face that way too.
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
