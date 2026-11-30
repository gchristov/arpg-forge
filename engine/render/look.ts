import type * as THREE from 'three';
import type { Level } from '../world/level';
import type { Fit } from './model-instancing';

/**
 * How a game looks, supplied by the game. The renderer asks it for colours, shapes and moods by kind, so the
 * engine draws any game without knowing its names.
 */
export interface PropLook {
  /** The simple shape drawn when there's no model, or it didn't load. */
  shape: 'box' | 'cylinder' | 'cone' | 'sphere';
  width: number;
  height: number;
  colour: number;
  emissive?: number;
  /** Models from the game's library; each tile picks one of `names`, and turns by `turn` radians or at random. */
  model?: { names: string[]; fit: Fit; turn?: number | 'random' };
}

export interface StructureLook {
  wall: number;
  roof: number;
  wallHeight: number;
  roofHeight: number;
  /**
   * A model fitted onto the structure's lot, turned `rotation` radians so its door faces the right way, and spreading
   * `margin` tiles past the lot's width and depth, for a model whose eaves and steps stand out past its walls.
   */
  model?: { name: string; rotation: number; margin: number };
  /** Pieces to build the structure from, wall by wall, in place of one model. */
  kit?: BuildingKit;
}

/**
 * A kit of models a building is put together from. Wall pieces lie along z with their face towards +x, as wall panels
 * do (`WallLook.panel`), and are all scaled as `wall[0]` is to span `span` tiles, so parts of one kit fit together.
 */
export interface BuildingKit {
  span: number;
  /** Plain wall pieces; each piece picks one. */
  wall: string[];
  /**
   * A wall piece with windows, on the sides the camera sees: of each run of whole pieces, the first and then every
   * `every.ground`th on the ground, and every `every.upper`th above it.
   */
  window?: { name: string; every: { ground: number; upper: number } };
  /** A band laid along the top of each block's walls. */
  top?: string;
  /** A railing round the roofs of blocks lower than the tallest, standing `inset` tiles in from the roof's edge. */
  rail?: { name: string; inset: number };
  /** A door frame lying along x, fitted to `width` by `height` tiles around the door. */
  door: { name: string; width: number; height: number };
  /** A column standing wherever the walls turn a corner, on every storey. */
  corner?: string;
  /**
   * Plates laid over the roof, and things standing on it, such as vents and fans: scaled like the kit's pieces, or
   * fitted `width` tiles across, for models from elsewhere. Things stand on about `share` of the plates, and always on
   * the first.
   */
  roof: string;
  roofProps?: { pieces: Array<string | { name: string; width: number }>; share: number };
  /** The light inside, seen through the door, filling each block from `inset` tiles inside its walls. */
  inside: { colour: number; inset: number };
  /**
   * Lit windows: the window piece's glass, by material name, glows `colour`, and the windows on the ground cast the
   * light `light` outside, if given. With `byStorey`, each storey's windows are drawn apart, for the game to change
   * their glass a storey at a time (`SceneRenderer.windowGlass`).
   */
  glass?: { material: string; colour: number; light?: WindowLight; byStorey?: boolean };
  /** A lit sign over the door, `width` by `height` tiles, its middle `above` tiles over the top of the door. */
  sign?: { colour: number; width: number; height: number; above: number };
  /** A colour the walls, columns, bands and door are multiplied by, so buildings from one kit can each have their own paint. */
  tint?: number;
}

/**
 * The light a lit window casts on the ground outside: a level light named `colour` (`Look.lightColour`), `out` tiles
 * out from the window, of `radius` tiles and `intensity`, flickering by `flicker` (`LevelLight`).
 */
export interface WindowLight {
  colour: string;
  out: number;
  radius: number;
  intensity: number;
  flicker: number;
}

/**
 * How an actor's model plays its clips, by the game's own feel: the clip it starts in, and how long it takes to blend
 * from one looping clip to the next, and into a one-off.
 */
export interface ActorAnimator {
  /** The game's name for the clip it starts in, and shows in place of a looping clip its model lacks. */
  rest: string;
  /** Seconds to blend from one looping clip to the next, and from a one-off back to the looping clip. */
  blend: number;
  /** Seconds to blend into a one-off. */
  oneOffBlend: number;
  /** How quickly it leans in and back: the share of the way it closes in a second, at most all of it in a frame. */
  leanRate: number;
  /** The slowest and fastest the `matchPace` clip plays, as times its own pace, so a badly measured clip still looks like walking. */
  paceRange: [number, number];
}

/** A model held on one of an actor's bones, such as something carried in a hand. */
export interface HeldProp {
  /** A model from the game's model library. */
  name: string;
  /** The bone that holds it, by its name in the model file. */
  bone: string;
  /** Its longest side, in tiles, for a model not made for this bone; without it, the model sits on the bone as it is. */
  length?: number;
  /** Turns about the bone's x, y and z, in radians, to point it the way the hand holds it. */
  turn?: [number, number, number];
  /** How far it sits from the bone, in tiles along the bone's own axes, so the grip lands in the hand. */
  offset?: [number, number, number];
}

/** How a hovering actor floats. */
export interface HoverLook {
  /** Tiles above the ground the model floats. */
  height: number;
  /** It bobs this many tiles up and down, this many times a second. */
  bob: { height: number; rate: number };
  /** Its shadow's radius, as times the actor's, and how dark it is. */
  shadow: { size: number; opacity: number };
}

export interface ActorLook {
  /** Drawn as a faint outline wherever something nearer hides it, so the player never loses it. */
  seenThrough?: { colour: number; opacity: number };
  /** Colour and size of the simple shape drawn when there's no model, or while it loads. */
  colour: number;
  height: number;
  radius: number;
  /** For flying machines and spirits: how the model floats and the shadow that shows it's off the ground. */
  hover?: HoverLook;
  /** A model from the game's model library, scaled to `height`. */
  model?: {
    name: string;
    /** The model's clips, by the game's own name for each, such as `idle` or `attack`. */
    animations: Record<string, string>;
    animator: ActorAnimator;
    /** Multiplies the model's colours, for example to turn a rogue into a goblin. */
    tint?: number;
    /**
     * Adds the game's own pieces to the model once it's built, such as lines drawn over one of its parts. Materials
     * handed to `keep` flash when the actor is hit and fade with it.
     */
    dress?: (model: THREE.Object3D, keep: (material: THREE.Material) => void) => void;
    /** A separate model it holds on one of its bones. */
    held?: HeldProp;
    /**
     * How it looks holding each thing the game can put in its hand, by the game's name for it: the model in hand, in
     * place of `held`, and the clips that change, by the game's names for them.
     */
    holding?: Record<string, { held?: HeldProp; animations?: Record<string, string> }>;
    /**
     * The game's name for the clip played faster or slower to match how fast the actor moves, such as a walk, so its
     * feet stay planted. Leave it off for clips meant to play at their own pace whatever the speed.
     */
    matchPace?: string;
  };
}

export interface Mood {
  background: number;
  ambient: number;
  ambientIntensity: number;
  /**
   * How strongly surfaces reflect the look's `environment` (0 to 1), so metal and gloss look as their models were made
   * to. It also brightens every surface a little, as light bouncing round the room would. Without it, nothing reflects.
   */
  reflections?: number;
  /**
   * How glossy spills on the ground are (`spatter`): their roughness and reflectivity, from 0 to 1, so they shine with
   * the room's reflections and the lights over them, as a spill on polished metal would. Matt if not given, as a spill
   * soaking into earth.
   */
  spills?: { roughness: number; reflectivity: number };
  /**
   * A directional light that casts shadows, for outdoor levels, shining from `direction`: x and z along the map's x and
   * y, and y up, of any length.
   */
  moon?: { colour: number; intensity: number; direction: [number, number, number] };
  /** The light the viewer carries, so the area around them is always visible. */
  viewerLightRadius: number;
  /**
   * What the viewer's light is like: its colour, how high above the ground it's carried, in tiles, how bright, and how
   * far its fall-off reaches, as times `viewerLightRadius`.
   */
  viewerLight: { colour: number; height: number; intensity: number; reach: number };
  /** Soft light from above and below that keeps figures readable in the dark without lighting the ground much. */
  fill?: { sky: number; ground: number; intensity: number };
}

/**
 * Walls drawn the way isometric action games draw them: thin panels from a modular kit standing on the edges where wall
 * tiles meet the floor, rather than blocks filling the wall tiles. The rules still treat wall tiles as solid.
 */
export interface WallLook {
  /** Prop kinds that are walls. Their tiles draw no prop of their own. */
  props: number[];
  /** A straight wall panel model, lying along z with its face towards +x. */
  panel: string;
  /** Tiles one panel spans; it's scaled evenly to that length, and runs of wall are split into pieces this long. */
  span: number;
  /**
   * Models fixed to walls of these prop kinds, such as lamps: one on each face that looks onto the floor, except on
   * front walls. Each is scaled as the panel is, so parts of one kit fit together, with its origin on the face `height`
   * tiles up. `turn` rotates it about the vertical, then `tilt` about the line of the wall, to face it into the room
   * (+x). Both are in radians.
   */
  fixtures?: WallFixture[];
  /**
   * Walls between the room and the camera turn see-through round the viewer within `radius` tiles, so the viewer is
   * never hidden behind one.
   */
  cutaway?: {
    radius: number;
    /** Within this share of the radius, walls are as see-through as they get. */
    clear: number;
    /** How solid walls stay where they're cut away most, from 0 to 1, so what's set in them, like doorways, still shows. */
    opacity?: number;
  };
  /**
   * The corner pieces of the modular kit the panel comes from: walls are laid on the kit's own grid of `span`-tile
   * cells, with an inner piece wherever a room turns and an outer one wherever a wall juts into a room, all in the
   * kit's own frame. Rooms are drawn on that grid for the pieces to come out whole.
   */
  kit: {
    /** How long a straight panel is, and each arm of a corner piece, in the kit's own units. */
    cell: number;
    inner: string;
    outer: string;
    /**
     * A door frame stood in every doorway, a portal set into a wall, filling the cell of wall it's in, `height` tall in
     * the kit's own units.
     */
    door?: { name: string; height: number };
  };
  /**
   * Prop kinds that are partitions: inner walls a tile thick between rooms of a kit-walled building, drawn as panels
   * down the middle of their tiles, with a door frame in each gap a cell wide. They block sight like walls.
   */
  partitions?: number[];
  /**
   * Models laid along the top of every full-height wall, in the panel's own frame and fitted as it is, such as cables
   * running over the wall: what the player glimpses past the top of a wall. Each piece of wall picks one; null leaves it
   * bare.
   */
  crown?: Array<string | null>;
}

export interface WallFixture {
  props: number[];
  name: string;
  height: number;
  turn?: number;
  tilt?: number;
}

/**
 * How a kind of projectile is drawn, `height` tiles above the ground: a glowing `orb` of `radius` tiles, or a thin
 * `bolt` that long along the way it flies.
 */
export type ProjectileLook = { colour: number; height: number } & (
  | { shape: 'orb'; radius: number }
  | { shape: 'bolt'; radius: number; length: number }
);

/** How a kind of thing lying on the ground is drawn: a coin, glowing a little so it catches the eye. */
export interface ItemLook {
  colour: number;
  /** How strongly it glows in its own colour, from 0 to 1. */
  glow: number;
  /** Its radius and thickness, in tiles. */
  coin: { radius: number; thickness: number };
  /** Tiles its middle sits above the ground. */
  height: number;
  /** While it lies still, it bobs `height` tiles up and down, `rate` radians a second. */
  bob: { height: number; rate: number };
  /** Radians a second it turns. */
  spin: number;
}

/** A range something is picked from at random, from the first value to the second. */
export type Range = [number, number];

/**
 * How liquid thrown off an actor flies and lies (`SceneRenderer.spatter`). Speeds are in tiles a second and sizes in
 * tiles; each droplet picks its own from each range.
 */
export interface SpatterLook {
  /** Tiles a second squared that droplets fall at. */
  gravity: number;
  /** Mostly a fine spray: how fast it's thrown along the ground and up, and how big its droplets are. */
  droplet: { speed: Range; rise: Range; size: Range };
  /** Now and then a fat drop thrown further: this share of droplets, with their own speed along the ground and size. */
  fat: { share: number; speed: Range; size: Range };
  /**
   * A droplet splats where it lands, `size` times its own, smeared longer along the way it flew by `perSpeed` times its
   * speed, up to `most` times longer. A splat spreads over `spreadSeconds`, lies `lieSeconds`, then dries away over
   * `drySeconds`, and shows at `opacity` (0 to 1).
   */
  splat: {
    size: Range;
    smear: { perSpeed: Range; most: number };
    spreadSeconds: number;
    lieSeconds: number;
    drySeconds: number;
    opacity: number;
  };
  /**
   * A droplet landing faster than `speed` scatters `count` tiny drops on ahead of it, each `ahead` tiles further on and
   * up to `aside` tiles to either side, `size` times the droplet's and stretched `stretch` times.
   */
  splash: { speed: number; count: Range; ahead: Range; aside: number; size: Range; stretch: Range };
  /**
   * A puddle is `blobs` splats within half its radius of its middle, each `size` times its radius and stretched
   * `stretch` times.
   */
  puddle: { blobs: Range; size: Range; stretch: Range };
}

/** What the engine's pooled effects look like. */
export interface EffectsLook {
  /** Each kind of projectile the game shows, by its own name for the kind. */
  projectiles: Record<string, ProjectileLook>;
  /** Circles on the ground, such as warnings of where something will land; none if not given. */
  groundCircle?: number;
  /** Things lying on the ground, by the game's name for their kind. */
  items: Record<string, ItemLook>;
  /** Marks on the ground fade out over their last `fadeSeconds`. */
  decal: { fadeSeconds: number };
  /**
   * A flash is a ball `height` tiles up that grows from `start` times its radius to its full radius over its life,
   * fading from `opacity` to nothing.
   */
  flash: { height: number; start: number; opacity: number };
  /**
   * A puff of smoke grows from the first radius to the second, in tiles, over its life, fading from `opacity` to
   * nothing; no smoke if not given.
   */
  smoke?: { size: Range; opacity: number };
  spatter: SpatterLook;
  /** The ring shown on the ground where the player taps, in the colour the game shows it in. */
  marker: MarkerLook;
  /** An arrow on the ground pointing the way somewhere; none if not given. */
  arrow?: GoalArrowLook;
}

/** A ring on the ground that grows and fades. */
export interface MarkerLook {
  /** Its inner and outer radius, in tiles. */
  inner: number;
  outer: number;
  /** Seconds it shows for, and how many times its size it grows to as it fades. */
  seconds: number;
  growth: number;
}

/** A chevron flat on the ground beside the viewer, pointing the way to a goal. */
export interface GoalArrowLook {
  colour: number;
  /** How far it lies from the middle of the viewer's body on screen, in tiles at zoom 1, and its length in tiles. */
  ring: number;
  length: number;
  /** How far each of its arms spreads to the side, and how far behind its middle the notch in its back sits, as shares of half its length. */
  chevron: { spread: number; notch: number };
  /** It breathes between these opacities, this many times a second. */
  opacity: [number, number];
  pulsesPerSecond: number;
  /** How quickly it swings round to a new heading: most of the way in about this many seconds. */
  turnSeconds: number;
}

/** How the camera looks at the world. */
export interface CameraLook {
  /** Degrees above the ground the camera looks down: 30 gives the classic 2:1 isometric look, more shows more of the ground. */
  pitch: number;
  /** The vertical field of view in degrees, for perspective; without it, or at 0, the camera draws without perspective. */
  fieldOfView?: number;
  /** How close the camera stands: 1 when a tile is 64 pixels wide on a typical screen, more to see the world larger. */
  closeness?: number;
  /**
   * In place of `closeness` and `fieldOfView` while the screen is taller than it is wide, such as a phone held upright,
   * whose narrow width would otherwise show little either side of the viewer. The same as on a wide screen if not given.
   */
  portrait?: { closeness?: number; fieldOfView?: number };
  /** Pixels below the middle of the screen the viewer is framed, so more of what's ahead is in view. */
  screenOffset: number;
  /** How quickly the camera catches up with the viewer: the share of the way it closes in `t` seconds is `1 - e^(-follow·t)`. */
  follow: number;
  /** How the view zooms with the screen: 1 on a screen whose shorter side is `screen` pixels, kept within `range`. */
  zoom: { screen: number; range: [number, number] };
  /** At full strength, shake moves the view up to `pixels` each way; it dies down by `decay` a second. */
  shake: { pixels: number; decay: number };
}

/** How the light map's glows light the world (`LightMap`). */
export interface GlowLook {
  /** A level light glows `reach` times its radius, and `strength` times its intensity. */
  reach: number;
  strength: number;
  /**
   * A flickering light's reach wavers by the sum of these waves, each `rate` radians a second, `depth` times its
   * flicker, and starting `phase` times its seed along.
   */
  flicker: Array<{ rate: number; depth: number; phase: number }>;
  /** Glows light surfaces fully up to `full` tiles above the ground, and fade to nothing over `fade` tiles above that. */
  height: { full: number; fade: number };
}

/**
 * What shiny surfaces reflect: a scene, such as three.js's `RoomEnvironment`, made into a reflection once, blurred by
 * `blur`. Each mood says how strongly it shows (`Mood.reflections`).
 */
export interface EnvironmentLook {
  scene(): THREE.Scene;
  blur: number;
}

export interface Look {
  camera: CameraLook;
  effects: EffectsLook;
  glows: GlowLook;
  /** What shiny surfaces reflect; without it, nothing does. */
  environment?: EnvironmentLook;
  mood(levelId: string): Mood;
  groundColour(kind: number, tx: number, ty: number, levelId: string): number;
  /** A floor model laid over ground tiles of this kind, if any. */
  floorModel?(kind: number, levelId: string): string | null;
  /** Null for prop kinds that aren't drawn as a prop, such as building tiles. */
  prop(kind: number, levelId: string): PropLook | null;
  structure(kind: string): StructureLook;
  /** How walls are drawn on a level; without it, or if the models don't load, wall props are drawn as props. */
  walls?(levelId: string): WallLook | null;
  /** What lies past a level's playable world; without it, the level ends where its map does. */
  surroundings?(level: Level): Surroundings | null;
  lightColour(name: string): number;
  actor(kind: string): ActorLook;
}

/**
 * What lies past a level's playable world, fading into darkness away from it, so the player never sees where the map
 * stops: ground under its walls and on past its edges, and scenery standing in the dark.
 */
export interface Surroundings {
  /** How many tiles past the map's edges the ground carries on. Past an edge, it's the ground at the nearest edge tile. */
  margin: number;
  /**
   * The ground kind drawn where the map has none, such as under its walls. Without it, the ground stops at the walls,
   * as indoors, where what lies past them is only hinted at.
   */
  ground?: number;
  /** Ground within `lit` tiles of the playable world is fully lit; past that, it takes `fade` tiles to fade into darkness. */
  lit: number;
  fade: number;
  /** Things standing in the dark, drawn like props of their kind at these points; they're only ever seen. */
  scenery: Array<{ prop: number; x: number; y: number }>;
}
