import * as THREE from 'three';
import { buildingLayout } from '../../../engine/render/building-layout';
import type { Level } from '../../../engine/world/level';
import type { PlayStructureLook } from './play-look';

/** How far a sign stands out from its wall, in tiles, and how thick it is. */
const OUT_FROM_WALL = 0.06;
const THICKNESS = 0.05;

/**
 * A lit board over the door of each building put together from a kit whose look has a sign, standing where the kit
 * lays its door. `built` says whether a kit's buildings are drawn from it yet, as they aren't while its models load.
 */
export function doorSigns(
  level: Level, structure: (kind: string) => PlayStructureLook, built: (kit: NonNullable<PlayStructureLook['kit']>) => boolean,
): THREE.Group {
  const group = new THREE.Group();
  for (const s of level.structures) {
    const { kit, sign } = structure(s.kind);
    if (!kit || !sign || !built(kit)) continue;
    const door = buildingLayout(s, kit.span).walls.find((slot) => slot.part === 'door');
    if (!door) continue;
    const board = new THREE.Mesh(new THREE.BoxGeometry(sign.width, sign.height, THICKNESS), new THREE.MeshBasicMaterial({ color: sign.colour }));
    board.position.set(door.x + door.facing.x * OUT_FROM_WALL, kit.door.height + sign.above, door.y + door.facing.y * OUT_FROM_WALL);
    board.rotation.y = Math.atan2(door.facing.x, door.facing.y);
    group.add(board);
  }
  return group;
}
