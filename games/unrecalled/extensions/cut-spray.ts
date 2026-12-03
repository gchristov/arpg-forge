import type { Game } from '../../../engine/game/game';
import type { UnrecalledPlay } from '../play/unrecalled-play';
import type { GameLook } from '../play/play-look';
import { currentLevel, type Enemy, type SimEvent } from '../rules/state';
import { HEAVY_RIP } from './cutting';

/** Each rip jolts the screen this much, under the jolt of being hit, and the heavy one at the end of a combo this much. */
const RIP_RUMBLE = 0.12;
const HEAVY_RUMBLE = 0.3;
/** Droplets each rip throws off what spatters, from this share of its height, more from the heavy one and from a machine that's down. */
const RIP_DROPLETS = 3;
const HEAVY_DROPLETS = 7;
const DOWNED_DROPLETS = 2;
const SPRAY_HEIGHT = 0.45;

/**
 * Each rip of U-7's chainsaw (`cutting.ts`) jolts the screen and, from what spatters, throws a spurt of droplets out of
 * the cut, back past the blade and to the sides: more from the heavy rip that ends a combo, and from a machine that's
 * down. Shown through the game's `react` hook.
 */
export class CutSpray {
  constructor(private readonly game: Game<UnrecalledPlay>, private readonly look: GameLook) {}

  react(events: SimEvent[]): void {
    const { state } = this.game;
    const { hero } = state;
    if (hero.weapon !== 'chainsaw') return;
    for (const e of events) {
      if (e.type !== 'EnemyDamaged' || e.enemyId !== hero.engagedId) continue;
      const machine = currentLevel(state).enemies.find((m) => m.id === e.enemyId);
      const heavy = events.some((s) => s.type === 'Signal' && s.name === HEAVY_RIP && s.enemyId === e.enemyId);
      if (machine) this.spray(machine, heavy);
    }
  }

  private spray(e: Enemy, heavy: boolean): void {
    const { state, renderer } = this.game;
    const { hero } = state;
    const downed = e.stunnedFor > 0;
    renderer.shake(heavy ? HEAVY_RUMBLE : RIP_RUMBLE);
    const look = this.look.actor(e.kind);
    if (!look.spatter) return;
    const d = Math.hypot(e.x - hero.x, e.y - hero.y) || 1;
    // Thrown back out of the cut rather than on through the body, which would hide it.
    const x = e.x - ((e.x - hero.x) / d) * e.r;
    const y = e.y - ((e.y - hero.y) / d) * e.r;
    const count = (heavy ? HEAVY_DROPLETS : RIP_DROPLETS) + (downed ? DOWNED_DROPLETS : 0) + Math.floor(Math.random() * 2);
    renderer.spatter.spray(x, y, look.height * SPRAY_HEIGHT, (hero.x - e.x) / d, (hero.y - e.y) / d, look.spatter.colour, count, 1.6);
  }
}
