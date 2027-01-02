import type { Game } from '../../../engine/game/game';
import { DustRings } from '../effects/dust-rings';
import type { UnrecalledPlay } from '../play/unrecalled-play';
import { currentLevel, type Enemy } from '../rules/state';
import { leapPhase } from './leap';

/**
 * How a heavy machine's steps land, for the look only, in tiles and seconds:
 *
 * - `feet`: the two feet of each kind that steps heavily, by their bones on its model, the left first; for a machine on
 *   four legs, its front pair, each landing as its diagonal partner does.
 * - `lifted` and `planted`: a foot is stepping once it's more than `lifted` higher than the other, and comes down
 *   once it's back within `planted` of it.
 * - `dust`: a puff of dust where it comes down, `size` across, `thickness` at the ring's own, lasting `seconds`.
 * - `shake`: the view shaken this much (1 at full strength) by a step right by U-7, less the further off it is, to
 *   nothing from `reach` away.
 */
export interface HeavyStepLook {
  feet: Readonly<Record<string, readonly [string, string]>>;
  lifted: number;
  planted: number;
  dust: { size: number; thickness: number; seconds: number };
  shake: number;
  /** A single jolt of the view as the foot lands, `tiles` right by U-7, easing back over `seconds`: the thud of the step. */
  jolt: { tiles: number; seconds: number };
  reach: number;
}

/**
 * Tells when a walker's foot comes down, from how high each foot is: a foot raised more than `lifted` above the other
 * is stepping, and it lands once it's back within `planted` of it, as a walk clip plants one foot and swings the other.
 */
export class Footfalls {
  /** Which foot is up, by walker: 0 the left, 1 the right. */
  private readonly stepping = new Map<number, 0 | 1>();

  constructor(private readonly lifted: number, private readonly planted: number) {}

  /** Which foot of walker `id` came down since it was last told, 0 the left and 1 the right, or null for none. */
  track(id: number, left: number, right: number): 0 | 1 | null {
    const raised = left - right;
    const up = this.stepping.get(id);
    if (up !== undefined && (up === 0 ? raised : -raised) < this.planted) {
      this.stepping.delete(id);
      return up;
    }
    if (raised > this.lifted) this.stepping.set(id, 0);
    else if (raised < -this.lifted) this.stepping.set(id, 1);
    return null;
  }

  /** Forgets walkers other than those `keep` says to, such as machines gone from the level. */
  keepOnly(keep: (id: number) => boolean): void {
    for (const id of this.stepping.keys()) if (!keep(id)) this.stepping.delete(id);
  }
}

/** How hard a step `distance` tiles from U-7 shakes the view: `shake` right by it, falling off evenly to nothing at `reach`. */
export function stepShake(shake: number, reach: number, distance: number): number {
  return shake * Math.max(0, 1 - distance / reach);
}

/**
 * Heavy machines' steps (`HeavyStepLook`): a puff of dust under each foot as it comes down, and the view shaken the
 * nearer U-7 it lands. Each footfall is found from the feet's bones as drawn (`Footfalls`), so it follows the walk clip
 * at whatever pace it plays.
 */
export class HeavySteps {
  private readonly dust: DustRings;
  private readonly footfalls: Footfalls;
  private readonly foot = [{ x: 0, y: 0, h: 0 }, { x: 0, y: 0, h: 0 }] as const;

  constructor(
    private readonly game: Pick<Game<UnrecalledPlay>, 'renderer' | 'state'>,
    private readonly look: HeavyStepLook,
    private readonly dustColour: number,
    /** Whether a machine is stepping, walking or turning on the spot, so a foot coming down lands heavily. */
    private readonly stepping: (e: Enemy) => boolean = (e) => e.moving,
  ) {
    const { renderer } = game;
    const dust = new DustRings(renderer);
    this.dust = dust;
    this.footfalls = new Footfalls(look.lifted, look.planted);
    renderer.animate({
      update: (_, frameSeconds) => dust.update(frameSeconds),
      setAllVisible: (visible) => dust.setAllVisible(visible),
    });
  }

  draw(): void {
    const ls = currentLevel(this.game.state);
    for (const e of ls.enemies) this.step(e);
    this.footfalls.keepOnly((id) => ls.enemies.some((e) => e.id === id && !e.dead));
  }

  private step(e: Enemy): void {
    const { look, foot } = this;
    const feet = look.feet[e.kind];
    if (e.dead || !feet) return;
    const { renderer, state } = this.game;
    const id = String(e.id);
    if (!renderer.actorBone(id, feet[0], foot[0]) || !renderer.actorBone(id, feet[1], foot[1])) return;
    const down = this.footfalls.track(e.id, foot[0].h, foot[1].h);
    // Only a step lands heavily; a leap lands on its own.
    if (down === null || !this.stepping(e) || leapPhase(e)) return;
    const { x, y } = foot[down];
    this.dust.show(x, y, look.dust.size, look.dust.thickness, this.dustColour, look.dust.seconds);
    const { hero } = state;
    const distance = Math.hypot(hero.x - e.x, hero.y - e.y);
    const shake = stepShake(look.shake, look.reach, distance);
    if (shake <= 0) return;
    renderer.shake(shake);
    // Down the way the camera looks along the map, so the view dips once with the foot: the beat of the step, which a
    // shake's jitter alone blurs.
    renderer.kick(1, 1, stepShake(look.jolt.tiles, look.reach, distance), look.jolt.seconds);
  }
}
