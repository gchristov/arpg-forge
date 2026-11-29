import { chance } from '../../../engine/core/rng';
import { dist } from '../../../engine/core/math';
import type { EnemyAbility } from '../../../engine/sim/abilities';
import type { HeroMove } from '../../../engine/sim/hero-moves';
import { currentLevel, type Command, type Enemy, type GameState, type SimEvent } from '../../../engine/sim/state';
import { steerTowards } from '../../../engine/sim/walking';
import { hasLineOfSight } from '../../../engine/world/line-of-sight';

/** What a kind of machine leaves in its wreck: the part, by its id, and the chance its wreck has one. */
export interface WreckSettings {
  part: string;
  chance: number;
}

/**
 * How wrecks last: one carrying a part stays where it fell for `seconds` before it crumbles, at most `most` of them
 * at once, the oldest crumbling first to make room; one carrying nothing crumbles at once.
 */
export interface WreckRules {
  seconds: number;
  most: number;
}

/**
 * Salvaging a wreck with Link: one carrying a part within `range` tiles of U-7 (past both their edges) and in sight.
 * U-7 dashes up to it at `dash` times its speed, for at most `approachSeconds`, until within `reach`, then holds its
 * hand in it for `seconds` and takes the part. Any command, such as walking away, stops it; hits don't, but they still hurt.
 */
export interface SalvageSettings {
  range: number;
  reach: number;
  dash: number;
  approachSeconds: number;
  seconds: number;
}

/** The move's name, as U-7's rules and the `move` command call it. */
export const SALVAGE_MOVE = 'salvage';

/**
 * The signals sent as U-7's hand goes into a wreck, and as it comes out with a part, from a wreck or from a machine
 * it finished, for the look and sound.
 */
export const SALVAGE_SIGNALS = { started: 'salvageStarted', taken: 'partTaken' } as const;

/** What a wreck keeps in its memory: 1 once it has been made a wreck, and 1 while it still carries its part. */
const WRECKED = 'wrecked';
const CARRIES = 'carriesPart';

/** The part this kind of machine leaves, by its id, if any. */
export const partOf = (state: GameState, kind: string): string | undefined =>
  (state.rules.enemies[kind]?.abilities?.wreck as WreckSettings | undefined)?.part;

/** Whether this is a wreck that still carries its part, before it crumbles. */
export const carriesPart = (e: Enemy): boolean => e.dead && e.memory[CARRIES] === 1 && e.deadFor < e.remainsFor;

/** Whether U-7 can salvage this wreck now: it carries a part, near enough and in sight. */
export function canSalvage(state: GameState, e: Enemy): boolean {
  const settings = state.rules.hero.moves?.[SALVAGE_MOVE] as SalvageSettings | undefined;
  const { hero } = state;
  if (!settings || hero.dead || hero.move || !carriesPart(e)) return false;
  if (dist(hero.x, hero.y, e.x, e.y) - hero.r - e.r > settings.range) return false;
  return hasLineOfSight(currentLevel(state).level.map, hero.x, hero.y, e.x, e.y);
}

/** The nearest wreck U-7 can salvage now, if any. */
export function salvageTarget(state: GameState): Enemy | null {
  const { hero } = state;
  let best: Enemy | null = null;
  let bestDistance = Infinity;
  for (const e of currentLevel(state).enemies) {
    if (!canSalvage(state, e)) continue;
    const d = dist(hero.x, hero.y, e.x, e.y);
    if (d < bestDistance) [best, bestDistance] = [e, d];
  }
  return best;
}

/** The salvageable wreck under a tap at (`x`, `y`), if any: one whose body the tap lands on, or near. */
export function wreckAt(state: GameState, x: number, y: number): Enemy | null {
  return currentLevel(state).enemies.find((e) => canSalvage(state, e) && dist(x, y, e.x, e.y) < e.r + 0.6) ?? null;
}

/** The command that salvages the wreck `enemyId`. */
export const salvageCommand = (enemyId: number): Command => ({ type: 'move', name: SALVAGE_MOVE, enemyId });

/**
 * Turns the fallen into wrecks, each kind by its `wreck` settings: once a step, any machine that has just died on
 * the level becomes a wreck that carries its part or not, by chance, and lasts by the `rules`. See EXTENSIONS.md.
 */
export function wrecks(rules: WreckRules): EnemyAbility<WreckSettings> {
  return {
    afterEnemies(state, level) {
      let standing = 0;
      for (const e of level.enemies) {
        if (!e.dead) continue;
        if (e.memory[WRECKED] !== 1) {
          const carries = wreck(state, e);
          e.memory[CARRIES] = carries ? 1 : 0;
          e.remainsFor = carries ? rules.seconds : 0;
        }
        if (carriesPart(e)) standing++;
      }
      for (; standing > rules.most; standing--) crumble(oldestWreck(level.enemies)!);
    },
  };
}

/** Makes `e` a wreck, once: whether, by its kind's chance, it carries a part. */
function wreck(state: GameState, e: Enemy): boolean {
  e.memory[WRECKED] = 1;
  const settings = state.rules.enemies[e.kind]?.abilities?.wreck as WreckSettings | undefined;
  return settings !== undefined && chance(state.rng, settings.chance);
}

/**
 * For a machine U-7 has just finished with its hand in it: U-7 takes the part it carries, if it carries one, there and
 * then, so its wreck is left with nothing.
 */
export function takePartAsItDies(state: GameState, e: Enemy, events: SimEvent[]): void {
  if (e.memory[WRECKED] === 1) return;
  if (wreck(state, e)) events.push({ type: 'Signal', name: SALVAGE_SIGNALS.taken, x: e.x, y: e.y, enemyId: e.id });
  e.memory[CARRIES] = 0;
}

function oldestWreck(enemies: Enemy[]): Enemy | null {
  let oldest: Enemy | null = null;
  for (const e of enemies) if (carriesPart(e) && (!oldest || e.deadFor > oldest.deadFor)) oldest = e;
  return oldest;
}

/** The wreck has nothing more to give, and starts to fade. */
function crumble(e: Enemy): void {
  e.memory[CARRIES] = 0;
  e.remainsFor = Math.min(e.remainsFor, e.deadFor);
}

/** Keeps in its memory `approaching` (the seconds left to get close) and `held` (the seconds the hand has been in). */
export const SALVAGE: HeroMove<SalvageSettings> = {
  commands: 'cancel',

  begin({ state, target, memory, settings }) {
    if (!target || !canSalvage(state, target)) return false;
    memory.approaching = settings.approachSeconds;
    memory.held = 0;
    return true;
  },

  update({ state, target, memory, settings, events, dt }) {
    if (!target || !carriesPart(target)) return true;
    const { hero } = state;
    const d = dist(hero.x, hero.y, target.x, target.y) || 1;
    hero.facingX = (target.x - hero.x) / d;
    hero.facingY = (target.y - hero.y) / d;
    if (memory.held === 0) {
      memory.approaching! -= dt;
      if (d - hero.r - target.r > settings.reach) {
        if (memory.approaching! <= 0) return true;
        steerTowards(currentLevel(state).level.map, hero, target.x, target.y, hero.speed * settings.dash, dt);
        hero.moving = true;
        return false;
      }
      hero.moving = false;
      events.push({ type: 'Signal', name: SALVAGE_SIGNALS.started, x: target.x, y: target.y, enemyId: target.id });
    }
    memory.held! += dt;
    if (memory.held! < settings.seconds) return false;
    crumble(target);
    events.push({ type: 'Signal', name: SALVAGE_SIGNALS.taken, x: target.x, y: target.y, enemyId: target.id });
    return true;
  },
};

/** How far into salvaging the hero is, from 0 to 1, if they're salvaging; null if not. */
export function salvageProgress(state: GameState): number | null {
  const { move } = state.hero;
  const settings = state.rules.hero.moves?.[SALVAGE_MOVE] as SalvageSettings | undefined;
  if (move?.name !== SALVAGE_MOVE || !settings) return null;
  return Math.min(1, (move.memory.held ?? 0) / settings.seconds);
}
