import { describe, expect, it } from 'vitest';
import type { GameContent } from '../../rules/content';
import { TEST_ENEMIES, TEST_HERO, OPEN_ROOM } from '../../rules/testing';
import { mapFromRows } from '../../../../engine/world/testing';
import { checkStory, type Story } from './story-checks';

const content: GameContent = {
  levels: [{
    level: { id: 'village', name: 'Village', subtitle: '', outdoor: false, map: mapFromRows(OPEN_ROOM), start: { x: 2.5, y: 2.5 }, portals: [], lights: [], structures: [] },
    spawns: [], camps: [], npcs: [{ kind: 'elder', name: 'Elder', x: 4.5, y: 2.5 }],
  }],
  startLevel: 'village', hero: TEST_HERO, enemies: TEST_ENEMIES, npcRadius: 0.32, npcs: { elder: { services: [] } },
  quest: [{ id: 'start' }, { id: 'asked', reachedBy: { type: 'talk', npcKind: 'elder' } }],
};

const good: Story = {
  people: { elder: { title: 'Elder', says: [{ at: 'start', text: 'Help?' }, { text: 'Thanks.' }] } },
  rules: [{ on: { reached: 'asked' }, do: [{ sound: 'bell' }, { banner: 'Asked' }] }],
};

describe('story checks', () => {
  it('finds nothing wrong with a story whose names all exist', () => {
    expect(checkStory(content, good)).toEqual([]);
  });

  it('names every mistake: missing names, and entries that can never be said', () => {
    const bad: Story = {
      people: {
        elder: { title: 'Elder', says: [{ text: 'Hello.' }, { at: 'later', not: { until: 'gone' }, text: 'Never said.' }] },
        ghost: { title: 'Ghost', says: [{ text: 'Boo.' }] },
      },
      rules: [{ on: { reached: 'done' }, do: [{ sound: 'bell' }] }],
    };
    expect(checkStory(content, bad)).toEqual([
      'Elder: entry 2 is never said, since one before it always is',
      'Elder: no quest step is named "later"',
      'Elder: no quest step is named "gone"',
      'people: "ghost" says things but isn\'t in any level',
      'rule 1 (on {"reached":"done"}): no quest step is named "done"',
    ]);
  });

  it('finds a person in a level with nothing to say', () => {
    expect(checkStory(content, { ...good, people: {} })).toEqual(['people: "elder" is in a level but says nothing']);
  });
});
