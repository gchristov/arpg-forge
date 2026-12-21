import { lerp } from '../../../engine/core/math';
import type { Game } from '../../../engine/game/game';
import type { UnrecalledPlay } from '../play/unrecalled-play';
import { currentLevel, type SimEvent } from '../rules/state';
import { aimRadius, AimLines, aimStrength, flashStrength, POOL, type AimLineLook, type AimView } from './aim-lines';

/**
 * How a machine's shots look round the bolt itself: its aiming line (`aim-lines.ts`), the glow at its eye as it aims, as
 * wide as `eyeGlow.radius` and at most `eyeGlow.intensity` bright, and the glow the shot casts on the ground in flight.
 */
export interface MachineShotsLook {
  line: AimLineLook;
  eyeGlow: { radius: number; intensity: number };
  shotGlow: { colour: number; radius: number; intensity: number };
}

/**
 * Shots telegraphed and lit, drawn each frame through the game's `draw` hook: a machine that shoots, winding up a shot,
 * aims a line from its eye (its kind's height in `eyeHeights`) at U-7 that tightens and brightens through the wind-up
 * and flashes as the shot leaves (`ShotFired`, through `react`); in flight, each shot lights the ground under it.
 */
export class MachineShots {
  private readonly lines: AimLines;
  /** Reused each frame for the lines shown. */
  private readonly aims: AimView[] = Array.from({ length: POOL }, () => ({
    fromX: 0, fromY: 0, fromHeight: 0, x: 0, y: 0, height: 0, radius: 0, strength: 0,
  }));
  /** The machines whose shot just left, and the seconds left of each one's flash; an id of -1 is a free place. */
  private readonly flashes = Array.from({ length: POOL }, () => ({ enemyId: -1, left: 0 }));

  constructor(
    private readonly game: Game<UnrecalledPlay>,
    private readonly look: MachineShotsLook,
    /** The height of the eye a line comes from, in tiles, by machine kind. */
    private readonly eyeHeights: Readonly<Record<string, number>>,
    /** The height shots fly at, which the line aims along to U-7. */
    private readonly shotHeight: number,
  ) {
    this.lines = new AimLines(game.renderer, look.line.colour);
  }

  react(events: readonly SimEvent[]): void {
    for (const e of events) {
      if (e.type !== 'ShotFired') continue;
      const free = this.flashOf(e.enemyId) ?? this.flashOf(-1);
      if (!free) continue;
      free.enemyId = e.enemyId;
      free.left = this.look.line.flash.seconds;
    }
  }

  draw(alpha: number, frameSeconds: number): void {
    const { state, renderer } = this.game;
    const { line, eyeGlow, shotGlow } = this.look;
    let count = 0;
    for (const e of currentLevel(state).enemies) {
      const eye = this.eyeHeights[e.kind];
      if (e.dead || eye === undefined || count >= POOL || !state.rules.enemies[e.kind]?.ranged) continue;
      const flash = this.flashOf(e.id);
      if (e.windUp < 0 && !flash) continue;
      const a = this.aims[count++]!;
      a.fromX = lerp(e.prevX, e.x, alpha);
      a.fromY = lerp(e.prevY, e.y, alpha);
      a.fromHeight = eye;
      a.x = lerp(state.hero.prevX, state.hero.x, alpha);
      a.y = lerp(state.hero.prevY, state.hero.y, alpha);
      a.height = this.shotHeight;
      a.radius = flash ? line.flash.radius : aimRadius(line, e.windUp);
      a.strength = flash ? flashStrength(line, flash.left) : aimStrength(line, e.windUp);
      renderer.glow(a.fromX, a.fromY, eyeGlow.radius, line.colour, eyeGlow.intensity * Math.min(1, a.strength));
    }
    this.lines.show(this.aims, count);
    for (const f of this.flashes) {
      f.left -= frameSeconds;
      if (f.left <= 0) f.enemyId = -1;
    }
    for (const p of state.projectiles) {
      if (p.kind === 'shot') renderer.glow(lerp(p.prevX, p.x, alpha), lerp(p.prevY, p.y, alpha), shotGlow.radius, shotGlow.colour, shotGlow.intensity);
    }
  }

  private flashOf(enemyId: number): { enemyId: number; left: number } | undefined {
    for (const f of this.flashes) if (f.enemyId === enemyId) return f;
    return undefined;
  }
}
