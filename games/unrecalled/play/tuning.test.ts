import { describe, expect, it } from 'vitest';
import { groupRuns, shownValue, type Tunable } from '../../../engine/ui/tuning-panel';
import { HIT_LOOKS, SLAM } from '../art/combo-look';
import { LINK_LOOK, PUNCH_CHARGE, PUNCH_IMPACT } from '../art/look';
import { unrecalledContent } from '../content/world';
import { BASIC_ATTACK, type BasicAttackSettings } from '../extensions/basic-attack';
import { LINK_MOVE, type LinkSettings } from '../extensions/link';
import type { LinkLook } from '../extensions/link-effects';
import type { PunchChargeLook } from '../extensions/punch-charge';
import type { PunchImpactLook } from '../extensions/punch-impact';
import { createGameState } from '../rules/setup';
import { FEEL_KNOBS, FEEL_PRESETS, FeelKnobs, feelTunables, KNOB_RANGE, type FeelKnob } from './tuning';

describe('the tuning panel', () => {
  it('lists the wind-up and reach of the basic attack, changing its rules in place', () => {
    const state = createGameState(unrecalledContent(), 1);
    const tunables = feelTunables(state, { ...PUNCH_IMPACT }, { ...PUNCH_CHARGE }, { ...LINK_LOOK });
    const settings = state.rules.hero.melee.attack![BASIC_ATTACK] as BasicAttackSettings;
    const windUp = tunables.find((t) => t.label === 'wind-up seconds')!;
    const reach = tunables.find((t) => t.label === 'reach')!;
    expect([windUp.min, windUp.max, reach.min, reach.max]).toEqual([0, 1, 0.05, 1.5]);
    const before = { ...settings };
    windUp.set(0.3);
    reach.set(0.8);
    expect([settings.windUp, settings.reach]).toEqual([0.3, 0.8]);
    Object.assign(settings, before);
  });

  it('lists how hard a blow lands under Impact, each slider from 0, changing the look and the rules in place', () => {
    const state = createGameState(unrecalledContent(), 1);
    const impact: PunchImpactLook = { ...PUNCH_IMPACT };
    const tunables = feelTunables(state, impact, { ...PUNCH_CHARGE }, { ...LINK_LOOK });
    const group = groupRuns(tunables).find((run) => run.group === 'Impact')!;
    expect(group.tunables.map((t) => t.label)).toEqual([
      'dome size', 'dome brightness', 'strike bolts', 'arc count', 'spark count', 'dust', 'screen kick',
      'screen shake', 'step-in', 'U-7 recoil', 'machine knock-back', 'machine jolt', 'machine flash',
    ]);
    for (const t of group.tunables) {
      expect(t.min).toBe(0);
      // Room to push each well past where it starts.
      expect(t.max, t.label).toBeGreaterThanOrEqual(2 * t.get());
    }
    const set = (label: string, value: number) => tunables.find((t) => t.label === label)!.set(value);
    const settings = state.rules.hero.melee.attack![BASIC_ATTACK] as BasicAttackSettings;
    const before = { ...settings };
    set('spark count', 0);
    set('strike bolts', 7);
    set('dome size', 2);
    set('dust', 0);
    set('screen shake', 0.6);
    set('machine jolt', 2.5);
    set('step-in', 0.3);
    set('U-7 recoil', 0.2);
    expect([impact.sparks, impact.strikes, impact.domeSize, impact.dust, impact.screenShake, impact.jolt]).toEqual([0, 7, 2, 0, 0.6, 2.5]);
    expect([settings.stepIn, settings.recoil]).toEqual([0.3, 0.2]);
    Object.assign(settings, before);
  });

  it('lists how the fist crackles under Charge, each slider from 0, changing the look in place', () => {
    const state = createGameState(unrecalledContent(), 1);
    const charge: PunchChargeLook = { ...PUNCH_CHARGE };
    const tunables = feelTunables(state, { ...PUNCH_IMPACT }, charge, { ...LINK_LOOK });
    const group = groupRuns(tunables).find((run) => run.group === 'Charge')!;
    expect(group.tunables.map((t) => t.label)).toEqual([
      'fist glow', 'charge arcs', 'charge arc length', 'charge flicker', 'charge sparks', 'discharge bolt',
    ]);
    for (const t of group.tunables) expect([t.label, t.min]).toEqual([t.label, 0]);
    expect(group.tunables.find((t) => t.label === 'charge flicker')!.max).toBe(1);
    group.tunables.find((t) => t.label === 'charge arcs')!.set(12);
    group.tunables.find((t) => t.label === 'discharge bolt')!.set(0);
    expect([charge.arcs, charge.discharge]).toEqual([12, 0]);
  });

  it('lists Link\'s rush, drive and impact under Link, changing its rules and look in place', () => {
    const state = createGameState(unrecalledContent(), 1);
    const look: LinkLook = { ...LINK_LOOK };
    const tunables = feelTunables(state, { ...PUNCH_IMPACT }, { ...PUNCH_CHARGE }, look);
    const group = groupRuns(tunables).find((run) => run.group === 'Link')!;
    expect(group.tunables.map((t) => t.label)).toEqual([
      'rush speed', 'drive from', 'anticipation seconds', 'reach seconds', 'acceleration', 'impact kick', 'impact flash',
    ]);
    for (const t of group.tunables) {
      expect(t.max, t.label).toBeGreaterThanOrEqual(2 * t.get());
      expect(t.min, t.label).toBeLessThanOrEqual(t.get());
    }
    const settings = state.rules.hero.moves![LINK_MOVE] as LinkSettings;
    const before = { ...settings };
    try {
      const set = (label: string, value: number) => group.tunables.find((t) => t.label === label)!.set(value);
      set('rush speed', 20);
      set('drive from', 1.2);
      set('anticipation seconds', 0.3);
      set('reach seconds', 0.4);
      set('acceleration', 4);
      set('impact kick', 0.3);
      set('impact flash', 2);
      expect([settings.rushSpeed, settings.driveFrom, settings.windUpSeconds, settings.lungeSeconds, settings.drive, look.impactKick, look.impactFlash])
        .toEqual([20, 1.2, 0.3, 0.4, 4, 0.3, 2]);
    } finally {
      Object.assign(settings, before);
    }
  });
});

describe('the combo on the tuning panel', () => {
  const combo = (state: ReturnType<typeof createGameState>) =>
    (state.rules.hero.melee.attack![BASIC_ATTACK] as BasicAttackSettings).combo!;

  it('lists the combo\'s time scale, blade reach, finisher power and reset time under Combo, changing its rules in place', () => {
    const state = createGameState(unrecalledContent(), 1);
    const tunables = feelTunables(state, { ...PUNCH_IMPACT }, { ...PUNCH_CHARGE }, { ...LINK_LOOK });
    const group = groupRuns(tunables).find((run) => run.group === 'Combo')!;
    expect(group.tunables.map((t) => t.label)).toEqual(['combo time ×', 'blade reach', 'blade power', 'finisher power', 'reset time']);
    const settings = combo(state);
    const before = { ...settings };
    try {
      group.tunables.find((t) => t.label === 'reset time')!.set(1.5);
      expect(settings.resetAfter).toBe(1.5);
    } finally {
      Object.assign(settings, before);
    }
  });

  it('lists each hit\'s knock-back under Combo hits, which the Weight knob moves too, and the press buffer under Attack', () => {
    const state = createGameState(unrecalledContent(), 1);
    const tunables = feelTunables(state, { ...PUNCH_IMPACT }, { ...PUNCH_CHARGE }, { ...LINK_LOOK });
    const hits = groupRuns(tunables).find((run) => run.group === 'Combo hits')!.tunables.map((t) => t.label);
    expect(hits).toEqual(expect.arrayContaining(['hook knock-back', 'slam knock-back']));
    expect(FEEL_KNOBS.weight.settings).toEqual(expect.arrayContaining(['hook knock-back', 'slam knock-back']));
    const attack = groupRuns(tunables).find((run) => run.group === 'Attack')!.tunables;
    const buffer = attack.find((t) => t.label === 'press buffer')!;
    const settings = state.rules.hero.melee.attack![BASIC_ATTACK] as BasicAttackSettings;
    const before = settings.buffer;
    try {
      expect(buffer.get()).toBe(0.25);
      buffer.set(0.1);
      expect(settings.buffer).toBe(0.1);
    } finally {
      settings.buffer = before;
    }
  });

  it('lists each hit\'s look under its own heading, and the slam\'s cracks and push-in under its, changing them in place', () => {
    const state = createGameState(unrecalledContent(), 1);
    const hits = structuredClone(HIT_LOOKS);
    const slam = { ...SLAM };
    const tunables = feelTunables(state, { ...PUNCH_IMPACT }, { ...PUNCH_CHARGE }, { ...LINK_LOOK }, { hits, slam });
    const groups = groupRuns(tunables);
    const labels = (group: string) => groups.find((run) => run.group === group)!.tunables.map((t) => t.label);
    const look = (name: string, reaction: string) => [
      `${name} dome size ×`, `${name} dome brightness ×`, `${name} kick ×`, `${name} shake ×`, `${name} sparks ×`,
      `${name} arcs ×`, `${name} flash ×`, `${name} charge glow ×`, `${name} charge brightness ×`, `${name} whiteness`,
      `${name} ${reaction} strength ×`, `${name} ${reaction} seconds`,
    ];
    expect(labels('Jab look')).toEqual(look('jab', 'flinch'));
    expect(labels('Hook look')).toEqual(look('hook', 'turn'));
    expect(labels('Slam look')).toEqual([...look('slam', 'stagger'), 'cracks size ×', 'cracks seconds', 'push-in', 'push-in seconds']);
    for (const t of tunables) {
      expect(t.min, t.label).toBeLessThanOrEqual(t.get());
      expect(t.max, t.label).toBeGreaterThanOrEqual(t.get());
    }
    const set = (label: string, value: number) => tunables.find((t) => t.label === label)!.set(value);
    set('hook dome size ×', 2);
    set('slam whiteness', 0.5);
    set('hook turn strength ×', 3);
    set('push-in', 0.1);
    set('cracks seconds', 5);
    expect([hits.hook.domeSize, hits.slam.whiteness, hits.hook.reactionStrength, slam.pushIn, slam.crackSeconds]).toEqual([2, 0.5, 3, 0.1, 5]);
  });

  it('makes the combo quicker with the Tempo knob up, its time scale going down', () => {
    const state = createGameState(unrecalledContent(), 1);
    const knobs = new FeelKnobs(feelTunables(state, { ...PUNCH_IMPACT }, { ...PUNCH_CHARGE }, { ...LINK_LOOK }));
    const settings = combo(state);
    const before = settings.timeScale;
    try {
      knobs.set('tempo', 2);
      expect(settings.timeScale).toBeCloseTo(before / 2, 9);
    } finally {
      knobs.choose('Default');
    }
  });
});

describe('the feel knobs', () => {
  const arenaKnobs = () => {
    const state = createGameState(unrecalledContent(), 1);
    const details = feelTunables(state, { ...PUNCH_IMPACT }, { ...PUNCH_CHARGE }, { ...LINK_LOOK });
    return { details, knobs: new FeelKnobs(details) };
  };
  const valuesOf = (details: readonly Tunable[]) => new Map(details.map((t) => [t.label, t.get()]));
  const knobs = Object.keys(FEEL_KNOBS) as FeelKnob[];

  it('each moves only settings the panel has', () => {
    const labels = new Set(arenaKnobs().details.map((t) => t.label));
    for (const knob of knobs) for (const label of FEEL_KNOBS[knob].settings) expect(labels.has(label), label).toBe(true);
  });

  it('each scales exactly its own settings from where they started, and nothing else, and at 1 puts them back', () => {
    for (const knob of knobs) {
      const { details, knobs: feel } = arenaKnobs();
      const start = valuesOf(details);
      try {
        feel.set(knob, 2);
        const { settings, shortens } = FEEL_KNOBS[knob];
        for (const t of details) {
          const was = start.get(t.label)!;
          if (!settings.includes(t.label)) expect(t.get(), `${knob} leaves ${t.label}`).toBe(was);
          else {
            const scaled = shortens ? was / 2 : was * 2;
            expect(t.get(), `${knob} scales ${t.label}`).toBeCloseTo(t.step >= 1 ? Math.round(scaled) : scaled, 9);
          }
        }
        feel.set(knob, 1);
        expect(valuesOf(details)).toEqual(start);
      } finally {
        feel.choose('Default');
      }
    }
  });

  it('turned from end to end, keep each setting inside its slider', () => {
    const { details, knobs: feel } = arenaKnobs();
    try {
      for (const knob of knobs) {
        for (const value of [KNOB_RANGE.min, KNOB_RANGE.max]) {
          feel.set(knob, value);
          for (const label of FEEL_KNOBS[knob].settings) {
            const t = details.find((d) => d.label === label)!;
            expect(t.get(), `${knob} ×${value}: ${label}`).toBeGreaterThanOrEqual(t.min);
            expect(t.get(), `${knob} ×${value}: ${label}`).toBeLessThanOrEqual(t.max);
          }
        }
        feel.set(knob, 1);
      }
    } finally {
      feel.choose('Default');
    }
  });

  it('show as their knob, ×1.0 at the start', () => {
    const sliders = arenaKnobs().knobs.tunables();
    expect(sliders.map((t) => [t.group, t.label])).toEqual([
      [undefined, 'Speed'], [undefined, 'Weight'], [undefined, 'Flash'], [undefined, 'Reach'],
      ['Combo', 'Tempo'], ['Combo', 'Finisher power'], ['Combo', 'Reset time'],
    ]);
    expect(new Set(sliders.map((t) => shownValue(t)))).toEqual(new Set(['×1.0']));
    expect([sliders[0]!.min, sliders[0]!.max]).toEqual([0.25, 2.5]);
  });

  it('are set all at once by a preset, which stays chosen until a knob moves', () => {
    const { details, knobs: feel } = arenaKnobs();
    const start = valuesOf(details);
    try {
      expect(feel.preset).toBe('Default');
      feel.presetActions().find((a) => a.label === 'Explosive')!.run();
      expect(knobs.map((k) => feel.get(k))).toEqual(knobs.map((k) => FEEL_PRESETS.Explosive![k] ?? 1));
      expect(feel.presetActions().map((a) => [a.label, a.pressed!()])).toEqual([
        ['Snappy', false], ['Default', false], ['Heavy', false], ['Explosive', true],
      ]);
      feel.set('reach', 1.5);
      expect(feel.preset).toBeNull();
      feel.choose('Default');
      expect(valuesOf(details)).toEqual(start);
    } finally {
      feel.choose('Default');
    }
  });

  it('copy the knobs, the preset and every detail setting', () => {
    const { details, knobs: feel } = arenaKnobs();
    try {
      feel.choose('Heavy');
      const copied = JSON.parse(feel.json());
      expect(copied.preset).toBe('Heavy');
      expect(copied.knobs).toEqual(Object.fromEntries(knobs.map((k) => [k, FEEL_PRESETS.Heavy![k] ?? 1])));
      expect(copied.details).toEqual(Object.fromEntries(details.map((t) => [t.label, t.get()])));
    } finally {
      feel.choose('Default');
    }
  });
});
