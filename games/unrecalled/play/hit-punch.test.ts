import { describe, expect, it } from 'vitest';
import { createGameState } from '../rules/setup';
import { makeEnemy } from '../rules/spawning';
import { currentLevel, type Enemy, type GameState, type SimEvent } from '../rules/state';
import { unrecalledContent } from '../content/world';
import { HIT_PUNCH, hitStopSeconds } from './hit-punch';

function arenaWith(kind: string): { state: GameState; machine: Enemy } {
  const state = createGameState(unrecalledContent(), 1, 'arena');
  const machine = makeEnemy(state, kind, state.hero.x + 2, state.hero.y, 1);
  currentLevel(state).enemies.push(machine);
  return { state, machine };
}

const damaged = (machine: Enemy, amount: number, crit = false): SimEvent =>
  ({ type: 'EnemyDamaged', enemyId: machine.id, amount, crit, x: machine.x, y: machine.y });
const killed = (machine: Enemy): SimEvent =>
  ({ type: 'EnemyKilled', enemyId: machine.id, kind: machine.kind, x: machine.x, y: machine.y, boss: false });

describe('the hit punch', () => {
  it('stops the game as a machine falls, longer for a big one', () => {
    const crawler = arenaWith('crawler');
    const loader = arenaWith('loader');
    expect(hitStopSeconds(crawler.state, [damaged(crawler.machine, 4), killed(crawler.machine)], HIT_PUNCH)).toBe(HIT_PUNCH.stop.fall);
    expect(hitStopSeconds(loader.state, [killed(loader.machine)], HIT_PUNCH)).toBe(HIT_PUNCH.stop.bigFall);
    expect(HIT_PUNCH.stop.bigFall).toBeGreaterThan(HIT_PUNCH.stop.fall);
  });

  it('doesn\'t stop it for a beam or chainsaw report that takes a little, even a critical one', () => {
    const { state, machine } = arenaWith('loader');
    expect(hitStopSeconds(state, [damaged(machine, 10)], HIT_PUNCH)).toBe(0);
    expect(hitStopSeconds(state, [damaged(machine, 10, true)], HIT_PUNCH)).toBe(0);
    expect(hitStopSeconds(state, [], HIT_PUNCH)).toBe(0);
  });

  it('stops it briefly for a hit taking half a machine at once', () => {
    const { state, machine } = arenaWith('loader');
    expect(hitStopSeconds(state, [damaged(machine, machine.maxHp / 2)], HIT_PUNCH)).toBe(HIT_PUNCH.stop.strong);
  });

  it('keeps every stop short', () => {
    for (const seconds of Object.values(HIT_PUNCH.stop)) expect(seconds).toBeLessThanOrEqual(0.07);
  });
});
