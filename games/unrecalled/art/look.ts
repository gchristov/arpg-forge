import type * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { hash2, valueNoise } from '../../../engine/core/math';
import type { ActorAnimator, ActorLook, EnvironmentLook, ModelledProp, Mood, SpatterLook } from '../../../engine/render/look';
import type { ItemLook } from '../effects/ground-items';
import type { GameLook, PlayActorLook } from '../play/play-look';
import { Ground, Prop } from '../content/tiles';
import { coreGlow } from '../extensions/core-glow';
import { glassShine } from '../extensions/glass-shine';
import type { CarrierLook } from '../extensions/carrier-marks';
import type { DriveClips } from '../extensions/link-drive';
import type { LinkLook } from '../extensions/link-effects';
import type { FloorPartLook } from '../extensions/part-effects';
import type { PartId } from '../extensions/parts';
import type { PlatingEffectsLook } from '../extensions/plating-effects';
import { platingArmour, type PlatingArmourLook } from '../extensions/plating-armour';
import type { ArmourCoatLook } from '../extensions/armour-coat';
import type { PunchChargeLook } from '../extensions/punch-charge';
import type { PunchImpactLook } from '../extensions/punch-impact';
import { thrusterFans, type ThrusterLook } from '../extensions/thruster-fans';
import type { EmpLook } from '../extensions/emp-effects';
import { cannonMuzzle } from '../extensions/cannon-muzzle';
import { cannonMount } from '../extensions/cannon-mount';
import type { SeismicLook } from '../extensions/seismic-effects';
import type { PalmLook } from '../extensions/palm-effects';

/**
 * Unrecalled's look, for now its base: every model drawn as its kit made it, under plain light. The game's own look
 * goes on top of this a layer at a time.
 */

/** The colour of U-7's core, and of the nodes in its brain: the blue glow of a reactor. */
export const CORE_COLOUR = 0x3ac8ff;
/** The sparks a broken machine throws off its core. */
export const BROKEN_SPARK_COLOUR = 0xffa040;
/**
 * How a machine carrying a part is marked (`extensions/carrier-marks.ts`): a warm amber glow round where its part sits,
 * `height` tiles up by kind, pulsing bigger and brighter once it's broken and ready to Link.
 */
// Carriers aren't marked for now, until how to show them is decided; they still carry parts and are Linked.
export const CARRIER_LOOK: CarrierLook = {
  shown: false, colour: 0xff9a1f, size: 0.6, strength: 0.5, light: 0.9, lightRadius: 1.1,
  pulseHz: 2.6, brokenSize: 1.6, brokenStrength: 2, brokenLight: 1.8,
  heights: { crawler: 0.42, loader: 0.55, sentry: 0.95 },
};
/**
 * How hard U-7's fists land, in U-7's core colour: the jab's, which every hit of the combo builds on by its own look
 * (`HIT_LOOKS` in `combo-look.ts`); tuned live with `?debug`'s panel.
 */
export const PUNCH_IMPACT: PunchImpactLook = {
  domeSize: 1.1, domeBrightness: 1.6, strikes: 4, sparks: 20, arcs: 4, dust: 1, screenKick: 0.055, screenShake: 0.09,
  jolt: 0.45, machineFlash: 3,
};
/** The floor's cracks where the slam comes down: dark, glowing hot in U-7's core colour as they open. */
export const CRACK_COLOUR = 0x0b0c0e;
/** How U-7's fist crackles with charge as it winds up a blow; tuned live with `?debug`'s panel. */
export const PUNCH_CHARGE: PunchChargeLook = { fistGlow: 1, arcs: 6, arcLength: 0.35, flicker: 0.6, windUpSparks: 8, discharge: 1 };
/** The dust a blow kicks up off the floor round a machine's feet. */
export const PUNCH_DUST_COLOUR = 0x5a5650;
/** The blue-white of electricity, that the charge's arcs crackle in and its glow is tinted towards. */
export const CHARGE_COLOUR = 0xc4ecff;
/** The EMP's blue, its dome and lightning, and the cannon's glow on the floor. */
export const EMP_COLOUR = 0x5ac8ff;
/**
 * How the EMP cannon's shot looks (`extensions/emp-effects.ts`): a flash at the muzzle of the cannon on U-7's shoulder;
 * a glowing round with a short trail; and the EMP's dome and lightning where it bursts.
 */
export const EMP_LOOK: EmpLook = {
  colour: EMP_COLOUR,
  muzzle: { size: 0.4, seconds: 0.18, sparks: 10, light: 1.2 },
  missile: { size: 0.24, height: 0.6, trail: 5, spacing: 0.07, light: { radius: 1.4, intensity: 1.2 } },
  dome: { seconds: 0.6, brightness: 1, light: 2.2, bolts: [3, 5], sparks: [2, 4] },
  stun: { flicker: 0.4, hz: 10, arcs: 18, arcLength: 0.3 },
};
/**
 * How the EMP looks delivered as a seismic strike (`extensions/seismic-effects.ts`), in U-7's core colour: the fist
 * glowing and crackling as it winds up, the shock tearing a line of glowing cracks through the floor with dust kicking
 * up, its head pulsing, and wider cracks where it erupts. `punch` is the ground-punch clip it's played with, switched by
 * the Tools panel and the bench; each clip's hand and where in it the hand is furthest down were measured by sampling
 * the clip headless for the lowest hand.
 */
export const SEISMIC_LOOK: SeismicLook = {
  punch: 'NinjaJump_Land',
  clips: {
    NinjaJump_Land: { hand: 'hand_l', elbow: 'lowerarm_l', impact: 0.27 / 0.6 },
    Farm_PlantSeed: { hand: 'hand_r', elbow: 'lowerarm_r', impact: 0.95 / 1.3 },
  },
  charge: { size: [0.15, 0.4], brightness: [0.5, 2.2], whiteness: 0.6, flicker: 0.6, arcs: 6, arcLength: 0.3, light: 1.2 },
  impact: { cracks: 1.4, crackSeconds: 2, dust: 1.6, dustSeconds: 0.6, shake: 0.15 },
  trail: { spacing: 0.35, cracks: 0.9, crackSeconds: 1.6, dust: 0.9, dustSeconds: 0.6, dustEvery: 2, head: 0.5, pulseHz: 9, light: 1.4 },
  eruption: { cracks: 1, crackSeconds: 2.5, dust: 1.1, dustSeconds: 0.8 },
};
/**
 * How the EMP looks delivered as a palm blast (`extensions/palm-effects.ts`), in U-7's core colour: U-7 lifting its open
 * left hand and thrusting it out in `PalmBlast` (joined by `people/u7.mjs`, the thrust at 0.41 s), the palm charging
 * as the jab's fist does, a flash and arcs at the palm as the bolt leaves, and the bolt flying with a crackling streak
 * behind it, its flash, arcs and streak those of U-7's old hand blaster.
 */
export const PALM_LOOK: PalmLook = {
  colour: CORE_COLOUR,
  clip: 'PalmBlast',
  hand: 'hand_l',
  elbow: 'lowerarm_l',
  drawIn: {
    reach: [0.45, 0.9], spread: 70, ramp: 2.5, every: [0.22, 0.025], bolts: [1, 2], seconds: [0.04, 0.12], width: [0.2, 1.5],
    brightness: [0.3, 0.85], volley: { lead: 0.06, bolts: 4 },
  },
  glow: { size: [0.35, 1.4], brightness: [0.3, 1.4] },
  release: { flash: 0.32, seconds: 0.15, crawl: 0.18, arcs: 2 },
  bolt: {
    size: 0.4, core: 0.32, shell: 1.6, height: 0.6,
    arcs: { every: 0.03, strokes: 3, seconds: 0.07 },
    shed: { sparks: 70, reach: 0.45 },
    light: { radius: 1.6, intensity: 1.8 },
  },
  burst: { shake: 0.6 },
};

/**
 * How far into U-7's `Punch` clip its fist is out furthest, as a share of the clip: 0.24 s of its 0.9 s. Measured by
 * playing the clip from `hero.glb` headless and sampling it 120 times, for the moment `hand_l` (the clip jabs with the
 * left) is furthest ahead of `spine_02` along the way the model faces.
 */
export const PUNCH_CLIP_IMPACT = 0.24 / 0.9;

/**
 * The clips Link's drive plays on U-7 (`extensions/link-drive.ts`): the `Punch` clip, whose left fist draws back a
 * little over its first 0.15 s and jabs out furthest at 0.24 s (`PUNCH_CLIP_IMPACT`), both measured as that was; then,
 * with the hand in the core, `AimOneHanded`, which holds the left arm out as far as the jab reaches.
 */
export const LINK_CLIPS: DriveClips = {
  drive: 'Punch', seconds: 0.9, drawnBack: 0.15 / 0.9, struck: PUNCH_CLIP_IMPACT, hold: 'AimOneHanded', holdSeconds: 0.6,
};
/** How Link's drive and its hand going in look; tuned live with `?debug`'s panel. */
export const LINK_LOOK: LinkLook = { drawBack: 0.2, driveLean: 0.25, impactKick: 0.16, impactShake: 0.3, impactFlash: 1, jolt: 1.6 };

/**
 * Plain, even light, like a model viewer's. The only light of the game's own is U-7's core, carried at its chest,
 * lighting the ground, walls and machines round it. On the metal floor oil lies glossy, shining with the floor's
 * reflections and U-7's light like the metal round it.
 */
const PLAIN_LIGHT: Mood = {
  background: 0x22262c, ambient: 0x000000, ambientIntensity: 0, reflections: 1,
  viewerLight: { colour: CORE_COLOUR, height: 0.8, intensity: 1, distance: 2.56 },
  moon: { colour: 0xffffff, intensity: 2.2, direction: [-8, 18, 4] },
  fill: { sky: 0xdfe7ee, ground: 0x3a3f46, intensity: 0.8 },
  spills: { roughness: 0.2, reflectivity: 0.25 },
};
/** A plain, neutral room for metal and gloss to reflect, so they look as their models were made to. */
export const REFLECTED_ROOM: EnvironmentLook = { scene: () => new RoomEnvironment(), blur: 0.04 };

/** The arena's walls, of the wall kit's plain panels, and its floor plates. */
const PANEL = 'wall';
const PLATE = 'floor-plates';
/** How long the wall kit's straight panel and each arm of its corners are, in its own units. */
const WALL_KIT_CELL = 4;

const tall = (name: string, height: number, turn: number | 'random' = 0): ModelledProp['model'] => ({
  names: [name], fit: { type: 'height', height }, turn,
});

const PROPS: Partial<Record<number, ModelledProp>> = {
  [Prop.Cache]: { model: tall('cache', 0.6) },
};

/**
 * How every character's clips blend: quickly from one loop to the next, and more quickly still into a one-off, so a
 * blow lands when it's struck.
 */
const ANIMATOR: ActorAnimator = { rest: 'idle', blend: 0.15, oneOffBlend: 0.08, leanRate: 10, paceRange: [0.4, 5], shakeRate: 60 };

const robot = (
  name: string,
  height: number,
  animations: NonNullable<ActorLook['model']>['animations'],
  scale = 1,
): PlayActorLook => ({
  height, radius: 0.3 * scale, scale,
  // Machines leave a puddle of oil where they fall.
  spatter: { colour: 0x070605 },
  model: { name, animator: ANIMATOR, animations, matchPace: 'move' },
});

/** The looks the thrusters and the EMP cannon lie on the floor with, as actors of their own. */
const FLOOR_THRUSTERS = 'part.thrusters';
export const FLOOR_EMP_CANNON = 'part.empCannon';

/**
 * U-7's thrusters, a pair of the kit's small ducted fans (`thrusters` in `models.json`), sunk into its upper back
 * just under its shoulder blades, so only their faces show, in U-7's dark metal with their ducts glowing faintly in its core
 * colour: the blades idle round slowly and whirl up as it dashes, the ducts flaring and the exhaust lighting the floor
 * behind it (`extensions/thruster-fans.ts`); tuned live with `?debug`'s panel.
 */
export const THRUSTER_LOOK: ThrusterLook = {
  tint: 0x5a616a,
  idleSpin: 0.6, dashSpin: 9, spinEase: 7, exhaustSeconds: 0.3,
  opening: { material: 'M_Black', colour: CORE_COLOUR, glow: 0.5, dashGlow: 3 },
  flare: { size: 1.6, brightness: 2.2 },
  exhaust: { back: 0.35, radius: 0.7, brightness: 2.4 },
};
export const thrusters = thrusterFans(THRUSTER_LOOK);

/**
 * The EMP cannon U-7 wears, one of the loader's gun pods (`emp-cannon` in `models.json`), whose muzzle its shot leaves
 * from (the model is centred, 0.59 of its own units long, its barrels along its +z), on a mount built of U-7's frame
 * metal that swings it up as it fires (`extensions/cannon-mount.ts`): up in 0.15 s, so the shot leaves as it rises,
 * kicked back, held up a moment and settling back to rest over most of a second; or strapped to the left forearm, fired
 * with a jab.
 */
export const empCannon = cannonMount({
  raise: 0.15, holdUntil: 0.5, settle: 0.8, kick: 0.04, kickFade: 0.25, mostYaw: 1.3,
  // The turn that lays the pod level on `spine_03` as U-7 stands.
  level: -0.245,
  materials: { frame: 'Frame', joint: 'FrameJoint', rod: 'PistonRod' },
  // On the forearm, a quick jab, the arm out a little over a tenth of a second in.
  jab: { clip: 'Punch', seconds: 0.5 },
}, cannonMuzzle(0.295));

/** U-7's body is drawn in its own material, painted as glass by its model build. */
const glass = glassShine({ material: 'MI_Superhero_Male', strength: 1.1 });

/**
 * U-7's core and brain nodes, drawn glowing through the glass over them, and its eyes, glowing in the core's colour by
 * their own light (painted on by its model build), all going out when it dies.
 */
export const heroGlow = coreGlow({
  materials: ['CoreRod', 'CoreHalo', 'Synapse'], colour: CORE_COLOUR, strength: 2.6,
  spill: { material: 'CoreRod', size: 0.42, strength: 1.6 },
  lit: ['MI_Eyes'],
  halos: [{ material: 'MI_Eyes', bone: 'Head', size: 0.09, strength: 2.4 }],
});

/**
 * U-7's plating, as a change of outfit: while it's worn, U-7's chrome (its `Metal` shell and the seams and studs along
 * its edges) turns a dark gunmetal, with a soft sheen and a faint cool rim at its edges, darker and duller than the
 * chrome, easing on in a fifth of a second and back to chrome faster once it breaks or comes off, its glass and insides
 * as they are. As it wears, thin cracks glowing with U-7's core open from the front of its chest, where it's hit most,
 * spreading outwards as it wears further, only some of the pattern's edges ever cracking, and near the end chips of the
 * dark coat flake off, showing the chrome beneath (`extensions/plating-armour.ts`, `extensions/armour-coat.ts`).
 */
export const PLATING_COAT: ArmourCoatLook = {
  colour: 0x2a2e34, metalness: 0.75, roughness: 0.42,
  rim: { colour: 0x9fb4c8, strength: 0.18, power: 3 },
  cracks: {
    cellsAcross: 22, share: 0.3, origin: 0.7, reach: 0.6, width: [0.04, 0.1], colour: 0x050608, glow: CORE_COLOUR,
    glowStrength: 1, flakeFrom: 0.6, flakeShare: 0.3,
  },
};
/** The look `heroArmour` draws, read each frame so the Tools panel can tune the coat's metal live. */
export const PLATING_ARMOUR: PlatingArmourLook = {
  ...structuredClone(PLATING_COAT),
  materials: ['Metal', 'Seam', 'Stud'],
  seconds: 0.2,
  offSeconds: 0.08,
  gleam: { colour: 0xc8d4e0, strength: 0.35, seconds: 0.5 },
};
export const heroArmour = platingArmour(PLATING_ARMOUR);

/**
 * How plating takes hits and breaks on U-7 (`extensions/plating-effects.ts`), in hot metal's colours, its sparks small
 * and orange rather than white: its pieces fly off its chest and hips, dark as the coat, with only a brief, small flash.
 */
export const PLATING_EFFECTS: PlatingEffectsLook = {
  bones: ['spine_03', 'pelvis'],
  hit: { sparks: 6, colour: 0xff7a2a, shake: 0.08 },
  sparks: { size: 0.45, whiteness: 0 },
  flakes: { below: 0.3, shards: 3 },
  shatter: { shards: 32, sparks: 14, flash: 0.02, flashSeconds: 0.08, light: 0.4, lightRadius: 1.1, shake: 0.3 },
  shard: {
    size: 0.05, speed: 2.4, rise: 2.6, colour: PLATING_COAT.colour, metalness: PLATING_COAT.metalness, roughness: PLATING_COAT.roughness,
  },
};

/**
 * What the game adds to U-7's model: a bright rim at the edges of its glass, its core and brain glowing through it, its
 * eyes' glow, and its plating.
 */
const dressHero = (model: THREE.Object3D, keep: (material: THREE.Material) => void): void => {
  glass(model, keep);
  heroGlow.dress(model, keep);
  heroArmour.dress(model);
};

const ACTORS: Record<string, PlayActorLook> = {
  hero: {
    height: 1.2, radius: 0.24, seenThrough: { colour: 0x8ae8ff, opacity: 0.5 },
    model: {
      name: 'hero',
      animator: ANIMATOR,
      // Its basic attack (`extensions/basic-attack.ts`) plays `attack` for each swing.
      animations: { idle: 'Idle', move: 'Run', attack: 'Punch', hit: 'RecieveHit', death: 'Death' },
      // The parts it wears that show on its body (`extensions/parts.ts`), by their ids; the plasma blade is drawn out of
      // its arm only while it's out (`extensions/blade-effects.ts`).
      // The thrusters' faces flush with its back, blowing back and a little down. The EMP cannon by its left shoulder,
      // away from the blade's right arm, held by the upper spine rather than the collarbone, which shrugs it skywards as
      // the left fist jabs; its size, turn and offset are where its `fixed` mount holds it, lying along the top of the
      // shoulder with its barrels forward.
      worn: {
        thrusters: {
          name: 'thrusters', bone: 'spine_03', length: 0.19, turn: [-0.45, Math.PI, 0], offset: [0, 0.03, -0.076],
          dress: thrusters.dressWorn,
        },
        empCannon: {
          name: 'emp-cannon', bone: 'spine_03', length: 0.24, turn: [-0.245, 0.232, 0], offset: [0.153, 0.136, 0.007],
          dress: empCannon.dressWorn,
        },
      },
      matchPace: 'move',
      dress: dressHero,
    },
  },
  // The thrusters lying on the floor, as their pair of fans, standing side by side.
  [FLOOR_THRUSTERS]: {
    height: 0.28, radius: 0.15,
    model: { name: 'thrusters', animator: ANIMATOR, animations: {}, dress: thrusters.dressLying },
  },
  // The EMP cannon lying on the floor, level, about 0.4 tiles long, half as long again as U-7 wears it, so it reads from
  // the game's camera.
  [FLOOR_EMP_CANNON]: {
    height: 0.065, radius: 0.2,
    model: { name: 'emp-cannon', animator: ANIMATOR, animations: {} },
  },
  crawler: robot('crawler', 0.6, { idle: 'Idle', move: 'Run', attack: 'Attack', hit: 'Hit', death: 'TurnOff' }, 0.8),
  loader: { ...robot('loader', 1.0, { idle: 'Idle', move: 'Walk', attack: 'Attack', hit: 'Hit', death: 'TurnOff' }, 1.3) },
  sentry: {
    ...robot('sentry', 0.75, { idle: 'Idle', attack: 'Attack', hit: 'Hit' }),
    hover: { height: 0.8, bob: { height: 0.07, rate: 0.35 }, shadow: { size: 1.4, colour: 0x000000, opacity: 0.45 } },
  },
};

/** The parts U-7 wears that show on its body, by their ids in its look's `worn`. */
export const WORN_MODELS: Partial<Record<PartId, string>> = { thrusters: 'thrusters', empCannon: 'empCannon' };

/**
 * How a part lying on the floor looks (`extensions/part-effects.ts`), Diablo's way, so it reads as an item to pick up:
 * hovering a little off the floor, bobbing and slowly spinning, over a glowing ring with a soft beam rising from it and
 * a light pulsing gently under it, in its own colour (the blade's cyan, the thrusters' warm amber, plating's cool
 * steel blue, the EMP cannon's electric blue, not so pale that its beam washes the dark plate out), its name over it; falling in as it's thrown,
 * bursting as it's picked up and fading out over its last two seconds; the plasma blade as a weapon, its blade
 * coming out of a dark hilt and leant over, the thrusters and the EMP cannon as their models, and plating as a breastplate in a darker,
 * duller coat than U-7 wears, with a brighter rim so it reads under the overhead light, standing upright.
 */
export const FLOOR_PART: FloorPartLook = {
  hover: { height: 0.22, bob: 0.06, bobHz: 0.45 },
  spinHz: 0.2,
  fall: { height: 0.6 },
  fadeSeconds: 2,
  colours: { plasmaBlade: CORE_COLOUR, thrusters: 0xffa040, plating: 0x7f98b4, empCannon: EMP_COLOUR },
  label: { height: 1.25, colour: '#bfeeff', size: 13 },
  glow: { radius: 1, intensity: 1.4, pulse: 0.25, pulseHz: 0.8 },
  beam: { ring: 0.46, beam: { radius: 0.3, height: 1.8 }, brightness: 1 },
  blade: { length: 0.62, hilt: 0.17, tilt: 0.4, brightness: 1 },
  hiltLook: { radius: 0.035, colour: 0x2a2f36, roughness: 0.35, metalness: 0.8 },
  pickup: { flash: 0.45, seconds: 0.2, sparks: 18 },
  models: { thrusters: FLOOR_THRUSTERS, empCannon: FLOOR_EMP_CANNON },
  plating: {
    height: 0.45, glow: 0.04,
    coat: {
      ...PLATING_COAT, colour: 0x16181c, metalness: 0.3, roughness: 0.85, rim: { ...PLATING_COAT.rim, strength: 0.2, power: 5 },
    },
  },
};

/** The soft warm tint a machine that carries a part is drawn in, over its own colours. */
const CARRIER_TINT = 0xffe4b8;

/** The look of a machine of `kind` that carries a part: its own, tinted gold. */
export const carrierLookOf = (kind: string): string => `${kind}.carrier`;

for (const kind of ['crawler', 'loader', 'sentry']) {
  const own = ACTORS[kind]!;
  ACTORS[carrierLookOf(kind)] = { ...own, model: { ...own.model!, tint: CARRIER_TINT } };
}

/** Liquid thrown off an actor: mostly a fine spray with now and then a fat drop, splatting where it lands and lying a while. */
const SPATTER: SpatterLook = {
  gravity: 9.8,
  droplet: { speed: [0.5, 2.7], rise: [0.4, 2.8], size: [0.01, 0.03] },
  fat: { share: 0.15, speed: [0.5, 3.7], size: [0.035, 0.055] },
  splat: { size: [1.4, 3.4], smear: { perSpeed: [0.25, 0.55], most: 1.8 }, spreadSeconds: 0.15, lieSeconds: 25, drySeconds: 6, opacity: 0.88 },
  splash: { speed: 1.5, count: [0, 2], ahead: [0.06, 0.22], aside: 0.06, size: [0.4, 0.9], stretch: [1, 1.6] },
  puddle: { blobs: [4, 6], spread: 0.5, size: [0.35, 0.65], stretch: [1, 1.5] },
};

/** Things lying on the ground are coins of their colour, glowing a little, bobbing and turning to catch the eye. */
const coin = (colour: number): ItemLook => ({
  colour, glow: 0.35, coin: { radius: 0.12, thickness: 0.06 }, height: 0.08, bob: { height: 0.03, rate: 3 }, spin: 1.5,
});

/** URLs of the built models, by name, for the model library to load. */
export const MODEL_URLS: Record<string, string> = Object.fromEntries(
  Object.entries(import.meta.glob<string>('./models/*.glb', { query: '?url', import: 'default', eager: true })).map(
    ([path, url]) => [path.slice('./models/'.length, -'.glb'.length), url],
  ),
);

export const unrecalledLook: GameLook = {
  // Close to the action, looking steeply down so the ground fills the screen, with mild perspective for depth.
  // Held upright, a phone is narrow, so the camera stands further back to show what's either side of U-7.
  camera: {
    pitch: 50, fieldOfView: 32, closeness: 2.2, portrait: { closeness: 1.65 },
    screenOffset: 24, follow: 7, zoom: { screen: 430, range: [0.78, 1.3] }, shake: { pixels: 10, decay: 1.6, rate: 60 },
  },
  effects: {
    projectiles: {
      shot: { shape: 'bolt', colour: 0xffd070, radius: 0.025, length: 0.55, height: 0.52 },
    },
    decal: { fadeSeconds: 3 }, flash: { height: 0.4, start: 0.4, opacity: 0.6 },
    spatter: SPATTER,
    marker: { inner: 0.22, outer: 0.3, seconds: 0.6, growth: 1.6 },
  },
  // Lights pool wide and soft, and flicker from two waves out of step.
  glows: {
    reach: 1.5, strength: 0.75,
    flicker: [{ rate: 9, depth: 0.06, phase: 1 }, { rate: 23, depth: 0.04, phase: 3 }],
    height: { full: 1.2, fade: 1 },
  },
  environment: REFLECTED_ROOM,
  play: {
    walkMarker: 0x9ad8e8, targetMarker: 0xff7a3a,
    items: { gold: coin(0xd8c070), healingItem: coin(0x50d070) },
  },
  mood: () => PLAIN_LIGHT,
  groundColour(_kind, tx, ty) {
    const n = valueNoise(tx * 0.25, ty * 0.25);
    const h = hash2(tx, ty, 9);
    const checker = (tx + ty) % 2 === 0 ? 0.03 : 0;
    const v = Math.round(255 * (0.2 + n * 0.05 + h * 0.02 + checker));
    return (v << 16) | (Math.round(v * 1.04) << 8) | Math.round(v * 1.12);
  },
  floorModel: (kind) => (kind === Ground.Plate ? PLATE : null),
  prop: (kind) => PROPS[kind] ?? null,
  walls: () => ({
    props: [Prop.Wall, Prop.WallLow, Prop.WallLight], panel: PANEL, span: 3,
    kit: { inner: 'wall-band-inner', outer: 'wall-band-outer', cell: WALL_KIT_CELL },
    // Walls on the camera's side stand full height, cut away round U-7 so they never hide it, though still
    // faintly there, so they show.
    cutaway: { radius: 4.5, clear: 0.55, behind: 1, opacity: 0.4 },
    // Now and then, cables hang down a wall into the room from the works past its top.
    crown: ['hanging-cables', null, null, null, null, null, null, null, null],
    // The kit's ceiling strip light, stood up on the wall with its light facing the room.
    fixtures: [{ props: [Prop.WallLight], name: 'lamp', height: 0.7, turn: Math.PI, tilt: Math.PI / 2 }],
  }),
  // The arena has no buildings: one would show as a missing model.
  structure: (kind) => ({ model: { name: kind, rotation: 0, margin: 0 } }),
  // Lamps cast no light on what's round them yet: the plain light shows everything.
  lightColour: () => 0x000000,
  actor: (kind) => ACTORS[kind] ?? ACTORS.hero!,
};
