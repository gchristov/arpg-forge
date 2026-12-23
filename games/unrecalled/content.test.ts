import { describe, expect, it } from 'vitest';
import { checkContent } from './rules/content-checks';
import { MODEL_URLS, unrecalledLook } from './art/look';
import { Ground, Prop } from './content/tiles';
import { unrecalledContent } from './content/world';
import { ARENA, ARENA_WAVES } from './levels/arena';

const content = unrecalledContent();

describe('Unrecalled content', () => {
  it('passes the rules\' content checks', () => {
    expect(checkContent(content)).toEqual([]);
  });

  it("sends only machine kinds that exist in the arena's waves", () => {
    expect(ARENA_WAVES.kinds.filter((kind) => !content.enemies[kind])).toEqual([]);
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
});
