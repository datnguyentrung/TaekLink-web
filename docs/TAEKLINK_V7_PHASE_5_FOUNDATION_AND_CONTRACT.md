# TaekLink V7 Phase 5 — Foundation & Technical Contract

**Document Status:** Phase 5.2 Final Contract Freeze (`V7_MISSION_CONTRACT_VERSION = '5.2.0'`)  
**Date:** 2026-12-16  
**Shared Contract File:** [v7-mission.contracts.ts](file:///d:/TKD_Van_Quan/TaekLink-web/src/features/game/v7/contracts/v7-mission.contracts.ts) (**Sole Owner: Workstream A Lead**; read-only for Workstream B unless a formal contract version bump is approved)  
**Source of Truth:**
- Business Baseline: [TaekLink_V7_Phase5_Mission_Master_Catalog_v1.0.md](file:///d:/TKD_Van_Quan/TaekLink-web/docs/TaekLink_V7_Phase5_Mission_Master_Catalog_v1.0.md)
- Module Architecture Vocabulary: [codebase-design/SKILL.md](file:///d:/TKD_Van_Quan/TaekLink-web/.agents/skills/codebase-design/SKILL.md)
- Codebase Audits: Motion Lab & Motion Recognition (`#7`), Backend Java/Flyway (`#8`), Frontend V7 Gameplay & UI (`#9`)

> [!CAUTION]
> **Governance Rule:** Items marked `[ĐỀ XUẤT]` (proposed) or `[KIỂM CHỨNG]` (requires validation) in the Business Baseline—including specific thresholds, stat weights, daily caps, quality bonus multipliers, and decay schedules—**MUST NOT** be silently promoted into production rules or seeded as final economy values until explicitly approved by Product/Coach/Motion Lab sign-off.

---

## 1. Confirmed vs. Unconfirmed Business Rules Matrix

This matrix separates `[CHỐT]` (confirmed product decisions), `[ĐỀ XUẤT]` (proposed design resolutions), and `[KIỂM CHỨNG]` (pending Motion Lab, Coach, or economy simulation validation).

| Domain | `[CHỐT]` Confirmed Rules (Immutable Contract) | `[ĐỀ XUẤT]` Proposed Rules (Feature-Gated / Configurable) | `[KIỂM CHỨNG]` Pending Validation (Do Not Hardcode) |
|---|---|---|---|
| **Camera & Framing** | Front-facing camera only, straight-on, real-time scoring. No sideways orientation or default raw video upload. No rotation/turning techniques, stances, poomsae, push-ups, planks, sit-ups, stretching, or standalone balance/hold missions. One motion type per mission; left/right cues may repeat or randomize. | Student UX flow: select → visual guide + camera rules → calibration → ready → countdown → active → result pending verification → result/retry. Normalized geometry, mirror display only (anatomical landmarks). | Minimum lighting, visibility/presence thresholds, jitter tolerance, latency bounds, body-length calibration tolerances per device (including mobile Safari). |
| **Motion Priorities** | Leg priority order: **High Knee Run (`HIGH_KNEE_RUN`) → High Knee Raise (`HIGH_KNEE_RAISE`) → High Leg Swing (`HIGH_LEG_SWING`) → Leg Flick (`LEG_FLICK`)**. | Virtual punch target (`PUNCH_TARGET`) as parallel P0 branch; P2 backlog (`SQUAT`, `TWO_FOOT_JUMP`, `JUMPING_JACK`, `FAST_STEPS`). | Formal annotation & benchmark validation for `LEG_FLICK` against reference videos; `PUNCH_TARGET` front-view target zone calibration; P2 feasibility. |
| **Daily Mission Structure** | **5 standard daily missions** (3 physical + 2 knowledge). **2 optional advanced physical missions** appearing immediately, moderately harder, 1.5–2× reward, 1 rewarded completion each. Attendance displayed separately daily. Milestones **2/5, 3/5, 5/5** count *only* distinct standard missions' first completion (never advanced). 1 daily random swap within same group. | 2 knowledge slots default to 1 `TKD_KNOWLEDGE` + 1 `CENTER_KNOWLEDGE`. Common daily list per tenant/date with safety eligibility fallback (no penalty if ineligible). `GAME` (Tower) excluded from the 5 standard slots (week/month or separate slot). Non-training days = N/A (no penalty). | Policy for non-training days (Survey #123 blank); exact pool eligibility rules for young/injured students. |
| **Practice Quota & Quiz Unlock** | Each standard physical mission grants **3 rewarded completions** (including the first). **2 extra rewarded completions** are unlocked **individually** via a **3/3 Taekwondo Quiz**. No selling attempts or resetting quota across devices. Advanced missions = 1 reward only, no quiz unlock. | Extra attempts 2 & 3 are sequential (attempt #5 unlocks only after #4 is completed). Scope of 3+2 is per standard physical mission (theoretical max 3×5 + 2 = 17/day, capped by daily effort/duration limits). Failed attempts do not consume reward entitlement, but consume duration/attempt budget. Tracking loss triggers retry without losing reward entitlement. | Exact daily effort/duration/rep caps; coach-confirmed rest/sick/injury override behavior. |
| **Challenge Modes** | Wrong side or out-of-zone gives 0 points (not immediate miss while cue window remains); miss triggers on timeout or false-start. Each cue/rep awards at most 1 hit; technical re-arm prevents holding peak. No mixing punches & kicks in one session. Easy/Medium/Hard unlock sequentially by completing prior tier. | 8 reusable modes (`REP`, `TIME`, `SURVIVAL`, `SPEED_UP`, `COMBO`, `RHYTHM`, `RANDOM_REFLEX`, `PRECISION`). 15–30s typical duration. Advanced daily tier = moderately harder variant (no 4th enum required). | Exact `N`, `T`, `W`, `Z` parameters per `(motion, mode, difficulty)` profile validated by Coach + Motion Lab. |
| **Knowledge & Attendance** | `TKD_KNOWLEDGE`: terminology, sparring/poomsae rules, etiquette, ethics, safety (ABCD, True/False, Matching; 3 difficulties; 4 quiz modes; wrong-answer explanation/review; AI-generated + Admin-approved; Practice vs. Rewarded separated). `CENTER_KNOWLEDGE`: shared bank, tenant-specific content. Attendance (`ATT-01`): coach-confirmed in-game; no auto-replacement by raw attendance logs. | `CENTER_KNOWLEDGE` uses shared parameterized templates bound to approved tenant data (omits questions if tenant data missing). Attendance links to `classSessionId` as suggestion only; max 1 reward per session; positive behavior = separate achievement, not a 7th stat. | Daily attendance reward cap; exact coach-confirmed positive behavior reward scope. |
| **Reward Economy** | Physical missions reward Coins, EXP, accumulated Stat points, and Active Form. Higher difficulty → more stat points. Fixed base + bounded quality bonus; exceeding target `N` gives **no** extra reward. Milestones 2/5, 3/5, 5/5. Advanced multiplier 1.5–2× (no extra milestone). | `rawStatPoints = basePoints[diff] + floor(qualityBonusMax * qualityFactor)` (`qualityFactor ∈ [0, 1]`). Real grant = `min(raw, remainingDailyCap, remainingStatCap, 100 - currentStat)`. Example test policy (`2/3/4` base, `1/1/2` quality) is **NOT** approved economy. Practice quiz & unlock quiz grant 0 extra coins/EXP by default. | Daily stat cap, coin/EXP amounts, milestone chest amounts, rounding rules, and advanced multiplier exact values (post-economy simulation). |
| **6 Stats & Active Form** | **6 axes (0–100):** `STR`, `END`, `SPD`, `REF`, `ACC`, `INT` (no 7th/8th axis). 1 primary combat attribute per stat; `INT` also assists energy/cooldown; discipline/attendance affects HP/defense & form. Max combat power boost ~50% over baseline. **Unified UI Form bar**, internal per-source form buckets. Immediate profile update post-verification. Decay starts after **2 consecutive inactive days**, accelerating up to **50% loss of form bonus** (never erases accumulated `P` stats). Recovery scales with difficulty & quality. | 6 primary mappings (`STR`→damage, `END`→max HP, `SPD`→arena move speed, `REF`→technique cooldown, `ACC`→crit if supported, `INT`→energy gain + small cooldown share). Illustrative formula: `effectiveStat = (P/100) * (0.8 + 0.2 * F/100)`. Grace = 2 days (decay starts day 3, floor `F=50/100`, e.g., `-2, -4, -6, -8, -10`). Combat `run` snapshot remains immutable once started. | Exact `0.8 / 0.2` form weighting, `REF`/`INT` cooldown split, `ACC` target attribute if crit is absent in V7 combat, and sick/injury freeze rules (Survey #100/#122). |
| **Security & Verification** | Frontend-assessed motion + backend rule/limit validation (`#126B`). | Payload bounds, monotonic timestamps, revision checks, atomic idempotency keys, pilot reward caps/feature flags. | Replay/liveness/integrity hardening required before granting high-value real-world rewards. |

---

## 2. Codebase Audit Summary

### 2.1 Motion Lab & AI Motion Recognition (`#7`)
- **4 Working Algorithms** in `src/features/motion-assessment/engine.ts` (L1–350) & `types.ts` (L1–63):
  - `createEngine(config: Config)` exposes `push(frame: Frame): Sample` and `finish(): Rep[]`.
  - Shared state machine: normalizes MediaPipe 33-point landmarks by `aspect` and `torso = distance(mid(11,12), mid(23,24), aspect)`, applies time-weighted EMA (`cfg.smoothing ** (dt / 33.33)`), enforces per-leg `ready` → `Attempt` → `complete()` with `amplitude >= cfg.amplitude`, `frames >= 2`, `minMs <= duration <= maxMs`, `support >= 0.7`, and occlusion/tracking-loss rejection.
  - Implemented engines:
    1. `raise` (v5.0.1): Individual High Knee Raise (`knee` vs `hips.y`, `best.lift >= 0.25`).
    2. `run` (v5.0.1): High Knee Running (`gap=145ms`, `cadence = 60000 / delta`, `alternating`).
    3. `flick` (v5.0.1): Leg Flick Kick (`ankle` vs standing `knee`, `best.lean <= 50°`, side `angle >= 110°`).
    4. `swing` (v5.0.2): High Leg Swing (`ankle` vs `hips.y`, single-leg-at-a-time, 2-frame returning hysteresis, `<=2` occluded frames within `230ms`, `best.lean <= 50°`, side `angle >= 130°`).
- **Calibration, Mirror & Quality**:
  - `session.ts` (L135–151) requires continuous `ready` phase (`frameGap <= 300ms`, no `issue`) for `3000ms`, then resets `createEngine(config)`.
  - Mirror is display-only (`Visual.tsx` L43, `MotionLab.tsx` L514); landmarks remain anatomical.
  - `inspect()` (L83–98) + `push()` (L207–216) enforce `people.length === 1`, finite landmarks `[11,12,23,24,25,26,27,28]` in `[0,1]`, `torso ∈ [0.105, 0.41]`, `p[0].y >= 0`, front/side ratio, confidence threshold, and ankle-swap guard (`dt < 90ms`).
- **Production Gaps**:
  - `motion-assessment` is DEV-only (`src/routes/public.routes.tsx` L12–15) and `pose.ts` L8 hardcodes `/__motion/pose.task` served by `motion.vite.ts` (L99–107).
  - `src/features/game/camera/AiCameraModule.tsx` (L10–139) is a UI stub with a blind `2000ms` timeout (L97) and `reps = 0`.
  - `PUNCH_TARGET` and P2 motions (`SQUAT`, `TWO_FOOT_JUMP`, `JUMPING_JACK`, `FAST_STEPS`) do not exist yet.

### 2.2 Backend Java / Flyway / Spring (`#8`)
Repo: `D:\TKD_Van_Quan\ai-receptionist-web-be-java`.
- **Existing Flyway Schema (`game` schema, PostgreSQL RLS `tenant_id = security.current_tenant_id()`)**:
  - `V71__taeklink_game_foundation.sql` (30 tables): `game_profile` (`account_xp`, `account_level` 1–50, `@Version`), `game_wallet` (`gold_g`, `attendance_j`, `card_fragments`, `debt_g/j`, `@Version`), `game_wallet_ledger` (`uk_game_ledger_idempotent`), `game_stamina_state`, `game_parent_policy`, `game_gameplay_lease`, `game_admin_audit_log`, `game_mission_assignment` (`uk_game_mission_day_group`), `game_mission_attempt` (SQL only), `game_quiz_attempt` (SQL only), `game_attendance_entitlement` (SQL only), `game_assessment_protocol`, `game_assessment_evidence`, `game_commander_axis_score`, plus 16 V6 combat tables.
  - `V72__taeklink_game_v7_foundation.sql` (6 additive tables, no `V73+`): `game_v7_profile`, `game_v7_run` (holds `physical_snapshot_json`, `combat_stats_json`, `revision`), `game_v7_skill_offer`, `game_v7_boss_attempt`, `game_v7_run_event`, `game_v7_reward_claim` (`uk_game_v7_reward_claim_key`).
- **Controllers & Idempotency**:
  - Auth/Tenant resolved server-side via `SecurityUtil.getCurrentUserId()` and `TenantContext.requireTenantId()`.
  - `GameController` (`/api/v1/game`): `/catalog/version`, `/profile`, `/daily`, `/missions/{group}/quiz/submit`, `/commander/radar`, `/battles/*`, `/parent/policy`, `/lease/heartbeat`.
  - `V7GameController` (`/api/v1/game/v7`): `/catalog`, `/progress`, `/runs/*`, `/loadout/*`, `/shop/skins/{skinId}/unlock`, `/tutorial-flags`.
  - `SessionAttendanceController` (`/api/v1/session-attendances`): unlinked to `game.game_attendance_entitlement`.
  - `V7GameService.claimRewardIdempotently()` uses native `ON CONFLICT DO NOTHING` (`GameV7RewardClaimRepository.insertIgnore`) + `requireExpectedRevision()`. Conversely, `GameProfileEconomyService.applyLedgerMutation()` lacks `ON CONFLICT DO NOTHING`/pessimistic lock, and `GameMissionAssessmentService.submitQuiz()` does not persist/check `idempotencyKey`.
- **Backend Gaps**:
  1. `GameCatalogService` (`missions.json` v6.0.0) lacks 5 standard + 2 advanced slots, 1/day swap, 2/5–3/5–5/5 milestones, and 59+5 templates.
  2. `game_mission_attempt` & `game_quiz_attempt` have no Java entities/repos/services/endpoints.
  3. No `RewardEntitlement` persistence for 3+2 quota or sequential 3/3 `UNLOCK` quiz proof.
  4. `questions.json` (312 V6 items, `PENDING_REVIEW`) is static JSON; no tenant-bound `CENTER_KNOWLEDGE`, matching type, mode separation, or admin approval workflow.
  5. `V7PhysicalStatAdapter` & `game_commander_axis_score` only map 4 V6 axes (`[0.9, 1.3]`); missing 6 axes (`STR, END, SPD, REF, ACC, INT`), internal `F` buckets, unified UI Form, 2-day grace + decay, and coach rest freeze.
  6. `game_attendance_entitlement` has no Java entity/service; `GM-01..GM-04` need separate ledger sources from `PLATFORM_COIN`/`BOSS_VICTORY`.

### 2.3 Frontend V7 Gameplay & UI (`#9`)
- **V7 Client & State**:
  - `src/features/game/v7/api/v7-game.api.ts` (`V7_API_BASE = '/api/v1/game/v7'`, `V7_CATALOG_VERSION = 'v7.1'`) handles V7 tower runs, progress, loadout, and skin shop.
  - `src/features/game/api/game.api.ts` (`/api/v1/game/*`) is **unused** anywhere in `src/features/game/**`.
  - `useGameStore` (`src/features/game/state/useGameStore.ts`) hydrates `v7Progress`, syncing `wallet.goldG`, `profile.accountXp`, `profile.accountLevel`. `mapPhysicalSnapshotToCombatStats` (`src/features/game/v7/catalog/student-stat-adapter.ts`) maps 4 axes to `CombatStats`.
- **Missions, Quiz, Wallet, Attendance & Stats UI**:
  - `src/features/game/screens/MissionsQuizScreens.tsx`: `MissionsListScreen`, `MissionDetailScreen`, `CameraScreen` (`U07_CAMERA`), `QuizScreen` (`U10_QUIZ`), `QuizResultScreen` (`U11_QUIZ_RESULT`). **All mission/quiz/milestone completion is currently client-side local only** (`useGameStore.completeMissionPass`, `replaceMissionWithQuiz`) reading static `missions.json` and `questions.json`.
  - `PlayerHUD.tsx` & `V7WalletScreen.tsx`: `attendanceJ` is local-only (`0`), no spend feature in V7. No class attendance confirmation UI exists.
  - `CommanderTeamScreens.tsx`: displays 6-axis `radarScores` (`INITIAL_RADAR` all `null` confirmedScoreB, defaulting to 20).
- **V6 Isolation & `/game` No-Horizontal-Scroll**:
  - `GameApp.tsx` routes V7 screens and missions/quiz/commander/achievements/settings; V6 card/deck/stage screens (`U14–U34`, `U38`, `U41`) are unrouted. Legacy `missions.json` milestones still reference `ST_POTION_SMALL` and `CARD_FRAGMENT`.
  - `GameLayout.tsx` (L83–116) enforces `max-w-[430px]`, `overflow-hidden`, `overflow-y-auto`. `game.scss` enforces `overflow-x: clip` and `min-width: 0`. No `overflow-x-auto` or `overflow-x-scroll` exists in `src/features/game/**`.

---

## 3. Motion Lab Preservation & Shared Engine Extraction

Applying `codebase-design` principles (**Module**, **Interface**, **Implementation**, **Depth**, **Seam**, **Adapter**, **Leverage**, **Locality**):

```
┌─────────────────────────────────────────────────────────────────────────┐
│                    Consumer Adapters (UI & R&D)                         │
│  ┌──────────────────────────────┐   ┌────────────────────────────────┐  │
│  │ AiCameraModule (Game Adapter)│   │ /support/motion-lab (R&D)      │  │
│  │ Consent, Flags, ChallengeMode│   │ Profiles, Review, MP4 scan()   │  │
│  └──────────────┬───────────────┘   └───────────────┬────────────────┘  │
└─────────────────┼───────────────────────────────────┼───────────────────┘
                  │ Seam: LiveMotionSession Interface │
                  ▼                                   ▼
┌─────────────────────────────────────────────────────────────────────────┐
│             Module: LiveMotionSession (src/features/motion-core/)       │
│  Interface: startMotionSession({ video, config, pose, facingMode,       │
│             calibrationMs, onUpdate, signal }) -> SessionHandle         │
│  Implementation: camera lifecycle, 3s ready-gate, countdown, retry/pause│
└─────────────────┬───────────────────────────────────┬───────────────────┘
                  │ Seam: MotionEngine Interface      │ Seam: PoseDetector
                  ▼                                   ▼
┌────────────────────────────────────┐  ┌─────────────────────────────────┐
│ Module: MotionEngine               │  │ Seam: PoseDetector              │
│ (src/features/motion-core/)        │  │ detect(source, tMs): Frame      │
│ Interface: createEngine(config)    │  │ close(): void                   │
│            defaults(exercise,view) │  ├─────────────────────────────────┤
│ Implementation: EMA smoothing,     │  │ Adapter 1: MediaPipePoseAdapter │
│ normalization, 4+ state machines,  │  │   ({ modelAssetPath, wasmRoot })│
│ occlusion, ankle-swap, quality     │  │ Adapter 2: OfflineScanAdapter   │
└────────────────────────────────────┘  │   (MP4 scan / synthetic Frame[])│
                                        └─────────────────────────────────┘
```

1. **Module `MotionEngine` (`src/features/motion-core/`)**:
   - Extract `types.ts`, `engine.ts`, and `profile.ts` (`defaults`, `valid`) from `src/features/motion-assessment/` into `src/features/motion-core/`.
   - **Interface**: `createEngine(config: EngineConfig): { push(frame: Frame): Sample; finish(): Rep[] }` and `defaults(exercise, view)`.
   - **Depth & Locality**: All 4 state machines (`raise`, `run`, `flick`, `swing`), future `punch` / P2 machines, torso normalization, EMA smoothing, and quality gates live in one **Implementation**. Fixing a threshold or occlusion bug fixes both `/game` and `/support/motion-lab` simultaneously.
2. **Seam `PoseDetector`**:
   - **Interface**: `{ detect(source: TexImageSource, tMs: number): Frame; close(): void }`.
   - **`MediaPipePoseAdapter`**: Extracted from `pose.ts` (`openPose`), parameterized by `{ modelAssetPath, wasmRoot }` instead of hardcoding DEV-only `/__motion/pose.task`. Production `/game` loads the static bundled/CDN asset; DEV `/support/motion-lab` can pass `/__motion/pose.task`.
   - **`OfflineScanAdapter`**: Replay/synthetic `Frame[]` adapter for unit tests and Motion Lab MP4 `scan()`. Two real adapters justify this **Seam**.
3. **Module `LiveMotionSession` (`src/features/motion-core/`)**:
   - Extracted from `session.ts` (L36–182), omitting MP4 `scan`/`replay`.
   - **Interface**: `startMotionSession(opts)` emitting `{ status, sample, reps, prompt, countdown }`. Handles `getUserMedia` front-facing constraints, `3000ms` continuous `ready` calibration, countdown, and tracking-loss pause/retry timers.
4. **Thin Consumer Adapters**:
   - `src/features/game/camera/AiCameraModule.tsx`: Thin **Adapter** binding game policy (consent, `featureFlags.aiCameraEnabled`, `ChallengeMode` state machine, `Overlay`, audio/visual feedback) to `LiveMotionSession`.
   - `/support/motion-lab` (`MotionLab.tsx`, `Profiles.tsx`, `Review.tsx`, `Visual.tsx`, `motion.vite.ts`, `scripts/motion-*.mjs`): Remains DEV-only R&D/benchmark **Adapter** consuming `MotionEngine` and `LiveMotionSession` without duplicating any motion algorithm.

---

## 4. Technical Contracts (14 Core Domain Schemas)

All schemas below are frozen and exported in [v7-mission.contracts.ts](file:///d:/TKD_Van_Quan/TaekLink-web/src/features/game/v7/contracts/v7-mission.contracts.ts) (`5.2.0`), aligning TypeScript (Frontend) and Java/PostgreSQL (Backend). Fields marked `EXPERIMENTAL` are `[ĐỀ XUẤT]` / `[KIỂM CHỨNG]` parameters sourced from feature-flagged server configuration (`ExperimentalFeatureFlags`), never hardcoded as production policy.

### 4.1 Mission Definition (`MissionDefinition`)
- **Owner**: Backend (`GameCatalogService` / DB template table); read-only to Frontend.
- **Schema**:
  ```ts
  type MissionGroup = 'FITNESS' | 'TECHNIQUE' | 'TKD_KNOWLEDGE' | 'CENTER_KNOWLEDGE' | 'ATTENDANCE' | 'GAME';
  type VerificationKind = 'AI_CAMERA' | 'QUIZ' | 'COACH_CONFIRM' | 'BACKEND_GAME';

  interface MissionDefinition {
    templateId: string;           // e.g. 'FIT-01', 'TEC-09', 'TKQ-01', 'CTQ-01', 'ATT-01', 'GM-01'
    templateVersion: number;      // Immutable per published version
    group: MissionGroup;
    verificationKind: VerificationKind;
    motionId?: MotionId;          // Required when verificationKind === 'AI_CAMERA'
    challengeMode?: ChallengeModeId;
    quizCategory?: string;        // Required when verificationKind === 'QUIZ'
    tier: 'STANDARD' | 'ADVANCED' | 'META';
    supportedDifficulties: MissionDifficulty[];
    statWeights: Partial<Record<StatAxis, number>>; // EXPERIMENTAL: Sum = 1.0 when configured
    rewardPolicy: {
      baseCoins: number;          // EXPERIMENTAL
      baseExp: number;            // EXPERIMENTAL
      advancedMultiplier?: number;// [CHỐT] 1.5..2.0 for ADVANCED physical missions only
    };
    safetyEligibility: {
      minAge?: number;
      requiresCoachApproval?: boolean;
      injuryExcludeTags?: string[];
    };
    released: boolean;            // Must be true to enter daily pool
  }
  ```
- **Invariants**: `released === false` templates never appear in student daily assignments. `ADVANCED` tier applies only to physical missions.

### 4.2 Daily Mission Assignment (`DailyMissionAssignment`)
- **Owner**: Backend (`game_mission_assignment` + slot table); `Asia/Ho_Chi_Minh` business date.
- **Common Daily List vs. Personal Difficulty/Safety**: The daily `templateId` / slot list is common per `(tenantId, businessDate)`, but each student's `playableDifficulty` is clamped to their personal `unlockedDifficultyMax` (`EASY` → `MEDIUM` → `HARD`) and `safetyEligibility`. Never assign or start above unlocked difficulty or outside safety eligibility; ineligible students receive `fallbackTemplateId` or a penalty-free skip (`eligible: false`).
- **Schema**:
  ```ts
  type SlotType = 'STD_PHYSICAL' | 'STD_KNOWLEDGE' | 'ADV_PHYSICAL' | 'ATTENDANCE';
  type SlotState = 'ASSIGNED' | 'READY' | 'ATTEMPTING' | 'SUBMITTED' | 'VERIFIED' | 'REJECTED' | 'UNSCORABLE' | 'REWARDED';

  interface DailyMissionSlot {
    dailyAssignmentId: string;    // UUID
    slotId: string;               // e.g. 'PHY_1', 'PHY_2', 'PHY_3', 'KNW_1', 'KNW_2', 'ADV_1', 'ADV_2', 'ATT_1'
    slotType: SlotType;
    templateId: string;           // Common daily template across (tenantId, businessDate)
    templateVersion: number;
    playableDifficulty: MissionDifficulty; // Clamped to unlockedDifficultyMax & safetyEligibility
    unlockedDifficultyMax: MissionDifficulty;
    state: SlotState;
    firstCompletedAt: string | null; // Counts toward 2/5, 3/5, 5/5 iff STD_* and non-null
    entitlements: RewardEntitlement[]; // Length 5 (0..4) for STD_PHYSICAL; Length 1 (0) for others
    eligible: boolean;
    ineligibleReason?: string;
    fallbackTemplateId?: string;
  }

  interface DailyMissionAssignment {
    tenantId: string;
    studentId: string;
    businessDate: string;         // YYYY-MM-DD (Asia/Ho_Chi_Minh)
    swapUsed: boolean;            // Max 1/day [CHỐT]
    standardCompletedCount: number; // 0..5
    milestonesClaimed: (2 | 3 | 5)[];
    slots: DailyMissionSlot[];    // 3 STD_PHYSICAL + 2 STD_KNOWLEDGE + 2 ADV_PHYSICAL + 1 ATTENDANCE
  }
  ```
- **Invariants**: Uniqueness `(tenantId, studentId, businessDate, slotId)`. Swap allowed only on uncompleted `STD_*` slots with 0 consumed entitlements, same `group`, different `templateId`, without resetting quota.

### 4.3 Mission Difficulty (`MissionDifficulty`)
- **Owner**: Backend (per-student unlock state per `templateId` or `(motionId, challengeMode)`).
- **Schema**:
  ```ts
  type MissionDifficulty = 'EASY' | 'MEDIUM' | 'HARD';

  interface DifficultyProfile {
    difficulty: MissionDifficulty;
    targetCount: number;          // N [KIỂM CHỨNG]
    maxDurationSec: number;       // T [KIỂM CHỨNG]
    cueWindowMs?: number;         // W [KIỂM CHỨNG]
    targetZone?: number;          // Z [KIỂM CHỨNG]
    baseStatPoints: number;       // EXPERIMENTAL
    qualityBonusMax: number;      // EXPERIMENTAL
  }
  ```
- **Invariants**: `MEDIUM` unlocks only after verified completion of `EASY`; `HARD` unlocks only after `MEDIUM` (`[CHỐT]`). Students never start an attempt above `unlockedDifficultyMax`.

### 4.4 Challenge Mode (`ChallengeMode`)
- **Owner**: Shared contract (`motion-core` executes real-time rules; Backend validates against `ChallengeDefinition`).
- **Schema**:
  ```ts
  type ChallengeModeId =
    | 'REP' | 'TIME' | 'SURVIVAL' | 'SPEED_UP'
    | 'COMBO' | 'RHYTHM' | 'RANDOM_REFLEX' | 'PRECISION';

  interface ChallengeConfig {
    mode: ChallengeModeId;
    motionId: MotionId;
    targetCount: number;          // N
    maxDurationSec: number;       // T (hard session limit)
    cueWindowMs?: number;         // W
    interCueDelayMs?: number;
    cadenceBpm?: number;
    missLimit?: number;           // Default 3 for SURVIVAL
    comboTarget?: number;
    targetZone?: number;          // Z
    sidePolicy: 'ANY' | 'ALTERNATING' | 'RANDOM_CUE';
    algorithmVersion: string;
  }
  ```
- **Invariants**: `ChallengeMode` has a strict whitelist of compatible `MotionId`s. Wrong side/zone gives 0 points (not immediate miss while cue window open); miss triggers on cue timeout or false-start. Max 1 hit per cue.

### 4.5 Motion Engine (`MotionEngine`)
- **Owner**: Frontend `src/features/motion-core/`; versioned string verified by Backend.
- **Schema**:
  ```ts
  type MotionId =
    | 'HIGH_KNEE_RUN' | 'HIGH_KNEE_RAISE' | 'HIGH_LEG_SWING' | 'LEG_FLICK' | 'PUNCH_TARGET'
    | 'SQUAT' | 'TWO_FOOT_JUMP' | 'JUMPING_JACK' | 'FAST_STEPS'; // P2 backlog
  type MotionPhase = 'lost' | 'ready' | 'prepare' | 'raising' | 'peak' | 'lowering';

  interface MotionEngineConfig {
    exercise: MotionId;
    view: 'front';                // [CHỐT] Production is front-facing only
    algorithmVersion: string;     // e.g. '5.0.1', '5.0.2'
    targetY?: number;
    confidence: number;
  }

  interface MotionEngineSample {
    phase: MotionPhase;
    side: 'left' | 'right' | null;
    height: number;
    angle: number | null;
    reached: boolean;
    issue: string | null;
    feedback: string | null;
    events: MotionEvent[];
  }

  interface MotionEngineHandle {
    push(frame: unknown): MotionEngineSample;
    finish(): MotionEvent[];
  }
  ```
- **Invariants**: Front-facing anatomical coordinate system; mirror is display-only. Must support `READY → ACTIVE → TARGET → REARM/RESET` without counting held peak frames.

### 4.6 Motion Event (`MotionEvent`)
- **Owner**: Produced by `MotionEngine.push()` / `finish()`, summarized in `MissionAttempt` submission.
- **Schema**:
  ```ts
  interface MotionEvent {
    eventIndex: number;
    timestampMs: number;          // Monotonic performance.now() relative to active session start
    side: 'LEFT' | 'RIGHT' | 'BOTH';
    outcome: 'HIT' | 'MISS' | 'INVALID' | 'UNSCORABLE';
    reason?: string;              // e.g. 'LOW_LIFT', 'TORSO_LEAN', 'OCCLUDED', 'FALSE_START', 'TIMEOUT'
    qualityScore: number;         // 0..1
    latencyMs?: number;           // Signal-to-hit monotonic delta (never called physiological reflex)
    cadence?: number;
    alternating?: boolean;
  }

  interface MotionEventsSummary {
    totalEvents: number;
    hitCount: number;
    missCount: number;
    invalidCount: number;
    unscorableCount: number;
    avgQualityScore: number;
    avgLatencyMs?: number;
  }
  ```
- **Invariants**: Strictly 1 `MotionEvent` per cue/rep cycle. `UNSCORABLE` events never count as `MISS` or consume reward entitlement.

### 4.7 Mission Attempt & Lease (`MissionAttempt`)
- **Owner**: Backend (`game_v7_mission_attempt` + service); Frontend invokes `start`, `heartbeat`, `finish`, `retry`, `cancel`, `expire`.
- **Schema**:
  ```ts
  type AttemptStatus =
    | 'CREATED' | 'ACTIVE' | 'SUBMITTED' | 'VERIFIED'
    | 'REJECTED' | 'UNSCORABLE' | 'CANCELLED' | 'EXPIRED';

  interface AttemptLease {
    leaseToken: string;
    deviceId: string;
    ttlSeconds: number;
    expiresAt: string;
    revision: number;
  }

  interface MissionAttempt {
    attemptId: string;            // Server-generated UUID
    dailyAssignmentId: string;
    slotId: string;
    entitlementIndex: 0 | 1 | 2 | 3 | 4; // 0..4 for STD_PHYSICAL, 0 for ADV_PHYSICAL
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
    accountedElapsedMs: number;   // Server-accounted active duration across finish/retry/cancel/expire
    retryCount: number;
  }
  ```
- **Invariants**:
  - `start` atomically transitions the target `RewardEntitlement` from `AVAILABLE` → `RESERVED` and issues `AttemptLease`.
  - If an active unexpired lease exists for the same student/slot on another `deviceId`, `start` rejects with `409 CONFLICT` (`ATTEMPT_LEASE_CONFLICT`).
  - `REJECTED`, `UNSCORABLE`, `CANCELLED`, and `EXPIRED` release the entitlement back to `AVAILABLE` without consuming it, while `accountedElapsedMs` is permanently added to daily effort/duration budgets.

### 4.8 Mission Result (`MissionResult`)
- **Owner**: Computed authoritatively by Backend upon `POST .../attempts/{attemptId}/finish`.
- **Schema**:
  ```ts
  interface RewardBreakdown {
    coins: number;
    exp: number;
    statDeltas: Partial<Record<StatAxis, number>>;
    formDelta: number;
  }

  interface MissionResult {
    attemptId: string;
    passed: boolean;
    validCount: number;
    missCount: number;
    maxCombo: number;
    qualityFactor: number;        // 0..1, clamped; forced to 0 if quality metric is uncalibrated
    verificationReason: string;   // e.g. 'TARGET_MET', 'INSUFFICIENT_REPS', 'TRACKING_LOST', 'OUT_OF_BOUNDS'
    rewardClaimId?: string;       // Present iff passed && entitlement consumed
    rewards: RewardBreakdown;
    milestonesTriggered: (2 | 3 | 5)[];
    nextUnlockedDifficulty?: MissionDifficulty;
  }
  ```
- **Invariants**: Client never supplies `rewards`. Exceeding `targetCount` yields 0 extra reward (`[CHỐT]`).

### 4.9 Quiz Session (`QuizSession`)
- **Owner**: Backend (`game_quiz_attempt` + service).
- **Schema**:
  ```ts
  type QuizPurpose = 'DAILY' | 'PRACTICE' | 'UNLOCK';
  type QuizMode = 'COUNT' | 'TIME' | 'SURVIVAL' | 'COMBO';
  type QuestionType = 'ABCD' | 'TRUE_FALSE' | 'MATCHING';

  interface QuizSession {
    quizSessionId: string;
    purpose: QuizPurpose;
    mode: QuizMode;
    group: 'TKD_KNOWLEDGE' | 'CENTER_KNOWLEDGE';
    dailyAssignmentId?: string;
    targetSlotId?: string;
    targetEntitlementIndex?: 3 | 4; // Required when purpose === 'UNLOCK'
    questionVersion: number;
    questions: QuizQuestionItem[];
    status: 'IN_PROGRESS' | 'PASSED' | 'FAILED' | 'EXPIRED';
    score: number;
    totalQuestions: number;
    unlockProofId?: string;       // Issued & applied atomically iff purpose === 'UNLOCK' && 3/3
  }
  ```
- **Invariants**: Only `APPROVED` questions enter pools. `CENTER_KNOWLEDGE` binds strictly to `tenantId` (never leaks other tenants). `PRACTICE` grants 0 coins/EXP/stats. Wrong answers return explanation + enqueue for review.

### 4.10 Practice Quota (`PracticeQuota`)
- **Owner**: Backend (computed from `DailyMissionSlot` entitlements + daily effort ledger).
- **Schema**:
  ```ts
  interface PracticeQuota {
    businessDate: string;
    slotId: string;
    maxRewardedCompletions: 5 | 1; // 5 (0..4) for STD_PHYSICAL; 1 (0) for ADV_PHYSICAL
    completedRewardedCount: number;
    freeEntitlementsRemaining: number;
    unlockableEntitlementsRemaining: number;
    nextUnlockEntitlementIndex: 3 | 4 | null; // Sequential: 3 after 0..2 consumed; 4 after 3 consumed
    dailyDurationUsedSec: number;
    dailyDurationCapSec: number;  // EXPERIMENTAL
    quotaExhausted: boolean;
  }
  ```
- **Invariants**: `quotaExhausted` blocks further rewarded attempts for that slot/day without penalty. Cross-device switching shares the same server `PracticeQuota`.

### 4.11 Quiz Unlock & Reward Entitlement (`RewardEntitlement`)
- **Owner**: Backend (`game_v7_mission_entitlement` table, `V73+`).
- **Schema**:
  ```ts
  type EntitlementIndex = 0 | 1 | 2 | 3 | 4;
  type EntitlementSource = 'FREE' | 'QUIZ';
  type EntitlementStatus = 'LOCKED' | 'AVAILABLE' | 'RESERVED' | 'CONSUMED';

  interface RewardEntitlement {
    entitlementId: string;
    dailyAssignmentId: string;
    slotId: string;
    entitlementIndex: EntitlementIndex; // STD_PHYSICAL: 0..2 FREE (AVAILABLE), 3..4 QUIZ (LOCKED); ADV: 0 FREE
    source: EntitlementSource;
    status: EntitlementStatus;
    unlockProofId: string | null; // Unique 1-to-1 with 3/3 UNLOCK QuizSession
    reservedAttemptId: string | null;
    consumedAttemptId: string | null;
  }
  ```
- **Invariants**:
  - Standard physical mission has 5 entitlements (`0..4`): `0, 1, 2` start `FREE` (`AVAILABLE`); `3, 4` start `QUIZ` (`LOCKED`).
  - Sequential gate: student must consume `0, 1, 2` before taking a `3/3` Taekwondo Quiz to unlock `3`; must consume `3` before taking a `3/3` Taekwondo Quiz to unlock `4`.
  - **Atomic Quiz Unlock**: `POST /api/v1/game/v7/quiz/sessions/{id}/submit` auto-unlocks the target entitlement (`LOCKED → AVAILABLE`) inside the **same DB transaction** when `purpose === 'UNLOCK'` and `score === 3/3`. Strict 1-to-1 binding to `(tenantId, studentId, dailyAssignmentId, slotId, entitlementIndex, businessDate)`.
  - `UNIQUE (daily_assignment_id, slot_id, entitlement_index)` and `UNIQUE (unlock_proof_id)`.

### 4.12 Reward Claim (`RewardClaim`)
- **Owner**: Backend (`game_wallet_ledger` / `game_v7_reward_claim` / `V73+` mission reward ledger).
- **Schema**:
  ```ts
  interface RewardClaim {
    claimId: string;
    businessKey: string;          // `MISSION:${dailyAssignmentId}:${slotId}:${entitlementIndex}`
                                  // `MILESTONE:${tenantId}:${studentId}:${businessDate}:${milestone}`
                                  // `ATTENDANCE:${tenantId}:${studentId}:${classSessionId}`
    source: 'MISSION_PHYSICAL' | 'MISSION_QUIZ' | 'DAILY_MILESTONE' | 'ATTENDANCE' | 'TOWER_MISSION';
    coinsDelta: number;
    expDelta: number;
    statDeltas: Partial<Record<StatAxis, number>>;
    formDelta: number;
    createdAt: string;
  }
  ```
- **Invariants**: Atomic single-DB transaction with `INSERT ... ON CONFLICT (tenant_id, student_id, business_key) DO NOTHING`. Zero rows inserted = idempotent replay (return existing claim, never double-credit).

### 4.13 Character Stat Growth (`CharacterStatGrowth`)
- **Owner**: Backend (`game_v7_student_stat_form` / `game_commander_axis_score`); Frontend reads via stats endpoint.
- **Schema**:
  ```ts
  type StatAxis = 'STR' | 'END' | 'SPD' | 'REF' | 'ACC' | 'INT';

  interface CharacterStatGrowth {
    studentId: string;
    axes: Record<StatAxis, number>; // Accumulated P_i in [0, 100]
    dailyStatPointsUsed: number;
    dailyStatPointsCap: number;   // EXPERIMENTAL
    revision: number;
    updatedAt: string;
  }
  ```
- **Invariants**: `P_i` is monotonically non-decreasing (decay **never** reduces `P_i`, `[CHỐT]`). `P_i` updates immediately after verified reward, but an active `game_v7_run.physical_snapshot_json` remains **immutable** until a new run starts.

### 4.14 Active Form (`ActiveForm`)
- **Owner**: Backend (computed lazily or via idempotent daily job on `Asia/Ho_Chi_Minh` date).
- **Schema**:
  ```ts
  interface FormBucket {
    axis: StatAxis;
    value: number;                // Internal F_i in [50, 100] (50% bonus floor [PROPOSED])
    lastQualifiedDate: string | null; // Per-group YYYY-MM-DD (Asia/Ho_Chi_Minh)
    lastDecayDate: string | null;     // Per-group idempotency guard for multi-day absence
  }

  interface ActiveForm {
    studentId: string;
    buckets: Record<StatAxis, FormBucket>; // Tracked separately per capability group in DB & API
    unifiedForm: number;          // Single UI Form bar value [50, 100]
    restFreezeDates: string[];    // Coach-approved rest/sick/injury dates
    effectiveCombatMultipliers: Record<StatAxis, number>; // Bounded <= +50% total [CHỐT]
  }
  ```
- **Invariants**: `lastQualifiedDate` and `lastDecayDate` are tracked **separately per capability group** (`STR, END, SPD, REF, ACC, INT`) in `ActiveForm` and DB schema, while UI strictly renders a single `unifiedForm` bar (`[CHỐT]`). Grace period = 2 consecutive inactive days per group; decay begins on day 3, capped at 50% of form bonus (`[CHỐT]`). Coach-approved rest/sick/injury dates do not trigger decay (`[PROPOSED]`).

---

## 5. API Contracts, Database Ownership, Lifecycle & Idempotency

### 5.1 Database Strategy (Non-Destructive Additive `V73+`)
- **Reuse V71/V72 tables**:
  - `game_profile`, `game_wallet`, `game_wallet_ledger` (upgrade ledger mutation to `ON CONFLICT DO NOTHING`), `game_mission_assignment`, `game_mission_attempt` (add Java entity/repo + additive columns via `V73+` for `slot_id`, `entitlement_index`, `challenge_mode`, `algorithm_version`, `quality_factor`, `lease_token`, `device_id`, `lease_expires_at`, `revision`, `accounted_elapsed_ms`), `game_quiz_attempt` (add Java entity/repo + `purpose`, `target_slot_id`, `target_entitlement_index`, `unlock_proof_id`), `game_attendance_entitlement` (add Java entity/repo), `game_v7_run` (`physical_snapshot_json` already immutable).
- **New `V73+` Additive Tables** (all with `tenant_id` + PostgreSQL RLS):
  - `game_v7_mission_template` (catalog & tenant bindings, `released` flag)
  - `game_v7_mission_entitlement` (`entitlement_index` `0..4`, `source` `FREE|QUIZ`, `status` `LOCKED|AVAILABLE|RESERVED|CONSUMED`, `reserved_attempt_id`, `consumed_attempt_id`, `unlock_proof_id`; `UNIQUE (daily_assignment_id, slot_id, entitlement_index)`, `UNIQUE (unlock_proof_id)`)
  - `game_v7_quiz_question` & `game_v7_quiz_review_queue` (tenant-bound `CENTER_KNOWLEDGE`, approval status)
  - `game_v7_student_stat_form` (6 `P_i` axes, 6 `F_i` internal buckets with per-group `last_qualified_date` and `last_decay_date`, `revision`)
  - `game_v7_coach_rest_override` (approved rest/sick/injury dates)

### 5.2 REST Endpoints (`/api/v1/game/v7/missions/*` & `/api/v1/game/v7/quiz/*`)
All endpoints resolve `studentId` via `SecurityUtil.getCurrentUserId()` and `tenantId` via `TenantContext.requireTenantId()`, using `Asia/Ho_Chi_Minh` business date. Request/response DTOs are frozen in [v7-mission.contracts.ts](file:///d:/TKD_Van_Quan/TaekLink-web/src/features/game/v7/contracts/v7-mission.contracts.ts).

| Endpoint | Method | Purpose, Lease & Idempotency |
|---|---|---|
| `/api/v1/game/v7/missions/daily` | `GET` | Fetch or lazily create today's 5+2+attendance assignment, `0..4` entitlements, `PracticeQuota`, `ActiveForm`, and `ExperimentalFeatureFlags`. |
| `/api/v1/game/v7/missions/daily/swap` | `POST` | Swap 1 uncompleted `STD_*` slot (`dailyAssignmentId`, `slotId`, `idempotencyKey`). |
| `/api/v1/game/v7/missions/attempts/active` | `GET` | Refresh / network-drop recovery: returns active unexpired `MissionAttempt` + `ChallengeConfig` if one exists. |
| `/api/v1/game/v7/missions/attempts/start` | `POST` | Validates eligibility, personal `unlockedDifficultyMax`, daily caps, and `AVAILABLE` entitlement; reserves entitlement (`RESERVED`), issues `AttemptLease` (`leaseToken`, `deviceId`, `ttlSeconds`, `revision`). Returns **`409 CONFLICT`** (`ATTEMPT_LEASE_CONFLICT`) if an active lease exists on another device. |
| `/api/v1/game/v7/missions/attempts/{attemptId}/heartbeat` | `POST` | Extends `AttemptLease` TTL and records server-side `accountedElapsedMs`. |
| `/api/v1/game/v7/missions/attempts/{attemptId}/finish` | `POST` | Submits `FinishMissionAttemptRequest` (`leaseToken`, `deviceId`, `eventsSummary`, `validCount`, `missCount`, `maxCombo`, `qualityFactor`, `clientElapsedMs`, `algorithmVersion`, `idempotencyKey`). Server validates bounds, computes reward, consumes entitlement (`CONSUMED`) on pass (or releases to `AVAILABLE` on fail), updates stats/form/milestones atomically. |
| `/api/v1/game/v7/missions/attempts/{attemptId}/retry` | `POST` | Handles `TRACKING_LOST` / `USER_RETRY` inside an active lease; increments `retryCount` and accounts `clientElapsedMs` without consuming entitlement. |
| `/api/v1/game/v7/missions/attempts/{attemptId}/cancel` | `POST` | Explicit exit (`USER_EXIT` / `CAMERA_ERROR` / `BACKGROUNDED`); transitions attempt to `CANCELLED`, releases entitlement (`RESERVED → AVAILABLE`), and permanently accounts capped `clientElapsedMs`. |
| `/api/v1/game/v7/missions/attempts/{attemptId}/expire` | `POST` | Server/client TTL expiration handler; transitions attempt to `EXPIRED`, releases entitlement (`RESERVED → AVAILABLE`), and accounts capped elapsed duration (`min(now - startedAt, ttl)`). |
| `/api/v1/game/v7/quiz/sessions/start` | `POST` | Start `DAILY`, `PRACTICE`, or `UNLOCK` (`targetSlotId`, `targetEntitlementIndex: 3 \| 4`) quiz session. Validates sequential gate (`0..2` consumed before `3`; `3` consumed before `4`). |
| `/api/v1/game/v7/quiz/sessions/{id}/submit` | `POST` | Grades answers server-side; returns explanations; **in the same DB transaction**, issues `unlockProofId` and transitions target `RewardEntitlement` (`LOCKED → AVAILABLE`) when `purpose === 'UNLOCK'` and score is `3/3`. |
| `/api/v1/game/v7/missions/attendance/confirm` | `POST` | Coach-authorized (`ROLE_COACH`/perm) confirmation of `ATT-01` for `(studentId, classSessionId)`. |
| `/api/v1/game/v7/missions/profile/stats` | `GET` | Return `CharacterStatGrowth`, `ActiveForm` (per-group buckets + `unifiedForm`), and recent `RewardClaim`s. |

### 5.3 Effort & Duration Accounting on Failure / Exit / Expiry
- To prevent bypassing daily effort/duration limits by skipping `finish` or killing the app mid-session:
  1. `start` records `startedAt` and sets an active `AttemptLease` TTL.
  2. `heartbeat`, `retry`, `cancel`, and `finish` update `accountedElapsedMs` (clamped by server wall-clock `now - startedAt` and hard session cap `T`).
  3. On TTL expiration (`expire` endpoint or lazy server sweep on next `daily`/`start`), the server accounts `min(ttlSeconds * 1000, maxDurationSec * 1000)` to `dailyDurationUsedSec` and releases the `RESERVED` entitlement back to `AVAILABLE`.

### 5.4 Security & Anti-Cheat Explicit Note
- Per `[CHỐT] #126B`, motion recognition runs on the client (`MotionEngine`) and the backend validates rules, bounds (`minMs <= elapsed <= maxMs`, `validCount`, `algorithmVersion`, `qualityFactor ∈ [0,1]`), daily caps, and idempotency.
- **Explicit Limitation**: Frontend-submitted motion summaries are **NOT** cryptographically cheat-proof against a modified client. High-value rewards require future replay/integrity/liveness hardening; pilot rollout must enforce conservative daily caps and `ExperimentalFeatureFlags` (`aiCameraEnabled`, `pilotConservativeCapsEnabled`).

---

## 6. Parallel Workstream Seams (Workstream A vs. Workstream B)

To enable **Workstream A** and **Workstream B** to develop in parallel with zero dual-edit collisions:

| Dimension | Workstream A: Mission Platform, Quiz, Backend & Economy | Workstream B: Motion Gameplay, Challenge Modes & Student UX |
|---|---|---|
| **Strict File & Module Ownership** | **Backend (`ai-receptionist-web-be-java`)**: `V73+` migrations, Mission/Quiz/Entitlement/Stat/Form/Attendance entities, repos, services, controllers, `V7PhysicalStatAdapter` (6-axis upgrade).<br>**Frontend (`TaekLink-web`)**: **Sole owner** of `src/features/game/v7/contracts/v7-mission.contracts.ts`, `MissionsQuizScreens.tsx`, routes, `useGameStore.ts`, `mission-v7.api.ts`, `CommanderTeamScreens`, and Coach Attendance UI. | **Frontend (`TaekLink-web`)**: **Sole owner** of `src/features/motion-core/**` (`MotionEngine`, `PoseDetector` seam, `MediaPipePoseAdapter`, `LiveMotionSession`, `PUNCH_TARGET`), `src/features/game/camera/**`, `src/features/game/v7/motion/**` (challenge modes + motion session UI), and `/support/motion-lab` adapter refactor. **Read-only** on `v7-mission.contracts.ts`; never edits `MissionsQuizScreens.tsx` or `useGameStore.ts`. |
| **Frozen Seam Between A & B** | **Backend ↔ Frontend**: Section 5.2 REST DTOs.<br>**A (`MissionsQuizScreens.tsx`) ↔ B (`v7/motion/`)**: Frozen `MotionSessionLauncherProps` React seam exported by `v7-mission.contracts.ts` (`attempt`, `challengeConfig`, `flags`, `onHeartbeat`, `onComplete`, `onRetry`, `onCancel`, `onFallbackQuiz`). | Implements a launcher component matching `MotionSessionLauncherProps` inside `src/features/game/v7/motion/`; consumes `attempt` & `challengeConfig` from A and emits `FinishMissionAttemptRequest` / `Heartbeat` / `Retry` / `Cancel` payloads to A. |
| **Mock / Adapter Strategy** | **Mock `MotionSessionLauncher`**: Stubs `MotionSessionLauncherProps` with deterministic test submissions (`PASS`, `FAIL`, `UNSCORABLE`, `CANCEL`) so A can test full mission → lease → reward → quiz unlock (`0..4`) → 6-axis stat → V7 tower snapshot E2E without camera hardware. | **Mock `MissionBackendAdapter`**: In-memory `MotionSessionLauncherProps` harness + `OfflineScanAdapter` (`Frame[]` / MP4) so B can build and test all 8 `ChallengeMode`s and `PUNCH_TARGET` without waiting for `V73+` backend endpoints. |
| **Non-Negotiable UI Constraint** | **Both Workstreams**: All `/game` screens, bottom sheets, dialogs, filters, and challenge HUDs MUST comply with `AGENTS.md` **zero horizontal scroll** (`min-width: 0`, `minmax(0, 1fr)`, no `overflow-x-auto`/`overflow-x-scroll`, verified at **320×500, 375×812, 430×800**). | **Workstream B**: Camera preview, target overlays, combo/timer HUD, and retry dialogs must fit within `320px` width without horizontal overflow and release camera tracks on unmount/exit. |

---

## 7. Unresolved Rules, Security Risks, Dependencies & Acceptance Criteria

### 7.1 Unresolved Business Rules Requiring Phase 5.2 Sign-Off
1. Exact `N`, `T`, `W`, `Z` difficulty profiles (`EASY`/`MEDIUM`/`HARD`) and `qualityFactor` weights/thresholds per motion (Coach + Motion Lab).
2. Exact economy numbers: daily stat cap, base coins/EXP per template, 2/5–3/5–5/5 milestone amounts, advanced multiplier (`1.5` vs `2.0`), and rounding rules (Economy Simulation).
3. Non-training day policy (`#123`), coach-approved rest/sick/injury freeze rules (`#100/#122`), and `0.8 / 0.2` form weighting + `REF`/`INT` cooldown split + `ACC` attribute mapping.
4. `ATT-01` daily attendance cap and `GM-01..GM-04` tower mission ledger policy.

### 7.2 Security Risks & Runtime Dependencies
- **Security Risks**: Client-side motion tampering (`#126B`), cross-tenant `CENTER_KNOWLEDGE` data leakage, `UNLOCK` quiz proof replay across slots/devices, concurrent `finish` race conditions, and student camera privacy (no default video recording/upload; minor-appropriate consent).
- **Runtime Dependencies**: MediaPipe pose `.task` & WASM assets bundled/served reliably in production `/game` (removing dependency on DEV-only `motion.vite.ts`); PostgreSQL `V73+` migration; mobile Safari `getUserMedia` + WebAudio compatibility.
- **Assumptions**: Phase 4/V7.1 wallet concurrency & `game_v7_run` snapshot integration are verified before enabling Phase 5 economy in production.

### 7.3 Phase 5.2 Acceptance Criteria (Gate to Parallel Implementation)
- [ ] Product/Coach/Engineering sign-off on Section 1 (`[CHỐT]` vs `[ĐỀ XUẤT]`/`[KIỂM CHỨNG]`) and Section 7.1 open items (or explicit feature-flag gating for pilot).
- [ ] Frozen TypeScript/Java schemas for all 14 contracts (Section 4), REST endpoints (Section 5.2), and `MotionSessionLauncherProps` seam in [v7-mission.contracts.ts](file:///d:/TKD_Van_Quan/TaekLink-web/src/features/game/v7/contracts/v7-mission.contracts.ts) (`npx tsc --noEmit` clean).
- [ ] `MotionEngine` + `PoseDetector` seam verified to preserve `/support/motion-lab` parity with zero algorithm duplication.
- [ ] Workstream A and Workstream B mock adapters defined at the `MotionSessionLauncherProps` seam with strict file ownership.
- [ ] PostgreSQL test plan covers concurrent idempotency (`ON CONFLICT DO NOTHING`), RLS tenant isolation, `Asia/Ho_Chi_Minh` date rollover, and real mobile Safari + `320×500 / 375×812 / 430×800` no-horizontal-scroll verification.


## Final closure compatibility note

Contract 5.2.0 carries an additive optional DailyMissionAssignment.revision from the server assignment aggregate. A client sends this value as start expectedRevision. Character-stat and tower-run revisions belong to different aggregates and cannot be substituted. Older responses without assignment.revision fall back to zero and rely on a server conflict plus daily refresh when stale. No reward or algorithm policy changes follow from this field.

A submitted finish is journaled in sessionStorage under tenant and player scope until the server confirms it. Recovery replays the same payload and idempotency key. Raw frames and video are absent from this journal. Storage availability is browser dependent. New attempts are blocked while this journal remains uncertain. Cross-player responses cannot apply progression to the current player.
