import * as THREE from 'three';
import type { ArmPoint } from './fist-glow';

/**
 * At most this many of the blade's places at once. They're kept at least the fade over one less than this apart, so
 * however high the frame rate they reach back over the whole fade.
 */
const SAMPLES = 32;
/** Rows of vertices across the ribbon, from its inner edge to the blade's tip, so its light can fall off unevenly. */
const ROWS = 4;
/**
 * Points drawn along the ribbon for each frame's place, curved through the places either side: a fast swing moves the
 * blade a long way between frames, and straight joins would show as corners.
 */
const STEPS = 5;
/**
 * The most points along the ribbon: its curve through every sample, and two unlit points at each break between
 * sweeps, which join the sweeps either side with nothing drawn.
 */
const POINTS = (SAMPLES - 1) * STEPS + 1 + 2 * (SAMPLES - 1);

/** A place of the blade kept for the ribbon, and whether a new sweep started there, joined to nothing before it. */
interface Sample {
  inner: THREE.Vector3;
  outer: THREE.Vector3;
  age: number;
  starts: boolean;
}

/**
 * A ribbon of light swept by a blade: each frame it's left, the blade's place between `inner` and `outer` is kept, and
 * the ribbon joins them on a smooth curve, newest to oldest, each fading out over `seconds` of age. Across it, its light is brightest at
 * the blade's tip and falls away towards its inner edge as the share of the way out to the power `falloff`, so a
 * steeper falloff leaves a thin bright edge with what's behind it showing through. One mesh, made up front, its
 * vertices rewritten in place each frame.
 */
export class BladeTrail {
  private readonly samples: Sample[] = Array.from({ length: SAMPLES }, () => ({
    inner: new THREE.Vector3(), outer: new THREE.Vector3(), age: Infinity, starts: false,
  }));
  private newest = -1;
  /** Whether the next place left starts a new sweep. */
  private breaking = true;
  /** Seconds since the newest sample's place in the ribbon was taken, however often it's been moved on since. */
  private sinceKept = Infinity;
  /** The least time between two kept samples. */
  private readonly apart: number;
  /** The samples still showing, newest first, gathered afresh each frame. */
  private readonly live: Sample[] = [];
  private readonly positions = new Float32Array(POINTS * ROWS * 3);
  private readonly colours = new Float32Array(POINTS * ROWS * 3);
  private readonly shares: number[];
  private readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly colour = new THREE.Color();
  private readonly at = new THREE.Vector3();
  private readonly inner = new THREE.Vector3();
  private readonly outer = new THREE.Vector3();

  constructor(world: { add(object: THREE.Object3D): void }, private readonly seconds: number, falloff: number) {
    this.apart = seconds / (SAMPLES - 1);
    this.shares = Array.from({ length: ROWS }, (_, row) => (row / (ROWS - 1)) ** falloff);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('color', new THREE.BufferAttribute(this.colours, 3).setUsage(THREE.DynamicDrawUsage));
    const indices: number[] = [];
    for (let k = 0; k < POINTS - 1; k++) {
      for (let row = 0; row < ROWS - 1; row++) {
        const a = k * ROWS + row;
        const b = a + ROWS;
        indices.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
    geometry.setIndex(indices);
    const material = new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    world.add(this.mesh);
  }

  /**
   * Keeps the blade's place this frame, from `inner` to `outer`: as a new sample, or, sooner than `apart` after the
   * last was kept, in place of the newest.
   */
  leave(inner: ArmPoint, outer: ArmPoint): void {
    if (this.newest < 0 || this.breaking || this.sinceKept >= this.apart) {
      this.newest = (this.newest + 1) % SAMPLES;
      this.sinceKept = 0;
    }
    const sample = this.samples[this.newest]!;
    sample.inner.set(inner.x, inner.h, inner.y);
    sample.outer.set(outer.x, outer.h, outer.y);
    sample.age = 0;
    sample.starts = this.breaking;
    this.breaking = false;
  }

  /** Starts a new sweep with the next place left, joined to nothing before it, while the last one fades. */
  break(): void {
    this.breaking = true;
  }

  /** Ages the ribbon by a frame and draws it in `colour` at `brightness`, brightest at the blade's tip. */
  update(frameSeconds: number, colour: number, brightness: number): void {
    const live = this.live;
    live.length = 0;
    for (let k = 0; k < SAMPLES && this.newest >= 0; k++) {
      const sample = this.samples[(this.newest - k + SAMPLES) % SAMPLES]!;
      if (sample.age >= this.seconds) break;
      live.push(sample);
    }
    let drawn = 0;
    let first = 0;
    // Newest first, so each sweep runs back to the sample it started at.
    for (let last = 0; last < live.length; last++) {
      if (!live[last]!.starts && last < live.length - 1) continue;
      if (drawn > 0) drawn = this.writeBreak(drawn, live[first]!);
      drawn = this.writeSweep(drawn, first, last, colour, brightness);
      first = last + 1;
    }
    for (const sample of this.samples) sample.age += frameSeconds;
    this.sinceKept += frameSeconds;
    this.mesh.visible = drawn > 1;
    if (!this.mesh.visible) return;
    const { geometry } = this.mesh;
    geometry.setDrawRange(0, (drawn - 1) * (ROWS - 1) * 6);
    geometry.attributes.position!.needsUpdate = true;
    geometry.attributes.color!.needsUpdate = true;
  }

  hide(): void {
    for (const sample of this.samples) sample.age = Infinity;
    this.sinceKept = Infinity;
    this.breaking = true;
    this.mesh.visible = false;
  }

  /** Writes one sweep, the live samples `first` to `last`, from point `drawn` on; the point after it. */
  private writeSweep(drawn: number, first: number, last: number, colour: number, brightness: number): number {
    const live = this.live;
    for (let i = first; i <= last; i++) {
      const steps = i === last ? 1 : STEPS;
      const p0 = live[Math.max(i - 1, first)]!;
      const p1 = live[i]!;
      const p2 = live[Math.min(i + 1, last)]!;
      const p3 = live[Math.min(i + 2, last)]!;
      for (let step = 0; step < steps; step++) {
        const t = step / STEPS;
        curve(this.inner, p0.inner, p1.inner, p2.inner, p3.inner, t);
        curve(this.outer, p0.outer, p1.outer, p2.outer, p3.outer, t);
        const age = p1.age + (p2.age - p1.age) * t;
        const fade = Math.max(0, 1 - age / this.seconds);
        const shade = this.colour.set(colour).multiplyScalar(brightness * fade * fade);
        this.writePoint(drawn, shade);
        drawn += 1;
      }
    }
    return drawn;
  }

  /**
   * Two unlit points from point `drawn` on, where the sweep before ends and where `next` starts, so the strip joins
   * them with nothing drawn: additive light from an unlit edge adds nothing. The point after them.
   */
  private writeBreak(drawn: number, next: Sample): number {
    const unlit = this.colour.setRGB(0, 0, 0);
    const end = (drawn - 1) * ROWS * 3;
    this.inner.fromArray(this.positions, end);
    this.outer.fromArray(this.positions, end + (ROWS - 1) * 3);
    this.writePoint(drawn, unlit);
    this.inner.copy(next.inner);
    this.outer.copy(next.outer);
    this.writePoint(drawn + 1, unlit);
    return drawn + 2;
  }

  /** Writes point `point` of the ribbon, across it from `inner` to `outer`, in `shade` falling away inwards. */
  private writePoint(point: number, shade: THREE.Color): void {
    for (let row = 0; row < ROWS; row++) {
      this.at.lerpVectors(this.inner, this.outer, row / (ROWS - 1));
      this.write(point * ROWS + row, this.at, shade, this.shares[row]!);
    }
  }

  private write(vertex: number, at: THREE.Vector3, shade: THREE.Color, share: number): void {
    const i = vertex * 3;
    this.positions[i] = at.x;
    this.positions[i + 1] = at.y;
    this.positions[i + 2] = at.z;
    this.colours[i] = shade.r * share;
    this.colours[i + 1] = shade.g * share;
    this.colours[i + 2] = shade.b * share;
  }
}

/** The point `t` of the way from `p1` to `p2` on a Catmull-Rom curve through `p0` to `p3`, written into `out`. */
function curve(out: THREE.Vector3, p0: THREE.Vector3, p1: THREE.Vector3, p2: THREE.Vector3, p3: THREE.Vector3, t: number): void {
  const t2 = t * t;
  const t3 = t2 * t;
  const a = -0.5 * t3 + t2 - 0.5 * t;
  const b = 1.5 * t3 - 2.5 * t2 + 1;
  const c = -1.5 * t3 + 2 * t2 + 0.5 * t;
  const d = 0.5 * t3 - 0.5 * t2;
  out.set(
    a * p0.x + b * p1.x + c * p2.x + d * p3.x,
    a * p0.y + b * p1.y + c * p2.y + d * p3.y,
    a * p0.z + b * p1.z + c * p2.z + d * p3.z,
  );
}
