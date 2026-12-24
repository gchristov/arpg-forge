import * as THREE from 'three';
import type { ArmPoint } from './fist-glow';

/** The hilt's glowing collar, where the blade comes out, is this share of its length and this much wider. */
const COLLAR = { length: 0.18, widen: 1.25 };

/** How a blade's hilt looks: `radius` round, in `colour`, as glossy as `roughness` and as metal as `metalness`. */
export interface HiltLook {
  radius: number;
  colour: number;
  roughness: number;
  metalness: number;
}

/**
 * The short hilt a blade of light comes out of: a dark metal grip and a glowing collar at its end, so a blade lying on
 * its own reads as a weapon. Made once and moved each frame.
 */
export class EmitterHilt {
  private readonly hilt = new THREE.Group();
  private readonly grip: THREE.Mesh<THREE.CylinderGeometry, THREE.MeshStandardMaterial>;
  private readonly collar: THREE.Mesh<THREE.CylinderGeometry, THREE.MeshBasicMaterial>;
  private readonly way = new THREE.Vector3();
  private readonly tint = new THREE.Color();

  constructor(world: { add(object: THREE.Object3D): void }, look: HiltLook) {
    // Unit pieces along +y from the hilt's base, scaled to its length each frame.
    const grip = new THREE.CylinderGeometry(1, 0.85, 1, 10).translate(0, 0.5, 0);
    this.grip = new THREE.Mesh(grip, new THREE.MeshStandardMaterial({
      color: look.colour, roughness: look.roughness, metalness: look.metalness, transparent: true,
    }));
    const collar = new THREE.CylinderGeometry(1, 1, 1, 10, 1, true).translate(0, 0.5, 0);
    this.collar = new THREE.Mesh(collar, new THREE.MeshBasicMaterial({
      transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending,
    }));
    this.grip.scale.set(look.radius, 1, look.radius);
    this.collar.scale.set(look.radius * COLLAR.widen, 1, look.radius * COLLAR.widen);
    this.hilt.add(this.grip, this.collar);
    this.hilt.visible = false;
    world.add(this.hilt);
  }

  /** Shows it from `base` to `tip`, its collar glowing in `colour` at `brightness`, `shown` (1 to 0) faded in. */
  show(base: ArmPoint, tip: ArmPoint, colour: number, brightness: number, shown: number): void {
    const way = this.way.set(tip.x - base.x, tip.h - base.h, tip.y - base.y);
    const length = way.length();
    if (length < 1e-4 || shown <= 0) return this.setVisible(false);
    const { hilt, grip, collar } = this;
    hilt.position.set(base.x, base.h, base.y);
    hilt.quaternion.setFromUnitVectors(UP, way.divideScalar(length));
    grip.scale.y = length;
    collar.scale.y = length * COLLAR.length;
    collar.position.y = length * (1 - COLLAR.length);
    grip.material.opacity = shown;
    collar.material.color.copy(this.tint.set(colour).multiplyScalar(brightness * shown));
    hilt.visible = true;
  }

  /** Hides it, or shows it as it was last shown, such as to compile its shaders before it's needed. */
  setVisible(visible: boolean): void {
    this.hilt.visible = visible;
  }
}

const UP = new THREE.Vector3(0, 1, 0);
