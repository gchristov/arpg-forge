import type { EnemyAbility } from './abilities';
import { describe, expect, it } from 'vitest';
import type { Level } from './level';
import { mapFromRows } from '../../../engine/world/testing';
import type { GameContent } from './content';
import { checkContent } from './content-checks';
import { TEST_ENEMIES, TEST_HERO } from './testing';

/** One room, "home", with a wall splitting off its right side. */
function room(): GameContent {
  const level: Level = {
    id: 'home', name: 'home', subtitle: '', map: mapFromRows(['....#..', '....#..', '....#..', '....#..']), start: { x: 1.5, y: 1.5 },
    portals: [], lights: [], structures: [],
  };
  return { levels: [{ level, spawns: [] }], startLevel: 'home', hero: TEST_HERO, enemies: TEST_ENEMIES };
}

const home = (c: GameContent) => c.levels[0]!;

describe('checkContent', () => {
  it('passes sound content', () => {
    expect(checkContent(room())).toEqual([]);
  });

  it('finds enemies with no strength, and enemies that weaken as the hero levels up', () => {
    const c = room();
    home(c).enemyStrength = 0;
    c.enemyGrowthPerHeroLevel = -0.1;
    expect(checkContent(c)).toEqual([
      'home: enemies there have a strength that isn\'t above 0',
      'enemies weaken as the hero levels up',
    ]);
  });

  it('finds a missing start level', () => {
    const c = room();
    c.startLevel = 'attic';
    expect(checkContent(c)).toEqual([`the start level "attic" doesn't exist`]);
  });

  it('finds spawns inside walls, out of reach or of unknown kinds', () => {
    const c = room();
    home(c).spawns.push({ kind: 'brute', x: 4.5, y: 1.5 }, { kind: 'brute', x: 5.5, y: 1.5 }, { kind: 'dragon', x: 2.5, y: 1.5 });
    expect(checkContent(c)).toEqual([
      'home: the brute spawn at (4, 1) is inside something solid',
      `home: the brute spawn at (5, 1) can't be reached from the start`,
      'home: a spawn uses unknown enemy kind "dragon"',
    ]);
  });

  it('finds chests that can\'t be opened because the tile in front is out of reach', () => {
    const c = room();
    home(c).containers = [{ tx: 6, ty: 0, gold: 1, healingItems: 0 }, { tx: 2, ty: 3, gold: 1, healingItems: 0 }, { tx: 2, ty: 1, gold: 1, healingItems: 0 }];
    expect(checkContent(c)).toEqual([
      `home: a container at (6, 0) can't be opened: the tile in front of it can't be reached from the start`,
      `home: a container at (2, 3) can't be opened: the tile in front of it can't be reached from the start`,
    ]);
  });

  it('finds an enemy kind with a brain no game has made available, or more than one brain', () => {
    const c = room();
    c.brains = { calm: { choose: () => 'wait' } };
    c.enemies = { ...c.enemies, brute: { ...c.enemies.brute!, brain: { dreamy: {} } }, shooter: { ...c.enemies.shooter!, brain: { calm: {}, dreamy: {} } } };
    expect(checkContent(c)).toEqual(expect.arrayContaining([
      'enemy "brute" has unknown brain "dreamy"',
      'enemy "shooter" has more than one brain',
    ]));
  });

  it('finds an enemy\'s blow reaching no further than its own body, and a blow none of its moves is called', () => {
    const c = room();
    const brute = c.enemies.brute!;
    c.enemies = {
      ...c.enemies,
      brute: { ...brute, attacks: { strike: { reach: brute.radius - 0.01, grace: 0 }, jab: { reach: 1, grace: 0 } } },
      lord: { ...c.enemies.lord!, attacks: { strike: { reach: 0, grace: 0 } } },
    };
    expect(checkContent(c)).toEqual([
      'enemy "brute" "strike" reaches no further than its own body',
      'enemy "brute" has an attack "jab" none of its blows is called',
      'enemy "lord" "strike" reaches no further than its own body',
    ]);
  });

  it('finds a melee attack no game has made available, or more than one', () => {
    const c = room();
    c.hero = { ...c.hero, melee: { ...c.hero.melee, attack: { cut: {} } } };
    expect(checkContent(c)).toEqual(['the hero\'s melee has unknown attack "cut"']);
    c.weaponAttacks = { press: { act: () => {} } };
    c.hero = { ...c.hero, melee: { ...c.hero.melee, attack: { press: {}, grip: {} } } };
    expect(checkContent(c)).toEqual(expect.arrayContaining(['the hero\'s melee has more than one attack of its own']));
  });

  it('finds hero move settings for a move no game has made available', () => {
    const c = room();
    c.hero = { ...c.hero, moves: { roll: {} } };
    expect(checkContent(c)).toEqual(['the hero has settings for the move "roll", which the game has no hero move for']);
  });

  it('finds an enemy with an ability no game has made available, and one bringing in an unknown kind', () => {
    const c = room();
    const call = { fight: () => {}, bringsIn: (settings: { kind: string }) => [settings.kind] };
    c.abilities = { call: call as EnemyAbility<never> };
    c.enemies = { ...c.enemies, brute: { ...c.enemies.brute!, abilities: { teleport: {}, call: { kind: 'ghost' } } } };
    expect(checkContent(c)).toEqual(expect.arrayContaining([
      'enemy "brute" has unknown ability "teleport"',
      'enemy "brute"\'s call brings in unknown kind "ghost"',
    ]));
  });

  describe('crowds', () => {
    /** A long open hall, the hero at its west end, brutes noticing from 6 tiles and shooters from 8. */
    function hall(): GameContent {
      const level: Level = {
        id: 'hall', name: 'hall', subtitle: '', map: mapFromRows(['#'.repeat(60), ...Array.from({ length: 4 }, () => '.'.repeat(60))]),
        start: { x: 1.5, y: 2.5 }, portals: [], lights: [], structures: [],
      };
      return { levels: [{ level, spawns: [] }], startLevel: 'hall', hero: TEST_HERO, enemies: TEST_ENEMIES };
    }
    const crowd = (id: string, x: number, kind = 'brute') => ({ id, spawns: [{ kind, x, y: 2.5 }, { kind, x: x + 1, y: 2.5 }] });

    it('passes crowds far enough apart, away from where the hero starts', () => {
      const c = hall();
      c.levels[0]!.crowds = [crowd('near', 10.5), crowd('far', 25), crowd('farther', 42, 'shooter')];
      expect(checkContent(c)).toEqual([]);
    });

    it('finds crowds close enough to notice the hero at once, a crowd that notices where it starts, and ids shared', () => {
      const c = hall();
      c.levels[0]!.crowds = [crowd('start', 5.5), crowd('one', 20.5), crowd('two', 32.5), crowd('two', 50.5, 'shooter')];
      expect(checkContent(c)).toEqual([
        'hall: two crowds share an id',
        'hall: crowd "start" notices the hero where it starts',
        'hall: crowds "one" and "two" stand close enough to notice the hero at once',
      ]);
    });

    it('finds a crowd\'s spawns inside walls or of unknown kinds', () => {
      const c = hall();
      c.levels[0]!.crowds = [{ id: 'lost', spawns: [{ kind: 'brute', x: 30.5, y: 0.5 }, { kind: 'dragon', x: 30.5, y: 2.5 }] }];
      expect(checkContent(c)).toEqual([
        'hall: the brute spawn at (30, 0) is inside something solid',
        'hall: a spawn uses unknown enemy kind "dragon"',
      ]);
    });
  });
});
