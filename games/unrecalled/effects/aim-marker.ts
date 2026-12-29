import * as THREE from 'three';

/** How an aimed power shows where it will land: its colour, and how strongly its reach and its landing ring show. */
export interface AimLook {
  colour: number;
  reachOpacity: number;
  landingOpacity: number;
  /** How thick each ring is, as a share of how far across it is. */
  reachWidth: number;
  landingWidth: number;
}

/** The rings lie this far above the ground, over its marks. */
const HEIGHT = 0.05;
const SEGMENTS = 64;

/**
 * Where an aimed power will land while the player aims it: a faint ring round U-7 as far as it reaches, and a brighter
 * ring the size of what it will hit where it will land, over a faint fill.
 */
export class AimMarker {
  private readonly reach: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  private readonly landing: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  private readonly fill: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;

  /** `world` is what it's drawn in, such as the game's renderer. */
  constructor(world: { add(object: THREE.Object3D): void }, look: AimLook) {
    const material = (opacity: number) => new THREE.MeshBasicMaterial({
      color: look.colour, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide,
    });
    // Rings 1 tile in radius, scaled to each size, so each one's thickness is a share of it.
    this.reach = new THREE.Mesh(new THREE.RingGeometry(1 - look.reachWidth, 1, SEGMENTS).rotateX(-Math.PI / 2), material(look.reachOpacity));
    this.landing = new THREE.Mesh(new THREE.RingGeometry(1 - look.landingWidth, 1, SEGMENTS).rotateX(-Math.PI / 2), material(look.landingOpacity));
    this.fill = new THREE.Mesh(new THREE.CircleGeometry(1, SEGMENTS).rotateX(-Math.PI / 2), material(look.landingOpacity * 0.1));
    for (const mesh of [this.reach, this.landing, this.fill]) {
      mesh.visible = false;
      mesh.renderOrder = 2;
      world.add(mesh);
    }
  }

  /** Shows the reach `reach` tiles round (`fromX`, `fromY`), and a landing `radius` tiles round (`x`, `y`). */
  show(fromX: number, fromY: number, reach: number, x: number, y: number, radius: number): void {
    this.reach.position.set(fromX, HEIGHT, fromY);
    this.reach.scale.setScalar(reach);
    this.landing.position.set(x, HEIGHT, y);
    this.landing.scale.setScalar(radius);
    this.fill.position.set(x, HEIGHT, y);
    this.fill.scale.setScalar(radius);
    for (const mesh of [this.reach, this.landing, this.fill]) mesh.visible = true;
  }

  hide(): void {
    for (const mesh of [this.reach, this.landing, this.fill]) mesh.visible = false;
  }
}
