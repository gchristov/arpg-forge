import type { Game } from '../../../engine/game/game';
import { DustRings } from '../effects/dust-rings';
import type { MarkLook } from '../effects/leap-mark';
import { WarningLane } from '../effects/warning-lane';
import type { UnrecalledPlay } from '../play/unrecalled-play';
import { chargeLine, chargePhase, chargeSkid } from '../rules/moves/line-charge';
import { currentLevel, type Enemy } from '../rules/state';

/** A lane shown for a machine's charge: the lane, and how long it has shown, for its pulse. */
interface Shown {
  lane: WarningLane;
  age: number;
  seen: boolean;
}

/**
 * The dust a charge kicks up, in tiles and seconds: a puff every `every` seconds where it runs, `size` across and
 * `thickness` at the ring's own, lasting `seconds`; as it skids to a stop, puffs up to `skid` times as big and as often.
 */
export interface ChargeDustLook {
  every: number;
  size: number;
  thickness: number;
  seconds: number;
  skid: number;
}

/**
 * Draws each machine's charge (`rules/moves/line-charge.ts`) as the rules have it: a warning lane on the floor along
 * its line, as wide as what it strikes, from the moment it locks its line, its fill running out to the end of the line
 * as the wind-up runs, and held full while it charges; gone as it stops, is broken off or falls. While it charges it
 * kicks up dust along its path, more and bigger as it skids to a stop. Its clips and its thrusters' flare are its
 * model's (`art/look.ts`).
 */
export class ChargeEffects {
  /** Each lane shown, by the id of the machine charging along it. */
  private readonly shown = new Map<number, Shown>();
  private readonly spare: WarningLane[] = [];
  private readonly dust: DustRings;
  /** Seconds until each charging machine's next puff, by its id. */
  private readonly untilPuff = new Map<number, number>();

  constructor(
    private readonly game: Pick<Game<UnrecalledPlay>, 'renderer' | 'state'>,
    private readonly look: MarkLook,
    private readonly dustLook: ChargeDustLook,
    private readonly dustColour: number,
  ) {
    const { renderer } = game;
    const dust = new DustRings(renderer);
    this.dust = dust;
    renderer.animate({
      update: (_, frameSeconds) => dust.update(frameSeconds),
      setAllVisible: (visible) => dust.setAllVisible(visible),
    });
  }

  draw(frameSeconds: number): void {
    for (const s of this.shown.values()) s.seen = false;
    for (const e of currentLevel(this.game.state).enemies) {
      this.kickUpDust(e, frameSeconds);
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

  /** A charging machine leaves puffs of dust where it runs, closer together and bigger as it skids. */
  private kickUpDust(e: Enemy, frameSeconds: number): void {
    if (chargePhase(e) !== 'charge') {
      this.untilPuff.delete(e.id);
      return;
    }
    const look = this.dustLook;
    const skid = 1 + (look.skid - 1) * chargeSkid(e);
    const left = (this.untilPuff.get(e.id) ?? 0) - frameSeconds * skid;
    if (left > 0) {
      this.untilPuff.set(e.id, left);
      return;
    }
    this.untilPuff.set(e.id, look.every);
    this.dust.show(e.x, e.y, look.size * skid, look.thickness * skid, this.dustColour, look.seconds);
  }
}
