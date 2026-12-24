import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { platingShell, restingShell, type PlatingShellLook } from './plating-shell';

const LOOK: PlatingShellLook = {
  material: 'Plating', colour: 0x444444, metalness: 1, roughness: 0.3,
  plates: { bands: 4, width: 0.05, colour: 0x111111 },
  cracks: { cellsAcross: 6, width: [0.03, 0.09], colour: 0x050505, glow: 0x33ccff, glowStrength: 1, flakeFrom: 0.7, flakeShare: 0.2 },
  gleam: { colour: 0xffffff, strength: 0.5, seconds: 0.5 },
};

/** A model with a part drawn in the plating's material, as the model build raises it off U-7's chest. */
function plated() {
  const material = new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.2 });
  material.name = 'Plating';
  const part = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.5, 0.3), material);
  const model = new THREE.Group();
  model.add(part);
  return { model, part };
}

describe('platingShell', () => {
  it('shows the shell, in plated metal, only while plating is worn', () => {
    const shell = platingShell(LOOK);
    const { model, part } = plated();
    shell.dress(model, () => {});
    expect(part.visible).toBe(false);
    shell.draw(true, 1, 0);
    expect(part.visible).toBe(true);
    const metal = part.material as THREE.MeshStandardMaterial;
    expect([metal.transparent, metal.opacity]).toEqual([false, 1]);
    shell.draw(false, 0, 0);
    expect(part.visible).toBe(false);
  });

  it('lays its marks over it, sharing its shape, shown with it', () => {
    const shell = platingShell(LOOK);
    const { model, part } = plated();
    shell.dress(model, () => {});
    const marks = model.children.find((c) => c !== part) as THREE.Mesh;
    expect(marks.geometry).toBe(part.geometry);
    shell.draw(true, 0.5, 0);
    expect(marks.visible).toBe(true);
    shell.draw(false, 0, 0);
    expect(marks.visible).toBe(false);
  });

  it('gleams as it goes on, fading back to plain metal', () => {
    const shell = platingShell(LOOK);
    const { model, part } = plated();
    shell.dress(model, () => {});
    shell.gleam();
    shell.draw(true, 1, 0);
    const metal = part.material as THREE.MeshStandardMaterial;
    expect(metal.emissiveIntensity).toBeGreaterThan(0);
    shell.draw(true, 1, LOOK.gleam.seconds);
    expect(metal.emissiveIntensity).toBe(0);
  });

  it('forgets a shell once its figure is gone', () => {
    const shell = platingShell(LOOK);
    const { model, part } = plated();
    shell.dress(model, () => {});
    (part.material as THREE.Material).dispose();
    part.visible = false;
    shell.draw(true, 1, 0);
    expect(part.visible).toBe(false);
  });
});

describe('restingShell', () => {
  it('is the part\'s shape centred on its middle, for drawing on its own', () => {
    const { model, part } = plated();
    part.position.set(1, 2, 3);
    const shape = restingShell(model, 'Plating')!;
    shape.computeBoundingBox();
    const centre = shape.boundingBox!.getCenter(new THREE.Vector3());
    expect(centre.length()).toBeCloseTo(0, 5);
    expect(shape.boundingBox!.max.y - shape.boundingBox!.min.y).toBeCloseTo(0.5, 5);
  });

  it('is null for a model with no such part', () => {
    expect(restingShell(new THREE.Group(), 'Plating')).toBeNull();
  });
});
