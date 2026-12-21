import { describe, expect, it } from 'vitest';
import { HIT_CLIPS } from '../art/combo-look';
import { U7_FIGHTING } from '../content/hero';
import type { SimEvent } from '../rules/state';
import { COMBO_SIGNALS, hitSettings, type HitKind } from './combo';
import { newSwing, SWING_SIGNALS } from './combo-blows';
import { clipSeconds, HitClips } from './hit-clips';

const HERO = 1;
const swung = (kind: HitKind, seconds: number): SimEvent => ({
  type: 'Signal', name: SWING_SIGNALS.swung, x: 0, y: 0, actorId: HERO, seconds, kind,
});
const landed = (kind: HitKind): SimEvent => ({ type: 'Signal', name: SWING_SIGNALS.landed, x: 0, y: 0, enemyId: 2, kind });

function clips() {
  const played: Array<[string, number | undefined]> = [];
  const retimed: number[] = [];
  const hitClips = new HitClips(HERO, HIT_CLIPS, {
    play: (clip, seconds) => played.push([clip, seconds]),
    retime: (seconds) => retimed.push(seconds),
  });
  return { hitClips, played, retimed };
}

const hitOf = (kind: HitKind) => hitSettings(U7_FIGHTING.basicAttack, U7_FIGHTING.combo, kind);

describe('the combo\'s clips', () => {
  it('play each hit\'s clip so the blow in it lands as the rules\' blow does, its wind-up in', () => {
    for (const kind of Object.keys(HIT_CLIPS) as HitKind[]) {
      const hit = hitOf(kind);
      const { hitClips, played } = clips();
      hitClips.react([swung(kind, hit.windUp)], newSwing(kind, hit, 1, 0));
      const [clip, seconds] = played[0]!;
      expect(clip).toBe(HIT_CLIPS[kind].clip);
      expect(seconds! * HIT_CLIPS[kind].impact, kind).toBeCloseTo(hit.windUp, 9);
    }
  });

  it('play the flurry\'s clip at a pace that lands each of its blows within two frames of the rules\'', () => {
    const hit = hitOf('flurry');
    const seconds = clipSeconds(HIT_CLIPS.flurry.impact, hit.windUp, hit.swingSeconds);
    const rules = [hit.windUp, ...hit.hitTimes!.map((t) => hit.windUp + t)];
    const offs = HIT_CLIPS.flurry.blows!.map((share, k) => Math.abs(share * seconds - rules[k]!));
    expect(Math.max(...offs)).toBeLessThan(2 / 60);
  });

  it('play the rest of the clip over what is left of the swing, once however many machines it lands on', () => {
    const hit = hitOf('hook');
    const { hitClips, retimed } = clips();
    const swing = newSwing('hook', hit, 1, 0);
    hitClips.react([swung('hook', hit.windUp)], swing);
    hitClips.react([landed('hook'), landed('hook')], swing);
    expect(retimed).toEqual([hit.swingSeconds - hit.windUp]);
  });

  it('play the rest of the slam\'s clip as it comes down, on nothing as on machines', () => {
    const hit = hitOf('slamC');
    const rest = Math.max(hit.swingSeconds - hit.windUp, hit.rooted);
    const slammed: SimEvent = { type: 'Signal', name: COMBO_SIGNALS.slammed, x: 0, y: 0, kind: 'slamC' };
    for (const blow of [[slammed], [slammed, landed('slamC')]]) {
      const { hitClips, retimed } = clips();
      const swing = newSwing('slamC', hit, 1, 0);
      hitClips.react([swung('slamC', hit.windUp)], swing);
      hitClips.react(blow, swing);
      expect(retimed).toEqual([rest]);
    }
  });

  it('ease U-7 out with the recovery clip once the hit\'s clip is over, only while it stands', () => {
    const hit = hitOf('slashA');
    const rest = hit.swingSeconds - hit.windUp;
    const swing = newSwing('slashA', hit, 1, 0);
    const standing = clips();
    standing.hitClips.react([swung('slashA', hit.windUp), landed('slashA')], swing);
    standing.hitClips.advance(rest - 0.05, true);
    expect(standing.played).toHaveLength(1);
    standing.hitClips.advance(0.1, true);
    expect(standing.played[1]).toEqual(['Sword_Regular_A_Rec', undefined]);
    const walking = clips();
    walking.hitClips.react([swung('slashA', hit.windUp), landed('slashA')], swing);
    walking.hitClips.advance(rest + 0.1, false);
    expect(walking.played).toHaveLength(1);
  });
});
