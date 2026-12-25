import { describe, expect, it } from 'vitest';
import { cutAlong, lifted } from './raised-plates.mjs';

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

describe('cutAlong', () => {
  const plain = ground();
  // A plate over the back of the square, its edge across it at z = 0.45, between rows of points.
  const cut = cutAlong({ ...plain, chosen: () => true, edge: ([, , z]: number[]) => z! - 0.45 });
  const raised = lifted(cut.vertices, (i: number, v: Vertex) =>
    (cut.lip.has(i) || cut.wallTop.has(i) || (!cut.foot.has(i) && !cut.wallFoot.has(i) && v.POSITION[2]! < 0.45) ? 0.01 : 0), cut.surface);
  const faces = Array.from({ length: cut.triangles.length / 3 }, (_, t) => cut.triangles.slice(t * 3, t * 3 + 3).map((v) => raised[v]!.POSITION));

  it('lifts the plate and leaves the rest where it was, with a hard step between', () => {
    for (const [i, v] of raised.entries()) {
      if (cut.wallFoot.has(i) || cut.wallTop.has(i)) continue;
      const expected = v.POSITION[2]! < 0.45 || cut.lip.has(i) ? 0.01 : 0;
      expect(v.POSITION[1]).toBeCloseTo(expected, 9);
    }
    expect(cut.lip.size).toBe(cut.foot.size);
    expect(cut.lip.size).toBeGreaterThan(0);
  });

  it('keeps every face of the surface facing up, and every face of the wall facing away from the plate', () => {
    const walls = faces.filter((f) => Math.abs(f[0]![1]! - f[1]![1]!) + Math.abs(f[1]![1]! - f[2]![1]!) > 1e-6 && f.every((p) => Math.abs(p[2]! - 0.45) < 1e-9));
    expect(walls.length).toBe(6 * 2 * 2);
    for (const f of walls) {
      const n = faceNormal(f);
      expect(n[2]).toBeGreaterThan(0);
    }
    for (const f of faces.filter((x) => !walls.includes(x))) expect(faceNormal(f)[1]).toBeGreaterThan(0);
  });

  it('gives the wall points of their own that face away from the plate, so its edges shade hard', () => {
    for (const i of [...cut.wallFoot, ...cut.wallTop]) {
      const [x, y, z] = cut.vertices[i]!.NORMAL;
      expect([x, y, z].map((c) => Math.round(c! * 1e9) / 1e9 + 0)).toEqual([0, 0, 1]);
    }
  });
});
