import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { hash2, valueNoise } from '../../../engine/core/math';
import type {
  ActorAnimator, ActorLook, BuildingKit, EnvironmentLook, ModelledProp, Mood, SpatterLook,
} from '../../../engine/render/look';
import type { ItemLook } from '../effects/ground-items';
import type { GameLook, PlayActorLook, PlayPropLook, PlayStructureLook } from '../play/play-look';
import { WEAPON_NAMES } from '../content/hero';
import { Ground, Prop } from '../content/tiles';
import { coreGlow } from '../extensions/core-glow';
import { glassShine } from '../extensions/glass-shine';
import type { CarrierLook } from '../extensions/carrier-marks';
import type { DriveClips } from '../extensions/link-drive';
import type { LinkLook } from '../extensions/link-effects';
import type { PunchChargeLook } from '../extensions/punch-charge';
import type { PunchImpactLook } from '../extensions/punch-impact';

/**
 * Unrecalled's look, for now its base: every model drawn as its kit made it, under plain light. The game's own look
 * goes on top of this a layer at a time.
 */

const colour = new THREE.Color();

/** The colour of U-7's core, and of the nodes in its brain: the blue glow of a reactor. */
export const CORE_COLOUR = 0x3ac8ff;
/** The sparks a broken machine throws off its core. */
export const BROKEN_SPARK_COLOUR = 0xffa040;
/**
 * How a machine carrying a part is marked (`extensions/carrier-marks.ts`): a warm amber glow round where its part sits,
 * `height` tiles up by kind, pulsing bigger and brighter once it's broken and ready to Link.
 */
export const CARRIER_LOOK: CarrierLook = {
  colour: 0xff9a1f, size: 0.6, strength: 0.5, light: 0.9, lightRadius: 1.1,
  pulseHz: 2.6, brokenSize: 1.6, brokenStrength: 2, brokenLight: 1.8,
  heights: { crawler: 0.42, loader: 0.55, sentry: 0.95 },
};
/** How hard U-7's fists land, in U-7's core colour; tuned live with `?debug`'s panel. */
export const PUNCH_IMPACT: PunchImpactLook = {
  domeSize: 1.3, domeBrightness: 1.6, strikes: 4, sparks: 28, arcs: 5, dust: 1, screenKick: 0.055, screenShake: 0.09,
  jolt: 0.45, machineFlash: 3,
};
/** How U-7's fist crackles with charge as it winds up a blow; tuned live with `?debug`'s panel. */
export const PUNCH_CHARGE: PunchChargeLook = { fistGlow: 1, arcs: 6, arcLength: 0.35, flicker: 0.6, windUpSparks: 8, discharge: 1 };
/** The dust a blow kicks up off the floor round a machine's feet. */
export const PUNCH_DUST_COLOUR = 0x5a5650;
/** The blue-white of electricity, that the charge's arcs crackle in and its glow is tinted towards. */
export const CHARGE_COLOUR = 0xc4ecff;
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
 * Plain, even light, like a model viewer's, on every level. The only light of the game's own is U-7's core, carried
 * at its chest, lighting the ground, walls and machines round it.
 */
const PLAIN_LIGHT: Mood = {
  background: 0x22262c, ambient: 0x000000, ambientIntensity: 0, reflections: 1,
  viewerLight: { colour: CORE_COLOUR, height: 0.8, intensity: 1, distance: 2.56 },
  moon: { colour: 0xffffff, intensity: 2.2, direction: [-8, 18, 4] },
  fill: { sky: 0xdfe7ee, ground: 0x3a3f46, intensity: 0.8 },
};
/** A plain, neutral room for metal and gloss to reflect, so they look as their models were made to. */
export const REFLECTED_ROOM: EnvironmentLook = { scene: () => new RoomEnvironment(), blur: 0.04 };

/** On metal floors oil lies glossy, shining with the floor's reflections and U-7's light like the metal round it. */
const ON_METAL: Mood = { ...PLAIN_LIGHT, spills: { roughness: 0.2, reflectivity: 0.25 } };

const hsl = (h: number, s: number, l: number): number => colour.setHSL(h / 360, s / 100, l / 100).getHex();

/** Each level's own walls and floor plates, so the player always knows where they are. */
const FLOOR_STYLES: Record<string, { panel: string; plate: string | null }> = {
  rustbelt: { panel: 'wall', plate: null },
  workshop: { panel: 'wall', plate: 'floor-metal' },
  tradingPost: { panel: 'wall-astra', plate: 'floor-plates' },
  pumphouse: { panel: 'wall-divided', plate: 'floor-dark' },
  depotOffice: { panel: 'wall-window', plate: 'floor-metal' },
  intake: { panel: 'wall', plate: 'floor-plates' },
  sorting: { panel: 'wall-astra', plate: 'floor-metal' },
  gallery: { panel: 'wall-window', plate: 'floor-dark' },
  arena: { panel: 'wall', plate: 'floor-plates' },
  lab: { panel: 'wall', plate: 'floor-plates' },
  upriver: { panel: 'wall', plate: null },
  control: { panel: 'wall-divided', plate: 'floor-squares' },
};
/** Each wall style's corner pieces, from the same kit, so walls turn in the style they're built in. */
const KIT_CORNERS: Record<string, { inner: string; outer: string }> = {
  'wall': { inner: 'wall-band-inner', outer: 'wall-band-outer' },
  'wall-astra': { inner: 'wall-astra-inner', outer: 'wall-astra-outer' },
  'wall-divided': { inner: 'wall-astra-inner', outer: 'wall-astra-outer' },
  'wall-window': { inner: 'wall-window-inner', outer: 'wall-window-outer' },
};
const styleOf = (levelId: string) => FLOOR_STYLES[levelId] ?? FLOOR_STYLES.intake!;
/**
 * The wall kit's own units: a straight panel and each arm of a corner are 4 long, and its doorway frame stands a little
 * taller than its walls, which are 3 high, so it reads as the way through.
 */
const WALL_KIT = { cell: 4, doorHeight: 3 * 1.15 };

const tall = (name: string, height: number, turn: number | 'random' = 0): ModelledProp['model'] => ({
  names: [name], fit: { type: 'height', height }, turn,
});

const PROPS: Partial<Record<number, PlayPropLook>> = {
  // Smelting tanks, lit from inside by their molten light.
  [Prop.Furnace]: { height: 0.9, model: tall('tank', 1.5, 'random') },
  [Prop.Crate]: { height: 0.7, model: tall('crate', 0.75, 'random') },
  [Prop.Barrel]: { height: 0.8, model: tall('barrel', 0.85, 'random') },
  [Prop.Locker]: { height: 1.3, model: tall('locker', 1.3) },
  [Prop.Shelves]: { height: 1.3, model: tall('shelves', 1.3, Math.PI / 2) },
  [Prop.Desk]: { height: 0.6, model: tall('desk', 0.65) },
  [Prop.Column]: { height: 1.8, model: tall('column', 1.9) },
  [Prop.Chair]: { height: 0.8, model: tall('chair', 0.8, 'random') },
  // A rack a delivery unit stands in while it charges; this one's empty.
  [Prop.Cradle]: { height: 2.2, model: tall('cradle', 2.3) },
  [Prop.Stairs]: { height: 1, model: { names: ['stairs'], fit: { type: 'box', width: 0.95, height: 1.1, depth: 1.6 }, turn: Math.PI } },
  [Prop.Cache]: { height: 0.5, model: tall('cache', 0.6) },
  // The dead power pylon the camp grew up under.
  [Prop.Pylon]: { height: 5, model: tall('turbine', 5.5) },
  // Old shipping containers and cargo, stacked where they were dropped.
  [Prop.Containers]: { height: 1, model: { names: ['containers-1', 'containers-2', 'containers-3'], fit: { type: 'footprint', width: 1.1, depth: 1.1 }, turn: 'random' } },
  [Prop.Cargo]: { height: 0.9, model: { names: ['cargo'], fit: { type: 'footprint', width: 1, depth: 1 }, turn: 'random' } },
  [Prop.Scaffold]: { height: 3, model: { names: ['scaffold'], fit: { type: 'footprint', width: 1.5, depth: 1.5 } } },
  [Prop.Truck]: { height: 1, model: { names: ['truck'], fit: { type: 'footprint', width: 1.3, depth: 2.6 } } },
  [Prop.Crane]: { height: 2, model: { names: ['crane'], fit: { type: 'footprint', width: 2.4, depth: 2.4 } } },
  [Prop.PumpRig]: { height: 3, model: { names: ['drill'], fit: { type: 'footprint', width: 2.4, depth: 2.4 } } },
  [Prop.Tank]: { height: 1.5, model: tall('tank', 1.6) },
  [Prop.FireBarrel]: {
    height: 0.8, model: tall('fire-barrel', 0.8),
    flame: { height: 0.7, size: 0.45, colour: 0xff6a18 },
  },
  // Big crates of salvage the camp is sorting.
  // The wild edge of the camp: dead trees and rocks block the way, weeds and pebbles don't.
  [Prop.DeadTree]: { height: 2.6, model: { names: ['dead-tree-1', 'dead-tree-2', 'dead-tree-3'], fit: { type: 'height', height: 2.8 }, turn: 'random' } },
  [Prop.Rock]: { height: 0.7, model: { names: ['rock-1', 'rock-2', 'rock-3'], fit: { type: 'width', width: 1.1 }, turn: 'random' } },
  [Prop.GrassTall]: { height: 0.5, model: { names: ['grass-tall'], fit: { type: 'height', height: 0.55 }, turn: 'random' } },
  [Prop.GrassShort]: { height: 0.3, model: { names: ['grass-short'], fit: { type: 'height', height: 0.3 }, turn: 'random' } },
  [Prop.Pebbles]: { height: 0.1, model: { names: ['pebbles'], fit: { type: 'width', width: 0.45 }, turn: 'random' } },
  [Prop.Post]: { height: 1.2, model: tall('post', 1.2) },
  [Prop.Computer]: { height: 0.9, model: tall('computer', 0.95) },
};

/** Windows in every other piece on the ground, and every piece above, on the sides the camera sees. */
const WINDOWS = { ground: 2, upper: 1 };
const windowOf = (name: string): BuildingKit['window'] => ({ name, every: WINDOWS });
/** Things stand on about half the roof plates, so roofs look used without being crowded. */
const roofProps = (...pieces: NonNullable<BuildingKit['roofProps']>['pieces']): BuildingKit['roofProps'] => ({ pieces, share: 0.45, turn: 'quarters' });
/** Lit windows cast a soft pool of their light on the ground just outside, flickering a little. */
const windowLight = (colour: string) => ({ colour, out: 0.6, radius: 1.3, intensity: 0.45, flicker: 0.3 });
/** The light inside fills each block from just inside its walls. */
const inside = (colour: number) => ({ colour, inset: 0.3 });

/** The town's buildings, put together from the Foundry's own wall kit, as salvage from it would be. */
const TOWN_KIT: BuildingKit = {
  span: 2,
  wall: ['town-wall-astra'],
  window: windowOf('town-window-astra'),
  top: 'town-top',
  rail: { name: 'town-rail', inset: 0.12 },
  door: { name: 'town-door', width: 1.3, height: 1.9 },
  corner: 'town-column',
  roof: 'town-roof',
  roofProps: roofProps('roof-vent', 'roof-fan'),
  inside: inside(0x6a4420),
  glass: { material: 'M_Glass', colour: 0xd89a50, light: windowLight('amber') },
};
/** A lit sign over the door of the town's buildings. */
const SIGN: NonNullable<PlayStructureLook['sign']> = { colour: 0xffb050, width: 1.3, height: 0.26, above: 0.2 };

/** A building of the town's kit, with the town's sign over its door unless given another, or null for none. */
const building = (kit: Partial<BuildingKit>, sign: PlayStructureLook['sign'] | null = SIGN): PlayStructureLook => ({
  kit: { ...TOWN_KIT, ...kit }, ...(sign && { sign }),
});

// Each building has its own clutter on the roof, so the town doesn't read as one building three times.
const STRUCTURES: Record<string, PlayStructureLook> = {
  workshop: building({
    roofProps: roofProps({ name: 'solar-roof', width: 1.8 }, 'roof-vent'),
  }, { ...SIGN, colour: 0x6ad8ff }),
  tradingPost: building({
    wall: ['town-wall-band', 'town-wall-band-broken'], window: windowOf('town-window'),
    roofProps: roofProps({ name: 'cargo-roof', width: 1.8 }, 'roof-fan'),
  }),
  pumphouse: building({
    roofProps: roofProps({ name: 'tank', width: 1.1 }, 'roof-vent'),
    wall: ['town-wall-band-broken'],
    window: windowOf('town-window'),
    inside: inside(0x2a3a40),
    glass: { material: 'M_Glass', colour: 0x7ab8c8, light: windowLight('cyan') },
  }, null),
  // The Assembly, upriver, where the Foundry's machines are made, U-7 among them: dark windows and no sign, since its
  // lights only come on, storey by storey, as the story ends.
  assembly: building({
    wall: ['town-wall-band', 'town-wall-astra'], window: windowOf('town-window-astra'),
    roofProps: roofProps({ name: 'tank', width: 1.1 }, { name: 'cargo-roof', width: 1.8 }, 'roof-fan'),
    // Dark until the game lights them (`extensions/assembly-wakes.ts`), and casting no light of their own.
    inside: inside(0x050608), glass: { material: 'M_Glass', colour: 0x000000 },
  }, null),
};

/** The colour the Assembly's windows glow once lit. */
export const ASSEMBLY_WINDOWS = 0xffc070;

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
  // Machines bleed oil when cut into, and leave a puddle of it where they fall.
  spatter: { colour: 0x070605 },
  model: { name, animator: ANIMATOR, animations, matchPace: 'move' },
});

/** U-7's body is drawn in its own material, painted as glass by its model build. */
const glass = glassShine({ material: 'MI_Superhero_Male', strength: 1.1 });

/** U-7's core and brain nodes, drawn glowing through the glass over them, going out when it dies. */
export const heroGlow = coreGlow({
  materials: ['CoreRod', 'CoreHalo', 'Synapse'], colour: CORE_COLOUR, strength: 2.6,
  spill: { material: 'CoreRod', size: 0.42, strength: 1.6 },
});

/**
 * What the game adds to U-7's model, in the world and in its portrait: a bright rim at the edges of its glass, and its
 * core and brain glowing through it.
 */
export const dressHero = (model: THREE.Object3D, keep: (material: THREE.Material) => void): void => {
  glass(model, keep);
  heroGlow.dress(model, keep);
};

const ACTORS: Record<string, PlayActorLook> = {
  hero: {
    height: 1.2, radius: 0.24, seenThrough: { colour: 0x8ae8ff, opacity: 0.5 },
    // Leaning into a cut, the chainsaw buzzing in its hands.
    channelPose: { lean: 0.18, buzz: 0.012 },
    model: {
      name: 'hero',
      animator: ANIMATOR,
      // Its basic attack (`extensions/basic-attack.ts`) plays `attack` for each swing.
      animations: { idle: 'Idle', move: 'Run', attack: 'Punch', cast: 'Shoot_OneHanded', hit: 'RecieveHit', death: 'Death' },
      holding: {
        // Built into its hand: it holds one arm out at the machine while it shoots, and strikes bare-handed (`blast-effects.ts`).
        blaster: { animations: { channel: 'AimOneHanded' } },
        // At rest the chainsaw hangs at U-7's side; it's held out ahead in both hands while cutting, and
        // revved with a jab at thin air.
        chainsaw: {
          // Moved so its rear handle, not the middle of its body, sits in the palm.
          held: {
            name: 'chainsaw', bone: 'hand_r', length: 0.65, turn: [0, Math.PI / 2, Math.PI / 2], offset: [0, 0.17, -0.026],
          },
          animations: { idle: 'IdleLoop', attack: 'PunchCross', channel: 'PistolIdle' },
        },
      },
      matchPace: 'move',
      dress: dressHero,
    },
  },
  crawler: robot('crawler', 0.6, { idle: 'Idle', move: 'Run', attack: 'Attack', hit: 'Hit', death: 'TurnOff' }, 0.8),
  loader: { ...robot('loader', 1.0, { idle: 'Idle', move: 'Walk', attack: 'Attack', hit: 'Hit', death: 'TurnOff' }, 1.3) },
  sentry: {
    ...robot('sentry', 0.75, { idle: 'Idle', attack: 'Attack', hit: 'Hit' }),
    hover: { height: 0.8, bob: { height: 0.07, rate: 0.35 }, shadow: { size: 1.4, colour: 0x000000, opacity: 0.45 } },
  },
  foreman: { height: 1.25, radius: 0.26, model: { name: 'foreman', animator: ANIMATOR, animations: { idle: 'Idle' } } },
  trader: { height: 1.15, radius: 0.24, model: { name: 'trader', animator: ANIMATOR, animations: { idle: 'Idle' } } },
  tinker: { height: 1.15, radius: 0.24, model: { name: 'tinker', animator: ANIMATOR, animations: { idle: 'Idle' } } },
  orderEngine: {
    ...robot('order-engine', 2.1, { idle: 'Idle', move: 'Walk', attack: 'Punch', cast: 'Jump', hit: 'HitRecieve_1', death: 'Death' }, 2.0),
  },
};

/** URLs of the built models, by name, for the model library to load. */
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

export const MODEL_URLS: Record<string, string> = Object.fromEntries(
  Object.entries(import.meta.glob<string>('./models/*.glb', { query: '?url', import: 'default', eager: true })).map(
    ([path, url]) => [path.slice('./models/'.length, -'.glb'.length), url],
  ),
);

/** The machines that look U-7 over (`extensions/calm-machines.ts`): the height of the eye each one's beam comes from, in tiles. */
export const SCANNER_EYES: Readonly<Record<string, number>> = { loader: 0.75, sentry: 1.15, orderEngine: 1.8 };
/** The colour of their scanning beams. */
export const SCAN_COLOUR = 0xff3a2a;

export const unrecalledLook: GameLook = {
  // Close to the action, looking steeply down so the ground fills the screen, with mild perspective for depth.
  // Held upright, a phone is narrow, so the camera stands further back to show what U-7 can shoot either side of it.
  camera: {
    pitch: 50, fieldOfView: 32, closeness: 2.2, portrait: { closeness: 1.65 },
    screenOffset: 24, follow: 7, zoom: { screen: 430, range: [0.78, 1.3] }, shake: { pixels: 10, decay: 1.6, rate: 60 },
  },
  effects: {
    projectiles: {
      skill: { shape: 'orb', colour: 0x8ae8ff, radius: 0.15, height: 0.52 },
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
    guide: {
      name: 0xd8e4e8,
      arrow: {
        colour: 0xffb050, ring: 1.3, length: 0.6, chevron: { spread: 0.85, notch: 0.45 },
        opacity: [0.45, 0.85], pulsesPerSecond: 0.7, turnSeconds: 0.3,
      },
    },
    items: { gold: coin(0xd8c070), healingItem: coin(0x50d070), weapon: coin(0xe0782a) },
    skillLight: 0x6ad8ff, bossLight: 0xff9a50, lightning: 0x5ac8ff,
    explosion: { flash: 0x8ae8ff },
  },
  mood: (levelId) => (FLOOR_STYLES[levelId]?.plate ? ON_METAL : PLAIN_LIGHT),
  groundColour(kind, tx, ty) {
    const n = valueNoise(tx * 0.25, ty * 0.25);
    const h = hash2(tx, ty, 9);
    // Outdoors, colours drift slowly across the ground so it reads as earth rather than tiles.
    const soft = valueNoise(tx * 0.16 + 11, ty * 0.16);
    switch (kind) {
      case Ground.Water:
        return hsl(206 + soft * 8, 55, 13 + soft * 5);
      case Ground.Mud:
        return hsl(28 + soft * 6, 22, 15 + soft * 5 + h * 1.5);
      case Ground.Dirt:
        return hsl(30 + soft * 8, 20 + soft * 6, 20 + soft * 6 + h * 1.5);
      case Ground.DeadGrass:
        return hsl(48 + soft * 18, 18 + soft * 8, 21 + soft * 6 + h * 1.5);
      case Ground.Path:
        return hsl(34 + soft * 5, 24, 34 + soft * 5 + h * 2);
      case Ground.Pad:
        // An old concrete pad, stained and cracked.
        return hsl(212, 8, 36 + soft * 5 + h * 2 - (h > 0.93 ? 6 : 0));
      default: {
        const checker = (tx + ty) % 2 === 0 ? 0.03 : 0;
        const l = kind === Ground.Grime ? 0.14 : 0.2;
        const v = Math.round(255 * (l + n * 0.05 + h * 0.02 + checker));
        return (v << 16) | (Math.round(v * 1.04) << 8) | Math.round(v * 1.12);
      }
    }
  },
  floorModel: (kind, levelId) => (kind === Ground.Plate ? styleOf(levelId).plate : null),
  prop: (kind) => PROPS[kind] ?? null,
  walls: (levelId) => ({
    props: [Prop.Wall, Prop.WallLow, Prop.WallLight, Prop.WallAlarm], panel: styleOf(levelId).panel, span: 3,
    // Every doorway gets the kit's frame, so the ways in and out are clear.
    kit: { ...KIT_CORNERS[styleOf(levelId).panel]!, cell: WALL_KIT.cell, door: { name: 'door', height: WALL_KIT.doorHeight } },
    // Walls on the camera's side stand full height, cut away round U-7 so they never hide it, though still
    // faintly there, so they and the doorways in them show.
    cutaway: { radius: 4.5, clear: 0.55, behind: 1, opacity: 0.4 },
    partitions: [Prop.Partition],
    // Now and then, cables hang down a wall into the room from the works past its top.
    crown: ['hanging-cables', null, null, null, null, null, null, null, null],
    // The kit's ceiling strip light, stood up on the wall with its light facing the room.
    fixtures: [
      { props: [Prop.WallLight], name: 'lamp', height: 0.7, turn: Math.PI, tilt: Math.PI / 2 },
      // Alarm beacons sit high on the wall, dark until the floor turns.
      { props: [Prop.WallAlarm], name: 'beacon', height: 1.6, turn: Math.PI, tilt: Math.PI / 2 },
    ],
  }),
  structure: (kind) => STRUCTURES[kind] ?? STRUCTURES.workshop!,
  // Lamps and windows cast no light on what's round them yet: the plain light shows everything.
  lightColour: () => 0x000000,
  actor: (kind) => ACTORS[kind] ?? ACTORS.hero!,
};
