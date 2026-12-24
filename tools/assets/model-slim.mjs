// Slims a character: pulls its skin part of the way in towards the bones it's skinned to, so a bulky body reads leaner
// while its skeleton, proportions and animations stay as they are.

/** Where the column-major `matrix` takes the point or, with `w` 0, the direction `p`. */
const transform = (m, [x, y, z], w = 1) => [0, 1, 2].map((k) => m[k] * x + m[4 + k] * y + m[8 + k] * z + m[12 + k] * w);

/** Where the inverse of `matrix`'s turn and stretch (not its move) takes the direction `d`. */
function untransformDirection(m, d) {
  const [a, b, c, e, f, g, h, i, j] = [m[0], m[4], m[8], m[1], m[5], m[9], m[2], m[6], m[10]];
  const det = a * (f * j - g * i) - b * (e * j - g * h) + c * (e * i - f * h);
  const inverse = [
    [f * j - g * i, c * i - b * j, b * g - c * f],
    [g * h - e * j, a * j - c * h, c * e - a * g],
    [e * i - f * h, b * h - a * i, a * f - b * e],
  ];
  return inverse.map((row) => (row[0] * d[0] + row[1] * d[1] + row[2] * d[2]) / det);
}

/**
 * Where `point` goes when slimmed by `amount` (0.2: a fifth of the way in): for each bone in `influences`, with its
 * skin `weight`, its inverse bind matrix `toBone` and its `axis` (the way it points, in its own space), the point is
 * pulled that share of the way towards the bone's line, and the pulls are blended by weight. A vertex only partly
 * skinned to the bones given moves only that part, so slimmed parts fade into the rest.
 */
export function slimmedPoint(point, influences, amount) {
  const moved = [...point];
  for (const { weight, toBone, axis } of influences) {
    if (weight <= 0) continue;
    const local = transform(toBone, point);
    const along = local[0] * axis[0] + local[1] * axis[1] + local[2] * axis[2];
    const towardsAxis = [0, 1, 2].map((k) => -(local[k] - along * axis[k]) * amount * weight);
    const step = untransformDirection(toBone, towardsAxis);
    for (let k = 0; k < 3; k++) moved[k] += step[k];
  }
  return moved;
}

/** The way `joint` points in its own space: towards its first child in the skin, or along y for a bone with none. */
function axisOf(joint, joints) {
  const child = joint.listChildren().find((c) => joints.includes(c));
  const t = child?.getTranslation();
  const length = t ? Math.hypot(...t) : 0;
  return length > 1e-6 ? t.map((v) => v / length) : [0, 1, 0];
}

/**
 * Slims every skinned part of a model by `amount` (see `slimmedPoint`), round the named `bones`, or round every bone
 * when none are named.
 */
export function slimModel(doc, { amount, bones }) {
  const done = new Set();
  let slimmed = 0;
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    const skin = node.getSkin();
    if (!mesh || !skin) continue;
    const joints = skin.listJoints();
    const names = new Set(joints.map((j) => j.getName()));
    const missing = (bones ?? []).filter((name) => !names.has(name));
    if (missing.length) throw new Error(`no bone ${missing.join(', ')} to slim round`);
    const inverseBinds = skin.getInverseBindMatrices();
    const bone = joints.map((joint, i) => (!bones || bones.includes(joint.getName())
      ? { toBone: inverseBinds.getElement(i, []), axis: axisOf(joint, joints) }
      : null));
    for (const primitive of mesh.listPrimitives()) {
      const position = primitive.getAttribute('POSITION');
      const jointsOf = primitive.getAttribute('JOINTS_0');
      const weightsOf = primitive.getAttribute('WEIGHTS_0');
      if (!jointsOf || done.has(position)) continue;
      done.add(position);
      for (let v = 0; v < position.getCount(); v++) {
        const j = jointsOf.getElement(v, []);
        const w = weightsOf.getElement(v, []);
        const influences = j.flatMap((joint, k) => (bone[joint] ? [{ ...bone[joint], weight: w[k] }] : []));
        position.setElement(v, slimmedPoint(position.getElement(v, []), influences, amount));
      }
      slimmed++;
    }
  }
  if (slimmed === 0) throw new Error('no skinned part to slim');
}
