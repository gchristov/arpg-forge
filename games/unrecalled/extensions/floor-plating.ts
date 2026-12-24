import * as THREE from 'three';
import { CoatedMaterials, coatUniforms, setRestingPoints, type ArmourCoatLook } from './armour-coat';

/**
 * How plating lying on the floor looks: a plate of armour standing upright, `height` tiles tall, in the coat U-7 wears
 * (`coat`), faceted, with a faint `glow` of its part's colour on it so it reads as an item to pick up.
 */
export interface FloorPlatingLook {
  height: number;
  glow: number;
  coat: ArmourCoatLook;
}

/** How thick the plate is and how far its edges are bevelled, against its height. */
const THICKNESS = 0.14;
const BEVEL = 0.07;

/**
 * Pieces of plating lying on the floor, `count` at most, each a plate of armour shaped like a breastplate, broad at the
 * shoulders and narrowing to a point, its bevelled edges drawn faceted.
 */
export class FloorPlatings {
  private readonly pieces: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[] = [];
  private readonly coated = new CoatedMaterials();

  constructor(world: { add(object: THREE.Object3D): void }, count: number, look: FloorPlatingLook) {
    const shape = plateShape();
    const uniforms = coatUniforms(look.coat, new THREE.Box3().setFromBufferAttribute(shape.getAttribute('position') as THREE.BufferAttribute));
    uniforms.coatArmour.value = 1;
    for (let k = 0; k < count; k++) {
      // Always drawn as see-through, so fading it out doesn't change its shader mid-play; it still writes depth, so a
      // whole piece hides what's behind it.
      const material = new THREE.MeshStandardMaterial({ flatShading: true, transparent: true });
      const piece = new THREE.Mesh(shape, material);
      setRestingPoints(piece, () => Float32Array.from(shape.getAttribute('position').array));
      this.coated.add(material, uniforms);
      piece.visible = false;
      this.pieces.push(piece);
      world.add(piece);
    }
  }

  /**
   * Shows piece `k` with its foot `height` tiles over (`x`, `y`), turned `turn` radians round, faded in by `shown`
   * (1 to 0), glowing faintly in `colour`.
   */
  show(k: number, x: number, y: number, height: number, turn: number, shown: number, colour: number, look: FloorPlatingLook): void {
    const piece = this.pieces[k];
    if (!piece) return;
    this.coated.keep();
    piece.scale.setScalar(look.height);
    piece.position.set(x, height + look.height / 2, y);
    piece.rotation.y = turn;
    piece.visible = shown > 0;
    const { material } = piece;
    material.emissive.set(colour);
    material.emissiveIntensity = look.glow;
    material.opacity = shown;
  }

  /** Shows every piece, or hides them, so their shader compiles with a level's; the next frame puts them right. */
  setAllVisible(visible: boolean): void {
    if (visible) this.coated.keep();
    for (const piece of this.pieces) piece.visible = visible;
  }

  /** Hides every piece from `k` on. */
  hideFrom(k: number): void {
    for (let i = k; i < this.pieces.length; i++) this.pieces[i]!.visible = false;
  }
}

/** A breastplate's outline, a unit tall, centred on its middle, as a solid plate with bevelled edges. */
function plateShape(): THREE.BufferGeometry {
  const outline = new THREE.Shape([
    [-0.42, 0.5], [-0.16, 0.44], [0, 0.36], [0.16, 0.44], [0.42, 0.5],
    [0.46, 0.18], [0.36, -0.2], [0, -0.5], [-0.36, -0.2], [-0.46, 0.18],
  ].map(([x, y]) => new THREE.Vector2(x, y)));
  const plate = new THREE.ExtrudeGeometry(outline, {
    depth: THICKNESS - BEVEL * 2, bevelEnabled: true, bevelThickness: BEVEL, bevelSize: BEVEL, bevelSegments: 1, curveSegments: 1,
  });
  plate.center();
  return plate;
}
