import * as THREE from 'three';

/**
 * How plating lying on the floor looks: the same shell U-7 wears (`plating-shell.ts`), standing upright, `height` tiles
 * tall, in its plated metal (`colour`, `metalness`, `roughness`), with a faint `glow` of its part's colour on it so it
 * reads as an item to pick up.
 */
export interface FloorPlatingLook {
  height: number;
  colour: number;
  metalness: number;
  roughness: number;
  glow: number;
}

/**
 * Pieces of plating lying on the floor, `count` at most, each the shell's shape as it rests on U-7, drawn once the
 * shape is in (`setShape`).
 */
export class FloorPlatings {
  private readonly pieces: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[] = [];
  /** How tall the shape is, in its own units. */
  private shapeHeight = 1;

  constructor(private readonly world: { add(object: THREE.Object3D): void }, private readonly count: number) {}

  /** The shell's shape, centred on its middle, from which each piece is drawn. */
  setShape(shape: THREE.BufferGeometry): void {
    shape.computeBoundingBox();
    this.shapeHeight = shape.boundingBox!.max.y - shape.boundingBox!.min.y || 1;
    for (let k = 0; k < this.count; k++) {
      const piece = new THREE.Mesh(shape, new THREE.MeshStandardMaterial());
      piece.visible = false;
      this.pieces.push(piece);
      this.world.add(piece);
    }
  }

  /**
   * Shows piece `k` with its foot `height` tiles over (`x`, `y`), turned `turn` radians round, faded in by `shown`
   * (1 to 0), glowing faintly in `colour`.
   */
  show(k: number, x: number, y: number, height: number, turn: number, shown: number, colour: number, look: FloorPlatingLook): void {
    const piece = this.pieces[k];
    if (!piece) return;
    piece.scale.setScalar(look.height / this.shapeHeight);
    piece.position.set(x, height + look.height / 2, y);
    piece.rotation.y = turn;
    piece.visible = shown > 0;
    const { material } = piece;
    material.color.set(look.colour);
    material.metalness = look.metalness;
    material.roughness = look.roughness;
    material.emissive.set(colour);
    material.emissiveIntensity = look.glow;
    material.transparent = shown < 1;
    material.opacity = shown;
  }

  /** Shows every piece, or hides them, so their shader compiles with a level's; the next frame puts them right. */
  setAllVisible(visible: boolean): void {
    for (const piece of this.pieces) piece.visible = visible;
  }

  /** Hides every piece from `k` on. */
  hideFrom(k: number): void {
    for (let i = k; i < this.pieces.length; i++) this.pieces[i]!.visible = false;
  }
}
