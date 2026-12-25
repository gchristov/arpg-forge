// U-7's smooth feet given a boot's details, fitted to them and skinned as the surface under them so they bend with the
// foot: a treaded sole (treaded-sole.mjs). Its dark parts are drawn in a material of their own.
import { footFrame, skinnedLike, undersideOf } from './foot-frame.mjs';
import { readMesh, writeMesh } from './skinned-mesh.mjs';
import { treadedSole } from './treaded-sole.mjs';

const DARK_MATERIAL = 'FootDark';

/** How high above the ground, in metres, a foot's points are fitted round: up to the top of its ankle's chrome. */
const FOOT_TOP = 0.14;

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
export function addFootDetails(doc, { primitive, node, feet }) {
  const mesh = readMesh(primitive);
  const dark = [];
  for (const foot of feet) {
    const { frame, place } = footFrame(foot);
    const own = mesh.vertices.filter((v) => Math.sign(v.POSITION[0]) === foot.side && frame(v.POSITION).h < FOOT_TOP);
    const underside = undersideOf(own, frame, () => true);
    const faces = treadedSole({ frame, place, underside, points: own.map((v) => v.POSITION) });
    dark.push(...addFaces(mesh, faces, skinnedLike(own)));
  }
  writeMesh(primitive, mesh);
  node.getMesh().addPrimitive(primitive.clone().setMaterial(doc.createMaterial(DARK_MATERIAL))
    .setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(dark)).setBuffer(primitive.getIndices().getBuffer())));
}
