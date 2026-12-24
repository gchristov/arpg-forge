import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { coreGlow, FADE_SECONDS, glowAfter } from './core-glow';

describe('glowAfter', () => {
  it('fades out over the fade time once its wearer is dead, stays out, and comes back to full when it gets up, and no brighter', () => {
    expect(glowAfter(1, true, FADE_SECONDS / 2)).toBeCloseTo(0.5);
    expect(glowAfter(0.5, true, FADE_SECONDS)).toBe(0);
    expect(glowAfter(0, false, FADE_SECONDS / 4)).toBeCloseTo(0.25);
    expect(glowAfter(0.9, false, 1)).toBe(1);
  });
});

describe('coreGlow', () => {
  const modelWithCore = () => {
    const material = new THREE.MeshStandardMaterial();
    material.name = 'Core';
    const model = new THREE.Group();
    model.add(new THREE.Mesh(new THREE.BoxGeometry(), material));
    return model;
  };

  it('dims the glow it added while its wearer is dead, and says how bright it is', () => {
    const glow = coreGlow({ materials: ['Core'], colour: 0xffffff, strength: 1 });
    const kept: THREE.Material[] = [];
    glow.dress(modelWithCore(), (m) => kept.push(m));
    const [material] = kept as THREE.MeshBasicMaterial[];
    expect(glow.draw(true, FADE_SECONDS / 2)).toBeCloseTo(0.5);
    expect(material!.color.r).toBeCloseTo(0.5);
  });

  it('forgets a glow once it is disposed, leaving it as it was', () => {
    const glow = coreGlow({ materials: ['Core'], colour: 0xffffff, strength: 1 });
    const kept: THREE.Material[] = [];
    glow.dress(modelWithCore(), (m) => kept.push(m));
    const [material] = kept as THREE.MeshBasicMaterial[];
    material!.dispose();
    glow.draw(true, FADE_SECONDS);
    expect(material!.color.r).toBe(1);
  });
});

describe('the core glow\'s spill on a skinned part', () => {
  /** A box skinned wholly to the second of two bones, the way U-7's core is carried by its spine. */
  const skinnedCore = () => {
    const root = new THREE.Bone();
    const spine = new THREE.Bone();
    spine.position.set(0, 1, 0);
    root.add(spine);
    const geometry = new THREE.BoxGeometry(0.2, 0.2, 0.2).translate(0, 1, 0);
    const count = geometry.getAttribute('position').count;
    const onSpine = Array.from({ length: count * 4 }, (_, i) => (i % 4 === 0 ? 1 : 0));
    geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(onSpine, 4));
    geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(onSpine, 4));
    const material = new THREE.MeshStandardMaterial();
    material.name = 'CoreRod';
    const mesh = new THREE.SkinnedMesh(geometry, material);
    const model = new THREE.Group();
    model.add(root, mesh);
    model.updateMatrixWorld(true);
    mesh.bind(new THREE.Skeleton([root, spine]));
    return { model, spine };
  };

  it('rides the bone that carries the part, so it stays in the body as the bone moves', () => {
    const { model, spine } = skinnedCore();
    coreGlow({ materials: ['CoreRod'], colour: 0xffffff, strength: 1, spill: { material: 'CoreRod', size: 0.4, strength: 1 } })
      .dress(model, () => {});
    const sprite = spine.children.find((c) => (c as THREE.Sprite).isSprite)!;
    expect(sprite).toBeDefined();
    model.updateMatrixWorld(true);
    const at = sprite.getWorldPosition(new THREE.Vector3());
    expect([at.x, at.y, at.z].map((v) => Math.round(v * 1e5) / 1e5)).toEqual([0, 1, 0]);
    spine.position.set(0.5, 1, 0);
    model.updateMatrixWorld(true);
    expect(sprite.getWorldPosition(new THREE.Vector3()).x).toBeCloseTo(0.5, 5);
  });
});

describe('the core glow\'s spill under armour', () => {
  it('spills no light while something solid is worn over the glow, and spills again once it\'s off', () => {
    const material = new THREE.MeshStandardMaterial();
    material.name = 'Core';
    const model = new THREE.Group();
    model.add(new THREE.Mesh(new THREE.BoxGeometry(), material));
    const glow = coreGlow({ materials: ['Core'], colour: 0xffffff, strength: 1, spill: { material: 'Core', size: 0.4, strength: 1 } });
    glow.dress(model, () => {});
    const sprites = () => model.children[0]!.children.filter((c) => (c as THREE.Sprite).isSprite);
    glow.draw(false, 0, true);
    expect(sprites().map((s) => s.visible)).toEqual([false]);
    glow.draw(false, 0, false);
    expect(sprites().map((s) => s.visible)).toEqual([true]);
  });
});
