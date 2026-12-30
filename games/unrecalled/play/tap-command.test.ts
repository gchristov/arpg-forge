import { describe, expect, it } from 'vitest';
import type { Vec2 } from '../../../engine/core/math';
import { arena, OPEN_ROOM } from '../rules/testing';
import { currentLevel, type GameState } from '../rules/state';
import { damageEnemy } from '../rules/combat';
import { DT } from '../rules/testing';
import { partsArena, play, withAllies } from '../extensions/parts-testing';
import { chestTapCommand, tapCommand, type TapView } from './tap-command';

/** A straight top-down view, 40 screen pixels a tile. */
const PIXELS = 40;
const view: TapView = {
  zoom: 1,
  screenPosition: (x: number, y: number, _height: number, out: Vec2) => Object.assign(out, { x: x * PIXELS, y: y * PIXELS }),
  pick: (sx: number, sy: number) => ({ ground: { x: sx / PIXELS, y: sy / PIXELS } }),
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

  it('opens a chest tapped on or beside its tile, but walks onto one already open', () => {
    const state = room();
    const chest = { tx: 15, ty: 3, gold: 10, healingItems: 0, opened: false };
    currentLevel(state).containers.push(chest);
    expect(tapTile(state, 15.5, 3.5)).toEqual({ type: 'open', index: 0 });
    expect(tapTile(state, 15.5, 4.2)).toEqual({ type: 'open', index: 0 });
    expect(tapTile(state, 15.5, 5)).toEqual({ type: 'walk', x: 15.5, y: 5 });
    chest.opened = true;
    expect(tapTile(state, 15.5, 3.5)).toEqual({ type: 'walk', x: 15.5, y: 3.5 });
  });

  it('Links onto the wreck U-7 can Link onto when it\'s tapped, and walks onto one it can\'t', () => {
    const state = withAllies(partsArena([{ kind: 'dummy', x: 7.2, y: 5.5 }]));
    play(state, DT);
    damageEnemy(state, currentLevel(state).enemies[0]!, 1e6, false, 0, 0, 0, []);
    play(state, DT);
    expect(tapTile(state, 7.2, 5.5)).toEqual({ type: 'link' });
    withAllies(state, { slots: 0 });
    expect(tapTile(state, 7.2, 5.5)).toEqual({ type: 'walk', x: 7.2, y: 5.5 });
  });

  it('walks to any other ground tapped', () => {
    expect(tapTile(room(), 3.25, 14.5)).toEqual({ type: 'walk', x: 3.25, y: 14.5 });
  });
});

describe('chestTapCommand', () => {
  const tap = (state: GameState, x: number, y: number) => chestTapCommand(state, view, x * PIXELS, y * PIXELS);

  it('opens chests as a tap does, and neither attacks nor walks', () => {
    const state = room();
    currentLevel(state).containers.push({ tx: 15, ty: 3, gold: 10, healingItems: 0, opened: false });
    expect(tap(state, 15.5, 3.5)).toEqual({ type: 'open', index: 0 });
    expect(tap(state, 5.5, 5.5)).toBe(null);
    expect(tap(state, 3.25, 14.5)).toBe(null);
  });
});
