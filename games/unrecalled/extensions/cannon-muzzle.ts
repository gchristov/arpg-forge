import * as THREE from 'three';
import type { ArmPoint } from '../effects/fist-glow';

/** Where the cannon's muzzle is, and the way along the ground it points, a unit vector. */
export interface Muzzle extends ArmPoint {
  dirX: number;
  dirY: number;
}

/**
 * The EMP cannon U-7 wears, its model on its shoulder: `dressWorn` keeps the model as it's put on, and `find` says where
 * its muzzle is as of the last frame drawn, `muzzle` in the model's own units along its barrels (its +z), and the way
 * it points along the ground. False while it isn't worn.
 */
export function cannonMuzzle(muzzle: number) {
  let worn: THREE.Object3D | null = null;
  const at = new THREE.Vector3();
  const way = new THREE.Vector3();
  const facing = new THREE.Quaternion();

  const dressWorn = (model: THREE.Object3D): void => {
    worn = model;
  };

  const find = (out: Muzzle): boolean => {
    if (!worn || !inScene(worn)) return false;
    worn.localToWorld(at.set(0, 0, muzzle));
    way.set(0, 0, 1).applyQuaternion(worn.getWorldQuaternion(facing));
    const along = Math.hypot(way.x, way.z) || 1;
    out.x = at.x;
    out.y = at.z;
    out.h = at.y;
    out.dirX = way.x / along;
    out.dirY = way.z / along;
    return true;
  };

  return { dressWorn, find };
}

/** Whether `object` is still in a scene, not taken off what wore it. */
function inScene(object: THREE.Object3D): boolean {
  let o = object;
  while (o.parent) o = o.parent;
  return o instanceof THREE.Scene;
}
