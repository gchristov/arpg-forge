import { describe, expect, it } from 'vitest';
import { mirrored, ringPlates } from './ring-plates.mjs';
import { armFrame, armouredUpperBody, UPPER_ARMOUR, uprightFrame } from './upper-armour.mjs';

interface Vertex {
  POSITION: number[];
  NORMAL: number[];
  JOINTS_0: number[];
  WEIGHTS_0: number[];
}

/** The joints the body is skinned to: glass, the chest's chrome, the forearm's, the hand's and the face's. */
const [GLASS, CHEST, FOREARM, HAND, FACE] = [0, 1, 2, 3, 4];

/**
 * A tube, its points in rings from `from` to `to` along its axis (`along`, x or y), `radius` from the axis through
 * `centre` (its other two coordinates). Round an upright tube, the way round starts at the front (+z) and turns
 * towards +x; round one along x, it starts on top (+y) and turns to the front, as the armour's frames do.
 * `skin(position)` gives each point's weights, as [joint, weight] pairs, among its `joints`.
 */
interface Tube {
  along: 'x' | 'y';
  from: number;
  to: number;
  centre: [number, number];
  radius: number;
  joints: number[];
  skin: (position: number[]) => [number, number][];
}

function tubeMesh(tube: Tube, step = 0.005, round = 64) {
  const vertices: Vertex[] = [];
  const rings = Math.round((tube.to - tube.from) / step);
  for (let i = 0; i <= rings; i++) {
    const at = tube.from + ((tube.to - tube.from) * i) / rings;
    for (let k = 0; k < round; k++) {
      const turn = (2 * Math.PI * k) / round;
      const [a, b] = [Math.sin(turn), Math.cos(turn)];
      const normal = tube.along === 'y' ? [a, 0, b] : [0, b, a];
      const position = tube.along === 'y'
        ? [tube.centre[0] + a * tube.radius, at, tube.centre[1] + b * tube.radius]
        : [at, tube.centre[0] + b * tube.radius, tube.centre[1] + a * tube.radius];
      const weights = tube.skin(position);
      vertices.push({
        POSITION: position,
        NORMAL: normal,
        JOINTS_0: [0, 1, 2, 3].map((n) => weights[n]?.[0] ?? 0),
        WEIGHTS_0: [0, 1, 2, 3].map((n) => weights[n]?.[1] ?? 0),
      });
    }
  }
  const triangles: number[] = [];
  const at = (i: number, k: number) => i * round + (k % round);
  for (let i = 0; i < rings; i++) {
    for (let k = 0; k < round; k++) triangles.push(at(i, k), at(i, k + 1), at(i + 1, k + 1), at(i, k), at(i + 1, k + 1), at(i + 1, k));
  }
  return { vertices, triangles };
}

/** Several meshes as one, their triangles numbered after each other's points. */
function joined(meshes: { vertices: Vertex[]; triangles: number[] }[]) {
  const vertices: Vertex[] = [];
  const triangles: number[] = [];
  for (const mesh of meshes) {
    triangles.push(...mesh.triangles.map((v) => v + vertices.length));
    vertices.push(...mesh.vertices);
  }
  return { vertices, triangles };
}

/** Shares from 0 to 1 over `width` round `at`. */
const ramp = (x: number, at: number, width: number) => Math.min(1, Math.max(0, 0.5 + (x - at) / width));
const blend = (joint: number, share: number): [number, number][] => [[joint, share], [GLASS, 1 - share]];

/**
 * A body held as the model is, arms out along x: an upright chest, chrome from 1.4 high up, a shoulder either side
 * out to past where its chrome ends, a forearm either side whose chrome starts short of its wrist and whose hand
 * beyond it is skinned to the hand, and a head whose chrome is its face.
 */
const TUBES: Tube[] = [
  { along: 'y', from: 1.3, to: 1.6, centre: [0, -0.02], radius: 0.12, joints: [CHEST, GLASS], skin: ([, y]) => blend(CHEST, ramp(y!, 1.4, 0.04)) },
  ...[-1, 1].flatMap((side): Tube[] => {
    const out = (a: number, b: number) => (side > 0 ? { from: a, to: b } : { from: -b, to: -a });
    return [
      { along: 'x', ...out(0.13, 0.26), centre: [1.4555, -0.0654], radius: 0.06, joints: [CHEST, GLASS], skin: () => blend(CHEST, 1) },
      {
        along: 'x', ...out(0.55, 0.86), centre: [1.4555, -0.07], radius: 0.03, joints: [FOREARM, HAND],
        skin: ([x]) => [[FOREARM, 1 - ramp(Math.abs(x!), 0.71, 0.04)], [HAND, ramp(Math.abs(x!), 0.71, 0.04)]],
      },
    ];
  }),
  { along: 'y', from: 1.6, to: 1.8, centre: [0, -0.01], radius: 0.08, joints: [FACE, GLASS], skin: () => blend(FACE, 1) },
];

const ARMS = [-1, 1].map((side) => ({
  side,
  upperarm: [0.212 * side, 1.4555, -0.0654],
  lowerarm: [0.463 * side, 1.4555, -0.073],
  hand: [0.7065 * side, 1.4555, -0.0654],
  knuckle: [0.8219 * side, 1.4508, -0.0503],
}));

const weightOf = (v: Vertex, joints: number[]) => v.JOINTS_0.reduce((sum, j, k) => sum + (joints.includes(j) ? v.WEIGHTS_0[k]! : 0), 0);

/** How far inside each region's chrome a point lies, as the model build splits it: by weight, and by place. */
const CHROME = {
  chest: (v: Vertex) => Math.min((weightOf(v, [CHEST]) - 0.5) * 0.1, v.POSITION[1]! - 1.38552, 0.244257 - Math.abs(v.POSITION[0]!)),
  arms: (v: Vertex) => Math.max(
    Math.min((weightOf(v, [FOREARM, HAND]) - 0.5) * 0.1, Math.abs(v.POSITION[0]!) - 0.601698),
    (weightOf(v, [HAND]) - 0.5) * 0.1,
  ),
  face: (v: Vertex) => Math.min((weightOf(v, [FACE]) - 0.5) * 0.1, v.POSITION[2]! - 0.019666, 1.767006 - v.POSITION[1]!),
};
const onChrome = (v: Vertex) => Math.max(CHROME.chest(v), CHROME.arms(v), CHROME.face(v)) >= 0;

/** The tube a point lies on or over, and how far outside its surface, in metres. */
function nearestTube(p: number[]) {
  const [x, y, z] = p as [number, number, number];
  const near = TUBES.flatMap((tube) => {
    const along = tube.along === 'y' ? y : x;
    if (along < tube.from - 1e-9 || along > tube.to + 1e-9) return [];
    const [u, w] = tube.along === 'y' ? [x - tube.centre[0], z - tube.centre[1]] : [y - tube.centre[0], z - tube.centre[1]];
    return [{ tube, distance: Math.hypot(u, w) - tube.radius }];
  });
  return near.reduce((best, n) => (Math.abs(n.distance) < Math.abs(best.distance) ? n : best));
}

const outside = (p: number[]) => nearestTube(p).distance;

function faceNormal(points: number[][]) {
  const [a, b, c] = points as [number[], number[], number[]];
  const [u, w] = [b.map((x, k) => x - a[k]!), c.map((x, k) => x - a[k]!)];
  return [u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!];
}

/** Every plate of the armour, by region, as `raisePlates` takes them. */
function platesOf() {
  const a = UPPER_ARMOUR;
  const layout = { gap: a.gap };
  return {
    chest: ringPlates(uprightFrame(a.chest.axis), { ...layout, plates: mirrored(a.chest.plates) }, [], ([x]) => Math.abs(x!) - a.chest.reach),
    shoulders: ARMS.flatMap((arm) => ringPlates(armFrame({ side: arm.side, from: arm.upperarm, to: arm.lowerarm }), { ...layout, plates: a.shoulders.plates })),
    forearms: ARMS.flatMap((arm) => ringPlates(armFrame({ side: arm.side, from: arm.lowerarm, to: arm.hand }), { ...layout, plates: a.arms.forearm })),
    hands: ARMS.flatMap((arm) => ringPlates(armFrame({ side: arm.side, from: arm.hand, to: arm.knuckle }), { ...layout, plates: a.arms.hand })),
    face: ringPlates(uprightFrame(a.face.axis), { ...layout, plates: mirrored(a.face.plates) }),
  };
}

describe('armouredUpperBody', () => {
  const bare = joined(TUBES.map((tube) => tubeMesh(tube)));
  const place = (v: Vertex) => v.POSITION.map((x) => Math.round(x * 1e5)).join(',');
  const armoured = armouredUpperBody(bare, { arms: ARMS }, CHROME, place);
  const plates = platesOf();
  const corners = (triangles: number[], t: number) => triangles.slice(t, t + 3).map((v) => armoured.vertices[v]!);
  const allPlates = Object.values(plates).flat();

  for (const [region, regionPlates] of Object.entries(plates)) {
    it(`raises every plate of the ${region} clearly proud of the body`, () => {
      for (const plate of regionPlates) {
        const on = armoured.vertices.filter((v) => plate.edge(v.POSITION) < -0.002);
        expect(on.length).toBeGreaterThan(0);
        for (const v of on) expect(outside(v.POSITION)).toBeGreaterThan(0.0035);
      }
    });
  }

  it('puts up walls that face away from their plates', () => {
    let walls = 0;
    for (let t = 0; t < armoured.dark.length; t += 3) {
      const points = corners(armoured.dark, t).map((v) => v.POSITION);
      const rise = points.map(outside);
      const n = faceNormal(points);
      const length = Math.hypot(...n);
      if (Math.max(...rise) - Math.min(...rise) < 0.002 || length < 1e-12) continue;
      walls++;
      const middle = [0, 1, 2].map((k) => points.reduce((sum, p) => sum + p[k]!, 0) / 3);
      const plate = allPlates.reduce((near, p) => (Math.abs(p.edge(middle)) < Math.abs(near.edge(middle)) ? p : near));
      const ahead = middle.map((x, k) => x + (n[k]! / length) * 0.001);
      expect(plate.edge(ahead)).toBeGreaterThan(plate.edge(middle));
    }
    expect(walls).toBeGreaterThan(0);
  });

  it('cuts the cheek lines into the face, dark and unraised', () => {
    const lines = armoured.dark.map((v) => armoured.vertices[v]!).filter((v) => CHROME.face(v) >= 0 && Math.abs(v.POSITION[1]! - 1.64) < 0.02);
    expect(lines.length).toBeGreaterThan(0);
    for (const v of lines) expect(Math.abs(outside(v.POSITION))).toBeLessThan(0.0005);
  });

  it('keeps the outline within 8 mm of the bare body and sinks nothing into it', () => {
    const heights = armoured.vertices.map((v) => outside(v.POSITION));
    expect(heights.reduce((a, b) => Math.max(a, b))).toBeLessThan(0.008);
    expect(heights.reduce((a, b) => Math.min(a, b))).toBeGreaterThan(-0.001);
  });

  it('keeps the armour on the chrome, clear of where it ends, and the glass as it was', () => {
    const lifted = armoured.vertices.filter((v) => outside(v.POSITION) > 0.0005);
    const dark = armoured.dark.map((v) => armoured.vertices[v]!);
    expect(lifted.length).toBeGreaterThan(0);
    for (const v of [...lifted, ...dark]) expect(onChrome(v)).toBe(true);
    bare.vertices.forEach((v, i) => {
      if (!onChrome(v)) expect(armoured.vertices[i]!.POSITION).toEqual(v.POSITION);
    });
    const glass = (vertices: Vertex[], triangles: number[]) =>
      Array.from({ length: triangles.length / 3 }, (_, t) => t * 3).filter((t) => [0, 1, 2].every((k) => !onChrome(vertices[triangles[t + k]!]!))).length;
    expect(glass(armoured.vertices, armoured.triangles)).toBe(glass(bare.vertices, bare.triangles));
  });

  it('skins every new point as the surface where it lies, so the armour bends with the body', () => {
    for (const v of armoured.vertices.slice(bare.vertices.length)) {
      expect(v.WEIGHTS_0.reduce((sum, w) => sum + w, 0)).toBeCloseTo(1, 6);
      const { joints } = nearestTube(v.POSITION).tube;
      for (const [k, joint] of v.JOINTS_0.entries()) if (v.WEIGHTS_0[k]! > 0) expect(joints).toContain(joint);
    }
  });
});
