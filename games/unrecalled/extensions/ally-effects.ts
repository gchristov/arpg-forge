import * as THREE from 'three';
import type { Game } from '../../../engine/game/game';
import type { UnrecalledPlay } from '../play/unrecalled-play';
import type { SimEvent } from '../rules/state';
import { ALLY_SIGNALS, linkableWreck } from './allies';

/**
 * How Linking onto wrecks and allies look, in `colour`, in tiles and seconds: a ring under the wreck U-7 could Link
 * onto, `ring` times the wreck's size, pulsing `pulseHz` times a second by `pulse` of its size; and an ally rising in a
 * dome `riseDome` tiles round over `riseSeconds`, flashing `riseGlow` light.
 */
export interface AllyLook {
  colour: number;
  ring: number;
  pulseHz: number;
  pulse: number;
  riseDome: number;
  riseSeconds: number;
  riseGlow: number;
}

/**
 * Linking onto wrecks and allies (`allies.ts`): a cyan ring under the body of the wreck a Link press would take, where
 * its death clip laid it (`play/wreck-bodies.ts`), and a dome of cyan
 * as an ally rises. Allies themselves are drawn tinted cyan by the world view.
 */
export class AllyEffects {
  private readonly ring: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  private time = 0;
  /** Where the wreck's body lies, under which the ring shows. */
  private readonly body = { x: 0, y: 0 };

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
    const wreck = linkableWreck(state);
    this.ring.visible = wreck !== null;
    if (wreck) {
      const pulse = Math.sin(this.time * Math.PI * 2 * look.pulseHz);
      const body = this.game.play.view.bodies.of(wreck, this.body);
      this.ring.position.set(body.x, 0.03, body.y);
      this.ring.scale.setScalar(wreck.r * look.ring * (1 + pulse * look.pulse));
    }
  }
}
