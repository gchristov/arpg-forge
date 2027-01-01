import { brainOf } from './enemy-brain';
import { currentLevel, type Enemy, type GameState, type LevelState, type SimEvent } from './state';

/** The dead are removed once their fade is over: this long after they've remained as long as a game keeps them. */
const CORPSE_SECONDS = 1;

/** Every enemy and ally on the hero's level acts, then the dead whose fade is over are cleared away. */
export function updateEnemies(state: GameState, dt: number, events: SimEvent[]): void {
  moveEnemies(state, dt, events);
  moveAllies(state, dt, events);
  removeFadedEnemies(state);
}

/** Every enemy on the hero's level acts for one step, by its kind's brain; the dead lie still. */
export function moveEnemies(state: GameState, dt: number, events: SimEvent[]): void {
  const ls = currentLevel(state);
  for (const e of ls.enemies) updateEnemy(state, ls, e, dt, events);
}

/** The hero's allies on its level act for one step, by their kinds' brains on the hero's side; the destroyed lie still. */
export function moveAllies(state: GameState, dt: number, events: SimEvent[]): void {
  const ls = currentLevel(state);
  for (const e of ls.allies) updateEnemy(state, ls, e, dt, events);
}

/** Clears away the dead on the hero's level, enemies and allies, whose fade is over. */
export function removeFadedEnemies(state: GameState): void {
  const ls = currentLevel(state);
  removeFaded(ls.enemies);
  removeFaded(ls.allies);
}

function removeFaded(list: Enemy[]): void {
  for (let k = list.length - 1; k >= 0; k--) {
    const e = list[k]!;
    if (e.dead && e.deadFor > e.remainsFor + CORPSE_SECONDS) list.splice(k, 1);
  }
}

function updateEnemy(state: GameState, level: LevelState, enemy: Enemy, dt: number, events: SimEvent[]): void {
  if (enemy.dead) {
    enemy.deadFor += dt;
    return;
  }
  const type = state.rules.enemies[enemy.kind]!;
  const { brain, settings } = brainOf(state, type);
  const [wasX, wasY] = [enemy.facingX, enemy.facingY];
  brain.update({
    state, level, enemy, type, dt, events, settings, memory: enemy.memory, foe: null, distance: 0, sees: false, rooted: false,
  });
  if (type.turnSpeed !== undefined) turnNoFaster(enemy, wasX, wasY, type.turnSpeed * dt);
}

/** Holds back how far an enemy turned this step, from facing (`wasX`, `wasY`), to at most `most` radians. */
export function turnNoFaster(enemy: Enemy, wasX: number, wasY: number, most: number): void {
  const was = Math.atan2(wasY, wasX);
  const now = Math.atan2(enemy.facingY, enemy.facingX);
  const turned = Math.atan2(Math.sin(now - was), Math.cos(now - was));
  if (Math.abs(turned) <= most || Math.hypot(enemy.facingX, enemy.facingY) < 1e-6) return;
  const to = was + Math.sign(turned) * most;
  enemy.facingX = Math.cos(to);
  enemy.facingY = Math.sin(to);
}

