// U-7's smooth feet made into fitted powered armour: segmented plates over the toes, a plate up the instep, a cup round
// the heel, a guard over each ankle, a plate over the front of the ankle and a thicker sole edge, all raised out of the
// foot's own surface (raised-plates.mjs) and set apart by dark rims and panel lines. Every new point is skinned as the
// surface under it, so the armour bends with the foot, and it stands no more than a few millimetres proud, so the foot
// stays slim.
import { raisePlates } from './raised-plates.mjs';
import { subdivided } from './subdivide.mjs';

/**
 * The armour, in metres, in a foot's own frame: `s` along its long axis from its ball (forward), `c` across it
 * (outward), `h` above the ground and `above` above the foot's underside there, which isn't flat: the heel and toes
 * stand a little off the ground. Plates over the front bend back towards the sides by `bend` times the square of `c`,
 * as lames do, so their edges run along `s + bend c²`.
 */
export const ARMOUR = {
  /** Points lower than `below` are armoured; the ankle's, from `from` up and behind `behind`, get finer triangles. */
  below: 0.142,
  ankleRegion: { from: 0.035, behind: -0.07 },
  bend: 4,
  rim: 0.0025,
  /**
   * Each toe plate's back and front edge, rising from `lift[0]` at its back to `lift[1]` at its lip; down to `from`.
   * The gap after the `flex`th is wide and dark, over the crease where the toes bend, so the plates either side of it
   * don't run into each other.
   */
  toes: { edges: [[-0.016, 0.008], [0.019, 0.041], [0.044, 0.07]], flex: 0, from: 0.011, lift: [0.005, 0.006], corner: 0.004 },
  /** Over the top of the foot, from `from` above the underside, so it keeps off the sole under the arch. */
  instep: { front: -0.022, back: -0.11, halfWidth: 0.026, from: 0.03, top: 0.098, lift: 0.0055, corner: 0.006 },
  /** Its front edge at `front` where it's lowest, slanting back by `slant` for each metre up. */
  heel: { front: -0.15, slant: 0.6, from: 0.011, top: 0.052, lift: 0.0055, corner: 0.004 },
  /**
   * An oval on each side, round `at` (s, h), clear of the front and back of the ankle by `clear`, domed from `lift[0]`
   * at its edge to `lift[1]` in its middle.
   */
  ankle: { at: [-0.14, 0.085], radius: [0.026, 0.022], clear: 0.018, lift: [0.005, 0.006] },
  /** Over the front of the ankle's chrome above the instep, in front of `behind` and within `halfWidth` across. */
  shin: { from: 0.113, top: 0.134, behind: -0.135, halfWidth: 0.03, lift: 0.0055, corner: 0.004 },
  /** Thickened outwards (not downwards, so it still stands on the ground) up to `top` above the underside. */
  sole: { top: 0.006, lift: 0.0025 },
  /** Along each side between the heel cup and the toes, at `height` above the underside. */
  line: { height: 0.026, width: 0.0025 },
  /**
   * How the underside is mapped: in slices `cell` long, from the points facing down by at least `facing`, lower than
   * `lowest` and within `middle` of the foot's axis, blurred `blur` times.
   */
  underside: { cell: 0.005, facing: 0.5, lowest: 0.035, middle: 0.025, blur: 2 },
};

/** Where the intersection of `fields` (each below zero inside) ends, with its corners rounded `r` across. */
const rounded = (r, ...fields) => {
  const q = fields.map((f) => f + r);
  return Math.hypot(...q.map((x) => Math.max(x, 0))) + Math.min(Math.max(...q), 0) - r;
};

/**
 * A foot's frame: `s`, `c` and `h` of a position (see `ARMOUR`), for the foot on `side` (the sign of x) whose long
 * `axis` runs through its ball at `ball` along z, standing on `ground`.
 */
export function footFrame({ side, axis: { at, along }, ball, ground }) {
  const sBall = (ball - at[1]) / along[1];
  return ([x, y, z]) => {
    const [dx, dz] = [x - at[0], z - at[1]];
    return { s: dx * along[0] + dz * along[1] - sBall, c: (dx * along[1] - dz * along[0]) * side, h: y - ground };
  };
}

/**
 * How high the underside of a foot of frame `frame` stands at each `s` along it, from those of `vertices` that
 * `inside` says yes to: the lowest of those facing down near its middle, in each slice along it, carried on past its
 * ends and blurred, so it runs smoothly. Mapped along the foot alone, so a line kept a height above it runs evenly
 * along both sides, under the arch's raised inner edge as under the outer one.
 */
export function undersideOf(vertices, frame, inside, how = ARMOUR.underside) {
  const placed = vertices.filter((v) => inside(v) && v.NORMAL[1] < -how.facing).map((v) => frame(v.POSITION))
    .filter(({ c, h }) => h < how.lowest && Math.abs(c) < how.middle);
  const from = Math.min(...placed.map(({ s }) => s));
  const count = Math.ceil((Math.max(...placed.map(({ s }) => s)) - from) / how.cell) + 1;
  let map = new Array(count).fill(Infinity);
  for (const { s, h } of placed) {
    const i = Math.round((s - from) / how.cell);
    map[i] = Math.min(map[i], h);
  }
  const known = map.flatMap((h, i) => (h < Infinity ? [i] : []));
  map = map.map((h, i) => {
    if (h < Infinity) return h;
    const [before, after] = [known.findLast((k) => k < i), known.find((k) => k > i)];
    if (before === undefined || after === undefined) return map[before ?? after];
    return map[before] + ((map[after] - map[before]) * (i - before)) / (after - before);
  });
  for (let pass = 0; pass < how.blur; pass++) {
    map = map.map((h, i) => (map[Math.max(0, i - 1)] + h * 2 + map[Math.min(count - 1, i + 1)]) / 4);
  }
  return (s) => {
    const i = Math.min(count - 1, Math.max(0, (s - from) / how.cell));
    const i0 = Math.min(count - 1, Math.floor(i));
    const i1 = Math.min(count - 1, i0 + 1);
    return map[i0] + (map[i1] - map[i0]) * (i - i0);
  };
}

/** The armour's plates and panel lines, as `raisePlates` takes them, for a foot of frame `frame` (with `above`). */
export function armourPlates(frame, a = ARMOUR) {
  const lame = (p) => {
    const { s, c } = frame(p);
    return s + a.bend * c * c;
  };
  const share = (x) => Math.min(1, Math.max(0, x));
  const toes = a.toes.edges.map(([back, front], i) => ({
    edge: (p) => rounded(a.toes.corner, back - lame(p), i === a.toes.edges.length - 1 ? -1 : lame(p) - front, a.toes.from - frame(p).above),
    lift: (p) => a.toes.lift[0] + (a.toes.lift[1] - a.toes.lift[0]) * share((lame(p) - back) / (front - back)),
  }));
  const instep = {
    edge: (p) => {
      const { s, c, h, above } = frame(p);
      const across = Math.abs(c) - a.instep.halfWidth;
      return rounded(a.instep.corner, lame(p) - a.instep.front, a.instep.back - s, across, a.instep.from - above, h - a.instep.top);
    },
    lift: () => a.instep.lift,
  };
  const heelFront = (above) => a.heel.front - a.heel.slant * (above - a.heel.from);
  const heel = {
    edge: (p) => {
      const { s, h, above } = frame(p);
      return rounded(a.heel.corner, s - heelFront(above), a.heel.from - above, h - a.heel.top);
    },
    lift: () => a.heel.lift,
  };
  const [[s0, h0], [rs, rh]] = [a.ankle.at, a.ankle.radius];
  const oval = (p) => {
    const { s, h } = frame(p);
    return Math.hypot((s - s0) / rs, (h - h0) / rh);
  };
  const ankles = [1, -1].map((outward) => ({
    edge: (p) => Math.max((oval(p) - 1) * Math.min(rs, rh), a.ankle.clear - frame(p).c * outward),
    lift: (p) => a.ankle.lift[0] + (a.ankle.lift[1] - a.ankle.lift[0]) * share(1 - oval(p) ** 2),
  }));
  const shin = {
    edge: (p) => {
      const { s, c, h } = frame(p);
      return rounded(a.shin.corner, a.shin.from - h, h - a.shin.top, a.shin.behind - s, Math.abs(c) - a.shin.halfWidth);
    },
    lift: () => a.shin.lift,
  };
  const sole = {
    edge: (p) => frame(p).above - a.sole.top,
    lift: () => a.sole.lift,
    towards: ([x, , z]) => [x, 0, z],
  };
  // From inside the heel cup's rim to inside the first toe plate's, so it runs on into both.
  const sideLine = {
    edges: [
      (p) => frame(p).above - (a.line.height + a.line.width / 2),
      (p) => a.line.height - a.line.width / 2 - frame(p).above,
      (p) => heelFront(frame(p).above) + a.rim / 2 - frame(p).s,
      (p) => lame(p) - (a.toes.edges[0][0] - a.rim / 2),
    ],
  };
  const [flexFrom, flexTo] = [a.toes.edges[a.toes.flex][1], a.toes.edges[a.toes.flex + 1][0]];
  const flex = {
    edges: [(p) => flexFrom + a.rim / 2 - lame(p), (p) => lame(p) - (flexTo - a.rim / 2), (p) => a.toes.from - frame(p).above],
  };
  return { plates: [...toes, instep, heel, ...ankles, shin, sole], lines: [sideLine, flex] };
}

/**
 * The mesh of `vertices` and `triangles` with each of `feet` armoured (see `footFrame` for what a foot holds): its
 * ankle given finer, rounded triangles first, so the guard's edge runs smoothly. Points in the same `place(vertex)` (a
 * key) count as one. Returns the mesh, its triangles split into the surface and plates (`triangles`) and the dark
 * walls, rims and lines (`dark`).
 */
export function armouredFeet({ vertices, triangles }, feet, place, a = ARMOUR) {
  let mesh = { vertices, triangles };
  const dark = [];
  for (const foot of feet) {
    const onGround = footFrame(foot);
    const inside = (v) => Math.sign(v.POSITION[0]) === foot.side && onGround(v.POSITION).h < a.below;
    const ankle = (v) => {
      const { s, h } = onGround(v.POSITION);
      return inside(v) && h > a.ankleRegion.from && s < a.ankleRegion.behind;
    };
    const chosen = (t) => [0, 1, 2].every((k) => ankle(mesh.vertices[mesh.triangles[t + k]]));
    mesh = subdivided({ ...mesh, chosen, place: (v) => place(mesh.vertices[v]), curved: true });
    const underside = undersideOf(mesh.vertices, onGround, inside, a.underside);
    const frame = (p) => {
      const at = onGround(p);
      return { ...at, above: at.h - underside(at.s) };
    };
    const raised = raisePlates({ ...mesh, inside, ...armourPlates(frame, a), rim: a.rim });
    for (const v of raised.dark) dark.push(v);
    mesh = raised;
  }
  return { ...mesh, dark };
}
