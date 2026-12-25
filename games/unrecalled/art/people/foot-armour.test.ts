import { describe, expect, it } from 'vitest';
import { armouredFeet } from './foot-armour.mjs';

interface Vertex {
  POSITION: number[];
  NORMAL: number[];
  JOINTS_0: number[];
  WEIGHTS_0: number[];
}

const CENTRE = [0.12, 0.05, -0.05];
const RADII = [0.05, 0.05, 0.15];

/**
 * A smooth foot: an egg 10 cm wide and tall and 30 cm long, standing on the ground (y = 0), facing z, on the left
 * (x above zero), its points in rings round its long axis.
 */
function eggFoot(rings = 60, round = 64) {
  const vertices: Vertex[] = [];
  for (let i = 0; i <= rings; i++) {
    const along = -Math.cos((Math.PI * i) / rings);
    const across = Math.sqrt(Math.max(0, 1 - along * along));
    for (let k = 0; k < round; k++) {
      const turn = (2 * Math.PI * k) / round;
      const unit = [across * Math.cos(turn), across * Math.sin(turn), along];
      const normal = unit.map((u, j) => u / RADII[j]!);
      const length = Math.hypot(...normal);
      vertices.push({
        POSITION: unit.map((u, j) => CENTRE[j]! + u * RADII[j]!),
        NORMAL: normal.map((n) => n / length),
        JOINTS_0: [1, 2, 0, 0],
        WEIGHTS_0: [i / rings, 1 - i / rings, 0, 0],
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

/** How far a point lies outside the egg's surface, in metres (below zero inside it), near enough for a few mm. */
function outside(p: number[]) {
  const q = p.map((x, j) => (x - CENTRE[j]!) / RADII[j]!);
  const gradient = q.map((x, j) => (2 * x) / RADII[j]!);
  return (q.reduce((sum, x) => sum + x * x, 0) - 1) / Math.hypot(...gradient);
}

describe('armouredFeet', () => {
  const bare = eggFoot();
  const foot = { side: 1, axis: { at: [CENTRE[0]!, CENTRE[2]! - RADII[2]!], along: [0, 1] }, ball: 0.03, ground: 0 };
  const place = (v: Vertex) => v.POSITION.map((x) => Math.round(x * 1e5)).join(',');
  const armoured = armouredFeet(bare, [foot], place);
  const heights = armoured.vertices.map((v) => outside(v.POSITION));

  it('raises plates that stand clearly proud of the foot, with dark walls, rims and lines between them', () => {
    expect(Math.max(...heights)).toBeGreaterThan(0.005);
    expect(armoured.dark.length).toBeGreaterThan(0);
    const share = heights.filter((h) => h > 0.0045).length / heights.length;
    expect(share).toBeGreaterThan(0.2);
  });

  it('keeps the outline within 8 mm of the bare foot, nothing sunk into it and the sole on the ground', () => {
    expect(Math.max(...heights)).toBeLessThan(0.008);
    expect(Math.min(...heights)).toBeGreaterThan(-0.001);
    const extent = (vertices: Vertex[], k: number): [number, number] =>
      [Math.min(...vertices.map((v) => v.POSITION[k]!)), Math.max(...vertices.map((v) => v.POSITION[k]!))];
    for (const k of [0, 1, 2]) {
      const [[from, to], [armouredFrom, armouredTo]] = [extent(bare.vertices, k), extent(armoured.vertices, k)];
      expect(from - armouredFrom).toBeLessThan(0.008);
      expect(armouredTo - to).toBeLessThan(0.008);
    }
    expect(extent(armoured.vertices, 1)[0]).toBeCloseTo(extent(bare.vertices, 1)[0], 6);
  });

  it('skins every new point as the surface where it lies, so the armour bends with the foot', () => {
    for (const v of armoured.vertices.slice(bare.vertices.length)) {
      expect(v.WEIGHTS_0.reduce((sum, w) => sum + w, 0)).toBeCloseTo(1, 6);
      for (const [k, joint] of v.JOINTS_0.entries()) if (v.WEIGHTS_0[k]! > 0) expect([1, 2]).toContain(joint);
    }
  });
});
