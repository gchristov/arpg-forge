// U-7's boot: the game's own armoured robot foot, built round the bottom of its glass leg. A flat, chunky sole with
// a bevelled edge, a squared toe cap and an instep plate overlapping like a sabaton's lames, rising into a low cuff
// that hugs the glass, with a studded band at its rim and a cap closing it (boot-band.mjs). Built for the left foot,
// in the body's bind pose: metres, y up, z forward, the left foot at +x.
import { bandOf } from './boot-band.mjs';

/** Points round each ring of the boot. */
const SIDES = 26;
/** In metres: the height of the cuff's rim, where the glass leg comes out of the boot. */
export const RIM = 0.15;
/** In metres: how tall the cuff is, down from the rim, where it stands upright round the glass. */
export const CUFF = 0.03;
/** In metres: how far out of the cuff the boot's upper stands where it meets it, a ledge round its foot. */
const LEDGE = 0.003;
/**
 * The sole, from the middle of the ankle in metres: its toe and heel, where it's widest and its half width there, how
 * much narrower it is at the heel, how square its toe and heel are (2 an ellipse, more squarer), how far out from the
 * ankle it sits, its height and the bevel round its bottom edge.
 */
const SOLE = {
  toe: 0.168, heel: -0.065, widest: 0.09, width: 0.054, heelTaper: 0.05, toeSquare: 4, heelSquare: 4, out: 0.006,
  height: 0.025, bevel: 0.005,
};
/** In metres: how far in from the sole's edge the upper rises. */
const WELT = 0.006;
/** In metres: the upper's wall, rising from the sole to where its edge turns in over the foot, rounded off over `round`. */
const WALL = { height: 0.052, round: 0.01 };
/** In metres: how far the top of the foot bulges up between the toe and the cuff, over the front only. */
const BULGE = 0.008;
/** Where along the upper, from the sole (0) to the cuff (1), its wall ends and its rounded edge turns onto the top. */
const EDGE = { from: 0.15, to: 0.3 };
/**
 * Where along the upper the toe cap and the instep plate end, each standing `step` metres proud of the plate above
 * it, over the front of the foot only.
 */
const LAMES = { at: [0.5, 0.72], step: 0.0025 };
/** How far along the upper each of its rings lies, each list a plate between two lames. */
const PLATES = [[0, EDGE.from, (EDGE.from + EDGE.to) / 2, EDGE.to, 0.5], [0.5, 0.61, 0.72], [0.72, 0.86, 1]];

const smoothstep = (from, to, x) => {
  const s = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return s * s * (3 - 2 * s);
};
const normalise = (v) => {
  const length = Math.hypot(...v) || 1;
  return v.map((x) => x / length);
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const minus = (a, b) => a.map((x, k) => x - b[k]);

/** The angle of each point round a ring, from the front (+z) towards the outside of the left foot (+x). */
const ANGLES = Array.from({ length: SIDES }, (_, i) => (i / SIDES) * Math.PI * 2);

/** The point `[x, z]` at angle `a` round the outline `{ middle: [x, z], half: [x, z] }`, grown by `grow` metres. */
export const onOutline = ({ middle: [mx, mz], half: [hx, hz] }, a, grow = 0) =>
  [mx + (hx + grow) * Math.sin(a), mz + (hz + grow) * Math.cos(a)];

/** The point `[x, z]` at angle `a` round the edge of the sole under the ankle `[mx, mz]`, `inset` metres in. */
function onSole([mx, mz], a, inset) {
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const front = c >= 0;
  const square = front ? SOLE.toeSquare : SOLE.heelSquare;
  const along = Math.sign(c) * Math.abs(c) ** (2 / square);
  const across = Math.sign(s) * Math.abs(s) ** (2 / square);
  const length = (front ? SOLE.toe - SOLE.widest : SOLE.widest - SOLE.heel) - inset;
  const width = (SOLE.width - inset) * (1 - SOLE.heelTaper * Math.max(0, -along));
  return [mx + SOLE.out + across * width, mz + SOLE.widest + along * length];
}

/** A growing part: corners with their normals, and triangles. */
const part = () => ({ positions: [], normals: [], indices: [] });

function addCorner(into, p, n) {
  into.positions.push(...p);
  into.normals.push(...n);
  return into.positions.length / 3 - 1;
}

/** Adds a ring of corners, `at(a)` and `normal(a)` at each angle, returning their numbers. */
const ring = (into, at, normal) => ANGLES.map((a) => addCorner(into, at(a), normal(a)));

/**
 * Joins two rings of corners into a strip of faces, where `keep(i)` (all by default) takes the face from point `i` to
 * the next: facing out when `upper` lies above `lower`, and up when they're level and `lower` lies outside `upper`.
 */
function strip(into, lower, upper, keep = () => true) {
  for (let i = 0; i < SIDES; i++) {
    if (!keep(i)) continue;
    const j = (i + 1) % SIDES;
    into.indices.push(lower[i], lower[j], upper[j], lower[i], upper[j], upper[i]);
  }
}

/** Closes a level ring with a fan from `middle`, facing up, or down when `down`. */
function fan(into, edge, middle, normal, down) {
  const centre = addCorner(into, middle, normal);
  for (let i = 0; i < SIDES; i++) {
    const j = (i + 1) % SIDES;
    into.indices.push(...(down ? [centre, edge[j], edge[i]] : [centre, edge[i], edge[j]]));
  }
}

const lerp = (p, q, t) => p.map((x, k) => x + (q[k] - x) * t);
/** The point `t` of the way along the quadratic Bézier curve from `p` to `r`, drawn towards `q`. */
const curve = (p, q, r, t) => lerp(lerp(p, q, t), lerp(q, r, t), t);

/**
 * The boot's upper, at angle `a` and `s` of the way from the sole to the cuff round the outline `outline`: a wall
 * rising from the sole, its edge rounded off onto the top of the foot, which slopes up into the cuff.
 */
function upperSurface(ankle, outline) {
  const top = RIM - CUFF;
  return (a, s) => {
    const [x0, z0] = onSole(ankle, a, WELT);
    const [x3, z3] = onOutline(outline, a, LEDGE);
    const [foot, edge, cuff] = [[x0, SOLE.height, z0], [x0, WALL.height, z0], [x3, top, z3]];
    const middle = lerp(edge, cuff, 0.5);
    middle[1] += BULGE * Math.max(0, Math.cos(a));
    const roundFrom = lerp(edge, foot, WALL.round / Math.hypot(...minus(foot, edge)));
    const roundTo = WALL.round / Math.hypot(...minus(middle, edge)) / 2;
    if (s <= EDGE.from) return lerp(foot, roundFrom, s / EDGE.from);
    if (s <= EDGE.to) return curve(roundFrom, edge, curve(edge, middle, cuff, roundTo), (s - EDGE.from) / (EDGE.to - EDGE.from));
    return curve(edge, middle, cuff, roundTo + (1 - roundTo) * ((s - EDGE.to) / (1 - EDGE.to)));
  };
}

/** The way out of `surface` at `(a, s)`, from the way it runs round and up there. */
function normalOf(surface, a, s) {
  const e = 1e-3;
  const round = minus(surface(a + e, s), surface(a - e, s));
  const up = minus(surface(a, Math.min(1, s + e)), surface(a, Math.max(0, s - e)));
  return normalise(cross(round, up));
}

/** How far a plate stands proud of the plate above it at angle `a`: over the front of the foot only. */
const stepAt = (a) => LAMES.step * smoothstep(0.15, 0.6, Math.cos(a));

/**
 * The left boot round the glass leg whose outline at the cuff, with a gap round it, is `outline`
 * (`{ middle: [x, z], half: [x, z] }`): the boot in U-7's chrome, its band and its studs, each `{ positions, normals,
 * indices }`.
 */
export function bootShape(outline) {
  const boot = part();
  const ankle = outline.middle;
  const level = (y, inset) => (a) => {
    const [x, z] = onSole(ankle, a, inset);
    return [x, y, z];
  };
  const outward = (inset) => (a) => {
    const e = 1e-3;
    const [p, q] = [onSole(ankle, a - e, inset), onSole(ankle, a + e, inset)];
    return normalise([-(q[1] - p[1]), 0, q[0] - p[0]]);
  };
  const up = () => [0, 1, 0];
  const down = () => [0, -1, 0];

  // Each piece has corners of its own, so the edges between them are hard.
  fan(boot, ring(boot, level(0, SOLE.bevel), down), [ankle[0] + SOLE.out, 0, ankle[1] + SOLE.widest], [0, -1, 0], true);
  const bevel = (a) => normalise(outward(0)(a).map((x, k) => x - (k === 1 ? 1 : 0)));
  strip(boot, ring(boot, level(0, SOLE.bevel), bevel), ring(boot, level(SOLE.bevel, 0), bevel));
  strip(boot, ring(boot, level(SOLE.bevel, 0), outward(0)), ring(boot, level(SOLE.height, 0), outward(0)));
  strip(boot, ring(boot, level(SOLE.height, 0), up), ring(boot, level(SOLE.height, WELT), up));

  const surface = upperSurface(ankle, outline);
  // Each plate stands one step proud for every lame above it.
  const plateAt = (plate, s) => (a) => {
    const n = normalOf(surface, a, s);
    const proud = stepAt(a) * (LAMES.at.length - plate);
    return surface(a, s).map((x, k) => x + n[k] * proud);
  };
  PLATES.forEach((along, plate) => {
    const rings = along.map((s) => ring(boot, plateAt(plate, s), (a) => normalOf(surface, a, s)));
    if (plate > 0) {
      // The lame's edge, facing back up the foot, where the plate below stands proud.
      const lame = LAMES.at[plate - 1];
      const edge = (a) => normalise(cross(minus(surface(a + 1e-3, lame), surface(a - 1e-3, lame)), normalOf(surface, a, lame)).map((x) => -x));
      const from = ring(boot, plateAt(plate - 1, lame), edge);
      const to = ring(boot, plateAt(plate, lame), edge);
      strip(boot, from, to, (i) => stepAt(ANGLES[i]) > 0 || stepAt(ANGLES[(i + 1) % SIDES]) > 0);
    }
    for (let k = 1; k < rings.length; k++) strip(boot, rings[k - 1], rings[k]);
  });

  const cuffBottom = RIM - CUFF;
  const atCuff = (grow, y) => (a) => {
    const [x, z] = onOutline(outline, a, grow);
    return [x, y, z];
  };
  const cuffOut = (a) => {
    const { half: [hx, hz] } = outline;
    return normalise([Math.sin(a) / hx, 0, Math.cos(a) / hz]);
  };
  strip(boot, ring(boot, atCuff(LEDGE, cuffBottom), up), ring(boot, atCuff(0, cuffBottom), up));
  strip(boot, ring(boot, atCuff(0, cuffBottom), cuffOut), ring(boot, atCuff(0, RIM), cuffOut));

  const { band, studs, cap } = bandOf(outline, ANGLES, RIM);
  const start = boot.positions.length / 3;
  boot.positions.push(...cap.positions);
  boot.normals.push(...cap.normals);
  boot.indices.push(...cap.indices.map((v) => v + start));
  return { boot, band, studs };
}
