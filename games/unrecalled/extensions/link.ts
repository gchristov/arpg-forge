import { dist } from '../../../engine/core/math';
import { damageEnemy, findEnemy } from '../../../engine/sim/combat';
import type { HeroMove } from '../../../engine/sim/hero-moves';
import { currentLevel, type Command, type Enemy, type GameState } from '../../../engine/sim/state';
import { steerTowards } from '../../../engine/sim/walking';
import { hasLineOfSight } from '../../../engine/world/line-of-sight';
import { takePartAsItDies } from './salvage';

/**
 * Link, the finisher: U-7's left hand punching into the core of a broken machine, one at or below `brokenBelow` of
 * its health, within `range` tiles of U-7 (past both their edges). U-7 lunges in at `lunge` times its speed until it's
 * within `reach`, or for at most `lungeSeconds`, then holds its hand in the core for `seconds` and the machine dies,
 * giving U-7 back `heal` health and the part it carries, if any. Nothing interrupts it once started and nothing hurts U-7 while it lasts; the machine
 * is held where it is. Bosses can't be finished this way.
 */
export interface LinkSettings {
  brokenBelow: number;
  range: number;
  lunge: number;
  reach: number;
  lungeSeconds: number;
  seconds: number;
  heal: number;
}

/** The move's name, as U-7's rules and the `move` command call it. */
export const LINK_MOVE = 'link';

/** The signals sent as U-7's hand goes into a machine's core and as the machine dies of it, for the look and sound. */
export const LINK_SIGNALS = { handIn: 'linkHandIn', finished: 'linkFinished' } as const;

const settingsOf = (state: GameState): LinkSettings | undefined => state.rules.hero.moves?.[LINK_MOVE] as LinkSettings | undefined;

/** Whether a machine is broken: low enough on health to be finished by Link. */
export function isBroken(state: GameState, e: Enemy): boolean {
  const settings = settingsOf(state);
  return settings !== undefined && !e.dead && !state.rules.enemies[e.kind]?.boss && e.hp <= e.maxHp * settings.brokenBelow;
}

/** Whether U-7 can link with this machine now: it's broken, near enough and in sight. */
export function canLink(state: GameState, e: Enemy): boolean {
  const settings = settingsOf(state);
  const { hero } = state;
  if (!settings || hero.dead || hero.move || !isBroken(state, e)) return false;
  if (dist(hero.x, hero.y, e.x, e.y) - hero.r - e.r > settings.range) return false;
  return hasLineOfSight(currentLevel(state).level.map, hero.x, hero.y, e.x, e.y);
}

/**
 * The machine Link would finish now, if any: the one U-7 is fighting if it's broken, or else the nearest broken one in
 * reach.
 */
export function linkTarget(state: GameState): Enemy | null {
  const { hero } = state;
  const fighting = findEnemy(state, hero.targetId ?? hero.engagedId);
  if (fighting && canLink(state, fighting)) return fighting;
  let best: Enemy | null = null;
  let bestDistance = Infinity;
  for (const e of currentLevel(state).enemies) {
    if (!canLink(state, e)) continue;
    const d = dist(hero.x, hero.y, e.x, e.y);
    if (d < bestDistance) [best, bestDistance] = [e, d];
  }
  return best;
}

/** The command that finishes the machine `enemyId` with Link. */
export const linkCommand = (enemyId: number): Command => ({ type: 'move', name: LINK_MOVE, enemyId });

/**
 * Keeps in its memory `lunging` (the seconds left to get close, while above 0) and `inCore` (the seconds the hand has
 * been in the core). See EXTENSIONS.md.
 */
export const LINK: HeroMove<LinkSettings> = {
  unharmed: true,

  begin({ state, target, memory, settings }) {
    if (!target || !canLink(state, target)) return false;
    memory.lunging = settings.lungeSeconds;
    memory.inCore = 0;
    hold(target, settings);
    return true;
  },

  update({ state, target, memory, settings, events, dt }) {
    if (!target || target.dead) return true;
    const { hero } = state;
    hold(target, settings);
    const d = dist(hero.x, hero.y, target.x, target.y) || 1;
    hero.facingX = (target.x - hero.x) / d;
    hero.facingY = (target.y - hero.y) / d;
    if (memory.lunging! > 0) {
      memory.lunging! -= dt;
      if (d - hero.r - target.r > settings.reach && memory.lunging! > 0) {
        steerTowards(currentLevel(state).level.map, hero, target.x, target.y, hero.speed * settings.lunge, dt);
        hero.moving = true;
        return false;
      }
      memory.lunging = 0;
      hero.moving = false;
      events.push({ type: 'Signal', name: LINK_SIGNALS.handIn, x: target.x, y: target.y, enemyId: target.id });
    }
    memory.inCore! += dt;
    if (memory.inCore! < settings.seconds) return false;
    events.push({ type: 'Signal', name: LINK_SIGNALS.finished, x: target.x, y: target.y, enemyId: target.id });
    damageEnemy(state, target, Math.ceil(target.hp), false, hero.facingX, hero.facingY, 0, events);
    takePartAsItDies(state, target, events);
    const healed = Math.min(settings.heal, hero.maxHp - hero.hp);
    hero.hp += healed;
    if (healed > 0) events.push({ type: 'Healed', amount: healed, x: hero.x, y: hero.y });
    return true;
  },
};

/** Holds the machine still, down, for as long as the link could still take. */
function hold(target: Enemy, settings: LinkSettings): void {
  target.stunnedFor = Math.max(target.stunnedFor, settings.lungeSeconds + settings.seconds);
}
