import type { Skill } from '../rules/content';
import type { GameState } from '../rules/state';
import { reached } from '../rules/story-steps';
import { EMP_SLOT } from '../content/hero';
import { isBigMachine } from '../content/enemies';
import { BODY_PARTS } from '../content/parts';
import { DASH_MOVE } from '../extensions/dash';
import { linkAction, type LinkAction } from '../extensions/link-target';
import { hasFromParts, slotsOf, swapsWeapons } from '../extensions/slots';

/**
 * The HUD's buttons that come and go, by what U-7 can do now; attack and the patch kits are always there. Link shows
 * only while it can act, the swap only while U-7 carries more than one weapon and swaps them (not in the practice
 * arena, where it changes weapons by salvaging), and the EMP and the dash only while U-7 has them: in the arena, from a
 * part worn.
 */
export interface HudButtons {
  link: LinkAction | null;
  /** Whether Link's button pulses, as a nudge to press it now. */
  linkPulses: boolean;
  /** The weapon the swap button swaps to. */
  swapTo: string | null;
  emp: Skill | null;
  dash: boolean;
}

/**
 * Which of the HUD's buttons show now. `empWithheld` keeps the EMP's hidden while the scene that gives it plays, and
 * `linkByButton` is false while Link is only by tapping. Link's button pulses whenever it shows, unless
 * `linkPulsesOnlyForBig`, when finishing a machine only pulses for a big one.
 */
export function hudButtons(
  state: GameState,
  { empWithheld, linkByButton, linkPulsesOnlyForBig = false }: { empWithheld: boolean; linkByButton: boolean; linkPulsesOnlyForBig?: boolean },
): HudButtons {
  const { hero } = state;
  const { weapons } = hero;
  const swapTo = swapsWeapons(state) && weapons.length > 1 ? weapons[(weapons.indexOf(hero.weapon ?? '') + 1) % weapons.length]! : null;
  const skill = state.rules.hero.skills[EMP_SLOT];
  const emp = skill && (skill.fromStep === undefined || reached(state, skill.fromStep)) && !empWithheld &&
    hasFromParts(state, BODY_PARTS, { skill: skill.id }) ? skill : null;
  const dash = state.rules.hero.moves?.[DASH_MOVE] !== undefined && slotsOf(state) !== undefined &&
    hasFromParts(state, BODY_PARTS, { move: DASH_MOVE });
  const link = linkByButton ? linkAction(state) : null;
  const linkPulses = link !== null && (!linkPulsesOnlyForBig || link.does !== 'finish' || isBigMachine(link.target.kind));
  return { link, linkPulses, swapTo, emp, dash };
}
