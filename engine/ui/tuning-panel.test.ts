import { describe, expect, it } from 'vitest';
import { tunable, tuningJson, type Tunable } from './tuning-panel';

describe('tuning', () => {
  it('reads and changes the number a tunable is bound to, in place', () => {
    const settings = { speed: 3, reach: 1.2 };
    const speed = tunable('speed', settings, 'speed', { min: 0, max: 10, step: 0.1 });
    expect([speed.get(), speed.min, speed.max, speed.step]).toEqual([3, 0, 10, 0.1]);
    speed.set(4.5);
    expect(settings).toEqual({ speed: 4.5, reach: 1.2 });
    settings.speed = 2;
    expect(speed.get()).toBe(2);
  });

  it('copies every value as JSON by its label, as it is now', () => {
    const settings = { speed: 3, reach: 1.2 };
    let damage = 10;
    const tunables: Tunable[] = [
      tunable('walk speed', settings, 'speed', { min: 0, max: 10, step: 0.1 }),
      tunable('reach', settings, 'reach', { min: 0, max: 3, step: 0.05 }),
      { label: 'damage', min: 0, max: 50, step: 1, get: () => damage, set: (v) => (damage = v) },
    ];
    tunables[2]!.set(12);
    expect(JSON.parse(tuningJson(tunables))).toEqual({ 'walk speed': 3, reach: 1.2, damage: 12 });
  });
});
