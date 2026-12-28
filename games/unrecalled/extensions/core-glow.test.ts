import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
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

  it('dims the parts glowing by their own light with the rest, and brings them back to full, casting no shadow', () => {
    const glow = coreGlow({ materials: ['Core'], colour: 0xffffff, strength: 1, lit: ['Eyes'] });
    const eyes = new THREE.MeshStandardMaterial({ emissive: 0xffffff, emissiveIntensity: 6 });
    eyes.name = 'Eyes';
    const model = modelWithCore();
    const eyesMesh = new THREE.Mesh(new THREE.BoxGeometry(), eyes);
    eyesMesh.castShadow = true;
    model.add(eyesMesh);
    glow.dress(model, () => {});
    expect(eyesMesh.castShadow).toBe(false);
    glow.draw(true, FADE_SECONDS / 2);
    expect(eyes.emissiveIntensity).toBeCloseTo(3);
    glow.draw(false, FADE_SECONDS);
    expect(eyes.emissiveIntensity).toBeCloseTo(6);
  });

  it('shows a tint in place of its colour, at each glow\'s own strength, its own-lit parts too', () => {
    const glow = coreGlow({ materials: ['Core'], colour: 0x0000ff, strength: 2, lit: ['Eyes'] });
    const eyes = new THREE.MeshStandardMaterial({ emissive: 0x0000ff, emissiveIntensity: 6 });
    eyes.name = 'Eyes';
    const model = modelWithCore();
    model.add(new THREE.Mesh(new THREE.BoxGeometry(), eyes));
    const kept: THREE.Material[] = [];
    glow.dress(model, (m) => kept.push(m));
    const [material] = kept as THREE.MeshBasicMaterial[];
    expect([material!.color.r, material!.color.b]).toEqual([0, 2]);
    glow.tint(0xff0000);
    expect([material!.color.r, material!.color.b]).toEqual([2, 0]);
    expect([eyes.emissive.getHex(), eyes.emissiveIntensity]).toEqual([0xff0000, 6]);
    glow.draw(true, FADE_SECONDS / 2);
    expect(material!.color.r).toBeCloseTo(1);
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

describe('the halos round a pair of eyes', () => {
  /** Two eyes, either side of the middle, skinned wholly to a head bone that has turned and moved since they were bound. */
  const turnedHead = () => {
    const root = new THREE.Bone();
    const head = new THREE.Bone();
    head.name = 'Head';
    head.position.set(0, 1.5, 0);
    root.add(head);
    const geometry = mergeGeometries([-0.05, 0.05].map((x) => new THREE.BoxGeometry(0.02, 0.02, 0.02).translate(x, 1.6, 0.1)));
    const count = geometry.getAttribute('position').count;
    geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(Array.from({ length: count * 4 }, (_, i) => (i % 4 === 0 ? 1 : 0)), 4));
    geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(Array.from({ length: count * 4 }, (_, i) => (i % 4 === 0 ? 1 : 0)), 4));
    const material = new THREE.MeshStandardMaterial();
    material.name = 'Eyes';
    const mesh = new THREE.SkinnedMesh(geometry, material);
    const model = new THREE.Group();
    model.add(root, mesh);
    model.updateMatrixWorld(true);
    mesh.bind(new THREE.Skeleton([root, head]));
    head.position.set(0, 1.4, 0);
    head.rotation.y = Math.PI / 2;
    model.updateMatrixWorld(true);
    return { model, head };
  };
  const halos = (bone: string) => coreGlow({ materials: [], colour: 0xffffff, strength: 1, halos: [{ material: 'Eyes', bone, size: 0.05, strength: 1 }] });

  it('puts one on each eye, on the bone, wherever the bone has moved', () => {
    const { model, head } = turnedHead();
    halos('Head').dress(model, () => {});
    const sprites = head.children.filter((c) => (c as THREE.Sprite).isSprite);
    // Each eye was 0.1 up and 0.1 in front of the head, 0.05 to a side; turned a quarter round, those sides lie along z.
    const places = sprites.map((s) => s.getWorldPosition(new THREE.Vector3()).toArray().map((v) => Math.round(v * 1e5) / 1e5));
    expect(places.sort((a, b) => a[2]! - b[2]!)).toEqual([[0.1, 1.5, -0.05], [0.1, 1.5, 0.05]]);
  });

  it('puts none for a bone the part has not, and says so', () => {
    const { model, head } = turnedHead();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    halos('Jaw').dress(model, () => {});
    expect(head.children.filter((c) => (c as THREE.Sprite).isSprite)).toHaveLength(0);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});
