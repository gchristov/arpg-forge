import { describe, expect, it } from 'vitest';
import { checkContent } from './rules/content-checks';
import { MODEL_URLS, unrecalledLook } from './art/look';
import { Ground, Prop } from './content/tiles';
import { unrecalledContent } from './content/world';
import { ARENA } from './levels/arena';
import { LEAP, LEAP_CLIPS } from './extensions/leap';
import { attackOf } from './rules/moves/attacks';
import { MOVES } from './rules/moves/names';

const content = unrecalledContent();

describe('Unrecalled content', () => {
  it('passes the rules\' content checks', () => {
    expect(checkContent(content)).toEqual([]);
  });

  it('gives every machine\'s every blow a reach past its own body', () => {
    for (const [kind, type] of Object.entries(content.enemies)) {
      if (type.ranged) continue;
      for (const name of type.combo?.names ?? [MOVES.strike]) {
        const { reach } = attackOf(type, name);
        expect(reach, `${kind} ${name}`).toBeGreaterThan(0);
        expect(reach, `${kind} ${name}`).toBeGreaterThanOrEqual(type.radius);
      }
    }
  });

  it('draws the arena\'s walls, floor and props with models that were built', () => {
    const walls = unrecalledLook.walls!(ARENA)!;
    const props = Object.values(Prop).flatMap((kind) => unrecalledLook.prop(kind, ARENA)?.model?.names ?? []);
    const names = [
      walls.panel, walls.kit.inner, walls.kit.outer, ...(walls.crown ?? []).filter((name) => name !== null),
      ...(walls.fixtures ?? []).map((f) => f.name), unrecalledLook.floorModel!(Ground.Plate, ARENA)!, ...props,
    ];
    expect(names.filter((name) => !MODEL_URLS[name])).toEqual([]);
  });

  it('gives every actor kind a model that was built', () => {
    const kinds = ['hero', ...Object.keys(content.enemies)];
    const missing = kinds.filter((kind) => {
      const model = unrecalledLook.actor(kind).model;
      return !model || !MODEL_URLS[model.name];
    });
    expect(missing).toEqual([]);
  });

  it('gives every clip a machine\'s moves play a clip in its look', () => {
    const missing = Object.entries(content.enemies).flatMap(([kind, type]) => {
      const clips = [...(type.combo?.names ?? ['attack']), ...(type.brain?.[LEAP] ? Object.values(LEAP_CLIPS) : [])];
      const look = unrecalledLook.actor(kind);
      return clips.filter((clip) => !look.model?.animations[look.moveClips?.[clip]?.clip ?? clip]).map((clip) => `${kind}: ${clip}`);
    });
    expect(missing).toEqual([]);
  });
});
