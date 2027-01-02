import { describe, expect, it } from 'vitest';
import { shownValue, type Tunable } from '../../../engine/ui/tuning-panel';
import { HIT_LOOKS, SLAM } from '../art/combo-look';
import { FLOOR_PART, LINK_LOOK, PLATING_ARMOUR, PUNCH_CHARGE, PUNCH_IMPACT, THRUSTER_LOOK } from '../art/look';
import { unrecalledContent } from '../content/world';
import { BASIC_ATTACK, type BasicAttackSettings } from '../extensions/basic-attack';
import { energySettingsOf } from '../extensions/energy';
import type { LeapSettings } from '../extensions/leap';
import { LINK_MOVE, type LinkSettings } from '../extensions/link';
import type { LinkLook } from '../extensions/link-effects';
import { palmBlastSettings } from '../extensions/palm-blast';
import type { PunchChargeLook } from '../extensions/punch-charge';
import type { PunchImpactLook } from '../extensions/punch-impact';
import { createGameState } from '../rules/setup';
import { FEEL_KNOBS, FEEL_PRESETS, FeelKnobs, feelTunables, KNOB_RANGE, type FeelKnob } from './tuning';
import type { SkirmishSettings } from '../extensions/skirmish';

describe('the tuning panel', () => {
  it('starts every slider within its range', () => {
    const state = createGameState(unrecalledContent(), 1);
    const tunables = feelTunables(
      state, { ...PUNCH_IMPACT }, { ...PUNCH_CHARGE }, { ...LINK_LOOK }, { hits: structuredClone(HIT_LOOKS), slam: { ...SLAM } },
      { floor: structuredClone(FLOOR_PART), thrusters: { ...THRUSTER_LOOK }, coat: structuredClone(PLATING_ARMOUR) },
    );
    for (const t of tunables) {
      expect(t.min, t.label).toBeLessThanOrEqual(t.get());
      expect(t.max, t.label).toBeGreaterThanOrEqual(t.get());
    }
  });

  it('changes U-7\'s attack, combo and Link in its rules in place', () => {
    const state = createGameState(unrecalledContent(), 1);
    const tunables = feelTunables(state, { ...PUNCH_IMPACT }, { ...PUNCH_CHARGE }, { ...LINK_LOOK });
    const set = (label: string, value: number) => tunables.find((t) => t.label === label)!.set(value);
    const attack = state.rules.hero.melee.attack![BASIC_ATTACK] as BasicAttackSettings;
    const link = state.rules.hero.moves![LINK_MOVE] as LinkSettings;
    const before = { attack: { ...attack }, combo: { ...attack.combo! }, link: { ...link } };
    try {
      set('wind-up seconds', 0.3);
      set('reach', 0.8);
      set('step-in', 0.3);
      set('U-7 recoil', 0.2);
      set('press buffer', 0.1);
      set('reset time', 1.5);
      set('rush speed', 20);
      set('drive from', 1.2);
      set('anticipation seconds', 0.3);
      set('reach seconds', 0.4);
      set('acceleration', 4);
      expect([attack.windUp, attack.reach, attack.stepIn, attack.recoil, attack.buffer, attack.combo!.resetAfter])
        .toEqual([0.3, 0.8, 0.3, 0.2, 0.1, 1.5]);
      expect([link.rushSpeed, link.driveFrom, link.windUpSeconds, link.lungeSeconds, link.drive]).toEqual([20, 1.2, 0.3, 0.4, 4]);
    } finally {
      Object.assign(attack.combo!, before.combo);
      Object.assign(attack, before.attack);
      Object.assign(link, before.link);
    }
  });

  it('changes U-7\'s energy in its rules in place', () => {
    const state = createGameState(unrecalledContent(), 1);
    const tunables = feelTunables(state, { ...PUNCH_IMPACT }, { ...PUNCH_CHARGE }, { ...LINK_LOOK });
    const set = (label: string, value: number) => tunables.find((t) => t.label === label)!.set(value);
    const energy = energySettingsOf(state.rules.hero)!;
    const before = structuredClone(energy);
    try {
      set('max energy at level 1', 150);
      set('max energy per level', 10);
      set('jab cost', 3);
      set('hook cost', 5);
      set('slam cost', 8);
      set('blade hit cost', 5);
      set('EMP cost', 40);
      set('dash cost', 2);
      set('spent jab damage x', 0.4);
      set('cooling while fighting /s', 6);
      set('cooling at rest /s', 30);
      set('rest after seconds', 2);
      set('overheat unlocks at', 0.5);
      expect(energy).toEqual({
        most: 150, perLevel: 10, fistHits: { punch: 3, hook: 5, slam: 8 }, bladeHit: 5, palmBlast: 40, dash: 2,
        spentPower: 0.4, spentSlowdown: before.spentSlowdown, fightingCooling: 6, restingCooling: 30, restAfter: 2,
        unlockAt: 0.5,
      });
    } finally {
      Object.assign(energy, before);
    }
  });

  it('changes the palm blast in U-7\'s rules in place', () => {
    const state = createGameState(unrecalledContent(), 1);
    const tunables = feelTunables(state, { ...PUNCH_IMPACT }, { ...PUNCH_CHARGE }, { ...LINK_LOOK });
    const set = (label: string, value: number) => tunables.find((t) => t.label === label)!.set(value);
    const emp = palmBlastSettings(state)!;
    const before = { ...emp };
    try {
      set('EMP range', 6);
      set('EMP bolt speed', 20);
      set('EMP burst radius', 3);
      set('EMP stun seconds', 2);
      set('EMP damage x', 3);
      expect([emp.range, emp.speed, emp.radius, emp.stun, emp.power]).toEqual([6, 20, 3, 2, 3]);
    } finally {
      Object.assign(emp, before);
    }
  });

  it('changes the tracker in its rules in place, a slash\'s damage keeping the width of its range', () => {
    const state = createGameState(unrecalledContent(), 1);
    const tunables = feelTunables(state, { ...PUNCH_IMPACT }, { ...PUNCH_CHARGE }, { ...LINK_LOOK });
    const tracker = tunables.filter((t) => t.group === 'Tracker');
    const set = (label: string, value: number) => tracker.find((t) => t.label === label)!.set(value);
    const type = state.rules.enemies.tracker!;
    const before = structuredClone(type);
    try {
      set('tracker health', 200);
      set('tracker slash damage', 20);
      set('tracker wind-up seconds', 0.6);
      set('tracker slash gap seconds', 0.4);
      set('tracker pause after slashes', 1.5);
      set('tracker turn speed', 3);
      set('tracker slash reach tiles', 1.8);
      set('tracker thrust reach tiles', 2.9);
      expect([type.hp, type.damage, type.windUp, type.combo!.gapSeconds, type.cooldown, type.turnSpeed]).toEqual([200, [18, 22], 0.6, 0.4, 1.5, 3]);
      expect([type.attacks!.slash!.reach, type.attacks!.thrust!.reach]).toEqual([1.8, 2.9]);
      expect(tracker).toHaveLength(16);
    } finally {
      Object.assign(type.combo!, before.combo);
      for (const [name, attack] of Object.entries(before.attacks!)) Object.assign(type.attacks![name]!, attack);
      Object.assign(type, { ...before, combo: type.combo, attacks: type.attacks, brain: type.brain });
    }
  });

  it('changes the lancer in its rules in place, its damage keeping the width of its ranges', () => {
    const state = createGameState(unrecalledContent(), 1);
    const tunables = feelTunables(state, { ...PUNCH_IMPACT }, { ...PUNCH_CHARGE }, { ...LINK_LOOK });
    const lancer = tunables.filter((t) => t.group === 'Lancer');
    const set = (label: string, value: number) => lancer.find((t) => t.label === label)!.set(value);
    const type = state.rules.enemies.lancer!;
    const { charge, pullBack } = type.brain!.skirmish as SkirmishSettings;
    const before = structuredClone(type);
    try {
      set('lancer health', 150);
      set('lancer punch and kick damage', 10);
      set('lancer punch reach tiles', 1.6);
      set('lancer charge from tiles', 4);
      set('lancer charge wind-up seconds', 0.8);
      set('lancer charge speed', 7);
      set('lancer charge damage', 20);
      set('lancer charge knock-back tiles', 2);
      set('lancer charge cooldown seconds', 6);
      set('lancer pull-back within tiles', 2.5);
      set('lancer pull-back cooldown seconds', 5);
      expect([type.hp, type.damage, type.attacks!.punch!.reach]).toEqual([150, [8, 12], 1.6]);
      expect([charge.minRange, charge.windUp, charge.speed, charge.damage, charge.knockBack, charge.cooldown])
        .toEqual([4, 0.8, 7, [16, 24], 2, 6]);
      expect([pullBack.near, pullBack.cooldown]).toEqual([2.5, 5]);
      expect(lancer.map((t) => t.label)).toContain('lancer pull-back seconds');
    } finally {
      const was = before.brain!.skirmish as SkirmishSettings;
      Object.assign(charge, was.charge);
      Object.assign(pullBack, was.pullBack);
      for (const [name, attack] of Object.entries(before.attacks!)) Object.assign(type.attacks![name]!, attack);
      Object.assign(type, { ...before, attacks: type.attacks, brain: type.brain, combo: type.combo });
    }
  });

  it('changes the tracker\'s leap in its rules in place, its damage keeping the width of its range', () => {
    const state = createGameState(unrecalledContent(), 1);
    const tunables = feelTunables(state, { ...PUNCH_IMPACT }, { ...PUNCH_CHARGE }, { ...LINK_LOOK });
    const set = (label: string, value: number) => tunables.find((t) => t.group === 'Tracker' && t.label === label)!.set(value);
    const leap = state.rules.enemies.tracker!.brain!.leap as LeapSettings;
    const before = structuredClone(leap);
    try {
      set('tracker leap from tiles', 2);
      set('tracker leap to tiles', 7);
      set('tracker scan seconds', 0.8);
      set('tracker leap wind-up seconds', 0.9);
      set('tracker leap cooldown seconds', 8);
      set('tracker leap damage', 30);
      set('tracker leap radius tiles', 1.6);
      expect([leap.minRange, leap.maxRange, leap.scan, leap.windUp, leap.cooldown, leap.damage, leap.radius])
        .toEqual([2, 7, 0.8, 0.9, 8, [27, 33], 1.6]);
    } finally {
      Object.assign(leap, before);
    }
  });

  it('changes the look of a blow, its charge, Link, each hit and the slam in place', () => {
    const state = createGameState(unrecalledContent(), 1);
    const impact: PunchImpactLook = { ...PUNCH_IMPACT };
    const charge: PunchChargeLook = { ...PUNCH_CHARGE };
    const link: LinkLook = { ...LINK_LOOK };
    const hits = structuredClone(HIT_LOOKS);
    const slam = { ...SLAM };
    const tunables = feelTunables(state, impact, charge, link, { hits, slam });
    const set = (label: string, value: number) => tunables.find((t) => t.label === label)!.set(value);
    set('spark count', 0);
    set('strike bolts', 7);
    set('dome size', 2);
    set('screen shake', 0.6);
    set('machine jolt', 2.5);
    set('charge arcs', 12);
    set('discharge bolt', 0);
    set('impact kick', 0.3);
    set('impact flash', 2);
    set('hook dome size ×', 2);
    set('slam whiteness', 0.5);
    set('hook turn strength ×', 3);
    set('push-in', 0.1);
    set('cracks seconds', 5);
    expect([impact.sparks, impact.strikes, impact.domeSize, impact.screenShake, impact.jolt]).toEqual([0, 7, 2, 0.6, 2.5]);
    expect([charge.arcs, charge.discharge, link.impactKick, link.impactFlash]).toEqual([12, 0, 0.3, 2]);
    expect([hits.hook.domeSize, hits.slam.whiteness, hits.hook.reactionStrength, slam.pushIn, slam.crackSeconds]).toEqual([2, 0.5, 3, 0.1, 5]);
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

  it('show as a slider each, ×1.0 at the start', () => {
    const sliders = arenaKnobs().knobs.tunables();
    expect(sliders).toHaveLength(knobs.length);
    expect(new Set(sliders.map((t) => shownValue(t)))).toEqual(new Set(['×1.0']));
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
