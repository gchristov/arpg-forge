import { Document } from '@gltf-transform/core';
import { describe, expect, it } from 'vitest';
import { splitPart } from './model-parts.mjs';

/** A flat strip from the ground up to `top`, `rows` triangles high, skinned wholly to one bone, in material `Skin`. */
function skinnedStrip(top: number, rows: number): Document {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const accessor = (type: 'SCALAR' | 'VEC3' | 'VEC4' | 'MAT4', array: Float32Array<ArrayBuffer> | Uint16Array<ArrayBuffer>) =>
    doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
  const positions: number[] = [];
  for (let r = 0; r <= rows; r++) positions.push(0, (top * r) / rows, 0, 0.1, (top * r) / rows, 0);
  const indices: number[] = [];
  for (let r = 0; r < rows; r++) indices.push(2 * r, 2 * r + 1, 2 * r + 3, 2 * r, 2 * r + 3, 2 * r + 2);
  const count = positions.length / 3;
  const primitive = doc.createPrimitive()
    .setAttribute('POSITION', accessor('VEC3', new Float32Array(positions)))
    .setAttribute('JOINTS_0', accessor('VEC4', new Uint16Array(count * 4)))
    .setAttribute('WEIGHTS_0', accessor('VEC4', new Float32Array(Array.from({ length: count * 4 }, (_, i) => (i % 4 === 0 ? 1 : 0)))))
    .setIndices(accessor('SCALAR', new Uint16Array(indices)))
    .setMaterial(doc.createMaterial('Skin'));
  const bone = doc.createNode('calf');
  const skin = doc.createSkin().addJoint(bone)
    .setInverseBindMatrices(accessor('MAT4', new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1])));
  doc.createScene().addChild(bone).addChild(doc.createNode('body').setMesh(doc.createMesh().addPrimitive(primitive)).setSkin(skin));
  return doc;
}

/** The highest point of the triangles drawn in `material`. */
function topOf(doc: Document, material: string): number {
  const primitive = doc.getRoot().listMeshes()[0]!.listPrimitives().find((p) => p.getMaterial()?.getName() === material)!;
  const position = primitive.getAttribute('POSITION')!;
  return Math.max(...Array.from(primitive.getIndices()!.getArray()!, (v) => position.getElement(v, [])[1]!));
}

describe('splitPart', () => {
  it('keeps an edge given as a height where it is when points are added to the part', () => {
    for (const strip of [skinnedStrip(1, 25), skinnedStrip(2, 70)]) {
      splitPart(strip, { material: 'Skin', into: 'Metal', bones: ['calf'], belowHeight: 0.33 });
      expect(topOf(strip, 'Metal')).toBeCloseTo(0.33, 6);
    }
  });
});
