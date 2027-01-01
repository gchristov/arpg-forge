import type { EnemyAbility } from './abilities';
import type { EnemyBrain } from './enemy-brain';
import type { HeroGuard } from './hero-guards';
import type { HeroMove } from './hero-moves';
import type { WeaponAttack } from './weapon-attacks';
import type { Level } from './level';

export interface SpawnPoint {
  kind: string;
  x: number;
  y: number;
}

/** Where one enemy starts. */
export interface EnemySpawn extends SpawnPoint {
  /** Its own strength, in place of its level's `enemyStrength`. */
  strength?: number;
}

/** Enemies placed together on a level, as a group a game can bring back together. */
export interface Crowd {
  id: string;
  spawns: EnemySpawn[];
}

/** Something on a tile that opens once and spills its contents, such as a chest. */
export interface Container {
  tx: number;
  ty: number;
  gold: number;
  healingItems: number;
}

export interface LevelContent {
  level: Level;
  spawns: EnemySpawn[];
  /** Enemies placed in crowds, each spawned with the level like `spawns`. */
  crowds?: Crowd[];
  containers?: Container[];
  /**
   * How much tougher than their kind the level's enemies are: their health and damage are multiplied by it. 1 if not
   * given.
   */
  enemyStrength?: number;
}

export type Range = [min: number, max: number];

export interface EnemyType {
  hp: number;
  damage: Range;
  /** Tiles a second. */
  speed: number;
  /**
   * Attack reach in tiles, on top of both bodies' radii: how far it shoots, and the reach of a melee blow that doesn't
   * give its own in `attacks`.
   */
  range: number;
  /** Attacks with projectiles from a distance, and backs away when the hero gets close. */
  ranged?: boolean;
  /** Seconds between attacks, varied by ±15%. */
  cooldown: number;
  /** Seconds from starting an attack to it landing. */
  windUp: number;
  /**
   * Its melee blows come in runs of `blows`, each wound up afresh `gapSeconds` after the one before lands, its
   * `cooldown` the pause after a run's last. A run ends early, with that pause, if its foe is out of reach when the next
   * blow is due. A run's last blow lands `finisher` times as hard (1 if not given). Each blow is a move by its name in
   * `names`, in turn, playing the clip of that name; a strike, playing `attack`, if not given. One blow at a time if
   * not given.
   */
  combo?: { blows: number; gapSeconds: number; finisher?: number; names?: string[] };
  /**
   * Its melee blow sweeps an arc: it lands on everyone on its foe's side within reach and this many radians either side
   * of the way it faces, rather than only on its foe. For a blow that doesn't give its own in `attacks`.
   */
  arc?: number;
  /**
   * Its melee blows' own reach, arc and aim, by each blow's move name (a name in `combo.names`, or `strike`), such as
   * a blade's, measured from where the blade is in its clip as the blow lands. A blow not given here reaches `range`
   * past its body and sweeps `arc`.
   */
  attacks?: Record<string, EnemyAttack>;
  /** It stands its ground when hit: blows don't knock it back or break the move it's in. */
  steady?: boolean;
  /** Seconds it stands through each blow's follow-through after it lands, the end of its strike; none if not given. */
  followThrough?: number;
  /** It turns at most this many radians a second, a heavy machine slow to come round; as fast as it likes if not given. */
  turnSpeed?: number;
  /** Distance at which it notices the hero. */
  aggro: number;
  xp: number;
  radius: number;
  /** How many spawn together in a group. */
  groupSize: number;
  /**
   * What it can do on top of chasing and attacking, by ability name, each with its settings: abilities a game defines
   * in its extensions and hands over in its content's `abilities`.
   */
  abilities?: Record<string, unknown>;
  /**
   * What runs it, by brain name, with its settings: one a game defines in its extensions and hands over in its
   * content's `brains`. The engine's standard brain if not given.
   */
  brain?: Record<string, unknown>;
  /** What it drops on death: gold, a chance of a healing item, and extra healing items for certain. */
  drops: { gold: Range; healingChance: number; extraHealingItems?: number };
  /** The phases it fights in as its health falls, such as a boss's, in order; as given throughout if none. */
  phases?: EnemyPhase[];
}

/**
 * One melee blow of an enemy kind, where its weapon is as the blow lands and how it aims:
 * - `reach`: how far ahead of its middle its weapon reaches, in tiles, such as a blade's tip in its clip at the blow.
 * - `depth`: how far into its foe's body the weapon is to reach, as a share of the way to its foe's middle: it steps in
 *   until it does before it strikes; 0, the weapon meeting its foe's skin, if not given.
 * - `grace`: how far past `reach` a foe's body still counts as struck, in tiles, so a near miss lands.
 * - `arc`: radians either side of the way it faces that the blow sweeps, landing on everyone on its foe's side within
 *   reach; only on its foe if not given. It comes round to face its foe within half of it before it strikes.
 * - `arcGrace`: radians past `arc` still struck, so a near miss at its edge lands; none if not given.
 * - `track`: the share of its wind-up it turns to follow its foe through, holding its aim for the rest, so a late
 *   step aside escapes it; all of it if not given.
 */
export interface EnemyAttack {
  reach: number;
  depth?: number;
  grace: number;
  arc?: number;
  arcGrace?: number;
  track?: number;
}

/**
 * A phase an enemy kind enters once its health falls below `below` of its most, fighting from then on with `kind`'s
 * numbers and brain over its own, such as another brain picking other moves, after playing its `enter` move in full,
 * such as a roar, if it has one: a move type of its brain's, by name.
 */
export interface EnemyPhase {
  below: number;
  enter?: string;
  kind: Partial<Omit<EnemyType, 'phases'>>;
}

/** The hero's melee attack. */
export interface MeleeRules {
  cooldown: number;
  swingSeconds: number;
  /** Reach when the swing lands, on top of the target's radius. */
  reach: number;
  /** Distance at which the hero stops chasing and starts swinging, on top of the target's radius. */
  engageRange: number;
  critChance: number;
  critMultiplier: number;
  knockback: number;
  /**
   * Its own way of attacking, in place of swinging, by name with its settings: an attack a game defines in its
   * extensions and hands over in its content's `weaponAttacks`.
   */
  attack?: Record<string, unknown>;
}

/** The hero's numbers. Neutral names: "healing items" are drunk or used to heal. */
export interface HeroRules {
  radius: number;
  speed: number;
  facingX: number;
  facingY: number;
  health: number;
  damage: Range;
  xpForLevel2: number;
  healingItems: number;
  /** Health regained a second, once `healthRegenDelay` seconds have passed without being hurt. */
  healthRegen: number;
  healthRegenDelay: number;
  levelUp: { xpGrowth: number; health: number; damage: Range };
  melee: MeleeRules;
  heal: { amount: number; maxItems: number };
  /** The attack command picks the nearest visible enemy within this distance. */
  attackAssistRange: number;
  /** Share of gold lost on death. */
  deathGoldLoss: number;
  /** Settings for the moves the hero can commit to, by the names of the moves a game hands over in its content's `heroMoves`. */
  moves?: Record<string, unknown>;
  /** Settings for what the parts the hero can wear do, by the names a game's extensions read them under. */
  parts?: Record<string, unknown>;
  /** Settings for the game's own systems of the hero's, such as its energy, by the names its extensions read them under. */
  systems?: Record<string, unknown>;
}

/**
 * How far an enemy chases: it gives up once the hero has been more than `distance` tiles from its home, or it has itself
 * strayed that far, for `graceSeconds`, then walks home, healing on the way, and is as it started once there.
 */
export interface LeashRules {
  distance: number;
  graceSeconds: number;
}

/**
 * How a crowd wiped out comes back: every one of its enemies spawning again at its spot `seconds` after the last of
 * them fell, once the hero is more than `clearance` tiles from every spot.
 */
export interface CrowdReturnRules {
  seconds: number;
  clearance: number;
}

/** What a game hands the rules: its levels, where play starts, and the numbers the rules need. */
export interface GameContent {
  levels: LevelContent[];
  startLevel: string;
  hero: HeroRules;
  enemies: Record<string, EnemyType>;
  /** Every enemy grows this share stronger, in health and damage, for each level the hero gains. None if not given. */
  enemyGrowthPerHeroLevel?: number;
  /** How far enemies chase; `DEFAULT_LEASH` (`enemy-brain.ts`) if not given. */
  leash?: LeashRules;
  /** How a level's crowds come back once wiped out; never, if not given. */
  crowdReturn?: CrowdReturnRules;
  /** What the game keeps of its own at the start, as plain data a save can hold; its state's `game`. */
  newGame?: () => unknown;
  /** The game's own enemy abilities, by the names its enemies list them under. */
  abilities?: Record<string, EnemyAbility<never>>;
  /** The game's own enemy brains, by the names its enemy kinds give in `brain`. */
  brains?: Record<string, EnemyBrain<never>>;
  /** The game's own attacks, by the names the hero's melee lists them under in `attack`. */
  weaponAttacks?: Record<string, WeaponAttack<never>>;
  /** The game's own hero moves, by the names its `move` commands and the hero's `moves` use. */
  heroMoves?: Record<string, HeroMove<never>>;
  /** The game's own guards, which take the hero's hits before their health, by name, run in the order given. */
  heroGuards?: Record<string, HeroGuard>;
}
