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
/** While the hand is in a core, the current between them is redrawn this often. */
const CURRENT_SECONDS = 0.05;
/** The ring round the target's feet, against its radius, and how fast and how far it and the hand pulse. */
const RING_SPREAD = 1.6;
const PULSE_HZ = 2.2;
const RING_PULSE = 0.12;
/** How much light the target gets from below while it's marked, and while U-7's hand is in it. */
const MARKED_GLOW = 0.7;
const LINKED_GLOW = 1.2;
/**
 * The hand's glow: how wide it is in tiles while a machine is marked and while it's in a core, how far it swells with
 * each pulse, how much light it throws on the floor and round it, and how often a little current crawls over it.
 */
const HAND_GLOW_SIZE = 0.7;
const HAND_GLOW_LINKED_SIZE = 1;
const HAND_PULSE = 0.18;
const HAND_LIGHT = 1.1;
const HAND_SPARK_SECONDS = 0.12;
/** How quickly the hand's glow comes up when a machine is marked and dies away when none is, a second. */
const HAND_FADE_RATE = 8;

/**
 * Draws Link (`link.ts`): sparks off the cores of broken machines; while there's one Link would finish, a ring round
 * it lit from below and U-7's left hand glowing bright in the same light, pulsing with it; a current between hand and
 * core while the hand is in; and a flash and a jolt as it goes in and as the machine dies.
 */
export class LinkEffects {
  private untilSpark = 0;
  private untilHandSpark = 0;
  private untilCurrent = 0;
  private time = 0;
  /** How strongly the hand glows, from 0 to 1, easing towards whether a machine is marked. */
  private handStrength = 0;
  private readonly hand = { x: 0, y: 0, h: 0 };
  private readonly core = { x: 0, y: 0, h: CORE_HEIGHT };
  private readonly lightning: ForkedLightning;
  private readonly ring: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  private readonly handGlow: THREE.Sprite;

  constructor(private readonly game: Game, private readonly colour: number, private readonly sparkColour: number) {
    const { effects } = game.renderer;
    this.lightning = new ForkedLightning(effects.arc.bind(effects));
    const glowing = { color: colour, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending };
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ ...glowing, opacity: 0.85 }));
    this.ring.visible = false;
    this.handGlow = new THREE.Sprite(new THREE.SpriteMaterial({ ...glowing, map: glowTexture() }));
    this.handGlow.visible = false;
    game.renderer.add(this.ring);
    game.renderer.add(this.handGlow);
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
    const { state, renderer } = this.game;
    const { hero } = state;
    const linking = hero.move?.name === LINK_MOVE ? currentLevel(state).enemies.find((e) => e.id === hero.move!.targetId && !e.dead) : undefined;
    this.sparkBroken(frameSeconds);
    const marked = linking ?? target ?? undefined;
    const pulse = Math.sin(this.time * Math.PI * 2 * PULSE_HZ);
    const inCore = linking !== undefined && (hero.move!.memory.lunging ?? 0) <= 0;
    this.drawHand(frameSeconds, marked, pulse, inCore);
    this.ring.visible = Boolean(marked);
    if (!marked) return;
    this.ring.position.set(marked.x, 0.03, marked.y);
    this.ring.scale.setScalar(marked.r * RING_SPREAD * (1 + pulse * RING_PULSE));
    renderer.glow(marked.x, marked.y, 1.4, this.colour, linking ? LINKED_GLOW : MARKED_GLOW);
    this.untilCurrent -= frameSeconds;
    if (!inCore || this.untilCurrent > 0) return;
    this.untilCurrent = CURRENT_SECONDS;
    this.core.x = marked.x;
    this.core.y = marked.y;
    this.lightning.bolt(this.hand, this.core, this.colour, CURRENT_SECONDS * 1.6);
    this.lightning.crawl(this.core, marked.r + 0.1, this.colour, CURRENT_SECONDS * 1.6, 3);
  }

  /** U-7's left hand glowing in the marked machine's light, swelling with its pulse and brighter still inside a core. */
  private drawHand(frameSeconds: number, marked: Enemy | undefined, pulse: number, inCore: boolean): void {
    const ease = Math.min(1, frameSeconds * HAND_FADE_RATE);
    this.handStrength += ((marked && !this.game.state.hero.dead ? 1 : 0) - this.handStrength) * ease;
    this.handGlow.visible = this.handStrength > 0.02;
    if (!this.handGlow.visible) return;
    this.findHand(marked);
    const { hand, handStrength } = this;
    const size = (inCore ? HAND_GLOW_LINKED_SIZE : HAND_GLOW_SIZE) * (1 + pulse * HAND_PULSE) * handStrength;
    this.handGlow.position.set(hand.x, hand.h, hand.y);
    this.handGlow.scale.setScalar(size);
    this.game.renderer.glow(hand.x, hand.y, 1.2, this.colour, HAND_LIGHT * handStrength);
    this.untilHandSpark -= frameSeconds;
    if (this.untilHandSpark > 0 || !marked) return;
    this.untilHandSpark = HAND_SPARK_SECONDS;
    this.lightning.crawl(hand, 0.14, this.colour, HAND_SPARK_SECONDS * 1.4, 2);
  }

  /** Where U-7's left hand is, or a little ahead of it towards `toward` until its model has loaded. */
  private findHand(toward: Enemy | undefined): void {
    const { state, renderer } = this.game;
    const { hero } = state;
    if (renderer.actorBone(String(hero.id), LINK_HAND, this.hand)) return;
    const dx = toward ? toward.x - hero.x : hero.facingX;
    const dy = toward ? toward.y - hero.y : hero.facingY;
    const d = Math.hypot(dx, dy) || 1;
    this.hand.x = hero.x + (dx / d) * HAND_AHEAD;
    this.hand.y = hero.y + (dy / d) * HAND_AHEAD;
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

/** A soft round glow, white at its middle and fading to nothing at its edge, for tinting by a sprite's colour. */
function glowTexture(): THREE.Texture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d')!;
  const gradient = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.18, 'rgba(255,255,255,0.95)');
  gradient.addColorStop(0.45, 'rgba(255,255,255,0.35)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gradient;
  g.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
