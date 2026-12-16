# Phase 5 — Catalog, policy and live verification

## Policy governance — PARTIAL

V73 defines ten v1 templates. All carry experimental rewards. The default backend configuration now excludes them from assignment. The isolated acceptance switch is `--taeklink.game.v7.experimental.acceptance-enabled=true`. Keep it off outside disposable tests. It enables simulated eligibility and allows the six unverified V73 quiz records for testing only. Never use this switch for pilot approval.

| State | Content |
| --- | --- |
| DRAFT | Master catalog proposals outside the implemented subset, including R&D PUNCH_TARGET (TEC-03) |
| EXPERIMENTAL | FIT-01, FIT-02, TEC-01, TEC-02, ADV-FIT-01, ADV-TEC-01, TKQ-01, CTQ-01, ATT-01 |
| VALIDATED | No independent safety and economy approvals supplied |
| RELEASED | No pilot release claimed. Database release bits alone do not satisfy the runtime gate |

The assignment generator uses distinct eligible templates, skips insufficient knowledge pools, excludes already assigned swap targets and checks motion/mode compatibility and allowed version. The allowlist includes high leg swing 5.0.2 and the other three engines 5.0.1. Difficulty defaults to EASY and must respect the unlocked ceiling. Missing safety evidence for age or injuries prevents participation outside acceptance. Real student health data and coach authorization still require integration before pilot.

## Quiz and administration — PARTIAL

The six global TKD v1 questions carry APPROVED and a timestamp in SQL. No reviewer or source of approval was provided. They fail the default runtime provenance check. No real center knowledge was supplied. V6 questions.json contains 312 distinct IDs, 112 concepts and 312 PENDING_REVIEW records. No bulk import or approval was performed.

The existing quiz controller supports a pending queue, creation, approval, rejection and withdrawal via approved=false. PUT /api/v1/game/v7/quiz/questions/{questionId}?expectedVersion=N updates a tenant-owned draft under a row lock and advances the version. Review and edit actions emit structured application log entries. The playable pool and grading both check group and tenant. A complete management UI, persistent immutable audit history, operational publishing controls and policy approvals are still open.

## Reproduction

1. Run the dedicated local Spring instance on 127.0.0.1 port 18085 against taeklink_v7_test_phase5 on 55436 with acceptance enabled. Keep RLS active.
2. From backend run `pwsh -File src/test/resources/phase5-live.ps1` for fresh test identities. The SQL rejects non-test databases. It adds three synthetic arithmetic prompts for the center fixture, test course and session. Credentials stay in ignored target/phase5-local.json. Avoid sharing this file.
3. From frontend run `node scripts/phase5-live.mjs`. This launches Chrome with Vite on port 5173 and proxies requests to Spring. It exercises the frontend HTTP modules with synthetic motion summaries, not physical camera input or screen navigation. Use a fresh student for each independent run.

## Regression

An archive of backend 7cd347a at target/phase5-baseline reproduced both unrelated Notification failures. Running `./mvnw.cmd -q "-Dtest=YamlNotificationTemplateLoaderTest,NotificationCatalogAndPolicyMatrixTest" test` under JDK 26 yielded 9 tests, 7 passes, 2 failures and zero skips (exit 1, 3.47 s combined suite time). See target/phase5-baseline.log. No Notification code was altered.

V7 regression PASS after draft and policy changes. `./mvnw.cmd -q "-Dtest=V7*Test,!V7MissionPostgresIntegrationTest" test` exited 0. Seven non-Postgres Surefire suites reported 41 passes, zero failures or skips, 8.036 s combined test time. See target/phase5-policy.log and Surefire XML. Database tests are accounted separately. Neither SQL constraint tests nor mocked unit tests establish service-level concurrency, proof expiry or Vietnam midnight behavior.

