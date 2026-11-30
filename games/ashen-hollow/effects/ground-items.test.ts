import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { GroundItems, type ItemLook } from './ground-items';

const GOLD: ItemLook = { colour: 0xffff00, glow: 0.35, coin: { radius: 0.12, thickness: 0.06 }, height: 0.08, bob: { height: 0.03, rate: 3 }, spin: 1.5 };
const POTION: ItemLook = { ...GOLD, colour: 0xff0000 };

const shown = (scene: THREE.Scene, colour: number) => scene.children.filter((o) =>
  o instanceof THREE.Mesh && o.visible && (o.material as THREE.MeshLambertMaterial).color.getHex() === colour) as THREE.Mesh[];

describe('GroundItems', () => {
  it('draws each kind of item as a coin of its size, at its height, bobbing and turning as its look says', () => {
    const scene = new THREE.Scene();
    new GroundItems(scene, { gold: GOLD }).show([{ kind: 'gold', x: 0, y: 0, z: 0 }], Math.PI / 6);
    const [coin] = shown(scene, 0xffff00);
    expect((coin!.geometry as THREE.CylinderGeometry).parameters).toMatchObject({ radiusTop: 0.12, height: 0.06 });
    expect((coin!.material as THREE.MeshLambertMaterial).emissiveIntensity).toBe(0.35);
    expect(coin!.position.y).toBeCloseTo(0.08 + 0.03);
    expect(coin!.rotation.y).toBeCloseTo((1.5 * Math.PI) / 6);
  });

  it("shifts each coin's bob and turn by where it lies, and holds one still while it falls", () => {
    const scene = new THREE.Scene();
    new GroundItems(scene, { gold: GOLD }).show([{ kind: 'gold', x: 1, y: 2, z: 0 }, { kind: 'gold', x: 3, y: 4, z: 0.5 }], 1);
    const [lying, falling] = shown(scene, 0xffff00);
    expect(lying!.position.y).toBeCloseTo(0.08 + Math.sin(3 + 7) * 0.03);
    expect(lying!.rotation.y).toBeCloseTo(1.5 + 2);
    expect(falling!.position.y).toBeCloseTo(0.08 + 0.5);
  });

  it("shows only the items given, by kind, and none of a kind the look doesn't name", () => {
    const scene = new THREE.Scene();
    const items = new GroundItems(scene, { gold: GOLD, healingItem: POTION });
    items.show([
      { kind: 'gold', x: 1, y: 0, z: 0 }, { kind: 'healingItem', x: 2, y: 0, z: 0 },
      { kind: 'gold', x: 3, y: 0, z: 0 }, { kind: 'key', x: 4, y: 0, z: 0 },
    ], 0);
    expect(shown(scene, 0xffff00).map((m) => m.position.x)).toEqual([1, 3]);
    expect(shown(scene, 0xff0000).map((m) => m.position.x)).toEqual([2]);
    items.show([{ kind: 'healingItem', x: 5, y: 0, z: 0 }], 0);
    expect(shown(scene, 0xffff00)).toEqual([]);
    expect(shown(scene, 0xff0000).map((m) => m.position.x)).toEqual([5]);
  });
});
