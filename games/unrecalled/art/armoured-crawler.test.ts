import { createHash } from 'node:crypto';
import { NodeIO, type Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { beforeAll, describe, expect, it } from 'vitest';
import { HEAVY_STEPS, HUNTER_LOOKS } from './hunter-look';
import { CRAWLER_TURRET, unrecalledLook } from './look';

const read = async (name: string): Promise<Document> => {
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  return io.read(`games/unrecalled/art/models/${name}.glb`);
};
const textures = (doc: Document): string[] =>
  doc.getRoot().listTextures().map((t) => createHash('sha1').update(t.getImage()!).digest('hex')).sort();

/** The plates the game will knock off one by one, each carried by a bone of its own. */
const PLATES = [
  'Plate.Front', 'Plate.FrontL', 'Plate.FrontR', 'Plate.SideL', 'Plate.SideR', 'Plate.Back', 'Plate.Top', 'Plate.Turret',
  'Plate.LegFL', 'Plate.LegFR', 'Plate.LegBL', 'Plate.LegBR',
];

describe('the armoured crawler\'s built model', () => {
  let crawler: Document;
  let loader: Document;
  beforeAll(async () => {
    [crawler, loader] = await Promise.all([read('armoured-crawler'), read('loader')]);
  });

  it('has every clip its look plays', () => {
    const clips = crawler.getRoot().listAnimations().map((a) => a.getName());
    const wanted = Object.values(unrecalledLook.actor('armouredCrawler').model!.animations);
    expect(wanted.filter((clip) => !clips.includes(clip))).toEqual([]);
  });

  it('has the bones the game turns and places things on, and one for each plate', () => {
    const joints = crawler.getRoot().listSkins().flatMap((s) => s.listJoints().map((j) => j.getName()));
    const wanted = [
      CRAWLER_TURRET.bone, 'Barrels', 'Muzzle', 'Casings', HUNTER_LOOKS.armouredCrawler!.eyes.bone,
      ...HEAVY_STEPS.feet.armouredCrawler!, ...PLATES,
    ];
    expect(wanted.filter((bone) => !joints.includes(bone))).toEqual([]);
  });

  it('shares the loader\'s texture, adding none of its own, in one draw', () => {
    expect(textures(crawler)).toEqual(textures(loader));
    expect(crawler.getRoot().listMaterials()).toHaveLength(1);
    expect(crawler.getRoot().listMeshes().flatMap((m) => m.listPrimitives())).toHaveLength(1);
  });
});
