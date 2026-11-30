import { lerp } from '../../../engine/core/math';
import type { GameLook } from './play-look';
import { actorPose } from './actor-pose';
import { PX } from '../art/pixel';
import type { SceneRenderer } from '../../../engine/render/scene-renderer';
import { questGoal, type QuestGoal } from '../rules/quest-goal';
import { currentLevel, type Actor, type GameState, type SimEvent } from '../rules/state';
import { inBounds, tileIndex } from '../../../engine/world/tile-map';
import type { ScreenFade } from '../../../engine/ui/fade';
import type { Project, WorldLabels } from '../../../engine/ui/world-labels';
import { GoalGuide } from '../../../engine/world/goal-guide';
import { GoalArrow } from '../effects/goal-arrow';
import { GroundCircles, type GroundCircleView } from '../effects/ground-circles';
import { GroundItems } from '../effects/ground-items';
import { SmokePuffs } from '../effects/smoke-puffs';

const HIT_FLASH_SECONDS = 0.12;
const HERO_FLASH_SECONDS = 0.15;
/** How much light a hit adds to an actor's colours while it flashes. */
const HIT_GLOW = 0.8;
/** A kill throws this many droplets at once, from this share of its height, if what was killed spatters. */
const GUSH_DROPLETS = 13;
const SPRAY_HEIGHT = 0.45;
/** Each chimney puffs this often. */
const SMOKE_SECONDS = 1.6;
/** Townspeople's names show within this many tiles of the hero. */
const NAME_RANGE = 5;
/** A quiet "!" marks everything the hero can tap within this many tiles: townspeople and unopened containers. */
const TAPPABLE_RANGE = 7;
/** How far over a prop's top its "!" floats, in tiles. */
const MARK_ABOVE = 0.6;
/**
 * The arrow to the next goal hides this close to it, in tiles: nearer for a doorway, which is the end of the way on,
 * than for someone to talk to or fight, who is plain to see by then.
 */
const GOAL_NEAR = { doorway: 1.5, actor: 4 };

/**
 * Draws the game state each frame and shows the rules' events in the world: actors and their animations, health
 * bars, lights, projectiles, markers, hit flashes, screen shake, explosions and moving between levels, with the game's
 * own things on the ground, warning circles, chimney smoke and guide arrow. Sounds, text and the HUD are left to
 * `main.ts`.
 */
export class WorldView {
  private readonly items: GroundItems;
  private readonly warnings: GroundCircles;
  private readonly smoke: SmokePuffs;
  /** The arrow pointing the way to the quest's next goal, if the look gives guidance. */
  private readonly arrow: GoalArrow | null;
  /** Seconds left of each actor's hit flash, by id. */
  private readonly flashes = new Map<number, number>();
  /** Enemies seen winding up an attack, so each wind-up starts its attack animation once. */
  private readonly windingUp = new Set<number>();
  private nextSmokeAt = 0;
  private stepSeconds = 1 / 60;
  private guideSeconds = 0;
  private readonly guide = new GoalGuide();
  private readonly aim = { x: 0, y: 0 };
  private readonly goalPoint = { x: 0, y: 0 };
  /** The goal as last worked out, kept until the quest or level changes; an actor goal follows the actor. */
  private goal: { quest: number; levelId: string; at: QuestGoal | null } | null = null;
  private readonly circles: GroundCircleView[] = [];
  private readonly guideColours: { arrow: string; name: string } | null;

  constructor(
    private readonly state: GameState,
    private readonly renderer: SceneRenderer,
    private readonly look: GameLook,
    private readonly labels: WorldLabels,
    private readonly fade: ScreenFade,
    private readonly project: Project,
  ) {
    const { guide, items, warningCircle, smoke } = look.play;
    this.guideColours = guide ? { arrow: cssColour(guide.arrow.colour), name: cssColour(guide.name) } : null;
    this.items = new GroundItems(renderer, items);
    this.arrow = guide ? new GoalArrow(renderer, guide.arrow, renderer.elevation) : null;
    this.warnings = new GroundCircles(renderer, warningCircle);
    this.smoke = new SmokePuffs(renderer, smoke);
    renderer.animate({
      update: (_seconds, frameSeconds) => this.smoke.update(frameSeconds),
      setAllVisible: (visible) => {
        this.items.setAllVisible(visible);
        this.arrow?.setVisible(visible);
        this.warnings.setAllVisible(visible);
        this.smoke.setAllVisible(visible);
      },
    });
  }

  /** Body size of an actor kind relative to an ordinary one. */
  scaleOf(kind: string): number {
    return this.look.actor(kind).scale ?? 1;
  }

  /** Shows the current level from scratch, for the start and after moving between levels. */
  showCurrentLevel(): void {
    const { renderer, state } = this;
    renderer.showLevel(currentLevel(state).level);
    renderer.clearActors();
    renderer.effects.clearDecals();
    const walls = this.blocksSight();
    renderer.spatter.clear((tx, ty) => !walls(tx, ty));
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
        case 'TransitionStarted':
          this.fade.toBlack();
          break;
        case 'EnteredLevel':
          this.showCurrentLevel();
          this.fade.fromBlack();
          break;
        case 'Swung':
          if (e.actorId === state.hero.id) renderer.playActor(String(e.actorId), 'attack', state.rules.hero.melee.swingSeconds * 1.6);
          break;
        case 'SkillUsed':
          renderer.playActor(String(state.hero.id), 'cast', 0.45);
          break;
        case 'EnemyDamaged':
          renderer.playActor(String(e.enemyId), 'hit', undefined, { yields: true });
          this.flashes.set(e.enemyId, HIT_FLASH_SECONDS);
          renderer.shake(e.crit ? 0.18 : 0.08);
          break;
        case 'HeroHurt':
          renderer.playActor(String(state.hero.id), 'hit', undefined, { yields: true });
          this.flashes.set(state.hero.id, HERO_FLASH_SECONDS);
          renderer.shake(0.25);
          break;
        case 'EnemyKilled': {
          const { remains, spatter, height, radius } = look.actor(e.kind);
          if (remains) renderer.effects.decal(e.x, e.y, remains.radius, remains.colour, remains.opacity, 40);
          if (spatter) {
            renderer.spatter.spray(e.x, e.y, height * SPRAY_HEIGHT, 1, 0, spatter.colour, GUSH_DROPLETS, Math.PI);
            renderer.spatter.puddle(e.x, e.y, radius * 2.2, spatter.colour);
          }
          break;
        }
        case 'Exploded':
          if (play.explosion.scorch !== undefined) renderer.effects.decal(e.x, e.y, 0.8, play.explosion.scorch, 0.7, 12);
          renderer.shake(0.22);
          renderer.effects.flash(e.x, e.y, e.radius, play.explosion.flash, 0.35);
          break;
        case 'SlamWarned':
          renderer.playActor(String(e.enemyId), 'cast', 1.0);
          break;
        case 'SlamLanded':
          if (play.slam.scorch !== undefined) renderer.effects.decal(e.x, e.y, e.radius, play.slam.scorch, 0.7, 8);
          renderer.effects.flash(e.x, e.y, e.radius, play.slam.flash, 0.5);
          renderer.shake(0.45);
          break;
      }
    }
  }

  /**
   * Places everything for a frame, `alpha` of the way from the previous step's state to the latest. `stepSeconds` is
   * the length of a rules step, to tell how fast each actor moved in the last one.
   */
  draw(alpha: number, frameSeconds: number, stepSeconds: number): void {
    const { renderer, state, labels, look } = this;
    this.puffChimneys();
    this.animateWindUps();
    for (const [id, left] of this.flashes) {
      if (left - frameSeconds <= 0) this.flashes.delete(id);
      else this.flashes.set(id, left - frameSeconds);
    }
    const ls = currentLevel(state);
    this.stepSeconds = stepSeconds;
    this.drawActor(state.hero, alpha);
    for (const n of ls.npcs) this.drawActor(n, alpha);
    labels.beginBars();
    for (const e of ls.enemies) {
      this.drawActor(e, alpha, e.dead ? Math.max(0, 1 - e.deadFor) : 1);
      const scale = this.scaleOf(e.kind);
      if (!e.dead && !state.rules.enemies[e.kind]?.boss && (e.hp < e.maxHp || e.id === state.hero.targetId)) {
        const x = lerp(e.prevX, e.x, alpha);
        const y = lerp(e.prevY, e.y, alpha);
        labels.bar(this.project, x, y, (44 * scale + 6) * PX, e.hp / e.maxHp, 28 * Math.max(1, scale * 0.8) * renderer.zoom);
      }
    }
    labels.endBars();
    for (const p of state.projectiles) {
      if (p.kind === 'skill') renderer.glow(lerp(p.prevX, p.x, alpha), lerp(p.prevY, p.y, alpha), 2.6, look.play.skillLight, 0.9);
    }
    for (const t of state.telegraphs) renderer.glow(t.x, t.y, t.radius + 0.6, look.play.telegraphLight, 0.6);
    for (const e of ls.enemies) {
      if (!e.dead && state.rules.enemies[e.kind]?.boss) {
        renderer.glow(lerp(e.prevX, e.x, alpha), lerp(e.prevY, e.y, alpha), 2.2, look.play.bossLight, 0.6);
      }
    }
    renderer.effects.showProjectiles(state.projectiles, alpha);
    this.warnings.show(this.warningCircles());
    this.items.show(ls.items, performance.now() / 1000);
    this.showGuide(alpha, frameSeconds);
  }

  /**
   * Guidance to the quest's next goal: the arrow by the hero along the way there, and a bright, bobbing "!" over the
   * townsperson it names. A quieter "!" over everything else nearby the hero can tap, and the names of townspeople
   * nearby.
   */
  private showGuide(alpha: number, frameSeconds: number): void {
    const { state, labels, look, guideColours: colours, arrow } = this;
    if (!colours || !arrow) return;
    this.guideSeconds += frameSeconds;
    const ls = currentLevel(state);
    const hx = lerp(state.hero.prevX, state.hero.x, alpha);
    const hy = lerp(state.hero.prevY, state.hero.y, alpha);
    const goal = this.currentGoal();
    let goalX = goal?.x ?? 0;
    let goalY = goal?.y ?? 0;

    labels.beginTags();
    const bob = Math.sin(this.guideSeconds * 4) * 0.06;
    const mark = (x: number, y: number, height: number, isGoal: boolean) => {
      if (isGoal) labels.tag(this.project, x, y, height + bob, '!', colours.arrow, 24);
      else if (Math.hypot(x - hx, y - hy) < TAPPABLE_RANGE) labels.tag(this.project, x, y, height, '!', colours.name, 20);
    };
    for (const n of ls.npcs) {
      const x = lerp(n.prevX, n.x, alpha);
      const y = lerp(n.prevY, n.y, alpha);
      const height = look.actor(n.kind).height * this.scaleOf(n.kind);
      if (n.id === goal?.actorId) {
        goalX = x;
        goalY = y;
      }
      mark(x, y, height + 0.8, n.id === goal?.actorId);
      if (Math.hypot(x - hx, y - hy) < NAME_RANGE) labels.tag(this.project, x, y, height + 0.3, n.name, colours.name, 13);
    }
    const propTop = (tx: number, ty: number) => (look.prop(ls.level.map.prop[tileIndex(ls.level.map, tx, ty)]!, state.levelId)?.height ?? 0.5) + MARK_ABOVE;
    for (const c of ls.containers) if (!c.opened) mark(c.tx + 0.5, c.ty + 0.5, propTop(c.tx, c.ty), false);
    labels.endTags();
    const enemy = goal?.actorId === undefined ? undefined : ls.enemies.find((e) => e.id === goal.actorId);
    if (enemy) {
      goalX = lerp(enemy.prevX, enemy.x, alpha);
      goalY = lerp(enemy.prevY, enemy.y, alpha);
    }

    const near = goal?.actorId === undefined ? GOAL_NEAR.doorway : GOAL_NEAR.actor;
    if (!goal || state.hero.dead || state.transition || Math.hypot(goalX - hx, goalY - hy) < near) {
      arrow.hide();
      return;
    }
    this.goalPoint.x = goalX;
    this.goalPoint.y = goalY;
    const aim = this.guide.aim(ls.level.map, hx, hy, this.goalPoint, this.aim);
    const height = look.actor(state.hero.kind).height * this.scaleOf(state.hero.kind);
    arrow.show(hx, hy, height, aim.x - hx, aim.y - hy, this.guideSeconds, frameSeconds);
  }

  /** What blocks the hero's sight on the current level: its walls, or anything solid on a level without walls drawn. */
  private blocksSight(): (tx: number, ty: number) => boolean {
    const { map } = currentLevel(this.state).level;
    const walls = this.look.walls?.(this.state.levelId);
    const kinds = walls ? new Set([...walls.props, ...(walls.partitions ?? [])]) : null;
    return (tx, ty) => {
      if (!inBounds(map, tx, ty)) return true;
      const i = tileIndex(map, tx, ty);
      return map.solid[i] === 1 && (!kinds || kinds.has(map.prop[i]!));
    };
  }

  private currentGoal(): QuestGoal | null {
    const { state } = this;
    const fallen = this.goal?.at?.actorId !== undefined &&
      currentLevel(state).enemies.some((e) => e.id === this.goal!.at!.actorId && e.dead);
    if (!this.goal || this.goal.quest !== state.quest || this.goal.levelId !== state.levelId || fallen) {
      this.goal = { quest: state.quest, levelId: state.levelId, at: questGoal(state) };
    }
    return this.goal.at;
  }

  private drawActor(actor: Actor & { dead?: boolean }, alpha: number, fade = 1): void {
    const x = lerp(actor.prevX, actor.x, alpha);
    const y = lerp(actor.prevY, actor.y, alpha);
    // How fast it actually moved in the last step: wandering, backing away and chasing all differ.
    const speed = Math.hypot(actor.x - actor.prevX, actor.y - actor.prevY) / this.stepSeconds;
    const look = this.look.actor(actor.kind);
    this.renderer.setActor(
      String(actor.id), actor.kind, x, y, actor.facingX, actor.facingY,
      {
        ...actorPose(look, actor.moving, Boolean(actor.dead), speed),
        flash: (this.flashes.get(actor.id) ?? 0) > 0 ? HIT_GLOW : 0, fade,
      },
    );
    const { light } = look;
    if (light && fade > 0) this.renderer.glow(x, y, light.radius, light.colour, light.intensity * fade);
  }

  /** The warning circles of attacks about to land, darkening as the moment they land gets closer. */
  private warningCircles(): readonly GroundCircleView[] {
    const { telegraphs } = this.state;
    const circles = this.circles;
    while (circles.length < telegraphs.length) circles.push({ x: 0, y: 0, radius: 0, opacity: 0 });
    circles.length = telegraphs.length;
    for (let i = 0; i < telegraphs.length; i++) {
      const t = telegraphs[i]!;
      const c = circles[i]!;
      c.x = t.x;
      c.y = t.y;
      c.radius = t.radius;
      c.opacity = 0.15 + 0.4 * Math.min(1, t.elapsed / t.delay);
    }
    return circles;
  }

  /** Starts an enemy's attack animation as its wind-up begins, timed so the blow lands as the attack does. */
  private animateWindUps(): void {
    const { state } = this;
    for (const e of currentLevel(state).enemies) {
      if (e.windUp >= 0 && !this.windingUp.has(e.id)) {
        this.windingUp.add(e.id);
        this.renderer.playActor(String(e.id), 'attack', (state.rules.enemies[e.kind]?.windUp ?? 0.4) * 1.8);
      } else if (e.windUp < 0) this.windingUp.delete(e.id);
    }
  }

  /** Smoke drifts from each chimney. */
  private puffChimneys(): void {
    const { state } = this;
    if (state.time < this.nextSmokeAt) return;
    this.nextSmokeAt = state.time + SMOKE_SECONDS;
    for (const s of currentLevel(state).level.structures) {
      if (!s.chimney) continue;
      const look = this.look.structure(s.kind);
      const height = look.wallHeight + look.roofHeight + 22 * PX;
      const vx = (0.05 + Math.random() * 0.2) * 0.7;
      const vy = -(0.05 + Math.random() * 0.2) * 0.7;
      this.smoke.puff(s.chimney.tx + 0.5, s.chimney.ty + 0.5, height, vx, vy, (10 + Math.random() * 8) * PX, 3.5);
    }
  }
}

function cssColour(colour: number): string {
  return `#${colour.toString(16).padStart(6, '0')}`;
}
