import * as THREE from 'three';

/** Items of one kind shown at once; any more aren't drawn. */
const POOL_SIZE = 24;

/** How a kind of thing lying on the ground is drawn: a coin, glowing a little so it catches the eye. */
export interface ItemLook {
  colour: number;
  /** How strongly it glows in its own colour, from 0 to 1. */
  glow: number;
  /** Its radius and thickness, in tiles. */
  coin: { radius: number; thickness: number };
  /** Tiles its middle sits above the ground. */
  height: number;
  /** While it lies still, it bobs `height` tiles up and down, `rate` radians a second. */
  bob: { height: number; rate: number };
  /** Radians a second it turns. */
  spin: number;
}

export interface ItemView {
  kind: string;
  x: number;
  y: number;
  z: number;
}

/** Things lying on the ground, each kind as its look's coin, drawn from pools made up front. */
export class GroundItems {
  private readonly pools = new Map<string, THREE.Mesh[]>();
  private readonly used = new Map<string, number>();

  /** `world` is what they're drawn in, such as the game's renderer. */
  constructor(world: { add(object: THREE.Object3D): void }, private readonly looks: Record<string, ItemLook>) {
    for (const [kind, item] of Object.entries(looks)) {
      const geometry = new THREE.CylinderGeometry(item.coin.radius, item.coin.radius, item.coin.thickness, 14);
      const material = new THREE.MeshLambertMaterial({ color: item.colour, emissive: item.colour, emissiveIntensity: item.glow });
      const pool: THREE.Mesh[] = [];
      for (let i = 0; i < POOL_SIZE; i++) {
        const mesh = new THREE.Mesh(geometry, material);
        mesh.visible = false;
        world.add(mesh);
        pool.push(mesh);
      }
      this.pools.set(kind, pool);
    }
  }

  /** Shows `items` as they lie at `seconds` on the render clock, bobbing gently so they catch the eye. */
  show(items: readonly ItemView[], seconds: number): void {
    const used = this.used;
    used.clear();
    for (const item of items) {
      const n = used.get(item.kind) ?? 0;
      const mesh = this.pools.get(item.kind)?.[n];
      if (!mesh) continue;
      used.set(item.kind, n + 1);
      mesh.visible = true;
      const look = this.looks[item.kind]!;
      // Each item's place on the ground shifts its bob and turn, so items lying together don't move in step.
      const bob = item.z > 0 ? 0 : Math.sin(seconds * look.bob.rate + item.x * 7) * look.bob.height;
      mesh.position.set(item.x, look.height + item.z + bob, item.y);
      mesh.rotation.y = seconds * look.spin + item.y;
    }
    for (const [kind, pool] of this.pools) {
      for (let i = used.get(kind) ?? 0; i < POOL_SIZE; i++) pool[i]!.visible = false;
    }
  }

  /** Shows or hides every coin at once, so their shaders compile with a level's. */
  setAllVisible(visible: boolean): void {
    for (const pool of this.pools.values()) for (const mesh of pool) mesh.visible = visible;
  }
}
