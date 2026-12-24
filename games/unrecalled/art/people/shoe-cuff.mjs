// Finishes the top of U-7's shoes: a studded band round the rim, standing a little proud of it with a lip over its top
// edge, and a cap just inside the rim that closes the opening, so the glass leg and what runs in it seem to go on into
// the shoe. All are skinned as the rim is, so they bend with the leg.
import { addVertices } from '../../../../tools/assets/triangle-cut.mjs';
import { ball } from '../../../../tools/assets/shapes.mjs';

/** In metres: how tall the band is, down from the rim. */
export const BAND = 0.012;
/** In metres: how far the band stands out from the shoe. */
const RAISE = 0.0015;
/** In metres: how far over the rim, towards the leg, the band's lip reaches. */
const LIP = 0.003;
/** In metres: how far the band's lip rises over the rim. */
const LIP_RISE = 0.0015;
/** In metres: how far under the rim the cap closing the opening sits. */
const CAP_DEPTH = 0.004;
/** In metres: the studs' size and spacing, as the seams' are along the rest of the body. */
const STUD = { size: 0.006, every: 0.03, rings: 3 };
/** Points round each band and cap. */
const SIDES = 40;
/** The materials of the band and its studs, as the body's seams are drawn in. */
const MATERIALS = { band: 'Seam', studs: 'Stud' };

const normalise = (v) => {
  const length = Math.hypot(...v) || 1;
  return v.map((x) => x / length);
};

/**
 * The ring round the outline `{ middle: [x, z], half: [x, z] }`: at each of its points, the place on it, which way is
 * out, and which way is along it.
 */
function ringOf({ middle: [mx, mz], half: [hx, hz] }) {
  return Array.from({ length: SIDES }, (_, i) => {
    const a = (i / SIDES) * Math.PI * 2;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const out = normalise([c / hx, 0, s / hz]);
    return { at: [mx + hx * c, 0, mz + hz * s], out, along: normalise([-hx * s, 0, hz * c]) };
  });
}

/** A growing list of corners, each a place, a normal and the skin of the rim nearest it. */
function part() {
  return { positions: [], normals: [], joints: [], weights: [], indices: [] };
}

function addCorner(into, p, n, skin) {
  into.positions.push(...p);
  into.normals.push(...n);
  into.joints.push(...skin.joints);
  into.weights.push(...skin.weights);
  return into.positions.length / 3 - 1;
}

/**
 * Joins two rings of corners of the same length into a strip of faces: facing out of the rings when `upper` lies above
 * `lower`, and up when they're level and `lower` lies outside `upper`.
 */
function strip(into, lower, upper) {
  for (let i = 0; i < lower.length; i++) {
    const j = (i + 1) % lower.length;
    into.indices.push(lower[i], upper[j], lower[j], lower[i], upper[i], upper[j]);
  }
}

/**
 * Adds the band, its studs and the cap to the shoe `primitive` of `mesh`, for each side's outline in `outlines`, the
 * rim of the shoe lying on it at height `rim`; `skinAt` gives the rim's skin nearest a place.
 */
export function finishRims(doc, mesh, primitive, outlines, rim, skinAt) {
  const [band, studs, cap] = [part(), part(), part()];
  const dome = ball(STUD.size / 2, STUD.rings);
  for (const outline of outlines) {
    const ring = ringOf(outline);
    const skins = ring.map(({ at }) => skinAt([at[0], rim, at[2]]));
    const up = [0, 1, 0];
    const outer = (r, y) => [r.at[0] + r.out[0] * RAISE, y, r.at[2] + r.out[2] * RAISE];
    const inner = (r, y) => [r.at[0] - r.out[0] * LIP, y, r.at[2] - r.out[2] * LIP];
    const top = rim + LIP_RISE;
    const bottom = ring.map((r, i) => addCorner(band, outer(r, rim - BAND), r.out, skins[i]));
    const side = ring.map((r, i) => addCorner(band, outer(r, top), r.out, skins[i]));
    strip(band, bottom, side);
    const lipOuter = ring.map((r, i) => addCorner(band, outer(r, top), up, skins[i]));
    const lipInner = ring.map((r, i) => addCorner(band, inner(r, top), up, skins[i]));
    strip(band, lipOuter, lipInner);
    // A lip's inner face, down to the cap, so no gap shows between them from the side.
    const drop = ring.map((r, i) => addCorner(band, inner(r, top), r.out.map((x) => -x), skins[i]));
    const foot = ring.map((r, i) => addCorner(band, inner(r, rim - CAP_DEPTH), r.out.map((x) => -x), skins[i]));
    strip(band, drop, foot);

    const middle = [outline.middle[0], rim - CAP_DEPTH, outline.middle[1]];
    const centre = addCorner(cap, middle, up, skinAt(middle));
    const edge = ring.map((r, i) => addCorner(cap, [r.at[0], rim - CAP_DEPTH, r.at[2]], up, skins[i]));
    for (let i = 0; i < SIDES; i++) cap.indices.push(centre, edge[(i + 1) % SIDES], edge[i]);

    // As many studs as fit `STUD.every` apart, evenly spaced round the band's middle.
    const lengths = ring.map((r, i) => Math.hypot(...ring[(i + 1) % SIDES].at.map((x, k) => x - r.at[k])));
    const total = lengths.reduce((sum, l) => sum + l, 0);
    const count = Math.round(total / STUD.every);
    let [walked, i] = [0, 0];
    for (let s = 0; s < count; s++) {
      const want = ((s + 0.5) / count) * total;
      while (walked + lengths[i] < want) walked += lengths[i++];
      const t = (want - walked) / lengths[i];
      const [r, next] = [ring[i], ring[(i + 1) % SIDES]];
      const centreOf = outer({ at: r.at.map((x, k) => x + (next.at[k] - x) * t), out: r.out }, rim - BAND / 2);
      const axes = [r.along, r.out, up];
      const turn = (v) => [0, 1, 2].map((k) => axes[0][k] * v[0] + axes[1][k] * v[1] + axes[2][k] * v[2]);
      const start = studs.positions.length / 3;
      for (let k = 0; k < dome.positions.length; k += 3) {
        const p = turn(dome.positions.slice(k, k + 3));
        addCorner(studs, p.map((x, j) => x + centreOf[j]), turn(dome.normals.slice(k, k + 3)), skins[i]);
      }
      studs.indices.push(...dome.indices.map((v) => start + v));
    }
  }
  addToShoe(primitive, cap);
  for (const [shape, name] of [[band, MATERIALS.band], [studs, MATERIALS.studs]]) {
    mesh.addPrimitive(primitiveOf(doc, primitive, shape, doc.createMaterial(name)));
  }
}

/** Adds `shape`'s corners and faces to the shoe `primitive`, the rest of their attributes copied from its first vertex. */
function addToShoe(primitive, shape) {
  const count = primitive.getAttribute('POSITION').getCount();
  const corners = shape.positions.length / 3;
  addVertices(primitive, count, Array.from({ length: corners }, () => ({ a: 0, b: 0, t: 0 })));
  const attribute = (name) => primitive.getAttribute(name);
  for (let v = 0; v < corners; v++) {
    attribute('POSITION').setElement(count + v, shape.positions.slice(v * 3, v * 3 + 3));
    attribute('NORMAL').setElement(count + v, shape.normals.slice(v * 3, v * 3 + 3));
    attribute('JOINTS_0').setElement(count + v, shape.joints.slice(v * 4, v * 4 + 4));
    attribute('WEIGHTS_0').setElement(count + v, shape.weights.slice(v * 4, v * 4 + 4));
  }
  const indices = primitive.getIndices().getArray();
  primitive.getIndices().setArray(new Uint32Array([...indices, ...shape.indices.map((v) => count + v)]));
}

/** `shape` as a primitive in `material`, skinned as `like` is. */
function primitiveOf(doc, like, shape, material) {
  const buffer = like.getAttribute('POSITION').getBuffer();
  const accessor = (type, array) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
  const Joints = like.getAttribute('JOINTS_0').getArray().constructor;
  return doc.createPrimitive()
    .setAttribute('POSITION', accessor('VEC3', new Float32Array(shape.positions)))
    .setAttribute('NORMAL', accessor('VEC3', new Float32Array(shape.normals)))
    .setAttribute('JOINTS_0', accessor('VEC4', new Joints(shape.joints)))
    .setAttribute('WEIGHTS_0', accessor('VEC4', new Float32Array(shape.weights)))
    .setIndices(accessor('SCALAR', new Uint32Array(shape.indices)))
    .setMaterial(material);
}
