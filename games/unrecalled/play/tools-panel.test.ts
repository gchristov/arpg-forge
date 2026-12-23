import { describe, expect, it } from 'vitest';
import { actionRuns } from '../../../engine/ui/tuning-panel';
import type { Platform } from '../../../engine/platform/platform';
import { LINK_LOOK, PUNCH_CHARGE, PUNCH_IMPACT } from '../art/look';
import { unrecalledContent } from '../content/world';
import { createGameState } from '../rules/setup';
import type { Command } from '../rules/state';
import { ADDS, ToolsPanel } from './tools-panel';
import { FeelKnobs, feelTunables } from './tuning';

/** A device that keeps what it's given, starting with `kept`. */
function device(kept: Record<string, string> = {}): Platform & { kept: Record<string, string> } {
  return { kept, load: (key) => kept[key] ?? null, save: (key, value) => void (kept[key] = value) };
}

function panel(kept: Record<string, string> = {}, showStats: (on: boolean) => void = () => {}) {
  const sent: Command[] = [];
  const platform = device(kept);
  const state = createGameState(unrecalledContent(), 1);
  const knobs = new FeelKnobs(feelTunables(state, { ...PUNCH_IMPACT }, { ...PUNCH_CHARGE }, { ...LINK_LOOK }));
  const tools = new ToolsPanel(state, platform, (command) => sent.push(command), knobs, showStats);
  const action = (label: string) => [...tools.actions(), ...tools.footer()].find((a) => a.label === label)!;
  return { tools, sent, platform, action };
}

describe('the Tools panel', () => {
  it('shows its buttons in order under Machines, U-7, Switches and Feel, with Frame stats at its foot', () => {
    const { tools } = panel();
    expect(actionRuns(tools.actions()).map((run) => [run.group, run.actions.map((a) => a.label)])).toEqual([
      ['Machines', ['Add crawler', 'Add loader', 'Add sentry', 'Group: 1', 'Break nearest', 'Clear machines']],
      ['U-7', ['Level up', 'Level down']],
      ['Switches', ['Machines fight back', 'All carry parts', 'U-7 can\'t die', 'Machines can\'t die']],
      ['Feel', ['Snappy', 'Default', 'Heavy', 'Explosive']],
    ]);
    expect(tools.footer().map((a) => a.label)).toEqual(['Frame stats']);
  });

  it('adds only machine kinds that exist', () => {
    const { enemies } = unrecalledContent();
    expect(Object.keys(ADDS).filter((kind) => !enemies[kind])).toEqual([]);
  });

  it('shows each switch as the game starts, with nothing kept on the device, and sends them all as play starts', () => {
    const { tools, sent, action } = panel();
    expect(['Machines fight back', 'All carry parts', 'U-7 can\'t die', 'Machines can\'t die'].map((label) => action(label).pressed!()))
      .toEqual([true, false, false, false]);
    tools.start();
    expect(sent).toEqual([
      { type: 'arenaSwitch', name: 'machinesFight', on: true },
      { type: 'arenaSwitch', name: 'allCarry', on: false },
      { type: 'arenaSwitch', name: 'heroDeathless', on: false },
      { type: 'arenaSwitch', name: 'machinesDeathless', on: false },
    ]);
  });

  it('starts each switch as kept on the device', () => {
    const { tools, sent, action } = panel({ 'arena.machinesFight': 'off', 'arena.heroDeathless': 'on' });
    expect([action('Machines fight back').pressed!(), action('U-7 can\'t die').pressed!()]).toEqual([false, true]);
    tools.start();
    expect(sent.filter((c) => c.type === 'arenaSwitch' && (c.name === 'machinesFight' || c.name === 'heroDeathless'))).toEqual([
      { type: 'arenaSwitch', name: 'machinesFight', on: false },
      { type: 'arenaSwitch', name: 'heroDeathless', on: true },
    ]);
  });

  it('flips a switch on a press, sending it and keeping it on the device', () => {
    const { sent, platform, action } = panel();
    action('Machines fight back').run();
    expect([action('Machines fight back').pressed!(), platform.kept['arena.machinesFight']]).toEqual([false, 'off']);
    action('Machines fight back').run();
    expect(platform.kept['arena.machinesFight']).toBe('on');
    expect(sent).toEqual([
      { type: 'arenaSwitch', name: 'machinesFight', on: false },
      { type: 'arenaSwitch', name: 'machinesFight', on: true },
    ]);
  });

  it('adds a group of each kind at the size the Group button cycles through, kept on the device', () => {
    const { sent, platform, tools } = panel();
    const group = tools.actions().find((a) => a.label.startsWith('Group'))!;
    const sizes: number[] = [];
    for (let i = 0; i < 4; i++) {
      tools.actions().find((a) => a.label === 'Add loader')!.run();
      sizes.push((sent[sent.length - 1] as { count: number }).count);
      group.run();
    }
    expect(sizes).toEqual([1, 3, 5, 1]);
    expect([group.label, platform.kept['arena.group']]).toEqual(['Group: 3', '3']);
    expect(panel({ 'arena.group': '5' }).tools.actions().some((a) => a.label === 'Group: 5')).toBe(true);
    expect(panel({ 'arena.group': '7' }).tools.actions().some((a) => a.label === 'Group: 1')).toBe(true);
  });

  it('adds each kind, breaks the nearest, clears them and sets U-7\'s level up and down by sending the arena\'s commands', () => {
    const { sent, action } = panel();
    for (const label of ['Add crawler', 'Add loader', 'Add sentry', 'Break nearest', 'Clear machines', 'Level up', 'Level down']) {
      action(label).run();
    }
    expect(sent).toEqual([
      { type: 'addMachine', kind: 'crawler', count: 1 },
      { type: 'addMachine', kind: 'loader', count: 1 },
      { type: 'addMachine', kind: 'sentry', count: 1 },
      { type: 'breakNearest' },
      { type: 'clearMachines' },
      { type: 'shiftHeroLevel', by: 1 },
      { type: 'shiftHeroLevel', by: -1 },
    ]);
  });

  it('chooses a feel preset from its Feel buttons', () => {
    const { action } = panel();
    action('Heavy').run();
    expect([action('Heavy').pressed!(), action('Default').pressed!()]).toEqual([true, false]);
    // The knobs change the game's own settings in place, so put them back for the other tests.
    action('Default').run();
  });

  it('hides the frame stats at first, shows them on a press and keeps that on the device', () => {
    const shown: boolean[] = [];
    const { platform, action } = panel({}, (on) => shown.push(on));
    expect([shown, action('Frame stats').pressed!()]).toEqual([[false], false]);
    action('Frame stats').run();
    expect([shown, action('Frame stats').pressed!(), platform.kept['debug.stats']]).toEqual([[false, true], true, 'on']);
    const again: boolean[] = [];
    panel(platform.kept, (on) => again.push(on));
    expect(again).toEqual([true]);
  });

  it('copies the arena\'s settings and the feel as JSON', () => {
    const { tools, action } = panel();
    action('U-7 can\'t die').run();
    const copied = JSON.parse(tools.json());
    expect(copied.arena).toEqual({ machinesFight: true, allCarry: false, heroDeathless: true, machinesDeathless: false, group: 1 });
    expect(copied.feel.preset).toBe('Default');
  });
});
