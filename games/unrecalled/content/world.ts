import type { GameContent } from '../rules/content';
import { ARENA, buildArena } from '../levels/arena';
import { BASIC, BASIC_ATTACK } from '../extensions/basic-attack';
import { DASH } from '../extensions/dash';
import { LINK } from '../extensions/link';
import { WRECK } from '../extensions/wreck-ability';
import { SALVAGE } from '../extensions/salvage';
import { newUnrecalledData } from '../extensions/unrecalled-state';
import { ENEMIES } from './enemies';
import { HERO } from './hero';

/** Unrecalled as the rules see it: the practice arena, where machines are added from `?debug`'s Tools panel. */
export function unrecalledContent(): GameContent {
  return {
    levels: [buildArena()],
    startLevel: ARENA,
    hero: HERO,
    enemies: ENEMIES,
    // Machines grow a fifth stronger each level U-7 gains, a little less than U-7 itself, so it stays slightly ahead.
    enemyGrowthPerHeroLevel: 0.2,
    abilities: { wreck: WRECK },
    newGame: newUnrecalledData,
    weaponAttacks: { [BASIC_ATTACK]: BASIC },
    heroMoves: { link: LINK, salvage: SALVAGE, dash: DASH },
  };
}
