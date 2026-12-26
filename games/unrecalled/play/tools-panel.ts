import type { Tunable, TuningAction } from '../../../engine/ui/tuning-panel';
import { arenaSwitch } from '../extensions/arena-switches';
import { EMP_MOUNTS, type EmpMount } from '../extensions/cannon-mount';
import { EMP_DELIVERIES, type EmpDelivery } from '../extensions/emp-cannon';
import { GROUND_PUNCHES, type GroundPunch } from '../extensions/seismic-effects';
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

/**
 * `?debug`'s Tools panel for setting the arena up to try a fight out, its buttons sending the arena's own commands
 * (`extensions/arena-switches.ts`): under Machines, adding a group of a kind in front of U-7, closing the panel so the
 * fight is in view, the group's size, breaking the nearest and clearing them away; under U-7, its level up and down;
 * under Parts, the plasma blade, the thrusters, plating or the EMP cannon dropped on the floor in front of U-7, the plating it wears
 * broken, every part it wears taken off, and every way of firing the EMP cycled through: the cannon on each mount
 * (`EMP_MOUNTS`), the seismic strike with each ground punch (`GROUND_PUNCHES`) and the palm blast; under Switches, how many added machines carry parts and the arena's
 * switches; under Feel, the feel presets, then the feel knobs and the camera's sliders (`CameraTools`); and at its
 * foot, Frame stats, which shows or hides `?debug`'s overlay of frame timings, Reset camera, and Reset all, which puts
 * everything back as the page started: the switches, carriers, group size and frame stats, every feel knob and Details
 * slider with the Default preset, the camera, U-7 at level 1 wearing nothing, no machines and no parts on the floor.
 * Nothing is kept on the device: every load starts from the game's defaults, the switches and the carriers as the arena
 * starts, a group of 1 and frame stats hidden.
 */
export class ToolsPanel {
  /** What each switch was last asked to be, shown as pressed or not: the command takes effect on the next step. */
  private readonly on: Record<ArenaSwitch, boolean>;
  private group: number;
  /** Which of `CARRIER_RATES` it's set to. */
  private carriers: number;
  private stats: boolean;
  /** The switches as the game starts, and every feel knob and detail setting as the panel was made, for Reset all. */
  private readonly ownSwitches: Record<ArenaSwitch, boolean>;
  private readonly ownKnobs: number[];
  private readonly ownDetails: number[];
  private readonly ownMount: EmpMount;
  private readonly ownPunch: GroundPunch;
  /** How the EMP was last asked to be delivered: the command takes effect on the next step. */
  private delivery: EmpDelivery = EMP_DELIVERIES[0];

  constructor(
    private readonly state: GameState,
    private readonly send: (command: Command) => void,
    private readonly knobs: FeelKnobs,
    private readonly camera: CameraTools,
    private readonly showStats: (on: boolean) => void = () => {},
    private readonly close: () => void = () => {},
    /** The EMP cannon's mount, cycled through by the Cannon mount button. */
    private readonly cannon: { mount: EmpMount } = { mount: EMP_MOUNTS[0] },
    /** The seismic strike's ground punch, cycled through by the Ground punch button. */
    private readonly seismic: { punch: GroundPunch } = { punch: GROUND_PUNCHES[0] },
  ) {
    this.ownMount = cannon.mount;
    this.ownPunch = seismic.punch;
    this.ownSwitches = Object.fromEntries(SWITCHES.map((name) => [name, arenaSwitch(state, name)])) as Record<ArenaSwitch, boolean>;
    this.ownKnobs = knobs.tunables().map((t) => t.get());
    this.ownDetails = knobs.details.map((t) => t.get());
    this.on = { ...this.ownSwitches };
    this.group = GROUP_SIZES[0]!;
    this.carriers = FIRST_CARRIER_RATE;
    this.stats = false;
    showStats(this.stats);
  }

  /**
   * Sends every switch, the carriers and the EMP's delivery as last asked to be, for play starting: the panel can be
   * used on the title screen, and commands sent before play starts aren't played.
   */
  start(): void {
    for (const name of SWITCHES) this.send({ type: 'arenaSwitch', name, on: this.on[name] });
    this.sendCarriers();
    this.sendDelivery();
  }

  /** The panel's buttons above the feel knobs, in order, each under its group's heading. */
  actions(): TuningAction[] {
    const groupSize = () => this.group;
    const carriers = () => CARRIER_RATES[this.carriers]!.label;
    const emp = () => {
      if (this.delivery === 'palm') return 'Palm blast';
      return this.delivery === 'seismic' ? `Seismic: ${this.seismic.punch}` : `Cannon: ${this.cannon.mount}`;
    };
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
      { label: 'Drop blade', group: 'Parts', run: () => this.send({ type: 'dropPart', part: 'plasmaBlade' }) },
      { label: 'Drop thrusters', group: 'Parts', run: () => this.send({ type: 'dropPart', part: 'thrusters' }) },
      { label: 'Drop plating', group: 'Parts', run: () => this.send({ type: 'dropPart', part: 'plating' }) },
      { label: 'Drop EMP cannon', group: 'Parts', run: () => this.send({ type: 'dropPart', part: 'empCannon' }) },
      { label: 'Break plating', group: 'Parts', run: () => this.send({ type: 'breakPlating' }) },
      { label: 'Unequip all', group: 'Parts', run: () => this.send({ type: 'takePartsOff' }) },
      {
        get label() {
          return `EMP: ${emp()}`;
        },
        group: 'Parts',
        run: () => this.nextEmp(),
      },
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
   * Puts everything back as the page started: the switches, carriers, group size and frame stats, every feel knob and
   * detail setting with the Default preset, the camera, U-7's level and the parts it wears, the machines and the parts
   * on the floor.
   */
  private resetAll(): void {
    for (const name of SWITCHES) {
      this.on[name] = this.ownSwitches[name];
      this.send({ type: 'arenaSwitch', name, on: this.on[name] });
    }
    this.group = GROUP_SIZES[0]!;
    this.carriers = FIRST_CARRIER_RATE;
    this.sendCarriers();
    this.cannon.mount = this.ownMount;
    this.seismic.punch = this.ownPunch;
    this.delivery = EMP_DELIVERIES[0];
    this.sendDelivery();
    if (this.stats) this.flipStats();
    // The knobs first, as each moves its detail settings, then every detail setting, those no knob moves among them.
    this.knobs.tunables().forEach((t, i) => t.set(this.ownKnobs[i]!));
    this.knobs.details.forEach((t, i) => t.set(this.ownDetails[i]!));
    this.knobs.preset = 'Default';
    this.camera.reset().run();
    const level = this.state.hero.level;
    if (level > 1) this.send({ type: 'shiftHeroLevel', by: 1 - level });
    this.send({ type: 'clearMachines' });
    this.send({ type: 'takePartsOff' });
    this.send({ type: 'clearFloorParts' });
  }

  private nextGroup(): void {
    this.group = GROUP_SIZES[(GROUP_SIZES.indexOf(this.group) + 1) % GROUP_SIZES.length]!;
  }

  /**
   * The next way of firing the EMP: the cannon on each of its mounts in turn, then the seismic strike with each ground
   * punch, then the palm blast.
   */
  private nextEmp(): void {
    if (this.delivery === 'cannon') {
      const next = EMP_MOUNTS.indexOf(this.cannon.mount) + 1;
      if (next < EMP_MOUNTS.length) {
        this.cannon.mount = EMP_MOUNTS[next]!;
        return;
      }
      this.delivery = 'seismic';
      this.seismic.punch = GROUND_PUNCHES[0];
      this.sendDelivery();
      return;
    }
    if (this.delivery === 'seismic') {
      const next = GROUND_PUNCHES.indexOf(this.seismic.punch) + 1;
      if (next < GROUND_PUNCHES.length) {
        this.seismic.punch = GROUND_PUNCHES[next]!;
        return;
      }
      this.delivery = 'palm';
      this.sendDelivery();
      return;
    }
    this.delivery = 'cannon';
    this.cannon.mount = EMP_MOUNTS[0];
    this.sendDelivery();
  }

  private sendDelivery(): void {
    this.send({ type: 'empDelivery', delivery: this.delivery });
  }

  private nextCarriers(): void {
    this.carriers = (this.carriers + 1) % CARRIER_RATES.length;
    this.sendCarriers();
  }

  private sendCarriers(): void {
    this.send({ type: 'arenaCarriers', every: CARRIER_RATES[this.carriers]!.every });
  }

  private flipStats(): void {
    this.stats = !this.stats;
    this.showStats(this.stats);
  }

  private flip(name: ArenaSwitch): void {
    this.on[name] = !this.on[name];
    this.send({ type: 'arenaSwitch', name, on: this.on[name] });
  }
}
