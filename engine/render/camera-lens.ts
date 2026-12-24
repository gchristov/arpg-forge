import * as THREE from 'three';
import { elevationOf, framing, screenZoom } from './camera-angle';
import type { CameraLook } from './look';

/** On-screen width of one tile at zoom 1. */
export const TILE_PIXELS = 64;
const ORTHOGRAPHIC_DISTANCE = 60;

export type Lens = THREE.OrthographicCamera | THREE.PerspectiveCamera;

/** A camera of the kind the look asks for: with perspective at a field of view above 0, else without; `current` if it's already that kind. */
export function lensFor(look: CameraLook, current?: Lens): Lens {
  const perspective = (look.fieldOfView ?? 0) > 0;
  if (current && current instanceof THREE.PerspectiveCamera === perspective) return current;
  return perspective ? new THREE.PerspectiveCamera(look.fieldOfView) : new THREE.OrthographicCamera();
}

/** Points `out` from where the camera looks towards where it stands, by the look's pitch, along the map's diagonal. */
export function viewDirectionOf(look: CameraLook, out: THREE.Vector3): THREE.Vector3 {
  const elevation = elevationOf(look);
  return out.set(Math.cos(elevation) / Math.SQRT2, Math.sin(elevation), Math.cos(elevation) / Math.SQRT2);
}

/**
 * Fits `lens` to a screen of this size by the look: its projection, and how far back it stands and how many screen
 * pixels it shows to a world unit where it looks.
 */
export function fitLens(lens: Lens, look: CameraLook, width: number, height: number): { distance: number; pixelsPerUnit: number } {
  const { fieldOfView } = framing(look, width, height);
  const pixelsPerUnit = (TILE_PIXELS * screenZoom(look, width, height)) / Math.SQRT2;
  const halfW = width / 2 / pixelsPerUnit;
  const halfH = height / 2 / pixelsPerUnit;
  let distance = ORTHOGRAPHIC_DISTANCE;
  if (lens instanceof THREE.PerspectiveCamera) {
    // A game with perspective keeps it, upright or not.
    if (fieldOfView > 0) lens.fov = fieldOfView;
    // Far enough back that the ground where it looks is framed as without perspective.
    distance = halfH / Math.tan((lens.fov * Math.PI) / 360);
    Object.assign(lens, { aspect: width / height, near: Math.max(0.5, distance - 40), far: distance + 80 });
  } else {
    Object.assign(lens, { left: -halfW, right: halfW, top: halfH, bottom: -halfH, near: 0.1, far: 200 });
  }
  lens.updateProjectionMatrix();
  return { distance, pixelsPerUnit };
}
