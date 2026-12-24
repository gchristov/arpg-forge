import * as THREE from 'three';
import { softGlow } from '../effects/soft-glow';
import { AFTER_GLASS } from './core-glow';
import { addTwin, partsIn } from './part-twins';
import { easedSpin, exhaustAfter, type ThrusterMotion } from './thruster-spin';

/**
 * How U-7's thrusters look, a pair of the kit's small ducted fans, for the look only; read each frame, so it can be
 * tuned live:
 *
 * - `tint`: multiplies the kit's plain white, into U-7's dark metal.
 * - `opening`: the inside of each fan's duct, the kit's `material`, glowing faintly in `colour` at `glow`, and up to
 *   `dashGlow` more while the exhaust burns.
 * - `flare`: a soft glow over each worn fan's opening while the exhaust burns, `size` fan widths across at `brightness`.
 * - `exhaust`: the light it throws on the floor through the light map, `back` tiles out of each worn fan the way it
 *   blows, `radius` round at `brightness`.
 * - `overPlating`: how far, in tiles, the worn pair stands further out of U-7's back while it wears plating, so its
 *   faces show over the shell.
 *
 * The blades turn and the exhaust burns by its `ThrusterMotion` (`thruster-spin.ts`).
 */
export interface ThrusterLook extends ThrusterMotion {
  tint: number;
  opening: { material: string; colour: number; glow: number; dashGlow: number };
  flare: { size: number; brightness: number };
  exhaust: { back: number; radius: number; brightness: number };
  overPlating: number;
}

/** The kit's fan is this wide in its own units, and its duct opens this far up its axis, the way it blows. */
const FAN_WIDTH = 1.68;
const FAN_FACE = 0.39;
/** The kit names each fan's spinning bone this; loading names the second of a pair `Propeller_1`. */
const PROPELLER = 'Propeller';
const AXIS = new THREE.Vector3(0, 1, 0);

/**
 * A pair of fans dressed: worn by U-7 or lying on the floor, each fan's blades and the flare over its duct; worn, where
 * it sits on its bone, and the way out of U-7's back from there, in the bone's units for a tile.
 */
interface Pair {
  model: THREE.Object3D;
  worn: boolean;
  rest: THREE.Vector3;
  out: THREE.Vector3;
  fans: Array<{ blades: THREE.Object3D; duct: THREE.Object3D; flare: THREE.Sprite }>;
  opening: THREE.MeshBasicMaterial;
  flare: THREE.SpriteMaterial;
}

type Glow = (x: number, y: number, radius: number, colour: number, intensity: number) => void;

/**
 * U-7's thrusters: `dressWorn` and `dressLying` add to a pair of fans, as it's put on U-7 or lies on the floor, its
 * tint and its glowing openings, and find its blades; `draw` each frame turns the blades of the pair worn slowly while
 * U-7 isn't dashing and fast while it is, easing between the two, and those on the floor slowly, while the exhaust
 * burns flares the worn pair's openings and throws its light on the floor behind them, and stands the worn pair out
 * over U-7's plating while it wears some.
 */
export function thrusterFans(look: ThrusterLook) {
  const pairs: Pair[] = [];
  let spin = look.idleSpin;
  let turn = 0;
  let idleTurn = 0;
  let exhaust = 0;
  const at = new THREE.Vector3();
  const way = new THREE.Vector3();
  const facing = new THREE.Quaternion();

  const dress = (worn: boolean) => (model: THREE.Object3D, keep: (material: THREE.Material) => void): void => {
    const tint = new THREE.Color(look.tint);
    model.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const material = o.material as THREE.MeshStandardMaterial;
      if (material.name !== look.opening.material) material.color?.multiply(tint);
    });
    const opening = new THREE.MeshBasicMaterial({
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    });
    keep(opening);
    // Drawn after U-7's glass, so the glow shows through it undimmed.
    for (const mesh of partsIn(model, look.opening.material)) addTwin(mesh, opening).renderOrder = AFTER_GLASS;
    const flare = softGlow(look.opening.colour);
    keep(flare);
    const boneScale = model.parent?.getWorldScale(new THREE.Vector3()).x || 1;
    const pair: Pair = {
      model, worn, rest: model.position.clone(), out: model.position.clone().normalize().divideScalar(boneScale), fans: [], opening, flare,
    };
    model.traverse((o) => {
      if (!o.name.startsWith(PROPELLER) || !o.parent) return;
      const sprite = new THREE.Sprite(flare);
      sprite.position.y = FAN_FACE;
      sprite.renderOrder = AFTER_GLASS;
      sprite.visible = false;
      pair.fans.push({ blades: o, duct: o.parent, flare: sprite });
    });
    for (const fan of pair.fans) fan.duct.add(fan.flare);
    pairs.push(pair);
  };

  const draw = (dashing: boolean, frameSeconds: number, glow: Glow, plated = false): void => {
    spin = easedSpin(spin, dashing, frameSeconds, look);
    exhaust = exhaustAfter(exhaust, dashing, frameSeconds, look);
    turn = (turn + spin * frameSeconds) % 1;
    idleTurn = (idleTurn + look.idleSpin * frameSeconds) % 1;
    const { opening, flare } = look;
    for (let k = pairs.length - 1; k >= 0; k--) {
      const pair = pairs[k]!;
      // A pair taken off U-7 or gone from the floor is never put back: a new one is dressed in its place.
      if (!inScene(pair.model)) {
        pairs.splice(k, 1);
        continue;
      }
      if (pair.worn) pair.model.position.copy(pair.rest).addScaledVector(pair.out, plated ? look.overPlating : 0);
      const burning = pair.worn ? exhaust : 0;
      pair.opening.color.set(opening.colour).multiplyScalar(opening.glow + opening.dashGlow * burning);
      pair.flare.color.set(opening.colour).multiplyScalar(flare.brightness * burning);
      for (const fan of pair.fans) {
        fan.blades.quaternion.setFromAxisAngle(AXIS, (pair.worn ? turn : idleTurn) * Math.PI * 2);
        fan.flare.visible = burning > 0;
        if (burning <= 0) continue;
        fan.flare.scale.setScalar(FAN_WIDTH * flare.size * burning);
        fan.duct.getWorldPosition(at);
        way.copy(AXIS).applyQuaternion(fan.duct.getWorldQuaternion(facing));
        const { back, radius, brightness } = look.exhaust;
        glow(at.x + way.x * back, at.z + way.z * back, radius, opening.colour, brightness * burning);
      }
    }
  };

  return { dressWorn: dress(true), dressLying: dress(false), draw };
}

/** Whether `object` is still in a scene, not taken off what wore it or removed with it. */
function inScene(object: THREE.Object3D): boolean {
  let o = object;
  while (o.parent) o = o.parent;
  return o instanceof THREE.Scene;
}
