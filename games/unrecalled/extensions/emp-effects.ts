import type { Game } from '../../../engine/game/game';
import type { UnrecalledPlay } from '../play/unrecalled-play';
import type { SimEvent } from '../rules/state';
import { EMP_SIGNALS } from './emp-cannon';

/** How the EMP looks, for the look only: its colour, and how long its burst flashes. */
export interface EmpLook {
  colour: number;
  burstSeconds: number;
}

/** The EMP cannon's shot bursting: a flash in its colour as wide as the burst reaches. */
export class EmpEffects {
  constructor(
    private readonly game: Pick<Game<UnrecalledPlay>, 'renderer'>,
    private readonly look: EmpLook,
  ) {}

  react(events: SimEvent[]): void {
    const { effects } = this.game.renderer;
    for (const e of events) {
      if (e.type !== 'Signal' || e.name !== EMP_SIGNALS.burst) continue;
      effects.flash(e.x, e.y, e.radius ?? 1, this.look.colour, this.look.burstSeconds);
    }
  }
}
