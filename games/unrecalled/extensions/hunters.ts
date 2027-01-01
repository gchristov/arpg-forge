import { dist } from '../../../engine/core/math';
import { isBlocked } from '../../../engine/world/collision';
import { hasLineOfSight } from '../../../engine/world/line-of-sight';
import type { EnemyAbility } from '../rules/abilities';
import { inRun, striking } from '../rules/moves/strike';
import { makeEnemy } from '../rules/spawning';
import { currentLevel, type Enemy, type GameState, type SimEvent } from '../rules/state';
import { leapPhase } from './leap';
import { PART_IDS, type PartId } from './parts';

/**
 * A hunter, as its `hunter` settings in its `abilities`: a tougher machine that wields a part (`part`), always carrying
 * it and dropping it where it falls, whatever the arena's carriers are set to (`carriers.ts`). Its wreck can't be
 * Linked onto (`allies.ts`).
 */
export interface HunterSettings {
  part: PartId;
}

/** The ability's name in an enemy kind's `abilities`. */
export const HUNTER = 'hunter';

export const HUNTER_ABILITY: EnemyAbility<HunterSettings> = {
  check: (settings) => (PART_IDS.includes(settings.part) ? [] : [`wields unknown part "${settings.part}"`]),
};

export const hunterSettingsOf = (state: GameState, kind: string): HunterSettings | undefined =>
  state.rules.enemies[kind]?.abilities?.[HUNTER] as HunterSettings | undefined;

/** Whether a machine of `kind` is a hunter. */
export const isHunter = (state: GameState, kind: string): boolean => hunterSettingsOf(state, kind) !== undefined;

/** The part a machine of `kind` wields, if it's a hunter. */
export const wieldedPart = (state: GameState, kind: string): PartId | null => hunterSettingsOf(state, kind)?.part ?? null;

/**
 * Whether a hunter has its part out, for its look: through each strike, from its wind-up to its follow-through, through
 * a run of them, and while it crouches for a leap and flies; put away as a run's pause or a leap's recovery begins, and
 * while it stalks.
 */
export const wieldsNow = (e: Enemy): boolean => {
  if (e.dead) return false;
  const leap = leapPhase(e);
  return striking(e) || inRun(e) || leap === 'crouch' || leap === 'flight';
};

/**
 * Where a hunter is called to: open floor `distances` tiles from U-7, the nearest first, in sight of it and further than
 * `clearOfCrowds` from every crowd's spot.
 */
const CALL = { distances: [5.5, 5, 6], clearOfCrowds: 4, turns: 24 };

/**
 * Calls a hunter of `kind` onto open floor in front of U-7 or round it (`CALL`), coming for U-7 at once: in no crowd,
 * so it never comes back, and hunting U-7 wherever it goes, never giving up or going home to heal. The machine called:
 * none if `kind` isn't a hunter or there's no room.
 */
export function callHunter(state: GameState, kind: string, events: SimEvent[]): Enemy | null {
  if (!isHunter(state, kind)) return null;
  const ls = currentLevel(state);
  const spot = spotFor(state, kind);
  if (!spot) return null;
  const hunter = makeEnemy(state, kind, spot.x, spot.y, ls.enemyStrength);
  hunter.mode = 'chase';
  hunter.hunting = true;
  ls.enemies.push(hunter);
  events.push({ type: 'EnemySpawned', enemyId: hunter.id, kind: hunter.kind, x: spot.x, y: spot.y });
  return hunter;
}

/**
 * A spot for a machine of `kind`, turning from the way U-7 faces a little further each way until one is clear; null if
 * none is.
 */
function spotFor(state: GameState, kind: string): { x: number; y: number } | null {
  const { hero } = state;
  const facing = Math.atan2(hero.facingY, hero.facingX);
  for (const distance of CALL.distances) {
    for (let k = 0; k < CALL.turns; k++) {
      // 0, +1, -1, +2, -2... steps round from straight ahead.
      const turn = (k % 2 === 1 ? 1 : -1) * Math.ceil(k / 2) * ((2 * Math.PI) / CALL.turns);
      const spot = { x: hero.x + Math.cos(facing + turn) * distance, y: hero.y + Math.sin(facing + turn) * distance };
      if (clear(state, spot, kind)) return spot;
    }
  }
  return null;
}

/** Whether a machine of `kind` could stand at `spot`: open floor in U-7's sight, clear of the crowds' spots. */
function clear(state: GameState, spot: { x: number; y: number }, kind: string): boolean {
  const ls = currentLevel(state);
  const { map } = ls.level;
  const { hero } = state;
  const radius = state.rules.enemies[kind]!.radius;
  if (isBlocked(map, spot.x, spot.y, radius) || !hasLineOfSight(map, hero.x, hero.y, spot.x, spot.y, radius)) return false;
  return ls.crowds.every((crowd) => crowd.spawns.every((s) => dist(s.x, s.y, spot.x, spot.y) > CALL.clearOfCrowds));
}
