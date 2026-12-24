import * as THREE from 'three';

/** Sparks in flight at once; the oldest give way to new ones. */
const CAPACITY = 128;
/** How fast sparks leave, in tiles a second, how fast they rise, and how hard they fall. */
const SPEED: [number, number] = [2.5, 7];
const RISE: [number, number] = [0.5, 3];
const GRAVITY = 14;
/** How long each spark lasts, in seconds. */
const LIFE: [number, number] = [0.15, 0.4];
/** A spark is a streak this thick, stretched along its flight this many seconds' worth of its speed. */
const THICKNESS = 0.018;
const STREAK_SECONDS = 0.025;

interface Spark {
  x: number;
  y: number;
  h: number;
  vx: number;
  vy: number;
  vh: number;
  age: number;
  life: number;
  colour: THREE.Color;
}

/**
 * How a set of sparks looks against the usual: `size` times as thick and long, and starting `whiteness` of the way from
 * their colour to white (0 their own colour throughout, 0.8 the usual).
 */
export interface SparksLook {
  size: number;
  whiteness: number;
}

const USUAL: SparksLook = { size: 1, whiteness: 0.8 };

/**
 * Hot sparks thrown off something struck: bright streaks flying out, arcing down and burning out, cooling from white
 * to their colour. Every spark lives in one instanced mesh, so a burst costs one draw call, made up front.
 */
export class Sparks {
  private readonly sparks: Spark[] = [];
  private readonly mesh: THREE.InstancedMesh;
  private next = 0;
  private busy = false;
  private readonly matrix = new THREE.Matrix4();
  private readonly position = new THREE.Vector3();
  private readonly scale = new THREE.Vector3();
  private readonly turn = new THREE.Quaternion();
  private readonly way = new THREE.Vector3();
  private readonly shade = new THREE.Color();

  /** `world` is what they're drawn in, such as the game's renderer; `look` how they look against the usual. */
  constructor(world: { add(object: THREE.Object3D): void }, private readonly look: SparksLook = USUAL) {
    // A unit streak along z, so it turns to face its flight.
    const streak = new THREE.BoxGeometry(1, 1, 1);
    const material = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    this.mesh = new THREE.InstancedMesh(streak, material, CAPACITY);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    for (let i = 0; i < CAPACITY; i++) {
      this.sparks.push({ x: 0, y: 0, h: 0, vx: 0, vy: 0, vh: 0, age: 0, life: 0, colour: new THREE.Color() });
      this.mesh.setMatrixAt(i, HIDDEN);
      this.mesh.setColorAt(i, this.shade.setScalar(0));
    }
    world.add(this.mesh);
  }

  /**
   * Throws `count` sparks of `colour` from `x`, `y`, `height` tiles up, mostly towards (`dirX`, `dirY`) along the
   * ground (a unit vector), fanned out up to `spread` radians each side.
   */
  burst(x: number, y: number, height: number, dirX: number, dirY: number, count: number, colour: number, spread: number): void {
    for (let k = 0; k < count; k++) {
      const s = this.sparks[this.next]!;
      this.next = (this.next + 1) % CAPACITY;
      const turn = (Math.random() * 2 - 1) * spread;
      const speed = between(SPEED);
      s.x = x;
      s.y = y;
      s.h = height;
      s.vx = (dirX * Math.cos(turn) - dirY * Math.sin(turn)) * speed;
      s.vy = (dirX * Math.sin(turn) + dirY * Math.cos(turn)) * speed;
      s.vh = between(RISE);
      s.age = 0;
      s.life = between(LIFE);
      s.colour.set(colour);
    }
    if (count > 0) this.busy = true;
  }

  update(frameSeconds: number): void {
    if (!this.busy) return;
    this.busy = false;
    for (let i = 0; i < CAPACITY; i++) {
      const s = this.sparks[i]!;
      if (s.age >= s.life) {
        this.mesh.setMatrixAt(i, HIDDEN);
        continue;
      }
      this.busy = true;
      s.age += frameSeconds;
      s.vh -= GRAVITY * frameSeconds;
      s.x += s.vx * frameSeconds;
      s.y += s.vy * frameSeconds;
      s.h += s.vh * frameSeconds;
      // A spark that reaches the floor burns out there.
      if (s.h <= 0.02) s.age = s.life;
      const left = Math.max(0, 1 - s.age / s.life);
      this.way.set(s.vx, s.vh, s.vy);
      const speed = this.way.length() || 1;
      this.turn.setFromUnitVectors(ALONG, this.way.divideScalar(speed));
      const thickness = THICKNESS * this.look.size;
      this.scale.set(thickness, thickness, Math.max(thickness, speed * STREAK_SECONDS * this.look.size) * left);
      this.position.set(s.x, s.h, s.y);
      this.mesh.setMatrixAt(i, this.matrix.compose(this.position, this.turn, this.scale));
      this.mesh.setColorAt(i, this.shade.copy(s.colour).lerp(WHITE, left * this.look.whiteness).multiplyScalar(1.5 * left));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}

const between = ([low, high]: [number, number]): number => low + Math.random() * (high - low);

const ALONG = new THREE.Vector3(0, 0, 1);
const WHITE = new THREE.Color(0xffffff);
const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);
