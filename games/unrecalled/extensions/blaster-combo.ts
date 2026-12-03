import { dist } from '../../../engine/core/math';
import { damageEnemy, splashAround } from '../rules/combat';
import type { Enemy, GameState, SimEvent, Splash } from '../rules/state';
import { unrecalled } from './unrecalled-state';

/**
 * The blaster's combo, a rhythm of shot, shot, blast, each press or held beat firing the next, starting again from the
 * first after `resetSeconds` without firing. The blast hits `power` times as hard as a shot, knocks its machine back
 * `knockback` tiles, splashes onto machines near it and builds `charge` times a shot's charge. A machine within U-7's
 * arm's reach (its rules' melee `reach`) takes each beat as a thrust of the blaster instead, landing at once, with no
 * shot: `power` times as hard, knocking it back `knockback` tiles, or `blastKnockback` on the blast's beat, and
 * standing U-7 still for `rootSeconds`.
 */
export interface BlastCombo {
  resetSeconds: number;
  blast: { power: number; charge: number; knockback: number; splash: Splash };
  thrust: { power: number; knockback: number; blastKnockback: number; rootSeconds: number };
}

/** Beats in a round of the combo: two shots, then the blast. */
const BEATS = 3;

/** Takes the combo's next beat, as U-7 fires: whether it's the blast. */
export function takeBeat(state: GameState, combo: BlastCombo): boolean {
  const data = unrecalled(state);
  const last = data.blasterBeat;
  const beat = last && state.time - last.firedAt <= combo.resetSeconds ? last.next : 0;
  data.blasterBeat = { next: (beat + 1) % BEATS, firedAt: state.time };
  return beat === BEATS - 1;
}

/** Whether `target` is within U-7's arm's reach, close enough to thrust the blaster into. */
export const inArmsReach = (state: GameState, target: Enemy): boolean =>
  dist(state.hero.x, state.hero.y, target.x, target.y) <= state.rules.hero.melee.reach + target.r;

/** What a thrust lands: its damage, whether it's a critical hit, the charge it gives, and its splash, if it's the blast. */
export interface ThrustHit {
  amount: number;
  crit: boolean;
  gain: number;
  splash?: Splash;
}

/** A thrust of the blaster into `target`, landing at once and knocking it back `knockback` tiles; sends `signal` where it lands. */
export function thrust(
  state: GameState, target: Enemy, hit: ThrustHit, knockback: number, rootSeconds: number, signal: string, events: SimEvent[],
): void {
  const { hero } = state;
  const d = dist(hero.x, hero.y, target.x, target.y) || 1;
  const dx = (target.x - hero.x) / d;
  const dy = (target.y - hero.y) / d;
  hero.facingX = dx;
  hero.facingY = dy;
  hero.rootedFor = rootSeconds;
  hero.moving = false;
  const x = target.x - dx * target.r;
  const y = target.y - dy * target.r;
  events.push({ type: 'Signal', name: signal, x, y, enemyId: target.id });
  hero.resource = Math.min(hero.maxResource, hero.resource + hit.gain);
  damageEnemy(state, target, hit.amount, hit.crit, dx, dy, knockback, events);
  if (hit.splash) splashAround(state, target, hit.amount, hit.splash, events);
}
