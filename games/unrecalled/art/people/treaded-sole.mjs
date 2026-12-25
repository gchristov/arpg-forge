// A treaded sole round the bottom of a foot: a band a little wider than the foot, from its underside up to `top`, its
// side cut with short upright grooves, deeper at the toe and heel, and a ledge on top running back into the foot. It's
// made of flat faces, so its edges stay crisp, each point skinned as the foot's surface beside it.

/**
 * The sole, in metres: its `top` above the foot's underside, how far `out` it stands past the foot's widest, and a
 * groove every `pitch` along its side, `width` wide, from its bottom up to `top`, `depth` deep along the foot's sides
 * and at its ends. Its ledge reaches `into` the foot past its surface. The foot's outline is found in `bins` slices
 * round its middle, smoothed `smooth` times.
 */
export const SOLE = {
  top: 0.013,
  out: 0.0025,
  pitch: 0.009,
  groove: { width: 0.0032, top: 0.0085, depth: [0.0012, 0.003] },
  into: 0.002,
  bins: 120,
  smooth: 3,
};

/** How far below its underside, in metres, the sole starts, so the foot's own underside never shows past it. */
const SINK = 0.0004;
/**
 * How high above the floor, in metres, the sole's bottom and the foot inside it sit: anything of U-7 below the floor is
 * drawn through it as U-7's see-through outline. The sole's points are never lower than the floor, whatever `SINK`
 * and the toe's curl make of them.
 */
export const ABOVE_FLOOR = 0.001;
/** How many steps its outline is measured in, to space its grooves evenly along it. */
const STEPS = 2000;

/**
 * The outline round `centre` (s, c) of the points (`{ s, c }`), as their farthest out in each slice round it, filled
 * in where a slice holds none and smoothed: a function from an angle to a point on it.
 */
function outlineOf(points, centre, { bins, smooth }) {
  let radius = new Array(bins).fill(-1);
  const binOf = (angle) => ((Math.floor(((angle + Math.PI) / (2 * Math.PI)) * bins) % bins) + bins) % bins;
  for (const { s, c } of points) {
    const i = binOf(Math.atan2(c - centre[1], s - centre[0]));
    radius[i] = Math.max(radius[i], Math.hypot(s - centre[0], c - centre[1]));
  }
  const known = radius.flatMap((r, i) => (r >= 0 ? [i] : []));
  radius = radius.map((r, i) => {
    if (r >= 0) return r;
    const before = known.findLast((k) => k < i) ?? known[known.length - 1] - bins;
    const after = known.find((k) => k > i) ?? known[0] + bins;
    const at = (k) => radius[(k + bins) % bins];
    return at(before) + ((at(after) - at(before)) * (i - before)) / (after - before);
  });
  for (let pass = 0; pass < smooth; pass++) {
    radius = radius.map((r, i) => (radius[(i + bins - 1) % bins] + r * 2 + radius[(i + 1) % bins]) / 4);
  }
  return (angle) => {
    const f = ((angle + Math.PI) / (2 * Math.PI)) * bins - 0.5;
    const i = Math.floor(f);
    const t = f - i;
    const r = radius[((i % bins) + bins) % bins] * (1 - t) + radius[(((i + 1) % bins) + bins) % bins] * t;
    return [centre[0] + r * Math.cos(angle), centre[1] + r * Math.sin(angle)];
  };
}

/** The way out of `outline` at `angle`, square to it, in (s, c). */
function outwardOf(outline, angle) {
  const e = 1e-3;
  const [a, b] = [outline(angle - e), outline(angle + e)];
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return [(b[1] - a[1]) / length, -(b[0] - a[0]) / length];
}

/**
 * The faces of a treaded sole for a foot of `frame` and `place` (foot-frame.mjs) whose underside is at `underside(s)`,
 * standing on a floor at height `floor`, fitted round `points` of its surface (positions): each face as its three
 * corners' positions and the way it faces.
 */
export function treadedSole({ frame, place, underside, floor, points }, sole = SOLE) {
  const near = points.map((p) => {
    const { s, c, h } = frame(p);
    return { s, c, above: h - underside(s) };
  });
  const band = near.filter(({ above }) => above < sole.top + 0.002);
  const ledge = near.filter(({ above }) => Math.abs(above - sole.top) < 0.003);
  const centre = [0, 1].map((k) => {
    const values = band.map(({ s, c }) => [s, c][k]);
    return (Math.min(...values) + Math.max(...values)) / 2;
  });
  const [foot, top] = [band, ledge].map((set) => outlineOf(set, centre, sole));
  // The foot's underside curls up at its toe and heel, so the sole's bottom stays flat on the ground there, where the
  // foot stands, and the sole grows taller to keep its top `top` above the foot's underside. Stretched that way, the
  // little it starts below the underside reaches further down where the toe curls most, so every height is held at
  // the floor: nothing of the sole lies below it, however far the toe curls.
  const bottomAt = floor + ABOVE_FLOOR;
  const heightAt = (s, up) => {
    const bottom = Math.min(underside(s), bottomAt);
    return Math.max(floor, bottom + (up * (underside(s) + sole.top - bottom)) / sole.top);
  };
  const angles = Array.from({ length: STEPS + 1 }, (_, i) => -Math.PI + (2 * Math.PI * i) / STEPS);
  const outer = (angle) => {
    const [p, n] = [foot(angle), outwardOf(foot, angle)];
    return [p[0] + n[0] * sole.out, p[1] + n[1] * sole.out];
  };
  const run = [0];
  for (let i = 1; i <= STEPS; i++) {
    const [a, b] = [outer(angles[i - 1]), outer(angles[i])];
    run.push(run[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const length = run[STEPS];
  const angleAt = (along) => {
    const l = ((along % length) + length) % length;
    let [lo, hi] = [0, STEPS];
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (run[mid] <= l) lo = mid;
      else hi = mid;
    }
    return angles[lo] + ((angles[hi] - angles[lo]) * (l - run[lo])) / (run[hi] - run[lo] || 1);
  };
  // A point of the sole `along` its outline, `inward` of its outer face, `up` above its underside.
  const at = (along, inward, up) => {
    const angle = angleAt(along);
    const [p, n] = [outer(angle), outwardOf(foot, angle)];
    const [s, c] = [p[0] - n[0] * inward, p[1] - n[1] * inward];
    return place({ s, c, h: heightAt(s, up) });
  };
  const ledgeAt = (along, up) => {
    const angle = angleAt(along);
    const [p, n] = [top(angle), outwardOf(top, angle)];
    const [s, c] = [p[0] - n[0] * sole.into, p[1] - n[1] * sole.into];
    return place({ s, c, h: heightAt(s, up) });
  };
  const depthAt = (along) => {
    const n = outwardOf(foot, angleAt(along));
    const [side, end] = sole.groove.depth;
    return side + (end - side) * n[0] * n[0];
  };
  const toWorld = (along, inward, up, [ds, dc, dh]) => {
    const angle = angleAt(along);
    const [p, n] = [outer(angle), outwardOf(foot, angle)];
    const [s, c] = [p[0] - n[0] * inward, p[1] - n[1] * inward];
    const [from, to] = [place({ s, c, h: 0 }), place({ s: s + ds, c: c + dc, h: dh })];
    return to.map((x, k) => x - from[k]);
  };
  const outwardAt = (along) => {
    const n = outwardOf(foot, angleAt(along));
    return toWorld(along, 0, 0, [n[0], n[1], 0]);
  };
  const alongAt = (along) => toWorld(along, 0, 0, [...tangentOf(along), 0]);
  const tangentOf = (along) => {
    const n = outwardOf(foot, angleAt(along));
    return [-n[1], n[0]];
  };

  const faces = [];
  const quad = (a, b, c, d, facing) => faces.push({ corners: [a, b, c], facing }, { corners: [a, c, d], facing });
  const count = Math.round(length / sole.pitch);
  const pitch = length / count;
  const { width, top: grooveTop } = sole.groove;
  const [low, high] = [-SINK, sole.top];
  for (let k = 0; k < count; k++) {
    const middle = k * pitch;
    const [start, end, next] = [middle - width / 2, middle + width / 2, middle + pitch - width / 2];
    const ribMiddle = middle + pitch / 2;
    const depth = depthAt(middle);
    const wall = (from, fromIn, to, toIn, facing) => quad(at(from, fromIn, low), at(to, toIn, low), at(to, toIn, grooveTop), at(from, fromIn, grooveTop), facing);
    wall(start, 0, start, depth, alongAt(start));
    wall(start, depth, end, depth, outwardAt(middle));
    wall(end, depth, end, 0, alongAt(end).map((x) => -x));
    wall(end, 0, ribMiddle, 0, outwardAt((end + ribMiddle) / 2));
    wall(ribMiddle, 0, next, 0, outwardAt((ribMiddle + next) / 2));
    quad(at(start, depth, grooveTop), at(end, depth, grooveTop), at(end, 0, grooveTop), at(start, 0, grooveTop), [0, -1, 0]);
    for (const [from, to] of [[start, middle], [middle, ribMiddle], [ribMiddle, start + pitch]]) {
      quad(at(from, 0, grooveTop), at(to, 0, grooveTop), at(to, 0, high), at(from, 0, high), outwardAt((from + to) / 2));
      quad(at(from, 0, high), at(to, 0, high), ledgeAt(to, high), ledgeAt(from, high), [0, 1, 0]);
    }
  }
  return faces;
}
