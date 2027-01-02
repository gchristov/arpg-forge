import * as THREE from 'three';
import { errorMarker } from './error-marker';
import type { ActorAnimator, ActorLook, HeldProp, HoverLook } from './look';
import { modelSize } from './model-instancing';
import type { ModelLibrary } from './models';
import { ShakeClock } from './shake-clock';
import { walkPace } from './walk-pace';

/** What the game has an actor do each frame, by the game's names for its clips. */
export interface ActorPose {
  /** The looping clip it shows under any one-off, such as idling, walking or keeping up an attack. */
  base: string;
  /** Plays `base` once and holds its last frame, such as a death. No one-off plays over it. */
  holdLast?: boolean;
  /** Cuts a one-off short, blending from it into `base`, such as walking off in the middle of a swing. */
  interrupt?: boolean;
  /** One-offs that yield (`play`'s `yields`) are skipped while it's busy, such as a flinch while it walks. */
  busy?: boolean;
  /** How fast it moves, in tiles a second, for the look's `matchPace` clip to keep up with. */
  speed?: number;
  /** How far it leans forward, in radians, and how far what it holds shakes each way, in tiles. */
  lean?: number;
  shake?: number;
  /**
   * Bones turned about their own length by these radians, by name, on top of whatever the clips make of them, such as
   * a turret turning whichever way the legs walk.
   */
  turns?: Readonly<Record<string, number>>;
}

const NO_TURNS: Readonly<Record<string, number>> = {};
/** A bone's own length is its y axis, in glTF as in Blender. */
const BONE_LENGTH = new THREE.Vector3(0, 1, 0);
const turn = new THREE.Quaternion();

type FlashableMaterial = THREE.Material & { emissive?: THREE.Color };

/**
 * Each look's measured paces, by the game's name for each `matchPace` clip. Measuring plays the clip through, too slow
 * to repeat for every spawn.
 */
const PACES = new WeakMap<ActorLook, Map<string, number | null>>();

/**
 * How one actor is drawn: an animated model from the library. It blends between the looping clips the game picks,
 * plays one-off clips over them, and lights up as the game says. While the library is still loading it draws nothing;
 * once loading has finished without its model, it's an error marker of its size.
 */
export class ActorFigure {
  readonly root = new THREE.Group();
  /** The frame the actor was last placed in. */
  seen = 0;
  private readonly materials: FlashableMaterial[] = [];
  /**
   * How each material looks of its own, before any flash or fade: a see-through part stays as see-through and a
   * glowing part keeps glowing.
   */
  private readonly ownLooks = new Map<FlashableMaterial, { opacity: number; transparent: boolean; emissive: THREE.Color | null }>();
  /** The outline drawn where the actor is hidden, if its look has one. */
  private readonly seenThrough: THREE.MeshBasicMaterial | null = null;
  private readonly mixer: THREE.AnimationMixer | null = null;
  /** For hovering actors: the model, bobbed each frame, and the shadow that shows it's off the ground. */
  private hovering: {
    look: HoverLook;
    model: THREE.Object3D;
    shadow: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
    age: number;
  } | null = null;
  private readonly actions = new Map<string, THREE.AnimationAction>();
  private base: THREE.AnimationAction | null = null;
  /** The one-off clip playing over the base, if any. */
  private moment: THREE.AnimationAction | null = null;
  /**
   * Tiles a second each `matchPace` clip carries the actor at its normal speed, by the game's name for it, or null if it
   * couldn't be measured.
   */
  private paces = new Map<string, number | null>();
  /** What's in its hand, where it rests in the hand, and how many of the hand's own units make a tile. */
  private held: AttachedProp | null = null;
  /** What it wears now, by the game's name for each. */
  private readonly worn = new Map<string, AttachedProp>();
  private readonly animator: ActorAnimator | null = null;
  /** How far it leans in, in radians, and how far what it holds shakes each way, in tiles. */
  private lean = 0;
  private shake = 0;
  /** What it holds shakes to this offset, each axis from -1 to 1 of the shake, and holds it until `shakeClock` says. */
  private readonly shakeOffset = new THREE.Vector3();
  private readonly shakeClock: ShakeClock;
  /** The last pose's rules for one-offs. */
  private busy = false;
  private holdsLast = false;
  private interrupts = false;
  /** What it's drawn holding, by the game's name for it, or null for what it holds of its own. */
  private holding: string | null = null;
  private readonly bones = new Map<string, THREE.Object3D | null>();
  private turns = NO_TURNS;
  /** Each bone turned last frame, as the clips had left it, to put back before they move it again. */
  private readonly turned = new Map<THREE.Object3D, THREE.Quaternion>();
  private baseName = '';
  private model: THREE.Object3D | null = null;

  constructor(
    private readonly look: ActorLook,
    private readonly library: ModelLibrary,
  ) {
    this.shakeClock = new ShakeClock(look.model.animator.shakeRate);
    const model = library.instantiate(look.model.name);
    const template = library.get(look.model.name);
    if (look.seenThrough) this.seenThrough = seenThroughMaterial(look.seenThrough.colour, look.seenThrough.opacity);
    if (!model || !template) {
      if (library.loaded) this.buildErrorMarker();
      this.addSeenThrough();
      return;
    }
    model.scale.setScalar(look.height / template.height);
    this.model = model;
    if (look.hover) {
      const hover = look.hover;
      model.position.y = hover.height;
      // Indoors nothing casts shadows, so without its own a floating actor looks like it stands further back.
      const shadow = new THREE.Mesh(
        new THREE.CircleGeometry(look.radius * hover.shadow.size, 20).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: hover.shadow.colour, transparent: true, opacity: hover.shadow.opacity, depthWrite: false }),
      );
      shadow.position.y = 0.02;
      this.root.add(shadow);
      this.hovering = { look: hover, model, shadow, age: Math.random() * 10 };
    }
    const tint = look.model.tint === undefined ? null : new THREE.Color(look.model.tint);
    model.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.castShadow = true;
      o.material = this.ownMaterial(o.material as THREE.Material, tint);
    });
    if (look.model.held) this.holdProp(model, look.model.held, library);
    this.root.add(model);
    model.traverse((o) => {
      // Three.js keeps every object's `rotation` angles in step with its quaternion. Animation moves bones by their
      // quaternions dozens of times a frame per character, and nothing reads a bone's angles, so skip that work.
      if (o instanceof THREE.Bone) o.quaternion._onChange(() => {});
    });
    const { matchPace = [], animations, animator } = look.model;
    if (!PACES.has(look)) {
      const measured = new Map<string, number | null>();
      for (const name of matchPace) {
        const clip = template.animations.find((c) => c.name === animations[name]);
        if (clip) measured.set(name, walkPace(model, clip));
      }
      PACES.set(look, measured);
    }
    this.paces = PACES.get(look)!;
    this.animator = animator;
    this.mixer = new THREE.AnimationMixer(model);
    for (const clip of template.animations) this.actions.set(clip.name, this.mixer.clipAction(clip));
    this.mixer.addEventListener('finished', (e) => {
      if (e.action !== this.moment) return;
      this.moment = null;
      if (this.base) this.base.reset().play().crossFadeFrom(e.action, animator.blend, false);
    });
    this.setBase(animator.rest, false, false);
    this.addSeenThrough();
    look.model.dress?.(model, (material) => this.keep(material));
  }

  /**
   * Sets the ongoing pose. A one-off already playing carries on over the new base clip unless the pose interrupts it.
   * A base clip in the look's `matchPace` plays faster or slower to match `speed`, by its own measured pace, so its feet
   * don't slide over the ground.
   */
  pose(pose: ActorPose): void {
    this.lean = pose.lean ?? 0;
    this.shake = pose.shake ?? 0;
    this.busy = Boolean(pose.busy);
    this.turns = pose.turns ?? NO_TURNS;
    this.setBase(pose.base, Boolean(pose.holdLast), Boolean(pose.interrupt));
    // Already in this base clip, as when casting while walking: it takes over rather than the one-off sliding along.
    if (pose.interrupt && this.moment && this.base) this.runOutOf(this.moment);
    const pace = this.paces.get(pose.base);
    const clip = pace ? this.action(pose.base) : undefined;
    if (clip && pose.speed && pace && this.animator) {
      clip.timeScale = THREE.MathUtils.clamp(pose.speed / pace, ...this.animator.paceRange);
    }
  }

  /**
   * Plays a one-off clip by the game's name for it, stretched to last `seconds` if given, such as an attack timed to
   * its wind-up. `clip` plays the model's clip of that name in its place, such as the next blow of a combo. A one-off
   * that `yields` is skipped while another plays or the actor is busy.
   */
  play(name: string, seconds?: number, options: { clip?: string; yields?: boolean } = {}): void {
    if (options.yields && (this.moment || this.busy)) return;
    const action = options.clip === undefined ? this.action(name) : this.actions.get(options.clip);
    if (!action || !this.animator || this.holdsLast) return;
    const from = this.moment ?? this.base;
    this.moment = action;
    action.reset();
    action.setLoop(THREE.LoopOnce, 1);
    // Hold the last frame, so the blend back to the pose starts from it rather than from the rest pose.
    action.clampWhenFinished = true;
    action.timeScale = seconds ? action.getClip().duration / seconds : 1;
    action.play();
    if (from && from !== action) action.crossFadeFrom(from, this.animator.oneOffBlend, false);
  }

  /**
   * Stretches the one-off playing now so the rest of it lasts `seconds`, such as a blow's follow-through played at
   * another pace than its wind-up.
   */
  retime(seconds: number): void {
    const moment = this.moment;
    if (!moment || seconds <= 0) return;
    const left = moment.getClip().duration - moment.time;
    if (left > 0) moment.timeScale = left / seconds;
  }

  /** `flash` is light added to the actor's colours, such as when it's hit; `fade` from 1 to 0 fades it out. */
  setLookOf(flash: number, fade: number): void {
    for (const m of this.materials) {
      const own = this.ownLooks.get(m);
      if (m.emissive) {
        if (own?.emissive) m.emissive.copy(own.emissive);
        else m.emissive.setScalar(0);
        m.emissive.addScalar(flash);
      }
      m.opacity = (own?.opacity ?? 1) * fade;
      m.transparent = Boolean(own?.transparent) || fade < 1;
    }
    if (this.hovering) this.hovering.shadow.material.opacity = this.hovering.look.shadow.opacity * fade;
    const { seenThrough } = this.look;
    if (this.seenThrough && seenThrough) this.seenThrough.opacity = seenThrough.opacity * fade;
  }

  private holdProp(model: THREE.Object3D, held: HeldProp, library: ModelLibrary): void {
    this.held = this.attach(model, held, library);
  }

  /** Puts a prop on its bone, sized and turned as its look says; null if the model or the bone isn't there. */
  private attach(model: THREE.Object3D, held: HeldProp, library: ModelLibrary): AttachedProp | null {
    const { name } = held;
    const prop = library.instantiate(name);
    // Loading makes bone names safe for animation tracks, such as `hand.r` becoming `handr`.
    const hand = model.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(held.bone));
    if (!prop || !hand) return null;
    const kept = this.materials.length;
    prop.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.castShadow = true;
      o.material = this.ownMaterial(o.material as THREE.Material, null);
      // What it holds is the actor's own, so its outline doesn't show where the prop hides the actor.
      if (this.seenThrough) markStencil(o.material as THREE.Material);
    });
    // Sizes in tiles undo the scale the hand's bones and the model already carry.
    model.updateMatrixWorld(true);
    const handScale = hand.getWorldScale(new THREE.Vector3()).x;
    if (held.length !== undefined) {
      const size = modelSize(library.get(name)!);
      prop.scale.setScalar(held.length / Math.max(size.x, size.y, size.z) / handScale);
      prop.rotation.set(...(held.turn ?? [0, 0, 0]));
      const [ox, oy, oz] = held.offset ?? [0, 0, 0];
      prop.position.set(ox / handScale, oy / handScale, oz / handScale);
    }
    hand.add(prop);
    held.dress?.(prop, (material) => this.keep(material));
    return { prop, rest: prop.position.clone(), tilesToBone: 1 / handScale, materials: this.materials.slice(kept) };
  }

  /** Takes a prop off its bone, letting go of the materials it brought. */
  private detach(attached: AttachedProp): void {
    attached.prop.removeFromParent();
    for (const material of attached.materials) {
      this.materials.splice(this.materials.indexOf(material), 1);
      this.ownLooks.delete(material);
      material.dispose();
    }
  }

  /**
   * Draws it wearing exactly these of its look's `worn` models, by the game's names for them, each on its own bone;
   * the rest come off.
   */
  wear(names: readonly string[]): void {
    if (!this.model) return;
    for (const [name, worn] of this.worn) {
      if (names.includes(name)) continue;
      this.detach(worn);
      this.worn.delete(name);
    }
    for (const name of names) {
      const look = this.look.model.worn?.[name];
      if (this.worn.has(name) || !look) continue;
      const worn = this.attach(this.model, look, this.library);
      if (worn) this.worn.set(name, worn);
    }
  }

  /**
   * Draws it holding something the game put in its hand, by the game's name for it, or what it holds of its own for
   * null: the look's model in hand, and its clips for that thing, blending in from the ones before.
   */
  hold(thing: string | null): void {
    if (thing === this.holding || !this.model) return;
    this.holding = thing;
    if (this.held) this.detach(this.held);
    this.held = null;
    const held = (thing === null ? undefined : this.look.model.holding?.[thing]?.held) ?? this.look.model.held;
    if (held) this.holdProp(this.model, held, this.library);
    this.setBase(this.baseName, this.holdsLast, this.interrupts);
  }

  /**
   * Where the model's bone named `bone` is in the world, as of the last frame drawn, into `out`; false if the model
   * has no such bone, as when its model isn't there.
   */
  bonePosition(bone: string, out: THREE.Vector3): boolean {
    if (!this.bones.has(bone)) this.bones.set(bone, this.model?.getObjectByName(bone) ?? null);
    const found = this.bones.get(bone);
    if (!found) return false;
    found.getWorldPosition(out);
    return true;
  }

  /**
   * The model's bone named `bone` as a transform into the world, as of the last frame drawn, into `out`: a point in the
   * bone's own space, such as a spot on the part it carries, goes to where it is in the world; false if the model has
   * no such bone, as when its model isn't there.
   */
  boneMatrix(bone: string, out: THREE.Matrix4): boolean {
    if (!this.bones.has(bone)) this.bones.set(bone, this.model?.getObjectByName(bone) ?? null);
    const found = this.bones.get(bone);
    if (!found) return false;
    found.updateWorldMatrix(true, false);
    out.copy(found.matrixWorld);
    return true;
  }

  /** Names of the animations currently showing, for tests and debugging. */
  activeAnimations(): string[] {
    return [...this.actions]
      .filter(([, action]) => action.isScheduled() && action.getEffectiveWeight() > 0.01)
      .map(([name]) => name);
  }

  /**
   * How much of the pose comes from animations, from 0 to 1. Below 1 the model sags towards its rest pose, which
   * shows as a glitch.
   */
  poseWeight(): number {
    let total = 0;
    for (const action of this.actions.values()) if (action.isScheduled()) total += action.getEffectiveWeight();
    return total;
  }

  update(frameSeconds: number): void {
    // A bone no clip moves would otherwise keep last frame's turn and add this one to it.
    for (const [bone, unturned] of this.turned) bone.quaternion.copy(unturned);
    this.mixer?.update(frameSeconds);
    this.turnBones();
    if (this.model && this.animator) {
      this.model.rotation.x += (this.lean - this.model.rotation.x) * Math.min(1, frameSeconds * this.animator.leanRate);
    }
    if (this.held) {
      const { prop, rest, tilesToBone } = this.held;
      prop.position.copy(rest);
      if (this.shake > 0) {
        if (this.shakeClock.tick(frameSeconds)) {
          this.shakeOffset.set(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1);
        }
        prop.position.addScaledVector(this.shakeOffset, this.shake * tilesToBone);
      } else this.shakeClock.reset();
    }
    if (this.hovering) {
      const h = this.hovering;
      h.age += frameSeconds;
      h.model.position.y = h.look.height + Math.sin(h.age * h.look.bob.rate * Math.PI * 2) * h.look.bob.height;
    }
  }

  private turnBones(): void {
    for (const [bone] of this.turned) if (!(bone.name in this.turns)) this.turned.delete(bone);
    for (const name in this.turns) {
      const bone = this.bone(name);
      if (!bone) continue;
      let unturned = this.turned.get(bone);
      if (!unturned) this.turned.set(bone, (unturned = new THREE.Quaternion()));
      unturned.copy(bone.quaternion);
      bone.quaternion.multiply(turn.setFromAxisAngle(BONE_LENGTH, this.turns[name]!));
    }
  }

  private bone(name: string): THREE.Object3D | null {
    if (!this.bones.has(name)) this.bones.set(name, this.model?.getObjectByName(name) ?? null);
    return this.bones.get(name)!;
  }

  dispose(): void {
    this.mixer?.stopAllAction();
    this.root.traverse((o) => {
      if (o instanceof THREE.Mesh && !this.mixer) o.geometry.dispose();
    });
    for (const m of this.materials) m.dispose();
    this.seenThrough?.dispose();
    if (this.hovering) {
      this.hovering.shadow.geometry.dispose();
      this.hovering.shadow.material.dispose();
    }
  }

  /** The clip the game names `name`, for what the actor holds if that changes it. */
  private action(name: string): THREE.AnimationAction | undefined {
    const holding = this.holding === null ? undefined : this.look.model.holding?.[this.holding]?.animations;
    const clip = holding?.[name] ?? this.look.model.animations[name];
    return clip ? this.actions.get(clip) : undefined;
  }

  /**
   * Switches the base clip. While a one-off is showing, the new base waits for it to end (see the 'finished' handler)
   * and the old one stops, so no base is left running underneath, unless the pose interrupts the one-off.
   */
  private setBase(name: string, holdLast: boolean, interrupt: boolean): void {
    this.baseName = name;
    this.holdsLast = holdLast;
    this.interrupts = interrupt;
    if (!this.animator) return;
    const next = this.action(name) ?? this.action(this.animator.rest);
    if (!next || next === this.base) return;
    const previous = this.base;
    this.base = next;
    next.setLoop(holdLast ? THREE.LoopOnce : THREE.LoopRepeat, holdLast ? 1 : Infinity);
    next.clampWhenFinished = holdLast;
    const moment = this.moment;
    // The base before is already fading out under the one-off, and stops once it's gone; cut off now, the model would
    // sag towards its rest pose while the one-off is still fading in.
    if (moment && !interrupt) return;
    this.moment = null;
    next.reset().play();
    if (moment) {
      next.crossFadeFrom(moment, this.animator.blend, false);
      previous?.stop();
    } else if (previous) next.crossFadeFrom(previous, this.animator.blend, false);
  }

  /** Cuts `moment` short, blending from it into the base clip. */
  private runOutOf(moment: THREE.AnimationAction): void {
    this.moment = null;
    this.base!.reset().play().crossFadeFrom(moment, this.animator!.blend, false);
  }

  /**
   * Gives each of the actor's meshes a twin in the outline material, drawn after everything solid. The actor marks
   * the stencil wherever it shows, and the twin draws only where it doesn't and something nearer hides it.
   */
  private addSeenThrough(): void {
    const material = this.seenThrough;
    if (!material) return;
    const meshes: THREE.Mesh[] = [];
    this.root.traverse((o) => {
      if (o instanceof THREE.Mesh && o.material !== this.hovering?.shadow.material) meshes.push(o);
    });
    for (const mesh of meshes) {
      for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) markStencil(m);
      let twin: THREE.Mesh;
      if (mesh instanceof THREE.SkinnedMesh) {
        const skinned = new THREE.SkinnedMesh(mesh.geometry, material);
        skinned.bind(mesh.skeleton, mesh.bindMatrix);
        twin = skinned;
      } else twin = new THREE.Mesh(mesh.geometry, material);
      twin.position.copy(mesh.position);
      twin.quaternion.copy(mesh.quaternion);
      twin.scale.copy(mesh.scale);
      twin.renderOrder = SEEN_THROUGH_ORDER;
      twin.frustumCulled = false;
      mesh.parent?.add(twin);
    }
  }

  /** Each actor gets its own copy of a material, so flashing or fading one doesn't affect the rest. */
  private ownMaterial(material: THREE.Material, tint: THREE.Color | null): THREE.Material {
    const own = material.clone() as FlashableMaterial & { color?: THREE.Color };
    if (tint && own.color) own.color.multiply(tint);
    this.keep(own);
    return own;
  }

  /** Adds a material to those that flash and fade, remembering how it looks of its own. */
  private keep(material: FlashableMaterial): void {
    this.materials.push(material);
    this.ownLooks.set(material, {
      opacity: material.opacity,
      transparent: material.transparent,
      emissive: material.emissive ? material.emissive.clone() : null,
    });
  }

  private buildErrorMarker(): void {
    const { height, radius } = this.look;
    const marker = errorMarker({ width: radius * 2, height, depth: radius * 2 });
    this.keep(marker.material as THREE.Material);
    this.root.add(marker);
  }
}

/**
 * A prop on one of the actor's bones: where it rests on the bone, how many of the bone's own units make a tile, and the
 * materials it brought, its own copies and those its `dress` kept.
 */
interface AttachedProp {
  prop: THREE.Object3D;
  rest: THREE.Vector3;
  tilesToBone: number;
  materials: FlashableMaterial[];
}

/** When a hidden actor's outline draws: after everything else that's see-through. */
const SEEN_THROUGH_ORDER = 10;
const STENCIL_SHOWN = 1;

/** Marks the stencil wherever this material's surface is drawn. */
function markStencil(material: THREE.Material): void {
  material.stencilWrite = true;
  material.stencilRef = STENCIL_SHOWN;
  material.stencilFunc = THREE.AlwaysStencilFunc;
  material.stencilZPass = THREE.ReplaceStencilOp;
}

/** Flat colour drawn only behind something nearer, and only where the actor itself didn't show. */
function seenThroughMaterial(colour: number, opacity: number): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color: colour, transparent: true, opacity, depthWrite: false, depthFunc: THREE.GreaterDepth,
    stencilWrite: true, stencilRef: STENCIL_SHOWN, stencilFunc: THREE.NotEqualStencilFunc,
    stencilFail: THREE.KeepStencilOp, stencilZFail: THREE.KeepStencilOp, stencilZPass: THREE.KeepStencilOp,
  });
}
