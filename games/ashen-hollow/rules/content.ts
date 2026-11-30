import type { EnemyAbility } from './abilities';
import type { Level } from './level';

export interface SpawnPoint {
  kind: string;
  x: number;
  y: number;
}

/** A townsperson, where they stand. */
export interface NpcPlacement extends SpawnPoint {
  name: string;
}

/** A spot where a group of enemies spawns around a tile. */
export interface Camp {
  tx: number;
  ty: number;
  kind: string;
}

/** Camps that refill over time while the hero is far enough away. */
export interface CampRespawns {
  everySeconds: number;
  /** No new group while at least this many enemies are alive on the level. */
  maxAlive: number;
  minHeroDistance: number;
  /** One of these kinds is picked at random for each new group. */
  kinds: string[];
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
  /** Where each enemy starts. */
  spawns: SpawnPoint[];
  camps: Camp[];
  campRespawns?: CampRespawns;
  npcs: NpcPlacement[];
  containers?: Container[];
}

/** What a vendor offers. */
export type Service =
  | { type: 'restore' }
  | { type: 'sellHealingItem'; price: number }
  /** Each purchase adds `bonus` melee damage and costs `priceStep` more than the last. */
  | { type: 'upgradeMelee'; basePrice: number; priceStep: number; bonus: number };
;

export interface NpcType {
  services: Service[];
}

/** What moves the quest to a step. */
export type QuestTrigger =
  | { type: 'talk'; npcKind: string }
  | { type: 'enter'; levelId: string }
  | { type: 'kill'; enemyKind: string };

/**
 * A step of the quest line. The quest moves to a step when its trigger fires and the quest is behind it, so a
 * step can be skipped but never undone.
 */
export interface QuestStep {
  /** Its name, for the content that refers to it; only steps something refers to need one. */
  id?: string;
  reachedBy?: QuestTrigger;
}

export type Range = [min: number, max: number];

export interface EnemyType {
  hp: number;
  damage: Range;
  /** Tiles a second. */
  speed: number;
  /** Attack reach in tiles, on top of both bodies' radii. */
  range: number;
  /** Attacks with projectiles from a distance, and backs away when the hero gets close. */
  ranged?: boolean;
  /** Seconds between attacks, varied by ±15%. */
  cooldown: number;
  /** Seconds from starting an attack to it landing. */
  windUp: number;
  /** Distance at which it notices the hero. */
  aggro: number;
  xp: number;
  radius: number;
  /** Bosses aren't knocked back and never give up a chase for being far from home. */
  boss?: boolean;
  /** How many spawn together at a camp. */
  groupSize: number;
  /**
   * What it can do on top of chasing and attacking, by ability name, each with its settings: abilities a game defines
   * in its extensions and hands over in its content's `abilities`.
   */
  abilities?: Record<string, unknown>;
  /** What it drops on death: gold, a chance of a healing item, and extra healing items for certain. */
  drops: { gold: Range; healingChance: number; extraHealingItems?: number };
}

/** What a skill's burst does to every enemy within `radius` of where it goes off. */
export interface BurstDamage {
  radius: number;
  damage: Range;
  /** Extra damage for each of the hero's levels. */
  damagePerLevel: number;
  critChance: number;
  critMultiplier: number;
  /** Seconds each enemy hit can't move or attack, knocked down or stunned. Bosses shrug it off. None if not given. */
  stun?: number;
}

/**
 * A projectile cast at the target, or the nearest visible enemy, that bursts on hitting an enemy or a wall or at the
 * end of its flight.
 */
export interface ProjectileSkill extends BurstDamage {
  type: 'projectile';
  /** Names the skill for the game's sounds, look and HUD. */
  id: string;
  cost: number;
  cooldown: number;
  speed: number;
  lifetime: number;
  autoAimRange: number;
}

/** A burst around the hero that hits everything near them at once and throws it back `knockback` tiles. */
export interface AreaSkill extends BurstDamage {
  type: 'area';
  id: string;
  cost: number;
  cooldown: number;
  knockback: number;
}

/** A skill the hero can use. */
export type Skill = ProjectileSkill | AreaSkill;

/** The hero's numbers. Neutral names: "resource" is what skills cost, "healing items" are drunk or used to heal. */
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
}

export interface HeroRules {
  radius: number;
  speed: number;
  facingX: number;
  facingY: number;
  health: number;
  resource: number;
  damage: Range;
  xpForLevel2: number;
  healingItems: number;
  /** Resource regained a second. */
  resourceRegen: number;
  /** Health regained a second, once `healthRegenDelay` seconds have passed without being hurt. */
  healthRegen: number;
  healthRegenDelay: number;
  levelUp: { xpGrowth: number; health: number; resource: number; damage: Range };
  /** The melee attack. */
  melee: MeleeRules;
  /** Skills on top of the melee attack, by slot, each costing resource and with its own cooldown. */
  skills: Skill[];
  heal: { amount: number; maxItems: number };
  /** The attack command picks the nearest visible enemy within this distance. */
  attackAssistRange: number;
  /** Share of gold lost on death. */
  deathGoldLoss: number;
}

/** What a game hands the rules: its levels, where play starts, and the numbers the rules need. */
export interface GameContent {
  levels: LevelContent[];
  startLevel: string;
  hero: HeroRules;
  enemies: Record<string, EnemyType>;
  npcRadius: number;
  npcs: Record<string, NpcType>;
  quest: QuestStep[];
  /** The game's own enemy abilities, by the names its enemies list them under. */
  abilities?: Record<string, EnemyAbility<never>>;
}
