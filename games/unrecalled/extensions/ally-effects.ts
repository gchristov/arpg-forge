import * as THREE from 'three';
import type { Game } from '../../../engine/game/game';
import type { UnrecalledPlay } from '../play/unrecalled-play';
import { currentLevel, type SimEvent } from '../rules/state';
import { ALLY_SIGNALS, overridableWreck } from './allies';

/**
 * How overriding and allies look, in `colour`, in tiles and seconds: a ring under the wreck U-7 could override, `ring`
 * times the wreck's size, pulsing `pulseHz` times a second by `pulse` of its size; a faint thread from U-7 to each
 * ally, `height` up, in the dim `threadColour` (drawn adding light, so dim is faint), `threadWidth` of a bolt's width,
 * laid afresh every `threadSeconds`; and an ally rising in a dome `riseDome` tiles round over `riseSeconds`, flashing
 * `riseGlow` light.
 */
export interface AllyLook {
  colour: number;
  ring: number;
  pulseHz: number;
  pulse: number;
  threadColour: number;
  threadWidth: number;
  threadSeconds: number;
  height: number;
  riseDome: number;
  riseSeconds: number;
  riseGlow: number;
}

/**
 * Overriding and allies (`allies.ts`): a cyan ring under the wreck an Override press would take, a faint cyan thread
 * from U-7 to every ally standing, and a dome of cyan as an ally rises. Allies themselves are drawn tinted cyan by the
 * world view.
 */
export class AllyEffects {
  private readonly ring: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  private time = 0;
  private untilThread = 0;

  constructor(private readonly game: Game<UnrecalledPlay>, private readonly look: AllyLook) {
    this.ring = new THREE.Mesh(
      new THREE.RingGeometry(0.8, 1, 48).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: look.colour, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending,
      }),
    );
    this.ring.visible = false;
    game.renderer.add(this.ring);
  }

  react(events: SimEvent[]): void {
    const { view } = this.game.play;
    const { look } = this;
    for (const e of events) {
      if (e.type !== 'Signal' || e.name !== ALLY_SIGNALS.raised) continue;
      view.domes.show(e.x, e.y, look.riseDome, look.colour, look.riseSeconds, 1.2);
      if (e.enemyId !== undefined) view.flash(e.enemyId, look.riseGlow, look.riseSeconds);
    }
  }

  draw(frameSeconds: number): void {
    this.time += frameSeconds;
    const { state } = this.game;
    const { look } = this;
    const wreck = overridableWreck(state);
    this.ring.visible = wreck !== null;
    if (wreck) {
      const pulse = Math.sin(this.time * Math.PI * 2 * look.pulseHz);
      this.ring.position.set(wreck.x, 0.03, wreck.y);
      this.ring.scale.setScalar(wreck.r * look.ring * (1 + pulse * look.pulse));
    }
    this.untilThread -= frameSeconds;
    if (this.untilThread > 0) return;
    this.untilThread = look.threadSeconds;
    const { hero } = state;
    const { lightning } = this.game.play.view;
    for (const ally of currentLevel(state).allies) {
      if (ally.dead || hero.dead) continue;
      lightning.strike(hero.x, hero.y, look.height, ally.x, ally.y, look.height, look.threadColour, look.threadSeconds * 1.5, 0, look.threadWidth);
    }
  }
}
