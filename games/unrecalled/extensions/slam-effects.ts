import type { Game } from '../../../engine/game/game';
import { DustRings } from '../effects/dust-rings';
import { GroundCracks } from '../effects/ground-cracks';
import type { UnrecalledPlay } from '../play/unrecalled-play';
import type { SimEvent } from '../rules/state';
import { COMBO_SIGNALS } from './combo';
import { ForkedLightning } from './forked-lightning';
import type { HitLook } from './hit-looks';
import type { PunchImpactLook } from './punch-impact';

/**
 * The slam landing, for the look only, each but how long scaled by the finisher's power: how long its dome lasts (it's
 * as big as the slam's reach, which the rules send, by its hit look's `domeSize`), the light it throws, the ring of dust
 * (tiles across, how thick, how long), the forked bolts thrown out from it, the cracks in the floor (`cracks` times the
 * area it hits across, lying `crackSeconds`) and the view pushed in (`pushIn`, 0.05 drawing it 5% bigger, easing back
 * over `pushInSeconds`). Its dome's brightness and the view's kick and shake are the base look of a blow's by the
 * slam's hit look (`hit-looks.ts`), so they build on the jab's and the hook's.
 */
export interface SlamLook {
  seconds: number;
  light: number;
  dust: number;
  dustThickness: number;
  dustSeconds: number;
  bolts: number;
  cracks: number;
  crackSeconds: number;
  pushIn: number;
  pushInSeconds: number;
}

/** The view's kick settles over this. */
const SLAM_KICK_SECONDS = 0.2;

/** What the slam is drawn with: Unrecalled's own effects and the renderer, or a test's stand-ins. */
export interface SlamDrawing {
  /** A dome of energy `radius` tiles round (x, y), at `brightness`, for `seconds`. */
  dome(x: number, y: number, radius: number, brightness: number, seconds: number): void;
  /** A light on what's within `reach` of (x, y), at `intensity`, fading over `seconds`. */
  light(x: number, y: number, reach: number, intensity: number, seconds: number): void;
  /** `count` forked bolts thrown out from (x, y), crackling for `seconds`. */
  bolts(x: number, y: number, count: number, seconds: number): void;
  dust(x: number, y: number, size: number, thickness: number, seconds: number): void;
  /** Cracks in the floor at (x, y), `size` tiles across, lying for `seconds`. */
  cracks(x: number, y: number, size: number, seconds: number): void;
  kickView(dirX: number, dirY: number, tiles: number, seconds: number): void;
  shakeView(amount: number): void;
  pushIn(amount: number, seconds: number): void;
}

/**
 * The combo's finisher (`combo.ts`) coming down, from its `slammed` signal: a big dome where it lands, its light, forked
 * bolts, a wide ring of dust, cracks in the floor, and the view kicked, shaken and pushed in, once however many machines
 * it hits. Each machine it lands on gets its own impact from `SwingEffects`.
 */
export class SlamLanding {
  constructor(
    private readonly look: SlamLook,
    private readonly base: PunchImpactLook,
    private readonly hit: HitLook,
    private readonly drawing: SlamDrawing,
  ) {}

  react(events: readonly SimEvent[]): void {
    for (const e of events) {
      if (e.type === 'Signal' && e.name === COMBO_SIGNALS.slammed) {
        this.slam(e.x, e.y, e.radius ?? 0, e.dirX ?? 0, e.dirY ?? 0, e.scale ?? 1);
      }
    }
  }

  /** The slam coming down at (x, y), reaching `radius` round it, along (dirX, dirY), with the finisher's `power`. */
  private slam(x: number, y: number, radius: number, dirX: number, dirY: number, power: number): void {
    const { look, base, hit, drawing } = this;
    const brightness = base.domeBrightness * hit.domeBrightness * power;
    if (brightness > 0 && hit.domeSize > 0) drawing.dome(x, y, radius * hit.domeSize, brightness, look.seconds);
    if (look.light > 0) drawing.light(x, y, radius * 2, look.light * power, look.seconds * 1.5);
    const bolts = Math.round(look.bolts * power);
    if (bolts > 0) drawing.bolts(x, y, bolts, look.seconds * 0.7);
    if (look.dust > 0) drawing.dust(x, y, look.dust * power, look.dustThickness, look.dustSeconds);
    if (look.cracks > 0 && look.crackSeconds > 0) drawing.cracks(x, y, radius * 2 * look.cracks, look.crackSeconds);
    const kick = base.screenKick * hit.kick * power;
    if (kick > 0) drawing.kickView(dirX, dirY, kick, SLAM_KICK_SECONDS);
    const shake = base.screenShake * hit.shake * power;
    if (shake > 0) drawing.shakeView(shake);
    if (look.pushIn > 0 && look.pushInSeconds > 0) drawing.pushIn(look.pushIn * power, look.pushInSeconds);
  }
}

/** The colours the slam is drawn in: its dome and light, its bolts, its dust, and its cracks, dark and glowing as they open. */
export interface SlamColours {
  dome: number;
  bolts: number;
  dust: number;
  cracks: number;
  crackGlow: number;
}

/** Draws the slam (`SlamLanding`) with Unrecalled's own effects, its play's view and the renderer. */
export class SlamEffects {
  private readonly landing: SlamLanding;
  private readonly slamLight = { x: 0, y: 0, reach: 0, intensity: 0, left: 0, seconds: 1 };

  constructor(private readonly game: Game<UnrecalledPlay>, look: SlamLook, base: PunchImpactLook, hit: HitLook, private readonly colours: SlamColours) {
    const { renderer } = game;
    const dust = new DustRings(renderer);
    const cracks = new GroundCracks(renderer);
    const { view } = game.play;
    const lightning = new ForkedLightning(view.lightning.strike.bind(view.lightning));
    renderer.animate({
      update: (_, frameSeconds) => {
        dust.update(frameSeconds);
        cracks.update(frameSeconds);
      },
      setAllVisible: (visible) => {
        dust.setAllVisible(visible);
        cracks.setAllVisible(visible);
      },
    });
    this.landing = new SlamLanding(look, base, hit, {
      dome: (x, y, radius, brightness, seconds) => view.domes.show(x, y, radius, colours.dome, seconds, brightness),
      light: (x, y, reach, intensity, seconds) => Object.assign(this.slamLight, { x, y, reach, intensity, left: seconds, seconds }),
      bolts: (x, y, count, seconds) => lightning.burst({ x, y, h: 0.35 }, colours.bolts, seconds, count, 1.3),
      dust: (x, y, size, thickness, seconds) => dust.show(x, y, size, thickness, colours.dust, seconds),
      cracks: (x, y, size, seconds) => cracks.show(x, y, size, colours.cracks, colours.crackGlow, seconds),
      kickView: (dirX, dirY, tiles, seconds) => renderer.kick(dirX, dirY, tiles, seconds),
      shakeView: (amount) => renderer.shake(amount),
      pushIn: (amount, seconds) => renderer.punchIn(amount, seconds),
    });
  }

  react(events: SimEvent[]): void {
    this.landing.react(events);
  }

  draw(frameSeconds: number): void {
    const light = this.slamLight;
    if (light.left <= 0) return;
    const fade = light.left / light.seconds;
    this.game.renderer.glow(light.x, light.y, light.reach, this.colours.dome, light.intensity * fade * fade);
    light.left -= frameSeconds;
  }
}
