import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BladeSwish, sweepsNow } from './blade-swish';

describe('sweepsNow', () => {
  it('sweeps from its share of the wind-up to a little past the blow, and not before or after', () => {
    const window = { from: 0.5, after: 0.1 };
    expect(sweepsNow(0.3, 0.7, window)).toBe(false);
    expect(sweepsNow(0.35, 0.7, window)).toBe(true);
    expect(sweepsNow(0.7, 0.7, window)).toBe(true);
    expect(sweepsNow(0.79, 0.7, window)).toBe(true);
    expect(sweepsNow(0.81, 0.7, window)).toBe(false);
  });
});

describe('BladeSwish', () => {
  function swishIn(): { swish: BladeSwish; mesh: () => THREE.Mesh } {
    let added: THREE.Object3D | null = null;
    const swish = new BladeSwish({ add: (object) => (added = object) }, { seconds: 0.15, brightness: 1, from: 0.5, falloff: 2 });
    return { swish, mesh: () => added as unknown as THREE.Mesh };
  }
  const base = { x: 0, y: 0, h: 1 };
  const tipAt = (angle: number) => ({ x: Math.cos(angle) * 2, y: Math.sin(angle) * 2, h: 1 });
  const points = (mesh: THREE.Mesh) => mesh.geometry.drawRange.count / ((4 - 1) * 6) + 1;

  it('follows the blade from part of the way up it to its tip while a blow sweeps, and draws nothing between blows', () => {
    const { swish, mesh } = swishIn();
    swish.draw(0.01, null, base, tipAt(0), 0xffffff);
    expect(mesh().visible).toBe(false);
    for (const angle of [0, 0.4, 0.8]) swish.draw(0.01, 'cut', base, tipAt(angle), 0xffffff);
    expect(mesh().visible).toBe(true);
    const positions = mesh().geometry.attributes.position!.array as Float32Array;
    // The newest point's inner edge is half way up the blade, its outer edge the tip; on the ground they're (x, z).
    expect(Math.hypot(positions[0]!, positions[2]!)).toBeCloseTo(1, 5);
    expect(Math.hypot(positions[9]!, positions[11]!)).toBeCloseTo(2, 5);
  });

  it('starts a ribbon of its own for each blow, not joined to the last', () => {
    const { swish, mesh } = swishIn();
    for (const angle of [0, 0.4, 0.8]) swish.draw(0.01, 'first', base, tipAt(angle), 0xffffff);
    const one = points(mesh());
    for (const angle of [2, 2.4, 2.8]) swish.draw(0.01, 'second', base, tipAt(angle), 0xffffff);
    const colours = mesh().geometry.attributes.color!.array as Float32Array;
    const lit = (point: number) => colours.slice(point * 4 * 3, (point + 1) * 4 * 3).some((c) => c > 0);
    const drawn = points(mesh());
    expect(drawn).toBeGreaterThan(one);
    expect(Array.from({ length: drawn }, (_, point) => lit(point))).toContain(false);
  });

  it('fades what it left once the blade is away, then hides it', () => {
    const { swish, mesh } = swishIn();
    for (const angle of [0, 0.4, 0.8]) swish.draw(0.01, 'cut', base, tipAt(angle), 0xffffff);
    swish.fade(0.2, 0xffffff);
    swish.fade(0, 0xffffff);
    expect(mesh().visible).toBe(false);
  });
});
