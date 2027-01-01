import * as THREE from 'three';

/** A point in the world: across the floor (`x`, `y`) and its height (`h`), in tiles. */
export interface BeamPoint {
  x: number;
  y: number;
  h: number;
}

/**
 * Where a scan's line is across what it looks over at `progress`, from 0 to 1: from -1, one side, sweeping across to
 * the other and back, each pass narrower, settling at 0, its middle, once `settle` of the scan has gone, and held there.
 */
export function scanSweep(progress: number, settle: number): number {
  const u = settle > 0 ? Math.min(1, Math.max(0, progress / settle)) : 1;
  return -(1 - u) * Math.cos(3 * Math.PI * u);
}

/** How bright a scan is at `progress`, from 0 to 1: rising over its first `fadeIn` of it, then full to its end. */
export function scanStrength(progress: number, fadeIn: number): number {
  return fadeIn > 0 ? Math.min(1, Math.max(0, progress / fadeIn)) : 1;
}

/**
 * A scan's beams: from each eye a thin flat fan of light spreading to an upright line across what it looks over,
 * faint along the fan and bright along the line. One small mesh, its points moved each frame, adding its light to
 * what's behind it; no real light.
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
    // Each fan: the eye, then the line's foot and top.
    geometry.setAttribute('along', new THREE.BufferAttribute(new Float32Array(Array.from({ length: eyes }, () => [0, 1, 1]).flat()), 1));
    this.mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: { colour: { value: new THREE.Color() }, strength: { value: 0 }, line: { value: 0 }, fan: { value: 0 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      toneMapped: false,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    world.add(this.mesh);
  }

  /**
   * Casts a fan from each of `eyes` to the upright line from `foot` to `top`, `strength` 0 to 1, its line's brightness
   * `line` and the fan's `fan` at full strength.
   */
  show(eyes: readonly BeamPoint[], foot: BeamPoint, top: BeamPoint, colour: number, strength: number, line: number, fan: number): void {
    const p = this.points;
    eyes.forEach((eye, i) => {
      p.setXYZ(i * 3, eye.x, eye.h, eye.y);
      p.setXYZ(i * 3 + 1, foot.x, foot.h, foot.y);
      p.setXYZ(i * 3 + 2, top.x, top.h, top.y);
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
