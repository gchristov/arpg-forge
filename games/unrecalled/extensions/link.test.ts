import { describe, expect, it } from 'vitest';
import { EMP } from '../content/hero';
import { damageEnemy, hurtEnemy, hurtHero } from '../rules/combat';
import { currentLevel, type Enemy, type SimEvent } from '../rules/state';
import { DT, ofType } from '../rules/testing';
import { CARRIES, isCarrier, PART_SIGNALS } from './carriers';
import { COMBO_HITS } from './combo';
import { SWING_SIGNALS } from './combo-blows';
import { easeIn, isBroken, LINK_MOVE, LINK_SIGNALS, linkDrive, type LinkSettings } from './link';
import { breakDown, partsArena, play, PRESS, signalNames } from './parts-testing';
import { carriesPart } from './salvage';
import { unrecalled } from './unrecalled-state';

describe('the ease-in of Link\'s drive', () => {
  it('starts slow, speeds up, never goes back and arrives at 1 at the end', () => {
    for (const power of [1.5, 2.5, 4]) {
      expect(easeIn(0, power)).toBe(0);
      expect(easeIn(1, power)).toBe(1);
      expect(easeIn(0.5, power), String(power)).toBeLessThan(0.4);
      const steps = Array.from({ length: 21 }, (_, k) => easeIn(k / 20, power));
      const strides = steps.slice(1).map((v, k) => v - steps[k]!);
      for (let k = 1; k < strides.length; k++) expect(strides[k]!, `${power} at ${k}`).toBeGreaterThan(strides[k - 1]!);
    }
  });

  it('holds at either end outside the drive', () => {
    expect([easeIn(-0.5, 2), easeIn(1.5, 2)]).toEqual([0, 1]);
  });
});

describe('Link\'s drive', () => {
  const settingsOf = (state: ReturnType<typeof partsArena>) => state.rules.hero.moves![LINK_MOVE] as LinkSettings;

  it('stands U-7 still as it draws back, then drives it in slow at first and faster and faster, the hand going in as the drive ends', () => {
    const state = partsArena([{ kind: 'brute', x: 8, y: 5.5 }]);
    play(state, DT);
    breakDown(state, 0);
    const { windUpSeconds, lungeSeconds } = settingsOf(state);
    const start = state.hero.x;
    const events = play(state, windUpSeconds - DT, [PRESS]);
    expect(signalNames(events)).toContain(LINK_SIGNALS.started);
    expect(state.hero.x).toBeCloseTo(start, 9);
    expect(linkDrive(state)).toMatchObject({ driven: 0 });
    const firstHalf = play(state, lungeSeconds / 2);
    const halfway = state.hero.x;
    const secondHalf = play(state, lungeSeconds / 2 + DT);
    expect(halfway - start).toBeGreaterThan(0);
    expect(state.hero.x - halfway).toBeGreaterThan(2 * (halfway - start));
    expect(signalNames(firstHalf)).not.toContain(LINK_SIGNALS.handIn);
    expect(signalNames(secondHalf)).toContain(LINK_SIGNALS.handIn);
    const [brute] = currentLevel(state).enemies;
    expect(brute!.x - state.hero.x - state.hero.r - brute!.r).toBeLessThanOrEqual(settingsOf(state).reach + 0.01);
    expect(linkDrive(state)).toBeNull();
  });

  it('lasts under 0.9 s from the press to the part torn out, U-7 unhurtable throughout', () => {
    const state = partsArena([{ kind: 'brute', x: 8, y: 5.5 }]);
    play(state, DT);
    const brute = breakDown(state, 0);
    const { windUpSeconds, lungeSeconds, seconds } = settingsOf(state);
    expect(windUpSeconds + lungeSeconds + seconds).toBeLessThanOrEqual(0.9);
    play(state, DT, [PRESS]);
    let taken = false;
    for (let t = DT; t < 0.9 && !taken; t += DT) {
      hurtHero(state, 40, []);
      expect(state.hero.hp, t.toFixed(3)).toBe(state.hero.maxHp);
      taken = signalNames(play(state, DT)).includes(PART_SIGNALS.taken);
    }
    expect([taken, brute.dead, carriesPart(brute), state.hero.move]).toEqual([true, true, false, null]);
  });
});

describe('Link, on the attack button', () => {
  it('counts a machine as broken at a quarter of its health or less, and never a boss', () => {
    const state = partsArena([{ kind: 'brute', x: 7.5, y: 5.5 }, { kind: 'lord', x: 5.5, y: 7.5 }]);
    const [brute, lord] = currentLevel(state).enemies;
    brute!.hp = brute!.maxHp * 0.3;
    expect(isBroken(state, brute!)).toBe(false);
    brute!.hp = brute!.maxHp * 0.25;
    expect(isBroken(state, brute!)).toBe(true);
    lord!.hp = 1;
    expect(isBroken(state, lord!)).toBe(false);
  });

  it('turns the next press into Link when the machine it aims at is a broken carrier, in a hit\'s reach or further off', () => {
    for (const x of [6.25, 7.2]) {
      const state = partsArena([{ kind: 'brute', x, y: 5.5 }]);
      play(state, DT);
      const brute = breakDown(state, 0);
      expect(isCarrier(brute)).toBe(true);
      const events = play(state, 0.45, [PRESS]);
      expect(state.hero.move?.name, String(x)).toBe(LINK_MOVE);
      expect(signalNames(events)).toContain(LINK_SIGNALS.handIn);
      expect(signalNames(events)).not.toContain(SWING_SIGNALS.swung);
    }
  });

  it('never Links a broken machine that carries nothing, nor a boss: the combo just hits them', () => {
    for (const kind of ['dummy', 'lord']) {
      const state = partsArena([{ kind, x: 6.5, y: 5.5 }]);
      play(state, DT);
      const machine = breakDown(state, 0);
      expect(isCarrier(machine)).toBe(kind === 'lord');
      const events = play(state, 0.3, [PRESS]);
      expect(state.hero.move, kind).toBeNull();
      expect(signalNames(events), kind).toContain(SWING_SIGNALS.swung);
    }
  });

  it('tears the part out as the machine dies, gives it to U-7 and patches it up a little', () => {
    const state = partsArena([{ kind: 'brute', x: 7.2, y: 5.5 }]);
    play(state, DT);
    const brute = breakDown(state, 0);
    state.hero.hp = 50;
    const events = play(state, 1.2, [PRESS]);
    expect(brute.dead).toBe(true);
    expect(signalNames(events).filter((n) => n === LINK_SIGNALS.finished || n === PART_SIGNALS.taken)).toEqual([LINK_SIGNALS.finished, PART_SIGNALS.taken]);
    expect(ofType(events, 'Healed').map((h) => h.amount)).toEqual([6]);
    expect(carriesPart(brute)).toBe(false);
    expect(state.hero.move).toBeNull();
  });

  it('keeps the combo\'s place: the next press after it plays the hit that was next before', () => {
    const state = partsArena([{ kind: 'brute', x: 6.5, y: 5.5 }]);
    play(state, DT);
    play(state, 0.4, [PRESS]);
    play(state, 0.4, [PRESS]);
    expect(unrecalled(state).combo.step).toBe(2);
    const brute = breakDown(state, 0);
    play(state, 1.2, [PRESS]);
    expect([brute.dead, unrecalled(state).combo.step]).toEqual([true, 2]);
    const next = play(state, 0.3, [PRESS]);
    expect(ofType(next, 'Signal').find((s) => s.name === SWING_SIGNALS.swung)?.kind).toBe(COMBO_HITS[2]);
  });

  it('goes on to the end whatever the player presses meanwhile, and nothing hurts U-7 while it lasts', () => {
    const state = partsArena([{ kind: 'brute', x: 7, y: 5.5 }]);
    play(state, DT);
    const brute = breakDown(state, 0);
    play(state, DT, [PRESS]);
    play(state, 0.2, [{ type: 'walk', x: 1.5, y: 1.5 }]);
    hurtHero(state, 40, []);
    expect(state.hero.hp).toBe(state.hero.maxHp);
    play(state, 1);
    expect(brute.dead).toBe(true);
  });
});

describe('U-7\'s hits on a carrier', () => {
  /** Just under broken for a brute in the parts arena: nine tenths of a quarter of its 30 health. */
  const JUST_BROKEN = 30 * 0.25 * 0.9;

  /**
   * A carrier ahead of U-7, an ordinary machine beside it and another carrier at U-7's side, each a hit from dying,
   * before the combo's hit `kind`.
   */
  function aHitFromDying(kind: (typeof COMBO_HITS)[number]) {
    const state = partsArena([{ kind: 'brute', x: 6.25, y: 5.5 }, { kind: 'dummy', x: 6.25, y: 6.1 }, { kind: 'brute', x: 5.5, y: 6.2 }]);
    play(state, DT);
    const machines = currentLevel(state).enemies as [Enemy, Enemy, Enemy];
    for (const e of machines) e.hp = 8;
    unrecalled(state).combo.step = COMBO_HITS.indexOf(kind);
    return { state, machines };
  }

  it('leave it just under broken, never dead, with every hit of the combo and the slam\'s whole area, showing what they dealt', () => {
    for (const kind of COMBO_HITS) {
      const { state, machines } = aHitFromDying(kind);
      const events = play(state, 0.35, [PRESS]);
      const struck = ofType(events, 'EnemyDamaged');
      expect(struck.length, kind).toBeGreaterThan(0);
      for (const hit of struck) {
        const e = machines.find((m) => m.id === hit.enemyId)!;
        if (e.kind === 'dummy') continue;
        expect([kind, e.dead, e.hp, isBroken(state, e), hit.amount]).toEqual([kind, false, JUST_BROKEN, true, 1]);
      }
      if (kind === 'slamC') expect(struck.map((h) => h.enemyId)).toContain(machines[2].id);
    }
  });

  it('kill an ordinary machine with the same hits', () => {
    for (const kind of COMBO_HITS) {
      const { state, machines } = aHitFromDying(kind);
      machines[0].memory[CARRIES] = 0;
      play(state, 0.35, [PRESS]);
      expect([kind, machines[0].dead]).toEqual([kind, true]);
    }
  });

  it('leave it just under broken with the EMP, which kills an ordinary machine beside it', () => {
    const { state, machines } = aHitFromDying('punch');
    state.rules.hero.skills = [EMP];
    const events = play(state, 0.2, [{ type: 'useSkill', slot: 0 }]);
    expect(ofType(events, 'SkillUsed')).toHaveLength(1);
    expect([machines[0].dead, machines[0].hp, machines[2].dead, machines[2].hp]).toEqual([false, JUST_BROKEN, false, JUST_BROKEN]);
    expect(machines[1].dead).toBe(true);
  });

  it('take nothing off a carrier already as low as they take it, by any of U-7\'s damage', () => {
    const { state, machines: [brute] } = aHitFromDying('punch');
    brute.hp = JUST_BROKEN;
    const events: SimEvent[] = [];
    damageEnemy(state, brute, 50, false, 0, 0, 0, events);
    hurtEnemy(state, brute, 50, 0, 0, 0, events);
    expect([brute.dead, brute.hp]).toEqual([false, JUST_BROKEN]);
    expect(ofType(events, 'EnemyDamaged').map((h) => h.amount)).toEqual([0]);
  });

  it('kill it as any machine with a weapon in hand, which can\'t Link, its part staying in its wreck', () => {
    const { state, machines: [brute] } = aHitFromDying('punch');
    state.rules.hero.weapons = { saw: { attack: { cut: {} } } };
    state.hero.weapon = 'saw';
    damageEnemy(state, brute, 10, false, 0, 0, 0, []);
    play(state, DT);
    expect([brute.dead, carriesPart(brute)]).toEqual([true, true]);
  });

  it('leave a boss to die as before', () => {
    const state = partsArena([{ kind: 'lord', x: 6.5, y: 5.5 }]);
    play(state, DT);
    const [lord] = currentLevel(state).enemies;
    damageEnemy(state, lord!, lord!.hp, false, 0, 0, 0, []);
    expect(lord!.dead).toBe(true);
  });
});

describe('a press of attack with a carrier ready for Link in range', () => {
  it('Links it ahead of a nearer ordinary machine', () => {
    const state = partsArena([{ kind: 'dummy', x: 6.25, y: 5.5 }, { kind: 'brute', x: 5.5, y: 7.5 }]);
    play(state, DT);
    const brute = breakDown(state, 1);
    play(state, DT, [PRESS]);
    expect([state.hero.move?.name, state.hero.move?.targetId]).toEqual([LINK_MOVE, brute.id]);
  });

  it('Links the one ahead first of several, though another is nearer', () => {
    const state = partsArena([{ kind: 'brute', x: 4.6, y: 5.5 }, { kind: 'brute', x: 7.5, y: 5.5 }]);
    play(state, DT);
    breakDown(state, 0);
    const ahead = breakDown(state, 1);
    play(state, DT, [PRESS]);
    expect(state.hero.move?.targetId).toBe(ahead.id);
  });

  it('held in a crowd, Links every carrier and kills every ordinary machine, losing no part', () => {
    const at = [[6.7, 5.5], [5.5, 6.7], [4.3, 5.5], [5.5, 4.3], [6.4, 6.4], [4.6, 4.6]] as const;
    const state = partsArena(at.map(([x, y], k) => ({ kind: k % 2 ? 'dummy' : 'brute', x, y })));
    play(state, DT);
    const machines = [...currentLevel(state).enemies];
    for (const e of machines) e.hp = e.maxHp = 30;
    const events: SimEvent[] = [];
    for (let t = 0; t < 40 && machines.some((e) => !e.dead); t += DT) events.push(...play(state, DT, [PRESS]));
    expect(machines.map((e) => e.dead)).toEqual(machines.map(() => true));
    const taken = ofType(events, 'Signal').filter((s) => s.name === PART_SIGNALS.taken).map((s) => s.enemyId);
    const carriers = machines.filter((e) => e.kind === 'brute').map((e) => e.id);
    expect(taken.sort()).toEqual(carriers.sort());
    expect(machines.some(carriesPart)).toBe(false);
  });
});
