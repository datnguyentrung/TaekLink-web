export type SceneState =
  | 'LOBBY'
  | 'CLIMB_TUTORIAL'
  | 'CLIMBING'
  | 'UPGRADE_SELECT'
  | 'BOSS_GATE'
  | 'ULTIMATE_EQUIP'
  | 'BOSS_PRACTICE'
  | 'BOSS_COMBAT'
  | 'BOSS_UPGRADE_SELECT'
  | 'ULTIMATE_CINEMATIC'
  | 'BOSS_VICTORY'
  | 'BOSS_DEFEAT'
  | 'PAUSED';

export type TechniqueId =
  | 'tolo'
  | 'bande'
  | 'side'
  | 'slide'
  | 'glide_axe'
  | 'heel_hook'
  | 'spin'
  | 'axe_kick'
  | 'combo';

export type SpecialTechniqueId =
  | 'bande'
  | 'side'
  | 'slide'
  | 'glide_axe'
  | 'heel_hook'
  | 'spin'
  | 'axe_kick'
  | 'combo';

export type HybridEffectKind =
  | 'bolt'
  | 'bolt_break'
  | 'boomerang_arc'
  | 'return'
  | 'ricochet'
  | 'meteor'
  | 'bomb'
  | 'lightning';

export type EnhancementId =
  | 'than_toc'
  | 'khong_lo'
  | 'tinh_gon'
  | 'cu_dai'
  | 'tam_xa'
  | 'nhan_doi'
  | 'tam_lien'
  | 'lien_xa'
  | 'cuong_kich'
  | 'tu_luc'
  | 'cuong_luc'
  | 'bao_luc'
  | 'trong_kich'
  | 'pha_the'
  | 'khuech_dai'
  | 'du_luc'
  | 'chan_luc'
  | 'tuc_phat';

export type UpgradeCategory = 'technique' | 'enhancement';

export type TechniqueCastMode = 'AUTO_TARGET' | 'DIRECTIONAL' | 'GROUND_TARGET';
export type PurchaseCurrency = 'GOLD' | 'DIAMOND';
export type TechniqueAvailability = 'STARTER' | 'SHOP' | 'EVENT';

export interface TechniqueSpec {
  id: TechniqueId;
  name: string;
  shortName: string;
  kind: 'melee' | 'ranged';
  effectKind: HybridEffectKind;
  castMode: TechniqueCastMode;
  isStarter: boolean;
  availability: TechniqueAvailability;
  purchasePrice: number;
  purchaseCurrency: PurchaseCurrency;
  /** World units range (0..maxRange) */
  range: number;
  /** Damage per cast (or per hit for ricochet/return) */
  damage: number;
  /** Attack rate (casts/sec); cooldown = 1 / rate */
  rate: number;
  /** Projectile speed in world units/sec (0 for meteor/bomb/lightning) */
  projectileSpeed: number;
  /** Base visual/hitbox radius in world units */
  size: number;
  /** Number of effects per cast (e.g. 2 for Kẹp Tolo) */
  effectCount: number;
  /** Delay in seconds (e.g. 0.6s for Đá chẻ bomb, 0.28s for Lướt chẻ meteor, 0.09s for 2nd bolt) */
  delaySec: number;
  /** Max wall bounces for ricochet */
  bounces: number;
  /** Legacy compatibility fields */
  activationMin: number;
  activationMax: number;
  impactMin: number;
  impactMax: number;
  windupRatio: number;
  step: number;
  cooldown: number;
  kiGain: number;
  color: string;
  description: string;
}

export interface EnhancementSpec {
  id: EnhancementId;
  name: string;
  description: string;
  kind: 'stat' | 'projectile' | 'multishot' | 'aoe' | 'ricochet' | 'knockback' | 'delay';
  maxStacks: number;
  incompatibleWith?: EnhancementId[];
}

export interface UpgradeOption {
  id: string;
  category: UpgradeCategory;
  name: string;
  description: string;
  currentStacks: number;
  maxStacks: number;
}

export interface UpgradeOffer {
  offerId: string;
  source: 'climb_seal' | 'boss_loot';
  sourceId: string;
  seed: number;
  options: UpgradeOption[];
  selectedId: string | null;
  resolvedAt?: string;
}

export interface RunBuild {
  techniques: TechniqueId[];
  enhancements: Partial<Record<EnhancementId, number>>;
  powerMult: number;
  rateMult: number;
  moveMult: number;
  kiGainMult: number;
  pierce: boolean;
  homing: boolean;
  shotRange: number;
  hp: number;
  maxHp: number;
  appliedOfferIds: string[];
}

export interface UltimateSpec {
  id: string;
  name: string;
  description: string;
  ownedByDefault: boolean;
  unlockCondition: string;
  kiCost: number;
  gapMin: number;
  gapMax: number;
  requiresLos: boolean;
  damageFormula: 'tolo_650' | 'special_combo' | 'shockwave';
  baseDamageMultiplier: number;
  videoUrl: string;
  durationMs: number;
}

/**
 * Climbing platform definition in world space.
 * World X is [0, 360]. World Y+ points downward; ground floor is y = 0,
 * and ascending platforms have negative Y values.
 */
export interface PlatformDef {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  kind: 'floor' | 'one_way' | 'solid' | 'checkpoint';
  coinReward: number;
}

export interface SealSpawnDef {
  id: string;
  platformId: string;
  x: number;
  y: number;
  preferTechnique?: boolean;
}

export interface RockObstacleDef {
  x: number;
  y: number;
  r: number;
}

export type BossId = 'vo_su_ho_phap' | 'ho_ve_truc_lam' | 'thach_vuong';

export interface BossConfig {
  id: BossId;
  name: string;
  title: string;
  maxHp: number;
  radius: number;
  spawnX: number;
  spawnY: number;
  moveSpeed: number;
  telegraphSecPhase1: number;
  telegraphSecPhase2: number;
  attackCadencePhase1: number;
  attackCadencePhase2: number;
  circleDamage: number;
  circleRadius: number;
  projectileDamage: number;
  projectileSpeed: number;
  fanCountPhase1: number;
  fanCountPhase2: number;
  phase2HpRatio: number;
  vulnerableSec: number;
  recoverySec: number;
  lootThresholds: number[];
  rocks: RockObstacleDef[];
  themeColor: string;
}

export interface ChapterDefinition {
  id: 'ch1_dojo' | 'ch2_bamboo' | 'ch3_cliff';
  order: number;
  name: string;
  subtitle: string;
  version: number;
  worldWidth: number;
  groundY: number;
  summitY: number;
  gateX: number;
  gateY: number;
  theme: {
    skyTop: string;
    skyBottom: string;
    accent: string;
    platformColor: string;
  };
  platforms: PlatformDef[];
  seals: SealSpawnDef[];
  boss: BossConfig;
  victoryCoins: number;
  victoryExp: number;
}

export interface StudentPhysicalSnapshot {
  studentId: string;
  version: number;
  source: 'assessment' | 'default_baseline';
  updatedAt: string;
  /** Normalized 0..100 physical score. */
  strength: number;
  /** Normalized 0..100 endurance score. */
  endurance: number;
  /** Normalized 0..100 speed score. */
  speed: number;
  /** Normalized 0..100 agility/reflex score. */
  agility: number;
}

export interface CombatStats {
  damageMult: number;
  maxHp: number;
  speedMult: number;
  cadenceMult: number;
  climbRecoverMult: number;
  sourceVersion: number;
}

export interface ChapterCheckpoint {
  chapterId: string;
  lastSafePlatformId: string;
  playerX: number;
  playerY: number;
  bestHeight: number;
  claimedPlatformIds: string[];
  collectedSealIds: string[];
  gateUnlocked: boolean;
  revision: number;
  updatedAt: string;
}

export interface RewardClaimRecord {
  claimKey: string;
  tenantId: string;
  playerId: string;
  sourceType: 'platform_coin' | 'chapter_victory' | 'daily_mission';
  sourceId: string;
  coins: number;
  exp: number;
  claimedAt: string;
}

export interface RunContext {
  runId: string;
  tenantId: string;
  playerId: string;
  chapterId: ChapterDefinition['id'];
  scene: SceneState;
  seed: number;
  activeMs: number;
  statSnapshot: CombatStats;
  /** Build snapshot at the Boss Gate (preserved across defeat retries). */
  climbingBuild: RunBuild;
  /** Active build including attempt-only Boss Arena buffs. */
  activeBuild: RunBuild;
  equippedUltimateId: string;
  ownedUltimateIds: string[];
  checkpoint: ChapterCheckpoint;
  offerHistory: UpgradeOffer[];
  pendingOffer: UpgradeOffer | null;
  bossAttemptId: string | null;
  bossLootClaimedThresholds: number[];
  tutorialFlags: {
    climbDone: boolean;
    bossPracticeDone: boolean;
  };
  revision: number;
  updatedAt: string;
}
