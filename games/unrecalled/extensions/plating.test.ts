import { describe, expect, it } from 'vitest';
import { hurtHero } from '../rules/combat';
import type { GameState, SimEvent } from '../rules/state';
import { DT, ofType } from '../rules/testing';
import { PART_RULES } from '../step';
import { arenaCommand } from './arena-switches';
import { dashCommand } from './dash';
import { dropPart, floorParts, PART_RADIUS, wornIn } from './parts';
import { partsArena, play, signalNames, wearing } from './parts-testing';
import { platingLeft, PLATING_SIGNALS, wearsPlating } from './plating';

const HOLDS = PART_RULES.plating;

/** U-7 wearing whole plating, alone in an open room. */
const plated = (): GameState => wearing(partsArena([]), 'plating');

/** Hurts U-7 by `amount`, as a machine's blow does: the events it sends. */
function hit(state: GameState, amount: number): SimEvent[] {
  const events: SimEvent[] = [];
  hurtHero(state, amount, events);
  return events;
}

/** Plating lying at U-7's side, landed, within reach. */
function platingBeside(state: GameState): void {
  const x = state.hero.x + state.hero.r + PART_RADIUS;
  dropPart(state, 'plating', x, state.hero.y, x, state.hero.y, []);
  state.time += PART_RULES.settleSeconds;
}

describe('plating', () => {
  it('takes a hit before health, saying what\'s left of it', () => {
    const state = plated();
    const health = state.hero.hp;
    const events = hit(state, 10);
    expect(state.hero.hp).toBe(health);
    expect(platingLeft(state)).toBe(HOLDS - 10);
    const [signal] = ofType(events, 'Signal');
    expect([signal!.name, signal!.left]).toEqual([PLATING_SIGNALS.hit, HOLDS - 10]);
    expect(ofType(events, 'HeroHurt')).toEqual([]);
  });

  it('breaks under a hit bigger than what\'s left, the rest of that hit going to health', () => {
    const state = plated();
    const health = state.hero.hp;
    hit(state, HOLDS - 5);
    const events = hit(state, 15);
    expect(state.hero.hp).toBe(health - 10);
    expect(signalNames(events)).toEqual([PLATING_SIGNALS.broken]);
    expect(ofType(events, 'HeroHurt').map((e) => e.amount)).toEqual([10]);
  });

  it('is gone once broken: unworn, and the next hit goes straight to health', () => {
    const state = plated();
    hit(state, HOLDS);
    expect([wearsPlating(state), wornIn(state, 'chest'), platingLeft(state)]).toEqual([false, undefined, 0]);
    const health = state.hero.hp;
    hit(state, 10);
    expect(state.hero.hp).toBe(health - 10);
  });

  it('lets hits go straight to health when none is worn', () => {
    const state = partsArena([]);
    const health = state.hero.hp;
    const events = hit(state, 10);
    expect(state.hero.hp).toBe(health - 10);
    expect(signalNames(events)).toEqual([]);
  });

  it('is left alone, like health, while the dash keeps U-7 from harm', () => {
    const state = wearing(partsArena([]), 'plating', 'thrusters');
    play(state, DT, [dashCommand()]);
    const events = hit(state, 10);
    expect([platingLeft(state), state.hero.hp]).toEqual([HOLDS, state.hero.maxHp]);
    expect(events).toEqual([]);
  });

  it('still holds off health coming back with a hit it takes whole, since U-7 is under attack', () => {
    const state = plated();
    const health = (state.hero.hp = state.hero.maxHp - 20);
    hit(state, 10);
    play(state, state.rules.hero.healthRegenDelay / 2);
    expect(state.hero.hp).toBe(health);
    play(state, state.rules.hero.healthRegenDelay);
    expect(state.hero.hp).toBeGreaterThan(health);
  });

  it('never mends on its own', () => {
    const state = plated();
    hit(state, 20);
    play(state, 30);
    expect(platingLeft(state)).toBe(HOLDS - 20);
  });

  it('is lost when U-7 goes down', () => {
    const state = plated();
    hit(state, HOLDS + state.hero.hp + 10);
    play(state, DT);
    expect(state.hero.dead).toBe(true);
    expect([wearsPlating(state), platingLeft(state)]).toEqual([false, 0]);
  });
});

describe('plating on the floor', () => {
  it('is worn whole at once when none is', () => {
    const state = partsArena([]);
    platingBeside(state);
    const events = play(state, DT);
    expect([wearsPlating(state), platingLeft(state), floorParts(state)]).toEqual([true, HOLDS, []]);
    expect(signalNames(events)).toContain(PLATING_SIGNALS.worn);
  });

  it('makes worn plating that has taken hits whole again, and is used up', () => {
    const state = plated();
    hit(state, 20);
    platingBeside(state);
    const events = play(state, DT);
    expect([platingLeft(state), floorParts(state)]).toEqual([HOLDS, []]);
    expect(signalNames(events)).toEqual([PLATING_SIGNALS.restored]);
  });

  it('stays where it lies while the plating worn is whole, with nothing offered', () => {
    const state = plated();
    platingBeside(state);
    const events = play(state, DT);
    expect(floorParts(state).map((p) => p.part)).toEqual(['plating']);
    expect(signalNames(events)).toEqual([]);
  });
});

describe('the arena\'s plating commands', () => {
  it('break the plating worn, and take it off with every other part', () => {
    const state = plated();
    const events: SimEvent[] = [];
    arenaCommand(state, { type: 'breakPlating' }, events);
    expect(wearsPlating(state)).toBe(false);
    expect(signalNames(events)).toEqual([PLATING_SIGNALS.broken]);
    wearing(state, 'plating');
    arenaCommand(state, { type: 'takePartsOff' }, []);
    expect([wearsPlating(state), platingLeft(state)]).toEqual([false, 0]);
  });
});
