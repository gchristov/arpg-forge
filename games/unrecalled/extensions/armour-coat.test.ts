import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CoatedMaterials, coatUniforms, type ArmourCoatLook } from './armour-coat';

const LOOK: ArmourCoatLook = {
  colour: 0x2c3036, metalness: 0.3, roughness: 0.7,
  rim: { colour: 0xffffff, strength: 0.2, power: 3 },
  cracks: {
    cellsAcross: 8, share: 0.5, origin: 0.7, reach: 0.6, width: [0.04, 0.1], colour: 0, glow: 0xffffff, glowStrength: 1, flakeFrom: 0.6, flakeShare: 0.3,
  },
};

function coated(): { materials: CoatedMaterials; material: THREE.MeshStandardMaterial } {
  const materials = new CoatedMaterials();
  const material = new THREE.MeshStandardMaterial();
  materials.add(material, coatUniforms(LOOK, new THREE.Box3(new THREE.Vector3(), new THREE.Vector3(1, 1, 1))));
  return { materials, material };
}

describe('CoatedMaterials', () => {
  it('recompiles a material once to put its coat on, and leaves it alone after, so it costs nothing each frame', () => {
    const { materials, material } = coated();
    materials.keep();
    const version = material.version;
    const compile = material.onBeforeCompile;
    expect(version).toBeGreaterThan(0);
    materials.keep();
    materials.keep();
    expect([material.version, material.onBeforeCompile]).toEqual([version, compile]);
  });

  it('puts its coat back once something else changes how the material compiles', () => {
    const { materials, material } = coated();
    materials.keep();
    const version = material.version;
    material.onBeforeCompile = () => {};
    materials.keep();
    expect(material.version).toBe(version + 1);
  });
});
