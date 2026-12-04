import * as THREE from 'three';

/** A point in the world, in tiles along the ground (`x`, `y`) and up (`h`). */
export interface ArmPoint {
  x: number;
  y: number;
  h: number;
}

/** The forearm's glow is this share of the fist's thickness. */
const FOREARM_THICKNESS = 0.55;
/** The white-hot middle of the fist is this share of its glow's size. */
const CORE_SIZE = 0.45;

/** What the glow is drawn in and lit through, such as the game's renderer. */
export interface GlowWorld {
  add(object: THREE.Object3D): void;
  glow(x: number, y: number, radius: number, colour: number, intensity: number): void;
}

/**
 * A glow over a fist and its forearm: a bright ball round the fist with a white-hot middle, a long glow along the
 * forearm from the elbow, both additive, and a light on what's round it through the light map.
 */
export class FistGlow {
  private readonly fist = new THREE.Mesh(BALL, glowing());
  private readonly core = new THREE.Mesh(BALL, glowing());
  private readonly forearm = new THREE.Mesh(BALL, glowing());
  private readonly colour = new THREE.Color();
  private readonly elbowAt = new THREE.Vector3();

  constructor(private readonly world: GlowWorld) {
    for (const mesh of [this.fist, this.core, this.forearm]) {
      mesh.visible = false;
      mesh.frustumCulled = false;
      world.add(mesh);
    }
  }

  /**
   * Shows the glow at `hand`, from `elbow`, `size` tiles across the fist, `brightness` times `colour` turned
   * `whiteness` of the way to white, lighting what's within `lightReach` tiles at `lightIntensity`.
   */
  show(
    hand: ArmPoint, elbow: ArmPoint, size: number, brightness: number, colour: number, whiteness: number,
    lightReach: number, lightIntensity: number,
  ): void {
    const tint = this.colour.set(colour).lerp(WHITE, whiteness).multiplyScalar(brightness);
    const { fist, core, forearm } = this;
    fist.position.set(hand.x, hand.h, hand.y);
    fist.scale.setScalar(size / 2);
    fist.material.color.copy(tint);
    core.position.copy(fist.position);
    core.scale.setScalar((size / 2) * CORE_SIZE);
    core.material.color.setScalar(brightness * (0.5 + whiteness));
    this.elbowAt.set(elbow.x, elbow.h, elbow.y);
    const length = this.elbowAt.distanceTo(fist.position);
    forearm.position.copy(this.elbowAt).lerp(fist.position, 0.5);
    forearm.lookAt(fist.position);
    forearm.scale.set((size / 2) * FOREARM_THICKNESS, (size / 2) * FOREARM_THICKNESS, Math.max(length / 2, size / 4));
    forearm.material.color.copy(tint).multiplyScalar(0.6);
    fist.visible = core.visible = forearm.visible = true;
    this.world.glow(hand.x, hand.y, lightReach, colour, lightIntensity);
  }

  hide(): void {
    this.fist.visible = this.core.visible = this.forearm.visible = false;
  }
}

const BALL = new THREE.SphereGeometry(1, 16, 10);
const WHITE = new THREE.Color(0xffffff);

/** Additive, so the glow brightens what's behind it, and a darker colour reads as fainter. */
function glowing(): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
}
