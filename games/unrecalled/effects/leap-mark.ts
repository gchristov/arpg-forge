import * as THREE from 'three';
import { GROUND_MARK_ORDER } from '../../../engine/render/effects';

/**
 * How a warning mark on the floor looks: its colour, how strongly its edge and its fill show, how thick its edge is as
 * a share of how far across it is, and how fast it pulses, in times a second.
 */
export interface MarkLook {
  colour: number;
  edgeOpacity: number;
  fillOpacity: number;
  edgeWidth: number;
  pulseRate: number;
}

/** The marks lie this far above the ground, over its marks and under the dust. */
const HEIGHT = 0.03;
const SEGMENTS = 64;
/** The pulse dims the mark by at most this share. */
const PULSE_DEPTH = 0.35;

/**
 * Where something will come down on the floor: a ring as big as what it will hit, pulsing, and a fill spreading out
 * from its middle to its edge as the moment comes. One mark; a game keeps as many as it needs.
 */
export class WarningMark {
  private readonly edge: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  private readonly fill: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
  private readonly faint: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;

  /** `world` is what it's drawn in, such as the game's renderer. */
  constructor(world: { add(object: THREE.Object3D): void }, private readonly look: MarkLook) {
    const material = () => new THREE.MeshBasicMaterial({
      color: look.colour, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    });
    // Each 1 tile in radius, scaled to each size, so the edge's thickness is a share of it.
    this.edge = new THREE.Mesh(new THREE.RingGeometry(1 - look.edgeWidth, 1, SEGMENTS).rotateX(-Math.PI / 2), material());
    this.fill = new THREE.Mesh(new THREE.CircleGeometry(1, SEGMENTS).rotateX(-Math.PI / 2), material());
    this.faint = new THREE.Mesh(new THREE.CircleGeometry(1, SEGMENTS).rotateX(-Math.PI / 2), material());
    for (const mesh of [this.faint, this.fill, this.edge]) {
      mesh.visible = false;
      mesh.renderOrder = GROUND_MARK_ORDER;
      world.add(mesh);
    }
  }

  /**
   * Shows the mark `radius` tiles round (`x`, `y`), `progress` of the way to the moment it marks (0 to 1), its fill
   * spreading that far out, `seconds` after it first showed, for its pulse.
   */
  show(x: number, y: number, radius: number, progress: number, seconds: number): void {
    const { look } = this;
    const pulse = 1 - PULSE_DEPTH * (0.5 + 0.5 * Math.cos(seconds * look.pulseRate * Math.PI * 2));
    const fill = Math.min(1, Math.max(0, progress));
    this.edge.material.opacity = look.edgeOpacity * pulse;
    this.faint.material.opacity = look.fillOpacity * 0.35;
    this.fill.material.opacity = look.fillOpacity * (0.5 + 0.5 * fill);
    for (const [mesh, size] of [[this.edge, radius], [this.faint, radius], [this.fill, radius * fill]] as const) {
      mesh.position.set(x, HEIGHT, y);
      mesh.scale.setScalar(Math.max(1e-3, size));
      mesh.visible = size > 0;
    }
  }

  hide(): void {
    for (const mesh of [this.edge, this.fill, this.faint]) mesh.visible = false;
  }
}
