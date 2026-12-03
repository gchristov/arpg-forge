import { dist } from '../../../engine/core/math';
import { chance, int } from '../../../engine/core/rng';
import { hasLineOfSight } from '../../../engine/world/line-of-sight';
import { isSolidAt } from '../../../engine/world/tile-map';
import { regrowEnemies } from './enemy-strength';
import { hurtWithAbilities } from './abilities';
import { brainOf } from './enemy-brain';
import { heroUnharmed } from './hero-moves';
import { advanceQuest } from './interaction';
import { knockBack } from './knockback';
import { dropEnemyLoot, dropItem } from './loot';
import { meleeOf } from './weapons';
import type { BurstDamage } from './content';
import { currentLevel, type Enemy, type GameState, type Projectile, type SimEvent, type Splash } from './state';

/** Projectiles hit a body within this distance of its edge. */
const PROJECTILE_HIT_RADIUS = 0.45;

export function findEnemy(state: GameState, id: number | null): Enemy | null {
  if (id === null) return null;
  return currentLevel(state).enemies.find((e) => e.id === id && !e.dead) ?? null;
}

/** The closest living enemy within `range` of the hero, optionally only ones the hero can see. */
export function nearestEnemy(state: GameState, range: number, needSight = true): Enemy | null {
  const { hero } = state;
  const ls = currentLevel(state);
  let best: Enemy | null = null;
  let bestDistance = range;
  for (const e of ls.enemies) {
    if (e.dead) continue;
    const d = dist(hero.x, hero.y, e.x, e.y);
    if (d < bestDistance && (!needSight || hasLineOfSight(ls.level.map, hero.x, hero.y, e.x, e.y))) {
      bestDistance = d;
      best = e;
    }
  }
  return best;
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

/** Damages an enemy, knocking it back along (kx, ky) unless it's a boss, and wakes it up to chase. */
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
  events.push({ type: 'EnemyDamaged', enemyId: e.id, amount, crit, x: e.x, y: e.y });
  hurtEnemy(state, e, amount, kx, ky, knockback, events);
}

/** Takes `amount` off an enemy without reporting it, for damage the caller reports its own way. */
export function hurtEnemy(state: GameState, e: Enemy, amount: number, kx: number, ky: number, knockback: number, events: SimEvent[]): void {
  if (e.dead) return;
  e.hp -= amount;
  if (e.mode === 'idle' || e.mode === 'return') e.mode = 'chase';
  const type = state.rules.enemies[e.kind]!;
  const level = currentLevel(state);
  const { brain, settings } = brainOf(state, type);
  brain.hurt?.({ state, level, enemy: e, type, events, settings, memory: e.memory });
  hurtWithAbilities(state, level, e, type, events);
  if (!type.boss && knockback > 0) knockBack(e, kx, ky, knockback);
  if (e.hp <= 0) killEnemy(state, e, events);
}

function killEnemy(state: GameState, e: Enemy, events: SimEvent[]): void {
  e.dead = true;
  e.deadFor = 0;
  e.hp = 0;
  e.windUp = -1;
  const type = state.rules.enemies[e.kind]!;
  gainXp(state, type.xp, events);
  dropEnemyLoot(state, e.kind, e.x, e.y);
  events.push({ type: 'EnemyKilled', enemyId: e.id, kind: e.kind, x: e.x, y: e.y, boss: Boolean(type.boss) });
  if (e.carries) dropItem(state, currentLevel(state), e.x, e.y, 'weapon', 1, e.carries);
  advanceQuest(state, { type: 'kill', enemyKind: e.kind }, events);
  if (e.tag) advanceQuest(state, { type: 'defeat', tag: e.tag }, events);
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
    hero.maxResource += up.resource;
    hero.damage = [hero.damage[0] + up.damage[0], hero.damage[1] + up.damage[1]];
    hero.hp = hero.maxHp;
    hero.resource = hero.maxResource;
    events.push({ type: 'LevelUp', level: hero.level });
    regrowEnemies(state);
  }
}

export function hurtHero(state: GameState, amount: number, events: SimEvent[]): void {
  const { hero } = state;
  if (hero.dead || heroUnharmed(state)) return;
  const damage = Math.max(1, Math.round(amount));
  hero.hp -= damage;
  hero.lastHurtAt = state.time;
  events.push({ type: 'HeroHurt', amount: damage, x: hero.x, y: hero.y });
  if (hero.hp <= 0) {
    hero.hp = 0;
    hero.dead = true;
    hero.path = null;
    hero.targetId = null;
    events.push({ type: 'HeroDied' });
  }
}

/**
 * A hero's skill bursting at a point: every enemy in the radius is hurt, knocked `knockback` away from the centre and
 * stunned for the skill's `stun`.
 */
export function burst(state: GameState, skill: BurstDamage, x: number, y: number, knockback: number, events: SimEvent[]): void {
  events.push({ type: 'Exploded', x, y, radius: skill.radius });
  for (const e of currentLevel(state).enemies) {
    if (e.dead) continue;
    const d = dist(x, y, e.x, e.y);
    if (d >= skill.radius + e.r) continue;
    if (skill.stun && !state.rules.enemies[e.kind]!.boss) e.stunnedFor = Math.max(e.stunnedFor, skill.stun);
    const crit = chance(state.rng, skill.critChance);
    let damage = int(state.rng, skill.damage[0], skill.damage[1]) + state.hero.level * skill.damagePerLevel;
    if (crit) damage = Math.round(damage * skill.critMultiplier);
    const k = d || 1;
    damageEnemy(state, e, damage, crit, (e.x - x) / k, (e.y - y) / k, knockback, events);
  }
}

export function updateProjectiles(state: GameState, dt: number, events: SimEvent[]): void {
  const { map } = currentLevel(state).level;
  const { hero } = state;
  for (let k = state.projectiles.length - 1; k >= 0; k--) {
    const p = state.projectiles[k]!;
    p.prevX = p.x;
    p.prevY = p.y;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt;
    const wall = isSolidAt(map, p.x, p.y);
    let hit = wall || p.life <= 0;
    if (p.kind === 'skill') {
      if (enemyTouching(state, p.x, p.y)) hit = true;
      const skill = state.rules.hero.skills[p.slot];
      if (hit && skill?.type === 'projectile') burst(state, skill, p.x, p.y, meleeOf(state).knockback, events);
    } else if (p.kind === 'weapon' || p.kind === 'blast') {
      const e = enemyTouching(state, p.x, p.y);
      if (e) landShot(state, p, e, events);
      else if (wall) events.push({ type: 'ShotLanded', x: p.x, y: p.y, heavy: p.kind === 'blast' });
      if (e) hit = true;
    } else if (!hero.dead && dist(p.x, p.y, hero.x, hero.y) < PROJECTILE_HIT_RADIUS) {
      hurtHero(state, p.damage, events);
      hit = true;
    }
    if (hit) state.projectiles.splice(k, 1);
  }
}

/** The first living enemy a projectile at `x`, `y` touches, if any. */
function enemyTouching(state: GameState, x: number, y: number): Enemy | null {
  for (const e of currentLevel(state).enemies) {
    if (!e.dead && dist(x, y, e.x, e.y) < PROJECTILE_HIT_RADIUS + e.r) return e;
  }
  return null;
}

/** A weapon's shot landing on `e`: its damage, a knock the way the shot flew, and the resource it gives the hero. */
function landShot(state: GameState, p: Projectile, e: Enemy, events: SimEvent[]): void {
  const { hero } = state;
  const speed = Math.hypot(p.vx, p.vy) || 1;
  events.push({ type: 'ShotLanded', x: p.x, y: p.y, heavy: p.kind === 'blast', enemyId: e.id });
  hero.resource = Math.min(hero.maxResource, hero.resource + (p.gain ?? 0));
  damageEnemy(state, e, p.damage, p.crit ?? false, p.vx / speed, p.vy / speed, p.knockback ?? 0, events);
  if (p.splash) splashAround(state, e, p.damage, p.splash, events);
}

/** A hit of `damage` on `hit` splashing `splash.share` of it onto every other enemy within `splash.radius` tiles of it, edge to edge. */
export function splashAround(state: GameState, hit: Enemy, damage: number, splash: Splash, events: SimEvent[]): void {
  const amount = Math.max(1, Math.round(damage * splash.share));
  for (const e of currentLevel(state).enemies) {
    if (e === hit || e.dead || dist(hit.x, hit.y, e.x, e.y) >= splash.radius + hit.r + e.r) continue;
    damageEnemy(state, e, amount, false, 0, 0, 0, events);
  }
}
