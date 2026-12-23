import type { Platform } from '../../../engine/platform/platform';
import type { TuningAction } from '../../../engine/ui/tuning-panel';
import { arenaSwitch } from '../extensions/arena-switches';
import type { ArenaSwitch, Command, GameState } from '../rules/state';
import type { FeelKnobs } from './tuning';

/** What each of the arena's switches is called on the panel. */
const SWITCH_LABELS: Record<ArenaSwitch, string> = {
  machinesFight: 'Machines fight back',
  allCarry: 'All carry parts',
  heroDeathless: 'U-7 can\'t die',
  machinesDeathless: 'Machines can\'t die',
};

const SWITCHES = Object.keys(SWITCH_LABELS) as ArenaSwitch[];

/** The machines the panel adds, by kind, with what their buttons say. */
export const ADDS: Record<string, string> = { crawler: 'Add crawler', loader: 'Add loader', sentry: 'Add sentry' };

/** How many machines of a kind one press adds, cycled through by the Group button. */
export const GROUP_SIZES = [1, 3, 5];

/** Where each setting is kept on the device. */
const savedAs = (name: ArenaSwitch): string => `arena.${name}`;
const GROUP_SAVED_AS = 'arena.group';
const STATS_SAVED_AS = 'debug.stats';

/**
 * `?debug`'s Tools panel for setting the arena up to try a fight out, its buttons sending the arena's own commands
 * (`extensions/arena-switches.ts`): under Machines, adding a group of a kind in front of U-7, the group's size,
 * breaking the nearest and clearing them away; under U-7, its level up and down; under Switches, the arena's switches;
 * under Feel, the feel presets; and at its foot, Frame stats, which shows or hides `?debug`'s overlay of frame timings.
 * The switches, the group's size and Frame stats are kept on the device, each change as it's made, and the switches
 * are sent again as play starts, so the arena starts as it was left. U-7's level isn't kept.
 */
export class ToolsPanel {
  /**
   * What each switch was last asked to be, shown as pressed or not, as kept on the device or else as the game starts:
   * the command takes effect on the next step.
   */
  private readonly on: Record<ArenaSwitch, boolean>;
  private group: number;
  private stats: boolean;

  constructor(
    state: GameState,
    private readonly platform: Platform,
    private readonly send: (command: Command) => void,
    private readonly knobs: FeelKnobs,
    private readonly showStats: (on: boolean) => void = () => {},
  ) {
    this.on = Object.fromEntries(SWITCHES.map((name) => {
      const kept = platform.load(savedAs(name));
      return [name, kept === null ? arenaSwitch(state, name) : kept === 'on'];
    })) as Record<ArenaSwitch, boolean>;
    const keptGroup = Number(platform.load(GROUP_SAVED_AS));
    this.group = GROUP_SIZES.includes(keptGroup) ? keptGroup : GROUP_SIZES[0]!;
    this.stats = platform.load(STATS_SAVED_AS) === 'on';
    showStats(this.stats);
  }

  /** Sends every switch as it was last asked to be, for play starting: commands sent before then aren't played. */
  start(): void {
    for (const name of SWITCHES) this.send({ type: 'arenaSwitch', name, on: this.on[name] });
  }

  /** The panel's buttons above the feel knobs, in order, each under its group's heading. */
  actions(): TuningAction[] {
    const groupSize = () => this.group;
    return [
      ...Object.entries(ADDS).map(([kind, label]) => ({
        label, group: 'Machines', run: () => this.send({ type: 'addMachine', kind, count: this.group }),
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
      ...SWITCHES.map((name) => ({
        label: SWITCH_LABELS[name], group: 'Switches', run: () => this.flip(name), pressed: () => this.on[name],
      })),
      ...this.knobs.presetActions().map((action) => ({ ...action, group: 'Feel' })),
    ];
  }

  /** The buttons at the panel's foot, beside Copy. */
  footer(): TuningAction[] {
    return [{ label: 'Frame stats', run: () => this.flipStats(), pressed: () => this.stats }];
  }

  /** The arena's switches and group size, and the feel knobs and every setting, as JSON. */
  json(): string {
    return JSON.stringify({ arena: { ...this.on, group: this.group }, feel: JSON.parse(this.knobs.json()) }, null, 2);
  }

  private nextGroup(): void {
    this.group = GROUP_SIZES[(GROUP_SIZES.indexOf(this.group) + 1) % GROUP_SIZES.length]!;
    this.platform.save(GROUP_SAVED_AS, String(this.group));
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
