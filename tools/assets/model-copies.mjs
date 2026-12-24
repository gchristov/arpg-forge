// Sets copies of a whole model side by side as one model, such as a pair of a kit's fans.

/** A quaternion for turns about x, then y, then z, in radians, as three.js's 'XYZ' order turns them. */
function quaternion([x, y, z]) {
  const [cx, sx, cy, sy, cz, sz] = [Math.cos(x / 2), Math.sin(x / 2), Math.cos(y / 2), Math.sin(y / 2), Math.cos(z / 2), Math.sin(z / 2)];
  return [
    sx * cy * cz + cx * sy * sz,
    cx * sy * cz - sx * cy * sz,
    cx * cy * sz + sx * sy * cz,
    cx * cy * cz - sx * sy * sz,
  ];
}

/**
 * Replaces the model with one copy of it for each of `copies`, each `turn`ed (radians about x, y and z) and moved by
 * `offset` (in the model's own units) from where the model stood. A skinned model's copies each get their own bones,
 * named as the model's, so each copy's bones move apart; meshes are shared between copies.
 */
export function arrangeCopies(doc, copies) {
  const root = doc.getRoot();
  const scene = root.getDefaultScene() ?? root.listScenes()[0];
  const originals = scene.listChildren();
  const skinned = [];
  for (const [k, { turn = [0, 0, 0], offset = [0, 0, 0] }] of copies.entries()) {
    const holder = doc.createNode(`Copy${k}`).setTranslation(offset).setRotation(quaternion(turn));
    const copyOf = new Map();
    const copy = (node) => {
      const made = doc.createNode(node.getName())
        .setTranslation(node.getTranslation()).setRotation(node.getRotation()).setScale(node.getScale()).setMesh(node.getMesh());
      copyOf.set(node, made);
      if (node.getSkin()) skinned.push({ made, skin: node.getSkin(), copyOf });
      for (const child of node.listChildren()) made.addChild(copy(child));
      return made;
    };
    for (const node of originals) holder.addChild(copy(node));
    scene.addChild(holder);
  }
  for (const { made, skin, copyOf } of skinned) {
    const own = doc.createSkin(skin.getName()).setInverseBindMatrices(skin.getInverseBindMatrices());
    for (const joint of skin.listJoints()) own.addJoint(copyOf.get(joint));
    if (skin.getSkeleton()) own.setSkeleton(copyOf.get(skin.getSkeleton()));
    made.setSkin(own);
  }
  const disposeTree = (node) => {
    for (const child of node.listChildren()) disposeTree(child);
    node.dispose();
  };
  const skins = new Set(skinned.map(({ skin }) => skin));
  for (const node of originals) disposeTree(node);
  for (const skin of skins) skin.dispose();
}
