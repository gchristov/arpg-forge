import { regrowEnemies } from '../rules/enemy-strength';
import type { GameState, SimEvent } from '../rules/state';

/**
 * Sets U-7's level `by` levels up or down, never below 1, from the arena's Tools panel: its most health, damage and XP
 * to the next level as levelling up from level 1 would leave them, with no XP towards the next and its health full,
 * unless it's down. Standing machines regrow to match the new level. Going up is a level-up, for its label and sound.
 */
export function shiftHeroLevel(state: GameState, by: number, events: SimEvent[]): void {
  const { hero } = state;
  const was = hero.level;
  const level = Math.max(1, was + by);
  if (level === was) return;
  const rules = state.rules.hero;
  const up = rules.levelUp;
  const gained = level - 1;
  hero.level = level;
  hero.maxHp = rules.health + up.health * gained;
  hero.damage = [rules.damage[0] + up.damage[0] * gained, rules.damage[1] + up.damage[1] * gained];
  hero.xp = 0;
  hero.xpNext = rules.xpForLevel2;
  for (let l = 1; l < level; l++) hero.xpNext = Math.round(hero.xpNext * up.xpGrowth);
  if (!hero.dead) hero.hp = hero.maxHp;
  regrowEnemies(state);
  if (level > was) events.push({ type: 'LevelUp', level });
}
