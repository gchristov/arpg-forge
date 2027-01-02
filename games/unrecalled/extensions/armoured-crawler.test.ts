import { describe, expect, it } from 'vitest';
import { dist } from '../../../engine/core/math';
import { unrecalledContent } from '../content/world';
import { createGameState } from '../rules/setup';
import { currentLevel, type Command, type Enemy, type GameState } from '../rules/state';
import { unrecalledStep } from '../step';
import { isHunter, wieldedPart } from './hunters';
import type { StandOffSettings } from './stand-off';

const DT = 1 / 60;
const CRAWLER = unrecalledContent().enemies.armouredCrawler!;
const STAND_OFF = CRAWLER.brain!.standOff as StandOffSettings;

function play(state: GameState, seconds: number, commands: Command[] = [], each?: () => void): void {
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    unrecalledStep(state, { commands: i === 0 ? commands : [], held: null }, DT);
    each?.();
  }
}

/** The practice arena with no crowds, U-7 at its start facing east, and an armoured crawler called in. */
function withCrawler(): { state: GameState; crawler: Enemy } {
  const state = createGameState(unrecalledContent(), 1);
  const ls = currentLevel(state);
  ls.enemies.length = 0;
  ls.crowds.length = 0;
  Object.assign(state.hero, { facingX: 1, facingY: 0 });
  state.hero.hp = state.hero.maxHp = 1e9;
  play(state, DT, [{ type: 'callHunter', kind: 'armouredCrawler' }]);
  return { state, crawler: ls.enemies.find((e) => e.kind === 'armouredCrawler')! };
}

describe('the armoured crawler', () => {
  it('is the toughest hunter, slow, wielding plating', () => {
    const { state, crawler } = withCrawler();
    expect(isHunter(state, 'armouredCrawler')).toBe(true);
    expect(wieldedPart(state, 'armouredCrawler')).toBe('plating');
    expect(crawler.hunting).toBe(true);
    expect(CRAWLER.hp).toBeGreaterThan(unrecalledContent().enemies.tracker!.hp);
    expect(CRAWLER.speed).toBeLessThan(unrecalledContent().enemies.tracker!.speed);
  });

  it('walks at U-7 and stops at its stand-off distance, standing there while U-7 stays put', () => {
    const { state, crawler } = withCrawler();
    const { hero } = state;
    expect(dist(crawler.x, crawler.y, hero.x, hero.y)).toBeGreaterThan(STAND_OFF.distance + 1);
    play(state, 10);
    const stoppedAt = dist(crawler.x, crawler.y, hero.x, hero.y);
    expect(stoppedAt).toBeLessThanOrEqual(STAND_OFF.distance + 0.05);
    expect(stoppedAt).toBeGreaterThan(STAND_OFF.distance - 0.2);
    const [x, y] = [crawler.x, crawler.y];
    play(state, 3);
    expect(dist(crawler.x, crawler.y, x, y)).toBeLessThan(0.01);
    expect(state.hero.hp).toBe(state.hero.maxHp);
  });

  it('walks on once U-7 steps back past its slack, not before', () => {
    const { state, crawler } = withCrawler();
    play(state, 10);
    const [x, y] = [crawler.x, crawler.y];
    const away = { x: (state.hero.x - x) / dist(x, y, state.hero.x, state.hero.y), y: (state.hero.y - y) / dist(x, y, state.hero.x, state.hero.y) };
    const stepBack = (tiles: number) => Object.assign(state.hero, { x: state.hero.x + away.x * tiles, y: state.hero.y + away.y * tiles, prevX: state.hero.x, prevY: state.hero.y });
    stepBack(STAND_OFF.slack * 0.5);
    play(state, 1);
    expect(dist(crawler.x, crawler.y, x, y)).toBeLessThan(0.01);
    stepBack(STAND_OFF.slack);
    play(state, 2);
    expect(dist(crawler.x, crawler.y, x, y)).toBeGreaterThan(0.3);
  });

  it('comes round no faster than its turn speed as U-7 circles it', () => {
    const { state, crawler } = withCrawler();
    play(state, 10);
    const { hero } = state;
    // U-7 jumps round behind it: it turns on the spot, a slow heavy machine, rather than spinning to face it.
    Object.assign(hero, { x: 2 * crawler.x - hero.x, y: 2 * crawler.y - hero.y });
    Object.assign(hero, { prevX: hero.x, prevY: hero.y });
    let fastest = 0;
    let was = Math.atan2(crawler.facingY, crawler.facingX);
    play(state, 3, [], () => {
      const now = Math.atan2(crawler.facingY, crawler.facingX);
      fastest = Math.max(fastest, Math.abs(Math.atan2(Math.sin(now - was), Math.cos(now - was))) / DT);
      was = now;
    });
    expect(fastest).toBeLessThanOrEqual(CRAWLER.turnSpeed! + 1e-6);
    expect(fastest).toBeGreaterThan(CRAWLER.turnSpeed! * 0.9);
    // Facing it again by the end.
    const to = Math.atan2(hero.y - crawler.y, hero.x - crawler.x);
    expect(Math.abs(Math.atan2(Math.sin(to - was), Math.cos(to - was)))).toBeLessThan(0.3);
  });
});
