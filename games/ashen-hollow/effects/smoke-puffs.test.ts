import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { SmokePuffs } from './smoke-puffs';

const shown = (scene: THREE.Scene) =>
  scene.children.filter((o) => o.visible) as Array<THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>>;

describe('SmokePuffs', () => {
  it('rise and drift as told, growing and fading over their life as the look says', () => {
    const scene = new THREE.Scene();
    const smoke = new SmokePuffs(scene, { colour: 0x654321, size: [0.2, 1], opacity: 0.5 });
    smoke.puff(1, 2, 3, 0.2, -0.4, 1, 1);
    smoke.update(0.5);
    const [puff] = shown(scene);
    expect(puff!.material.color.getHex()).toBe(0x654321);
    expect(puff!.position.x).toBeCloseTo(1.1);
    expect(puff!.position.y).toBeCloseTo(3.5);
    expect(puff!.position.z).toBeCloseTo(1.8);
    expect(puff!.scale.x).toBeCloseTo(0.6);
    expect(puff!.material.opacity).toBeCloseTo(0.25);
    smoke.update(0.5);
    expect(shown(scene)).toEqual([]);
  });

  it('reuse a puff once every one is drifting', () => {
    const scene = new THREE.Scene();
    const smoke = new SmokePuffs(scene, { colour: 0, size: [0.2, 1], opacity: 0.5 });
    for (let i = 0; i < 40; i++) smoke.puff(i, 0, 0, 0, 0, 0, 10);
    expect(shown(scene)).toHaveLength(32);
  });
});
