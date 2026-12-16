# Phase 5 integration and acceptance

Recorded 2026-12-16. Overall PARTIAL. Phase 5 is not accepted for production.

## Git integration — PARTIAL

Both repositories are on feat/v7-phase5-integration. Frontend HEAD c1a3398, backend HEAD 7cd347a. Frontend A and B branches both pointed to c1a3398. Backend had A at 7cd347a. Implementations were predominantly uncommitted and untracked. Creating the integration branches retained those files in place. No merge to main/dev, reset, cleanup, or deployment occurred. Integration changes remain uncommitted. Branches alone do not provide an archival snapshot of untracked files.

## Integrated modules — PARTIAL

MissionsQuizScreens now uses MotionSessionLauncher in regular development and production. MockMotionRunnerLauncher is selected only with DEV plus MODE=test. Frozen contract version remains 5.2.0. An additive optional assignment.revision field matches the backend correction and supplies expectedRevision for attempt start, replacing the unrelated character revision. This additive field needs contract-owner review.

onHeartbeat, onComplete, onRetry, onCancel and onFallbackQuiz are wired. Failed finish responses throw back to the launcher so its resubmit action retains the same idempotency key. Camera video survives the PREP/PLAY transition. Heartbeat uses a stable interval through timer updates. Camera startup and updates reject stale sessions. Unsupported algorithms expose Quiz fallback. Cancel errors retain a visible warning. Backend remains the authority for rewards. Finish clears the active attempt and routes to the server-confirmed result screen. Successful completed attempts are retrained through the mission list.

Frontend tests include motion-core by default. Shared mocked fixtures were extracted for browser regression tests. Backend assignment mapping excludes PUNCH_TARGET from released selection.

## Verification matrix

| Item | Status | Evidence and limitation |
| --- | --- | --- |
| Frontend unit | PASS | 34 files, 280 tests; test-results/phase5/unit.log |
| Typecheck and production build | PASS | npm run build; test-results/phase5/build.log |
| Mission browser regression | PASS | Three viewport tests, mocked HTTP and motion; test-results/phase5/e2e.log |
| Camera intro/prep browser | PARTIAL | Four viewports 320x500, 375x812, 390x844, 430x800; fake camera and mocked HTTP; intro font sizes 16 and 20; test-results/phase5/mobile.log |
| Model and WASM load | PARTIAL | HTTP 200 and MediaPipe initialization in development browser. Production-build loading still NOT TESTED |
| Backend V7 unit suites | PASS | Existing reports show 39 tests with zero failures across lifecycle/stat/game/reward/quiz/security suites. These do not establish PostgreSQL concurrency |
| Backend full suite | FAIL | Independent run 529 tests, 2 failures, 13 skipped; backend target/full5.log. Failures concern Notification. No Notification edits made. Baseline failure independence has not been rerun on a clean baseline |
| PostgreSQL cluster | PASS | Separate local PostgreSQL 17 cluster at 127.0.0.1 port 55435, backend target/pg5 |
| Spring Boot runtime | BLOCKED | Flyway stops at V1 because vector extension is absent; backend target/runtime5.log |
| V7MissionPostgresIntegrationTest | BLOCKED | Added and executed against dedicated taeklink_v7_test_acceptance database. One error at V1 missing vector. This test currently covers migration smoke only |
| Migration V73, schema, RLS, application role | BLOCKED | V73 has not run in this acceptance database. No RLS or tenant-isolation PASS claim |
| Concurrent reward, wallet, EXP, stats, form, proof reuse | BLOCKED | Requires migrated database and live application. Mockito evidence is insufficient |
| Vietnam midnight assignment | NOT TESTED | Requires live integration and controlled clock |
| Live full-stack acceptance | BLOCKED | Spring Boot cannot start against test schema |
| V7 complete gameplay regression | FAIL | Independent browser run retained failed .last-run.json in test-results/game-v7-i6; root cause requires further verification |
| Physical iPhone/Android and camera | NOT TESTED | No physical-device evidence |
| Motion parity and four-engine physical scoring | NOT TESTED | Unit tests alone do not establish camera counting accuracy |
| Catalog approval | BLOCKED | Approval provenance not established; center knowledge seed coverage insufficient for claiming complete 5+2 eligibility. PUNCH remains R&D |

Browser screenshots are under test-results/i6, including intro and preparation at each viewport. Browser checks cover visible containers in those flows. Collection, upgrade, combat multihit and dialogs are not fully accepted by these camera tests. The camera cleanup assertion in i6.spec.ts checks an HTML attribute and does not prove that MediaStream tracks ended.

Independent Verifier agents ran the backend full suite and initial mobile checks. Their later turns ended on a usage limit before completing signed verification reports. Root reran frontend unit/build/mission and camera browser checks and executed the added PostgreSQL smoke test. Independent final sign-off remains incomplete.

## Remaining acceptance work

Install pgvector for PostgreSQL 17 with matching Windows architecture, including vector.control and its DLL, or use an isolated PostgreSQL instance containing pgvector. Do not skip V1, fabricate vector types, or use production credentials. Retry migration on a new dedicated test database, then verify V73 and real application-role RLS before implementing and running the full concurrency scenarios from the acceptance request.

The client AI assessment cannot establish absolute resistance to cheating. Real reward concurrency, quiz reuse, milestone idempotency, abandonment duration accounting and form decay still require PostgreSQL-backed evidence. No new reward thresholds or seed questions were approved during integration.

## Local startup

Frontend from TaekLink-web, run npm.cmd run dev -- --host 127.0.0.1 --port 4180 --bypass-lock and open /game. Ordinary development uses the real launcher. The mocked browser suite starts its own MODE=test server on 4186.

Backend from ai-receptionist-web-be-java, set JAVA_HOME to D:/Tools/openjdk-26.0.2 and retain the existing Java target 21. Configure Spring datasource for a dedicated test database with pgvector installed and supply the project's required local configuration, then run .\mvnw.cmd spring-boot:run. Runtime startup remains blocked as recorded above.

Migration smoke test accepts V7_TEST_DATABASE_URL, V7_TEST_DATABASE_USER and V7_TEST_DATABASE_PASSWORD. The URL must use localhost or 127.0.0.1 and a taeklink_v7_test_* database. Run .\mvnw.cmd -q -Dtest=V7MissionPostgresIntegrationTest test. It never cleans databases. An unset URL skips the test and must not be reported as PASS.

## Product Owner phone checklist — NOT TESTED

- Open a reachable test frontend over HTTPS with the real test backend. Verify model and WASM load from the production build.
- Test iPhone Safari and Android Chrome in portrait, camera permission grant/deny, safe areas, larger text, Back and background/foreground.
- Exercise all four released engines front-facing with both legs. Verify ready gate, countdown, alignment, missed tracking, no double counts, Combo/Miss/+1 and sound.
- Deny permission, retry, exit, lose network, refresh, resume, and resubmit after a lost response. Confirm camera indicator turns off and quota is preserved correctly.
- Complete five standard and two advanced tasks. Check three rewards, two Quiz unlocks, failed attempt entitlement preservation, coach attendance, currency, EXP and all six stats plus form.
- Start a tower battle, earn training stats, verify current combat snapshot remains unchanged and a new run uses updated stats.
- Check all containers at requested widths and enlarged text, including unowned cards, filters, upgrades, dialogs and combat effects. Record any overflow and attach device screenshots.

No production deployment occurred. Integration requires the remaining database, governance and physical-device acceptance before completion.
