import { describe, expect, it } from 'vitest';
import { actionRuns } from '../../../engine/ui/tuning-panel';
import type { Platform } from '../../../engine/platform/platform';
import { LINK_LOOK, PUNCH_CHARGE, PUNCH_IMPACT, unrecalledLook } from '../art/look';
import { unrecalledContent } from '../content/world';
import { createGameState } from '../rules/setup';
import type { Command } from '../rules/state';
import { CameraTools, type CameraControl } from './camera-tools';
import { ADDS, ToolsPanel } from './tools-panel';
import { FeelKnobs, feelTunables } from './tuning';

/** A device that keeps what it's given, starting with `kept`. */
function device(kept: Record<string, string> = {}): Platform & { kept: Record<string, string> } {
  return { kept, load: (key) => kept[key] ?? null, save: (key, value) => void (kept[key] = value) };
}

/** A renderer's camera without a renderer: the look it frames with, changed in place. */
function renderer(): CameraControl {
  const cameraSettings = { ...unrecalledLook.camera };
  return { cameraSettings, setCamera: (changes) => Object.assign(cameraSettings, changes) };
}

function panel(kept: Record<string, string> = {}, showStats: (on: boolean) => void = () => {}) {
  const sent: Command[] = [];
  const closed: number[] = [];
  const platform = device(kept);
  const state = createGameState(unrecalledContent(), 1);
  const knobs = new FeelKnobs(feelTunables(state, { ...PUNCH_IMPACT }, { ...PUNCH_CHARGE }, { ...LINK_LOOK }));
  const camera = new CameraTools(renderer(), unrecalledLook.camera, platform);
  const tools = new ToolsPanel(state, platform, (command) => sent.push(command), knobs, camera, showStats, () => closed.push(sent.length));
  const action = (label: string) => [...tools.actions(), ...tools.footer()].find((a) => a.label === label)!;
  return { tools, sent, platform, action, closed };
}

describe('the Tools panel', () => {
  it('shows its buttons in order under Machines, U-7, Switches and Feel, with Frame stats at its foot', () => {
    const { tools } = panel();
    expect(actionRuns(tools.actions()).map((run) => [run.group, run.actions.map((a) => a.label)])).toEqual([
      ['Machines', ['Add crawler', 'Add loader', 'Add sentry', 'Group: 1', 'Break nearest', 'Clear machines']],
      ['U-7', ['Level up', 'Level down']],
      ['Switches', ['Carriers: 1 in 5', 'Machines fight back', 'U-7 can\'t die', 'Machines can\'t die']],
      ['Feel', ['Snappy', 'Default', 'Heavy', 'Explosive']],
    ]);
    expect(tools.footer().map((a) => a.label)).toEqual(['Frame stats', 'Reset camera', 'Reset all']);
  });

  it('adds only machine kinds that exist', () => {
    const { enemies } = unrecalledContent();
    expect(Object.keys(ADDS).filter((kind) => !enemies[kind])).toEqual([]);
  });

  it('shows each switch as the game starts, with nothing kept on the device, and sends them all as play starts', () => {
    const { tools, sent, action } = panel();
    expect(['Machines fight back', 'U-7 can\'t die', 'Machines can\'t die'].map((label) => action(label).pressed!()))
      .toEqual([true, false, false]);
    tools.start();
    expect(sent).toEqual([
      { type: 'arenaSwitch', name: 'machinesFight', on: true },
      { type: 'arenaSwitch', name: 'heroDeathless', on: false },
      { type: 'arenaSwitch', name: 'machinesDeathless', on: false },
      { type: 'arenaCarriers', every: 5 },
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

  it('cycles the carriers through None, 1 in 5, 1 in 3 and All, sending each and keeping it on the device', () => {
    const { sent, platform, tools } = panel();
    const carriers = tools.actions().find((a) => a.label.startsWith('Carriers'))!;
    const labels: string[] = [];
    for (let i = 0; i < 4; i++) {
      carriers.run();
      labels.push(carriers.label);
    }
    expect(labels).toEqual(['Carriers: 1 in 3', 'Carriers: All', 'Carriers: None', 'Carriers: 1 in 5']);
    expect(sent.map((c) => (c.type === 'arenaCarriers' ? c.every : null))).toEqual([3, 1, 0, 5]);
    carriers.run();
    expect(platform.kept['arena.carriers']).toBe('1 in 3');
  });

  it('starts the carriers as kept on the device, sending them as play starts', () => {
    const { tools, sent, action } = panel({ 'arena.carriers': 'All' });
    expect(action('Carriers: All')).toBeDefined();
    tools.start();
    expect(sent[sent.length - 1]).toEqual({ type: 'arenaCarriers', every: 1 });
    expect(panel({ 'arena.carriers': 'Some' }).tools.actions().some((a) => a.label === 'Carriers: 1 in 5')).toBe(true);
  });

  it('closes the panel once machines are added, so the fight is in view, and on no other press', () => {
    const { tools, closed, sent } = panel();
    for (const a of [...tools.actions(), ...tools.footer()]) a.run();
    // The presets change the game's own settings in place, so put them back for the other tests.
    tools.actions().find((a) => a.label === 'Default')!.run();
    const adds = sent.flatMap((c, i) => (c.type === 'addMachine' ? [i + 1] : []));
    expect(closed).toEqual(adds);
    expect(adds).toHaveLength(Object.keys(ADDS).length);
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

  it('shows the camera\'s sliders under Camera, after the feel knobs', () => {
    const groups = panel().tools.tunables().map((t) => t.group ?? null);
    expect(groups.indexOf('Camera')).toBe(groups.length - 5);
  });

  it('copies the arena\'s settings, the feel and the camera as JSON', () => {
    const { tools, action } = panel();
    action('U-7 can\'t die').run();
    const copied = JSON.parse(tools.json());
    expect(copied.arena).toEqual({ machinesFight: true, heroDeathless: true, machinesDeathless: false, carriers: '1 in 5', group: 1 });
    expect(copied.feel.preset).toBe('Default');
    expect(copied.camera.pitch).toBe(unrecalledLook.camera.pitch);
  });

  it('puts every setting back as the game starts on Reset all, keeping that on the device', () => {
    const shown: boolean[] = [];
    const { tools, sent, platform, action } = panel({}, (on) => shown.push(on));
    const feel = tools.tunables().map((t) => t.get());
    action('Machines fight back').run();
    action('U-7 can\'t die').run();
    tools.actions().find((a) => a.label.startsWith('Group'))!.run();
    tools.actions().find((a) => a.label.startsWith('Carriers'))!.run();
    action('Frame stats').run();
    action('Heavy').run();
    tools.tunables().find((t) => t.label.startsWith('pitch'))!.set(70);
    sent.length = 0;
    action('Reset all').run();
    expect(tools.tunables().map((t) => t.get())).toEqual(feel);
    expect(['Machines fight back', 'U-7 can\'t die'].map((label) => action(label).pressed!())).toEqual([true, false]);
    expect(tools.actions().some((a) => a.label === 'Group: 1')).toBe(true);
    expect(tools.actions().some((a) => a.label === 'Carriers: 1 in 5')).toBe(true);
    expect(action('Frame stats').pressed!()).toBe(false);
    expect(shown[shown.length - 1]).toBe(false);
    expect(platform.kept['arena.machinesFight']).toBe('on');
    expect(sent).toContainEqual({ type: 'arenaSwitch', name: 'heroDeathless', on: false });
    expect(sent).toContainEqual({ type: 'arenaCarriers', every: 5 });
  });
});
