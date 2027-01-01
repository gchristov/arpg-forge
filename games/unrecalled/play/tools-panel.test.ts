import { describe, expect, it } from 'vitest';
import { LINK_LOOK, PUNCH_CHARGE, PUNCH_IMPACT, unrecalledLook } from '../art/look';
import { unrecalledContent } from '../content/world';
import { createGameState } from '../rules/setup';
import { currentLevel, type Command } from '../rules/state';
import { arenaCommand } from '../extensions/arena-switches';
import { energyOf } from '../extensions/energy';
import { floorParts, wears } from '../extensions/parts';
import { wearing } from '../extensions/parts-testing';
import { BASIC_ATTACK, type BasicAttackSettings } from '../extensions/basic-attack';
import { allySlots } from '../extensions/allies';
import { CameraTools, type CameraControl } from './camera-tools';
import { ToolsPanel } from './tools-panel';
import { FeelKnobs, feelTunables } from './tuning';

/** A renderer's camera without a renderer: the look it frames with, changed in place. */
function renderer(): CameraControl {
  const cameraSettings = { ...unrecalledLook.camera };
  return { cameraSettings, setCamera: (changes) => Object.assign(cameraSettings, changes) };
}

/** A Tools panel over a fresh arena, whose commands are carried out at once if `play` is set. */
function panel(showStats: (on: boolean) => void = () => {}, play = false) {
  const sent: Command[] = [];
  const state = createGameState(unrecalledContent(), 1);
  const knobs = new FeelKnobs(feelTunables(state, { ...PUNCH_IMPACT }, { ...PUNCH_CHARGE }, { ...LINK_LOOK }));
  const camera = new CameraTools(renderer());
  const send = (command: Command) => {
    sent.push(command);
    if (play) arenaCommand(state, command, []);
  };
  const tools = new ToolsPanel(state, send, knobs, camera, showStats);
  const action = (label: string) => [...tools.actions(), ...tools.footer()].find((a) => a.label === label)!;
  return { tools, sent, action, state, knobs };
}

const SWITCHES = ['Machines fight back', 'U-7 can\'t die', 'Machines can\'t die'];

/** What a panel shows of its switches, carriers and frame stats. */
function shownOf({ tools, action }: ReturnType<typeof panel>) {
  return {
    switches: SWITCHES.map((label) => action(label).pressed!()),
    cycles: tools.actions().filter((a) => a.label.startsWith('Carriers')).map((a) => a.label),
    frameStats: action('Frame stats').pressed!(),
  };
}

describe('the Tools panel', () => {
  it('flips the HUD between its styles, back to the first on Reset all', () => {
    const shown: string[] = [];
    const state = createGameState(unrecalledContent(), 1);
    const knobs = new FeelKnobs(feelTunables(state, { ...PUNCH_IMPACT }, { ...PUNCH_CHARGE }, { ...LINK_LOOK }));
    const tools = new ToolsPanel(state, () => {}, knobs, new CameraTools(renderer()), () => {}, {
      names: ['Kit', 'Hologram'], show: (name) => shown.push(name),
    });
    const style = () => tools.actions().find((a) => a.label.startsWith('HUD style'))!;
    expect(style().label).toBe('HUD style: Kit');
    style().run();
    expect([style().label, shown]).toEqual(['HUD style: Hologram', ['Hologram']]);
    tools.footer().find((a) => a.label === 'Reset all')!.run();
    expect([style().label, shown.at(-1)]).toEqual(['HUD style: Kit', 'Kit']);
  });

  it('sends every switch as it shows it and the carriers as play starts', () => {
    const { tools, sent, action } = panel();
    tools.start();
    expect(sent.map((c) => (c.type === 'arenaSwitch' ? c.name : c.type))).toEqual([
      'machinesFight', 'heroDeathless', 'machinesDeathless', 'arenaCarriers',
    ]);
    expect(sent.slice(0, 3).map((c) => c.type === 'arenaSwitch' && c.on)).toEqual(SWITCHES.map((label) => action(label).pressed!()));
  });

  it('starts at the game\'s defaults, whatever another panel was set to', () => {
    const defaults = shownOf(panel());
    const before = panel();
    before.action('Machines fight back').run();
    before.action('U-7 can\'t die').run();
    before.tools.actions().find((a) => a.label.startsWith('Carriers'))!.run();
    before.action('Frame stats').run();
    before.tools.tunables().find((t) => t.label.startsWith('pitch'))!.set(70);
    const shown: boolean[] = [];
    const after = panel((on) => shown.push(on));
    expect(shownOf(after)).toEqual(defaults);
    expect(shown).toEqual([false]);
    expect(after.tools.tunables().find((t) => t.label.startsWith('pitch'))!.get()).toBe(unrecalledLook.camera.pitch);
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
    const labels = [carriers.label];
    for (let i = 0; i < 4; i++) {
      carriers.run();
      labels.push(carriers.label);
    }
    expect(labels).toEqual(['Carriers: None', 'Carriers: 1 in 5', 'Carriers: 1 in 3', 'Carriers: All', 'Carriers: None']);
    expect(sent.map((c) => (c.type === 'arenaCarriers' ? c.every : null))).toEqual([5, 3, 1, 0]);
  });

  it('calls a tracker under Hunters', () => {
    const { sent, tools } = panel();
    const tracker = tools.actions().find((a) => a.label === 'Tracker')!;
    expect(tracker.group).toBe('Hunters');
    tracker.run();
    expect(sent).toEqual([{ type: 'callHunter', kind: 'tracker' }]);
  });

  it('calls a lancer under Hunters', () => {
    const { sent, tools } = panel();
    const lancer = tools.actions().find((a) => a.label === 'Lancer')!;
    expect(lancer.group).toBe('Hunters');
    lancer.run();
    expect(sent).toEqual([{ type: 'callHunter', kind: 'lancer' }]);
  });

  it('takes called hunters away on Reset all', () => {
    const { state, action } = panel(() => {}, true);
    const crowdKinds = currentLevel(state).enemies.map((e) => e.kind);
    action('Tracker').run();
    expect(currentLevel(state).enemies.some((e) => e.kind === 'tracker')).toBe(true);
    action('Reset all').run();
    expect(currentLevel(state).enemies.map((e) => e.kind)).toEqual(crowdKinds);
  });

  it('breaks the nearest machine, resets the crowds, sets U-7\'s level and drops or takes off parts by sending the arena\'s commands', () => {
    const { sent, action } = panel();
    const labels = [
      'Wreck nearest', 'Reset crowds', 'Level up', 'Level down',
      'Drop blade', 'Drop thrusters', 'Drop plating', 'Drop EMP', 'Break plating', 'Unequip all',
    ];
    for (const label of labels) action(label).run();
    expect(sent).toEqual([
      { type: 'wreckNearest' },
      { type: 'resetCrowds' },
      { type: 'shiftHeroLevel', by: 1 },
      { type: 'shiftHeroLevel', by: -1 },
      { type: 'dropPart', part: 'plasmaBlade' },
      { type: 'dropPart', part: 'thrusters' },
      { type: 'dropPart', part: 'plating' },
      { type: 'dropPart', part: 'palmBlast' },
      { type: 'breakPlating' },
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

  it('copies the arena\'s settings, the feel and the camera as JSON', () => {
    const { tools, action } = panel();
    action('U-7 can\'t die').run();
    const copied = JSON.parse(tools.json());
    expect(copied.arena).toEqual({
      machinesFight: action('Machines fight back').pressed!(), heroDeathless: true, machinesDeathless: action('Machines can\'t die').pressed!(),
      carriers: expect.any(String),
    });
    expect(copied.feel.preset).toBe('Default');
    expect(copied.camera.pitch).toBe(unrecalledLook.camera.pitch);
  });

  it('puts every setting back as the game starts on Reset all', () => {
    const shown: boolean[] = [];
    const before = panel((on) => shown.push(on));
    const { tools, sent, action } = before;
    const feel = tools.tunables().map((t) => t.get());
    const defaults = shownOf(before);
    action('Machines fight back').run();
    action('U-7 can\'t die').run();
    tools.actions().find((a) => a.label.startsWith('Carriers'))!.run();
    action('Frame stats').run();
    action('Heavy').run();
    tools.tunables().find((t) => t.label.startsWith('pitch'))!.set(70);
    sent.length = 0;
    action('Reset all').run();
    expect(tools.tunables().map((t) => t.get())).toEqual(feel);
    expect(shownOf(before)).toEqual(defaults);
    expect(shown[shown.length - 1]).toBe(false);
    expect(sent).toContainEqual({ type: 'arenaSwitch', name: 'heroDeathless', on: false });
    expect(sent.some((c) => c.type === 'arenaCarriers')).toBe(true);
  });

  it('has Details sliders for how long wrecks lie, what salvage gives, what a Link costs and the ally slots', () => {
    const { knobs, state } = panel();
    const labels = knobs.details.map((t) => t.label);
    expect(labels).toEqual(expect.arrayContaining(['wreck seconds', 'salvage energy', 'link energy', 'ally slots', 'ally slots per level']));
    const slots = knobs.details.find((t) => t.label === 'ally slots')!;
    const own = slots.get();
    slots.set(2);
    expect(allySlots(state)).toBe(2);
    slots.set(own);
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
    wearing(state, 'thrusters', 'plating');
    expect([floorParts(state).length, wears(state, 'thrusters'), wears(state, 'plating')]).toEqual([1, true, true]);
    action('Reset all').run();
    expect([floorParts(state).length, wears(state, 'thrusters'), wears(state, 'plating')]).toEqual([0, false, false]);
  });

  it('puts U-7 back at level 1 and the crowds as they started on Reset all', () => {
    const { action, state } = panel(() => {}, true);
    const level = currentLevel(state);
    const start = level.enemies.map((e) => [e.kind, e.x, e.y]);
    level.enemies[0]!.dead = true;
    level.enemies.splice(1, 1);
    level.enemies[2]!.x += 3;
    action('Level up').run();
    action('Level up').run();
    expect(state.hero.level).toBe(3);
    action('Reset all').run();
    expect(state.hero.level).toBe(1);
    expect(level.enemies.map((e) => [e.kind, e.x, e.y, e.dead])).toEqual(start.map((at) => [...at, false]));
  });

  it('refills U-7\'s energy and cools it on Reset all', () => {
    const { action, state } = panel(() => {}, true);
    const energy = energyOf(state);
    energy.maxEnergy = 100;
    energy.energy = 0;
    energy.overheated = true;
    action('Reset all').run();
    expect(energyOf(state)).toMatchObject({ energy: 100, overheated: false });
  });
});
