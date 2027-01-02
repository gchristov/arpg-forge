import { lerp } from '../../../engine/core/math';
import type { GameLook } from './play-look';
import { actorPose } from './actor-pose';
import { allyLookOf, fallenLookOf, WORN_MODELS } from '../art/look';
import type { SceneRenderer } from '../../../engine/render/scene-renderer';
import { standsSteady } from '../rules/combat';
import type { Move } from '../rules/moves/move';
import { currentLevel, type Actor, type Enemy, type GameState, type SimEvent } from '../rules/state';
import { PART_IDS, wears } from '../extensions/parts';
import type { Project, WorldLabels } from '../../../engine/ui/world-labels';
import { BranchingLightning } from '../effects/branching-lightning';
import { EnergyDomes } from '../effects/energy-domes';
import { GroundItems } from '../effects/ground-items';
import { Lightning } from '../effects/lightning';
import { fallLean, fallLift } from './falls';
import { MoveClips } from './move-clips';
import { Recoils } from './recoils';
import { moveLean } from './move-leans';
import { Tilts } from './tilts';
import { Twists } from './twists';
import { headAngle, HeadTurns } from './head-turns';
import { stepsRound, TurnSteps } from './turn-steps';
import { WreckBodies } from './wreck-bodies';
import { isHunter } from '../extensions/hunters';
import { healthBarHeight } from './health-bar';
import { crouchedFor, flightProgress } from '../extensions/leap';
import { wieldedPart } from '../extensions/hunters';

const HIT_FLASH_SECONDS = 0.12;
const HERO_FLASH_SECONDS = 0.15;
/** How much light a hit adds to an actor's colours while it flashes. */
const HIT_GLOW = 0.8;
/** How long an actor's jolt takes to spring back. */
const KICK_SECONDS = 0.08;

/**
 * Draws the game state each frame and shows the rules' events in the world: actors and their animations, health
 * bars, lights, projectiles, markers, hit flashes and screen shake, with the game's own lightning, domes of energy and
 * things on the ground for its effects to use. Sounds, text and the HUD are left to `main.ts`.
 */
/** Seconds a heavy machine keeps stepping after its facing last changed, so its steps don't stutter between rules' steps. */
const TURN_STEP_HOLD = 0.2;

export class WorldView {
  /** Lightning strokes, for anything of the game's that crackles. */
  readonly lightning: Lightning;
  /** Branching lightning, made of `lightning`'s strokes. */
  readonly branching: BranchingLightning;
  /** Domes of energy, such as where a blow lands. */
  readonly domes: EnergyDomes;
  /** Where fallen machines' bodies lie as drawn, for what comes off a wreck. */
  readonly bodies: WreckBodies;
  private readonly items: GroundItems;
  /** Seconds left of each actor's hit flash, by id. */
  private readonly flashes = new Map<number, number>();
  /** Brighter flashes over the hit flash, such as a machine struck by a blow: the light each adds and its seconds left. */
  private readonly brightFlashes = new Map<number, { glow: number; left: number }>();
  /** Each machine's move's clip, played as the move starts (`rules/moves/runner.ts`). */
  private readonly moveClips: MoveClips;
  private stepSeconds = 1 / 60;
  private frameSeconds = 1 / 60;
  /** Heavy machines turning on the spot, stepping round rather than spinning (`PlayActorLook.turnPace`). */
  readonly turnSteps = new TurnSteps(TURN_STEP_HOLD);
  /** Actors jolted, such as a machine by a blow. */
  private readonly kicks = new Recoils(KICK_SECONDS);
  /** Actors rocked by a blow. */
  private readonly tilts = new Tilts();
  private readonly twists = new Twists();
  private readonly headTurns = new HeadTurns();
  /** The models of the parts U-7 wears, by their names in its look, filled afresh each frame. */
  private readonly wearing: string[] = [];

  constructor(
    private readonly state: GameState,
    private readonly renderer: SceneRenderer,
    private readonly look: GameLook,
    private readonly labels: WorldLabels,
    private readonly project: Project,
  ) {
    this.lightning = new Lightning(renderer);
    this.branching = new BranchingLightning(this.lightning);
    this.domes = new EnergyDomes(renderer);
    this.bodies = new WreckBodies(
      { bone: (id, bone, out) => renderer.actorBone(id, bone, out), drawnId: (e) => this.drawnId(e) },
      look.play.wreckBody,
    );
    this.items = new GroundItems(renderer, look.play.items);
    this.moveClips = new MoveClips({
      play: (id, clip, seconds) => renderer.playActor(id, clip, seconds),
      retime: (id, seconds) => renderer.retimeActor(id, seconds),
    });
    renderer.animate({
      update: (_seconds, frameSeconds) => {
        this.lightning.update(frameSeconds);
        this.domes.update(frameSeconds);
      },
      setAllVisible: (visible) => {
        this.domes.setAllVisible(visible);
        this.items.setAllVisible(visible);
      },
    });
  }

  /** Body size of an actor kind relative to an ordinary one. */
  scaleOf(kind: string): number {
    return this.look.actor(kind).scale ?? 1;
  }

  /** Shows the current level from scratch, for the start and after U-7 gets back up. */
  showCurrentLevel(): void {
    const { renderer, state } = this;
    renderer.showLevel(currentLevel(state).level);
    renderer.clearActors();
    renderer.effects.clearDecals();
    renderer.follow(state.hero.x, state.hero.y, 0, true);
    renderer.lightViewer(state.hero.x, state.hero.y);
  }

  react(events: SimEvent[]): void {
    const { renderer, state, look } = this;
    const { play } = look;
    for (const e of events) {
      switch (e.type) {
        case 'WalkTargetSet':
          renderer.showMarker(e.x, e.y, play.walkMarker);
          break;
        case 'TargetSet':
          renderer.showMarker(e.x, e.y, play.targetMarker);
          break;
        case 'HeroRespawned':
          this.showCurrentLevel();
          break;
        case 'Swung':
          if (e.actorId === state.hero.id) renderer.playActor(String(e.actorId), 'attack', state.rules.hero.melee.swingSeconds * 1.6);
          break;
        case 'EnemyDamaged':
          // A steady machine shrugs the blow off, only flashing.
          if (!standsSteady(state, e.enemyId)) renderer.playActor(String(e.enemyId), 'hit', undefined, { yields: true });
          this.flashes.set(e.enemyId, HIT_FLASH_SECONDS);
          renderer.shake(e.crit ? 0.18 : 0.08);
          break;
        case 'HeroHurt':
          renderer.playActor(String(state.hero.id), 'hit', undefined, { yields: true });
          this.flashes.set(state.hero.id, HERO_FLASH_SECONDS);
          renderer.shake(0.25);
          break;
      }
    }
  }

  /**
   * Places everything for a frame, `alpha` of the way from the previous step's state to the latest. `stepSeconds` is
   * the length of a rules step, to tell how fast each actor moved in the last one.
   */
  draw(alpha: number, frameSeconds: number, stepSeconds: number): void {
    const { renderer, state, labels } = this;
    for (const [id, left] of this.flashes) {
      if (left - frameSeconds <= 0) this.flashes.delete(id);
      else this.flashes.set(id, left - frameSeconds);
    }
    for (const [id, bright] of this.brightFlashes) {
      bright.left -= frameSeconds;
      if (bright.left <= 0) this.brightFlashes.delete(id);
    }
    this.kicks.advance(frameSeconds);
    this.tilts.advance(frameSeconds);
    this.twists.advance(frameSeconds);
    const ls = currentLevel(state);
    this.stepSeconds = stepSeconds;
    this.frameSeconds = frameSeconds;
    this.drawActor(state.hero, alpha, 1, state.hero.kind, this.wornModels());
    labels.beginBars();
    for (const e of ls.enemies) {
      this.drawActor(e, alpha, e.dead ? wreckOpacity(e) : 1, machineLook(e), this.machineWears(e), this.leapLift(e, alpha), e.move);
      const scale = this.scaleOf(e.kind);
      const x = lerp(e.prevX, e.x, alpha);
      const y = lerp(e.prevY, e.y, alpha);
      // A hunter shows its health from the start, as an elite does; an ordinary machine once hurt or aimed at.
      if (!e.dead && (e.hp < e.maxHp || e.id === state.hero.targetId || isHunter(state, e.kind))) {
        labels.bar(this.project, x, y, healthBarHeight(this.look.actor(e.kind)), e.hp / e.maxHp, 28 * Math.max(1, scale * 0.8) * renderer.zoom);
      }
    }
    for (const a of ls.allies) {
      this.drawActor(a, alpha, a.dead ? Math.max(0, 1 - a.deadFor) : 1, allyLookOf(a.kind), undefined, 0, a.move);
      if (a.dead || a.hp >= a.maxHp) continue;
      const scale = this.scaleOf(a.kind);
      labels.bar(this.project, lerp(a.prevX, a.x, alpha), lerp(a.prevY, a.y, alpha), healthBarHeight(this.look.actor(a.kind)), a.hp / a.maxHp, 28 * Math.max(1, scale * 0.8) * renderer.zoom);
    }
    labels.endBars();
    this.moveClips.endFrame();
    this.headTurns.keepOnly((id) => ls.enemies.some((e) => e.id === id) || ls.allies.some((e) => e.id === id));
    this.bodies.keepOnly(ls.enemies);
    renderer.effects.showProjectiles(state.projectiles, alpha);
    this.items.show(ls.items, performance.now() / 1000);
  }

  /**
   * Jolts the actor `id` `tiles` along (dx, dy) for the look, springing back at once, such as a machine struck by a
   * blow.
   */
  kick(id: number, dx: number, dy: number, tiles: number): void {
    this.kicks.throw(id, dx, dy, tiles);
  }

  /** Flashes the actor `id` with `glow` light added to its colours for `seconds`, over its hit flash. */
  flash(id: number, glow: number, seconds: number): void {
    this.brightFlashes.set(id, { glow, left: seconds });
  }

  /** Leans the actor `id` forward by `radians` (back, below 0) for `seconds`, such as a machine rocked by a blow. */
  tilt(id: number, radians: number, seconds: number): void {
    this.tilts.tilt(id, radians, seconds);
  }

  /**
   * Twists the actor `id` `radians` round, easing back over `seconds`, such as a machine turned by a hook: above 0 the
   * way that turns its front to its left.
   */
  turn(id: number, radians: number, seconds: number): void {
    this.twists.twist(id, radians, seconds);
  }

  /** The id a machine is drawn under: a flying machine that has fallen is drawn as a figure of its own. */
  drawnId(e: Enemy): string {
    return e.dead && this.look.actor(e.kind).hover ? fallenLookOf(String(e.id)) : String(e.id);
  }

  /**
   * The model of the part a hunter wields that shows on its body while it stands, such as the lancer's thrusters, if its
   * look has one; none once it has fallen and the part has come off.
   */
  private machineWears(e: Enemy): readonly string[] | undefined {
    const part = e.dead ? null : wieldedPart(this.state, e.kind);
    const model = part ? WORN_MODELS[part] : undefined;
    return model && this.look.actor(machineLook(e)).model?.worn?.[model] ? [model] : undefined;
  }

  /** The models of the parts U-7 wears that show on its body. */
  private wornModels(): readonly string[] {
    const { wearing } = this;
    wearing.length = 0;
    for (const part of PART_IDS) {
      const model = WORN_MODELS[part];
      if (model && wears(this.state, part)) wearing.push(model);
    }
    return wearing;
  }

  /** How far a machine crouching for its leap leans forward, easing in over its first moments of crouching. */
  private crouchLean(actor: Actor & { memory?: Record<string, number> }): number {
    if (!actor.memory) return 0;
    const { lean, seconds } = this.look.play.leapCrouch;
    const share = Math.min(1, crouchedFor(actor as Enemy) / seconds);
    return lean * share * (2 - share);
  }

  /** How high a leaping machine flies over the floor, on top of its leap clip, along an arc over its flight. */
  private leapLift(e: Enemy, alpha: number): number {
    const along = flightProgress(e, lerp(e.prevX, e.x, alpha), lerp(e.prevY, e.y, alpha));
    return this.look.play.leapArc * 4 * along * (1 - along);
  }

  private drawActor(
    actor: Actor & { dead?: boolean; deadFor?: number }, alpha: number, fade = 1, kind = actor.kind, wearing?: readonly string[],
    lift = 0, move?: Move,
  ): void {
    // A machine in a move with a clip of its own plays it through, never cut short by stepping round or walking.
    const committed = !actor.dead && move?.clip != null;
    let x = lerp(actor.prevX, actor.x, alpha);
    let y = lerp(actor.prevY, actor.y, alpha);
    const kick = this.kicks.offset(actor.id);
    x += kick.x;
    y += kick.y;
    // How fast it actually moved in the last step: wandering, backing away and chasing all differ.
    const speed = Math.hypot(actor.x - actor.prevX, actor.y - actor.prevY) / this.stepSeconds;
    const { hover } = this.look.actor(kind);
    // A flying machine that dies falls to the floor: drawn from then on as a figure of its own, still where it lies.
    const deadFor = actor.dead && hover ? (actor.deadFor ?? 0) : -1;
    const falling = deadFor >= 0;
    const fall = this.look.play.fall;
    const drawnAs = falling ? fallenLookOf(kind) : kind;
    const look = this.look.actor(drawnAs);
    const { light } = look;
    const turning = stepsRound(look, actor, committed, () => this.turnSteps.turning(actor.id, actor.facingX, actor.facingY, this.frameSeconds));
    const pose = turning
      ? { base: 'move', speed: look.turnPace! }
      : move?.pose && !actor.dead
        ? { base: move.pose, interrupt: true, busy: true, speed }
        : actorPose(look, actor.moving && !committed, Boolean(actor.dead), speed);
    const facing = this.twists.turned(actor.id, actor.facingX, actor.facingY);
    const { hero } = this.state;
    const turns = look.headTurn
      ? this.headTurns.turn(actor.id, look.headTurn, actor.dead ? null : headAngle(facing.x, facing.y, hero.x - x, hero.y - y), this.frameSeconds)
      : undefined;
    const id = falling ? fallenLookOf(String(actor.id)) : String(actor.id);
    this.renderer.setActor(
      id, drawnAs, x, y, facing.x, facing.y,
      {
        ...pose,
        interrupt: Boolean(pose.interrupt) || this.moveClips.cut(actor.id),
        lean: (pose.lean ?? 0) + this.tilts.of(actor.id) + (falling ? fallLean(fall, deadFor) : 0) + this.crouchLean(actor)
          + (move && !actor.dead ? moveLean(move, look.moveLeans) : 0),
        flash: this.brightFlashes.get(actor.id)?.glow ?? ((this.flashes.get(actor.id) ?? 0) > 0 ? HIT_GLOW : 0), fade,
        ...(falling ? { lift: fallLift(fall, (hover?.height ?? 0) - (look.hover?.height ?? 0), deadFor) } : lift > 0 ? { lift } : {}),
        ...(wearing ? { wearing } : {}),
        ...(turns ? { turns } : {}),
      },
    );
    if (light && fade > 0) this.renderer.glow(x, y, light.radius, light.colour, light.intensity * fade);
    if (move && !actor.dead) this.moveClips.follow(actor.id, move, look.moveClips);
  }
}

/** The look a machine is drawn with: its kind's own, whether or not it carries a part, so carriers look like any other. */
export const machineLook = (e: Enemy): string => e.kind;

/** A machine fallen as a wreck stays whole until its time is up, then fades over a second as it crumbles. */
const wreckOpacity = (e: Enemy): number => Math.min(1, Math.max(0, 1 + e.remainsFor - e.deadFor));
