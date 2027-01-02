import type { GameContent } from '../rules/content';
import { ARENA, buildArena } from '../levels/arena';
import { BASIC, BASIC_ATTACK } from '../extensions/basic-attack';
import { CARRIER } from '../extensions/carrier-ability';
import { DASH } from '../extensions/dash';
import { HUNTER, HUNTER_ABILITY } from '../extensions/hunters';
import { LEAP, LEAP_BRAIN } from '../extensions/leap';
import { LINK } from '../extensions/link';
import { PLATING } from '../extensions/plating';
import { SKIRMISH, SKIRMISH_BRAIN } from '../extensions/skirmish';
import { STAND_OFF, STAND_OFF_BRAIN } from '../extensions/stand-off';
import { SHOVE, SHOVE_MOVE } from '../rules/shove';
import { newUnrecalledData } from '../extensions/unrecalled-state';
import { ENEMIES } from './enemies';
import { HERO } from './hero';

/** Unrecalled as the rules see it: the practice arena, with its crowds of machines and the hunters it can call. */
export function unrecalledContent(): GameContent {
  return {
    levels: [buildArena()],
    startLevel: ARENA,
    hero: HERO,
    enemies: ENEMIES,
    // Machines grow a fifth stronger each level U-7 gains, a little less than U-7 itself, so it stays slightly ahead.
    enemyGrowthPerHeroLevel: 0.2,
    // A machine gives up once U-7 has been 9 tiles from its home for a second, so running off, or dashing, gets away.
    leash: { distance: 9, graceSeconds: 1 },
    // A crowd wiped out comes back 10 seconds on, once U-7 is more than 4 tiles from every one of its spots.
    crowdReturn: { seconds: 10, clearance: 4 },
    abilities: { carrier: CARRIER, [HUNTER]: HUNTER_ABILITY },
    brains: { [LEAP]: LEAP_BRAIN, [SKIRMISH]: SKIRMISH_BRAIN, [STAND_OFF]: STAND_OFF_BRAIN },
    newGame: newUnrecalledData,
    weaponAttacks: { [BASIC_ATTACK]: BASIC },
    heroMoves: { link: LINK, dash: DASH, [SHOVE_MOVE]: SHOVE },
    heroGuards: { plating: PLATING },
  };
}
