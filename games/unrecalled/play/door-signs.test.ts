import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { BuildingKit } from '../../../engine/render/look';
import type { Level, Structure } from '../../../engine/world/level';
import { createTileMap } from '../../../engine/world/tile-map';
import { doorSigns } from './door-signs';
import type { PlayStructureLook } from './play-look';
import { unrecalledLook } from '../art/look';

const LOT: Structure = { kind: 'shed', x: 10, y: 20, width: 6, depth: 4, door: { tx: 12, ty: 23 } };
const KIT: BuildingKit = { span: 2, wall: ['wall'], door: { name: 'door', width: 1, height: 1.5 }, roof: 'roof', inside: { colour: 0, inset: 0.3 } };
const SIGN = { colour: 0xffb050, width: 1.3, height: 0.26, above: 0.2 };

const level = (structures: Structure[]): Level =>
  ({ id: 'town', map: createTileMap(30, 30), start: { x: 0, y: 0 }, portals: [], lights: [], structures });
const look = (sign?: typeof SIGN): PlayStructureLook =>
  ({ wall: 0, roof: 0, wallHeight: 2.5, roofHeight: 0.2, kit: KIT, sign });
const boards = (group: THREE.Group) => group.children as Array<THREE.Mesh<THREE.BoxGeometry, THREE.MeshBasicMaterial>>;

describe('doorSigns', () => {
  it('hangs a lit board of the sign\'s size and colour over the door, facing out from it', () => {
    const [board] = boards(doorSigns(level([LOT]), () => look(SIGN), () => true));
    expect([board!.geometry.parameters.width, board!.geometry.parameters.height]).toEqual([1.3, 0.26]);
    expect(board!.material.color.getHex()).toBe(0xffb050);
    expect(board!.position.y).toBeCloseTo(1.7);
    // The door is on the lot's front edge, which faces +y, and the board stands just out from it.
    expect(board!.position.x).toBeCloseTo(12.5);
    expect(board!.position.z).toBeCloseTo(24.06);
    expect(board!.rotation.y).toBeCloseTo(0);
  });

  it('hangs none for a building without a sign, or before its kit is drawn', () => {
    expect(boards(doorSigns(level([LOT]), () => look(), () => true))).toEqual([]);
    expect(boards(doorSigns(level([LOT]), () => look(SIGN), () => false))).toEqual([]);
  });

  it("hangs the town's signs over the workshop and trading post only: the pumphouse and the Assembly have none", () => {
    const signOf = (kind: string) => unrecalledLook.structure(kind).sign?.colour;
    expect([signOf('workshop'), signOf('tradingPost'), signOf('pumphouse'), signOf('assembly')]).toEqual([0x6ad8ff, 0xffb050, undefined, undefined]);
  });
});
