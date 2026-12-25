// U-7's chrome above the waist made into fitted powered armour, in the style of its legs (leg-armour.mjs): many small
// angular panels over its chest and upper back, layered lames over each shoulder, segments round the wrist end of each
// forearm and over the back of each hand, and a brow plate and cheek panel lines on its face, all raised out of the
// body's own surface (raised-plates.mjs) with dark rims and panel gaps between them, their faces machined flat over the
// muscles and tendons of the chest, back, shoulders, forearms and hands (ring-plates.mjs). Every new point is skinned
// as the surface under it, so the plates bend with the body.
// The body is modelled standing with its arms held out straight along x.
import { raisePlates } from './raised-plates.mjs';
import { mirrored, ringPlates, surfaceSamples, turn } from './ring-plates.mjs';
import { subdivided } from './subdivide.mjs';

/**
 * The armour, in metres, by region. Each region armours the points at least `clear` inside its chrome (see
 * `armouredUpperBody`), given finer, rounded triangles first: `subdivide.times` times all over, then once within
 * `subdivide.near` of a plate's edge or a line, where the outlines and corners need them. Its plates are laid out
 * round a part of the body (see `ringPlates` for what a plate holds): `h` is the height for the chest and the face, and
 * the distance out from the body's middle for the arms; `around` is in degrees, 0 at the front and 90 towards +x round
 * the body and the head, and 0 on top and 90 to the front round an arm.
 */
export const UPPER_ARMOUR = {
  rim: 0.003,
  gap: 0.007,
  /**
   * How far each machined plate's face is pulled to the smooth surface under it (all the way, so no muscle shows in
   * its shape where the lift allows), and how proud it stays.
   */
  machined: { share: 1, lift: [0.004, 0.0075] },
  /**
   * Round the body's upright axis, `axis` deep, kept within `reach` of the middle so they stay off the shoulders. Over
   * the chest: a plate down the sternum, its foot cut to a point, a pectoral panel either side of it, its foot cut at an
   * angle, a plate over each collarbone, and two rows of short segments across the chrome below them. Over the back: a
   * column of three segments either side of the spine and two over each shoulder blade. Each is laid out for the left side (x above zero) and mirrored, except those marked `middle`.
   */
  chest: {
    clear: 0.004,
    subdivide: { times: 1, near: 0.006 },
    axis: -0.02,
    reach: 0.138,
    plates: [
      { around: [-13, 13], height: [1.452, 1.53], lift: 0.006, corner: 0.003, chamfer: [0.012, 0], middle: true },
      { around: [13, 60], height: [1.452, 1.5], lift: 0.0055, corner: 0.003, chamfer: [0.01, 0] },
      { around: [13, 50], height: [1.507, 1.532], lift: 0.0055, corner: 0.003, chamfer: [0, 0.008] },
      ...[[0, 17], [17, 34], [34, 50]].flatMap((around) => [
        { around, height: [1.428, 1.446], lift: 0.005, corner: 0.002 },
        { around, height: [1.405, 1.422], lift: 0.005, corner: 0.002 },
      ]),
      { around: [154, 180], height: [1.405, 1.442], lift: 0.0055, corner: 0.003 },
      { around: [154, 180], height: [1.448, 1.488], lift: 0.0055, corner: 0.003 },
      { around: [154, 180], height: [1.494, 1.535], lift: 0.0055, corner: 0.003, chamfer: [0, 0.008] },
      { around: [110, 148], height: [1.405, 1.44], lift: 0.0055, corner: 0.003 },
      { around: [110, 148], height: [1.446, 1.482], lift: 0.0055, corner: 0.003, chamfer: [0, 0.012] },
    ],
  },
  /**
   * Round each upper arm: a domed pauldron over the shoulder and two lames beyond it, each a little lower than the one
   * before, out to where the chrome ends.
   */
  shoulders: {
    plates: [
      { around: [-88, 88], height: [0.168, 0.185], lift: [0.0055, 0.0068], corner: 0.004 },
      { around: [-80, 80], height: [0.191, 0.205], lift: 0.0058, corner: 0.003 },
      { around: [-70, 70], height: [0.211, 0.225], lift: 0.0052, corner: 0.003 },
    ],
  },
  /**
   * Round each forearm's wrist end and hand: three segments on its outer side and two inside, and two over the back of
   * the hand.
   */
  arms: {
    clear: 0.004,
    subdivide: { times: 0, near: 0.01 },
    forearm: [
      { around: [-75, 75], height: [0.617, 0.638], lift: 0.0055, corner: 0.003 },
      { around: [-75, 75], height: [0.644, 0.665], lift: 0.0055, corner: 0.003 },
      { around: [-75, 75], height: [0.671, 0.686], lift: 0.0055, corner: 0.003 },
      { around: [112, 248], height: [0.628, 0.651], lift: 0.0055, corner: 0.003 },
      { around: [112, 248], height: [0.657, 0.68], lift: 0.0055, corner: 0.003 },
    ],
    /** The back of the hand, between the wrist and the knuckles, whose fingers bend into a fist. */
    hand: [
      { around: [-60, 60], height: [0.722, 0.76], lift: 0.005, corner: 0.003, chamfer: [0.008, 0] },
      { around: [-60, 60], height: [0.766, 0.806], lift: 0.005, corner: 0.003, chamfer: [0, 0.008] },
    ],
  },
  /**
   * Round the head's upright axis, `axis` deep: a plate across the brow, and a panel line down each cheek, laid out for
   * the left side and mirrored.
   */
  face: {
    clear: 0.004,
    subdivide: { times: 1, near: 0.01 },
    axis: -0.01,
    plates: [{ around: [-40, 40], height: [1.714, 1.75], lift: 0.005, corner: 0.014, middle: true }],
    lines: [{ around: [37.5, 39.2], height: [1.615, 1.67] }],
  },
};

/** A frame round the body's upright axis at depth `axis`: `h` is the height, `around` 0 at the front, 90 towards +x. */
export const uprightFrame = (axis) => ([x, y, z]) => ({
  h: y,
  around: (Math.atan2(x, z - axis) * 180) / Math.PI,
  r: Math.hypot(x, z - axis),
});

/**
 * A frame round the arm on `side` (the sign of x) whose axis runs from joint `from` to joint `to`, out along x: `h`
 * is how far out from the body's middle, `around` 0 on top and 90 to the front.
 */
export const armFrame = ({ side, from, to }) => ([x, y, z]) => {
  const t = (x - from[0]) / (to[0] - from[0]);
  const [up, forward] = [y - (from[1] + (to[1] - from[1]) * t), z - (from[2] + (to[2] - from[2]) * t)];
  return { h: x * side, around: (Math.atan2(forward, up) * 180) / Math.PI, r: Math.hypot(up, forward) };
};

/**
 * The panel `lines`, laid out round `frame` as plates are, as strips between the edges `raisePlates` takes, each side
 * an edge of its own so a strip narrower than a triangle is still cut.
 */
const ringLines = (frame, lines) => lines.map(({ around: [from, to], height: [bottom, top] }) => {
  const [middle, half] = [(from + to) / 2, (to - from) / 2];
  const sideways = (p, way) => {
    const { around, r } = frame(p);
    return ((way * turn(middle, around) - half) * Math.PI * r) / 180;
  };
  return { edges: [(p) => sideways(p, 1), (p) => sideways(p, -1), (p) => bottom - frame(p).h, (p) => frame(p).h - top] };
});

/**
 * The mesh of `vertices` and `triangles` with `plates(surface)` raised out of it, and `lines` cut into it, among the
 * points `inside` says yes to, given finer, rounded triangles first: `subdivide.times` times, then, if `subdivide.near`
 * is given, once within that of a plate's edge or a line, where the outlines and corners need them; `surface` holds the
 * points' positions, for machining. Points in the same `place(vertex)` (a key) count as one.
 */
function armoured({ vertices, triangles }, { inside, subdivide, plates, lines = [], place, rim }) {
  const outlines = plates([]).map((plate) => (p) => Math.abs(plate.edge(p)));
  const strips = lines.map((line) => (p) => Math.max(...line.edges.map((edge) => edge(p))));
  const nearEdge = (v) => [...outlines, ...strips].some((distance) => distance(v.POSITION) < subdivide.near);
  const rounds = [...Array(subdivide.times).fill(inside), ...(subdivide.near ? [(v) => inside(v) && nearEdge(v)] : [])];
  let mesh = { vertices, triangles };
  for (const chosenPoint of rounds) {
    const at = mesh;
    const corners = (t) => [0, 1, 2].map((k) => at.vertices[at.triangles[t + k]]);
    const chosen = (t) => corners(t).every(inside) && corners(t).some(chosenPoint);
    mesh = subdivided({ ...at, chosen, place: (v) => place(at.vertices[v]), curved: true });
  }
  const surface = surfaceSamples(mesh, inside);
  return raisePlates({ ...mesh, inside, plates: plates(surface), lines, rim });
}

/**
 * The mesh of `vertices` and `triangles` with its chest, shoulders, arms, hands and face armoured, for a `body` of
 * `arms` (each with its `side`, the sign of x, and the places of its `upperarm`, `lowerarm`, `hand` and `knuckle`
 * joints). `chrome` gives, for each region (`chest`, which takes in the shoulders, `arms` and `face`), how far inside
 * its chrome a vertex lies, in metres, below zero outside it, as the model build splits it off. Points in the same
 * `place(vertex)` (a key) count as one. Returns the mesh, its triangles split into the surface and plates
 * (`triangles`) and the dark walls, rims and lines (`dark`).
 */
export function armouredUpperBody(mesh, { arms }, chrome, place, a = UPPER_ARMOUR) {
  const layout = { gap: a.gap, machined: a.machined };
  const dark = [];
  const pass = (region, inside, plates, lines) => {
    const raised = armoured(mesh, { inside, subdivide: region.subdivide, plates, lines, place, rim: a.rim });
    for (const v of raised.dark) dark.push(v);
    mesh = raised;
  };
  const chest = a.chest;
  pass(chest, (v) => chrome.chest(v) >= chest.clear, (surface) => [
    ...ringPlates(uprightFrame(chest.axis), { ...layout, plates: mirrored(chest.plates) }, surface, ([x]) => Math.abs(x) - chest.reach),
    ...arms.flatMap((arm) => ringPlates(armFrame({ side: arm.side, from: arm.upperarm, to: arm.lowerarm }), { ...layout, plates: a.shoulders.plates }, surface)),
  ]);
  pass(a.arms, (v) => chrome.arms(v) >= a.arms.clear, (surface) => arms.flatMap((arm) => [
    ...ringPlates(armFrame({ side: arm.side, from: arm.lowerarm, to: arm.hand }), { ...layout, plates: a.arms.forearm }, surface),
    ...ringPlates(armFrame({ side: arm.side, from: arm.hand, to: arm.knuckle }), { ...layout, plates: a.arms.hand }, surface),
  ]));
  const face = a.face;
  const faceFrame = uprightFrame(face.axis);
  pass(face, (v) => chrome.face(v) >= face.clear, () => ringPlates(faceFrame, { gap: a.gap, plates: mirrored(face.plates) }), ringLines(faceFrame, mirrored(face.lines)));
  return { ...mesh, dark };
}
