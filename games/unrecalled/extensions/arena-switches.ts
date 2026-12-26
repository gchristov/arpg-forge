import { dist, lerp } from '../../../engine/core/math';
import { isBlocked } from '../../../engine/world/collision';
import { hasLineOfSight } from '../../../engine/world/line-of-sight';
import { isSolidAt } from '../../../engine/world/tile-map';
import { keepTime, sense, type EnemyTurn } from '../rules/enemy-brain';
import { makeEnemy } from '../rules/spawning';
import { currentLevel, type ArenaSwitch, type Command, type Enemy, type GameState, type SimEvent } from '../rules/state';
import { countCarriers } from './carriers';
import { EMP_DELIVERIES, resetEmp, setEmpDelivery, type EmpDelivery } from './emp-cannon';
import { breakMachine } from './link';
import { shiftHeroLevel } from './hero-level';
import { clearFloorParts, dropPart, PART_SLOTS, takeAllOff, type PartId } from './parts';
import { breakPlating } from './plating';
import { unrecalled } from './unrecalled-state';

/**
 * The practice arena's switches and buttons, for trying fights out from `?debug`'s panel, each a command so it plays
 * out in the rules like any other: whether the machines fight back, how many carry parts, and whether U-7 and the
 * machines can't die; machines added in front of U-7, broken or cleared away; U-7's level set up or down; parts
 * dropped in front of U-7, taken off it (readying the EMP cannon again) or cleared off the floor; its plating
 * broken; and how its EMP is delivered, by the cannon, a seismic strike or a palm blast, the last two needing no cannon. A new game has machines fighting back, and anything can die. See EXTENSIONS.md.
 */

/**
 * How far in front of U-7 an added machine is dropped, in tiles, how close it may come if a wall is in the way, and how
 * far to either side it may go, in tiles, nearest first, if another machine is.
 */
const ADD_AHEAD = 3;
/** How far in front of U-7 a part is dropped, in tiles: out of its reach, so it's walked up to and picked up. */
const DROP_AHEAD = 2;
const ADD_NEAREST = 1;
const SIDEWAYS = [0, 1, -1, 2, -2];
/** How far clear of walls an added machine stands, past its own size, so it doesn't start stuck in one. */
const WALL_CLEARANCE = 0.5;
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
    case 'addMachine':
      for (let i = 0; i < (command.count ?? 1); i++) addMachine(state, command.kind);
      return true;
    case 'shiftHeroLevel':
      shiftHeroLevel(state, command.by, events);
      return true;
    case 'breakNearest': {
      const nearest = nearestMachine(state);
      if (nearest) breakMachine(state, nearest);
      return true;
    }
    case 'clearMachines':
      clearMachines(state);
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
    case 'empDelivery':
      if ((EMP_DELIVERIES as readonly string[]).includes(command.delivery)) setEmpDelivery(state, command.delivery as EmpDelivery);
      return true;
    case 'takePartsOff':
      takeAllOff(state);
      resetEmp(state);
      return true;
    case 'breakPlating':
      breakPlating(state, events);
      return true;
    case 'clearFloorParts':
      clearFloorParts(state);
      return true;
    default:
      return false;
  }
}

/**
 * Drops a machine of `kind` about `ADD_AHEAD` tiles in front of U-7, beside or nearer if a wall or another machine is
 * in the way, facing U-7 and hunting U-7 down wherever it is; whether it carries its part is decided as for any machine
 * (`carriers.ts`), which the arena does by count. Nothing if there's no such kind or no room.
 */
function addMachine(state: GameState, kind: string): void {
  const type = state.rules.enemies[kind];
  if (!type) return;
  const level = currentLevel(state);
  const at = roomFor(state, type.radius);
  if (!at) return;
  const machine = makeEnemy(state, kind, at.x, at.y, level.enemyStrength);
  const { hero } = state;
  const d = dist(at.x, at.y, hero.x, hero.y) || 1;
  machine.facingX = (hero.x - at.x) / d;
  machine.facingY = (hero.y - at.y) / d;
  machine.hunting = true;
  machine.mode = 'chase';
  level.enemies.push(machine);
}

/**
 * Where a machine `radius` tiles round can stand in front of U-7: `ADD_AHEAD` tiles ahead, or else a tile or two to
 * either side, or else nearer, the first spot clear of walls by `WALL_CLEARANCE` and of every other body, with nothing
 * in the way from U-7. Null if there's none.
 */
function roomFor(state: GameState, radius: number): { x: number; y: number } | null {
  const { hero } = state;
  const level = currentLevel(state);
  const { map } = level.level;
  const length = Math.hypot(hero.facingX, hero.facingY) || 1;
  const fx = hero.facingX / length;
  const fy = hero.facingY / length;
  const bodies = [hero, ...level.enemies.filter((e) => !e.dead)];
  for (let d = ADD_AHEAD; d >= ADD_NEAREST; d -= 0.5) {
    for (const side of SIDEWAYS) {
      const x = hero.x + fx * d - fy * side;
      const y = hero.y + fy * d + fx * side;
      if (isSolidAt(map, x, y) || isBlocked(map, x, y, radius + WALL_CLEARANCE)) continue;
      if (!hasLineOfSight(map, hero.x, hero.y, x, y, radius)) continue;
      if (bodies.some((b) => dist(b.x, b.y, x, y) < b.r + radius)) continue;
      return { x, y };
    }
  }
  return null;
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

/** Takes every machine off the level, standing or fallen, with their shots in the air, and lets go of any U-7 was going for. */
function clearMachines(state: GameState): void {
  currentLevel(state).enemies.length = 0;
  state.projectiles.length = 0;
  const { hero } = state;
  hero.targetId = null;
  if (hero.move && hero.move.targetId !== null) hero.move = null;
}

/**
 * Machines that don't fight back, in place of their brains, once a step: each stands where it is, facing U-7, and drops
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
      state, level, enemy, type, dt, events, settings: undefined, memory: enemy.memory, distance: 0, sees: false, rooted: false,
    };
    if (!keepTime(turn)) continue;
    sense(turn);
    enemy.windUp = -1;
    // Ready to swing once fighting resumes, but no more than ready, so held machines don't all swing at once.
    enemy.attackCooldown = Math.max(enemy.attackCooldown, 0);
    enemy.path = null;
    const { hero } = state;
    enemy.facingX = lerp(enemy.facingX, (hero.x - enemy.x) / (turn.distance || 1), FACING_RATE);
    enemy.facingY = lerp(enemy.facingY, (hero.y - enemy.y) / (turn.distance || 1), FACING_RATE);
  }
}
