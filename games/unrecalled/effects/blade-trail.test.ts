import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BladeTrail } from './blade-trail';

function trailIn(): { trail: BladeTrail; mesh: () => THREE.Mesh } {
  let added: THREE.Object3D | null = null;
  const trail = new BladeTrail({ add: (object) => (added = object) }, 0.15, 2.5);
  return { trail, mesh: () => added as unknown as THREE.Mesh };
}

/** The blade swinging round a quarter circle in three frames, its tip a tile out. */
function swing(trail: BladeTrail): void {
  for (const angle of [0, Math.PI / 4, Math.PI / 2]) {
    trail.leave({ x: 0, y: 0, h: 1 }, { x: Math.cos(angle), y: Math.sin(angle), h: 1 });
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
});
