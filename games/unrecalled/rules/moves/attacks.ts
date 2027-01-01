import type { EnemyAttack, EnemyType } from '../content';
import type { Enemy } from '../state';
import { MOVES } from './names';

/** A melee blow still lands on a foe this far past its reach, for a blow that doesn't give its own `grace`. */
export const MELEE_GRACE = 0.35;

/** What an enemy keeps in its memory: how many blows of its run (`EnemyType.combo`) have landed. */
export const BLOWS = 'comboBlows';

/** How many blows of its run (`EnemyType.combo`) an enemy has landed so far, so 0 for the first. */
export const blowsLanded = (e: Enemy): number => e.memory[BLOWS] ?? 0;

/** The move name of an enemy's next blow: the next of its run's `combo.names`, or `strike`. */
export function nextBlow(e: Enemy, type: EnemyType): string {
  const names = type.combo?.names;
  return names?.length ? names[blowsLanded(e) % names.length]! : MOVES.strike;
}

/** A blow with every setting but its `arc` filled in. */
export type Attack = Required<Omit<EnemyAttack, 'arc'>> & Pick<EnemyAttack, 'arc'>;

/**
 * The blow `name` of an enemy kind `type`, with every setting filled in: its own, from the kind's `attacks`, or
 * one reaching `range` past its body, sweeping `arc` if it has one, following its foe all through its wind-up if it
 * doesn't sweep and keeping the aim it started with if it does.
 */
export function attackOf(type: EnemyType, name: string): Attack {
  const own = type.attacks?.[name];
  if (own) return { depth: 0, arcGrace: 0, track: 1, ...own };
  return { reach: type.range + type.radius, depth: 0, grace: MELEE_GRACE, arc: type.arc, arcGrace: 0, track: type.arc === undefined ? 1 : 0 };
}

/** How near its foe an enemy steps before its blow, so its weapon reaches `depth` of the way into its foe's body. */
export const closeTo = (attack: Pick<EnemyAttack, 'reach' | 'depth'>, foeRadius: number): number =>
  attack.reach + foeRadius * (1 - (attack.depth ?? 0));
