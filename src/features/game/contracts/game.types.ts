export type QualityTier = 'HIGH' | 'NORMAL' | 'LOW' | 'STATIC';
export type BattlePhase = 'CREATED' | 'PLAN' | 'LOCK' | 'RESOLVE_PLAYER' | 'RESOLVE_BOSS' | 'PAUSED' | 'TERMINAL';
export type BattleOutcome = 'NONE' | 'WIN' | 'LOSS' | 'ABANDON' | 'SERVER_ERROR';
export type MissionGroup = 'LOGIN' | 'MOVE_L' | 'MOVE_M' | 'MOVE_H' | 'QUIZ_BASIC' | 'QUIZ_ADV';
export type AxisKey = 'STRENGTH' | 'SPEED' | 'FLEXIBILITY' | 'ENDURANCE' | 'TECHNIQUE' | 'DISCIPLINE';
export type RarityCode = 'WHITE' | 'GREEN' | 'BLUE' | 'PURPLE' | 'ORANGE' | 'PINK' | 'RED';

export interface StatusInstance {
  effectId: string;
  key: string;
  magnitudeBp: number;
  expiresAtRound: number;
  charges: number;
  linkedSlot?: number | null;
  sequence: number;
}

export interface ShieldLayer {
  effectId: string;
  amount: number;
  expiresAtRound: number;
  isSignature?: boolean;
}

export interface CombatUnit {
  slot: number;
  unitId: string;
  visualId: string;
  name: string;
  isPlayer: boolean;
  isCommander: boolean;
  row: 'FRONT' | 'BACK' | 'ENEMY';
  hp: number;
  hpMax: number;
  baseAtkCenti: number;
  baseDefCenti: number;
  baseSpdCenti: number;
  baseCritBp: number;
  baseEvadeBp: number;
  baseDrBp: number;
  cardHealFactorBp: number;
  alive: boolean;
  passiveKey?: string | null;
  equippedSetIds?: string[];
  shields: ShieldLayer[];
  statuses: StatusInstance[];
  nextStunnableRound: number;
  passiveAtkStacks: number;
}

export interface HandSlot {
  handSlotId: string;
  cardId: string;
  costNl: number;
  level: number;
  fallback: boolean;
  coTag?: string | null;
}

export interface PlanAssignment {
  handSlotId: string;
  cardId: string;
  actorSlot: number;
  targetSlot?: number | null;
}

export interface PendingBossSkill {
  skillId: string;
  skillName: string;
  op: 'H' | 'HEAL' | 'REBIRTH';
  multBp: number;
  ratioBp: number;
  targetRule: string;
  targetSlot: number | null;
  effects: string[];
  armedRound: number;
  releaseRound: number;
  interruptBp: number;
  interruptThresholdHp: number;
  source: 'CYCLE' | 'GAUGE' | 'REBIRTH';
}

export interface EnemyIntent {
  patternId: string;
  cycleStep: number;
  actionType: 'SINGLE' | 'AOE' | 'SHIELD' | 'HEAL' | 'CHARGE' | 'BUFF' | 'DEBUFF' | 'REC' | 'AIR' | 'COUNTER_STANCE';
  opcode: string;
  skillId: string;
  skillName: string;
  multBp: number;
  ratioBp: number;
  targetRule: string;
  targetSlot?: number | null;
  targetLabel?: string;
  statusKey?: string | null;
  statusMagBp: number;
  statusDurationRounds: number;
  effects?: string[];
  phase2Triggered: boolean;
  isPendingRelease?: boolean;
  armedSkillName?: string | null;
  interruptBp?: number;
  interruptThresholdHp?: number;
  counterTags?: string[];
  exposureActive?: boolean;
  airEvadeBp?: number;
  counterStanceMultBp?: number;
  recDefDownBp?: number;
}

export interface CoDrawEventInfo {
  tag: string;
  selectedId: string | null;
  replacedSlot: number | null;
  reason: string;
}

export interface BattleSnapshot {
  battleId: string;
  mode: 'CAMPAIGN' | 'BOSS_EVENT' | 'TOWER' | 'WEEKLY' | 'TUTORIAL' | 'LAB';
  difficulty: string;
  phase: BattlePhase;
  outcome: BattleOutcome;
  round: number;
  maxRounds: number;
  energyNl: number;
  roundEnergyMax: number;
  rerollsRemaining: number;
  shieldHalvedByWeekly: boolean;
  units: CombatUnit[];
  deckCardIds: string[];
  cardLevels: Record<string, number>;
  cooldowns: Record<string, number>;
  previousHandCardIds: string[];
  hand: HandSlot[];
  plan: PlanAssignment[];
  enemyIntent: EnemyIntent;
  stateVersion: number;
  lastSeq: number;
  rngCursor: number;
  catalogVersion: string;
  stars: number;
  commanderSurvived: boolean;
  companionsKoCount: number;
  usedCardIds: string[];

  // V6.2 Encounter & State Extensions
  encounterId: string;
  encounterVersion: number;
  progressionCurveVersion: number;
  phaseIndex: number;
  phaseCount: number;
  phaseLabel: string;
  phaseRound: number;
  cycleCursor: number;
  pending: PendingBossSkill | null;
  exposureUntilRound: number;
  signatureShieldId: string | null;
  signatureShieldInitial: number;
  healUsed: number;
  healBudgetMax: number;
  lastHealRound: number;
  rebirthUsed: boolean;
  heat: number;
  rage: number;
  gaugeType: 'NONE' | 'HEAT' | 'RAGE';
  gaugeThreshold: number;
  gaugeCooldownUntilRound: number;
  recoveryQueued: boolean;
  damageThisRound: number;
  counterStanceMultBp: number;
  counterStanceUsed: boolean;
  coEvent: CoDrawEventInfo | null;
  noRng?: boolean;
  labId?: string;
}

export interface BattleEventRecord {
  seq: number;
  stateVersion: number;
  round: number;
  type:
    | 'STATE_SNAPSHOT'
    | 'TURN_STARTED'
    | 'PLAN_UPDATED'
    | 'HAND_REROLLED'
    | 'DRAW_CO'
    | 'CO_UNAVAILABLE'
    | 'ROUND_LOCKED'
    | 'ROUND_RESOLUTION_STARTED'
    | 'ACTION_RESOLVED'
    | 'TACTICAL_APPLIED'
    | 'DAMAGE'
    | 'HEAL'
    | 'SHIELD'
    | 'SHELL_CREATED'
    | 'SHELL_BROKEN'
    | 'EXPOSURE_APPLIED'
    | 'STATUS_CHANGED'
    | 'TARGET_REDIRECTED'
    | 'COUNTER_TRIGGERED'
    | 'UNIT_KO'
    | 'INTENT_CHANGED'
    | 'BOSS_ARMED'
    | 'BOSS_RELEASED'
    | 'INTERRUPTED'
    | 'PHASE_CHANGED'
    | 'GAUGE_UPDATED'
    | 'ROUND_RESOLUTION_FINISHED'
    | 'BATTLE_PAUSED'
    | 'BATTLE_RESUMED'
    | 'BATTLE_EXPIRED'
    | 'BATTLE_FINISHED'
    | 'REWARD_PENDING'
    | 'REWARD_GRANTED'
    | 'POLICY_CHANGED'
    | 'CONNECTION_REPLACED';
  payload: Record<string, unknown>;
}

export interface EngineStepResult {
  snapshot: BattleSnapshot;
  events: BattleEventRecord[];
  accepted: boolean;
  errorCode?: string;
  errorMessage?: string;
}

export interface GameProfileDto {
  id: string;
  studentId: string;
  visualId: 'P01' | 'P02';
  accountXp: number;
  accountLevel: number;
  highestStageCleared: number;
  activeDeckId?: string;
  activeTitle?: string;
  activeFrameId?: string;
  leaderboardOptIn: boolean;
  tutorialCompleted: boolean;
}

export interface GameWalletDto {
  goldG: number;
  attendanceJ: number;
  cardFragments: number;
}

export interface ParentPolicyDto {
  gameEnabled: boolean;
  cameraConsentGranted: boolean;
  cameraConsentVersion: number;
  cameraProfile: 'P0' | 'P1' | 'P2' | 'PAUSE';
  leaderboardAllowed: boolean;
  dailyGameplayLimitSec: number;
  dailyScreenLimitSec: number;
}

export interface AxisScoreDto {
  axis: AxisKey;
  confirmedScoreB: number | null;
  provisionalScoreA: number | null;
  protocolVersion: number;
  lastMeasuredAt?: string | null;
  reviewRequired: boolean;
}
