import { inGroup, tunable, type Tunable, type TuningAction } from '../../../engine/ui/tuning-panel';
import { BASIC_ATTACK, type BasicAttackSettings } from '../extensions/basic-attack';
import type { ComboSettings, FistHit, HitKind } from '../extensions/combo';
import type { ArmourCoatLook } from '../extensions/armour-coat';
import type { DashSettings } from '../extensions/dash';
import { energySettingsOf } from '../extensions/energy';
import type { HitLook, HitLooks } from '../extensions/hit-looks';
import { LEAP, type LeapSettings } from '../extensions/leap';
import { SKIRMISH, type SkirmishSettings } from '../extensions/skirmish';
import type { HeadTurnLook } from './head-turns';
import type { LinkSettings } from '../extensions/link';
import type { LinkLook } from '../extensions/link-effects';
import { palmBlastSettingsOf } from '../extensions/palm-blast';
import { allySettingsOf } from '../extensions/allies';
import { wreckSettingsOf } from '../extensions/wrecks';
import type { FloorPartLook } from '../extensions/part-effects';
import type { PunchChargeLook } from '../extensions/punch-charge';
import type { PunchImpactLook } from '../extensions/punch-impact';
import type { SlamLook } from '../extensions/slam-effects';
import type { ThrusterLook } from '../extensions/thruster-fans';
import type { EnemyType } from '../rules/content';
import type { GameState } from '../rules/state';

/** The machine whose numbers the panel tunes: the loader, big and slow enough to read every hit on. */
const TUNED_MACHINE = 'loader';
/** The hunters whose numbers the panel tunes. */
const TUNED_HUNTER = 'tracker';
const TUNED_SKIRMISHER = 'lancer';
const TUNED_CRAWLER = 'armouredCrawler';

/**
 * The numbers of how fighting feels that `?debug`'s tuning panel changes live, in the state's own rules, so a change
 * takes effect from the next step: U-7's basic attack, its walking and dash, its palm blast (under EMP: its
 * range, bolt speed, burst radius, stun and damage), under Energy what a full core holds at level 1 and how
 * much more each level, what the jab, hook and slam, a blade hit, the EMP and the dash cost, the spent jab's damage
 * against the jab's, how fast the core cools fighting and at rest, how
 * long after fighting it rests, and the share it unlocks again at once overheated, under Wrecks and allies how long a
 * wreck lies, the energy a machine's salvage gives, what a Link costs and from how far, and how many ally
 * slots U-7 has at level 1 and more each level, the loader, under Tracker the tracker's health (from the next one
 * called), slash damage, wind-up, gap between slashes, the second cut's power, pause after its run, each cut's reach
 * (the slash's and the thrust's) and turn speed, and its leap's range (from
 * and to), scan, wind-up, cooldown, damage and radius, under Lancer the lancer's numbers (`lancerTunables`),
 * under Armoured Crawler its walk speed, body turn speed and head turn speed (`crawlerTunables`), and under
 * Crowds how far every machine
 * chases (its leash) and for how long past it before giving up, how long a crowd wiped out waits to come back and how
 * far U-7 must be from its spots. U-7's walk speed is its
 * own, set from its rules as it starts. Under Charge, how the fist glows and crackles as it winds up (`charge`), from
 * the next swing. Under Impact, how hard a blow lands: its look (`impact`), from the dome of energy where it strikes
 * to the machine's flash, from the next swing, and in its rules U-7's step into the blow and recoil, and the machine's
 * knock-back. Under Combo, the combo's time scale (higher is slower), blade reach, finisher power and reset time, and
 * under Combo hits each hit's wind-up, reach, damage and knock-back and the slam's radius, from the next swing. Under
 * Jab look, Hook look and Slam look, how each hit looks against the base look of a blow (`hits`, `hit-looks.ts`), and
 * under Slam look too the slam's cracks and push-in (`slam`), from the next blow. Under Link, how
 * fast U-7 rushes up to the machine and from how far off it stops to drive in, how long it draws back and drives its
 * hand in, how sharply the drive speeds up (the ease-in's power), and how hard the view is kicked and how bright the
 * flash is as the hand goes in, from the next Link. Under Parts look, how a part lying on the floor hovers, bobs and
 * spins, and how bright its beam is (`parts.floor`), how fast the thrusters' fans turn idling and dashing and how
 * bright their exhaust is (`parts.thrusters`), and the metalness, roughness and rim of the coat plating puts on U-7
 * (`parts.coat`), at once.
 */
export function feelTunables(
  state: GameState,
  impact: PunchImpactLook,
  charge: PunchChargeLook,
  link: LinkLook,
  combo?: { hits: HitLooks; slam: SlamLook },
  parts?: { floor: FloorPartLook; thrusters: ThrusterLook; coat: ArmourCoatLook },
  crawlerTurret?: HeadTurnLook,
): Tunable[] {
  const { hero, rules } = state;
  const attack = rules.hero.melee.attack?.[BASIC_ATTACK] as BasicAttackSettings | undefined;
  const linking = rules.hero.moves?.link as LinkSettings | undefined;
  const dash = rules.hero.moves?.dash as DashSettings | undefined;
  const palmBlast = palmBlastSettingsOf(rules.hero);
  const energy = energySettingsOf(rules.hero);
  const wrecks = wreckSettingsOf(rules.hero);
  const allies = allySettingsOf(rules.hero);
  const machine = rules.enemies[TUNED_MACHINE];
  const hunter = rules.enemies[TUNED_HUNTER];
  const hunterSpread = hunter ? (hunter.damage[1] - hunter.damage[0]) / 2 : 0;
  const leap = hunter?.brain?.[LEAP] as LeapSettings | undefined;
  const leapSpread = leap ? (leap.damage[1] - leap.damage[0]) / 2 : 0;
  const lancer = rules.enemies[TUNED_SKIRMISHER];
  const skirmish = lancer?.brain?.[SKIRMISH] as SkirmishSettings | undefined;
  const crawler = rules.enemies[TUNED_CRAWLER];
  return [
    ...(attack
      ? inGroup('Attack', [
          tunable('swing seconds', attack, 'swingSeconds', { min: 0.15, max: 2, step: 0.01 }),
          tunable('wind-up seconds', attack, 'windUp', { min: 0, max: 1, step: 0.01 }),
          tunable('swing rooted', attack, 'rooted', { min: 0, max: 0.6, step: 0.01 }),
          tunable('reach', attack, 'reach', { min: 0.05, max: 1.5, step: 0.01 }),
          tunable('aim range', attack.aim, 'range', { min: 0.5, max: 8, step: 0.1 }),
          tunable('swing arc', attack, 'arc', { min: 30, max: 360, step: 5 }),
          tunable('swing damage x', attack, 'power', { min: 0.2, max: 5, step: 0.1 }),
          {
            label: 'press buffer', min: 0, max: 0.6, step: 0.01,
            get: () => attack.buffer ?? 0,
            set: (v: number) => (attack.buffer = v),
          },
        ])
      : []),
    ...inGroup('Movement', [tunable('walk speed', hero, 'speed', { min: 1, max: 8, step: 0.1 })]),
    ...(dash
      ? inGroup('Movement', [
          tunable('dash distance', dash, 'distance', { min: 0.5, max: 6, step: 0.1 }),
          tunable('dash speed', dash, 'speed', { min: 4, max: 40, step: 0.5 }),
          tunable('dash cooldown', dash, 'cooldown', { min: 0, max: 3, step: 0.05 }),
        ])
      : []),
    ...(palmBlast
      ? inGroup('EMP', [
          tunable('EMP range', palmBlast, 'range', { min: 1, max: 14, step: 0.1 }),
          tunable('EMP bolt speed', palmBlast, 'speed', { min: 2, max: 40, step: 0.5 }),
          tunable('EMP burst radius', palmBlast, 'radius', { min: 0.5, max: 6, step: 0.05 }),
          tunable('EMP stun seconds', palmBlast, 'stun', { min: 0, max: 5, step: 0.05 }),
          tunable('EMP damage x', palmBlast, 'power', { min: 0, max: 8, step: 0.1 }),
        ])
      : []),
    ...(energy
      ? inGroup('Energy', [
          tunable('max energy at level 1', energy, 'most', { min: 20, max: 300, step: 5 }),
          tunable('max energy per level', energy, 'perLevel', { min: 0, max: 50, step: 1 }),
          tunable('jab cost', energy.fistHits, 'punch', { min: 0, max: 30, step: 0.5 }),
          tunable('hook cost', energy.fistHits, 'hook', { min: 0, max: 30, step: 0.5 }),
          tunable('slam cost', energy.fistHits, 'slam', { min: 0, max: 50, step: 0.5 }),
          tunable('blade hit cost', energy, 'bladeHit', { min: 0, max: 50, step: 1 }),
          tunable('EMP cost', energy, 'palmBlast', { min: 0, max: 200, step: 1 }),
          tunable('dash cost', energy, 'dash', { min: 0, max: 30, step: 0.5 }),
          tunable('spent jab damage x', energy, 'spentPower', { min: 0, max: 1, step: 0.05 }),
          tunable('cooling while fighting /s', energy, 'fightingCooling', { min: 0, max: 30, step: 0.5 }),
          tunable('cooling at rest /s', energy, 'restingCooling', { min: 0, max: 80, step: 1 }),
          tunable('rest after seconds', energy, 'restAfter', { min: 0, max: 5, step: 0.1 }),
          tunable('overheat unlocks at', energy, 'unlockAt', { min: 0.05, max: 1, step: 0.01 }),
        ])
      : []),
    ...(wrecks
      ? inGroup('Wrecks and allies', [
          tunable('wreck seconds', wrecks, 'seconds', { min: 1, max: 30, step: 0.5 }),
          tunable('salvage energy', wrecks, 'salvageEnergy', { min: 0, max: 100, step: 1 }),
        ])
      : []),
    ...(allies
      ? inGroup('Wrecks and allies', [
          tunable('link energy', allies, 'linkEnergy', { min: 0, max: 150, step: 1 }),
          tunable('link reach', allies, 'linkReach', { min: 0.5, max: 6, step: 0.1 }),
          tunable('ally slots', allies, 'slots', { min: 0, max: 5, step: 1 }),
          tunable('ally slots per level', allies, 'perLevel', { min: 0, max: 2, step: 0.25 }),
        ])
      : []),
    ...(machine
      ? inGroup('Loader', [
          tunable('machine walk speed', machine, 'speed', { min: 0, max: 5, step: 0.1 }),
          tunable('machine attack cooldown', machine, 'cooldown', { min: 0.2, max: 5, step: 0.05 }),
          // One number for its hit, in place of the range a hit's damage is rolled from.
          {
            label: 'machine damage per hit', min: 0, max: 60, step: 1,
            get: () => Math.round((machine.damage[0] + machine.damage[1]) / 2),
            set: (v: number) => (machine.damage = [v, v]),
          },
        ])
      : []),
    ...(hunter?.combo
      ? inGroup('Tracker', [
          tunable('tracker health', hunter, 'hp', { min: 20, max: 400, step: 5 }),
          // The middle of the range a slash's damage is rolled from, the range keeping its width.
          {
            label: 'tracker slash damage', min: 0, max: 60, step: 1,
            get: () => Math.round((hunter.damage[0] + hunter.damage[1]) / 2),
            set: (v: number) => (hunter.damage = [Math.max(0, v - hunterSpread), v + hunterSpread]),
          },
          tunable('tracker wind-up seconds', hunter, 'windUp', { min: 0.1, max: 1.5, step: 0.05 }),
          tunable('tracker slash gap seconds', hunter.combo, 'gapSeconds', { min: 0, max: 1.5, step: 0.05 }),
          {
            label: 'tracker second cut power', min: 1, max: 4, step: 0.1,
            get: () => hunter.combo!.finisher ?? 1,
            set: (v: number) => (hunter.combo!.finisher = v),
          },
          tunable('tracker pause after slashes', hunter, 'cooldown', { min: 0.2, max: 4, step: 0.05 }),
          // How far ahead of its middle each cut's blade reaches as it lands: it steps in to there before it cuts.
          ...Object.entries(hunter.attacks ?? {}).map(([name, attack]) =>
            tunable(`tracker ${name} reach tiles`, attack, 'reach', { min: 0.5, max: 4, step: 0.05 })),
          // Radians a second it can come round; the tracker's kind always gives one.
          {
            label: 'tracker turn speed', min: 0.5, max: 12, step: 0.1,
            get: () => hunter.turnSpeed ?? 12,
            set: (v: number) => (hunter.turnSpeed = v),
          },
          ...(leap
            ? [
                tunable('tracker leap from tiles', leap, 'minRange', { min: 1, max: 8, step: 0.25 }),
                tunable('tracker leap to tiles', leap, 'maxRange', { min: 1, max: 10, step: 0.25 }),
                tunable('tracker scan seconds', leap, 'scan', { min: 0, max: 1.5, step: 0.05 }),
                tunable('tracker leap wind-up seconds', leap, 'windUp', { min: 0.2, max: 1.5, step: 0.05 }),
                tunable('tracker leap cooldown seconds', leap, 'cooldown', { min: 1, max: 15, step: 0.5 }),
                // The middle of the range a landing's damage is rolled from, the range keeping its width.
                {
                  label: 'tracker leap damage', min: 0, max: 80, step: 1,
                  get: () => Math.round((leap.damage[0] + leap.damage[1]) / 2),
                  set: (v: number) => (leap.damage = [Math.max(0, v - leapSpread), v + leapSpread]),
                },
                tunable('tracker leap radius tiles', leap, 'radius', { min: 0.5, max: 3, step: 0.05 }),
              ]
            : []),
        ])
      : []),
    ...(lancer && skirmish ? inGroup('Lancer', lancerTunables(lancer, skirmish)) : []),
    ...(crawler ? inGroup('Armoured Crawler', crawlerTunables(crawler, crawlerTurret)) : []),
    ...inGroup('Crowds', [
      tunable('leash distance', rules.leash, 'distance', { min: 3, max: 30, step: 0.5 }),
      tunable('give-up grace seconds', rules.leash, 'graceSeconds', { min: 0, max: 5, step: 0.1 }),
      ...(rules.crowdReturn
        ? [
            tunable('crowd return seconds', rules.crowdReturn, 'seconds', { min: 0, max: 60, step: 0.5 }),
            tunable('return clearance', rules.crowdReturn, 'clearance', { min: 0, max: 12, step: 0.5 }),
          ]
        : []),
    ]),
    ...inGroup('Charge', [
      tunable('fist glow', charge, 'fistGlow', { min: 0, max: 4, step: 0.05 }),
      tunable('charge arcs', charge, 'arcs', { min: 0, max: 20, step: 1 }),
      tunable('charge arc length', charge, 'arcLength', { min: 0, max: 1.2, step: 0.01 }),
      tunable('charge flicker', charge, 'flicker', { min: 0, max: 1, step: 0.05 }),
      tunable('charge sparks', charge, 'windUpSparks', { min: 0, max: 40, step: 1 }),
      tunable('discharge bolt', charge, 'discharge', { min: 0, max: 3, step: 0.05 }),
    ]),
    ...inGroup('Impact', [
      tunable('dome size', impact, 'domeSize', { min: 0, max: 4, step: 0.05 }),
      tunable('dome brightness', impact, 'domeBrightness', { min: 0, max: 5, step: 0.05 }),
      tunable('strike bolts', impact, 'strikes', { min: 0, max: 12, step: 1 }),
      tunable('arc count', impact, 'arcs', { min: 0, max: 20, step: 1 }),
      tunable('spark count', impact, 'sparks', { min: 0, max: 120, step: 1 }),
      tunable('dust', impact, 'dust', { min: 0, max: 3, step: 0.05 }),
      tunable('screen kick', impact, 'screenKick', { min: 0, max: 1, step: 0.01 }),
      tunable('screen shake', impact, 'screenShake', { min: 0, max: 1, step: 0.01 }),
      ...(attack
        ? [
            tunable('step-in', attack, 'stepIn', { min: 0, max: 0.6, step: 0.01 }),
            tunable('U-7 recoil', attack, 'recoil', { min: 0, max: 0.6, step: 0.01 }),
            tunable('machine knock-back', attack, 'knockback', { min: 0, max: 4, step: 0.05 }),
          ]
        : []),
      tunable('machine jolt', impact, 'jolt', { min: 0, max: 8, step: 0.05 }),
      tunable('machine flash', impact, 'machineFlash', { min: 0, max: 8, step: 0.1 }),
    ]),
    ...(attack?.combo ? comboTunables(attack.combo) : []),
    ...(combo ? hitLookTunables(combo.hits, combo.slam) : []),
    ...(linking
      ? inGroup('Link', [
          tunable('rush speed', linking, 'rushSpeed', { min: 1, max: 40, step: 0.5 }),
          tunable('drive from', linking, 'driveFrom', { min: 0, max: 3, step: 0.05 }),
          tunable('anticipation seconds', linking, 'windUpSeconds', { min: 0, max: 0.6, step: 0.01 }),
          tunable('reach seconds', linking, 'lungeSeconds', { min: 0.05, max: 1, step: 0.01 }),
          tunable('acceleration', linking, 'drive', { min: 1, max: 6, step: 0.1 }),
          tunable('impact kick', link, 'impactKick', { min: 0, max: 0.6, step: 0.01 }),
          tunable('impact flash', link, 'impactFlash', { min: 0, max: 4, step: 0.05 }),
        ])
      : []),
    ...(parts
      ? inGroup('Parts look', [
          tunable('part hover height', parts.floor.hover, 'height', { min: 0, max: 1.5, step: 0.01 }),
          tunable('part bob', parts.floor.hover, 'bob', { min: 0, max: 0.4, step: 0.01 }),
          tunable('part spin (turns/s)', parts.floor, 'spinHz', { min: 0, max: 2, step: 0.01 }),
          tunable('part beam brightness', parts.floor.beam, 'brightness', { min: 0, max: 3, step: 0.05 }),
          tunable('fans idle spin (turns/s)', parts.thrusters, 'idleSpin', { min: 0, max: 5, step: 0.05 }),
          tunable('fans dash spin (turns/s)', parts.thrusters, 'dashSpin', { min: 0, max: 30, step: 0.5 }),
          tunable('exhaust brightness', parts.thrusters.exhaust, 'brightness', { min: 0, max: 6, step: 0.1 }),
          tunable('plating metalness', parts.coat, 'metalness', { min: 0, max: 1, step: 0.01 }),
          tunable('plating roughness', parts.coat, 'roughness', { min: 0, max: 1, step: 0.01 }),
          tunable('plating rim', parts.coat.rim, 'strength', { min: 0, max: 1, step: 0.01 }),
        ])
      : []),
  ];
}

/** What the combo's hits are called on the panel. */
const HIT_NAMES: Record<Exclude<HitKind, 'punch'>, string> = {
  hook: 'hook', slashA: 'slash', sweepB: 'sweep', slam: 'slam',
};

function comboTunables(combo: ComboSettings): Tunable[] {
  const hits = Object.keys(HIT_NAMES) as Array<keyof typeof HIT_NAMES>;
  const { slam } = combo.hits;
  return [
    ...inGroup('Combo', [
      tunable('combo time ×', combo, 'timeScale', { min: 0.2, max: 4, step: 0.01 }),
      tunable('blade reach', combo, 'bladeReach', { min: 0.1, max: 3, step: 0.01 }),
      tunable('blade power', combo, 'bladePower', { min: 0.5, max: 4, step: 0.05 }),
      tunable('finisher power', combo, 'finisherPower', { min: 0.2, max: 4, step: 0.01 }),
      tunable('reset time', combo, 'resetAfter', { min: 0.1, max: 3, step: 0.05 }),
    ]),
    ...inGroup('Combo hits', [
      ...hits.flatMap((kind) => [
        tunable(`${HIT_NAMES[kind]} wind-up`, combo.hits[kind], 'windUp', { min: 0, max: 1.5, step: 0.01 }),
        tunable(`${HIT_NAMES[kind]} reach`, combo.hits[kind], 'reach', { min: 0.05, max: 3, step: 0.01 }),
        tunable(`${HIT_NAMES[kind]} damage x`, combo.hits[kind], 'power', { min: 0.2, max: 8, step: 0.1 }),
        tunable(`${HIT_NAMES[kind]} knock-back`, combo.hits[kind], 'knockback', { min: 0, max: 4, step: 0.05 }),
      ]),
      ...(slam.radius !== undefined ? [tunable('slam radius', slam as { radius: number }, 'radius', { min: 0.3, max: 4, step: 0.05 })] : []),
    ]),
  ];
}

/** What each hit is called on the panel's look groups. */
const HIT_LOOK_NAMES: Record<FistHit, string> = { punch: 'jab', hook: 'hook', slam: 'slam' };

/** Under each hit's own heading, its look against the base look of a blow; and under the slam's, its cracks and push-in. */
function hitLookTunables(hits: HitLooks, slam: SlamLook): Tunable[] {
  const kinds = Object.keys(HIT_LOOK_NAMES) as FistHit[];
  const times = { min: 0, max: 6, step: 0.05 };
  return kinds.flatMap((kind) => {
    const name = HIT_LOOK_NAMES[kind];
    const look: HitLook = hits[kind];
    const heading = `${name[0]!.toUpperCase()}${name.slice(1)} look`;
    return inGroup(heading, [
      tunable(`${name} dome size ×`, look, 'domeSize', times),
      tunable(`${name} dome brightness ×`, look, 'domeBrightness', times),
      tunable(`${name} kick ×`, look, 'kick', { ...times, max: 10 }),
      tunable(`${name} shake ×`, look, 'shake', { ...times, max: 10 }),
      tunable(`${name} sparks ×`, look, 'sparks', times),
      tunable(`${name} arcs ×`, look, 'arcs', times),
      tunable(`${name} flash ×`, look, 'flash', times),
      tunable(`${name} charge glow ×`, look, 'chargeGlow', times),
      tunable(`${name} charge brightness ×`, look, 'chargeBrightness', times),
      tunable(`${name} whiteness`, look, 'whiteness', { min: 0, max: 1, step: 0.05 }),
      tunable(`${name} ${look.reaction} strength ×`, look, 'reactionStrength', { ...times, max: 10 }),
      tunable(`${name} ${look.reaction} seconds`, look, 'reactionSeconds', { min: 0, max: 1, step: 0.01 }),
      ...(kind === 'slam'
        ? [
            tunable('cracks size ×', slam, 'cracks', { min: 0, max: 2, step: 0.05 }),
            tunable('cracks seconds', slam, 'crackSeconds', { min: 0, max: 8, step: 0.1 }),
            tunable('push-in', slam, 'pushIn', { min: 0, max: 0.3, step: 0.005 }),
            tunable('push-in seconds', slam, 'pushInSeconds', { min: 0, max: 0.6, step: 0.01 }),
          ]
        : []),
    ]);
  });
}

export type FeelKnob = 'speed' | 'weight' | 'flash' | 'reach' | 'tempo' | 'finisherPower' | 'resetTime';

/**
 * The few big knobs shown above the detail sliders, each moving the detail settings it lists, by their labels in
 * `feelTunables`, to their starting values times the knob; a knob that `shortens` divides them instead, so turning it
 * up makes them quicker. The combo's knobs show under their own heading.
 */
export const FEEL_KNOBS: Record<FeelKnob, { label: string; settings: readonly string[]; shortens?: true; group?: string }> = {
  speed: { label: 'Speed', settings: ['swing seconds', 'wind-up seconds', 'dash cooldown'], shortens: true },
  weight: {
    label: 'Weight',
    settings: [
      'machine knock-back', 'hook knock-back', 'slam knock-back', 'screen kick', 'screen shake', 'step-in', 'U-7 recoil',
      'machine jolt',
    ],
  },
  flash: {
    label: 'Flash',
    settings: [
      'dome size', 'dome brightness', 'strike bolts', 'arc count', 'spark count', 'dust',
      'fist glow', 'charge arcs', 'charge arc length', 'charge sparks', 'discharge bolt', 'machine flash',
    ],
  },
  reach: { label: 'Reach', settings: ['reach', 'aim range'] },
  tempo: { label: 'Tempo', settings: ['combo time ×'], shortens: true, group: 'Combo' },
  finisherPower: { label: 'Finisher power', settings: ['finisher power'], group: 'Combo' },
  resetTime: { label: 'Reset time', settings: ['reset time'], group: 'Combo' },
};

const KNOBS = Object.keys(FEEL_KNOBS) as FeelKnob[];

const mapKnobs = <T>(f: (knob: FeelKnob) => T): Record<FeelKnob, T> =>
  Object.fromEntries(KNOBS.map((knob) => [knob, f(knob)])) as Record<FeelKnob, T>;

export const KNOB_RANGE = { min: 0.25, max: 2.5, step: 0.05 };

/** Buttons that set the punch's four knobs at once. */
export const FEEL_PRESETS: Record<string, Partial<Record<FeelKnob, number>>> = {
  Snappy: { speed: 1.6, weight: 0.6, flash: 0.8, reach: 1 },
  Default: { speed: 1, weight: 1, flash: 1, reach: 1 },
  Heavy: { speed: 0.75, weight: 1.8, flash: 1.2, reach: 1 },
  Explosive: { speed: 1, weight: 1.4, flash: 2.2, reach: 1 },
};

/**
 * The feel knobs over a set of detail tunables, scaling each setting from its value when they're made; and the preset
 * last chosen, until a knob moves on its own. Counts stay whole.
 */
export class FeelKnobs {
  private readonly values: Record<FeelKnob, number> = mapKnobs(() => 1);
  private readonly moves: Record<FeelKnob, Array<{ setting: Tunable; start: number }>>;
  preset: string | null = 'Default';

  /** `details` are every detail setting, the knobs' and those no knob moves. */
  constructor(readonly details: readonly Tunable[]) {
    const byLabel = new Map(details.map((t) => [t.label, t]));
    this.moves = mapKnobs((knob) =>
      FEEL_KNOBS[knob].settings.flatMap((label) => {
        const setting = byLabel.get(label);
        return setting ? [{ setting, start: setting.get() }] : [];
      }),
    );
  }

  get(knob: FeelKnob): number {
    return this.values[knob];
  }

  set(knob: FeelKnob, value: number): void {
    this.turn(knob, value);
    this.preset = null;
  }

  choose(preset: string): void {
    const knobs = FEEL_PRESETS[preset];
    if (!knobs) return;
    for (const knob of KNOBS) {
      const value = knobs[knob];
      if (value !== undefined) this.turn(knob, value);
    }
    this.preset = preset;
  }

  /** The knobs as sliders, each shown as ×1.0. */
  tunables(): Tunable[] {
    return KNOBS.map((knob) => ({
      label: FEEL_KNOBS[knob].label,
      ...(FEEL_KNOBS[knob].group ? { group: FEEL_KNOBS[knob].group } : {}),
      ...KNOB_RANGE,
      get: () => this.get(knob),
      set: (value: number) => this.set(knob, value),
      format: (value: number) => `×${value.toFixed(2).replace(/0$/, '')}`,
    }));
  }

  /** A button per preset, pressed while it's the one chosen. */
  presetActions(): TuningAction[] {
    return Object.keys(FEEL_PRESETS).map((preset) => ({
      label: preset,
      run: () => this.choose(preset),
      pressed: () => this.preset === preset,
    }));
  }

  /** The knobs, the preset and every detail setting, as JSON. */
  json(): string {
    const knobs = Object.fromEntries(KNOBS.map((knob) => [knob, this.values[knob]]));
    const details = Object.fromEntries(this.details.map((t) => [t.label, t.get()]));
    return JSON.stringify({ preset: this.preset, knobs, details }, null, 2);
  }

  private turn(knob: FeelKnob, value: number): void {
    this.values[knob] = value;
    const factor = FEEL_KNOBS[knob].shortens ? 1 / value : value;
    for (const { setting, start } of this.moves[knob]) {
      const scaled = start * factor;
      setting.set(setting.step >= 1 ? Math.round(scaled) : scaled);
    }
  }
}

/**
 * The armoured crawler's numbers: how fast it walks and its body comes round, in its rules, and how fast its turret
 * turns to U-7, in its look, at once.
 */
function crawlerTunables(crawler: EnemyType, turret?: HeadTurnLook): Tunable[] {
  return [
    tunable('armoured crawler walk speed', crawler, 'speed', { min: 0.3, max: 4, step: 0.1 }),
    {
      label: 'armoured crawler body turn speed', min: 0.2, max: 8, step: 0.1,
      get: () => crawler.turnSpeed ?? 12,
      set: (v: number) => (crawler.turnSpeed = v),
    },
    ...(turret ? [tunable('armoured crawler head turn speed', turret, 'speed', { min: 0.5, max: 12, step: 0.1 })] : []),
  ];
}

/**
 * The lancer's numbers: its health (from the next one called), close blows' damage, reach and turn speed; its charge's
 * range from and to, wind-up, speed, overshoot, damage, knock-back, recovery and cooldown; and its pull-back's trigger
 * distance, distance, time and cooldown.
 */
function lancerTunables(lancer: EnemyType, { charge, pullBack }: SkirmishSettings): Tunable[] {
  // The middle of the range a blow's or the charge's damage is rolled from, the range keeping its width.
  const middle = (label: string, holder: { damage: [number, number] }, max: number): Tunable => {
    const spread = (holder.damage[1] - holder.damage[0]) / 2;
    return {
      label, min: 0, max, step: 1,
      get: () => Math.round((holder.damage[0] + holder.damage[1]) / 2),
      set: (v: number) => (holder.damage = [Math.max(0, v - spread), v + spread]),
    };
  };
  return [
    tunable('lancer health', lancer, 'hp', { min: 20, max: 400, step: 5 }),
    middle('lancer butt and kick damage', lancer, 40),
    tunable('lancer butt and kick wind-up seconds', lancer, 'windUp', { min: 0.1, max: 1.5, step: 0.05 }),
    ...Object.entries(lancer.attacks ?? {}).map(([name, attack]) =>
      tunable(`lancer ${name} reach tiles`, attack, 'reach', { min: 0.5, max: 3, step: 0.05 })),
    {
      label: 'lancer turn speed', min: 0.5, max: 12, step: 0.1,
      get: () => lancer.turnSpeed ?? 12,
      set: (v: number) => (lancer.turnSpeed = v),
    },
    tunable('lancer walk speed', lancer, 'speed', { min: 0.5, max: 5, step: 0.1 }),
    tunable('lancer charge from tiles', charge, 'minRange', { min: 1, max: 10, step: 0.25 }),
    tunable('lancer charge to tiles', charge, 'maxRange', { min: 1, max: 12, step: 0.25 }),
    tunable('lancer charge wind-up seconds', charge, 'windUp', { min: 0.1, max: 1.5, step: 0.05 }),
    tunable('lancer charge speed', charge, 'speed', { min: 1, max: 15, step: 0.25 }),
    tunable('lancer charge overshoot tiles', charge, 'overshoot', { min: 0, max: 5, step: 0.25 }),
    middle('lancer charge damage', charge, 60),
    tunable('lancer charge knock-back tiles', charge, 'knockBack', { min: 0, max: 4, step: 0.1 }),
    tunable('lancer charge recovery seconds', charge, 'recover', { min: 0, max: 3, step: 0.05 }),
    tunable('lancer charge cooldown seconds', charge, 'cooldown', { min: 0.5, max: 15, step: 0.5 }),
    tunable('lancer pull-back within tiles', pullBack, 'near', { min: 0.5, max: 5, step: 0.25 }),
    tunable('lancer pull-back tiles', pullBack, 'distance', { min: 0.5, max: 6, step: 0.25 }),
    tunable('lancer pull-back seconds', pullBack, 'seconds', { min: 0.1, max: 1.5, step: 0.05 }),
    tunable('lancer pull-back cooldown seconds', pullBack, 'cooldown', { min: 0.5, max: 15, step: 0.5 }),
  ];
}
