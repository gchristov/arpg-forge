import { describe, expect, it } from 'vitest';
import { cutAlong, raisePlates } from './raised-plates.mjs';

interface Vertex {
  POSITION: number[];
  NORMAL: number[];
  JOINTS_0: number[];
  WEIGHTS_0: number[];
}

/** A flat square of ground, a metre across, facing up, in triangles wound to face up. */
function ground(across = 6) {
  const vertices: Vertex[] = [];
  for (let i = 0; i <= across; i++) {
    for (let k = 0; k <= across; k++) vertices.push({ POSITION: [i / across, 0, k / across], NORMAL: [0, 1, 0], JOINTS_0: [0, 0, 0, 0], WEIGHTS_0: [1, 0, 0, 0] });
  }
  const triangles: number[] = [];
  const at = (i: number, k: number) => i * (across + 1) + k;
  for (let i = 0; i < across; i++) {
    for (let k = 0; k < across; k++) triangles.push(at(i, k), at(i, k + 1), at(i + 1, k + 1), at(i, k), at(i + 1, k + 1), at(i + 1, k));
  }
  return { vertices, triangles };
}

function faceNormal(points: number[][]) {
  const [a, b, c] = points as [number[], number[], number[]];
  const [u, w] = [b.map((x, k) => x - a[k]!), c.map((x, k) => x - a[k]!)];
  return [u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!];
}

const facesOf = (vertices: Vertex[], triangles: number[]) =>
  Array.from({ length: triangles.length / 3 }, (_, t) => triangles.slice(t * 3, t * 3 + 3).map((v) => vertices[v]!.POSITION));
const areaOf = (faces: number[][][]) => faces.reduce((sum, f) => sum + Math.hypot(...faceNormal(f)) / 2, 0);

describe('raisePlates', () => {
  // A plate across the middle of the ground, from z = 0.3 to 0.7, between rows of points; a rim of 0.05 along it; and
  // a line 0.02 wide along z = 0.9, far narrower than a triangle.
  const plate = { edge: ([, , z]: number[]) => Math.max(0.3 - z!, z! - 0.7), lift: () => 0.01 };
  const line = { edges: [([, , z]: number[]) => z! - 0.91, ([, , z]: number[]) => 0.89 - z!] };
  const raised = raisePlates({ ...ground(), inside: () => true, plates: [plate], lines: [line], rim: 0.05 });
  const [surface, dark] = [facesOf(raised.vertices, raised.triangles), facesOf(raised.vertices, raised.dark)];
  const isWall = (f: number[][]) => Math.max(...f.map((p) => p[1]!)) - Math.min(...f.map((p) => p[1]!)) > 1e-6;

  it('lifts the plate by its lift and leaves the surface round it where it was', () => {
    for (const f of surface) {
      const middle = f.reduce((sum, p) => sum + p[2]!, 0) / 3;
      for (const p of f) expect(p[1]).toBeCloseTo(middle > 0.3 && middle < 0.7 ? 0.01 : 0, 9);
    }
  });

  it('puts up walls round the plate that face away from it, and draws them dark', () => {
    const walls = dark.filter(isWall);
    expect(walls.length).toBeGreaterThan(0);
    for (const f of walls) {
      const n = faceNormal(f);
      const middle = f.reduce((sum, p) => sum + p[2]!, 0) / 3;
      expect(n[2]! * (middle - 0.5)).toBeGreaterThan(0);
    }
    expect(surface.some(isWall)).toBe(false);
  });

  it('draws the rim round the plate and the narrow line dark, and nothing else', () => {
    const flat = dark.filter((f) => !isWall(f));
    expect(areaOf(flat)).toBeCloseTo(2 * 0.05 + 0.02, 9);
    for (const f of flat) {
      const middle = f.reduce((sum, p) => sum + p[2]!, 0) / 3;
      const inRim = (middle > 0.25 && middle < 0.3) || (middle > 0.7 && middle < 0.75);
      expect(inRim || Math.abs(middle - 0.9) < 0.01).toBe(true);
    }
  });
});

describe('raisePlates round a curved edge', () => {
  // A round plate, whose edge is curved, so the cut's points, set along straight lines between corners, lie a little
  // either side of it.
  const plate = { edge: ([x, , z]: number[]) => Math.hypot(x! - 0.5, z! - 0.5) - 0.3, lift: () => 0.01 };
  const raised = raisePlates({ ...ground(12), inside: () => true, plates: [plate], rim: 0.02 });
  const heights = (triangles: number[]) =>
    Array.from({ length: triangles.length / 3 }, (_, t) => triangles.slice(t * 3, t * 3 + 3).map((v) => raised.vertices[v]!.POSITION[1]!));

  it('lifts the whole plate and nothing beside it, so no triangle off the plate is pulled up to it', () => {
    for (const corners of heights(raised.triangles)) {
      expect(corners.every((h) => Math.abs(h) < 1e-9) || corners.every((h) => Math.abs(h - 0.01) < 1e-9)).toBe(true);
    }
    const flat = heights(raised.dark).filter((corners) => corners.every((h) => Math.abs(h - corners[0]!) < 1e-9));
    for (const corners of flat) expect(corners[0]).toBeCloseTo(0, 9);
  });
});

describe('cutAlong', () => {
  const cut = cutAlong({ ...ground(), chosen: () => true, edge: ([, , z]: number[]) => z! - 0.45 });

  it('gives the plate its own points along the cut, as many as the surface beside it has', () => {
    expect(cut.lip.size).toBe(cut.foot.size);
    expect(cut.lip.size).toBeGreaterThan(0);
  });

  it('gives the wall points of their own that face away from the plate, so its edges shade hard', () => {
    for (const i of [...cut.wallFoot, ...cut.wallTop]) {
      const [x, y, z] = cut.vertices[i]!.NORMAL;
      expect([x, y, z].map((c) => Math.round(c! * 1e9) / 1e9 + 0)).toEqual([0, 0, 1]);
    }
  });
});
