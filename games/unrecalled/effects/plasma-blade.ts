import * as THREE from 'three';
import type { ArmPoint } from './fist-glow';

/** The glow is drawn on this many planes crossed round the blade, so it looks round from any side. */
const GLOW_PLANES = 3;
/** The core tapers to this share of its width at the tip. */
const TIP_TAPER = 0.35;

let texture: THREE.Texture | null = null;

/**
 * A blade of light from `base` to `tip`: a thin bright core, white-hot, and a soft glow round it in its colour, adding
 * their light to what's behind them and left out of tone mapping so they can burn bright. Made once and moved each
 * frame, with nothing made as it moves.
 */
export class PlasmaBlade {
  private readonly blade = new THREE.Group();
  private readonly core: THREE.Mesh<THREE.CylinderGeometry, THREE.MeshBasicMaterial>;
  private readonly glow: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly way = new THREE.Vector3();
  private readonly tint = new THREE.Color();

  constructor(world: { add(object: THREE.Object3D): void }) {
    const additive = { transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending } as const;
    // A unit blade along +y from its base, scaled to its length and width each frame.
    const core = new THREE.CylinderGeometry(0.5 * TIP_TAPER, 0.5, 1, 6, 1, true).translate(0, 0.5, 0);
    this.core = new THREE.Mesh(core, new THREE.MeshBasicMaterial({ ...additive }));
    texture ??= glowTexture();
    this.glow = new THREE.Mesh(crossedPlanes(), new THREE.MeshBasicMaterial({ ...additive, map: texture, side: THREE.DoubleSide }));
    for (const mesh of [this.core, this.glow]) mesh.frustumCulled = false;
    this.blade.add(this.glow, this.core);
    this.blade.visible = false;
    world.add(this.blade);
  }

  /**
   * Shows the blade from `base` to `tip`, its core `width` tiles across and its glow `glowWidth`, in `colour` at
   * `brightness`, the core `white` of the way from it to white.
   */
  show(base: ArmPoint, tip: ArmPoint, width: number, glowWidth: number, colour: number, white: number, brightness: number): void {
    const way = this.way.set(tip.x - base.x, tip.h - base.h, tip.y - base.y);
    const length = way.length();
    if (length < 1e-4 || brightness <= 0) return this.hide();
    const { blade } = this;
    blade.position.set(base.x, base.h, base.y);
    blade.quaternion.setFromUnitVectors(UP, way.divideScalar(length));
    this.core.scale.set(width, length, width);
    // The glow reaches a little past the core's tip and behind its base.
    this.glow.scale.set(glowWidth, length * 1.15, glowWidth);
    this.glow.position.y = -length * 0.05;
    this.core.material.color.copy(this.tint.set(colour).lerp(WHITE, white).multiplyScalar(brightness));
    this.glow.material.color.copy(this.tint.set(colour).multiplyScalar(brightness));
    blade.visible = true;
  }

  hide(): void {
    this.blade.visible = false;
  }
}

const UP = new THREE.Vector3(0, 1, 0);
const WHITE = new THREE.Color(0xffffff);

/** Planes a unit wide and long along +y from its base, crossed round the y axis. */
function crossedPlanes(): THREE.BufferGeometry {
  const planes: THREE.BufferGeometry[] = [];
  for (let k = 0; k < GLOW_PLANES; k++) {
    planes.push(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0).rotateY((k * Math.PI) / GLOW_PLANES));
  }
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (const plane of planes) {
    const start = positions.length / 3;
    positions.push(...plane.attributes.position!.array);
    uvs.push(...plane.attributes.uv!.array);
    for (const i of plane.index!.array) indices.push(start + i);
  }
  const crossed = new THREE.BufferGeometry();
  crossed.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  crossed.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  crossed.setIndex(indices);
  return crossed;
}

/** Bright down its middle and fading to nothing at its sides and towards its two ends. */
function glowTexture(): THREE.Texture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d')!;
  const across = g.createLinearGradient(0, 0, size, 0);
  across.addColorStop(0, 'rgba(255,255,255,0)');
  across.addColorStop(0.35, 'rgba(255,255,255,0.35)');
  across.addColorStop(0.5, 'rgba(255,255,255,1)');
  across.addColorStop(0.65, 'rgba(255,255,255,0.35)');
  across.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = across;
  g.fillRect(0, 0, size, size);
  g.globalCompositeOperation = 'destination-in';
  const along = g.createLinearGradient(0, 0, 0, size);
  along.addColorStop(0, 'rgba(255,255,255,0)');
  along.addColorStop(0.15, 'rgba(255,255,255,1)');
  along.addColorStop(0.9, 'rgba(255,255,255,1)');
  along.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = along;
  g.fillRect(0, 0, size, size);
  const made = new THREE.CanvasTexture(canvas);
  made.colorSpace = THREE.SRGBColorSpace;
  return made;
}
