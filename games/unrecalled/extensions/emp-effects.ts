import { lerp } from '../../../engine/core/math';
import type { Game } from '../../../engine/game/game';
import type { UnrecalledPlay } from '../play/unrecalled-play';
import type { SimEvent } from '../rules/state';
import { EMP_SIGNALS, empMissiles } from './emp-cannon';

/** How the EMP looks, for the look only: its colour, how long its burst flashes, and the light its missile carries. */
export interface EmpLook {
  colour: number;
  burstSeconds: number;
  missileLight: { radius: number; intensity: number };
}

/** The EMP cannon's missiles in flight, each a light on the floor, and its shot bursting, a flash as wide as it reaches. */
export class EmpEffects {
  constructor(
    private readonly game: Pick<Game<UnrecalledPlay>, 'renderer' | 'state'>,
    private readonly look: EmpLook,
  ) {}

  react(events: SimEvent[]): void {
    const { effects } = this.game.renderer;
    for (const e of events) {
      if (e.type !== 'Signal' || e.name !== EMP_SIGNALS.burst) continue;
      effects.flash(e.x, e.y, e.radius ?? 1, this.look.colour, this.look.burstSeconds);
    }
  }

  /** Each frame, `alpha` of the way from the previous step to the latest. */
  draw(alpha: number): void {
    const { state, renderer } = this.game;
    const { colour, missileLight } = this.look;
    for (const m of empMissiles(state)) {
      if (m.levelId !== state.levelId) continue;
      renderer.glow(lerp(m.prevX, m.x, alpha), lerp(m.prevY, m.y, alpha), missileLight.radius, colour, missileLight.intensity);
    }
  }
}
