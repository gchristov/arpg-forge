import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { SpatterLook } from './look';
import { Spatter } from './spatter';

const LOOK: SpatterLook = {
  gravity: 9.8,
  droplet: { speed: [0.5, 2.7], rise: [0.4, 2.8], size: [0.01, 0.03] },
  fat: { share: 0.15, speed: [0.5, 3.7], size: [0.035, 0.055] },
  splat: { size: [1.4, 3.4], smear: { perSpeed: [0.25, 0.55], most: 1.8 }, spreadSeconds: 0.15, lieSeconds: 25, drySeconds: 6, opacity: 0.88 },
  splash: { speed: 1.5, count: [0, 2], ahead: [0.06, 0.22], aside: 0.06, size: [0.4, 0.9], stretch: [1, 1.6] },
  puddle: { blobs: [4, 6], spread: 0.5, size: [0.35, 0.65], stretch: [1, 1.5] },
};

/** How many droplets are in the air and splats on the ground. */
function counts(scene: THREE.Scene): [number, number] {
  const [droplets, splats] = scene.children as THREE.InstancedMesh[];
  return [droplets!.count, splats!.count];
}

function play(spatter: Spatter, seconds: number): void {
  for (let t = 0; t < seconds; t += 1 / 60) spatter.update(1 / 60);
}

describe('Spatter', () => {
  it('throws droplets that fall, splat where they land, some scattering tiny drops ahead, and dry away', () => {
    const scene = new THREE.Scene();
    const spatter = new Spatter(scene, LOOK, () => {});
    spatter.spray(5, 5, 0.5, 1, 0, 0x111111, 10, 0.6);
    spatter.update(1 / 60);
    expect(counts(scene)).toEqual([10, 0]);
    play(spatter, 2);
    expect(counts(scene)[0]).toBe(0);
    expect(counts(scene)[1]).toBeGreaterThanOrEqual(10);
    play(spatter, 40);
    expect(counts(scene)).toEqual([0, 0]);
  });

  it('leaves a puddle of several blobs where it\'s put', () => {
    const scene = new THREE.Scene();
    const spatter = new Spatter(scene, LOOK, () => {});
    spatter.puddle(5, 5, 0.6, 0x111111);
    spatter.update(1 / 60);
    expect(counts(scene)[1]).toBeGreaterThanOrEqual(4);
  });

  it('loses droplets that come down where liquid can\'t lie, such as on a wall', () => {
    const scene = new THREE.Scene();
    const spatter = new Spatter(scene, LOOK, () => {});
    spatter.clear((tx) => tx < 5);
    spatter.spray(4.9, 5, 0.5, 1, 0, 0x111111, 10, 0);
    play(spatter, 2);
    expect(counts(scene)).toEqual([0, 0]);
  });

  it('lays its splats under every other see-through effect, taking the light that falls on them', () => {
    const scene = new THREE.Scene();
    const lit: THREE.Material[] = [];
    new Spatter(scene, LOOK, (m: THREE.Material) => lit.push(m));
    const splats = (scene.children as THREE.InstancedMesh[])[1]!;
    expect(splats.renderOrder).toBeLessThan(0);
    expect(lit).toEqual([splats.material]);
  });

  it('lies matt until told to shine like the floor under it', () => {
    const scene = new THREE.Scene();
    const spatter = new Spatter(scene, LOOK, () => {});
    const splats = (scene.children[1] as THREE.InstancedMesh).material as THREE.MeshPhysicalMaterial;
    expect(splats.roughness).toBe(1);
    spatter.shine(0.1, 0.9);
    expect(splats.roughness).toBe(0.1);
    expect(splats.reflectivity).toBeCloseTo(0.9);
  });

  it('falls, lies and dries as the look says', () => {
    const scene = new THREE.Scene();
    const look: SpatterLook = {
      ...LOOK,
      gravity: 100,
      splash: { ...LOOK.splash, count: [0, 0] },
      splat: { ...LOOK.splat, spreadSeconds: 0.1, lieSeconds: 1, drySeconds: 1, opacity: 0.5 },
    };
    const spatter = new Spatter(scene, look, () => {});
    expect(((scene.children[1] as THREE.InstancedMesh).material as THREE.Material).opacity).toBe(0.5);
    spatter.spray(5, 5, 0.5, 1, 0, 0x111111, 10, 0.6);
    play(spatter, 0.5);
    expect(counts(scene)).toEqual([0, 10]);
    play(spatter, 1.5);
    expect(counts(scene)[1]).toBe(10);
    play(spatter, 0.3);
    expect(counts(scene)[1]).toBe(0);
  });

  it("spreads a puddle's blobs no further from its middle than the look's spread", () => {
    for (const spread of [0.2, 1]) {
      const scene = new THREE.Scene();
      const spatter = new Spatter(scene, { ...LOOK, puddle: { ...LOOK.puddle, blobs: [40, 40], spread } }, () => {});
      spatter.puddle(5, 5, 2, 0x111111);
      spatter.update(1 / 60);
      const splats = scene.children[1] as THREE.InstancedMesh;
      let furthest = 0;
      for (let i = 0; i < splats.count; i++) {
        const at = new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().fromArray(splats.instanceMatrix.array, i * 16));
        furthest = Math.max(furthest, Math.hypot(at.x - 5, at.z - 5));
      }
      expect(furthest).toBeLessThanOrEqual(2 * spread + 1e-6);
      expect(furthest).toBeGreaterThan(2 * spread * 0.7);
    }
  });

  it('leaves a puddle of as many blobs as the look says', () => {
    const scene = new THREE.Scene();
    const spatter = new Spatter(scene, { ...LOOK, puddle: { ...LOOK.puddle, blobs: [7, 7] } }, () => {});
    spatter.puddle(5, 5, 0.6, 0x111111);
    spatter.update(1 / 60);
    expect(counts(scene)[1]).toBe(7);
  });
});
