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

/**
 * How many machines carry a part, cycled through by the Carriers button, each as every how manyth machine does
 * (`arenaCarriers`) and what the button says: None to start with.
 */
export const CARRIER_RATES: ReadonlyArray<{ every: number; label: string }> = [
  { every: 0, label: 'None' },
  { every: 5, label: '1 in 5' },
  { every: 3, label: '1 in 3' },
  { every: 1, label: 'All' },
];
const FIRST_CARRIER_RATE = 0;

/** The HUD's looks to try, by name, the first as the page starts, and showing one. */
export interface HudStyles {
  names: readonly string[];
  show(name: string): void;
}

/**
 * `?debug`'s Tools panel for setting the arena up to try a fight out, its buttons sending the arena's own commands
 * (`extensions/arena-switches.ts`): under Machines, breaking the nearest and bringing every crowd back as it started;
 * under Hunters, a tracker or a lancer called; under U-7, its level up and down;
 * under Gear, the plasma blade, the thrusters, plating or the palm blast dropped on the floor in front of U-7, the
 * plating it wears broken, and every part it wears taken off; under Switches, how many machines carry parts and the
 * arena's switches; under HUD, its style, flipping between the looks to try (`HudStyles`); under Feel, the feel presets, then the feel knobs and the camera's sliders (`CameraTools`); and at its
 * foot, Frame stats, which shows or hides `?debug`'s overlay of frame timings, Reset camera, and Reset all, which puts
 * everything back as the page started: the switches, carriers and frame stats, every feel knob and Details slider with
 * the Default preset, the camera, U-7 at level 1 wearing nothing with its energy full, the crowds as they started and no
 * parts on the floor. Nothing is kept on the device: every load starts from the game's defaults, the switches and the carriers as the arena
 * starts and frame stats hidden.
 */
export class ToolsPanel {
  /** What each switch was last asked to be, shown as pressed or not: the command takes effect on the next step. */
  private readonly on: Record<ArenaSwitch, boolean>;
  /** Which of `CARRIER_RATES` it's set to. */
  private carriers: number;
  private stats: boolean;
  /** Which of the HUD's styles it shows. */
  private hudStyle = 0;
  /** The switches as the game starts, and every feel knob and detail setting as the panel was made, for Reset all. */
  private readonly ownSwitches: Record<ArenaSwitch, boolean>;
  private readonly ownKnobs: number[];
  private readonly ownDetails: number[];

  constructor(
    private readonly state: GameState,
    private readonly send: (command: Command) => void,
    private readonly knobs: FeelKnobs,
    private readonly camera: CameraTools,
    private readonly showStats: (on: boolean) => void = () => {},
    private readonly hud: HudStyles = { names: [], show: () => {} },
  ) {
    this.ownSwitches = Object.fromEntries(SWITCHES.map((name) => [name, arenaSwitch(state, name)])) as Record<ArenaSwitch, boolean>;
    this.ownKnobs = knobs.tunables().map((t) => t.get());
    this.ownDetails = knobs.details.map((t) => t.get());
    this.on = { ...this.ownSwitches };
    this.carriers = FIRST_CARRIER_RATE;
    this.stats = false;
    showStats(this.stats);
  }

  /**
   * Sends every switch and the carriers as last asked to be, for play starting: the panel can be used on the title
   * screen, and commands sent before play starts aren't played.
   */
  start(): void {
    for (const name of SWITCHES) this.send({ type: 'arenaSwitch', name, on: this.on[name] });
    this.sendCarriers();
  }

  /** The panel's buttons above the feel knobs, in order, each under its group's heading. */
  actions(): TuningAction[] {
    const carriers = () => CARRIER_RATES[this.carriers]!.label;
    return [
      { label: 'Wreck nearest', group: 'Machines', run: () => this.send({ type: 'wreckNearest' }) },
      { label: 'Reset crowds', group: 'Machines', run: () => this.send({ type: 'resetCrowds' }) },
      { label: 'Tracker', group: 'Hunters', run: () => this.send({ type: 'callHunter', kind: 'tracker' }) },
      { label: 'Lancer', group: 'Hunters', run: () => this.send({ type: 'callHunter', kind: 'lancer' }) },
      { label: 'Armoured Crawler', group: 'Hunters', run: () => this.send({ type: 'callHunter', kind: 'armouredCrawler' }) },
      { label: 'Level up', group: 'U-7', run: () => this.send({ type: 'shiftHeroLevel', by: 1 }) },
      { label: 'Level down', group: 'U-7', run: () => this.send({ type: 'shiftHeroLevel', by: -1 }) },
      { label: 'Drop blade', group: 'Gear', run: () => this.send({ type: 'dropPart', part: 'plasmaBlade' }) },
      { label: 'Drop thrusters', group: 'Gear', run: () => this.send({ type: 'dropPart', part: 'thrusters' }) },
      { label: 'Drop plating', group: 'Gear', run: () => this.send({ type: 'dropPart', part: 'plating' }) },
      { label: 'Drop EMP', group: 'Gear', run: () => this.send({ type: 'dropPart', part: 'palmBlast' }) },
      { label: 'Break plating', group: 'Gear', run: () => this.send({ type: 'breakPlating' }) },
      { label: 'Unequip all', group: 'Gear', run: () => this.send({ type: 'takePartsOff' }) },
      {
        // Read afresh as the panel shows itself, so the button shows the rate it's set to.
        get label() {
          return `Carriers: ${carriers()}`;
        },
        group: 'Switches',
        run: () => this.nextCarriers(),
      },
      ...SWITCHES.map((name) => ({
        label: SWITCH_LABELS[name], group: 'Switches', run: () => this.flip(name), pressed: () => this.on[name],
      })),
      ...(this.hud.names.length > 1 ? [this.hudStyleAction()] : []),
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

  /** The arena's switches and carriers, the feel knobs and every setting, and the camera, as JSON. */
  json(): string {
    const arena = { ...this.on, carriers: CARRIER_RATES[this.carriers]!.label };
    return JSON.stringify({ arena, feel: JSON.parse(this.knobs.json()), camera: this.camera.values() }, null, 2);
  }

  /**
   * Puts everything back as the page started: the switches, carriers and frame stats, every feel knob and detail setting
   * with the Default preset, the camera, U-7's level, the parts it wears and its energy, the crowds and the parts on the
   * floor.
   */
  private resetAll(): void {
    for (const name of SWITCHES) {
      this.on[name] = this.ownSwitches[name];
      this.send({ type: 'arenaSwitch', name, on: this.on[name] });
    }
    this.carriers = FIRST_CARRIER_RATE;
    this.sendCarriers();
    if (this.stats) this.flipStats();
    this.showHudStyle(0);
    // The knobs first, as each moves its detail settings, then every detail setting, those no knob moves among them.
    this.knobs.tunables().forEach((t, i) => t.set(this.ownKnobs[i]!));
    this.knobs.details.forEach((t, i) => t.set(this.ownDetails[i]!));
    this.knobs.preset = 'Default';
    this.camera.reset().run();
    const level = this.state.hero.level;
    if (level > 1) this.send({ type: 'shiftHeroLevel', by: 1 - level });
    this.send({ type: 'resetCrowds' });
    this.send({ type: 'takePartsOff' });
    this.send({ type: 'clearFloorParts' });
    this.send({ type: 'refillEnergy' });
  }

  /** The HUD style button, showing the style it's set to and flipping to the next. */
  private hudStyleAction(): TuningAction {
    const name = () => this.hud.names[this.hudStyle]!;
    return {
      get label() {
        return `HUD style: ${name()}`;
      },
      group: 'HUD',
      run: () => this.showHudStyle((this.hudStyle + 1) % this.hud.names.length),
    };
  }

  private showHudStyle(index: number): void {
    this.hudStyle = index;
    if (this.hud.names.length > 0) this.hud.show(this.hud.names[index]!);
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
