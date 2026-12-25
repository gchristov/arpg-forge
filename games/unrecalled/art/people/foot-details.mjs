// U-7's smooth feet given a boot's details, fitted to them and skinned as the surface under them so they bend with the
// foot: a treaded sole (treaded-sole.mjs) and panels sunk into its sides and the top of the foot (raised-plates.mjs).
// Its dark parts are drawn in a material of their own.
import { footFrame, skinnedLike, undersideOf } from './foot-frame.mjs';
import { raisePlates } from './raised-plates.mjs';
import { readMesh, writeMesh } from './skinned-mesh.mjs';
import { subdivided } from './subdivide.mjs';
import { SOLE, treadedSole } from './treaded-sole.mjs';

const DARK_MATERIAL = 'FootDark';

/** How high above the ground, in metres, a foot's points are fitted round: up to the top of its ankle's chrome. */
const FOOT_TOP = 0.14;

/** Triangles of a foot with an edge longer than this, in metres, are split before it's detailed, so its cuts run smoothly. */
const FINEST = 0.005;
/** How close two corners are, in metres, to count as the same point where the mesh is split for its texture. */
const SAME_PLACE = 1e-5;

/**
 * The details, in metres, in a foot's frame (foot-frame.mjs). Panels are sunk `depth` into it with corners rounded
 * `corner` across: on each side, from `beyond` out from its middle, between `above` over its underside and along it
 * as `sides` says; and one on top, along it as `s` says, within `halfWidth` of its middle, from `above` up.
 */
export const DETAILS = {
  panels: {
    depth: 0.0025,
    corner: 0.004,
    sides: { along: [[-0.158, -0.118], [-0.108, -0.066], [-0.056, -0.016]], above: [0.021, 0.043], beyond: 0.02 },
    top: { s: [-0.084, -0.036], halfWidth: 0.015, above: 0.045 },
  },
};

/** Where the intersection of `fields` (each below zero inside) ends, with its corners rounded `r` across. */
const rounded = (r, ...fields) => {
  const q = fields.map((f) => f + r);
  return Math.hypot(...q.map((x) => Math.max(x, 0))) + Math.min(Math.max(...q), 0) - r;
};

/** The panels sunk into a foot whose frame, with `above`, is `frame`. */
function panels(frame, { depth, corner, sides, top }) {
  const sunk = (edge) => ({ edge, lift: () => -depth, sunk: true, dark: true });
  const onSides = [1, -1].flatMap((outward) => sides.along.map(([from, to]) => sunk((p) => {
    const { s, c, above } = frame(p);
    return rounded(corner, from - s, s - to, sides.above[0] - above, above - sides.above[1], sides.beyond - c * outward);
  })));
  const onTop = sunk((p) => {
    const { s, c, above } = frame(p);
    return rounded(corner, top.s[0] - s, s - top.s[1], Math.abs(c) - top.halfWidth, top.above - above);
  });
  return [...onSides, onTop];
}

const cross = (u, w) => [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
const normalised = (v) => {
  const length = Math.hypot(...v) || 1;
  return v.map((x) => x / length);
};

/**
 * Adds `faces` (each its corners' positions and the way it faces) to `mesh` as flat-shaded triangles, skinned by
 * `skin(position)`, and returns their corners' indices.
 */
function addFaces(mesh, faces, skin) {
  const skinned = new Map();
  const added = [];
  for (const { corners, facing } of faces) {
    const normal = normalised(cross(...[1, 2].map((k) => corners[k].map((x, j) => x - corners[0][j]))));
    const turned = normal[0] * facing[0] + normal[1] * facing[1] + normal[2] * facing[2] < 0;
    for (const corner of turned ? [corners[0], corners[2], corners[1]] : corners) {
      const key = corner.join(',');
      if (!skinned.has(key)) skinned.set(key, skin(corner));
      mesh.vertices.push({ ...skinned.get(key), NORMAL: turned ? normal.map((x) => -x) : normal });
      added.push(mesh.vertices.length - 1);
    }
  }
  return added;
}

/**
 * Details both `feet` (as makeRobotFeet returns them) of the skinned body `primitive`, drawn by `node`, and adds a
 * primitive of their dark parts to the node's mesh.
 */
export function addFootDetails(doc, { primitive, node, feet }, details = DETAILS) {
  let mesh = readMesh(primitive);
  const dark = [];
  const place = (v) => mesh.vertices[v].POSITION.map((x) => Math.round(x / SAME_PLACE)).join(',');
  for (const foot of feet) {
    const { frame, place: at } = footFrame(foot);
    const onFoot = (v) => Math.sign(v.POSITION[0]) === foot.side && frame(v.POSITION).h < FOOT_TOP;
    const coarse = (t) => {
      const corners = mesh.triangles.slice(t, t + 3).map((v) => mesh.vertices[v]);
      if (!corners.every(onFoot)) return false;
      return corners.some((a, k) => Math.hypot(...a.POSITION.map((x, j) => x - corners[(k + 1) % 3].POSITION[j])) > FINEST);
    };
    mesh = subdivided({ ...mesh, chosen: coarse, place, curved: true });
    const own = mesh.vertices.filter(onFoot);
    const underside = undersideOf(own, frame, () => true);
    const sole = treadedSole({ frame, place: at, underside, points: own.map((v) => v.POSITION) });
    dark.push(...addFaces(mesh, sole, skinnedLike(own)));
    const framed = (p) => {
      const where = frame(p);
      return { ...where, above: where.h - underside(where.s) };
    };
    const inside = (v) => onFoot(v) && framed(v.POSITION).above > SOLE.top;
    const detailed = raisePlates({ ...mesh, inside, plates: panels(framed, details.panels) });
    dark.push(...detailed.dark);
    mesh = detailed;
  }
  writeMesh(primitive, mesh);
  node.getMesh().addPrimitive(primitive.clone().setMaterial(doc.createMaterial(DARK_MATERIAL))
    .setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(dark)).setBuffer(primitive.getIndices().getBuffer())));
}
