// U-7's chrome legs and waist made into fitted powered armour, in the style of its feet (foot-armour.mjs): a large
// plate over the front of each thigh, plates down its outer and inner sides and its back, a plate over the outer hip,
// a domed cap over the top of the knee and a belt of segments round the waist, all raised out of the body's own
// surface (raised-plates.mjs) with dark rims and panel gaps between them, their faces machined (ring-plates.mjs).
// Every new point is skinned as the surface under it, so the plates bend with the hip and knee.
import { raisePlates } from './raised-plates.mjs';
import { ringPlates } from './ring-plates.mjs';
import { subdivided } from './subdivide.mjs';

/**
 * The armour, in metres, by height above the ground (`h`) and by the way round the leg (`around`, in degrees: 0 at
 * the front, 90 outward, 180 at the back, -90 inward), on each leg's chrome from its knee up to its waist.
 */
export const LEG_ARMOUR = {
  /**
   * The chrome armoured: between `from` and `to` high, and skinned at least `chrome` to the bones the model build
   * makes chrome, so no plate runs over where the chrome ends.
   */
  region: { from: 0.555, to: 1.075, chrome: 0.6 },
  rim: 0.003,
  /** The panel gap between plates side by side, round the leg, and down the body's middle. */
  gap: 0.007,
  /**
   * Each plate between two ways round (`around`, going outward from the first) and two heights, raised `lift`, or
   * domed from `lift[0]` at its edge to `lift[1]` in its middle. In order: the front of the thigh, its outer side, its
   * back and its inner side, the outer hip, and a domed plate over the top of the knee, as far down as the chrome goes.
   * The thigh plates' lower corners and the knee plate's upper ones are nearly square, so the gaps between them meet
   * squarely where the knee plate ends beside the side plates.
   */
  plates: [
    { around: [-55, 50], height: [0.634, 0.86], lift: 0.0055, corner: [0.002, 0.008] },
    { around: [50, 125], height: [0.62, 0.84], lift: 0.0055, corner: [0.002, 0.008] },
    { around: [125, 235], height: [0.62, 0.825], lift: 0.0055, corner: [0.002, 0.008] },
    { around: [235, 305], height: [0.62, 0.78], lift: 0.0055, corner: [0.002, 0.008] },
    { around: [45, 135], height: [0.88, 0.972], lift: 0.0055, corner: 0.012 },
    { around: [-55, 50], height: [0.578, 0.626], lift: [0.005, 0.0065], corner: [0.01, 0.002] },
  ],
  /**
   * A belt of segments round the waist, each leg's half of it in that leg's frame, from the middle of the front (where
   * the body's middle stops it) round the outside to the middle of the back: its side segment over the hip plate, as
   * wide, and each segment as high as the chrome goes there, lower at the front.
   */
  belt: [
    { around: [-90, 0], height: [0.984, 1.014], lift: 0.0055, corner: 0.002 },
    { around: [0, 45], height: [0.984, 1.022], lift: 0.0055, corner: 0.002 },
    { around: [45, 135], height: [0.984, 1.04], lift: 0.0055, corner: 0.002 },
    { around: [135, 190], height: [0.984, 1.042], lift: 0.0055, corner: 0.002 },
    { around: [190, 270], height: [0.984, 1.042], lift: 0.0055, corner: 0.002 },
  ],
  /**
   * How far each plate's face is pulled (`share`, 1 all the way) from the leg's own shape to the smooth surface that
   * best fits the leg under it, keeping it between `lift[0]` and `lift[1]` proud of the leg.
   */
  machined: { share: 0.9, lift: [0.004, 0.0075] },
};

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
 * The armour's plates and belt segments, as `raisePlates` takes them, for `leg`, each kept on its side of the body's
 * middle, their faces machined (see `LEG_ARMOUR.machined`) to the smooth surface that best fits those of the leg's
 * `surface` points (positions) under each.
 */
export function legPlates(leg, a = LEG_ARMOUR, surface = []) {
  return ringPlates(legFrame(leg), { ...a, plates: [...a.plates, ...a.belt] }, surface, ([x]) => a.gap / 2 - x * leg.side);
}

/**
 * The mesh of `vertices` and `triangles` with `legs` armoured (see `legFrame` for what a leg holds): its armoured
 * chrome given finer, rounded triangles first, so the plates' edges and corners run smoothly. `chrome(vertex)` is how
 * much the vertex is skinned to the bones the legs' chrome is made of. Points in the same `place(vertex)` (a key)
 * count as one. Returns the mesh, its triangles split into the surface and plates (`triangles`) and the dark walls
 * and rims (`dark`).
 */
export function armouredLegs({ vertices, triangles }, legs, chrome, place, a = LEG_ARMOUR) {
  const inside = (v) => {
    const y = v.POSITION[1];
    return y > a.region.from && y < a.region.to && chrome(v) >= a.region.chrome;
  };
  const chosen = (t) => [0, 1, 2].every((k) => inside(vertices[triangles[t + k]]));
  const mesh = subdivided({ vertices, triangles, chosen, place: (v) => place(vertices[v]), curved: true });
  const surface = mesh.vertices.filter(inside).map((v) => v.POSITION);
  return raisePlates({ ...mesh, inside, plates: legs.flatMap((leg) => legPlates(leg, a, surface)), rim: a.rim });
}
