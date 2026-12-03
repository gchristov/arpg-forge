import { describe, expect, it } from 'vitest';
import { damageEnemy } from '../rules/combat';
import { createGameState } from '../rules/setup';
import { makeEnemy } from '../rules/spawning';
import { currentLevel, type GameState } from '../rules/state';
import { unrecalledContent } from '../content/world';
import { BODY_PARTS } from '../content/parts';
import { readyForPractice } from '../levels/arena';
import { wear } from '../extensions/slots';
import { unrecalledStep } from '../step';
import { hudButtons } from './hud-buttons';

const content = unrecalledContent();
const SHOWN = { empWithheld: false, linkByButton: true };

/** The practice arena with U-7 as it starts there and one loader two tiles off, before any wave. */
function arenaWithLoader(seed = 1): GameState {
  const state = createGameState(content, seed, 'arena');
  readyForPractice(state);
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

  it('pulse Link for every machine it can finish, or with linkPulsesOnlyForBig only for big ones, and for every wreck', () => {
    const state = arenaWithLoader();
    const ls = currentLevel(state);
    const loader = ls.enemies[0]!;
    const crawler = makeEnemy(state, 'crawler', state.hero.x - 1.5, state.hero.y, ls.enemyStrength);
    ls.enemies.push(crawler);
    const BIG_ONLY = { ...SHOWN, linkPulsesOnlyForBig: true };
    crawler.hp = 1;
    expect(hudButtons(state, BIG_ONLY)).toMatchObject({ link: { does: 'finish', target: crawler }, linkPulses: false });
    expect(hudButtons(state, SHOWN)).toMatchObject({ link: { does: 'finish', target: crawler }, linkPulses: true });
    loader.hp = 1;
    state.hero.targetId = loader.id;
    expect(hudButtons(state, BIG_ONLY)).toMatchObject({ link: { does: 'finish', target: loader }, linkPulses: true });
    ls.enemies.splice(ls.enemies.indexOf(crawler), 1);
    damageEnemy(state, loader, loader.hp, false, 0, 0, 0, []);
    unrecalledStep(state, { commands: [], held: null }, 1 / 60);
    expect(hudButtons(state, BIG_ONLY)).toMatchObject({ link: { does: 'salvage', target: loader }, linkPulses: true });
  });

  it('show the swap with more than one weapon in the story, and never in the arena, where parts are weapons', () => {
    const story = createGameState(content, 1);
    expect(hudButtons(story, SHOWN).swapTo).toBe(null);
    story.hero.weapons = ['blaster', 'chainsaw'];
    expect(hudButtons(story, SHOWN).swapTo).toBe('chainsaw');
    const arena = arenaWithLoader();
    arena.hero.weapons = ['blaster', 'chainsaw'];
    expect(hudButtons(arena, SHOWN).swapTo).toBe(null);
  });

  it('show the EMP and the dash in the arena only while the parts that give them are worn', () => {
    const state = arenaWithLoader();
    expect(hudButtons(state, SHOWN)).toMatchObject({ emp: null, dash: false });
    wear(state, BODY_PARTS, 'emp', []);
    wear(state, BODY_PARTS, 'thrusters', []);
    expect(hudButtons(state, SHOWN).emp?.id).toBe('emp');
    expect(hudButtons(state, SHOWN).dash).toBe(true);
    expect(hudButtons(state, { ...SHOWN, empWithheld: true }).emp).toBe(null);
  });
});
