import * as THREE from 'three';
import type { Game } from '../../../engine/game/game';
import { softGlow } from '../effects/soft-glow';
import { Sparks } from '../effects/sparks';
import type { UnrecalledPlay } from '../play/unrecalled-play';
import { currentLevel, type Enemy, type SimEvent } from '../rules/state';
import { partHeight, type CarrierLook } from './carrier-marks';
import { isCarrier, PART_SIGNALS } from './carriers';
import { ForkedLightning, type Point } from './forked-lightning';
import {
  easeIn, isBroken, LINK_MOVE, LINK_SIGNALS, linkDrive, linking, linkProgress, linkSettings, type LinkDrive, type LinkProgress,
} from './link';
import { DriveClip, type DriveClips } from './link-drive';
import { JOLT, KICK_SECONDS } from './punch-impact';
import { carriesPart, SALVAGE_MOVE, SALVAGE_SIGNALS, salvageProgress } from './salvage';

/** The hand Link reaches in with, by its bone's name, and how high on a machine its core is, in tiles. */
const LINK_HAND = 'hand_l';
const CORE_HEIGHT = 0.5;
/**
 * The way the core's light drains up U-7's arm into its chest while its hand is in a core, joint by joint from the hand,
 * by bone; it reaches the next joint at each equal share of the drain.
 */
const DRAIN_PATH = [LINK_HAND, 'lowerarm_l', 'upperarm_l', 'clavicle_l', 'spine_03'] as const;
/** Where the hand is until U-7's model has loaded: ahead of its middle and up, in tiles. */
const HAND_AHEAD = 0.3;
const HAND_HEIGHT = 0.75;
/** A broken carrier throws a spark from its core about this often. */
const BROKEN_SPARK_SECONDS = 0.22;
/** While the hand is in a core, the arcs between them and up the arm are laid afresh this often. */
const CURRENT_SECONDS = 0.05;
/** The ring round the target's feet, against its radius, and how fast and how far it and the hand pulse. */
const RING_SPREAD = 1.6;
const PULSE_HZ = 2.2;
const RING_PULSE = 0.12;
/** How much light the target gets from below while U-7's hand is in it. */
const LINKED_GLOW = 1.2;
/**
 * The hand's glow: how wide it is in tiles as it reaches and while it's in a core, how far it swells with each pulse,
 * and how much light it throws on the floor and round it.
 */
const HAND_GLOW_SIZE = 0.7;
const HAND_GLOW_LINKED_SIZE = 1;
const HAND_PULSE = 0.18;
const HAND_LIGHT = 1.1;
/**
 * The little current crawling over the hand while it glows: how often it's laid afresh, in seconds, in how many strokes,
 * over how many tiles round the hand; the punch's charge crackles over U-7's fist the same way.
 */
export const HAND_CURRENT = { seconds: 0.12, strokes: 2, radius: 0.14 } as const;
/** How quickly the hand's glow comes up as Link or salvage starts and dies away after, a second. */
const HAND_FADE_RATE = 8;
/**
 * A wreck with a part in it glints: about this often, in this colour, this big, and with this much light round it all
 * the while. While it's salvaged, the ring round it closes in to this share of its size, showing how far along it is.
 */
const GLINT_SECONDS = 0.9;
const GLINT_COLOUR = 0xfff0c0;
const GLINT_SIZE = 0.35;
const WRECK_GLOW = 0.35;
const SALVAGED_RING = 0.45;
/**
 * How Link's drive and its hand going in look; each at 0 is off:
 *
 * - `drawBack`: how far U-7 leans back as it draws back, in radians.
 * - `driveLean`: how far it leans into the drive by the time its hand goes in, in radians, the lean growing as the
 *   drive speeds up.
 * - `impactKick`: how far the view is kicked along the drive as the hand goes in, in tiles.
 * - `impactShake`: how hard the view shakes as it goes in.
 * - `impactFlash`: how bright the flash is at the core and over the machine, 1 at the look's own.
 * - `jolt`: how hard the machine is rocked back by the hand, as a punch's jolt (`punch-impact.ts`).
 */
export interface LinkLook {
  drawBack: number;
  driveLean: number;
  impactKick: number;
  impactShake: number;
  impactFlash: number;
  jolt: number;
}
/**
 * The flash as the hand goes in, at an `impactFlash` of 1: one in U-7's core colour this many tiles across for this
 * long, a white-hot one inside it, and the machine lit up by this much.
 */
const IMPACT_FLASH = { size: 1, seconds: 0.25, whiteSize: 0.55, whiteSeconds: 0.12, machine: 3, machineSeconds: 0.12 };
/** U-7's lean is set afresh each frame of the drive, held this long in case a frame is late. */
const LEAN_HOLD = 0.1;
/** The part torn out of a core: a dome this many tiles round, lasting this long, and sparks flying back towards U-7. */
const TEAR_DOME = { radius: 0.8, seconds: 0.3 };
const TEAR_SPARKS = 30;

/**
 * Draws Link (`link.ts`) and salvaging (`salvage.ts`): sparks off the cores of broken carriers and glints off wrecks
 * with a part in them; while U-7 Links or salvages, a ring round the machine or wreck lit from below and U-7's left
 * hand glowing bright, pulsing with it; while its hand is in a core, the core's light draining up U-7's arm to its
 * chest as arcs of lightning, joint by joint; the ring closing in as a wreck is salvaged; and the part torn out with a
 * small dome burst, a flash in the part's colour and sparks. Link's drive: U-7 leaning back as it draws back and into
 * the drive as it speeds up, its clip keeping pace (`link-drive.ts`), its left fist charging as a punch's does
 * (`swing-effects.ts`); and as the hand goes in, a bright flash at the core, the view kicked along the drive and shaken,
 * and the machine flashing and rocked back.
 */
export class LinkEffects {
  private untilSpark = 0;
  private untilGlint = 0;
  private untilHandSpark = 0;
  private untilCurrent = 0;
  private time = 0;
  /** How strongly the hand glows, from 0 to 1, easing towards whether U-7 Links or salvages. */
  private handStrength = 0;
  private readonly hand = { x: 0, y: 0, h: 0 };
  private readonly core = { x: 0, y: 0, h: CORE_HEIGHT };
  private readonly joints: Point[] = DRAIN_PATH.map(() => ({ x: 0, y: 0, h: 0 }));
  private readonly lightning: ForkedLightning;
  private readonly sparks: Sparks;
  private readonly ring: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  private readonly handGlow: THREE.Sprite;
  private readonly driveClip: DriveClip;
  private readonly driveAt: LinkDrive = { drawnBack: 0, driven: 0 };
  private readonly drainAt: LinkProgress = { enemyId: 0, share: 0 };

  constructor(
    private readonly game: Game<UnrecalledPlay>,
    private readonly colour: number,
    private readonly sparkColour: number,
    private readonly carrier: CarrierLook,
    private readonly look: LinkLook,
    clips: DriveClips,
  ) {
    const { renderer } = game;
    const hero = String(game.state.hero.id);
    this.driveClip = new DriveClip(clips, {
      play: (clip, seconds) => renderer.playActor(hero, 'attack', seconds, { clip }),
      retime: (seconds) => renderer.retimeActor(hero, seconds),
    });
    const { lightning } = game.play.view;
    this.lightning = new ForkedLightning(lightning.strike.bind(lightning));
    const sparks = new Sparks(renderer);
    this.sparks = sparks;
    renderer.animate({ update: (_, frameSeconds) => sparks.update(frameSeconds) });
    const glowing = { color: colour, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending };
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ ...glowing, opacity: 0.85 }));
    this.ring.visible = false;
    this.handGlow = new THREE.Sprite(softGlow(colour));
    this.handGlow.visible = false;
    renderer.add(this.ring);
    renderer.add(this.handGlow);
  }

  react(events: SimEvent[]): void {
    const { renderer, state } = this.game;
    for (const e of events) {
      if (e.type !== 'Signal') continue;
      if (e.name === SALVAGE_SIGNALS.started) {
        renderer.effects.flash(e.x, e.y, 0.7, this.colour, 0.25);
        renderer.playActor(String(state.hero.id), 'attack', 0.4, { clip: 'AimOneHanded' });
      } else if (e.name === PART_SIGNALS.taken) {
        renderer.effects.flash(e.x, e.y, 0.8, GLINT_COLOUR, 0.3);
        this.lightning.burst({ x: e.x, y: e.y, h: 0.2 }, this.colour, 0.25, 6, 0.8);
      } else if (e.name === LINK_SIGNALS.started && e.actorId === state.hero.id) {
        this.driveClip.start(linkSettings(state)?.windUpSeconds ?? 0);
      } else if (e.name === LINK_SIGNALS.handIn) {
        this.driveClip.strike();
        this.handIn(e.x, e.y, e.dirX ?? 0, e.dirY ?? 0, e.enemyId);
      } else if (e.name === LINK_SIGNALS.finished) {
        this.tear(e.x, e.y, e.enemyId);
      }
    }
  }

  /**
   * U-7's hand driving into the core of the machine `enemyId` at (`x`, `y`) along (`dirX`, `dirY`): a bright flash at
   * the core and over the machine, forks, the view kicked along the drive and shaken, and the machine rocked back.
   */
  private handIn(x: number, y: number, dirX: number, dirY: number, enemyId: number | undefined): void {
    const { renderer, state, play } = this.game;
    const { look } = this;
    const machine = currentLevel(state).enemies.find((e) => e.id === enemyId);
    if (look.impactFlash > 0) {
      renderer.effects.flash(x, y, IMPACT_FLASH.size * look.impactFlash, this.colour, IMPACT_FLASH.seconds);
      renderer.effects.flash(x, y, IMPACT_FLASH.whiteSize * look.impactFlash, 0xffffff, IMPACT_FLASH.whiteSeconds);
      if (machine) play.view.flash(machine.id, IMPACT_FLASH.machine * look.impactFlash, IMPACT_FLASH.machineSeconds);
    }
    this.lightning.burst({ x, y, h: CORE_HEIGHT }, this.colour, 0.25, 6, 1);
    if (look.impactKick > 0) renderer.kick(dirX, dirY, look.impactKick, KICK_SECONDS);
    if (look.impactShake > 0) renderer.shake(look.impactShake);
    // The glow the fist charged with goes into the core; the hand's own takes over at once.
    this.handStrength = 1;
    if (!machine || look.jolt <= 0) return;
    // Away from the hand: back if it faces U-7, forward if struck from behind, as a punch's jolt.
    const facing = machine.facingX * dirX + machine.facingY * dirY;
    play.view.kick(machine.id, dirX, dirY, JOLT.tiles * look.jolt);
    play.view.tilt(machine.id, JOLT.radians * look.jolt * facing, JOLT.seconds);
  }

  /** The part torn out of the machine `enemyId` at (`x`, `y`): a small dome bursting, a flash, forks and sparks. */
  private tear(x: number, y: number, enemyId: number | undefined): void {
    const { renderer, state } = this.game;
    const kind = currentLevel(state).enemies.find((e) => e.id === enemyId)?.kind;
    const h = kind ? partHeight(this.carrier, kind) : CORE_HEIGHT;
    renderer.effects.flash(x, y, 0.8, this.carrier.colour, 0.25);
    this.game.play.view.domes.show(x, y, TEAR_DOME.radius, this.colour, TEAR_DOME.seconds, 1.4);
    this.lightning.burst({ x, y, h }, this.colour, 0.3, 10, 1.3);
    const { hero } = state;
    const d = Math.hypot(hero.x - x, hero.y - y) || 1;
    this.sparks.burst(x, y, h, (hero.x - x) / d, (hero.y - y) / d, TEAR_SPARKS, this.carrier.colour, 1.2);
    renderer.shake(0.55);
  }

  draw(frameSeconds: number): void {
    this.time += frameSeconds;
    const { state, renderer } = this.game;
    const { hero } = state;
    const move = hero.move?.name === LINK_MOVE || hero.move?.name === SALVAGE_MOVE ? hero.move : null;
    const target = move ? currentLevel(state).enemies.find((e) => e.id === move.targetId) : undefined;
    this.sparkBroken(frameSeconds);
    this.glintWrecks(frameSeconds);
    const driving = this.drive(frameSeconds);
    const pulse = Math.sin(this.time * Math.PI * 2 * PULSE_HZ);
    const salvaged = salvageProgress(state);
    const drain = linkProgress(state, this.drainAt);
    const inCore = drain !== null || (salvaged ?? 0) > 0;
    this.drawHand(frameSeconds, driving ? undefined : target, pulse, inCore);
    this.ring.visible = Boolean(target);
    if (!target) return;
    this.ring.position.set(target.x, 0.03, target.y);
    const closing = salvaged === null ? 1 : 1 - salvaged * (1 - SALVAGED_RING);
    this.ring.scale.setScalar(target.r * RING_SPREAD * closing * (1 + pulse * RING_PULSE));
    renderer.glow(target.x, target.y, 1.4, this.colour, LINKED_GLOW);
    this.untilCurrent -= frameSeconds;
    if (!inCore || this.untilCurrent > 0) return;
    this.untilCurrent = CURRENT_SECONDS;
    this.core.x = target.x;
    this.core.y = target.y;
    this.core.h = drain ? partHeight(this.carrier, target.kind) : CORE_HEIGHT;
    const colour = drain ? this.carrier.colour : this.colour;
    this.lightning.bolt(this.hand, this.core, colour, CURRENT_SECONDS * 1.6);
    this.lightning.crawl(this.core, target.r + 0.1, colour, CURRENT_SECONDS * 1.6, 3);
    if (drain) this.drainUpTheArm(drain.share);
  }

  /**
   * Each frame of Link's drive: the clip kept in step with it, and U-7 leaning back as it draws back, then into the
   * drive as it speeds up. Whether a drive is under way.
   */
  private drive(frameSeconds: number): boolean {
    const { state, play } = this.game;
    // A Link cut short, by its machine dying or a change of level, lets go of the drive's clip.
    if (!linking(state)) this.driveClip.stop();
    const drive = linkDrive(state, this.driveAt);
    const settings = linkSettings(state);
    if (!drive || !settings) return false;
    const { drawnBack, driven } = drive;
    this.driveClip.advance(frameSeconds, drawnBack, driven, settings);
    const back = -this.look.drawBack * drawnBack;
    const lean = back + (this.look.driveLean - back) * easeIn(driven, settings.drive);
    play.view.tilt(state.hero.id, lean, LEAN_HOLD);
    return true;
  }

  /** Arcs in the core's colour from U-7's hand up its arm, reaching a joint further with each share of the drain. */
  private drainUpTheArm(share: number): void {
    const { state, renderer } = this.game;
    const id = String(state.hero.id);
    const reached = Math.min(DRAIN_PATH.length - 1, Math.ceil(share * (DRAIN_PATH.length - 1)));
    for (let k = 0; k <= reached; k++) {
      if (!renderer.actorBone(id, DRAIN_PATH[k]!, this.joints[k]!)) return;
      if (k === 0) continue;
      this.lightning.bolt(this.joints[k - 1]!, this.joints[k]!, this.carrier.colour, CURRENT_SECONDS * 1.6, 1.3);
      this.lightning.crawl(this.joints[k]!, 0.1, this.carrier.colour, CURRENT_SECONDS * 1.6, 2);
    }
  }

  /** U-7's left hand glowing while it Links or salvages, swelling with the pulse and brighter still inside a core. */
  private drawHand(frameSeconds: number, target: Enemy | undefined, pulse: number, inCore: boolean): void {
    const ease = Math.min(1, frameSeconds * HAND_FADE_RATE);
    this.handStrength += ((target && !this.game.state.hero.dead ? 1 : 0) - this.handStrength) * ease;
    this.handGlow.visible = this.handStrength > 0.02;
    if (!this.handGlow.visible) return;
    this.findHand(target);
    const { hand, handStrength } = this;
    const size = (inCore ? HAND_GLOW_LINKED_SIZE : HAND_GLOW_SIZE) * (1 + pulse * HAND_PULSE) * handStrength;
    this.handGlow.position.set(hand.x, hand.h, hand.y);
    this.handGlow.scale.setScalar(size);
    this.game.renderer.glow(hand.x, hand.y, 1.2, this.colour, HAND_LIGHT * handStrength);
    this.untilHandSpark -= frameSeconds;
    if (this.untilHandSpark > 0 || !target) return;
    this.untilHandSpark = HAND_CURRENT.seconds;
    this.lightning.crawl(hand, HAND_CURRENT.radius, this.colour, HAND_CURRENT.seconds * 1.4, HAND_CURRENT.strokes);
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

  /** A wreck with a part in it glints now and then, and is lit faintly all the while, so it's seen to be worth taking. */
  private glintWrecks(frameSeconds: number): void {
    const { state, renderer } = this.game;
    this.untilGlint -= frameSeconds;
    const glint = this.untilGlint <= 0;
    if (glint) this.untilGlint = GLINT_SECONDS;
    for (const e of currentLevel(state).enemies) {
      if (!carriesPart(e)) continue;
      renderer.glow(e.x, e.y, 0.9, GLINT_COLOUR, WRECK_GLOW);
      if (!glint) continue;
      const a = Math.random() * Math.PI * 2;
      const x = e.x + Math.cos(a) * e.r * 0.5;
      const y = e.y + Math.sin(a) * e.r * 0.5;
      renderer.effects.flash(x, y, GLINT_SIZE, GLINT_COLOUR, 0.25);
      this.lightning.crawl({ x, y, h: 0.25 }, 0.15, GLINT_COLOUR, 0.2, 2);
    }
  }

  /** A broken machine carrying a part, ready to Link, throws sparks off its core. */
  private sparkBroken(frameSeconds: number): void {
    this.untilSpark -= frameSeconds;
    if (this.untilSpark > 0) return;
    this.untilSpark = BROKEN_SPARK_SECONDS;
    const { state, play } = this.game;
    for (const e of currentLevel(state).enemies) {
      if (!isCarrier(e) || !isBroken(state, e)) continue;
      const a = Math.random() * Math.PI * 2;
      const h = partHeight(this.carrier, e.kind);
      play.view.lightning.strike(e.x, e.y, h, e.x + Math.cos(a) * 0.45, e.y + Math.sin(a) * 0.45, h - 0.3 + Math.random() * 0.6, this.sparkColour, 0.12, 0, 0.45);
    }
  }
}
