import { dist } from '../../../engine/core/math';
import { planRoute } from '../../../engine/world/pathfinding';
import { dropItem } from './loot';
import { currentLevel, type GameState, type SimEvent } from './state';

/** The hero opens a container once this close. */
const OPEN_REACH = 1.45;

/** Walks up to a container, approaching from the tile in front of it. */
export function walkToContainer(state: GameState, index: number): void {
  const { hero } = state;
  const ls = currentLevel(state);
  const c = ls.containers[index];
  if (!c || c.opened) return;
  hero.targetId = null;
  hero.opening = index;
  hero.path = planRoute(ls.level.map, hero, { x: c.tx + 0.5, y: c.ty + 1.5 });
}

/** Opens the container the hero is walking up to once close enough; gives up if the way there was lost. */
export function updateOpening(state: GameState, events: SimEvent[]): void {
  const { hero } = state;
  if (hero.opening === null) return;
  const c = currentLevel(state).containers[hero.opening];
  if (!c) {
    hero.opening = null;
    return;
  }
  if (dist(hero.x, hero.y, c.tx + 0.5, c.ty + 0.5) < OPEN_REACH) {
    hero.path = null;
    hero.moving = false;
    openContainer(state, hero.opening, events);
    hero.opening = null;
  } else if (!hero.path) hero.opening = null;
}

function openContainer(state: GameState, index: number, events: SimEvent[]): void {
  const ls = currentLevel(state);
  const c = ls.containers[index]!;
  if (c.opened) return;
  c.opened = true;
  const x = c.tx + 0.5;
  const y = c.ty + 0.5;
  if (c.gold) dropItem(state, ls, x, y + 0.6, 'gold', c.gold);
  for (let i = 0; i < c.healingItems; i++) dropItem(state, ls, x, y + 0.6, 'healingItem', 1);
  events.push({ type: 'ContainerOpened', index, x, y });
}
