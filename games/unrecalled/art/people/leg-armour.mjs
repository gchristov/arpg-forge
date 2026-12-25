// U-7's chrome legs made into fitted powered armour, in the style of its feet (foot-armour.mjs): a large plate over
// the front of each thigh, plates down its outer and inner sides and its back, a plate over the outer hip and a domed
// cap over the top of the knee, all raised out of the leg's own surface (raised-plates.mjs) with dark rims and panel
// gaps between them. Each plate's face is machined: pulled part of the way to the smooth surface that best fits the
// leg under it, curved round the leg and straight along it, so it reads as a made plate rather than following every
// muscle. Every new point is skinned as the surface under it, so the plates bend with the hip and knee.
import { plateFit } from './plate-fit.mjs';
import { raisePlates } from './raised-plates.mjs';
import { subdivided } from './subdivide.mjs';

/**
 * The armour, in metres, by height above the ground (`h`) and by the way round the leg (`around`, in degrees: 0 at
 * the front, 90 outward, 180 at the back, -90 inward), on each leg's chrome between its knee and its waist.
 */
export const LEG_ARMOUR = {
  /**
   * The chrome armoured: between `from` and `to` high, at least `midline` out from the body's middle, and skinned at
   * least `chrome` to the bones the model build makes chrome, so no plate runs over where the chrome ends.
   */
  region: { from: 0.555, to: 1.045, midline: 0.012, chrome: 0.6 },
  rim: 0.003,
  /** The panel gap between plates side by side, round the leg. */
  gap: 0.007,
  /**
   * Each plate between two ways round (`around`, going outward from the first) and two heights, raised `lift`, or
   * domed from `lift[0]` at its edge to `lift[1]` in its middle. In order: the front of the thigh, its outer side, its
   * back and its inner side, the outer hip, and a domed plate over the top of the knee, as far down as the chrome goes.
   */
  plates: [
    { around: [-55, 50], height: [0.634, 0.86], lift: 0.0055, corner: 0.008 },
    { around: [50, 125], height: [0.62, 0.84], lift: 0.0055, corner: 0.008 },
    { around: [125, 235], height: [0.62, 0.825], lift: 0.0055, corner: 0.008 },
    { around: [235, 305], height: [0.62, 0.78], lift: 0.0055, corner: 0.008 },
    { around: [45, 135], height: [0.88, 1.02], lift: 0.0055, corner: 0.012 },
    { around: [-55, 50], height: [0.578, 0.626], lift: [0.005, 0.0065], corner: 0.01 },
  ],
  /**
   * How far each plate's face is pulled (`share`, 1 all the way) from the leg's own shape to the smooth surface that
   * best fits the leg under it, keeping it between `lift[0]` and `lift[1]` proud of the leg.
   */
  machined: { share: 0.6, lift: [0.004, 0.0075] },
};

/** Where the intersection of `fields` (each below zero inside) ends, with its corners rounded `r` across. */
const rounded = (r, ...fields) => {
  const q = fields.map((f) => f + r);
  return Math.hypot(...q.map((x) => Math.max(x, 0))) + Math.min(Math.max(...q), 0) - r;
};

/** The way from `a` to `b`, in degrees, between -180 and 180. */
const turn = (a, b) => ((((b - a) % 360) + 540) % 360) - 180;

/**
 * A leg's frame: `h`, `around` and `r` (how far from the leg's axis) of a position, for the leg on `side` (the sign of
 * x) whose axis runs from its `hip` joint to its `knee` joint.
 */
export function legFrame({ side, hip, knee }) {
  return ([x, y, z]) => {
    const t = (y - hip[1]) / (knee[1] - hip[1]);
    const [ax, az] = [hip[0] + (knee[0] - hip[0]) * t, hip[2] + (knee[2] - hip[2]) * t];
    const [forward, outward] = [z - az, (x - ax) * side];
    return { h: y, around: (Math.atan2(outward, forward) * 180) / Math.PI, r: Math.hypot(forward, outward) };
  };
}

/**
 * The armour's plates, as `raisePlates` takes them, for a leg of frame `frame`, their faces machined (see
 * `LEG_ARMOUR.machined`) to the smooth surface that best fits those of the leg's `surface` points (positions) under each.
 */
export function legPlates(frame, a = LEG_ARMOUR, surface = []) {
  return a.plates.map(({ around: [from, to], height: [bottom, top], lift, corner }) => {
    const [middle, half] = [(from + to) / 2, (to - from) / 2];
    const [edgeLift, middleLift] = typeof lift === 'number' ? [lift, lift] : lift;
    const across = (around) => turn(middle, around) / half;
    const up = (h) => (2 * h - top - bottom) / (top - bottom);
    const edge = (p) => {
      const { h, around, r } = frame(p);
      const sideways = ((Math.abs(turn(middle, around)) - half) * Math.PI * r) / 180;
      return rounded(corner, sideways + a.gap / 2, bottom - h, h - top);
    };
    const under = surface.filter((p) => edge(p) < 0).map((p) => {
      const { h, around, r } = frame(p);
      return [across(around), up(h), r];
    });
    const smooth = under.length >= 5 ? plateFit(under) : null;
    const [lowest, highest] = a.machined.lift;
    return {
      edge,
      lift: (p) => {
        const { h, around, r } = frame(p);
        const out = Math.hypot(across(around), up(h));
        const domed = edgeLift + (middleLift - edgeLift) * Math.max(0, 1 - out * out);
        if (!smooth) return domed;
        const machined = domed + a.machined.share * (smooth(across(around), up(h)) - r);
        return Math.min(highest, Math.max(lowest, machined));
      },
      machined: Boolean(smooth),
    };
  });
}

/**
 * The mesh of `vertices` and `triangles` with each of `legs` armoured (see `legFrame` for what a leg holds): its
 * armoured chrome given finer, rounded triangles first, so the plates' edges and corners run smoothly. `chrome(vertex)`
 * is how much the vertex is skinned to the bones the leg's chrome is made of. Points in the same `place(vertex)` (a
 * key) count as one. Returns the mesh, its triangles split into the surface and plates (`triangles`) and the dark
 * walls and rims (`dark`).
 */
export function armouredLegs({ vertices, triangles }, legs, chrome, place, a = LEG_ARMOUR) {
  let mesh = { vertices, triangles };
  const dark = [];
  for (const leg of legs) {
    const frame = legFrame(leg);
    const inside = (v) => {
      const { POSITION: [x, y] } = v;
      return x * leg.side > a.region.midline && y > a.region.from && y < a.region.to && chrome(v) >= a.region.chrome;
    };
    const chosen = (t) => [0, 1, 2].every((k) => inside(mesh.vertices[mesh.triangles[t + k]]));
    mesh = subdivided({ ...mesh, chosen, place: (v) => place(mesh.vertices[v]), curved: true });
    const surface = mesh.vertices.filter(inside).map((v) => v.POSITION);
    const raised = raisePlates({ ...mesh, inside, plates: legPlates(frame, a, surface), rim: a.rim });
    dark.push(...raised.dark);
    mesh = raised;
  }
  return { ...mesh, dark };
}
