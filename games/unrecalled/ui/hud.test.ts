import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { energyOf } from '../extensions/energy';
import { takeAllOff } from '../extensions/parts';
import { ENERGY_SETTINGS, partsArena, play, wearing, withAllies } from '../extensions/parts-testing';
import { raiseAlly } from '../extensions/allies';
import { damageEnemy } from '../rules/combat';
import { currentLevel } from '../rules/state';
import { DT } from '../rules/testing';
import { PART_RULES } from '../step';
import { Hud } from './hud';

const HEAT_COLOURS = { cool: 0x0000ff, warm: 0xffff00, hot: 0xff0000 };
/** A straight top-down view, 40 screen pixels a tile. */
const PROJECT = (x: number, y: number, _height: number, out: { x: number; y: number }) => Object.assign(out, { x: x * 40, y: y * 40 });

/** Just enough of an element for the HUD to be built and updated without a browser. */
interface FakeElement {
  hidden: boolean;
  textContent: string;
  style: Record<string, string> & { setProperty(name: string, value: string): void };
  classes: Set<string>;
  classList: { toggle(name: string, on?: boolean): void; add(name: string): void; remove(name: string): void };
  innerHTML: string;
  addEventListener(): void;
  setAttribute(): void;
}

function fakeElement(): FakeElement {
  const classes = new Set<string>();
  const style = {} as FakeElement['style'];
  style.setProperty = (name, value) => void (style[name] = value);
  return {
    hidden: false,
    textContent: '',
    style,
    classes,
    classList: {
      toggle: (name, on = !classes.has(name)) => void (on ? classes.add(name) : classes.delete(name)),
      add: (name) => void classes.add(name),
      remove: (name) => void classes.delete(name),
    },
    innerHTML: '',
    addEventListener() {},
    setAttribute() {},
  };
}

describe('Hud', () => {
  let page: Map<string, FakeElement>;

  beforeEach(() => {
    page = new Map();
    const getElementById = (id: string) => page.get(id) ?? page.set(id, fakeElement()).get(id);
    vi.stubGlobal('document', { getElementById });
  });

  afterEach(() => vi.unstubAllGlobals());

  it('shows the plating arc while plating is worn, and not when none is', () => {
    const state = partsArena([]);
    const hud = new Hud(() => {}, () => {}, PART_RULES.plating, HEAT_COLOURS, PROJECT);
    const plated = () => page.get('hpBar')!.classes.has('plated');
    hud.update(state);
    expect(plated()).toBe(false);
    wearing(state, 'plating');
    hud.update(state);
    expect(plated()).toBe(true);
    takeAllOff(state);
    hud.update(state);
    expect(plated()).toBe(false);
  });

  it('shows the EMP button only while the palm blast is worn, after patch kits and the dash in the arc', () => {
    const state = partsArena([]);
    const hud = new Hud(() => {}, () => {}, PART_RULES.plating, HEAT_COLOURS, PROJECT);
    const button = () => page.get('bEmp')!;
    hud.update(state);
    expect(button().hidden).toBe(true);
    wearing(state, 'palmBlast');
    hud.update(state);
    expect(button().hidden).toBe(false);
    expect(button().style['--slot']).toBe('1');
    wearing(state, 'thrusters');
    hud.update(state);
    expect([page.get('bPatch')!.style['--slot'], page.get('bDash')!.style['--slot'], button().style['--slot']]).toEqual(['0', '1', '2']);
    takeAllOff(state);
    hud.update(state);
    expect(button().hidden).toBe(true);
  });

  it('shows energy in the core\'s blue while full, through amber to red as it drains, pulsing while overheated', () => {
    const state = partsArena([]);
    const hud = new Hud(() => {}, () => {}, PART_RULES.plating, HEAT_COLOURS, PROJECT);
    const energy = energyOf(state);
    const fill = () => page.get('energyFill')!.style;
    energy.maxEnergy = 100;
    energy.energy = 100;
    hud.update(state);
    expect(fill()).toMatchObject({ transform: 'scaleX(1)', background: '#0000ff' });
    energy.energy = 50;
    hud.update(state);
    state.time += 1;
    hud.update(state);
    expect(fill()).toMatchObject({ transform: 'scaleX(0.5)', background: '#ffff00' });
    expect(page.get('energyBar')!.classes.has('hot')).toBe(false);
    energy.energy = 0;
    energy.overheated = true;
    hud.update(state);
    state.time += 1;
    hud.update(state);
    expect(fill()).toMatchObject({ transform: 'scaleX(0)', background: '#ff0000' });
    expect(page.get('energyBar')!.classes.has('hot')).toBe(true);
  });

  it('drains what a spend takes over a while, reaching what is left by its end, but fills at once', () => {
    const state = partsArena([]);
    const hud = new Hud(() => {}, () => {}, PART_RULES.plating, HEAT_COLOURS, PROJECT);
    const energy = energyOf(state);
    const shown = () => Number(/scaleX\(([\d.]+)\)/.exec(page.get('energyFill')!.style.transform ?? '')![1]!);
    energy.maxEnergy = 100;
    energy.energy = 100;
    hud.update(state);
    energy.energy = 60;
    hud.update(state);
    expect(shown()).toBe(1);
    state.time += 0.05;
    hud.update(state);
    expect(shown()).toBeLessThan(1);
    expect(shown()).toBeGreaterThan(0.6);
    state.time += 1;
    hud.update(state);
    expect(shown()).toBe(0.6);
    energy.energy = 80;
    hud.update(state);
    expect(shown()).toBe(0.8);
  });

  it('turns the integrity gauge amber once it\'s low, and not while U-7 is down', () => {
    const state = partsArena([]);
    const hud = new Hud(() => {}, () => {}, PART_RULES.plating, HEAT_COLOURS, PROJECT);
    const low = () => page.get('hpBar')!.classes.has('low');
    hud.update(state);
    expect(low()).toBe(false);
    state.hero.hp = state.hero.maxHp * 0.2;
    hud.update(state);
    expect(low()).toBe(true);
    state.hero.dead = true;
    hud.update(state);
    expect(low()).toBe(false);
  });

  it('shakes the EMP or dash button pressed without the energy for it, and dims the EMP while it can\'t be paid for', () => {
    const state = wearing(partsArena([]), 'palmBlast');
    state.rules.hero.systems = { energy: { ...ENERGY_SETTINGS } };
    const hud = new Hud(() => {}, () => {}, PART_RULES.plating, HEAT_COLOURS, PROJECT);
    energyOf(state).energy = ENERGY_SETTINGS.palmBlast - 1;
    hud.update(state);
    expect(page.get('bEmp')!.classes.has('off')).toBe(true);
    hud.refused('palmBlast');
    hud.refused('dash');
    expect(page.get('bEmp')!.classes.has('denied')).toBe(true);
    expect(page.get('bDash')!.classes.has('denied')).toBe(true);
  });

  it('shows three Link slots, a padlock on those U-7 hasn\'t yet, lit while an ally stands in one, and Link while a wreck can be Linked onto', () => {
    const state = withAllies(partsArena([{ kind: 'dummy', x: 7.2, y: 5.5 }]));
    play(state, DT);
    const hud = new Hud(() => {}, () => {}, PART_RULES.plating, HEAT_COLOURS, PROJECT);
    const [dummy] = currentLevel(state).enemies;
    hud.update(state);
    const cells = () => page.get('allySlots')!.innerHTML.match(/<i( class="\w+")?>/g);
    expect([page.get('allySlots')!.hidden, cells(), page.get('bLink')!.hidden])
      .toEqual([false, ['<i>', '<i class="locked">', '<i class="locked">'], true]);
    damageEnemy(state, dummy!, 1e6, false, 0, 0, 0, []);
    play(state, DT);
    hud.update(state);
    expect(page.get('bLink')!.hidden).toBe(false);
    raiseAlly(state, dummy!, []);
    hud.update(state);
    expect([cells(), page.get('bLink')!.hidden]).toEqual([['<i class="on">', '<i class="locked">', '<i class="locked">'], true]);
  });

  it('shows no ally slots without allies to have', () => {
    const state = partsArena([]);
    new Hud(() => {}, () => {}, PART_RULES.plating, HEAT_COLOURS, PROJECT).update(state);
    expect(page.get('allySlots')!.hidden).toBe(true);
  });
});
