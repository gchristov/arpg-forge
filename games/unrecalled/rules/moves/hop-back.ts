import { dist } from '../../../../engine/core/math';
import { isBlocked } from '../../../../engine/world/collision';
import type { EnemyTurn } from '../enemy-brain';
import type { Enemy } from '../state';
import type { Move, MoveStart, MoveType } from './move';
import { forgetRun } from './strike';

/**
 * A quick hop back from a foe that has come too close, the kiter's way of keeping its distance (the Souls games'
 * backsteps, Diablo's retreating archers), on a cooldown so it can't always get away. In tiles and seconds:
 *
 * - `near`: it hops once its foe is this close, centre to centre, and `cooldown` has passed since its last hop.
 * - `distance` and `seconds`: it goes this far away from its foe, still facing them, in this long, stopping short of
 *   a wall. Cornered, with a wall behind it, it gets away the open way nearest to straight back: off at an angle, to
 *   the side, or even past its foe's flank, rather than hopping into the wall.
 */
export interface HopSettings {
  near: number;
  distance: number;
  seconds: number;
  cooldown: number;
}

/** The move's name, as a brain picks it. */
export const HOP_MOVE = 'hopBack';

/** The clip its look plays over the hop, by the look's name for it. */
export const HOP_CLIP = 'hopBack';

/** The signal sent as it hops, from the machine (`actorId`), the way it goes in `dirX` and `dirY`, `seconds` long. */
export const HOP_SIGNAL = 'hoppedBack';

/** What a hopping machine keeps in its memory: the way it goes, the way it faces, and its wait for the next hop. */
const MEMORY = { dirX: 'hopDirX', dirY: 'hopDirY', faceX: 'hopFaceX', faceY: 'hopFaceY', cooldown: 'hopCooldown' } as const;

/**
 * The ways it tries to get away, in turn, as angles off straight back from its foe: straight back, then off at 45° either
 * way, to either side, and last past its foe's flank.
 */
const ESCAPES = [0, Math.PI / 4, -Math.PI / 4, Math.PI / 2, -Math.PI / 2, (3 * Math.PI) / 4, (-3 * Math.PI) / 4];
/** How finely it looks along a way out for a wall, in tiles. */
const LOOK_STEP = 0.25;

/** Whether a machine is hopping back. */
export const hopping = (e: Enemy): boolean => !e.dead && e.move.type === HOP_MOVE;

/** Seconds until a machine can hop back again; 0 once it can. */
export const hopCooldown = (e: Enemy): number => e.memory[MEMORY.cooldown] ?? 0;

/** Counts a machine's wait for its next hop down, each step, stunned or not. */
export function keepHopTime(e: Enemy, dt: number): void {
  e.memory[MEMORY.cooldown] = Math.max(0, hopCooldown(e) - dt);
}

/** Whether it hops back now: chasing, its foe within `near`, and off its wait. On the hero's side it never hops. */
export function canHop(turn: EnemyTurn<unknown>, s: HopSettings): boolean {
  const { enemy: e, foe, distance } = turn;
  return !e.ally && e.mode === 'chase' && !!foe && !turn.rooted && hopCooldown(e) <= 0 && distance <= s.near;
}

/** The hop's move, for a brain to hand over in its `moves`, with its settings found in the brain's by `of`. */
export function hopMoves<S>(of: (settings: S) => HopSettings): Record<string, MoveType<S>> {
  return {
    [HOP_MOVE]: {
      start: (turn) => hopStart(turn, of(turn.settings)),
      run: (turn, move) => hop(turn, move, of(turn.settings)),
      // It's too quick to break off: once off the floor, it lands where it was going.
      holds: () => true,
    },
  };
}

function hopStart(turn: EnemyTurn<unknown>, s: HopSettings): MoveStart {
  const { enemy: e, foe, memory, events } = turn;
  const d = foe ? dist(e.x, e.y, foe.x, foe.y) : 0;
  // Away from its foe, or back the way it faces if they stand right on it.
  const [awayX, awayY] = foe && d > 1e-6 ? [(e.x - foe.x) / d, (e.y - foe.y) / d] : [-e.facingX, -e.facingY];
  const [dirX, dirY] = wayOut(turn, awayX, awayY, s.distance);
  memory[MEMORY.dirX] = dirX;
  memory[MEMORY.dirY] = dirY;
  memory[MEMORY.faceX] = -awayX;
  memory[MEMORY.faceY] = -awayY;
  memory[MEMORY.cooldown] = s.cooldown;
  e.path = null;
  forgetRun(e);
  events.push({ type: 'Signal', name: HOP_SIGNAL, x: e.x, y: e.y, actorId: e.id, dirX, dirY, seconds: s.seconds });
  return { clip: HOP_CLIP, length: s.seconds };
}

/**
 * The way it hops: the first of its ways out (`ESCAPES`) with open floor for its body all along `distance`, or straight
 * back, to stop short of the wall, if none is open.
 */
function wayOut(turn: EnemyTurn<unknown>, awayX: number, awayY: number, distance: number): [number, number] {
  const { enemy: e, level } = turn;
  const { map } = level.level;
  for (const angle of ESCAPES) {
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    const x = awayX * cos - awayY * sin;
    const y = awayX * sin + awayY * cos;
    let open = true;
    for (let along = LOOK_STEP; along <= distance + 1e-6 && open; along += LOOK_STEP) {
      open = !isBlocked(map, e.x + x * along, e.y + y * along, e.r);
    }
    if (open) return [x, y];
  }
  return [awayX, awayY];
}

/** Hopping, it goes along its way at an even pace, still facing its foe, and stops short of a wall. */
function hop(turn: EnemyTurn<unknown>, _move: Move, s: HopSettings): void {
  const { enemy: e, level, memory, dt } = turn;
  const dirX = memory[MEMORY.dirX]!;
  const dirY = memory[MEMORY.dirY]!;
  e.facingX = memory[MEMORY.faceX]!;
  e.facingY = memory[MEMORY.faceY]!;
  const stride = (s.distance / s.seconds) * dt;
  const x = e.x + dirX * stride;
  const y = e.y + dirY * stride;
  if (isBlocked(level.level.map, x, y, e.r)) return;
  e.x = x;
  e.y = y;
}
