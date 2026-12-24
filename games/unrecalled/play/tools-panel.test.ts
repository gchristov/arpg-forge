import { describe, expect, it } from 'vitest';
import { actionRuns } from '../../../engine/ui/tuning-panel';
import { LINK_LOOK, PUNCH_CHARGE, PUNCH_IMPACT, unrecalledLook } from '../art/look';
import { unrecalledContent } from '../content/world';
import { createGameState } from '../rules/setup';
import { currentLevel, type Command } from '../rules/state';
import { arenaCommand } from '../extensions/arena-switches';
import { floorParts, wears } from '../extensions/parts';
import { wearing } from '../extensions/parts-testing';
import { BASIC_ATTACK, type BasicAttackSettings } from '../extensions/basic-attack';
import { CameraTools, type CameraControl } from './camera-tools';
import { ADDS, ToolsPanel } from './tools-panel';
import { FeelKnobs, feelTunables } from './tuning';

/** A renderer's camera without a renderer: the look it frames with, changed in place. */
function renderer(): CameraControl {
  const cameraSettings = { ...unrecalledLook.camera };
  return { cameraSettings, setCamera: (changes) => Object.assign(cameraSettings, changes) };
}

/** A Tools panel over a fresh arena, whose commands are carried out at once if `play` is set. */
function panel(showStats: (on: boolean) => void = () => {}, play = false) {
  const sent: Command[] = [];
  const closed: number[] = [];
  const state = createGameState(unrecalledContent(), 1);
  const knobs = new FeelKnobs(feelTunables(state, { ...PUNCH_IMPACT }, { ...PUNCH_CHARGE }, { ...LINK_LOOK }));
  const camera = new CameraTools(renderer());
  const send = (command: Command) => {
    sent.push(command);
    if (play) arenaCommand(state, command, []);
  };
  const tools = new ToolsPanel(state, send, knobs, camera, showStats, () => closed.push(sent.length));
  const action = (label: string) => [...tools.actions(), ...tools.footer()].find((a) => a.label === label)!;
  return { tools, sent, action, closed, state, knobs };
}

describe('the Tools panel', () => {
  it('shows its buttons in order under Machines, U-7, Parts, Switches and Feel, with Frame stats at its foot', () => {
    const { tools } = panel();
    expect(actionRuns(tools.actions()).map((run) => [run.group, run.actions.map((a) => a.label)])).toEqual([
      ['Machines', ['Add crawler', 'Add loader', 'Add sentry', 'Group: 1', 'Break nearest', 'Clear machines']],
      ['U-7', ['Level up', 'Level down']],
      ['Parts', ['Drop blade', 'Drop thrusters', 'Unequip all']],
      ['Switches', ['Carriers: 1 in 5', 'Machines fight back', 'U-7 can\'t die', 'Machines can\'t die']],
      ['Feel', ['Snappy', 'Default', 'Heavy', 'Explosive']],
    ]);
    expect(tools.footer().map((a) => a.label)).toEqual(['Frame stats', 'Reset camera', 'Reset all']);
  });

  it('adds only machine kinds that exist', () => {
    const { enemies } = unrecalledContent();
    expect(Object.keys(ADDS).filter((kind) => !enemies[kind])).toEqual([]);
  });

  it('shows each switch as the game starts and sends them all as play starts', () => {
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

  it('starts at the game\'s defaults, whatever another panel was set to', () => {
    const before = panel();
    before.action('Machines fight back').run();
    before.action('U-7 can\'t die').run();
    before.tools.actions().find((a) => a.label.startsWith('Group'))!.run();
    before.tools.actions().find((a) => a.label.startsWith('Carriers'))!.run();
    before.action('Frame stats').run();
    before.tools.tunables().find((t) => t.label.startsWith('pitch'))!.set(70);
    const shown: boolean[] = [];
    const { tools, action } = panel((on) => shown.push(on));
    expect(['Machines fight back', 'U-7 can\'t die', 'Machines can\'t die'].map((label) => action(label).pressed!()))
      .toEqual([true, false, false]);
    expect(tools.actions().some((a) => a.label === 'Group: 1')).toBe(true);
    expect(tools.actions().some((a) => a.label === 'Carriers: 1 in 5')).toBe(true);
    expect([shown, action('Frame stats').pressed!()]).toEqual([[false], false]);
    expect(tools.tunables().find((t) => t.label.startsWith('pitch'))!.get()).toBe(unrecalledLook.camera.pitch);
  });

  it('flips a switch on a press, sending it', () => {
    const { sent, action } = panel();
    action('Machines fight back').run();
    expect(action('Machines fight back').pressed!()).toBe(false);
    action('Machines fight back').run();
    expect(sent).toEqual([
      { type: 'arenaSwitch', name: 'machinesFight', on: false },
      { type: 'arenaSwitch', name: 'machinesFight', on: true },
    ]);
  });

  it('cycles the carriers through None, 1 in 5, 1 in 3 and All, sending each', () => {
    const { sent, tools } = panel();
    const carriers = tools.actions().find((a) => a.label.startsWith('Carriers'))!;
    const labels: string[] = [];
    for (let i = 0; i < 4; i++) {
      carriers.run();
      labels.push(carriers.label);
    }
    expect(labels).toEqual(['Carriers: 1 in 3', 'Carriers: All', 'Carriers: None', 'Carriers: 1 in 5']);
    expect(sent.map((c) => (c.type === 'arenaCarriers' ? c.every : null))).toEqual([3, 1, 0, 5]);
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

  it('adds a group of each kind at the size the Group button cycles through', () => {
    const { sent, tools } = panel();
    const group = tools.actions().find((a) => a.label.startsWith('Group'))!;
    const sizes: number[] = [];
    for (let i = 0; i < 4; i++) {
      tools.actions().find((a) => a.label === 'Add loader')!.run();
      sizes.push((sent[sent.length - 1] as { count: number }).count);
      group.run();
    }
    expect(sizes).toEqual([1, 3, 5, 1]);
    expect(group.label).toBe('Group: 3');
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

  it('drops the blade or the thrusters in front of U-7 and takes every part off, by sending the arena\'s commands', () => {
    const { sent, action } = panel();
    for (const label of ['Drop blade', 'Drop thrusters', 'Unequip all']) action(label).run();
    expect(sent).toEqual([
      { type: 'dropPart', part: 'plasmaBlade' },
      { type: 'dropPart', part: 'thrusters' },
      { type: 'takePartsOff' },
    ]);
  });

  it('chooses a feel preset from its Feel buttons', () => {
    const { action } = panel();
    action('Heavy').run();
    expect([action('Heavy').pressed!(), action('Default').pressed!()]).toEqual([true, false]);
    // The knobs change the game's own settings in place, so put them back for the other tests.
    action('Default').run();
  });

  it('hides the frame stats at first and shows them on a press', () => {
    const shown: boolean[] = [];
    const { action } = panel((on) => shown.push(on));
    expect([shown, action('Frame stats').pressed!()]).toEqual([[false], false]);
    action('Frame stats').run();
    expect([shown, action('Frame stats').pressed!()]).toEqual([[false, true], true]);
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

  it('puts every setting back as the game starts on Reset all', () => {
    const shown: boolean[] = [];
    const { tools, sent, action } = panel((on) => shown.push(on));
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
    expect(sent).toContainEqual({ type: 'arenaSwitch', name: 'heroDeathless', on: false });
    expect(sent).toContainEqual({ type: 'arenaCarriers', every: 5 });
  });

  it('puts back on Reset all the Details sliders no knob moves, in the panel and in the rules', () => {
    const { action, state, knobs } = panel();
    const slam = (state.rules.hero.melee.attack![BASIC_ATTACK] as BasicAttackSettings).combo!.hits.slam;
    const radius = knobs.details.find((t) => t.label === 'slam radius')!;
    const start = radius.get();
    radius.set(start + 1);
    action('Explosive').run();
    action('Reset all').run();
    expect([radius.get(), slam.radius]).toEqual([start, start]);
    expect(action('Default').pressed!()).toBe(true);
  });

  it('takes every part off U-7 and clears the floor\'s parts on Reset all', () => {
    const { action, state } = panel(() => {}, true);
    action('Drop blade').run();
    wearing(state, 'thrusters');
    expect([floorParts(state).length, wears(state, 'thrusters')]).toEqual([1, true]);
    action('Reset all').run();
    expect([floorParts(state).length, wears(state, 'thrusters')]).toEqual([0, false]);
  });

  it('puts U-7 back at level 1 with no machines on Reset all', () => {
    const { action, state } = panel(() => {}, true);
    action('Add loader').run();
    action('Level up').run();
    action('Level up').run();
    expect([state.hero.level, currentLevel(state).enemies.length]).toEqual([3, 1]);
    action('Reset all').run();
    expect([state.hero.level, currentLevel(state).enemies.length]).toEqual([1, 0]);
  });
});
