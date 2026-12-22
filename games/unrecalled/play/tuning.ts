import { inGroup, tunable, type Tunable, type TuningAction } from '../../../engine/ui/tuning-panel';
import { BASIC_ATTACK, type BasicAttackSettings } from '../extensions/basic-attack';
import type { ComboSettings, HitKind } from '../extensions/combo';
import type { DashSettings } from '../extensions/dash';
import type { LinkSettings } from '../extensions/link';
import type { LinkLook } from '../extensions/link-effects';
import type { PunchChargeLook } from '../extensions/punch-charge';
import type { PunchImpactLook } from '../extensions/punch-impact';
import { unrecalled } from '../extensions/unrecalled-state';
import { LAB, LAB_MACHINE } from '../levels/lab';
import type { Command, GameState } from '../rules/state';

/**
 * The numbers of how fighting feels that `?debug`'s tuning panel changes live, in the state's own rules, so a change
 * takes effect from the next step: U-7's basic attack, its walking and dash, and the feel lab's machine. U-7's walk
 * speed is its own, set from its rules as it starts. Under Charge, how the fist glows and crackles as it winds up
 * (`charge`), from the next swing. Under Impact, how hard a blow lands: its look (`impact`), from the small EMP's dome
 * to the machine's flash, from the next swing, and in its rules U-7's step into the blow and recoil, and
 * the machine's knock-back. Under Combo, the combo's time scale (higher is slower), blade reach, finisher power and reset time, and under Combo
 * hits each hit's wind-up, reach and damage and the slam's radius, from the next swing. Under Parts, whether a carrier
 * killed before it's Linked loses its part or drops it in its wreck, from the next kill. Under Link, how fast U-7 rushes up to the
 * machine and from how far off it stops to drive in, how long it draws back and drives its hand in, how sharply the drive speeds up (the ease-in's power), and how hard the view is kicked and
 * how bright the flash is as the hand goes in, from the next Link.
 */
export function feelTunables(state: GameState, impact: PunchImpactLook, charge: PunchChargeLook, link: LinkLook): Tunable[] {
  const { hero, rules } = state;
  const attack = rules.hero.melee.attack?.[BASIC_ATTACK] as BasicAttackSettings | undefined;
  const dash = rules.hero.moves?.dash as DashSettings | undefined;
  const linking = rules.hero.moves?.link as LinkSettings | undefined;
  const machine = rules.enemies[LAB_MACHINE];
  return [
    ...(attack
      ? inGroup('Attack', [
          tunable('swing seconds', attack, 'swingSeconds', { min: 0.15, max: 2, step: 0.01 }),
          tunable('wind-up seconds', attack, 'windUp', { min: 0, max: 1, step: 0.01 }),
          tunable('swing rooted', attack, 'rooted', { min: 0, max: 0.6, step: 0.01 }),
          tunable('reach', attack, 'reach', { min: 0.05, max: 1.5, step: 0.01 }),
          tunable('aim range', attack.aim, 'range', { min: 0.5, max: 8, step: 0.1 }),
          tunable('swing arc', attack, 'arc', { min: 30, max: 360, step: 5 }),
          tunable('swing damage x', attack, 'power', { min: 0.2, max: 5, step: 0.1 }),
        ])
      : []),
    ...inGroup('Movement', [tunable('walk speed', hero, 'speed', { min: 1, max: 8, step: 0.1 })]),
    ...(dash
      ? inGroup('Movement', [
          tunable('dash distance', dash, 'distance', { min: 0.5, max: 6, step: 0.1 }),
          tunable('dash speed', dash, 'speed', { min: 4, max: 40, step: 0.5 }),
          tunable('dash cooldown', dash, 'cooldown', { min: 0, max: 3, step: 0.05 }),
        ])
      : []),
    ...(machine
      ? inGroup('Lab machine', [
          tunable('machine walk speed', machine, 'speed', { min: 0, max: 5, step: 0.1 }),
          tunable('machine attack cooldown', machine, 'cooldown', { min: 0.2, max: 5, step: 0.05 }),
          // One number for its hit, in place of the range a hit's damage is rolled from.
          {
            label: 'machine damage per hit', min: 0, max: 60, step: 1,
            get: () => Math.round((machine.damage[0] + machine.damage[1]) / 2),
            set: (v: number) => (machine.damage = [v, v]),
          },
        ])
      : []),
    ...inGroup('Charge', [
      tunable('fist glow', charge, 'fistGlow', { min: 0, max: 4, step: 0.05 }),
      tunable('charge arcs', charge, 'arcs', { min: 0, max: 20, step: 1 }),
      tunable('charge arc length', charge, 'arcLength', { min: 0, max: 1.2, step: 0.01 }),
      tunable('charge flicker', charge, 'flicker', { min: 0, max: 1, step: 0.05 }),
      tunable('charge sparks', charge, 'windUpSparks', { min: 0, max: 40, step: 1 }),
      tunable('discharge bolt', charge, 'discharge', { min: 0, max: 3, step: 0.05 }),
    ]),
    ...inGroup('Impact', [
      tunable('dome size', impact, 'domeSize', { min: 0, max: 4, step: 0.05 }),
      tunable('dome brightness', impact, 'domeBrightness', { min: 0, max: 5, step: 0.05 }),
      tunable('strike bolts', impact, 'strikes', { min: 0, max: 12, step: 1 }),
      tunable('arc count', impact, 'arcs', { min: 0, max: 20, step: 1 }),
      tunable('spark count', impact, 'sparks', { min: 0, max: 120, step: 1 }),
      tunable('dust', impact, 'dust', { min: 0, max: 3, step: 0.05 }),
      tunable('screen kick', impact, 'screenKick', { min: 0, max: 1, step: 0.01 }),
      tunable('screen shake', impact, 'screenShake', { min: 0, max: 1, step: 0.01 }),
      ...(attack
        ? [
            tunable('step-in', attack, 'stepIn', { min: 0, max: 0.6, step: 0.01 }),
            tunable('U-7 recoil', attack, 'recoil', { min: 0, max: 0.6, step: 0.01 }),
            tunable('machine knock-back', attack, 'knockback', { min: 0, max: 4, step: 0.05 }),
          ]
        : []),
      tunable('machine jolt', impact, 'jolt', { min: 0, max: 8, step: 0.05 }),
      tunable('machine flash', impact, 'machineFlash', { min: 0, max: 8, step: 0.1 }),
    ]),
    ...(attack?.combo ? comboTunables(attack.combo) : []),
    ...(linking
      ? inGroup('Link', [
          tunable('rush speed', linking, 'rushSpeed', { min: 1, max: 40, step: 0.5 }),
          tunable('drive from', linking, 'driveFrom', { min: 0, max: 3, step: 0.05 }),
          tunable('anticipation seconds', linking, 'windUpSeconds', { min: 0, max: 0.6, step: 0.01 }),
          tunable('reach seconds', linking, 'lungeSeconds', { min: 0.05, max: 1, step: 0.01 }),
          tunable('acceleration', linking, 'drive', { min: 1, max: 6, step: 0.1 }),
          tunable('impact kick', link, 'impactKick', { min: 0, max: 0.6, step: 0.01 }),
          tunable('impact flash', link, 'impactFlash', { min: 0, max: 4, step: 0.05 }),
        ])
      : []),
  ];
}

/**
 * In the feel lab, buttons sending the lab's own commands: Calm machine, pressed while its machine is held calm, and
 * Break it, which brings the machine down to just under broken. None on other levels.
 */
export function labActions(state: GameState, send: (command: Command) => void): TuningAction[] {
  if (state.levelId !== LAB) return [];
  // The command takes effect on the next step, so the button shows what was asked for rather than waiting for it.
  let calm = unrecalled(state).labCalm;
  return [
    {
      label: 'Calm machine',
      run: () => {
        calm = !calm;
        send({ type: 'calmLab', on: calm });
      },
      pressed: () => calm,
    },
    { label: 'Break it', run: () => send({ type: 'breakLabMachine' }) },
  ];
}

/** What the combo's hits are called on the panel. */
const HIT_NAMES: Record<Exclude<HitKind, 'punch'>, string> = {
  hook: 'hook', slashA: 'slash', sweepB: 'sweep', slamC: 'slam',
};

function comboTunables(combo: ComboSettings): Tunable[] {
  const hits = Object.keys(HIT_NAMES) as Array<keyof typeof HIT_NAMES>;
  const { slamC } = combo.hits;
  return [
    ...inGroup('Combo', [
      tunable('combo time ×', combo, 'timeScale', { min: 0.2, max: 4, step: 0.01 }),
      tunable('blade reach', combo, 'bladeReach', { min: 0.1, max: 3, step: 0.01 }),
      tunable('finisher power', combo, 'finisherPower', { min: 0.2, max: 4, step: 0.01 }),
      tunable('reset time', combo, 'resetAfter', { min: 0.1, max: 3, step: 0.05 }),
    ]),
    ...inGroup('Combo hits', [
      ...hits.flatMap((kind) => [
        tunable(`${HIT_NAMES[kind]} wind-up`, combo.hits[kind], 'windUp', { min: 0, max: 1.5, step: 0.01 }),
        tunable(`${HIT_NAMES[kind]} reach`, combo.hits[kind], 'reach', { min: 0.05, max: 3, step: 0.01 }),
        tunable(`${HIT_NAMES[kind]} damage x`, combo.hits[kind], 'power', { min: 0.2, max: 8, step: 0.1 }),
      ]),
      ...(slamC.radius !== undefined ? [tunable('slam radius', slamC as { radius: number }, 'radius', { min: 0.3, max: 4, step: 0.05 })] : []),
    ]),
  ];
}

export type FeelKnob = 'speed' | 'weight' | 'flash' | 'reach' | 'tempo' | 'bladeReach' | 'finisherPower' | 'resetTime';

/**
 * The few big knobs shown above the detail sliders, each moving the detail settings it lists, by their labels in
 * `feelTunables`, to their starting values times the knob; a knob that `shortens` divides them instead, so turning it
 * up makes them quicker. The combo's knobs show under their own heading.
 */
export const FEEL_KNOBS: Record<FeelKnob, { label: string; settings: readonly string[]; shortens?: true; group?: string }> = {
  speed: { label: 'Speed', settings: ['swing seconds', 'wind-up seconds', 'dash cooldown'], shortens: true },
  weight: {
    label: 'Weight',
    settings: ['machine knock-back', 'screen kick', 'screen shake', 'step-in', 'U-7 recoil', 'machine jolt'],
  },
  flash: {
    label: 'Flash',
    settings: [
      'dome size', 'dome brightness', 'strike bolts', 'arc count', 'spark count', 'dust',
      'fist glow', 'charge arcs', 'charge arc length', 'charge sparks', 'discharge bolt', 'machine flash',
    ],
  },
  reach: { label: 'Reach', settings: ['reach', 'aim range'] },
  tempo: { label: 'Tempo', settings: ['combo time ×'], shortens: true, group: 'Combo' },
  bladeReach: { label: 'Blade reach', settings: ['blade reach'], group: 'Combo' },
  finisherPower: { label: 'Finisher power', settings: ['finisher power'], group: 'Combo' },
  resetTime: { label: 'Reset time', settings: ['reset time'], group: 'Combo' },
};

const KNOBS = Object.keys(FEEL_KNOBS) as FeelKnob[];

const mapKnobs = <T>(f: (knob: FeelKnob) => T): Record<FeelKnob, T> =>
  Object.fromEntries(KNOBS.map((knob) => [knob, f(knob)])) as Record<FeelKnob, T>;

export const KNOB_RANGE = { min: 0.25, max: 2.5, step: 0.05 };

/** Buttons that set the punch's four knobs at once. */
export const FEEL_PRESETS: Record<string, Partial<Record<FeelKnob, number>>> = {
  Snappy: { speed: 1.6, weight: 0.6, flash: 0.8, reach: 1 },
  Default: { speed: 1, weight: 1, flash: 1, reach: 1 },
  Heavy: { speed: 0.75, weight: 1.8, flash: 1.2, reach: 1 },
  Explosive: { speed: 1, weight: 1.4, flash: 2.2, reach: 1 },
};

/**
 * The feel knobs over a set of detail tunables, scaling each setting from its value when they're made; and the preset
 * last chosen, until a knob moves on its own. Counts stay whole.
 */
export class FeelKnobs {
  private readonly values: Record<FeelKnob, number> = mapKnobs(() => 1);
  private readonly moves: Record<FeelKnob, Array<{ setting: Tunable; start: number }>>;
  preset: string | null = 'Default';

  constructor(private readonly details: readonly Tunable[]) {
    const byLabel = new Map(details.map((t) => [t.label, t]));
    this.moves = mapKnobs((knob) =>
      FEEL_KNOBS[knob].settings.flatMap((label) => {
        const setting = byLabel.get(label);
        return setting ? [{ setting, start: setting.get() }] : [];
      }),
    );
  }

  get(knob: FeelKnob): number {
    return this.values[knob];
  }

  set(knob: FeelKnob, value: number): void {
    this.turn(knob, value);
    this.preset = null;
  }

  choose(preset: string): void {
    const knobs = FEEL_PRESETS[preset];
    if (!knobs) return;
    for (const knob of KNOBS) {
      const value = knobs[knob];
      if (value !== undefined) this.turn(knob, value);
    }
    this.preset = preset;
  }

  /** The knobs as sliders, each shown as ×1.0. */
  tunables(): Tunable[] {
    return KNOBS.map((knob) => ({
      label: FEEL_KNOBS[knob].label,
      ...(FEEL_KNOBS[knob].group ? { group: FEEL_KNOBS[knob].group } : {}),
      ...KNOB_RANGE,
      get: () => this.get(knob),
      set: (value: number) => this.set(knob, value),
      format: (value: number) => `×${value.toFixed(2).replace(/0$/, '')}`,
    }));
  }

  /** A button per preset, pressed while it's the one chosen. */
  presetActions(): TuningAction[] {
    return Object.keys(FEEL_PRESETS).map((preset) => ({
      label: preset,
      run: () => this.choose(preset),
      pressed: () => this.preset === preset,
    }));
  }

  /** The knobs, the preset and every detail setting, as JSON. */
  json(): string {
    const knobs = Object.fromEntries(KNOBS.map((knob) => [knob, this.values[knob]]));
    const details = Object.fromEntries(this.details.map((t) => [t.label, t.get()]));
    return JSON.stringify({ preset: this.preset, knobs, details }, null, 2);
  }

  private turn(knob: FeelKnob, value: number): void {
    this.values[knob] = value;
    const factor = FEEL_KNOBS[knob].shortens ? 1 / value : value;
    for (const { setting, start } of this.moves[knob]) {
      const scaled = start * factor;
      setting.set(setting.step >= 1 ? Math.round(scaled) : scaled);
    }
  }
}
