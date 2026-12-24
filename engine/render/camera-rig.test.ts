import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CameraRig } from './camera-rig';
import type { CameraLook } from './look';

const LOOK: CameraLook = { pitch: 30, screenOffset: 24, follow: 7, zoom: { screen: 430, range: [0.78, 1.3] }, shake: { pixels: 10, decay: 1.6, rate: 60 } };
const WIDTH = 800;
const HEIGHT = 600;
const PIXELS_PER_UNIT = 40;

/** A camera without perspective, `PIXELS_PER_UNIT` screen pixels to a world unit, and a rig looking down at 30°. */
function setUp(look: CameraLook = LOOK) {
  const elevation = (look.pitch * Math.PI) / 180;
  const view = new THREE.Vector3(Math.cos(elevation) / Math.SQRT2, Math.sin(elevation), Math.cos(elevation) / Math.SQRT2);
  const halfW = WIDTH / 2 / PIXELS_PER_UNIT;
  const halfH = HEIGHT / 2 / PIXELS_PER_UNIT;
  const camera = new THREE.OrthographicCamera(-halfW, halfW, halfH, -halfH, 0.1, 200);
  return { rig: new CameraRig(look, view), camera };
}

/** Where a world point shows on screen, in pixels from the top left. */
function onScreen(camera: THREE.Camera, point: THREE.Vector3): { x: number; y: number } {
  const p = point.clone().project(camera);
  return { x: ((p.x + 1) / 2) * WIDTH, y: ((1 - p.y) / 2) * HEIGHT };
}

describe('CameraRig', () => {
  it("frames what it follows the look's screen offset below the middle of the screen", () => {
    for (const screenOffset of [0, 24, 60]) {
      const { rig, camera } = setUp({ ...LOOK, screenOffset });
      rig.follow(5, 3, 0, true);
      rig.place(camera, 60, PIXELS_PER_UNIT, 1 / 60);
      const at = onScreen(camera, new THREE.Vector3(5, 0, 3));
      expect(at.x).toBeCloseTo(WIDTH / 2, 6);
      expect(at.y).toBeCloseTo(HEIGHT / 2 + screenOffset, 6);
    }
  });

  it("eases after a point at the look's follow rate, and snaps there when asked", () => {
    const { rig } = setUp();
    rig.follow(10, 0, 0.1);
    expect(rig.target.x).toBeCloseTo(10 * (1 - Math.exp(-0.7)));
    rig.follow(-4, 2, 0.1, true);
    expect(rig.target.x).toBe(-4);
    expect(rig.target.z).toBe(2);
  });

  it("shakes the view no further than the look's pixels, and settles at its decay rate", () => {
    const { rig, camera } = setUp();
    rig.place(camera, 60, PIXELS_PER_UNIT, 0);
    const still = camera.position.clone();
    rig.shake(1);
    const reach = LOOK.shake.pixels / PIXELS_PER_UNIT;
    let moved = 0;
    for (let frame = 0; frame < Math.ceil(60 / LOOK.shake.decay); frame++) {
      rig.place(camera, 60, PIXELS_PER_UNIT, 1 / 60);
      const away = Math.max(Math.abs(camera.position.x - still.x), Math.abs(camera.position.y - still.y));
      expect(away).toBeLessThanOrEqual(reach + 1e-9);
      moved = Math.max(moved, away);
    }
    expect(moved).toBeGreaterThan(0);
    rig.place(camera, 60, PIXELS_PER_UNIT, 1 / 60);
    expect(camera.position.distanceTo(still)).toBeCloseTo(0, 9);
  });

  it("moves the shaken view to a new place at the look's rate, whatever the frame rate", () => {
    for (const fps of [30, 60, 144]) {
      const { rig, camera } = setUp({ ...LOOK, shake: { ...LOOK.shake, decay: 0, rate: 10 } });
      rig.shake(1);
      let moves = 0;
      let last = new THREE.Vector3();
      for (let frame = 0; frame < 2 * fps; frame++) {
        rig.place(camera, 60, PIXELS_PER_UNIT, 1 / fps);
        if (!camera.position.equals(last)) moves++;
        last = camera.position.clone();
      }
      expect(Math.abs(moves - 20)).toBeLessThanOrEqual(1);
    }
  });

  it('kicks what is shown along the ground as far as asked, at once, scaled by its strength, and eases it back', () => {
    const shifted = (tiles: number) => {
      const { rig, camera } = setUp();
      rig.follow(5, 3, 0, true);
      rig.kick(1, 0, tiles, 0.2);
      rig.place(camera, 60, PIXELS_PER_UNIT, 1 / 60);
      return onScreen(camera, new THREE.Vector3(5, 0, 3));
    };
    const still = shifted(0);
    const small = shifted(0.1);
    const big = shifted(0.2);
    // East on the ground shows to the right and down the screen, from this camera's corner.
    expect(small.x).toBeGreaterThan(still.x);
    expect(big.x - still.x).toBeCloseTo(2 * (small.x - still.x), 6);
    const { rig, camera } = setUp();
    rig.follow(5, 3, 0, true);
    rig.place(camera, 60, PIXELS_PER_UNIT, 1 / 60);
    const rest = camera.position.clone();
    rig.kick(0, 1, 0.3, 0.2);
    for (let frame = 0; frame < 12; frame++) rig.place(camera, 60, PIXELS_PER_UNIT, 1 / 60);
    const easing = camera.position.distanceTo(rest);
    expect(easing).toBeGreaterThan(0);
    expect(easing).toBeLessThan(0.3);
    for (let frame = 0; frame < 2; frame++) rig.place(camera, 60, PIXELS_PER_UNIT, 1 / 60);
    expect(camera.position.distanceTo(rest)).toBeCloseTo(0, 9);
  });

  it('pushes in on what is shown as much as asked, at once, and eases back out to where it was', () => {
    const { rig, camera } = setUp();
    rig.follow(5, 3, 0, true);
    rig.place(camera, 60, PIXELS_PER_UNIT, 1 / 60);
    const off = new THREE.Vector3(7, 0, 3);
    // How far a point shows from the middle of the screen, which a push-in draws it away from.
    const apart = () => {
      const at = onScreen(camera, off);
      return Math.hypot(at.x - WIDTH / 2, at.y - HEIGHT / 2);
    };
    const before = apart();
    rig.punchIn(0.05, 0.15);
    rig.place(camera, 60, PIXELS_PER_UNIT, 1 / 60);
    expect(apart()).toBeCloseTo(before * 1.05, 6);
    rig.place(camera, 60, PIXELS_PER_UNIT, 1 / 60);
    expect(apart()).toBeGreaterThan(before);
    expect(apart()).toBeLessThan(before * 1.05);
    for (let frame = 0; frame < 9; frame++) rig.place(camera, 60, PIXELS_PER_UNIT, 1 / 60);
    expect(camera.zoom).toBe(1);
    expect(apart()).toBeCloseTo(before, 9);
  });

  it('pushes in a lens with perspective as one without', () => {
    const rig = new CameraRig(LOOK, new THREE.Vector3(0, 1, 1).normalize());
    const camera = new THREE.PerspectiveCamera(30, 1, 1, 200);
    rig.punchIn(0.1, 0.2);
    rig.place(camera, 60, PIXELS_PER_UNIT, 1 / 60);
    expect(camera.zoom).toBeCloseTo(1.1, 9);
    for (let frame = 0; frame < 13; frame++) rig.place(camera, 60, PIXELS_PER_UNIT, 1 / 60);
    expect(camera.zoom).toBe(1);
  });

  it("keeps the lens's own zoom, scaling it by a push-in and going back to it after", () => {
    const { rig, camera } = setUp();
    camera.zoom = 1.5;
    camera.updateProjectionMatrix();
    rig.place(camera, 60, PIXELS_PER_UNIT, 1 / 60);
    expect(camera.zoom).toBe(1.5);
    rig.punchIn(0.1, 0.2);
    rig.place(camera, 60, PIXELS_PER_UNIT, 1 / 60);
    expect(camera.zoom).toBeCloseTo(1.65, 9);
    for (let frame = 0; frame < 13; frame++) rig.place(camera, 60, PIXELS_PER_UNIT, 1 / 60);
    expect(camera.zoom).toBe(1.5);
    // Set anew between frames, even during a push-in, the lens's zoom is its own from then on.
    rig.punchIn(0.1, 0.2);
    rig.place(camera, 60, PIXELS_PER_UNIT, 1 / 60);
    camera.zoom = 0.8;
    rig.place(camera, 60, PIXELS_PER_UNIT, 1 / 60);
    expect(camera.zoom).toBeGreaterThan(0.8);
    expect(camera.zoom).toBeLessThan(0.88);
    for (let frame = 0; frame < 13; frame++) rig.place(camera, 60, PIXELS_PER_UNIT, 1 / 60);
    expect(camera.zoom).toBe(0.8);
  });
});
