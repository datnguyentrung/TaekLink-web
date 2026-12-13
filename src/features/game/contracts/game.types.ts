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
}

export interface PlanAssignment {
  handSlotId: string;
  cardId: string;
  actorSlot: number;
  targetSlot?: number | null;
}

export interface EnemyIntent {
  patternId: string;
  cycleStep: number;
  actionType: 'SINGLE' | 'AOE' | 'SHIELD' | 'HEAL' | 'CHARGE' | 'BUFF' | 'DEBUFF';
  multBp: number;
  ratioBp: number;
  targetRule: string;
  targetSlot?: number | null;
  statusKey?: string | null;
  statusMagBp: number;
  statusDurationRounds: number;
  phase2Triggered: boolean;
}

export interface BattleSnapshot {
  battleId: string;
  mode: 'CAMPAIGN' | 'BOSS_EVENT' | 'TOWER' | 'WEEKLY' | 'TUTORIAL';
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
    | 'ROUND_LOCKED'
    | 'ROUND_RESOLUTION_STARTED'
    | 'ACTION_RESOLVED'
    | 'DAMAGE'
    | 'HEAL'
    | 'SHIELD'
    | 'STATUS_CHANGED'
    | 'UNIT_KO'
    | 'INTENT_CHANGED'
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
