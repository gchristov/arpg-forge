import { describe, expect, it } from 'vitest';
import { dropItem } from './loot';
import { currentLevel } from './state';
import { arena, ofType, OPEN_ROOM, run } from './testing';

describe('containers, drops and pickups', () => {
  it('opens a container once, spilling its gold and healing items to pick up', () => {
    const state = arena(OPEN_ROOM, { x: 2.5, y: 2.5 });
    currentLevel(state).containers.push({ tx: 8, ty: 8, gold: 45, healingItems: 2, opened: false });
    let events = run(state, 5, [{ type: 'open', index: 0 }]);
    expect(ofType(events, 'ContainerOpened')).toHaveLength(1);
    run(state, 0.5);
    for (const item of [...currentLevel(state).items]) run(state, 1.5, [{ type: 'walk', x: item.x, y: item.y }]);
    expect(state.hero.gold).toBe(45);
    expect(state.hero.healingItems).toBe(5);
    events = run(state, 1, [{ type: 'open', index: 0 }]);
    expect(ofType(events, 'ContainerOpened')).toHaveLength(0);
  });

  it('drops gold in the enemy type’s range on a kill', () => {
    const state = arena(OPEN_ROOM, { x: 5.5, y: 5.5 }, [{ kind: 'dummy', x: 6.3, y: 5.5 }]);
    const dummy = currentLevel(state).enemies[0]!;
    dummy.hp = 1;
    run(state, 0.5, [{ type: 'attack', enemyId: dummy.id }]);
    const gold = currentLevel(state).items.filter((i) => i.kind === 'gold');
    const picked = state.hero.gold;
    const total = picked + gold.reduce((s, i) => s + i.amount, 0);
    expect(total).toBeGreaterThanOrEqual(3);
    expect(total).toBeLessThanOrEqual(9);
  });

  it('leaves healing items on the ground when the hero carries the maximum', () => {
    const state = arena(OPEN_ROOM, { x: 5.5, y: 5.5 });
    state.hero.healingItems = 9;
    dropItem(state, currentLevel(state), 5.5, 5.5, 'healingItem', 1);
    run(state, 1);
    expect(state.hero.healingItems).toBe(9);
    expect(currentLevel(state).items).toHaveLength(1);
  });
});
