import { Document } from '@gltf-transform/core';
import { describe, expect, it } from 'vitest';
import { cutPiece } from './model-piece.mjs';

/**
 * Two quads side by side, the first carried by bone `body`, the second by bone `gun`, which stands 1 up from it, and a
 * pair of faces between them whose corners the two bones share, all in material `Shell`.
 */
function twoPieces(): Document {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const accessor = (type: 'SCALAR' | 'VEC3' | 'VEC4' | 'MAT4', array: Float32Array<ArrayBuffer> | Uint16Array<ArrayBuffer>) =>
    doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
  const positions = [0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0, 3, 0, 0, 4, 0, 0, 3, 1, 0, 4, 1, 0];
  const carriedBy = [0, 0, 0, 0, 1, 1, 1, 1];
  const quad = (a: number) => [a, a + 1, a + 3, a, a + 3, a + 2];
  const indices = [...quad(0), ...quad(4), 1, 4, 3, 4, 6, 3];
  const primitive = doc.createPrimitive()
    .setAttribute('POSITION', accessor('VEC3', new Float32Array(positions)))
    .setAttribute('JOINTS_0', accessor('VEC4', new Uint16Array(carriedBy.flatMap((j) => [j, 0, 0, 0]))))
    .setAttribute('WEIGHTS_0', accessor('VEC4', new Float32Array(carriedBy.flatMap(() => [1, 0, 0, 0]))))
    .setIndices(accessor('SCALAR', new Uint16Array(indices)))
    .setMaterial(doc.createMaterial('Shell'));
  const body = doc.createNode('body');
  const gun = doc.createNode('gun').setTranslation([0, 1, 0]);
  const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const gunInverse = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, -1, 0, 1];
  const skin = doc.createSkin().addJoint(body).addJoint(gun)
    .setInverseBindMatrices(accessor('MAT4', new Float32Array([...identity, ...gunInverse])));
  body.addChild(gun);
  doc.createScene().addChild(body).addChild(doc.createNode('shell').setMesh(doc.createMesh().addPrimitive(primitive)).setSkin(skin));
  doc.createAnimation('Walk');
  return doc;
}

describe('cutPiece', () => {
  it('keeps only the faces the bone carries alone, as a still mesh centred on its middle', () => {
    const doc = twoPieces();
    cutPiece(doc, { bone: 'gun' });
    const root = doc.getRoot();
    expect(root.listSkins()).toEqual([]);
    expect(root.listAnimations()).toEqual([]);
    const nodes = root.listNodes().filter((n) => n.getMesh());
    expect(nodes).toHaveLength(1);
    const primitive = nodes[0]!.getMesh()!.listPrimitives()[0]!;
    expect(primitive.getMaterial()?.getName()).toBe('Shell');
    expect(primitive.getAttribute('JOINTS_0')).toBeNull();
    expect(primitive.getIndices()!.getCount()).toBe(6);
    const position = primitive.getAttribute('POSITION')!;
    expect(position.getCount()).toBe(4);
    const points = Array.from({ length: 4 }, (_, i) => position.getElement(i, []));
    expect(points).toEqual(expect.arrayContaining([[-0.5, -0.5, 0], [0.5, 0.5, 0]]));
  });

  it('refuses a bone the skin lacks', () => {
    expect(() => cutPiece(twoPieces(), { bone: 'tail' })).toThrow(/no bone tail/);
  });
});
