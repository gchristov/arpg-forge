import type { Platform } from '../../../engine/platform/platform';
import type { Tunable, TuningAction } from '../../../engine/ui/tuning-panel';
import { arenaSwitch } from '../extensions/arena-switches';
import type { ArenaSwitch, Command, GameState } from '../rules/state';
import type { CameraTools } from './camera-tools';
import type { FeelKnobs } from './tuning';

/** What each of the arena's switches is called on the panel. */
const SWITCH_LABELS: Record<ArenaSwitch, string> = {
  machinesFight: 'Machines fight back',
  heroDeathless: 'U-7 can\'t die',
  machinesDeathless: 'Machines can\'t die',
};

const SWITCHES = Object.keys(SWITCH_LABELS) as ArenaSwitch[];

/** The machines the panel adds, by kind, with what their buttons say. */
export const ADDS: Record<string, string> = { crawler: 'Add crawler', loader: 'Add loader', sentry: 'Add sentry' };

/** How many machines of a kind one press adds, cycled through by the Group button. */
export const GROUP_SIZES = [1, 3, 5];

/**
 * How many added machines carry a part, cycled through by the Carriers button, each as every how manyth machine does
 * (`arenaCarriers`) and what the button says: 1 in 5 to start with.
 */
export const CARRIER_RATES: ReadonlyArray<{ every: number; label: string }> = [
  { every: 0, label: 'None' },
  { every: 5, label: '1 in 5' },
  { every: 3, label: '1 in 3' },
  { every: 1, label: 'All' },
];
const FIRST_CARRIER_RATE = 1;

/** Where each setting is kept on the device. */
const savedAs = (name: ArenaSwitch): string => `arena.${name}`;
const GROUP_SAVED_AS = 'arena.group';
const CARRIERS_SAVED_AS = 'arena.carriers';
const STATS_SAVED_AS = 'debug.stats';

/**
 * `?debug`'s Tools panel for setting the arena up to try a fight out, its buttons sending the arena's own commands
 * (`extensions/arena-switches.ts`): under Machines, adding a group of a kind in front of U-7, closing the panel so the
 * fight is in view, the group's size, breaking the nearest and clearing them away; under U-7, its level up and down;
 * under Switches, how many added machines carry parts and the arena's switches; under Feel, the feel presets, then
 * the feel knobs and the camera's sliders (`CameraTools`); and at its foot, Frame stats, which shows or hides
 * `?debug`'s overlay of frame timings, and Reset camera.
 * The switches, the carriers, the group's size and Frame stats are kept on the device, each change as it's made, and
 * the switches and the carriers are sent again as play starts, so the arena starts as it was left. U-7's level isn't kept.
 */
export class ToolsPanel {
  /**
   * What each switch was last asked to be, shown as pressed or not, as kept on the device or else as the game starts:
   * the command takes effect on the next step.
   */
  private readonly on: Record<ArenaSwitch, boolean>;
  private group: number;
  /** Which of `CARRIER_RATES` it's set to. */
  private carriers: number;
  private stats: boolean;
  /** The switches as the game starts, and every feel setting as the panel was made, for Reset all. */
  private readonly ownSwitches: Record<ArenaSwitch, boolean>;
  private readonly ownFeel: number[];

  constructor(
    state: GameState,
    private readonly platform: Platform,
    private readonly send: (command: Command) => void,
    private readonly knobs: FeelKnobs,
    private readonly camera: CameraTools,
    private readonly showStats: (on: boolean) => void = () => {},
    private readonly close: () => void = () => {},
  ) {
    this.ownSwitches = Object.fromEntries(SWITCHES.map((name) => [name, arenaSwitch(state, name)])) as Record<ArenaSwitch, boolean>;
    this.ownFeel = knobs.tunables().map((t) => t.get());
    this.on = Object.fromEntries(SWITCHES.map((name) => {
      const kept = platform.load(savedAs(name));
      return [name, kept === null ? arenaSwitch(state, name) : kept === 'on'];
    })) as Record<ArenaSwitch, boolean>;
    const keptGroup = Number(platform.load(GROUP_SAVED_AS));
    this.group = GROUP_SIZES.includes(keptGroup) ? keptGroup : GROUP_SIZES[0]!;
    const keptCarriers = CARRIER_RATES.findIndex((rate) => rate.label === platform.load(CARRIERS_SAVED_AS));
    this.carriers = keptCarriers === -1 ? FIRST_CARRIER_RATE : keptCarriers;
    this.stats = platform.load(STATS_SAVED_AS) === 'on';
    showStats(this.stats);
  }

  /** Sends every switch and the carriers as last asked to be, for play starting: commands sent before then aren't played. */
  start(): void {
    for (const name of SWITCHES) this.send({ type: 'arenaSwitch', name, on: this.on[name] });
    this.sendCarriers();
  }

  /** The panel's buttons above the feel knobs, in order, each under its group's heading. */
  actions(): TuningAction[] {
    const groupSize = () => this.group;
    const carriers = () => CARRIER_RATES[this.carriers]!.label;
    return [
      ...Object.entries(ADDS).map(([kind, label]) => ({
        label, group: 'Machines', run: () => {
          this.send({ type: 'addMachine', kind, count: this.group });
          this.close();
        },
      })),
      {
        // Read afresh as the panel shows itself, so the button shows the size it's set to.
        get label() {
          return `Group: ${groupSize()}`;
        },
        group: 'Machines',
        run: () => this.nextGroup(),
      },
      { label: 'Break nearest', group: 'Machines', run: () => this.send({ type: 'breakNearest' }) },
      { label: 'Clear machines', group: 'Machines', run: () => this.send({ type: 'clearMachines' }) },
      { label: 'Level up', group: 'U-7', run: () => this.send({ type: 'shiftHeroLevel', by: 1 }) },
      { label: 'Level down', group: 'U-7', run: () => this.send({ type: 'shiftHeroLevel', by: -1 }) },
      {
        get label() {
          return `Carriers: ${carriers()}`;
        },
        group: 'Switches',
        run: () => this.nextCarriers(),
      },
      ...SWITCHES.map((name) => ({
        label: SWITCH_LABELS[name], group: 'Switches', run: () => this.flip(name), pressed: () => this.on[name],
      })),
      ...this.knobs.presetActions().map((action) => ({ ...action, group: 'Feel' })),
    ];
  }

  /** The panel's sliders below its buttons: the feel knobs, then the camera's. */
  tunables(): Tunable[] {
    return [...this.knobs.tunables(), ...this.camera.tunables()];
  }

  /** The buttons at the panel's foot, beside Copy. */
  footer(): TuningAction[] {
    return [
      { label: 'Frame stats', run: () => this.flipStats(), pressed: () => this.stats },
      this.camera.reset(),
      { label: 'Reset all', run: () => this.resetAll() },
    ];
  }

  /** The arena's switches, carriers and group size, the feel knobs and every setting, and the camera, as JSON. */
  json(): string {
    const arena = { ...this.on, carriers: CARRIER_RATES[this.carriers]!.label, group: this.group };
    return JSON.stringify({ arena, feel: JSON.parse(this.knobs.json()), camera: this.camera.values() }, null, 2);
  }

  /**
   * Puts everything back as the game starts: the switches, carriers, group size and frame stats, every feel setting and
   * the camera, keeping that on the device.
   */
  private resetAll(): void {
    for (const name of SWITCHES) {
      this.on[name] = this.ownSwitches[name];
      this.platform.save(savedAs(name), this.on[name] ? 'on' : 'off');
      this.send({ type: 'arenaSwitch', name, on: this.on[name] });
    }
    this.group = GROUP_SIZES[0]!;
    this.platform.save(GROUP_SAVED_AS, String(this.group));
    this.carriers = FIRST_CARRIER_RATE;
    this.platform.save(CARRIERS_SAVED_AS, CARRIER_RATES[this.carriers]!.label);
    this.sendCarriers();
    if (this.stats) this.flipStats();
    this.knobs.tunables().forEach((t, i) => t.set(this.ownFeel[i]!));
    this.knobs.choose('Default');
    this.camera.reset().run();
  }

  private nextGroup(): void {
    this.group = GROUP_SIZES[(GROUP_SIZES.indexOf(this.group) + 1) % GROUP_SIZES.length]!;
    this.platform.save(GROUP_SAVED_AS, String(this.group));
  }

  private nextCarriers(): void {
    this.carriers = (this.carriers + 1) % CARRIER_RATES.length;
    this.platform.save(CARRIERS_SAVED_AS, CARRIER_RATES[this.carriers]!.label);
    this.sendCarriers();
  }

  private sendCarriers(): void {
    this.send({ type: 'arenaCarriers', every: CARRIER_RATES[this.carriers]!.every });
  }

  private flipStats(): void {
    this.stats = !this.stats;
    this.platform.save(STATS_SAVED_AS, this.stats ? 'on' : 'off');
    this.showStats(this.stats);
  }

  private flip(name: ArenaSwitch): void {
    this.on[name] = !this.on[name];
    this.platform.save(savedAs(name), this.on[name] ? 'on' : 'off');
    this.send({ type: 'arenaSwitch', name, on: this.on[name] });
  }
}
