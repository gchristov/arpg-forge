import { chooseStandard, type EnemyBrain, type EnemyTurn } from '../rules/enemy-brain';
import {
  chargeFollowUp, chargeMoves, chargePhase, chargeStart, keepChargeTime, type ChargeSettings,
} from '../rules/moves/line-charge';
import { canHop, HOP_MOVE, hopMoves, hopping, keepHopTime, type HopSettings } from '../rules/moves/hop-back';
import type { Enemy } from '../rules/state';

/**
 * A skirmisher's settings, as its brain's (`SKIRMISH_BRAIN`, named `skirmish` in its kind's `brain`): its charge along
 * a line (`charge`, `rules/moves/line-charge.ts`) and its hop back from a foe too close (`pullBack`,
 * `rules/moves/hop-back.ts`).
 */
export interface SkirmishSettings {
  charge: ChargeSettings;
  pullBack: HopSettings;
}

/** The brain's name in an enemy kind's `brain`. */
export const SKIRMISH = 'skirmish';

/**
 * The hit-and-run brain, the charger that keeps its distance: from middle range it charges its foe along a line; with
 * its foe close and its hop ready it hops back out of reach, then lines up another charge; caught close with its hop
 * spent, it fights by the standard brain, with its own blows. A charge under way runs through its wind-up, the charge
 * and its recovery before anything else. On the hero's side it fights by the standard brain alone.
 */
export const SKIRMISH_BRAIN: EnemyBrain<SkirmishSettings> = {
  choose(turn) {
    const any = turn as EnemyTurn<unknown>;
    const followUp = chargeFollowUp(any);
    if (followUp) return followUp;
    if (canHop(any, turn.settings.pullBack)) return HOP_MOVE;
    return chargeStart(any, turn.settings.charge) ?? chooseStandard(any);
  },
  keepTime({ enemy: e, dt }) {
    keepChargeTime(e, dt);
    keepHopTime(e, dt);
  },
  moves: {
    ...chargeMoves<SkirmishSettings>((s) => s.charge),
    ...hopMoves<SkirmishSettings>((s) => s.pullBack),
  },
  check: (s) => [
    ...(s.charge.minRange > s.charge.maxRange ? ['charges from further than it charges to'] : []),
    ...(s.charge.damage[0] > s.charge.damage[1] ? ['its least charge damage is over its most'] : []),
    ...(s.charge.windUp <= 0 || s.charge.speed <= 0 ? ['needs a charge wind-up and speed'] : []),
    ...(s.pullBack.seconds <= 0 ? ['needs a pull-back that takes some time'] : []),
    ...(s.pullBack.near >= s.charge.minRange ? ['pulls back from further than it charges from'] : []),
  ],
};

/** Whether a skirmisher fires its thrusters now, for its look: winding up a charge, charging, or hopping back. */
export function burnsThrusters(e: Enemy): boolean {
  const phase = chargePhase(e);
  return phase === 'windUp' || phase === 'charge' || hopping(e);
}
