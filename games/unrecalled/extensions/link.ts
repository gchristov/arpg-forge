import { dist } from '../../../engine/core/math';
import { damageEnemy } from '../rules/combat';
import { startMove, type HeroMove } from '../rules/hero-moves';
import { currentLevel, type Enemy, type GameState, type SimEvent } from '../rules/state';
import { steerTowards } from '../rules/walking';
import { hasLineOfSight } from '../../../engine/world/line-of-sight';
import { isCarrier, losePart, PART_SIGNALS } from './carriers';

/**
 * Link, the finisher: U-7's left hand punching into the core of a broken machine that carries a part, one at or below
 * `brokenBelow` of its health, within `range` tiles of U-7 (past both their edges). U-7 lunges in at `lunge` times its
 * speed until it's within `reach`, or for at most `lungeSeconds`, then holds its hand in the core for `seconds`, tears
 * the part out and the machine dies, giving U-7 back `heal` health. Nothing interrupts it once started and nothing hurts
 * U-7 while it lasts; the machine is held where it is. Bosses can't be finished this way.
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

/** Whether a machine is ready for Link: it carries a part and is broken. */
export const readyForLink = (state: GameState, e: Enemy): boolean => isCarrier(e) && isBroken(state, e);

/** Just under broken: this share of the health that breaks a machine. */
const JUST_BROKEN = 0.9;

/** The health of a machine just under broken; 0 without Link. */
export function justBroken(state: GameState, e: Enemy): number {
  const settings = settingsOf(state);
  return settings ? e.maxHp * settings.brokenBelow * JUST_BROKEN : 0;
}

/** Brings a standing machine's health down to just under broken, so the next press can Link it if it carries a part. */
export function breakMachine(state: GameState, e: Enemy): void {
  const health = justBroken(state, e);
  if (health > 0 && !e.dead) e.hp = health;
}

/** Whether U-7 can link with this machine now: it carries a part, is broken, near enough and in sight. */
function canLink(state: GameState, e: Enemy): boolean {
  const settings = settingsOf(state);
  const { hero } = state;
  if (!settings || hero.dead || hero.move || !readyForLink(state, e)) return false;
  if (dist(hero.x, hero.y, e.x, e.y) - hero.r - e.r > settings.range) return false;
  return hasLineOfSight(currentLevel(state).level.map, hero.x, hero.y, e.x, e.y);
}

/** Starts Link on `e`, if U-7 can link with it now: whether it started. */
export function linkWith(state: GameState, e: Enemy, events: SimEvent[]): boolean {
  if (!canLink(state, e)) return false;
  startMove(state, LINK_MOVE, e.id, events);
  return state.hero.move?.name === LINK_MOVE;
}

/** Whether U-7 is in the middle of a Link. */
export const linking = (state: GameState): boolean => state.hero.move?.name === LINK_MOVE;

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
    if (isCarrier(target)) {
      losePart(target);
      events.push({ type: 'Signal', name: PART_SIGNALS.taken, x: target.x, y: target.y, enemyId: target.id });
    }
    damageEnemy(state, target, Math.ceil(target.hp), false, hero.facingX, hero.facingY, 0, events);
    const healed = Math.min(settings.heal, hero.maxHp - hero.hp);
    hero.hp += healed;
    if (healed > 0) events.push({ type: 'Healed', amount: healed, x: hero.x, y: hero.y });
    return true;
  },
};

/** How far U-7's hand has drained the core it's in, from 0 to 1, and which machine's; null while it isn't in one. */
export function linkProgress(state: GameState): { enemyId: number; share: number } | null {
  const { move } = state.hero;
  const settings = settingsOf(state);
  if (move?.name !== LINK_MOVE || !settings || move.targetId === null || (move.memory.lunging ?? 0) > 0) return null;
  return { enemyId: move.targetId, share: Math.min(1, (move.memory.inCore ?? 0) / settings.seconds) };
}

/** Holds the machine still, down, for as long as the link could still take. */
function hold(target: Enemy, settings: LinkSettings): void {
  target.stunnedFor = Math.max(target.stunnedFor, settings.lungeSeconds + settings.seconds);
}
