import type { Game } from '../../../engine/game/game';
import type { UnrecalledPlay } from '../play/unrecalled-play';
import { currentLevel } from '../rules/state';
import { ForkedLightning } from './forked-lightning';

/** The hand U-7 holds out at a machine to fire, by its bone's name, and how high on a machine the beam lands, in tiles. */
const FIRING_HAND = 'hand_l';
const HIT_HEIGHT = 0.5;
/** Where the beam leaves from until U-7's model has loaded: ahead of its middle and up, in tiles. */
const HAND_AHEAD = 0.3;
const HAND_HEIGHT = 0.75;
/** Chance each redraw that a thinner second strand runs alongside the beam. */
const SECOND_STRAND = 0.4;
/** The beam is redrawn as a fresh crackling stroke this often, each lasting a little longer, so it never gaps. */
const BEAM_SECONDS = 0.05;
/** A downed machine throws a spark about this often. */
const SPARK_SECONDS = 0.18;

/**
 * Draws U-7's blaster (`blaster.ts`): a forked, crackling beam from its hand to the machine it's held on, crawling over
 * it where it lands, and sparks off machines that are down.
 */
export class BlastEffects {
  private untilBeam = 0;
  private untilSpark = 0;
  private readonly hand = { x: 0, y: 0, h: 0 };
  private readonly hit = { x: 0, y: 0, h: HIT_HEIGHT };
  private readonly lightning: ForkedLightning;

  constructor(private readonly game: Game<UnrecalledPlay>, private readonly colour: number) {
    const { lightning } = game.play.view;
    this.lightning = new ForkedLightning(lightning.strike.bind(lightning));
  }

  draw(frameSeconds: number): void {
    this.drawBeam(frameSeconds);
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

  private drawBeam(frameSeconds: number): void {
    const { state, renderer } = this.game;
    const { hero } = state;
    const into = hero.attackMemory.beaming ? hero.engagedId : null;
    const target = into === null ? undefined : currentLevel(state).enemies.find((e) => e.id === into && !e.dead);
    this.untilBeam -= frameSeconds;
    if (!target || this.untilBeam > 0) return;
    this.untilBeam = BEAM_SECONDS;
    const seconds = BEAM_SECONDS * 1.6;
    const hand = this.hand;
    if (!renderer.actorBone(String(hero.id), FIRING_HAND, hand)) {
      const d = Math.hypot(target.x - hero.x, target.y - hero.y) || 1;
      hand.x = hero.x + ((target.x - hero.x) / d) * HAND_AHEAD;
      hand.y = hero.y + ((target.y - hero.y) / d) * HAND_AHEAD;
      hand.h = HAND_HEIGHT;
    }
    const hit = this.hit;
    hit.x = target.x;
    hit.y = target.y;
    this.lightning.bolt(hand, hit, this.colour, seconds);
    if (Math.random() < SECOND_STRAND) this.lightning.bolt(hand, hit, this.colour, seconds, 0.45);
    this.lightning.crawl(hit, target.r + 0.1, this.colour, seconds, 2);
    renderer.effects.flash(target.x, target.y, 0.4, this.colour, seconds);
    this.lightning.crawl(hand, 0.12, this.colour, seconds, 1);
  }
}
