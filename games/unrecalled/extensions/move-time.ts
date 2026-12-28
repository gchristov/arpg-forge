import type { GameState } from '../rules/state';
import { swingUnderWay } from './basic-attack';
import { swingEnd } from './combo-blows';
import { palmBlastCastLeft } from './palm-blast';

/** Seconds left of what U-7 is doing that spent its energy, its swing or its cast, or 0 when it's doing neither. */
export function moveTimeLeft(state: GameState): number {
  const swing = swingUnderWay(state);
  const swingLeft = swing ? swingEnd(swing.hit) - swing.seconds : 0;
  return Math.max(0, swingLeft, palmBlastCastLeft(state));
}
