import * as THREE from 'three';
import type { Vec2 } from '../core/math';

/**
 * What a model that failed to load, or was never in the library, is drawn in: loud on purpose, so a missing model
 * shows at once rather than passing for a look.
 */
export const ERROR_COLOUR = 0xff00ff;

export interface MarkerSize {
  width: number;
  height: number;
  depth: number;
}

/** A plain box in the error colour, standing on the ground at the origin. Unlit, so it shows in the dark too. */
export function errorMarker(size: MarkerSize): THREE.Mesh {
  return new THREE.Mesh(markerGeometry(size), new THREE.MeshBasicMaterial({ color: ERROR_COLOUR }));
}

/** An error marker standing at each of `at`, along the map's x and y, drawn together. */
export function errorMarkers(at: readonly Vec2[], size: MarkerSize): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(markerGeometry(size), new THREE.MeshBasicMaterial({ color: ERROR_COLOUR }), at.length);
  const matrix = new THREE.Matrix4();
  at.forEach((p, i) => mesh.setMatrixAt(i, matrix.makeTranslation(p.x, 0, p.y)));
  return mesh;
}

function markerGeometry({ width, height, depth }: MarkerSize): THREE.BufferGeometry {
  return new THREE.BoxGeometry(width, height, depth).translate(0, height / 2, 0);
}
