import { dist } from '../../../engine/core/math';
import { chance, int } from '../../../engine/core/rng';
import { aimedEnemy, damageEnemy, findEnemy } from './combat';
import { walkToContainer, updateOpening } from './containers';
import { closeIn, inEngageRange, standFacing } from './hero-chase';
import { actWithWeapon } from './weapon-attacks';
import { commandReachesHero, startMove, updateMove } from './hero-moves';
import { placeAt } from './setup';
import { currentLevel, type Command, type GameState, type SimEvent } from './state';
import { followPath, walkTo } from './walking';

/** While the ground is held, the hero re-targets this often. */
const HOLD_RETARGET_SECONDS = 0.14;
/** How far into a swing it strikes. */
const SWING_STRIKE_POINT = 0.5;

/** Carries out the player's command; commands for the game's own extensions are theirs, and do nothing here. */
export function applyCommand(state: GameState, command: Command, events: SimEvent[]): void {
  const { hero } = state;
  if (command.type === 'respawn') {
    if (hero.dead) respawn(state, events);
    return;
  }
  if (hero.dead || !commandReachesHero(state, command)) return;
  const { level } = currentLevel(state);
  if (command.type !== 'heal') hero.opening = null;
  switch (command.type) {
    case 'walk': {
      hero.targetId = null;
      const spot = walkTo(level.map, hero, command);
      if (spot) events.push({ type: 'WalkTargetSet', x: spot.x, y: spot.y });
      state.holdTimer = 0;
      break;
    }
    case 'attack': {
      const e = findEnemy(state, command.enemyId);
      if (!e) break;
      target(state, e.id);
      events.push({ type: 'TargetSet', enemyId: e.id, x: e.x, y: e.y });
      break;
    }
    case 'attackNearest': {
      const e = findEnemy(state, hero.targetId) ?? aimedEnemy(state, state.rules.hero.attackAssistRange);
      if (e) target(state, e.id);
      else if (hero.attackCooldown <= 0 && hero.swing < 0) {
        // Swinging at nothing, the hero stops where they are, rather than sliding along mid-swing.
        hero.targetId = null;
        hero.path = null;
        hero.moving = false;
        if (!actWithWeapon(state, null, 0, events)) swingAtNothing(state, events);
      }
      break;
    }
    case 'heal':
      heal(state, events);
      break;
    case 'move':
      startMove(state, command.name, command.enemyId ?? null, events);
      break;
    case 'open':
      walkToContainer(state, command.index);
      break;
  }
}

function target(state: GameState, enemyId: number): void {
  const { hero } = state;
  hero.targetId = enemyId;
  hero.path = null;
  hero.repathTimer = 0;
}

function startSwing(state: GameState, events: SimEvent[]): void {
  const { hero } = state;
  hero.swing = 0;
  hero.struck = false;
  hero.attackCooldown = state.rules.hero.melee.cooldown;
  events.push({ type: 'Swung', actorId: hero.id });
}

/** A swing at the air, for a hero attacking with nothing near: it strikes nothing. */
export function swingAtNothing(state: GameState, events: SimEvent[]): void {
  startSwing(state, events);
  state.hero.struck = true;
}

function strike(state: GameState, events: SimEvent[]): void {
  const { hero } = state;
  const { melee } = state.rules.hero;
  const e = findEnemy(state, hero.targetId);
  if (!e) return;
  const d = dist(hero.x, hero.y, e.x, e.y);
  if (d > melee.reach + e.r) return;
  const crit = chance(state.rng, melee.critChance);
  let damage = int(state.rng, hero.damage[0], hero.damage[1]);
  if (crit) damage = Math.round(damage * melee.critMultiplier);
  const k = d || 1;
  damageEnemy(state, e, damage, crit, (e.x - hero.x) / k, (e.y - hero.y) / k, melee.knockback, events);
}

function heal(state: GameState, events: SimEvent[]): void {
  const { hero } = state;
  if (hero.healingItems <= 0) {
    events.push({ type: 'Refused', reason: 'noHealingItems', x: hero.x, y: hero.y });
    return;
  }
  if (hero.hp >= hero.maxHp) {
    events.push({ type: 'Refused', reason: 'fullHealth', x: hero.x, y: hero.y });
    return;
  }
  hero.healingItems--;
  const amount = Math.min(hero.maxHp - hero.hp, state.rules.hero.heal.amount);
  hero.hp += amount;
  events.push({ type: 'Healed', amount, x: hero.x, y: hero.y });
}

/**
 * Back at the start of the level with full health, minus a share of gold. Enemies there go home healed.
 */
function respawn(state: GameState, events: SimEvent[]): void {
  const { hero } = state;
  for (const e of currentLevel(state).enemies) {
    if (e.dead) continue;
    e.mode = 'return';
    e.hp = e.maxHp;
  }
  hero.dead = false;
  hero.move = null;
  hero.hp = hero.maxHp;
  const goldLost = Math.floor(hero.gold * state.rules.hero.deathGoldLoss);
  hero.gold -= goldLost;
  const { start } = currentLevel(state).level;
  placeAt(hero, start.x, start.y);
  hero.path = null;
  hero.targetId = null;
  hero.opening = null;
  hero.moving = false;
  state.projectiles.length = 0;
  events.push({ type: 'HeroRespawned', goldLost });
}

/** Cooldowns, regeneration and the swing, which run whatever the hero is doing. */
export function updateHeroTimers(state: GameState, dt: number, events: SimEvent[]): void {
  const { hero } = state;
  const rules = state.rules.hero;
  hero.attackCooldown -= dt;
  if (!hero.dead && state.time - hero.lastHurtAt > rules.healthRegenDelay) hero.hp = Math.min(hero.maxHp, hero.hp + dt * rules.healthRegen);
  if (hero.swing >= 0) {
    hero.swing += dt / rules.melee.swingSeconds;
    if (!hero.struck && hero.swing >= SWING_STRIKE_POINT) {
      hero.struck = true;
      strike(state, events);
    }
    if (hero.swing >= 1) hero.swing = -1;
  }
}

/** Walking, or chasing and attacking the target: swinging at it, or as the hero's own attack has it. */
export function updateHeroMovement(state: GameState, held: { x: number; y: number } | null, dt: number, events: SimEvent[]): void {
  const { hero } = state;
  if (hero.dead) {
    hero.move = null;
    return;
  }
  if (updateMove(state, dt, events)) return;
  const { map } = currentLevel(state).level;
  if (held && hero.targetId === null) {
    state.holdTimer -= dt;
    if (state.holdTimer <= 0) {
      state.holdTimer = HOLD_RETARGET_SECONDS;
      walkTo(map, hero, held);
    }
  }
  if (hero.targetId === null) {
    followPath(map, hero, hero.speed, dt);
    updateOpening(state, events);
    return;
  }
  const e = findEnemy(state, hero.targetId);
  if (!e) {
    hero.targetId = null;
    hero.moving = false;
    return;
  }
  if (actWithWeapon(state, e, dt, events)) return;
  if (inEngageRange(state, e)) {
    standFacing(state, e);
    if (hero.attackCooldown <= 0 && hero.swing < 0) startSwing(state, events);
    return;
  }
  closeIn(state, e, hero.speed, dt);
}
