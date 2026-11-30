import { describe, expect, it } from 'vitest';
import { mapFromRows } from '../world/testing';
import { kitPartitions, kitWalls, wallFaces } from './wall-panels';

describe('kitWalls', () => {
  const walls = (rows: string[]) => kitWalls(mapFromRows(rows), (x, y) => rows[y]![x] === '#', 3);

  it('lays a piece at each corner of a room on the grid, and whole panels along the walls between them', () => {
    // A room three cells wide and two deep, walled a cell thick all round.
    const rows = ['###############', '###############', '###############',
      ...Array.from({ length: 6 }, () => '###.........###'),
      '###############', '###############', '###############'];
    const { panels, corners } = walls(rows);
    expect(corners.map((c) => `${c.x},${c.y} ${c.inner ? 'inner' : 'outer'} ${c.arms.x},${c.arms.y}`).sort()).toEqual([
      '12,3 inner -1,1', '12,9 inner -1,-1', '3,3 inner 1,1', '3,9 inner 1,-1',
    ]);
    // Each corner takes a cell of both walls it joins, so only the middle cell of the long walls is left.
    expect(panels.map((p) => `${p.x},${p.y} facing ${p.facing.x},${p.facing.y}`).sort()).toEqual(['7.5,3 facing 0,1', '7.5,9 facing 0,-1']);
  });

  it('cuts away only the walls between the room and the camera: south and east, and the corners\' arms along them', () => {
    const rows = ['###############', '###############', '###############',
      ...Array.from({ length: 6 }, () => '###.........###'),
      '###############', '###############', '###############'];
    const { panels, corners } = walls(rows);
    expect(panels.map((p) => `${p.y} ${p.front ? 'front' : 'back'}`).sort()).toEqual(['3 back', '9 front']);
    const fronts = corners.map((c) => `${c.x},${c.y}${c.front.alongX ? ' x' : ''}${c.front.alongY ? ' y' : ''}`).sort();
    // The south wall runs along x, the east one along y.
    expect(fronts).toEqual(['12,3 y', '12,9 x y', '3,3', '3,9 x']);
  });

  it('turns outer corners round a pillar standing in a room', () => {
    const rows = ['###############', '###############', '###############',
      '###.........###', '###.........###', '###.........###',
      '###...###...###', '###...###...###', '###...###...###',
      '###.........###', '###.........###', '###.........###',
      '###############', '###############', '###############'];
    const outer = walls(rows).corners.filter((c) => !c.inner);
    expect(outer.map((c) => `${c.x},${c.y} ${c.arms.x},${c.arms.y}`).sort()).toEqual(['6,6 1,1', '6,9 1,-1', '9,6 -1,1', '9,9 -1,-1']);
  });

  it('leaves a doorway\'s cell open, without turning corners round it', () => {
    const rows = ['###############', '###############', '#######D#######',
      ...Array.from({ length: 6 }, () => '###.........###'),
      '###############', '###############', '###############'];
    const { panels, corners } = kitWalls(mapFromRows(rows), (x, y) => rows[y]![x] === '#', 3, (x, y) => rows[y]![x] === 'D');
    expect(panels.filter((p) => p.y === 3)).toEqual([]);
    expect(corners).toHaveLength(4);
    expect(kitWalls(mapFromRows(rows), (x, y) => rows[y]![x] === '#', 3, (x, y) => rows[y]![x] === 'D').openings)
      .toEqual([{ x: 7.5, y: 3, facing: { x: 0, y: 1 }, tx: 7, ty: 2 }]);
  });

  it('leaves a cell only partly walled open', () => {
    const rows = ['###############', '###############', '#######.#######',
      ...Array.from({ length: 6 }, () => '###.........###'),
      '###############', '###############', '###############'];
    expect(walls(rows).panels.filter((p) => p.y === 3)).toEqual([]);
  });
});

describe('kitPartitions', () => {
  // A building three cells by four, split by a partition (%) across its middle with a doorway a cell wide in it, and
  // the room above split again by a partition down from it, open to the top wall.
  const ROWS = [
    '###############',
    '###############',
    '###############',
    '###.........###',
    '###.....%...###',
    '###.....%...###',
    '###%%%...%%%###',
    '###.........###',
    '###.........###',
    '###############',
  ];
  const isPartition = (x: number, y: number) => ROWS[y]![x] === '%';
  const isWall = (x: number, y: number) => ROWS[y]![x] === '#';
  const { panels, doorways } = kitPartitions(mapFromRows(ROWS), isPartition, isWall, 3);

  it('lays a panel down the middle of each cell of partition', () => {
    expect(panels.map((p) => `${p.x},${p.y}`).sort()).toEqual(['10.5,6.5', '4.5,6.5']);
  });

  it('frames the gap a cell wide between two runs of partition as a doorway', () => {
    expect(doorways.map((d) => `${d.x},${d.y}`)).toEqual(['7.5,6.5']);
  });

  it('leaves walls where a building\'s own walls are, outer walls running on past a partition\'s end', () => {
    const outer = kitWalls(mapFromRows(ROWS), isWall, 3);
    expect(outer.corners.filter((c) => c.inner)).toHaveLength(4);
    expect(outer.panels.filter((p) => p.x === 3)).toHaveLength(0);
  });
});

describe('wallFaces', () => {
  const faces = (rows: string[], tx: number, ty: number) => {
    const isWall = (x: number, y: number) => rows[y]![x] === '#';
    return wallFaces(mapFromRows(rows), isWall, tx, ty).map((f) => `${f.front ? 'front' : 'back'} ${f.x},${f.y} facing ${f.facing.x},${f.facing.y}`);
  };

  it('finds the faces of a wall tile that look onto the floor', () => {
    expect(faces(['#####', '#...#', '#####'], 2, 0)).toEqual(['back 2.5,1 facing 0,1']);
    expect(faces(['#####', '#...#', '#####'], 4, 1)).toEqual(['front 4,1.5 facing -1,0']);
  });

  it('finds every face of a wall standing in the open, and none on a buried one', () => {
    expect(faces(['...', '.#.', '...'], 1, 1)).toHaveLength(4);
    expect(faces(['###', '###', '###'], 1, 1)).toEqual([]);
  });

  it('counts a wall inside a room as a front wall on every side, so it never hides the floor behind it', () => {
    expect(faces(['.....', '..#..', '.....'], 2, 1).every((f) => f.startsWith('front'))).toBe(true);
  });

  it('counts the back wall of a corridor cut through rock as a back wall, and its far side as a front wall', () => {
    const corridor = ['#######', '#######', '#######', '#######', '##...##', '##...##', '#######'];
    expect(faces(corridor, 3, 3)).toEqual(['back 3.5,4 facing 0,1']);
    expect(faces(corridor, 3, 6)).toEqual(['front 3.5,6 facing 0,-1']);
  });

  it('counts a thin wall between two rooms as a front wall on both sides', () => {
    expect(faces(['#####', '#...#', '#####', '#...#', '#####'], 2, 2)).toEqual(['front 2.5,3 facing 0,1', 'front 2.5,2 facing 0,-1']);
  });
});
