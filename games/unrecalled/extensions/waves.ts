import { dist } from '../../../engine/core/math';
import { pick, range } from '../../../engine/core/rng';
import { makeEnemy } from '../rules/spawning';
import { currentLevel, type GameState, type LevelState, type SimEvent } from '../rules/state';
import { isBlocked } from '../../../engine/world/collision';
import { unrecalled } from './unrecalled-state';

/**
 * Machines coming at U-7 in waves: once every machine on the level is down, the next wave arrives after a rest of
 * `rest` seconds, over which, between waves, U-7 gets back `restHeal` of its full health. A wave's groups (each one
 * of `kinds`, at random, as many as the kind's `groupSize`) gather round places in `points` at least
 * `minHeroDistance` tiles from U-7 where there are any. The first wave has `groups` groups, each wave after
 * `moreEachWave` more, and each is stronger than the last by `strengthEachWave` of the level's strength. A kind in
 * `mostEachWave` comes in at most that many groups a wave; once it has, the wave's other groups are of the other kinds.
 */
export interface WaveSettings {
  rest: number;
  restHeal: number;
  groups: number;
  moreEachWave: number;
  strengthEachWave: number;
  kinds: string[];
  mostEachWave?: Record<string, number>;
  points: { tx: number; ty: number }[];
  minHeroDistance: number;
}

/** The signal sent as a wave arrives, for the HUD; `waveOn` gives its number. */
export const WAVE_SIGNAL = 'waveArrived';
/** How far round its gathering place a wave's machines are spread, and how far clear of walls each stands, in tiles. */
const GATHER_SPREAD = 1.8;
const WALL_CLEARANCE = 0.5;

/** The number of the wave last sent on this level, 0 before the first. */
export const waveOn = (state: GameState, levelId: string): number => unrecalled(state).waves[levelId]?.wave ?? 0;

/** The seconds left of the rest after a wave on this level is cleared, or null while there's none. */
export function restLeft(state: GameState, levelId: string): number | null {
  const soFar = unrecalled(state).waves[levelId];
  return soFar && soFar.wave > 0 && soFar.nextAt !== undefined ? Math.max(0, soFar.nextAt - state.time) : null;
}

/**
 * Sends waves on U-7's level if it's one of those in `byLevel`, by their ids, once a step after the machines have
 * moved, while `on` says they come; while they don't, no rest runs, and once they come again the next wave rests
 * first. A wave's machines hunt U-7 down wherever it is and never give up. See EXTENSIONS.md.
 */
export function waves(
  byLevel: Record<string, WaveSettings>,
  on: (state: GameState) => boolean,
): (state: GameState, dt: number, events: SimEvent[]) => void {
  return (state, dt, events) => {
    const level = currentLevel(state);
    const settings = byLevel[level.level.id];
    if (!settings) return;
    if (on(state)) sendWave(state, level, settings, dt, events);
    else delete unrecalled(state).waves[level.level.id]?.nextAt;
  };
}

function sendWave(state: GameState, level: LevelState, settings: WaveSettings, dt: number, events: SimEvent[]): void {
  const { hero } = state;
  const soFar = (unrecalled(state).waves[level.level.id] ??= { wave: 0 });
  if (hero.dead || level.enemies.some((e) => !e.dead)) {
    delete soFar.nextAt;
    return;
  }
  // The rest runs from the last machine falling, or from U-7 first being here.
  soFar.nextAt ??= state.time + settings.rest;
  if (state.time < soFar.nextAt) {
    // Only between waves, as the HUD counts the rest down; the wait before the first is no rest.
    if (soFar.wave > 0 && settings.rest > 0) {
      hero.hp = Math.min(hero.maxHp, hero.hp + (hero.maxHp * settings.restHeal * dt) / settings.rest);
    }
    return;
  }
  delete soFar.nextAt;
  const wave = soFar.wave + 1;
  soFar.wave = wave;
  const far = settings.points.filter((p) => dist(hero.x, hero.y, p.tx + 0.5, p.ty + 0.5) >= settings.minHeroDistance);
  const strength = level.enemyStrength * (1 + settings.strengthEachWave * (wave - 1));
  const groupsOf: Record<string, number> = {};
  for (let g = 0; g < settings.groups + settings.moreEachWave * (wave - 1); g++) {
    const at = pick(state.rng, far.length > 0 ? far : settings.points);
    const open = settings.kinds.filter((k) => (groupsOf[k] ?? 0) < (settings.mostEachWave?.[k] ?? Infinity));
    const kind = pick(state.rng, open.length > 0 ? open : settings.kinds);
    groupsOf[kind] = (groupsOf[kind] ?? 0) + 1;
    for (let k = 0; k < (state.rules.enemies[kind]?.groupSize ?? 1); k++) placeHunter(state, level, kind, at.tx + 0.5, at.ty + 0.5, strength);
  }
  events.push({ type: 'Signal', name: WAVE_SIGNAL, x: hero.x, y: hero.y });
}

/**
 * Puts one machine near (x, y), clear of walls by `WALL_CLEARANCE` tiles past its own size, so none starts pressed
 * into one, where it would stick; hunting U-7 from the start.
 */
function placeHunter(state: GameState, level: LevelState, kind: string, x: number, y: number, strength: number): void {
  const r = (state.rules.enemies[kind]?.radius ?? 0.3) + WALL_CLEARANCE;
  for (let tries = 0; tries < 20; tries++) {
    const ex = x + range(state.rng, -GATHER_SPREAD, GATHER_SPREAD);
    const ey = y + range(state.rng, -GATHER_SPREAD, GATHER_SPREAD);
    if (isBlocked(level.level.map, ex, ey, r)) continue;
    const e = makeEnemy(state, kind, ex, ey, strength);
    e.hunting = true;
    e.mode = 'chase';
    level.enemies.push(e);
    return;
  }
}
