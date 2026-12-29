import { describe, expect, it } from 'vitest';
import { damageEnemy, hurtHero } from '../rules/combat';
import { currentLevel, type Enemy, type GameState, type SimEvent } from '../rules/state';
import { DT, OPEN_ROOM, ofType } from '../rules/testing';
import { alliesStanding, ALLY_SIGNALS } from './allies';
import { isCarrier, partCarried } from './carriers';
import { COMBO_HITS } from './combo';
import { SWING_SIGNALS } from './combo-blows';
import { easeIn, LINK_MOVE, LINK_SIGNALS, linkDrive, linkProgress, linkRushing, type LinkSettings } from './link';
import { partsArena, play, PRESS, signalNames, wearing, withAllies, withWrecks } from './parts-testing';
import { PART_SIGNALS } from './parts';
import { unrecalled } from './unrecalled-state';
import { isWreck } from './wrecks';

const LINK_PRESS = { type: 'link' } as const;

/** U-7 with wrecks and an ally slot among `machines`, after a step that fills its core. */
function linkArena(machines: Array<{ kind: string; x: number; y: number }>, rows = OPEN_ROOM): GameState {
  const state = withAllies(partsArena(machines, rows));
  play(state, DT);
  return state;
}

/** Kills the machine at `index` outright, and plays a step so it lies as a wreck. */
function wreckAt(state: GameState, index: number): Enemy {
  const e = currentLevel(state).enemies[index]!;
  damageEnemy(state, e, 1e6, false, 0, 0, 0, []);
  play(state, DT);
  return e;
}

describe('the ease-in of Link\'s drive', () => {
  it('starts slow, speeds up, never goes back and arrives at 1 at the end, holding at either end outside the drive', () => {
    for (const power of [1.5, 2.5, 4]) {
      expect(easeIn(0, power)).toBe(0);
      expect(easeIn(1, power)).toBe(1);
      expect(easeIn(0.5, power), String(power)).toBeLessThan(0.4);
      const steps = Array.from({ length: 21 }, (_, k) => easeIn(k / 20, power));
      const strides = steps.slice(1).map((v, k) => v - steps[k]!);
      for (let k = 1; k < strides.length; k++) expect(strides[k]!, `${power} at ${k}`).toBeGreaterThan(strides[k - 1]!);
    }
    expect([easeIn(-0.5, 2), easeIn(1.5, 2)]).toEqual([0, 1]);
  });
});

const driveOf = (state: ReturnType<typeof partsArena>) => linkDrive(state, { drawnBack: 0, driven: 0 });

describe('Link\'s drive', () => {
  const settingsOf = (state: ReturnType<typeof partsArena>) => state.rules.hero.moves![LINK_MOVE] as LinkSettings;
  const edgeGap = (state: ReturnType<typeof partsArena>, e: Enemy) => e.x - state.hero.x - state.hero.r - e.r;
  /** A brute this far east of U-7 is 2.5 tiles off, edge to edge, at the end of the press's aim. */
  const FAR = 8.58;
  const CLOSE = 6.9;

  it('from close by, with no rush, stands U-7 still as it draws back, then drives it in slow at first and faster and faster, the hand going in as the drive ends', () => {
    const state = linkArena([{ kind: 'brute', x: CLOSE, y: 5.5 }]);
    const brute = wreckAt(state, 0);
    const { windUpSeconds, lungeSeconds, driveFrom, reach } = settingsOf(state);
    expect(edgeGap(state, brute)).toBeLessThan(driveFrom);
    const start = state.hero.x;
    const pressed = play(state, DT, [LINK_PRESS]);
    expect(signalNames(pressed)).toContain(LINK_SIGNALS.started);
    expect([linkRushing(state), state.hero.moving]).toEqual([false, false]);
    play(state, windUpSeconds - 2 * DT);
    expect(state.hero.x).toBeCloseTo(start, 9);
    expect(driveOf(state)).toMatchObject({ driven: 0 });
    const firstHalf = play(state, lungeSeconds / 2);
    const halfway = state.hero.x;
    const secondHalf = play(state, lungeSeconds / 2 + DT);
    expect(halfway - start).toBeGreaterThan(0);
    expect(state.hero.x - halfway).toBeGreaterThan(2 * (halfway - start));
    expect(signalNames(firstHalf)).not.toContain(LINK_SIGNALS.handIn);
    expect(signalNames(secondHalf)).toContain(LINK_SIGNALS.handIn);
    expect(edgeGap(state, brute)).toBeLessThanOrEqual(reach + 0.01);
    expect(driveOf(state)).toBeNull();
  });

  it('is read into objects the look keeps, rather than new ones each frame', () => {
    const state = linkArena([{ kind: 'brute', x: CLOSE, y: 5.5 }]);
    wreckAt(state, 0);
    const drive = { drawnBack: 0, driven: 0 };
    const drain = { enemyId: 0, share: 0 };
    play(state, settingsOf(state).windUpSeconds + DT, [LINK_PRESS]);
    expect(linkDrive(state, drive)).toBe(drive);
    expect(drive.drawnBack).toBe(1);
    expect(linkProgress(state, drain)).toBeNull();
    play(state, settingsOf(state).lungeSeconds + settingsOf(state).seconds / 2);
    expect(linkProgress(state, drain)).toBe(drain);
    expect(drain.share).toBeGreaterThan(0);
    expect(drain.enemyId).toBe(currentLevel(state).enemies[0]!.id);
  });

  it('from 2.5 tiles, first rushes U-7 up at the rush speed, running, to within driveFrom, then draws back and drives in from there', () => {
    const state = linkArena([{ kind: 'brute', x: FAR, y: 5.5 }]);
    const brute = wreckAt(state, 0);
    const { rushSpeed, driveFrom, windUpSeconds, lungeSeconds, reach } = settingsOf(state);
    expect(edgeGap(state, brute)).toBeCloseTo(2.5, 5);
    const start = state.hero.x;
    const pressed = play(state, DT, [LINK_PRESS]);
    expect(signalNames(pressed)).not.toContain(LINK_SIGNALS.started);
    expect([linkRushing(state), state.hero.moving, driveOf(state)]).toEqual([true, true, null]);
    expect(state.hero.x - start).toBeCloseTo(rushSpeed * DT, 5);
    const events: SimEvent[] = [];
    let rushed = DT;
    while (linkRushing(state) && rushed < 1) {
      events.push(...play(state, DT));
      rushed += DT;
    }
    expect(rushed).toBeLessThan((2.5 - driveFrom) / rushSpeed + 3 * DT);
    expect(signalNames(events)).toContain(LINK_SIGNALS.started);
    expect(state.hero.moving).toBe(false);
    const from = edgeGap(state, brute);
    expect(from).toBeLessThanOrEqual(driveFrom + 1e-6);
    expect(from).toBeGreaterThan(driveFrom - rushSpeed * DT);
    const standing = state.hero.x;
    play(state, windUpSeconds - 2 * DT);
    expect(state.hero.x).toBeCloseTo(standing, 9);
    const driven = play(state, lungeSeconds + 2 * DT);
    expect(signalNames(driven)).toContain(LINK_SIGNALS.handIn);
    expect(state.hero.x - standing).toBeLessThanOrEqual(driveFrom - reach + 1e-6);
    expect(edgeGap(state, brute)).toBeLessThanOrEqual(reach + 0.01);
  });

  it('lasts its draw-back, drive and drain from the press to the wreck rising from close by, and the rush\'s time more from further off, U-7 unhurtable throughout', () => {
    for (const x of [CLOSE, FAR]) {
      const state = linkArena([{ kind: 'brute', x, y: 5.5 }]);
      const brute = wreckAt(state, 0);
      const { windUpSeconds, lungeSeconds, seconds, rushSpeed, driveFrom } = settingsOf(state);
      const rush = Math.max(0, edgeGap(state, brute) - driveFrom) / rushSpeed;
      play(state, DT, [LINK_PRESS]);
      let raised = false;
      let rushing = false;
      for (let t = DT; t < windUpSeconds + lungeSeconds + seconds + rush + 3 * DT && !raised; t += DT) {
        rushing ||= linkRushing(state);
        hurtHero(state, 40, []);
        expect(state.hero.hp, `${x} at ${t.toFixed(3)}`).toBe(state.hero.maxHp);
        raised = signalNames(play(state, DT)).includes(ALLY_SIGNALS.raised);
      }
      expect([x, rushing, raised, alliesStanding(state), state.hero.move]).toEqual([x, rush > 0, true, 1, null]);
    }
  });

  it('still finishes when a wall stops the rush, the drive covering the rest from where U-7 stands', () => {
    // A corridor a tile wide, too narrow for a U-7 this wide, with the carrier in it.
    const rows = OPEN_ROOM.map((row, y) => (y === 4 || y === 6 ? `${row.slice(0, 7)}#####${row.slice(12)}` : row));
    const state = linkArena([{ kind: 'brute', x: 8.5, y: 5.5 }], rows);
    state.hero.r = 0.6;
    wreckAt(state, 0);
    play(state, DT, [LINK_PRESS]);
    expect(linkRushing(state)).toBe(true);
    const events = play(state, 2);
    expect(state.hero.x).toBeLessThan(7 - state.hero.r + 0.01);
    expect(signalNames(events)).toEqual(expect.arrayContaining([LINK_SIGNALS.started, LINK_SIGNALS.handIn, ALLY_SIGNALS.raised]));
    expect([alliesStanding(state), state.hero.move]).toEqual([1, null]);
  });

  it('still finishes when the rush takes too long, giving up after rushSeconds', () => {
    const state = linkArena([{ kind: 'brute', x: FAR, y: 5.5 }]);
    const brute = wreckAt(state, 0);
    const settings = settingsOf(state);
    settings.rushSpeed = 1;
    play(state, DT, [LINK_PRESS]);
    let rushed = DT;
    while (linkRushing(state) && rushed < 2) {
      play(state, DT);
      rushed += DT;
    }
    expect(rushed).toBeCloseTo(settings.rushSeconds + DT, 5);
    expect(edgeGap(state, brute)).toBeGreaterThan(settings.driveFrom);
    play(state, 1);
    expect([alliesStanding(state), state.hero.move]).toEqual([1, null]);
  });

  it('goes on to the end whatever the player presses meanwhile', () => {
    const state = linkArena([{ kind: 'brute', x: 7, y: 5.5 }]);
    wreckAt(state, 0);
    play(state, DT, [LINK_PRESS]);
    play(state, 0.2, [{ type: 'walk', x: 1.5, y: 1.5 }]);
    expect(state.hero.move?.name).toBe(LINK_MOVE);
    play(state, 1);
    expect(alliesStanding(state)).toBe(1);
  });

  it('keeps the combo\'s place: the next press after it plays the hit that was next before', () => {
    const state = linkArena([{ kind: 'brute', x: 5.5, y: 7.5 }, { kind: 'dummy', x: 6.5, y: 5.5 }]);
    const dummy = currentLevel(state).enemies[1]!;
    dummy.hp = dummy.maxHp = 1e6;
    wreckAt(state, 0);
    play(state, 0.4, [PRESS]);
    play(state, 0.4, [PRESS]);
    expect(unrecalled(state).combo.step).toBe(2);
    play(state, 1.2, [LINK_PRESS]);
    expect([alliesStanding(state), unrecalled(state).combo.step]).toEqual([1, 2]);
    const next = play(state, 0.3, [PRESS]);
    expect(ofType(next, 'Signal').find((s) => s.name === SWING_SIGNALS.swung)?.kind).toBe('slam');
  });
});

describe('a press of attack on a machine at low health', () => {
  it('swings at it rather than Linking, a carrier as any other, in a hit\'s reach or further off', () => {
    for (const kind of ['brute', 'dummy']) {
      for (const x of [6.25, 7.2]) {
        const state = withWrecks(partsArena([{ kind, x, y: 5.5 }]));
        play(state, DT);
        const machine = currentLevel(state).enemies[0]!;
        machine.hp = 5;
        const events = play(state, 0.6, [PRESS]);
        expect(signalNames(events), `${kind} at ${x}`).toContain(SWING_SIGNALS.swung);
        expect(signalNames(events)).not.toContain(LINK_SIGNALS.started);
        expect(state.hero.move).toBeNull();
        expect(isWreck(machine)).toBe(true);
      }
    }
  });

  it('pops a carrier\'s part out as it dies, its wreck lying on to Link onto', () => {
    const state = withWrecks(partsArena([{ kind: 'brute', x: 6.25, y: 5.5 }]));
    play(state, DT);
    const brute = currentLevel(state).enemies[0]!;
    const carried = partCarried(brute);
    expect(isCarrier(brute)).toBe(true);
    brute.hp = 5;
    const events = play(state, 0.6, [PRESS]);
    expect(isWreck(brute)).toBe(true);
    expect(partCarried(brute)).toBeNull();
    expect(ofType(events, 'Signal').find((s) => s.name === PART_SIGNALS.dropped)?.kind).toBe(carried);
  });
});



describe('U-7\'s hits on a carrier', () => {
  /**
   * A carrier ahead of U-7, an ordinary machine beside it and another carrier at U-7's side, each a hit from dying,
   * before the combo's hit `kind`, U-7 wearing the plasma blade so the combo has every hit.
   */
  function aHitFromDying(kind: (typeof COMBO_HITS)[number]) {
    const state = wearing(
      partsArena([{ kind: 'brute', x: 6.25, y: 5.5 }, { kind: 'dummy', x: 6.25, y: 6.1 }, { kind: 'brute', x: 5.5, y: 6.2 }]),
      'plasmaBlade',
    );
    play(state, DT);
    const machines = currentLevel(state).enemies as [Enemy, Enemy, Enemy];
    for (const e of machines) e.hp = 8;
    unrecalled(state).combo.step = COMBO_HITS.indexOf(kind);
    return { state, machines };
  }

  it('kill it as they kill an ordinary machine, with every hit of the combo', () => {
    for (const kind of COMBO_HITS) {
      const { state, machines } = aHitFromDying(kind);
      expect(isCarrier(machines[0])).toBe(true);
      play(state, 0.35, [PRESS]);
      expect([kind, machines[0].dead]).toEqual([kind, true]);
    }
  });
});
