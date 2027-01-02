import type { ChargeDustLook } from '../extensions/charge-effects';
import type { HeavyStepLook } from '../extensions/heavy-steps';
import type { HunterLook } from '../extensions/hunter-effects';
import type { LeapLook } from '../extensions/leap-effects';
import type { MarkLook } from '../effects/leap-mark';
import { PLASMA_BLADE } from './combo-look';
import { ALLY_TINT } from './look';

/**
 * The tracker's own look over its model: the plasma blade it wields drawn as U-7's is, out of its right forearm only as it
 * attacks, snapping out and folding away as U-7's does, longer for its size, burning brighter and whiter as each blow
 * winds up; its eyes glowing red, cyan once on U-7's side, scanning U-7 with a red beam before it leaps and flashing as
 * they lock on; and its name over it in a warm red.
 */
const TRACKER_LOOK: HunterLook = {
  blade: {
    elbow: 'LowerArmR', hand: 'PalmIR', from: 0.45, length: 1.35,
    core: PLASMA_BLADE.core, glow: PLASMA_BLADE.glow, white: PLASMA_BLADE.white, brightness: PLASMA_BLADE.brightness,
    light: PLASMA_BLADE.light, snapSeconds: PLASMA_BLADE.snapOut, foldSeconds: PLASMA_BLADE.foldIn, flash: PLASMA_BLADE.flash,
    windUp: { brightness: 1.6, white: 0.35, glow: 0.9, light: 1.5 },
    // U-7's swish, lingering a little longer behind the bigger, slower blade, swept from half way into each cut's
    // wind-up, where the pack's clips start the swing, to just past the blow.
    swish: { ...PLASMA_BLADE.trail, seconds: 0.22, from: 0.5, after: 0.15 },
  },
  eyes: {
    // Stan's two round lenses, measured from `mech-stan.glb`: their glass is centred 0.064 either side of its middle,
    // 0.668 up and 0.135 forward in the model's own units, and these are those points in its head bone's own space.
    bone: 'Head', lenses: [[0.274, 0.465, 0.299], [-0.274, 0.465, 0.299]], nearer: 0.1,
    size: 0.13, colour: 0xff2a1a, allyColour: ALLY_TINT,
    light: { radius: 0.9, intensity: 0.45 },
  },
  // Its scan before a leap: a thin red fan from each eye through U-7 and on past it, twice as far as U-7, fading out
  // along its length, reading U-7 from head to foot over most of the scan and closing onto its middle, then the eyes
  // flash as it locks on.
  scan: {
    foot: 0.02, top: 1.3, width: 0.38, lockAt: 0.75, sweep: 0.7, fadeIn: 0.12, reach: 2, brightness: 0.4, fade: 1.5,
    light: { radius: 0.8, intensity: 0.6 },
    lock: { seconds: 0.25, size: 2.2, white: 0.5, light: { radius: 1.4, intensity: 1.2 } },
  },
  name: { abovePx: 20, colour: '#ff9a80', allyColour: '#8ae8ff', size: 13 },
};

/**
 * The lancer's own look over its model: its one round lens glowing red, cyan once on U-7's side, and its name over it
 * in the tracker's warm red. The thrusters on its back are its model's own (`art/look.ts`).
 */
const LANCER_LOOK: HunterLook = {
  eyes: {
    // Leela's lens, measured from `mech-leela.glb`: the big round glass in the middle of its pod's front, sunk in a
    // rim about 0.15 tiles across at the lancer's height, its middle just below the head bone that carries the pod and
    // 1.02 in front of it in the model's own units; this is that point in the head bone's own space.
    bone: 'Head', lenses: [[0, -0.06, 1.02]], nearer: 0.04,
    size: 0.14, colour: TRACKER_LOOK.eyes.colour, allyColour: ALLY_TINT,
    light: { radius: 0.8, intensity: 0.4 },
  },
  name: TRACKER_LOOK.name,
};

/**
 * The armoured crawler's own look over its model: its one lens, on the front of its turret, glowing red, cyan once on
 * U-7's side, and its name over it in the tracker's warm red.
 */
const ARMOURED_CRAWLER_LOOK: HunterLook = {
  eyes: {
    // Its Eye bone is put at the middle of the lens's glass by its build (`art/armoured-crawler/crawler.py`), 0.1 tiles
    // across at its height, so the glow sits on the bone itself, turning with the turret.
    bone: 'Eye', lenses: [[0, 0, 0]], nearer: 0.04,
    size: 0.16, colour: TRACKER_LOOK.eyes.colour, allyColour: ALLY_TINT,
    light: { radius: 1, intensity: 0.4 },
  },
  name: TRACKER_LOOK.name,
};

/** Each hunter's own look over its model, by its kind. */
export const HUNTER_LOOKS: Readonly<Record<string, HunterLook>> = {
  tracker: TRACKER_LOOK, lancer: LANCER_LOOK, armouredCrawler: ARMOURED_CRAWLER_LOOK,
};

/**
 * The tracker's leap (`extensions/leap-effects.ts`): a red mark on the floor where it will land, pulsing, filling in
 * from its middle as the landing comes; and a blade slam on landing that shakes the view harder than U-7's own slam,
 * with a wide ring of dust round a thick cloud, shards, cracks and a hot flash on the floor. The pack's jump plays over
 * the leap's moves (`moveClips` in its look, `art/look.ts`).
 */
export const TRACKER_LEAP: LeapLook = {
  mark: { colour: 0xff3020, edgeOpacity: 0.85, fillOpacity: 0.32, edgeWidth: 0.1, pulseRate: 3 },
  landing: {
    dust: 5.2, dustThickness: 1.8, dustSeconds: 1.1, cloud: 2.4, cloudThickness: 2.6, shards: 20, cracks: 1.1, crackSeconds: 3.5,
    shake: 1, light: { reach: 2.2, intensity: 2.8, seconds: 0.4 },
  },
};

/**
 * The lancer's charge (`extensions/charge-effects.ts`): a lane on the floor along its line, in the tracker's leap
 * mark's red and in the same family, pulsing at its edges and filling from the lancer to the line's end as the wind-up
 * runs.
 */
export const LANCER_CHARGE_LANE: MarkLook = { ...TRACKER_LEAP.mark, edgeWidth: 0.08 };

/** The dust the lancer kicks up as it charges: small quick puffs where it runs, bigger and thicker as it skids to a stop. */
export const LANCER_CHARGE_DUST: ChargeDustLook = { every: 0.06, size: 1.1, thickness: 0.7, seconds: 0.7, skid: 1.8 };

/** The hot orange-white of the flash on the floor as the tracker lands. */
export const LANDING_FLASH_COLOUR = 0xffb070;

/**
 * The hunters' heavy steps (`extensions/heavy-steps.ts`): each foot (the pack's leg targets, FootL and FootR on Stan
 * and on Leela alike, which their walk clips lift about 0.14 tiles at their sizes, and the armoured crawler's front
 * feet, the foot bones its build hangs at the tips of its lower legs) coming down raises a small puff of dust and jolts
 * the view once, enough to feel close by, to nothing 10 tiles off. A foot counts as down only within 0.003 tiles of the floor: measured in the browser, a
 * looser mark fired the thud about a tenth of a second before the foot met the floor.
 */
export const HEAVY_STEPS: HeavyStepLook = {
  feet: { tracker: ['FootL', 'FootR'], lancer: ['FootL', 'FootR'], armouredCrawler: ['FootFL', 'FootFR'] },
  lifted: 0.06,
  planted: 0.003,
  dust: { size: 0.7, thickness: 0.45, seconds: 0.45 },
  shake: 0.2,
  jolt: { tiles: 0.06, seconds: 0.16 },
  reach: 10,
};
