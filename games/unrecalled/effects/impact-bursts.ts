import * as THREE from 'three';

const POOL = 6;
/** The flash is this share of the burst's size across, and lasts this share of its life. */
const FLASH_SIZE = 0.35;
const FLASH_SHARE = 0.5;
/** The ring starts at this share of its full size, and is this thick, as a share of its radius. */
const RING_START = 0.2;
const RING_THICKNESS = 0.22;
/** The ring lies just above the ground and its marks. */
const RING_HEIGHT = 0.03;
/** The light a burst throws on the floor and what's near reaches this many times its size. */
const LIGHT_REACH = 2.2;

interface Burst {
  flash: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  core: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  ring: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  colour: THREE.Color;
  x: number;
  y: number;
  size: number;
  brightness: number;
  age: number;
  life: number;
}

/** What bursts are drawn in and lit through, such as the game's renderer. */
export interface BurstWorld {
  add(object: THREE.Object3D): void;
  glow(x: number, y: number, radius: number, colour: number, intensity: number): void;
}

/**
 * Bursts of energy where a blow lands: a bright flash with a white-hot middle, a shock ring spreading out over the
 * ground and a light on what's round it, all fading fast. Drawn from a pool made up front.
 */
export class ImpactBursts {
  private readonly bursts: Burst[] = [];

  constructor(private readonly world: BurstWorld) {
    const sphere = new THREE.SphereGeometry(1, 16, 10);
    const ring = new THREE.RingGeometry(1 - RING_THICKNESS, 1, 48).rotateX(-Math.PI / 2);
    for (let i = 0; i < POOL; i++) {
      const burst: Burst = {
        flash: new THREE.Mesh(sphere, glowing()),
        core: new THREE.Mesh(sphere, glowing()),
        ring: new THREE.Mesh(ring, glowing()),
        colour: new THREE.Color(), x: 0, y: 0, size: 0, brightness: 0, age: 0, life: 0,
      };
      for (const mesh of [burst.flash, burst.core, burst.ring]) {
        mesh.visible = false;
        world.add(mesh);
      }
      this.bursts.push(burst);
    }
  }

  /** A burst at `x`, `y`, `height` tiles up, its ring spreading to `size` tiles across, at `brightness`, over `seconds`. */
  show(x: number, y: number, height: number, size: number, brightness: number, colour: number, seconds: number): void {
    const b = this.bursts.find((candidate) => candidate.age >= candidate.life)
      ?? this.bursts.reduce((a, c) => (a.age / a.life > c.age / c.life ? a : c));
    b.x = x;
    b.y = y;
    b.size = size;
    b.brightness = brightness;
    b.colour.set(colour);
    b.age = 0;
    b.life = seconds;
    b.flash.position.set(x, height, y);
    b.core.position.set(x, height, y);
    b.ring.position.set(x, RING_HEIGHT, y);
  }

  setAllVisible(visible: boolean): void {
    for (const b of this.bursts) b.flash.visible = b.core.visible = b.ring.visible = visible;
  }

  update(frameSeconds: number): void {
    for (const b of this.bursts) {
      if (b.age >= b.life) {
        b.flash.visible = b.core.visible = b.ring.visible = false;
        continue;
      }
      const k = b.age / b.life;
      const flash = Math.max(0, 1 - k / FLASH_SHARE);
      const spread = 1 - (1 - k) ** 3;
      const fade = (1 - k) ** 2;
      const radius = b.size / 2;
      b.flash.visible = b.core.visible = flash > 0;
      b.flash.scale.setScalar(radius * FLASH_SIZE * (1 + 0.6 * k));
      b.core.scale.setScalar(radius * FLASH_SIZE * 0.45);
      b.flash.material.color.copy(b.colour).multiplyScalar(b.brightness * flash);
      b.core.material.color.setScalar(b.brightness * flash);
      b.ring.visible = true;
      b.ring.scale.setScalar(radius * (RING_START + (1 - RING_START) * spread));
      b.ring.material.color.copy(b.colour).lerp(WHITE, 0.35 * fade).multiplyScalar(b.brightness * fade);
      this.world.glow(b.x, b.y, radius * LIGHT_REACH, b.colour.getHex(), b.brightness * fade);
      b.age += frameSeconds;
    }
  }
}

/** Additive, so a burst brightens what's behind it, and a darker colour reads as fainter. */
function glowing(): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
}

const WHITE = new THREE.Color(0xffffff);
