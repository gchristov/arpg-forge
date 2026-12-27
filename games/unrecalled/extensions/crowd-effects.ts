import type { WorldView } from '../play/world-view';
import type { SimEvent } from '../rules/state';

/**
 * How a crowd coming back looks, in tiles and seconds: a dome of energy in `colour` over the crowd, reaching `margin`
 * past its furthest machine, lasting `seconds` at `brightness`, and each machine flashing `glow` light for
 * `glowSeconds` as it appears.
 */
export interface CrowdReturnLook {
  colour: number;
  seconds: number;
  brightness: number;
  margin: number;
  glow: number;
  glowSeconds: number;
}

/**
 * A crowd of machines coming back (`rules/crowds.ts`): one dome of energy over each crowd as it spawns, and each of its
 * machines flashing bright, so it's seen to arrive rather than pop in.
 */
export class CrowdEffects {
  constructor(private readonly view: Pick<WorldView, 'domes' | 'flash'>, private readonly look: CrowdReturnLook) {}

  react(events: SimEvent[]): void {
    if (!events.some((e) => e.type === 'EnemySpawned')) return;
    const crowds = new Map<string, Array<{ x: number; y: number }>>();
    for (const e of events) {
      if (e.type !== 'EnemySpawned') continue;
      this.view.flash(e.enemyId, this.look.glow, this.look.glowSeconds);
      const key = e.crowd ?? String(e.enemyId);
      crowds.set(key, [...(crowds.get(key) ?? []), { x: e.x, y: e.y }]);
    }
    for (const spots of crowds.values()) this.dome(spots);
  }

  private dome(spots: Array<{ x: number; y: number }>): void {
    const x = spots.reduce((sum, s) => sum + s.x, 0) / spots.length;
    const y = spots.reduce((sum, s) => sum + s.y, 0) / spots.length;
    const reach = Math.max(...spots.map((s) => Math.hypot(s.x - x, s.y - y)));
    const { colour, seconds, brightness, margin } = this.look;
    this.view.domes.show(x, y, reach + margin, colour, seconds, brightness);
  }
}
