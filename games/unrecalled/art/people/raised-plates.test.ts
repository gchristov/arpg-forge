import { describe, expect, it } from 'vitest';
import { raisePlates, type Vertex } from './raised-plates.mjs';

/** Flat ground 20 cm across, facing up, in triangles 1 cm across, every point skinned to one bone. */
function flatGround() {
  const [cells, size] = [20, 0.01];
  const vertices: Vertex[] = [];
  const triangles: number[] = [];
  for (let i = 0; i <= cells; i++) {
    for (let k = 0; k <= cells; k++) {
      vertices.push({ POSITION: [(i - cells / 2) * size, 0, (k - cells / 2) * size], NORMAL: [0, 1, 0], JOINTS_0: [0, 0, 0, 0], WEIGHTS_0: [1, 0, 0, 0] });
    }
  }
  const at = (i: number, k: number) => i * (cells + 1) + k;
  for (let i = 0; i < cells; i++) {
    for (let k = 0; k < cells; k++) triangles.push(at(i, k), at(i, k + 1), at(i + 1, k + 1), at(i, k), at(i + 1, k + 1), at(i + 1, k));
  }
  return { vertices, triangles };
}

describe('raisePlates', () => {
  const [radius, lift] = [0.05, 0.003];
  const outFromMiddle = ([x, , z]: number[]) => Math.hypot(x!, z!) - radius;
  const raised = raisePlates({ ...flatGround(), inside: () => true, plates: [{ edge: outFromMiddle, lift: () => lift }] });
  const at = (v: number) => raised.vertices[v]!;

  it('lifts the plate by its lift and leaves the ground beside its edge where it was, with no slope between', () => {
    // The cut runs straight across each triangle, so it lies a little inside the round edge; a millimetre clears it.
    let [lifted, left] = [0, 0];
    for (let t = 0; t < raised.triangles.length; t += 3) {
      const corners = raised.triangles.slice(t, t + 3);
      const heights = corners.map((v) => at(v).POSITION[1]!);
      const edges = corners.map((v) => outFromMiddle(at(v).POSITION));
      for (const h of heights) expect(h).toBeCloseTo(heights[0]!, 9);
      if (edges.some((e) => e < -0.001)) expect(heights[0]).toBeCloseTo(lift, 9);
      if (edges.some((e) => e > 0.001)) expect(heights[0]).toBeCloseTo(0, 9);
      if (heights[0]! > lift / 2) lifted++;
      else left++;
    }
    expect(lifted).toBeGreaterThan(0);
    expect(left).toBeGreaterThan(0);
  });

  it('stands a wall round it that faces away from it', () => {
    expect(raised.dark.length).toBeGreaterThan(0);
    for (const v of raised.dark) {
      const { POSITION: [x, , z], NORMAL: [nx, ny, nz] } = at(v);
      expect((x! * nx! + z! * nz!) / Math.hypot(x!, z!)).toBeGreaterThan(0.9);
      expect(Math.abs(ny!)).toBeLessThan(1e-9);
    }
  });
});
