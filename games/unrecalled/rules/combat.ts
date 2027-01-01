import { dist } from '../../../engine/core/math';
import { hasLineOfSight } from '../../../engine/world/line-of-sight';
import { isSolidAt } from '../../../engine/world/tile-map';
import { regrowEnemies } from './enemy-strength';
import { hurtWithAbilities, leastHealthWithAbilities } from './abilities';
import { brainOf } from './enemy-brain';
import { kindNow } from './moves/phases';
import { breakEnemyMove } from './moves/runner';
import { guardedDamage } from './hero-guards';
import { heroUnharmed } from './hero-moves';
import { knockBack } from './knockback';
import { dropEnemyLoot } from './loot';
import { currentLevel, type Enemy, type GameState, type SimEvent } from './state';

/** While enemies can't die, an enemy's health refills once it would drop below this share of its most. */
export const DEATHLESS_FLOOR = 0.1;

/** Projectiles hit a body within this distance of its edge. */
const PROJECTILE_HIT_RADIUS = 0.45;

export function findEnemy(state: GameState, id: number | null): Enemy | null {
  if (id === null) return null;
  return currentLevel(state).enemies.find((e) => e.id === id && !e.dead) ?? null;
}

/** Whether the machine `id` on the hero's level, its enemy or its ally, is of a kind that stands its ground when hit. */
export function standsSteady(state: GameState, id: number): boolean {
  const ls = currentLevel(state);
  const machine = ls.enemies.find((e) => e.id === id) ?? ls.allies.find((a) => a.id === id);
  return machine !== undefined && kindNow(state, machine).steady === true;
}

/**
 * How much further than it is an enemy straight behind the hero counts, when aiming: one beside counts half as much
 * further, so a machine a little further off ahead is chosen over one just behind.
 */
const BEHIND_WEIGHT = 1.5;

/**
 * The enemy an attack aims at: the nearest living one in sight within `range`, preferring those in front of the hero,
 * as each counts further off the more it's to the side or behind.
 */
export function aimedEnemy(state: GameState, range: number): Enemy | null {
  const { hero } = state;
  const ls = currentLevel(state);
  const facing = Math.hypot(hero.facingX, hero.facingY) || 1;
  let best: Enemy | null = null;
  let bestScore = Infinity;
  for (const e of ls.enemies) {
    if (e.dead) continue;
    const d = dist(hero.x, hero.y, e.x, e.y);
    if (d >= range) continue;
    const ahead = d === 0 ? 1 : ((e.x - hero.x) * hero.facingX + (e.y - hero.y) * hero.facingY) / (d * facing);
    const score = d * (1 + (BEHIND_WEIGHT * (1 - ahead)) / 2);
    if (score < bestScore && hasLineOfSight(ls.level.map, hero.x, hero.y, e.x, e.y)) {
      bestScore = score;
      best = e;
    }
  }
  return best;
}

/** Damages an enemy, knocking it back along (kx, ky) unless its kind is `steady`, and wakes it up to chase. */
export function damageEnemy(
  state: GameState,
  e: Enemy,
  amount: number,
  crit: boolean,
  kx: number,
  ky: number,
  knockback: number,
  events: SimEvent[],
): void {
  if (e.dead) return;
  const dealt = damageDealt(state, e, amount, events);
  events.push({ type: 'EnemyDamaged', enemyId: e.id, amount: dealt > 0 ? Math.max(1, Math.round(dealt)) : 0, crit, x: e.x, y: e.y });
  hurtEnemy(state, e, dealt, kx, ky, knockback, events);
}

/**
 * How much of `amount` a hit takes off an enemy: all of it, or with an ability keeping the enemy at some least health,
 * no more than takes it down to that, and none once it's there.
 */
export function damageDealt(state: GameState, e: Enemy, amount: number, events: SimEvent[]): number {
  const least = leastHealthWithAbilities(state, currentLevel(state), e, state.rules.enemies[e.kind]!, events);
  return least > 0 ? Math.max(0, Math.min(amount, e.hp - least)) : amount;
}

/**
 * Takes `amount` off an enemy, as `damageDealt` allows, without reporting it, for damage the caller reports its own
 * way.
 */
export function hurtEnemy(state: GameState, e: Enemy, amount: number, kx: number, ky: number, knockback: number, events: SimEvent[]): void {
  if (e.dead) return;
  e.hp -= damageDealt(state, e, amount, events);
  if (e.mode === 'idle' || e.mode === 'return') e.mode = 'chase';
  const type = kindNow(state, e);
  const level = currentLevel(state);
  const { brain, settings } = brainOf(state, type);
  brain.hurt?.({ state, level, enemy: e, type, events, settings, memory: e.memory });
  hurtWithAbilities(state, level, e, type, events);
  if (knockback > 0 && !type.steady) {
    knockBack(e, kx, ky, knockback);
    breakEnemyMove(state, e, 'knockBack', events);
  }
  if (state.deathless.enemies && e.hp < e.maxHp * DEATHLESS_FLOOR) e.hp = e.maxHp;
  else if (e.hp <= 0) killEnemy(state, e, events);
}

/** The enemy dies outright, whatever its health. */
export function killEnemy(state: GameState, e: Enemy, events: SimEvent[]): void {
  e.dead = true;
  e.deadFor = 0;
  e.hp = 0;
  breakEnemyMove(state, e, 'death', events);
  const type = state.rules.enemies[e.kind]!;
  gainXp(state, type.xp, events);
  dropEnemyLoot(state, e.kind, e.x, e.y);
  events.push({ type: 'EnemyKilled', enemyId: e.id, kind: e.kind, x: e.x, y: e.y });
}

export function gainXp(state: GameState, amount: number, events: SimEvent[]): void {
  const { hero } = state;
  const up = state.rules.hero.levelUp;
  hero.xp += amount;
  while (hero.xp >= hero.xpNext) {
    hero.xp -= hero.xpNext;
    hero.level++;
    hero.xpNext = Math.round(hero.xpNext * up.xpGrowth);
    hero.maxHp += up.health;
    hero.damage = [hero.damage[0] + up.damage[0], hero.damage[1] + up.damage[1]];
    hero.hp = hero.maxHp;
    events.push({ type: 'LevelUp', level: hero.level });
    regrowEnemies(state);
  }
}

/**
 * Hurts one of the hero's allies, which is destroyed once its health runs out, giving no experience and dropping
 * nothing.
 */
export function hurtAlly(state: GameState, ally: Enemy, amount: number, events: SimEvent[]): void {
  if (ally.dead) return;
  const dealt = Math.max(1, Math.round(amount));
  ally.hp -= dealt;
  events.push({ type: 'EnemyDamaged', enemyId: ally.id, amount: dealt, crit: false, x: ally.x, y: ally.y });
  if (ally.hp > 0) return;
  ally.hp = 0;
  ally.dead = true;
  ally.deadFor = 0;
  breakEnemyMove(state, ally, 'death', events);
  ally.moving = false;
  events.push({ type: 'AllyDestroyed', allyId: ally.id, kind: ally.kind, x: ally.x, y: ally.y });
}

/** Hurts the hero, the hit going first to whatever guards them (`hero-guards.ts`) and the rest to their health. */
export function hurtHero(state: GameState, amount: number, events: SimEvent[]): void {
  const { hero } = state;
  if (hero.dead || heroUnharmed(state) || state.time < hero.unharmedUntil) return;
  hero.lastHurtAt = state.time;
  const damage = guardedDamage(state, Math.max(1, Math.round(amount)), events);
  if (damage <= 0) return;
  hero.hp -= damage;
  events.push({ type: 'HeroHurt', amount: damage, x: hero.x, y: hero.y });
  if (hero.hp < 1 && state.deathless.hero) hero.hp = 1;
  else if (hero.hp <= 0) {
    hero.hp = 0;
    hero.dead = true;
    hero.path = null;
    hero.targetId = null;
    events.push({ type: 'HeroDied' });
  }
}

/**
 * Shots fly on until they hit a wall or their time is up: an enemy's hurting the hero or one of its allies if it hits
 * them, an ally's the first enemy it hits.
 */
export function updateProjectiles(state: GameState, dt: number, events: SimEvent[]): void {
  const ls = currentLevel(state);
  const { map } = ls.level;
  const { hero } = state;
  for (let k = state.projectiles.length - 1; k >= 0; k--) {
    const p = state.projectiles[k]!;
    p.prevX = p.x;
    p.prevY = p.y;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt;
    let hit = isSolidAt(map, p.x, p.y) || p.life <= 0;
    if (p.fromAlly) {
      const struck = ls.enemies.find((e) => !e.dead && dist(p.x, p.y, e.x, e.y) < PROJECTILE_HIT_RADIUS);
      if (struck) {
        const speed = Math.hypot(p.vx, p.vy) || 1;
        damageEnemy(state, struck, p.damage, false, p.vx / speed, p.vy / speed, 0, events);
        hit = true;
      }
    } else if (!hero.dead && dist(p.x, p.y, hero.x, hero.y) < PROJECTILE_HIT_RADIUS) {
      hurtHero(state, p.damage, events);
      hit = true;
    } else {
      const struck = ls.allies.find((a) => !a.dead && dist(p.x, p.y, a.x, a.y) < PROJECTILE_HIT_RADIUS);
      if (struck) {
        hurtAlly(state, struck, p.damage, events);
        hit = true;
      }
    }
    if (hit) state.projectiles.splice(k, 1);
  }
}
