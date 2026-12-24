// U-7's shoes: the outfits pack's peasant boots, on the same rig as the body, without the gaiter laced round their
// shaft, so the glass calves and what runs inside them still show. They're fitted to U-7 as solid chrome pieces: moved
// onto its feet and made smaller to suit its slim legs, their collars closed round its ankles and finished with a
// studded band and a cap (shoe-cuff.mjs), their leather's creases smoothed away, their soles rounded off
// (shoe-subdivide.mjs), and drawn in a material of their own with no leather maps.
import { compactPrimitive, mergeDocuments } from '@gltf-transform/functions';
import { cutAlong } from '../../../../tools/assets/triangle-cut.mjs';
import { BAND, finishRims } from './shoe-cuff.mjs';
import { subdivideBelow, weld } from './shoe-subdivide.mjs';

const BOOTS = 'tools/assets/cache/outfits/Modular Character Outfits - Fantasy[Standard]/Exports/glTF (Godot-Unreal)/Modular Parts/Male_Peasant_Feet.gltf';
/** In metres: the shoe, the boots' piece lying wholly below this, is kept; the gaiter reaches well over it. */
const SHOE_TOP = 0.2;
/** In metres down from its rim, how much of the shoe is drawn in to close its collar round the ankle. */
const COLLAR = 0.045;
/** In metres: how far out from the ankle's glass the closed collar stands, so the glass doesn't poke through it. */
const COLLAR_GAP = 0.004;
/** In metres: the height the shoe's rim is raised to, round the bottom of the glass leg. */
const RIM = 0.208;
/**
 * How much smaller the shoe is made round the foot bone (the pack's is made for a bulkier leg): all of it, across,
 * along and in height, up to `from` metres, fading to its full size at `to`, so its collar still holds the leg.
 */
const SHRINK = { by: 0.8, from: 0.06, to: 0.16 };
/** How much shorter again the toe is, ahead of the ball of the foot. */
const TOE = 0.8;
/** In metres: the shoe's triangles below this, the sole and the toe and heel, are subdivided to round their outline. */
const SOLE = 0.025;
/**
 * In metres: the bare feet and ankles are cut off up to here, just under the shoe's rim, so the glass's edge is hidden
 * and none of the leg inside the shoe pokes through it as the foot turns.
 */
const FEET_TOP = RIM - 0.01;
/**
 * In metres: the heights the collar is fitted round the glass at, from where the legs are cut off to over the rim, so
 * it hugs the leg it holds rather than the wider ankle below.
 */
const SECTIONS = [FEET_TOP, (FEET_TOP + RIM) / 2, RIM, RIM + 0.01];
/** Passes of smoothing over the shoe's shape, each taking its creases down without shrinking it. */
const SMOOTHING = 3;
/** The shoes' own material: chrome painted on by the model build, with none of the leather's maps. */
const SHOES = 'Shoes';

const height = (position, v) => position.getElement(v, [])[1];

/** Where the column-major `matrix` takes the point `p`. */
const transform = (m, [x, y, z]) => [0, 1, 2].map((k) => m[k] * x + m[4 + k] * y + m[8 + k] * z + m[12 + k]);

/** The product `a` × `b` of two column-major matrices: `b`, then `a`. */
const multiply = (a, b) => Array.from({ length: 16 }, (_, i) => {
  const [column, row] = [Math.floor(i / 4), i % 4];
  return [0, 1, 2, 3].reduce((sum, k) => sum + a[k * 4 + row] * b[column * 4 + k], 0);
});

/** The inverse of a column-major matrix that turns, stretches and moves, as a bone's bind matrix does. */
function invert(m) {
  const [a, b, c, d, e, f, g, h, i] = [m[0], m[4], m[8], m[1], m[5], m[9], m[2], m[6], m[10]];
  const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  const r = [
    [e * i - f * h, c * h - b * i, b * f - c * e],
    [f * g - d * i, a * i - c * g, c * d - a * f],
    [d * h - e * g, b * g - a * h, a * e - b * d],
  ].map((row) => row.map((value) => value / det));
  const t = [0, 1, 2].map((k) => -(r[k][0] * m[12] + r[k][1] * m[13] + r[k][2] * m[14]));
  return [r[0][0], r[1][0], r[2][0], 0, r[0][1], r[1][1], r[2][1], 0, r[0][2], r[1][2], r[2][2], 0, ...t, 1];
}

/** The places where the edges of `primitive`'s triangles cross each of `heights`. */
function sectionsOf(primitive, heights) {
  const position = primitive.getAttribute('POSITION');
  const indices = primitive.getIndices().getArray();
  const crossings = [];
  for (let t = 0; t < indices.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const [a, b] = [position.getElement(indices[t + k], []), position.getElement(indices[t + ((k + 1) % 3)], [])];
      for (const h of heights) {
        if ((a[1] - h) * (b[1] - h) >= 0) continue;
        const along = (h - a[1]) / (b[1] - a[1]);
        crossings.push(a.map((x, i) => x + (b[i] - x) * along));
      }
    }
  }
  return crossings;
}

/**
 * Cuts the triangles of `primitive` along a ring `depth` down from its top, so the collar has points there to draw
 * onto the ankle's outline: its triangles reach far down, and between points so far apart its side would stand out
 * through the band.
 */
function ringAt(primitive, depth) {
  const position = primitive.getAttribute('POSITION');
  const top = Math.max(...[...new Set(primitive.getIndices().getArray())].map((v) => height(position, v)));
  const { inside, outside } = cutAlong(primitive, (v) => height(position, v) - (top - depth));
  primitive.getIndices().setArray(new Uint32Array([...inside, ...outside]));
}

/** Keeps the triangles of `primitive` that `keep` takes, given the corners and number of each. */
function keepTriangles(primitive, keep) {
  const indices = primitive.getIndices().getArray();
  const kept = [];
  for (let t = 0; t < indices.length; t += 3) {
    const corners = [indices[t], indices[t + 1], indices[t + 2]];
    if (keep(corners, t / 3)) kept.push(...corners);
  }
  primitive.getIndices().setArray(new indices.constructor(kept));
}

/**
 * The places of `primitive`'s vertices that its triangles use: each place once, however many vertices sit on it (a
 * seam in the texture splits one), with the vertices on it and the places it's joined to by an edge, and whether it
 * lies on the open edge of the surface.
 */
function placesOf(primitive) {
  const position = primitive.getAttribute('POSITION');
  const indices = primitive.getIndices().getArray();
  const byKey = new Map();
  const placeOf = new Map();
  for (const v of new Set(indices)) {
    const key = position.getElement(v, []).map((x) => x.toFixed(4)).join();
    if (!byKey.has(key)) byKey.set(key, { vertices: [], neighbours: new Set(), edge: false });
    byKey.get(key).vertices.push(v);
    placeOf.set(v, byKey.get(key));
  }
  const edgeUses = new Map();
  for (let t = 0; t < indices.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const [a, b] = [placeOf.get(indices[t + k]), placeOf.get(indices[t + ((k + 1) % 3)])];
      a.neighbours.add(b);
      b.neighbours.add(a);
      const pair = edgeUses.get(a) ?? new Map();
      edgeUses.set(a, pair.set(b, (pair.get(b) ?? 0) + 1));
    }
  }
  for (const [a, pairs] of edgeUses) {
    for (const [b, uses] of pairs) if (uses + (edgeUses.get(b)?.get(a) ?? 0) === 1) a.edge = b.edge = true;
  }
  return [...byKey.values()];
}

/**
 * Moves the shoe from the pose the boots were made on onto the body's own: each vertex goes where its bones would take
 * it from the boots' bind pose to the body's, blended by its weights. The boots are made for a narrower body, so
 * otherwise they'd stand inside its feet rather than round them.
 */
function fitToBody(primitive, moves) {
  const position = primitive.getAttribute('POSITION');
  const joints = primitive.getAttribute('JOINTS_0');
  const weights = primitive.getAttribute('WEIGHTS_0');
  for (const v of new Set(primitive.getIndices().getArray())) {
    const p = position.getElement(v, []);
    const w = weights.getElement(v, []);
    const moved = [0, 0, 0];
    joints.getElement(v, []).forEach((joint, k) => {
      if (w[k] <= 0) return;
      transform(moves[joint], p).forEach((value, i) => { moved[i] += value * w[k]; });
    });
    position.setElement(v, moved);
  }
}

/**
 * The ankle's glass on the side `side` (1 left, -1 right), over the collar below `top`: its points (`near`), and the
 * middle and half size, across and front to back, of its outline at `SECTIONS`, with the collar's gap round it.
 */
function ankleOutline(glass, side, top) {
  const near = glass.points.filter(({ at: [x, y] }) => Math.sign(x) === side && y > top - COLLAR && y < top + 0.01);
  const outline = glass.sections.filter(([x]) => Math.sign(x) === side);
  const [xs, zs] = [outline.map((at) => at[0]), outline.map((at) => at[2])];
  const [minX, maxX, minZ, maxZ] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  const middle = [(minX + maxX) / 2, (minZ + maxZ) / 2];
  const half = [(maxX - minX) / 2, (maxZ - minZ) / 2];
  // Grown until the ellipse holds all the glass, which is squarer than an ellipse fitted inside its bounds.
  const grow = Math.max(...outline.map(([x, , z]) => Math.hypot((x - middle[0]) / half[0], (z - middle[1]) / half[1])));
  return { near, middle, half: half.map((h) => h * grow + COLLAR_GAP) };
}

/** Blends the skin weights of vertex `v` of `primitive` that share of the way to `to`'s, keeping its four strongest bones. */
function blendWeights(primitive, v, to, share) {
  const [joints, weights] = [primitive.getAttribute('JOINTS_0'), primitive.getAttribute('WEIGHTS_0')];
  const mixed = new Map();
  const add = (js, ws, by) => js.forEach((joint, k) => mixed.set(joint, (mixed.get(joint) ?? 0) + ws[k] * by));
  add(joints.getElement(v, []), weights.getElement(v, []), 1 - share);
  add(to.joints, to.weights, share);
  const strongest = [...mixed].sort((a, b) => b[1] - a[1]).slice(0, 4);
  while (strongest.length < 4) strongest.push([0, 0]);
  const total = strongest.reduce((sum, [, w]) => sum + w, 0);
  joints.setElement(v, strongest.map(([joint]) => joint));
  weights.setElement(v, strongest.map(([, w]) => w / total));
}

/**
 * Makes the shoe on each side smaller round its foot bone, its sole kept on the ground, and its toe shorter again ahead
 * of the ball of the foot. `feet` holds each side's foot and ball bone places in the body's bind pose.
 */
function shrink(primitive, feet) {
  const position = primitive.getAttribute('POSITION');
  for (const v of new Set(primitive.getIndices().getArray())) {
    const [x, y, z] = position.getElement(v, []);
    const { foot, ball } = feet[Math.sign(x) > 0 ? 'l' : 'r'];
    const s = Math.min(1, Math.max(0, (y - SHRINK.from) / (SHRINK.to - SHRINK.from)));
    const by = SHRINK.by + (1 - SHRINK.by) * s * s * (3 - 2 * s);
    const along = foot[2] + (z - foot[2]) * by;
    const toe = foot[2] + (ball[2] - foot[2]) * SHRINK.by;
    position.setElement(v, [foot[0] + (x - foot[0]) * by, y * by, along > toe ? toe + (along - toe) * TOE : along]);
  }
}

/**
 * Closes each shoe's collar round its ankle: over the top `COLLAR` of the shoe, its sides are drawn smoothly onto the
 * outline of the ankle's glass, all the way over the band at the rim, so the opening hugs the leg, and
 * stretched up so the rim's top reaches `RIM`. Its skin weights are drawn over to the glass's too, so the collar bends
 * with the leg rather than the foot, and the leg doesn't poke through it as the foot turns. Returns each side's outline.
 */
function closeCollar(primitive, glass) {
  const position = primitive.getAttribute('POSITION');
  const used = [...new Set(primitive.getIndices().getArray())];
  const outlines = [];
  for (const side of [1, -1]) {
    const ours = used.filter((v) => Math.sign(position.getElement(v, [])[0]) === side);
    const top = Math.max(...ours.map((v) => height(position, v)));
    const { near, middle, half } = ankleOutline(glass, side, top);
    const [[mx, mz], [hx, hz]] = [middle, half];
    outlines.push({ middle, half });
    for (const v of ours) {
      const [x, y, z] = position.getElement(v, []);
      // All the way over the band's height, so the band lies flush on it.
      const s = Math.min(1, Math.max(0, (y - (top - COLLAR)) / (COLLAR - BAND)));
      const pull = s * s * (3 - 2 * s);
      const reach = Math.hypot((x - mx) / hx, (z - mz) / hz);
      if (pull === 0 || reach === 0) continue;
      const scale = (reach + (1 - reach) * pull) / reach;
      position.setElement(v, [mx + (x - mx) * scale, y + (RIM - top) * pull, mz + (z - mz) * scale]);
      const away = ({ at }) => Math.hypot(at[0] - x, at[1] - y, at[2] - z);
      blendWeights(primitive, v, near.reduce((best, g) => (away(g) < away(best) ? g : best)), pull);
    }
  }
  return outlines;
}

/** Levels the shoe's rim, its only open edge, at `RIM` all round, so the band round it is even. */
function levelRim(primitive, places) {
  const position = primitive.getAttribute('POSITION');
  for (const place of places.filter((p) => p.edge)) {
    for (const v of place.vertices) {
      const [x, , z] = position.getElement(v, []);
      position.setElement(v, [x, RIM, z]);
    }
  }
}

/**
 * Smooths the shoe's shape (Taubin's smoothing: a step towards the middle of each point's neighbours and a slightly
 * larger one back, so creases go but the shape doesn't shrink), leaving its open edges and the band under the rim
 * where they are.
 */
function smoothShape(primitive, places) {
  const position = primitive.getAttribute('POSITION');
  const at = new Map(places.map((place) => [place, position.getElement(place.vertices[0], [])]));
  const fixed = new Set(places.filter((place) => place.edge || place.neighbours.size === 0 || at.get(place)[1] >= RIM - BAND - 1e-4));
  for (let pass = 0; pass < SMOOTHING * 2; pass++) {
    const step = pass % 2 === 0 ? 0.5 : -0.53;
    const next = new Map();
    for (const place of places) {
      const p = at.get(place);
      if (fixed.has(place)) {
        next.set(place, p);
        continue;
      }
      const mean = [0, 0, 0];
      for (const n of place.neighbours) at.get(n).forEach((value, k) => { mean[k] += value / place.neighbours.size; });
      next.set(place, p.map((value, k) => value + (mean[k] - value) * step));
    }
    for (const [place, p] of next) at.set(place, p);
  }
  for (const place of places) for (const v of place.vertices) position.setElement(v, at.get(place));
}

/** Gives the shoe smooth normals: at each place, the mean of its triangles' faces, weighted by their size. */
function smoothNormals(primitive, places) {
  const position = primitive.getAttribute('POSITION');
  const normal = primitive.getAttribute('NORMAL');
  const indices = primitive.getIndices().getArray();
  const placeOf = new Map(places.flatMap((place) => place.vertices.map((v) => [v, place])));
  const sums = new Map(places.map((place) => [place, [0, 0, 0]]));
  for (let t = 0; t < indices.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => position.getElement(indices[t + k], []));
    const [u, w] = [[0, 1, 2].map((k) => b[k] - a[k]), [0, 1, 2].map((k) => c[k] - a[k])];
    const face = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    for (let k = 0; k < 3; k++) sums.get(placeOf.get(indices[t + k])).forEach((_, i, sum) => { sum[i] += face[i]; });
  }
  for (const [place, sum] of sums) {
    const length = Math.hypot(...sum) || 1;
    for (const v of place.vertices) normal.setElement(v, sum.map((value) => value / length));
  }
}

/**
 * Puts the shoes on the body in `doc`, whose nodes are `own`: cuts the bare feet and ankles off, so nothing pokes
 * through, fits the shoes to the body and its ankles, and binds them to its skeleton, adding their node to `own`.
 */
export async function wearShoes(io, doc, own) {
  const root = doc.getRoot();
  const skin = root.listSkins()[0];
  const jointIndex = new Map(skin.listJoints().map((joint, i) => [joint.getName(), i]));
  const bodyBinds = skin.listJoints().map((_, i) => invert(skin.getInverseBindMatrices().getElement(i, [])));
  const placeOf = (bone) => bodyBinds[jointIndex.get(bone)].slice(12, 15);
  const feet = Object.fromEntries(['l', 'r'].map((side) => [side, { foot: placeOf(`foot_${side}`), ball: placeOf(`ball_${side}`) }]));
  const glass = { points: [], sections: [] };
  for (const primitive of [...own].flatMap((node) => node.getMesh()?.listPrimitives() ?? [])) {
    glass.sections.push(...sectionsOf(primitive, SECTIONS));
    const { inside: kept } = cutAlong(primitive, (v) => height(primitive.getAttribute('POSITION'), v) - FEET_TOP);
    primitive.getIndices().setArray(new Uint32Array(kept));
    // Without the feet's vertices, so the shares of the body the model build splits by are of the body as it's drawn.
    compactPrimitive(primitive);
    // Of the leg as it's kept, so the collar takes the skin of the glass it holds, not of the foot cut off below.
    const [position, joints, weights] = ['POSITION', 'JOINTS_0', 'WEIGHTS_0'].map((s) => primitive.getAttribute(s));
    for (const v of new Set(primitive.getIndices().getArray())) {
      glass.points.push({ at: position.getElement(v, []), joints: joints.getElement(v, []), weights: weights.getElement(v, []) });
    }
  }
  const before = new Set(root.listNodes());
  mergeDocuments(doc, await io.read(BOOTS));
  for (const node of root.listNodes().filter((n) => !before.has(n))) {
    const mesh = node.getMesh();
    if (!mesh || !node.getSkin()) continue;
    const bootsSkin = node.getSkin();
    const remap = bootsSkin.listJoints().map((joint) => {
      if (!jointIndex.has(joint.getName())) throw new Error(`the boots' bone ${joint.getName()} isn't U-7's`);
      return jointIndex.get(joint.getName());
    });
    const moves = remap.map((joint, i) => multiply(bodyBinds[joint], bootsSkin.getInverseBindMatrices().getElement(i, [])));
    // The pack's shape key for a bigger fit, never used, would keep the shoes from merging with the body's parts.
    mesh.setWeights([]).setExtras({});
    for (const primitive of mesh.listPrimitives()) {
      for (const target of primitive.listTargets()) primitive.removeTarget(target);
      const topOf = pieceTops(primitive);
      keepTriangles(primitive, (_, triangle) => topOf(triangle) < SHOE_TOP);
      fitToBody(primitive, moves);
      const joints = primitive.getAttribute('JOINTS_0');
      joints.setArray(joints.getArray().map((joint) => remap[joint]));
      weld(primitive);
      compactPrimitive(primitive);
      shrink(primitive, feet);
      subdivideBelow(primitive, SOLE);
      ringAt(primitive, BAND);
      const outlines = closeCollar(primitive, glass);
      const places = placesOf(primitive);
      levelRim(primitive, places);
      smoothShape(primitive, places);
      smoothNormals(primitive, places);
      finishRims(doc, mesh, primitive, outlines, RIM, rimSkin(primitive, places));
      primitive.getMaterial().setName(SHOES).setNormalTexture(null).setOcclusionTexture(null).setMetallicRoughnessTexture(null);
    }
    node.setSkin(skin).setMatrix([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    root.listScenes()[0].addChild(node);
    own.add(node);
  }
}

/** The skin, `{ joints, weights }`, of the point on the rim of `primitive`, whose places are `places`, nearest a place. */
function rimSkin(primitive, places) {
  const [position, joints, weights] = ['POSITION', 'JOINTS_0', 'WEIGHTS_0'].map((s) => primitive.getAttribute(s));
  const rim = places.filter((place) => place.edge).map(({ vertices: [v] }) => v);
  return (p) => {
    const away = (v) => Math.hypot(...position.getElement(v, []).map((x, k) => x - p[k]));
    const nearest = rim.reduce((best, v) => (away(v) < away(best) ? v : best));
    return { joints: joints.getElement(nearest, []), weights: weights.getElement(nearest, []) };
  };
}

/** The height of the top of the piece each triangle of `primitive` belongs to, pieces joined where corners meet. */
function pieceTops(primitive) {
  const position = primitive.getAttribute('POSITION');
  const indices = primitive.getIndices().getArray();
  const place = (v) => position.getElement(v, []).map((x) => x.toFixed(4)).join();
  const parent = new Map();
  const find = (k) => {
    while (parent.get(k) !== k) k = parent.get(k);
    return k;
  };
  for (let v = 0; v < position.getCount(); v++) parent.set(place(v), place(v));
  for (let t = 0; t < indices.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => find(place(indices[t + k])));
    parent.set(b, a);
    parent.set(find(c), a);
  }
  const tops = new Map();
  for (let v = 0; v < position.getCount(); v++) {
    const piece = find(place(v));
    tops.set(piece, Math.max(tops.get(piece) ?? -Infinity, height(position, v)));
  }
  return (triangle) => tops.get(find(place(indices[triangle * 3])));
}
