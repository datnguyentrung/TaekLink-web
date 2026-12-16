# TaekLink V7 Phase 5 — Workstream A Independent Verification Report

**Date:** 2026-12-16  
**Branch:** `feat/v7-phase5-workstream-a`  
**Contract Version:** `V7_MISSION_CONTRACT_VERSION = '5.2.0'` ([v7-mission.contracts.ts](file:///d:/TKD_Van_Quan/TaekLink-web/src/features/game/v7/contracts/v7-mission.contracts.ts))  
**Verifier:** Independent Verifier (`@verifier`)  
**Java Toolchain:** OpenJDK `26.0.2` (`D:\Tools\openjdk-26.0.2`), `pom.xml` target preserved at Java `21`.

---

## 1. Executive Summary

Workstream A (Mission Platform, Quiz Engine, Reward Economy, 6-Axis Stats & Active Form, Coach Attendance, and Frontend `/game` Integration) has been implemented across both repositories and independently verified:

- **Backend Game Unit Suite:** **PASS** — `47/47` tests passed (`0` failures, `0` errors, `0` skipped) across all 9 `com.dat.ai_receptionist_web.service.Game.**` test classes.
- **Backend Full Maven Suite:** **FAIL (Unrelated Pre-Existing)** — `529` tests run: `2` pre-existing failures in `NotificationCatalogAndPolicyMatrixTest` and `YamlNotificationTemplateLoaderTest` (expecting 82 keys / 137 variants), `13` skipped (`MarketingPostgresIntegrationTest` [8], `TimetablePostgresIntegrationTest` [3], `ActivityFeatureFlagIntegrationTest` [1], `FacebookShareUrlResolverTest` [1]). Zero failures in any Game or Schema contract test.
- **Backend PostgreSQL / Flyway V73 Integration:** **BLOCKED / NOT TESTED** — No `V73` PostgreSQL/Flyway integration test class exists, and `.env` points to remote Supabase (`aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres`) with no disposable local loopback PostgreSQL test DB credentials (`*_TEST_DATABASE_URL`) or Docker available.
- **Frontend TypeScript (`tsc -b`) & Production Build (`vite build`):** **PASS** — `tsc -b` exited `0` (zero errors across both Workstream A and Workstream B files); `vite build` exited `0` (`dist/` built in 34.47s).
- **Frontend Unit Tests (`vitest`):** **PASS (with parallel contention note)** — `30/31` test files (`269/271` tests) passed in parallel; `v62-simulation.test.ts` timed out at `5000ms` under 31-worker CPU contention, then **PASSED `2/2`** in `6.33s` when run standalone. All V7 mission, API sync, and mock-backend integration tests passed (`v7-api-sync.test.ts` 4/4, `v7-mission-store.test.ts` 5/5, `mock-backend-integration.test.ts` 11/11).
- **Frontend Playwright E2E & Zero Horizontal Overflow:** **PASS** — `tests/e2e/game-v7-missions.spec.ts` (`-c tests/e2e/game-v7-missions.config.ts`) passed `3/3` at `320x500`, `375x812`, and `430x800`, verifying Mission List, Mock MotionRunnerAdapter (`PASS`/`FAIL`/`UNSCORABLE`), 3+2 Quota & 3/3 Quiz Unlock, Reward & Stat/Form Update, Coach Attendance, and zero horizontal overflow on `documentElement` and all inner scroll containers (`scrollWidth <= clientWidth + 1px`).

---

## 2. Actual Architecture

### 2.1 Backend (`D:\TKD_Van_Quan\ai-receptionist-web-be-java`)
- **Database & RLS Layer (`game` schema):** Additive Flyway migration `V73` layered cleanly atop `V71` and `V72` with PostgreSQL Row-Level Security (`tenant_id = security.current_tenant_id()`) and `FORCE ROW LEVEL SECURITY`.
- **Mission & Attempt Lifecycle (`V7MissionController`, `V7MissionAssignmentService`, `V7MissionAttemptService`, `V7MissionSupport`):**
  - Common daily template assignment per `(tenantId, businessDate)` in `Asia/Ho_Chi_Minh` timezone, with per-student `playableDifficulty` clamped to `unlockedDifficultyMax` and `safetyEligibility`.
  - Lease-based single-active-attempt enforcement (`409 CONFLICT ATTEMPT_LEASE_CONFLICT` on cross-device conflict), heartbeat TTL extension, retry/cancel/expire with server-accounted elapsed ms and non-destructive entitlement release (`RESERVED -> AVAILABLE`).
- **Quiz & Knowledge Bank (`V7QuizController`, `V7QuizBankService`, `V7QuizEngineService`):**
  - Strict `APPROVED`-only pool filtering (`auditV6QuestionsCatalog()` confirms `autoApprovedCount = 0` for the 312 V6 `PENDING_REVIEW` items).
  - Tenant-isolated `CENTER_KNOWLEDGE` and shared `TKD_KNOWLEDGE`; `ABCD`, `TRUE_FALSE`, `MATCHING` types; `DAILY`, `PRACTICE`, `UNLOCK` purposes; sequential 3/3 unlock gate (`0..2` consumed before `3`, `3` consumed before `4`) with atomic `unlockProofId` issuance inside the same transaction.
- **Reward Economy & Verification (`V7MissionRewardService`, `V7ExperimentalFeatureFlagsService`, `GameProfileEconomyService`):**
  - Authoritative server verification of ownership, tenant, `Asia/Ho_Chi_Minh` business date, lease, `algorithmVersion`, bounds, and `qualityFactor` (clamped `[0, 1]`, forced `0.0` if uncalibrated).
  - Atomic single-transaction settlement using `INSERT ... ON CONFLICT DO NOTHING` (`game_v7_reward_claim` and `game_wallet_ledger`) before wallet/EXP/stat/milestone/difficulty-unlock updates.
- **6-Axis Stats & Active Form (`V7CharacterStatFormService`, `V7PhysicalStatAdapter`, `V7MissionProfileController`):**
  - Strictly 6 axes (`STR`, `END`, `SPD`, `REF`, `ACC`, `INT`; `0..100`, monotonically non-decreasing), bridged from legacy 4-axis `game_commander_axis_score` without mutating already-started `game_v7_run.physical_snapshot_json`.
  - Per-axis internal form buckets `F_i` (`[50, 100]`) with per-group `last_qualified_*` and `last_decay_*` dates, 2-day grace period, day 3+ decay, coach rest/sick/injury override (`game_v7_coach_rest_override`), and single UI `unifiedForm` bar.

### 2.2 Frontend (`D:\TKD_Van_Quan\TaekLink-web`)
- **API & Store (`src/features/game/v7/api/v7-mission.api.ts`, `src/features/game/state/useGameStore.ts`):** Backend is the single source of truth; client never computes or grants coins, EXP, or stats.
- **Dev/Test Motion Seam (`src/features/game/v7/motion/MockMotionRunnerAdapter.tsx`):** Implements `MotionSessionLauncherProps` for `PASS`, `FAIL`, `UNSCORABLE`, `Heartbeat`, `Retry`, and `Cancel`, strictly gated by `isMockMotionRunnerAllowed()` (`false` in production builds).
- **UI (`MissionsQuizScreens.tsx`, `CommanderTeamScreens.tsx`, `V7CoachAttendanceScreen.tsx`, `GameApp.tsx`):** Zero horizontal scroll (`overflow-x: clip`, `min-width: 0`, wrapping layouts, no `overflow-x-auto`/`overflow-x-scroll`).

---

## 3. Database Migrations (`V73`)

**File:** `src/main/resources/db/migration/V73__taeklink_game_v7_phase5_missions.sql` (519 lines, strictly additive, `V71`/`V72` unmodified).

| Object | Type | Key Constraints / Indexes / RLS |
|---|---|---|
| `game.game_v7_mission_template` | New Table | Partial unique `(template_id, template_version)` global & `(tenant_id, template_id, template_version)` tenant; RLS (`tenant_id IS NULL OR tenant_id = security.current_tenant_id()`); seeded 10 released templates (`experimental_economy_flag = TRUE`). |
| `game.game_mission_assignment` | Altered | Added `business_date`, `swap_used`, `standard_completed_count`, `milestones_claimed_json`, `daily_duration_used_sec`. |
| `game.game_v7_daily_slot` | New Table | `UNIQUE(tenant_id, student_id, business_date, slot_id)`, `UNIQUE(daily_assignment_id, slot_id)`; RLS enforced. |
| `game.game_mission_attempt` | Altered | Added `slot_id`, `entitlement_index`, `template_id`, `template_version`, `difficulty`, `challenge_mode`, `motion_id`, `algorithm_version`, `status`, `quality_factor`, `lease_token`, `device_id`, `lease_expires_at`, `revision`, `started_at`, `submitted_at`, `accounted_elapsed_ms`, `retry_count`, `valid_count`, `miss_count`, `max_combo`, `events_summary_json`, `verification_reason`, `reward_claim_id`, `idempotency_key`; unique idempotency index. |
| `game.game_v7_mission_entitlement` | New Table | `entitlement_index BETWEEN 0 AND 4`, `source IN ('FREE','QUIZ')`, `status IN ('LOCKED','AVAILABLE','RESERVED','CONSUMED')`; `UNIQUE(daily_assignment_id, slot_id, entitlement_index)`, `UNIQUE(unlock_proof_id)`; RLS enforced. |
| `game.game_quiz_attempt` | Altered | `assignment_id` nullable (for `PRACTICE`); added `purpose`, `target_slot_id`, `target_entitlement_index`, `unlock_proof_id`, `mode`, `group_name`, `question_version`, `status`, `score`, `total_questions`, `answers_json`, `feedback_json`, `idempotency_key`, `started_at`, `expires_at`, `revision`; unique `unlock_proof_id` & idempotency indexes. |
| `game.game_v7_quiz_question` | New Table | `group_name IN ('TKD_KNOWLEDGE','CENTER_KNOWLEDGE')`, `approval_status IN ('PENDING_REVIEW','APPROVED','REJECTED')`, `CHECK (group_name <> 'CENTER_KNOWLEDGE' OR tenant_id IS NOT NULL)`; RLS enforced; seeded 6 `APPROVED` `TKD_KNOWLEDGE` questions. |
| `game.game_v7_quiz_review_queue` | New Table | `UNIQUE(tenant_id, student_id, question_id)`; RLS enforced. |
| `game.game_v7_student_stat_form` | New Table | `p_*` `[0, 100]`, `f_*` `[50, 100]`, per-axis `last_qualified_*` and `last_decay_*`, `daily_stat_points_used`, `revision`; `UNIQUE(tenant_id, student_id)`; RLS enforced. |
| `game.game_v7_coach_rest_override` | New Table | `reason_type IN ('REST','SICK','INJURY')`, `UNIQUE(tenant_id, student_id, rest_date)`; RLS enforced. |
| `game.game_v7_student_difficulty_unlock` | New Table | `unlocked_difficulty_max IN ('EASY','MEDIUM','HARD')`, `UNIQUE(tenant_id, student_id, template_id)`; RLS enforced. |

---

## 4. Implemented REST APIs

| Endpoint | Method | Controller | Auth / Guard | Status |
|---|---|---|---|---|
| `/api/v1/game/v7/missions/daily` | `GET` | `V7MissionController` | Authenticated student (`SecurityUtil` + `TenantContext`) | Implemented |
| `/api/v1/game/v7/missions/daily/swap` | `POST` | `V7MissionController` | Authenticated student | Implemented |
| `/api/v1/game/v7/missions/attempts/active` | `GET` | `V7MissionController` | Authenticated student | Implemented |
| `/api/v1/game/v7/missions/attempts/start` | `POST` | `V7MissionController` | Authenticated student (`409 ATTEMPT_LEASE_CONFLICT` handler) | Implemented |
| `/api/v1/game/v7/missions/attempts/{attemptId}/heartbeat` | `POST` | `V7MissionController` | Authenticated student | Implemented |
| `/api/v1/game/v7/missions/attempts/{attemptId}/finish` | `POST` | `V7MissionController` | Authenticated student | Implemented |
| `/api/v1/game/v7/missions/attempts/{attemptId}/retry` | `POST` | `V7MissionController` | Authenticated student | Implemented |
| `/api/v1/game/v7/missions/attempts/{attemptId}/cancel` | `POST` | `V7MissionController` | Authenticated student | Implemented |
| `/api/v1/game/v7/missions/attempts/{attemptId}/expire` | `POST` | `V7MissionController` | Authenticated student | Implemented |
| `/api/v1/game/v7/missions/attendance/confirm` | `POST` | `V7MissionController` | `@PreAuthorize` Coach/Admin/Attendance authority; blocks self-grant | Implemented |
| `/api/v1/game/v7/missions/profile/stats` | `GET` | `V7MissionProfileController` | Authenticated student | Implemented |
| `/api/v1/game/v7/quiz/sessions/start` | `POST` | `V7QuizController` | Authenticated student | Implemented |
| `/api/v1/game/v7/quiz/sessions/{id}/submit` | `POST` | `V7QuizController` | Authenticated student | Implemented |
| `/api/v1/game/v7/quiz/review-queue` | `GET` | `V7QuizController` | Authenticated student | Implemented |
| `/api/v1/game/v7/quiz/questions/audit-v6` | `GET` | `V7QuizController` | Authenticated | Implemented |
| `/api/v1/game/v7/quiz/questions/review-queue` | `GET` | `V7QuizController` | `@PreAuthorize` Admin/Coach/Staff/`COURSE_UPDATE` | Implemented |
| `/api/v1/game/v7/quiz/questions` | `POST` | `V7QuizController` | `@PreAuthorize` Admin/Coach/Staff/`COURSE_CREATE` | Implemented |
| `/api/v1/game/v7/quiz/questions/{questionId}/approve` | `POST` | `V7QuizController` | `@PreAuthorize` Admin/Coach/Staff/`COURSE_UPDATE` | Implemented |

---

## 5. Changed Modules & Files

### 5.1 Backend (`D:\TKD_Van_Quan\ai-receptionist-web-be-java`)
- **Modified:** `GameMissionAssignment.java`, `GameWalletLedgerRepository.java`, `GameProfileEconomyService.java`
- **Added:**
  - Migration: `src/main/resources/db/migration/V73__taeklink_game_v7_phase5_missions.sql`
  - Config: `V7ExperimentalProperties.java`
  - Controllers: `V7MissionController.java`, `V7MissionProfileController.java`, `V7QuizController.java`
  - Domain (`domain/Game` & `domain/Game/v7`): `GameAttendanceEntitlement.java`, `GameMissionAttempt.java`, `GameQuizAttempt.java`, `GameV7CoachRestOverride.java`, `GameV7DailySlot.java`, `GameV7MissionEntitlement.java`, `GameV7MissionTemplate.java`, `GameV7QuizQuestion.java`, `GameV7QuizReviewQueue.java`, `GameV7StudentDifficultyUnlock.java`, `GameV7StudentStatForm.java`
  - Repositories: `GameAttendanceEntitlementRepository.java`, `GameMissionAttemptRepository.java`, `GameQuizAttemptRepository.java`, and `GameV7*Repository.java`
  - DTOs & Errors: `V7MissionDtos.java`, `V7MissionStatFormDtos.java`, `V7QuizDtos.java`, `AttemptLeaseConflictException.java`, `GameErrorCode.java`
  - Services (`service/Game/v7`): `V7CharacterStatFormService.java`, `V7CoachAttendanceService.java`, `V7DailyQuizRewardDelegate.java`, `V7ExperimentalFeatureFlagsService.java`, `V7MissionAssignmentService.java`, `V7MissionAttemptService.java`, `V7MissionRewardDelegate.java`, `V7MissionRewardService.java`, `V7MissionSupport.java`, `V7PhysicalStatAdapter.java`, `V7QuizBankService.java`, `V7QuizEngineService.java`, `V7StatFormProperties.java`
  - Tests: `V7MissionLifecycleTest.java`, `V7MissionRewardServiceTest.java`, `V7QuizServiceTest.java`, `V7CharacterStatFormServiceTest.java`, `V7GameServiceTest.java`

### 5.2 Frontend (`D:\TKD_Van_Quan\TaekLink-web`)
- **Workstream A Modified:** `src/features/game/app/GameApp.tsx`, `src/features/game/screens/MissionsQuizScreens.tsx`, `src/features/game/screens/CommanderTeamScreens.tsx`, `src/features/game/state/useGameStore.ts`, `src/features/game/ui/PlayerHUD.tsx`
- **Workstream A Added:** `src/features/game/v7/api/v7-mission.api.ts`, `src/features/game/v7/motion/MockMotionRunnerAdapter.tsx`, `src/features/game/v7/screens/V7CoachAttendanceScreen.tsx`, `src/features/game/v7/tests/v7-api-sync.test.ts`, `src/features/game/v7/tests/v7-mission-store.test.ts`, `tests/e2e/game-v7-missions.config.ts`, `tests/e2e/game-v7-missions.spec.ts`
- **Contract File (`v7-mission.contracts.ts`):** Verified **unmodified** (`git diff --stat` empty).

---

## 6. Business Rule Status

| Rule | Classification | Implementation Status |
|---|---|---|
| 5 standard (3 physical + 2 knowledge) + 2 optional advanced + 1 attendance | `[CHỐT]` | Implemented & Unit/E2E Tested |
| Milestones `2/5`, `3/5`, `5/5` count only first completion of `STD_*` | `[CHỐT]` | Implemented & Unit/E2E Tested |
| 1/day random swap within same group, uncompleted `STD_*`, 0 consumed | `[CHỐT]` | Implemented & Unit Tested |
| `3+2` practice quota (`0..2` FREE, `3..4` sequential `3/3` QUIZ unlock) | `[CHỐT]` / `[ĐỀ XUẤT]` | Implemented & Unit/E2E Tested |
| Failed / Unscorable / Cancelled / Expired attempts never consume entitlement | `[CHỐT]` | Implemented & Unit Tested |
| Exceeding `targetCount` yields 0 extra reward | `[CHỐT]` | Implemented & Unit Tested |
| `EASY -> MEDIUM -> HARD` sequential unlock; clamped `playableDifficulty` | `[CHỐT]` | Implemented & Unit Tested |
| Strictly 6 stats (`STR, END, SPD, REF, ACC, INT`), monotonically non-decreasing `P_i` | `[CHỐT]` | Implemented & Unit Tested |
| Per-group `F_i` dates (`last_qualified_*`, `last_decay_*`) + single UI `unifiedForm` | `[CHỐT]` | Implemented & Unit Tested |
| 2-day grace period, day 3+ decay capped at 50% of form bonus (floor 50) | `[CHỐT]` / `[ĐỀ XUẤT]` | Implemented & Unit Tested |
| Active `game_v7_run.physical_snapshot_json` immutable once started | `[CHỐT]` | Implemented & Unit Tested |
| V6 `questions.json` (312 items) never auto-approved; `CENTER_KNOWLEDGE` tenant-isolated | `[CHỐT]` | Implemented & Unit Tested |
| Zero horizontal scroll in `/game` | `[CHỐT]` (Repo Rule) | Verified at 320x500, 375x812, 430x800 |

---

## 7. Test Results with Evidence

### 7.1 Backend Verification (`D:\TKD_Van_Quan\ai-receptionist-web-be-java`)

| Verification Item | Status | Evidence / Details |
|---|---|---|
| Java 21 target preserved in `pom.xml` | **PASS** | `pom.xml:30` has `<java.version>21</java.version>`; compiled & tested with OpenJDK `26.0.2`. |
| Game Unit Tests (`.\mvnw.cmd test "-Dtest=com.dat.ai_receptionist_web.service.Game.**"`) | **PASS** | `47/47` passed (`GameCombatEngineTest` 4, `GameEconomyServiceTest` 4, `V7MissionLifecycleTest` 4, `V7CharacterStatFormServiceTest` 5, `V7ConcurrencyAndE2eTest` 5, `V7GameServiceTest` 6, `V7MissionRewardServiceTest` 6, `V7QuizServiceTest` 6, `V7SecurityAndVerificationTest` 7). |
| Full Maven Test Suite (`.\mvnw.cmd test`) | **FAIL (Unrelated)** | `529` run, `2` failures (`NotificationCatalogAndPolicyMatrixTest`, `YamlNotificationTemplateLoaderTest`), `13` skipped (gated integration/share tests). |
| PostgreSQL Integration Tests | **BLOCKED / NOT TESTED** | No `V73` Postgres integration test class exists; `.env` targets remote Supabase; no local disposable Postgres test DB credentials configured. |
| Flyway Migration Test (`V73` against real Postgres) | **BLOCKED / NOT TESTED** | Blocked by absence of disposable local PostgreSQL test DB credentials / Docker. |
| Tenant Isolation Test | **PASS (Unit/Mock)** | `V7QuizServiceTest.createQuestion_startsPendingReview_andCenterKnowledgeIsolatesTenant` verifies `CENTER_KNOWLEDGE` tenant isolation; RLS policies in `V73` verified by SQL inspection only (not executed on live Postgres). |
| Quiz Unlock Test (`3/3` atomic + sequential gate) | **PASS (Unit/Mock)** | `V7QuizServiceTest.unlockQuiz_blocksIfSequentialGateNotSatisfied` & `unlockQuiz_requiresExact3Of3_andAtomicallyUnlocksEntitlementWithProofId`. |
| Concurrent Reward Claim Test (V73 Mission/Milestone/Attendance) | **NOT TESTED (True Concurrency)** | `V7MissionRewardServiceTest` tests idempotency via mocked `insertIgnore`, not multi-threaded DB `ON CONFLICT DO NOTHING` contention. (V7.1 `V7ConcurrencyAndE2eTest` 5/5 passed for V7 run claims.) |
| Concurrent Entitlement Test | **NOT TESTED (True Concurrency)** | Single-threaded lifecycle transitions tested in `V7MissionLifecycleTest`; multi-threaded concurrent reservation/consumption not tested. |
| Multi-device Lease Conflict Test (`409 ATTEMPT_LEASE_CONFLICT`) | **PASS (Unit/Mock)** | `V7MissionLifecycleTest.attemptLifecycle_startConflictRetryCancelAndExpire` asserts `AttemptLeaseConflictException` with `activeDeviceId = "dev-A"` when `"dev-B"` starts. |
| Business Date Rollover Test (`Asia/Ho_Chi_Minh`) | **PARTIAL (Unit/Mock)** | `V7CharacterStatFormServiceTest` tests multi-day rollover for daily stat cap and decay; `V7MissionAssignmentService` timezone rollover across midnight `Asia/Ho_Chi_Minh` not explicitly unit-tested. |
| Active Form Decay Test | **PASS (Unit/Mock)** | `V7CharacterStatFormServiceTest` verifies 2-day grace, day 3+ accelerating decay, floor `50`, idempotent repeat calls, and `game_v7_coach_rest_override` freeze. |
| Combat Snapshot Regression Test | **PASS (Unit/Mock)** | `V7GameServiceTest.startedRunPhysicalSnapshotRemainsImmutableWhenStatFormGrows` + `V7CharacterStatFormServiceTest` verify started run snapshots remain immutable. |

### 7.2 Frontend Verification (`D:\TKD_Van_Quan\TaekLink-web`)

| Verification Item | Status | Evidence / Details |
|---|---|---|
| TypeScript Typecheck (`npx.cmd tsc -b`) | **PASS** | Exited `0` with zero errors across the entire project. |
| Production Build (`npx.cmd vite build`) | **PASS** | Exited `0` (`dist/` generated in `34.47s`). |
| Unit Tests (`npm.cmd run test:unit`) | **PASS (Standalone) / TIMEOUT (Parallel)** | `30/31` files (`269/271` tests) passed in parallel; `v62-simulation.test.ts` timed out at `5000ms` under 31-worker CPU contention, and **PASSED `2/2`** (`6.33s`) standalone. V7 tests: `v7-api-sync.test.ts` (4/4), `v7-mission-store.test.ts` (5/5), `mock-backend-integration.test.ts` (11/11). |
| Playwright E2E (`tests/e2e/game-v7-missions.spec.ts`) | **PASS** | `3/3` passed (`320x500`, `375x812`, `430x800`) covering Mission List, Quiz, Reward & Stat Update, Quota `3+2`, Coach Attendance, and zero horizontal overflow (`documentElement` + all inner scroll containers `scrollWidth <= clientWidth + 1px`). |
| `overflow-x-auto` / `overflow-x-scroll` Audit | **PASS** | Zero occurrences in `src/features/game/**`. |

### 7.3 End-to-End Vertical Slice Verification

| Slice Scope | Status | Evidence / Details |
|---|---|---|
| Frontend Store + Mock API Vertical Slice (`v7-mission-store.test.ts` + `game-v7-missions.spec.ts`) | **PASS (Mocked HTTP)** | Verified daily assignment -> `MockMotionRunnerAdapter` (`PASS`/`FAIL`/`UNSCORABLE`) -> finish -> reward/stat/form update -> `3/3` Quiz unlock -> new V7 run snapshot creation with mocked backend responses. |
| Live Spring Boot + Real PostgreSQL Vertical Slice | **BLOCKED / NOT TESTED** | Not executed against a live Spring Boot + PostgreSQL instance due to missing disposable local Postgres test DB configuration. |

---

## 8. Unapproved Policies (`[ĐỀ XUẤT]` / `[KIỂM CHỨNG]` Externalized)

All unapproved economy, cap, and decay parameters are externalized in `V7ExperimentalProperties` (`taeklink.game.v7.experimental`) and `V7StatFormProperties` (`taeklink.game.v7.stat-form`), and flagged via `ExperimentalFeatureFlags`:
- `EXP_MOTION_QUALITY_BONUS`, `EXP_DAILY_STAT_CAP`, `EXP_DAILY_DURATION_CAP`, `EXP_ADVANCED_MULTIPLIER`, `EXP_FORM_DECAY_SCHEDULE`, `EXP_FORM_WEIGHTING`, `EXP_COOLDOWN_INT_SPLIT`, `EXP_NON_TRAINING_DAY_POLICY`, `EXP_COACH_REST_FREEZE`.
- Seeded mission templates in `V73` carry `experimental_economy_flag = TRUE`.

---

## 9. Workstream B Integration Contract

- **Frozen Contract:** [v7-mission.contracts.ts](file:///d:/TKD_Van_Quan/TaekLink-web/src/features/game/v7/contracts/v7-mission.contracts.ts) (`5.2.0`) remained unmodified.
- **UI Seam:** `MotionSessionLauncherProps` (`attempt`, `challengeConfig`, `flags`, `onHeartbeat`, `onComplete`, `onRetry`, `onCancel`, `onFallbackQuiz`).
- **Mock Guard:** `MockMotionRunnerAdapter` is strictly gated by `isMockMotionRunnerAllowed()` and renders an alert block if evaluated in a production build.

---

## 10. Remaining Blockers

1. **PostgreSQL & Flyway `V73` Integration Testing (BLOCKED):** Needs a dedicated disposable local PostgreSQL test database (and a `V7MissionPostgresIntegrationTest` suite) to execute `V73` Flyway migration, RLS enforcement, `INSERT ... ON CONFLICT DO NOTHING`, and multi-threaded concurrent reward/entitlement tests against real PostgreSQL.
2. **Unrelated Pre-Existing Backend Notification Tests (FAIL):** `NotificationCatalogAndPolicyMatrixTest` and `YamlNotificationTemplateLoaderTest` fail on master/branch because they assert hardcoded counts (`82` keys / `137` variants) that predate Workstream A.
3. **Live Full-Stack E2E (NOT TESTED):** Playwright E2E ran against Vite + mocked HTTP routes; full-stack Spring Boot + PostgreSQL + Frontend E2E remains to be run once a local test DB is provisioned.
