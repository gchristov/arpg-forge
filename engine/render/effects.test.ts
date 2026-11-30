import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Effects } from './effects';
import type { EffectsLook } from './look';

const LOOK: EffectsLook = {
  projectiles: { orb: { shape: 'orb', colour: 0xff0000 }, bolt: { shape: 'bolt', colour: 0x00ff00 } },
  groundCircle: 0x0000ff,
  items: {},
  marker: { inner: 0.22, outer: 0.3, seconds: 0.6, growth: 1.6 },
};

const shown = (scene: THREE.Scene, colour: number) => scene.children.filter((o) =>
  o instanceof THREE.Mesh && o.visible && (o.material as THREE.MeshBasicMaterial).color?.getHex() === colour) as THREE.Mesh[];

const at = (kind: string, x: number) => ({ kind, x, y: 0, prevX: x, prevY: 0, vx: 1, vy: 0 });

describe('Effects', () => {
  it('draws each projectile in its kind\'s look, and none of a kind the look doesn\'t name', () => {
    const scene = new THREE.Scene();
    const effects = new Effects(scene, LOOK, 0.5, () => {});
    effects.showProjectiles([at('orb', 1), at('bolt', 2), at('bolt', 3), at('unknown', 4)], 1);
    expect(shown(scene, 0xff0000).map((m) => m.position.x)).toEqual([1]);
    expect(shown(scene, 0x00ff00).map((m) => m.position.x)).toEqual([2, 3]);
    effects.showProjectiles([at('bolt', 5)], 1);
    expect(shown(scene, 0xff0000)).toEqual([]);
    expect(shown(scene, 0x00ff00).map((m) => m.position.x)).toEqual([5]);
  });

  it('draws circles on the ground as see-through as the game says', () => {
    const scene = new THREE.Scene();
    const effects = new Effects(scene, LOOK, 0.5, () => {});
    effects.showGroundCircles([{ x: 2, y: 3, radius: 1.5, opacity: 0.4 }]);
    const [circle] = shown(scene, 0x0000ff);
    expect([circle!.position.x, circle!.position.z, circle!.scale.x]).toEqual([2, 3, 1.5]);
    expect((circle!.material as THREE.MeshBasicMaterial).opacity).toBe(0.4);
  });

  it('makes no circles for a look without a colour for them', () => {
    const withCircles = new THREE.Scene();
    new Effects(withCircles, LOOK, 0.5, () => {});
    const scene = new THREE.Scene();
    const effects = new Effects(scene, { ...LOOK, groundCircle: undefined }, 0.5, () => {});
    expect(withCircles.children.length - scene.children.length).toBe(24);
    effects.showGroundCircles([{ x: 2, y: 3, radius: 1.5, opacity: 0.4 }]);
    expect(scene.children.filter((o) => o.visible)).toEqual([]);
  });
});
