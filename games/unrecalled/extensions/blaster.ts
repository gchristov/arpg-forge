import { dist } from '../../../engine/core/math';
import { chance, range } from '../../../engine/core/rng';
import { hasLineOfSight } from '../../../engine/world/line-of-sight';
import { currentLevel, type Enemy, type GameState } from '../rules/state';
import {
  closeInOn, engage, hasTarget, inReach, type WeaponAttack, type WeaponAttackTurn, type WeaponAttackTurnOn,
} from '../rules/weapon-attacks';
import { meleeOf } from '../rules/weapons';
import { steerTowards } from '../rules/walking';
import { inArmsReach, takeBeat, thrust, type BlastCombo } from './blaster-combo';

/**
 * Sent for the look and sound: `fired` as a shot leaves, from where it leaves; with the combo, `thrust` where a thrust
 * lands, and `blast` as well on the blast's beat, from where it's fired or lands.
 */
export const BLASTER_SIGNALS = { fired: 'blasterFired', thrust: 'blasterThrust', blast: 'blasterBlast' } as const;

/** A shot leaves from a little in front of U-7, and flies on this far past the blaster's range before it fades. */
const MUZZLE_AHEAD = 0.3;
const FLIES_PAST = 1;
/**
 * Standing, U-7 shoots only along a line this wide clear of walls, and otherwise walks on until it is, so a shot never
 * clips the corner of something in the way again and again.
 */
const SHOT_WIDTH = 0.15;

/**
 * U-7's hand blaster: `shotsPerSecond` quick shots at a machine within `range` tiles, standing or walking, each flying
 * at `speed` tiles a second and hitting the first machine it touches for `power` times a swing's damage, knocking it
 * back `knockback` tiles and giving U-7 `charge` charge for the EMP. Standing, U-7 walks into range itself, so the
 * weapon's `engageRange` should reach past `range`. With no machine near, a shot goes straight ahead. With a `combo`,
 * it fires in a rhythm of shot, shot, blast, and thrusts into a machine within arm's reach (`blaster-combo.ts`).
 */
export interface BlastSettings {
  range: number;
  shotsPerSecond: number;
  speed: number;
  power: number;
  knockback: number;
  charge: number;
  combo?: BlastCombo;
}

/** Shots are timed by the hero's attack cooldown, so changing targets or stopping and starting never fires sooner. See EXTENSIONS.md. */
export const BLAST: WeaponAttack<BlastSettings> = {
  act(turn) {
    if (!hasTarget(turn)) return fire(turn, null);
    if (!inReach(turn)) return closeInOn(turn);
    engage(turn);
    shootOrWalkInto(turn);
  },

  onTheMove: {
    range: (settings) => settings.range,
    act: shoot,
  },
};

/** Standing: shoots the target if it's in range and sight, or walks on into range. */
function shootOrWalkInto(turn: WeaponAttackTurnOn<BlastSettings>): void {
  const { state, target, dt, settings } = turn;
  const { hero } = state;
  const { map } = currentLevel(state).level;
  const inRange = dist(hero.x, hero.y, target.x, target.y) <= settings.range + target.r;
  if (!inRange || !hasLineOfSight(map, hero.x, hero.y, target.x, target.y, SHOT_WIDTH)) {
    steerTowards(map, hero, target.x, target.y, hero.speed, dt);
    hero.moving = true;
    return;
  }
  shoot(turn);
}

function shoot(turn: WeaponAttackTurnOn<BlastSettings>): void {
  if (turn.state.hero.attackCooldown <= 0) fire(turn, turn.target);
}

/**
 * One shot at `target`, or straight ahead with none; with the combo, the next beat of it, which may be the blast, and a
 * thrust instead of a shot at a machine within arm's reach.
 */
function fire({ state, events, settings }: WeaponAttackTurn<BlastSettings>, target: Enemy | null): void {
  const { hero } = state;
  const { combo } = settings;
  hero.attackCooldown = 1 / settings.shotsPerSecond;
  const blast = combo && takeBeat(state, combo) ? combo.blast : null;
  const thrusting = combo !== undefined && target !== null && inArmsReach(state, target);
  const { amount, crit } = roll(state, settings.power * (blast?.power ?? 1) * (thrusting ? combo.thrust.power : 1));
  const gain = settings.charge * (blast?.charge ?? 1);
  if (thrusting) {
    const knockback = blast ? combo.thrust.blastKnockback : combo.thrust.knockback;
    if (blast) events.push({ type: 'Signal', name: BLASTER_SIGNALS.blast, x: target.x, y: target.y, enemyId: target.id });
    thrust(state, target, { amount, crit, gain, ...(blast ? { splash: blast.splash } : {}) }, knockback, combo.thrust.rootSeconds, BLASTER_SIGNALS.thrust, events);
    return;
  }
  let dx = target ? target.x - hero.x : hero.facingX;
  let dy = target ? target.y - hero.y : hero.facingY;
  const d = Math.hypot(dx, dy) || 1;
  dx /= d;
  dy /= d;
  const x = hero.x + dx * MUZZLE_AHEAD;
  const y = hero.y + dy * MUZZLE_AHEAD;
  state.projectiles.push({
    kind: blast ? 'blast' : 'weapon', slot: -1, x, y, prevX: x, prevY: y, vx: dx * settings.speed, vy: dy * settings.speed,
    life: (settings.range + FLIES_PAST) / settings.speed, damage: amount, crit, knockback: blast?.knockback ?? settings.knockback, gain,
    ...(blast ? { splash: blast.splash } : {}),
  });
  events.push({ type: 'Signal', name: BLASTER_SIGNALS.fired, x, y });
  if (blast) events.push({ type: 'Signal', name: BLASTER_SIGNALS.blast, x, y });
}

/** `power` times a swing's damage, maybe a critical hit. */
function roll(state: GameState, power: number): { amount: number; crit: boolean } {
  const { hero } = state;
  const melee = meleeOf(state);
  const crit = chance(state.rng, melee.critChance);
  const swing = range(state.rng, hero.damage[0], hero.damage[1]) + hero.bonusDamage;
  return { amount: Math.max(1, Math.round(swing * power * (crit ? melee.critMultiplier : 1))), crit };
}
