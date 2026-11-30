import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { GroundCircles } from './ground-circles';

const shown = (scene: THREE.Scene) =>
  scene.children.filter((o) => o.visible) as Array<THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>>;

describe('GroundCircles', () => {
  it('draws circles on the ground in their colour, as big and as see-through as told', () => {
    const scene = new THREE.Scene();
    new GroundCircles(scene, 0x0000ff).show([{ x: 2, y: 3, radius: 1.5, opacity: 0.4 }]);
    const [circle] = shown(scene);
    expect([circle!.position.x, circle!.position.z, circle!.scale.x]).toEqual([2, 3, 1.5]);
    expect(circle!.material.color.getHex()).toBe(0x0000ff);
    expect(circle!.material.opacity).toBe(0.4);
  });

  it('hides circles no longer given', () => {
    const scene = new THREE.Scene();
    const circles = new GroundCircles(scene, 0x0000ff);
    circles.show([{ x: 2, y: 3, radius: 1.5, opacity: 0.4 }, { x: 4, y: 3, radius: 1, opacity: 0.4 }]);
    circles.show([{ x: 2, y: 3, radius: 1.5, opacity: 0.4 }]);
    expect(shown(scene)).toHaveLength(1);
  });
});
