import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { cannonMuzzle, type Muzzle } from './cannon-muzzle';

describe('the worn cannon\'s muzzle', () => {
  const out: Muzzle = { x: 0, y: 0, h: 0, dirX: 0, dirY: 0 };

  it('is at the end of its barrels, pointing the way they do along the ground', () => {
    const cannon = cannonMuzzle(0.5);
    const scene = new THREE.Scene();
    const shoulder = new THREE.Object3D();
    shoulder.position.set(2, 1.4, 3);
    shoulder.rotation.y = Math.PI / 2;
    const model = new THREE.Object3D();
    shoulder.add(model);
    scene.add(shoulder);
    scene.updateMatrixWorld(true);
    cannon.dressWorn(model);
    expect(cannon.find(out)).toBe(true);
    expect(out.x).toBeCloseTo(2.5);
    expect(out.y).toBeCloseTo(3);
    expect(out.h).toBeCloseTo(1.4);
    expect(out.dirX).toBeCloseTo(1);
    expect(out.dirY).toBeCloseTo(0);
  });

  it('is nowhere once the cannon is taken off', () => {
    const cannon = cannonMuzzle(0.5);
    const scene = new THREE.Scene();
    const model = new THREE.Object3D();
    scene.add(model);
    cannon.dressWorn(model);
    model.removeFromParent();
    expect(cannon.find(out)).toBe(false);
  });
});
