import * as THREE from 'three';

/** A point in the world: across the floor (`x`, `y`) and its height (`h`), in tiles. */
export interface BeamPoint {
  x: number;
  y: number;
  h: number;
}

/**
 * How far down what it looks over a scan's line is at `progress`, from 0 to 1: from 0 at the top, easing down to 1 at
 * the bottom once `sweep` of the scan has gone; after that the scan has read it all and its beams close in on it.
 */
export function scanDown(progress: number, sweep: number): number {
  const u = sweep > 0 ? Math.min(1, Math.max(0, progress / sweep)) : 1;
  return u * u * (3 - 2 * u);
}

/** How wide a scan's line still is at `progress`, from 1 while it sweeps down to 0 once it has closed in by the end. */
export function scanWidth(progress: number, sweep: number): number {
  if (progress <= sweep || sweep >= 1) return 1;
  return Math.max(0, 1 - (progress - sweep) / (1 - sweep));
}

/** How bright a scan is at `progress`, from 0 to 1: rising over its first `fadeIn` of it, then full to its end. */
export function scanStrength(progress: number, fadeIn: number): number {
  return fadeIn > 0 ? Math.min(1, Math.max(0, progress / fadeIn)) : 1;
}

/**
 * A scan's beams: from each eye a thin flat fan of light spreading to a line across what it looks over, faint along
 * the fan and bright along the line, drawn over what it passes through rather than hidden by it. One small mesh, its
 * points moved each frame, adding its light to what's behind it; no real light.
 */
export class ScanBeam {
  private readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly points: THREE.BufferAttribute;

  /** `world` is what it's drawn in, such as the game's renderer; `eyes` how many eyes it's cast from. */
  constructor(world: { add(object: THREE.Object3D): void }, eyes: number) {
    const geometry = new THREE.BufferGeometry();
    this.points = new THREE.BufferAttribute(new Float32Array(eyes * 9), 3);
    this.points.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('position', this.points);
    // Each fan: the eye, then the line's two ends.
    geometry.setAttribute('along', new THREE.BufferAttribute(new Float32Array(Array.from({ length: eyes }, () => [0, 1, 1]).flat()), 1));
    this.mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: { colour: { value: new THREE.Color() }, strength: { value: 0 }, line: { value: 0 }, fan: { value: 0 } },
      transparent: true,
      depthWrite: false,
      // Through what it scans, so its line reads across the body it's reading.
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
   * Casts a fan from each of `eyes` to the line from `from` to `to`, `strength` 0 to 1, its line's brightness `line`
   * and the fan's `fan` at full strength.
   */
  show(eyes: readonly BeamPoint[], from: BeamPoint, to: BeamPoint, colour: number, strength: number, line: number, fan: number): void {
    const p = this.points;
    eyes.forEach((eye, i) => {
      p.setXYZ(i * 3, eye.x, eye.h, eye.y);
      p.setXYZ(i * 3 + 1, from.x, from.h, from.y);
      p.setXYZ(i * 3 + 2, to.x, to.h, to.y);
    });
    p.needsUpdate = true;
    const { uniforms } = this.mesh.material;
    uniforms.colour!.value.set(colour);
    uniforms.strength!.value = strength;
    uniforms.line!.value = line;
    uniforms.fan!.value = fan;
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

// Faint at the eye, fainter on its way, and a bright band along the line where it lands.
const FRAGMENT = /* glsl */ `
uniform vec3 colour;
uniform float strength;
uniform float line;
uniform float fan;
varying float vAlong;
void main() {
  float band = smoothstep(0.975, 1.0, vAlong);
  float glow = fan * mix(1.0, 0.25, vAlong) + line * band;
  gl_FragColor = vec4(colour * glow * strength, 1.0);
}
`;
