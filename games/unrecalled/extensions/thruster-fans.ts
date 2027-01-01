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
 *
 * The blades turn and the exhaust burns by its `ThrusterMotion` (`thruster-spin.ts`).
 */
export interface ThrusterLook extends ThrusterMotion {
  tint: number;
  opening: { material: string; colour: number; glow: number; dashGlow: number };
  flare: { size: number; brightness: number };
  exhaust: { back: number; radius: number; brightness: number };
}

/** The kit's fan is this wide in its own units, and its duct opens this far up its axis, the way it blows. */
const FAN_WIDTH = 1.68;
const FAN_FACE = 0.39;
/** The kit names each fan's spinning bone this; loading names the second of a pair `Propeller_1`. */
const PROPELLER = 'Propeller';
const AXIS = new THREE.Vector3(0, 1, 0);

/**
 * A pair of fans dressed: worn or lying on the floor, the colour its openings glow, each fan's blades and the flare
 * over its duct, how fast its blades turn and how strongly its exhaust burns, and its wearer's id, once found.
 */
interface Pair {
  model: THREE.Object3D;
  worn: boolean;
  colour: number;
  spin: number;
  turn: number;
  exhaust: number;
  wearer: string | null;
  fans: Array<{ blades: THREE.Object3D; duct: THREE.Object3D; flare: THREE.Sprite }>;
  opening: THREE.MeshBasicMaterial;
  flare: THREE.SpriteMaterial;
}

type Glow = (x: number, y: number, radius: number, colour: number, intensity: number) => void;

/**
 * The thrusters: `dressWorn` and `dressLying` add to a pair of fans, as it's put on U-7 or lies on the floor, its tint
 * and its openings glowing in the look's colour, and find its blades; `dressWornIn` dresses a pair worn by another, its
 * openings glowing in a colour of its own; `draw` each frame turns the blades of each pair worn slowly while its wearer
 * (the actor it's on, by id) isn't burning them and fast while it is, easing between the two, and those on the floor
 * slowly, and while a worn pair's exhaust burns flares its openings and throws its light on the floor behind them.
 */
export function thrusterFans(look: ThrusterLook) {
  const pairs: Pair[] = [];
  let idleTurn = 0;
  const at = new THREE.Vector3();
  const way = new THREE.Vector3();
  const facing = new THREE.Quaternion();

  const dress = (worn: boolean, colour?: number) => (model: THREE.Object3D, keep: (material: THREE.Material) => void): void => {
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
    const flare = softGlow(colour ?? look.opening.colour);
    keep(flare);
    const pair: Pair = {
      model, worn, colour: colour ?? look.opening.colour, spin: look.idleSpin, turn: 0, exhaust: 0, wearer: null, fans: [], opening, flare,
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

  const draw = (burning: (wearer: string) => boolean, frameSeconds: number, glow: Glow): void => {
    idleTurn = (idleTurn + look.idleSpin * frameSeconds) % 1;
    const { opening, flare } = look;
    for (let k = pairs.length - 1; k >= 0; k--) {
      const pair = pairs[k]!;
      // A pair taken off U-7 or gone from the floor is never put back: a new one is dressed in its place.
      if (!inScene(pair.model)) {
        pairs.splice(k, 1);
        continue;
      }
      if (pair.worn) {
        pair.wearer ??= wearerOf(pair.model);
        const on = pair.wearer !== null && burning(pair.wearer);
        pair.spin = easedSpin(pair.spin, on, frameSeconds, look);
        pair.exhaust = exhaustAfter(pair.exhaust, on, frameSeconds, look);
        pair.turn = (pair.turn + pair.spin * frameSeconds) % 1;
      }
      const burn = pair.exhaust;
      pair.opening.color.set(pair.colour).multiplyScalar(opening.glow + opening.dashGlow * burn);
      pair.flare.color.set(pair.colour).multiplyScalar(flare.brightness * burn);
      for (const fan of pair.fans) {
        fan.blades.quaternion.setFromAxisAngle(AXIS, (pair.worn ? pair.turn : idleTurn) * Math.PI * 2);
        fan.flare.visible = burn > 0;
        if (burn <= 0) continue;
        fan.flare.scale.setScalar(FAN_WIDTH * flare.size * burn);
        fan.duct.getWorldPosition(at);
        way.copy(AXIS).applyQuaternion(fan.duct.getWorldQuaternion(facing));
        const { back, radius, brightness } = look.exhaust;
        glow(at.x + way.x * back, at.z + way.z * back, radius, pair.colour, brightness * burn);
      }
    }
  };

  return { dressWorn: dress(true), dressWornIn: (colour: number) => dress(true, colour), dressLying: dress(false), draw };
}

/** The id of the actor wearing `model`: the name of the topmost object it hangs from under the scene (`setActor`). */
function wearerOf(model: THREE.Object3D): string | null {
  let o = model;
  while (o.parent && !(o.parent instanceof THREE.Scene)) o = o.parent;
  return o.parent ? o.name : null;
}

/** Whether `object` is still in a scene, not taken off what wore it or removed with it. */
function inScene(object: THREE.Object3D): boolean {
  let o = object;
  while (o.parent) o = o.parent;
  return o instanceof THREE.Scene;
}
