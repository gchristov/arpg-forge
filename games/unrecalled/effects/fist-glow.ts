import * as THREE from 'three';
import { softGlow } from './soft-glow';

/** A point in the world, in tiles along the ground (`x`, `y`) and up (`h`). */
export interface ArmPoint {
  x: number;
  y: number;
  h: number;
}

/**
 * The forearm glows in smaller glows along it, at these shares of the way from the elbow to the fist, each this share
 * of the fist's size and brightness.
 */
const ALONG_ARM = [0.3, 0.55, 0.8] as const;
const ARM_SIZE = [0.45, 0.55, 0.7] as const;
const ARM_BRIGHTNESS = 0.55;

/** What the glow is drawn in and lit through, such as the game's renderer. */
export interface GlowWorld {
  add(object: THREE.Object3D): void;
  glow(x: number, y: number, radius: number, colour: number, intensity: number): void;
}

/**
 * Link's glow over a fist and its forearm: the soft glow Link's hand burns with (`soft-glow.ts`) round the fist, and
 * smaller ones along the forearm from the elbow, with a light on what's round it through the light map.
 */
export class FistGlow {
  private readonly fist = new THREE.Sprite(softGlow(0xffffff));
  private readonly arm = ALONG_ARM.map(() => new THREE.Sprite(softGlow(0xffffff)));
  private readonly colour = new THREE.Color();

  constructor(private readonly world: GlowWorld) {
    for (const sprite of [this.fist, ...this.arm]) {
      sprite.visible = false;
      world.add(sprite);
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
    const { fist } = this;
    fist.position.set(hand.x, hand.h, hand.y);
    fist.scale.setScalar(size);
    fist.material.color.copy(tint);
    fist.visible = true;
    for (let k = 0; k < this.arm.length; k++) {
      const sprite = this.arm[k]!;
      const t = ALONG_ARM[k]!;
      sprite.position.set(elbow.x + (hand.x - elbow.x) * t, elbow.h + (hand.h - elbow.h) * t, elbow.y + (hand.y - elbow.y) * t);
      sprite.scale.setScalar(size * ARM_SIZE[k]!);
      sprite.material.color.copy(tint).multiplyScalar(ARM_BRIGHTNESS);
      sprite.visible = true;
    }
    this.world.glow(hand.x, hand.y, lightReach, colour, lightIntensity);
  }

  hide(): void {
    this.fist.visible = false;
    for (const sprite of this.arm) sprite.visible = false;
  }
}

const WHITE = new THREE.Color(0xffffff);
