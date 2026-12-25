// A foot's own frame, to lay out what's added to it: `s` along its long axis from its ball (forward), `c` across it
// (outward), `h` above the ground and `above` above the foot's underside there, which isn't flat: the heel and toes
// stand a little off the ground.

/**
 * A foot's frame: `s`, `c` and `h` of a position, for the foot on `side` (the sign of x) whose long `axis` runs through
 * its ball at `ball` along z, standing on `ground`; and `place`, the position at `s`, `c` and `h`.
 */
export function footFrame({ side, axis: { at, along }, ball, ground }) {
  const sBall = (ball - at[1]) / along[1];
  const frame = ([x, y, z]) => {
    const [dx, dz] = [x - at[0], z - at[1]];
    return { s: dx * along[0] + dz * along[1] - sBall, c: (dx * along[1] - dz * along[0]) * side, h: y - ground };
  };
  const place = ({ s, c, h }) => {
    const [forward, across] = [s + sBall, c * side];
    return [at[0] + forward * along[0] + across * along[1], ground + h, at[1] + forward * along[1] - across * along[0]];
  };
  return { frame, place };
}

/**
 * How the underside is mapped: in slices `cell` long, from the points facing down by at least `facing`, lower than
 * `lowest` and within `middle` of the foot's axis, blurred `blur` times.
 */
const UNDERSIDE = { cell: 0.005, facing: 0.5, lowest: 0.035, middle: 0.025, blur: 2 };

/**
 * How high the underside of a foot of `frame` stands at each `s` along it, from those of `vertices` that `inside` says
 * yes to: the lowest of those facing down near its middle, in each slice along it, carried on past its ends and
 * blurred, so it runs smoothly.
 */
export function undersideOf(vertices, frame, inside, how = UNDERSIDE) {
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

/**
 * Skins a point at `position` as the surface of `vertices` round it: the skin weights of its `count` nearest, mixed by
 * how near they are, and the other attributes of the nearest.
 */
export function skinnedLike(vertices, count = 4) {
  return (position) => {
    const nearest = [];
    for (const v of vertices) {
      const d = (v.POSITION[0] - position[0]) ** 2 + (v.POSITION[1] - position[1]) ** 2 + (v.POSITION[2] - position[2]) ** 2;
      if (nearest.length < count || d < nearest[nearest.length - 1].d) {
        nearest.push({ v, d });
        nearest.sort((a, b) => a.d - b.d);
        if (nearest.length > count) nearest.pop();
      }
    }
    const shares = new Map();
    for (const { v, d } of nearest) {
      const share = 1 / (Math.sqrt(d) + 1e-4);
      v.JOINTS_0.forEach((j, k) => shares.set(j, (shares.get(j) ?? 0) + v.WEIGHTS_0[k] * share));
    }
    const first = nearest[0].v;
    const strongest = [...shares].filter(([, w]) => w > 0).sort((x, y) => y[1] - x[1]).slice(0, first.JOINTS_0.length);
    const total = strongest.reduce((sum, [, w]) => sum + w, 0);
    return {
      ...first,
      POSITION: position,
      JOINTS_0: first.JOINTS_0.map((_, k) => strongest[k]?.[0] ?? 0),
      WEIGHTS_0: first.WEIGHTS_0.map((_, k) => (strongest[k] ? strongest[k][1] / total : 0)),
    };
  };
}
