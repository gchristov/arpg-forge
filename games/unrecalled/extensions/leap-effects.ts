import type { Game } from '../../../engine/game/game';
import { DustRings } from '../effects/dust-rings';
import { GroundCracks } from '../effects/ground-cracks';
import { WarningMark, type MarkLook } from '../effects/leap-mark';
import type { UnrecalledPlay } from '../play/unrecalled-play';
import { currentLevel, type SimEvent } from '../rules/state';
import { leapPhase, LEAP_SIGNALS } from './leap';

/**
 * How a leap looks (`leap.ts`), for the look only, in tiles and seconds:
 *
 * - `mark`: the warning mark on the floor where it will land, from its crouch until it lands.
 * - `clip`: its clip for the leap, by the game's name for it, and where in that clip it leaves the floor and lands
 *   again, as shares of the clip: its crouch is stretched over the rules' wind-up and its time in the air over their
 *   flight, the rest of the clip landing at that pace.
 * - `landing`: as it lands, a ring of dust (`dust` across, `dustThickness` at the ring's own, lasting `dustSeconds`)
 *   round a thicker cloud in its middle (`cloud` across, `cloudThickness`, lasting as long),
 *   `shards` of metal flying, the floor cracked (`cracks` times the area it hits across, lying `crackSeconds`), the
 *   view shaken (`shake`, 1 at full strength) and a hot flash on the floor (`light`: as far as the area it hits times
 *   `reach`, at `intensity`, fading over `seconds`).
 */
export interface LeapLook {
  mark: MarkLook;
  clip: { name: string; takeOff: number; land: number };
  landing: {
    dust: number; dustThickness: number; dustSeconds: number; cloud: number; cloudThickness: number; shards: number; cracks: number; crackSeconds: number;
    shake: number; light: { reach: number; intensity: number; seconds: number };
  };
}

/** The colours a leap's landing is drawn in: its dust, its hot flash, and its cracks, dark and glowing as they open. */
export interface LeapColours {
  dust: number;
  flash: number;
  cracks: number;
  crackGlow: number;
}

/** How high off the floor a landing's shards fly from. */
const SHARD_HEIGHT = 0.15;

/** A mark showing where a machine will land: where, how big, how long until it lands and how long it has shown. */
interface Marked {
  mark: WarningMark;
  x: number;
  y: number;
  radius: number;
  seconds: number;
  age: number;
}

/**
 * Draws machines leaping (`leap.ts`) from its signals: the warning mark where each will land, shown while it crouches
 * and flies and gone as it lands or its crouch is broken off; its leap clip timed to the rules' crouch and flight; and
 * its landing, with dust, shards, cracks, a hot flash on the floor and the view shaken hard.
 */
export class LeapEffects {
  /** Each mark shown, by the id of the machine that will land on it. */
  private readonly marks = new Map<number, Marked>();
  private readonly spare: WarningMark[] = [];
  private readonly dust: DustRings;
  private readonly cracks: GroundCracks;
  private readonly flash = { x: 0, y: 0, reach: 0, left: 0 };

  constructor(
    private readonly game: Pick<Game<UnrecalledPlay>, 'renderer' | 'state'>,
    private readonly look: LeapLook,
    private readonly colours: LeapColours,
    private readonly shed: (x: number, y: number, height: number, count: number) => void,
  ) {
    const { renderer } = game;
    const dust = new DustRings(renderer);
    const cracks = new GroundCracks(renderer);
    this.dust = dust;
    this.cracks = cracks;
    renderer.animate({
      update: (_, frameSeconds) => {
        dust.update(frameSeconds);
        cracks.update(frameSeconds);
      },
      setAllVisible: (visible) => {
        dust.setAllVisible(visible);
        cracks.setAllVisible(visible);
        if (!visible) for (const m of this.marks.values()) m.mark.hide();
      },
    });
  }

  react(events: readonly SimEvent[]): void {
    const { renderer } = this.game;
    const { clip } = this.look;
    for (const e of events) {
      if (e.type !== 'Signal' || e.actorId === undefined) continue;
      const id = String(e.actorId);
      switch (e.name) {
        case LEAP_SIGNALS.crouched: {
          const seconds = e.seconds ?? 0;
          this.markAt(e.actorId, e.x, e.y, e.radius ?? 0, seconds);
          if (seconds > 0) renderer.playActor(id, clip.name, seconds / clip.takeOff);
          break;
        }
        case LEAP_SIGNALS.leapt: {
          const marked = this.marks.get(e.actorId);
          if (marked) marked.seconds = marked.age + (e.seconds ?? 0);
          if (e.seconds) renderer.retimeActor(id, (e.seconds * (1 - clip.takeOff)) / (clip.land - clip.takeOff));
          break;
        }
        case LEAP_SIGNALS.landed:
          this.unmark(e.actorId);
          this.land(e.x, e.y, e.radius ?? 0);
          break;
        case LEAP_SIGNALS.broken:
          this.unmark(e.actorId);
          break;
      }
    }
  }

  draw(frameSeconds: number): void {
    const ls = currentLevel(this.game.state);
    for (const [id, m] of this.marks) {
      // Gone from the level or down, such as a machine that fell mid-leap: its mark goes with it.
      const machine = ls.enemies.find((e) => e.id === id);
      if (!machine || machine.dead || !leapPhase(machine) || leapPhase(machine) === 'recover') {
        this.unmark(id);
        continue;
      }
      m.age += frameSeconds;
      m.mark.show(m.x, m.y, m.radius, m.seconds > 0 ? m.age / m.seconds : 1, m.age);
    }
    const { flash } = this;
    if (flash.left <= 0) return;
    const { light } = this.look.landing;
    const fade = flash.left / light.seconds;
    this.game.renderer.glow(flash.x, flash.y, flash.reach, this.colours.flash, light.intensity * fade * fade);
    flash.left -= frameSeconds;
  }

  private markAt(id: number, x: number, y: number, radius: number, seconds: number): void {
    const existing = this.marks.get(id);
    const mark = existing?.mark ?? this.spare.pop() ?? new WarningMark(this.game.renderer, this.look.mark);
    this.marks.set(id, { mark, x, y, radius, seconds, age: 0 });
  }

  private unmark(id: number): void {
    const m = this.marks.get(id);
    if (!m) return;
    m.mark.hide();
    this.spare.push(m.mark);
    this.marks.delete(id);
  }

  private land(x: number, y: number, radius: number): void {
    const { landing } = this.look;
    const { colours } = this;
    this.dust.show(x, y, landing.dust, landing.dustThickness, colours.dust, landing.dustSeconds);
    this.dust.show(x, y, landing.cloud, landing.cloudThickness, colours.dust, landing.dustSeconds);
    this.shed(x, y, SHARD_HEIGHT, landing.shards);
    if (landing.cracks > 0) this.cracks.show(x, y, radius * 2 * landing.cracks, colours.cracks, colours.crackGlow, landing.crackSeconds);
    this.game.renderer.shake(landing.shake);
    Object.assign(this.flash, { x, y, reach: radius * landing.light.reach, left: landing.light.seconds });
  }
}
