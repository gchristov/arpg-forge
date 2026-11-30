import { behavioursOf } from './behaviours';
import { createRng } from '../../../engine/core/rng';
import type { GameContent, HeroRules, NpcPlacement } from './content';
import { makeEnemy, spawnCamp } from './spawning';
import type { GameState, Hero, LevelState, Npc } from './state';

/**
 * A new game from the game's content: every level populated, the hero at the start of `startLevel` (by default
 * the game's own start level).
 */
export function createGameState(content: GameContent, seed: number, startLevel = content.startLevel): GameState {
  const state: GameState = {
    rng: createRng(seed),
    time: 0,
    nextId: 1,
    rules: {
      hero: content.hero, enemies: content.enemies, npcRadius: content.npcRadius, npcs: content.npcs, quest: content.quest,
    },
    behaviours: behavioursOf(content),
    quest: 0,
    levels: {},
    levelId: startLevel,
    startLevelId: content.startLevel,
    hero: newHero(content.hero),
    projectiles: [],
    telegraphs: [],
    holdTimer: 0,
    portalCooldown: 0,
    transition: null,
  };
  for (const lc of content.levels) {
    const ls: LevelState = {
      level: lc.level, enemies: [], npcs: [], camps: lc.camps, items: [],
      containers: (lc.containers ?? []).map((c) => ({ ...c, opened: false })),
      ...(lc.campRespawns ? { campRespawns: lc.campRespawns } : {}),
      campTimer: lc.campRespawns?.everySeconds ?? 0,
    };
    for (const s of lc.spawns) ls.enemies.push(makeEnemy(state, s.kind, s.x, s.y));
    for (const camp of lc.camps) spawnCamp(state, ls, camp.kind, camp);
    state.levels[lc.level.id] = ls;
  }
  for (const lc of content.levels) state.levels[lc.level.id]!.npcs = lc.npcs.map((n) => makeNpc(state, n));
  const start = state.levels[startLevel]?.level.start;
  if (!start) throw new Error(`unknown level: ${startLevel}`);
  placeAt(state.hero, start.x, start.y);
  return state;
}

function newHero(rules: HeroRules): Hero {
  return {
    id: 0, kind: 'hero', x: 0, y: 0, prevX: 0, prevY: 0, r: rules.radius,
    facingX: rules.facingX, facingY: rules.facingY, moving: false, path: null,
    speed: rules.speed,
    hp: rules.health, maxHp: rules.health, resource: rules.resource, maxResource: rules.resource,
    level: 1, xp: 0, xpNext: rules.xpForLevel2, gold: 0, healingItems: rules.healingItems,
    damage: [...rules.damage], bonusDamage: 0,
    attackCooldown: 0, skillCooldowns: rules.skills.map(() => 0), swing: -1, struck: true,
    lastHurtAt: -Infinity, dead: false, targetId: null, repathTimer: 0,
    interact: null, meleeUpgrades: 0,
  };
}

function makeNpc(state: GameState, { kind, name, x, y }: NpcPlacement): Npc {
  return {
    id: state.nextId++, kind, name, x, y, prevX: x, prevY: y, r: state.rules.npcRadius,
    facingX: 0, facingY: 1, moving: false, path: null,
  };
}

export function placeAt(actor: { x: number; y: number; prevX: number; prevY: number }, x: number, y: number): void {
  actor.x = actor.prevX = x;
  actor.y = actor.prevY = y;
}
