// U-7's shoes: the outfits pack's peasant boots, on the same rig as the body, without the gaiter laced round their
// shaft, so the glass calves and what runs inside them still show.
import { mergeDocuments } from '@gltf-transform/functions';

const BOOTS = 'tools/assets/cache/outfits/Modular Character Outfits - Fantasy[Standard]/Exports/glTF (Godot-Unreal)/Modular Parts/Male_Peasant_Feet.gltf';
/** In metres: the shoe, the boots' piece lying wholly below this, is kept; the gaiter reaches well over it. */
const SHOE_TOP = 0.2;
/** In metres: the bare feet are taken off up to here, under the lowest of the shoe's rim, so the glass's edge is hidden. */
const FEET_TOP = 0.13;

const height = (position, v) => position.getElement(v, [])[1];

/** Keeps the triangles of `primitive` that `keep` takes, given the corners and number of each. */
function keepTriangles(primitive, keep) {
  const indices = primitive.getIndices().getArray();
  const kept = [];
  for (let t = 0; t < indices.length; t += 3) {
    const corners = [indices[t], indices[t + 1], indices[t + 2]];
    if (keep(corners, t / 3)) kept.push(...corners);
  }
  primitive.getIndices().setArray(new indices.constructor(kept));
}

/** The height of the top of the piece each triangle of `primitive` belongs to, pieces joined where corners meet. */
function pieceTops(primitive) {
  const position = primitive.getAttribute('POSITION');
  const indices = primitive.getIndices().getArray();
  const place = (v) => position.getElement(v, []).map((x) => x.toFixed(4)).join();
  const parent = new Map();
  const find = (k) => {
    while (parent.get(k) !== k) k = parent.get(k);
    return k;
  };
  for (let v = 0; v < position.getCount(); v++) parent.set(place(v), place(v));
  for (let t = 0; t < indices.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => find(place(indices[t + k])));
    parent.set(b, a);
    parent.set(find(c), a);
  }
  const tops = new Map();
  for (let v = 0; v < position.getCount(); v++) {
    const piece = find(place(v));
    tops.set(piece, Math.max(tops.get(piece) ?? -Infinity, height(position, v)));
  }
  return (triangle) => tops.get(find(place(indices[triangle * 3])));
}

/**
 * Puts the shoes on the body in `doc`, whose nodes are `own`: takes the bare feet off, so no toe pokes through, and
 * binds the shoes to the body's skeleton, adding their node to `own`.
 */
export async function wearShoes(io, doc, own) {
  const root = doc.getRoot();
  const skin = root.listSkins()[0];
  const jointIndex = new Map(skin.listJoints().map((joint, i) => [joint.getName(), i]));
  for (const primitive of [...own].flatMap((node) => node.getMesh()?.listPrimitives() ?? [])) {
    const position = primitive.getAttribute('POSITION');
    keepTriangles(primitive, (corners) => !corners.every((v) => height(position, v) < FEET_TOP));
  }
  const before = new Set(root.listNodes());
  mergeDocuments(doc, await io.read(BOOTS));
  for (const node of root.listNodes().filter((n) => !before.has(n))) {
    const mesh = node.getMesh();
    if (!mesh || !node.getSkin()) continue;
    const remap = node.getSkin().listJoints().map((joint) => {
      if (!jointIndex.has(joint.getName())) throw new Error(`the boots' bone ${joint.getName()} isn't U-7's`);
      return jointIndex.get(joint.getName());
    });
    // The pack's shape key for a bigger fit, never used, would keep the shoes from merging with the body's parts.
    mesh.setWeights([]).setExtras({});
    for (const primitive of mesh.listPrimitives()) {
      for (const target of primitive.listTargets()) primitive.removeTarget(target);
      const joints = primitive.getAttribute('JOINTS_0');
      joints.setArray(joints.getArray().map((joint) => remap[joint]));
      const topOf = pieceTops(primitive);
      keepTriangles(primitive, (_, triangle) => topOf(triangle) < SHOE_TOP);
    }
    node.setSkin(skin).setMatrix([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    root.listScenes()[0].addChild(node);
    own.add(node);
  }
}
