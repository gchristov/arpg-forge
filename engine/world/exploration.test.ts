import { describe, expect, it } from 'vitest';
import { Exploration } from './exploration';
import { mapFromRows } from './testing';
import type { TileMap } from './tile-map';

/** The viewer on the left of a wall with a doorway at the bottom, a far room on the right. */
const ROWS = [
  '......#.........................',
  '......#.........................',
  '................................',
];

/** Every solid tile blocks sight in these maps, which have nothing but walls. */
const walls = (map: TileMap) => (tx: number, ty: number) =>
  tx < 0 || ty < 0 || tx >= map.width || ty >= map.height || map.solid[ty * map.width + tx] === 1;

describe('Exploration', () => {
  it('sees past what doesn\'t block sight, such as crates, so nothing stays dark behind them', () => {
    const map = mapFromRows(['....#....']);
    const exploration = new Exploration();
    exploration.update('here', map, { x: 0.5, y: 0.5 }, 1, 9, (tx) => tx < 0 || tx >= 9);
    expect(exploration.found('here', 7, 0, 9)).toBe(true);
    const blind = new Exploration();
    blind.update('here', map, { x: 0.5, y: 0.5 }, 1, 9, walls(map));
    expect(blind.found('here', 7, 0, 9)).toBe(false);
  });

  it('finds what the viewer can see within range, and not what lies behind a wall or too far away', () => {
    const map = mapFromRows(ROWS);
    const exploration = new Exploration();
    exploration.update('here', map, { x: 1.5, y: 0.5 }, 1, 9, walls(map));
    const found = (tx: number, ty: number) => exploration.found('here', tx, ty, 32);
    expect([found(4, 0), found(6, 0), found(8, 0), found(20, 2)]).toEqual([true, true, false, false]);
  });

  it('keeps what was found once the viewer moves on, and fades it in rather than popping', () => {
    const map = mapFromRows(ROWS);
    const exploration = new Exploration();
    exploration.update('here', map, { x: 1.5, y: 0.5 }, 0.1, 9, walls(map));
    const shown = exploration.shown('here')!;
    expect(shown[4]).toBeGreaterThan(0);
    expect(shown[4]).toBeLessThan(1);
    exploration.update('here', map, { x: 20.5, y: 2.5 }, 1, 9, walls(map));
    expect(exploration.found('here', 4, 0, 32)).toBe(true);
    expect(exploration.found('here', 20, 0, 32)).toBe(true);
    expect(shown[4]).toBe(1);
  });
});
