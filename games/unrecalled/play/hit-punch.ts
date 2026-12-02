import { isBigMachine } from '../content/enemies';
import { currentLevel, type GameState, type SimEvent } from '../rules/state';

/**
 * The impact a machine takes from U-7's hits, each kept short so fighting never feels sluggish. The beam and the
 * chainsaw land it once per damage report rather than on every tick.
 *
 * - `stop`: the whole game freezes for a moment as a machine falls, longer for a big one, and on a strong hit:
 *   one taking at least `strongShare` of its full health at once. Critical hits don't count: the beam rolls for one
 *   every step, so nearly every report of it carries one.
 * - `shake`: the screen shakes as a machine falls, harder for a big one.
 * - `flash`: how long a hit machine lights up, and how brightly.
 * - `recoil`: a hit machine is thrown back from U-7 by `perShare` tiles for each share of its full health the hit
 *   took, between `least` and `most`, and springs back over `seconds`.
 * - `flinchSeconds`: how long its flinch takes, which plays on every hit unless the machine is winding up an attack.
 */
export interface HitPunch {
  stop: { fall: number; bigFall: number; strong: number };
  strongShare: number;
  shake: { fall: number; bigFall: number };
  flash: { seconds: number; glow: number };
  recoil: { perShare: number; least: number; most: number; seconds: number };
  flinchSeconds: number;
}

export const HIT_PUNCH: HitPunch = {
  stop: { fall: 0.05, bigFall: 0.07, strong: 0.04 },
  strongShare: 0.5,
  shake: { fall: 0.25, bigFall: 0.4 },
  flash: { seconds: 0.12, glow: 1.6 },
  recoil: { perShare: 0.8, least: 0.05, most: 0.22, seconds: 0.14 },
  flinchSeconds: 0.3,
};

/** The share of a machine's full health a hit of `amount` took, or 0 if it's gone. */
export function hitShare(state: GameState, enemyId: number, amount: number): number {
  const enemy = currentLevel(state).enemies.find((e) => e.id === enemyId);
  return enemy ? amount / enemy.maxHp : 0;
}

/** How long a step's events stop the game for: the longest stop any of them asks for, or 0. */
export function hitStopSeconds(state: GameState, events: SimEvent[], punch: HitPunch): number {
  let seconds = 0;
  for (const e of events) {
    if (e.type === 'EnemyKilled') seconds = Math.max(seconds, isBigMachine(e.kind) ? punch.stop.bigFall : punch.stop.fall);
    if (e.type === 'EnemyDamaged' && hitShare(state, e.enemyId, e.amount) >= punch.strongShare) {
      seconds = Math.max(seconds, punch.stop.strong);
    }
  }
  return seconds;
}
