import type { AimLook } from '../effects/aim-marker';
import type * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { hash2, valueNoise } from '../../../engine/core/math';
import type { ActorAnimator, ActorLook, EnvironmentLook, ModelledProp, Mood, SpatterLook } from '../../../engine/render/look';
import type { ItemLook } from '../effects/ground-items';
import type { GameLook, PlayActorLook } from '../play/play-look';
import { Ground, Prop } from '../content/tiles';
import { coreGlow } from '../extensions/core-glow';
import { glassShine } from '../extensions/glass-shine';
import type { DriveClips } from '../extensions/link-drive';
import type { CoreLook, LinkLook } from '../extensions/link-effects';
import type { FloorPartLook } from '../extensions/part-effects';
import type { PartId } from '../extensions/parts';
import type { PlatingEffectsLook } from '../extensions/plating-effects';
import { platingArmour, type PlatingArmourLook } from '../extensions/plating-armour';
import type { ArmourCoatLook } from '../extensions/armour-coat';
import type { PunchChargeLook } from '../extensions/punch-charge';
import type { PunchImpactLook } from '../extensions/punch-impact';
import { thrusterFans, type ThrusterLook } from '../extensions/thruster-fans';
import type { EmpLook } from '../extensions/emp-effects';
import type { CrowdReturnLook } from '../extensions/crowd-effects';
import type { WreckLook } from '../extensions/wreck-effects';
import type { MachineDebrisLook } from '../extensions/debris-effects';
import type { FallLook } from '../play/falls';
import type { HeadTurnLook } from '../play/head-turns';
import type { WreckBodyLook } from '../play/wreck-bodies';
import type { AllyLook } from '../extensions/ally-effects';
import type { PalmLook } from '../extensions/palm-effects';
import type { HeatColours } from '../extensions/heat-colour';
import { heroHeat, type HeroHeatLook } from '../extensions/hero-heat';
import type { VapourLook } from '../extensions/heat-effects';

/**
 * Unrecalled's look, for now its base: every model drawn as its kit made it, under plain light. The game's own look
 * goes on top of this a layer at a time.
 */

/** The colour of U-7's core, and of the nodes in its brain: the blue glow of a reactor. */
export const CORE_COLOUR = 0x3ac8ff;
/** U-7's core as it heats, draining its energy: its own blue while full, amber half drained, red-orange once empty. */
export const HEAT_COLOURS: HeatColours = { cool: CORE_COLOUR, warm: 0xffa830, hot: 0xff4a1c };
/** The amber sparks a machine throws as it's salvaged. */
export const WRECK_SPARK_COLOUR = 0xffa040;
/**
 * Where a wrecked machine's core sits, by kind, for Link's hand to drain, and the warm amber its light drains in; the
 * sentry's as it lies on the floor, fallen from where it floated.
 */
export const MACHINE_CORES: CoreLook = { colour: 0xff9a1f, heights: { crawler: 0.42, loader: 0.55, sentry: 0.2, tracker: 0.45, lancer: 0.5, armouredCrawler: 0.94 } };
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
/**
 * A machine salvaged as it dies tears open in a quick white-blue flash and amber sparks flying to U-7; its wreck crumbles in a
 * small puff of the floor's dust.
 */
export const WRECK_LOOK: WreckLook = {
  flash: 0.7, flashColour: CORE_COLOUR, flashSeconds: 0.18, sparks: 16, sparkColour: WRECK_SPARK_COLOUR, sparkHeight: 0.35,
  dustSize: 1.4, dustColour: PUNCH_DUST_COLOUR, dustSeconds: 0.7,
  shortsPerSecond: 1.1, shortSparks: 3,
};
/**
 * Machines shedding metal as they fight (`extensions/debris-effects.ts`): a hit breaks off a gentle few chips and
 * slivers of their dark metal from about their middle, flying away from U-7, two more on a crit; dying, a few more burst
 * off all round. Each tumbles, bounces once softly, lies a moment and sinks away, all gone in about 1.5 to 2 seconds.
 */
export const MACHINE_DEBRIS: MachineDebrisLook = {
  hit: { pieces: [1, 3], critExtra: 2, spread: 0.9 },
  death: { pieces: [6, 10] },
  fromHeight: 0.5,
  piece: {
    size: [0.035, 0.1], width: [0.25, 0.7], thickness: 0.12,
    colour: 0x3a3e44, metalness: 0.85, roughness: 0.4,
    speed: [0.8, 2], rise: [0.6, 2], spin: [5, 12], gravity: 9.8, bounce: 0.3,
    lie: [0.8, 1.2], sink: 0.4,
  },
};
/** The blue-white of electricity, that the charge's arcs crackle in and its glow is tinted towards. */
export const CHARGE_COLOUR = 0xc4ecff;
/** The EMP's blue, its dome and lightning, and the palm blast's on the floor. */
export const EMP_COLOUR = 0x5ac8ff;
/**
 * A crowd coming back (`extensions/crowd-effects.ts`): a brief dome of charge-white energy over it, a little past its
 * furthest machine, and each machine flashing as it appears.
 */
export const CROWD_RETURN_LOOK: CrowdReturnLook = {
  colour: CHARGE_COLOUR, seconds: 0.7, brightness: 1.2, margin: 0.8, glow: 3, glowSeconds: 0.5,
};

/** How the palm blast's EMP looks where it bursts (`extensions/emp-effects.ts`): its dome and lightning. */
/** How the palm blast shows where it will burst while it's aimed (`effects/aim-marker.ts`), in the HUD's cyan. */
export const AIM_LOOK: AimLook = { colour: 0x19e6ff, reachOpacity: 0.3, landingOpacity: 0.75, reachWidth: 0.012, landingWidth: 0.025 };
export const EMP_LOOK: EmpLook = {
  colour: EMP_COLOUR,
  dome: { seconds: 0.6, brightness: 1, light: 2.2, bolts: [3, 5], sparks: [2, 4] },
  stun: { flicker: 0.4, hz: 10, arcs: 18, arcLength: 0.3 },
};
/**
 * How the palm blast looks (`extensions/palm-effects.ts`), in U-7's core colour: U-7 lifting its open left hand and
 * thrusting it out in `PalmBlast` (joined by `people/u7.mjs`, the thrust at 0.41 s), the palm charging as the jab's fist
 * does, a flash and arcs at the palm as the bolt leaves, and the bolt, a ball of lightning shedding sparks and arcs.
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
 * lighting the ground, walls and machines round it.
 */
const PLAIN_LIGHT: Mood = {
  background: 0x22262c, ambient: 0x000000, ambientIntensity: 0, reflections: 1,
  viewerLight: { colour: CORE_COLOUR, height: 0.8, intensity: 1, distance: 2.56 },
  moon: { colour: 0xffffff, intensity: 2.2, direction: [-8, 18, 4] },
  fill: { sky: 0xdfe7ee, ground: 0x3a3f46, intensity: 0.8 },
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
  model: { name, animator: ANIMATOR, animations, matchPace: animations.charge ? ['move', 'charge'] : ['move'] },
});

/**
 * An ordinary machine's blow, with no follow-through in the rules: its attack clip plays over 1.8 times its wind-up, the
 * blow landing a little past the clip's middle, and runs on under whatever it does next.
 */
const BLOW_RUNS_ON = { attack: { stretch: 1.8 } };

/** The look the thrusters lie on the floor with, as an actor of their own. */
const FLOOR_THRUSTERS = 'part.thrusters';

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
 * U-7 heating as its energy drains (`extensions/hero-heat.ts`): its core, brain and eyes from blue through amber to
 * red-orange, catching up over a fraction of a second; from a little under half drained, the joints of its frame and
 * the seams along its shell glowing faintly in the same colour, brighter as it empties; and its light warming with it,
 * a warm glow on the floor growing as its cool blue light dims.
 */
export const HERO_HEAT: HeroHeatLook = {
  colours: HEAT_COLOURS,
  ease: 0.4,
  joints: { materials: ['FrameJoint', 'Seam'], from: 0.45, strength: 0.7 },
  light: { radius: 1.6, strength: 0.6, coolDims: 0.7 },
};
export const heroHeatGlow = heroHeat(HERO_HEAT, heroGlow);

/**
 * While U-7 is overheated, steam venting from its back, shoulders and upper arms in turn, small pale puffs rising and
 * swelling as they thin away (`extensions/heat-effects.ts`).
 */
export const VAPOUR_LOOK: VapourLook = {
  bones: ['spine_03', 'clavicle_l', 'upperarm_r', 'spine_03', 'clavicle_r', 'upperarm_l'],
  every: 0.08, size: 0.18, rise: 0.5, seconds: 0.8, colour: 0xe4eaf0, opacity: 0.55,
};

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
 * eyes' glow, its joints warming as it heats, and its plating.
 */
const dressHero = (model: THREE.Object3D, keep: (material: THREE.Material) => void): void => {
  glass(model, keep);
  heroGlow.dress(model, keep);
  heroHeatGlow.dress(model);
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
      // The thrusters' faces flush with its back, blowing back and a little down.
      worn: {
        thrusters: {
          name: 'thrusters', bone: 'spine_03', length: 0.19, turn: [-0.45, Math.PI, 0], offset: [0, 0.03, -0.076],
          dress: thrusters.dressWorn,
        },
      },
      matchPace: ['move'],
      dress: dressHero,
    },
  },
  // The thrusters lying on the floor, as their pair of fans, standing side by side.
  [FLOOR_THRUSTERS]: {
    height: 0.28, radius: 0.15,
    model: { name: 'thrusters', animator: ANIMATOR, animations: {}, dress: thrusters.dressLying },
  },
  crawler: { ...robot('crawler', 0.6, { idle: 'Idle', move: 'Run', attack: 'Attack', hit: 'Hit', death: 'TurnOff' }, 0.8), moveClips: BLOW_RUNS_ON },
  loader: { ...robot('loader', 1.0, { idle: 'Idle', move: 'Walk', attack: 'Attack', hit: 'Hit', death: 'TurnOff' }, 1.3), moveClips: BLOW_RUNS_ON },
  sentry: {
    ...robot('sentry', 0.75, { idle: 'Idle', attack: 'Attack', hit: 'Hit' }),
    moveClips: BLOW_RUNS_ON,
    hover: { height: 0.8, bob: { height: 0.07, rate: 0.35 }, shadow: { size: 1.4, colour: 0x000000, opacity: 0.45 } },
  },
};

/**
 * The Animated Mech Pack's four mechs, drawn as they come, for the look bench: one scale for all four, so they keep
 * their sizes to each other, the smallest standing 1.3 times U-7's height and the tallest 1.6 times. Each is listed by
 * its height as it stands at rest, in the pack's own units, since the engine fits a model's resting height to its look.
 */
const MECH_TILES_PER_PACK_UNIT = 0.314;
const MECH_PACK_HEIGHTS = { george: 6.187, leela: 4.952, mike: 4.963, stan: 6.103 };
for (const [name, packHeight] of Object.entries(MECH_PACK_HEIGHTS)) {
  ACTORS[`mech-${name}`] = robot(
    `mech-${name}`,
    packHeight * MECH_TILES_PER_PACK_UNIT,
    { idle: 'Idle', move: 'Walk', attack: 'SwordSlash', hit: 'HitRecieve_1', death: 'Death' },
    1.5,
  );
}

/**
 * The tracker, a hunter, is Stan as it comes, grown to twice U-7's height so it looms as a heavy machine, with the
 * pack's jump for its leap and its two cuts a slash and a heavier thrust (the pack's punch, with the blade arm), each
 * played over its whole move, the follow-through included; the part it wields, its eyes and its name are drawn over it
 * (`art/hunter-look.ts`).
 */
ACTORS.tracker = {
  ...robot('mech-stan', 2.4, {
    idle: 'Idle', move: 'Walk', slash: 'SwordSlash', thrust: 'Punch', hit: 'HitRecieve_1', death: 'Death', leap: 'Jump',
  }, 1.9),
  // The jump leaves the floor about 0.33 s into its 1.125 s and is down again by 0.67 s: its crouch is played over the
  // rules' crouch, its time off the floor over their flight and its landing over their recovery.
  // Each cut's blow lands 0.56 of the way through its move (its wind-up over its wind-up and follow-through), and is
  // played so that moment is where its clip's blade is furthest ahead: 0.48 of the way through the slash, as the blade
  // crosses its front, and 0.62 through the thrust, at full stretch.
  moveClips: {
    slash: { stretch: 0.56 / 0.48 },
    thrust: { stretch: 0.56 / 0.62 },
    leapCrouch: { clip: 'leap', to: 0.3 },
    leapFlight: { clip: 'leap', from: 0.3, to: 0.6 },
    leapLand: { clip: 'leap', from: 0.6 },
  },
  turnPace: 0.9,
  // It cuts at its own chest height, twice U-7's, so it bends into each cut, the blade's tip coming down to U-7's
  // chest at the blow, where each cut's reach is measured with it (`content/enemies.ts`): fully bent from a little
  // before the blow, straightening through the follow-through.
  moveLeans: {
    slash: { lean: 0.35, rise: [0.2, 0.46], fall: [0.68, 0.98] },
    thrust: { lean: 0.45, rise: [0.2, 0.46], fall: [0.68, 0.98] },
  },
};

/**
 * The lancer, a hunter, is Leela as it comes, the pack's armless mech, all legs under a big rounded pod that is its
 * head and body in one, 1.5 times U-7's height: a natural rammer. It wears the thrusters on the back of its pod, on its
 * head bone, which carries the pod, their ducts glowing in the machines' amber (`MACHINE_CORES`) and flaring as it
 * winds up a charge, charges and hops back (`extensions/thruster-fans.ts`). Its charge is wound up over the pack's
 * jump's crouch, run flat out and recovered over the jump's landing; its hop back is the jump's time off the floor;
 * with no arms, its blows are a butt with its pod (the pack's sword slash, which lunges the pod forward and down) and
 * the pack's kick, each over its whole move. Its eye and its name are drawn over it (`art/hunter-look.ts`).
 */
const leela = robot('mech-leela', 1.8, {
  idle: 'Idle', move: 'Walk', charge: 'Run', butt: 'SwordSlash', kick: 'Kick', hop: 'Jump', hit: 'HitRecieve_1', death: 'Death',
}, 1.6);
ACTORS.lancer = {
  ...leela,
  model: {
    ...leela.model!,
    // Measured from `mech-leela.glb` at this height, in the head bone's own axes (the pod is skinned to it alone, so
    // this holds in every clip): the back of the pod is a plate facing straight back along the bone, its two halves
    // bulging to 0.28 tiles behind it either side of a seam, from 0.11 below the bone to 0.13 above; the pair, 0.34
    // tiles across, sits with its back on the plate's middle, tipped down a little against the pod's own tilt so they blow about straight back.
    worn: {
      thrusters: {
        name: 'thrusters', bone: 'Head', length: 0.34, turn: [-0.15, Math.PI, 0], offset: [0, 0.02, -0.285],
        dress: thrusters.dressWornIn(MACHINE_CORES.colour),
      },
    },
  },
  // The jump crouches until 0.22 of the way through, is off the floor from 0.3 to 0.58 and has landed by 0.65.
  // Each blow lands 0.6 of the way through its move (its wind-up over its wind-up and follow-through), played so that
  // moment is where its clip reaches furthest: 0.62 of the way through the sword slash, the pod at the end of its
  // lunge, and 0.68 through the kick, the foot at full stretch.
  moveClips: {
    butt: { stretch: 0.6 / 0.62 },
    kick: { stretch: 0.6 / 0.68 },
    chargeWindUp: { clip: 'hop', to: 0.22 },
    chargeRecover: { clip: 'hop', from: 0.6 },
    hopBack: { clip: 'hop', from: 0.25, to: 0.65 },
  },
  turnPace: 1,
  // The sword slash alone lunges the pod only a little past its legs, so it throws its weight forward into the butt
  // as well, its pod's face coming to U-7's head at the blow, where its reach is measured with it
  // (`content/enemies.ts`).
  moveLeans: {
    butt: { lean: 0.35, rise: [0.2, 0.55], fall: [0.7, 0.98] },
  },
};

/** The armoured crawler's turret, turning on its own to keep looking at U-7, far quicker than its body comes round. */
export const CRAWLER_TURRET: HeadTurnLook = { bone: 'Turret', speed: 4 };

/**
 * The armoured crawler, a hunter, is the loader's skeleton and clips, made bigger, under a wide, low armoured hull of
 * its own slung between four massive legs, a turret on top with a sensor lens and a rotary gun under its chin, all
 * painted from the kit's own enemy texture (`art/armoured-crawler/crawler.py`), about one and three quarter times U-7's height
 * as it stands: its body crouches in its clips, so it's drawn a little taller than that at rest. Its turret turns on
 * its own to keep looking at U-7 (`headTurn`), at a turret's pace, while its body comes round slowly on its legs; the
 * gun's barrels spin on `Barrels`, and `Eye`, `Muzzle` and `Casings` mark the lens, the barrels' tip and where casings
 * leave the gun. Each armour plate is carried by a bone of its own, `Plate.Front` and the like, for the game to knock
 * off one by one.
 */
ACTORS.armouredCrawler = {
  ...robot('armoured-crawler', 2.25, { idle: 'Idle', move: 'Walk', attack: 'Attack', hit: 'Hit', death: 'TurnOff' }, 1.9),
  turnPace: 0.6,
  headTurn: CRAWLER_TURRET,
};

/** The parts U-7 wears that show on its body, by their ids in its look's `worn`. */
export const WORN_MODELS: Partial<Record<PartId, string>> = { thrusters: 'thrusters' };

/**
 * How a part lying on the floor looks (`extensions/part-effects.ts`), Diablo's way, so it reads as an item to pick up:
 * hovering a little off the floor, bobbing and slowly spinning, over a glowing ring with a soft beam rising from it and
 * a light pulsing gently under it, in its own colour (the blade's cyan, the thrusters' warm amber, plating's cool
 * steel blue, not so pale that its beam washes the dark plate out, and the palm blast's electric blue), its name over
 * it; falling in as it's thrown, bursting as it's picked up and fading out over its last two seconds; the plasma blade
 * as a weapon, its blade coming out of a dark hilt and leant over, the thrusters as their model, plating as a
 * breastplate in a darker, duller coat than U-7 wears, with a brighter rim so it reads under the overhead light,
 * standing upright, and the palm blast as a small ball of lightning like its bolt in flight, a little bigger.
 */
export const FLOOR_PART: FloorPartLook = {
  hover: { height: 0.22, bob: 0.06, bobHz: 0.45 },
  spinHz: 0.2,
  fall: { height: 0.6 },
  fadeSeconds: 2,
  colours: { plasmaBlade: CORE_COLOUR, thrusters: 0xffa040, plating: 0x7f98b4, palmBlast: EMP_COLOUR },
  label: { height: 1.25, colour: '#bfeeff', size: 13 },
  glow: { radius: 1, intensity: 1.4, pulse: 0.25, pulseHz: 0.8 },
  beam: { ring: 0.46, beam: { radius: 0.3, height: 1.8 }, brightness: 1 },
  blade: { length: 0.62, hilt: 0.17, tilt: 0.4, brightness: 1 },
  hiltLook: { radius: 0.035, colour: 0x2a2f36, roughness: 0.35, metalness: 0.8 },
  pickup: { flash: 0.45, seconds: 0.2, sparks: 18 },
  models: { thrusters: FLOOR_THRUSTERS },
  plating: {
    height: 0.45, glow: 0.04,
    coat: {
      ...PLATING_COAT, colour: 0x16181c, metalness: 0.3, roughness: 0.85, rim: { ...PLATING_COAT.rim, strength: 0.2, power: 5 },
    },
  },
  orb: { size: 0.32, core: 0.36, shell: 1.6, arcs: { every: 0.06, strokes: 2, seconds: 0.08 } },
};

/** The cyan a machine U-7 has Linked onto is drawn in, over its own colours, its eyes and lights going cyan with it. */
export const ALLY_TINT = 0x7fe8ff;

/**
 * Linking in cyan: a ring under the wreck that can be Linked onto, and a dome as an ally rises.
 */
export const ALLY_LOOK: AllyLook = {
  colour: 0x5ff0ff, ring: 1.9, pulseHz: 1.6, pulse: 0.1,
  riseDome: 1.1, riseSeconds: 0.35, riseGlow: 2.5,
};

/** The look of a machine of `kind` fighting for U-7: its own, tinted cyan. */
export const allyLookOf = (kind: string): string => `${kind}.ally`;

for (const kind of ['crawler', 'loader', 'sentry', 'tracker', 'lancer', 'armouredCrawler']) {
  const own = ACTORS[kind]!;
  ACTORS[allyLookOf(kind)] = { ...own, model: { ...own.model!, tint: ALLY_TINT } };
}

/** The look of a flying machine drawn as `look` once it has died, falling to the floor and lying there. */
export const fallenLookOf = (look: string): string => `${look}.fallen`;

/**
 * A dead sentry crashes (`play/falls.ts`): it drops to the floor over a third of a second, tipping over a little, and
 * lands in a small puff of the floor's dust and a few more shards.
 */
const FALL: FallLook = {
  seconds: 0.35, tip: 0.3, landingWindow: 0.5,
  dustSize: 1.1, dustColour: PUNCH_DUST_COLOUR, dustSeconds: 0.5, shards: 4,
};

/**
 * Where a fallen machine's body is on its model: the Sci-Fi Essentials Kit's machines hang theirs from a bone called Body; Stan,
 * lying at full length, is taken at its waist (Torso), about the middle of it; Leela at its pod, carried by its head
 * bone, which its death clip throws about a tile and a half forward. The longest death clip is over in under 1.9 s.
 */
const WRECK_BODY: WreckBodyLook = {
  bone: { crawler: 'Body', loader: 'Body', sentry: 'Body', tracker: 'Torso', lancer: 'Head', armouredCrawler: 'Body' },
  settleSeconds: 2,
};

/**
 * How high the sentry's model is held once it lies on the floor: its origin lies above its bottom, so its fallen look
 * keeps it that high, without a bob or a shadow.
 */
const SENTRY_RESTS_AT = 0.4;

for (const name of ['sentry', allyLookOf('sentry')]) {
  const own = ACTORS[name]!;
  const hover = own.hover!;
  ACTORS[fallenLookOf(name)] = {
    ...own, hover: { height: SENTRY_RESTS_AT, bob: { height: 0, rate: 0 }, shadow: { ...hover.shadow, opacity: 0 } },
  };
}

/** Liquid thrown off an actor, which the engine's look asks for; nothing in Unrecalled spills any. */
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
    fall: FALL,
    wreckBody: WRECK_BODY,
    // Well over its jump clip's own height at the top, so it rises high and comes crashing down, not a hop.
    leapArc: 1.3,
    // Bent well forward, coiled, so the leap that follows reads as sprung from it.
    leapCrouch: { lean: 0.35, seconds: 0.35 },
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
