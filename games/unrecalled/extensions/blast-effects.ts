import type { Game } from '../../../engine/game/game';
import type { UnrecalledPlay } from '../play/unrecalled-play';
import { currentLevel, type SimEvent } from '../rules/state';
import { BLASTER_SIGNALS } from './blaster';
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
/** With the combo (`blaster-combo.ts`), how much bigger the blast's flash and sparks are than a shot's. */
const BLAST_SCALE = 2;
/**
 * A thrust: how long U-7's jab takes, how far it lunges in, in tiles, how hard the screen shakes, harder for the
 * blast, and how much bigger its burst is than a shot's.
 */
const THRUST = { seconds: 0.28, lunge: 0.12, shake: 0.15, blastShake: 0.32, burst: 1.4 };
/** A downed machine throws a spark about this often. */
const SPARK_SECONDS = 0.18;

/**
 * Draws U-7's blaster's shots (`blaster.ts`): a crisp flash at its hand and a jolt back as each one leaves, a crackling
 * streak behind it as it flies, and a flash and sparks where it lands, twice as big for the combo's blast; a jab and a
 * burst for the combo's thrust; and sparks off machines that are down.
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
      if (e.type === 'Signal' && e.name === BLASTER_SIGNALS.fired) this.fired(e.x, e.y);
      if (e.type === 'Signal' && e.name === BLASTER_SIGNALS.thrust) this.thrust(e.x, e.y, this.isBlast(events));
      if (e.type === 'ShotLanded') this.landed(e.x, e.y, e.heavy ? BLAST_SCALE : 1);
    }
  }

  private isBlast(events: SimEvent[]): boolean {
    return events.some((e) => e.type === 'Signal' && e.name === BLASTER_SIGNALS.blast);
  }

  /** A thrust of the blaster landing at `x`, `y`: U-7 jabs forward, and it bursts where it lands, bigger for the blast. */
  private thrust(x: number, y: number, blast: boolean): void {
    const { state, renderer, play } = this.game;
    const { hero } = state;
    renderer.playActor(String(hero.id), 'attack', THRUST.seconds);
    play.view.kick(hero.id, x - hero.x, y - hero.y, THRUST.lunge);
    renderer.shake(blast ? THRUST.blastShake : THRUST.shake);
    this.landed(x, y, blast ? BLAST_SCALE * THRUST.burst : THRUST.burst);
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

  /** A flash and sparks where a shot or thrust lands, `scale` times the size of a shot's. */
  private landed(x: number, y: number, scale: number): void {
    const { renderer } = this.game;
    renderer.effects.flash(x, y, IMPACT.radius * scale, this.colour, IMPACT.seconds * Math.sqrt(scale));
    const hit = this.hit;
    hit.x = x;
    hit.y = y;
    this.lightning.crawl(hit, 0.25 * scale, this.colour, IMPACT.seconds * 1.5, Math.round(2 * scale));
    const { lightning } = this.game.play.view;
    for (let k = 0; k < IMPACT.sparks * scale; k++) {
      const a = Math.random() * Math.PI * 2;
      const reach = IMPACT.reach * scale * (0.5 + Math.random() * 0.5);
      lightning.strike(x, y, IMPACT.height, x + Math.cos(a) * reach, y + Math.sin(a) * reach, IMPACT.height * Math.random(), this.colour, 0.08);
    }
  }

  /** A short streak behind each of U-7's shots, laid afresh each frame so it crackles. */
  private drawTrails(): void {
    const { lightning } = this.game.play.view;
    for (const p of this.game.state.projectiles) {
      if (p.kind !== 'weapon' && p.kind !== 'blast') continue;
      const speed = Math.hypot(p.vx, p.vy) || 1;
      const tailX = p.x - (p.vx / speed) * TRAIL.length;
      const tailY = p.y - (p.vy / speed) * TRAIL.length;
      lightning.strike(p.x, p.y, TRAIL.height, tailX, tailY, TRAIL.height, this.colour, 0.03, 0, 0.6);
    }
  }
}
