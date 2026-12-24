import { describe, expect, it } from 'vitest';
import { type BootPart, RIM, bootShape, onOutline } from './boot.mjs';

/** Roughly the outline U-7's left cuff is fitted to in its bind pose, the gap round its glass included. */
const OUTLINE = { middle: [0.128, -0.088] as [number, number], half: [0.04, 0.054] as [number, number] };
const { boot, band, studs } = bootShape(OUTLINE);

const pointsOf = ({ positions }: BootPart): number[][] =>
  Array.from({ length: positions.length / 3 }, (_, v) => positions.slice(v * 3, v * 3 + 3));

describe('bootShape', () => {
  const points = pointsOf(boot);

  it('stands on a flat sole: its lowest points all lie on the ground, under the length of the foot', () => {
    const lowest = Math.min(...points.map(([, y]) => y!));
    expect(lowest).toBe(0);
    const ground = points.filter(([, y]) => y! < 0.002);
    expect(ground.every(([, y]) => y === 0)).toBe(true);
    const length = (ps: number[][]) => Math.max(...ps.map(([, , z]) => z!)) - Math.min(...ps.map(([, , z]) => z!));
    expect(length(ground)).toBeGreaterThan(length(points) * 0.9);
  });

  it('reaches further ahead of the ankle, to the toe, than behind it, to the heel', () => {
    const zs = points.map(([, , z]) => z!);
    const [toe, heel, ankle] = [Math.max(...zs), Math.min(...zs), OUTLINE.middle[1]];
    expect(heel).toBeLessThan(ankle);
    expect(toe - ankle).toBeGreaterThan((ankle - heel) * 2);
  });

  it('closes its cuff round the leg: the leg just inside the outline lies within the rim', () => {
    const rim = points.filter(([, y]) => Math.abs(y! - RIM) < 1e-9).map(([x, , z]) => [x!, z!]);
    const [mx, mz] = OUTLINE.middle;
    rim.sort((a, b) => Math.atan2(a[0]! - mx, a[1]! - mz) - Math.atan2(b[0]! - mx, b[1]! - mz));
    const inside = ([x, z]: number[]) => {
      let crossings = 0;
      for (let i = 0; i < rim.length; i++) {
        const [a, b] = [rim[i]!, rim[(i + 1) % rim.length]!];
        if ((a[1]! > z!) !== (b[1]! > z!) && x! < a[0]! + ((z! - a[1]!) / (b[1]! - a[1]!)) * (b[0]! - a[0]!)) crossings++;
      }
      return crossings % 2 === 1;
    };
    const leg = Array.from({ length: 64 }, (_, i) => onOutline(OUTLINE, (i / 64) * Math.PI * 2, -0.001));
    expect(rim.length).toBeGreaterThan(8);
    expect(leg.every(inside)).toBe(true);
  });

  it('stays low-poly', () => {
    expect(boot.indices.length / 3).toBeGreaterThanOrEqual(300);
    expect(boot.indices.length / 3).toBeLessThanOrEqual(800);
  });

  it('faces every triangle the way its corners face, out of the boot', () => {
    for (const part of [boot, band, studs]) {
      const at = pointsOf(part);
      const normals = pointsOf({ ...part, positions: part.normals });
      for (let t = 0; t < part.indices.length; t += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => at[part.indices[t + k]!]!);
        const [u, w] = [[0, 1, 2].map((k) => b![k]! - a![k]!), [0, 1, 2].map((k) => c![k]! - a![k]!)];
        const face = [u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!];
        if (Math.hypot(...face) < 1e-12) continue;
        const corner = normals[part.indices[t]!]!;
        expect(face[0]! * corner[0]! + face[1]! * corner[1]! + face[2]! * corner[2]!).toBeGreaterThan(0);
      }
    }
  });
});
