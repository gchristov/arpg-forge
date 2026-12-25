import type { ActorLook, Look, Mood } from '../../engine/render/look';
import type { BenchLight } from './view-state';

/** The base clip the bench poses a subject in: the clip picked, whatever the game calls it. */
export const BENCH_CLIP = 'bench:clip';

/**
 * A plain, neutral light, like a model viewer's, for checking a model as its kit made it: white light from above and
 * to the side, a soft white sky over grey ground, and nothing carried by the viewer.
 */
const PLAIN_LIGHT: Mood = {
  background: 0x3a3d42, ambient: 0xffffff, ambientIntensity: 0.35, reflections: 1,
  viewerLight: { colour: 0xffffff, height: 1, intensity: 0, distance: 1 },
  moon: { colour: 0xffffff, intensity: 2, direction: [-6, 14, 8] },
  fill: { sky: 0xffffff, ground: 0x45484d, intensity: 0.7 },
};

/** How the bench shows the game's look now: its light, whether the game's dressing is on, and each subject's clip. */
export interface BenchLookSettings {
  light: BenchLight;
  dressed: boolean;
  /** The clip each actor look is posed in, by the look's name. */
  clips: Map<string, string>;
}

/**
 * The game's own look, drawn as the game draws it, but for what the bench changes: the light when the plain one is
 * picked, its actors' dressing (what the game paints or adds over a model, and their tints) when it's off, and each
 * actor resting in the clip picked for it, under the name `BENCH_CLIP`. Each actor's look is made once per setting,
 * since a figure measures its walking pace once per look; `forget` drops them, as when a model is rebuilt.
 */
export function benchLook(look: Look, settings: BenchLookSettings): Look & { forget(): void } {
  const made = new Map<string, ActorLook>();
  const actor = (kind: string): ActorLook => {
    const clip = settings.clips.get(kind);
    const key = `${kind}|${clip ?? ''}|${settings.dressed}`;
    let own = made.get(key);
    if (!own) {
      own = posed(look.actor(kind), clip, settings.dressed);
      made.set(key, own);
    }
    return own;
  };
  return {
    ...look,
    mood: (levelId) => (settings.light === 'plain' ? PLAIN_LIGHT : look.mood(levelId)),
    actor,
    forget: () => made.clear(),
  };
}

function posed(own: ActorLook, clip: string | undefined, dressed: boolean): ActorLook {
  const model = { ...own.model };
  if (clip !== undefined) {
    model.animations = { ...model.animations, [BENCH_CLIP]: clip };
    model.animator = { ...model.animator, rest: BENCH_CLIP };
  }
  if (!dressed) {
    delete model.dress;
    delete model.tint;
    if (model.worn) {
      model.worn = Object.fromEntries(Object.entries(model.worn).map(([name, worn]) => {
        const { dress: _, ...bare } = worn;
        return [name, bare];
      }));
    }
  }
  return { ...own, model };
}
