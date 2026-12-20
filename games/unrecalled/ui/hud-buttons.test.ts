import { describe, expect, it } from 'vitest';
import { damageEnemy } from '../rules/combat';
import { createGameState } from '../rules/setup';
import { makeEnemy } from '../rules/spawning';
import { currentLevel, type GameState } from '../rules/state';
import { unrecalledContent } from '../content/world';
import { readyForPractice } from '../levels/arena';
import { unrecalledStep } from '../step';
import { hudButtons } from './hud-buttons';

const content = unrecalledContent();
const SHOWN = { empWithheld: false, linkByButton: true };

/** The practice arena with U-7 as it starts there and one loader two tiles off, before any wave. */
function arenaWithLoader(seed = 1): GameState {
  const state = createGameState(content, seed, 'arena');
  readyForPractice(state, null);
  const ls = currentLevel(state);
  ls.enemies.push(makeEnemy(state, 'loader', state.hero.x + 2, state.hero.y, ls.enemyStrength));
  return state;
}

describe('the HUD\'s buttons', () => {
  it('show Link only while it can act: on a broken machine in reach, then on its wreck with a part', () => {
    // A seed whose loader leaves a part in its wreck.
    const state = arenaWithLoader(2);
    const loader = currentLevel(state).enemies[0]!;
    expect(hudButtons(state, SHOWN).link).toBe(null);
    loader.hp = loader.maxHp * 0.2;
    expect(hudButtons(state, SHOWN).link).toEqual({ does: 'finish', target: loader });
    expect(hudButtons(state, { ...SHOWN, linkByButton: false }).link).toBe(null);
    damageEnemy(state, loader, loader.hp, false, 0, 0, 0, []);
    unrecalledStep(state, { commands: [], held: null }, 1 / 60);
    expect(hudButtons(state, SHOWN).link).toEqual({ does: 'salvage', target: loader });
    state.hero.x += 6;
    expect(hudButtons(state, SHOWN).link).toBe(null);
  });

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
