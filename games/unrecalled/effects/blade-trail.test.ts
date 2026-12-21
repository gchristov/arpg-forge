import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BladeTrail } from './blade-trail';

function trailIn(): { trail: BladeTrail; mesh: () => THREE.Mesh } {
  let added: THREE.Object3D | null = null;
  const trail = new BladeTrail({ add: (object) => (added = object) }, 0.15, 2.5);
  return { trail, mesh: () => added as unknown as THREE.Mesh };
}

/** The blade swinging round a quarter circle in three frames at 100 a second, its tip a tile out. */
function swing(trail: BladeTrail): void {
  for (const angle of [0, Math.PI / 4, Math.PI / 2]) {
    trail.leave({ x: 0, y: 0, h: 1 }, { x: Math.cos(angle), y: Math.sin(angle), h: 1 });
    trail.update(0.01, 0xffffff, 1);
  }
}

describe('BladeTrail', () => {
  it('draws several points between each frame\'s places, so a fast swing curves rather than turning corners', () => {
    const { trail, mesh } = trailIn();
    swing(trail);
    trail.update(0, 0xffffff, 1);
    const drawn = mesh().geometry.drawRange.count / ((4 - 1) * 6) + 1;
    expect(drawn).toBeGreaterThan(3);
  });

  it('passes through each frame\'s place, its tip staying on the arc the blade swept', () => {
    const { trail, mesh } = trailIn();
    swing(trail);
    trail.update(0, 0xffffff, 1);
    const positions = mesh().geometry.attributes.position!.array as Float32Array;
    const count = mesh().geometry.drawRange.count / ((4 - 1) * 6) + 1;
    // The tip is the last of each point's four rows; on the ground it's (x, z).
    const tip = (point: number) => ({ x: positions[(point * 4 + 3) * 3]!, y: positions[(point * 4 + 3) * 3 + 2]! });
    expect(tip(0).x).toBeCloseTo(0, 5);
    expect(tip(0).y).toBeCloseTo(1, 5);
    for (let point = 0; point < count; point++) expect(Math.hypot(tip(point).x, tip(point).y)).toBeCloseTo(1, 1);
  });

  it('draws no ribbon between two sweeps 0.07 s apart, each still drawn while it fades', () => {
    const { trail, mesh } = trailIn();
    const sweep = (fromX: number) => {
      for (const angle of [0, Math.PI / 4, Math.PI / 2]) {
        trail.leave({ x: fromX, y: 0, h: 1 }, { x: fromX + Math.cos(angle), y: Math.sin(angle), h: 1 });
        trail.update(0.01, 0xffffff, 1);
      }
    };
    sweep(0);
    trail.update(0.07, 0xffffff, 1);
    trail.break();
    sweep(5);
    const { geometry } = mesh();
    const positions = geometry.attributes.position!.array as Float32Array;
    const colours = geometry.attributes.color!.array as Float32Array;
    const count = geometry.drawRange.count / ((4 - 1) * 6) + 1;
    const tipX = (point: number) => positions[(point * 4 + 3) * 3]!;
    const lit = (point: number) => colours.slice(point * 4 * 3, (point + 1) * 4 * 3).some((c) => c > 0);
    const near = (x: number) => Array.from({ length: count }, (_, point) => point).filter((point) => lit(point) && Math.abs(tipX(point) - x) < 1.5);
    expect(near(5.5).length).toBeGreaterThan(1);
    expect(near(0.5).length).toBeGreaterThan(1);
    for (let point = 0; point < count - 1; point++) {
      // A strip between two points far apart could only join the sweeps; it's unlit at both ends.
      if (Math.abs(tipX(point + 1) - tipX(point)) > 2) expect([lit(point), lit(point + 1)]).toEqual([false, false]);
    }
  });

  it('reaches back over its whole fade at any frame rate, even 240 a second', () => {
    const seconds = 0.15;
    const frame = 1 / 240;
    const turn = 2;
    const { trail, mesh } = trailIn();
    let angle = 0;
    for (let k = 0; k < 120; k++) {
      angle = k * frame * turn;
      trail.leave({ x: 0, y: 0, h: 1 }, { x: Math.cos(angle), y: Math.sin(angle), h: 1 });
      trail.update(frame, 0xffffff, 1);
    }
    const positions = mesh().geometry.attributes.position!.array as Float32Array;
    const last = mesh().geometry.drawRange.count / ((4 - 1) * 6);
    const oldest = Math.atan2(positions[(last * 4 + 3) * 3 + 2]!, positions[(last * 4 + 3) * 3]!);
    // Its oldest place is short of the fade by no more than the samples' spacing: a frame more than their least.
    expect((angle - oldest) / turn).toBeGreaterThan(seconds - seconds / 31 - frame);
    expect((angle - oldest) / turn).toBeLessThan(seconds);
  });
});
