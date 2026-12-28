import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { heroHeat, type HeroHeatLook } from './hero-heat';

const LOOK: HeroHeatLook = {
  colours: { cool: 0x0000ff, warm: 0xffff00, hot: 0xff0000 },
  ease: 0.5,
  joints: { materials: ['Joint'], from: 0.5, strength: 2 },
  light: { radius: 1.5, strength: 1, coolDims: 0.5 },
};

/** A model with one part in the joints' material, and the heat look dressed on it. */
function dressed() {
  const tints: number[] = [];
  const heat = heroHeat(LOOK, { tint: (colour) => tints.push(colour) });
  const joint = new THREE.MeshStandardMaterial();
  joint.name = 'Joint';
  const model = new THREE.Group();
  model.add(new THREE.Mesh(new THREE.BoxGeometry(), joint));
  heat.dress(model);
  const lights: number[][] = [];
  const draw = (to: number, lit = 1, seconds = 1) =>
    heat.draw(to, 2, 3, lit, seconds, (x, y, radius, colour, intensity) => lights.push([x, y, radius, colour, intensity]));
  return { draw, joint, tints, lights };
}

describe('U-7 heating up', () => {
  it('stays cool while full: its core in its own colour, its joints dark, no warm light and all its cool light', () => {
    const { draw, joint, tints, lights } = dressed();
    expect(draw(0)).toBe(1);
    expect([tints, joint.emissiveIntensity, lights]).toEqual([[0x0000ff], 0, []]);
  });

  it('warms its core, joints and light as it drains, dimming its cool light', () => {
    const { draw, joint, tints, lights } = dressed();
    expect(draw(1)).toBe(0.5);
    expect(tints.at(-1)).toBe(0xff0000);
    expect([joint.emissive.getHex(), joint.emissiveIntensity]).toEqual([0xff0000, 2]);
    expect(lights).toEqual([[2, 3, 1.5, 0xff0000, 1]]);
  });

  it('catches up with the core over its ease rather than jumping', () => {
    const { draw, tints } = dressed();
    draw(1, 1, 0.25);
    expect(tints.at(-1)).toBe(0xffff00);
  });

  it('shows no warm light or glowing joints while its core is out', () => {
    const { draw, joint, lights } = dressed();
    draw(1, 0);
    expect([joint.emissiveIntensity, lights]).toEqual([0, []]);
  });
});
