import { describe, expect, it } from 'vitest';
import { HIT_CLIPS } from '../art/combo-look';
import { U7_FIGHTING } from '../content/hero';
import type { SimEvent } from '../rules/state';
import { COMBO_SIGNALS, hitSettings, type HitKind, type HitSettings } from './combo';
import { swingEnd, SWING_SIGNALS } from './combo-blows';
import { HitClips, type HeroPose } from './hit-clips';

const HERO = 1;
/** What's left of a swing after its blow until the next can start, as the rules send it. */
const restOf = (hit: HitSettings) => Math.max(hit.swingSeconds, swingEnd(hit)) - hit.windUp;
const swung = (kind: HitKind, hit: HitSettings): SimEvent => ({
  type: 'Signal', name: SWING_SIGNALS.swung, x: 0, y: 0, actorId: HERO, seconds: hit.windUp, rest: restOf(hit), kind,
});
const landed = (kind: HitKind): SimEvent => ({ type: 'Signal', name: SWING_SIGNALS.landed, x: 0, y: 0, enemyId: 2, kind });
const STANDING: HeroPose = { moving: false, move: null, dead: false };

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
      hitClips.react([swung(kind, hit)]);
      const [clip, seconds] = played[0]!;
      expect(clip).toBe(HIT_CLIPS[kind].clip);
      expect(seconds! * HIT_CLIPS[kind].impact, kind).toBeCloseTo(hit.windUp, 9);
    }
  });

  it('play the jab\'s clip faster for its snappier wind-up, its fist out furthest as the blow lands', () => {
    const jab = hitOf('punch');
    expect(jab.windUp).toBeCloseTo(0.18, 9);
    const { hitClips, played } = clips();
    hitClips.react([swung('punch', jab)]);
    const [clip, seconds] = played[0]!;
    expect(clip).toBe('Punch');
    // Its own pace is 0.9 s, the fist out furthest 0.24 s in: played quicker, so that's 0.18 s in.
    expect(seconds!).toBeLessThan(0.9);
    expect(seconds! * HIT_CLIPS.punch.impact).toBeCloseTo(0.18, 9);
  });

  it('play the rest of the clip over what is left of the swing, once however many machines it lands on', () => {
    const hit = hitOf('hook');
    const { hitClips, retimed } = clips();
    hitClips.react([swung('hook', hit)]);
    hitClips.react([landed('hook'), landed('hook')]);
    expect(retimed).toEqual([hit.swingSeconds - hit.windUp]);
  });

  it('play the rest of the slam\'s clip as it comes down, on nothing as on machines', () => {
    const hit = hitOf('slam');
    const rest = Math.max(hit.swingSeconds - hit.windUp, hit.rooted);
    const slammed: SimEvent = { type: 'Signal', name: COMBO_SIGNALS.slammed, x: 0, y: 0, kind: 'slam' };
    for (const blow of [[slammed], [slammed, landed('slam')]]) {
      const { hitClips, retimed } = clips();
      hitClips.react([swung('slam', hit)]);
      hitClips.react(blow);
      expect(retimed).toEqual([rest]);
    }
  });

  it('retime from the swing\'s own numbers when its blow, its end and the next swing all come in one frame', () => {
    const punch = hitOf('punch');
    const hook = hitOf('hook');
    // A frame long enough for the whole punch: its swing, its blow, and the hook swung with attack held.
    const { hitClips, played, retimed } = clips();
    hitClips.react([swung('punch', punch), landed('punch'), swung('hook', hook)]);
    expect(retimed).toEqual([restOf(punch)]);
    expect(played.map(([clip]) => clip)).toEqual([HIT_CLIPS.punch.clip, HIT_CLIPS.hook.clip]);
    hitClips.react([landed('hook')]);
    expect(retimed).toEqual([restOf(punch), restOf(hook)]);
  });

  it('ease U-7 out with the recovery clip once the hit\'s clip is over, only while it stands', () => {
    const hit = hitOf('hook');
    const rest = restOf(hit);
    const standing = clips();
    standing.hitClips.react([swung('hook', hit), landed('hook')]);
    standing.hitClips.advance(rest - 0.05, STANDING, false);
    expect(standing.played).toHaveLength(1);
    standing.hitClips.advance(0.1, STANDING, false);
    expect(standing.played[1]).toEqual(['Melee_Hook_Rec', undefined]);
    const walking = clips();
    walking.hitClips.react([swung('hook', hit), landed('hook')]);
    walking.hitClips.advance(rest + 0.1, { ...STANDING, moving: true }, false);
    expect(walking.played).toHaveLength(1);
  });

  it('play no recovery clip after a dash, a Link or death, even once U-7 stands again', () => {
    const hit = hitOf('hook');
    const rest = restOf(hit);
    for (const cut of [{ ...STANDING, move: { name: 'dash' } }, { ...STANDING, move: { name: 'link' } }, { ...STANDING, dead: true }]) {
      const { hitClips, played } = clips();
      hitClips.react([swung('hook', hit), landed('hook')]);
      hitClips.advance(0.05, cut, false);
      hitClips.advance(rest, STANDING, false);
      expect(played.map(([clip]) => clip)).toEqual([HIT_CLIPS.hook.clip]);
    }
  });
});
