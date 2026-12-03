import { lerp } from '../../../engine/core/math';
import type { GameLook } from './play-look';
import { actorPose } from './actor-pose';
import { PX } from '../art/pixel';
import type { ModelLibrary } from '../../../engine/render/models';
import type { SceneRenderer } from '../../../engine/render/scene-renderer';
import { questGoal, type QuestGoal } from '../rules/quest-goal';
import { currentLevel, type Actor, type GameState, type SimEvent } from '../rules/state';
import { meleeOf } from '../rules/weapons';
import { inBounds, tileIndex } from '../../../engine/world/tile-map';
import type { ScreenFade } from '../../../engine/ui/fade';
import type { Project, WorldLabels } from '../../../engine/ui/world-labels';
import { GoalGuide } from '../../../engine/world/goal-guide';
import { EnergyDomes } from '../effects/energy-domes';
import { Flames, flameSpots } from '../effects/flames';
import { GoalArrow } from '../effects/goal-arrow';
import { GroundItems } from '../effects/ground-items';
import { Lightning } from '../effects/lightning';
import { drawBeacons } from './alarm-beacons';
import { slotsOf, SLOTS } from '../extensions/slots';
import { doorSigns } from './door-signs';
import { isBigMachine } from '../content/enemies';
import { hitShare, type HitPunch } from './hit-punch';
import { Recoils } from './recoils';

const HIT_FLASH_SECONDS = 0.12;
const HERO_FLASH_SECONDS = 0.15;
/** How much light a hit adds to an actor's colours while it flashes. */
const HIT_GLOW = 0.8;
/** Lightning: where a burst's arcs start and where they reach an enemy, in tiles above the ground. */
const BURST_HEIGHT = 0.6;
const BODY_HEIGHT = 0.5;
/** How many main bolts a burst grows, at least and at most, and how many levels of branches they sprout. */
const BURST_BOLTS = [3, 5] as const;
const BRANCH_DEPTH = 2;
/** How long a burst's dome of energy lasts. */
const DOME_SECONDS = 0.6;
/** Sparks spitting out along the ground from a burst's dome. */
const DOME_SPARKS = [2, 4] as const;
/** Skill projectiles fly at this height, and throw off an arc on about this share of frames. */
const PROJECTILE_HEIGHT = 0.52;
const CRACKLE_CHANCE = 0.75;
/** The light a weapon's shot carries as it flies. */
const SHOT_LIGHT = { radius: 1.4, intensity: 0.8 };
/** How long an actor's jolt from its own weapon takes to spring back. */
const KICK_SECONDS = 0.08;
/** A kill throws this many droplets at once, from this share of its height, if what was killed spatters. */
const GUSH_DROPLETS = 13;
const SPRAY_HEIGHT = 0.45;
/** Townspeople's names show within this many tiles of the hero. */
const NAME_RANGE = 5;
/** Over a weapon lying on the ground: its "!" and its name, in tiles above the ground. */
const WEAPON_MARK_HEIGHT = 0.9;
const WEAPON_NAME_HEIGHT = 0.45;
/** A quiet "!" marks everything the hero can tap within this many tiles: townspeople, unopened containers, things to read. */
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
 * own lightning, domes of energy, fires on props, alarm beacons, things on the ground, signs over doors and guide
 * arrow. Sounds, text and the HUD are left to `main.ts`. With a `punch`, hits land harder (`hit-punch.ts`), except the
 * game's freeze, which `main.ts` asks of the engine.
 */
export class WorldView {
  /** Lightning strokes, for anything of the game's that crackles. */
  readonly lightning: Lightning;
  /** Domes of energy, for bursts. */
  readonly domes: EnergyDomes;
  /** The fires on the shown level's props. */
  private flames: Flames | null = null;
  private readonly items: GroundItems;
  /** The arrow pointing the way to the quest's next goal, if the look gives guidance. */
  private readonly arrow: GoalArrow | null;
  /** Seconds left of each actor's hit flash, by id. */
  private readonly flashes = new Map<number, number>();
  /** Enemies seen winding up an attack, so each wind-up starts its attack animation once. */
  private readonly windingUp = new Set<number>();
  private stepSeconds = 1 / 60;
  private guideSeconds = 0;
  private readonly guide = new GoalGuide();
  private readonly aim = { x: 0, y: 0 };
  private readonly goalPoint = { x: 0, y: 0 };
  /** The goal as last worked out, kept until the quest or level changes; an actor goal follows the actor. */
  private goal: { quest: number; levelId: string; at: QuestGoal | null } | null = null;
  private readonly guideColours: { arrow: string; name: string } | null;
  /** The parts the hero wears this frame, by id, kept to save making a list each frame. */
  private readonly heroWears: string[] = [];
  /** Machines thrown back by a hit, with a `punch`. */
  private readonly recoils: Recoils | null;
  /** Actors jolted back by their own weapon, such as U-7 firing. */
  private readonly kicks = new Recoils(KICK_SECONDS);

  constructor(
    private readonly state: GameState,
    private readonly renderer: SceneRenderer,
    private readonly look: GameLook,
    private readonly labels: WorldLabels,
    private readonly fade: ScreenFade,
    private readonly project: Project,
    private readonly models: ModelLibrary,
    private readonly alarmSounding: (state: GameState) => boolean,
    private readonly punch: HitPunch | null = null,
  ) {
    this.recoils = punch ? new Recoils(punch.recoil.seconds) : null;
    const { guide, items } = look.play;
    this.guideColours = guide ? { arrow: cssColour(guide.arrow.colour), name: cssColour(guide.name) } : null;
    this.lightning = new Lightning(renderer);
    this.domes = new EnergyDomes(renderer);
    this.items = new GroundItems(renderer, items);
    this.arrow = guide ? new GoalArrow(renderer, guide.arrow, renderer.elevation) : null;
    renderer.animate({
      update: (seconds, frameSeconds) => this.animate(seconds, frameSeconds),
      setAllVisible: (visible) => {
        this.domes.setAllVisible(visible);
        this.items.setAllVisible(visible);
        this.arrow?.setVisible(visible);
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
    const { level } = currentLevel(state);
    renderer.showLevel(level);
    // Flames give their own light, so they stay out of the light map.
    this.flames = new Flames(flameSpots(level, this.look));
    renderer.addToLevel(this.flames.group);
    // Signs give their own light too; a kit's buildings, and their signs, are drawn once its models are in.
    renderer.addToLevel(doorSigns(level, (kind) => this.look.structure(kind), (kit) => this.models.get(kit.wall[0]!) !== undefined));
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
          this.fade.fadeOut();
          break;
        case 'EnteredLevel':
          this.showCurrentLevel();
          this.fade.fadeIn();
          break;
        case 'Swung':
          if (e.actorId === state.hero.id) renderer.playActor(String(e.actorId), 'attack', meleeOf(state).swingSeconds * 1.6);
          break;
        case 'SkillUsed':
          renderer.playActor(String(state.hero.id), 'cast', 0.45);
          break;
        case 'EnemyDamaged':
          if (this.punch) this.punchHit(e, this.punch);
          else {
            renderer.playActor(String(e.enemyId), 'hit', undefined, { yields: true });
            this.flashes.set(e.enemyId, HIT_FLASH_SECONDS);
          }
          renderer.shake(e.crit ? 0.18 : 0.08);
          break;
        case 'HeroHurt':
          renderer.playActor(String(state.hero.id), 'hit', undefined, { yields: true });
          this.flashes.set(state.hero.id, HERO_FLASH_SECONDS);
          renderer.shake(0.25);
          break;
        case 'EnemyKilled': {
          if (this.punch) renderer.shake(isBigMachine(e.kind) ? this.punch.shake.bigFall : this.punch.shake.fall);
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
          if (play.lightning === undefined) renderer.effects.flash(e.x, e.y, e.radius, play.explosion.flash, 0.35);
          else {
            this.domes.show(e.x, e.y, e.radius, play.lightning, DOME_SECONDS);
            this.lightningBurst(e.x, e.y, e.radius, events, play.lightning);
          }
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
    this.animateWindUps();
    for (const [id, left] of this.flashes) {
      if (left - frameSeconds <= 0) this.flashes.delete(id);
      else this.flashes.set(id, left - frameSeconds);
    }
    this.recoils?.advance(frameSeconds);
    this.kicks.advance(frameSeconds);
    const ls = currentLevel(state);
    this.stepSeconds = stepSeconds;
    this.drawActor(state.hero, alpha);
    for (const n of ls.npcs) this.drawActor(n, alpha);
    labels.beginBars();
    for (const e of ls.enemies) {
      this.drawActor(e, alpha, e.dead ? Math.max(0, 1 - Math.max(0, e.deadFor - e.remainsFor)) : 1);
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
      if (p.kind === 'weapon' || p.kind === 'blast') renderer.glow(lerp(p.prevX, p.x, alpha), lerp(p.prevY, p.y, alpha), SHOT_LIGHT.radius, look.play.skillLight, SHOT_LIGHT.intensity);
    }
    for (const e of ls.enemies) {
      if (!e.dead && state.rules.enemies[e.kind]?.boss) {
        renderer.glow(lerp(e.prevX, e.x, alpha), lerp(e.prevY, e.y, alpha), 2.2, look.play.bossLight, 0.6);
      }
    }
    if (look.play.lightning !== undefined) this.crackleProjectiles(alpha, look.play.lightning);
    renderer.effects.showProjectiles(state.projectiles, alpha);
    this.items.show(ls.items, performance.now() / 1000);
    this.showGuide(alpha, frameSeconds);
  }

  /**
   * Moves the game's own effects on to the frame drawn at `seconds` on the render clock, and lights the floor's alarm
   * beacons while its alarm sounds.
   */
  private animate(seconds: number, frameSeconds: number): void {
    this.lightning.update(frameSeconds);
    this.domes.update(frameSeconds);
    this.flames?.update(seconds, frameSeconds);
    const { beacons } = currentLevel(this.state).level;
    if (beacons && this.alarmSounding(this.state)) drawBeacons(this.renderer, beacons, (name) => this.look.lightColour(name), seconds);
  }

  /**
   * Guidance to the quest's next goal: the arrow by the hero along the way there, and a bright, bobbing "!" over the
   * townsperson, container or thing to use it names. A quieter "!" over everything else nearby the hero can tap, and the
   * names of townspeople nearby.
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
    const isGoalTile = (tx: number, ty: number) => goal?.actorId === undefined && goal?.x === tx + 0.5 && goal?.y === ty + 0.5;
    const propTop = (tx: number, ty: number) => (look.prop(ls.level.map.prop[tileIndex(ls.level.map, tx, ty)]!, state.levelId)?.height ?? 0.5) + MARK_ABOVE;
    for (const c of ls.containers) if (!c.opened) mark(c.tx + 0.5, c.ty + 0.5, propTop(c.tx, c.ty), isGoalTile(c.tx, c.ty));
    for (const r of ls.readables) mark(r.tx + 0.5, r.ty + 0.5, propTop(r.tx, r.ty), isGoalTile(r.tx, r.ty));
    for (const item of ls.items) {
      if (item.kind !== 'weapon') continue;
      mark(item.x, item.y, WEAPON_MARK_HEIGHT, goal?.actorId === undefined && goal?.x === item.x && goal?.y === item.y);
      labels.tag(this.project, item.x, item.y, WEAPON_NAME_HEIGHT, look.play.weaponName?.(item.weapon!) ?? item.weapon!, colours.name, 13);
    }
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

  /** Jolts the actor `id` `tiles` along (dx, dy) for the look, springing back at once, such as U-7 as it fires. */
  kick(id: number, dx: number, dy: number, tiles: number): void {
    this.kicks.throw(id, dx, dy, tiles);
  }

  /**
   * A hit landing with the impact of `punch`: the machine flinches at once, unless it's winding up an attack, which the
   * flinch would break off, lights up and is thrown back from U-7 as far as the hit was heavy.
   */
  private punchHit(e: Extract<SimEvent, { type: 'EnemyDamaged' }>, punch: HitPunch): void {
    const { hero } = this.state;
    const { recoil } = punch;
    this.renderer.playActor(String(e.enemyId), 'hit', punch.flinchSeconds, { yields: this.windingUp.has(e.enemyId) });
    this.flashes.set(e.enemyId, punch.flash.seconds);
    const tiles = Math.min(recoil.most, Math.max(recoil.least, hitShare(this.state, e.enemyId, e.amount) * recoil.perShare));
    this.recoils?.throw(e.enemyId, e.x - hero.x, e.y - hero.y, tiles);
  }

  private drawActor(actor: Actor & { dead?: boolean }, alpha: number, fade = 1): void {
    let x = lerp(actor.prevX, actor.x, alpha);
    let y = lerp(actor.prevY, actor.y, alpha);
    if (this.recoils) {
      const off = this.recoils.offset(actor.id);
      x += off.x;
      y += off.y;
    }
    const kick = this.kicks.offset(actor.id);
    x += kick.x;
    y += kick.y;
    // How fast it actually moved in the last step: wandering, backing away and chasing all differ.
    const speed = Math.hypot(actor.x - actor.prevX, actor.y - actor.prevY) / this.stepSeconds;
    const look = this.look.actor(actor.kind);
    const { light } = look;
    const hero = actor === this.state.hero;
    const channelling = hero && this.state.hero.engagedId !== null;
    const holding = hero ? this.state.hero.weapon : null;
    this.renderer.setActor(
      String(actor.id), actor.kind, x, y, actor.facingX, actor.facingY,
      {
        ...actorPose(look, holding, actor.moving, Boolean(actor.dead), speed, channelling),
        flash: (this.flashes.get(actor.id) ?? 0) > 0 ? (hero || !this.punch ? HIT_GLOW : this.punch.flash.glow) : 0, fade, holding,
        ...(hero ? { wearing: this.partsWorn() } : {}),
      },
    );
    if (light && fade > 0) this.renderer.glow(x, y, light.radius, light.colour, light.intensity * fade);
  }

  /** The parts the hero wears in its slots, if it wears any; its arm's weapon is drawn as what it holds. */
  private partsWorn(): readonly string[] {
    const { heroWears } = this;
    heroWears.length = 0;
    const slots = slotsOf(this.state);
    for (const slot of SLOTS) {
      const part = slots?.worn[slot];
      if (part !== undefined) heroWears.push(part);
    }
    return heroWears;
  }

  /**
   * Lightning from a burst: strikes on every enemy it hurt, sometimes flickering back; arcs jumping between enemies
   * hit together; a few branching bolts reaching through its dome; and sparks spitting out along the ground. Timings
   * and shapes are random, so no two bursts look alike.
   */
  private lightningBurst(x: number, y: number, radius: number, events: SimEvent[], colour: number): void {
    const { lightning } = this;
    const hits: Array<{ x: number; y: number; h: number }> = [];
    for (const hit of events) {
      if (hit.type !== 'EnemyDamaged' || Math.hypot(hit.x - x, hit.y - y) > radius + 1.5) continue;
      const kind = currentLevel(this.state).enemies.find((en) => en.id === hit.enemyId)?.kind ?? '';
      hits.push({ x: hit.x, y: hit.y, h: BODY_HEIGHT * this.scaleOf(kind) });
    }
    for (const hit of hits) {
      const strikes = 1 + Math.floor(Math.random() * 2);
      for (let k = 0; k < strikes; k++) {
        lightning.strike(x, y, BURST_HEIGHT, hit.x, hit.y, hit.h, colour, 0.12 + Math.random() * 0.12, k * (0.06 + Math.random() * 0.08));
      }
    }
    for (let k = 1; k < hits.length; k++) {
      const a = hits[k - 1]!;
      const b = hits[k]!;
      if (Math.random() < 0.4) lightning.strike(a.x, a.y, a.h, b.x, b.y, b.h, colour, 0.15 + Math.random() * 0.1, 0.05 + Math.random() * 0.15);
    }
    const bolts = BURST_BOLTS[0] + Math.floor(Math.random() * (BURST_BOLTS[1] - BURST_BOLTS[0] + 1));
    for (let k = 0; k < bolts; k++) {
      // Up and out from the middle of the burst, at any angle around it.
      const around = Math.random() * Math.PI * 2;
      const up = 0.15 + Math.random() * 0.9;
      const dome = { x, y, h: BURST_HEIGHT, radius };
      this.branch(dome, x, y, BURST_HEIGHT, Math.cos(around) * Math.cos(up), Math.sin(around) * Math.cos(up), Math.sin(up),
        radius * (0.55 + Math.random() * 0.35), 1, 0, Math.random() * 0.12, colour);
    }
    const sparks = DOME_SPARKS[0] + Math.floor(Math.random() * (DOME_SPARKS[1] - DOME_SPARKS[0] + 1));
    for (let k = 0; k < sparks; k++) {
      const around = Math.random() * Math.PI * 2;
      const from = radius * 0.9;
      const to = radius * (1.2 + Math.random() * 0.4);
      const h = 0.05 + Math.random() * 0.25;
      lightning.strike(x + Math.cos(around) * from, y + Math.sin(around) * from, h, x + Math.cos(around) * to, y + Math.sin(around) * to, h * 0.5,
        colour, 0.08 + Math.random() * 0.08, Math.random() * DOME_SECONDS * 0.6, 0.5);
    }
  }

  /**
   * One stroke of branching lightning, heading along (dx, dy, dh) from a point, kept inside the burst's dome and above
   * the ground. Strokes sprout thinner, shorter branches partway along, like real lightning.
   */
  private branch(
    dome: { x: number; y: number; h: number; radius: number },
    x: number, y: number, h: number, dx: number, dy: number, dh: number,
    length: number, width: number, depth: number, delay: number, colour: number,
  ): void {
    let ex = x + dx * length;
    let ey = y + dy * length;
    let eh = Math.max(0.05, h + dh * length);
    const reach = Math.hypot(ex - dome.x, ey - dome.y, eh - dome.h);
    if (reach > dome.radius * 0.95) {
      const pull = (dome.radius * 0.95) / reach;
      ex = dome.x + (ex - dome.x) * pull;
      ey = dome.y + (ey - dome.y) * pull;
      eh = Math.max(0.05, dome.h + (eh - dome.h) * pull);
    }
    const life = 0.18 + Math.random() * 0.16;
    this.lightning.strike(x, y, h, ex, ey, eh, colour, life, delay, width);
    if (depth >= BRANCH_DEPTH) return;
    const children = depth === 0 ? 1 + Math.floor(Math.random() * 2) : Math.random() < 0.5 ? 1 : 0;
    for (let k = 0; k < children; k++) {
      const t = 0.3 + Math.random() * 0.55;
      // Off at an angle from the parent, then renormalised.
      let cx = dx + (Math.random() - 0.5) * 1.6;
      let cy = dy + (Math.random() - 0.5) * 1.6;
      let ch = dh + (Math.random() - 0.3) * 0.8;
      const n = Math.hypot(cx, cy, ch) || 1;
      cx /= n;
      cy /= n;
      ch /= n;
      this.branch(dome, x + (ex - x) * t, y + (ey - y) * t, h + (eh - h) * t, cx, cy, ch,
        length * (0.4 + Math.random() * 0.25), width * 0.6, depth + 1, delay + t * 0.04, colour);
    }
  }

  /** Skill projectiles crackle with short arcs of every length as they fly. */
  private crackleProjectiles(alpha: number, colour: number): void {
    for (const p of this.state.projectiles) {
      if (p.kind !== 'skill') continue;
      const x = lerp(p.prevX, p.x, alpha);
      const y = lerp(p.prevY, p.y, alpha);
      for (let k = 0; k < 2; k++) {
        if (Math.random() > CRACKLE_CHANCE) continue;
        const angle = Math.random() * Math.PI * 2;
        const reach = 0.25 + Math.random() * 0.6;
        this.lightning.strike(
          x, y, PROJECTILE_HEIGHT, x + Math.cos(angle) * reach, y + Math.sin(angle) * reach,
          PROJECTILE_HEIGHT + (Math.random() - 0.5) * 0.6, colour, 0.05 + Math.random() * 0.07,
        );
      }
    }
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
}

function cssColour(colour: number): string {
  return `#${colour.toString(16).padStart(6, '0')}`;
}
