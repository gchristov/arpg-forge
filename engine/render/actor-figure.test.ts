import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { ActorFigure, type ActorPose } from './actor-figure';
import { ERROR_COLOUR } from './error-marker';
import type { ActorAnimator, ActorLook, HeldProp } from './look';
import type { ModelLibrary, ModelTemplate } from './models';

const ANIMATOR: ActorAnimator = { rest: 'idle', blend: 0.15, oneOffBlend: 0.08, leanRate: 10, paceRange: [0.4, 5], shakeRate: 60 };
const HOVER = { height: 0.8, bob: { height: 0.07, rate: 0.35 }, shadow: { size: 1.4, colour: 0x000000, opacity: 0.45 } };
/** Poses as an action game sets them: walking and dying cut one-offs short, and a flinch waits while walking or channelling. */
const IDLE: ActorPose = { base: 'idle' };
const MOVING: ActorPose = { base: 'move', interrupt: true, busy: true };
const DEAD: ActorPose = { base: 'death', holdLast: true, interrupt: true };
const CHANNELLING: ActorPose = { base: 'channel', busy: true };
const FLINCH = { yields: true };

/** A model with one bone and short clips, so the real animation mixer can run headless. */
function figure(changes: Partial<ActorLook> = {}): ActorFigure {
  const clip = (name: string, seconds: number) =>
    new THREE.AnimationClip(name, seconds, [new THREE.NumberKeyframeTrack('bone.position[x]', [0, seconds], [0, 1])]);
  const scene = new THREE.Group();
  const bone = new THREE.Object3D();
  bone.name = 'bone';
  scene.add(bone);
  const template: ModelTemplate = {
    scene,
    animations: [clip('Idle', 1), clip('Run', 0.8), clip('Attack', 0.5), clip('Cut', 0.7), clip('Hit', 0.6), clip('Cast', 0.5), clip('Death', 1)],
    height: 1,
  };
  const library = { get: () => template, instantiate: () => scene.clone() } as unknown as ModelLibrary;
  const look: ActorLook = {
    height: 1, radius: 0.3,
    model: { name: 'm', animator: ANIMATOR, animations: { idle: 'Idle', move: 'Run', attack: 'Attack', channel: 'Cut', hit: 'Hit', cast: 'Cast', death: 'Death' } },
    ...changes,
  };
  return new ActorFigure(look, library);
}

/** Advances the animations, checking at every frame that the model never sags towards its rest pose. */
function run(f: ActorFigure, seconds: number): void {
  for (let t = 0; t < seconds; t += 1 / 60) {
    f.update(1 / 60);
    expect(f.poseWeight()).toBeGreaterThan(0.95);
  }
}

describe('ActorFigure animation', () => {
  it('settles on idle when the actor stops moving during an attack', () => {
    const f = figure();
    f.pose(MOVING);
    run(f, 0.3);
    f.play('attack', 0.5);
    run(f, 0.1);
    f.pose(IDLE);
    run(f, 1);
    expect(f.activeAnimations()).toEqual(['Idle']);
  });

  it('settles on moving when the actor starts moving during an attack', () => {
    const f = figure();
    f.play('attack', 0.5);
    run(f, 0.1);
    f.pose(MOVING);
    run(f, 1);
    expect(f.activeAnimations()).toEqual(['Run']);
  });

  it('keeps blending back and forth without leaving earlier poses running', () => {
    const f = figure();
    for (let i = 0; i < 4; i++) {
      f.pose(MOVING);
      run(f, 0.2);
      f.play('attack', 0.5);
      run(f, 0.1);
      f.pose(IDLE);
      run(f, 0.1);
      f.pose(MOVING);
      run(f, 0.1);
    }
    f.pose(IDLE);
    run(f, 1);
    expect(f.activeAnimations()).toEqual(['Idle']);
  });

  it('never sags to the rest pose while blending out of an attack', () => {
    const f = figure();
    run(f, 0.3);
    f.play('attack', 0.5);
    let lowest = Infinity;
    for (let t = 0; t < 1.2; t += 1 / 60) {
      f.update(1 / 60);
      lowest = Math.min(lowest, f.poseWeight());
    }
    expect(lowest).toBeGreaterThan(0.95);
    expect(f.activeAnimations()).toEqual(['Idle']);
  });

  it('keeps running when hit on the move, so it never slides along in a flinch', () => {
    const f = figure();
    f.pose(MOVING);
    run(f, 0.3);
    f.play('hit', undefined, FLINCH);
    run(f, 0.1);
    expect(f.activeAnimations()).toEqual(['Run']);
  });

  it('cuts a flinch short to run when the actor starts moving', () => {
    const f = figure();
    f.play('hit', undefined, FLINCH);
    run(f, 0.1);
    f.pose(MOVING);
    run(f, 0.3);
    expect(f.activeAnimations()).toEqual(['Run']);
  });

  it('cuts a cast short to run when the actor starts moving, so it never slides along casting', () => {
    const f = figure();
    f.play('cast', 0.45);
    run(f, 0.05);
    f.pose(MOVING);
    run(f, 0.3);
    expect(f.activeAnimations()).toEqual(['Run']);
  });

  it('cuts an attack short to run when the actor starts moving', () => {
    const f = figure();
    f.play('attack', 0.5);
    run(f, 0.05);
    f.pose(MOVING);
    run(f, 0.2);
    expect(f.activeAnimations()).toEqual(['Run']);
  });

  it('keeps running through a cast played on the move, so it never slides along casting', () => {
    const f = figure();
    f.pose(MOVING);
    run(f, 0.3);
    f.play('cast', 0.45);
    f.pose(MOVING);
    run(f, 0.2);
    expect(f.activeAnimations()).toEqual(['Run']);
  });

  it('still plays an attack that starts the moment the actor stops', () => {
    const f = figure();
    f.pose(MOVING);
    run(f, 0.3);
    f.play('attack', 0.5);
    f.pose(IDLE);
    run(f, 0.1);
    expect(f.activeAnimations()).toContain('Attack');
  });

  it('plays a moment as another of the model\'s animations when told which', () => {
    const f = figure();
    f.pose(IDLE);
    f.play('attack', undefined, { clip: 'Cast' });
    run(f, 0.2);
    expect(f.activeAnimations()).toContain('Cast');
    expect(f.activeAnimations()).not.toContain('Attack');
  });

  it('dies cleanly in the middle of an attack', () => {
    const f = figure();
    f.pose(MOVING);
    run(f, 0.2);
    f.play('attack', 0.5);
    run(f, 0.1);
    f.pose(DEAD);
    run(f, 1.5);
    expect(f.activeAnimations()).toEqual(['Death']);
  });

  it('holds the last frame of a clip played once, and plays nothing over it', () => {
    const f = figure();
    f.pose(DEAD);
    run(f, 1.5);
    f.play('attack', 0.5);
    f.play('hit', undefined, FLINCH);
    run(f, 0.3);
    expect(f.activeAnimations()).toEqual(['Death']);
    const death = (f as unknown as { actions: Map<string, THREE.AnimationAction> }).actions.get('Death')!;
    expect(death.time).toBeCloseTo(1);
  });

  it('plays the rest of a one-off at a new pace once retimed, such as a blow\'s follow-through after its wind-up', () => {
    const f = figure();
    f.pose(IDLE);
    f.play('attack', 2);
    run(f, 0.4);
    const attack = (f as unknown as { actions: Map<string, THREE.AnimationAction> }).actions.get('Attack')!;
    expect(attack.time).toBeCloseTo(0.1, 1);
    f.retime(0.2);
    run(f, 0.1);
    expect(attack.time).toBeCloseTo(0.3, 1);
  });

  it('skips a one-off that yields while another plays', () => {
    const f = figure();
    f.play('attack', 0.5);
    run(f, 0.1);
    f.play('hit', undefined, FLINCH);
    run(f, 0.1);
    expect(f.activeAnimations()).toContain('Attack');
    expect(f.activeAnimations()).not.toContain('Hit');
  });

  it('plays a one-off that doesn\'t yield over a busy pose, until the pose interrupts it', () => {
    const f = figure();
    f.pose(CHANNELLING);
    run(f, 0.3);
    f.play('attack', 0.5);
    run(f, 0.1);
    expect(f.activeAnimations()).toContain('Attack');
    f.pose(MOVING);
    run(f, 0.3);
    expect(f.activeAnimations()).toEqual(['Run']);
  });

  it('shows its rest clip for a base clip its model lacks', () => {
    const f = figure();
    f.pose(MOVING);
    run(f, 0.5);
    f.pose({ base: 'swim' });
    run(f, 0.5);
    expect(f.activeAnimations()).toEqual(['Idle']);
  });

  it('blends between base clips over as long as its look says', () => {
    const blending = (blend: number) => {
      const f = figure({ model: { name: 'm', animator: { ...ANIMATOR, blend }, animations: { idle: 'Idle', move: 'Run' } } });
      f.pose(MOVING);
      run(f, 0.3);
      return f.activeAnimations();
    };
    expect(blending(0.15)).toEqual(['Run']);
    expect(blending(0.6)).toEqual(['Idle', 'Run']);
  });

  it('blends into a one-off over as long as its look says', () => {
    const blending = (oneOffBlend: number) => {
      const f = figure({ model: { name: 'm', animator: { ...ANIMATOR, oneOffBlend }, animations: { idle: 'Idle', attack: 'Attack' } } });
      run(f, 0.2);
      f.play('attack', 2);
      run(f, 0.12);
      return f.activeAnimations();
    };
    expect(blending(0.08)).toEqual(['Attack']);
    expect(blending(0.5)).toEqual(['Idle', 'Attack']);
  });
});

describe('ActorFigure bones', () => {
  it('finds where one of its model\'s bones is in the world, and nothing for a bone it doesn\'t have', () => {
    const f = figure();
    f.root.position.set(3, 0, 4);
    f.update(1 / 60);
    const at = new THREE.Vector3();
    expect(f.bonePosition('bone', at)).toBe(true);
    expect(at.x).toBeGreaterThan(2.9);
    expect(at.z).toBeCloseTo(4);
    expect(f.bonePosition('tail', at)).toBe(false);
  });

  it('gives its bone\'s whole transform, so a point in the bone\'s own space turns with the actor', () => {
    const f = figure();
    f.root.position.set(3, 0, 4);
    f.root.rotation.y = Math.PI / 2;
    f.update(1 / 60);
    const matrix = new THREE.Matrix4();
    expect(f.boneMatrix('bone', matrix)).toBe(true);
    const bone = new THREE.Vector3();
    f.bonePosition('bone', bone);
    const ahead = new THREE.Vector3(0, 0, 1).applyMatrix4(matrix).sub(bone);
    // Turned a quarter round the vertical, the bone's own forward points along the world's x.
    expect(ahead.x).toBeGreaterThan(0);
    expect(ahead.z).toBeCloseTo(0);
    expect(f.boneMatrix('tail', matrix)).toBe(false);
  });

  it('turns a bone about its own length as its pose says, frame after frame, and back once it no longer says so', () => {
    const f = figure();
    const matrix = new THREE.Matrix4();
    const ahead = () => {
      f.boneMatrix('bone', matrix);
      return new THREE.Vector3(0, 0, 1).transformDirection(matrix);
    };
    f.pose({ ...IDLE, turns: { bone: Math.PI / 2, tail: 1 } });
    for (let i = 0; i < 5; i++) f.update(1 / 60);
    // Still a quarter round after several frames, rather than a quarter more each frame.
    expect(ahead().x).toBeCloseTo(1);
    f.pose({ ...IDLE, turns: { bone: Math.PI } });
    f.update(1 / 60);
    expect(ahead().z).toBeCloseTo(-1);
    f.pose(IDLE);
    f.update(1 / 60);
    expect(ahead().z).toBeCloseTo(1);
  });
});

describe('ActorFigure without its model', () => {
  const look: ActorLook = { height: 1.2, radius: 0.3, model: { name: 'm', animator: ANIMATOR, animations: { idle: 'Idle' } } };
  const library = (loaded: boolean) => ({ loaded, get: () => undefined, instantiate: () => undefined }) as unknown as ModelLibrary;
  const meshes = (f: ActorFigure) => {
    const found: THREE.Mesh[] = [];
    f.root.traverse((o) => o instanceof THREE.Mesh && found.push(o));
    return found;
  };

  it('draws nothing while the library is still loading', () => {
    const f = new ActorFigure(look, library(false));
    expect(meshes(f)).toEqual([]);
    f.setLookOf(0.5, 0.5);
    f.update(1 / 60);
    expect(f.bonePosition('bone', new THREE.Vector3())).toBe(false);
  });

  it('is an error marker of its size, standing on the ground, once loading has finished without it', () => {
    const f = new ActorFigure(look, library(true));
    const [marker, ...rest] = meshes(f);
    expect(rest).toEqual([]);
    expect((marker!.material as THREE.MeshBasicMaterial).color.getHex()).toBe(ERROR_COLOUR);
    const box = new THREE.Box3().setFromObject(f.root);
    expect(box.min.y).toBeCloseTo(0);
    expect(box.max.y).toBeCloseTo(1.2);
    expect(box.max.x - box.min.x).toBeCloseTo(0.6);
  });

  it('fades the error marker with the actor, keeping its size', () => {
    const f = new ActorFigure(look, library(true));
    f.setLookOf(0, 0.5);
    expect((meshes(f)[0]!.material as THREE.Material).opacity).toBeCloseTo(0.5);
    expect(f.root.scale.y).toBe(1);
  });
});

describe('ActorFigure hovering', () => {
  const parts = (f: ActorFigure) => {
    const isShadow = (o: THREE.Object3D) => o instanceof THREE.Mesh && o.geometry instanceof THREE.CircleGeometry;
    const shadow = f.root.children.find(isShadow) as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
    const model = f.root.children.find((o) => !isShadow(o))!;
    return { model, shadow };
  };

  it('floats its model, bobbing around its height, over a shadow on the ground', () => {
    const f = figure({ hover: HOVER });
    const { model, shadow } = parts(f);
    const heights: number[] = [];
    for (let t = 0; t < 3; t += 1 / 60) {
      f.update(1 / 60);
      heights.push(model.position.y);
    }
    expect(Math.min(...heights)).toBeGreaterThan(0.7);
    expect(Math.max(...heights)).toBeLessThan(0.9);
    expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(0.1);
    expect(shadow.position.y).toBeLessThan(0.05);
  });

  it("floats, bobs and casts its shadow as the look's hover says", () => {
    const f = figure({ hover: { height: 2, bob: { height: 0.25, rate: 1 }, shadow: { size: 3, colour: 0x203040, opacity: 0.2 } } });
    const { model, shadow } = parts(f);
    const heights: number[] = [];
    for (let t = 0; t < 2; t += 1 / 240) {
      f.update(1 / 240);
      heights.push(model.position.y);
    }
    expect(Math.max(...heights)).toBeCloseTo(2.25, 2);
    expect(Math.min(...heights)).toBeCloseTo(1.75, 2);
    shadow.geometry.computeBoundingSphere();
    expect(shadow.geometry.boundingSphere!.radius).toBeCloseTo(0.3 * 3);
    expect(shadow.material.opacity).toBe(0.2);
    expect(shadow.material.color.getHex()).toBe(0x203040);
  });

  it('fades its shadow as it fades out', () => {
    const f = figure({ hover: HOVER });
    f.setLookOf(0, 0.5);
    expect(parts(f).shadow.material.opacity).toBeCloseTo(0.225);
  });

  it('keeps grounded actors on the ground, without a shadow of their own', () => {
    const f = figure();
    f.update(0.5);
    expect(f.root.children).toHaveLength(1);
    expect(f.root.children[0]!.position.y).toBe(0);
  });
});

describe('ActorFigure walking pace', () => {
  it('plays its move animation faster or slower to match how fast it moves', () => {
    const scene = new THREE.Group();
    const foot = new THREE.Bone();
    foot.name = 'foot';
    scene.add(foot);
    const walk = new THREE.AnimationClip('Walk', 1, [new THREE.VectorKeyframeTrack('foot.position', [0, 1], [0, 0, 0.5, 0, 0, -0.5])]);
    const template: ModelTemplate = { scene, animations: [new THREE.AnimationClip('Idle', 1, []), walk], height: 1 };
    const library = { get: () => template, instantiate: () => scene.clone() } as unknown as ModelLibrary;
    const f = new ActorFigure({ height: 1, radius: 0.3, model: { name: 'm', animator: ANIMATOR, animations: { idle: 'Idle', move: 'Walk' }, matchPace: ['move'] } }, library);
    const moveRate = () => (f as unknown as { actions: Map<string, THREE.AnimationAction> }).actions.get('Walk')!.timeScale;
    f.pose({ ...MOVING, speed: 2 });
    expect(moveRate()).toBeCloseTo(2);
    f.pose({ ...MOVING, speed: 0.5 });
    expect(moveRate()).toBeCloseTo(0.5);
    f.pose({ ...MOVING, speed: 50 });
    expect(moveRate()).toBe(5);
  });

  it('paces each of its paced clips by its own measured pace, such as a walk and a run twice as far a stride', () => {
    const scene = new THREE.Group();
    const foot = new THREE.Bone();
    foot.name = 'foot';
    scene.add(foot);
    const walk = new THREE.AnimationClip('Walk', 1, [new THREE.VectorKeyframeTrack('foot.position', [0, 1], [0, 0, 0.5, 0, 0, -0.5])]);
    const run = new THREE.AnimationClip('Run', 1, [new THREE.VectorKeyframeTrack('foot.position', [0, 1], [0, 0, 1, 0, 0, -1])]);
    const template: ModelTemplate = { scene, animations: [new THREE.AnimationClip('Idle', 1, []), walk, run], height: 1 };
    const library = { get: () => template, instantiate: () => scene.clone() } as unknown as ModelLibrary;
    const f = new ActorFigure({
      height: 1, radius: 0.3,
      model: { name: 'm', animator: ANIMATOR, animations: { idle: 'Idle', move: 'Walk', charge: 'Run' }, matchPace: ['move', 'charge'] },
    }, library);
    const rate = (clip: string) => (f as unknown as { actions: Map<string, THREE.AnimationAction> }).actions.get(clip)!.timeScale;
    f.pose({ base: 'charge', speed: 4 });
    const runRate = rate('Run');
    f.pose({ base: 'move', speed: 4 });
    expect(rate('Walk')).toBeCloseTo(runRate * 2);
  });

  it("keeps the move animation within the look's pace range", () => {
    const scene = new THREE.Group();
    const foot = new THREE.Bone();
    foot.name = 'foot';
    scene.add(foot);
    const walk = new THREE.AnimationClip('Walk', 1, [new THREE.VectorKeyframeTrack('foot.position', [0, 1], [0, 0, 0.5, 0, 0, -0.5])]);
    const template: ModelTemplate = { scene, animations: [new THREE.AnimationClip('Idle', 1, []), walk], height: 1 };
    const library = { get: () => template, instantiate: () => scene.clone() } as unknown as ModelLibrary;
    const animator: ActorAnimator = { ...ANIMATOR, paceRange: [0.8, 1.5] };
    const f = new ActorFigure({ height: 1, radius: 0.3, model: { name: 'm', animator, animations: { idle: 'Idle', move: 'Walk' }, matchPace: ['move'] } }, library);
    const moveRate = () => (f as unknown as { actions: Map<string, THREE.AnimationAction> }).actions.get('Walk')!.timeScale;
    f.pose({ ...MOVING, speed: 0.2 });
    expect(moveRate()).toBe(0.8);
    f.pose({ ...MOVING, speed: 4 });
    expect(moveRate()).toBe(1.5);
  });

  it('leaves the move animation at its own pace unless the look asks to match it', () => {
    const f = figure();
    f.pose({ ...MOVING, speed: 4 });
    expect((f as unknown as { actions: Map<string, THREE.AnimationAction> }).actions.get('Run')!.timeScale).toBe(1);
  });
});

describe('ActorFigure seen through', () => {
  /** A figure of one box, so there's a mesh to outline. */
  function boxFigure(seenThrough?: ActorLook['seenThrough']): ActorFigure {
    const scene = new THREE.Group();
    scene.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshLambertMaterial()));
    const template: ModelTemplate = { scene, animations: [new THREE.AnimationClip('Idle', 1, [])], height: 1 };
    const library = { get: () => template, instantiate: () => scene.clone() } as unknown as ModelLibrary;
    const look: ActorLook = {
      height: 1, radius: 0.3, model: { name: 'm', animator: ANIMATOR, animations: { idle: 'Idle' } },
      ...(seenThrough === undefined ? {} : { seenThrough }),
    };
    return new ActorFigure(look, library);
  }
  const meshesOf = (f: ActorFigure) => {
    const meshes: THREE.Mesh[] = [];
    f.root.traverse((o) => o instanceof THREE.Mesh && meshes.push(o));
    return meshes;
  };

  it('gives an outlined actor a twin drawn only behind what hides it, where the actor itself marked nothing', () => {
    const f = boxFigure({ colour: 0x88ccff, opacity: 0.5 });
    const [body, twin] = meshesOf(f);
    expect(body!.geometry).toBe(twin!.geometry);
    const outline = twin!.material as THREE.MeshBasicMaterial;
    expect(outline.depthFunc).toBe(THREE.GreaterDepth);
    expect(outline.stencilFunc).toBe(THREE.NotEqualStencilFunc);
    expect((body!.material as THREE.Material).stencilZPass).toBe(THREE.ReplaceStencilOp);
    expect(twin!.renderOrder).toBeGreaterThan(body!.renderOrder);
  });

  it("shows the outline as strongly as the look says, and fades it out with the actor", () => {
    const f = boxFigure({ colour: 0x88ccff, opacity: 0.4 });
    const outline = meshesOf(f)[1]!.material as THREE.MeshBasicMaterial;
    expect(outline.opacity).toBe(0.4);
    f.setLookOf(0, 0.5);
    expect(outline.opacity).toBeCloseTo(0.2);
  });

  it('leaves actors without an outline as they are', () => {
    expect(meshesOf(boxFigure())).toHaveLength(1);
  });

  it('draws no outline where a prop it picks up hides it, as the prop is its own', () => {
    const scene = new THREE.Group();
    const hand = new THREE.Object3D();
    hand.name = 'hand';
    scene.add(hand, new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshLambertMaterial()));
    const saw = new THREE.Group().add(new THREE.Mesh(new THREE.BoxGeometry(4, 1, 1), new THREE.MeshLambertMaterial()));
    const models: Record<string, ModelTemplate> = {
      actor: { scene, animations: [new THREE.AnimationClip('Idle', 1, [])], height: 1 },
      saw: { scene: saw, animations: [], height: 1 },
    };
    const library = {
      get: (name: string) => models[name],
      instantiate: (name: string) => models[name]!.scene.clone(),
    } as unknown as ModelLibrary;
    const f = new ActorFigure({
      height: 1, radius: 0.3, seenThrough: { colour: 0x88ccff, opacity: 0.5 },
      model: {
        name: 'actor', animator: ANIMATOR, animations: { idle: 'Idle' },
        holding: { saw: { held: { name: 'saw', bone: 'hand', length: 0.6, turn: [0, 0, 0] } } },
      },
    }, library);
    f.hold('saw');
    const held = f.root.getObjectByName('hand')!.children[0]!;
    const materials: THREE.Material[] = [];
    held.traverse((o) => o instanceof THREE.Mesh && materials.push(o.material as THREE.Material));
    expect(materials.length).toBeGreaterThan(0);
    for (const material of materials) expect(material.stencilZPass).toBe(THREE.ReplaceStencilOp);
  });
});

describe('ActorFigure held prop shaking', () => {
  /** An actor holding a prop in its one bone, its animator shaking what it holds at `shakeRate`. */
  function holder(shakeRate: number): { f: ActorFigure; prop: THREE.Object3D } {
    const scene = new THREE.Group();
    const hand = new THREE.Object3D();
    hand.name = 'hand';
    scene.add(hand, new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1)));
    const actor: ModelTemplate = { scene, animations: [new THREE.AnimationClip('Idle', 1, [])], height: 1 };
    const tool = new THREE.Group().add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1)));
    const prop: ModelTemplate = { scene: tool, animations: [], height: 1 };
    const library = {
      get: (name: string) => (name === 'tool' ? prop : actor),
      instantiate: (name: string) => (name === 'tool' ? tool.clone() : scene.clone()),
    } as unknown as ModelLibrary;
    const f = new ActorFigure({
      height: 1, radius: 0.3,
      model: { name: 'actor', animator: { ...ANIMATOR, shakeRate }, animations: { idle: 'Idle' }, held: { name: 'tool', bone: 'hand' } },
    }, library);
    return { f, prop: f.root.getObjectByName('hand')!.children[0]! };
  }

  it("moves what it holds to a new place at the animator's shake rate, whatever the frame rate", () => {
    for (const fps of [30, 60, 144]) {
      const { f, prop } = holder(10);
      f.pose({ base: 'idle', shake: 0.01 });
      let moves = 0;
      let last = prop.position.clone();
      for (let frame = 0; frame < 2 * fps; frame++) {
        f.update(1 / fps);
        if (!prop.position.equals(last)) moves++;
        last = prop.position.clone();
      }
      expect(Math.abs(moves - 20)).toBeLessThanOrEqual(1);
    }
  });

  it('puts it back at rest once the pose no longer shakes it', () => {
    const { f, prop } = holder(60);
    const rest = prop.position.clone();
    f.pose({ base: 'idle', shake: 0.01 });
    f.update(1 / 60);
    expect(prop.position.equals(rest)).toBe(false);
    f.pose({ base: 'idle' });
    f.update(1 / 60);
    expect(prop.position.equals(rest)).toBe(true);
  });
});

describe('ActorFigure channelling', () => {
  it('loops the channel animation while the actor keeps up a continuous attack, through hits, and walks when it moves off', () => {
    const f = figure();
    f.pose(CHANNELLING);
    run(f, 1.5);
    expect(f.activeAnimations()).toContain('Cut');
    f.play('hit', undefined, FLINCH);
    run(f, 0.3);
    expect(f.activeAnimations()).toEqual(['Cut']);
    f.pose(MOVING);
    run(f, 0.5);
    expect(f.activeAnimations()).toEqual(['Run']);
    f.pose(IDLE);
    run(f, 0.5);
    expect(f.activeAnimations()).toEqual(['Idle']);
  });
});

describe('ActorFigure holding', () => {
  it('swaps to the animations for what it holds, and back when it lets go', () => {
    const f = figure({
      height: 1, radius: 0.3,
      model: {
        name: 'm', animator: ANIMATOR, animations: { idle: 'Idle', move: 'Run', attack: 'Attack', hit: 'Hit', death: 'Death' },
        holding: { saw: { animations: { idle: 'Cut' } } },
      },
    });
    f.pose(IDLE);
    run(f, 0.5);
    expect(f.activeAnimations()).toEqual(['Idle']);
    f.hold('saw');
    run(f, 0.5);
    expect(f.activeAnimations()).toEqual(['Cut']);
    f.hold(null);
    run(f, 0.5);
    expect(f.activeAnimations()).toEqual(['Idle']);
  });
});

describe('ActorFigure held prop', () => {
  it('fits a prop made for another hand into the named bone, sized in tiles whatever the bones\' scale', () => {
    // An actor model twice its height in its own units, with a hand bone scaled up a hundredfold, as converted models are.
    const scene = new THREE.Group();
    const hand = new THREE.Object3D();
    hand.name = 'FistR';
    hand.scale.setScalar(100);
    scene.add(hand, new THREE.Mesh(new THREE.BoxGeometry(1, 2, 1).translate(0, 1, 0)));
    const actor: ModelTemplate = { scene, animations: [new THREE.AnimationClip('Idle', 1, [])], height: 2 };
    const saw = new THREE.Group().add(new THREE.Mesh(new THREE.BoxGeometry(4, 1, 1)));
    const prop: ModelTemplate = { scene: saw, animations: [], height: 1 };
    const library = {
      get: (name: string) => (name === 'saw' ? prop : actor),
      instantiate: (name: string) => (name === 'saw' ? saw.clone() : scene.clone()),
    } as unknown as ModelLibrary;
    const f = new ActorFigure({
      height: 1, radius: 0.3,
      model: { name: 'actor', animator: ANIMATOR, animations: { idle: 'Idle' }, held: { name: 'saw', bone: 'Fist.R', length: 0.6, turn: [0, Math.PI, 0] } },
    }, library);
    f.root.updateMatrixWorld(true);
    const held = f.root.getObjectByName('FistR')!.children[0]!;
    const size = new THREE.Box3().setFromObject(held).getSize(new THREE.Vector3());
    expect(size.x).toBeCloseTo(0.6);
  });
});

describe('ActorFigure held prop shaking', () => {
  /** An actor holding a prop in its one bone, its animator shaking what it holds at `shakeRate`. */
  function holder(shakeRate: number): { f: ActorFigure; prop: THREE.Object3D } {
    const scene = new THREE.Group();
    const hand = new THREE.Object3D();
    hand.name = 'hand';
    scene.add(hand, new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1)));
    const actor: ModelTemplate = { scene, animations: [new THREE.AnimationClip('Idle', 1, [])], height: 1 };
    const tool = new THREE.Group().add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1)));
    const prop: ModelTemplate = { scene: tool, animations: [], height: 1 };
    const library = {
      get: (name: string) => (name === 'tool' ? prop : actor),
      instantiate: (name: string) => (name === 'tool' ? tool.clone() : scene.clone()),
    } as unknown as ModelLibrary;
    const f = new ActorFigure({
      height: 1, radius: 0.3,
      model: { name: 'actor', animator: { ...ANIMATOR, shakeRate }, animations: { idle: 'Idle' }, held: { name: 'tool', bone: 'hand' } },
    }, library);
    return { f, prop: f.root.getObjectByName('hand')!.children[0]! };
  }

  it("moves what it holds to a new place at the animator's shake rate, whatever the frame rate", () => {
    for (const fps of [30, 60, 144]) {
      const { f, prop } = holder(10);
      f.pose({ base: 'idle', shake: 0.01 });
      let moves = 0;
      let last = prop.position.clone();
      for (let frame = 0; frame < 2 * fps; frame++) {
        f.update(1 / fps);
        if (!prop.position.equals(last)) moves++;
        last = prop.position.clone();
      }
      expect(Math.abs(moves - 20)).toBeLessThanOrEqual(1);
    }
  });

  it('puts it back at rest once the pose no longer shakes it', () => {
    const { f, prop } = holder(60);
    const rest = prop.position.clone();
    f.pose({ base: 'idle', shake: 0.01 });
    f.update(1 / 60);
    expect(prop.position.equals(rest)).toBe(false);
    f.pose({ base: 'idle' });
    f.update(1 / 60);
    expect(prop.position.equals(rest)).toBe(true);
  });
});

describe('ActorFigure channelling', () => {
  const leanOf = (f: ActorFigure) => f.root.children.find((c) => c.getObjectByName('bone'))!.rotation.x;

  it('leans in as far as the pose says, and straightens up when a pose no longer leans', () => {
    const f = figure({
      height: 1, radius: 0.3,
      model: { name: 'm', animator: ANIMATOR, animations: { idle: 'Idle', move: 'Run', attack: 'Attack', hit: 'Hit', death: 'Death', channel: 'Cut' } },
    });
    f.pose({ ...CHANNELLING, speed: 0, lean: 0.2 });
    run(f, 1);
    expect(leanOf(f)).toBeCloseTo(0.2);
    expect(f.activeAnimations()).toEqual(['Cut']);
    f.pose({ ...MOVING, speed: 1 });
    run(f, 1);
    expect(leanOf(f)).toBeCloseTo(0);
  });

  it("leans in at the look's rate", () => {
    const f = figure({
      height: 1, radius: 0.3,
      model: { name: 'm', animator: { ...ANIMATOR, leanRate: 2 }, animations: { idle: 'Idle', channel: 'Cut' } },
    });
    f.pose({ ...CHANNELLING, lean: 0.2 });
    f.update(0.1);
    expect(leanOf(f)).toBeCloseTo(0.2 * 0.2);
  });
});

describe('ActorFigure worn props', () => {
  /** An actor with a hand and a back bone, and two models it can wear, the thrusters as `thrusters` changes them. */
  function wearer(thrusters: Partial<HeldProp> = {}): ActorFigure {
    const scene = new THREE.Group();
    for (const name of ['hand', 'back']) {
      const bone = new THREE.Object3D();
      bone.name = name;
      scene.add(bone);
    }
    scene.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1)));
    const actor: ModelTemplate = { scene, animations: [new THREE.AnimationClip('Idle', 1, [])], height: 1 };
    const part = (name: string): ModelTemplate => {
      const group = new THREE.Group();
      group.name = name;
      group.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1)));
      return { scene: group, animations: [], height: 1 };
    };
    const parts: Record<string, ModelTemplate> = { blade: part('blade'), thrusters: part('thrusters') };
    const library = {
      get: (name: string) => parts[name] ?? actor,
      instantiate: (name: string) => (parts[name] ?? actor).scene.clone(),
    } as unknown as ModelLibrary;
    return new ActorFigure({
      height: 1, radius: 0.3,
      model: {
        name: 'actor', animator: ANIMATOR, animations: { idle: 'Idle' },
        worn: { blade: { name: 'blade', bone: 'hand' }, thrusters: { name: 'thrusters', bone: 'back', ...thrusters } },
      },
    }, library);
  }
  const on = (f: ActorFigure, bone: string) => f.root.getObjectByName(bone)!.children.map((c) => c.name);

  it('wears any of its worn models at once, each on its own bone, and takes off what it no longer wears', () => {
    const f = wearer();
    f.wear(['blade', 'thrusters']);
    expect([on(f, 'hand'), on(f, 'back')]).toEqual([['blade'], ['thrusters']]);
    f.wear(['thrusters']);
    expect([on(f, 'hand'), on(f, 'back')]).toEqual([[], ['thrusters']]);
    f.wear(['thrusters']);
    expect(on(f, 'back')).toEqual(['thrusters']);
  });

  it("dresses a worn model each time it's put on, its own pieces flashing and fading with the actor", () => {
    const pieces: THREE.MeshBasicMaterial[] = [];
    const f = wearer({
      dress: (prop, keep) => {
        const piece = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.4 });
        pieces.push(piece);
        keep(piece);
        prop.add(new THREE.Mesh(new THREE.BoxGeometry(), piece));
      },
    });
    f.wear(['thrusters']);
    f.wear([]);
    f.wear(['thrusters']);
    expect(pieces).toHaveLength(2);
    expect(f.root.getObjectByName('back')!.children[0]!.children).toHaveLength(2);
    f.setLookOf(0, 0.5);
    expect(pieces[1]!.opacity).toBeCloseTo(0.2);
  });

  it('lets go of the materials a worn model brought as it comes off, disposing them', () => {
    const pieces: THREE.MeshBasicMaterial[] = [];
    const f = wearer({
      dress: (prop, keep) => {
        const piece = new THREE.MeshBasicMaterial();
        pieces.push(piece);
        keep(piece);
        prop.add(new THREE.Mesh(new THREE.BoxGeometry(), piece));
      },
    });
    const kept = f as unknown as { materials: THREE.Material[]; ownLooks: Map<THREE.Material, unknown> };
    const bare = [kept.materials.length, kept.ownLooks.size];
    f.wear(['thrusters', 'blade']);
    const worn = [kept.materials.length, kept.ownLooks.size];
    expect(worn[0]).toBeGreaterThan(bare[0]!);
    const disposed: THREE.Material[] = [];
    for (const m of kept.materials.slice(bare[0])) m.addEventListener('dispose', () => disposed.push(m));
    f.wear([]);
    expect(disposed).toHaveLength(worn[0]! - bare[0]!);
    for (let k = 0; k < 20; k++) {
      f.wear(['thrusters', 'blade']);
      f.wear([]);
    }
    expect([kept.materials.length, kept.ownLooks.size]).toEqual(bare);
    f.wear(['thrusters', 'blade']);
    expect([kept.materials.length, kept.ownLooks.size]).toEqual(worn);
    expect(pieces).toHaveLength(22);
  });
});

describe('ActorFigure parts with looks of their own', () => {
  /** A figure of one box in `material`, dressed by the game if `dress` is given. */
  function partFigure(material: THREE.Material, dress?: NonNullable<ActorLook['model']>['dress']): ActorFigure {
    const scene = new THREE.Group();
    scene.add(new THREE.Mesh(new THREE.BoxGeometry(), material));
    const template: ModelTemplate = { scene, animations: [new THREE.AnimationClip('Idle', 1, [])], height: 1 };
    const library = { get: () => template, instantiate: () => scene.clone() } as unknown as ModelLibrary;
    const look: ActorLook = {
      height: 1, radius: 0.3, model: { name: 'm', animator: ANIMATOR, animations: { idle: 'Idle' }, ...(dress ? { dress } : {}) },
    };
    return new ActorFigure(look, library);
  }
  const meshesOf = (f: ActorFigure) => {
    const meshes: THREE.Mesh[] = [];
    f.root.traverse((o) => o instanceof THREE.Mesh && meshes.push(o));
    return meshes;
  };

  it('keeps a see-through part see-through, and fades it from there', () => {
    const f = partFigure(new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.3 }));
    const shell = meshesOf(f)[0]!.material as THREE.MeshStandardMaterial;
    f.setLookOf(0, 1);
    expect(shell.opacity).toBeCloseTo(0.3);
    expect(shell.transparent).toBe(true);
    f.setLookOf(0, 0.5);
    expect(shell.opacity).toBeCloseTo(0.15);
  });

  it('keeps a glowing part glowing, lighting it further when hit and settling back after', () => {
    const f = partFigure(new THREE.MeshStandardMaterial({ emissive: 0x804020 }));
    const core = meshesOf(f)[0]!.material as THREE.MeshStandardMaterial;
    const glow = core.emissive.clone();
    f.setLookOf(0, 1);
    expect(core.emissive.equals(glow)).toBe(true);
    f.setLookOf(1, 1);
    expect(core.emissive.r).toBeGreaterThan(glow.r);
    f.setLookOf(0, 1);
    expect(core.emissive.equals(glow)).toBe(true);
  });

  it("flashes and fades the game's own pieces with the actor", () => {
    const piece = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.4 });
    const f = partFigure(new THREE.MeshStandardMaterial(), (model, keep) => {
      keep(piece);
      model.add(new THREE.Mesh(new THREE.BoxGeometry(), piece));
    });
    expect(meshesOf(f)).toHaveLength(2);
    f.setLookOf(0, 0.5);
    expect(piece.opacity).toBeCloseTo(0.2);
  });
});
