import { describe, expect, it } from 'vitest';
import { arena, OPEN_ROOM } from '../../rules/testing';
import { priceTag, talkTo, type Person } from './talk';

const SMITH: Person = {
  title: 'Hilde',
  leave: 'Off you go',
  services: [{ label: 'Hone your blade', service: 0, tag: '{price} gold' }],
  says: [
    { at: 'asked', text: 'A thief took my blade.' },
    { from: 'returned', text: 'Bring gold.', services: true },
    { text: 'Hello.' },
  ],
};

function at(step: number) {
  const state = arena(OPEN_ROOM, { x: 2, y: 2 });
  state.rules.quest = [{ id: 'start' }, { id: 'asked' }, { id: 'returned' }];
  state.quest = step;
  return state;
}

describe('talk', () => {
  it('says the first entry whose condition holds, closing it with the person\'s own leave button', () => {
    expect(talkTo(SMITH, at(0))).toEqual({ title: 'Hilde', text: 'Hello.', options: [{ label: 'Off you go' }] });
    expect(talkTo({ title: 'Brann', says: [{ text: 'Sit.' }] }, at(0))!.options).toEqual([{ label: 'Leave' }]);
  });

  it('adds the services where an entry asks for them, then a leave button, since services keep the box open', () => {
    expect(talkTo(SMITH, at(2))!.options.map((o) => o.label)).toEqual(['Hone your blade', 'Off you go']);
    expect(talkTo(SMITH, at(1))!.options.map((o) => o.label)).toEqual(['Off you go']);
  });

  it('can be asked what was said at another step, and says nothing when no entry applies', () => {
    expect(talkTo(SMITH, at(2), 1)!.text).toBe('A thief took my blade.');
    expect(talkTo({ title: 'Ghost', says: [{ at: 'asked', text: 'Boo.' }] }, at(0))).toBeNull();
  });

  it('fills in a price', () => {
    expect([priceTag('{price} gold', 40), priceTag('Free', 0)]).toEqual(['40 gold', 'Free']);
  });
});
