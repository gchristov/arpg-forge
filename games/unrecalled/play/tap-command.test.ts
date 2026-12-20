import { describe, expect, it } from 'vitest';
import type { Vec2 } from '../../../engine/core/math';
import { arena, OPEN_ROOM } from '../rules/testing';
import { currentLevel, type GameState, type Npc } from '../rules/state';
import { interactionTapCommand, tapCommand, type TapView } from './tap-command';

/** A straight top-down view, 40 screen pixels a tile, with one building covering tiles 10–12 across and down. */
const PIXELS = 40;
const view: TapView = {
  zoom: 1,
  screenPosition: (x: number, y: number, _height: number, out: Vec2) => Object.assign(out, { x: x * PIXELS, y: y * PIXELS }),
  pick: (sx: number, sy: number) => {
    const ground = { x: sx / PIXELS, y: sy / PIXELS };
    if (ground.x >= 10 && ground.x < 13 && ground.y >= 10 && ground.y < 13) return { structure: 0, ground };
    return { ground };
  },
};

const tapTile = (state: GameState, x: number, y: number) => tapCommand(state, view, () => 1, x * PIXELS, y * PIXELS);

function room(): GameState {
  return arena(OPEN_ROOM, { x: 2.5, y: 2.5 }, [{ kind: 'dummy', x: 5.5, y: 5.5 }]);
}

describe('tapCommand', () => {
  it('attacks an enemy tapped near its body', () => {
    const state = room();
    const enemy = currentLevel(state).enemies[0]!;
    expect(tapTile(state, 5.9, 5.5)).toEqual({ type: 'attack', enemyId: enemy.id });
  });

  it('ignores dead enemies and walks there instead', () => {
    const state = room();
    currentLevel(state).enemies[0]!.dead = true;
    expect(tapTile(state, 5.5, 5.5)).toEqual({ type: 'walk', x: 5.5, y: 5.5 });
  });

  it('talks to an NPC tapped near its body', () => {
    const state = room();
    currentLevel(state).npcs.push({ ...state.hero, id: 99, kind: 'elder', name: 'Elder', x: 8.5, y: 2.5, placement: 0 } as Npc);
    expect(tapTile(state, 8.5, 2.7)).toEqual({ type: 'talk', npcId: 99 });
  });

  it('enters a building tapped', () => {
    expect(tapTile(room(), 11, 11)).toEqual({ type: 'enterStructure', index: 0 });
  });

  it('opens a chest tapped, but walks onto one already open', () => {
    const state = room();
    const chest = { tx: 15, ty: 3, gold: 10, healingItems: 0, opened: false };
    currentLevel(state).containers.push(chest);
    expect(tapTile(state, 15.5, 3.5)).toEqual({ type: 'open', index: 0 });
    chest.opened = true;
    expect(tapTile(state, 15.5, 3.5)).toEqual({ type: 'walk', x: 15.5, y: 3.5 });
  });

  it('reads something tapped near its body', () => {
    const state = room();
    currentLevel(state).readables.push({ tx: 15, ty: 6, id: 'notice' });
    expect(tapTile(state, 15.5, 6.7)).toEqual({ type: 'read', index: 0 });
  });

  it('walks into a portal tapped', () => {
    const state = room();
    currentLevel(state).level.portals.push({ tx: 17, ty: 9, to: 'home', stepOut: { x: 0, y: -1 } });
    expect(tapTile(state, 17.2, 9.8)).toEqual({ type: 'walkInto', tx: 17, ty: 9 });
  });

  it('enters a building tapped on the ground just in front of it, as by its door', () => {
    const state = room();
    currentLevel(state).level.structures.push({ kind: 'shed', name: 'Shed', x: 20, y: 2, width: 3, depth: 2, door: { tx: 21, ty: 3 } });
    expect(tapTile(state, 21.5, 4.6)).toEqual({ type: 'enterStructure', index: 0 });
    expect(tapTile(state, 21.5, 5.2)).toEqual({ type: 'walk', x: 21.5, y: 5.2 });
  });

  it('walks to the ground a building hides where it\'s tapped, when its game enters buildings only by their entrance', () => {
    expect(tapCommand(room(), view, () => 1, 11 * PIXELS, 11.5 * PIXELS, false)).toEqual({ type: 'walk', x: 11, y: 11.5 });
  });

  it('enters a building tapped on the ground round its entrance, and walks anywhere else beside it', () => {
    const state = room();
    currentLevel(state).level.structures.push({ kind: 'shed', name: 'Shed', x: 20, y: 2, width: 3, depth: 2, door: { tx: 21, ty: 3 } });
    const tap = (x: number, y: number) => tapCommand(state, view, () => 1, x * PIXELS, y * PIXELS, false);
    expect(tap(21.5, 4.8)).toEqual({ type: 'enterStructure', index: 0 });
    expect(tap(22.6, 4.2)).toEqual({ type: 'enterStructure', index: 0 });
    expect(tap(19.6, 2.5)).toEqual({ type: 'walk', x: 19.6, y: 2.5 });
    expect(tap(21.5, 5.4)).toEqual({ type: 'walk', x: 21.5, y: 5.4 });
  });

  it('opens a chest or walks into a portal tapped beside its tile, not only on it', () => {
    const state = room();
    currentLevel(state).containers.push({ tx: 15, ty: 3, gold: 10, healingItems: 0, opened: false });
    currentLevel(state).level.portals.push({ tx: 17, ty: 9, to: 'home', stepOut: { x: 0, y: -1 } });
    expect(tapTile(state, 15.5, 4.2)).toEqual({ type: 'open', index: 0 });
    expect(tapTile(state, 17.3, 10.2)).toEqual({ type: 'walkInto', tx: 17, ty: 9 });
    expect(tapTile(state, 15.5, 5)).toEqual({ type: 'walk', x: 15.5, y: 5 });
  });

  it('walks into a door tapped anywhere up its height, where the ground behind it is out of reach', () => {
    const state = room();
    currentLevel(state).level.portals.push({ tx: 17, ty: 9, to: 'home', stepOut: { x: 0, y: -1 } });
    // Seen from the side: height rises up the screen, as a door does above its tile.
    const side: TapView = { ...view, screenPosition: (x, y, height, out) => Object.assign(out, { x: x * PIXELS, y: (y - height) * PIXELS }) };
    const tap = (x: number, y: number) => tapCommand(state, side, () => 1, x * PIXELS, y * PIXELS);
    expect(tap(17.5, 9.5 - 1.5)).toEqual({ type: 'walkInto', tx: 17, ty: 9 });
    expect(tap(17.5, 9.5 - 3)).toEqual({ type: 'walk', x: 17.5, y: 6.5 });
  });

  it('walks to any other ground tapped', () => {
    expect(tapTile(room(), 3.25, 14.5)).toEqual({ type: 'walk', x: 3.25, y: 14.5 });
  });
});

describe('interactionTapCommand', () => {
  const tap = (state: GameState, x: number, y: number) => interactionTapCommand(state, view, x * PIXELS, y * PIXELS);

  it('talks, reads and opens chests as a tap does', () => {
    const state = room();
    currentLevel(state).npcs.push({ ...state.hero, id: 99, kind: 'elder', name: 'Elder', x: 8.5, y: 2.5, placement: 0 } as Npc);
    currentLevel(state).readables.push({ tx: 15, ty: 6, id: 'notice' });
    currentLevel(state).containers.push({ tx: 15, ty: 3, gold: 10, healingItems: 0, opened: false });
    expect(tap(state, 8.5, 2.7)).toEqual({ type: 'talk', npcId: 99 });
    expect(tap(state, 15.5, 6.7)).toEqual({ type: 'read', index: 0 });
    expect(tap(state, 15.5, 3.5)).toEqual({ type: 'open', index: 0 });
  });

  it('neither attacks, walks nor goes through doors and into buildings', () => {
    const state = room();
    currentLevel(state).level.portals.push({ tx: 17, ty: 9, to: 'home', stepOut: { x: 0, y: -1 } });
    expect(tap(state, 5.5, 5.5)).toBe(null);
    expect(tap(state, 3.25, 14.5)).toBe(null);
    expect(tap(state, 17.5, 9.5)).toBe(null);
    expect(tap(state, 11, 11)).toBe(null);
  });
});
