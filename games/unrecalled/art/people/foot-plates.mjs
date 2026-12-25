// U-7's smooth feet made to read as fitted armour: overlapping plates (lames) over the front of each foot, each rising
// from flush at its back to a hard lip a little proud of the next. They're raised out of the foot's own surface
// (raised-plates.mjs), in its own material, so they draw with it.
import { cutAlong, lifted } from './raised-plates.mjs';
import { readMesh, writeMesh } from './skinned-mesh.mjs';

/**
 * The lames, in metres along the foot's long axis from its ball: where the first starts, and the lip of each; how far
 * each lip stands proud; how far back a lip curves towards the sides (by the square of the distance from the axis);
 * and between which heights above the ground the lames grow from nothing to their whole, so they end on the sides
 * above the sole.
 */
export const LAMES = { start: -0.05, lips: [-0.028, -0.006, 0.016], proud: 0.0025, bend: 4, fade: [0.009, 0.017] };

const smooth = (t) => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

/**
 * Raises the plates on the skinned body `primitive`, for each of `feet`: its `side` (the sign of x), its long `axis`
 * (`footAxis`), its `ball` along z and its `ground`, where `isFoot(vertex)` says a vertex is part of a foot.
 */
export function addFootPlates(primitive, feet, isFoot) {
  let mesh = readMesh(primitive);
  const lifts = [];
  const surface = new Map();
  for (const foot of feet) {
    const onSide = (v) => Math.sign(v.POSITION[0]) === foot.side;
    const chosenBy = (test) => (t) => [0, 1, 2].every((k) => test(mesh.vertices[mesh.triangles[t + k]]));
    const { at, along } = foot.axis;
    const sBall = (foot.ball - at[1]) / along[1];
    const lameAt = ([x, , z]) => {
      const [dx, dz] = [x - at[0], z - at[1]];
      const across = dx * along[1] - dz * along[0];
      return dx * along[0] + dz * along[1] - sBall + LAMES.bend * across * across;
    };
    const grown = ([, y]) => smooth((y - foot.ground - LAMES.fade[0]) / (LAMES.fade[1] - LAMES.fade[0]));
    const cuts = [];
    for (const lip of LAMES.lips) {
      const cut = cutAlong({ ...mesh, chosen: chosenBy((v) => isFoot(v) && onSide(v)), edge: (p) => lameAt(p) - lip });
      cuts.push(cut);
      for (const [i, n] of cut.surface) surface.set(i, n);
      mesh = cut;
    }
    lifts.push((i, v) => {
      if (!isFoot(v) || !onSide(v)) return 0;
      if (cuts.some((c) => c.foot.has(i) || c.wallFoot.has(i))) return 0;
      if (cuts.some((c) => c.lip.has(i) || c.wallTop.has(i))) return LAMES.proud * grown(v.POSITION);
      const s = lameAt(v.POSITION);
      const k = LAMES.lips.findIndex((lip) => s < lip);
      if (k < 0) return 0;
      const from = k === 0 ? LAMES.start : LAMES.lips[k - 1];
      return s < from ? 0 : LAMES.proud * grown(v.POSITION) * ((s - from) / (LAMES.lips[k] - from));
    });
  }
  writeMesh(primitive, { vertices: lifted(mesh.vertices, (i, v) => lifts.reduce((sum, lift) => sum + lift(i, v), 0), surface), triangles: mesh.triangles });
}
