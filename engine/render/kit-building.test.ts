import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { Structure } from '../world/level';
import { kitBuilding } from './kit-building';
import type { ModelLibrary, ModelTemplate } from './models';

const LOT: Structure = { kind: 'shed', x: 10, y: 20, width: 6, depth: 4, door: { tx: 12, ty: 23 } };

const piece = (width: number, height: number, depth: number, name: string): ModelTemplate => {
  const scene = new THREE.Group();
  const geometry = height > 0 ? new THREE.BoxGeometry(width, height, depth) : new THREE.PlaneGeometry(width, depth).rotateX(-Math.PI / 2);
  scene.add(new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ name })));
  return { scene, animations: [], height: Math.max(0.001, height) };
};

const INSIDE = { colour: 0, inset: 0.3 };
const AMBER = { colour: 'amber', out: 0.6, radius: 1.3, intensity: 0.45, flicker: 0.3 };

const library = (pieces: Record<string, ModelTemplate>) => ({ get: (name: string) => pieces[name] }) as unknown as ModelLibrary;

/** Every copy of every instanced mesh drawn in `material`, as its scale along each axis. */
function scalesOf(group: THREE.Group, material: string): THREE.Vector3[] {
  const scales: THREE.Vector3[] = [];
  group.traverse((o) => {
    if (!(o instanceof THREE.InstancedMesh) || (o.material as THREE.Material).name !== material) return;
    for (let i = 0; i < o.count; i++) {
      const matrix = new THREE.Matrix4().fromArray(o.instanceMatrix.array, i * 16);
      scales.push(new THREE.Vector3().setFromMatrixScale(matrix));
    }
  });
  return scales;
}

describe('kitBuilding', () => {
  it('lays a flat roof plate at its own size, rather than squashing it to nothing', () => {
    const models = library({
      wall: piece(4, 3, 0.2, 'wall'),
      door: piece(2, 3, 0.2, 'door'),
      roof: piece(4, 0, 4, 'roof'),
    });
    const kit = { span: 2, wall: ['wall'], door: { name: 'door', width: 1, height: 1.5 }, roof: 'roof', inside: INSIDE };
    const built = kitBuilding(LOT, kit, models)!;
    const roof = scalesOf(built.group, 'roof');
    expect(roof.length).toBeGreaterThan(0);
    for (const scale of roof) expect(Math.min(scale.x, scale.y, scale.z)).toBeGreaterThan(0.01);
  });

  it('fills each block with its light inside, set in from the walls as the kit says, and hangs its sign over the door', () => {
    const models = library({ wall: piece(4, 3, 0.2, 'wall'), door: piece(2, 3, 0.2, 'door'), roof: piece(4, 0, 4, 'roof') });
    const sign = { colour: 0xffb050, width: 1.3, height: 0.26, above: 0.2 };
    const kit = { span: 2, wall: ['wall'], door: { name: 'door', width: 1, height: 1.5 }, roof: 'roof', inside: { colour: 0x6a4420, inset: 0.5 }, sign };
    const boxes = kitBuilding(LOT, kit, models)!.group.children
      .filter((o): o is THREE.Mesh<THREE.BoxGeometry> => o instanceof THREE.Mesh && !(o instanceof THREE.InstancedMesh) && o.geometry instanceof THREE.BoxGeometry);
    const [inside, board] = boxes;
    expect([inside!.geometry.parameters.width, inside!.geometry.parameters.depth]).toEqual([5, 3]);
    expect([board!.geometry.parameters.width, board!.geometry.parameters.height]).toEqual([1.3, 0.26]);
    expect(board!.position.y).toBeCloseTo(1.7);
  });

  describe('windows', () => {
    const TALL: Structure = { ...LOT, parts: [{ x: 10, y: 20, width: 6, depth: 4, floors: 2 }] };
    const models = library({
      wall: piece(4, 3, 0.2, 'wall'),
      window: piece(4, 3, 0.2, 'glass'),
      door: piece(2, 3, 0.2, 'door'),
      roof: piece(4, 0, 4, 'roof'),
    });
    const kit = {
      span: 2, wall: ['wall'], window: { name: 'window', every: { ground: 2, upper: 1 } },
      door: { name: 'door', width: 1, height: 1.5 }, roof: 'roof', inside: INSIDE,
    };

    it('glow in the glass colour and light the ground outside in the light given, as far out and as strong as it says', () => {
      const built = kitBuilding(TALL, { ...kit, glass: { material: 'glass', colour: 0xffc070, light: AMBER } }, models)!;
      expect(built.lights.length).toBeGreaterThan(0);
      for (const l of built.lights) {
        expect(l).toMatchObject({ colour: 'amber', radius: 1.3, intensity: 0.45, flicker: 0.3 });
        // Each window stands on the lot's edge, and its light falls `out` tiles past it.
        expect(l.y === 24.6 || l.x === 16.6).toBe(true);
      }
      expect(built.glassByStorey).toEqual([]);
    });

    it('cast no light without one', () => {
      expect(kitBuilding(TALL, { ...kit, glass: { material: 'glass', colour: 0 } }, models)!.lights).toEqual([]);
    });

    it('are kept apart storey by storey when asked, so each storey\'s glass can change on its own', () => {
      const built = kitBuilding(TALL, { ...kit, glass: { material: 'glass', colour: 0x000000, byStorey: true } }, models)!;
      expect(built.glassByStorey.map((s) => s.storey)).toEqual([0, 1]);
      const [ground, upper] = built.glassByStorey;
      for (const glass of [...ground!.glass, ...upper!.glass]) expect(glass.color.getHex()).toBe(0x000000);
      for (const glass of upper!.glass) glass.color.setHex(0xffc070);
      for (const glass of ground!.glass) expect(glass.color.getHex()).toBe(0x000000);
    });
  });
});
