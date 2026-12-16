# TaekLink V7 Phase 5 — Final Closure & Acceptance Report

**Date:** 2026-12-16  
**Branch:** `feat/v7-phase5-integration` (both repositories)  
**Contract Version:** `V7_MISSION_CONTRACT_VERSION = '5.2.0'` ([v7-mission.contracts.ts](file:///d:/TKD_Van_Quan/TaekLink-web/src/features/game/v7/contracts/v7-mission.contracts.ts))  
**Java Toolchain:** OpenJDK `26.0.2` (`D:\Tools\openjdk-26.0.2`), `pom.xml` target preserved at Java `21`.  
**No push, merge to `main`/`dev`, or production deployment was performed.**

---

## A. Executive Summary

- **Overall Technical State:** **TECHNICAL ACCEPTANCE PASS (with isolated acceptance runtime caveats)**; **PILOT READY / PRODUCTION READY: BLOCKED** pending Product Owner / Coach policy & content provenance approval and physical-device (iPhone Safari / Android Chrome) verification.
- **Resolved in Final Closure:**
  - Built and verified official `pgvector 0.8.1` on isolated PostgreSQL `17.12` (`127.0.0.1:55436`, `taeklink_v7_test_phase5`).
  - Executed Flyway `V1 -> V72 -> V73` clean migration and `V72 -> V73` upgrade path on real PostgreSQL.
  - Verified live full-stack HTTP mission, `3+2` quota, `3/3` Quiz unlock, coach attendance confirmation + idempotent replay, student `403` guard, and V7 run snapshot immutability against Spring Boot (`127.0.0.1:18085`) + PostgreSQL (`55436`).
  - Resolved V7 Gameplay Regression (`tests/e2e/i6.config.ts` / `game-v7.spec.ts`: **9/9 PASS**).
  - Verified production camera build (`tests/e2e/i6.spec.ts`: **7/7 PASS** across 7 viewports with live MediaPipe frame processing and track cleanup).
  - Verified `v62-simulation.test.ts` (**2/2 PASS** at `--testTimeout=30000`; `5523ms` for 300-seed 12-boss simulation, confirming no infinite/stall loop).
- **Remaining Gaps / Blockers:**
  - **Standard Spring Boot startup:** **FAIL** without acceptance fixtures (historical V47 column mismatch + startup role/position synchronizers requiring tenant context).
  - **Physical iPhone Safari / Android Chrome:** **NOT TESTED** (no physical device attached).
  - **Catalog & Quiz Governance:** **BLOCKED** for Pilot/Production until Product Owner / Coach formally approves the 6 legacy seed questions, 312 `PENDING_REVIEW` V6 questions, and `[ĐỀ XUẤT]` / `[KIỂM CHỨNG]` economy/physical thresholds.

---

## B. Git & Source Preservation

- **Branch:** `feat/v7-phase5-integration` in both repositories.
- **Checkpoints before final closure commits:**
  - Frontend (`D:\TKD_Van_Quan\TaekLink-web`): `6dc77bf` (`fix(game): recover mission submissions and release camera resources`)
  - Backend (`D:\TKD_Van_Quan\ai-receptionist-web-be-java`): `8760219` (`fix(game): gate experimental catalog, validate quiz provenance and isolate live fixtures`)
- **Final closure commits:** Recorded in final handoff after committing clean staged files (excluding `.env`, credentials, `target/`, `dist/`, `node_modules/`, and `target/pg17`).

---

## C. Environment & Database Fixtures

- **PostgreSQL:** `17.12` x64 (isolated local cluster `target/pg17`, `127.0.0.1:55436`, DB `taeklink_v7_test_phase5`).
- **pgvector:** `0.8.1` built and verified (`CREATE EXTENSION vector`, vector type & cast).
- **Spring Boot Acceptance Runtime:** `127.0.0.1:18085` via `scripts/Phase5Acceptance.java` (`SPRING_DATASOURCE_USERNAME=phase5_app`, `TZ=Asia/Ho_Chi_Minh`, `TAEKLINK_GAME_V7_EXPERIMENTAL_ACCEPTANCEENABLED=true`, Redis/RabbitMQ/Mail/Firebase disabled/isolated).
- **Acceptance Fixture Caveats (Must Remain Visible):**
  1. `Phase5Acceptance.java` removes `systemPositionSynchronizer` and `systemUserSynchronizer` bean definitions at startup and runs `SpringApplication.run` inside `TenantContext.DEFAULT_TENANT_ID`.
  2. `taeklink_v7_test_phase5` has `phase5_preauth_null_tenant` RLS policy (`security.current_tenant_id() IS NULL`) on 5 pre-auth login tables (`core.tenant_membership`, `security.auth_session`, `security.role`, `security.role_permission`, `security.user_role`) so `phase5_app` (`NOBYPASSRLS`) can complete `/api/v1/auth/login` before tenant selection. All `game.*` tables retain strict `FORCE ROW LEVEL SECURITY` (`tenant_id = security.current_tenant_id()`) with zero NULL bypass.
  3. Test `COACH` role in `taeklink_v7_test_phase5` was granted permissions `116` (`SESSION_ATTENDANCE_CREATE`) and `117` (`SESSION_ATTENDANCE_UPDATE`).

---

## D. Database, RLS & Concurrency

| Check | Status | Evidence |
|---|---|---|
| Official `pgvector 0.8.1` build & `CREATE EXTENSION vector` | **PASS** | Executed on `taeklink_v7_test_phase5` (`127.0.0.1:55436`). |
| Flyway `V1 -> V73` clean migration & `V72 -> V73` upgrade | **PASS** | `.\scripts\phase5-local.ps1 -Check` exited `0` (disposable `taeklink_v7_test_upgrade_*` DB migrated `V1->V72->V73`). |
| PostgreSQL RLS & SQL entitlement contention | **PASS** | `V7MissionPostgresIntegrationTest` + `V7MissionUpgradePostgresIntegrationTest` executed against real PostgreSQL with `phase5_app` (`NOBYPASSRLS`). |
| Live HTTP coach attendance + idempotent replay + student `403` | **PASS** | `POST /api/v1/game/v7/missions/attendance/confirm` returned `200` (`confirmed=true`, same `claimId` on replay) for coach and `403` for student. |
| Multi-threaded HTTP reward concurrency & controllable-clock midnight rollover | **PARTIAL** | Proven at SQL/unit level (`V7ConcurrencyAndE2eTest`, `V7CharacterStatFormServiceTest`, `V7MissionPostgresIntegrationTest`); full multi-threaded HTTP controller race not separately stressed. |

---

## E. Test Results Summary

### Backend (`D:\TKD_Van_Quan\ai-receptionist-web-be-java`)
- `.\mvnw.cmd test "-Dtest=com.dat.ai_receptionist_web.service.Game.**"` (OpenJDK `26.0.2`, Java `21` target): **PASS** — `51` run, `0` failures, `0` errors, `2` skipped (`V7Mission*PostgresIntegrationTest` gated by env var, run separately below).
- `powershell -ExecutionPolicy Bypass -File .\scripts\phase5-local.ps1 -Check`: **PASS** — exit `0`, Flyway `V1 -> V72 -> V73` + PostgreSQL RLS & contention tests passed.
- Baseline Notification suite (`NotificationCatalogAndPolicyMatrixTest`, `YamlNotificationTemplateLoaderTest`): **FAIL (Known Pre-Existing)** — reproduced on baseline `7cd347a` prior to Phase 5.

### Frontend (`D:\TKD_Van_Quan\TaekLink-web`)
- `npx.cmd tsc -b`: **PASS** — exit `0` (`0` errors).
- `npx.cmd vite build`: **PASS** — exit `0` (`dist/` built in `7.07s`).
- `npx.cmd vitest run src/features/game/v7/tests/boss-engine.test.ts`: **PASS** — `13/13`.
- `npx.cmd vitest run src/features/game/tests/v62-simulation.test.ts --testTimeout=30000`: **PASS** — `2/2` (`8.83s`; 12-boss 300-seed simulation took `5523ms`, explaining earlier `5000ms` default timeout).
- `npx.cmd playwright test -c tests/e2e/i6mobile.config.ts tests/e2e/i6.spec.ts`: **PASS** — `7/7` (`38.8s`) across `320x500`, `360x640`, `375x812`, `390x844`, `430x800`, `430x932`, `1280x900` (real MediaPipe frame processing `16–53ms` steady-state + camera track `ended` cleanup).
- `npx.cmd playwright test -c tests/e2e/game-v7-missions.config.ts tests/e2e/game-v7-missions.spec.ts`: **PASS** — `3/3` (`15.0s`) at `320x500`, `375x812`, `430x800` (zero horizontal overflow).
- `npx.cmd playwright test -c tests/e2e/i6.config.ts`: **PASS** — `9/9` (`51.6s`) — V7 Gameplay Regression (Lobby, Missions, Quiz, Profile, Climbing FTUE, Boss Gate, Ultimate CG, Victory, Defeat/Retry).
- `node scripts/phase5-live.mjs` (against `127.0.0.1:18085` + `55436`): **PASS** for full student flow (`login`, 8 daily slots, `PHY_1` fail + `3+2` quota + `2x 3/3` Quiz unlock, `PHY_2/3`, `ADV_1/2`, `KNW_1/2`, coins/EXP, immutable active run snapshot, updated new run snapshot); coach attendance + student `403` verified directly via HTTP against `18085`.

---

## F. Motion, Security, Mobile & Policy Governance

- **4 Released Motion Engines:** `HIGH_KNEE_RUN`, `HIGH_KNEE_RAISE`, `HIGH_LEG_SWING`, `LEG_FLICK` verified in shared `motion-core` with Motion Lab synthetic landmark parity tests (`mock-backend-integration` / `motion-core` tests). `PUNCH_TARGET` and P2 motions remain gated/disabled.
- **Mock Isolation:** `MockMotionRunnerAdapter` is strictly gated by `isMockMotionRunnerAllowed()` (blocked in production builds).
- **Physical Devices (iPhone Safari / Android Chrome):** **NOT TESTED** — browser emulation does not substitute for physical mobile hardware.
- **Policy Governance:** `[ĐỀ XUẤT]` / `[KIỂM CHỨNG]` thresholds remain externalized behind `V7ExperimentalProperties` / `V7StatFormProperties`; 6 legacy seed questions and 312 `PENDING_REVIEW` V6 questions require Product Owner / Coach approval before Pilot/Production.

---

## G. Product Owner Acceptance Checklist

1. **Khởi động môi trường test local:**
   - Backend: chạy `powershell -ExecutionPolicy Bypass -File .\scripts\phase5-local.ps1` trong `D:\TKD_Van_Quan\ai-receptionist-web-be-java` (với `$env:PHASE5_JWT` đã cấu hình).
   - Frontend: chạy `npm run preview -- --host 0.0.0.0 --port 4180` trong `D:\TKD_Van_Quan\TaekLink-web` (hoặc truy cập qua HTTPS tunnel nội bộ được phê duyệt cho camera điện thoại).
2. **Kiểm thử trên điện thoại thật (iPhone Safari & Android Chrome):**
   - Đăng nhập tài khoản học viên test → mở `/game` → kiểm tra không cuộn ngang.
   - Chạy lần lượt 4 bài vận động (`HIGH_KNEE_RUN`, `HIGH_KNEE_RAISE`, `HIGH_LEG_SWING`, `LEG_FLICK`), kiểm tra cấp quyền camera, đếm ngược, đếm lượt, tạm dừng khi che camera, và tắt đèn/track camera sau khi thoát hoặc hoàn thành.
   - Hoàn thành 3 lượt FREE → làm Quiz 3/3 mở lượt 4 → hoàn thành lượt 4 → làm Quiz 3/3 mở lượt 5.
   - Kiểm tra Xu, EXP, 6 chỉ số, 1 thanh Phong độ, và bắt đầu lượt Võ Đạo Tháp mới để xác nhận snapshot mới.
   - Đăng nhập tài khoản HLV test → xác nhận chuyên cần cho học viên.
3. **Phê duyệt trước Pilot:**
   - Ký duyệt danh mục nhiệm vụ phát hành, ngân hàng câu hỏi (thay thế/duyệt 6 câu mẫu + 312 câu V6), ngưỡng `N/T/W/Z`, giới hạn ngày và chính sách ngày nghỉ/ốm/chấn thương.
