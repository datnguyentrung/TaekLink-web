/**
 * TaekLink  Phase 5 — Frozen Technical Contracts & Seams
 *
 * GOVERNANCE & OWNERSHIP:
 * - Sole Owner: Workstream A Lead (Mission Platform, Quiz, Backend & Economy)
 * - Read-Only Consumer: Workstream B (Motion Gameplay, Challenge Modes & Student UX)
 * - Any modification requires a formal contract version bump and cross-workstream sign-off.
 *
 * EXPERIMENTAL CONFIG NOTICE:
 * - Fields/types marked `EXPERIMENTAL` represent unapproved `[ĐỀ XUẤT]` / `[KIỂM CHỨNG]`
 *   parameters (thresholds, stat weights, daily caps, multipliers, decay rates) that MUST be
 *   sourced from feature-flagged server configuration and NEVER hardcoded as production policy.
 */

export const _MISSION_CONTRACT_VERSION = '5.2.0' as const;

// ============================================================================
// Experimental Config & Feature Flags
// ============================================================================

export type ExperimentalConfigFlag =
  | 'EXP_MOTION_QUALITY_BONUS'
  | 'EXP_DAILY_STAT_CAP'
  | 'EXP_DAILY_DURATION_CAP'
  | 'EXP_ADVANCED_MULTIPLIER'
  | 'EXP_FORM_DECAY_SCHEDULE'
  | 'EXP_FORM_WEIGHTING'
  | 'EXP_COOLDOWN_INT_SPLIT'
  | 'EXP_NON_TRAINING_DAY_POLICY'
  | 'EXP_COACH_REST_FREEZE';

export interface ExperimentalFeatureFlags {
  aiCameraEnabled: boolean;
  pilotConservativeCapsEnabled: boolean;
  /** Server-driven experimental overrides; never hardcoded on client. */
  experimentalParams: Partial<Record<ExperimentalConfigFlag, boolean>>;
}

// ============================================================================
// 1. Mission Definition
// ============================================================================

export type MissionGroup =
  | 'FITNESS'
  | 'TECHNIQUE'
  | 'TKD_KNOWLEDGE'
  | 'CENTER_KNOWLEDGE'
  | 'ATTENDANCE'
  | 'GAME';

export type VerificationKind =
  | 'AI_CAMERA'
  | 'QUIZ'
  | 'COACH_CONFIRM'
  | 'BACKEND_GAME';

export type MissionTier = 'STANDARD' | 'ADVANCED' | 'META';

export type StatAxis = 'STR' | 'END' | 'SPD' | 'REF' | 'ACC' | 'INT';

export interface MissionDefinition {
  templateId: string;
  templateVersion: number;
  group: MissionGroup;
  verificationKind: VerificationKind;
  motionId?: MotionId;
  challengeMode?: ChallengeModeId;
  quizCategory?: string;
  tier: MissionTier;
  supportedDifficulties: MissionDifficulty[];
  /** EXPERIMENTAL: Sum of weights must equal 1.0 when configured. */
  statWeights: Partial<Record<StatAxis, number>>;
  rewardPolicy: {
    /** EXPERIMENTAL */
    baseCoins: number;
    /** EXPERIMENTAL */
    baseExp: number;
    /** [CHỐT] 1.5..2.0 for ADVANCED physical missions only. */
    advancedMultiplier?: number;
  };
  safetyEligibility: {
    requiresCoachApproval?: boolean;
    injuryExcludeTags?: string[];
  };
  released: boolean;
}

// ============================================================================
// 2. Daily Mission Assignment
// ============================================================================

export type SlotType =
  | 'STD_PHYSICAL'
  | 'STD_KNOWLEDGE'
  | 'ADV_PHYSICAL'
  | 'ATTENDANCE';

export type SlotState =
  | 'ASSIGNED'
  | 'READY'
  | 'ATTEMPTING'
  | 'SUBMITTED'
  | 'VERIFIED'
  | 'REJECTED'
  | 'UNSCORABLE'
  | 'REWARDED';

export interface DailyMissionSlot {
  dailyAssignmentId: string;
  slotId: string;
  slotType: SlotType;
  /** Common daily template across (tenantId, businessDate). */
  templateId: string;
  templateVersion: number;
  /** Clamped to student's personal unlocked tier (EASY -> MEDIUM -> HARD) & safety eligibility. */
  playableDifficulty: MissionDifficulty;
  unlockedDifficultyMax: MissionDifficulty;
  state: SlotState;
  /** Counts toward 2/5, 3/5, 5/5 milestones iff slotType starts with STD_ and non-null. */
  firstCompletedAt: string | null;
  /**
   * Length 5 (indices 0..4) for STD_PHYSICAL;
   * Length 1 (index 0) for ADV_PHYSICAL, STD_KNOWLEDGE, ATTENDANCE.
   */
  entitlements: RewardEntitlement[];
  eligible: boolean;
  ineligibleReason?: string;
  fallbackTemplateId?: string;
  title?: string | null;
  body?: string | null;
  difficultyProfiles?: Record<
    string,
    {
      targetCount?: number | null;
      timeLimitSec?: number | null;
    }
  > | null;
}

export interface DailyMissionAssignment {
  /** Additive server assignment revision for optimistic concurrency. */
  revision?: number;
  tenantId: string;
  studentId: string;
  /** Business date in Asia/Ho_Chi_Minh (YYYY-MM-DD). */
  businessDate: string;
  /** [CHỐT] Max 1 swap per day on an uncompleted STD_* slot. */
  swapUsed: boolean;
  standardCompletedCount: number;
  milestonesClaimed: (2 | 3 | 5)[];
  /** 3 STD_PHYSICAL + 2 STD_KNOWLEDGE + 2 ADV_PHYSICAL + 1 ATTENDANCE. */
  slots: DailyMissionSlot[];
}

// ============================================================================
// 3. Mission Difficulty
// ============================================================================

export type MissionDifficulty = 'EASY' | 'MEDIUM' | 'HARD';

export interface DifficultyProfile {
  difficulty: MissionDifficulty;
  /** [KIỂM CHỨNG] */
  targetCount: number;
  /** [KIỂM CHỨNG] */
  maxDurationSec: number;
  /** [KIỂM CHỨNG] */
  cueWindowMs?: number;
  /** [KIỂM CHỨNG] */
  targetZone?: number;
  /** EXPERIMENTAL */
  baseStatPoints: number;
  /** EXPERIMENTAL */
  qualityBonusMax: number;
}

// ============================================================================
// 4. Challenge Mode
// ============================================================================

export type ChallengeModeId =
  | 'REP'
  | 'TIME'
  | 'SURVIVAL'
  | 'SPEED_UP'
  | 'COMBO'
  | 'RHYTHM'
  | 'RANDOM_REFLEX'
  | 'PRECISION';

export type SidePolicy = 'ANY' | 'ALTERNATING' | 'RANDOM_CUE';

export interface ChallengeConfig {
  mode: ChallengeModeId;
  motionId: MotionId;
  targetCount: number;
  maxDurationSec: number;
  cueWindowMs?: number;
  interCueDelayMs?: number;
  cadenceBpm?: number;
  missLimit?: number;
  comboTarget?: number;
  targetZone?: number;
  sidePolicy: SidePolicy;
  algorithmVersion: string;
}

// ============================================================================
// 5. Motion Engine
// ============================================================================

export type MotionId =
  | 'HIGH_KNEE_RUN'
  | 'HIGH_KNEE_RAISE'
  | 'HIGH_LEG_SWING'
  | 'LEG_FLICK'
  | 'PUNCH_TARGET'
  | 'SQUAT'
  | 'TWO_FOOT_JUMP'
  | 'JUMPING_JACK'
  | 'FAST_STEPS';

export interface MotionEngineConfig {
  exercise: MotionId;
  /** [CHỐT] Production enforces front-facing camera only. */
  view: 'front';
  algorithmVersion: string;
  targetY?: number;
  confidence: number;
}

export type MotionPhase = 'lost' | 'ready' | 'prepare' | 'raising' | 'peak' | 'lowering';

export interface MotionEngineSample {
  phase: MotionPhase;
  side: 'left' | 'right' | null;
  height: number;
  angle: number | null;
  reached: boolean;
  issue: string | null;
  feedback: string | null;
  events: MotionEvent[];
}

export interface MotionEngineHandle {
  push(frame: unknown): MotionEngineSample;
  finish(): MotionEvent[];
}

// ============================================================================
// 6. Motion Event
// ============================================================================

export type MotionOutcome = 'HIT' | 'MISS' | 'INVALID' | 'UNSCORABLE';

export interface MotionEvent {
  eventIndex: number;
  /** Monotonic timestamp (ms) relative to active session start. */
  timestampMs: number;
  side: 'LEFT' | 'RIGHT' | 'BOTH';
  outcome: MotionOutcome;
  reason?: string;
  /** Bounded [0, 1]. */
  qualityScore: number;
  /** Signal-to-hit monotonic delta (never labeled physiological reflex). */
  latencyMs?: number;
  cadence?: number;
  alternating?: boolean;
}

export interface MotionEventsSummary {
  totalEvents: number;
  hitCount: number;
  missCount: number;
  invalidCount: number;
  unscorableCount: number;
  avgQualityScore: number;
  avgLatencyMs?: number;
}

// ============================================================================
// 7. Mission Attempt & Lease
// ============================================================================

export type AttemptStatus =
  | 'CREATED'
  | 'ACTIVE'
  | 'SUBMITTED'
  | 'VERIFIED'
  | 'REJECTED'
  | 'UNSCORABLE'
  | 'CANCELLED'
  | 'EXPIRED';

export interface AttemptLease {
  leaseToken: string;
  deviceId: string;
  ttlSeconds: number;
  expiresAt: string;
  revision: number;
}

export interface MissionAttempt {
  attemptId: string;
  dailyAssignmentId: string;
  slotId: string;
  /** 0..4 for STD_PHYSICAL; 0 for ADV_PHYSICAL. */
  entitlementIndex: EntitlementIndex;
  templateId: string;
  templateVersion: number;
  difficulty: MissionDifficulty;
  challengeMode: ChallengeModeId;
  motionId: MotionId;
  algorithmVersion: string;
  status: AttemptStatus;
  lease: AttemptLease;
  startedAt: string;
  submittedAt?: string;
  /** Server-accounted active elapsed time (ms), including failed/cancelled/expired attempts. */
  accountedElapsedMs: number;
  retryCount: number;
}

// ============================================================================
// 8. Mission Result
// ============================================================================

export interface RewardBreakdown {
  coins: number;
  exp: number;
  statDeltas: Partial<Record<StatAxis, number>>;
  formDelta: number;
}

export interface MissionResult {
  attemptId: string;
  passed: boolean;
  validCount: number;
  missCount: number;
  maxCombo: number;
  /** Bounded [0, 1]; forced to 0 when quality metric is uncalibrated. */
  qualityFactor: number;
  verificationReason: string;
  rewardClaimId?: string;
  rewards: RewardBreakdown;
  milestonesTriggered: (2 | 3 | 5)[];
  nextUnlockedDifficulty?: MissionDifficulty;
}

// ============================================================================
// 9. Quiz Session
// ============================================================================

export type QuizPurpose = 'DAILY' | 'PRACTICE' | 'UNLOCK';
export type QuizMode = 'COUNT' | 'TIME' | 'SURVIVAL' | 'COMBO';
export type QuestionType = 'ABCD' | 'TRUE_FALSE' | 'MATCHING';

export interface QuizQuestionItem {
  questionId: string;
  questionType: QuestionType;
  prompt: string;
  options: { id: string; label: string }[];
  matchingPairs?: { leftId: string; leftLabel: string; rightId: string; rightLabel: string }[];
  mediaUrl?: string;
}

export interface QuizSession {
  quizSessionId: string;
  purpose: QuizPurpose;
  mode: QuizMode;
  group: 'TKD_KNOWLEDGE' | 'CENTER_KNOWLEDGE';
  dailyAssignmentId?: string;
  targetSlotId?: string;
  /** Required when purpose === 'UNLOCK' (must be 3 or 4). */
  targetEntitlementIndex?: 3 | 4;
  questionVersion: number;
  questions: QuizQuestionItem[];
  status: 'IN_PROGRESS' | 'PASSED' | 'FAILED' | 'EXPIRED';
  score: number;
  totalQuestions: number;
  unlockProofId?: string;
}

// ============================================================================
// 10. Practice Quota
// ============================================================================

export interface PracticeQuota {
  businessDate: string;
  slotId: string;
  /** 3 for STD_PHYSICAL (entitlements 0..2 free, +2 via unlock 3..4 = 5 total); 1 for ADV_PHYSICAL. */
  maxRewardedCompletions: 5 | 1;
  completedRewardedCount: number;
  freeEntitlementsRemaining: number;
  unlockableEntitlementsRemaining: number;
  /** Sequential: 3 unlocks after 0..2 consumed; 4 unlocks after 3 consumed. */
  nextUnlockEntitlementIndex: 3 | 4 | null;
  dailyDurationUsedSec: number;
  /** EXPERIMENTAL */
  dailyDurationCapSec: number;
  quotaExhausted: boolean;
}

// ============================================================================
// 11. Quiz Unlock & Reward Entitlement (0..4)
// ============================================================================

/**
 * Standard physical mission: 0..2 = FREE (AVAILABLE), 3..4 = QUIZ (LOCKED).
 * Advanced physical mission: 0 = FREE (AVAILABLE).
 */
export type EntitlementIndex = 0 | 1 | 2 | 3 | 4;
export type EntitlementSource = 'FREE' | 'QUIZ';
export type EntitlementStatus = 'LOCKED' | 'AVAILABLE' | 'RESERVED' | 'CONSUMED';

export interface RewardEntitlement {
  entitlementId: string;
  dailyAssignmentId: string;
  slotId: string;
  entitlementIndex: EntitlementIndex;
  source: EntitlementSource;
  status: EntitlementStatus;
  /** Unique 1-to-1 with a 3/3 UNLOCK QuizSession; null for FREE entitlements. */
  unlockProofId: string | null;
  reservedAttemptId: string | null;
  consumedAttemptId: string | null;
}

// ============================================================================
// 12. Reward Claim
// ============================================================================

export type RewardSource =
  | 'MISSION_PHYSICAL'
  | 'MISSION_QUIZ'
  | 'DAILY_MILESTONE'
  | 'ATTENDANCE'
  | 'TOWER_MISSION';

export interface RewardClaim {
  claimId: string;
  /**
   * Idempotency businessKey formats:
   * - Mission: `MISSION:${dailyAssignmentId}:${slotId}:${entitlementIndex}`
   * - Milestone: `MILESTONE:${tenantId}:${studentId}:${businessDate}:${milestone}`
   * - Attendance: `ATTENDANCE:${tenantId}:${studentId}:${classSessionId}`
   */
  businessKey: string;
  source: RewardSource;
  coinsDelta: number;
  expDelta: number;
  statDeltas: Partial<Record<StatAxis, number>>;
  formDelta: number;
  createdAt: string;
}

// ============================================================================
// 13. Character Stat Growth (0..100)
// ============================================================================

export interface CharacterStatGrowth {
  studentId: string;
  /** Accumulated P_i in [0, 100]; monotonically non-decreasing (decay never reduces P_i). */
  axes: Record<StatAxis, number>;
  dailyStatPointsUsed: number;
  /** EXPERIMENTAL */
  dailyStatPointsCap: number;
  revision: number;
  updatedAt: string;
}

// ============================================================================
// 14. Active Form (Per-Group Dates + Unified UI Bar)
// ============================================================================

export interface FormBucket {
  axis: StatAxis;
  /** Internal form score F_i in [50, 100] (50% bonus floor). */
  value: number;
  /** Per-group last qualified activity date (YYYY-MM-DD, Asia/Ho_Chi_Minh). */
  lastQualifiedDate: string | null;
  /** Per-group last decay applied date (idempotency guard for multi-day absence). */
  lastDecayDate: string | null;
}

export interface ActiveForm {
  studentId: string;
  /** Tracked separately per capability group in DB & API. */
  buckets: Record<StatAxis, FormBucket>;
  /** Single unified Form bar value [50, 100] rendered in UI. */
  unifiedForm: number;
  restFreezeDates: string[];
  /** Bounded total combat boost <= +50% over baseline ([CHỐT]). */
  effectiveCombatMultipliers: Record<StatAxis, number>;
}

// ============================================================================
// Standardized REST API Request / Response DTOs
// ============================================================================

export interface GetDailyMissionsResponse {
  assignment: DailyMissionAssignment;
  quotasBySlot: Record<string, PracticeQuota>;
  activeForm: ActiveForm;
  flags: ExperimentalFeatureFlags;
}

export interface SwapDailySlotRequest {
  dailyAssignmentId: string;
  slotId: string;
  idempotencyKey: string;
}

export interface SwapDailySlotResponse {
  assignment: DailyMissionAssignment;
  swappedSlot: DailyMissionSlot;
}

export interface StartMissionAttemptRequest {
  dailyAssignmentId: string;
  slotId: string;
  entitlementIndex: EntitlementIndex;
  difficulty: MissionDifficulty;
  deviceId: string;
  expectedRevision: number;
  idempotencyKey: string;
}

export interface StartMissionAttemptResponse {
  attempt: MissionAttempt;
  challengeConfig: ChallengeConfig;
  entitlement: RewardEntitlement;
}

export interface AttemptLeaseConflictError {
  code: 'ATTEMPT_LEASE_CONFLICT';
  httpStatus: 409;
  activeAttemptId: string;
  activeDeviceId: string;
  leaseExpiresAt: string;
}

export interface GetActiveAttemptResponse {
  attempt: MissionAttempt | null;
  challengeConfig: ChallengeConfig | null;
}

export interface HeartbeatMissionAttemptRequest {
  leaseToken: string;
  deviceId: string;
  clientElapsedMs: number;
}

export interface HeartbeatMissionAttemptResponse {
  attemptId: string;
  lease: AttemptLease;
  accountedElapsedMs: number;
  serverExpired: boolean;
}

export interface FinishMissionAttemptRequest {
  leaseToken: string;
  deviceId: string;
  algorithmVersion: string;
  validCount: number;
  missCount: number;
  maxCombo: number;
  qualityFactor: number;
  clientElapsedMs: number;
  eventsSummary: MotionEventsSummary;
  idempotencyKey: string;
}

export interface FinishMissionAttemptResponse {
  attempt: MissionAttempt;
  result: MissionResult;
  updatedQuota: PracticeQuota;
  updatedStats?: CharacterStatGrowth;
  updatedForm?: ActiveForm;
}

export interface RetryMissionAttemptRequest {
  leaseToken: string;
  deviceId: string;
  reason: 'TRACKING_LOST' | 'USER_RETRY';
  clientElapsedMs: number;
}

export interface RetryMissionAttemptResponse {
  attempt: MissionAttempt;
}

export interface CancelMissionAttemptRequest {
  leaseToken: string;
  deviceId: string;
  reason: 'USER_EXIT' | 'CAMERA_ERROR' | 'BACKGROUNDED';
  clientElapsedMs: number;
}

export interface CancelMissionAttemptResponse {
  attemptId: string;
  status: 'CANCELLED';
  accountedElapsedMs: number;
  entitlementReleased: boolean;
}

export interface ExpireMissionAttemptRequest {
  attemptId: string;
  deviceId: string;
  clientElapsedMs?: number;
}

export interface ExpireMissionAttemptResponse {
  attemptId: string;
  status: 'EXPIRED';
  accountedElapsedMs: number;
  entitlementReleased: boolean;
}

export interface StartQuizSessionRequest {
  purpose: QuizPurpose;
  mode: QuizMode;
  group: 'TKD_KNOWLEDGE' | 'CENTER_KNOWLEDGE';
  dailyAssignmentId?: string;
  targetSlotId?: string;
  /** Required when purpose === 'UNLOCK' (3 or 4). */
  targetEntitlementIndex?: 3 | 4;
}

export interface StartQuizSessionResponse {
  session: QuizSession;
}

export interface QuizAnswerSubmission {
  questionId: string;
  selectedOptionId?: string;
  matchingSelections?: { leftId: string; rightId: string }[];
}

export interface SubmitQuizSessionRequest {
  answers: QuizAnswerSubmission[];
  clientElapsedMs: number;
  idempotencyKey: string;
}

export interface QuizQuestionFeedback {
  questionId: string;
  correct: boolean;
  correctOptionId?: string;
  explanation: string;
}

export interface SubmitQuizSessionResponse {
  session: QuizSession;
  feedback: QuizQuestionFeedback[];
  /** Populated atomically in the same DB transaction when purpose === 'UNLOCK' & 3/3 passed. */
  unlockedEntitlement?: RewardEntitlement;
  rewardClaim?: RewardClaim;
}

export interface ConfirmAttendanceRequest {
  studentId: string;
  classSessionId: string;
  note?: string;
  idempotencyKey: string;
}

export interface ConfirmAttendanceResponse {
  confirmed: boolean;
  rewardClaim: RewardClaim;
  updatedForm: ActiveForm;
}

export interface GetCharacterStatsAndFormResponse {
  stats: CharacterStatGrowth;
  activeForm: ActiveForm;
  recentClaims: RewardClaim[];
}

// ============================================================================
// Workstream A <-> Workstream B Frozen UI Seam
// ============================================================================

/**
 * Frozen React component seam implemented by Workstream B (`src/features/game/adventure/motion/`)
 * and rendered inside Workstream A's `MissionsQuizScreens.tsx`.
 * Workstream B does NOT edit `MissionsQuizScreens.tsx` or `useGameStore.ts`.
 */
export interface MotionSessionLauncherProps {
  attempt: MissionAttempt;
  challengeConfig: ChallengeConfig;
  flags: ExperimentalFeatureFlags;
  onHeartbeat: (payload: HeartbeatMissionAttemptRequest) => Promise<HeartbeatMissionAttemptResponse>;
  onComplete: (payload: FinishMissionAttemptRequest) => Promise<void>;
  onRetry: (payload: RetryMissionAttemptRequest) => Promise<RetryMissionAttemptResponse>;
  onCancel: (payload: CancelMissionAttemptRequest) => Promise<void>;
  onFallbackQuiz?: () => void;
}
