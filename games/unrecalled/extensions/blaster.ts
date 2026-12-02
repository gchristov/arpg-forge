import { dist } from '../../../engine/core/math';
import { chance, range } from '../../../engine/core/rng';
import { findEnemy, hurtEnemy } from '../rules/combat';
import { swingAtNothing, useSkill } from '../rules/hero';
import { currentLevel, type Enemy, type GameState, type SimEvent } from '../rules/state';
import {
  closeInOn, engage, hasTarget, inReach, type WeaponAttack, type WeaponAttackTurn, type WeaponAttackTurnOn,
} from '../rules/weapon-attacks';
import { meleeOf } from '../rules/weapons';
import { steerTowards } from '../rules/walking';
import { hasLineOfSight } from '../../../engine/world/line-of-sight';

/**
 * U-7's hand blaster. Within `range` of a machine it holds a beam on it, standing or walking, which burns `power` times
 * a swing's damage a second and siphons `charge` charge a second out of it into U-7, reported every `reportSeconds`:
 * it's the way to charge up faster than the slow trickle. Standing, U-7 walks into range itself, so the weapon's
 * `engageRange` should reach past `range`. With no machine near, attacking uses the skill `shot` instead, such as a
 * bolt fired straight ahead.
 */
export interface BlastSettings {
  range: number;
  power: number;
  charge: number;
  reportSeconds: number;
  shot: string;
}

/**
 * Keeps in its memory `beaming` (1 while the beam is on the target, for the look), and like the chainsaw's cut, the
 * beam's damage since it was last reported (`unreported`, `crit`) and the seconds until it's next reported
 * (`untilReport`). See EXTENSIONS.md.
 */
export const BLAST: WeaponAttack<BlastSettings> = {
  act(turn) {
    if (!hasTarget(turn)) return fireShot(turn);
    if (!inReach(turn)) return closeInOn(turn);
    engage(turn);
    blast(turn);
  },

  // Reports what the beam dealt since last time.
  stop({ state, events, memory }) {
    const target = findEnemy(state, state.hero.engagedId);
    if (target) report(memory, target, events);
  },

  onTheMove: {
    range: (settings) => settings.range,
    act: beam,
  },
};

/** With no machine near, the `shot` skill, or a swing at nothing if U-7 has no such skill. */
function fireShot({ state, events, settings }: WeaponAttackTurn<BlastSettings>): void {
  const slot = state.rules.hero.skills.findIndex((s) => s.id === settings.shot);
  if (slot < 0) return swingAtNothing(state, events);
  useSkill(state, slot, events);
}

/** Standing: beams the target if it's in range and sight, or walks on into range. */
function blast(turn: WeaponAttackTurnOn<BlastSettings>): void {
  const { state, target, dt, events, settings, memory } = turn;
  const { hero } = state;
  const { map } = currentLevel(state).level;
  if (dist(hero.x, hero.y, target.x, target.y) > settings.range + target.r || !hasLineOfSight(map, hero.x, hero.y, target.x, target.y)) {
    memory.beaming = 0;
    report(memory, target, events);
    steerTowards(map, hero, target.x, target.y, hero.speed, dt);
    hero.moving = true;
    return;
  }
  beam(turn);
}

/** Burns the target and siphons charge out of it for this step. */
function beam({ state, target, dt, events, settings, memory }: WeaponAttackTurnOn<BlastSettings>): void {
  const { hero } = state;
  hero.resource = Math.min(hero.maxResource, hero.resource + settings.charge * dt);
  memory.beaming = 1;
  const { amount, crit } = roll(state, settings.power * dt);
  memory.unreported = (memory.unreported ?? 0) + amount;
  if (crit) memory.crit = 1;
  memory.untilReport = (memory.untilReport ?? settings.reportSeconds) - dt;
  // The killing burn is reported first, so its number shows before the machine falls.
  if (target.hp <= amount || memory.untilReport <= 0) {
    report(memory, target, events);
    memory.untilReport = settings.reportSeconds;
  }
  hurtEnemy(state, target, amount, 0, 0, 0, events);
}

/** `power` times a swing's damage, maybe a critical hit. */
function roll(state: GameState, power: number): { amount: number; crit: boolean } {
  const { hero } = state;
  const melee = meleeOf(state);
  const crit = chance(state.rng, melee.critChance);
  const swing = range(state.rng, hero.damage[0], hero.damage[1]) + hero.bonusDamage;
  return { amount: swing * power * (crit ? melee.critMultiplier : 1), crit };
}

function report(memory: Record<string, number>, e: Enemy, events: SimEvent[]): void {
  if (!memory.unreported || memory.unreported <= 0) return;
  events.push({ type: 'EnemyDamaged', enemyId: e.id, amount: Math.max(1, Math.round(memory.unreported)), crit: Boolean(memory.crit), x: e.x, y: e.y });
  memory.unreported = 0;
  memory.crit = 0;
}
