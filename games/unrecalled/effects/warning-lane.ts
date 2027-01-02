import * as THREE from 'three';
import { GROUND_MARK_ORDER } from '../../../engine/render/effects';
import type { MarkLook } from './leap-mark';

/** The lanes lie this far above the ground, over its marks and under the dust. */
const HEIGHT = 0.03;
/** The pulse dims the lane by at most this share. */
const PULSE_DEPTH = 0.35;

/**
 * Where something will sweep along the floor, such as a charge: a straight lane as wide as what it will hit, its
 * edges pulsing, and a fill running out from its start to its end as the moment comes; in the family of the warning
 * mark (`leap-mark.ts`), with the same look. One lane; a game keeps as many as it needs.
 */
export class WarningLane {
  private readonly lane = new THREE.Group();
  private readonly faint: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly fill: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly edges: ReadonlyArray<THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>>;

  /** `world` is what it's drawn in, such as the game's renderer. */
  constructor(world: { add(object: THREE.Object3D): void }, private readonly look: MarkLook) {
    // Each a tile square, lying on the floor from its start along +z, sized and placed for each lane.
    const geometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5);
    const piece = () => {
      const mesh = new THREE.Mesh(
        geometry,
        new THREE.MeshBasicMaterial({ color: look.colour, transparent: true, depthWrite: false, side: THREE.DoubleSide }),
      );
      mesh.renderOrder = GROUND_MARK_ORDER;
      this.lane.add(mesh);
      return mesh;
    };
    this.faint = piece();
    this.fill = piece();
    // Its two long sides and its far end.
    this.edges = [piece(), piece(), piece()];
    this.lane.visible = false;
    world.add(this.lane);
  }

  /**
   * Shows the lane from (`fromX`, `fromY`) to (`toX`, `toY`), `halfWidth` either side of that line, `progress` of the
   * way to the moment it marks (0 to 1), its fill running that far along, `seconds` after it first showed, for its
   * pulse.
   */
  show(fromX: number, fromY: number, toX: number, toY: number, halfWidth: number, progress: number, seconds: number): void {
    const { look, lane } = this;
    const length = Math.max(1e-3, Math.hypot(toX - fromX, toY - fromY));
    lane.position.set(fromX, HEIGHT, fromY);
    lane.rotation.y = Math.atan2(toX - fromX, toY - fromY);
    const width = halfWidth * 2;
    const edge = Math.max(1e-3, width * look.edgeWidth);
    const fill = Math.min(1, Math.max(0, progress));
    const pulse = 1 - PULSE_DEPTH * (0.5 + 0.5 * Math.cos(seconds * look.pulseRate * Math.PI * 2));
    this.faint.scale.set(width, 1, length);
    this.faint.material.opacity = look.fillOpacity * 0.35;
    this.fill.scale.set(width, 1, Math.max(1e-3, length * fill));
    this.fill.material.opacity = look.fillOpacity * (0.5 + 0.5 * fill);
    const [left, right, end] = this.edges;
    left!.scale.set(edge, 1, length);
    left!.position.set(halfWidth - edge / 2, 0, 0);
    right!.scale.set(edge, 1, length);
    right!.position.set(-halfWidth + edge / 2, 0, 0);
    end!.scale.set(width, 1, edge);
    end!.position.set(0, 0, length - edge);
    for (const mesh of this.edges) mesh.material.opacity = look.edgeOpacity * pulse;
    lane.visible = true;
  }

  hide(): void {
    this.lane.visible = false;
  }
}
