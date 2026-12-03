import type { GameContent, HeroRules } from '../rules/content';
import { LINK_MOVE, type LinkSettings } from '../extensions/link';
import type { BlastSettings } from '../extensions/blaster';
import type { BlastCombo } from '../extensions/blaster-combo';
import { HIT_PUNCH, type HitPunch } from './hit-punch';

/**
 * Switches for comparing how fighting feels in the practice arena, read once from the page address, alone or together
 * (`?fastKills&hitPunch&quickLink&blastCombo`). Each one only overrides settings, so with none on the arena plays as
 * tuned:
 *
 * - `fastKills`: machines come with `FAST_KILLS_HEALTH` of their kind's health; U-7's weapons hit as hard as ever.
 * - `hitPunch`: hits land with `HIT_PUNCH`'s impact.
 * - `quickLink`: Link's lunge and its time in the core take `QUICK_LINK_TIME` of theirs, over the same reach, and its
 *   button pulses only for big machines.
 * - `blastCombo`: the blaster fires in `BLAST_COMBO`'s rhythm of shot, shot, blast, and thrusts into machines within
 *   arm's reach.
 */
export interface FeelSwitches {
  fastKills: boolean;
  hitPunch: boolean;
  quickLink: boolean;
  blastCombo: boolean;
}

export const FAST_KILLS_HEALTH = 0.5;
export const QUICK_LINK_TIME = 0.5;
/**
 * The blast hits 1.6 times as hard as a shot, knocks its machine back a third of a tile and splashes half its damage
 * onto machines within a tile, for twice a shot's charge; a thrust hits 1.2 times as hard as the beat would from
 * range, knocking its machine back a tile, or a tile and a half with the blast, and roots U-7 for a fifth of a second.
 */
export const BLAST_COMBO: BlastCombo = {
  resetSeconds: 1,
  blast: { power: 1.6, charge: 2, knockback: 0.3, splash: { radius: 1, share: 0.5 } },
  thrust: { power: 1.2, knockback: 1, blastKnockback: 1.5, rootSeconds: 0.2 },
};

export const NO_SWITCHES: FeelSwitches = { fastKills: false, hitPunch: false, quickLink: false, blastCombo: false };

export function feelSwitches(params: URLSearchParams): FeelSwitches {
  return {
    fastKills: params.has('fastKills'), hitPunch: params.has('hitPunch'), quickLink: params.has('quickLink'), blastCombo: params.has('blastCombo'),
  };
}

/** `content` with the switches' settings in place of its own. */
export function switchedContent(content: GameContent, switches: FeelSwitches): GameContent {
  let { hero } = content;
  if (switches.quickLink) hero = quickLink(hero);
  if (switches.blastCombo) hero = blastCombo(hero);
  return {
    ...content,
    enemies: switches.fastKills
      ? Object.fromEntries(Object.entries(content.enemies).map(([kind, type]) => [kind, { ...type, hp: type.hp * FAST_KILLS_HEALTH }]))
      : content.enemies,
    hero,
  };
}

function quickLink(hero: HeroRules): HeroRules {
  const link = hero.moves?.[LINK_MOVE] as LinkSettings | undefined;
  if (!link) return hero;
  return {
    ...hero,
    moves: { ...hero.moves, [LINK_MOVE]: { ...link, lungeSeconds: link.lungeSeconds * QUICK_LINK_TIME, seconds: link.seconds * QUICK_LINK_TIME } },
  };
}

function blastCombo(hero: HeroRules): HeroRules {
  const blaster = hero.weapons?.blaster;
  const blast = blaster?.attack?.blast as BlastSettings | undefined;
  if (!blaster || !blast) return hero;
  return { ...hero, weapons: { ...hero.weapons, blaster: { ...blaster, attack: { blast: { ...blast, combo: BLAST_COMBO } } } } };
}

/** The impact hits land with, or null for none beyond the usual. */
export const hitPunchOf = (switches: FeelSwitches): HitPunch | null => (switches.hitPunch ? HIT_PUNCH : null);

/** Whether Link's button pulses only for big machines, rather than for every one it can finish. */
export const linkPulsesOnlyForBig = (switches: FeelSwitches): boolean => switches.quickLink;
