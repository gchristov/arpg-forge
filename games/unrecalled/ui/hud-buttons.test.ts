import { describe, expect, it } from 'vitest';
import { createGameState } from '../rules/setup';
import { makeEnemy } from '../rules/spawning';
import { currentLevel, type GameState } from '../rules/state';
import { unrecalledContent } from '../content/world';
import { readyForPractice } from '../levels/arena';
import { hudButtons } from './hud-buttons';

const content = unrecalledContent();
const SHOWN = { empWithheld: false };

/** The practice arena with U-7 as it starts there and one loader two tiles off, before any wave. */
function arenaWithLoader(): GameState {
  const state = createGameState(content, 1, 'arena');
  readyForPractice(state, null);
  const ls = currentLevel(state);
  ls.enemies.push(makeEnemy(state, 'loader', state.hero.x + 2, state.hero.y, ls.enemyStrength));
  return state;
}

describe('the HUD\'s buttons', () => {
  it('show the swap only while U-7 carries more than one weapon', () => {
    const state = createGameState(content, 1);
    expect(hudButtons(state, SHOWN).swapTo).toBe(null);
    state.hero.weapons = ['blaster', 'chainsaw'];
    expect(hudButtons(state, SHOWN).swapTo).toBe('chainsaw');
  });

  it('show the EMP once the story has given it, unless the scene that gives it is playing, and the dash always', () => {
    expect(hudButtons(createGameState(content, 1), SHOWN)).toMatchObject({ emp: null, dash: true });
    const state = arenaWithLoader();
    expect(hudButtons(state, SHOWN).emp?.id).toBe('emp');
    expect(hudButtons(state, { ...SHOWN, empWithheld: true }).emp).toBe(null);
  });
});
