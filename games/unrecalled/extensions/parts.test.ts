import { describe, expect, it } from 'vitest';
import { hurtHero } from '../rules/combat';
import type { Command, GameState, SimEvent } from '../rules/state';
import { DT, ofType } from '../rules/testing';
import { PART_RULES, unrecalledStepWith } from '../step';
import { arenaCommand } from './arena-switches';
import {
  dropPart, floorParts, offeredPart, PART_RADIUS, PART_SIGNALS, wears, wornIn, type PartId, type PartRules,
} from './parts';
import { partsArena, wearing } from './parts-testing';

/** Both parts in U-7's back, so one can be offered for the other. */
const ONE_SLOT: PartRules = { ...PART_RULES, slots: { thrusters: 'back', plasmaBlade: 'back' } };

/** Plays Unrecalled's step by `rules` for a while, sending `commands` on the first step. */
function play(state: GameState, seconds: number, commands: Command[] = [], rules = PART_RULES): SimEvent[] {
  const step = unrecalledStepWith(rules);
  const events: SimEvent[] = [];
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    events.push(...step(state, { commands: i === 0 ? commands : [], held: null, steer: null }, DT));
  }
  return events;
}

/** U-7 alone in an open room at (5.5, 5.5), with `part` lying `gap` tiles from its edge to the part's, east of it, landed. */
function lying(part: PartId, gap: number): GameState {
  const state = partsArena([]);
  const x = state.hero.x + state.hero.r + PART_RADIUS + gap;
  dropPart(state, part, x, state.hero.y, x, state.hero.y, []);
  state.time += PART_RULES.settleSeconds;
  return state;
}

/** Moves U-7 to `gap` tiles from the part's edge, west of it. */
function standBy(state: GameState, gap: number): void {
  const [part] = floorParts(state);
  state.hero.x = part!.x - PART_RADIUS - state.hero.r - gap;
}

const worn = (events: SimEvent[]) => ofType(events, 'Signal').filter((s) => s.name === PART_SIGNALS.worn).map((s) => s.kind);

describe('parts on the floor', () => {
  it('are picked up by walking within reach, into an empty slot, sending what was worn for the banner', () => {
    const state = lying('thrusters', 2);
    expect(worn(play(state, 0.5))).toEqual([]);
    expect(floorParts(state)).toHaveLength(1);
    const events = play(state, 1, [{ type: 'walk', x: state.hero.x + 1.5, y: state.hero.y }]);
    expect(worn(events)).toEqual(['thrusters']);
    expect([wears(state, 'thrusters'), wornIn(state, 'back'), floorParts(state)]).toEqual([true, 'thrusters', []]);
  });

  it('are worn with the signal sent from where the part lay, for the burst there', () => {
    const state = lying('thrusters', 0.2);
    const [part] = floorParts(state);
    const [signal] = ofType(play(state, DT), 'Signal').filter((s) => s.name === PART_SIGNALS.worn);
    expect([signal?.x, signal?.y]).toEqual([part!.x, part!.y]);
  });

  it('are picked up within a tile, edge to edge, and not from further', () => {
    const near = lying('plasmaBlade', PART_RULES.reach - 0.05);
    play(near, DT);
    expect(wornIn(near, 'rightArm')).toBe('plasmaBlade');
    const far = lying('plasmaBlade', PART_RULES.reach + 0.05);
    play(far, DT);
    expect([wornIn(far, 'rightArm'), floorParts(far)]).toEqual([undefined, [expect.objectContaining({ part: 'plasmaBlade' })]]);
  });

  it('wait to land before they\'re picked up, even dropped at U-7\'s feet', () => {
    const state = partsArena([]);
    dropPart(state, 'thrusters', state.hero.x, state.hero.y, state.hero.x, state.hero.y, []);
    play(state, PART_RULES.settleSeconds - 2 * DT);
    expect(wears(state, 'thrusters')).toBe(false);
    play(state, 3 * DT);
    expect(wears(state, 'thrusters')).toBe(true);
  });

  it('stay where they lie when U-7 already wears the same part, with nothing offered', () => {
    const state = wearing(lying('thrusters', 0.2), 'thrusters');
    const events = play(state, 1);
    expect([worn(events), floorParts(state).length, offeredPart(state)]).toEqual([[], 1, null]);
  });

  it('land short of a wall they\'re thrown at', () => {
    const state = partsArena([], ['#'.repeat(12), ...Array.from({ length: 10 }, () => `#${'.'.repeat(6)}#####`), '#'.repeat(12)]);
    const dropped = dropPart(state, 'thrusters', 5.5, 5.5, 9.5, 5.5, []);
    expect(dropped.x).toBeLessThanOrEqual(7 - PART_RADIUS);
    expect(dropped.x).toBeGreaterThan(6);
  });

  it('are gone after a minute', () => {
    const state = lying('plasmaBlade', 3);
    play(state, PART_RULES.seconds - PART_RULES.settleSeconds - 0.1);
    expect(floorParts(state)).toHaveLength(1);
    play(state, 0.2);
    expect(floorParts(state)).toEqual([]);
  });
});

describe('a part offered for a slot that holds another', () => {
  /** U-7 wearing the thrusters, the blade lying in reach, both for its back. */
  const offer = () => {
    const state = wearing(lying('plasmaBlade', 0.3), 'thrusters');
    play(state, DT, [], ONE_SLOT);
    return state;
  };

  it('is offered while U-7 stands by it, replacing nothing until the player chooses', () => {
    const state = offer();
    const events = play(state, 1, [], ONE_SLOT);
    expect([worn(events), offeredPart(state)?.part, wornIn(state, 'back')]).toEqual([[], 'plasmaBlade', 'thrusters']);
  });

  it('is put on by Swap, dropping what was worn where it lay, not offered again until U-7 walks away and back', () => {
    const state = offer();
    const [blade] = floorParts(state);
    const events = play(state, DT, [{ type: 'choosePart', swap: true }], ONE_SLOT);
    expect(worn(events)).toEqual(['plasmaBlade']);
    expect(wornIn(state, 'back')).toBe('plasmaBlade');
    expect(floorParts(state).map((p) => [p.part, p.x, p.y])).toEqual([['thrusters', blade!.x, blade!.y]]);
    play(state, 1, [], ONE_SLOT);
    expect(offeredPart(state)).toBeNull();
    standBy(state, PART_RULES.reach + 0.5);
    play(state, DT, [], ONE_SLOT);
    standBy(state, 0.3);
    play(state, DT, [], ONE_SLOT);
    expect(offeredPart(state)?.part).toBe('thrusters');
  });

  it('is left lying by Keep, not offered again until U-7 walks away and back', () => {
    const state = offer();
    const events = play(state, 1, [{ type: 'choosePart', swap: false }], ONE_SLOT);
    expect([worn(events), wornIn(state, 'back'), offeredPart(state), floorParts(state).length]).toEqual([[], 'thrusters', null, 1]);
    standBy(state, PART_RULES.reach + 0.5);
    play(state, DT, [], ONE_SLOT);
    standBy(state, 0.3);
    play(state, DT, [], ONE_SLOT);
    expect(offeredPart(state)?.part).toBe('plasmaBlade');
  });

  it('is no longer offered once U-7 walks away, nothing replaced', () => {
    const state = offer();
    standBy(state, PART_RULES.reach + 0.5);
    play(state, DT, [], ONE_SLOT);
    expect([offeredPart(state), wornIn(state, 'back')]).toEqual([null, 'thrusters']);
    expect(worn(play(state, DT, [{ type: 'choosePart', swap: true }], ONE_SLOT))).toEqual([]);
    expect(wornIn(state, 'back')).toBe('thrusters');
  });
});

describe('the parts U-7 wears', () => {
  it('are lost when it goes down: it gets up wearing nothing', () => {
    const state = wearing(partsArena([]), 'thrusters', 'plasmaBlade');
    hurtHero(state, state.hero.hp + 100, []);
    play(state, DT);
    expect([wears(state, 'thrusters'), wears(state, 'plasmaBlade'), state.hero.dead]).toEqual([false, false, true]);
    play(state, DT, [{ type: 'respawn' }]);
    expect([state.hero.dead, wornIn(state, 'back'), wornIn(state, 'rightArm')]).toEqual([false, undefined, undefined]);
  });
});

describe('the floor\'s limit', () => {
  it('keeps at most `most` parts lying, the oldest gone as another drops past them', () => {
    const state = partsArena([]);
    const x = state.hero.x + 3;
    const dropped = Array.from({ length: PART_RULES.most + 1 }, () => dropPart(state, 'thrusters', x, state.hero.y, x, state.hero.y, []));
    play(state, DT);
    expect(floorParts(state).map((p) => p.id)).toEqual(dropped.slice(1).map((p) => p.id));
  });
});

describe('the arena\'s part commands', () => {
  it('drop a part out of reach in front of U-7, take every part off and clear the floor', () => {
    const state = wearing(partsArena([]), 'thrusters');
    const events: SimEvent[] = [];
    arenaCommand(state, { type: 'dropPart', part: 'plasmaBlade' }, events);
    const [blade] = floorParts(state);
    expect([blade!.part, blade!.x - state.hero.x, blade!.y]).toEqual(['plasmaBlade', 2, state.hero.y]);
    expect(ofType(events, 'Signal').map((s) => s.name)).toEqual([PART_SIGNALS.dropped]);
    play(state, 1);
    expect(wears(state, 'plasmaBlade')).toBe(false);
    arenaCommand(state, { type: 'takePartsOff' }, []);
    expect(wears(state, 'thrusters')).toBe(false);
    arenaCommand(state, { type: 'clearFloorParts' }, []);
    expect(floorParts(state)).toEqual([]);
  });

  it('drop nothing for a part that doesn\'t exist', () => {
    const state = partsArena([]);
    arenaCommand(state, { type: 'dropPart', part: 'jetpack' }, []);
    arenaCommand(state, { type: 'dropPart', part: 'toString' }, []);
    expect(floorParts(state)).toEqual([]);
  });
});
