import { dist } from '../../../engine/core/math';
import type { HeroMove } from '../rules/hero-moves';
import { currentLevel, type Enemy, type GameState, type SimEvent } from '../rules/state';
import { steerTowards } from '../rules/walking';
import { hasLineOfSight } from '../../../engine/world/line-of-sight';
import { CARRIES, losePart, PART_SIGNALS } from './carriers';

/**
 * How wrecks last: one carrying a part stays where it fell for `seconds` before it crumbles, at most `most` of them
 * at once, the oldest crumbling first to make room; one carrying nothing crumbles at once.
 */
export interface WreckRules {
  seconds: number;
  most: number;
}

/**
 * Salvaging a wreck: one carrying a part within `range` tiles of U-7 (past both their edges) and in sight. U-7 dashes
 * up to it at `dash` times its speed, for at most `approachSeconds`, until within `reach`, then holds its hand in it for
 * `seconds` and takes the part. Any command, such as walking away, stops it; hits don't, but they still hurt.
 *
 * `partLostOnKill`: a machine carrying a part that's killed by plain damage, before Link takes its part, loses it,
 * leaving no wreck to salvage; when false, its wreck keeps the part.
 */
export interface SalvageSettings {
  range: number;
  reach: number;
  dash: number;
  approachSeconds: number;
  seconds: number;
  partLostOnKill: boolean;
}

/** The move's name, as U-7's rules and the `move` command call it. */
export const SALVAGE_MOVE = 'salvage';

/** The signal sent as U-7's hand goes into a wreck, for the look and sound; the part coming out is `PART_SIGNALS.taken`. */
export const SALVAGE_SIGNALS = { started: 'salvageStarted' } as const;

/** What a wreck keeps in its memory: 1 once it has been made a wreck. */
const WRECKED = 'wrecked';

const settingsOf = (state: GameState): SalvageSettings | undefined =>
  state.rules.hero.moves?.[SALVAGE_MOVE] as SalvageSettings | undefined;

/** Whether this is a wreck that still carries its part, before it crumbles. */
export const carriesPart = (e: Enemy): boolean => e.dead && e.memory[CARRIES] === 1 && e.deadFor < e.remainsFor;

/** Whether U-7 can salvage this wreck now: it carries a part, near enough and in sight. */
function canSalvage(state: GameState, e: Enemy): boolean {
  const settings = settingsOf(state);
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

/**
 * Turns the fallen into wrecks: once a step, after the machines have moved, any machine that has just died on U-7's
 * level becomes a wreck, lasting by the `rules` if it still carries its part. A carrier killed by plain damage, before
 * Link took its part, loses it when the salvage settings' `partLostOnKill` says so, with a `PART_SIGNALS.lost` signal
 * for the look. See EXTENSIONS.md.
 */
export function wrecks(rules: WreckRules): (state: GameState, events: SimEvent[]) => void {
  return (state, events) => {
    const level = currentLevel(state);
    let standing = 0;
    for (const e of level.enemies) {
      if (!e.dead) continue;
      if (e.memory[WRECKED] !== 1) wreck(state, e, rules, events);
      if (carriesPart(e)) standing++;
    }
    for (; standing > rules.most; standing--) crumble(oldestWreck(level.enemies)!);
  };
}

/** Makes `e` a wreck, once: one still carrying its part stays, unless the part is lost with the kill. */
function wreck(state: GameState, e: Enemy, rules: WreckRules, events: SimEvent[]): void {
  e.memory[WRECKED] = 1;
  const carried = e.memory[CARRIES] === 1;
  const lost = carried && settingsOf(state)?.partLostOnKill === true;
  if (lost) events.push({ type: 'Signal', name: PART_SIGNALS.lost, x: e.x, y: e.y, enemyId: e.id });
  if (!carried || lost) losePart(e);
  e.remainsFor = carried && !lost ? rules.seconds : 0;
}

function oldestWreck(enemies: Enemy[]): Enemy | null {
  let oldest: Enemy | null = null;
  for (const e of enemies) if (carriesPart(e) && (!oldest || e.deadFor > oldest.deadFor)) oldest = e;
  return oldest;
}

/** The wreck has nothing more to give, and starts to fade. */
function crumble(e: Enemy): void {
  losePart(e);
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
    events.push({ type: 'Signal', name: PART_SIGNALS.taken, x: target.x, y: target.y, enemyId: target.id });
    return true;
  },
};

/** How far into salvaging the hero is, from 0 to 1, if they're salvaging; null if not. */
export function salvageProgress(state: GameState): number | null {
  const { move } = state.hero;
  const settings = settingsOf(state);
  if (move?.name !== SALVAGE_MOVE || !settings) return null;
  return Math.min(1, (move.memory.held ?? 0) / settings.seconds);
}
