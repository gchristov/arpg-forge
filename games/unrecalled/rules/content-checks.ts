import { behavioursOf } from './behaviours';
import type { Vec2 } from '../../../engine/core/math';
import type { Level } from '../../../engine/world/level';
import { inBounds, tileIndex, type TileMap } from '../../../engine/world/tile-map';
import type { GameContent, LevelContent } from './content';

/**
 * Mistakes in a game's content that the rules would only show in play: a portal to a level that doesn't exist, an
 * enemy kind with no numbers, a spawn inside a wall or cut off from where the hero starts, a quest step nothing can
 * reach. Returns one message per problem, empty when the content is sound. Every game's tests should run it.
 */
export function checkContent(content: GameContent): string[] {
  const problems: string[] = [];
  const levels = new Map(content.levels.map((l) => [l.level.id, l]));
  if (levels.size !== content.levels.length) problems.push('two levels share an id');
  if (!levels.has(content.startLevel)) problems.push(`the start level "${content.startLevel}" doesn't exist`);
  for (const lc of content.levels) problems.push(...checkLevel(lc, content, levels).map((p) => `${lc.level.id}: ${p}`));
  problems.push(...unreachableLevels(content, levels));
  problems.push(...checkQuest(content, levels));
  const named = content.quest.flatMap((s) => (s.id ? [s.id] : []));
  const stepIds = new Set(named);
  if (stepIds.size !== named.length) problems.push('two quest steps share a name');
  for (const skill of content.hero.skills) {
    if (skill.fromStep !== undefined && !stepIds.has(skill.fromStep)) {
      problems.push(`skill "${skill.id}" names quest step "${skill.fromStep}", which doesn't exist`);
    }
  }
  for (const step of content.quest) {
    for (const name of step.does ?? []) {
      if (!content.stepActions?.[name]) problems.push(`quest step "${step.id ?? content.quest.indexOf(step)}" does "${name}", which the game has no step action for`);
    }
  }
  for (const name of Object.keys(content.hero.moves ?? {})) {
    if (!content.heroMoves?.[name]) problems.push(`the hero has settings for the move "${name}", which the game has no hero move for`);
  }
  const skillIds = content.hero.skills.map((s) => s.id);
  if (new Set(skillIds).size !== skillIds.length) problems.push('two hero skills share an id');
  for (const [kind, type] of Object.entries(content.enemies)) {
    for (const [name, settings] of Object.entries(type.abilities ?? {})) {
      const ability = behavioursOf(content).abilities[name];
      if (!ability) problems.push(`enemy "${kind}" has unknown ability "${name}"`);
      for (const brought of ability?.bringsIn?.(settings) ?? []) {
        if (!content.enemies[brought]) problems.push(`enemy "${kind}"'s ${name} brings in unknown kind "${brought}"`);
      }
      problems.push(...(ability?.check?.(settings, content) ?? []).map((p) => `enemy "${kind}"'s ${name}: ${p}`));
    }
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
    for (const c of lc.containers ?? []) {
      if (c.weapon && !content.hero.weapons?.[c.weapon]) problems.push(`${lc.level.id}: a container holds unknown weapon "${c.weapon}"`);
    }
    for (const s of lc.spawns) {
      if (s.carries && !content.hero.weapons?.[s.carries]) problems.push(`${lc.level.id}: a "${s.kind}" carries unknown weapon "${s.carries}"`);
    }
    const stepNamed = (what: string, id: string | undefined) => {
      if (id !== undefined && !stepIds.has(id)) problems.push(`${lc.level.id}: ${what} names quest step "${id}", which doesn't exist`);
    };
    for (const p of lc.level.portals) stepNamed(`the portal to "${p.to}"`, p.lockedUntilStep);
    for (const s of lc.spawns) stepNamed(`a "${s.kind}"`, s.fromStep);
    for (const n of lc.npcs) {
      stepNamed(n.name, n.fromStep);
      stepNamed(n.name, n.untilStep);
    }
    for (const r of lc.readables ?? []) {
      stepNamed(`"${r.id}"`, r.fromStep);
      stepNamed(`"${r.id}"`, r.untilStep);
    }
    const strengths = [lc.enemyStrength, ...lc.camps.map((c) => c.strength)].filter((s) => s !== undefined);
    if (strengths.some((s) => !(s > 0))) problems.push(`${lc.level.id}: enemies there have a strength that isn't above 0`);
  }
  if (content.enemyGrowthPerHeroLevel !== undefined && content.enemyGrowthPerHeroLevel < 0) {
    problems.push('enemies weaken as the hero levels up');
  }
  for (const [id, weapon] of Object.entries(content.hero.weapons ?? {})) {
    const named = Object.keys(weapon.attack ?? {});
    if (named.length > 1) problems.push(`weapon "${id}" has more than one attack of its own`);
    for (const name of named) if (!content.weaponAttacks?.[name]) problems.push(`weapon "${id}" has unknown attack "${name}"`);
  }
  return problems;
}

function checkLevel(lc: LevelContent, content: GameContent, levels: Map<string, LevelContent>): string[] {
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
  /** Containers and readables are used from the tile in front of them (below on the map), so it must be reachable. */
  const mustUse = (what: string, use: string, tx: number, ty: number): void => {
    const front = inBounds(map, tx, ty + 1) && reached[tileIndex(map, tx, ty + 1)];
    if (!front) problems.push(`${what} at ${where(tx, ty)} can't be ${use}: the tile in front of it can't be reached from the start`);
  };

  mustReach('the start', ...tileOf(level.start));
  for (const p of level.portals) {
    mustReach(`the portal to "${p.to}"`, p.tx, p.ty);
    const destination = levels.get(p.to);
    if (!destination) {
      problems.push(`the portal at ${where(p.tx, p.ty)} leads to "${p.to}", which doesn't exist`);
      continue;
    }
    if (!destination.level.portals.some((back) => back.to === level.id)) {
      problems.push(`"${p.to}" has no portal back, so arriving from here puts the hero at its start`);
    }
    const [ax, ay] = tileOf({ x: p.tx + 0.5 + p.stepOut.x, y: p.ty + 0.5 + p.stepOut.y });
    mustReach(`arriving through the portal to "${p.to}"`, ax, ay);
  }
  for (const s of lc.spawns) {
    if (!content.enemies[s.kind]) problems.push(`a spawn uses unknown enemy kind "${s.kind}"`);
    mustReach(`the ${s.kind} spawn`, ...tileOf(s));
  }
  for (const c of lc.camps) {
    if (!content.enemies[c.kind]) problems.push(`a camp uses unknown enemy kind "${c.kind}"`);
    if (!campHasRoom(map, reached, c.tx, c.ty)) problems.push(`the ${c.kind} camp at ${where(c.tx, c.ty)} has no open ground around it that can be reached from the start`);
  }
  for (const kind of lc.campRespawns?.kinds ?? []) {
    if (!content.enemies[kind]) problems.push(`camps respawn unknown enemy kind "${kind}"`);
  }
  for (const n of lc.npcs) {
    if (!content.npcs[n.kind]) problems.push(`NPC "${n.name}" has unknown kind "${n.kind}"`);
    mustReach(`NPC "${n.name}"`, ...tileOf(n));
  }
  for (const c of lc.containers ?? []) mustUse('a container', 'opened', c.tx, c.ty);
  for (const r of lc.readables ?? []) mustUse(`"${r.id}"`, 'read', r.tx, r.ty);
  for (const s of level.structures) mustReach(`the door of "${s.name}"`, s.door.tx, s.door.ty);
  return problems;
}

/**
 * Whether a camp has reachable open ground where its enemies scatter: around its centre, which may be solid (a fire),
 * matching `spawnCamp`.
 */
function campHasRoom(map: TileMap, reached: Uint8Array, tx: number, ty: number): boolean {
  for (let y = ty - 2; y <= ty + 2; y++) {
    for (let x = tx - 2; x <= tx + 2; x++) {
      const d = Math.hypot(x - tx, y - ty);
      if (d > 1.1 && inBounds(map, x, y) && reached[tileIndex(map, x, y)]) return true;
    }
  }
  return false;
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

/** Levels no chain of portals leads to from the start level, or from where a quest step takes the hero. */
function unreachableLevels(content: GameContent, levels: Map<string, LevelContent>): string[] {
  const starts = [content.startLevel, ...content.quest.flatMap((s) => (s.takesHeroTo ? [s.takesHeroTo.levelId] : []))];
  const seen = new Set(starts);
  const queue = [...seen];
  while (queue.length) {
    const level: Level | undefined = levels.get(queue.pop()!)?.level;
    for (const p of level?.portals ?? []) {
      if (seen.has(p.to)) continue;
      seen.add(p.to);
      queue.push(p.to);
    }
  }
  return [...levels]
    .filter(([id, lc]) => !seen.has(id) && !lc.practice)
    .map(([id]) => `no portal leads to level "${id}"`);
}

function checkQuest(content: GameContent, levels: Map<string, LevelContent>): string[] {
  const npcKinds = new Set(content.levels.flatMap((l) => l.npcs.map((n) => n.kind)));
  const enemyKinds = new Set(content.levels.flatMap((l) => [
    ...l.spawns.map((s) => s.kind), ...l.camps.map((c) => c.kind), ...(l.campRespawns?.kinds ?? []),
  ]));
  for (const type of Object.values(content.enemies)) {
    for (const [name, settings] of Object.entries(type.abilities ?? {})) {
      for (const brought of behavioursOf(content).abilities[name]?.bringsIn?.(settings) ?? []) enemyKinds.add(brought);
    }
    for (const [name, settings] of Object.entries(type.brain ?? {})) {
      for (const brought of behavioursOf(content).brains[name]?.bringsIn?.(settings) ?? []) enemyKinds.add(brought);
    }
  }
  const tags = new Set(content.levels.flatMap((l) => l.spawns.flatMap((s) => (s.tag ? [s.tag] : []))));
  const readableIds = new Set(content.levels.flatMap((l) => (l.readables ?? []).map((r) => r.id)));
  const weaponSources = new Set([
    ...content.levels.flatMap((l) => (l.containers ?? []).flatMap((c) => (c.weapon ? [c.weapon] : []))),
    ...content.levels.flatMap((l) => l.spawns.flatMap((s) => (s.carries ? [s.carries] : []))),
  ]);
  return content.quest.flatMap((step, i) => {
    const trigger = step.reachedBy;
    if (!trigger) return [];
    const named = step.id ? `"${step.id}"` : String(i);
    if ((trigger.type === 'talk' || trigger.type === 'reply') && !npcKinds.has(trigger.npcKind)) {
      return [`quest step ${named} needs talking to "${trigger.npcKind}", who isn't in any level`];
    }
    if (trigger.type === 'enter' && !levels.has(trigger.levelId)) return [`quest step ${named} needs entering "${trigger.levelId}", which doesn't exist`];
    if (trigger.type === 'kill' && !enemyKinds.has(trigger.enemyKind)) return [`quest step ${named} needs killing a "${trigger.enemyKind}", which never appears`];
    if (trigger.type === 'defeat' && !tags.has(trigger.tag)) return [`quest step ${named} needs defeating "${trigger.tag}", which never appears`];
    if (trigger.type === 'use' && !readableIds.has(trigger.id)) return [`quest step ${named} needs using "${trigger.id}", which isn't in any level`];
    if (trigger.type === 'arm' && !weaponSources.has(trigger.weapon)) return [`quest step ${named} needs the "${trigger.weapon}" in hand, which nothing gives`];
    return [];
  });
}
