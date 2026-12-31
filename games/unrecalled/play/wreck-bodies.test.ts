import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { unrecalledLook } from '../art/look';
import { unrecalledContent } from '../content/world';
import { createGameState } from '../rules/setup';
import { makeEnemy } from '../rules/spawning';
import type { Enemy } from '../rules/state';
import { WreckBodies, type BodyFinder } from './wreck-bodies';

/** The names of the nodes in the built model `name`, read from its .glb's JSON. */
function boneNames(name: string): string[] {
  const glb = readFileSync(new URL(`../art/models/${name}.glb`, import.meta.url));
  const jsonLength = glb.readUInt32LE(12);
  const json = JSON.parse(glb.subarray(20, 20 + jsonLength).toString()) as { nodes: Array<{ name?: string }> };
  return json.nodes.map((n) => n.name ?? '');
}

const LOOK = { bone: { crawler: 'Body' }, settleSeconds: 2 };

/** A finder whose bones lie at `body`, counting how often it's asked, drawing fallen machines under `fallen:<id>`. */
function finder(body: { x: number; y: number } | null) {
  const asked: string[] = [];
  const found: BodyFinder = {
    bone: (id, _bone, out) => {
      asked.push(id);
      if (!body) return false;
      Object.assign(out, { ...body, h: 0.3 });
      return true;
    },
    drawnId: (e) => (e.dead ? `fallen:${e.id}` : String(e.id)),
  };
  return { asked, found };
}

function crawler(dead: boolean, deadFor = 0): Enemy {
  const state = createGameState(unrecalledContent(), 1);
  return Object.assign(makeEnemy(state, 'crawler', 5, 5, 1), { dead, deadFor });
}

describe('wreck bodies', () => {
  it('finds a fallen machine where its body bone lies, under the id it is drawn as', () => {
    const { asked, found } = finder({ x: 6.2, y: 4.1 });
    const bodies = new WreckBodies(found, LOOK);
    const e = crawler(true, 0.5);
    expect(bodies.of(e, { x: 0, y: 0 })).toEqual({ x: 6.2, y: 4.1 });
    expect(asked).toEqual([`fallen:${e.id}`]);
  });

  it('takes a standing machine, an unknown kind or one not drawn where the rules stand it', () => {
    const standing = finder({ x: 9, y: 9 });
    expect(new WreckBodies(standing.found, LOOK).of(crawler(false), { x: 0, y: 0 })).toEqual({ x: 5, y: 5 });
    expect(standing.asked).toEqual([]);
    expect(new WreckBodies(finder(null).found, LOOK).of(crawler(true, 3), { x: 0, y: 0 })).toEqual({ x: 5, y: 5 });
    expect(new WreckBodies(finder({ x: 9, y: 9 }).found, { ...LOOK, bone: {} }).of(crawler(true, 3), { x: 0, y: 0 }))
      .toEqual({ x: 5, y: 5 });
  });

  it('keeps a body once it has settled, asking for its bone no more, until the wreck is gone', () => {
    const body = { x: 6, y: 4 };
    const { asked, found } = finder(body);
    const bodies = new WreckBodies(found, LOOK);
    const e = crawler(true, 1);
    bodies.of(e, { x: 0, y: 0 });
    e.deadFor = 2.5;
    bodies.of(e, { x: 0, y: 0 });
    body.x = 99;
    expect(bodies.of(e, { x: 0, y: 0 })).toEqual({ x: 6, y: 4 });
    expect(asked).toHaveLength(2);
    bodies.keepOnly([]);
    expect(bodies.of(e, { x: 0, y: 0 })).toEqual({ x: 99, y: 4 });
  });

  it('knows the body bone of every machine kind, a bone of its built model', () => {
    for (const kind of Object.keys(unrecalledContent().enemies)) {
      const bone = unrecalledLook.play.wreckBody.bone[kind];
      expect(bone, kind).toBeDefined();
      expect(boneNames(unrecalledLook.actor(kind).model!.name), kind).toContain(bone);
    }
  });
});
