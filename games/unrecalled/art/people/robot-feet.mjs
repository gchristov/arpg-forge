// U-7's own feet made into smooth robot feet: the gaps between the toes filled into one rounded front, and the veins,
// tendons and knuckles smoothed off, keeping the foot's length, its flat sole and how it bends at the ball. The foot is
// filled into a solid, smoothed (foot-field.mjs), and its own vertices moved onto that solid's surface, so its skinning
// stays as it was. Last, the feet are armoured (foot-armour.mjs).
import { smoothSolid } from './foot-field.mjs';
import { addFootArmour } from './foot-armour.mjs';
import { readMesh, writeMesh } from './skinned-mesh.mjs';
import { subdivided } from './subdivide.mjs';

/** The material the feet's dark lines are drawn in: the one the model build lays the body's seams in. */
const DARK_MATERIAL = 'Seam';

/** How close two corners are, in metres, to count as the same point where the mesh is split for its texture. */
const SAME_PLACE = 1e-5;

/** The bones a foot is skinned to; a vertex mostly on these is part of the foot. */
const FOOT_BONE = /^(foot|ball|toe)/;

/**
 * How high above the lowest point of a foot, in metres, a vertex still counts as part of the sole, and how far down it
 * must face: the sole's edge, facing sideways, is rounded off with the rest.
 */
const SOLE = { height: 0.004, facing: 0.7 };
/** How far, in metres, the smooth solid's surface may lie off the ground under a point of the sole for it to stay put. */
const SOLE_STAYS = 0.0015;

/**
 * How the foot's solid is smoothed, in metres (see `smoothSolid`): gently from the heel to the ball, and from just in
 * front of the ball (`front`, the share of the way from the ball to the tip of the toes where it's all `toes`) closed
 * so far that the toes merge into one rounded front.
 */
export const SMOOTHING = {
  cell: 0.0015,
  foot: { close: 0.01, open: 0.012, blur: 0.004, round: 0.004 },
  toes: { close: 0.04, open: 0.008, blur: 0.005, round: 0.007 },
  front: [-0.3, 0.3],
};
/** How far from its ankle to its ball, as a share, the front of a foot starts that's given finer triangles. */
const SUBDIVIDE_FROM = 0.4;
/** How far either side of its heel and ball, in metres, the points are that tell where the foot's long axis runs. */
const AXIS_SLICE = 0.015;
/** How high above the ground, in metres, the front of the toes is looked for along the foot's axis. */
const PROBE_HEIGHT = 0.03;
/** Room round a foot past the farthest it's closed, in metres, so the box doesn't cut into its solid. */
const MARGIN = 0.01;

/** Steps that move a point onto the surface, and passes that even the points out over it. */
const PROJECT_STEPS = 8;
const EVEN_PASSES = 20;
/** Taubin passes after (shrinking by `LAMBDA`, then growing back by `MU`), rounding off bumps wider than the solid's own. */
const ROUND_PASSES = 60;
const LAMBDA = 0.5;
const MU = -0.53;
/** Rings of points from the ones that stay put over which a point's move grows to its whole, so no crease shows there. */
const FADE_RINGS = 3;

/**
 * How high, in metres, the leg's texture coordinates are all one point: above the top of its chrome ankle, so where
 * the skin's normal map starts again is inside the glass.
 */
const PLAIN_BELOW = 0.2;

/**
 * The `points` ([x, y, z], y up, facing z) of a closed mesh of `triangles`, those that are `moving` (one foot) moved
 * onto the smooth solid the mesh makes round them, smoothed as `smoothing` says for a foot whose ankle is at `ankle`,
 * whose ball is at `ball` and whose toes end at `tip` along z, then spread out evenly over it so its triangles don't
 * bunch where gaps closed. Those that are `sole` keep their height where the solid stands on the ground, and those
 * within `FADE_RINGS` of a point that stays put move only part of the way. Last, bumps a few triangles across are
 * rounded off (Taubin smoothing, which keeps the foot's size), and the foot is stretched back to its own length.
 */
export function smoothFoot({ points, triangles, moving, sole, ankle, ball, tip, smoothing = SMOOTHING }) {
  const movers = points.flatMap((_, v) => (moving[v] ? [v] : []));
  const reach = MARGIN + Math.max(smoothing.foot.close, smoothing.toes.close);
  const min = [0, 1, 2].map((k) => Math.min(...movers.map((v) => points[v][k])) - reach);
  const max = [0, 1, 2].map((k) => Math.max(...movers.map((v) => points[v][k])) + reach);
  const [foot, toes] = [smoothing.foot, smoothing.toes].map((how) => smoothSolid({ points, triangles, min, max, cell: smoothing.cell, ...how }));
  const [from, to] = smoothing.front.map((share) => ball + (tip - ball) * share);
  const toeShare = (q) => {
    const t = Math.min(1, Math.max(0, (q[2] - from) / (to - from)));
    return t * t * (3 - 2 * t);
  };
  // The toes' solid is made even about the foot's own long axis, so the front comes round evenly rather than to a
  // point where the big toe was longest: it's the mean of the solid's distance and that of its mirror image. That
  // ends short of the big toe, so it's stretched from the ball to reach as far as the toes did.
  const axis = footAxis(points, movers, ball);
  const mirror = mirrorAcross(axis);
  const evenToes = (q) => (toes.distance(q) + toes.distance(mirror(q))) / 2;
  const ground = Math.min(...movers.map((v) => points[v][1]));
  const onAxis = (z, y) => [axis.at[0] + ((z - axis.at[1]) * axis.along[0]) / axis.along[1], y, z];
  let toesEnd = ball;
  for (let z = ball; z < tip + MARGIN; z += smoothing.cell / 4) {
    for (let y = ground; y < ground + PROBE_HEIGHT; y += smoothing.cell) if (evenToes(onAxis(z, y)) < 0) toesEnd = z;
  }
  const stretch = (tip - ball) / (toesEnd - ball);
  const unstretched = (q) => (q[2] > ball ? [q[0], q[1], ball + (q[2] - ball) / stretch] : q);
  const distance = (q) => {
    const t = toeShare(q);
    return foot.distance(q) * (1 - t) + evenToes(unstretched(q)) * t;
  };
  const gradient = (q) => {
    const e = smoothing.cell / 2;
    return [0, 1, 2].map((k) => {
      const [a, b] = [-1, 1].map((sign) => q.map((v, j) => (j === k ? v + sign * e : v)));
      return (distance(b) - distance(a)) / (2 * e);
    });
  };
  const towardsOutside = (q) => {
    const g = gradient(q);
    const length = Math.hypot(...g) || 1;
    return g.map((v) => v / length);
  };
  const p = points.map((q) => [...q]);
  // Newton's steps: the mirrored mean isn't a true distance, so each step is scaled by how fast it grows there.
  const onSurface = (q) => {
    for (let step = 0; step < PROJECT_STEPS; step++) {
      const [d, g] = [distance(q), gradient(q)];
      const slope = Math.max(0.25, g[0] * g[0] + g[1] * g[1] + g[2] * g[2]);
      for (let k = 0; k < 3; k++) q[k] -= (d * g[k]) / slope;
    }
  };
  const neighbours = points.map(() => new Set());
  for (let t = 0; t < triangles.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const [a, b] = [triangles[t + k], triangles[t + ((k + 1) % 3)]];
      neighbours[a].add(b);
      neighbours[b].add(a);
    }
  }
  for (const v of movers) onSurface(p[v]);
  // The sole keeps its height only where the smooth solid still stands on the ground there, not under the toes, which
  // rise into the rounded front.
  const flat = sole.map((on, v) => on && moving[v] && Math.abs(p[v][1] - points[v][1]) < SOLE_STAYS);
  const keepHeight = (v) => {
    if (flat[v]) p[v][1] = points[v][1];
  };
  for (const v of movers) keepHeight(v);
  const even = (vertices) => {
    const steps = vertices.map((v) => {
      const around = [...neighbours[v]];
      const pull = [0, 1, 2].map((k) => around.reduce((sum, n) => sum + p[n][k], 0) / around.length - p[v][k]);
      const out = towardsOutside(p[v]);
      const across = pull[0] * out[0] + pull[1] * out[1] + pull[2] * out[2];
      return pull.map((x, k) => (x - across * out[k]) / 2);
    });
    vertices.forEach((v, i) => {
      for (let k = 0; k < 3; k++) p[v][k] += steps[i][k];
      onSurface(p[v]);
      keepHeight(v);
    });
  };
  for (let pass = 0; pass < EVEN_PASSES; pass++) even(movers);
  for (let pass = 0; pass < ROUND_PASSES; pass++) {
    for (const factor of [LAMBDA, MU]) {
      const steps = movers.map((v) => {
        const around = [...neighbours[v]];
        return [0, 1, 2].map((k) => (around.reduce((sum, n) => sum + p[n][k], 0) / around.length - p[v][k]) * factor);
      });
      movers.forEach((v, i) => {
        for (let k = 0; k < 3; k++) p[v][k] += steps[i][k];
        keepHeight(v);
      });
    }
  }
  // Back onto the surface, which by now is smooth enough that the points needn't be rounded off it.
  for (const v of movers) {
    onSurface(p[v]);
    keepHeight(v);
  }
  // Smoothing rounds the ends of the foot off a little, so it's stretched back to its own length: the toes from the
  // ball, the heel from the ankle.
  const ends = (q) => [Math.min(...movers.map((v) => q[v][2])), Math.max(...movers.map((v) => q[v][2]))];
  const [[back, front], [nowBack, nowFront]] = [ends(points), ends(p)];
  const share = (t) => Math.min(1, Math.max(0, t));
  for (const v of movers) {
    const z = p[v][2];
    p[v][2] += share((z - ball) / (nowFront - ball)) * (front - nowFront) + share((ankle - z) / (ankle - nowBack)) * (back - nowBack);
  }
  const ring = new Map();
  let edge = movers.filter((v) => [...neighbours[v]].some((n) => !moving[n]));
  for (let r = 1; r < FADE_RINGS && edge.length; r++) {
    for (const v of edge) ring.set(v, r);
    edge = [...new Set(edge.flatMap((v) => [...neighbours[v]]))].filter((n) => moving[n] && !ring.has(n));
  }
  for (const [v, r] of ring) p[v] = points[v].map((x, k) => x + ((p[v][k] - x) * r) / FADE_RINGS);
  return p;
}

/**
 * The foot's long axis seen from above, as a point and a direction across the ground: from the middle of its heel to
 * the middle of its ball, each the middle between the farthest of the `movers` either side, within `AXIS_SLICE`.
 */
export function footAxis(points, movers, ball) {
  const back = Math.min(...movers.map((v) => points[v][2]));
  const middle = (z) => {
    const xs = movers.filter((v) => Math.abs(points[v][2] - z) < AXIS_SLICE).map((v) => points[v][0]);
    return [(Math.min(...xs) + Math.max(...xs)) / 2, z];
  };
  const [heel, front] = [middle(back + AXIS_SLICE), middle(ball)];
  const length = Math.hypot(front[0] - heel[0], front[1] - heel[1]);
  return { at: heel, along: [(front[0] - heel[0]) / length, (front[1] - heel[1]) / length] };
}

/** Mirrors a point across the upright plane through `axis`. */
function mirrorAcross({ at, along }) {
  const across = [along[1], -along[0]];
  return (q) => {
    const off = (q[0] - at[0]) * across[0] + (q[2] - at[1]) * across[1];
    return [q[0] - 2 * off * across[0], q[1], q[2] - 2 * off * across[1]];
  };
}

/** Each point's normal: the sum of its triangles' normals, weighted by their area, made unit length. */
export function normalsOf(points, triangles) {
  const normal = points.map(() => [0, 0, 0]);
  for (let t = 0; t < triangles.length; t += 3) {
    const [a, b, c] = [triangles[t], triangles[t + 1], triangles[t + 2]].map((v) => points[v]);
    const [u, w] = [b.map((x, k) => x - a[k]), c.map((x, k) => x - a[k])];
    const face = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    for (const v of [triangles[t], triangles[t + 1], triangles[t + 2]]) for (let k = 0; k < 3; k++) normal[v][k] += face[k];
  }
  return normal.map((n) => {
    const length = Math.hypot(...n) || 1;
    return n.map((x) => x / length);
  });
}

const footShare = (boneNames, joints, weights) => joints.reduce((sum, joint, k) => sum + (FOOT_BONE.test(boneNames[joint]) ? weights[k] : 0), 0);

/**
 * Splits the triangles of the front of each foot, from `SUBDIVIDE_FROM` of the way from its ankle to its ball, into
 * four, so its rounded toe and edges have points enough to be smooth.
 */
function subdivideFronts(primitive, boneNames, ankleOf, ballOf) {
  const { vertices, triangles } = readMesh(primitive);
  const from = Object.fromEntries([-1, 1].map((side) => [side, ankleOf(side) + (ballOf(side) - ankleOf(side)) * SUBDIVIDE_FROM]));
  const front = (v) => {
    const { POSITION: [x, , z], JOINTS_0, WEIGHTS_0 } = vertices[v];
    return footShare(boneNames, JOINTS_0, WEIGHTS_0) >= 0.5 && z > from[Math.sign(x)];
  };
  const place = (v) => vertices[v].POSITION.map((x) => Math.round(x / SAME_PLACE)).join(',');
  writeMesh(primitive, subdivided({ vertices, triangles, chosen: (t) => [0, 1, 2].every((k) => front(triangles[t + k])), place }));
}

/** Where the joint called `name` of `skin` stands in its bind pose, from its inverse bind matrix. */
function jointPlace(skin, name) {
  const i = skin.listJoints().findIndex((j) => j.getName() === name);
  if (i < 0) throw new Error(`no joint ${name}`);
  const m = skin.getInverseBindMatrices().getElement(i, []);
  // The inverse of a turn and a move: the move turned back.
  return [0, 1, 2].map((k) => -(m[k * 4] * m[12] + m[k * 4 + 1] * m[13] + m[k * 4 + 2] * m[14]));
}

/**
 * Smooths both feet of the skinned body primitive in `doc` whose material is `material`: every vertex mostly skinned
 * to the foot's bones moves, but for those next to the rest of the leg, which hold the foot to it.
 */
export function makeRobotFeet(doc, material) {
  const primitive = doc.getRoot().listNodes()
    .filter((n) => n.getSkin())
    .flatMap((n) => (n.getMesh()?.listPrimitives() ?? []).map((p) => ({ p, n })))
    .find(({ p }) => p.getMaterial()?.getName() === material);
  if (!primitive) throw new Error(`no skinned body in ${material}`);
  const boneNames = primitive.n.getSkin().listJoints().map((j) => j.getName());
  const skin = primitive.n.getSkin();
  const [ankleOf, ballOf] = ['foot', 'ball'].map((bone) => (side) => jointPlace(skin, `${bone}_${side > 0 ? 'l' : 'r'}`)[2]);
  subdivideFronts(primitive.p, boneNames, ankleOf, ballOf);
  const [position, normalOf, joints, weights] = ['POSITION', 'NORMAL', 'JOINTS_0', 'WEIGHTS_0'].map((a) => primitive.p.getAttribute(a));
  const onFootShare = (v) => footShare(boneNames, joints.getElement(v, []), weights.getElement(v, []));

  // The mesh is split where its texture is, so its corners are joined by place before working out neighbours.
  const pointOf = new Map();
  const welded = [];
  const firstOf = [];
  for (let v = 0; v < position.getCount(); v++) {
    const key = position.getElement(v, []).map((x) => Math.round(x / SAME_PLACE)).join(',');
    if (!pointOf.has(key)) {
      pointOf.set(key, firstOf.length);
      firstOf.push(v);
    }
    welded.push(pointOf.get(key));
  }
  let points = firstOf.map((v) => position.getElement(v, []));
  const triangles = Array.from(primitive.p.getIndices().getArray(), (v) => welded[v]);
  const onFoot = firstOf.map((v) => onFootShare(v) >= 0.5);
  const held = new Set();
  for (let t = 0; t < triangles.length; t += 3) {
    const corners = triangles.slice(t, t + 3);
    if (corners.some((v) => !onFoot[v])) for (const v of corners) held.add(v);
  }
  const facing = normalsOf(points, triangles);
  const feet = [];
  for (const side of [-1, 1]) {
    const moving = points.map(([x], i) => onFoot[i] && !held.has(i) && Math.sign(x) === side);
    if (!moving.some(Boolean)) throw new Error('no vertices skinned to a foot');
    const own = points.filter((_, i) => moving[i]);
    const ground = Math.min(...own.map(([, y]) => y));
    const [ankle, ball] = [ankleOf(side), ballOf(side)];
    const tip = Math.max(...own.map(([, , z]) => z));
    const sole = points.map(([, y], i) => y < ground + SOLE.height && facing[i][1] < -SOLE.facing);
    const movers = points.flatMap((_, v) => (moving[v] ? [v] : []));
    feet.push({ side, axis: footAxis(points, movers, ball), ball, ground });
    points = smoothFoot({ points, triangles, moving, ankle, ball, tip, sole });
  }
  const normals = normalsOf(points, triangles);
  for (let v = 0; v < position.getCount(); v++) {
    if (!onFoot[welded[v]] && !held.has(welded[v])) continue;
    position.setElement(v, points[welded[v]]);
    normalOf.setElement(v, normals[welded[v]]);
  }
  // Every texture coordinate of a foot and its ankle is one point of the body's textures, the top of its instep, so the
  // skin's normal map draws no toes, veins or tendons on it: with nothing to tell its way across, a normal map leaves
  // the surface's own normal as it is.
  const uvSets = primitive.p.listSemantics().filter((name) => name.startsWith('TEXCOORD_')).map((name) => primitive.p.getAttribute(name));
  for (const side of [-1, 1]) {
    const leg = Array.from({ length: position.getCount() }, (_, v) => v).filter((v) => Math.sign(points[welded[v]][0]) === side);
    const instep = leg.filter((v) => onFoot[welded[v]]).reduce((top, v) => (points[welded[v]][1] > points[welded[top]][1] ? v : top));
    for (const uv of uvSets) {
      const at = uv.getElement(instep, []);
      for (const v of leg) if (points[welded[v]][1] < PLAIN_BELOW) uv.setElement(v, at);
    }
  }

  // The armour's walls, rims and panel lines are drawn dark, in the material the body's seams are.
  const place = (v) => v.POSITION.map((x) => Math.round(x / SAME_PLACE)).join(',');
  const dark = addFootArmour(primitive.p, feet, place);
  const indices = primitive.p.getIndices();
  primitive.n.getMesh().addPrimitive(primitive.p.clone().setMaterial(doc.createMaterial(DARK_MATERIAL))
    .setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(dark)).setBuffer(indices.getBuffer())));
}
