import type { Platform } from '../../../engine/platform/platform';
import type { TuningAction } from '../../../engine/ui/tuning-panel';
import { arenaSwitch } from '../extensions/arena-switches';
import type { ArenaSwitch, Command, GameState } from '../rules/state';

/** What each of the arena's switches is called on the panel. */
const SWITCH_LABELS: Record<ArenaSwitch, string> = {
  waves: 'Waves',
  machinesFight: 'Machines fight back',
  heroDeathless: 'U-7 can\'t die',
  machinesDeathless: 'Machines can\'t die',
};

const SWITCHES = Object.keys(SWITCH_LABELS) as ArenaSwitch[];

/** The machines the panel can add, by kind, with what their buttons say. */
const ADDS: Record<string, string> = { crawler: 'Add crawler', loader: 'Add loader', sentry: 'Add sentry' };

/** Where a switch is kept on the device. */
const savedAs = (name: ArenaSwitch): string => `arena.${name}`;
/** Where whether the frame stats show is kept on the device. */
const STATS_SAVED_AS = 'debug.stats';

/**
 * The arena's switches and buttons on `?debug`'s panel, each sending the arena's own command
 * (`extensions/arena-switches.ts`). The switches are kept on the device, every change as it's made, and sent again as
 * play starts, so the arena starts as it was left. Frame stats shows or hides the `?debug` overlay of frame timings,
 * hidden until it's turned on, and kept on the device too.
 */
export class ArenaPanel {
  /**
   * What each switch was last asked to be, shown as pressed or not, as kept on the device or else as the game starts:
   * the command takes effect on the next step.
   */
  private readonly on: Record<ArenaSwitch, boolean>;
  private stats: boolean;

  constructor(
    state: GameState,
    private readonly platform: Platform,
    private readonly send: (command: Command) => void,
    private readonly showStats: (on: boolean) => void = () => {},
  ) {
    this.on = Object.fromEntries(SWITCHES.map((name) => {
      const kept = platform.load(savedAs(name));
      return [name, kept === null ? arenaSwitch(state, name) : kept === 'on'];
    })) as Record<ArenaSwitch, boolean>;
    this.stats = platform.load(STATS_SAVED_AS) === 'on';
    showStats(this.stats);
  }

  /** Sends every switch as it was last asked to be, for play starting: commands sent before then aren't played. */
  start(): void {
    for (const name of SWITCHES) this.send({ type: 'arenaSwitch', name, on: this.on[name] });
  }

  /** A button per switch, pressed while it's on, then a button per machine to add, Break nearest and Clear machines. */
  actions(): TuningAction[] {
    return [
      ...SWITCHES.map((name) => ({
        label: SWITCH_LABELS[name],
        run: () => this.flip(name),
        pressed: () => this.on[name],
      })),
      ...Object.entries(ADDS).map(([kind, label]) => ({ label, run: () => this.send({ type: 'addMachine', kind }) })),
      { label: 'Break nearest', run: () => this.send({ type: 'breakNearest' }) },
      { label: 'Clear machines', run: () => this.send({ type: 'clearMachines' }) },
      { label: 'Frame stats', run: () => this.flipStats(), pressed: () => this.stats },
    ];
  }

  /** The switches, as JSON. */
  json(): string {
    return JSON.stringify(this.on, null, 2);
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
