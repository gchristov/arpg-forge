import type { Game } from '../../../engine/game/game';
import type { UnrecalledPlay } from '../play/unrecalled-play';
import { currentLevel, type SimEvent } from '../rules/state';
import { BLASTER_FIRED } from './blaster';
import { ForkedLightning, type Point } from './forked-lightning';

/** The hand U-7 fires from, by its bone's name. */
const FIRING_HAND = 'hand_l';
/** Where a shot leaves from until U-7's model has loaded, in tiles up. */
const HAND_HEIGHT = 0.75;
/** The flash at U-7's hand as it fires: its size in tiles and how long it lasts. */
const MUZZLE = { radius: 0.32, seconds: 0.07 };
/** U-7 jolts back this far, in tiles, with each shot. */
const KICK = 0.06;
/** Where a shot lands: the flash's size and how long it lasts, and how many sparks fly off, how far and how high. */
const IMPACT = { radius: 0.45, seconds: 0.1, sparks: 3, reach: 0.45, height: 0.55 };
/** A shot in flight trails a crackling streak this long, in tiles, at this height. */
const TRAIL = { length: 0.55, height: 0.6 };
/** A downed machine throws a spark about this often. */
const SPARK_SECONDS = 0.18;

/**
 * Draws U-7's blaster's shots (`blaster.ts`): a crisp flash at its hand and a jolt back as each one leaves, a crackling
 * streak behind it as it flies, and a flash and sparks where it lands; and sparks off machines that are down.
 */
export class BlastEffects {
  private untilSpark = 0;
  private readonly hand: Point = { x: 0, y: 0, h: 0 };
  private readonly hit: Point = { x: 0, y: 0, h: IMPACT.height };
  private readonly lightning: ForkedLightning;

  constructor(private readonly game: Game<UnrecalledPlay>, private readonly colour: number) {
    const { lightning } = game.play.view;
    this.lightning = new ForkedLightning(lightning.strike.bind(lightning));
  }

  react(events: SimEvent[]): void {
    for (const e of events) {
      if (e.type === 'Signal' && e.name === BLASTER_FIRED) this.fired(e.x, e.y);
      if (e.type === 'ShotLanded') this.landed(e.x, e.y);
    }
  }

  draw(frameSeconds: number): void {
    this.drawTrails();
    this.untilSpark -= frameSeconds;
    if (this.untilSpark > 0) return;
    this.untilSpark = SPARK_SECONDS;
    const { lightning } = this.game.play.view;
    for (const e of currentLevel(this.game.state).enemies) {
      if (e.dead || e.stunnedFor <= 0) continue;
      const a = Math.random() * Math.PI * 2;
      lightning.strike(e.x, e.y, 0.7, e.x + Math.cos(a) * 0.5, e.y + Math.sin(a) * 0.5, 0.2 + Math.random() * 0.5, this.colour, 0.1, 0, 0.4);
    }
  }

  /** A shot leaving from `x`, `y`, ahead of U-7. */
  private fired(x: number, y: number): void {
    const { state, renderer, play } = this.game;
    const { hero } = state;
    const hand = this.hand;
    if (!renderer.actorBone(String(hero.id), FIRING_HAND, hand)) {
      hand.x = x;
      hand.y = y;
      hand.h = HAND_HEIGHT;
    }
    renderer.effects.flash(hand.x, hand.y, MUZZLE.radius, this.colour, MUZZLE.seconds);
    this.lightning.crawl(hand, 0.18, this.colour, MUZZLE.seconds * 1.5, 2);
    play.view.kick(hero.id, hero.x - x, hero.y - y, KICK);
  }

  private landed(x: number, y: number): void {
    const { renderer } = this.game;
    renderer.effects.flash(x, y, IMPACT.radius, this.colour, IMPACT.seconds);
    const hit = this.hit;
    hit.x = x;
    hit.y = y;
    this.lightning.crawl(hit, 0.25, this.colour, IMPACT.seconds * 1.5, 2);
    const { lightning } = this.game.play.view;
    for (let k = 0; k < IMPACT.sparks; k++) {
      const a = Math.random() * Math.PI * 2;
      const reach = IMPACT.reach * (0.5 + Math.random() * 0.5);
      lightning.strike(x, y, IMPACT.height, x + Math.cos(a) * reach, y + Math.sin(a) * reach, IMPACT.height * Math.random(), this.colour, 0.08);
    }
  }

  /** A short streak behind each of U-7's shots, laid afresh each frame so it crackles. */
  private drawTrails(): void {
    const { lightning } = this.game.play.view;
    for (const p of this.game.state.projectiles) {
      if (p.kind !== 'weapon') continue;
      const speed = Math.hypot(p.vx, p.vy) || 1;
      const tailX = p.x - (p.vx / speed) * TRAIL.length;
      const tailY = p.y - (p.vy / speed) * TRAIL.length;
      lightning.strike(p.x, p.y, TRAIL.height, tailX, tailY, TRAIL.height, this.colour, 0.03, 0, 0.6);
    }
  }
}
