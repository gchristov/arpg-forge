import { dist, lerp } from '../../../engine/core/math';
import { keepTime, sense, type EnemyTurn } from '../rules/enemy-brain';
import { killEnemy } from '../rules/combat';
import { resetCrowds } from '../rules/crowds';
import { clearAllies } from './allies';
import { currentLevel, type ArenaSwitch, type Command, type Enemy, type GameState, type SimEvent } from '../rules/state';
import { countCarriers } from './carriers';
import { refillEnergy } from './energy';
import { callHunter } from './hunters';
import { shiftHeroLevel } from './hero-level';
import { resetPalmBlast } from './palm-blast';
import { clearFloorParts, dropPart, PART_SLOTS, takeAllOff, type PartId } from './parts';
import { breakPlating } from './plating';
import { unrecalled } from './unrecalled-state';

/**
 * The practice arena's switches and buttons, for trying fights out from `?debug`'s panel, each a command so it plays
 * out in the rules like any other: whether the machines fight back, how many carry parts, and whether U-7 and the
 * machines can't die; the machine nearest U-7 wrecked, the crowds brought back as they started (every machine called
 * along with them gone), and a hunter called with its escort (`hunters.ts`); U-7's level set up
 * or down; parts dropped in front of U-7, taken off it (ending a cast of the palm blast) or cleared off the floor; its
 * plating broken; and its energy filled and cooled. A new game has machines fighting back, and anything can die. See EXTENSIONS.md.
 */

/** How far in front of U-7 a part is dropped, in tiles: out of its reach, so it's walked up to and picked up. */
const DROP_AHEAD = 2;
/** How quickly a machine that doesn't fight back turns to face U-7, as a share of the way each step. */
const FACING_RATE = 0.2;

/** Whether one of the switches is on now. */
export function arenaSwitch(state: GameState, name: ArenaSwitch): boolean {
  switch (name) {
    case 'heroDeathless':
      return state.deathless.hero;
    case 'machinesDeathless':
      return state.deathless.enemies;
    default:
      return unrecalled(state).arena[name];
  }
}

/** Turns one of the switches on or off. */
export function setArenaSwitch(state: GameState, name: ArenaSwitch, on: boolean): void {
  switch (name) {
    case 'heroDeathless':
      state.deathless.hero = on;
      break;
    case 'machinesDeathless':
      state.deathless.enemies = on;
      break;
    default:
      unrecalled(state).arena[name] = on;
  }
}

/** Carries out the arena's own commands, from the debug panel: whether it was one. */
export function arenaCommand(state: GameState, command: Command, events: SimEvent[]): boolean {
  switch (command.type) {
    case 'arenaSwitch':
      setArenaSwitch(state, command.name, command.on);
      return true;
    case 'arenaCarriers':
      countCarriers(state, state.levelId, command.every);
      return true;
    case 'shiftHeroLevel':
      shiftHeroLevel(state, command.by, events);
      return true;
    case 'wreckNearest': {
      const nearest = nearestMachine(state);
      // Outright, even while machines can't die, so it's salvaged and lies as a wreck to Link onto.
      if (nearest) killEnemy(state, nearest, events);
      return true;
    }
    case 'resetCrowds':
      resetArenaCrowds(state, events);
      return true;
    case 'callHunter':
      callHunter(state, command.kind, events);
      return true;
    case 'dropPart': {
      if (!Object.hasOwn(PART_SLOTS, command.part)) return true;
      const { hero } = state;
      const length = Math.hypot(hero.facingX, hero.facingY) || 1;
      const toX = hero.x + (hero.facingX / length) * DROP_AHEAD;
      const toY = hero.y + (hero.facingY / length) * DROP_AHEAD;
      dropPart(state, command.part as PartId, hero.x, hero.y, toX, toY, events);
      return true;
    }
    case 'takePartsOff':
      takeAllOff(state);
      resetPalmBlast(state);
      return true;
    case 'breakPlating':
      breakPlating(state, events);
      return true;
    case 'clearFloorParts':
      clearFloorParts(state);
      return true;
    case 'refillEnergy':
      refillEnergy(state);
      return true;
    default:
      return false;
  }
}

/** The standing machine nearest U-7, if any. */
function nearestMachine(state: GameState): Enemy | null {
  const { hero } = state;
  let best: Enemy | null = null;
  let bestDistance = Infinity;
  for (const e of currentLevel(state).enemies) {
    if (e.dead) continue;
    const d = dist(hero.x, hero.y, e.x, e.y);
    if (d < bestDistance) [best, bestDistance] = [e, d];
  }
  return best;
}

/**
 * Takes every machine off the level, U-7's allies too, and brings every crowd back as it started, letting go of any U-7
 * was going for.
 */
function resetArenaCrowds(state: GameState, events: SimEvent[]): void {
  resetCrowds(state, events);
  clearAllies(state);
  const { hero } = state;
  hero.targetId = null;
  if (hero.move && hero.move.targetId !== null) hero.move = null;
}

/**
 * Machines that don't fight back, in place of their brains, once a step: each stands where it is, facing the nearest of
 * U-7 and its allies, and drops
 * any blow it was winding up; it's still knocked back, stunned and flinches when hit. The fallen lie as they would.
 */
export function holdMachines(state: GameState, dt: number, events: SimEvent[]): void {
  const level = currentLevel(state);
  for (const enemy of level.enemies) {
    if (enemy.dead) {
      enemy.deadFor += dt;
      continue;
    }
    const type = state.rules.enemies[enemy.kind]!;
    const turn: EnemyTurn<unknown> = {
      state, level, enemy, type, dt, events, settings: undefined, memory: enemy.memory, foe: null, distance: 0, sees: false,
      rooted: false,
    };
    if (!keepTime(turn)) continue;
    sense(turn);
    enemy.windUp = -1;
    // Ready to swing once fighting resumes, but no more than ready, so held machines don't all swing at once.
    enemy.attackCooldown = Math.max(enemy.attackCooldown, 0);
    enemy.path = null;
    const foe = turn.foe ?? state.hero;
    const d = dist(enemy.x, enemy.y, foe.x, foe.y) || 1;
    enemy.facingX = lerp(enemy.facingX, (foe.x - enemy.x) / d, FACING_RATE);
    enemy.facingY = lerp(enemy.facingY, (foe.y - enemy.y) / d, FACING_RATE);
  }
}
