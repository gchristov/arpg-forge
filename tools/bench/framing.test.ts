import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { screenZoom } from '../../engine/render/camera-angle';
import { fitLens, lensFor, TILE_PIXELS, viewDirectionOf } from '../../engine/render/camera-lens';
import type { CameraLook } from '../../engine/render/look';
import { closenessToShow, closeUp, facingFor, groundCloseness, groundTargetFor, panned, pixelsPerTile, QUICK_TURNS } from './framing';

const CAMERA: CameraLook = {
  pitch: 50, fieldOfView: 32, closeness: 2, screenOffset: 0, follow: 7,
  zoom: { screen: 430, range: [0.78, 1.3] }, shake: { pixels: 0, decay: 1, rate: 60 },
};

/** Where a world point lands on a 1000 by 800 screen whose camera looks at `target` on the ground, as the engine places it. */
function onScreen(camera: CameraLook, target: { x: number; y: number }, point: THREE.Vector3): { x: number; y: number } {
  const lens = lensFor(camera);
  const { distance } = fitLens(lens, camera, 1000, 800);
  const ground = new THREE.Vector3(target.x, 0, target.y);
  lens.position.copy(ground).addScaledVector(viewDirectionOf(camera, new THREE.Vector3()), distance);
  lens.lookAt(ground);
  lens.updateMatrixWorld();
  const projected = point.clone().project(lens);
  return { x: ((projected.x + 1) / 2) * 1000, y: ((1 - projected.y) / 2) * 800 };
}

describe('the bench framing a subject', () => {
  it('faces the subject towards the camera at a turn of 0, away from it at half a turn', () => {
    const towards = facingFor(QUICK_TURNS.front);
    expect(towards.x).toBeCloseTo(Math.SQRT1_2);
    expect(towards.y).toBeCloseTo(Math.SQRT1_2);
    const away = facingFor(QUICK_TURNS.back);
    expect(away.x).toBeCloseTo(-Math.SQRT1_2);
    expect(away.y).toBeCloseTo(-Math.SQRT1_2);
  });

  it('puts a point above the ground in the middle of the screen, with and without perspective', () => {
    for (const camera of [CAMERA, { ...CAMERA, fieldOfView: 0 }, { ...CAMERA, pitch: 20 }]) {
      const point = { x: 4, y: 7, h: 1.1 };
      const shown = onScreen(camera, groundTargetFor(point, camera.pitch), new THREE.Vector3(point.x, point.h, point.y));
      expect(shown.x).toBeCloseTo(500, 3);
      expect(shown.y).toBeCloseTo(400, 3);
    }
  });

  it('pans so what is shown follows the drag', () => {
    const camera = { ...CAMERA, fieldOfView: 0 };
    const pixelsPerTile = (TILE_PIXELS * screenZoom(camera, 1000, 800)) / Math.SQRT2;
    const subject = new THREE.Vector3(0, 0.5, 0);
    const focus = panned({ x: 0, y: 0, h: 0.5 }, 30, -20, camera.pitch, pixelsPerTile);
    const shown = onScreen(camera, groundTargetFor(focus, camera.pitch), subject);
    expect(shown.x).toBeCloseTo(530, 3);
    expect(shown.y).toBeCloseTo(380, 3);
  });

  it('zooms so a span fills the share of the screen asked for', () => {
    const closeness = closenessToShow(1.5, 1000, 800, CAMERA, 0.8);
    const pixelsPerTile = (TILE_PIXELS * screenZoom({ ...CAMERA, closeness }, 1000, 800)) / Math.SQRT2;
    expect(1.5 * pixelsPerTile).toBeCloseTo(0.8 * 800);
  });

  it('zooms where it looks, above the ground, as it would on the ground, with or without perspective', () => {
    for (const camera of [CAMERA, { ...CAMERA, fieldOfView: 0 }]) {
      const focus = { x: 3, y: 3, h: 0.9 };
      const engine = { ...camera, closeness: groundCloseness(4, focus.h, camera, 1000, 800) };
      const target = groundTargetFor(focus, camera.pitch);
      // Across the screen, a tenth of a tile either side of the focus.
      const left = onScreen(engine, target, new THREE.Vector3(focus.x - 0.05 / Math.SQRT2, focus.h, focus.y + 0.05 / Math.SQRT2));
      const right = onScreen(engine, target, new THREE.Vector3(focus.x + 0.05 / Math.SQRT2, focus.h, focus.y - 0.05 / Math.SQRT2));
      expect(Math.hypot(right.x - left.x, right.y - left.y)).toBeCloseTo(0.1 * pixelsPerTile(4, camera, 1000, 800), 1);
    }
  });

  it('keeps the camera clear of what it looks at, however close it zooms', () => {
    const focus = { x: 0, y: 0, h: 1.1 };
    const engine = { ...CAMERA, closeness: groundCloseness(40, focus.h, CAMERA, 1000, 800) };
    const lens = lensFor(engine);
    const { distance } = fitLens(lens, engine, 1000, 800);
    const fromGround = focus.h / Math.sin((CAMERA.pitch * Math.PI) / 180);
    expect(distance - fromGround).toBeGreaterThan(0.5);
  });

  it('closes up on the middle of the bones found, with room round them', () => {
    const { focus, span } = closeUp('hands', 1.2, [{ x: -0.3, y: 0, h: 0.6 }, { x: 0.3, y: 0, h: 0.8 }]);
    expect(focus).toEqual({ x: 0, y: 0, h: 0.7 });
    expect(span).toBeGreaterThan(Math.hypot(0.6, 0.2));
  });

  it('closes up on a share of the height without bones', () => {
    expect(closeUp('head', 2, []).focus.h).toBeGreaterThan(1.5);
    expect(closeUp('feet', 2, []).focus.h).toBeLessThan(0.3);
  });
});
