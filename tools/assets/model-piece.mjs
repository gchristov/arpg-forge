// Cuts one rigid piece out of a skinned model as a model of its own, such as a gun pod off a machine's back.

/** A 4×4 column-major matrix times a point (`w` 1) or a direction (`w` 0). */
function transform(m, [x, y, z], w) {
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12] * w,
    m[1] * x + m[5] * y + m[9] * z + m[13] * w,
    m[2] * x + m[6] * y + m[10] * z + m[14] * w,
  ];
}

/** Column-major a × b. */
function multiply(a, b) {
  const out = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) out[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return out;
}

/** The joint carrying the most of each vertex of `primitive`, by its index in the skin. */
function carriers(primitive) {
  const joints = primitive.getAttribute('JOINTS_0');
  const weights = primitive.getAttribute('WEIGHTS_0');
  if (!joints || !weights) return null;
  const j = [];
  const w = [];
  return Array.from({ length: joints.getCount() }, (_, i) => {
    joints.getElement(i, j);
    weights.getElement(i, w);
    let best = 0;
    for (let k = 1; k < w.length; k++) if (w[k] > w[best]) best = k;
    return j[best];
  });
}

/**
 * Replaces the model with the faces carried by `bone` alone (each of its corners weighted most to that bone), as a
 * still mesh with no skin, bones or animations, placed as the bone holds it in the model's rest pose and centred on
 * its middle, in its own materials. Only the corners those faces use are kept.
 */
export function cutPiece(doc, { bone }) {
  const root = doc.getRoot();
  const scene = root.getDefaultScene() ?? root.listScenes()[0];
  const meshNodes = root.listNodes().filter((n) => n.getMesh() && n.getSkin());
  const kept = [];
  for (const node of meshNodes) {
    const skin = node.getSkin();
    const index = skin.listJoints().findIndex((j) => j.getName() === bone);
    if (index < 0) throw new Error(`no bone ${bone} in ${node.getName()}'s skin`);
    // The piece's corners are where the bone holds them at rest: its place times its inverse bind matrix.
    const rest = multiply(skin.listJoints()[index].getWorldMatrix(), skin.getInverseBindMatrices().getElement(index, []));
    for (const primitive of node.getMesh().listPrimitives()) {
      const carriedBy = carriers(primitive);
      const indices = primitive.getIndices();
      const corners = [];
      for (let t = 0; carriedBy && indices && t < indices.getCount(); t += 3) {
        const face = [indices.getScalar(t), indices.getScalar(t + 1), indices.getScalar(t + 2)];
        if (face.every((v) => carriedBy[v] === index)) corners.push(...face);
      }
      if (!corners.length) {
        primitive.dispose();
        continue;
      }
      kept.push({ primitive, corners, rest });
    }
  }
  if (!kept.length) throw new Error(`no faces carried by ${bone} alone`);

  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  const placed = kept.map(({ primitive, corners, rest }) => {
    const used = [...new Set(corners)];
    const position = primitive.getAttribute('POSITION');
    const points = used.map((v) => transform(rest, position.getElement(v, []), 1));
    for (const p of points) for (let a = 0; a < 3; a++) {
      low[a] = Math.min(low[a], p[a]);
      high[a] = Math.max(high[a], p[a]);
    }
    return { primitive, corners, rest, used, points };
  });
  const middle = low.map((l, a) => (l + high[a]) / 2);

  const buffer = root.listBuffers()[0];
  const pieceMesh = doc.createMesh(bone);
  for (const { primitive, corners, rest, used, points } of placed) {
    const newIndex = new Map(used.map((v, k) => [v, k]));
    for (const semantic of primitive.listSemantics()) {
      const old = primitive.getAttribute(semantic);
      if (semantic.startsWith('JOINTS_') || semantic.startsWith('WEIGHTS_')) {
        primitive.setAttribute(semantic, null);
        continue;
      }
      const size = old.getElementSize();
      const array = new Float32Array(used.length * size);
      used.forEach((v, k) => {
        let value = old.getElement(v, []);
        if (semantic === 'POSITION') value = points[k].map((c, a) => c - middle[a]);
        else if (semantic === 'NORMAL') value = transform(rest, value, 0);
        else if (semantic === 'TANGENT') value = [...transform(rest, value, 0), value[3]];
        array.set(value, k * size);
      });
      primitive.setAttribute(semantic, doc.createAccessor().setType(old.getType()).setArray(array).setBuffer(buffer));
    }
    const indices = used.length > 65535 ? new Uint32Array(corners.length) : new Uint16Array(corners.length);
    corners.forEach((v, k) => (indices[k] = newIndex.get(v)));
    primitive.setIndices(doc.createAccessor().setType('SCALAR').setArray(indices).setBuffer(buffer));
    pieceMesh.addPrimitive(primitive);
  }

  for (const animation of root.listAnimations()) {
    for (const channel of animation.listChannels()) channel.dispose();
    for (const sampler of animation.listSamplers()) sampler.dispose();
    animation.dispose();
  }
  for (const skin of root.listSkins()) skin.dispose();
  for (const node of root.listNodes()) node.dispose();
  for (const mesh of root.listMeshes()) if (mesh !== pieceMesh) mesh.dispose();
  scene.addChild(doc.createNode(bone).setMesh(pieceMesh));
}
