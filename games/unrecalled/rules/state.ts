import type { Vec2 } from '../../../engine/core/math';
import type { Rng } from '../../../engine/core/rng';
import type { Level } from './level';
import type { Behaviours } from './behaviours';
import type { Container, Crowd, CrowdReturnRules, EnemyType, HeroRules, LeashRules } from './content';
import type { Walker } from './walking';

export interface Actor extends Walker {
  id: number;
  kind: string;
  /** Position before the latest step, so drawing can smooth between steps. */
  prevX: number;
  prevY: number;
}

/** Progress through a swing from 0 to 1, or -1 when not swinging. */
export type Swing = number;

export interface Hero extends Actor {
  speed: number;
  hp: number;
  maxHp: number;
  level: number;
  xp: number;
  xpNext: number;
  gold: number;
  healingItems: number;
  damage: [number, number];
  attackCooldown: number;
  swing: Swing;
  /** Whether the current swing has already struck. */
  struck: boolean;
  lastHurtAt: number;
  /** The game time until which nothing can hurt the hero, such as while it dodges. */
  unharmedUntil: number;
  dead: boolean;
  targetId: number | null;
  repathTimer: number;
  /** The container, by its index on the level, the hero is walking up to, to open once close enough; null for none. */
  opening: number | null;
  /**
   * The move the hero is committed to, by its name in the game's `heroMoves`, on the enemy `targetId` if it was started
   * on one, with what it keeps between steps; null when they're free to walk and attack.
   */
  move: { name: string; targetId: number | null; memory: Record<string, number> } | null;
}

export type EnemyMode = 'idle' | 'chase' | 'return';

export interface Enemy extends Actor {
  homeX: number;
  homeY: number;
  hp: number;
  maxHp: number;
  mode: EnemyMode;
  attackCooldown: number;
  /** Progress through the wind-up of an attack from 0 to 1, or -1 when not attacking. */
  windUp: number;
  swing: Swing;
  wanderTimer: number;
  wanderX: number;
  wanderY: number;
  repathTimer: number;
  dead: boolean;
  deadFor: number;
  /** Once dead, how many seconds its body stays where it fell before fading away, as a game sets it; 0 fades at once. */
  remainsFor: number;
  /** What its abilities keep between steps, by name. */
  memory: Record<string, number>;
  /** Seconds it can't move of its own accord; 0 when free. */
  rootedFor: number;
  /** Seconds it can't move or attack at all, knocked down or stunned; 0 when up. */
  stunnedFor: number;
  /** How fast it's sliding from a knock-back, in tiles a second. */
  slideX: number;
  slideY: number;
  /** How much tougher than its kind it is, from where it stands; see `enemy-strength.ts`. */
  strength: number;
  /** Seconds it has chased past its leash (`LeashRules`); 0 while within it. */
  strayedFor: number;
  /** Hunts the hero down wherever it is on the level and never gives up the chase, once a game sets it to. */
  hunting?: boolean;
  /** On the hero's side: it fights the hero's enemies, follows the hero when there are none, and never harms them. */
  ally?: boolean;
}

/** An enemy's ranged shot. */
export interface Projectile {
  /** What it is, for its look. */
  kind: 'shot';
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  life: number;
  damage: number;
  /** Fired by one of the hero's allies, so it hits the hero's enemies rather than the hero and their allies. */
  fromAlly?: boolean;
}

/** Gold or a healing item on the ground. Height and fall speed are in tiles. */
export interface GroundItem {
  kind: 'gold' | 'healingItem';
  amount: number;
  x: number;
  y: number;
  z: number;
  vz: number;
}

export interface ContainerState extends Container {
  opened: boolean;
}

/** A crowd on a level as play stands: its enemies now, by id, and for how long every one of them has been down. */
export interface CrowdState extends Crowd {
  members: number[];
  goneFor: number;
}

export interface LevelState {
  level: Level;
  enemies: Enemy[];
  /** The hero's allies here (`Enemy.ally`), which belong to no crowd. */
  allies: Enemy[];
  crowds: CrowdState[];
  items: GroundItem[];
  containers: ContainerState[];
  /** The strength of enemies that turn up here later, such as machines added in the arena. */
  enemyStrength: number;
}

/**
 * Everything the rules need, as plain data so it can be saved, copied and replayed, apart from `behaviours`: the
 * game's own code, which comes from its content rather than from a save.
 */
export interface GameState {
  rng: Rng;
  time: number;
  nextId: number;
  rules: {
    hero: HeroRules;
    enemies: Record<string, EnemyType>;
    enemyGrowthPerHeroLevel?: number;
    leash: LeashRules;
    crowdReturn?: CrowdReturnRules;
  };
  behaviours: Behaviours;
  /** What the game keeps of its own, as plain data, such as whether the arena's machines fight back: its content's `newGame`. */
  game: unknown;
  /**
   * Who can't die, for trying fights out: the `hero`'s health stops at 1, and an enemy's (`enemies`) refills once it
   * would drop below `DEATHLESS_FLOOR` of its most (`combat.ts`).
   */
  deathless: { hero: boolean; enemies: boolean };
  levels: Record<string, LevelState>;
  levelId: string;
  hero: Hero;
  projectiles: Projectile[];
  /** Counts down while the ground is held; the hero re-targets when it runs out. */
  holdTimer: number;
  /** Whether the player steered the hero last step, so it stops when they let go. */
  steering: boolean;
}

export const currentLevel = (state: GameState): LevelState => state.levels[state.levelId]!;

/**
 * The practice arena's switches (`extensions/arena-switches.ts`): whether its machines fight back (`machinesFight`), and
 * whether U-7 (`heroDeathless`) and its machines (`machinesDeathless`) can't die.
 */
export type ArenaSwitch = 'machinesFight' | 'heroDeathless' | 'machinesDeathless';

/** What the player asked for, already resolved by the input layer into world terms. */
export type Command =
  | { type: 'walk'; x: number; y: number }
  | { type: 'attack'; enemyId: number }
  | { type: 'attackNearest' }
  | { type: 'heal' }
  /** Starts one of the game's hero moves by name, on an enemy if it's given. */
  | { type: 'move'; name: string; enemyId?: number }
  | { type: 'respawn' }
  | { type: 'open'; index: number }
  /** Turns one of the practice arena's switches on or off. */
  | { type: 'arenaSwitch'; name: ArenaSwitch; on: boolean }
  /** Has every `every`th machine added to the level carry its part, counting afresh: 0 for none, 1 for all. */
  | { type: 'arenaCarriers'; every: number }
  /** Sets the hero's level `by` levels up or down, never below 1, as levelling would leave it. */
  | { type: 'shiftHeroLevel'; by: number }
  /** Kills the standing machine nearest the hero outright, leaving its wreck. */
  | { type: 'wreckNearest' }
  /** Takes every machine, standing or fallen, off the level and brings every crowd back as it started. */
  | { type: 'resetCrowds' }
  /** Calls a hunter of `kind` with its escort onto open floor near the hero. */
  | { type: 'callHunter'; kind: string }
  /** Casts the palm blast the hero wears, its EMP, at the machine it aims at, or to burst at the ground point `at`. */
  | { type: 'palmBlast'; at?: { x: number; y: number } }
  /** Links onto the wreck nearest the hero, raising it as the hero's ally. */
  | { type: 'link' }
  /** Swaps the part offered in for what the hero wears in its slot (`swap`), or keeps what's worn. */
  | { type: 'choosePart'; swap: boolean }
  /** Drops a part, by the game's id for it, on the floor in front of the hero. */
  | { type: 'dropPart'; part: string }
  /** Takes off every part the hero wears. */
  | { type: 'takePartsOff' }
  /** Breaks the plating the hero wears, as a hit taking all that's left of it would. */
  | { type: 'breakPlating' }
  /** Clears every part off the floor. */
  | { type: 'clearFloorParts' }
  /** Fills the hero's energy and cools it at once. */
  | { type: 'refillEnergy' };

export interface StepInput {
  commands: Command[];
  /** The ground point under a held pointer that started a walk, or null. */
  held: Vec2 | null;
  /** The ground direction the player steers the hero, up to length 1, such as from an on-screen stick; null when not steering. */
  steer?: Vec2 | null;
}

export type RefusalReason = 'noHealingItems' | 'fullHealth';

export type SimEvent =
  | { type: 'WalkTargetSet'; x: number; y: number }
  | { type: 'TargetSet'; enemyId: number; x: number; y: number }
  | { type: 'Swung'; actorId: number }
  | { type: 'EnemyDamaged'; enemyId: number; amount: number; crit: boolean; x: number; y: number }
  | { type: 'EnemyKilled'; enemyId: number; kind: string; x: number; y: number }
  | { type: 'EnemyAlerted'; enemyId: number }
  /** An enemy that comes into the world in play, such as one of a crowd (`crowd`, by id) coming back. */
  | { type: 'EnemySpawned'; enemyId: number; kind: string; x: number; y: number; crowd?: string }
  /**
   * Something a game's extensions report, by name, for its sounds, look and labels, such as a blow landing; the way
   * it went (`dirX`, `dirY`, a unit vector) if it has one, such as a blow, the actor it's about (`actorId`) and how
   * long it lasts (`seconds`), such as a wind-up, and how long after that (`rest`), such as a swing after its blow,
   * which kind of it it is (`kind`), such as a hit of a combo, how big it is against its usual (`scale`), such as
   * a finisher's power, how much of something is left after it (`left`), such as armour after a hit, how much it
   * gave (`amount`), such as energy from salvage, and whether it was made weak for want of a resource (`spent`), such
   * as a blow with no energy behind it.
   */
  | {
    type: 'Signal'; name: string; x: number; y: number; enemyId?: number; dirX?: number; dirY?: number; actorId?: number;
    seconds?: number; rest?: number; kind?: string; radius?: number; scale?: number; blade?: boolean; left?: number;
    spent?: boolean; amount?: number;
  }
  | { type: 'EnemyGaveUp'; enemyId: number }
  | { type: 'AllyDestroyed'; allyId: number; kind: string; x: number; y: number }
  | { type: 'HeroHurt'; amount: number; x: number; y: number }
  | { type: 'HeroDied' }
  | { type: 'HeroRespawned'; goldLost: number }
  | { type: 'LevelUp'; level: number }
  | { type: 'Healed'; amount: number; x: number; y: number }
  | { type: 'Refused'; reason: RefusalReason; x: number; y: number }
  | { type: 'ShotFired'; enemyId: number }
  | { type: 'ContainerOpened'; index: number; x: number; y: number }
  | { type: 'PickedUp'; kind: GroundItem['kind']; amount: number; x: number; y: number };
