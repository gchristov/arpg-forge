import { dist } from '../../../engine/core/math';
import { moveBody } from '../../../engine/world/collision';
import { currentLevel, type GameState, type SimEvent } from '../rules/state';
import { platingWanted, putPlatingOn, restorePlating, takePlatingOff } from './plating';
import { unrecalled } from './unrecalled-state';

/**
 * The parts U-7 can wear: thrusters, which give it the dash (`dash.ts`), the plasma blade, the combo's blade hits
 * (`combo.ts`), plating, which takes hits before its health (`plating.ts`), and the palm blast, a bolt from U-7's palm
 * that bursts as an EMP, stunning machines (`palm-blast.ts`).
 */
export type PartId = 'thrusters' | 'plasmaBlade' | 'plating' | 'palmBlast';
/** Where on U-7 a part is worn, one part to a slot. */
export type Slot = 'back' | 'rightArm' | 'chest' | 'core';

/**
 * Each part's slot: the thrusters on U-7's back, the plasma blade in its right arm, plating over its chest and the palm
 * blast in its core, where nothing of it shows.
 */
export const PART_SLOTS: Readonly<Record<PartId, Slot>> = {
  thrusters: 'back', plasmaBlade: 'rightArm', plating: 'chest', palmBlast: 'core',
};

export const PART_IDS = Object.keys(PART_SLOTS) as PartId[];
export const SLOTS: readonly Slot[] = ['back', 'rightArm', 'chest', 'core'];

/** A part lying on the floor of a level, by its own id, since when (game time). */
export interface FloorPart {
  id: number;
  part: PartId;
  levelId: string;
  x: number;
  y: number;
  droppedAt: number;
}

/**
 * What U-7 wears, by slot, and what's left of its plating, 0 while it wears none; the parts lying on the floor; the one
 * on the floor offered for a slot that holds another, while U-7 stands by it, by its id; and those the player chose to
 * leave lying, not offered again until U-7 has walked away from them.
 */
export interface Parts {
  worn: Partial<Record<Slot, PartId>>;
  plating: number;
  floor: FloorPart[];
  nextId: number;
  offered: number | null;
  declined: number[];
}

export const newParts = (): Parts => ({ worn: {}, plating: 0, floor: [], nextId: 1, offered: null, declined: [] });

/**
 * How parts are worn and lie on the floor: each part goes in its slot (`slots`); one within `reach` tiles of U-7's edge
 * is picked up, once it has lain `settleSeconds` (landing where it was thrown); one left lying is gone after `seconds`;
 * at most `most` lie on the floor at once, the oldest gone as another drops past them; and plating holds `plating`
 * when whole.
 */
export interface PartRules {
  slots: Readonly<Record<PartId, Slot>>;
  reach: number;
  settleSeconds: number;
  seconds: number;
  most: number;
  plating: number;
}

/**
 * The signals sent as U-7 puts a part on (`kind`, the part's id), for the banner and the sound, and as one drops to the
 * floor, where it lands.
 */
export const PART_SIGNALS = { worn: 'partWorn', dropped: 'partDropped' } as const;

/** How far round a part lies, in tiles, kept clear of walls. */
export const PART_RADIUS = 0.2;
/** A thrown part is moved this far at a time, so it never passes through a wall. */
const THROW_STRIDE = 0.25;

const partsOf = (state: GameState): Parts => unrecalled(state).parts;

/** Whether U-7 wears `part` now. */
export const wears = (state: GameState, part: PartId): boolean => Object.values(partsOf(state).worn).includes(part);

/** What U-7 wears in `slot`, if anything. */
export const wornIn = (state: GameState, slot: Slot): PartId | undefined => partsOf(state).worn[slot];

/** The parts lying on the floor, of every level. */
export const floorParts = (state: GameState): readonly FloorPart[] => partsOf(state).floor;

/** The part on the floor offered for a slot that holds another, while U-7 stands by it; null when none is. */
export function offeredPart(state: GameState): FloorPart | null {
  const parts = partsOf(state);
  return parts.floor.find((p) => p.id === parts.offered) ?? null;
}

/**
 * Drops `part` on U-7's level, thrown from (`fromX`, `fromY`) to (`toX`, `toY`), landing short of any wall in the way.
 * It sends `partDropped` where it lands. The part dropped.
 */
export function dropPart(
  state: GameState, part: PartId, fromX: number, fromY: number, toX: number, toY: number, events: SimEvent[],
): FloorPart {
  const parts = partsOf(state);
  const { map } = currentLevel(state).level;
  const body = { x: fromX, y: fromY, r: PART_RADIUS };
  const strides = Math.ceil(Math.hypot(toX - fromX, toY - fromY) / THROW_STRIDE);
  for (let k = 0; k < strides; k++) moveBody(map, body, (toX - fromX) / strides, (toY - fromY) / strides);
  const dropped: FloorPart = { id: parts.nextId++, part, levelId: state.levelId, x: body.x, y: body.y, droppedAt: state.time };
  parts.floor.push(dropped);
  events.push({ type: 'Signal', name: PART_SIGNALS.dropped, x: body.x, y: body.y, kind: part });
  return dropped;
}

/**
 * Each step, once U-7 has moved: parts left lying their `seconds` are gone, and the oldest past the `most` that may lie
 * on the floor, which every part dropped since the last step counts towards, even one dropped and picked up on the same
 * step; U-7 going down loses what it wears; and
 * U-7 picks up each part within reach whose slot is empty, wearing it at once (`partWorn`). Plating picked up over
 * plating that has taken hits makes it whole again and is used up (`platingRestored`). A part for a slot that holds
 * another is offered, the nearest first, until the player swaps it in or keeps what's worn (`choosePart`), or U-7
 * walks away; one the same as what's worn stays where it lies, such as plating over plating that's whole.
 */
export function updateParts(state: GameState, rules: PartRules, events: SimEvent[]): void {
  const parts = partsOf(state);
  const { hero } = state;
  removeWhere(parts.floor, (p) => state.time - p.droppedAt >= rules.seconds);
  // The floor lists parts in the order they dropped, so the oldest come first.
  if (parts.floor.length > rules.most) parts.floor.splice(0, parts.floor.length - rules.most);
  if (hero.dead) {
    takeAllOff(state);
    return;
  }
  const near = (p: FloorPart) => p.levelId === state.levelId && dist(hero.x, hero.y, p.x, p.y) - hero.r - PART_RADIUS <= rules.reach;
  const inReach = (p: FloorPart) => near(p) && state.time - p.droppedAt >= rules.settleSeconds;
  removeWhere(parts.declined, (id) => !parts.floor.some((p) => p.id === id && near(p)));
  for (let k = 0; k < parts.floor.length; k++) {
    const p = parts.floor[k]!;
    if (!inReach(p)) continue;
    if (parts.worn[rules.slots[p.part]] === undefined) {
      parts.floor.splice(k--, 1);
      wear(state, rules, p, events);
    } else if (p.part === 'plating' && platingWanted(state, rules.plating)) {
      parts.floor.splice(k--, 1);
      restorePlating(state, rules.plating, events);
    }
  }
  let offered: FloorPart | null = null;
  for (const p of parts.floor) {
    if (!inReach(p) || parts.worn[rules.slots[p.part]] === p.part || parts.declined.includes(p.id)) continue;
    if (!offered || dist(hero.x, hero.y, p.x, p.y) < dist(hero.x, hero.y, offered.x, offered.y)) offered = p;
  }
  parts.offered = offered?.id ?? null;
}

/**
 * The player's choice for the part offered: swapping it in (`swap`) drops what was worn where it lay, left lying until
 * U-7 walks away; keeping what's worn leaves it lying, not offered again until then. Nothing without an offer.
 */
export function choosePart(state: GameState, rules: PartRules, swap: boolean, events: SimEvent[]): void {
  const parts = partsOf(state);
  const offered = offeredPart(state);
  parts.offered = null;
  if (!offered) return;
  if (!swap) {
    parts.declined.push(offered.id);
    return;
  }
  const was = parts.worn[rules.slots[offered.part]];
  removeWhere(parts.floor, (p) => p === offered);
  wear(state, rules, offered, events);
  if (was) parts.declined.push(dropPart(state, was, offered.x, offered.y, offered.x, offered.y, events).id);
}

/** Takes off everything U-7 wears, leaving it as it started; nothing is dropped. */
export function takeAllOff(state: GameState): void {
  const parts = partsOf(state);
  for (const slot of SLOTS) delete parts.worn[slot];
  takePlatingOff(state);
  parts.offered = null;
  parts.declined.length = 0;
}

/** Clears every part off the floor. */
export function clearFloorParts(state: GameState): void {
  const parts = partsOf(state);
  parts.floor.length = 0;
  parts.offered = null;
  parts.declined.length = 0;
}

/** Puts `taken` on, sending `partWorn` where it lay; plating goes on whole. */
function wear(state: GameState, rules: PartRules, taken: FloorPart, events: SimEvent[]): void {
  partsOf(state).worn[rules.slots[taken.part]] = taken.part;
  events.push({ type: 'Signal', name: PART_SIGNALS.worn, x: taken.x, y: taken.y, actorId: state.hero.id, kind: taken.part });
  if (taken.part === 'plating') putPlatingOn(state, rules.plating, events);
}

function removeWhere<T>(items: T[], gone: (item: T) => boolean): void {
  for (let k = items.length - 1; k >= 0; k--) if (gone(items[k]!)) items.splice(k, 1);
}
