import * as THREE from 'three';

/** A point in the world: across the floor (`x`, `y`) and its height (`h`), in tiles. */
export interface BeamPoint {
  x: number;
  y: number;
  h: number;
}

/**
 * How far down what it looks over a scan's beams cross it at `progress`, from 0 to 1: from 0 at the top, easing down
 * to 1 at the bottom once `sweep` of the scan has gone; after that the scan has read it all and its beams close in on it.
 */
export function scanDown(progress: number, sweep: number): number {
  const u = sweep > 0 ? Math.min(1, Math.max(0, progress / sweep)) : 1;
  return u * u * (3 - 2 * u);
}

/** How wide a scan's beams still are where they cross what it looks over at `progress`, from 1 while they sweep down to 0 once they have closed in by the end. */
export function scanWidth(progress: number, sweep: number): number {
  if (progress <= sweep || sweep >= 1) return 1;
  return Math.max(0, 1 - (progress - sweep) / (1 - sweep));
}

/** How bright a scan is at `progress`, from 0 to 1: rising over its first `fadeIn` of it, then full to its end. */
export function scanStrength(progress: number, fadeIn: number): number {
  return fadeIn > 0 ? Math.min(1, Math.max(0, progress / fadeIn)) : 1;
}

/**
 * Where a beam from `from` through `through` has got to once it has gone `reach` times as far, into `out`: on the same
 * line, past what it passes through.
 */
export function beyond(from: BeamPoint, through: BeamPoint, reach: number, out: BeamPoint): BeamPoint {
  out.x = from.x + (through.x - from.x) * reach;
  out.y = from.y + (through.y - from.y) * reach;
  out.h = from.h + (through.h - from.h) * reach;
  return out;
}

/**
 * A scan's beams: from each eye a thin flat fan of light spreading through a line across what it looks over and on
 * past it, brightest at the eye and fading smoothly to nothing along its length, so it has no edge where it ends, drawn
 * over what it passes through rather than hidden by it. One small mesh, its points moved each frame, adding its light
 * to what's behind it; no real light.
 */
export class ScanBeam {
  private readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly points: THREE.BufferAttribute;
  private readonly farFrom: BeamPoint = { x: 0, y: 0, h: 0 };
  private readonly farTo: BeamPoint = { x: 0, y: 0, h: 0 };

  /** `world` is what it's drawn in, such as the game's renderer; `eyes` how many eyes it's cast from. */
  constructor(world: { add(object: THREE.Object3D): void }, eyes: number) {
    const geometry = new THREE.BufferGeometry();
    this.points = new THREE.BufferAttribute(new Float32Array(eyes * 9), 3);
    this.points.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('position', this.points);
    // Each fan: the eye, then its far edge's two ends.
    geometry.setAttribute('along', new THREE.BufferAttribute(new Float32Array(Array.from({ length: eyes }, () => [0, 1, 1]).flat()), 1));
    this.mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: { colour: { value: new THREE.Color() }, strength: { value: 0 }, fade: { value: 1 } },
      transparent: true,
      depthWrite: false,
      // Through what it scans, so it reads across the body it's reading and on past it.
      depthTest: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      toneMapped: false,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    world.add(this.mesh);
  }

  /**
   * Casts a fan from each of `eyes` through the line from `from` to `to` and on until it has gone `reach` times as far,
   * `strength` bright at the eye and fading out along its length as the share of the way left to the power `fade`.
   */
  show(eyes: readonly BeamPoint[], from: BeamPoint, to: BeamPoint, reach: number, colour: number, strength: number, fade: number): void {
    const p = this.points;
    const { farFrom, farTo } = this;
    eyes.forEach((eye, i) => {
      beyond(eye, from, reach, farFrom);
      beyond(eye, to, reach, farTo);
      p.setXYZ(i * 3, eye.x, eye.h, eye.y);
      p.setXYZ(i * 3 + 1, farFrom.x, farFrom.h, farFrom.y);
      p.setXYZ(i * 3 + 2, farTo.x, farTo.h, farTo.y);
    });
    p.needsUpdate = true;
    const { uniforms } = this.mesh.material;
    uniforms.colour!.value.set(colour);
    uniforms.strength!.value = strength;
    uniforms.fade!.value = fade;
    this.mesh.visible = strength > 0;
  }

  hide(): void {
    this.mesh.visible = false;
  }
}

const VERTEX = /* glsl */ `
attribute float along;
varying float vAlong;
void main() {
  vAlong = along;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const FRAGMENT = /* glsl */ `
uniform vec3 colour;
uniform float strength;
uniform float fade;
varying float vAlong;
void main() {
  float glow = pow(max(0.0, 1.0 - vAlong), fade);
  gl_FragColor = vec4(colour * glow * strength, 1.0);
}
`;
