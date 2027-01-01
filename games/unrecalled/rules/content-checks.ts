import { behavioursOf } from './behaviours';
import { dist, type Vec2 } from '../../../engine/core/math';
import { inBounds, tileIndex, type TileMap } from '../../../engine/world/tile-map';
import type { Crowd, EnemyType, GameContent, LevelContent } from './content';
import { MOVES } from './moves/names';

/**
 * Mistakes in a game's content that the rules would only show in play: a missing start level, an enemy kind with no
 * numbers, a spawn inside a wall or cut off from where the hero starts, crowds close enough to notice the hero at once
 * or that notice it where it starts, a chest that can't be opened. Returns one
 * message per problem, empty when the content is sound. Every game's tests should run it.
 */
export function checkContent(content: GameContent): string[] {
  const problems: string[] = [];
  const levels = new Map(content.levels.map((l) => [l.level.id, l]));
  if (levels.size !== content.levels.length) problems.push('two levels share an id');
  if (!levels.has(content.startLevel)) problems.push(`the start level "${content.startLevel}" doesn't exist`);
  for (const lc of content.levels) problems.push(...checkLevel(lc, content).map((p) => `${lc.level.id}: ${p}`));
  for (const name of Object.keys(content.hero.moves ?? {})) {
    if (!content.heroMoves?.[name]) problems.push(`the hero has settings for the move "${name}", which the game has no hero move for`);
  }
  const attacks = Object.keys(content.hero.melee.attack ?? {});
  if (attacks.length > 1) problems.push('the hero\'s melee has more than one attack of its own');
  for (const name of attacks) if (!content.weaponAttacks?.[name]) problems.push(`the hero's melee has unknown attack "${name}"`);
  for (const [kind, type] of Object.entries(content.enemies)) {
    for (const [name, settings] of Object.entries(type.abilities ?? {})) {
      const ability = behavioursOf(content).abilities[name];
      if (!ability) problems.push(`enemy "${kind}" has unknown ability "${name}"`);
      for (const brought of ability?.bringsIn?.(settings) ?? []) {
        if (!content.enemies[brought]) problems.push(`enemy "${kind}"'s ${name} brings in unknown kind "${brought}"`);
      }
      problems.push(...(ability?.check?.(settings, content) ?? []).map((p) => `enemy "${kind}"'s ${name}: ${p}`));
    }
    problems.push(...checkAttacks(type).map((p) => `enemy "${kind}" ${p}`));
    const brains = Object.entries(type.brain ?? {});
    if (brains.length > 1) problems.push(`enemy "${kind}" has more than one brain`);
    for (const [name, settings] of brains) {
      const brain = behavioursOf(content).brains[name];
      if (!brain) problems.push(`enemy "${kind}" has unknown brain "${name}"`);
      for (const brought of brain?.bringsIn?.(settings) ?? []) {
        if (!content.enemies[brought]) problems.push(`enemy "${kind}"'s ${name} brings in unknown kind "${brought}"`);
      }
      problems.push(...(brain?.check?.(settings, content) ?? []).map((p) => `enemy "${kind}"'s ${name}: ${p}`));
    }
  }
  for (const lc of content.levels) {
    if (lc.enemyStrength !== undefined && !(lc.enemyStrength > 0)) problems.push(`${lc.level.id}: enemies there have a strength that isn't above 0`);
  }
  if (content.enemyGrowthPerHeroLevel !== undefined && content.enemyGrowthPerHeroLevel < 0) {
    problems.push('enemies weaken as the hero levels up');
  }
  return problems;
}

/**
 * An enemy kind's own blows (`attacks`) that none of its blows is called, or whose weapon doesn't reach past its own
 * body, so it could never touch a foe it stands against.
 */
function checkAttacks(type: EnemyType): string[] {
  const problems: string[] = [];
  const blows = type.combo?.names?.length ? type.combo.names : [MOVES.strike];
  for (const [name, attack] of Object.entries(type.attacks ?? {})) {
    if (!blows.includes(name)) problems.push(`has an attack "${name}" none of its blows is called`);
    if (!(attack.reach > 0) || attack.reach < type.radius) problems.push(`"${name}" reaches no further than its own body`);
  }
  return problems;
}

function checkLevel(lc: LevelContent, content: GameContent): string[] {
  const { level } = lc;
  const { map } = level;
  const problems: string[] = [];
  const reached = reachableFrom(map, level.start);
  const tileOf = (p: Vec2): [number, number] => [Math.floor(p.x), Math.floor(p.y)];
  const where = (tx: number, ty: number) => `(${tx}, ${ty})`;
  /** A spot the hero must be able to stand on and walk to from the level's start. */
  const mustReach = (what: string, tx: number, ty: number): void => {
    if (!inBounds(map, tx, ty)) problems.push(`${what} at ${where(tx, ty)} is off the map`);
    else if (map.solid[tileIndex(map, tx, ty)]) problems.push(`${what} at ${where(tx, ty)} is inside something solid`);
    else if (!reached[tileIndex(map, tx, ty)]) problems.push(`${what} at ${where(tx, ty)} can't be reached from the start`);
  };

  mustReach('the start', ...tileOf(level.start));
  for (const s of [...lc.spawns, ...(lc.crowds ?? []).flatMap((c) => c.spawns)]) {
    if (!content.enemies[s.kind]) problems.push(`a spawn uses unknown enemy kind "${s.kind}"`);
    mustReach(`the ${s.kind} spawn`, ...tileOf(s));
  }
  problems.push(...checkCrowds(lc.crowds ?? [], level.start, content));
  // Containers are opened from the tile in front of them (below on the map), so it must be reachable.
  for (const c of lc.containers ?? []) {
    if (!inBounds(map, c.tx, c.ty + 1) || !reached[tileIndex(map, c.tx, c.ty + 1)]) {
      problems.push(`a container at ${where(c.tx, c.ty)} can't be opened: the tile in front of it can't be reached from the start`);
    }
  }
  return problems;
}

/**
 * Crowds that share an id, two crowds near enough that the hero could stand where both notice it (one's enemy within
 * the sum of both enemies' notice ranges of the other's), and a crowd that notices the hero where it starts.
 */
function checkCrowds(crowds: Crowd[], start: Vec2, content: GameContent): string[] {
  const problems: string[] = [];
  const aggro = (kind: string) => content.enemies[kind]?.aggro ?? 0;
  const ids = new Set(crowds.map((c) => c.id));
  if (ids.size !== crowds.length) problems.push('two crowds share an id');
  crowds.forEach((a, i) => {
    if (a.spawns.some((s) => dist(s.x, s.y, start.x, start.y) <= aggro(s.kind))) problems.push(`crowd "${a.id}" notices the hero where it starts`);
    for (const b of crowds.slice(i + 1)) {
      const near = a.spawns.some((s) => b.spawns.some((t) => dist(s.x, s.y, t.x, t.y) <= aggro(s.kind) + aggro(t.kind)));
      if (near) problems.push(`crowds "${a.id}" and "${b.id}" stand close enough to notice the hero at once`);
    }
  });
  return problems;
}

/** Open tiles reachable from `start`, moving between tiles that share an edge. */
function reachableFrom(map: TileMap, start: Vec2): Uint8Array {
  const reached = new Uint8Array(map.width * map.height);
  const sx = Math.floor(start.x);
  const sy = Math.floor(start.y);
  if (!inBounds(map, sx, sy) || map.solid[tileIndex(map, sx, sy)]) return reached;
  const queue = [tileIndex(map, sx, sy)];
  reached[queue[0]!] = 1;
  while (queue.length) {
    const i = queue.pop()!;
    const x = i % map.width;
    const y = (i - x) / map.width;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = x + dx;
      const ny = y + dy;
      if (!inBounds(map, nx, ny)) continue;
      const n = tileIndex(map, nx, ny);
      if (reached[n] || map.solid[n]) continue;
      reached[n] = 1;
      queue.push(n);
    }
  }
  return reached;
}
