import type { Skill } from '../rules/content';
import type { GameState } from '../rules/state';
import { reached } from '../rules/story-steps';
import { EMP_SLOT } from '../content/hero';
import { DASH_MOVE } from '../extensions/dash';
import { linkAction, type LinkAction } from '../extensions/link-target';

/**
 * The HUD's buttons that come and go, by what U-7 can do now; attack and the patch kits are always there. Link shows
 * only while it can act, the swap only while U-7 carries more than one weapon, and the EMP only once the story has given
 * it. The dash is always there, wherever U-7 has it.
 */
export interface HudButtons {
  link: LinkAction | null;
  /** The weapon the swap button swaps to. */
  swapTo: string | null;
  emp: Skill | null;
  dash: boolean;
}

/**
 * Which of the HUD's buttons show now. `empWithheld` keeps the EMP's hidden while the scene that gives it plays, and
 * `linkByButton` is false while Link is only by tapping.
 */
export function hudButtons(state: GameState, { empWithheld, linkByButton }: { empWithheld: boolean; linkByButton: boolean }): HudButtons {
  const { hero } = state;
  const { weapons } = hero;
  const swapTo = weapons.length > 1 ? weapons[(weapons.indexOf(hero.weapon ?? '') + 1) % weapons.length]! : null;
  const skill = state.rules.hero.skills[EMP_SLOT];
  const emp = skill && (skill.fromStep === undefined || reached(state, skill.fromStep)) && !empWithheld ? skill : null;
  const dash = state.rules.hero.moves?.[DASH_MOVE] !== undefined;
  return { link: linkByButton ? linkAction(state) : null, swapTo, emp, dash };
}
