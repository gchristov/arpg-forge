import type { EnemyType } from '../rules/content';
import type { CarrierSettings } from '../extensions/carriers';
import type { HunterSettings } from '../extensions/hunters';
import type { LeapSettings } from '../extensions/leap';
import type { SkirmishSettings } from '../extensions/skirmish';
import type { StandOffSettings } from '../extensions/stand-off';

/**
 * The machines: crawlers in packs, slow heavy loaders, and sentries that shoot from range, each fighting by the
 * standard brain and carrying a part by its own chance, any part alike; and the hunters, tougher machines that wield a
 * part and always drop it: the tracker, with the plasma blade, the lancer, with the thrusters, and the armoured crawler,
 * with plating.
 */
export const ENEMIES: Record<string, EnemyType> = {
  crawler: {
    hp: 16, damage: [3, 7], speed: 2.8, range: 0.8, cooldown: 0.9, windUp: 0.28, aggro: 6,
    xp: 10, drops: { gold: [2, 7], healingChance: 0.12 }, radius: 0.24, groupSize: 2,
    abilities: { carrier: { chance: 0.3 } satisfies CarrierSettings },
  },
  loader: {
    hp: 60, damage: [12, 18], speed: 1.5, range: 1.0, cooldown: 1.6, windUp: 0.55, aggro: 6,
    xp: 24, drops: { gold: [6, 14], healingChance: 0.3 }, radius: 0.4, groupSize: 1,
    abilities: { carrier: { chance: 0.6 } satisfies CarrierSettings },
  },
  // It shoots from close enough to stand on screen as it does: on a phone held upright the view reaches about 2.9 tiles
  // either side of U-7, and from its full range the middle of a sentry beside U-7 stands about 2.6 tiles off.
  sentry: {
    hp: 28, damage: [5, 9], speed: 2.4, range: 2, ranged: true, cooldown: 2.0, windUp: 0.5,
    aggro: 8, xp: 20, drops: { gold: [5, 12], healingChance: 0.25 }, radius: 0.3, groupSize: 1,
    abilities: { carrier: { chance: 0.5 } satisfies CarrierSettings },
  },
  // About two and a half loaders' health, standing its ground under blows. It stalks in slowly, then cuts three times,
  // each cut wound up for a beat long enough to step or dash out of, sweeping the arc in front of it for more than a
  // crawler's bite, then stands only a moment before the next run. From middle range it leaps instead, scanning U-7 a
  // moment and locking on, then crouching long enough to step out of the spot it will land on, coming down harder than a cut, then standing a moment, open.
  tracker: {
    hp: 150, damage: [8, 12], speed: 1.5, range: 1.0, cooldown: 1.2, windUp: 0.7, combo: { blows: 2, gapSeconds: 0.55, finisher: 1.8, names: ['slash', 'thrust'] }, followThrough: 0.55,
    // Each cut's reach is where its blade's tip is as it lands, measured from `mech-stan.glb` at the tracker's height,
    // bent into the cut as its look bends it, at the moment of its clip the blow is played at (`art/look.ts`;
    // `tools/assets/weapon-reach.mjs`): the slash's 2.49 tiles ahead and 0.81 up, crossing its front, and the thrust's
    // 3.20 ahead and 0.85 up, straight ahead, both at U-7's chest. It steps in until the tip reaches U-7's middle,
    // follows U-7 round through the first 55% of the wind-up, then holds its aim.
    attacks: {
      slash: { reach: 2.5, depth: 1, grace: 0.15, arc: 0.6, arcGrace: 0.08, track: 0.55 },
      thrust: { reach: 3.2, depth: 1, grace: 0.15, arc: 0.15, arcGrace: 0.08, track: 0.55 },
    },
    steady: true, turnSpeed: 2.6, aggro: 7, xp: 60, drops: { gold: [12, 24], healingChance: 0.4 }, radius: 0.45, groupSize: 1,
    brain: {
      // It leaps only from further off than its longest cut reaches, so it never leaps where it would cut.
      leap: {
        minRange: 3.5, maxRange: 7, scan: 0.5, windUp: 0.65, flight: 0.5, recover: 0.8, cooldown: 3.5, damage: [16, 22], radius: 1.3,
      } satisfies LeapSettings,
    },
    abilities: { hunter: { part: 'plasmaBlade' } satisfies HunterSettings },
  },
  // Between a loader and the tracker in health, a hit-and-run skirmisher on the thrusters. From middle range it lines up
  // on U-7, winds up with its thrusters flaring long enough to step aside, then blasts along a line fixed as it wound
  // up, a little past where U-7 stood, at nearly three times its walk, hitting hard and knocking U-7 back, and stands
  // open a moment. Come close, it hops back out of reach, but only every few seconds; caught with its hop spent, it
  // butts with its pod and kicks, having no arms.
  lancer: {
    hp: 110, damage: [6, 10], speed: 2, range: 1.0, cooldown: 1.1, windUp: 0.45,
    combo: { blows: 2, gapSeconds: 0.35, names: ['butt', 'kick'] }, followThrough: 0.3,
    // Each blow's reach is where its pod's face or its foot is as it lands, measured from `mech-leela.glb` at the
    // lancer's height at the moment of its clip the blow is played at (`art/look.ts`; `tools/assets/weapon-reach.mjs`):
    // the butt's pod 1.10 tiles ahead and 1.16 up, thrown forward into it as its look leans it, at U-7's head, and the
    // kick's foot 1.59 ahead at the ankle and 1.69 at the toes, 0.8 to 1 up, at U-7's upper chest. It steps in until they
    // reach half way into U-7 and follows U-7 round through the first 60% of the wind-up.
    attacks: {
      butt: { reach: 1.1, depth: 0.5, grace: 0.15, arc: 0.3, arcGrace: 0.08, track: 0.6 },
      kick: { reach: 1.65, depth: 0.5, grace: 0.15, arc: 0.3, arcGrace: 0.08, track: 0.6 },
    },
    // Its body 0.45 tiles round, as far as its legs stand apart.
    steady: true, turnSpeed: 4, aggro: 8, xp: 45, drops: { gold: [10, 20], healingChance: 0.35 }, radius: 0.45, groupSize: 1,
    brain: {
      skirmish: {
        // It charges only from further off than it hops back from, so it never charges where it would hop.
        charge: {
          minRange: 3.5, maxRange: 7, windUp: 0.6, speed: 9, overshoot: 1.5, skid: 1.3, damage: [25, 33], knockBack: 1.2, recover: 0.8,
          cooldown: 4.5,
        },
        pullBack: { near: 2, distance: 3, seconds: 0.35, cooldown: 4 },
      } satisfies SkirmishSettings,
    },
    abilities: { hunter: { part: 'thrusters' } satisfies HunterSettings },
  },
  // The heaviest hunter, a wide armoured walker on four legs, two and a half times U-7's height, that will carry plating
  // and fight with the gun on its turret. For now it only comes on: slowly, turning slowly, walking at U-7 and standing
  // its ground about 3 tiles off, its turret tracking U-7 on its own. Its body is as wide as its hull, the legs
  // standing out past it (`art/look.ts`). It strikes at nothing yet, so its blow's numbers are only its kind's
  // placeholders.
  armouredCrawler: {
    hp: 220, damage: [0, 0], speed: 1.2, range: 1.0, cooldown: 1.5, windUp: 0.6,
    steady: true, turnSpeed: 1.5, aggro: 9, xp: 90, drops: { gold: [16, 30], healingChance: 0.5 }, radius: 1.05, groupSize: 1,
    brain: { standOff: { distance: 3.5, slack: 0.5, facing: 0.8 } satisfies StandOffSettings },
    abilities: { hunter: { part: 'plating' } satisfies HunterSettings },
  },
};

/** What each hunter is called, over it while it stands. */
export const HUNTER_NAMES: Record<string, string> = { tracker: 'Tracker', lancer: 'Lancer', armouredCrawler: 'Armoured Crawler' };
