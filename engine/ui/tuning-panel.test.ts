import { afterEach, describe, expect, it, vi } from 'vitest';
import { actionRuns, groupRuns, inGroup, shownValue, tunable, TuningPanel, tuningJson, type Tunable } from './tuning-panel';

/** Just enough of an element for the panel to be built and clicked without a browser. */
class FakeElement {
  className = '';
  textContent = '';
  readonly style: Record<string, string> = {};
  readonly children: FakeElement[] = [];
  private readonly listeners: Record<string, Array<() => void>> = {};
  readonly classList = {
    toggle: (name: string, on: boolean) => this.setClass(name, on),
    remove: (name: string) => this.setClass(name, false),
    contains: (name: string) => this.className.split(' ').includes(name),
  };

  addEventListener(type: string, listener: () => void): void {
    (this.listeners[type] ??= []).push(listener);
  }

  click(): void {
    for (const listener of this.listeners.click ?? []) listener();
  }

  append(...children: FakeElement[]): void {
    this.children.push(...children);
  }

  appendChild(child: FakeElement): void {
    this.children.push(child);
  }

  setAttribute(): void {}

  constructor() {
    const { style } = this;
    // The panel sets most styles at once, and reads `display` back.
    Object.defineProperty(style, 'cssText', {
      get: () => '',
      set: (css: string) => {
        for (const rule of css.split(';')) {
          const [name, value] = rule.split(':');
          if (name && value !== undefined) style[name.trim()] = value.trim();
        }
      },
    });
  }

  private setClass(name: string, on: boolean): void {
    const names = this.className.split(' ').filter((n) => n && n !== name);
    this.className = [...names, ...(on ? [name] : [])].join(' ');
  }
}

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

  it('shows a value to its step, or as its own format says', () => {
    const settings = { a: 0.333 };
    const plain = tunable('a', settings, 'a', { min: 0, max: 1, step: 0.05 });
    expect(shownValue(plain)).toBe('0.33');
    expect(shownValue({ ...plain, format: (v) => `${Math.round(v * 100)}%` })).toBe('33%');
  });

  it('shows tunables in runs of their group, in order', () => {
    const settings = { a: 1, b: 2, c: 3 };
    const range = { min: 0, max: 5, step: 1 };
    const runs = groupRuns([
      tunable('a', settings, 'a', range),
      ...inGroup('Impact', [tunable('b', settings, 'b', range), tunable('c', settings, 'c', range)]),
    ]);
    expect(runs.map((r) => [r.group, r.tunables.map((t) => t.label)])).toEqual([[undefined, ['a']], ['Impact', ['b', 'c']]]);
    runs[1]!.tunables[0]!.set(4);
    expect(settings.b).toBe(4);
  });

  it('shows actions in runs of their group, in order', () => {
    const run = () => {};
    const runs = actionRuns([
      { label: 'a', group: 'Machines', run },
      { label: 'b', group: 'Machines', run },
      { label: 'c', group: 'U-7', run },
      { label: 'd', run },
    ]);
    expect(runs.map((r) => [r.group, r.actions.map((a) => a.label)])).toEqual([
      ['Machines', ['a', 'b']], ['U-7', ['c']], [undefined, ['d']],
    ]);
  });

  describe('the panel', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('closes from code as from its button, and opens again from the button', () => {
      vi.stubGlobal('document', { createElement: () => new FakeElement() });
      const parent = new FakeElement();
      const panel = new TuningPanel(parent as unknown as HTMLElement, 'Tools', [], { className: 'tuning' });
      const [root] = parent.children;
      const [toggle, body] = root!.children;
      toggle!.click();
      expect([root!.classList.contains('open'), body!.style.display]).toEqual([true, 'block']);
      panel.close();
      expect([root!.classList.contains('open'), body!.style.display]).toEqual([false, 'none']);
      toggle!.click();
      expect([root!.classList.contains('open'), body!.style.display]).toEqual([true, 'block']);
    });
  });
});
