import * as THREE from 'three';

/** Shards in flight or lying at once; the oldest give way to new ones. */
const CAPACITY = 96;
const GRAVITY = 12;
/** How much of its speed a shard keeps as it bounces off the floor, and how fast it tumbles, in turns a second. */
const BOUNCE = 0.3;
const TUMBLE = 3;
/** How long a shard lies once it has landed, then shrinks away over the last of it, in seconds. */
const LIE_SECONDS = 0.6;
const SHRINK_SECONDS = 0.25;

interface Shard {
  x: number;
  y: number;
  h: number;
  vx: number;
  vy: number;
  vh: number;
  spin: THREE.Vector3;
  size: number;
  landedFor: number;
  live: boolean;
}

/**
 * Small pieces of something broken flying off it: flat chips in a material of the caller's, thrown out, tumbling,
 * falling, bouncing once or twice on the floor and lying there a moment before shrinking away. Every shard lives in
 * one instanced mesh, so a burst costs one draw call, made up front.
 */
export class Shards {
  private readonly shards: Shard[] = [];
  private readonly mesh: THREE.InstancedMesh;
  private next = 0;
  private busy = false;
  private readonly matrix = new THREE.Matrix4();
  private readonly position = new THREE.Vector3();
  private readonly scale = new THREE.Vector3();
  private readonly turn = new THREE.Quaternion();
  private readonly angles = new THREE.Euler();

  /** `world` is what they're drawn in, such as the game's renderer. */
  constructor(world: { add(object: THREE.Object3D): void }, material: THREE.Material) {
    // A chip a little longer than it's wide, and thin.
    const chip = new THREE.BoxGeometry(1, 0.18, 0.7);
    this.mesh = new THREE.InstancedMesh(chip, material, CAPACITY);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    // Not drawn at all while no shard is out.
    this.mesh.visible = false;
    for (let i = 0; i < CAPACITY; i++) {
      this.shards.push({ x: 0, y: 0, h: 0, vx: 0, vy: 0, vh: 0, spin: new THREE.Vector3(), size: 0, landedFor: 0, live: false });
      this.mesh.setMatrixAt(i, HIDDEN);
    }
    world.add(this.mesh);
  }

  /**
   * Throws `count` shards `size` across (give or take a half) from `x`, `y`, `height` tiles up, out every way along
   * the ground at `speed` tiles a second (give or take a half), and up at `rise`.
   */
  burst(x: number, y: number, height: number, count: number, size: number, speed: number, rise: number): void {
    for (let k = 0; k < count; k++) {
      const s = this.shards[this.next]!;
      this.next = (this.next + 1) % CAPACITY;
      const way = Math.random() * Math.PI * 2;
      const fast = speed * (0.5 + Math.random());
      s.x = x;
      s.y = y;
      s.h = height;
      s.vx = Math.cos(way) * fast;
      s.vy = Math.sin(way) * fast;
      s.vh = rise * (0.4 + Math.random() * 0.9);
      s.spin.set(Math.random(), Math.random(), Math.random()).multiplyScalar(Math.PI * 2);
      s.size = size * (0.5 + Math.random());
      s.landedFor = 0;
      s.live = true;
    }
    if (count === 0) return;
    this.busy = true;
    this.mesh.visible = true;
  }

  /** Shows the shards' mesh, or hides it while none is out, so its shader compiles with a level's. */
  setAllVisible(visible: boolean): void {
    this.mesh.visible = visible || this.busy;
  }

  update(frameSeconds: number): void {
    if (!this.busy) return;
    this.busy = false;
    for (let i = 0; i < CAPACITY; i++) {
      const s = this.shards[i]!;
      if (!s.live) continue;
      this.busy = true;
      const lying = s.h <= 0 && Math.abs(s.vh) < 0.5;
      if (lying) {
        s.landedFor += frameSeconds;
        if (s.landedFor >= LIE_SECONDS) {
          s.live = false;
          this.mesh.setMatrixAt(i, HIDDEN);
          continue;
        }
      } else {
        s.vh -= GRAVITY * frameSeconds;
        s.x += s.vx * frameSeconds;
        s.y += s.vy * frameSeconds;
        s.h += s.vh * frameSeconds;
        s.spin.addScalar(TUMBLE * Math.PI * 2 * frameSeconds);
        if (s.h <= 0) {
          s.h = 0;
          s.vh = -s.vh * BOUNCE;
          s.vx *= BOUNCE;
          s.vy *= BOUNCE;
        }
      }
      const shrink = Math.min(1, (LIE_SECONDS - s.landedFor) / SHRINK_SECONDS);
      this.position.set(s.x, s.h + s.size * 0.1, s.y);
      // Lying, it settles flat on the floor.
      this.turn.setFromEuler(lying ? this.angles.set(0, s.spin.y, 0) : this.angles.set(s.spin.x, s.spin.y, s.spin.z));
      this.scale.setScalar(s.size * shrink);
      this.mesh.setMatrixAt(i, this.matrix.compose(this.position, this.turn, this.scale));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.visible = this.busy;
  }
}

const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);
