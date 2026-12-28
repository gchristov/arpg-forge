import { behavioursOf } from './behaviours';
import { createRng } from '../../../engine/core/rng';
import { DEFAULT_LEASH } from './enemy-brain';
import type { GameContent, HeroRules } from './content';
import { newCrowd, spawnCrowd } from './crowds';
import { spawnEnemy } from './spawning';
import type { GameState, Hero, LevelState } from './state';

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
      hero: content.hero, enemies: content.enemies,
      ...(content.enemyGrowthPerHeroLevel === undefined ? {} : { enemyGrowthPerHeroLevel: content.enemyGrowthPerHeroLevel }),
      leash: content.leash ?? { ...DEFAULT_LEASH },
      ...(content.crowdReturn ? { crowdReturn: content.crowdReturn } : {}),
    },
    behaviours: behavioursOf(content),
    game: content.newGame?.() ?? null,
    deathless: { hero: false, enemies: false },
    levels: {},
    levelId: startLevel,
    hero: newHero(content.hero),
    projectiles: [],
    holdTimer: 0,
    steering: false,
  };
  for (const lc of content.levels) {
    const ls: LevelState = {
      level: lc.level, enemies: [], allies: [], crowds: (lc.crowds ?? []).map(newCrowd), items: [],
      containers: (lc.containers ?? []).map((c) => ({ ...c, opened: false })),
      enemyStrength: lc.enemyStrength ?? 1,
    };
    for (const s of lc.spawns) spawnEnemy(state, ls, s);
    for (const crowd of ls.crowds) spawnCrowd(state, ls, crowd);
    state.levels[lc.level.id] = ls;
  }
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
    hp: rules.health, maxHp: rules.health,
    level: 1, xp: 0, xpNext: rules.xpForLevel2, gold: 0, healingItems: rules.healingItems,
    damage: [...rules.damage],
    attackCooldown: 0, swing: -1, struck: true,
    lastHurtAt: -Infinity, unharmedUntil: 0, dead: false, targetId: null, repathTimer: 0,
    opening: null, move: null,
  };
}

export function placeAt(actor: { x: number; y: number; prevX: number; prevY: number }, x: number, y: number): void {
  actor.x = actor.prevX = x;
  actor.y = actor.prevY = y;
}
