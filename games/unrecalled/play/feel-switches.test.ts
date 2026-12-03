import { describe, expect, it } from 'vitest';
import { createGameState } from '../rules/setup';
import { makeEnemy } from '../rules/spawning';
import { currentLevel, type GameState } from '../rules/state';
import { unrecalledContent } from '../content/world';
import { LINK_MOVE, linkCommand, type LinkSettings } from '../extensions/link';
import { WAVE_SIGNAL } from '../extensions/waves';
import { readyForPractice } from '../levels/arena';
import { unrecalledStep } from '../step';
import { BLAST_COMBO, feelSwitches, NO_SWITCHES, switchedContent, type FeelSwitches } from './feel-switches';
import type { BlastSettings } from '../extensions/blaster';

const DT = 1 / 60;

function arenaWith(switches: FeelSwitches, seed = 1): GameState {
  const state = createGameState(switchedContent(unrecalledContent(), switches), seed, 'arena');
  readyForPractice(state);
  return state;
}

/** Steps until the first wave arrives and gives the full health of each of its machines. */
function firstWaveHealth(state: GameState): number[] {
  for (let t = 0; t < 20; t += DT) {
    const events = unrecalledStep(state, { commands: [], held: null }, DT);
    if (events.some((e) => e.type === 'Signal' && e.name === WAVE_SIGNAL)) return currentLevel(state).enemies.map((e) => e.maxHp);
  }
  throw new Error('no wave came');
}

describe('the feel switches', () => {
  it('are read from the page address, alone or together', () => {
    expect(feelSwitches(new URLSearchParams(''))).toEqual(NO_SWITCHES);
    expect(feelSwitches(new URLSearchParams('?fastKills&quickLink'))).toEqual({ fastKills: true, hitPunch: false, quickLink: true, blastCombo: false });
  });

  it('leave the content as it is with none on', () => {
    const content = unrecalledContent();
    const switched = switchedContent(content, NO_SWITCHES);
    expect(switched.enemies).toBe(content.enemies);
    expect(switched.hero).toBe(content.hero);
  });

  it('with fastKills, give the arena\'s machines half their health, waves included, and leave U-7 as it was', () => {
    const plain = arenaWith(NO_SWITCHES);
    const fast = arenaWith({ ...NO_SWITCHES, fastKills: true });
    expect(makeEnemy(fast, 'loader', 5, 5, 1).maxHp).toBe(65);
    expect(makeEnemy(plain, 'loader', 5, 5, 1).maxHp).toBe(130);
    const plainWave = firstWaveHealth(plain);
    const fastWave = firstWaveHealth(fast);
    expect(fastWave).toHaveLength(plainWave.length);
    fastWave.forEach((hp, i) => expect(Math.abs(hp - plainWave[i]! / 2)).toBeLessThanOrEqual(1));
    expect(fast.rules.hero).toBe(plain.rules.hero);
  });

  it('with blastCombo, give the blaster its combo and change nothing else of it', () => {
    const plain = unrecalledContent().hero.weapons!.blaster!;
    const combo = switchedContent(unrecalledContent(), { ...NO_SWITCHES, blastCombo: true }).hero.weapons!.blaster!;
    expect(combo).toEqual({ ...plain, attack: { blast: { ...(plain.attack!.blast as BlastSettings), combo: BLAST_COMBO } } });
    expect(feelSwitches(new URLSearchParams('?blastCombo')).blastCombo).toBe(true);
  });

  it('with quickLink, halve Link\'s lunge and its time in the core, over the same reach', () => {
    const plain = unrecalledContent().hero.moves![LINK_MOVE] as LinkSettings;
    const quick = switchedContent(unrecalledContent(), { ...NO_SWITCHES, quickLink: true }).hero.moves![LINK_MOVE] as LinkSettings;
    expect(quick).toEqual({ ...plain, lungeSeconds: plain.lungeSeconds / 2, seconds: plain.seconds / 2 });
  });

  it('with quickLink, finish a broken machine with U-7\'s hand half as long in its core', () => {
    const finishedAfter = (switches: FeelSwitches): number => {
      const state = arenaWith(switches);
      const loader = makeEnemy(state, 'loader', state.hero.x + 2, state.hero.y, 1);
      loader.hp = loader.maxHp * 0.2;
      currentLevel(state).enemies.push(loader);
      let commands = [linkCommand(loader.id)];
      for (let t = 0; t < 3; t += DT) {
        unrecalledStep(state, { commands, held: null }, DT);
        commands = [];
        if (loader.dead) return t;
      }
      throw new Error('never finished');
    };
    const plain = finishedAfter(NO_SWITCHES);
    const quick = finishedAfter({ ...NO_SWITCHES, quickLink: true });
    expect(plain - quick).toBeCloseTo(0.3, 1);
  });
});
