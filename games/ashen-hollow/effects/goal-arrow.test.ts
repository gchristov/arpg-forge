import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { GoalArrow, ringOffset, type GoalArrowLook } from './goal-arrow';

const RING = 1.3;
const LOOK: GoalArrowLook = {
  colour: 0xffd25a, ring: RING, length: 0.6, chevron: { spread: 0.85, notch: 0.45 },
  opacity: [0.45, 0.85], pulsesPerSecond: 0.7, turnSeconds: 0.3,
};

describe.each([30, 50])('ringOffset under a camera %i° above the ground', (degrees) => {
  const elevation = (degrees * Math.PI) / 180;

  /** Where a ground offset shows on screen, in tiles: to the right, and up. */
  function onScreen(offset: { x: number; y: number }) {
    return { right: (offset.x - offset.y) / Math.SQRT2, up: (-(offset.x + offset.y) / Math.SQRT2) * Math.sin(elevation) };
  }

  it('keeps the arrow as far from the middle of the body on screen whichever way it points', () => {
    const height = 1.2;
    const middle = (height / 2) * Math.cos(elevation);
    const distances = Array.from({ length: 16 }, (_, k) => {
      const screen = onScreen(ringOffset((k / 16) * Math.PI * 2, RING, height, elevation, { x: 0, y: 0 }));
      return Math.hypot(screen.right, screen.up - middle);
    });
    for (const d of distances) expect(d).toBeCloseTo(distances[0]!, 6);
  });

  it("lies the look's ring away from the middle of the body on screen", () => {
    for (const ring of [0.8, 1.3]) {
      const screen = onScreen(ringOffset(0.4, ring, 1.2, elevation, { x: 0, y: 0 }));
      expect(Math.hypot(screen.right, screen.up - 0.6 * Math.cos(elevation))).toBeCloseTo(ring, 6);
    }
  });

  it('lies clear above the head when pointing up the screen, where the body would cover it', () => {
    const height = 1.2;
    const up = onScreen(ringOffset(-3 * Math.PI / 4, RING, height, elevation, { x: 0, y: 0 })).up;
    expect(up).toBeGreaterThan(height * Math.cos(elevation));
  });

  it('points the way it heads, as seen on screen', () => {
    const screen = onScreen(ringOffset(-Math.PI / 4, RING, 1.2, elevation, { x: 0, y: 0 }));
    expect(screen.right).toBeGreaterThan(0.5);
  });
});

describe('GoalArrow', () => {
  const elevation = Math.PI / 6;
  const arrowIn = (scene: THREE.Scene) => scene.children[0] as THREE.Mesh<THREE.ShapeGeometry, THREE.MeshBasicMaterial>;

  it("lies on its ring round the viewer, pointing the way, in the look's colour over everything", () => {
    const scene = new THREE.Scene();
    new GoalArrow(scene, LOOK, () => elevation).show(4, 5, 1.2, 1, 0, 0, 1 / 60);
    const arrow = arrowIn(scene);
    const offset = ringOffset(0, RING, 1.2, elevation, { x: 0, y: 0 });
    expect(arrow.visible).toBe(true);
    expect([arrow.position.x, arrow.position.z]).toEqual([4 + offset.x, 5 + offset.y]);
    expect(arrow.rotation.y).toBeCloseTo(0);
    expect(arrow.material.color.getHex()).toBe(0xffd25a);
    expect(arrow.material.depthTest).toBe(false);
  });

  it("breathes between the look's opacities", () => {
    const scene = new THREE.Scene();
    const goal = new GoalArrow(scene, LOOK, () => elevation);
    goal.show(0, 0, 1.2, 1, 0, 0, 1 / 60);
    expect(arrowIn(scene).material.opacity).toBeCloseTo(0.65);
    goal.show(0, 0, 1.2, 1, 0, 1 / (4 * 0.7), 1 / 60);
    expect(arrowIn(scene).material.opacity).toBeCloseTo(0.85);
  });

  it('swings round to a new heading over time rather than at once, and hides when there is no way to point', () => {
    const scene = new THREE.Scene();
    const goal = new GoalArrow(scene, LOOK, () => elevation);
    goal.show(0, 0, 1.2, 1, 0, 0, 1 / 60);
    goal.show(0, 0, 1.2, 0, 1, 0, 0.3);
    expect(-arrowIn(scene).rotation.y).toBeCloseTo((Math.PI / 2) * (1 - Math.exp(-1)));
    goal.show(0, 0, 1.2, 0, 0, 0, 1 / 60);
    expect(arrowIn(scene).visible).toBe(false);
  });

  it('follows the camera as its elevation changes', () => {
    const scene = new THREE.Scene();
    let now = elevation;
    const goal = new GoalArrow(scene, LOOK, () => now);
    now = Math.PI / 3;
    goal.show(0, 0, 1.2, 1, 0, 0, 1 / 60);
    const offset = ringOffset(0, RING, 1.2, now, { x: 0, y: 0 });
    expect([arrowIn(scene).position.x, arrowIn(scene).position.z]).toEqual([offset.x, offset.y]);
  });
});
