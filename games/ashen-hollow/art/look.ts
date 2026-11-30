import * as THREE from 'three';
import { hash2, valueNoise } from '../../../engine/core/math';
import type { ActorAnimator, ModelledProp, Mood, SpatterLook } from '../../../engine/render/look';
import type { ItemLook } from '../effects/ground-items';
import { PIXELS_PER_TILE_OF_HEIGHT } from './pixel';
import type { GameLook, PlayActorLook, PlayPropLook, PlayStructureLook } from '../play/play-look';
import { ENEMIES } from '../content/enemies';
import { Ground, Prop } from '../content/tiles';

/** Ashen Hollow's look: KayKit models, and plain shapes in its palette for what has none, such as its walls. */

const colour = new THREE.Color();
const hsl = (h: number, s: number, l: number): number => colour.setHSL(h / 360, s / 100, l / 100).getHex();

/** The hero's lantern: a warm white light carried at head height, reaching `distance` tiles. */
const lantern = (distance: number): Mood['viewerLight'] => ({ colour: 0xfff1dd, height: 1.2, intensity: 1.4, distance });

const MOODS: Record<string, Mood> = {
  town: {
    background: 0x050407, ambient: 0x3a4a78, ambientIntensity: 0.9,
    moon: { colour: 0x8fa6e0, intensity: 0.9, direction: [-8, 18, 4] }, viewerLight: lantern(8.64),
    fill: { sky: 0x9ab0e8, ground: 0x2a2418, intensity: 0.9 },
  },
  tavern: {
    background: 0x050407, ambient: 0x6a4a32, ambientIntensity: 0.55, viewerLight: lantern(7.2),
    fill: { sky: 0xffd2a0, ground: 0x302010, intensity: 0.7 },
  },
  smithy: {
    background: 0x050407, ambient: 0x5a4636, ambientIntensity: 0.5, viewerLight: lantern(7.2),
    fill: { sky: 0xffd2a0, ground: 0x302010, intensity: 0.6 },
  },
  cottage: {
    background: 0x050407, ambient: 0x4a3a30, ambientIntensity: 0.38, viewerLight: lantern(7.2),
    fill: { sky: 0xffd2a0, ground: 0x302010, intensity: 0.5 },
  },
  crypt: {
    background: 0x030206, ambient: 0x2a2040, ambientIntensity: 0.2, viewerLight: lantern(7.04),
    fill: { sky: 0xb8a0ff, ground: 0x100818, intensity: 0.5 },
  },
};

const tall = (names: string[], height: number, turn: number | 'random' = 'random'): ModelledProp['model'] => ({
  names, fit: { type: 'height', height }, turn,
});
const wide = (names: string[], width: number, turn: number | 'random' = 0): ModelledProp['model'] => ({
  names, fit: { type: 'width', width }, turn,
});

/** KayKit models (CC0, see CREDITS.md); bushes and the anvil are plain shapes. */
const PROPS: Partial<Record<number, PlayPropLook>> = {
  [Prop.Tree]: { height: 1.9, model: tall(['tree-a', 'tree-b'], 1.9) },
  [Prop.DeadTree]: { height: 1.4, model: tall(['dead-tree'], 1.7) },
  [Prop.Rock]: { height: 0.5, model: tall(['rock-a', 'rock-c'], 0.55) },
  [Prop.Bush]: { shape: 'sphere', width: 0.7, height: 0.5, colour: 0x2c4528 },
  [Prop.Lamp]: { height: 1.5, model: tall(['lamp'], 1.6, 0) },
  [Prop.Well]: { height: 0.55, model: wide(['well'], 1.15) },
  [Prop.Brazier]: { height: 0.45, model: tall(['brazier'], 0.95, 0) },
  [Prop.Grave]: { height: 0.6, model: tall(['grave-a', 'grave-b', 'gravestone'], 0.75, 0) },
  [Prop.Table]: { height: 0.55, model: wide(['table'], 0.95) },
  [Prop.Barrel]: { height: 0.75, model: tall(['barrel'], 0.8) },
  [Prop.Crate]: { height: 0.7, model: wide(['crate'], 0.85) },
  [Prop.Anvil]: { shape: 'box', width: 0.6, height: 0.45, colour: 0x3a3a3e },
  [Prop.Bed]: { height: 0.4, model: wide(['bed'], 1.0, Math.PI / 2) },
  [Prop.Chest]: { height: 0.5, model: wide(['chest'], 0.75) },
  [Prop.Pillar]: { height: 1.6, model: tall(['pillar'], 1.7, 0) },
  [Prop.Bones]: { height: 0.12, model: wide(['bones', 'skull'], 0.45, 'random') },
};

/** Wall colours per room, and wall heights converted from pixels to tiles. */
const WALL_COLOURS: Record<string, number> = { tavern: 0x6e5137, smithy: 0x5d5954, cottage: 0x7a6246, crypt: 0x46444f };
/** Walls stay plain blocks: the packs' wall pieces are thin slabs, and stretching one into a block squashes its bricks. */
const wallLook = (levelId: string, heightPx: number, emissive = 0): PlayPropLook => ({
  shape: 'box', width: 1, height: heightPx / PIXELS_PER_TILE_OF_HEIGHT, colour: WALL_COLOURS[levelId] ?? 0x5d5954, emissive,
});

/** Where a building's roof stands, from the heights of its walls and roof in pixels. */
const roofTop = (wallPx: number, roofPx: number): number => wallPx / PIXELS_PER_TILE_OF_HEIGHT + roofPx / PIXELS_PER_TILE_OF_HEIGHT;
/** The building models' eaves and steps stand out past their walls, so each is fitted a little wider than its lot. */
const MODEL_MARGIN = 0.4;
const STRUCTURES: Record<string, PlayStructureLook> = {
  tavern: { roofTop: roofTop(46, 34), model: { name: 'tavern', rotation: 0, margin: MODEL_MARGIN } },
  smithy: { roofTop: roofTop(40, 28), model: { name: 'smithy', rotation: 0, margin: MODEL_MARGIN } },
  cottage: { roofTop: roofTop(36, 30), model: { name: 'cottage', rotation: 0, margin: MODEL_MARGIN } },
  crypt: { roofTop: roofTop(44, 18), model: { name: 'crypt', rotation: 0, margin: MODEL_MARGIN } },
};

/** Interior floors are tiled with dungeon floor pieces; the village keeps its painted ground. */
const FLOORS: Partial<Record<number, string>> = {
  [Ground.Wood]: 'floor-wood',
  [Ground.Stone]: 'floor-stone',
  [Ground.Crypt]: 'floor-stone',
};

const LIGHTS: Record<string, number> = { warm: 0xff9b3c, purple: 0xaa5aff, cold: 0x82aaff };

/** What killed enemies leave on the ground, sized for an ordinary body. */
const BLOOD = { radius: 0.35, colour: 0x4a0808, opacity: 0.75 };
const BONE_DUST = { radius: 0.3, colour: 0xd8d0b8, opacity: 0.55 };
/** An enemy's size and remains, scaled to its body. */
const body = (kind: string, remains: { radius: number; colour: number; opacity: number }) => {
  const scale = ENEMIES[kind]!.scale;
  return { scale, remains: { ...remains, radius: remains.radius * scale } };
};

/**
 * How every character's clips blend: quickly from one loop to the next, and more quickly still into a one-off, so a
 * swing lands when it's struck.
 */
const ANIMATOR: ActorAnimator = { rest: 'idle', blend: 0.15, oneOffBlend: 0.08, leanRate: 10, paceRange: [0.4, 5], shakeRate: 60 };

/** KayKit characters (CC0, see CREDITS.md); `models.json` lists which parts and animations each keeps. */
const ACTORS: Record<string, PlayActorLook> = {
  hero: {
    height: 1.15, radius: 0.24,
    model: {
      name: 'hero',
      animator: ANIMATOR, animations: { idle: 'Idle', move: 'Running_A', attack: '1H_Melee_Attack_Slice_Diagonal', cast: 'Spellcast_Shoot', hit: 'Hit_A', death: 'Death_A' },
    },
  },
  goblin: {
    height: 0.95, radius: 0.25, ...body('goblin', BLOOD),
    model: {
      name: 'goblin', tint: 0x9fd07a,
      animator: ANIMATOR, animations: { idle: 'Idle', move: 'Running_A', attack: '1H_Melee_Attack_Stab', hit: 'Hit_A', death: 'Death_A' },
    },
  },
  skeleton: {
    height: 1.15, radius: 0.26, ...body('skeleton', BONE_DUST),
    model: {
      name: 'skeleton', held: { name: 'skeleton-blade', bone: 'handslot.r' },
      animator: ANIMATOR, animations: { idle: 'Idle', move: 'Walking_A', attack: '1H_Melee_Attack_Chop', hit: 'Hit_A', death: 'Death_A' },
    },
  },
  archer: {
    height: 1.15, radius: 0.26, ...body('archer', BONE_DUST),
    model: {
      name: 'archer', held: { name: 'skeleton-crossbow', bone: 'handslot.r' },
      animator: ANIMATOR, animations: { idle: 'Idle', move: 'Walking_A', attack: '1H_Ranged_Shoot', hit: 'Hit_A', death: 'Death_A' },
    },
  },
  boss: {
    height: 1.8, radius: 0.42, ...body('boss', BONE_DUST),
    model: {
      name: 'boss', held: { name: 'skeleton-axe', bone: 'handslot.r' }, tint: 0xcbb8e8,
      animator: ANIMATOR, animations: { idle: 'Idle', move: 'Walking_A', attack: '2H_Melee_Attack_Chop', cast: 'Spellcast_Shoot', hit: 'Hit_A', death: 'Death_A' },
    },
  },
  elder: { height: 1.1, radius: 0.26, model: { name: 'elder', animator: ANIMATOR, animations: { idle: 'Idle' } } },
  innkeeper: { height: 1.15, radius: 0.28, model: { name: 'innkeeper', animator: ANIMATOR, animations: { idle: 'Idle' } } },
  smith: { height: 1.1, radius: 0.28, model: { name: 'smith', animator: ANIMATOR, animations: { idle: 'Idle' } } },
};

/** URLs of the built models, by name, for the model library to load. */
/** Liquid thrown off an actor: mostly a fine spray with now and then a fat drop, splatting where it lands and lying a while. */
const SPATTER: SpatterLook = {
  gravity: 9.8,
  droplet: { speed: [0.5, 2.7], rise: [0.4, 2.8], size: [0.01, 0.03] },
  fat: { share: 0.15, speed: [0.5, 3.7], size: [0.035, 0.055] },
  splat: { size: [1.4, 3.4], smear: { perSpeed: [0.25, 0.55], most: 1.8 }, spreadSeconds: 0.15, lieSeconds: 25, drySeconds: 6, opacity: 0.88 },
  splash: { speed: 1.5, count: [0, 2], ahead: [0.06, 0.22], aside: 0.06, size: [0.4, 0.9], stretch: [1, 1.6] },
  puddle: { blobs: [4, 6], spread: 0.5, size: [0.35, 0.65], stretch: [1, 1.5] },
};

/** Things lying on the ground are coins of their colour, glowing a little, bobbing and turning to catch the eye. */
const coin = (colour: number): ItemLook => ({
  colour, glow: 0.35, coin: { radius: 0.12, thickness: 0.06 }, height: 0.08, bob: { height: 0.03, rate: 3 }, spin: 1.5,
});

export const MODEL_URLS: Record<string, string> = Object.fromEntries(
  Object.entries(import.meta.glob<string>('./models/*.glb', { query: '?url', import: 'default', eager: true })).map(
    ([path, url]) => [path.slice('./models/'.length, -'.glb'.length), url],
  ),
);

export const ashenHollowLook: GameLook = {
  // The classic 2:1 isometric look: 30° above the ground without perspective, a tile twice as wide as it is tall on screen.
  camera: {
    pitch: 30,
    screenOffset: 24, follow: 7, zoom: { screen: 430, range: [0.78, 1.3] }, shake: { pixels: 10, decay: 1.6, rate: 60 },
  },
  effects: {
    projectiles: {
      skill: { shape: 'orb', colour: 0xffa040, radius: 0.15, height: 0.52 },
      shot: { shape: 'bolt', colour: 0xe8e1cc, radius: 0.025, length: 0.55, height: 0.52 },
    },
    decal: { fadeSeconds: 3 }, flash: { height: 0.4, start: 0.4, opacity: 0.6 },
    spatter: SPATTER,
    marker: { inner: 0.22, outer: 0.3, seconds: 0.6, growth: 1.6 },
  },
  // Lamps and torches pool their light wide and soft, and flicker as flames do, from two waves out of step.
  glows: {
    reach: 1.5, strength: 0.75,
    flicker: [{ rate: 9, depth: 0.06, phase: 1 }, { rate: 23, depth: 0.04, phase: 3 }],
    height: { full: 1.2, fade: 1 },
  },
  play: {
    walkMarker: 0xe8d6a6, targetMarker: 0xff5a4a,
    guide: {
      name: 0xe8d6a6,
      arrow: {
        colour: 0xffd25a, ring: 1.3, length: 0.6, chevron: { spread: 0.85, notch: 0.45 },
        opacity: [0.45, 0.85], pulsesPerSecond: 0.7, turnSeconds: 0.3,
      },
    },
    skillLight: 0xff9b3c, telegraphLight: 0xaa5aff, bossLight: 0xaa5aff,
    warningCircle: 0xb46bff,
    items: { gold: coin(0xe8b84a), healingItem: coin(0xd2303a) },
    smoke: { colour: 0x6b6672, size: [0.12, 0.42], opacity: 0.35 },
    explosion: { flash: 0xff9a3a, scorch: 0x120a06 },
    slam: { flash: 0xb98cff, scorch: 0x24123a },
  },
  mood: (levelId) => MOODS[levelId] ?? MOODS.town!,
  groundColour(kind, tx, ty, levelId) {
    const n = valueNoise(tx * 0.18 + (levelId === 'town' ? 0 : 50), ty * 0.18);
    const h = hash2(tx, ty, 5);
    switch (kind) {
      case Ground.Grass:
        return hsl(88 + n * 22, 26 + n * 12, 21 + n * 8 + h * 3);
      case Ground.DeadGrass:
        return hsl(38 + n * 10, 16 + n * 6, 20 + n * 6 + h * 3);
      case Ground.Path:
        return hsl(30 + n * 6, 22 + n * 6, 26 + n * 6 + h * 3);
      case Ground.Stone:
        return hsl(30 + h * 15, 5 + h * 4, 33 + n * 5 + h * 5);
      case Ground.Water:
        return hsl(205 + n * 8, 45, 16 + n * 5);
      case Ground.Wood:
        return hsl(26 + h * 6, 36 + n * 6, 22 + n * 4 + h * 4);
      case Ground.Crypt:
        return hsl(250 + h * 20, 5 + h * 4, 18 + n * 5 + h * 4);
      default:
        return 0x000000;
    }
  },
  floorModel: (kind, levelId) => (levelId === 'town' ? null : FLOORS[kind] ?? null),
  prop(kind, levelId) {
    if (kind === Prop.Wall) return wallLook(levelId, levelId === 'crypt' ? 58 : 70);
    if (kind === Prop.WallTorch) return wallLook(levelId, levelId === 'crypt' ? 58 : 70, 0x2a1200);
    if (kind === Prop.WallLow) return wallLook(levelId, 14);
    return PROPS[kind] ?? null;
  },
  structure: (kind) => STRUCTURES[kind] ?? STRUCTURES.cottage!,
  lightColour: (name) => LIGHTS[name] ?? LIGHTS.warm!,
  actor: (kind) => ACTORS[kind] ?? ACTORS.hero!,
};
