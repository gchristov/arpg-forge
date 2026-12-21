import * as THREE from 'three';

/** At most this many machines aim at U-7 at once. */
export const POOL = 8;

/**
 * How an aiming line looks: as wide as `radius[0]` and as bright as `strength[0]` as a wind-up starts, narrowing to
 * `radius[1]` and brightening to `strength[1]` as it completes; then, as the shot leaves, a flash `flash.radius` wide
 * and `flash.strength` bright fades over `flash.seconds`.
 */
export interface AimLineLook {
  colour: number;
  radius: [number, number];
  strength: [number, number];
  flash: { radius: number; strength: number; seconds: number };
}

/** One aiming line this frame: from the eye at (`fromX`, `fromHeight`, `fromY`) to (`x`, `height`, `y`). */
export interface AimView {
  fromX: number;
  fromY: number;
  fromHeight: number;
  x: number;
  y: number;
  height: number;
  radius: number;
  strength: number;
}

/**
 * How far into a wind-up's telegraph `progress` (0 to 1) is, eased so the line gathers slowly at first and tightens
 * fast towards the shot, the way a lock-on reads.
 */
const tightening = (progress: number): number => Math.min(1, Math.max(0, progress)) ** 2;

/** How bright an aiming line is at `progress` through its wind-up. */
export function aimStrength(look: AimLineLook, progress: number): number {
  return look.strength[0] + (look.strength[1] - look.strength[0]) * tightening(progress);
}

/** How wide an aiming line is at `progress` through its wind-up. */
export function aimRadius(look: AimLineLook, progress: number): number {
  return look.radius[0] + (look.radius[1] - look.radius[0]) * tightening(progress);
}

/** How bright the flash of a shot leaving is, `left` seconds before it's gone. */
export function flashStrength(look: AimLineLook, left: number): number {
  return look.flash.strength * Math.max(0, Math.min(1, left / look.flash.seconds));
}

/** Thin lines of light from a machine's eye to what it aims at, softer at their edges; drawn from a pool made up front. */
export class AimLines {
  private readonly lines: THREE.Mesh<THREE.CylinderGeometry, THREE.ShaderMaterial>[] = [];
  private readonly target = new THREE.Vector3();

  constructor(scene: { add(object: THREE.Object3D): void }, colour: number) {
    // Open at both ends, one end at the origin and the other one tile along z, so it can be aimed with lookAt.
    const geometry = new THREE.CylinderGeometry(1, 1, 1, 8, 1, true).translate(0, -0.5, 0).rotateX(-Math.PI / 2);
    for (let i = 0; i < POOL; i++) {
      const line = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        uniforms: { strength: { value: 0 }, colour: { value: new THREE.Color(colour) } },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }));
      line.visible = false;
      scene.add(line);
      this.lines.push(line);
    }
  }

  /** Shows the first `count` of `aims`, and hides the rest of the pool. */
  show(aims: readonly AimView[], count: number): void {
    for (let i = 0; i < POOL; i++) {
      const line = this.lines[i]!;
      const a = i < count ? aims[i] : undefined;
      line.visible = Boolean(a);
      if (!a) continue;
      line.position.set(a.fromX, a.fromHeight, a.fromY);
      this.target.set(a.x, a.height, a.y);
      line.lookAt(this.target);
      line.scale.set(a.radius, a.radius, line.position.distanceTo(this.target));
      line.material.uniforms.strength!.value = a.strength;
    }
  }
}

const VERTEX = /* glsl */ `
varying float along;
varying float facing;
void main() {
  along = position.z;
  // The camera looks straight down its own z, so how squarely the surface faces it is the normal's z in view space.
  facing = abs(normalize(normalMatrix * normal).z);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

// Faces seen edge-on fade out, so the line has a bright core and soft edges; it thins out a little towards its end.
const FRAGMENT = /* glsl */ `
uniform float strength;
uniform vec3 colour;
varying float along;
varying float facing;
void main() {
  float glow = pow(facing, 1.2) * mix(1.0, 0.55, along);
  gl_FragColor = vec4(colour, glow * strength);
}
`;
