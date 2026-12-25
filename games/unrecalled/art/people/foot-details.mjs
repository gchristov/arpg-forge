// U-7's smooth feet given a boot's details, fitted to them and skinned as the surface under them so they bend with the
// foot: a treaded sole (treaded-sole.mjs), panels sunk into its sides and the top of the foot, and a strap across the
// front of its ankle with a stud at each end and one in the middle, and a raised toe cap (raised-plates.mjs). Its dark
// parts are drawn in a material of their own, and its studs in its eyes' material, glowing with them.
import { footFrame, skinnedLike, undersideOf } from './foot-frame.mjs';
import { raisePlates } from './raised-plates.mjs';
import { readMesh, writeMesh } from './skinned-mesh.mjs';
import { subdivided } from './subdivide.mjs';
import { SOLE, treadedSole } from './treaded-sole.mjs';

const DARK_MATERIAL = 'FootDark';

/** How high above the ground, in metres, a foot's points are fitted round: up to the top of its ankle's chrome. */
const FOOT_TOP = 0.14;

/** Triangles of a foot with an edge longer than this, in metres, are split before it's detailed, so its cuts run smoothly. */
const FINEST = 0.005;
/**
 * A foot's triangles are split once; those within `STRAP_REACH` of the strap's middle, in metres, as many as `SPLITS`
 * times, as the ankle's are long, so the strap's edges run smoothly.
 */
const SPLITS = 3;
const STRAP_REACH = 0.02;
/** How close two corners are, in metres, to count as the same point where the mesh is split for its texture. */
const SAME_PLACE = 1e-5;

/**
 * The details, in metres, in a foot's frame (foot-frame.mjs). Panels are sunk `depth` into it with corners rounded
 * `corner` across: on each side, from `beyond` out from its middle, between `above` over its underside and along it
 * as `sides` says; and one on top, along it as `s` says, within `halfWidth` of its middle, from `above` up.
 */
export const DETAILS = {
  panels: {
    depth: 0.0025,
    corner: 0.004,
    sides: { along: [[-0.158, -0.118], [-0.108, -0.066], [-0.056, -0.016]], above: [0.021, 0.043], beyond: 0.02 },
    top: { s: [-0.084, -0.036], halfWidth: 0.015, above: 0.045 },
  },
  /**
   * Raised `lift` round the front of the ankle, between heights `h` above the ground, in front of `back`, its ends
   * rounded `corner` across. A stud `radius` across and `height` high sits in its middle and `inset` in from each end.
   */
  strap: { h: [0.104, 0.12], back: -0.148, lift: 0.003, corner: 0.006 },
  studs: { radius: 0.0034, height: 0.0026, inset: 0.008, segments: 10 },
  /**
   * Raised `lift` over the front of the toes, from `from` above the underside, its back edge at `line` along the foot,
   * bending back towards the sides by `bend` times the square of the way across, so it runs round the toes.
   */
  toeCap: { line: 0.014, bend: 5, from: 0.016, lift: 0.002, corner: 0.004 },
  /** How wide the dark panel line round a raised part is. */
  rim: 0.0015,
};

const EYES_MATERIAL = 'MI_Eyes';
/** How far below the strap's face, in metres, a stud's foot is. */
const STUD_SINK = 0.0005;
/** How far round a stud's spot, in metres, the surface's normals are taken to tell the way it faces. */
const STUD_AREA = 0.006;

/** Where the intersection of `fields` (each below zero inside) ends, with its corners rounded `r` across. */
const rounded = (r, ...fields) => {
  const q = fields.map((f) => f + r);
  return Math.hypot(...q.map((x) => Math.max(x, 0))) + Math.min(Math.max(...q), 0) - r;
};

/** The panels sunk into a foot whose frame, with `above`, is `frame`. */
function panels(frame, { depth, corner, sides, top }) {
  const sunk = (edge) => ({ edge, lift: () => -depth, sunk: true, dark: true });
  const onSides = [1, -1].flatMap((outward) => sides.along.map(([from, to]) => sunk((p) => {
    const { s, c, above } = frame(p);
    return rounded(corner, from - s, s - to, sides.above[0] - above, above - sides.above[1], sides.beyond - c * outward);
  })));
  const onTop = sunk((p) => {
    const { s, c, above } = frame(p);
    return rounded(corner, top.s[0] - s, s - top.s[1], Math.abs(c) - top.halfWidth, top.above - above);
  });
  return [...onSides, onTop];
}

/** The strap round the front of a foot's ankle, whose frame is `frame`. */
function strap(frame, { h: [low, high], back, lift, corner }) {
  return {
    edge: (p) => {
      const { s, h } = frame(p);
      return rounded(corner, low - h, h - high, back - s);
    },
    lift: () => lift,
  };
}

/** The cap over the toes of a foot whose frame, with `above`, is `frame`. */
function toeCap(frame, { line, bend, from, lift, corner }) {
  return {
    edge: (p) => {
      const { s, c, above } = frame(p);
      return rounded(corner, line - (s + bend * c * c), from - above);
    },
    lift: () => lift,
  };
}

/**
 * Where the studs sit on a foot's strap, from `vertices` of its surface placed in its `frame`: each a position on the
 * strap's face and the way it faces, in its middle and `inset` in from each end.
 */
function studPlaces(vertices, frame, { h: [low, high], back, lift }, { inset }) {
  const middle = vertices.filter((v) => Math.abs(frame(v.POSITION).h - (low + high) / 2) < 0.003);
  const pick = (score) => middle.reduce((best, v) => (score(frame(v.POSITION)) < score(frame(best.POSITION)) ? v : best));
  const centre = [0, 1, 2].map((k) => middle.reduce((sum, v) => sum + v.POSITION[k], 0) / middle.length);
  // The way the surface faces round the spot rather than at one point, whose normal may be off where the mesh was
  // split, turned outwards from the ankle's middle.
  const facingAt = (at) => {
    const sum = [0, 0, 0];
    for (const v of vertices) {
      if (Math.hypot(...v.POSITION.map((x, k) => x - at[k])) < STUD_AREA) for (let k = 0; k < 3; k++) sum[k] += v.NORMAL[k];
    }
    const out = at.map((x, k) => x - centre[k]);
    return normalised(sum[0] * out[0] + sum[1] * out[1] + sum[2] * out[2] < 0 ? sum.map((x) => -x) : sum);
  };
  // Measured across from the ankle's own middle, which needn't lie on the foot's axis.
  const across = frame(centre).c;
  return [
    pick(({ s, c }) => Math.abs(c - across) * 4 - s),
    ...[1, -1].map((outward) => pick(({ s, c }) => Math.abs(s - (back + inset)) + ((c - across) * outward > 0 ? 0 : 1))),
  ].map((v) => {
    const facing = facingAt(v.POSITION);
    return { at: v.POSITION.map((x, k) => x + facing[k] * lift), facing };
  });
}

/**
 * The faces of a domed stud standing on `at`, facing `facing`, as `studs` says: each its three corners, as positions
 * and their normals.
 */
function stud({ at, facing }, { radius, height, segments }) {
  const u = normalised(cross(facing, Math.abs(facing[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
  const w = cross(facing, u);
  const rings = [0, 0.45, 0.8, 1].map((t) => (t * Math.PI) / 2);
  // Its foot a little below the strap's face, so no gap shows round it as the strap bends.
  const point = (polar, around) => {
    const out = [0, 1, 2].map((k) => (u[k] * Math.cos(around) + w[k] * Math.sin(around)) * Math.sin(polar));
    const up = Math.cos(polar);
    return {
      position: [0, 1, 2].map((k) => at[k] + out[k] * radius + facing[k] * (up * height - STUD_SINK)),
      normal: normalised([0, 1, 2].map((k) => out[k] + facing[k] * up)),
    };
  };
  const faces = [];
  for (let ring = 1; ring < rings.length; ring++) {
    for (let k = 0; k < segments; k++) {
      const [a0, a1] = [k, k + 1].map((i) => (2 * Math.PI * i) / segments);
      const [p, q, r, t] = [[ring - 1, a0], [ring - 1, a1], [ring, a1], [ring, a0]].map(([i, around]) => point(rings[i], around));
      faces.push([p, t, r]);
      // Round its top, p and q are both its tip.
      if (ring > 1) faces.push([p, r, q]);
    }
  }
  return faces;
}

/**
 * Adds `faces` (each three corners, as vertices) to the primitive `eyes`, taking what they lack of its attributes (its
 * further texture coordinates, which its plain paint doesn't read) from its first vertex.
 */
function addToEyes(eyes, faces) {
  const mesh = readMesh(eyes);
  const names = Object.keys(mesh.vertices[0]);
  for (const corner of faces.flat()) {
    mesh.vertices.push(Object.fromEntries(names.map((name) => [name, corner[name] ?? mesh.vertices[0][name]])));
    mesh.triangles.push(mesh.vertices.length - 1);
  }
  writeMesh(eyes, mesh);
}

const cross = (u, w) => [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
const normalised = (v) => {
  const length = Math.hypot(...v) || 1;
  return v.map((x) => x / length);
};

/**
 * Adds `faces` (each its corners' positions and the way it faces) to `mesh` as flat-shaded triangles, skinned by
 * `skin(position)`, and returns their corners' indices.
 */
function addFaces(mesh, faces, skin) {
  const skinned = new Map();
  const added = [];
  for (const { corners, facing } of faces) {
    const normal = normalised(cross(...[1, 2].map((k) => corners[k].map((x, j) => x - corners[0][j]))));
    const turned = normal[0] * facing[0] + normal[1] * facing[1] + normal[2] * facing[2] < 0;
    for (const corner of turned ? [corners[0], corners[2], corners[1]] : corners) {
      const key = corner.join(',');
      if (!skinned.has(key)) skinned.set(key, skin(corner));
      mesh.vertices.push({ ...skinned.get(key), NORMAL: turned ? normal.map((x) => -x) : normal });
      added.push(mesh.vertices.length - 1);
    }
  }
  return added;
}

/**
 * Details both `feet` (as makeRobotFeet returns them) of the skinned body `primitive`, drawn by `node`, and adds a
 * primitive of their dark parts to the node's mesh.
 */
export function addFootDetails(doc, { primitive, node, feet }, details = DETAILS) {
  let mesh = readMesh(primitive);
  const dark = [];
  const studs = [];
  const place = (v) => mesh.vertices[v].POSITION.map((x) => Math.round(x / SAME_PLACE)).join(',');
  for (const foot of feet) {
    const { frame, place: at } = footFrame(foot);
    const onFoot = (v) => Math.sign(v.POSITION[0]) === foot.side && frame(v.POSITION).h < FOOT_TOP;
    const strapMiddle = (details.strap.h[0] + details.strap.h[1]) / 2;
    const strapBand = (v) => Math.sign(v.POSITION[0]) === foot.side && Math.abs(frame(v.POSITION).h - strapMiddle) < STRAP_REACH;
    const coarse = (pass) => (t) => {
      const corners = mesh.triangles.slice(t, t + 3).map((v) => mesh.vertices[v]);
      if (!corners.some(strapBand) && (pass > 0 || !corners.every(onFoot))) return false;
      return corners.some((a, k) => Math.hypot(...a.POSITION.map((x, j) => x - corners[(k + 1) % 3].POSITION[j])) > FINEST);
    };
    for (let pass = 0; pass < SPLITS; pass++) mesh = subdivided({ ...mesh, chosen: coarse(pass), place, curved: true });
    const own = mesh.vertices.filter(onFoot);
    const underside = undersideOf(own, frame, () => true);
    const skin = skinnedLike(own);
    const sole = treadedSole({ frame, place: at, underside, points: own.map((v) => v.POSITION) });
    dark.push(...addFaces(mesh, sole, skin));
    const framed = (p) => {
      const where = frame(p);
      return { ...where, above: where.h - underside(where.s) };
    };
    const inside = (v) => onFoot(v) && framed(v.POSITION).above > SOLE.top;
    for (const spot of studPlaces(own.filter(inside), frame, details.strap, details.studs)) {
      studs.push(...stud(spot, details.studs).map((face) => face.map(({ position, normal }) => ({ ...skin(position), NORMAL: normal }))));
    }
    // Sunk panels, then raised ones with a dark panel line round them.
    for (const [plates, rim] of [[panels(framed, details.panels), 0], [[strap(framed, details.strap), toeCap(framed, details.toeCap)], details.rim]]) {
      const detailed = raisePlates({ ...mesh, inside, plates, rim });
      dark.push(...detailed.dark);
      mesh = detailed;
    }
  }
  writeMesh(primitive, mesh);
  const eyes = doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives()).find((p) => p.getMaterial()?.getName() === EYES_MATERIAL);
  if (!eyes) throw new Error(`no ${EYES_MATERIAL} to put the studs in`);
  addToEyes(eyes, studs);
  node.getMesh().addPrimitive(primitive.clone().setMaterial(doc.createMaterial(DARK_MATERIAL))
    .setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(dark)).setBuffer(primitive.getIndices().getBuffer())));
}
