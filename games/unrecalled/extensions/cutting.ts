import { chance, range } from '../../../engine/core/rng';
import { damageEnemy } from '../rules/combat';
import { swingAtNothing } from '../rules/hero';
import { closeInOn, engage, hasTarget, inReach, type WeaponAttack, type WeaponAttackTurnOn } from '../rules/weapon-attacks';
import { meleeOf } from '../rules/weapons';

/** Sent as the last, heaviest rip of a combo lands, for the look. */
export const HEAVY_RIP = 'heavyRip';

/**
 * Ripping rather than swinging, like Pell's chainsaw: while U-7 holds it against the target, it rips into it every
 * `ripSeconds`, going through `rips` in turn and then starting again. Each rip is one hit of `power` times a swing's
 * damage, knocking the machine back `knockback` tiles, and builds `charge` charge for the EMP. Between rips the blade
 * holds the target where it is, so it can't back away. A machine that's down (stunned) is ripped like any other:
 * finishing it is Link's.
 */
export interface CutSettings {
  ripSeconds: number;
  rips: Array<{ power: number; knockback: number }>;
  charge: number;
}

/**
 * Keeps in its memory the next rip of the combo (`rip`), which starts again whenever the cut stops. Rips are timed by
 * the hero's attack cooldown, so stopping and starting never rips sooner. See EXTENSIONS.md.
 */
export const CUT: WeaponAttack<CutSettings> = {
  act(turn) {
    if (!hasTarget(turn)) return swingAtNothing(turn.state, turn.events);
    if (!inReach(turn)) return closeInOn(turn, 1);
    engage(turn);
    cut(turn);
  },
};

function cut({ state, target, dt, events, settings, memory }: WeaponAttackTurnOn<CutSettings>): void {
  const { hero } = state;
  // Held for this step; the hero moves before enemies do, so it's free again the step the cut stops.
  target.rootedFor = Math.max(target.rootedFor, dt);
  if (hero.attackCooldown > 0) return;
  const next = memory.rip ?? 0;
  const rip = settings.rips[next]!;
  const last = next === settings.rips.length - 1;
  memory.rip = last ? 0 : next + 1;
  hero.attackCooldown = settings.ripSeconds;
  hero.resource = Math.min(hero.maxResource, hero.resource + settings.charge);
  const melee = meleeOf(state);
  const crit = chance(state.rng, melee.critChance);
  const swing = range(state.rng, hero.damage[0], hero.damage[1]) + hero.bonusDamage;
  const amount = Math.max(1, Math.round(swing * rip.power * (crit ? melee.critMultiplier : 1)));
  const d = Math.hypot(target.x - hero.x, target.y - hero.y) || 1;
  events.push({ type: 'Swung', actorId: hero.id });
  if (last) events.push({ type: 'Signal', name: HEAVY_RIP, x: target.x, y: target.y, enemyId: target.id });
  damageEnemy(state, target, amount, crit, (target.x - hero.x) / d, (target.y - hero.y) / d, rip.knockback, events);
}
