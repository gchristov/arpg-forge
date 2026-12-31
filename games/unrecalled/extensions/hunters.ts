import { dist } from '../../../engine/core/math';
import { isBlocked } from '../../../engine/world/collision';
import { hasLineOfSight } from '../../../engine/world/line-of-sight';
import type { EnemyAbility } from '../rules/abilities';
import { makeEnemy } from '../rules/spawning';
import { currentLevel, type Enemy, type GameState, type SimEvent } from '../rules/state';
import { PART_IDS, type PartId } from './parts';

/**
 * A hunter, as its `hunter` settings in its `abilities`: a tougher machine that wields a part (`part`), always carrying
 * it and dropping it where it falls, whatever the arena's carriers are set to (`carriers.ts`), and the machines that come
 * with it when it's called (`escort`, by kind).
 */
export interface HunterSettings {
  part: PartId;
  escort: string[];
}

/** The ability's name in an enemy kind's `abilities`. */
export const HUNTER = 'hunter';

export const HUNTER_ABILITY: EnemyAbility<HunterSettings> = {
  bringsIn: (settings) => settings.escort,
  check: (settings) => (PART_IDS.includes(settings.part) ? [] : [`wields unknown part "${settings.part}"`]),
};

export const hunterSettingsOf = (state: GameState, kind: string): HunterSettings | undefined =>
  state.rules.enemies[kind]?.abilities?.[HUNTER] as HunterSettings | undefined;

/** The part a machine of `kind` wields, if it's a hunter. */
export const wieldedPart = (state: GameState, kind: string): PartId | null => hunterSettingsOf(state, kind)?.part ?? null;

/**
 * Where a hunter is called to: open floor `distances` tiles from U-7, the nearest first, in sight of it and further than
 * `clearOfCrowds` from every crowd's spot, its escort `besides` tiles apart on either side of it, across the way to
 * U-7.
 */
const CALL = { distances: [5.5, 5, 6], clearOfCrowds: 4, besides: 1.1, turns: 24 };

/**
 * Calls a hunter of `kind` with its escort onto open floor in front of U-7 or round it (`CALL`), coming for U-7 at once:
 * in no crowd, so they never come back, and leashed to where they were called. The machines called: none if `kind`
 * isn't a hunter or there's no room.
 */
export function callHunter(state: GameState, kind: string, events: SimEvent[]): Enemy[] {
  const settings = hunterSettingsOf(state, kind);
  if (!settings) return [];
  const ls = currentLevel(state);
  const kinds = [kind, ...settings.escort];
  const spots = spotsFor(state, kinds);
  if (!spots) return [];
  return spots.map(({ x, y }, i) => {
    const machine = makeEnemy(state, kinds[i]!, x, y, ls.enemyStrength);
    machine.mode = 'chase';
    ls.enemies.push(machine);
    events.push({ type: 'EnemySpawned', enemyId: machine.id, kind: machine.kind, x, y });
    return machine;
  });
}

/**
 * Spots for `kinds`, the first in the middle and the rest beside it, turning from the way U-7 faces a little further
 * each way until every spot is clear; null if none is.
 */
function spotsFor(state: GameState, kinds: string[]): Array<{ x: number; y: number }> | null {
  const { hero } = state;
  const facing = Math.atan2(hero.facingY, hero.facingX);
  for (const distance of CALL.distances) {
    for (let k = 0; k < CALL.turns; k++) {
      // 0, +1, -1, +2, -2... steps round from straight ahead.
      const turn = (k % 2 === 1 ? 1 : -1) * Math.ceil(k / 2) * ((2 * Math.PI) / CALL.turns);
      const ax = Math.cos(facing + turn);
      const ay = Math.sin(facing + turn);
      const cx = hero.x + ax * distance;
      const cy = hero.y + ay * distance;
      const spots = kinds.map((_, i) => {
        const side = i === 0 ? 0 : (i % 2 === 1 ? 1 : -1) * Math.ceil(i / 2) * CALL.besides;
        return { x: cx - ay * side, y: cy + ax * side };
      });
      if (spots.every((spot, i) => clear(state, spot, kinds[i]!))) return spots;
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
