import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { takeAllOff } from '../extensions/parts';
import { partsArena, wearing } from '../extensions/parts-testing';
import { PART_RULES } from '../step';
import { Hud } from './hud';

/** Just enough of an element for the HUD to be built and updated without a browser. */
interface FakeElement {
  hidden: boolean;
  textContent: string;
  style: Record<string, string>;
  classList: { toggle(): void; add(): void; remove(): void };
  addEventListener(): void;
}

const fakeElement = (): FakeElement => ({
  hidden: false,
  textContent: '',
  style: {},
  classList: { toggle() {}, add() {}, remove() {} },
  addEventListener() {},
});

describe('Hud', () => {
  let page: Map<string, FakeElement>;

  beforeEach(() => {
    page = new Map();
    const getElementById = (id: string) => page.get(id) ?? page.set(id, fakeElement()).get(id);
    vi.stubGlobal('document', { getElementById });
  });

  afterEach(() => vi.unstubAllGlobals());

  it('shows the plating bar while plating is worn, by what\'s left of it, and hides it when none is', () => {
    const state = partsArena([]);
    const hud = new Hud(() => {}, () => {}, PART_RULES.plating);
    const bar = () => page.get('platingBar')!;
    hud.update(state);
    expect(bar().hidden).toBe(true);
    wearing(state, 'plating');
    hud.update(state);
    expect(bar().hidden).toBe(false);
    expect(page.get('platingFill')!.style.transform).toBe('scaleX(1)');
    takeAllOff(state);
    hud.update(state);
    expect(bar().hidden).toBe(true);
  });

  it('shows the EMP button only while the palm blast is worn', () => {
    const state = partsArena([]);
    const hud = new Hud(() => {}, () => {}, PART_RULES.plating);
    const button = () => page.get('bEmp')!;
    hud.update(state);
    expect(button().hidden).toBe(true);
    wearing(state, 'palmBlast');
    hud.update(state);
    expect(button().hidden).toBe(false);
    takeAllOff(state);
    hud.update(state);
    expect(button().hidden).toBe(true);
  });
});
