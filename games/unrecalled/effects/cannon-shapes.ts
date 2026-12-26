import * as THREE from 'three';

/**
 * How the EMP cannon looks, in tiles: a short barrel `length` long and `radius` round on a block of a mount `mount` tall
 * under its back half, in dark metal (`colour`, as glossy as `roughness` and as metal as `metalness`), with a ring
 * glowing at its muzzle in `glow` at `brightness`.
 */
export interface CannonLook {
  length: number;
  radius: number;
  mount: number;
  colour: number;
  roughness: number;
  metalness: number;
  glow: number;
  brightness: number;
}

/** The muzzle's glowing ring is this share of the barrel's length, and this much wider. */
const MUZZLE = { length: 0.16, widen: 1.3 };
/** The barrel's breech is this much wider than its muzzle end, and the mount this share of its length and this wide. */
const BREECH = 1.35;
const MOUNT = { length: 0.55, width: 2.6 };

interface Cannon {
  group: THREE.Group;
  metal: THREE.MeshStandardMaterial;
  ring: THREE.MeshBasicMaterial;
}

/**
 * EMP cannons the game draws itself, `count` at most: each a short barrel along its aim on a block of a mount, its
 * muzzle ringed with a glow. Made up front and placed each frame.
 */
export class CannonShapes {
  private readonly cannons: Cannon[] = [];
  private readonly tint = new THREE.Color();
  private readonly way = new THREE.Vector3();

  constructor(world: { add(object: THREE.Object3D): void }, count: number, look: CannonLook) {
    // Unit pieces along +z from the barrel's breech, scaled to the look; the mount hangs under the barrel's back half.
    const barrel = new THREE.CylinderGeometry(1, BREECH, 1, 12).rotateX(Math.PI / 2).translate(0, 0, 0.5);
    const ring = new THREE.CylinderGeometry(MUZZLE.widen, MUZZLE.widen, MUZZLE.length, 12, 1, true)
      .rotateX(Math.PI / 2).translate(0, 0, 1 - MUZZLE.length / 2);
    const mount = new THREE.BoxGeometry(MOUNT.width, 1, MOUNT.length).translate(0, -0.5, MOUNT.length / 2);
    for (let k = 0; k < count; k++) {
      // Always drawn as see-through, so fading one out doesn't change its shader mid-play.
      const metal = new THREE.MeshStandardMaterial({
        color: look.colour, roughness: look.roughness, metalness: look.metalness, transparent: true,
      });
      const glow = new THREE.MeshBasicMaterial({
        transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      });
      const group = new THREE.Group();
      const barrelMesh = new THREE.Mesh(barrel, metal);
      barrelMesh.scale.set(look.radius, look.radius, look.length);
      const ringMesh = new THREE.Mesh(ring, glow);
      ringMesh.scale.set(look.radius, look.radius, look.length);
      const mountMesh = new THREE.Mesh(mount, metal);
      mountMesh.scale.set(look.radius, look.mount, look.length);
      mountMesh.position.y = -look.radius * 0.6;
      group.add(barrelMesh, ringMesh, mountMesh);
      group.visible = false;
      world.add(group);
      this.cannons.push({ group, metal, ring: glow });
    }
  }

  /**
   * Shows cannon `k` with its breech at (`x`, `y`), `h` tiles up, aimed along (`dirX`, `dirY`, `dirH`), a unit vector,
   * faded in by `shown` (1 to 0), its muzzle glowing `flare` times as bright as its own.
   */
  show(k: number, x: number, y: number, h: number, dirX: number, dirY: number, dirH: number, shown: number, look: CannonLook, flare = 1): void {
    const cannon = this.cannons[k];
    if (!cannon) return;
    const { group, metal, ring } = cannon;
    group.visible = shown > 0;
    if (shown <= 0) return;
    group.position.set(x, h, y);
    group.quaternion.setFromUnitVectors(FORWARD, this.way.set(dirX, dirH, dirY).normalize());
    metal.opacity = shown;
    ring.color.copy(this.tint.set(look.glow).multiplyScalar(look.brightness * flare * shown));
  }

  /** Shows every cannon, or hides them, so their shaders compile with a level's; the next frame puts them right. */
  setAllVisible(visible: boolean): void {
    for (const cannon of this.cannons) cannon.group.visible = visible;
  }

  /** Hides every cannon from `k` on. */
  hideFrom(k: number): void {
    for (let i = k; i < this.cannons.length; i++) this.cannons[i]!.group.visible = false;
  }
}

const FORWARD = new THREE.Vector3(0, 0, 1);
