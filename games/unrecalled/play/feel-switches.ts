import type { GameContent } from '../rules/content';
import { LINK_MOVE, type LinkSettings } from '../extensions/link';
import { HIT_PUNCH, type HitPunch } from './hit-punch';

/**
 * Switches for comparing how fighting feels in the practice arena, read once from the page address, alone or together
 * (`?fastKills&hitPunch&quickLink`). Each one only overrides settings, so with none on the arena plays as tuned:
 *
 * - `fastKills`: machines come with `FAST_KILLS_HEALTH` of their kind's health; U-7's weapons hit as hard as ever.
 * - `hitPunch`: hits land with `HIT_PUNCH`'s impact.
 * - `quickLink`: Link's lunge and its time in the core take `QUICK_LINK_TIME` of theirs, over the same reach, and its
 *   button pulses only for big machines.
 */
export interface FeelSwitches {
  fastKills: boolean;
  hitPunch: boolean;
  quickLink: boolean;
}

export const FAST_KILLS_HEALTH = 0.5;
export const QUICK_LINK_TIME = 0.5;

export const NO_SWITCHES: FeelSwitches = { fastKills: false, hitPunch: false, quickLink: false };

export function feelSwitches(params: URLSearchParams): FeelSwitches {
  return { fastKills: params.has('fastKills'), hitPunch: params.has('hitPunch'), quickLink: params.has('quickLink') };
}

/** `content` with the switches' settings in place of its own. */
export function switchedContent(content: GameContent, switches: FeelSwitches): GameContent {
  const { hero } = content;
  const link = hero.moves?.[LINK_MOVE] as LinkSettings | undefined;
  return {
    ...content,
    enemies: switches.fastKills
      ? Object.fromEntries(Object.entries(content.enemies).map(([kind, type]) => [kind, { ...type, hp: type.hp * FAST_KILLS_HEALTH }]))
      : content.enemies,
    hero: switches.quickLink && link
      ? {
        ...hero,
        moves: {
          ...hero.moves,
          [LINK_MOVE]: { ...link, lungeSeconds: link.lungeSeconds * QUICK_LINK_TIME, seconds: link.seconds * QUICK_LINK_TIME },
        },
      }
      : hero,
  };
}

/** The impact hits land with, or null for none beyond the usual. */
export const hitPunchOf = (switches: FeelSwitches): HitPunch | null => (switches.hitPunch ? HIT_PUNCH : null);

/** Whether Link's button pulses only for big machines, rather than for every one it can finish. */
export const linkPulsesOnlyForBig = (switches: FeelSwitches): boolean => switches.quickLink;
