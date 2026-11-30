import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Effects } from './effects';
import type { EffectsLook } from './look';

const LOOK: EffectsLook = {
  projectiles: {
    orb: { shape: 'orb', colour: 0xff0000, radius: 0.15, height: 0.52 },
    bolt: { shape: 'bolt', colour: 0x00ff00, radius: 0.025, length: 0.55, height: 0.3 },
  },
  groundCircle: 0x0000ff,
  items: {
    gold: { colour: 0xffff00, glow: 0.35, coin: { radius: 0.12, thickness: 0.06 }, height: 0.08, bob: { height: 0.03, rate: 3 }, spin: 1.5 },
  },
  decal: { fadeSeconds: 3 },
  flash: { height: 0.4, start: 0.4, opacity: 0.6 },
  smoke: { size: [0.12, 0.42], opacity: 0.35 },
  spatter: {
    gravity: 9.8,
    droplet: { speed: [0.5, 2.7], rise: [0.4, 2.8], size: [0.01, 0.03] },
    fat: { share: 0.15, speed: [0.5, 3.7], size: [0.035, 0.055] },
    splat: { size: [1.4, 3.4], smear: { perSpeed: [0.25, 0.55], most: 1.8 }, spreadSeconds: 0.15, lieSeconds: 25, drySeconds: 6, opacity: 0.88 },
    splash: { speed: 1.5, count: [0, 2], ahead: [0.06, 0.22], aside: 0.06, size: [0.4, 0.9], stretch: [1, 1.6] },
    puddle: { blobs: [4, 6], size: [0.35, 0.65], stretch: [1, 1.5] },
  },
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

  it('draws each kind of projectile at its own height and size', () => {
    const scene = new THREE.Scene();
    const effects = new Effects(scene, LOOK, 0.5, () => {});
    effects.showProjectiles([at('orb', 1), at('bolt', 2)], 1);
    const [orb] = shown(scene, 0xff0000);
    const [bolt] = shown(scene, 0x00ff00);
    expect(orb!.position.y).toBe(0.52);
    expect(bolt!.position.y).toBe(0.3);
    expect((orb!.geometry as THREE.SphereGeometry).parameters.radius).toBe(0.15);
    bolt!.geometry.computeBoundingBox();
    expect(bolt!.geometry.boundingBox!.max.z).toBeCloseTo(0.275);
  });

  it('draws each kind of item as a coin of its size, at its height, bobbing and turning as its look says', () => {
    const scene = new THREE.Scene();
    const effects = new Effects(scene, LOOK, 0.5, () => {});
    effects.showItems([{ kind: 'gold', x: 0, y: 0, z: 0 }], Math.PI / 6);
    const [coin] = shown(scene, 0xffff00);
    expect((coin!.geometry as THREE.CylinderGeometry).parameters).toMatchObject({ radiusTop: 0.12, height: 0.06 });
    expect((coin!.material as THREE.MeshLambertMaterial).emissiveIntensity).toBe(0.35);
    expect(coin!.position.y).toBeCloseTo(0.08 + 0.03);
    expect(coin!.rotation.y).toBeCloseTo((1.5 * Math.PI) / 6);
  });

  it('grows and fades flashes and smoke, and fades marks on the ground, as the look says', () => {
    const scene = new THREE.Scene();
    const look: EffectsLook = {
      ...LOOK, flash: { height: 1, start: 0.5, opacity: 0.8 }, smoke: { size: [0.2, 1], opacity: 0.5 }, decal: { fadeSeconds: 2 },
    };
    const effects = new Effects(scene, look, 0.5, () => {});
    effects.flash(0, 0, 2, 0x123456, 1);
    effects.smoke(0, 0, 0, 0, 0, 0, 0x654321, 1);
    effects.decal(0, 0, 1, 0xabcdef, 1, 4);
    effects.update(0.5);
    const [flash] = shown(scene, 0x123456);
    expect(flash!.position.y).toBe(1);
    expect(flash!.scale.x).toBeCloseTo(2 * 0.75);
    expect((flash!.material as THREE.MeshBasicMaterial).opacity).toBeCloseTo(0.4);
    const [puff] = shown(scene, 0x654321);
    expect(puff!.scale.x).toBeCloseTo(0.6);
    expect((puff!.material as THREE.MeshBasicMaterial).opacity).toBeCloseTo(0.25);
    const [mark] = shown(scene, 0xabcdef);
    expect((mark!.material as THREE.Material).opacity).toBe(1);
    effects.update(2.5);
    expect((mark!.material as THREE.Material).opacity).toBeCloseTo(0.5);
  });
});
