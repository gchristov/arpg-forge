import * as THREE from 'three';
import type { Game } from '../../../engine/game/game';
import { currentLevel, type Enemy, type SimEvent } from '../../../engine/sim/state';
import { ForkedLightning } from './forked-lightning';
import { isBroken, LINK_MOVE, LINK_SIGNALS } from './link';

/** The hand Link reaches in with, by its bone's name, and how high on a machine its core is, in tiles. */
const LINK_HAND = 'hand_l';
const CORE_HEIGHT = 0.5;
/** Where the hand is until U-7's model has loaded: ahead of its middle and up, in tiles. */
const HAND_AHEAD = 0.3;
const HAND_HEIGHT = 0.75;
/** A broken machine throws a spark from its core about this often. */
const BROKEN_SPARK_SECONDS = 0.22;
/** The thread from U-7's hand to the machine Link would finish is redrawn this often, and how thin it is. */
const THREAD_SECONDS = 0.07;
const THREAD_WIDTH = 0.22;
/** While the hand is in a core, the current between them is redrawn this often. */
const CURRENT_SECONDS = 0.05;
/** The ring round the target's feet, against its radius, and how fast and how far it pulses. */
const RING_SPREAD = 1.6;
const RING_PULSE_HZ = 2.2;
const RING_PULSE = 0.12;
/** How much light the target gets from below while it's marked, and while U-7's hand is in it. */
const MARKED_GLOW = 0.7;
const LINKED_GLOW = 1.2;

/**
 * Draws Link (`link.ts`): sparks off the cores of broken machines, a ring round the one Link would finish with a thin
 * crackling thread to it from U-7's hand, a current between them while the hand is in its core, and a flash and a
 * jolt as the hand goes in and as the machine dies.
 */
export class LinkEffects {
  private untilSpark = 0;
  private untilThread = 0;
  private time = 0;
  private readonly hand = { x: 0, y: 0, h: 0 };
  private readonly core = { x: 0, y: 0, h: CORE_HEIGHT };
  private readonly lightning: ForkedLightning;
  private readonly ring: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;

  constructor(private readonly game: Game, private readonly colour: number, private readonly sparkColour: number) {
    const { effects } = game.renderer;
    this.lightning = new ForkedLightning(effects.arc.bind(effects));
    this.ring = new THREE.Mesh(
      new THREE.RingGeometry(0.86, 1, 48).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    this.ring.visible = false;
    game.renderer.add(this.ring);
  }

  react(events: SimEvent[]): void {
    const { renderer, state } = this.game;
    for (const e of events) {
      if (e.type !== 'Signal') continue;
      if (e.name === LINK_SIGNALS.handIn) {
        renderer.effects.flash(e.x, e.y, 1, this.colour, 0.3);
        this.lightning.burst({ x: e.x, y: e.y, h: CORE_HEIGHT }, this.colour, 0.25, 6, 1);
        renderer.shake(0.3);
        renderer.playActor(String(state.hero.id), 'attack', 0.6, 'AimOneHanded');
      } else if (e.name === LINK_SIGNALS.finished) {
        renderer.effects.flash(e.x, e.y, 2, this.colour, 0.4);
        renderer.effects.dome(e.x, e.y, 1.2, this.colour, 0.35);
        this.lightning.burst({ x: e.x, y: e.y, h: CORE_HEIGHT }, this.colour, 0.3, 12, 1.4);
        renderer.shake(0.55);
      }
    }
  }

  /** Draws this frame's Link, `target` being the machine Link would finish now, or null. */
  draw(frameSeconds: number, target: Enemy | null): void {
    this.time += frameSeconds;
    const { hero } = this.game.state;
    const linking = hero.move?.name === LINK_MOVE ? currentLevel(this.game.state).enemies.find((e) => e.id === hero.move!.targetId && !e.dead) : undefined;
    this.sparkBroken(frameSeconds);
    const marked = linking ?? target ?? undefined;
    this.ring.visible = Boolean(marked);
    if (!marked) return;
    const pulse = 1 + Math.sin(this.time * Math.PI * 2 * RING_PULSE_HZ) * RING_PULSE;
    this.ring.position.set(marked.x, 0.03, marked.y);
    this.ring.scale.setScalar(marked.r * RING_SPREAD * pulse);
    this.game.renderer.glow(marked.x, marked.y, 1.4, this.colour, linking ? LINKED_GLOW : MARKED_GLOW);
    this.untilThread -= frameSeconds;
    if (this.untilThread > 0) return;
    const inCore = linking !== undefined && (hero.move!.memory.lunging ?? 0) <= 0;
    this.untilThread = inCore ? CURRENT_SECONDS : THREAD_SECONDS;
    this.findHand(marked);
    this.core.x = marked.x;
    this.core.y = marked.y;
    const seconds = this.untilThread * 1.6;
    if (inCore) {
      this.lightning.bolt(this.hand, this.core, this.colour, seconds);
      this.lightning.crawl(this.core, marked.r + 0.1, this.colour, seconds, 3);
    } else this.lightning.bolt(this.hand, this.core, this.colour, seconds, THREAD_WIDTH);
  }

  private findHand(toward: Enemy): void {
    const { state, renderer } = this.game;
    const { hero } = state;
    if (renderer.actorBone(String(hero.id), LINK_HAND, this.hand)) return;
    const d = Math.hypot(toward.x - hero.x, toward.y - hero.y) || 1;
    this.hand.x = hero.x + ((toward.x - hero.x) / d) * HAND_AHEAD;
    this.hand.y = hero.y + ((toward.y - hero.y) / d) * HAND_AHEAD;
    this.hand.h = HAND_HEIGHT;
  }

  private sparkBroken(frameSeconds: number): void {
    this.untilSpark -= frameSeconds;
    if (this.untilSpark > 0) return;
    this.untilSpark = BROKEN_SPARK_SECONDS;
    const { state, renderer } = this.game;
    for (const e of currentLevel(state).enemies) {
      if (!isBroken(state, e)) continue;
      const a = Math.random() * Math.PI * 2;
      renderer.effects.arc(e.x, e.y, CORE_HEIGHT, e.x + Math.cos(a) * 0.45, e.y + Math.sin(a) * 0.45, 0.2 + Math.random() * 0.6, this.sparkColour, 0.12, 0, 0.45);
    }
  }
}
