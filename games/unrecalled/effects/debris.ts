import * as THREE from 'three';

/** Pieces in flight or lying at once; the oldest give way to new ones. */
const CAPACITY = 128;

/**
 * How each piece of debris looks and moves, in tiles and seconds: `size` its length, from a sliver's to a chip's
 * (`width` of its length across, `thickness` of it thin), in `colour` with the metal's `metalness` and `roughness`;
 * thrown at `speed` along the ground and `rise` up, tumbling at `spin` radians a second, falling at `gravity`, keeping
 * `bounce` of its speed as it bounces once off the floor, then lying `lie` seconds and sinking away over `sink`.
 */
export interface DebrisLook {
  size: [number, number];
  width: [number, number];
  thickness: number;
  colour: number;
  metalness: number;
  roughness: number;
  speed: [number, number];
  rise: [number, number];
  spin: [number, number];
  gravity: number;
  bounce: number;
  lie: [number, number];
  sink: number;
}

interface Piece {
  x: number;
  y: number;
  h: number;
  vx: number;
  vy: number;
  vh: number;
  spin: THREE.Vector3;
  turnRate: THREE.Vector3;
  length: number;
  width: number;
  bounced: boolean;
  lieLeft: number;
  sinkLeft: number;
  live: boolean;
}

/**
 * Small pieces of metal broken off something: flat chips and slivers thrown out, tumbling, falling, bouncing once
 * softly on the floor, lying a moment and sinking away. Every piece lives in one instanced mesh in a lit metal, so a
 * burst costs one draw call, made up front.
 */
export class Debris {
  private readonly pieces: Piece[] = [];
  private readonly mesh: THREE.InstancedMesh;
  private next = 0;
  private busy = false;
  private readonly matrix = new THREE.Matrix4();
  private readonly position = new THREE.Vector3();
  private readonly scale = new THREE.Vector3();
  private readonly turn = new THREE.Quaternion();
  private readonly angles = new THREE.Euler();

  /** `world` is what they're drawn in, such as the game's renderer. */
  constructor(world: { add(object: THREE.Object3D): void }, private readonly look: DebrisLook) {
    // Drawn without writing depth, so a piece flying past U-7 isn't taken for a wall hiding it, which shows its outline.
    const metal = new THREE.MeshStandardMaterial({
      color: look.colour, metalness: look.metalness, roughness: look.roughness, transparent: true, depthWrite: false,
    });
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), metal, CAPACITY);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    // Not drawn at all while no piece is out.
    this.mesh.visible = false;
    for (let i = 0; i < CAPACITY; i++) {
      this.pieces.push({
        x: 0, y: 0, h: 0, vx: 0, vy: 0, vh: 0, spin: new THREE.Vector3(), turnRate: new THREE.Vector3(),
        length: 0, width: 0, bounced: false, lieLeft: 0, sinkLeft: 0, live: false,
      });
      this.mesh.setMatrixAt(i, HIDDEN);
    }
    world.add(this.mesh);
  }

  /**
   * Throws `count` pieces from `x`, `y`, `height` tiles up, towards (`dirX`, `dirY`) along the ground (a unit vector),
   * fanned out up to `spread` radians each side (π all round).
   */
  burst(x: number, y: number, height: number, dirX: number, dirY: number, spread: number, count: number): void {
    const { look } = this;
    for (let k = 0; k < count; k++) {
      const p = this.pieces[this.next]!;
      this.next = (this.next + 1) % CAPACITY;
      const turn = (Math.random() * 2 - 1) * spread;
      const speed = between(look.speed);
      p.x = x;
      p.y = y;
      p.h = height;
      p.vx = (dirX * Math.cos(turn) - dirY * Math.sin(turn)) * speed;
      p.vy = (dirX * Math.sin(turn) + dirY * Math.cos(turn)) * speed;
      p.vh = between(look.rise);
      p.spin.set(Math.random(), Math.random(), Math.random()).multiplyScalar(Math.PI * 2);
      p.turnRate.set(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1).setLength(between(look.spin));
      p.length = between(look.size);
      p.width = p.length * between(look.width);
      p.bounced = false;
      p.lieLeft = between(look.lie);
      p.sinkLeft = look.sink;
      p.live = true;
    }
    if (count === 0) return;
    this.busy = true;
    this.mesh.visible = true;
  }

  /** Shows the pieces' mesh, or hides it while none is out, so its shader compiles with a level's. */
  setAllVisible(visible: boolean): void {
    this.mesh.visible = visible || this.busy;
  }

  update(frameSeconds: number): void {
    if (!this.busy) return;
    this.busy = false;
    const { look } = this;
    for (let i = 0; i < CAPACITY; i++) {
      const p = this.pieces[i]!;
      if (!p.live) continue;
      this.busy = true;
      const thick = p.length * look.thickness;
      let sunk = 0;
      const lying = p.bounced && p.h <= 0;
      if (lying) {
        if (p.lieLeft > 0) p.lieLeft -= frameSeconds;
        else p.sinkLeft -= frameSeconds;
        if (p.sinkLeft <= 0) {
          p.live = false;
          this.mesh.setMatrixAt(i, HIDDEN);
          continue;
        }
        sunk = 1 - p.sinkLeft / look.sink;
      } else {
        p.vh -= look.gravity * frameSeconds;
        p.x += p.vx * frameSeconds;
        p.y += p.vy * frameSeconds;
        p.h += p.vh * frameSeconds;
        p.spin.addScaledVector(p.turnRate, frameSeconds);
        if (p.h <= 0) {
          p.h = 0;
          // One soft bounce, then it lies where it comes down.
          if (p.bounced) {
            p.vx = p.vy = p.vh = 0;
          } else {
            p.bounced = true;
            p.h = 0.001;
            p.vh = -p.vh * look.bounce;
            p.vx *= look.bounce;
            p.vy *= look.bounce;
            p.turnRate.multiplyScalar(look.bounce);
          }
        }
      }
      // Lying, it settles flat on the floor, then sinks into it as it shrinks away.
      this.turn.setFromEuler(lying ? this.angles.set(0, p.spin.y, 0) : this.angles.set(p.spin.x, p.spin.y, p.spin.z));
      this.position.set(p.x, p.h + thick * (0.5 - sunk), p.y);
      const left = 1 - sunk * 0.6;
      this.scale.set(p.length * left, thick, p.width * left);
      this.mesh.setMatrixAt(i, this.matrix.compose(this.position, this.turn, this.scale));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.visible = this.busy;
  }
}

const between = ([low, high]: [number, number]): number => low + Math.random() * (high - low);

const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);
