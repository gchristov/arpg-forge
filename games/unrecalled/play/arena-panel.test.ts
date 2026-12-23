import { describe, expect, it } from 'vitest';
import type { Platform } from '../../../engine/platform/platform';
import { unrecalledContent } from '../content/world';
import { createGameState } from '../rules/setup';
import type { Command } from '../rules/state';
import { ArenaPanel } from './arena-panel';

/** A device that keeps what it's given, starting with `kept`. */
function device(kept: Record<string, string> = {}): Platform & { kept: Record<string, string> } {
  return { kept, load: (key) => kept[key] ?? null, save: (key, value) => void (kept[key] = value) };
}

function panel(kept: Record<string, string> = {}) {
  const sent: Command[] = [];
  const platform = device(kept);
  const arena = new ArenaPanel(createGameState(unrecalledContent(), 1), platform, (command) => sent.push(command));
  const action = (label: string) => arena.actions().find((a) => a.label === label)!;
  return { arena, sent, platform, action };
}

describe('the arena panel', () => {
  it('shows each switch as the game starts, with nothing kept on the device, and sends them all as play starts', () => {
    const { arena, sent, action } = panel();
    expect(['Waves', 'Machines fight back', 'U-7 can\'t die', 'Machines can\'t die'].map((label) => action(label).pressed!()))
      .toEqual([true, true, false, false]);
    arena.start();
    expect(sent).toEqual([
      { type: 'arenaSwitch', name: 'waves', on: true },
      { type: 'arenaSwitch', name: 'machinesFight', on: true },
      { type: 'arenaSwitch', name: 'heroDeathless', on: false },
      { type: 'arenaSwitch', name: 'machinesDeathless', on: false },
    ]);
  });

  it('starts each switch as kept on the device', () => {
    const { arena, sent, action } = panel({ 'arena.waves': 'off', 'arena.heroDeathless': 'on' });
    expect([action('Waves').pressed!(), action('U-7 can\'t die').pressed!()]).toEqual([false, true]);
    arena.start();
    expect(sent.filter((c) => c.type === 'arenaSwitch' && (c.name === 'waves' || c.name === 'heroDeathless'))).toEqual([
      { type: 'arenaSwitch', name: 'waves', on: false },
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

  it('adds each kind of machine, breaks the nearest and clears them all by sending the arena\'s commands', () => {
    const { sent, action } = panel();
    for (const label of ['Add crawler', 'Add loader', 'Add sentry', 'Break nearest', 'Clear machines']) action(label).run();
    expect(sent).toEqual([
      { type: 'addMachine', kind: 'crawler' },
      { type: 'addMachine', kind: 'loader' },
      { type: 'addMachine', kind: 'sentry' },
      { type: 'breakNearest' },
      { type: 'clearMachines' },
    ]);
  });

  it('shows the frame stats as kept on the device, on at first, and hides them on a press, keeping that', () => {
    const shown: boolean[] = [];
    const platform = device();
    const arena = new ArenaPanel(createGameState(unrecalledContent(), 1), platform, () => {}, (on) => shown.push(on));
    const stats = arena.actions().find((a) => a.label === 'Frame stats')!;
    expect([shown, stats.pressed!()]).toEqual([[true], true]);
    stats.run();
    expect([shown, stats.pressed!(), platform.kept['debug.stats']]).toEqual([[true, false], false, 'off']);
    const again: boolean[] = [];
    new ArenaPanel(createGameState(unrecalledContent(), 1), platform, () => {}, (on) => again.push(on));
    expect(again).toEqual([false]);
  });
});
