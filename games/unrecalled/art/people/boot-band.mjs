// The top of U-7's boot: a studded band round the cuff's rim, standing a little proud of it with a lip over its top
// edge, and a cap just inside the rim that closes the boot, so the glass leg and what runs in it seem to go on into
// it, and nothing can be seen inside.
import { ball } from '../../../../tools/assets/shapes.mjs';

/** In metres: how tall the band is, down from the rim. */
export const BAND = 0.012;
/** In metres: how far the band stands out from the cuff. */
const RAISE = 0.0015;
/** In metres: how far over the rim, towards the leg, the band's lip reaches. */
const LIP = 0.003;
/** In metres: how far the band's lip rises over the rim. */
const LIP_RISE = 0.0015;
/** In metres: how far under the rim the cap closing the boot sits. */
const CAP_DEPTH = 0.004;
/** In metres: the studs' size and spacing, as the seams' are along the rest of the body. */
const STUD = { size: 0.006, every: 0.03, rings: 3 };

const normalise = (v) => {
  const length = Math.hypot(...v) || 1;
  return v.map((x) => x / length);
};

const part = () => ({ positions: [], normals: [], indices: [] });

function addCorner(into, p, n) {
  into.positions.push(...p);
  into.normals.push(...n);
  return into.positions.length / 3 - 1;
}

/**
 * Joins two rings of corners of the same length into a strip of faces: facing out of the rings when `upper` lies above
 * `lower`, and up when they're level and `lower` lies outside `upper`.
 */
function strip(into, lower, upper) {
  for (let i = 0; i < lower.length; i++) {
    const j = (i + 1) % lower.length;
    into.indices.push(lower[i], lower[j], upper[j], lower[i], upper[j], upper[i]);
  }
}

/**
 * The band, its studs and the cap round the outline `{ middle: [x, z], half: [x, z] }` at the rim's height `rim`, with
 * a point at each of `angles` round it (from the front, +z, towards +x), each `{ positions, normals, indices }`.
 */
export function bandOf({ middle: [mx, mz], half: [hx, hz] }, angles, rim) {
  const [band, studs, cap] = [part(), part(), part()];
  const ring = angles.map((a) => ({
    at: [mx + hx * Math.sin(a), 0, mz + hz * Math.cos(a)],
    out: normalise([Math.sin(a) / hx, 0, Math.cos(a) / hz]),
    along: normalise([hx * Math.cos(a), 0, -hz * Math.sin(a)]),
  }));
  const up = [0, 1, 0];
  const outer = (r, y) => [r.at[0] + r.out[0] * RAISE, y, r.at[2] + r.out[2] * RAISE];
  const inner = (r, y) => [r.at[0] - r.out[0] * LIP, y, r.at[2] - r.out[2] * LIP];
  const top = rim + LIP_RISE;
  strip(band, ring.map((r) => addCorner(band, outer(r, rim - BAND), r.out)), ring.map((r) => addCorner(band, outer(r, top), r.out)));
  strip(band, ring.map((r) => addCorner(band, outer(r, top), up)), ring.map((r) => addCorner(band, inner(r, top), up)));
  // The lip's inner face, down to the cap, so no gap shows between them from the side.
  const inward = (r) => r.out.map((x) => -x);
  // Joined top to bottom, so it faces in, towards the leg.
  strip(band, ring.map((r) => addCorner(band, inner(r, top), inward(r))), ring.map((r) => addCorner(band, inner(r, rim - CAP_DEPTH), inward(r))));

  const edge = ring.map((r) => addCorner(cap, [r.at[0], rim - CAP_DEPTH, r.at[2]], up));
  const centre = addCorner(cap, [mx, rim - CAP_DEPTH, mz], up);
  for (let i = 0; i < ring.length; i++) cap.indices.push(centre, edge[i], edge[(i + 1) % ring.length]);

  // As many studs as fit `STUD.every` apart, evenly spaced round the band's middle.
  const dome = ball(STUD.size / 2, STUD.rings);
  const lengths = ring.map((r, i) => Math.hypot(...ring[(i + 1) % ring.length].at.map((x, k) => x - r.at[k])));
  const total = lengths.reduce((sum, l) => sum + l, 0);
  const count = Math.round(total / STUD.every);
  let [walked, i] = [0, 0];
  for (let s = 0; s < count; s++) {
    const want = ((s + 0.5) / count) * total;
    while (walked + lengths[i] < want) walked += lengths[i++];
    const t = (want - walked) / lengths[i];
    const [r, next] = [ring[i], ring[(i + 1) % ring.length]];
    const centreOf = outer({ at: r.at.map((x, k) => x + (next.at[k] - x) * t), out: r.out }, rim - BAND / 2);
    // Turned so the dome's own axes keep their hand, its faces facing out.
    const axes = [r.along.map((x) => -x), r.out, up];
    const turn = (v) => [0, 1, 2].map((k) => axes[0][k] * v[0] + axes[1][k] * v[1] + axes[2][k] * v[2]);
    const start = studs.positions.length / 3;
    for (let k = 0; k < dome.positions.length; k += 3) {
      const p = turn(dome.positions.slice(k, k + 3));
      addCorner(studs, p.map((x, j) => x + centreOf[j]), turn(dome.normals.slice(k, k + 3)));
    }
    studs.indices.push(...dome.indices.map((v) => start + v));
  }
  return { band, studs, cap };
}
