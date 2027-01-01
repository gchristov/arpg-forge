import type { Game } from '../../../engine/game/game';
import type { MarkLook } from '../effects/leap-mark';
import { WarningLane } from '../effects/warning-lane';
import type { UnrecalledPlay } from '../play/unrecalled-play';
import { chargeLine } from '../rules/moves/line-charge';
import { currentLevel } from '../rules/state';

/** A lane shown for a machine's charge: the lane, and how long it has shown, for its pulse. */
interface Shown {
  lane: WarningLane;
  age: number;
  seen: boolean;
}

/**
 * Draws each machine's charge (`rules/moves/line-charge.ts`) as the rules have it: a warning lane on the floor along
 * its line, as wide as what it strikes, from the moment it locks its line, its fill running out to the end of the line
 * as the wind-up runs, and held full while it charges; gone as it stops, is broken off or falls. Its clips and its
 * thrusters' flare are its model's (`art/look.ts`).
 */
export class ChargeEffects {
  /** Each lane shown, by the id of the machine charging along it. */
  private readonly shown = new Map<number, Shown>();
  private readonly spare: WarningLane[] = [];

  constructor(
    private readonly game: Pick<Game<UnrecalledPlay>, 'renderer' | 'state'>,
    private readonly look: MarkLook,
  ) {}

  draw(frameSeconds: number): void {
    for (const s of this.shown.values()) s.seen = false;
    for (const e of currentLevel(this.game.state).enemies) {
      const line = chargeLine(e);
      if (!line) continue;
      let s = this.shown.get(e.id);
      if (!s) {
        s = { lane: this.spare.pop() ?? new WarningLane(this.game.renderer, this.look), age: 0, seen: true };
        this.shown.set(e.id, s);
      }
      s.seen = true;
      s.age += frameSeconds;
      s.lane.show(line.fromX, line.fromY, line.toX, line.toY, line.halfWidth, line.progress, s.age);
    }
    for (const [id, s] of this.shown) {
      if (s.seen) continue;
      s.lane.hide();
      this.spare.push(s.lane);
      this.shown.delete(id);
    }
  }
}
