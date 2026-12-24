import { describe, expect, it } from 'vitest';
import { SMOOTHING, normalsOf, smoothFoot } from './robot-feet.mjs';

/** A block of a foot's size standing on the ground, y up and facing z, its front split into toes by grooves on top. */
function toedFoot() {
  const [width, length, height, across, along] = [0.1, 0.25, 0.04, 26, 50];
  const ball = 0.17;
  const top = (x: number, z: number) => {
    const toes = Math.min(1, Math.max(0, (z - ball) / 0.02));
    return height * (1 - (0.5 * Math.max(0, z - ball)) / (length - ball)) - toes * 0.01 * (0.5 - 0.5 * Math.cos((2 * Math.PI * x) / 0.02));
  };
  const points: number[][] = [];
  const triangles: number[] = [];
  const at = (layer: number, i: number, k: number) => (layer * (across + 1) + i) * (along + 1) + k;
  for (const layer of [0, 1]) {
    for (let i = 0; i <= across; i++) {
      for (let k = 0; k <= along; k++) {
        const [x, z] = [(width * i) / across, (length * k) / along];
        points.push([x, layer === 1 ? top(x, z) : 0, z]);
      }
    }
  }
  const quad = (a: number, b: number, c: number, d: number) => triangles.push(a, b, c, a, c, d);
  for (let i = 0; i < across; i++) {
    for (let k = 0; k < along; k++) {
      quad(at(1, i, k), at(1, i, k + 1), at(1, i + 1, k + 1), at(1, i + 1, k));
      quad(at(0, i, k), at(0, i + 1, k), at(0, i + 1, k + 1), at(0, i, k + 1));
    }
  }
  for (let i = 0; i < across; i++) {
    quad(at(0, i, 0), at(1, i, 0), at(1, i + 1, 0), at(0, i + 1, 0));
    quad(at(0, i, along), at(0, i + 1, along), at(1, i + 1, along), at(1, i, along));
  }
  for (let k = 0; k < along; k++) {
    quad(at(0, 0, k), at(0, 0, k + 1), at(1, 0, k + 1), at(1, 0, k));
    quad(at(0, across, k), at(1, across, k), at(1, across, k + 1), at(0, across, k + 1));
  }
  const isTop = points.map((_, v) => v >= (across + 1) * (along + 1));
  return { points, triangles, isTop, ankle: 0.06, ball, tip: length };
}

/** How far each point lies in from the middle of its neighbours, along its normal: deep in a groove, it's large. */
function hollowness(points: number[][], triangles: number[]) {
  const neighbours = points.map(() => new Set<number>());
  for (let t = 0; t < triangles.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const [a, b] = [triangles[t + k]!, triangles[t + ((k + 1) % 3)]!];
      neighbours[a]!.add(b);
      neighbours[b]!.add(a);
    }
  }
  const normals = normalsOf(points, triangles);
  return points.map((p, v) => {
    const around = [...neighbours[v]!];
    const middle = [0, 1, 2].map((k) => around.reduce((sum, n) => sum + points[n]![k]!, 0) / around.length);
    return [0, 1, 2].reduce((sum, k) => sum + (middle[k]! - p[k]!) * normals[v]![k]!, 0);
  });
}

describe('smoothFoot', () => {
  const foot = toedFoot();
  // Everything but the back, which joins the rest of the leg.
  const moving = foot.points.map(([, , z]) => z! > 0.01);
  const sole = foot.points.map((_, v) => !foot.isTop[v]);
  const smoothing = { ...SMOOTHING, cell: 0.003 };
  const smoothed = smoothFoot({ ...foot, moving, sole, smoothing });
  const toeTops = foot.points.flatMap(([x, , z], v) => (foot.isTop[v] && z! > foot.ball + 0.02 && z! < foot.tip - 0.01 && x! > 0.01 && x! < 0.09 ? [v] : []));

  it('merges the toes into one smooth front: no point on top of them lies in a hollow between toes', () => {
    const before = hollowness(foot.points, foot.triangles);
    const after = hollowness(smoothed, foot.triangles);
    expect(Math.max(...toeTops.map((v) => before[v]!))).toBeGreaterThan(0.002);
    expect(Math.max(...toeTops.map((v) => after[v]!))).toBeLessThan(0.0005);
  });

  it('keeps the sole flat on the ground', () => {
    const under = foot.points.flatMap(([x, , z], v) => (sole[v] && x! > 0.02 && x! < 0.08 && z! > 0.03 && z! < 0.22 ? [v] : []));
    expect(under.length).toBeGreaterThan(100);
    for (const v of under) expect(smoothed[v]![1]).toBe(foot.points[v]![1]);
    expect(Math.min(...smoothed.map(([, y]) => y!))).toBeGreaterThanOrEqual(-0.0005);
  });

  it('keeps the foot about as long, and leaves the points it was not given where they were', () => {
    const tip = Math.max(...smoothed.map(([, , z]) => z!));
    expect(tip).toBeGreaterThan(foot.tip - 0.01);
    foot.points.forEach((p, v) => {
      if (!moving[v]) expect(smoothed[v]).toEqual(p);
    });
  });
});
