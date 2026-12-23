import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { fitLens, lensFor, viewDirectionOf } from './camera-lens';
import type { CameraLook } from './look';

const LOOK: CameraLook = { pitch: 50, fieldOfView: 30, screenOffset: 24, follow: 7, zoom: { screen: 430, range: [0.78, 1.3] }, shake: { pixels: 10, decay: 1.6, rate: 60 } };

describe('lensFor', () => {
  it('draws with perspective at a field of view above 0, and without it at 0 or none', () => {
    expect(lensFor(LOOK)).toBeInstanceOf(THREE.PerspectiveCamera);
    expect(lensFor({ ...LOOK, fieldOfView: 0 })).toBeInstanceOf(THREE.OrthographicCamera);
    expect(lensFor({ ...LOOK, fieldOfView: undefined })).toBeInstanceOf(THREE.OrthographicCamera);
  });

  it('keeps the camera it has while the kind stays the same, and makes a new one when it changes', () => {
    const lens = lensFor(LOOK);
    expect(lensFor({ ...LOOK, fieldOfView: 45 }, lens)).toBe(lens);
    expect(lensFor({ ...LOOK, fieldOfView: 0 }, lens)).toBeInstanceOf(THREE.OrthographicCamera);
  });
});

describe('fitLens', () => {
  it('takes a new field of view and stands back far enough that the ground where it looks keeps its size', () => {
    const lens = lensFor(LOOK) as THREE.PerspectiveCamera;
    const narrow = fitLens(lens, LOOK, 800, 600);
    expect(lens.fov).toBe(30);
    const wide = fitLens(lens, { ...LOOK, fieldOfView: 60 }, 800, 600);
    expect(lens.fov).toBe(60);
    expect(wide.pixelsPerUnit).toBe(narrow.pixelsPerUnit);
    expect(wide.distance).toBeLessThan(narrow.distance);
  });

  it('shows the world larger as it comes closer', () => {
    const lens = lensFor({ ...LOOK, fieldOfView: 0 }) as THREE.OrthographicCamera;
    const far = fitLens(lens, { ...LOOK, fieldOfView: 0, closeness: 1 }, 800, 600);
    const top = lens.top;
    const near = fitLens(lens, { ...LOOK, fieldOfView: 0, closeness: 2 }, 800, 600);
    expect(near.pixelsPerUnit).toBeCloseTo(far.pixelsPerUnit * 2);
    expect(lens.top).toBeCloseTo(top / 2);
  });

  it('frames a screen held upright by its portrait closeness', () => {
    const lens = lensFor(LOOK);
    const look = { ...LOOK, closeness: 2, portrait: { closeness: 1 } };
    expect(fitLens(lens, look, 400, 800).pixelsPerUnit * 2).toBeCloseTo(fitLens(lens, look, 800, 400).pixelsPerUnit);
  });
});

describe('viewDirectionOf', () => {
  it('looks down at the pitch along the diagonal', () => {
    const out = new THREE.Vector3();
    expect(viewDirectionOf({ ...LOOK, pitch: 90 }, out).y).toBeCloseTo(1);
    viewDirectionOf({ ...LOOK, pitch: 30 }, out);
    expect(Math.asin(out.y) * (180 / Math.PI)).toBeCloseTo(30);
    expect(out.x).toBeCloseTo(out.z);
    expect(out.length()).toBeCloseTo(1);
  });
});
